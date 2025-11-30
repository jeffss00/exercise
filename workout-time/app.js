// app.js - Main application logic and UI management

if (typeof window === "undefined") {
  global.window = global.window || {};
}

const appShared = window.VitruvianAppShared || {};
const {
  LB_PER_KG = 2.2046226218488,
  KG_PER_LB = 1 / LB_PER_KG,
  DEFAULT_PER_CABLE_KG = 4,
  MIN_ACTIVE_CABLE_RANGE = 35,
  AUTO_STOP_RANGE_THRESHOLD = 50,
  EXCEL_MAX_ROWS = 1048576,
  PR_HIGHLIGHT_STYLE = {},
  HEADER_STYLE = {},
  WORKOUT_TAB_COLOR = {},
  PR_TAB_COLOR = {},
  PLAN_SUMMARY_FLAT_AMOUNTS = [],
  PLAN_SUMMARY_PERCENT_AMOUNTS = [],
  FILTERED_HISTORY_PAGE_SIZE = 20,
  sharedConvertKgToUnit = (value) => value,
  sharedConvertUnitToKg = (value) => value,
  sharedGetUnitPreference = null,
  sharedSetUnitPreference = null,
  resolveSharedEchoTelemetry = () => null,
  refreshSharedEchoTelemetryHelpers = () => {},
  escapeHtml = (value) => value ?? "",
} = appShared;

class VitruvianApp {
  constructor() {
    this.device = new VitruvianDevice();
    this.chartManager = new ChartManager("loadGraph");
    this._boundMonitorListener = null;
    this._boundRepListener = null;
    this._monitorListenerRegistered = false;
    this._repListenerRegistered = false;
    this._pendingChartResizeFrame = null;
    this._delayedChartResizeTimeout = null;
    this.dropboxManager = new DropboxManager(); // Dropbox cloud storage
    this.maxPos = 1000; // Shared max for both cables (keeps bars comparable)
    this.weightUnit = "kg"; // Display unit for weights (default)
    this._unitToggleButton = null; // Reference to unit toggle button
    this._weightAdjustTimer = null; // Interval handle for weight hold
    this._weightAdjustDirection = 0; // Current hold direction
    this._weightHoldStartTime = null;
    this._weightHoldRepeats = 0;
    this._workingTargetHoldTimer = null; // Interval handle for working reps hold
    this._audioContext = null; // Shared Web Audio context for UI cues
    this._audioUnlockEvents = [
      "pointerdown",
      "touchstart",
      "keydown",
      "mousedown",
    ];
    this._boundAudioUnlock = null;
    this._boundAudioVisibilityChange = null;
    this._boundAudioStateChange = null;
    this._audioUnlockListenersAttached = false;
    this._lastRepTopBeep = 0; // Timestamp of last rep top cue
    this._weightAdjustSoundThrottle = 0;
    this._countdownBeepThrottle = 0;
    this._lastRestChime = 0;
    this.stopAtTop = false; // Stop at top of final rep instead of bottom
    this.warmupReps = 0;
    this.workingReps = 0;
    this.warmupTarget = 3; // Default warmup target
    this.targetReps = 0; // Target working reps
    this.workoutHistory = []; // Track completed workouts
    this.personalRecords = this.loadPersonalRecordsCache();
    const personalRecordsSyncState = this.loadPersonalRecordsSyncState();
    this._pendingPersonalRecordCandidate = null;
    this._personalRecordsDirty = personalRecordsSyncState.dirty;
    this._personalRecordsSyncInFlight = false;
    this._pendingPersonalRecordsDropboxSync =
      personalRecordsSyncState.pendingDropboxSync;
    this._personalRecordsForceSync = false;
    this.currentWorkout = null; // Current workout info
    this.currentProgramParams = null; // Last program parameters sent to the device
    this.topPositionsA = []; // Rolling window of top positions for cable A
    this.bottomPositionsA = []; // Rolling window of bottom positions for cable A
    this.topPositionsB = []; // Rolling window of top positions for cable B
    this.bottomPositionsB = []; // Rolling window of bottom positions for cable B
    this.minRepPosA = null; // Discovered minimum position for cable A (rolling avg)
    this.maxRepPosA = null; // Discovered maximum position for cable A (rolling avg)
    this.minRepPosB = null; // Discovered minimum position for cable B (rolling avg)
    this.maxRepPosB = null; // Discovered maximum position for cable B (rolling avg)
    this.minRepPosARange = null; // Min/max uncertainty for cable A bottom
    this.maxRepPosARange = null; // Min/max uncertainty for cable A top
    this.minRepPosBRange = null; // Min/max uncertainty for cable B bottom
    this.maxRepPosBRange = null; // Min/max uncertainty for cable B top
    this.currentSample = null; // Latest monitor sample
    this.autoStopStartTime = null; // When we entered the auto-stop danger zone
    this.isJustLiftMode = false; // Flag for Just Lift mode with auto-stop
    this.lastTopCounter = undefined; // Track u16[1] for top detection
    this.defaultPerCableKg = DEFAULT_PER_CABLE_KG;
    this._weightInputKg = DEFAULT_PER_CABLE_KG;
    this._cancelRest = null;
    this.theme = this.loadStoredTheme();
    this.applyAppVersion();
    this.registerAppVersionListener();
    this.setupLogging();
    this.registerDeviceListeners();
    this.setupChart();
    this.setupUnitControls();
    this.planItems = []; // array of {type: 'exercise'|'echo', fields...}
    this.planActive = false; // true when plan runner is active
    this.planCursor = { index: 0, set: 1 }; // current item & set counter
    this.planRestTimer = null; // rest countdown handle
    this.planOnWorkoutComplete = null; // hook assigned while plan is running
    this.planTimeline = [];
    this.planTimelineIndex = 0;
    this._activePlanEntry = null;
    this._planSetInProgress = false;
    this._queuedPlanRun = null;
    this._planNavigationTargetIndex = null;
    this.planStartTime = null;
    this.planPaused = false;
    this.planPauseStartedAt = null;
    this.planPausedDurationMs = 0;
    this._planElapsedInterval = null;
    this.planPauseActivityStart = null;
    this.planPauseLastSample = null;
    this._restState = null;
    this._lastTargetSyncError = null;
    this._lastWeightSyncError = null;

    this._hasPerformedInitialSync = false; // track if we've auto-synced once per session
    this._autoSyncInFlight = false;
    this._dropboxConnectInFlight = false;
    this._dropboxSyncHoldTimer = null;
    this._dropboxSyncHoldTriggered = false;
    this._dropboxSyncBusyCount = 0;
    this._deviceConnectInFlight = false;
    this._deviceHoldTimer = null;
    this._deviceHoldTriggered = false;

    this._personalBestHighlight = false; // track highlight state
    this._confettiActive = false; // prevent overlapping confetti bursts
    this._confettiCleanupTimer = null;

    this.sidebarCollapsed = false;
    this.loadSidebarPreference();

    this._scrollButtonsUpdate = null;

    this.selectedHistoryKey = null; // currently selected history entry key
    this.selectedHistoryIndex = null; // cache index for quick lookup

    this.historyPage = 1;
    this.historyPageSize = 5;
    this.historyFilterKey = "all";
    this._loadedPlanName = null;
    this._preferredPlanSelection = null;
    this._planNameCollator = null;

    this._warmupCounterEl = null;
    this._workingCounterEl = null;
    this._workingCounterDecreaseBtn = null;
    this._workingCounterIncreaseBtn = null;
    this._workingCounterControlsBound = false;
    this._planIndicatorEls = null;
    this._planSummaryData = null;
    this._lastPlanSummary = null;
    this._planSummaryOverlay = null;
    this._planSummaryListEl = null;
    this._planSummaryTotalEl = null;
    this._planSummaryPlanNameEl = null;
    this._planSummaryAdjustmentsEl = null;
    this._planSummaryAdjustmentsHintEl = null;
    this._planSummaryModeToggle = null;
    this._planSummaryModeToggleLabelEl = null;
    this._planSummaryActiveAdjustmentMode = "flat";
    this._planSummaryFlatGroup = null;
    this._planSummaryPercentGroup = null;
    this._planSummaryFlatSelect = null;
    this._planSummaryFlatOptions = [];
    this._planSummaryFlatUnitEl = null;
    this._planSummaryFlatLabelEl = null;
    this._planSummaryPercentSelect = null;
    this._planSummaryPercentOptions = [];
    this._planSummaryPercentLabelEl = null;
    this._planSummaryPercentUnitEl = null;
    this._planSummaryAdjustmentFeedbackEl = null;
    this._planSummaryDisplayUnit = null;
    this._planSummarySource = null;
    this._planSummaryReopenBtn = null;

    this._wakeLockSentinel = null;
    this._boundWakeLockVisibilityChange = null;
    this._boundWakeLockRelease = null;

    this._stopAtTopPending = false;
    this._planStopAtTopBase = null;

    // initialize plan UI dropdown from storage and render once UI is ready
    setTimeout(() => {
      this.refreshPlanSelectNames();
      this.setupPlanSelectAutoLoad();
      this.renderPlanUI();
      this.applySidebarCollapsedState();
      this.updatePlanControlsState();
      this.updatePlanElapsedDisplay();
      this._warmupCounterEl = document.getElementById("warmupCounter");
      this._workingCounterEl = document.getElementById("workingCounter");
      this._workingCounterDecreaseBtn = document.getElementById(
        "workingCounterDecrease"
      );
      this._workingCounterIncreaseBtn = document.getElementById(
        "workingCounterIncrease"
      );
      this.setupWorkingCounterControls();
      this._planIndicatorEls = {
        container: document.getElementById("planSetIndicator"),
        name: document.getElementById("planSetIndicatorName"),
        set: document.getElementById("planSetIndicatorSet"),
        reps: document.getElementById("planSetIndicatorReps"),
      };
      this.updatePlanSetIndicator();
      this.updateCurrentSetLabel();
    }, 0);

    this.setupThemeToggle();
    this.setupLiveWeightAdjuster();
    this.setupDropbox();
    this.setupDeviceButton();
    this.setupMessageBridge();
    this.setupScrollButtons();
    this.setupPlanSummaryOverlay();
    this.setupAudioUnlockSupport();
    this.setupWakeLock();
    this.resetRepCountersToEmpty();
    this.updateStopButtonState();
    this.updatePlanControlsState?.();
    this.updatePlanElapsedDisplay?.();

    const handleViewportChange = () => {
      this.applySidebarCollapsedState();
    };

    window.addEventListener("resize", handleViewportChange);

    const orientationQuery = window.matchMedia("(orientation: portrait)");
    if (typeof orientationQuery.addEventListener === "function") {
      orientationQuery.addEventListener("change", handleViewportChange);
    } else if (typeof orientationQuery.addListener === "function") {
      orientationQuery.addListener(handleViewportChange);
    }

    handleViewportChange();
  }
  setupLogging() {
    // Connect device logging to UI
    this.device.onLog = (message, type) => {
      this.addLogEntry(message, type);
    };
  }

  setupChart() {
    // Initialize chart and connect logging
    this.chartManager.init();
    this.chartManager.onLog = (message, type) => {
      this.addLogEntry(message, type);
    };
    this.applyUnitToChart();
  }

  requestChartResize(options = {}) {
    if (!this.chartManager || typeof this.chartManager.resize !== "function") {
      return;
    }

    const delay =
      typeof options.delay === "number" && options.delay >= 0
        ? options.delay
        : 350;

    if (typeof window === "undefined") {
      this.chartManager.resize();
      return;
    }

    if (this._pendingChartResizeFrame) {
      window.cancelAnimationFrame(this._pendingChartResizeFrame);
      this._pendingChartResizeFrame = null;
    }

    this._pendingChartResizeFrame = window.requestAnimationFrame(() => {
      this._pendingChartResizeFrame = null;
      this.chartManager.resize();
    });

    if (this._delayedChartResizeTimeout) {
      window.clearTimeout(this._delayedChartResizeTimeout);
      this._delayedChartResizeTimeout = null;
    }

    this._delayedChartResizeTimeout = window.setTimeout(() => {
      this._delayedChartResizeTimeout = null;
      this.chartManager.resize();
    }, delay);
  }

  // Theme, unit, and layout helpers are mixed in via VitruvianUiPrototype.

  // Dropbox connectivity and sync routines are mixed in via VitruvianDropboxPrototype.

  // Device connection and button helpers are mixed in via VitruvianDevicePrototype.

  setupMessageBridge() {
    try {
      window.addEventListener("message", (event) => {
        Promise.resolve(this.handleBuilderMessage(event)).catch((error) => {
          console.error("Builder sync failed", error);
        });
      });

      if (window.parent && window.parent !== window) {
        window.parent.postMessage(
          { type: "workout-ready" },
          window.location.origin
        );
      }
    } catch (error) {
      // Ignore cross-origin errors or environments without window
    }
  }

  setupScrollButtons() {
    const up = document.getElementById("appScrollUp");
    const down = document.getElementById("appScrollDown");

    if (!up || !down) {
      return;
    }

    const updateVisibility = () => {
      const docEl = document.documentElement;
      const bodyScroll = document.body ? document.body.scrollHeight : 0;
      const maxScrollHeight = Math.max(docEl.scrollHeight, bodyScroll);
      const scrollY = window.scrollY || window.pageYOffset || 0;
      const maxY = Math.max(maxScrollHeight - window.innerHeight, 0);

      if (scrollY > 400) {
        up.classList.add("show");
      } else {
        up.classList.remove("show");
      }

      if (scrollY < maxY - 400) {
        down.classList.add("show");
      } else {
        down.classList.remove("show");
      }
    };

    up.addEventListener("click", (event) => {
      event.preventDefault();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    down.addEventListener("click", (event) => {
      event.preventDefault();
      const docEl = document.documentElement;
      const bodyScroll = document.body ? document.body.scrollHeight : 0;
      const maxScrollHeight = Math.max(docEl.scrollHeight, bodyScroll);
      window.scrollTo({ top: maxScrollHeight, behavior: "smooth" });
    });

    this._scrollButtonsUpdate = updateVisibility;
    window.addEventListener("scroll", updateVisibility, { passive: true });
    window.addEventListener("resize", updateVisibility);
    updateVisibility();
  }

  // Workout controls and live-stat helpers are mixed in via VitruvianWorkoutPrototype.

  // Plan summary behavior is mixed in via VitruvianPlanSummaryPrototype.

  async handleBuilderMessage(event) {
    if (!event || !event.data || typeof event.data !== "object") {
      return;
    }

    if (event.origin !== window.location.origin) {
      return;
    }

    if (event.data.type !== "builder-sync-request") {
      return;
    }

    const source = event.source || null;
    const origin = event.origin;
    const requestId = event.data.requestId;
    const respond = (payload) => {
      if (source && typeof source.postMessage === "function") {
        source.postMessage(
          {
            type: "builder-sync-response",
            requestId,
            ...payload,
          },
          origin
        );
      }
    };

    const plans = Array.isArray(event.data.plans) ? event.data.plans : [];
    if (!plans.length) {
      respond({
        status: "error",
        message: "No plans provided.",
        successes: [],
        errors: [],
      });
      return;
    }

    if (!this.dropboxManager || !this.dropboxManager.isConnected) {
      respond({
        status: "error",
        message: "Connect Dropbox in Workout Time before syncing.",
        successes: [],
        errors: [],
      });
      return;
    }

    const successes = [];
    const errors = [];

    for (const plan of plans) {
      const planName = typeof plan?.name === "string" ? plan.name.trim() : "";
      const items = Array.isArray(plan?.items) ? plan.items : [];

      if (!planName) {
        errors.push({ name: "(Unnamed plan)", message: "Missing plan name" });
        continue;
      }

      if (!items.length) {
        errors.push({ name: planName, message: "Plan has no items" });
        continue;
      }

      try {
        await this.ingestExternalPlan(planName, items);
        successes.push(planName);
      } catch (error) {
        errors.push({
          name: planName,
          message: error?.message || "Failed to ingest plan",
        });
      }
    }

    if (successes.length) {
      this.refreshPlanSelectNames();
      this.addLogEntry(
        `Received ${successes.length} plan${
          successes.length === 1 ? "" : "s"
        } from Workout Builder`,
        "success"
      );
    }

    errors.forEach((error) => {
      this.addLogEntry(
        `Failed to ingest plan "${error.name}": ${error.message}`,
        "error"
      );
    });

    const status = errors.length
      ? successes.length
        ? "partial"
        : "error"
      : "success";

    respond({
      status,
      successes,
      errors,
      plansCount: successes.length,
    });
  }

  // Workout history and personal-record helpers are mixed in via VitruvianHistoryRecordsPrototype.

  exportWorkoutDetailedCSV(index, options = {}) {
    if (options?.manual !== true) {
      this.addLogEntry(
        "Blocked non-manual request to export detailed workout CSV",
        "warning"
      );
      return;
    }

    if (index < 0 || index >= this.workoutHistory.length) {
      this.addLogEntry("Invalid workout index", "error");
      return;
    }

    if (!this.dropboxManager.isConnected) {
      alert("Please connect to Dropbox first to export detailed CSV files");
      return;
    }

    const workout = this.workoutHistory[index];
    if (!workout.movementData || workout.movementData.length === 0) {
      alert("This workout does not have detailed movement data");
      return;
    }

    this.addLogEntry(
      `Exporting detailed CSV for workout (${workout.movementData.length} data points)...`,
      "info"
    );

    // Get unit conversion function
    const toDisplayFn =
      this.weightUnit === "lb" ? (kg) => kg * LB_PER_KG : (kg) => kg;

    this.dropboxManager
      .exportWorkoutDetailedCSV(workout, this.getUnitLabel(), toDisplayFn)
      .then(() => {
        this.addLogEntry("Detailed workout CSV exported to Dropbox", "success");
      })
      .catch((error) => {
        this.addLogEntry(`Failed to export CSV: ${error.message}`, "error");
        alert(`Failed to export CSV: ${error.message}`);
      });
  }

  async deleteWorkoutHistoryEntry(index, options = {}) {
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= this.workoutHistory.length
    ) {
      this.addLogEntry("Invalid workout index", "error");
      return false;
    }

    const workout = this.workoutHistory[index];
    if (!workout) {
      this.addLogEntry("Workout not found in history", "error");
      return false;
    }

    const skipConfirm = options?.skipConfirm === true;
    const dropboxConnected = Boolean(this.dropboxManager?.isConnected);

    const descriptorParts = [];
    if (
      typeof workout.setName === "string" &&
      workout.setName.trim().length > 0
    ) {
      descriptorParts.push(workout.setName.trim());
    } else if (
      typeof workout.mode === "string" &&
      workout.mode.trim().length > 0
    ) {
      descriptorParts.push(workout.mode.trim());
    }

    const timestamp = this.getWorkoutTimestamp(workout);
    if (timestamp instanceof Date && !Number.isNaN(timestamp.getTime())) {
      try {
        const formatted = timestamp.toLocaleString(undefined, {
          year: "numeric",
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        });
        if (formatted) {
          descriptorParts.push(formatted);
        }
      } catch (error) {
        /* ignore formatting errors */
      }
    }

    const descriptor =
      descriptorParts.length > 0 ? descriptorParts.join(" — ") : "workout";

    let confirmed = skipConfirm;
    if (!skipConfirm) {
      if (
        typeof window !== "undefined" &&
        typeof window.confirm === "function"
      ) {
        confirmed = window.confirm(
          `Delete ${descriptor} from your workout history? This will remove the local entry${
            dropboxConnected ? " and delete the Dropbox backup" : ""
          }.`
        );
      } else {
        confirmed = true;
      }
    }

    if (!confirmed) {
      this.addLogEntry("Workout deletion cancelled", "info");
      return false;
    }

    let dropboxAttempted = false;
    let dropboxDeleted = false;

    if (
      dropboxConnected &&
      typeof this.dropboxManager.deleteWorkout === "function"
    ) {
      dropboxAttempted = true;
      try {
        const result = await this.dropboxManager.deleteWorkout(workout);
        dropboxDeleted = result === undefined ? true : Boolean(result);
      } catch (error) {
        dropboxDeleted = false;
        this.addLogEntry(
          `Failed to delete Dropbox backup for ${descriptor}: ${error.message}`,
          "error"
        );
      }
    }

    const removed = this.workoutHistory.splice(index, 1);

    if (this.selectedHistoryIndex !== null) {
      if (this.selectedHistoryIndex === index) {
        this.selectedHistoryIndex = null;
      } else if (this.selectedHistoryIndex > index) {
        this.selectedHistoryIndex -= 1;
      }
    }

    const removedKey =
      Array.isArray(removed) && removed.length > 0
        ? this.getWorkoutHistoryKey(removed[0])
        : this.getWorkoutHistoryKey(workout);

    if (
      this.selectedHistoryKey !== null &&
      removedKey !== null &&
      removedKey === this.selectedHistoryKey
    ) {
      this.selectedHistoryKey = null;
    }

    this.setHistoryPage(this.historyPage);
    this.updateHistoryDisplay();
    this.updateExportButtonLabel();

    if (this.chartManager) {
      if (typeof this.chartManager.clearEventMarkers === "function") {
        this.chartManager.clearEventMarkers();
      }
      if (typeof this.chartManager.clear === "function") {
        this.chartManager.clear();
      }
    }

    const personalRecordsUpdated = this.ensurePersonalRecordsFromHistory();
    if (personalRecordsUpdated) {
      this.queuePersonalRecordsDropboxSync("history-delete");
    }

    this.addLogEntry(`Deleted ${descriptor} from workout history`, "info");

    if (dropboxAttempted) {
      if (dropboxDeleted) {
        this.addLogEntry(`Deleted Dropbox backup for ${descriptor}`, "success");
      } else {
        this.addLogEntry(
          `Dropbox backup for ${descriptor} was not found`,
          "warning"
        );
      }
    }

    return true;
  }

  isHistoryFilterActive() {
    return this.getActiveHistoryFilterKey() !== "all";
  }

  getHistoryPageSize() {
    const baseSize =
      Number(this.historyPageSize) > 0 ? this.historyPageSize : 5;
    return this.isHistoryFilterActive() ? FILTERED_HISTORY_PAGE_SIZE : baseSize;
  }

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
  }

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
  }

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
  }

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
  }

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
  }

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
  }

  getHistoryPageCount() {
    const filteredEntries = this.getFilteredHistoryEntries();
    if (filteredEntries.length === 0) {
      return 0;
    }
    const pageSize = this.getHistoryPageSize();
    return Math.ceil(filteredEntries.length / pageSize);
  }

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
  }

  changeHistoryPage(delta) {
    if (!Number.isFinite(delta) || delta === 0) {
      return;
    }
    if (this.setHistoryPage(this.historyPage + delta)) {
      this.updateHistoryDisplay();
    }
  }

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
  }

  updateExportButtonLabel() {
    const exportBtn = document.getElementById("exportChartButton");
    if (!exportBtn) {
      return;
    }

    const selectedIndex = this.getSelectedHistoryIndex();
    const hasSelection = selectedIndex >= 0;
    const hasHistorySelection =
      hasSelection && this.selectedHistoryKey !== null;

    exportBtn.textContent = hasSelection ? "Export Workout CSV" : "Export CSV";
    exportBtn.title = hasSelection
      ? "Export detailed movement data for the selected workout to Dropbox."
      : "Export the current load history window as a CSV file.";
    exportBtn.classList.toggle("export-selected", hasHistorySelection);
  }

  completeWorkout(options = {}) {
    const { reason = "complete", skipPlanAdvance = false } = options;

    const completedPlanEntry =
      this.planActive && this._activePlanEntry
        ? { ...this._activePlanEntry }
        : null;

    this.updateCurrentSetLabel();
    this._planSetInProgress = false;

    if (this.currentWorkout) {
      // stop polling to avoid queue buildup
      this.device.stopPropertyPolling();
      this.device.stopMonitorPolling();

      const endTime = new Date();
      this.currentWorkout.endTime = endTime;

      // Extract movement data for this workout from chart history
      const movementData =
        this.currentWorkout.startTime instanceof Date
          ? this.extractWorkoutMovementData(
              this.currentWorkout.startTime,
              endTime
            )
          : [];

      const workout = {
        mode: this.currentWorkout.mode,
        weightKg: this.currentWorkout.weightKg,
        plannedWeightKg: Number.isFinite(this.currentWorkout.originalWeightKg)
          ? this.currentWorkout.originalWeightKg
          : this.currentWorkout.weightKg,
        reps: this.workingReps,
        exerciseId:
          typeof this.currentWorkout.exerciseId === "string"
            ? this.currentWorkout.exerciseId
            : null,
        exerciseIdNew: this.toNumericExerciseId(
          this.currentWorkout.exerciseIdNew
        ),
        timestamp: endTime,
        startTime: this.currentWorkout.startTime,
        warmupEndTime: this.currentWorkout.warmupEndTime,
        endTime,

        setName: this.currentWorkout.setName || null,
        setNumber: this.currentWorkout.setNumber ?? null,
        setTotal: this.currentWorkout.setTotal ?? null,
        itemType: this.currentWorkout.itemType || null,

        // Include detailed movement data (positions and loads over time)
        movementData: movementData,
      };

      const isSkipped = reason === "skipped";
      let storedWorkout = null;
      if (!isSkipped) {
        storedWorkout = this.addToWorkoutHistory(workout);
      }

      const summaryWorkout =
        storedWorkout || this.normalizeWorkout({ ...workout });

      if (!isSkipped) {
        if (movementData.length > 0) {
          this.addLogEntry(
            `Captured ${movementData.length} movement data points`,
            "info"
          );
        } else {
          this.addLogEntry(
            "Warning: No movement data captured for this workout",
            "warning"
          );
        }
      }

      let prInfo = null;
      if (storedWorkout) {
        prInfo = this.displayTotalLoadPR(storedWorkout);
      } else {
        this.hidePRBanner();
      }

      if (!isSkipped) {
        this.finalizePersonalRecordForWorkout(summaryWorkout);
      } else {
        this.clearPersonalRecordCandidate();
      }

      // Auto-save to Dropbox if connected
      if (!isSkipped && this.dropboxManager.isConnected) {
        const workoutToPersist = storedWorkout || summaryWorkout;
        this.dropboxManager
          .saveWorkout(workoutToPersist)
          .then(() => {
            // Store last backup timestamp
            localStorage.setItem(
              "vitruvian.dropbox.lastBackup",
              new Date().toISOString()
            );
            this.updateLastBackupDisplay();
            this.addLogEntry("Workout backed up to Dropbox", "success");
          })
          .catch((error) => {
            this.addLogEntry(
              `Failed to auto-save to Dropbox: ${error.message}`,
              "error"
            );
          });
      }

      if (!isSkipped && this.planActive && completedPlanEntry) {
        this.recordPlanSetResult(summaryWorkout, {
          completedEntry: completedPlanEntry,
          prInfo,
        });
      }

      this.resetRepCountersToEmpty();
      this.currentProgramParams = null;
      this._lastTargetSyncError = null;
      this._lastWeightSyncError = null;
    }

    const summaryMessages = {
      "auto-stop": "Workout auto-stopped and saved to history",
      "echo-auto-stop": "Echo Just Lift auto-stop saved to history",
      "stop-at-top": "Workout stopped at top and saved to history",
      "target-reps": "Workout completed at target reps and saved to history",
      skipped: "Workout skipped and advanced to the next block",
      user: "Workout completed and saved to history",
      complete: "Workout completed and saved to history",
    };
    const summaryMessage = summaryMessages[reason] || summaryMessages.complete;
    const summaryLevel =
      reason === "auto-stop" ||
      reason === "echo-auto-stop" ||
      reason === "skipped"
        ? "info"
        : "success";
    this.addLogEntry(summaryMessage, summaryLevel);

    // 👉 hand control back to the plan runner so it can show the rest overlay
    try {
      if (
        !skipPlanAdvance &&
        this.planActive &&
        typeof this.planOnWorkoutComplete === "function"
      ) {
        const planMessage =
          reason && reason !== "complete"
            ? `Plan: workout block completed (${reason})`
            : "Plan: workout block completed";
        this.addLogEntry(planMessage, "info");
        this.planOnWorkoutComplete({
          reason,
          completedEntry: completedPlanEntry,
        });
      }
    } catch (e) {
      /* no-op */
    }
  }

  // Extract movement data for a specific time range from chart history
  extractWorkoutMovementData(startTime, endTime) {
    if (
      !this.chartManager ||
      !this.chartManager.loadHistory ||
      !(startTime instanceof Date) ||
      !(endTime instanceof Date)
    ) {
      return [];
    }

    const startMs = startTime.getTime();
    const endMs = endTime.getTime();

    // Filter loadHistory to only include data points within the workout timeframe
    const workoutData = this.chartManager.loadHistory.filter((point) => {
      const pointMs = point.timestamp.getTime();
      return pointMs >= startMs && pointMs <= endMs;
    });

    // Convert to a simpler format for JSON storage
    return workoutData.map((point) => ({
      timestamp: point.timestamp.toISOString(),
      loadA: point.loadA,
      loadB: point.loadB,
      posA: point.posA,
      posB: point.posB,
    }));
  }

  // Get dynamic window size based on workout phase
  getWindowSize() {
    // During warmup: use last 2 samples
    // During working reps: use last 3 samples
    const totalReps = this.warmupReps + this.workingReps;
    return totalReps < this.warmupTarget ? 2 : 3;
  }

  // Record top position (when u16[0] increments)
  recordTopPosition(posA, posB) {
    // Add to rolling window
    this.topPositionsA.push(posA);
    this.topPositionsB.push(posB);

    // Keep only last N samples based on workout phase
    const windowSize = this.getWindowSize();
    if (this.topPositionsA.length > windowSize) {
      this.topPositionsA.shift();
    }
    if (this.topPositionsB.length > windowSize) {
      this.topPositionsB.shift();
    }

    // Update max positions using rolling average
    this.updateRepRanges();
  }

  // Record bottom position (when u16[2] increments - rep complete)
  recordBottomPosition(posA, posB) {
    // Add to rolling window
    this.bottomPositionsA.push(posA);
    this.bottomPositionsB.push(posB);

    // Keep only last N samples based on workout phase
    const windowSize = this.getWindowSize();
    if (this.bottomPositionsA.length > windowSize) {
      this.bottomPositionsA.shift();
    }
    if (this.bottomPositionsB.length > windowSize) {
      this.bottomPositionsB.shift();
    }

    // Update min positions using rolling average
    this.updateRepRanges();
  }

  // Calculate rolling average for an array
  calculateAverage(arr) {
    if (arr.length === 0) return null;
    const sum = arr.reduce((a, b) => a + b, 0);
    return Math.round(sum / arr.length);
  }

  // Calculate min/max range for uncertainty band
  calculateRange(arr) {
    if (arr.length === 0) return null;
    return {
      min: Math.min(...arr),
      max: Math.max(...arr),
    };
  }

  // Update min/max rep ranges from rolling averages
  updateRepRanges() {
    const oldMinA = this.minRepPosA;
    const oldMaxA = this.maxRepPosA;
    const oldMinB = this.minRepPosB;
    const oldMaxB = this.maxRepPosB;

    // Calculate averages for each position type
    this.maxRepPosA = this.calculateAverage(this.topPositionsA);
    this.minRepPosA = this.calculateAverage(this.bottomPositionsA);
    this.maxRepPosB = this.calculateAverage(this.topPositionsB);
    this.minRepPosB = this.calculateAverage(this.bottomPositionsB);

    // Calculate uncertainty ranges
    this.maxRepPosARange = this.calculateRange(this.topPositionsA);
    this.minRepPosARange = this.calculateRange(this.bottomPositionsA);
    this.maxRepPosBRange = this.calculateRange(this.topPositionsB);
    this.minRepPosBRange = this.calculateRange(this.bottomPositionsB);

    // Log if range changed significantly (> 5 units)
    const rangeChanged =
      (oldMinA !== null && Math.abs(this.minRepPosA - oldMinA) > 5) ||
      (oldMaxA !== null && Math.abs(this.maxRepPosA - oldMaxA) > 5) ||
      (oldMinB !== null && Math.abs(this.minRepPosB - oldMinB) > 5) ||
      (oldMaxB !== null && Math.abs(this.maxRepPosB - oldMaxB) > 5);

    if (rangeChanged || oldMinA === null) {
      const rangeA =
        this.maxRepPosA && this.minRepPosA
          ? this.maxRepPosA - this.minRepPosA
          : 0;
      const rangeB =
        this.maxRepPosB && this.minRepPosB
          ? this.maxRepPosB - this.minRepPosB
          : 0;

      this.addLogEntry(
        `Rep range updated: A[${this.minRepPosA || "?"}-${
          this.maxRepPosA || "?"
        }] (${rangeA}), B[${this.minRepPosB || "?"}-${
          this.maxRepPosB || "?"
        }] (${rangeB})`,
        "info"
      );
    }

    this.updatePositionBarColors(this.currentSample);
  }

  // Check if we should auto-stop (for Just Lift mode)
  checkAutoStop(sample) {
    // Need at least one cable to have established a range
    if (!this.minRepPosA && !this.minRepPosB) {
      this.updateAutoStopUI(0);
      return;
    }

    const rangeA =
      Number.isFinite(this.maxRepPosA) && Number.isFinite(this.minRepPosA)
        ? this.maxRepPosA - this.minRepPosA
        : 0;
    const rangeB =
      Number.isFinite(this.maxRepPosB) && Number.isFinite(this.minRepPosB)
        ? this.maxRepPosB - this.minRepPosB
        : 0;

    // Only check cables that have a meaningful range
    const minRangeThreshold = AUTO_STOP_RANGE_THRESHOLD;
    const checkCableA = rangeA > minRangeThreshold;
    const checkCableB = rangeB > minRangeThreshold;

    // If neither cable has moved significantly, can't auto-stop yet
    if (!checkCableA && !checkCableB) {
      this.updateAutoStopUI(0);
      return;
    }

    let inDangerZone = false;

    // Check cable A if it has meaningful range
    if (checkCableA) {
      const thresholdA = this.minRepPosA + rangeA * 0.05;
      if (sample.posA <= thresholdA) {
        inDangerZone = true;
      }
    }

    // Check cable B if it has meaningful range
    if (checkCableB) {
      const thresholdB = this.minRepPosB + rangeB * 0.05;
      if (sample.posB <= thresholdB) {
        inDangerZone = true;
      }
    }

    if (inDangerZone) {
      if (this.autoStopStartTime === null) {
        // Entered danger zone
        this.autoStopStartTime = Date.now();
        this.addLogEntry(
          "Near bottom of range, starting auto-stop timer (5s)...",
          "info"
        );
      }

      // Calculate elapsed time and update UI
      const elapsed = (Date.now() - this.autoStopStartTime) / 1000;
      const progress = Math.min(elapsed / 5.0, 1.0); // 0 to 1 over 5 seconds
      this.updateAutoStopUI(progress);

      if (elapsed >= 5.0) {
        const isEchoAutoStop =
          this.isJustLiftMode && this.currentWorkout?.itemType === "echo";
        const autoStopReason = isEchoAutoStop ? "echo-auto-stop" : "auto-stop";

        // Reset timer state before we transition out of the danger zone
        this.autoStopStartTime = null;
        this.updateAutoStopUI(0);

        if (isEchoAutoStop) {
          this.addLogEntry(
            "Echo auto-stop triggered → advancing to the next set",
            "success"
          );
          // Prevent additional auto-stop checks while the stop command is in flight
          this.isJustLiftMode = false;
          this.stopWorkout({ reason: autoStopReason });
        } else {
          this.addLogEntry(
            "Auto-stop triggered! Finishing workout...",
            "success"
          );
          this.stopWorkout({ reason: autoStopReason });
        }
      }
    } else {
      // Reset timer if we left the danger zone
      if (this.autoStopStartTime !== null) {
        this.addLogEntry("Moved out of danger zone, timer reset", "info");
        this.autoStopStartTime = null;
      }
      this.updateAutoStopUI(0);
    }
  }

  // Update the auto-stop timer UI
  updateAutoStopUI(progress) {
    const circle = document.getElementById("weightAdjusterCircle");
    const progressCircle = document.getElementById("autoStopProgress");
    const indicator = document.getElementById("autoStopIndicator");
    const timeLabel = document.getElementById("autoStopTime");

    if (!progressCircle || !circle) return;

    const circumference = 339.292;
    const clampedProgress = Math.max(0, Math.min(progress, 1));
    const offset = circumference - clampedProgress * circumference;

    progressCircle.style.strokeDashoffset = offset;

    const isEnabled = circle.classList.contains("auto-stop-available");

    if (!isEnabled || clampedProgress <= 0) {
      circle.classList.remove("auto-stop-active");
      if (indicator) {
        indicator.setAttribute("aria-hidden", "true");
      }
      if (timeLabel) {
        timeLabel.textContent = "5s";
      }
      return;
    }

    const timeLeft = Math.max(0, Math.ceil((1 - clampedProgress) * 5));
    if (timeLabel) {
      timeLabel.textContent = `${timeLeft}s`;
    }

    circle.classList.add("auto-stop-active");
    if (indicator) {
      indicator.setAttribute("aria-hidden", "false");
    }
  }

  updateAutoStopTimerVisibility(isJustLift) {
    const circle = document.getElementById("weightAdjusterCircle");
    const indicator = document.getElementById("autoStopIndicator");
    const progressCircle = document.getElementById("autoStopProgress");

    if (!circle || !progressCircle) {
      return;
    }

    const shouldShow = !!isJustLift;

    circle.classList.toggle("auto-stop-available", shouldShow);

    if (!shouldShow) {
      circle.classList.remove("auto-stop-active");
      const circumference = 339.292;
      progressCircle.style.strokeDashoffset = circumference;
      if (indicator) {
        indicator.setAttribute("aria-hidden", "true");
      }
      this.updateAutoStopUI(0);
    }
  }

  // Audio playback and wake-lock helpers are mixed in via VitruvianAudioPrototype.

  handleRepNotification(data) {
    // Parse rep notification
    if (data.length < 6) {
      return; // Not enough data
    }

    // Parse as u16 array
    const numU16 = data.length / 2;
    const u16Values = [];
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);

    for (let i = 0; i < numU16; i++) {
      u16Values.push(view.getUint16(i * 2, true));
    }

    if (u16Values.length < 3) {
      return; // Need at least u16[0], u16[1], u16[2]
    }

    const topCounter = u16Values[0]; // Reached top of range
    const completeCounter = u16Values[2]; // Rep complete (bottom)

    // Log counters for debugging
    this.addLogEntry(
      `Rep notification: top=${topCounter}, complete=${completeCounter}, pos=[${
        this.currentSample?.posA || "?"
      }, ${this.currentSample?.posB || "?"}]`,
      "info"
    );

    // Only process if we have a current sample and active workout
    if (!this.currentSample || !this.currentWorkout) {
      return;
    }

    // Track top of range (u16[1])
    if (this.lastTopCounter === undefined) {
      this.lastTopCounter = topCounter;
    } else {
      // Check if top counter incremented
      let topDelta = 0;
      if (topCounter >= this.lastTopCounter) {
        topDelta = topCounter - this.lastTopCounter;
      } else {
        // Handle wrap-around
        topDelta = 0xffff - this.lastTopCounter + topCounter + 1;
      }

      if (topDelta > 0) {
        this.ensureWorkoutStartTime();
        // Reached top of range!
        this.addLogEntry(
          `TOP detected! Counter: ${this.lastTopCounter} -> ${topCounter}, pos=[${this.currentSample.posA}, ${this.currentSample.posB}]`,
          "success"
        );
        this.playRepTopSound();
        this.recordTopPosition(
          this.currentSample.posA,
          this.currentSample.posB
        );
        this.lastTopCounter = topCounter;

        // Check if we should complete at top of final rep
        if (
          this.stopAtTop &&
          !this.isJustLiftMode &&
          this.targetReps > 0 &&
          this.workingReps === this.targetReps - 1 &&
          !this._stopAtTopPending
        ) {
          // We're at targetReps - 1, and just reached top
          // This is the top of the final rep, complete now
          if (this.workingReps < this.targetReps) {
            this.workingReps = Math.min(this.targetReps, this.workingReps + 1);
            this.addLogEntry(
              `Working rep ${this.workingReps}/${this.targetReps} counted at the top`,
              "success"
            );
            this.updateRepCounters();
          }
          this.addLogEntry(
            "Reached top of final rep! Auto-completing workout...",
            "success"
          );
          this._stopAtTopPending = true;
          this.stopWorkout({ reason: "stop-at-top", complete: false })
            .catch((error) => {
              this.addLogEntry(
                `Failed to stop at top automatically: ${
                  error?.message || error
                }`,
                "error"
              );
            })
            .finally(() => {
              this.completeWorkout({ reason: "stop-at-top" });
              this._stopAtTopPending = false;
            }); // Must be explicitly stopped as the machine thinks the set isn't finished until the bottom of the final rep.
          this.lastRepCounter = completeCounter;
          return;
        }
      }
    }

    // Track rep complete / bottom of range (u16[2])
    if (this.lastRepCounter === undefined) {
      this.lastRepCounter = completeCounter;
      return;
    }

    // Check if counter incremented
    let delta = 0;
    if (completeCounter >= this.lastRepCounter) {
      delta = completeCounter - this.lastRepCounter;
    } else {
      // Handle wrap-around
      delta = 0xffff - this.lastRepCounter + completeCounter + 1;
    }

    if (delta > 0) {
      if (this._stopAtTopPending) {
        this.addLogEntry(
          "Stop-at-top pending; skipping bottom rep increment.",
          "info"
        );
        this.lastRepCounter = completeCounter;
        return;
      }
      this.ensureWorkoutStartTime();
      // Rep completed! Record bottom position
      this.addLogEntry(
        `BOTTOM detected! Counter: ${this.lastRepCounter} -> ${completeCounter}, pos=[${this.currentSample.posA}, ${this.currentSample.posB}]`,
        "success"
      );
      this.recordBottomPosition(
        this.currentSample.posA,
        this.currentSample.posB
      );

      const totalReps = this.warmupReps + this.workingReps + 1;

      if (totalReps <= this.warmupTarget) {
        // Still in warmup
        this.warmupReps++;
        this.addLogEntry(
          `Warmup rep ${this.warmupReps}/${this.warmupTarget} complete`,
          "success"
        );

        // Record when warmup ends (last warmup rep complete)
        if (
          this.warmupReps === this.warmupTarget &&
          this.currentWorkout &&
          !this.currentWorkout.warmupEndTime
        ) {
          this.currentWorkout.warmupEndTime = new Date();
        }
      } else {
        // Working reps
        this.workingReps++;

        if (this.targetReps > 0) {
          this.addLogEntry(
            `Working rep ${this.workingReps}/${this.targetReps} complete`,
            "success"
          );
        } else {
          this.addLogEntry(
            `Working rep ${this.workingReps} complete`,
            "success"
          );
        }

        // Auto-complete workout when target reps are reached (but not for Just Lift)
        // Only applies when stopAtTop is disabled
        if (
          !this.stopAtTop &&
          !this.isJustLiftMode &&
          this.targetReps > 0 &&
          this.workingReps >= this.targetReps
        ) {
          // Complete immediately at bottom (default behavior)
          this.addLogEntry(
            "Target reps reached! Auto-completing workout...",
            "success"
          );
          this.completeWorkout({ reason: "target-reps" });
        }
      }

      this.updateRepCounters();
    }

    this.lastRepCounter = completeCounter;
  }

  async stopWorkout(options = {}) {
    const {
      reason = "user",
      complete = true,
      skipPlanAdvance = false,
    } = options;

    try {
      if (this.device) {
        this.device.stopPropertyPolling?.();
        this.device.stopMonitorPolling?.();
      }
      await this.device.sendStopCommand();
      this.currentProgramParams = null;
      this._lastTargetSyncError = null;
      this._lastWeightSyncError = null;

      let stopMessage = "Workout stopped by user";
      if (reason === "auto-stop") {
        stopMessage = "Workout auto-stopped (Just Lift safety)";
      } else if (reason === "echo-auto-stop") {
        stopMessage = "Echo Just Lift auto-stop triggered";
      } else if (reason === "stop-at-top") {
        stopMessage = "Workout stopped at top of final rep";
      }
      this.addLogEntry(stopMessage, "info");

      if (complete) {
        this.completeWorkout({ reason, skipPlanAdvance });
      }
    } catch (error) {
      console.error("Stop workout error:", error);
      this.addLogEntry(`Failed to stop workout: ${error.message}`, "error");
      alert(`Failed to stop workout: ${error.message}`);
    }
  }

  async startProgram() {
    try {
      this.hidePRBanner();

      const modeSelect = document.getElementById("mode");
      const weightInput = document.getElementById("weight");
      const repsInput = document.getElementById("reps");
      const justLiftCheckbox = document.getElementById("justLiftCheckbox");
      const progressionInput = document.getElementById("progression");

      const baseMode = parseInt(modeSelect.value);
      const perCableDisplay = parseFloat(weightInput.value);
      const isJustLift = justLiftCheckbox.checked;
      const reps = isJustLift ? 0 : parseInt(repsInput.value);
      const progressionDisplay = parseFloat(progressionInput.value);

      const perCableKg = this.convertDisplayToKg(perCableDisplay);
      const progressionKg = this.convertDisplayToKg(progressionDisplay);

      // Validate inputs
      if (
        isNaN(perCableDisplay) ||
        isNaN(perCableKg) ||
        perCableKg < 0 ||
        perCableKg > 100
      ) {
        alert(`Please enter a valid weight (${this.getWeightRangeText()})`);
        return;
      }

      if (!isJustLift && (isNaN(reps) || reps < 1 || reps > 100)) {
        alert("Please enter a valid number of reps (1-100)");
        return;
      }

      if (
        isNaN(progressionDisplay) ||
        isNaN(progressionKg) ||
        progressionKg < -3 ||
        progressionKg > 3
      ) {
        alert(
          `Please enter a valid progression (${this.getProgressionRangeText()})`
        );
        return;
      }

      // Calculate effective weight (per_cable_kg + 10)
      const effectiveKg = perCableKg + 10.0;
      const effectiveDisplay = this.convertKgToDisplay(effectiveKg);

      const params = {
        mode: baseMode, // Not used directly, baseMode is used in protocol
        baseMode: baseMode,
        isJustLift: isJustLift,
        reps: reps,
        perCableKg: perCableKg,
        perCableDisplay: this.convertKgToDisplay(perCableKg),
        effectiveKg: effectiveKg,
        effectiveDisplay: effectiveDisplay,
        progressionKg: progressionKg,
        progressionDisplay: this.convertKgToDisplay(progressionKg),
        displayUnit: this.getUnitLabel(),
        sequenceID: 0x0b,
      };

      // Set rep targets before starting
      this.warmupTarget = 3; // Programs always use 3 warmup reps
      this.targetReps = reps;
      this.isJustLiftMode = isJustLift;
      this.lastRepCounter = undefined;
      this.lastTopCounter = undefined;

      // Reset workout state and set current workout info
      this.warmupReps = 0;
      this.workingReps = 0;
      const modeName = isJustLift
        ? `Just Lift (${ProgramModeNames[baseMode]})`
        : ProgramModeNames[baseMode];

      const planIndex = Number.isInteger(this.planCursor?.index)
        ? this.planCursor.index
        : null;
      const planItem =
        this.planActive && planIndex !== null
          ? this.planItems?.[planIndex] || null
          : null;
      const activePlanName = this.planActive
        ? this.getActivePlanDisplayName()
        : null;
      const planName =
        typeof activePlanName === "string" && activePlanName.trim().length > 0
          ? activePlanName.trim()
          : null;
      const planExerciseId = this.getPlanExerciseId(planItem);
      const planExerciseNumericId = this.getPlanExerciseNumericId(planItem);
      const cableCount = this.getPlanCableCount(planItem);
      const totalLoadKg = Number.isFinite(perCableKg)
        ? perCableKg * cableCount
        : null;

      this.currentWorkout = {
        mode: modeName || "Program",
        weightKg: perCableKg,
        originalWeightKg: perCableKg,
        adjustedWeightKg: perCableKg,
        targetReps: reps,
        startTime: null,
        warmupEndTime: null,
        endTime: null,
        setName: planItem?.name || null,
        setNumber:
          this.planActive && planItem ? this.planCursor?.set ?? null : null,
        setTotal: planItem?.sets ?? null,
        itemType: planItem?.type || "exercise",
        planName,
        exerciseId: planExerciseId,
        exerciseIdNew: planExerciseNumericId,
        cableCount,
        totalLoadKg,
      };
      this.updateWorkingCounterControlsState();
      this.initializeCurrentWorkoutPersonalBest();
      this.updateRepCounters();
      this.updateLiveWeightDisplay();
      this.updateCurrentSetLabel();

      // Enable auto-stop indicator if Just Lift mode (including Echo Just Lift)
      this.updateAutoStopTimerVisibility(isJustLift);

      this.currentProgramParams = { ...params };
      this._lastTargetSyncError = null;
      this._lastWeightSyncError = null;

      await this.device.startProgram(params);

      // Update stop button state
      this.updateStopButtonState();

      // Close sidebar on mobile after starting
      this.closeSidebar();
    } catch (error) {
      console.error("Start program error:", error);
      this.addLogEntry(`Failed to start program: ${error.message}`, "error");
      alert(`Failed to start program: ${error.message}`);
    }
  }

  async startEcho() {
    try {
      this.hidePRBanner();

      const levelSelect = document.getElementById("echoLevel");
      const eccentricInput = document.getElementById("eccentric");
      const targetInput = document.getElementById("targetReps");
      const echoJustLiftCheckbox = document.getElementById(
        "echoJustLiftCheckbox"
      );

      const level = parseInt(levelSelect.value) - 1; // Convert to 0-indexed
      const eccentricPct = parseInt(eccentricInput.value);
      const warmupReps = 3; // Hardcoded warmup reps for Echo mode
      const isJustLift = echoJustLiftCheckbox.checked;
      const targetReps = isJustLift ? 0 : parseInt(targetInput.value);

      // Validate inputs
      if (isNaN(eccentricPct) || eccentricPct < 0 || eccentricPct > 150) {
        alert("Please enter a valid eccentric percentage (0-150)");
        return;
      }

      if (
        !isJustLift &&
        (isNaN(targetReps) || targetReps < 0 || targetReps > 30)
      ) {
        alert("Please enter valid target reps (0-30)");
        return;
      }

      const params = {
        level: level,
        eccentricPct: eccentricPct,
        warmupReps: warmupReps,
        targetReps: targetReps,
        isJustLift: isJustLift,
        sequenceID: 0x01,
      };

      // Set rep targets before starting
      this.warmupTarget = 3; // Always 3 for Echo mode
      this.targetReps = targetReps;
      this.isJustLiftMode = isJustLift;
      this.lastRepCounter = undefined;
      this.lastTopCounter = undefined;
      this._lastTargetSyncError = null;
      this._lastWeightSyncError = null;

      // Reset workout state and set current workout info
      this.warmupReps = 0;
      this.workingReps = 0;
      const modeName = isJustLift
        ? `Just Lift Echo ${EchoLevelNames[level]}`
        : `Echo ${EchoLevelNames[level]}`;

      const planIndex = Number.isInteger(this.planCursor?.index)
        ? this.planCursor.index
        : null;
      const planItem =
        this.planActive && planIndex !== null
          ? this.planItems?.[planIndex] || null
          : null;
      const activePlanName = this.planActive
        ? this.getActivePlanDisplayName()
        : null;
      const planName =
        typeof activePlanName === "string" && activePlanName.trim().length > 0
          ? activePlanName.trim()
          : null;
      const planExerciseId = this.getPlanExerciseId(planItem);
      const planExerciseNumericId = this.getPlanExerciseNumericId(planItem);
      const cableCount = this.getPlanCableCount(planItem);
      const plannedPerCableKg = Number(planItem?.perCableKg);
      const totalLoadKg =
        Number.isFinite(plannedPerCableKg) && plannedPerCableKg > 0
          ? plannedPerCableKg * cableCount
          : null;

      this.currentWorkout = {
        mode: modeName,
        weightKg: 0, // Echo mode doesn't have fixed weight
        originalWeightKg: 0,
        adjustedWeightKg: 0,
        targetReps: targetReps,
        startTime: null,
        warmupEndTime: null,
        endTime: null,
        setName: planItem?.name || null,
        setNumber:
          this.planActive && planItem ? this.planCursor?.set ?? null : null,
        setTotal: planItem?.sets ?? null,
        itemType: planItem?.type || "echo",
        planName,
        exerciseId: planExerciseId,
        exerciseIdNew: planExerciseNumericId,
        cableCount,
        totalLoadKg,
      };
      this.updateWorkingCounterControlsState();
      this.initializeCurrentWorkoutPersonalBest();
      this.updateRepCounters();
      this.updateLiveWeightDisplay();
      this.updateCurrentSetLabel();

      // Enable auto-stop indicator if Just Lift mode (including Echo Just Lift)
      this.updateAutoStopTimerVisibility(isJustLift);

      await this.device.startEcho(params);

      // Update stop button state
      this.updateStopButtonState();

      // Close sidebar on mobile after starting
      this.closeSidebar();
    } catch (error) {
      console.error("Start Echo error:", error);
      this.addLogEntry(`Failed to start Echo mode: ${error.message}`, "error");
      alert(`Failed to start Echo mode: ${error.message}`);
    }
  }
  /* =========================
     PLAN — DATA HELPERS
     ========================= */

  getUnitLabelShort() {
    return this.getUnitLabel();
  } // alias for UI labels

  // Make an empty Exercise row
  makeExerciseRow() {
    return {
      type: "exercise",
      name: "Untitled Exercise",
      mode: ProgramMode.OLD_SCHOOL, // numeric mode
      perCableKg: 10, // stored as kg
      reps: 10,
      sets: 3,
      restSec: 60,
      cables: 2,
      justLift: false,
      stopAtTop: false,
      progressionKg: 0, // reuse progression logic if desired
      intensity: "none", // intensity technique (none|dropset|restpause|slownegatives)
    };
  }

  // Make an empty Echo row
  makeEchoRow() {
    return {
      type: "echo",
      name: "Echo Block",
      level: EchoLevel.HARD, // numeric 0..3
      eccentricPct: 100,
      targetReps: 2,
      sets: 3,
      restSec: 60,
      justLift: false,
      stopAtTop: false,
    };
  }
  // Apply a plan item to the visible sidebar UI (Program or Echo)
  // Also sets the global Stop-at-Top checkbox to match the item's setting.
  _applyItemToUI(item) {
    if (!item) {
      return;
    }

    this.stopAtTop = !!item.stopAtTop;

    const stopAtTopCheckbox = document.getElementById("stopAtTopCheckbox");
    if (stopAtTopCheckbox) {
      stopAtTopCheckbox.checked = this.stopAtTop;
    }

    if (item.type === "exercise") {
      const modeSelect = document.getElementById("mode");
      const weightInput = document.getElementById("weight");
      const repsInput = document.getElementById("reps");
      const progressionInput = document.getElementById("progression");
      const justLiftCheckbox = document.getElementById("justLiftCheckbox");

      const perCableKg = Number.isFinite(item.perCableKg)
        ? item.perCableKg
        : this.defaultPerCableKg;
      item.perCableKg = perCableKg;

      if (modeSelect) {
        modeSelect.value = String(item.mode);
      }
      if (weightInput) {
        weightInput.value = this.formatWeightValue(
          perCableKg,
          this.getWeightInputDecimals()
        );
        this._weightInputKg = perCableKg;
      }
      if (repsInput) {
        repsInput.value = String(item.reps);
      }
      if (progressionInput) {
        progressionInput.value = this.formatWeightValue(
          item.progressionKg,
          this.getProgressionInputDecimals()
        );
      }
      if (justLiftCheckbox) {
        justLiftCheckbox.checked = !!item.justLift;
        this.toggleJustLiftMode();
      }
    } else if (item.type === "echo") {
      const levelSelect = document.getElementById("echoLevel");
      const eccentricInput = document.getElementById("eccentric");
      const targetInput = document.getElementById("targetReps");
      const echoJustLiftCheckbox = document.getElementById(
        "echoJustLiftCheckbox"
      );

      if (levelSelect) {
        levelSelect.value = String((item.level ?? 0) + 1);
      }
      if (eccentricInput) {
        eccentricInput.value = String(item.eccentricPct ?? 100);
      }
      if (targetInput) {
        targetInput.value = String(item.targetReps ?? 0);
      }
      if (echoJustLiftCheckbox) {
        echoJustLiftCheckbox.checked = !!item.justLift;
        this.toggleEchoJustLiftMode();
      }
    }

    this.updateLiveWeightDisplay();
    this.updatePlanSetIndicator();
    this.updateCurrentSetLabel();
  }

  setDropboxStatus(message, options = {}) {
    const statusDiv = document.getElementById("dropboxSyncStatus");
    if (!statusDiv) {
      return;
    }
    statusDiv.textContent = message;
    if (options.color) {
      statusDiv.style.color = options.color;
    } else if (!options.preserveColor) {
      statusDiv.style.color = "";
    }
  }

  logDropboxConsole(context, message, options = {}) {
    const prefix = `[WorkoutTime][Dropbox][${context}]`;
    const { level = "info" } = options;
    const output = `${prefix} ${message}`;
    if (level === "error") {
      console.error(output);
    } else {
      console.log(output);
    }
  }

  toNumericExerciseId(value) {
    if (value === null || value === undefined) {
      return null;
    }
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) {
      return null;
    }
    const integer = Math.trunc(numeric);
    if (integer !== numeric) {
      return null;
    }
    if (integer < 0 || integer > 0xffff) {
      return null;
    }
    return integer;
  }

  getPlanExerciseNumericId(planItem) {
    if (!planItem || typeof planItem !== "object") {
      return null;
    }

    const candidates = [
      planItem.exerciseIdNew,
      planItem.id_new,
      planItem.builderMeta?.exerciseIdNew,
      planItem.builderMeta?.exerciseNumericId,
      planItem.builderMeta?.exercise?.id_new,
    ];

    for (const candidate of candidates) {
      const numeric = this.toNumericExerciseId(candidate);
      if (numeric !== null) {
        return numeric;
      }
    }

    return null;
  }

  getPlanExerciseId(planItem) {
    if (!planItem || typeof planItem !== "object") {
      return null;
    }

    const candidate =
      typeof planItem.exerciseId === "string"
        ? planItem.exerciseId
        : typeof planItem.id === "string"
        ? planItem.id
        : planItem.builderMeta?.exerciseId;

    if (typeof candidate === "string" && candidate.trim().length > 0) {
      return candidate.trim();
    }

    return null;
  }

  getPlanCableCount(planItem) {
    const raw = Number(planItem?.cables);
    if (Number.isFinite(raw) && raw >= 1) {
      return Math.min(2, Math.max(1, raw));
    }
    return 2;
  }

  getWorkoutExerciseId(workout) {
    if (!workout || typeof workout !== "object") {
      return null;
    }
    const candidate =
      workout.exerciseId ||
      workout.planExerciseId ||
      workout.builderMeta?.exerciseId ||
      null;
    if (typeof candidate === "string" && candidate.trim().length > 0) {
      return candidate.trim();
    }
    return null;
  }

  extractCableCountFromWorkout(workout) {
    if (!workout || typeof workout !== "object") {
      return null;
    }
    const sources = [
      workout.cableCount,
      workout.cables,
      workout.builderMeta?.cables,
    ];
    for (const source of sources) {
      const value = Number(source);
      if (Number.isFinite(value) && value > 0) {
        return Math.min(2, Math.max(1, value));
      }
    }
    return 2;
  }

  deriveTotalLoadKg(workout) {
    if (!workout || typeof workout !== "object") {
      return null;
    }
    const stored = Number(workout.totalLoadKg);
    if (Number.isFinite(stored) && stored > 0) {
      return stored;
    }
    const perCableKg = Number(workout.weightKg);
    if (!Number.isFinite(perCableKg) || perCableKg <= 0) {
      return null;
    }
    const cables = this.extractCableCountFromWorkout(workout);
    if (!Number.isFinite(cables) || cables <= 0) {
      return null;
    }
    return perCableKg * cables;
  }
}

const planSummaryMixin = window.VitruvianPlanSummaryPrototype;
const dropboxMixin = window.VitruvianDropboxPrototype;
const historyRecordsMixin = window.VitruvianHistoryRecordsPrototype;
const audioMixin = window.VitruvianAudioPrototype;
const uiMixin = window.VitruvianUiPrototype;
const deviceMixin = window.VitruvianDevicePrototype;
const workoutMixin = window.VitruvianWorkoutPrototype;
const planBuilderMixin = window.VitruvianPlanBuilderPrototype;

[
  planSummaryMixin,
  dropboxMixin,
  historyRecordsMixin,
  audioMixin,
  uiMixin,
  deviceMixin,
  workoutMixin,
  planBuilderMixin,
].forEach((mixin) => {
  if (mixin && typeof mixin === "object") {
    Object.assign(VitruvianApp.prototype, mixin);
  }
});

if (typeof window !== "undefined") {
  window.VitruvianApp = VitruvianApp;
}

const shouldAutoInit =
  typeof window === "undefined" ||
  window.__VITRUVIAN_DISABLE_AUTO_INIT !== true;

let app = null;
if (shouldAutoInit) {
  app = new VitruvianApp();
  if (typeof window !== "undefined") {
    window.app = app;
  }

  app.addLogEntry("Vitruvian Web Control Ready", "success");
  app.addLogEntry('Click "Connect to Device" to begin', "info");
  app.addLogEntry("", "info");
  app.addLogEntry("Requirements:", "info");
  app.addLogEntry("- Chrome, Edge, or Opera browser", "info");
  app.addLogEntry("- HTTPS connection (or localhost)", "info");
  app.addLogEntry("- Bluetooth enabled on your device", "info");
}
