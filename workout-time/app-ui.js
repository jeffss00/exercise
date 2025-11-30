(function (global) {
  const root = typeof global === "undefined" ? globalThis : global;
  const shared = root.VitruvianAppShared || {};
  const {
    sharedGetUnitPreference = null,
    sharedSetUnitPreference = null,
    sharedConvertKgToUnit = (value) => value,
    sharedConvertUnitToKg = (value) => value,
  } = shared;

  const UiPrototype = {
    setupUnitControls() {
      const toggleButton = document.getElementById("unitToggleButton");
      this._unitToggleButton = toggleButton || null;

      if (toggleButton) {
        const handleToggle = (event) => {
          if (event) {
            event.preventDefault();
          }
          const nextUnit = this.weightUnit === "kg" ? "lb" : "kg";
          this.setWeightUnit(nextUnit, {
            previousUnit: this.weightUnit,
            force: true,
          });
        };

        toggleButton.addEventListener("click", handleToggle);
        toggleButton.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            handleToggle(event);
          }
        });
      }

      const storedUnit = this.loadStoredWeightUnit();

      if (storedUnit !== this.weightUnit) {
        this.setWeightUnit(storedUnit, {
          previousUnit: this.weightUnit,
          force: true,
        });
      } else {
        this.onUnitChanged();
        this.saveWeightUnitPreference();
      }
    },

    setupThemeToggle() {
      const toggleButton = document.getElementById("themeToggle");

      if (toggleButton) {
        toggleButton.addEventListener("click", () => {
          const next = this.theme === "dark" ? "light" : "dark";
          this.setTheme(next);
        });
      }

      this.setTheme(this.theme, { skipSave: true });
    },

    loadStoredTheme() {
      if (typeof window === "undefined" || !window.localStorage) {
        return "light";
      }
      try {
        const stored = window.localStorage.getItem("vitruvian.theme");
        return stored === "dark" ? "dark" : "light";
      } catch {
        return "light";
      }
    },

    setTheme(theme, options = {}) {
      const normalized = theme === "dark" ? "dark" : "light";
      this.theme = normalized;

      if (typeof document !== "undefined" && document.body) {
        document.body.classList.toggle("dark-theme", normalized === "dark");
      }

      if (
        !options.skipSave &&
        typeof window !== "undefined" &&
        window.localStorage
      ) {
        try {
          window.localStorage.setItem("vitruvian.theme", normalized);
        } catch {
          /* ignore storage errors */
        }
      }

      this.updateThemeToggleUI();
      this.renderPlanUI();
      this.updatePersonalBestDisplay();
      this.updateLiveWeightDisplay();
    },

    registerAppVersionListener() {
      if (
        typeof document === "undefined" ||
        typeof document.addEventListener !== "function"
      ) {
        return;
      }

      const updateVersionBadge = () => {
        this.applyAppVersion();
      };

      document.addEventListener(
        "workouttime:version-ready",
        updateVersionBadge,
        {
          once: true,
        }
      );
    },

    applyAppVersion() {
      const root =
        typeof globalThis !== "undefined"
          ? globalThis
          : typeof window !== "undefined"
          ? window
          : null;

      const badge =
        typeof document !== "undefined"
          ? document.getElementById("appVersionBadge")
          : null;

      if (!badge) {
        return;
      }

      const versionInfo = (root && root.WorkoutTimeAppInfo) || {};
      const appVersion =
        typeof versionInfo.version === "string" &&
        versionInfo.version.trim().length > 0
          ? versionInfo.version.trim()
          : null;

      if (!appVersion) {
        badge.hidden = true;
        badge.removeAttribute("title");
        delete badge.dataset.version;
        return;
      }

      const label =
        typeof versionInfo.getVersionLabel === "function"
          ? versionInfo.getVersionLabel({ prefix: "v" })
          : `v${appVersion}`;

      badge.textContent = label;
      badge.hidden = false;
      badge.setAttribute("title", `App version ${appVersion}`);
      badge.setAttribute("aria-label", `Application version ${label}`);
      badge.dataset.version = appVersion;
    },

    updateThemeToggleUI() {
      const toggleButton = document.getElementById("themeToggle");
      if (!toggleButton) {
        return;
      }
      const isDark = this.theme === "dark";
      toggleButton.setAttribute("aria-pressed", isDark ? "true" : "false");
      toggleButton.classList.toggle("is-dark", isDark);

      const label = toggleButton.querySelector(".theme-toggle__label");
      const icon = toggleButton.querySelector(".theme-toggle__icon");
      if (label) {
        label.textContent = isDark ? "Dark Mode" : "Light Mode";
      }
      if (icon) {
        icon.textContent = isDark ? "🌙" : "🌞";
      }
    },

    updateUnitToggleUI() {
      if (!this._unitToggleButton) {
        this._unitToggleButton = document.getElementById("unitToggleButton");
      }

      const button = this._unitToggleButton;
      if (!button) {
        return;
      }

      button.dataset.activeUnit = this.weightUnit;
      const friendly = this.weightUnit === "kg" ? "kilograms" : "pounds";
      button.setAttribute(
        "aria-label",
        `Toggle between kilograms and pounds (currently ${friendly})`
      );
      button.setAttribute(
        "aria-pressed",
        this.weightUnit === "lb" ? "true" : "false"
      );
    },

    setWeightUnit(unit, options = {}) {
      const normalized = unit === "lb" ? "lb" : "kg";
      if (!options.force && normalized === this.weightUnit) {
        return;
      }

      const previousUnit =
        options.previousUnit && (options.previousUnit === "lb" ? "lb" : "kg");
      this.weightUnit = normalized;

      const weightInput = document.getElementById("weight");
      const progressionInput = document.getElementById("progression");

      const weightKg =
        typeof this._weightInputKg === "number" ? this._weightInputKg : null;
      const progressionKg =
        typeof this._currentProgressionKg === "number"
          ? this._currentProgressionKg
          : null;

      if (weightInput && weightKg !== null && !Number.isNaN(weightKg)) {
        weightInput.value = this.formatWeightValue(
          weightKg,
          this.getWeightInputDecimals()
        );
      }

      if (
        progressionInput &&
        progressionKg !== null &&
        !Number.isNaN(progressionKg)
      ) {
        progressionInput.value = this.formatWeightValue(
          progressionKg,
          this.getProgressionInputDecimals()
        );
      }

      this.onUnitChanged();
      if (!options.skipSave) {
        this.saveWeightUnitPreference();
      }
    },

    onUnitChanged() {
      this.updateUnitToggleUI();
      this.updateLiveWeightDisplay();

      const weightLabel = document.getElementById("weightLabel");
      if (weightLabel) {
        weightLabel.textContent = `Weight per cable (${this.getUnitLabel()}):`;
      }

      const progressionLabel = document.getElementById("progressionLabel");
      if (progressionLabel) {
        progressionLabel.textContent = `Progression/Regression (${this.getUnitLabel()} per rep):`;
      }

      const progressionHint = document.getElementById("progressionHint");
      if (progressionHint) {
        progressionHint.textContent = this.getProgressionRangeText();
      }

      this.updateInputsForUnit();
      this.handlePlanUnitPreferenceChange();
      this.renderPlanUI();
      this.renderLoadDisplays(this.currentSample);
      this.updateHistoryDisplay();
      this.applyUnitToChart();
      this.updatePersonalBestDisplay();
      this.updatePositionBarColors(this.currentSample);

      this.syncPersonalRecordsToDropbox({
        reason: "unit-change",
        force: true,
        silent: true,
      }).catch(() => {
        /* errors handled inside syncPersonalRecordsToDropbox */
      });
    },

    updateInputsForUnit() {
      const weightInput = document.getElementById("weight");
      if (weightInput) {
        const minDisplay = this.convertKgToDisplay(0);
        const maxDisplay = this.convertKgToDisplay(100);
        weightInput.min = minDisplay.toFixed(this.getWeightInputDecimals());
        weightInput.max = maxDisplay.toFixed(this.getWeightInputDecimals());
        weightInput.step = 0.1;
      }

      const progressionInput = document.getElementById("progression");
      if (progressionInput) {
        const maxDisplay = this.convertKgToDisplay(3);
        progressionInput.min = (-maxDisplay).toFixed(
          this.getProgressionInputDecimals()
        );
        progressionInput.max = maxDisplay.toFixed(
          this.getProgressionInputDecimals()
        );
        progressionInput.step = 0.1;
      }
    },

    getWeightRangeText() {
      const min = this.convertKgToDisplay(0);
      const max = this.convertKgToDisplay(100);
      return `${min.toFixed(this.getWeightInputDecimals())}-${max.toFixed(
        this.getWeightInputDecimals()
      )} ${this.getUnitLabel()}`;
    },

    getProgressionRangeText() {
      const maxDisplay = this.convertKgToDisplay(3);
      const decimals = this.getProgressionInputDecimals();
      const formatted = maxDisplay.toFixed(decimals);
      return `+${formatted} to -${formatted} ${this.getUnitLabel()}`;
    },

    loadStoredWeightUnit() {
      const sharedUnit =
        typeof sharedGetUnitPreference === "function"
          ? sharedGetUnitPreference()
          : null;
      if (sharedUnit === "lb" || sharedUnit === "kg") {
        return sharedUnit;
      }
      if (typeof window === "undefined" || !window.localStorage) {
        return "kg";
      }
      try {
        const stored = localStorage.getItem("vitruvian.weightUnit");
        if (stored === "lb" || stored === "kg") {
          return stored;
        }
      } catch {
        // Ignore storage errors and fall back to default.
      }
      return "kg";
    },

    saveWeightUnitPreference() {
      const normalized = this.weightUnit === "lb" ? "lb" : "kg";
      if (typeof sharedSetUnitPreference === "function") {
        sharedSetUnitPreference(normalized);
      }
      if (typeof window === "undefined" || !window.localStorage) {
        return;
      }
      try {
        localStorage.setItem("vitruvian.weightUnit", normalized);
      } catch {
        // Ignore storage errors (e.g., private browsing).
      }
    },

    getUnitLabel(unit = this.weightUnit) {
      return unit === "lb" ? "lb" : "kg";
    },

    getFriendlyUnitLabel(unit = this.weightUnit) {
      return unit === "lb" ? "pounds" : "kilograms";
    },

    getLoadDisplayDecimals() {
      return this.getLoadDisplayDecimalsForUnit(this.weightUnit);
    },

    getLoadDisplayDecimalsForUnit(unit) {
      return unit === "lb" ? 1 : 1;
    },

    getWeightInputDecimals() {
      return this.getLoadDisplayDecimalsForUnit(this.weightUnit);
    },

    getProgressionInputDecimals() {
      return this.getProgressionDisplayDecimalsForUnit(this.weightUnit);
    },

    getProgressionDisplayDecimalsForUnit(unit) {
      return unit === "lb" ? 1 : 1;
    },

    convertKgToDisplay(kg, unit = this.weightUnit) {
      if (kg === null || kg === undefined || isNaN(kg)) {
        return NaN;
      }
      const normalized = unit === "lb" ? "lb" : "kg";
      const converted = sharedConvertKgToUnit(kg, normalized);
      return Number.isFinite(converted) ? converted : NaN;
    },

    convertDisplayToKg(value, unit = this.weightUnit) {
      if (value === null || value === undefined || isNaN(value)) {
        return NaN;
      }
      const normalized = unit === "lb" ? "lb" : "kg";
      const converted = sharedConvertUnitToKg(value, normalized);
      return Number.isFinite(converted) ? converted : NaN;
    },

    applyUnitToChart() {
      if (
        !this.chartManager ||
        typeof this.chartManager.setLoadUnit !== "function"
      ) {
        return;
      }

      const unitLabel = this.getUnitLabel();
      const decimals = this.getLoadDisplayDecimalsForUnit(unitLabel);

      this.chartManager.setLoadUnit({
        label: unitLabel,
        decimals,
        toDisplay: (kg) => this.convertKgToDisplay(kg, unitLabel),
      });
    },

    formatWeightValue(kg, decimals = undefined, unit = this.weightUnit) {
      if (kg === null || kg === undefined || isNaN(kg)) {
        return "";
      }

      const resolvedUnit = unit === "lb" ? "lb" : "kg";
      const resolvedDecimals = Number.isFinite(decimals)
        ? decimals
        : this.getLoadDisplayDecimalsForUnit(resolvedUnit);
      const displayValue = this.convertKgToDisplay(kg, resolvedUnit);
      return Number.isFinite(displayValue)
        ? displayValue.toFixed(resolvedDecimals)
        : "";
    },

    formatWeightWithUnit(kg, decimals = undefined, unit = this.weightUnit) {
      const resolvedUnit = unit === "lb" ? "lb" : "kg";
      const value = this.formatWeightValue(kg, decimals, resolvedUnit);
      if (!value) {
        return value;
      }
      return `${value} ${this.getUnitLabel(resolvedUnit)}`;
    },

    toggleSidebar() {
      const sidebar = document.getElementById("sidebar");
      const overlay = document.getElementById("overlay");
      if (!sidebar) {
        return;
      }

      const isDesktop = this.isDesktopLayout();

      if (isDesktop) {
        this.sidebarCollapsed = !this.sidebarCollapsed;
        this.applySidebarCollapsedState();
        this.saveSidebarPreference(this.sidebarCollapsed);
      } else {
        sidebar.classList.toggle("open");
        if (overlay) {
          overlay.classList.toggle("show");
        }
        const isOpen = sidebar.classList.contains("open");
        if (document.body) {
          document.body.classList.toggle("sidebar-open", isOpen);
        }
        this.updateSidebarToggleVisual();
      }

      this.requestChartResize();
    },

    closeSidebar() {
      const sidebar = document.getElementById("sidebar");
      const overlay = document.getElementById("overlay");
      if (!sidebar) {
        return;
      }

      const isDesktop = this.isDesktopLayout();
      if (isDesktop) {
        return;
      }

      sidebar.classList.remove("open");
      if (overlay) {
        overlay.classList.remove("show");
      }
      if (document.body) {
        document.body.classList.remove("sidebar-open");
      }
      this.updateSidebarToggleVisual();

      this.requestChartResize();
    },

    applySidebarCollapsedState() {
      const sidebar = document.getElementById("sidebar");
      const sidebarToggle = document.getElementById("sidebarToggle");
      const isDesktop = this.isDesktopLayout();
      const collapsed = !!this.sidebarCollapsed && isDesktop;

      if (sidebar) {
        sidebar.classList.toggle("collapsed", collapsed);
        if (!isDesktop) {
          sidebar.classList.remove("collapsed");
        }
      }

      if (document.body) {
        document.body.classList.toggle("sidebar-collapsed", collapsed);
        if (!isDesktop) {
          document.body.classList.remove("sidebar-collapsed");
        }
      }

      if (sidebarToggle) {
        sidebarToggle.classList.toggle("is-collapsed", collapsed);
      }

      this.updateSidebarToggleVisual();
    },

    updateSidebarToggleVisual() {
      const toggle = document.getElementById("sidebarToggle");
      if (!toggle) {
        return;
      }

      const icon = toggle.querySelector("i");
      const isDesktop = this.isDesktopLayout();
      const sidebar = document.getElementById("sidebar");
      const isOpen = sidebar?.classList.contains("open");

      if (isDesktop) {
        const collapsed = !!this.sidebarCollapsed;
        toggle.setAttribute(
          "aria-label",
          collapsed ? "Expand sidebar" : "Collapse sidebar"
        );
        if (icon) {
          icon.className = collapsed
            ? "bi bi-chevron-right"
            : "bi bi-chevron-left";
        }
      } else {
        toggle.setAttribute("aria-label", isOpen ? "Close menu" : "Open menu");
        if (icon) {
          icon.className = isOpen ? "bi bi-x-lg" : "bi bi-list";
        }
      }
    },

    isDesktopLayout() {
      if (
        typeof window === "undefined" ||
        typeof window.matchMedia !== "function"
      ) {
        return true;
      }
      if (this.isPortraitTabletLayout()) {
        return false;
      }
      return window.matchMedia("(min-width: 1025px)").matches;
    },

    isPortraitTabletLayout() {
      if (
        typeof window === "undefined" ||
        typeof window.matchMedia !== "function"
      ) {
        return false;
      }
      return window.matchMedia(
        "(orientation: portrait) and (min-width: 769px) and (max-width: 1024px)"
      ).matches;
    },

    loadSidebarPreference() {
      if (typeof window === "undefined" || !window.localStorage) {
        this.sidebarCollapsed = false;
        return;
      }
      try {
        const raw = window.localStorage.getItem("vitruvian.sidebar.collapsed");
        this.sidebarCollapsed = raw === "true";
      } catch {
        this.sidebarCollapsed = false;
      }
    },

    saveSidebarPreference(collapsed) {
      if (typeof window === "undefined" || !window.localStorage) {
        return;
      }
      try {
        window.localStorage.setItem(
          "vitruvian.sidebar.collapsed",
          collapsed ? "true" : "false"
        );
      } catch {
        // ignore storage issues
      }
    },
  };

  root.VitruvianUiPrototype = UiPrototype;
})(typeof window !== "undefined" ? window : globalThis);
