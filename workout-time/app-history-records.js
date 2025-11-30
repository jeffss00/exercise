(function (global) {
  const shared = global.VitruvianAppShared || {};
  const {
    PR_HIGHLIGHT_STYLE,
    HEADER_STYLE,
    WORKOUT_TAB_COLOR,
    PR_TAB_COLOR,
    EXCEL_MAX_ROWS,
    MIN_ACTIVE_CABLE_RANGE = 35,
    escapeHtml = (value) => value,
  } = shared;

  const HistoryRecordsPrototype = {
    loadPersonalRecordsCache() {
      if (typeof window === "undefined" || !window.localStorage) {
        return {};
      }

      try {
        const raw = window.localStorage.getItem("vitruvian.personalRecords");
        if (!raw) {
          return {};
        }
        const parsed = JSON.parse(raw);
        const entries = Array.isArray(parsed)
          ? parsed
          : Object.keys(parsed || {}).map((key) => ({
              key,
              ...(parsed[key] || {}),
            }));

        const records = {};
        for (const entry of entries) {
          const normalized = this.normalizePersonalRecord(entry);
          if (normalized) {
            records[normalized.key] = normalized;
          }
        }
        return records;
      } catch {
        return {};
      }
    },

    loadPersonalRecordsSyncState() {
      if (typeof window === "undefined" || !window.localStorage) {
        return { dirty: false, pendingDropboxSync: false };
      }

      try {
        const raw = window.localStorage.getItem(
          "vitruvian.personalRecords.syncState"
        );
        if (!raw) {
          return { dirty: false, pendingDropboxSync: false };
        }

        const parsed = JSON.parse(raw);
        return {
          dirty: Boolean(parsed?.dirty),
          pendingDropboxSync: Boolean(parsed?.pendingDropboxSync),
        };
      } catch {
        return { dirty: false, pendingDropboxSync: false };
      }
    },

    persistPersonalRecordsSyncState() {
      if (typeof window === "undefined" || !window.localStorage) {
        return;
      }

      try {
        window.localStorage.setItem(
          "vitruvian.personalRecords.syncState",
          JSON.stringify({
            dirty: !!this._personalRecordsDirty,
            pendingDropboxSync: !!this._pendingPersonalRecordsDropboxSync,
          })
        );
      } catch {
        /* ignore storage errors */
      }
    },

    addLogEntry(message, type = "info") {
      if (typeof document === "undefined") {
        const prefix = "[WorkoutTime]";
        if (type === "error") {
          console.error(`${prefix} ${message}`);
        } else {
          console.log(`${prefix} ${message}`);
        }
        return;
      }

      const logDiv = document.getElementById("log");
      if (!logDiv) {
        if (type === "error") {
          console.error(message);
        } else {
          console.log(message);
        }
        return;
      }

      const entry = document.createElement("div");
      entry.className = `log-line log-${type}`;
      entry.textContent = message;
      logDiv.appendChild(entry);
      logDiv.scrollTop = logDiv.scrollHeight;

      const maxEntries = 500;
      while (logDiv.children.length > maxEntries) {
        logDiv.removeChild(logDiv.firstChild);
      }
    },

    setPersonalRecordsDirty(isDirty) {
      this._personalRecordsDirty = isDirty === true;
      this.persistPersonalRecordsSyncState();
    },

    setPendingPersonalRecordsDropboxSync(isPending) {
      this._pendingPersonalRecordsDropboxSync = isPending === true;
      this.persistPersonalRecordsSyncState();
    },

    savePersonalRecordsCache() {
      if (typeof window === "undefined" || !window.localStorage) {
        return;
      }

      try {
        window.localStorage.setItem(
          "vitruvian.personalRecords",
          JSON.stringify(this.personalRecords || {})
        );
      } catch {
        /* ignore persistence errors */
      }
    },

    normalizePersonalRecord(record) {
      if (!record || typeof record !== "object") {
        return null;
      }

      const key =
        typeof record.key === "string" && record.key.trim().length > 0
          ? record.key.trim()
          : null;
      if (!key) {
        return null;
      }

      const weightKg = Number(record.weightKg);
      if (!Number.isFinite(weightKg) || weightKg <= 0) {
        return null;
      }

      const label =
        typeof record.label === "string" && record.label.trim().length > 0
          ? record.label.trim()
          : key;

      const timestampValue = record.timestamp || record.updatedAt || null;
      let timestamp = null;
      if (timestampValue) {
        const date =
          timestampValue instanceof Date
            ? timestampValue
            : new Date(timestampValue);
        if (!Number.isNaN(date.getTime())) {
          timestamp = date.toISOString();
        }
      }

      return { key, label, weightKg, timestamp };
    },

    getPersonalRecordsList() {
      const source = this.personalRecords || {};
      return Object.values(source)
        .map((record) => ({ ...record }))
        .sort((a, b) =>
          a.label.localeCompare(b.label, undefined, { sensitivity: "base" })
        );
    },

    updatePersonalBestDisplay() {
      const bestEl = document.getElementById("personalBestLoad");
      if (!bestEl) {
        return;
      }

      const unitLabel = this.getUnitLabel();
      const decimals = this.getLoadDisplayDecimals();
      const wrapper = document.getElementById("personalBestWrapper");
      const labelEl = wrapper
        ? wrapper.querySelector(".personal-best-label")
        : null;
      const current = this.currentWorkout;

      const hasIdentity =
        current &&
        typeof current.identityKey === "string" &&
        current.identityKey.length > 0;

      if (labelEl) {
        const hasLabel =
          hasIdentity &&
          typeof current.identityLabel === "string" &&
          current.identityLabel.length > 0;
        const suffix = hasLabel
          ? ` (${current.identityLabel})`
          : " (Per Cable)";
        labelEl.textContent = `Personal Best${suffix}`;
      }

      const bestKg = hasIdentity ? Number(current.currentPersonalBestKg) : NaN;

      if (!hasIdentity || !Number.isFinite(bestKg) || bestKg <= 0) {
        bestEl.innerHTML = `- <span class="stat-unit">${unitLabel}</span>`;
        this.setPersonalBestHighlight(false);
        return;
      }

      const bestDisplay = this.convertKgToDisplay(bestKg).toFixed(decimals);
      bestEl.innerHTML = `${bestDisplay} <span class="stat-unit">${unitLabel}</span>`;
      this.applyPersonalBestHighlight();
    },

    setPersonalBestHighlight(active) {
      this._personalBestHighlight = !!active;
      this.applyPersonalBestHighlight();
    },

    applyPersonalBestHighlight() {
      const bestEl = document.getElementById("personalBestLoad");
      if (!bestEl) {
        return;
      }
      if (this._personalBestHighlight) {
        bestEl.classList.add("highlight");
      } else {
        bestEl.classList.remove("highlight");
      }
    },

    handlePersonalBestAchieved(bestKg) {
      const identityLabel =
        this.currentWorkout && this.currentWorkout.identityLabel
          ? this.currentWorkout.identityLabel
          : null;

      if (this.currentWorkout) {
        this.currentWorkout.hasNewPersonalBest = true;
        const celebrated =
          Number(this.currentWorkout.celebratedPersonalBestKg) || 0;
        if (bestKg > celebrated) {
          this.currentWorkout.celebratedPersonalBestKg = bestKg;
        }
      }

      this.trackPersonalRecordCandidate(bestKg);

      this.setPersonalBestHighlight(true);
      this.updatePersonalBestDisplay();

      const priorBest = Number(this.currentWorkout?.priorBestTotalLoadKg) || 0;
      const formatted = this.formatWeightWithUnit(bestKg);
      const message = identityLabel
        ? `New personal best for ${identityLabel}: ${formatted} per cable`
        : `New per-cable personal best: ${formatted}`;
      this.addLogEntry(`🎉 ${message}`, "success");

      if (priorBest > 0) {
        this.triggerConfetti();
      }
    },

    triggerConfetti() {
      if (this._confettiActive) {
        return;
      }

      this._confettiActive = true;

      const container = document.createElement("div");
      container.className = "confetti-container";
      const rootEl = document.body || document.documentElement;
      if (!rootEl) {
        this._confettiActive = false;
        return;
      }
      rootEl.appendChild(container);

      const colors = ["#51cf66", "#ffd43b", "#74c0fc", "#ff8787", "#845ef7"];
      const pieceCount = 90;

      for (let i = 0; i < pieceCount; i += 1) {
        const piece = document.createElement("div");
        piece.className = "confetti-piece";
        piece.style.backgroundColor = colors[i % colors.length];
        piece.style.left = `${Math.random() * 100}%`;
        piece.style.setProperty(
          "--confetti-duration",
          `${2.4 + Math.random()}s`
        );
        piece.style.setProperty(
          "--rotate-start",
          `${Math.floor(Math.random() * 360)}deg`
        );
        piece.style.setProperty(
          "--rotate-end",
          `${360 + Math.floor(Math.random() * 720)}deg`
        );
        piece.style.animationDelay = `${Math.random() * 0.6}s`;

        container.appendChild(piece);
      }

      if (this._confettiCleanupTimer) {
        clearTimeout(this._confettiCleanupTimer);
      }

      this._confettiCleanupTimer = setTimeout(() => {
        container.remove();
        this._confettiActive = false;
        this._confettiCleanupTimer = null;
      }, 3500);
    },

    hidePRBanner() {
      const banner = document.getElementById("prBanner");
      if (!banner) return;
      banner.textContent = "";
      banner.classList.add("hidden");
      banner.classList.remove("pr-banner--new", "pr-banner--tie");
    },

    displayTotalLoadPR(workout) {
      const banner = document.getElementById("prBanner");
      if (!banner) return;

      const identity = this.getWorkoutIdentityInfo(workout);
      if (!identity) {
        this.hidePRBanner();
        return;
      }

      const currentPeakKg = this.calculateTotalLoadPeakKg(workout);
      const priorBestKg = this.getPriorBestTotalLoadKg(identity, {
        excludeWorkout: workout,
      });

      const epsilon = 0.0001;
      const isNewPR = currentPeakKg > priorBestKg + epsilon;
      const matchedPR =
        !isNewPR &&
        Math.abs(currentPeakKg - priorBestKg) <= epsilon &&
        priorBestKg > 0;

      const bestKg = Math.max(currentPeakKg, priorBestKg);
      const deltaKg =
        priorBestKg > 0 ? currentPeakKg - priorBestKg : currentPeakKg;
      const deltaPct =
        priorBestKg > 0 && Number.isFinite(priorBestKg)
          ? ((currentPeakKg - priorBestKg) / priorBestKg) * 100
          : null;
      const bestDisplay = this.formatWeightWithUnit(bestKg);
      const currentDisplay = this.formatWeightWithUnit(currentPeakKg);

      banner.classList.remove("hidden", "pr-banner--new", "pr-banner--tie");

      let status = "existing";

      if (isNewPR || priorBestKg <= 0) {
        status = "new";
        banner.classList.add("pr-banner--new");
        banner.textContent = `New total load PR for ${identity.label}: ${bestDisplay}!`;
        this.addLogEntry(
          `New total load PR for ${identity.label}: ${bestDisplay}`,
          "success"
        );
      } else if (matchedPR) {
        status = "matched";
        banner.classList.add("pr-banner--tie");
        banner.textContent = `Matched total load PR for ${identity.label}: ${bestDisplay}`;
        this.addLogEntry(
          `Matched total load PR for ${identity.label}: ${bestDisplay}`,
          "info"
        );
      } else {
        banner.textContent = `Total load PR for ${identity.label}: ${bestDisplay} (current set ${currentDisplay})`;
        this.addLogEntry(
          `Total load PR for ${identity.label} remains ${bestDisplay} (current set ${currentDisplay})`,
          "info"
        );
      }

      return {
        status,
        bestKg,
        currentKg: currentPeakKg,
        previousBestKg: priorBestKg,
        deltaKg,
        deltaPct,
        label: identity.label,
      };
    },

    calculateTotalLoadPeakKg(workout) {
      if (!workout || typeof workout !== "object") {
        return 0;
      }

      let peak = Number(workout.cablePeakKg);
      const analysis = this.ensurePhaseAnalysis(workout);
      if (
        analysis?.hasReps &&
        Number.isFinite(analysis.maxConcentricKg) &&
        analysis.maxConcentricKg > 0
      ) {
        peak = analysis.maxConcentricKg;
      }
      if (!Number.isFinite(peak) || peak <= 0) {
        peak = 0;

        if (
          Array.isArray(workout.movementData) &&
          workout.movementData.length > 0
        ) {
          for (const point of workout.movementData) {
            const cablePeak = Math.max(
              Number(point.loadA) || 0,
              Number(point.loadB) || 0
            );
            if (cablePeak > peak) {
              peak = cablePeak;
            }
          }
        }

        if (peak <= 0) {
          const fallbackWeights = [
            Number(workout.weightKg),
            Number(workout.adjustedWeightKg),
            Number(workout.originalWeightKg),
          ];
          for (const value of fallbackWeights) {
            if (Number.isFinite(value) && value > 0) {
              peak = value;
              break;
            }
          }
        }
      }

      workout.cablePeakKg = peak;
      workout.totalLoadPeakKg = peak;
      return peak;
    },

    getPriorBestTotalLoadKg(identity, options = {}) {
      if (!identity || typeof identity.key !== "string") {
        return 0;
      }

      const record = this.getPersonalRecord(identity.key);
      const excludeWorkout = options.excludeWorkout || null;

      if (excludeWorkout) {
        if (record && Number.isFinite(record.weightKg)) {
          const recordTimestamp = record.timestamp
            ? new Date(record.timestamp).getTime()
            : null;
          const workoutTimestamp = this.getWorkoutTimestamp(excludeWorkout);
          const workoutTime = workoutTimestamp
            ? workoutTimestamp.getTime()
            : null;
          const epsilon = 0.0001;
          const workoutPeak = this.calculateTotalLoadPeakKg(excludeWorkout);

          const isSameWorkout =
            recordTimestamp !== null &&
            workoutTime !== null &&
            Math.abs(recordTimestamp - workoutTime) < 2000 &&
            Math.abs(workoutPeak - record.weightKg) <= epsilon;

          if (!isSameWorkout) {
            return record.weightKg;
          }
        }

        return this.getHistoricalBestLoadKg(identity, options);
      }

      if (record && Number.isFinite(record.weightKg)) {
        return record.weightKg;
      }

      return this.getHistoricalBestLoadKg(identity, options);
    },

    getHistoricalBestLoadKg(identity, options = {}) {
      if (!identity || typeof identity.key !== "string") {
        return 0;
      }

      const excludeWorkout = options.excludeWorkout || null;
      let best = 0;

      for (const item of this.workoutHistory) {
        if (excludeWorkout && item === excludeWorkout) {
          continue;
        }

        const info = this.getWorkoutIdentityInfo(item);
        if (!info || info.key !== identity.key) {
          continue;
        }

        const value = this.calculateTotalLoadPeakKg(item);
        if (value > best) {
          best = value;
        }
      }

      return best;
    },

    initializeCurrentWorkoutPersonalBest() {
      if (!this.currentWorkout) {
        this.updatePersonalBestDisplay();
        return;
      }

      const baseIdentity = this.getWorkoutIdentityInfo(this.currentWorkout);
      const identity = this.isEchoWorkout(this.currentWorkout)
        ? this.getEchoPhaseIdentity(
            baseIdentity,
            "concentric",
            this.currentWorkout
          ) || baseIdentity
        : baseIdentity;
      if (identity) {
        this.currentWorkout.identityKey = identity.key;
        this.currentWorkout.identityLabel = identity.label;
        this.currentWorkout.priorBestTotalLoadKg =
          this.getPriorBestTotalLoadKg(identity);
      } else {
        this.currentWorkout.identityKey = null;
        this.currentWorkout.identityLabel = null;
        this.currentWorkout.priorBestTotalLoadKg = 0;
      }
      if (this.isEchoWorkout(this.currentWorkout)) {
        this.currentWorkout.echoEccentricIdentity =
          this.getEchoPhaseIdentity(
            baseIdentity,
            "eccentric",
            this.currentWorkout
          ) || null;
      } else {
        this.currentWorkout.echoEccentricIdentity = null;
      }

      this.currentWorkout.livePeakTotalLoadKg = 0;
      this.currentWorkout.currentPersonalBestKg =
        this.currentWorkout.priorBestTotalLoadKg || 0;
      this.currentWorkout.hasNewPersonalBest = false;
      this.currentWorkout.celebratedPersonalBestKg =
        this.currentWorkout.currentPersonalBestKg || 0;

      this.setPersonalBestHighlight(false);

      this.updatePersonalBestDisplay();
    },

    getWorkoutIdentityInfo(workout) {
      if (!workout) return null;

      const numericId = this.toNumericExerciseId(
        workout?.exerciseIdNew ??
          workout?.planExerciseIdNew ??
          workout?.builderMeta?.exerciseIdNew ??
          workout?.builderMeta?.exerciseNumericId
      );
      const setName =
        typeof workout.setName === "string" && workout.setName.trim().length > 0
          ? workout.setName.trim()
          : null;
      const addEchoSuffix = (label) => {
        if (!this.isEchoWorkout(workout)) {
          return label;
        }
        const workoutId = this.getWorkoutDisplayId(workout);
        return `${label} (Echo Mode · ${workoutId})`;
      };

      if (numericId !== null) {
        return {
          key: `exercise:${numericId}`,
          label: addEchoSuffix(setName || `Exercise ${numericId}`),
        };
      }
      if (setName) {
        return {
          key: `set:${setName.toLowerCase()}`,
          label: addEchoSuffix(setName),
        };
      }

      const mode =
        typeof workout.mode === "string" && workout.mode.trim().length > 0
          ? workout.mode.trim()
          : null;
      if (mode) {
        return {
          key: `mode:${mode.toLowerCase()}`,
          label: addEchoSuffix(mode),
        };
      }

      return null;
    },

    getWorkoutDisplayId(workout) {
      if (!workout || typeof workout !== "object") {
        return "unknown";
      }
      const candidates = [
        workout.workoutId,
        workout.id,
        workout.builderMeta?.workoutId,
        workout.builderMeta?.workout_id,
        workout.dropboxId,
      ];
      for (const value of candidates) {
        if (typeof value === "string" && value.trim().length > 0) {
          return value.trim();
        }
      }
      const timestamp = this.getWorkoutTimestamp(workout);
      return timestamp ? timestamp.toISOString() : "unknown";
    },

    isEchoWorkout(workout) {
      if (!workout) return false;
      const resolver = shared.getSharedIsEchoWorkout?.();
      if (typeof resolver === "function") {
        return resolver(workout);
      }
      const type = String(workout.itemType || "").toLowerCase();
      if (type.includes("echo")) return true;
      const mode = String(workout.mode || "").toLowerCase();
      return mode.includes("echo");
    },

    normalizeWorkout(workout) {
      if (!workout || typeof workout !== "object") {
        return null;
      }

      const toDate = (value) => {
        if (!value) return null;
        if (value instanceof Date) return value;
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? null : date;
      };

      const toNumber = (value) => {
        const num = Number(value);
        return Number.isFinite(num) ? num : 0;
      };

      if (typeof workout.setName === "string") {
        workout.setName = workout.setName.trim();
        if (workout.setName.length === 0) {
          workout.setName = null;
        }
      }

      if (Object.prototype.hasOwnProperty.call(workout, "exerciseIdNew")) {
        const numeric = this.toNumericExerciseId(workout.exerciseIdNew);
        workout.exerciseIdNew = numeric;
      }

      if (typeof workout.mode === "string") {
        workout.mode = workout.mode.trim();
      }

      workout.timestamp = toDate(workout.timestamp);
      workout.startTime = toDate(workout.startTime);
      workout.warmupEndTime = toDate(workout.warmupEndTime);
      workout.endTime = toDate(workout.endTime);

      if (Object.prototype.hasOwnProperty.call(workout, "weightKg")) {
        workout.weightKg = toNumber(workout.weightKg);
      }

      if (Object.prototype.hasOwnProperty.call(workout, "plannedWeightKg")) {
        workout.plannedWeightKg = toNumber(workout.plannedWeightKg);
      }

      if (!Array.isArray(workout.movementData)) {
        workout.movementData = [];
      }

      workout.movementData = workout.movementData
        .map((point) => {
          if (!point) return null;
          const ts = toDate(point.timestamp);
          if (!ts) return null;
          return {
            timestamp: ts,
            loadA: toNumber(point.loadA),
            loadB: toNumber(point.loadB),
            posA: toNumber(point.posA),
            posB: toNumber(point.posB),
          };
        })
        .filter(Boolean);

      this.applyCableActivationToMovementData(workout.movementData);
      this.calculateTotalLoadPeakKg(workout);
      this.ensurePhaseAnalysis(workout);
      return workout;
    },

    ensurePhaseAnalysis(workout) {
      if (!workout) {
        return null;
      }
      let analyzer = shared.getSharedAnalyzePhases?.();
      if (typeof analyzer !== "function") {
        shared.refreshSharedEchoTelemetryHelpers?.();
        analyzer = shared.getSharedAnalyzePhases?.();
      }
      if (typeof analyzer !== "function") {
        return null;
      }
      if (workout.phaseAnalysis && Array.isArray(workout.phaseAnalysis.reps)) {
        return workout.phaseAnalysis;
      }
      const analysis = analyzer(workout) || null;
      if (analysis) {
        workout.phaseAnalysis = analysis;
        if (analysis.range) {
          workout.phaseRange = analysis.range;
        }
        if (analysis.isEcho) {
          workout.echoAnalysis = analysis;
          if (analysis.range) {
            workout.echoRange = analysis.range;
          }
        }
      }
      return workout.phaseAnalysis || workout.echoAnalysis || null;
    },

    getEchoPhaseIdentity(identity, phase, workout) {
      if (!identity) return null;
      const suffix = phase === "eccentric" ? "Eccentric" : "Concentric";
      return {
        key: `${identity.key}|echo-${phase}`,
        label: `${identity.label} · ${suffix}`,
        workoutId: this.getWorkoutDisplayId(workout),
      };
    },

    getWorkoutHistoryKey(workout) {
      if (!workout || typeof workout !== "object") {
        return null;
      }

      const timestamp =
        (workout.timestamp instanceof Date && workout.timestamp) ||
        (workout.endTime instanceof Date && workout.endTime) ||
        (workout.startTime instanceof Date && workout.startTime) ||
        null;

      return timestamp ? timestamp.getTime() : null;
    },

    applyCableActivationToMovementData(points) {
      if (!Array.isArray(points) || points.length === 0) {
        return points || [];
      }

      const computeRange = (key) => {
        let min = Infinity;
        let max = -Infinity;

        for (const point of points) {
          if (!point) {
            continue;
          }
          const value = Number(point[key]);
          if (!Number.isFinite(value)) {
            continue;
          }
          if (value < min) {
            min = value;
          }
          if (value > max) {
            max = value;
          }
        }

        if (min === Infinity || max === -Infinity) {
          return null;
        }
        return max - min;
      };

      const rangeA = computeRange("posA");
      const rangeB = computeRange("posB");

      if (rangeA !== null && rangeA < MIN_ACTIVE_CABLE_RANGE) {
        points.forEach((point) => {
          if (point) {
            point.loadA = 0;
          }
        });
      }

      if (rangeB !== null && rangeB < MIN_ACTIVE_CABLE_RANGE) {
        points.forEach((point) => {
          if (point) {
            point.loadB = 0;
          }
        });
      }

      return points;
    },

    getWorkoutTimestamp(workout) {
      if (!workout || typeof workout !== "object") {
        return null;
      }

      const candidates = [
        workout.endTime,
        workout.timestamp,
        workout.startTime,
      ];
      for (const candidate of candidates) {
        if (candidate instanceof Date && !Number.isNaN(candidate.getTime())) {
          return candidate;
        }
        if (typeof candidate === "string" && candidate.length > 0) {
          const parsed = new Date(candidate);
          if (!Number.isNaN(parsed.getTime())) {
            return parsed;
          }
        }
      }

      return null;
    },

    getPersonalRecord(key) {
      if (!key || !this.personalRecords) {
        return null;
      }
      return this.personalRecords[key] || null;
    },

    clearPersonalRecordCandidate() {
      this._pendingPersonalRecordCandidate = null;
    },

    trackPersonalRecordCandidate(weightKg, timestamp = new Date()) {
      if (
        !this.currentWorkout ||
        !this.currentWorkout.identityKey ||
        !Number.isFinite(weightKg) ||
        weightKg <= 0
      ) {
        return;
      }

      const key = this.currentWorkout.identityKey;
      const label = this.currentWorkout.identityLabel || key;
      const isoTimestamp =
        timestamp instanceof Date
          ? timestamp.toISOString()
          : new Date(timestamp || Date.now()).toISOString();

      const epsilon = 0.0001;
      const existing = this._pendingPersonalRecordCandidate;
      if (existing && existing.identityKey === key) {
        if (weightKg > existing.weightKg + epsilon) {
          existing.weightKg = weightKg;
        }
        existing.timestamp = isoTimestamp;
        return;
      }

      this._pendingPersonalRecordCandidate = {
        identityKey: key,
        identityLabel: label,
        weightKg,
        timestamp: isoTimestamp,
      };
    },

    finalizePersonalRecordForWorkout(workout, options = {}) {
      if (!workout || options.skipped) {
        this.clearPersonalRecordCandidate();
        return false;
      }

      const baseIdentity = this.getWorkoutIdentityInfo(workout);
      const identity = this.isEchoWorkout(workout)
        ? this.getEchoPhaseIdentity(baseIdentity, "concentric", workout) ||
          baseIdentity
        : baseIdentity;
      if (!identity) {
        this.clearPersonalRecordCandidate();
        return false;
      }

      const candidate = this._pendingPersonalRecordCandidate;
      const matchesCandidate =
        candidate && candidate.identityKey === identity.key;
      const workoutPeakKg = this.calculateTotalLoadPeakKg(workout);
      const targetWeightKg = matchesCandidate
        ? Math.max(workoutPeakKg, Number(candidate.weightKg) || 0)
        : workoutPeakKg;
      const timestamp =
        (matchesCandidate && candidate.timestamp) ||
        this.getWorkoutTimestamp(workout) ||
        new Date();

      const updated = this.applyPersonalRecordCandidate(
        identity,
        targetWeightKg,
        timestamp,
        { reason: options.reason || "workout-complete" }
      );

      if (this.isEchoWorkout(workout)) {
        const analysis = this.ensurePhaseAnalysis(workout);
        const eccIdentity = this.getEchoPhaseIdentity(
          baseIdentity,
          "eccentric",
          workout
        );
        if (
          analysis &&
          eccIdentity &&
          Number.isFinite(analysis.maxEccentricKg) &&
          analysis.maxEccentricKg > 0
        ) {
          this.applyPersonalRecordCandidate(
            eccIdentity,
            analysis.maxEccentricKg,
            timestamp,
            { reason: "echo-workout-complete" }
          );
        }
      }

      this.clearPersonalRecordCandidate();
      return updated;
    },

    applyPersonalRecordCandidate(identity, weightKg, timestamp, options = {}) {
      if (
        !identity ||
        typeof identity.key !== "string" ||
        !Number.isFinite(weightKg) ||
        weightKg <= 0
      ) {
        return false;
      }

      const key = identity.key;
      const label = identity.label || key;
      const isoTimestamp = (() => {
        if (timestamp instanceof Date && !Number.isNaN(timestamp.getTime())) {
          return timestamp.toISOString();
        }
        if (typeof timestamp === "string" && timestamp.length > 0) {
          const parsed = new Date(timestamp);
          if (!Number.isNaN(parsed.getTime())) {
            return parsed.toISOString();
          }
        }
        return new Date().toISOString();
      })();

      const epsilon = 0.0001;
      const existing = this.personalRecords?.[key];
      let shouldUpdate = false;

      if (!existing) {
        shouldUpdate = true;
      } else {
        const weightDelta = weightKg - existing.weightKg;
        if (weightDelta > epsilon) {
          shouldUpdate = true;
        } else if (Math.abs(weightDelta) <= epsilon) {
          const previousTime = existing.timestamp
            ? new Date(existing.timestamp).getTime()
            : 0;
          const candidateTime = isoTimestamp
            ? new Date(isoTimestamp).getTime()
            : Date.now();
          if (candidateTime > previousTime) {
            shouldUpdate = true;
          }
        }
      }

      if (!shouldUpdate) {
        return false;
      }

      if (!this.personalRecords) {
        this.personalRecords = {};
      }

      this.personalRecords[key] = {
        key,
        label,
        weightKg,
        timestamp: isoTimestamp,
      };

      if (!options.skipCacheSave) {
        this.savePersonalRecordsCache();
      }

      if (!options.skipDirtyFlag) {
        this.setPersonalRecordsDirty(true);
      }

      if (!options.skipDropboxSync) {
        this.queuePersonalRecordsDropboxSync(
          options.reason || "personal-record-update"
        );
      }

      return true;
    },

    ensurePersonalRecordsFromHistory() {
      const workouts = Array.isArray(this.workoutHistory)
        ? this.workoutHistory
        : [];

      const bestByIdentity = new Map();
      const epsilon = 0.0001;

      const registerBest = (identity, weightKg, timestamp) => {
        if (!identity || !Number.isFinite(weightKg) || weightKg <= 0) {
          return;
        }
        const existing = bestByIdentity.get(identity.key);
        if (!existing) {
          bestByIdentity.set(identity.key, { identity, weightKg, timestamp });
          return;
        }
        const delta = weightKg - existing.weightKg;
        const tsMs = timestamp instanceof Date ? timestamp.getTime() : 0;
        const existingMs =
          existing.timestamp instanceof Date ? existing.timestamp.getTime() : 0;

        if (
          delta > epsilon ||
          (Math.abs(delta) <= epsilon && tsMs > existingMs)
        ) {
          bestByIdentity.set(identity.key, { identity, weightKg, timestamp });
        }
      };

      for (const workout of workouts) {
        const identity = this.getWorkoutIdentityInfo(workout);
        if (!identity) {
          continue;
        }

        const timestamp = this.getWorkoutTimestamp(workout);
        if (this.isEchoWorkout(workout)) {
          const analysis = this.ensurePhaseAnalysis(workout);
          if (analysis) {
            const concIdentity =
              this.getEchoPhaseIdentity(identity, "concentric", workout) ||
              identity;
            if (
              Number.isFinite(analysis.maxConcentricKg) &&
              analysis.maxConcentricKg > 0
            ) {
              registerBest(concIdentity, analysis.maxConcentricKg, timestamp);
            }
            const eccIdentity = this.getEchoPhaseIdentity(
              identity,
              "eccentric",
              workout
            );
            if (
              eccIdentity &&
              Number.isFinite(analysis.maxEccentricKg) &&
              analysis.maxEccentricKg > 0
            ) {
              registerBest(eccIdentity, analysis.maxEccentricKg, timestamp);
            }
          }
          continue;
        }

        const peakKg = this.calculateTotalLoadPeakKg(workout);
        if (!Number.isFinite(peakKg) || peakKg <= 0) {
          continue;
        }

        registerBest(identity, peakKg, timestamp);
      }

      let updated = false;
      for (const entry of bestByIdentity.values()) {
        const applied = this.applyPersonalRecordCandidate(
          entry.identity,
          entry.weightKg,
          entry.timestamp,
          {
            skipDropboxSync: true,
            skipCacheSave: true,
          }
        );
        if (applied) {
          updated = true;
        }
      }

      if (!this.personalRecords) {
        this.personalRecords = {};
      }

      const bestKeys = new Set(bestByIdentity.keys());
      let removed = false;

      for (const key of Object.keys(this.personalRecords)) {
        if (!bestKeys.has(key)) {
          delete this.personalRecords[key];
          removed = true;
        }
      }

      if (removed) {
        this.savePersonalRecordsCache();
        this.setPersonalRecordsDirty(true);
        return true;
      }

      if (updated) {
        this.savePersonalRecordsCache();
      }

      return updated;
    },

    buildPersonalRecordsFromWorkouts(workouts = []) {
      if (!Array.isArray(workouts) || workouts.length === 0) {
        return false;
      }

      const epsilon = 0.0001;
      const nextRecords = {};
      const updateRecord = (identity, weightKg, isoTimestamp) => {
        if (
          !identity ||
          typeof identity.key !== "string" ||
          !Number.isFinite(weightKg) ||
          weightKg <= 0
        ) {
          return;
        }

        const key = identity.key;
        const existing = nextRecords[key];
        if (!existing) {
          nextRecords[key] = {
            key,
            label: identity.label,
            weightKg,
            timestamp: isoTimestamp,
          };
          return;
        }

        const delta = weightKg - existing.weightKg;
        const timestampMs = new Date(isoTimestamp).getTime();
        const existingMs = existing.timestamp
          ? new Date(existing.timestamp).getTime()
          : 0;

        if (
          delta > epsilon ||
          (Math.abs(delta) <= epsilon && timestampMs > existingMs)
        ) {
          nextRecords[key] = {
            key,
            label: identity.label,
            weightKg,
            timestamp: isoTimestamp,
          };
        }
      };

      for (const workout of workouts) {
        const baseIdentity = this.getWorkoutIdentityInfo(workout);
        if (!baseIdentity) {
          continue;
        }

        const timestamp = this.getWorkoutTimestamp(workout);
        const isoTimestamp =
          timestamp instanceof Date
            ? timestamp.toISOString()
            : new Date(timestamp || Date.now()).toISOString();

        const isEcho = this.isEchoWorkout(workout);
        const concentricIdentity = isEcho
          ? this.getEchoPhaseIdentity(baseIdentity, "concentric", workout) ||
            baseIdentity
          : baseIdentity;

        const peakKg = this.calculateTotalLoadPeakKg(workout);
        updateRecord(concentricIdentity, peakKg, isoTimestamp);

        if (isEcho) {
          const analysis = this.ensurePhaseAnalysis(workout);
          const eccIdentity = this.getEchoPhaseIdentity(
            baseIdentity,
            "eccentric",
            workout
          );
          const eccPeakKg = analysis ? Number(analysis.maxEccentricKg) : NaN;
          updateRecord(eccIdentity, eccPeakKg, isoTimestamp);
        }
      }

      this.personalRecords = nextRecords;
      this.setPersonalRecordsDirty(true);
      this.savePersonalRecordsCache();
      return true;
    },

    async syncPersonalRecordsFromDropbox(options = {}) {
      if (!this.dropboxManager?.isConnected) {
        return;
      }

      try {
        const payload = await this.dropboxManager.loadPersonalRecords();
        const records = Array.isArray(payload?.records) ? payload.records : [];
        let merged = false;

        for (const entry of records) {
          const normalized = this.normalizePersonalRecord(entry);
          if (!normalized) {
            continue;
          }

          if (!this.personalRecords) {
            this.personalRecords = {};
          }

          const existing = this.personalRecords[normalized.key];
          if (!existing) {
            this.personalRecords[normalized.key] = normalized;
            merged = true;
            continue;
          }

          const epsilon = 0.0001;
          const delta = normalized.weightKg - existing.weightKg;
          const normalizedTime = normalized.timestamp
            ? new Date(normalized.timestamp).getTime()
            : 0;
          const existingTime = existing.timestamp
            ? new Date(existing.timestamp).getTime()
            : 0;

          if (
            delta > epsilon ||
            (Math.abs(delta) <= epsilon && normalizedTime > existingTime)
          ) {
            this.personalRecords[normalized.key] = normalized;
            merged = true;
          }
        }

        if (merged) {
          this.savePersonalRecordsCache();
        }

        if (!options.silent && records.length > 0) {
          this.addLogEntry(
            `Loaded ${records.length} personal record${
              records.length === 1 ? "" : "s"
            } from Dropbox`,
            "success"
          );
        }
      } catch (error) {
        if (!options.silent) {
          this.addLogEntry(
            `Failed to load personal records from Dropbox: ${error.message}`,
            "error"
          );
        }
      }
    },

    async syncPersonalRecordsToDropbox(options = {}) {
      const force = options?.force === true;
      const silent = options?.silent !== false;

      if (force) {
        this._personalRecordsForceSync = true;
      }

      if (!this.dropboxManager?.isConnected) {
        this.setPendingPersonalRecordsDropboxSync(true);
        return;
      }

      const shouldForce = this._personalRecordsForceSync;

      if (!shouldForce && !this._personalRecordsDirty) {
        return;
      }

      if (this._personalRecordsSyncInFlight) {
        this.setPendingPersonalRecordsDropboxSync(true);
        return;
      }

      this._personalRecordsSyncInFlight = true;
      this.setPendingPersonalRecordsDropboxSync(false);

      try {
        await this.dropboxManager.savePersonalRecords({
          records: this.getPersonalRecordsList(),
        });
        this.setPersonalRecordsDirty(false);
        this._personalRecordsForceSync = false;
        this.setPendingPersonalRecordsDropboxSync(false);
        if (!silent) {
          this.addLogEntry("Personal records synced to Dropbox", "success");
        }
      } catch (error) {
        this.setPendingPersonalRecordsDropboxSync(true);
        if (!silent) {
          this.addLogEntry(
            `Failed to sync personal records: ${error.message}`,
            "error"
          );
        }
      } finally {
        this._personalRecordsSyncInFlight = false;
      }
    },

    queuePersonalRecordsDropboxSync(reason) {
      this.setPendingPersonalRecordsDropboxSync(true);

      if (!this.dropboxManager?.isConnected) {
        return;
      }

      this.syncPersonalRecordsToDropbox({ reason, silent: true }).catch(
        () => {}
      );
    },

    getHistoryFilterOptions(history = this.workoutHistory) {
      const list = Array.isArray(history) ? history : [];
      const options = new Map();

      for (const workout of list) {
        const identity = this.getWorkoutIdentityInfo(workout);
        if (!identity || !identity.key) {
          continue;
        }
        const existing = options.get(identity.key);
        if (existing) {
          existing.count += 1;
        } else {
          options.set(identity.key, {
            key: identity.key,
            label: identity.label || "Unnamed Exercise",
            count: 1,
          });
        }
      }

      return Array.from(options.values()).sort((a, b) =>
        a.label.localeCompare(b.label)
      );
    },

    getActiveHistoryFilterKey(history = this.workoutHistory) {
      const normalized =
        typeof this.historyFilterKey === "string" &&
        this.historyFilterKey.trim().length > 0
          ? this.historyFilterKey.trim()
          : "all";

      if (normalized === "all") {
        return "all";
      }

      const options = this.getHistoryFilterOptions(history);
      const hasOption = options.some((option) => option.key === normalized);
      if (!hasOption) {
        this.historyFilterKey = "all";
        return "all";
      }

      return normalized;
    },

    getFilteredHistoryEntries(history = this.workoutHistory) {
      const list = Array.isArray(history) ? history : [];
      const activeKey = this.getActiveHistoryFilterKey(list);

      if (activeKey === "all") {
        return list.map((workout, index) => ({ workout, index }));
      }

      return list
        .map((workout, index) => ({ workout, index }))
        .filter(({ workout }) => {
          const identity = this.getWorkoutIdentityInfo(workout);
          return identity && identity.key === activeKey;
        });
    },

    setHistoryFilter(key) {
      const normalized =
        typeof key === "string" && key.trim().length > 0 ? key.trim() : "all";
      const options = this.getHistoryFilterOptions();
      const isValid = options.some((option) => option.key === normalized);
      const targetKey = normalized === "all" || !isValid ? "all" : normalized;

      if (targetKey === this.historyFilterKey) {
        return;
      }

      this.historyFilterKey = targetKey;
      this.historyPage = 1;
      this.selectedHistoryKey = null;
      this.selectedHistoryIndex = null;
      this.updateHistoryDisplay();
    },

    updateHistoryDisplay() {
      const historyList = document.getElementById("historyList");
      if (!historyList) return;

      const history = Array.isArray(this.workoutHistory)
        ? this.workoutHistory
        : [];
      const filterOptions = this.getHistoryFilterOptions(history);
      const filteredEntries = this.getFilteredHistoryEntries(history);
      const pageSize = this.getHistoryPageSize();
      const totalItems = filteredEntries.length;
      const totalPages = totalItems > 0 ? Math.ceil(totalItems / pageSize) : 0;

      if (totalItems === 0) {
        this.historyPage = 1;
        historyList.innerHTML = `
          <div style="color: #6c757d; font-size: 0.9em; text-align: center; padding: 20px;">
            No workouts completed yet
          </div>
        `;
        this.selectedHistoryKey = null;
        this.selectedHistoryIndex = null;
        this.updateHistoryPaginationControls({
          totalPages: 0,
          filterOptions,
          totalHistoryCount: history.length,
        });
        this.updateExportButtonLabel();
        return;
      }

      const maxPages = Math.max(1, totalPages);
      if (this.historyPage > maxPages) {
        this.historyPage = maxPages;
      }
      if (this.historyPage < 1) {
        this.historyPage = 1;
      }

      const startIndex = (this.historyPage - 1) * pageSize;
      const endIndex = Math.min(startIndex + pageSize, totalItems);
      const pageItems = filteredEntries.slice(startIndex, endIndex);

      let matchedSelection = false;

      historyList.innerHTML = pageItems
        .map(({ workout, index }) => {
          const weightStr =
            workout.weightKg > 0
              ? `${this.formatWeightWithUnit(workout.weightKg)}`
              : "Adaptive";
          const hasTimingData = workout.startTime && workout.endTime;
          const peakKg = this.calculateTotalLoadPeakKg(workout);
          const peakText =
            peakKg > 0 ? ` • Peak ${this.formatWeightWithUnit(peakKg)}` : "";
          const hasMovementData =
            workout.movementData && workout.movementData.length > 0;
          const dataPointsText = hasMovementData
            ? ` • ${workout.movementData.length} data points`
            : "";

          const key = this.getWorkoutHistoryKey(workout);
          const isSelected =
            (this.selectedHistoryKey !== null &&
              key === this.selectedHistoryKey) ||
            (this.selectedHistoryKey === null &&
              this.selectedHistoryIndex === index);

          if (isSelected) {
            matchedSelection = true;
            this.selectedHistoryIndex = index;
          }

          const buttonLabel = isSelected ? "📊 Viewing" : "📊 View Graph";
          const buttonClass = isSelected
            ? "view-graph-btn active"
            : "view-graph-btn";
          const viewButtonHtml = hasTimingData
            ? `<button type="button" class="${buttonClass}" onclick="app.viewWorkoutOnGraph(${index})" title="View this workout on the graph">${buttonLabel}</button>`
            : "";
          const deleteButtonHtml = `<button type="button" class="delete-history-btn" onclick="app.requestDeleteWorkout(${index})" title="Delete this workout from history" aria-label="Delete this workout from history">🗑 Delete</button>`;
          const actionsHtml = [viewButtonHtml, deleteButtonHtml]
            .filter((html) => typeof html === "string" && html.length > 0)
            .join("");
          const actionsBlock = actionsHtml
            ? `<div class="history-item-actions">${actionsHtml}</div>`
            : "";

          return `
    <div class="history-item${isSelected ? " selected" : ""}">
      <div class="history-item-title">
        ${workout.setName ? `${workout.setName}` : "Unnamed Set"}
        ${workout.mode ? ` — ${workout.mode}` : ""}
        ${
          workout.setNumber && workout.setTotal
            ? ` (Set ${workout.setNumber}/${workout.setTotal})`
            : ""
        }
      </div>
      <div class="history-item-details">
        ${weightStr} • ${workout.reps} reps${peakText}${dataPointsText}
      </div>
      ${actionsBlock}
    </div>`;
        })
        .join("");

      if (
        (this.selectedHistoryKey !== null ||
          this.selectedHistoryIndex !== null) &&
        !matchedSelection
      ) {
        this.selectedHistoryKey = null;
        this.selectedHistoryIndex = null;
      }

      this.updateHistoryPaginationControls({
        totalPages: maxPages,
        filterOptions,
        totalHistoryCount: history.length,
      });
      this.updateExportButtonLabel();
    },

    updateHistoryPaginationControls({
      totalPages,
      filterOptions = [],
      totalHistoryCount = 0,
    }) {
      const paginationEl = document.getElementById("historyPagination");
      if (!paginationEl) {
        return;
      }

      const hasHistory =
        Number.isFinite(totalHistoryCount) && totalHistoryCount > 0;
      if (!hasHistory) {
        paginationEl.style.display = "none";
        paginationEl.innerHTML = "";
        return;
      }

      const safePages =
        Number.isFinite(totalPages) && totalPages > 0 ? totalPages : 1;
      const prevDisabledAttrs =
        this.historyPage <= 1 ? 'disabled aria-disabled="true"' : "";
      const nextDisabledAttrs =
        this.historyPage >= safePages ? 'disabled aria-disabled="true"' : "";
      const activeKey = this.getActiveHistoryFilterKey();
      const allLabel = Number.isFinite(totalHistoryCount)
        ? `All exercises (${totalHistoryCount})`
        : "All exercises";

      const filterOptionsHtml = [
        `<option value="all">${escapeHtml(allLabel)}</option>`,
        ...filterOptions.map(
          (option) =>
            `<option value="${escapeHtml(option.key)}">${escapeHtml(
              `${option.label} (${option.count})`
            )}</option>`
        ),
      ].join("");

      paginationEl.style.display = "flex";
      paginationEl.innerHTML = `
        <button type="button" class="history-page-btn secondary" onclick="app.changeHistoryPage(-1)" ${prevDisabledAttrs} aria-label="Previous page">Prev</button>
        <div class="history-pagination__center">
          <label class="history-filter" for="historyExerciseFilter">
            <select id="historyExerciseFilter" class="history-filter__select" aria-label="Filter workout history by exercise">
              ${filterOptionsHtml}
            </select>
          </label>
          <span class="history-pagination__label">Page ${this.historyPage} of ${safePages}</span>
        </div>
        <button type="button" class="history-page-btn secondary" onclick="app.changeHistoryPage(1)" ${nextDisabledAttrs} aria-label="Next page">Next</button>
      `;

      const filterSelect = paginationEl.querySelector("#historyExerciseFilter");
      if (filterSelect) {
        filterSelect.value = activeKey;
        filterSelect.addEventListener("change", (event) => {
          this.setHistoryFilter(event.target.value);
        });
      }
    },

    getHistoryPageCount() {
      const filteredEntries = this.getFilteredHistoryEntries();
      if (filteredEntries.length === 0) {
        return 0;
      }
      const pageSize = this.getHistoryPageSize();
      return Math.ceil(filteredEntries.length / pageSize);
    },

    setHistoryPage(page) {
      const totalPages = this.getHistoryPageCount();
      if (totalPages === 0) {
        const changed = this.historyPage !== 1;
        this.historyPage = 1;
        return changed;
      }
      const clamped = Math.min(Math.max(1, page), totalPages);
      const changed = clamped !== this.historyPage;
      this.historyPage = clamped;
      return changed;
    },

    changeHistoryPage(delta) {
      if (!Number.isFinite(delta) || delta === 0) {
        return;
      }
      if (this.setHistoryPage(this.historyPage + delta)) {
        this.updateHistoryDisplay();
      }
    },

    getSelectedHistoryIndex() {
      if (this.workoutHistory.length === 0) {
        return -1;
      }

      if (
        this.selectedHistoryIndex !== null &&
        this.selectedHistoryIndex >= 0 &&
        this.selectedHistoryIndex < this.workoutHistory.length
      ) {
        const candidate = this.workoutHistory[this.selectedHistoryIndex];
        const candidateKey = this.getWorkoutHistoryKey(candidate);
        if (
          this.selectedHistoryKey === null ||
          candidateKey === this.selectedHistoryKey
        ) {
          return this.selectedHistoryIndex;
        }
      }

      if (this.selectedHistoryKey === null) {
        return -1;
      }

      return this.workoutHistory.findIndex(
        (workout) =>
          this.getWorkoutHistoryKey(workout) === this.selectedHistoryKey
      );
    },

    updateExportButtonLabel() {
      const exportBtn = document.getElementById("exportChartButton");
      if (!exportBtn) {
        return;
      }

      const selectedIndex = this.getSelectedHistoryIndex();
      const hasSelection = selectedIndex >= 0;
      const hasHistorySelection =
        hasSelection && this.selectedHistoryKey !== null;

      exportBtn.textContent = hasSelection
        ? "Export Workout CSV"
        : "Export CSV";
      exportBtn.title = hasSelection
        ? "Export detailed movement data for the selected workout to Dropbox."
        : "Export the current load history window as a CSV file.";
      exportBtn.classList.toggle("export-selected", hasHistorySelection);
    },
  };

  global.VitruvianHistoryRecordsPrototype = HistoryRecordsPrototype;
})(typeof window !== "undefined" ? window : globalThis);
