import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBandResistance,
  calculateTensionRatio,
  getKeyPoints,
  getCurveData,
  createBandProfile,
  getCurveDescription,
  isValidCurve
} from '../js/band.js';
import { BAND_CONFIG, BAND_CURVES } from '../js/constants.js';

// Test constants
const TARGET_WEIGHT = 100;
const MIN_RATIO = BAND_CONFIG.MIN_TENSION_RATIO; // 0.15
const TOLERANCE = 0.001;

// Helper function for floating point comparison
function assertClose(actual, expected, tolerance = TOLERANCE, message = '') {
  const diff = Math.abs(actual - expected);
  assert.ok(diff <= tolerance, `${message} Expected ${expected}, got ${actual} (diff: ${diff})`);
}

// ============================================================
// Test Group 1: Standard Band Curve (Light → Heavy)
// ============================================================
test('Standard curve: 0% ROM gives minimum tension (15%)', () => {
  const resistance = calculateBandResistance(TARGET_WEIGHT, 0, { curve: 'STANDARD' });
  assertClose(resistance, TARGET_WEIGHT * MIN_RATIO, TOLERANCE, 'At 0% ROM');
});

test('Standard curve: 50% ROM gives midpoint tension (57.5%)', () => {
  const resistance = calculateBandResistance(TARGET_WEIGHT, 50, { curve: 'STANDARD' });
  const expected = TARGET_WEIGHT * (MIN_RATIO + (1 - MIN_RATIO) * 0.5); // 57.5
  assertClose(resistance, expected, TOLERANCE, 'At 50% ROM');
});

test('Standard curve: 100% ROM gives full tension (100%)', () => {
  const resistance = calculateBandResistance(TARGET_WEIGHT, 100, { curve: 'STANDARD' });
  assertClose(resistance, TARGET_WEIGHT, TOLERANCE, 'At 100% ROM');
});

test('Standard curve: resistance increases monotonically', () => {
  let lastResistance = 0;
  for (let rom = 0; rom <= 100; rom += 10) {
    const resistance = calculateBandResistance(TARGET_WEIGHT, rom, { curve: 'STANDARD' });
    assert.ok(resistance >= lastResistance, `Resistance should increase at ROM ${rom}`);
    lastResistance = resistance;
  }
});

// ============================================================
// Test Group 2: Reverse Band Curve (Heavy → Light)
// ============================================================
test('Reverse curve: 0% ROM gives full tension (100%)', () => {
  const resistance = calculateBandResistance(TARGET_WEIGHT, 0, { curve: 'REVERSE' });
  assertClose(resistance, TARGET_WEIGHT, TOLERANCE, 'At 0% ROM');
});

test('Reverse curve: 50% ROM gives midpoint tension (57.5%)', () => {
  const resistance = calculateBandResistance(TARGET_WEIGHT, 50, { curve: 'REVERSE' });
  const expected = TARGET_WEIGHT * (1 - (1 - MIN_RATIO) * 0.5); // 57.5
  assertClose(resistance, expected, TOLERANCE, 'At 50% ROM');
});

test('Reverse curve: 100% ROM gives minimum tension (15%)', () => {
  const resistance = calculateBandResistance(TARGET_WEIGHT, 100, { curve: 'REVERSE' });
  assertClose(resistance, TARGET_WEIGHT * MIN_RATIO, TOLERANCE, 'At 100% ROM');
});

test('Reverse curve: resistance decreases monotonically', () => {
  let lastResistance = Infinity;
  for (let rom = 0; rom <= 100; rom += 10) {
    const resistance = calculateBandResistance(TARGET_WEIGHT, rom, { curve: 'REVERSE' });
    assert.ok(resistance <= lastResistance, `Resistance should decrease at ROM ${rom}`);
    lastResistance = resistance;
  }
});

// ============================================================
// Test Group 3: Linear Curve (Same as Standard - Pure Hooke's Law)
// ============================================================
test('Linear curve: matches standard curve behavior', () => {
  for (let rom = 0; rom <= 100; rom += 25) {
    const linear = calculateBandResistance(TARGET_WEIGHT, rom, { curve: 'LINEAR' });
    const standard = calculateBandResistance(TARGET_WEIGHT, rom, { curve: 'STANDARD' });
    assertClose(linear, standard, TOLERANCE, `At ROM ${rom}`);
  }
});

test('Linear curve: has equal intervals', () => {
  const r0 = calculateBandResistance(TARGET_WEIGHT, 0, { curve: 'LINEAR' });
  const r25 = calculateBandResistance(TARGET_WEIGHT, 25, { curve: 'LINEAR' });
  const r50 = calculateBandResistance(TARGET_WEIGHT, 50, { curve: 'LINEAR' });
  const r75 = calculateBandResistance(TARGET_WEIGHT, 75, { curve: 'LINEAR' });
  const r100 = calculateBandResistance(TARGET_WEIGHT, 100, { curve: 'LINEAR' });

  const interval1 = r25 - r0;
  const interval2 = r50 - r25;
  const interval3 = r75 - r50;
  const interval4 = r100 - r75;

  assertClose(interval1, interval2, TOLERANCE, 'Intervals 1 and 2');
  assertClose(interval2, interval3, TOLERANCE, 'Intervals 2 and 3');
  assertClose(interval3, interval4, TOLERANCE, 'Intervals 3 and 4');
});

// ============================================================
// Test Group 4: Steep Curve (Doubled Bands)
// ============================================================
test('Steep curve: 0% ROM matches standard (minimum)', () => {
  const steep = calculateBandResistance(TARGET_WEIGHT, 0, { curve: 'STEEP' });
  const standard = calculateBandResistance(TARGET_WEIGHT, 0, { curve: 'STANDARD' });
  assertClose(steep, standard, TOLERANCE, 'At 0% ROM');
});

test('Steep curve: 100% ROM matches standard (maximum)', () => {
  const steep = calculateBandResistance(TARGET_WEIGHT, 100, { curve: 'STEEP' });
  const standard = calculateBandResistance(TARGET_WEIGHT, 100, { curve: 'STANDARD' });
  assertClose(steep, standard, TOLERANCE, 'At 100% ROM');
});

test('Steep curve: 50% ROM is lower than standard (steeper rise)', () => {
  const steep = calculateBandResistance(TARGET_WEIGHT, 50, { curve: 'STEEP' });
  const standard = calculateBandResistance(TARGET_WEIGHT, 50, { curve: 'STANDARD' });
  assert.ok(steep < standard, `Steep ${steep} should be less than standard ${standard} at 50%`);
});

test('Steep curve: resistance increases monotonically', () => {
  let lastResistance = 0;
  for (let rom = 0; rom <= 100; rom += 10) {
    const resistance = calculateBandResistance(TARGET_WEIGHT, rom, { curve: 'STEEP' });
    assert.ok(resistance >= lastResistance, `Resistance should increase at ROM ${rom}`);
    lastResistance = resistance;
  }
});

// ============================================================
// Test Group 5: Accommodating Curve (50% constant + 50% variable)
// ============================================================
test('Accommodating curve: 0% ROM gives 57.5% (higher minimum)', () => {
  const resistance = calculateBandResistance(TARGET_WEIGHT, 0, { curve: 'ACCOMMODATING' });
  // 0.5 + 0.5 * 0.15 = 0.575
  const expected = TARGET_WEIGHT * 0.575;
  assertClose(resistance, expected, TOLERANCE, 'At 0% ROM');
});

test('Accommodating curve: 100% ROM gives full tension', () => {
  const resistance = calculateBandResistance(TARGET_WEIGHT, 100, { curve: 'ACCOMMODATING' });
  assertClose(resistance, TARGET_WEIGHT, TOLERANCE, 'At 100% ROM');
});

test('Accommodating curve: range is smaller than standard', () => {
  const standardMin = calculateBandResistance(TARGET_WEIGHT, 0, { curve: 'STANDARD' });
  const standardMax = calculateBandResistance(TARGET_WEIGHT, 100, { curve: 'STANDARD' });
  const accommodatingMin = calculateBandResistance(TARGET_WEIGHT, 0, { curve: 'ACCOMMODATING' });
  const accommodatingMax = calculateBandResistance(TARGET_WEIGHT, 100, { curve: 'ACCOMMODATING' });

  const standardRange = standardMax - standardMin;
  const accommodatingRange = accommodatingMax - accommodatingMin;

  assert.ok(accommodatingRange < standardRange, 'Accommodating range should be smaller');
});

// ============================================================
// Test Group 6: Edge Cases
// ============================================================
test('Edge case: negative ROM clamps to 0', () => {
  const resistance = calculateBandResistance(TARGET_WEIGHT, -50, { curve: 'STANDARD' });
  const atZero = calculateBandResistance(TARGET_WEIGHT, 0, { curve: 'STANDARD' });
  assertClose(resistance, atZero, TOLERANCE, 'Negative ROM should clamp to 0');
});

test('Edge case: ROM > 100 clamps to 100', () => {
  const resistance = calculateBandResistance(TARGET_WEIGHT, 150, { curve: 'STANDARD' });
  const atHundred = calculateBandResistance(TARGET_WEIGHT, 100, { curve: 'STANDARD' });
  assertClose(resistance, atHundred, TOLERANCE, 'ROM > 100 should clamp to 100');
});

test('Edge case: zero target weight returns 0', () => {
  const resistance = calculateBandResistance(0, 50, { curve: 'STANDARD' });
  assert.equal(resistance, 0, 'Zero target weight should return 0');
});

test('Edge case: negative target weight returns 0', () => {
  const resistance = calculateBandResistance(-50, 50, { curve: 'STANDARD' });
  assert.equal(resistance, 0, 'Negative target weight should return 0');
});

test('Edge case: invalid curve defaults to STANDARD', () => {
  const invalid = calculateBandResistance(TARGET_WEIGHT, 50, { curve: 'INVALID_CURVE' });
  const standard = calculateBandResistance(TARGET_WEIGHT, 50, { curve: 'STANDARD' });
  assertClose(invalid, standard, TOLERANCE, 'Invalid curve should default to STANDARD');
});

// ============================================================
// Test Group 7: Different Target Weights
// ============================================================
test('Target weight 50 lb: scales proportionally', () => {
  const target = 50;
  const resistance = calculateBandResistance(target, 50, { curve: 'STANDARD' });
  const expected = target * (MIN_RATIO + (1 - MIN_RATIO) * 0.5);
  assertClose(resistance, expected, TOLERANCE, 'At 50 lb target');
});

test('Target weight 220 lb (Vitruvian max): scales proportionally', () => {
  const target = 220;
  const at0 = calculateBandResistance(target, 0, { curve: 'STANDARD' });
  const at100 = calculateBandResistance(target, 100, { curve: 'STANDARD' });
  assertClose(at0, target * MIN_RATIO, TOLERANCE, 'At 0% ROM');
  assertClose(at100, target, TOLERANCE, 'At 100% ROM');
});

// ============================================================
// Test Group 8: Standard vs Reverse Comparison
// ============================================================
test('Standard and Reverse cross at 50% ROM', () => {
  const standard = calculateBandResistance(TARGET_WEIGHT, 50, { curve: 'STANDARD' });
  const reverse = calculateBandResistance(TARGET_WEIGHT, 50, { curve: 'REVERSE' });
  assertClose(standard, reverse, TOLERANCE, 'Standard and Reverse should be equal at 50% ROM');
});

test('Standard and Reverse are inverse at 25%/75%', () => {
  const standardAt25 = calculateBandResistance(TARGET_WEIGHT, 25, { curve: 'STANDARD' });
  const reverseAt75 = calculateBandResistance(TARGET_WEIGHT, 75, { curve: 'REVERSE' });
  assertClose(standardAt25, reverseAt75, TOLERANCE, 'Standard@25 should equal Reverse@75');

  const standardAt75 = calculateBandResistance(TARGET_WEIGHT, 75, { curve: 'STANDARD' });
  const reverseAt25 = calculateBandResistance(TARGET_WEIGHT, 25, { curve: 'REVERSE' });
  assertClose(standardAt75, reverseAt25, TOLERANCE, 'Standard@75 should equal Reverse@25');
});

// ============================================================
// Test Group 9: Tension Ratio Function
// ============================================================
test('calculateTensionRatio: returns correct values for STANDARD', () => {
  assertClose(calculateTensionRatio(0, 'STANDARD'), MIN_RATIO, TOLERANCE);
  assertClose(calculateTensionRatio(100, 'STANDARD'), 1.0, TOLERANCE);
});

test('calculateTensionRatio: respects custom minRatio', () => {
  const customMin = 0.25;
  const ratio = calculateTensionRatio(0, 'STANDARD', customMin);
  assertClose(ratio, customMin, TOLERANCE, 'Custom minRatio should be used');
});

// ============================================================
// Test Group 10: Key Points
// ============================================================
test('getKeyPoints: returns expected structure', () => {
  const points = getKeyPoints(TARGET_WEIGHT, 'STANDARD');
  assert.ok('bottom' in points, 'Should have bottom');
  assert.ok('quarter' in points, 'Should have quarter');
  assert.ok('mid' in points, 'Should have mid');
  assert.ok('threeQuarter' in points, 'Should have threeQuarter');
  assert.ok('top' in points, 'Should have top');
});

test('getKeyPoints: values are correct for STANDARD', () => {
  const points = getKeyPoints(TARGET_WEIGHT, 'STANDARD');
  assertClose(points.bottom, TARGET_WEIGHT * MIN_RATIO, TOLERANCE);
  assertClose(points.top, TARGET_WEIGHT, TOLERANCE);
});

// ============================================================
// Test Group 11: Curve Data
// ============================================================
test('getCurveData: returns correct number of points', () => {
  const data = getCurveData(TARGET_WEIGHT, 'STANDARD', 11);
  assert.equal(data.length, 11, 'Should return requested number of points');
});

test('getCurveData: points span 0-100 ROM', () => {
  const data = getCurveData(TARGET_WEIGHT, 'STANDARD', 11);
  assert.equal(data[0].rom, 0, 'First point should be at 0% ROM');
  assert.equal(data[data.length - 1].rom, 100, 'Last point should be at 100% ROM');
});

// ============================================================
// Test Group 12: Band Profile Factory
// ============================================================
test('createBandProfile: returns object with expected methods', () => {
  const profile = createBandProfile({ targetWeight: 100, curve: 'STANDARD' });
  assert.ok(typeof profile.getResistanceAtRom === 'function');
  assert.ok(typeof profile.getSmoothedResistance === 'function');
  assert.ok(typeof profile.resetSmoothing === 'function');
  assert.ok(typeof profile.getKeyPoints === 'function');
  assert.ok(typeof profile.getCurveData === 'function');
  assert.ok(typeof profile.getResistanceRange === 'function');
  assert.ok(typeof profile.isAscending === 'function');
});

test('createBandProfile: getResistanceAtRom returns correct values', () => {
  const profile = createBandProfile({ targetWeight: 100, curve: 'STANDARD' });
  assertClose(profile.getResistanceAtRom(0), 15, TOLERANCE);
  assertClose(profile.getResistanceAtRom(100), 100, TOLERANCE);
});

test('createBandProfile: getResistanceRange returns correct values', () => {
  const profile = createBandProfile({ targetWeight: 100, curve: 'STANDARD' });
  const range = profile.getResistanceRange();
  assertClose(range.min, 15, TOLERANCE);
  assertClose(range.max, 100, TOLERANCE);
  assertClose(range.range, 85, TOLERANCE);
});

test('createBandProfile: isAscending returns correct value', () => {
  const standardProfile = createBandProfile({ targetWeight: 100, curve: 'STANDARD' });
  const reverseProfile = createBandProfile({ targetWeight: 100, curve: 'REVERSE' });
  assert.equal(standardProfile.isAscending(), true, 'STANDARD should be ascending');
  assert.equal(reverseProfile.isAscending(), false, 'REVERSE should not be ascending');
});

test('createBandProfile: defaults to STANDARD curve for invalid input', () => {
  const profile = createBandProfile({ targetWeight: 100, curve: 'INVALID' });
  assert.equal(profile.curve, 'STANDARD', 'Should default to STANDARD');
});

// ============================================================
// Test Group 13: Utility Functions
// ============================================================
test('getCurveDescription: returns description for valid curves', () => {
  const desc = getCurveDescription('STANDARD');
  assert.ok(desc.length > 0, 'Should return non-empty description');
  assert.ok(desc.includes('Light'), 'STANDARD description should mention "Light"');
});

test('getCurveDescription: returns empty string for invalid curve', () => {
  const desc = getCurveDescription('INVALID');
  assert.equal(desc, '', 'Invalid curve should return empty string');
});

test('isValidCurve: returns true for valid curves', () => {
  BAND_CURVES.forEach((curve) => {
    assert.ok(isValidCurve(curve.value), `${curve.value} should be valid`);
  });
});

test('isValidCurve: returns false for invalid curves', () => {
  assert.equal(isValidCurve('INVALID'), false, 'INVALID should not be valid');
  assert.equal(isValidCurve(''), false, 'Empty string should not be valid');
  assert.equal(isValidCurve(null), false, 'Null should not be valid');
});

// ============================================================
// Test Group 14: Smoothed Resistance
// ============================================================
test('createBandProfile: getSmoothedResistance converges to target', () => {
  const profile = createBandProfile({ targetWeight: 100, curve: 'STANDARD', smoothingMs: 50 });

  // Initial value
  const initial = profile.getSmoothedResistance(50, 0);

  // After enough time, should converge to actual value
  let smoothed = initial;
  for (let t = 100; t <= 500; t += 100) {
    smoothed = profile.getSmoothedResistance(75, t);
  }

  const target = calculateBandResistance(100, 75, { curve: 'STANDARD' });
  // Should be close to target after sufficient time
  assert.ok(Math.abs(smoothed - target) < 5, 'Should converge to target value');
});

test('createBandProfile: resetSmoothing clears state', () => {
  const profile = createBandProfile({ targetWeight: 100, curve: 'STANDARD' });

  // Build up some smoothing state
  profile.getSmoothedResistance(50, 0);
  profile.getSmoothedResistance(75, 100);

  // Reset
  profile.resetSmoothing();

  // Next call should be like a fresh start
  const after = profile.getSmoothedResistance(25, 200);
  const direct = calculateBandResistance(100, 25, { curve: 'STANDARD' });
  assertClose(after, direct, TOLERANCE, 'After reset, should match direct calculation');
});
