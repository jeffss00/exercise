(function (global) {
  const root = typeof global === "undefined" ? globalThis : global;
  const shared = root.VitruvianAppShared || {};
  const {
    LB_PER_KG = 2.2046226218488,
    MIN_ACTIVE_CABLE_RANGE = 35,
    AUTO_STOP_RANGE_THRESHOLD = 50,
  } = shared;

  const WorkoutPrototype = {
    setupLiveWeightAdjuster() {
      const increase = document.getElementById("weightAdjusterIncrease");
      const decrease = document.getElementById("weightAdjusterDecrease");
      const weightInput = document.getElementById("weight");

      if (weightInput) {
        const existingDisplay = parseFloat(weightInput.value);
        const existingKg = this.convertDisplayToKg(existingDisplay);
        if (!Number.isFinite(existingDisplay) || !Number.isFinite(existingKg)) {
          weightInput.value = this.formatWeightValue(
            this.defaultPerCableKg,
            this.getWeightInputDecimals()
          );
          this._weightInputKg = this.defaultPerCableKg;
        } else {
          this._weightInputKg = existingKg;
        }

        weightInput.addEventListener("input", () => {
          this.updateLiveWeightDisplay();
        });
        weightInput.addEventListener("change", () => {
          const displayValue = parseFloat(weightInput.value);
          const kgValue = this.convertDisplayToKg(displayValue);
          if (Number.isFinite(kgValue)) {
            this._weightInputKg = kgValue;
          }
          this.updateLiveWeightDisplay();
        });
      }

      if (!increase || !decrease) {
        this.updateLiveWeightDisplay();
        return;
      }

      const bindHold = (element, direction) => {
        const start = (event) => {
          if (event && event.button !== undefined && event.button !== 0) {
            return;
          }
          if (event) {
            event.preventDefault();
            if (
              typeof event.pointerId === "number" &&
              typeof element.setPointerCapture === "function"
            ) {
              try {
                element.setPointerCapture(event.pointerId);
              } catch (error) {
                // Ignore capture errors (e.g., unsupported browsers)
              }
            }
          }
          this.startLiveWeightHold(direction);
        };

        const stop = (event) => {
          if (
            event &&
            typeof event.pointerId === "number" &&
            typeof element.releasePointerCapture === "function"
          ) {
            try {
              element.releasePointerCapture(event.pointerId);
            } catch (error) {
              // Ignore release errors
            }
          }
          this.stopLiveWeightHold();
        };

        element.addEventListener("pointerdown", start);
        element.addEventListener("pointerup", stop);
        element.addEventListener("pointerleave", stop);
        element.addEventListener("pointercancel", stop);
        element.addEventListener("lostpointercapture", stop);
        element.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            this.adjustLiveWeight(direction, { repeat: false });
          }
        });
      };

      bindHold(increase, 1);
      bindHold(decrease, -1);

      window.addEventListener("pointerup", () => {
        this.stopLiveWeightHold();
      });

      this.updateLiveWeightDisplay();
    },

    setupWorkingCounterControls() {
      if (this._workingCounterControlsBound) {
        this.updateWorkingCounterControlsState();
        return;
      }

      const decreaseBtn =
        this._workingCounterDecreaseBtn ||
        document.getElementById("workingCounterDecrease");
      const increaseBtn =
        this._workingCounterIncreaseBtn ||
        document.getElementById("workingCounterIncrease");

      this._workingCounterDecreaseBtn = decreaseBtn || null;
      this._workingCounterIncreaseBtn = increaseBtn || null;

      const bindHold = (button, direction) => {
        if (!button) {
          return;
        }

        const start = (event) => {
          if (event && event.button !== undefined && event.button !== 0) {
            return;
          }
          if (event) {
            event.preventDefault();
            if (
              typeof event.pointerId === "number" &&
              typeof button.setPointerCapture === "function"
            ) {
              try {
                button.setPointerCapture(event.pointerId);
              } catch (error) {
                /* no-op */
              }
            }
          }
          this.startWorkingTargetHold(direction);
        };

        const stop = (event) => {
          if (
            event &&
            typeof event.pointerId === "number" &&
            typeof button.releasePointerCapture === "function"
          ) {
            try {
              button.releasePointerCapture(event.pointerId);
            } catch (error) {
              /* no-op */
            }
          }
          this.stopWorkingTargetHold();
        };

        button.addEventListener("pointerdown", start);
        button.addEventListener("pointerup", stop);
        button.addEventListener("pointerleave", stop);
        button.addEventListener("pointercancel", stop);
        button.addEventListener("lostpointercapture", stop);
        button.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            this.adjustWorkingTarget(direction, { repeat: false });
          }
        });
      };

      bindHold(decreaseBtn, -1);
      bindHold(increaseBtn, 1);

      window.addEventListener("pointerup", () => {
        this.stopWorkingTargetHold();
      });

      this._workingCounterControlsBound = true;
      this.updateWorkingCounterControlsState();
    },

    startWorkingTargetHold(direction) {
      if (!this.currentWorkout) {
        return;
      }

      this.stopWorkingTargetHold();

      this.adjustWorkingTarget(direction, { repeat: false });

      const run = () => {
        this._workingTargetHoldTimer = window.setTimeout(() => {
          this.adjustWorkingTarget(direction, { repeat: true });
          run();
        }, 200);
      };

      this._workingTargetHoldTimer = window.setTimeout(run, 400);
    },

    stopWorkingTargetHold() {
      if (this._workingTargetHoldTimer !== null) {
        window.clearTimeout(this._workingTargetHoldTimer);
        this._workingTargetHoldTimer = null;
      }
    },

    adjustWorkingTarget(direction, options = {}) {
      if (!this.currentWorkout) {
        return null;
      }

      const step = Number(direction) > 0 ? 1 : -1;
      if (step === 0) {
        return null;
      }

      let nextTarget = Number.isFinite(this.targetReps)
        ? this.targetReps + step
        : step;
      const maxTarget = 100;
      const minimumTarget = this.isJustLiftMode ? 0 : 1;
      const lowerBound = Math.max(minimumTarget, this.workingReps);

      if (nextTarget > maxTarget) {
        nextTarget = maxTarget;
      }
      if (nextTarget < lowerBound) {
        nextTarget = lowerBound;
      }

      if (nextTarget === this.targetReps) {
        return null;
      }

      this.targetReps = nextTarget;
      if (this.currentWorkout && typeof this.currentWorkout === "object") {
        this.currentWorkout.targetReps = nextTarget;
      }

      this.updateRepCounters();

      this.syncProgramTargetReps(nextTarget, options);

      if (!options.repeat) {
        this.addLogEntry(
          `Adjusted target working reps to ${this.targetReps}`,
          "info"
        );
      }

      return this.targetReps;
    },

    async syncProgramTargetReps(nextTarget, options = {}) {
      const silent = !!options.repeat;

      if (
        !this.device ||
        !this.device.isConnected ||
        !this.currentWorkout ||
        !this.currentProgramParams ||
        this.isJustLiftMode
      ) {
        return;
      }

      if (!Number.isFinite(nextTarget) || nextTarget <= 0) {
        return;
      }

      try {
        const updatedParams = {
          ...this.currentProgramParams,
          reps: nextTarget,
        };
        await this.device.updateProgramTargetReps(updatedParams, { silent });
        this.currentProgramParams = updatedParams;
        this._lastTargetSyncError = null;
      } catch (error) {
        const message = `Failed to sync target reps to device: ${error.message}`;
        if (!silent || this._lastTargetSyncError !== message) {
          this.addLogEntry(message, "error");
          this._lastTargetSyncError = message;
        }
      }
    },

    async syncProgramWeight(nextPerCableKg, options = {}) {
      const silent = !!options.repeat;

      if (
        !this.device ||
        !this.device.isConnected ||
        !this.currentWorkout ||
        !this.currentProgramParams
      ) {
        return;
      }

      if (!Number.isFinite(nextPerCableKg)) {
        return;
      }

      const clamped = Math.min(100, Math.max(0, nextPerCableKg));
      const effectiveKg = clamped + 10;
      const displayUnit =
        this.currentProgramParams.displayUnit || this.getUnitLabel();
      const perCableDisplay = this.convertKgToDisplay(clamped, displayUnit);
      const effectiveDisplay = this.convertKgToDisplay(
        effectiveKg,
        displayUnit
      );
      const updatedParams = {
        ...this.currentProgramParams,
        perCableKg: clamped,
        perCableDisplay,
        effectiveKg,
        effectiveDisplay,
      };

      try {
        await this.device.updateProgramWeights(updatedParams, { silent });
        this.currentProgramParams = updatedParams;
        this._lastWeightSyncError = null;
      } catch (error) {
        const message = `Failed to sync target weight to device: ${error.message}`;
        if (!silent || this._lastWeightSyncError !== message) {
          this.addLogEntry(message, "error");
          this._lastWeightSyncError = message;
        }
      }
    },

    updateWorkingCounterControlsState() {
      const disabled = !this.currentWorkout;
      if (this._workingCounterDecreaseBtn) {
        this._workingCounterDecreaseBtn.disabled = disabled;
      }
      if (this._workingCounterIncreaseBtn) {
        this._workingCounterIncreaseBtn.disabled = disabled;
      }
    },

    ensureWorkoutStartTime() {
      if (this.currentWorkout && !this.currentWorkout.startTime) {
        this.currentWorkout.startTime = new Date();
        this.addLogEntry("Workout timer started at first warmup rep", "info");
      }
    },

    startLiveWeightHold(direction) {
      this.stopLiveWeightHold();
      this._weightAdjustDirection = direction;
      this._weightHoldStartTime =
        typeof performance !== "undefined" ? performance.now() : Date.now();
      this._weightHoldRepeats = 0;

      const initial = this.getWeightHoldDynamics(0);
      this.adjustLiveWeight(direction, {
        repeat: false,
        holdElapsedMs: 0,
        holdStepMultiplier: initial.stepMultiplier,
      });
      this._weightHoldRepeats = 1;

      const run = () => {
        const now =
          typeof performance !== "undefined" ? performance.now() : Date.now();
        const elapsed = this._weightHoldStartTime
          ? now - this._weightHoldStartTime
          : 0;
        const dynamics = this.getWeightHoldDynamics(elapsed);
        this._weightAdjustTimer = window.setTimeout(() => {
          this.adjustLiveWeight(direction, {
            repeat: true,
            holdElapsedMs: elapsed,
            holdStepMultiplier: dynamics.stepMultiplier,
          });
          this._weightHoldRepeats += 1;
          run();
        }, dynamics.interval);
      };

      this._weightAdjustTimer = window.setTimeout(run, initial.interval);
    },

    stopLiveWeightHold() {
      if (this._weightAdjustTimer !== null) {
        window.clearTimeout(this._weightAdjustTimer);
        this._weightAdjustTimer = null;
      }
      this._weightAdjustDirection = 0;
      this._weightHoldStartTime = null;
      this._weightHoldRepeats = 0;
    },

    adjustLiveWeight(direction, options = {}) {
      const stepMultiplier =
        Number.isFinite(options.holdStepMultiplier) &&
        options.holdStepMultiplier > 0
          ? options.holdStepMultiplier
          : 1;
      const stepDisplay = 0.1 * stepMultiplier;
      const stepKg = this.convertDisplayToKg(stepDisplay);

      const maxKg = 100;
      const minKg = 0;

      let baseKg = this.getCurrentPerCableWeightKg();
      if (!Number.isFinite(baseKg)) {
        baseKg = 0;
      }

      let nextKg = baseKg + direction * stepKg;
      if (nextKg > maxKg) nextKg = maxKg;
      if (nextKg < minKg) nextKg = minKg;

      if (Math.abs(nextKg - baseKg) < 1e-6) {
        return null;
      }

      if (this.currentWorkout && typeof this.currentWorkout === "object") {
        if (!Number.isFinite(this.currentWorkout.originalWeightKg)) {
          this.currentWorkout.originalWeightKg = baseKg;
        }
        this.currentWorkout.weightKg = nextKg;
        this.currentWorkout.adjustedWeightKg = nextKg;
      }

      this._weightInputKg = nextKg;

      const weightInput = document.getElementById("weight");
      if (weightInput) {
        weightInput.value = this.formatWeightValue(
          nextKg,
          this.getWeightInputDecimals()
        );
      }

      this.updateLiveWeightDisplay();
      this.playWeightAdjustChirp(direction, options);
      this.syncProgramWeight(nextKg, options);

      if (!options.repeat) {
        this.addLogEntry(
          `Adjusted live weight to ${this.formatWeightWithUnit(nextKg)}`,
          "info"
        );
      }

      return nextKg;
    },

    getCurrentPerCableWeightKg() {
      if (this.currentWorkout && typeof this.currentWorkout === "object") {
        const value = Number(this.currentWorkout.weightKg);
        if (Number.isFinite(value)) {
          return value;
        }
      }

      const weightInput = document.getElementById("weight");
      if (weightInput) {
        const raw = parseFloat(weightInput.value);
        const kg = this.convertDisplayToKg(raw);
        if (Number.isFinite(kg)) {
          this._weightInputKg = kg;
          return kg;
        }
      }

      if (Number.isFinite(this._weightInputKg)) {
        return this._weightInputKg;
      }

      return this.defaultPerCableKg;
    },

    updateLiveWeightDisplay(sample = this.currentSample) {
      const valueEl = document.getElementById("liveWeightValue");
      const unitEl = document.getElementById("liveWeightUnit");
      const weightInput = document.getElementById("weight");
      if (!valueEl || !unitEl) {
        return;
      }

      const normalizedSample = this.normalizeSampleForDisplay(sample);

      const isEchoWorkout =
        this.currentWorkout &&
        (this.currentWorkout.itemType === "echo" ||
          (typeof this.currentWorkout.mode === "string" &&
            this.currentWorkout.mode.toLowerCase().includes("echo")));

      if (isEchoWorkout) {
        const loadA = Number(normalizedSample?.loadA);
        const loadB = Number(normalizedSample?.loadB);
        const hasLoadSample = Number.isFinite(loadA) || Number.isFinite(loadB);
        const totalKg =
          (Number.isFinite(loadA) ? loadA : 0) +
          (Number.isFinite(loadB) ? loadB : 0);

        if (hasLoadSample) {
          valueEl.textContent = this.convertKgToDisplay(totalKg).toFixed(
            this.getLoadDisplayDecimals()
          );
        } else {
          valueEl.textContent = "-";
        }

        unitEl.textContent = this.getUnitLabel();
        return;
      }

      const currentKg = this.getCurrentPerCableWeightKg();
      if (Number.isFinite(currentKg)) {
        valueEl.textContent = this.convertKgToDisplay(currentKg).toFixed(
          this.getWeightInputDecimals()
        );
        if (weightInput && weightInput !== document.activeElement) {
          weightInput.value = this.formatWeightValue(
            currentKg,
            this.getWeightInputDecimals()
          );
        }
      } else {
        const fallbackKg = this.defaultPerCableKg;
        const fallbackDisplay = this.convertKgToDisplay(fallbackKg).toFixed(
          this.getWeightInputDecimals()
        );
        valueEl.textContent = fallbackDisplay;
        if (
          weightInput &&
          weightInput !== document.activeElement &&
          (!weightInput.value || Number.isNaN(parseFloat(weightInput.value)))
        ) {
          weightInput.value = fallbackDisplay;
        }
        this._weightInputKg = fallbackKg;
      }

      unitEl.textContent = this.getUnitLabel();
    },

    getCableRange(cable) {
      const min = cable === "A" ? this.minRepPosA : this.minRepPosB;
      const max = cable === "A" ? this.maxRepPosA : this.maxRepPosB;

      if (!Number.isFinite(min) || !Number.isFinite(max)) {
        return null;
      }

      return Math.abs(max - min);
    },

    isCableActiveForLoad(cable) {
      const range = this.getCableRange(cable);
      if (range === null) {
        return null;
      }
      return range >= MIN_ACTIVE_CABLE_RANGE;
    },

    getCableLoadForSample(sample, cable) {
      if (!sample) {
        return 0;
      }
      const key = cable === "A" ? "loadA" : "loadB";
      const raw = Number(sample?.[key]);
      if (!Number.isFinite(raw)) {
        return 0;
      }

      const active = this.isCableActiveForLoad(cable);
      if (active === false) {
        return 0;
      }

      return raw;
    },

    normalizeSampleForDisplay(sample = this.currentSample) {
      if (!sample) {
        return {
          timestamp: new Date(),
          loadA: 0,
          loadB: 0,
          posA: 0,
          posB: 0,
        };
      }

      return {
        ...sample,
        loadA: this.getCableLoadForSample(sample, "A"),
        loadB: this.getCableLoadForSample(sample, "B"),
      };
    },

    renderLoadDisplays(sample) {
      const decimals = this.getLoadDisplayDecimals();
      const unitLabel = this.getUnitLabel();
      const safeSample = this.normalizeSampleForDisplay(sample);

      const formatLoad = (kg) => {
        if (kg === null || kg === undefined || isNaN(kg)) {
          return `- <span class="stat-unit">${unitLabel}</span>`;
        }
        const value = this.convertKgToDisplay(kg).toFixed(decimals);
        return `${value} <span class="stat-unit">${unitLabel}</span>`;
      };

      const loadAEl = document.getElementById("loadA");
      if (loadAEl) {
        loadAEl.innerHTML = formatLoad(safeSample.loadA);
      }

      const loadBEl = document.getElementById("loadB");
      if (loadBEl) {
        loadBEl.innerHTML = formatLoad(safeSample.loadB);
      }

      const totalEl = document.getElementById("totalLoad");
      if (totalEl) {
        const totalKg = (safeSample.loadA || 0) + (safeSample.loadB || 0);
        totalEl.innerHTML = formatLoad(totalKg);
      }

      this.updatePersonalBestDisplay();
    },

    mixHexColors(colorA, colorB, ratio) {
      const clamp = (value) => Math.max(0, Math.min(1, value));
      const normalize = (hex) => {
        let cleaned =
          typeof hex === "string" ? hex.trim().replace("#", "") : "";
        if (cleaned.length === 3) {
          cleaned = cleaned
            .split("")
            .map((ch) => ch + ch)
            .join("");
        }
        if (cleaned.length !== 6) {
          return { r: 0, g: 0, b: 0 };
        }
        const value = parseInt(cleaned, 16);
        return {
          r: (value >> 16) & 0xff,
          g: (value >> 8) & 0xff,
          b: value & 0xff,
        };
      };

      const a = normalize(colorA);
      const b = normalize(colorB);
      const weight = clamp(ratio);
      const inverse = 1 - weight;

      const toHex = (value) => {
        const clamped = Math.round(Math.max(0, Math.min(255, value)));
        return clamped.toString(16).padStart(2, "0");
      };

      const red = a.r * inverse + b.r * weight;
      const green = a.g * inverse + b.g * weight;
      const blue = a.b * inverse + b.b * weight;

      return `#${toHex(red)}${toHex(green)}${toHex(blue)}`;
    },

    applyPositionBarColor(barElement, position, min, max) {
      if (!barElement) {
        return;
      }

      const fallback = "linear-gradient(180deg, #ff6b6b 0%, #228be6 100%)";
      if (
        !Number.isFinite(position) ||
        !Number.isFinite(min) ||
        !Number.isFinite(max)
      ) {
        barElement.style.background = fallback;
        barElement.style.boxShadow = "";
        return;
      }

      const lower = Math.min(min, max);
      const upper = Math.max(min, max);
      const span = upper - lower;
      if (!Number.isFinite(span) || span <= 0) {
        barElement.style.background = fallback;
        barElement.style.boxShadow = "";
        return;
      }

      const blue = "#228be6";
      const red = "#ff6b6b";
      const green = "#51cf66";

      let ratio = (position - lower) / span;
      if (!Number.isFinite(ratio)) {
        ratio = 0;
      }
      ratio = Math.max(0, Math.min(1, ratio));

      let topColor = this.mixHexColors(red, blue, 1 - ratio);
      let boxShadow = "0 0 10px rgba(255, 107, 107, 0.35)";

      if (ratio >= 0.97) {
        topColor = green;
        boxShadow = "0 0 16px rgba(81, 207, 102, 0.55)";
      } else if (ratio <= 0.03) {
        topColor = blue;
        boxShadow = "0 0 14px rgba(34, 139, 230, 0.45)";
      }

      const gradient = `linear-gradient(180deg, ${topColor} 0%, ${blue} 100%)`;
      barElement.style.background = gradient;
      barElement.style.boxShadow = boxShadow;
    },

    updatePositionBarColors(sample) {
      const barA = document.getElementById("barA");
      const barB = document.getElementById("barB");

      const posA =
        sample && Number.isFinite(sample.posA) ? Number(sample.posA) : null;
      const posB =
        sample && Number.isFinite(sample.posB) ? Number(sample.posB) : null;

      this.applyPositionBarColor(barA, posA, this.minRepPosA, this.maxRepPosA);
      this.applyPositionBarColor(barB, posB, this.minRepPosB, this.maxRepPosB);
    },

    resetRepCountersToEmpty() {
      this.warmupReps = 0;
      this.workingReps = 0;
      this.currentWorkout = null;
      this.clearPersonalRecordCandidate();
      this.stopWorkingTargetHold();
      this.updateLiveWeightDisplay();
      this.updatePersonalBestDisplay();
      this.topPositionsA = [];
      this.bottomPositionsA = [];
      this.topPositionsB = [];
      this.bottomPositionsB = [];
      this.minRepPosA = null;
      this.maxRepPosA = null;
      this.minRepPosB = null;
      this.maxRepPosB = null;
      this.minRepPosARange = null;
      this.maxRepPosARange = null;
      this.minRepPosBRange = null;
      this.maxRepPosBRange = null;
      this.autoStopStartTime = null;
      this.isJustLiftMode = false;
      this.lastTopCounter = undefined;
      this.updateRepCounters();
      this.updateCurrentSetLabel();
      this.updatePlanSetIndicator();
      this.updateWorkingCounterControlsState();

      const weightCircle = document.getElementById("weightAdjusterCircle");
      const autoStopIndicator = document.getElementById("autoStopIndicator");
      if (weightCircle) {
        weightCircle.classList.remove(
          "auto-stop-active",
          "auto-stop-available"
        );
      }
      if (autoStopIndicator) {
        autoStopIndicator.setAttribute("aria-hidden", "true");
      }
      this.updateAutoStopUI(0);
      this.updateStopButtonState();
      this.updatePositionBarColors(null);
    },

    updateRepCounters() {
      const warmupEl =
        this._warmupCounterEl || document.getElementById("warmupCounter");
      if (warmupEl) {
        this._warmupCounterEl = warmupEl;
        if (this.currentWorkout) {
          warmupEl.textContent = `${this.warmupReps}/${this.warmupTarget}`;
        } else {
          warmupEl.textContent = "-/3";
        }
      }

      const workingEl =
        this._workingCounterEl || document.getElementById("workingCounter");
      if (workingEl) {
        this._workingCounterEl = workingEl;
        if (this.currentWorkout) {
          if (this.targetReps > 0) {
            workingEl.textContent = `${this.workingReps}/${this.targetReps}`;
          } else {
            workingEl.textContent = `${this.workingReps}`;
          }
        } else {
          workingEl.textContent = "-/-";
        }
      }
    },

    updatePlanSetIndicator() {
      const els = this._planIndicatorEls;
      if (!els || !els.container || !els.name || !els.set || !els.reps) {
        return;
      }

      if (
        !this.planActive ||
        !Array.isArray(this.planTimeline) ||
        this.planTimeline.length === 0
      ) {
        els.container.classList.add("is-hidden");
        els.name.textContent = "";
        els.set.textContent = "";
        els.reps.textContent = "";
        return;
      }

      let entry = this._activePlanEntry || null;
      if (!entry && this.planTimelineIndex < this.planTimeline.length) {
        entry = this.planTimeline[this.planTimelineIndex];
      }

      const item = entry ? this.planItems?.[entry.itemIndex] : null;
      if (!entry || !item) {
        els.container.classList.add("is-hidden");
        els.name.textContent = "";
        els.set.textContent = "";
        els.reps.textContent = "";
        return;
      }

      const name =
        item.name || (item.type === "echo" ? "Echo Mode" : "Exercise");
      els.name.textContent = name;

      const totalSets = Math.max(1, Number(item.sets) || 1);
      els.set.textContent = `Set ${entry.set} of ${totalSets}`;

      const planReps = Number(item.reps);
      const unlimited =
        item.type === "echo" ||
        Boolean(item.justLift) ||
        (Number.isFinite(planReps) && planReps <= 0) ||
        !Number.isFinite(planReps);
      let repsText = "";
      if (unlimited) {
        repsText = "Unlimited reps";
      } else if (planReps > 0) {
        repsText = `${planReps} reps`;
      }
      els.reps.textContent = repsText ? `• ${repsText}` : "";
      els.container.classList.remove("is-hidden");
    },

    updateCurrentSetLabel() {
      if (typeof document === "undefined") {
        return;
      }

      const label = document.getElementById("currentSetName");
      if (!label) {
        return;
      }

      if (
        this.planActive &&
        this.planCursor &&
        this.planItems[this.planCursor.index]
      ) {
        const planItem = this.planItems[this.planCursor.index];
        label.textContent =
          planItem.name ||
          (planItem.type === "echo" ? "Echo Mode" : "Plan Set");
        return;
      }

      if (this.currentWorkout) {
        if (this.currentWorkout.setName) {
          label.textContent = this.currentWorkout.setName;
        } else {
          label.textContent = "Live Set";
        }
        return;
      }

      label.textContent = "\u00a0";
    },

    updateRangeIndicators() {
      const rangeMinA = document.getElementById("rangeMinA");
      const rangeMaxA = document.getElementById("rangeMaxA");
      const rangeMinB = document.getElementById("rangeMinB");
      const rangeMaxB = document.getElementById("rangeMaxB");
      const rangeBandMinA = document.getElementById("rangeBandMinA");
      const rangeBandMaxA = document.getElementById("rangeBandMaxA");
      const rangeBandMinB = document.getElementById("rangeBandMinB");
      const rangeBandMaxB = document.getElementById("rangeBandMaxB");

      if (
        this.minRepPosA !== null &&
        this.maxRepPosA !== null &&
        rangeMinA &&
        rangeMaxA
      ) {
        const minPctA = Math.min((this.minRepPosA / this.maxPos) * 100, 100);
        const maxPctA = Math.min((this.maxRepPosA / this.maxPos) * 100, 100);

        rangeMinA.style.bottom = `${minPctA}%`;
        rangeMaxA.style.bottom = `${maxPctA}%`;
        rangeMinA.classList.add("visible");
        rangeMaxA.classList.add("visible");

        if (this.minRepPosARange && rangeBandMinA) {
          const minRangeMinPct = Math.min(
            (this.minRepPosARange.min / this.maxPos) * 100,
            100
          );
          const minRangeMaxPct = Math.min(
            (this.minRepPosARange.max / this.maxPos) * 100,
            100
          );
          const bandHeight = minRangeMaxPct - minRangeMinPct;
          rangeBandMinA.style.bottom = `${minRangeMinPct}%`;
          rangeBandMinA.style.height = `${bandHeight}%`;
          rangeBandMinA.classList.add("visible");
        }

        if (this.maxRepPosARange && rangeBandMaxA) {
          const maxRangeMinPct = Math.min(
            (this.maxRepPosARange.min / this.maxPos) * 100,
            100
          );
          const maxRangeMaxPct = Math.min(
            (this.maxRepPosARange.max / this.maxPos) * 100,
            100
          );
          const bandHeight = maxRangeMaxPct - maxRangeMinPct;
          rangeBandMaxA.style.bottom = `${maxRangeMinPct}%`;
          rangeBandMaxA.style.height = `${bandHeight}%`;
          rangeBandMaxA.classList.add("visible");
        }
      } else {
        rangeMinA?.classList.remove("visible");
        rangeMaxA?.classList.remove("visible");
        rangeBandMinA?.classList.remove("visible");
        rangeBandMaxA?.classList.remove("visible");
      }

      if (
        this.minRepPosB !== null &&
        this.maxRepPosB !== null &&
        rangeMinB &&
        rangeMaxB
      ) {
        const minPctB = Math.min((this.minRepPosB / this.maxPos) * 100, 100);
        const maxPctB = Math.min((this.maxRepPosB / this.maxPos) * 100, 100);

        rangeMinB.style.bottom = `${minPctB}%`;
        rangeMaxB.style.bottom = `${maxPctB}%`;
        rangeMinB.classList.add("visible");
        rangeMaxB.classList.add("visible");

        if (this.minRepPosBRange && rangeBandMinB) {
          const minRangeMinPct = Math.min(
            (this.minRepPosBRange.min / this.maxPos) * 100,
            100
          );
          const minRangeMaxPct = Math.min(
            (this.minRepPosBRange.max / this.maxPos) * 100,
            100
          );
          const bandHeight = minRangeMaxPct - minRangeMinPct;
          rangeBandMinB.style.bottom = `${minRangeMinPct}%`;
          rangeBandMinB.style.height = `${bandHeight}%`;
          rangeBandMinB.classList.add("visible");
        }

        if (this.maxRepPosBRange && rangeBandMaxB) {
          const maxRangeMinPct = Math.min(
            (this.maxRepPosBRange.min / this.maxPos) * 100,
            100
          );
          const maxRangeMaxPct = Math.min(
            (this.maxRepPosBRange.max / this.maxPos) * 100,
            100
          );
          const bandHeight = maxRangeMaxPct - maxRangeMinPct;
          rangeBandMaxB.style.bottom = `${maxRangeMinPct}%`;
          rangeBandMaxB.style.height = `${bandHeight}%`;
          rangeBandMaxB.classList.add("visible");
        }
      } else {
        rangeMinB?.classList.remove("visible");
        rangeMaxB?.classList.remove("visible");
        rangeBandMinB?.classList.remove("visible");
        rangeBandMaxB?.classList.remove("visible");
      }
    },

    updateStopButtonState() {
      const stopBtn = document.getElementById("stopBtn");
      if (!stopBtn) {
        return;
      }

      const isConnected = this.device && this.device.isConnected;
      const hasActiveWorkout = this.currentWorkout !== null;

      if (!isConnected || !hasActiveWorkout) {
        stopBtn.style.opacity = "0.5";
        let tooltip = "";
        if (!isConnected && !hasActiveWorkout) {
          tooltip =
            "Device disconnected and no workout active, but you can still send a stop request if you think this is not right";
        } else if (!isConnected) {
          tooltip =
            "Device disconnected, but you can still send a stop request if you think this is not right";
        } else {
          tooltip =
            "No workout active, but you can still send a stop request if you think this is not right";
        }
        stopBtn.title = tooltip;
      } else {
        stopBtn.style.opacity = "1";
        stopBtn.title = "Stop the current workout";
      }
    },
  };

  root.VitruvianWorkoutPrototype = WorkoutPrototype;
})(typeof window !== "undefined" ? window : globalThis);
