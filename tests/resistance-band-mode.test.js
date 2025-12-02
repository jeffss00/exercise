import test from "node:test";
import assert from "node:assert/strict";
import { setupVitruvianTestEnvironment } from "./helpers/vitruvian-test-utils.js";

const APP_MODULE_URL = new URL("../workout-time/app.js", import.meta.url);

const PROGRAM_MODE = {
  OLD_SCHOOL: 0,
  PUMP: 1,
  TUT: 2,
  TUT_BEAST: 3,
  ECCENTRIC_ONLY: 4,
};

const PROGRAM_MODE_NAMES = {
  [PROGRAM_MODE.OLD_SCHOOL]: "Old School",
  [PROGRAM_MODE.PUMP]: "Pump",
  [PROGRAM_MODE.TUT]: "TUT",
  [PROGRAM_MODE.TUT_BEAST]: "TUT Beast",
  [PROGRAM_MODE.ECCENTRIC_ONLY]: "Eccentric Only",
};

function installModeGlobals(targetWindow) {
  const previous = {
    ProgramMode: globalThis.ProgramMode,
    ProgramModeNames: globalThis.ProgramModeNames,
  };

  globalThis.ProgramMode = PROGRAM_MODE;
  globalThis.ProgramModeNames = PROGRAM_MODE_NAMES;

  if (targetWindow) {
    targetWindow.ProgramMode = PROGRAM_MODE;
    targetWindow.ProgramModeNames = PROGRAM_MODE_NAMES;
  }

  return previous;
}

function restoreModeGlobals(previous) {
  if (previous.ProgramMode === undefined) {
    delete globalThis.ProgramMode;
  } else {
    globalThis.ProgramMode = previous.ProgramMode;
  }

  if (previous.ProgramModeNames === undefined) {
    delete globalThis.ProgramModeNames;
  } else {
    globalThis.ProgramModeNames = previous.ProgramModeNames;
  }
}

async function loadVitruvianApp(env, label) {
  const moduleUrl = new URL(APP_MODULE_URL);
  moduleUrl.searchParams.set("test", `${label}-${Date.now()}`);
  await import(moduleUrl.href);

  const { VitruvianApp } = env.window;
  return VitruvianApp;
}

const flushTimers = () => new Promise((resolve) => setTimeout(resolve, 0));

test("Resistance Bands mode increases weight as position approaches max", async () => {
  const env = setupVitruvianTestEnvironment();
  let previousModeGlobals = null;

  try {
    previousModeGlobals = installModeGlobals(env.window);
    const VitruvianApp = await loadVitruvianApp(env, "resistance-bands");
    const app = new VitruvianApp();
    const { document } = env.window;

    // Mock the DOM elements required by startProgram
    document.getElementById("mode").value = "0"; // Old School
    document.getElementById("weight").value = "20";
    document.getElementById("reps").value = "10";
    document.getElementById("justLiftCheckbox").checked = false;
    document.getElementById("progression").value = "0";

    // Ensure resistance bands checkbox exists but is UNCHECKED (to simulate plan-driven activation)
    const rbToggle = document.createElement("input");
    rbToggle.id = "resistanceBandsToggle";
    rbToggle.type = "checkbox";
    rbToggle.checked = false;

    // Stub getElementById to return our toggle or fallback to the stub implementation
    const originalGetElementById = document.getElementById.bind(document);
    document.getElementById = (id) => {
      if (id === "resistanceBandsToggle") return rbToggle;
      return originalGetElementById(id);
    };

    // Setup Plan with Resistance Bands
    app.planItems = [
      {
        type: "exercise",
        name: "Test Curl",
        mode: 0,
        weight: 20,
        reps: 10,
        resistanceBands: true,
        resistanceBandWeight: 15,
      },
    ];
    app.planActive = true;
    app.planCursor = { index: 0, set: 1 };

    // Spy on device.startRegular and startProgram
    let startRegularCalled = false;
    let startRegularParams = null;
    let startProgramCalled = false;

    app.device.startRegular = (params) => {
      startRegularCalled = true;
      startRegularParams = params;
      return Promise.resolve();
    };
    app.device.startProgram = () => {
      startProgramCalled = true;
      return Promise.resolve();
    };

    // Start Program
    await app.startProgram();
    await flushTimers();

    // Assertion
    assert.ok(startRegularCalled, "device.startRegular should have been called");
    assert.equal(startProgramCalled, false, "device.startProgram should NOT have been called");
    
    assert.equal(startRegularParams.reps, 10, "Should have correct reps");
    assert.equal(startRegularParams.concentric, 20, "Should have correct concentric weight");
    assert.equal(startRegularParams.linearC1, 15, "Should have correct linearC1 (band weight)");

  } finally {
    if (previousModeGlobals) {
      restoreModeGlobals(previousModeGlobals);
    }
    env.restore();
  }
});
