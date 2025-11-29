// Resistance band simulation for variable resistance training.
// Based on Hooke's Law (F = kx) with curves matching real band behavior.
// Shared module for use in both main site and workout-time app.

// --- constants (self-contained for portability) -----------------------------

const BAND_CONFIG = {
  MIN_TENSION_RATIO: 0.15,
  DEFAULT_CURVE: "STANDARD",
};

const BAND_CURVES = [
  {
    value: "STANDARD",
    label: "Standard",
    description: "Light at bottom → Heavy at top",
  },
  {
    value: "REVERSE",
    label: "Reverse",
    description: "Heavy at bottom → Light at top",
  },
  {
    value: "LINEAR",
    label: "Linear (Hooke's Law)",
    description: "Even progression throughout ROM",
  },
  { value: "STEEP", label: "Steep", description: "Doubled/stacked bands feel" },
  {
    value: "ACCOMMODATING",
    label: "Accommodating",
    description: "50% constant + 50% variable",
  },
];

const BAND_CURVE_VALUES = new Set(BAND_CURVES.map((c) => c.value));

// --- helpers ----------------------------------------------------------------

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

// --- core calculations ------------------------------------------------------

// Calculate tension ratio for a given ROM percentage and curve type.
const calculateTensionRatio = (
  romPct,
  curve = BAND_CONFIG.DEFAULT_CURVE,
  minRatio = BAND_CONFIG.MIN_TENSION_RATIO
) => {
  const rom = clamp(romPct, 0, 100);
  const romNormalized = rom / 100;
  const variableRange = 1 - minRatio;

  switch (curve) {
    case "STANDARD":
    case "LINEAR":
      return minRatio + variableRange * romNormalized;

    case "REVERSE":
      return 1 - variableRange * romNormalized;

    case "STEEP":
      return minRatio + variableRange * Math.pow(romNormalized, 1.5);

    case "ACCOMMODATING":
      return 0.5 + 0.5 * (minRatio + variableRange * romNormalized);

    default:
      return minRatio + variableRange * romNormalized;
  }
};

// Calculate instantaneous resistance at a given ROM position.
const calculateBandResistance = (targetWeight, romPct, options = {}) => {
  const curve = options.curve || BAND_CONFIG.DEFAULT_CURVE;
  const minRatio =
    typeof options.minRatio === "number"
      ? options.minRatio
      : BAND_CONFIG.MIN_TENSION_RATIO;

  if (!Number.isFinite(targetWeight) || targetWeight < 0) {
    return 0;
  }

  const tensionRatio = calculateTensionRatio(romPct, curve, minRatio);
  return targetWeight * tensionRatio;
};

// --- profile factory --------------------------------------------------------

// Create a band profile object for real-time workout use.
const createBandProfile = (config = {}) => {
  const targetWeight = Math.max(0, Number(config.targetWeight) || 0);
  const curve = BAND_CURVE_VALUES.has(config.curve)
    ? config.curve
    : BAND_CONFIG.DEFAULT_CURVE;
  const unit = config.unit || "lb";
  const smoothingMs = Math.max(0, Number(config.smoothingMs) || 100);

  // State for smoothing
  let lastRom = null;
  let lastTimestamp = null;
  let smoothedRom = null;

  return {
    targetWeight,
    curve,
    unit,

    getResistanceAtRom(romPct) {
      return calculateBandResistance(targetWeight, romPct, { curve });
    },

    getSmoothedResistance(romPct, timestamp) {
      const now = timestamp || Date.now();

      if (lastTimestamp === null || lastRom === null || smoothedRom === null) {
        lastRom = romPct;
        lastTimestamp = now;
        smoothedRom = romPct;
        return calculateBandResistance(targetWeight, romPct, { curve });
      }

      const dt = Math.max(1, now - lastTimestamp);
      const alpha = 1 - Math.exp(-dt / smoothingMs);
      smoothedRom = alpha * romPct + (1 - alpha) * smoothedRom;
      lastRom = romPct;
      lastTimestamp = now;

      return calculateBandResistance(targetWeight, smoothedRom, { curve });
    },

    resetSmoothing() {
      lastRom = null;
      lastTimestamp = null;
      smoothedRom = null;
    },

    getResistanceRange() {
      const min = calculateBandResistance(targetWeight, 0, { curve });
      const max = calculateBandResistance(targetWeight, 100, { curve });
      return {
        min: Math.min(min, max),
        max: Math.max(min, max),
        range: Math.abs(max - min),
      };
    },

    isAscending() {
      return curve !== "REVERSE";
    },
  };
};

// Validate that a curve value is valid.
const isValidCurve = (curveValue) => BAND_CURVE_VALUES.has(curveValue);

// --- exports ----------------------------------------------------------------

export {
  BAND_CONFIG,
  BAND_CURVES,
  calculateTensionRatio,
  calculateBandResistance,
  createBandProfile,
  isValidCurve,
};

const sharedApi = {
  BAND_CONFIG,
  BAND_CURVES,
  calculateTensionRatio,
  calculateBandResistance,
  createBandProfile,
  isValidCurve,
};

if (typeof globalThis !== "undefined") {
  globalThis.BandUtils = {
    ...(globalThis.BandUtils || {}),
    ...sharedApi,
  };
}

export default sharedApi;
