(function (global) {
  const root = typeof global === "undefined" ? globalThis : global;
  const shared = root.VitruvianAppShared || {};
  const {
    LB_PER_KG = 2.2046226218488,
    escapeHtml = (value) => (value === null || value === undefined ? '' : String(value)),
  } = shared;

  const PlanBuilderPrototype = {
  inferPlanWeightUnit(items) {
    if (!Array.isArray(items)) {
      return null;
    }

    for (const item of items) {
      const inferred = this._inferUnitFromPlanItem(item);
      if (inferred) {
        return inferred;
      }
    }

    return null;
  },

  _inferUnitFromPlanItem(item) {
    if (!item || typeof item !== "object") {
      return null;
    }

    const progressionUnit =
      typeof item.progressionUnit === "string"
        ? item.progressionUnit.trim().toUpperCase()
        : null;

    if (progressionUnit === "LBS") {
      return "lb";
    }

    if (progressionUnit === "KG") {
      return "kg";
    }

    const rawWeight = item?.builderMeta?.setData?.weight;
    const parsedWeight =
      typeof rawWeight === "string" ? parseFloat(rawWeight) : Number(rawWeight);
    const perCableKg = Number(item?.perCableKg);

    if (Number.isFinite(parsedWeight) && Number.isFinite(perCableKg)) {
      const kgDisplay = Number(perCableKg.toFixed(1));
      const lbDisplay = Number((perCableKg * LB_PER_KG).toFixed(1));
      const tolerance = 0.11;
      const kgDelta = Math.abs(parsedWeight - kgDisplay);
      const lbDelta = Math.abs(parsedWeight - lbDisplay);

      if (kgDelta <= tolerance && kgDelta <= lbDelta) {
        return "kg";
      }

      if (lbDelta <= tolerance && lbDelta < kgDelta) {
        return "lb";
      }
    }

    return null;
  },

  /* =========================
     PLAN — UI RENDER
     ========================= */

  renderPlanUI() {
    const container = document.getElementById("planItems");
    if (!container) return;

    const items = Array.isArray(this.planItems) ? this.planItems : [];

    const unit = this.getUnitLabelShort();
    const toAttrValue = (raw) =>
      escapeHtml(raw === null || raw === undefined ? "" : String(raw));
    const toNumberString = (value) => {
      if (value === null || value === undefined) {
        return "";
      }
      const numeric = Number(value);
      return Number.isFinite(numeric) ? String(numeric) : "";
    };

    const makeRow = (item, i) => {
      const card = document.createElement("div");
      card.className = "plan-card";

      const sectionTitle = item.type === "exercise" ? `Exercise` : `Echo Mode`;

      const title = document.createElement("div");
      title.className = "plan-card__header";
      title.innerHTML = `
        <div class="plan-card__header-title">${escapeHtml(sectionTitle)}</div>
        <div class="plan-card__actions">
          <button class="secondary plan-card__action" onclick="app.movePlanItem(${i}, -1)">Move Up</button>
          <button class="secondary plan-card__action" onclick="app.movePlanItem(${i}, 1)">Move Down</button>
          <button class="danger plan-card__action" onclick="app.removePlanItem(${i})">Delete</button>
        </div>
      `;
      card.appendChild(title);

      const grid = document.createElement("div");
      grid.className = "plan-card__grid";

      // Common: Name, Sets, Rest, JL, StopAtTop
      const nameValue = toAttrValue(item.name || "");
      const setsValue = toAttrValue(toNumberString(item.sets));
      const restValue = toAttrValue(toNumberString(item.restSec));

      const nameField = `
        <div class="form-group">
          <label>Name</label>
          <input type="text" value="${nameValue}" oninput="app.updatePlanField(${i}, 'name', this.value)" />
        </div>
      `;

      const setsField = `
        <div class="form-group">
          <label>Sets</label>
          <input type="number" min="1" max="99" value="${setsValue}" oninput="app.updatePlanField(${i}, 'sets', parseInt(this.value)||1)" />
        </div>
      `;

      const restField = `
        <div class="form-group">
          <label>Rest (sec)</label>
          <input type="number" min="0" max="600" value="${restValue}" oninput="app.updatePlanField(${i}, 'restSec', parseInt(this.value)||0)" />
        </div>
      `;

      const toggleFields = `
        <div class="form-group plan-card__toggles">
          <label class="plan-card__toggle-option">
            <input type="checkbox" ${
              item.justLift ? "checked" : ""
            } onchange="app.updatePlanField(${i}, 'justLift', this.checked)" />
            <span>Just lift mode</span>
          </label>
          <label class="plan-card__toggle-option">
            <input type="checkbox" ${
              item.stopAtTop ? "checked" : ""
            } onchange="app.updatePlanField(${i}, 'stopAtTop', this.checked)" />
            <span>Stop at Top of final rep</span>
          </label>
        </div>
      `;

      if (item.type === "exercise") {
        const modeOptions = [
          [ProgramMode.OLD_SCHOOL, "Old School"],
          [ProgramMode.PUMP, "Pump"],
          [ProgramMode.TUT, "TUT"],
          [ProgramMode.TUT_BEAST, "TUT Beast"],
          [ProgramMode.ECCENTRIC_ONLY, "Eccentric Only"],
        ]
          .map(
            ([val, label]) =>
              `<option value="${toAttrValue(val)}" ${
                item.mode === val ? "selected" : ""
              }>${escapeHtml(label)}</option>`
          )
          .join("");

        let perCableDisplayRaw = "";
        const numericPerCableKg = Number(item.perCableKg);
        if (Number.isFinite(numericPerCableKg)) {
          const converted = this.convertKgToDisplay(numericPerCableKg);
          perCableDisplayRaw = Number.isFinite(converted)
            ? converted.toFixed(this.getWeightInputDecimals())
            : "";
        }
        const perCableAttr = toAttrValue(perCableDisplayRaw);

        const repsValue = toAttrValue(toNumberString(item.reps));
        const parsedCables = Number(item.cables);
        const normalizedCables = Number.isFinite(parsedCables)
          ? Math.min(2, Math.max(1, parsedCables))
          : "";
        const cablesValue = toAttrValue(
          normalizedCables === "" ? "" : String(normalizedCables)
        );

        let progressionDisplayRaw = "";
        const numericProgressionKg = Number(item.progressionKg);
        if (Number.isFinite(numericProgressionKg)) {
          const convertedProgression =
            this.convertKgToDisplay(numericProgressionKg);
          progressionDisplayRaw = Number.isFinite(convertedProgression)
            ? convertedProgression.toFixed(this.getProgressionInputDecimals())
            : "";
        }
        const progressionAttr = toAttrValue(progressionDisplayRaw);

        const progressionMin = toAttrValue(this.convertKgToDisplay(-3));
        const progressionMax = toAttrValue(this.convertKgToDisplay(3));
        const perCableStep = unit === "lb" ? "1" : "0.5";
        const progressionStep = unit === "lb" ? "0.2" : "0.1";

        grid.innerHTML = `
          ${nameField}

          <div class="form-group">
            <label>Mode</label>
            <select onchange="app.updatePlanField(${i}, 'mode', parseInt(this.value))">
              ${modeOptions}
            </select>
          </div>

          <div class="form-group">
            <label>Weight per cable (${unit})</label>
            <input type="number" min="0" max="1000" step="${perCableStep}"
                   value="${perCableAttr}"
                   oninput="app.updatePlanPerCableDisplay(${i}, this.value)" />
          </div>

          <div class="form-group">
            <label>Cables</label>
            <input type="number" min="1" max="2" value="${cablesValue}" oninput="app.updatePlanField(${i}, 'cables', Math.min(2, Math.max(1, parseInt(this.value)||1)))" />
          </div>

          <div class="form-group">
            <label>Reps</label>
            <input type="number" min="0" max="100" value="${repsValue}" oninput="app.updatePlanField(${i}, 'reps', parseInt(this.value)||0)" />
          </div>

          ${setsField}

          <div class="form-group">
            <label>Progression (${unit} per rep)</label>
            <input type="number"
                   step="${progressionStep}"
                   min="${progressionMin}"
                   max="${progressionMax}"
                   value="${progressionAttr}"
                   oninput="app.updatePlanProgressionDisplay(${i}, this.value)" />
          </div>

          <div class="form-group">
            <label class="label-with-hint">
              <span>Intensity Technique</span>
              <i
                class="bi bi-info-circle"
                title="Optional finisher applied to the last set: Dropset, Rest-Pause, or Slow negatives."
                aria-label="Intensity technique help"
              ></i>
            </label>
            <select onchange="app.updatePlanField(${i}, 'intensity', this.value)">
              <option value="none" ${
                item.intensity === "none" ? "selected" : ""
              }>None (default)</option>
              <option value="dropset" ${
                item.intensity === "dropset" ? "selected" : ""
              }>Dropset</option>
              <option value="restpause" ${
                item.intensity === "restpause" ? "selected" : ""
              }>Rest-Pause</option>
              <option value="slownegatives" ${
                item.intensity === "slownegatives" ? "selected" : ""
              }>Slow negatives</option>
            </select>
          </div>

          ${restField}
          ${toggleFields}
        `;
      } else {
        // echo
        const levelOptions = [
          [EchoLevel.HARD, "Hard"],
          [EchoLevel.HARDER, "Harder"],
          [EchoLevel.HARDEST, "Hardest"],
          [EchoLevel.EPIC, "Epic"],
        ]
          .map(
            ([val, label]) =>
              `<option value="${toAttrValue(val)}" ${
                item.level === val ? "selected" : ""
              }>${escapeHtml(label)}</option>`
          )
          .join("");

        const eccentricValue = toAttrValue(toNumberString(item.eccentricPct));
        const targetRepsValue = toAttrValue(toNumberString(item.targetReps));

        grid.innerHTML = `
          ${nameField}

          <div class="form-group">
            <label>Level</label>
            <select onchange="app.updatePlanField(${i}, 'level', parseInt(this.value))">
              ${levelOptions}
            </select>
          </div>

          <div class="form-group">
            <label>Target Reps</label>
            <input type="number" min="0" max="30" value="${targetRepsValue}" oninput="app.updatePlanField(${i}, 'targetReps', parseInt(this.value)||0)" />
          </div>

          <div class="form-group">
            <label>Eccentric %</label>
            <input type="number" min="0" max="150" step="5" value="${eccentricValue}" oninput="app.updatePlanField(${i}, 'eccentricPct', parseInt(this.value)||0)" />
          </div>

          ${setsField}
          ${restField}
          ${toggleFields}
        `;
      }

      card.appendChild(grid);
      return card;
    };

    container.innerHTML = "";
    if (items.length === 0) {
      const empty = document.createElement("div");
      empty.style.color = "#6c757d";
      empty.style.fontSize = "0.9em";
      empty.style.textAlign = "center";
      empty.style.padding = "10px";
      empty.textContent = "No items yet — add an Exercise or Echo Mode.";
      container.appendChild(empty);
    } else {
      items.forEach((it, idx) => container.appendChild(makeRow(it, idx)));
    }
  },

  syncPlanNameInputTo(value) {
    if (typeof document === "undefined") {
      return;
    }
    const input = document.getElementById("planNameInput");
    if (!input) {
      return;
    }
    input.value = value || "";
  },

  /* =========================
     PLAN — UI ACTIONS
     ========================= */

  addPlanExercise() {
    if (!Array.isArray(this.planItems)) {
      this.planItems = [];
    }
    this.planItems.push(this.makeExerciseRow());
    this.renderPlanUI();
  },

  addPlanEcho() {
    if (!Array.isArray(this.planItems)) {
      this.planItems = [];
    }
    this.planItems.push(this.makeEchoRow());
    this.renderPlanUI();
  },

  buildPlanTimeline(items = this.planItems) {
    return window.PlanRunnerPrototype.buildPlanTimeline.call(this, items);
  },

  describePlanItem(item) {
    return window.PlanRunnerPrototype.describePlanItem.call(this, item);
  },

  formatDuration(ms) {
    return window.PlanRunnerPrototype.formatDuration.call(this, ms);
  },

  getPlanElapsedMs() {
    return window.PlanRunnerPrototype.getPlanElapsedMs.call(this);
  },

  startPlanElapsedTicker() {
    return window.PlanRunnerPrototype.startPlanElapsedTicker.call(this);
  },

  stopPlanElapsedTicker() {
    return window.PlanRunnerPrototype.stopPlanElapsedTicker.call(this);
  },

  updatePlanElapsedDisplay() {
    return window.PlanRunnerPrototype.updatePlanElapsedDisplay.call(this);
  },

  updatePlanControlsState() {
    return window.PlanRunnerPrototype.updatePlanControlsState.call(this);
  },

  togglePlanPause() {
    return window.PlanRunnerPrototype.togglePlanPause.call(this);
  },

  pausePlan() {
    return window.PlanRunnerPrototype.pausePlan.call(this);
  },

  resumePlan(options = {}) {
    return window.PlanRunnerPrototype.resumePlan.call(this, options);
  },

  async skipPlanForward() {
    return window.PlanRunnerPrototype.skipPlanForward.call(this);
  },

  async rewindPlan() {
    return window.PlanRunnerPrototype.rewindPlan.call(this);
  },

  async navigatePlan(delta) {
    return window.PlanRunnerPrototype.navigatePlan.call(this, delta);
  },

  _applyPlanNavigationTarget() {
    return window.PlanRunnerPrototype._applyPlanNavigationTarget.call(this);
  },

  trackPlanPauseMovement(sample) {
    return window.PlanRunnerPrototype.trackPlanPauseMovement.call(this, sample);
  },

  resetPlanToDefaults() {
    this.planItems = [
      {
        ...this.makeExerciseRow(),
        name: "Back Squat",
        mode: ProgramMode.OLD_SCHOOL,
        perCableKg: 15,
        reps: 8,
        sets: 3,
        restSec: 90,
        stopAtTop: true,
      },
      {
        ...this.makeEchoRow(),
        name: "Echo Finishers",
        level: EchoLevel.HARDER,
        eccentricPct: 120,
        targetReps: 2,
        sets: 2,
        restSec: 60,
      },
    ];
    this.renderPlanUI();
  },

  removePlanItem(index) {
    this.planItems.splice(index, 1);
    this.renderPlanUI();
  },

  movePlanItem(index, delta) {
    const j = index + delta;
    if (j < 0 || j >= this.planItems.length) return;
    const [row] = this.planItems.splice(index, 1);
    this.planItems.splice(j, 0, row);
    this.renderPlanUI();
  },

  updatePlanField(index, key, value) {
    const it = this.planItems[index];
    if (!it) return;
    it[key] = value;
    // If user toggled stopAtTop on an item, nothing live to do yet; applied when running that item.
  },

  updatePlanPerCableDisplay(index, displayVal) {
    const kg = this.convertDisplayToKg(parseFloat(displayVal));
    if (isNaN(kg)) return;
    this.planItems[index].perCableKg = Math.max(0, kg);
  },

  updatePlanProgressionDisplay(index, displayVal) {
    const kg = this.convertDisplayToKg(parseFloat(displayVal));
    if (isNaN(kg)) return;
    this.planItems[index].progressionKg = Math.max(-3, Math.min(3, kg));
  },

  handlePlanUnitPreferenceChange() {
    if (!Array.isArray(this.planItems) || this.planItems.length === 0) {
      return;
    }

    const planName = this._loadedPlanName;
    const changed = this.ensurePlanItemsRepresentUnit(
      this.planItems,
      this.weightUnit
    );

    if (!changed) {
      return;
    }

    if (planName) {
      this.savePlanLocally(planName, this.planItems);
      if (this.dropboxManager?.isConnected) {
        this.syncPlanToDropbox(planName, this.planItems, {
          silent: true,
          suppressError: true,
        });
      }
      const friendly = this.getFriendlyUnitLabel();
      this.addLogEntry(
        `Plan "${planName}" converted to ${friendly} to match your preference.`,
        "info"
      );
    }
  },

  startPlan() {
    return window.PlanRunnerPrototype.startPlan.call(this);
  },

  // Run the currently selected plan block (exercise or echo)
  // Uses the visible UI and calls startProgram()/startEcho() just like pressing the buttons.
  async _runCurrentPlanBlock() {
    return window.PlanRunnerPrototype._runCurrentPlanBlock.call(this);
  },

  // Decide next step after a block finishes: next set of same item, or next item.
  // Schedules rest and then calls _runCurrentPlanBlock() again.
  _planAdvance(completion) {
    return window.PlanRunnerPrototype._planAdvance.call(this, completion);
  },

  // Show a ring countdown, update “up next”, wire Skip/+30s, then call onDone()
  _beginRest(
    totalSec,
    onDone,
    labelText = "Next set",
    nextHtml = "",
    nextItemOrName = null
  ) {
    if (Number(totalSec) > 0) {
      this.playRestStartChime();
    }

    return window.PlanRunnerPrototype._beginRest.call(
      this,
      totalSec,
      onDone,
      labelText,
      nextHtml,
      nextItemOrName
    );
  },

  _startRestTimer(state) {
    return window.PlanRunnerPrototype._startRestTimer.call(this, state);
  },

  _stopRestTimer(state) {
    return window.PlanRunnerPrototype._stopRestTimer.call(this, state);
  },

  _tickRest(state, options = {}) {
    return window.PlanRunnerPrototype._tickRest.call(this, state, options);
  },

  _updateRestUI(state, options = {}) {
    return window.PlanRunnerPrototype._updateRestUI.call(this, state, options);
  },

  _pauseRestCountdown() {
    return window.PlanRunnerPrototype._pauseRestCountdown.call(this);
  },

  _resumeRestCountdown() {
    return window.PlanRunnerPrototype._resumeRestCountdown.call(this);
  },

  _clearRestState(options = {}) {
    return window.PlanRunnerPrototype._clearRestState.call(this, options);
  },

  _planFinish(options = {}) {
    return window.PlanRunnerPrototype._planFinish.call(this, options);
  },

  /* =========================
     PLAN — PERSISTENCE
     ========================= */

  getTodayMidnightUtcMs() {
    const now = new Date();
    return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  },

  getPlanNameCollator() {
    if (
      !this._planNameCollator &&
      typeof Intl !== "undefined" &&
      typeof Intl.Collator === "function"
    ) {
      this._planNameCollator = new Intl.Collator(undefined, {
        sensitivity: "base",
        numeric: true,
      });
    }
    return this._planNameCollator;
  },

  comparePlanNames(a, b) {
    const collator = this.getPlanNameCollator();
    if (collator) {
      const result = collator.compare(a || "", b || "");
      if (result !== 0) {
        return result;
      }
    }
    return (a || "").localeCompare(b || "");
  },

  parsePlanDateFromName(name) {
    if (typeof name !== "string") {
      return null;
    }
    const trimmed = name.trim();
    const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})\b/);
    if (!match) {
      return null;
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (
      !Number.isFinite(year) ||
      !Number.isFinite(month) ||
      !Number.isFinite(day)
    ) {
      return null;
    }
    const dateMs = Date.UTC(year, month - 1, day);
    if (!Number.isFinite(dateMs)) {
      return null;
    }
    const remainder = trimmed.slice(match[0].length).trim();
    return { name: trimmed, dateMs, remainder };
  },

  selectPlanNameForToday(names) {
    if (!Array.isArray(names) || names.length === 0) {
      return null;
    }

    const entries = names
      .map((planName) => {
        const parsed = this.parsePlanDateFromName(planName);
        return parsed ? { name: planName, parsed } : null;
      })
      .filter(Boolean);

    if (!entries.length) {
      const sorted = [...names].sort((a, b) => this.comparePlanNames(a, b));
      return sorted[0] || null;
    }

    const todayMs = this.getTodayMidnightUtcMs();
    const pastOrToday = entries.filter(
      (entry) => entry.parsed.dateMs <= todayMs
    );
    const pool = pastOrToday.length ? pastOrToday : entries;

    pool.sort((a, b) => {
      if (pastOrToday.length) {
        if (a.parsed.dateMs !== b.parsed.dateMs) {
          return b.parsed.dateMs - a.parsed.dateMs;
        }
      } else if (a.parsed.dateMs !== b.parsed.dateMs) {
        return a.parsed.dateMs - b.parsed.dateMs;
      }
      return this.comparePlanNames(a.name, b.name);
    });

    return pool[0]?.name || null;
  },

  ensurePlanItemSetData(item) {
    if (!item || typeof item !== "object") {
      return null;
    }
    if (!item.builderMeta || typeof item.builderMeta !== "object") {
      item.builderMeta = {};
    }
    if (
      !item.builderMeta.setData ||
      typeof item.builderMeta.setData !== "object"
    ) {
      item.builderMeta.setData = {};
    }
    return item.builderMeta.setData;
  },

  ensurePlanItemsRepresentUnit(items, unit) {
    if (!Array.isArray(items) || items.length === 0) {
      return false;
    }

    const normalizedUnit = unit === "lb" ? "lb" : "kg";
    const weightDecimals = this.getLoadDisplayDecimalsForUnit(normalizedUnit);
    const progressionDecimals =
      this.getProgressionDisplayDecimalsForUnit(normalizedUnit);
    const unitLabel = normalizedUnit === "lb" ? "LBS" : "KG";
    let mutated = false;

    for (const item of items) {
      if (!item || typeof item !== "object" || item.type !== "exercise") {
        continue;
      }

      const perCableKg = Number(item.perCableKg);
      if (Number.isFinite(perCableKg)) {
        const displayValue = this.convertKgToDisplay(
          perCableKg,
          normalizedUnit
        );
        if (Number.isFinite(displayValue)) {
          const formatted = displayValue.toFixed(weightDecimals);
          const setData = this.ensurePlanItemSetData(item);

          if (setData.weight !== formatted) {
            setData.weight = formatted;
            mutated = true;
          }
          if (setData.weightUnit !== unitLabel) {
            setData.weightUnit = unitLabel;
            mutated = true;
          }
        }
      }

      const progressionKg = Number(item.progressionKg);
      let formattedProgression = "";
      if (Number.isFinite(progressionKg)) {
        const progressionDisplay = this.convertKgToDisplay(
          progressionKg,
          normalizedUnit
        );
        if (Number.isFinite(progressionDisplay)) {
          formattedProgression =
            progressionDisplay.toFixed(progressionDecimals);
        }
      }

      if (item.progressionDisplay !== formattedProgression) {
        item.progressionDisplay = formattedProgression;
        mutated = true;
      }
      if (item.progressionUnit !== unitLabel) {
        item.progressionUnit = unitLabel;
        mutated = true;
      }

      const setData = this.ensurePlanItemSetData(item);
      if (setData.progression !== formattedProgression) {
        setData.progression = formattedProgression;
        mutated = true;
      }
      if (setData.progressionUnit !== unitLabel) {
        setData.progressionUnit = unitLabel;
        mutated = true;
      }
    }

    return mutated;
  },

  savePlanLocally(name, items) {
    if (!name) {
      return false;
    }
    try {
      localStorage.setItem(this.planKey(name), JSON.stringify(items ?? []));
      return true;
    } catch (error) {
      this.addLogEntry(
        `Failed to save plan "${name}" locally: ${error.message}`,
        "error"
      );
      return false;
    }
  },

  async syncPlanToDropbox(name, items, options = {}) {
    if (!this.dropboxManager?.isConnected || !name) {
      return;
    }

    const payload = JSON.parse(JSON.stringify(items ?? []));

    try {
      await this.dropboxManager.savePlan(name, payload);
      const remoteNames = new Set(this.getDropboxPlanNames());
      remoteNames.add(name);
      this.setDropboxPlanNames([...remoteNames]);
      if (!options.silent) {
        this.addLogEntry(`Plan "${name}" synced to Dropbox`, "success");
      }
    } catch (error) {
      this.addLogEntry(
        `Failed to sync plan "${name}" to Dropbox: ${error.message}`,
        "error"
      );
      if (!options.suppressError) {
        throw error;
      }
    }
  },

  plansKey() {
    return "vitruvian.plans.index";
  },
  planKey(name) {
    return `vitruvian.plan.${name}`;
  },
  dropboxPlansKey() {
    return "vitruvian.plans.dropboxIndex";
  },

  getAllPlanNames() {
    try {
      const raw = localStorage.getItem(this.plansKey());
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  },

  getDropboxPlanNames() {
    try {
      const raw = localStorage.getItem(this.dropboxPlansKey());
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  },

  setAllPlanNames(arr) {
    const names = Array.isArray(arr) ? Array.from(new Set(arr)) : [];
    names.sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: "base" })
    );
    try {
      localStorage.setItem(this.plansKey(), JSON.stringify(names));
    } catch {}
    return names;
  },

  setDropboxPlanNames(arr) {
    const names = Array.isArray(arr) ? Array.from(new Set(arr)) : [];
    names.sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: "base" })
    );
    try {
      localStorage.setItem(this.dropboxPlansKey(), JSON.stringify(names));
    } catch {}
    return names;
  },

  async ingestExternalPlan(name, items) {
    if (!name || !Array.isArray(items) || !items.length) {
      throw new Error("Invalid plan payload");
    }

    try {
      localStorage.setItem(this.planKey(name), JSON.stringify(items));
    } catch (error) {
      throw new Error("Unable to store plan locally");
    }

    const names = new Set(this.getAllPlanNames());
    names.add(name);
    this.setAllPlanNames([...names]);
    this.refreshPlanSelectNames();

    this.addLogEntry(`Stored plan "${name}" from Workout Builder`, "info");
  },

  setupPlanSelectAutoLoad() {
    if (typeof document === "undefined") {
      return;
    }

    const sel = document.getElementById("planSelect");
    if (!sel || sel.dataset.autoloadAttached === "true") {
      return;
    }

    sel.addEventListener("change", () => {
      if (!sel.value) {
        return;
      }
      this.loadSelectedPlan({ silentIfMissing: true });
    });

    sel.dataset.autoloadAttached = "true";
  },

  populatePlanSelect() {
    const sel = document.getElementById("planSelect");
    if (!sel) return;
    const names = this.getAllPlanNames();
    const previous = sel.value;
    sel.innerHTML = names.length
      ? names
          .map((n) => {
            const safe = escapeHtml(n);
            return `<option value="${safe}">${safe}</option>`;
          })
          .join("")
      : `<option value="">(no saved plans)</option>`;

    if (names.length > 0) {
      let nextValue = "";
      if (previous && names.includes(previous)) {
        nextValue = previous;
      } else if (
        this._preferredPlanSelection &&
        names.includes(this._preferredPlanSelection)
      ) {
        nextValue = this._preferredPlanSelection;
      } else {
        nextValue = this.selectPlanNameForToday(names) || names[0];
      }
      sel.value = nextValue;
    } else {
      sel.value = "";
    }

    this.setupPlanSelectAutoLoad();

    const activeName = sel.value;
    this._preferredPlanSelection = activeName || null;
    if (activeName) {
      if (activeName !== this._loadedPlanName) {
        this.loadSelectedPlan({ silentIfMissing: true, suppressLog: true });
      }
    } else {
      this._loadedPlanName = null;
      this.syncPlanNameInputTo("");
    }
  },

  refreshPlanSelectNames() {
    this.populatePlanSelect();
  },

  async saveCurrentPlan() {
    const nameInput = document.getElementById("planNameInput");
    const name = (nameInput?.value || "").trim();
    if (!name) {
      alert("Enter a plan name first.");
      return;
    }
    const normalized = this.ensurePlanItemsRepresentUnit(
      this.planItems,
      this.weightUnit
    );
    if (normalized) {
      this.addLogEntry(
        `Normalized plan data to ${this.getFriendlyUnitLabel()} before saving.`,
        "info"
      );
    }
    try {
      const saved = this.savePlanLocally(name, this.planItems);
      if (!saved) {
        alert("Could not save plan locally. See logs for details.");
        return;
      }
      const names = new Set(this.getAllPlanNames());
      names.add(name);
      this.setAllPlanNames([...names]);
      this.refreshPlanSelectNames();
      this.addLogEntry(
        `Saved plan "${name}" (${this.planItems.length} items)`,
        "success"
      );
      this._loadedPlanName = name;
      this._preferredPlanSelection = name;
      this.syncPlanNameInputTo(name);
    } catch (e) {
      alert(`Could not save plan: ${e.message}`);
      return;
    }

    if (this.dropboxManager?.isConnected) {
      try {
        await this.syncPlanToDropbox(name, this.planItems);
      } catch (error) {
        alert(`Plan saved locally, but Dropbox sync failed: ${error.message}`);
      }
    }
  },

  async loadSelectedPlan(options = {}) {
    const silentIfMissing = options?.silentIfMissing === true;
    const suppressLog = options?.suppressLog === true;
    const sel = document.getElementById("planSelect");
    const planName = sel?.value;
    if (!sel || !planName) {
      if (!silentIfMissing) {
        alert("No saved plan selected.");
      }
      return;
    }
    try {
      let raw = localStorage.getItem(this.planKey(planName));

      if (!raw && this.dropboxManager.isConnected) {
        await this.syncPlansFromDropbox({ silent: true });
        raw = localStorage.getItem(this.planKey(planName));
      }

      if (!raw) {
        if (!silentIfMissing) {
          alert("Saved plan not found.");
        }
        return;
      }
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch (err) {
        throw new Error(
          `Saved plan "${planName}" could not be parsed: ${err.message}`
        );
      }
      this.planItems = Array.isArray(parsed) ? parsed : [];
      this._loadedPlanName = planName;
      this._preferredPlanSelection = planName;
      this.syncPlanNameInputTo(planName);

      const inferredUnit = this.inferPlanWeightUnit(this.planItems);
      const normalizedPlanUnit =
        inferredUnit === "lb" || inferredUnit === "kg" ? inferredUnit : null;

      if (normalizedPlanUnit && normalizedPlanUnit !== this.weightUnit) {
        this.setWeightUnit(normalizedPlanUnit, { force: true });
        if (!suppressLog) {
          const friendly = this.getFriendlyUnitLabel(normalizedPlanUnit);
          this.addLogEntry(
            `Switched to ${friendly} to match plan "${planName}".`,
            "info"
          );
        }
      }

      const normalized = this.ensurePlanItemsRepresentUnit(
        this.planItems,
        this.weightUnit
      );
      if (normalized) {
        this.savePlanLocally(planName, this.planItems);
        if (this.dropboxManager?.isConnected) {
          this.syncPlanToDropbox(planName, this.planItems, {
            silent: true,
            suppressError: true,
          });
        }
        this.addLogEntry(
          `Normalized plan units to ${this.getFriendlyUnitLabel()}.`,
          "info"
        );
      }
      this.renderPlanUI();
      if (!suppressLog) {
        this.addLogEntry(`Loaded plan "${planName}"`, "success");
      }
    } catch (e) {
      if (!silentIfMissing) {
        alert(`Could not load plan: ${e.message}`);
      }
    }
  },

  async deleteSelectedPlan() {
    const sel = document.getElementById("planSelect");
    if (!sel || !sel.value) {
      alert("No saved plan selected.");
      return;
    }
    const name = sel.value;

    if (
      typeof window !== "undefined" &&
      !window.confirm(`Delete plan "${name}"? This action cannot be undone.`)
    ) {
      this.addLogEntry(`Plan deletion for "${name}" cancelled by user`, "info");
      return;
    }

    const currentNames = this.getAllPlanNames();
    const remaining = currentNames.filter((n) => n !== name);

    if (this.dropboxManager?.isConnected) {
      try {
        await this.dropboxManager.deletePlan(name);
        const remainingRemote = new Set(this.getDropboxPlanNames());
        remainingRemote.delete(name);
        this.setDropboxPlanNames([...remainingRemote]);
        this.addLogEntry(`Deleted plan "${name}" from Dropbox`, "info");
      } catch (error) {
        this.addLogEntry(
          `Failed to delete plan "${name}" from Dropbox: ${error.message}`,
          "error"
        );
      }
    }

    try {
      localStorage.removeItem(this.planKey(name));
      this.setAllPlanNames(remaining);
      this.refreshPlanSelectNames();
      this.addLogEntry(`Deleted plan "${name}"`, "info");
    } catch (e) {
      alert(`Could not delete plan: ${e.message}`);
    }
  },

  };

  root.VitruvianPlanBuilderPrototype = PlanBuilderPrototype;
})(typeof window !== "undefined" ? window : globalThis);
