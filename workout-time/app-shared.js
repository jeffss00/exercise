(function (global) {
  const root = typeof global === "undefined" ? globalThis : global;
  const weightUtils = root?.WeightUtils || {};
  let sharedEchoTelemetry = root?.EchoTelemetry || null;
  let sharedAnalyzePhases = null;
  let sharedIsEchoWorkout = null;

  const resolveSharedEchoTelemetry = () => {
    if (typeof root === "undefined") {
      sharedEchoTelemetry = null;
      return sharedEchoTelemetry;
    }
    if (root.EchoTelemetry && root.EchoTelemetry !== sharedEchoTelemetry) {
      sharedEchoTelemetry = root.EchoTelemetry;
    }
    return sharedEchoTelemetry;
  };

  const LB_PER_KG = weightUtils.LB_PER_KG || 2.2046226218488;
  const KG_PER_LB = weightUtils.KG_PER_LB || 1 / LB_PER_KG;

  const fallbackConvertKgToUnit = (kg, unit = "kg") => {
    if (kg === null || kg === undefined || isNaN(kg)) {
      return NaN;
    }
    return unit === "lb" ? kg * LB_PER_KG : kg;
  };

  const fallbackConvertUnitToKg = (value, unit = "kg") => {
    if (value === null || value === undefined || isNaN(value)) {
      return NaN;
    }
    return unit === "lb" ? value * KG_PER_LB : value;
  };

  const sharedConvertKgToUnit =
    typeof weightUtils.convertKgToUnit === "function"
      ? weightUtils.convertKgToUnit
      : fallbackConvertKgToUnit;

  const sharedConvertUnitToKg =
    typeof weightUtils.convertUnitToKg === "function"
      ? weightUtils.convertUnitToKg
      : fallbackConvertUnitToKg;

  const sharedGetUnitPreference =
    typeof weightUtils.getStoredUnitPreference === "function"
      ? weightUtils.getStoredUnitPreference
      : null;

  const sharedSetUnitPreference =
    typeof weightUtils.setStoredUnitPreference === "function"
      ? weightUtils.setStoredUnitPreference
      : null;

  const refreshSharedEchoTelemetryHelpers = () => {
    const telemetry = resolveSharedEchoTelemetry();
    sharedAnalyzePhases =
      typeof telemetry?.analyzeMovementPhases === "function"
        ? telemetry.analyzeMovementPhases
        : typeof telemetry?.analyzeEchoWorkout === "function"
          ? telemetry.analyzeEchoWorkout
          : null;
    sharedIsEchoWorkout =
      typeof telemetry?.isEchoWorkout === "function" ? telemetry.isEchoWorkout : null;
  };

  const escapeHtml = (value) => {
    const str = value === null || value === undefined ? "" : String(value);
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  };

  refreshSharedEchoTelemetryHelpers();

  const shared = {
    LB_PER_KG,
    KG_PER_LB,
    DEFAULT_PER_CABLE_KG: 4,
    MIN_ACTIVE_CABLE_RANGE: 35,
    AUTO_STOP_RANGE_THRESHOLD: 50,
    EXCEL_MAX_ROWS: 1_048_576,
    PR_HIGHLIGHT_STYLE: {
      fill: {
        patternType: "solid",
        fgColor: { rgb: "FFC6EFCE" },
        bgColor: { rgb: "FFC6EFCE" },
      },
    },
    HEADER_STYLE: {
      fill: {
        patternType: "solid",
        fgColor: { rgb: "FF1F4E78" },
        bgColor: { rgb: "FF1F4E78" },
      },
      font: {
        color: { rgb: "FFFFFFFF" },
        bold: true,
      },
    },
    WORKOUT_TAB_COLOR: { rgb: "FF2E75B6" },
    PR_TAB_COLOR: { rgb: "FFF1C232" },
    PLAN_SUMMARY_FLAT_AMOUNTS: [0.5, 1, 1.5, 2, 2.5, 5],
    PLAN_SUMMARY_PERCENT_AMOUNTS: [0.5, 1, 1.5, 2, 2.5, 5],
    FILTERED_HISTORY_PAGE_SIZE: 20,
    sharedConvertKgToUnit,
    sharedConvertUnitToKg,
    sharedGetUnitPreference,
    sharedSetUnitPreference,
    resolveSharedEchoTelemetry,
    refreshSharedEchoTelemetryHelpers,
    escapeHtml,
    getSharedAnalyzePhases: () => sharedAnalyzePhases,
    getSharedIsEchoWorkout: () => sharedIsEchoWorkout,
  };

  root.VitruvianAppShared = shared;
})(typeof window !== "undefined" ? window : globalThis);

