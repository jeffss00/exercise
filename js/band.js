// Resistance band simulation for variable resistance training.
// Based on Hooke's Law (F = kx) with curves matching real band behavior.
import { BAND_CONFIG, BAND_CURVES } from "./constants.js";

// --- helpers ----------------------------------------------------------------

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

// --- core calculations ------------------------------------------------------

// Calculate tension ratio for a given ROM percentage and curve type.
// Returns the percentage of target weight to apply (0.15 to 1.0 for most curves).
export function calculateTensionRatio(
  romPct,
  curve = BAND_CONFIG.DEFAULT_CURVE,
  minRatio = BAND_CONFIG.MIN_TENSION_RATIO
) {
  const rom = clamp(romPct, 0, 100);
  const romNormalized = rom / 100;
  const variableRange = 1 - minRatio;

  switch (curve) {
    case "STANDARD":
    case "LINEAR":
      // Light at bottom → Heavy at top (pure Hooke's Law)
      return minRatio + variableRange * romNormalized;

    case "REVERSE":
      // Heavy at bottom → Light at top (reverse bands)
      return 1 - variableRange * romNormalized;

    case "STEEP":
      // Steeper curve for doubled/stacked bands effect
      return minRatio + variableRange * Math.pow(romNormalized, 1.5);

    case "ACCOMMODATING":
      // 50% constant base load + 50% variable band load
      return 0.5 + 0.5 * (minRatio + variableRange * romNormalized);

    default:
      return minRatio + variableRange * romNormalized;
  }
}

// Calculate instantaneous resistance at a given ROM position.
// Core formula: resistance = targetWeight × tensionRatio
export function calculateBandResistance(targetWeight, romPct, options = {}) {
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
}

// --- UI helpers -------------------------------------------------------------

// Get key resistance points for UI display.
export function getKeyPoints(targetWeight, curve = BAND_CONFIG.DEFAULT_CURVE) {
  return {
    bottom: calculateBandResistance(targetWeight, 0, { curve }),
    quarter: calculateBandResistance(targetWeight, 25, { curve }),
    mid: calculateBandResistance(targetWeight, 50, { curve }),
    threeQuarter: calculateBandResistance(targetWeight, 75, { curve }),
    top: calculateBandResistance(targetWeight, 100, { curve }),
  };
}

// Generate curve data points for charting.
export function getCurveData(
  targetWeight,
  curve = BAND_CONFIG.DEFAULT_CURVE,
  points = 21
) {
  const data = [];
  const step = 100 / (points - 1);
  for (let i = 0; i < points; i++) {
    const rom = Math.min(100, i * step);
    data.push({
      rom,
      resistance: calculateBandResistance(targetWeight, rom, { curve }),
    });
  }
  return data;
}

// Get descriptive text for a curve type.
export function getCurveDescription(curveValue) {
  const curveOption = BAND_CURVES.find((c) => c.value === curveValue);
  return curveOption ? curveOption.description : "";
}

// Validate that a curve value is valid.
export function isValidCurve(curveValue) {
  return BAND_CURVES.some((c) => c.value === curveValue);
}

// --- profile factory --------------------------------------------------------

// Create a band profile object for real-time workout use.
// Encapsulates configuration and provides methods for resistance lookup.
export function createBandProfile(config = {}) {
  const targetWeight = Math.max(0, Number(config.targetWeight) || 0);
  const curve = BAND_CURVES.some((c) => c.value === config.curve)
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

    // Get instantaneous resistance at a given ROM.
    getResistanceAtRom(romPct) {
      return calculateBandResistance(targetWeight, romPct, { curve });
    },

    // Get smoothed resistance for real-time telemetry use.
    // Applies exponential smoothing to reduce jitter.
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

    // Reset smoothing state (call when starting a new set).
    resetSmoothing() {
      lastRom = null;
      lastTimestamp = null;
      smoothedRom = null;
    },

    // Get key resistance points for UI display.
    getKeyPoints() {
      return getKeyPoints(targetWeight, curve);
    },

    // Get curve data for charting.
    getCurveData(points = 21) {
      return getCurveData(targetWeight, curve, points);
    },

    // Get the minimum and maximum resistance values for this profile.
    getResistanceRange() {
      const min = calculateBandResistance(targetWeight, 0, { curve });
      const max = calculateBandResistance(targetWeight, 100, { curve });
      return {
        min: Math.min(min, max),
        max: Math.max(min, max),
        range: Math.abs(max - min),
      };
    },

    // Check if this curve has ascending resistance (heavier at top).
    isAscending() {
      return curve !== "REVERSE";
    },
  };
}
