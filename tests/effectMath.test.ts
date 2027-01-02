import assert from 'node:assert/strict';
import test from 'node:test';
import {
  advanceGradientPhase,
  advanceHue,
  clampElapsedMs,
  computeSunriseFrame,
  computeSunsetBrightness,
  getEffectMinIntervalMs,
  hasMeaningfulRgbDelta,
  isSameRgb,
} from '../src/utils/effectMath.ts';

test('clampElapsedMs guards against negative, NaN, and long tab-resume jumps', () => {
  assert.equal(clampElapsedMs(-50), 0);
  assert.equal(clampElapsedMs(Number.NaN), 0);
  assert.equal(clampElapsedMs(160), 160);
  assert.equal(clampElapsedMs(8000), 1000);
});

test('hasMeaningfulRgbDelta suppresses identical and 1-unit jitter frames', () => {
  assert.equal(hasMeaningfulRgbDelta(undefined, { r: 10, g: 20, b: 30 }), true);
  assert.equal(hasMeaningfulRgbDelta({ r: 10, g: 20, b: 30 }, { r: 10, g: 20, b: 30 }), false);
  assert.equal(hasMeaningfulRgbDelta({ r: 10, g: 20, b: 30 }, { r: 11, g: 20, b: 30 }), false);
  assert.equal(hasMeaningfulRgbDelta({ r: 10, g: 20, b: 30 }, { r: 12, g: 20, b: 30 }), true);
  assert.equal(hasMeaningfulRgbDelta({ r: 10, g: 20, b: 30 }, { r: 11, g: 21, b: 31 }), true);
  assert.equal(isSameRgb({ r: 5, g: 6, b: 7 }, { r: 5, g: 6, b: 7 }), true);
  assert.equal(isSameRgb({ r: 5, g: 6, b: 7 }, { r: 5, g: 6, b: 8 }), false);
});

test('advanceHue and advanceGradientPhase wrap cleanly and scale with speed', () => {
  const slowHue = advanceHue(350, 10, 500);
  const fastHue = advanceHue(350, 100, 500);
  assert.ok(slowHue > 350 && slowHue < 360);
  assert.ok(fastHue >= 0 && fastHue < 360);
  assert.notEqual(slowHue, fastHue);

  const p0 = advanceGradientPhase(2.9, 3, 50, 500);
  assert.ok(p0 >= 0 && p0 < 3);
  assert.equal(advanceGradientPhase(1.2, 1, 50, 500), 0);
});

test('computeSunriseFrame interpolates brightness from 1% and warm color accurately', () => {
  const startWarm = { r: 255, g: 68, b: 12 };
  const target = { r: 255, g: 220, b: 180 };

  const startFrame = computeSunriseFrame(0, startWarm, target, 85, true);
  assert.deepEqual(startFrame, { color: startWarm, brightness: 1 });

  const endFrame = computeSunriseFrame(1, startWarm, target, 85, true);
  assert.deepEqual(endFrame, { color: target, brightness: 85 });

  const fixedColorFrame = computeSunriseFrame(0.5, startWarm, target, 85, false);
  assert.deepEqual(fixedColorFrame, { color: target, brightness: 43 });
});

test('computeSunsetBrightness fades smoothly from start brightness down to 1%', () => {
  assert.equal(computeSunsetBrightness(0, 81), 81);
  assert.equal(computeSunsetBrightness(0.5, 81), 41);
  assert.equal(computeSunsetBrightness(1, 81), 1);
  assert.equal(computeSunsetBrightness(1.5, 81), 1);
  assert.equal(computeSunsetBrightness(0.5, 1), 1);
});

test('getEffectMinIntervalMs paces virtual < ble < wifi at high speed and slows down at low speed', () => {
  const fastVirtual = getEffectMinIntervalMs('virtual', 100);
  const fastBle = getEffectMinIntervalMs('ble', 100);
  const fastWifi = getEffectMinIntervalMs('wifi', 100);
  assert.ok(fastVirtual < fastBle);
  assert.ok(fastBle < fastWifi);

  const slowVirtual = getEffectMinIntervalMs('virtual', 1);
  const slowBle = getEffectMinIntervalMs('ble', 1);
  const slowWifi = getEffectMinIntervalMs('wifi', 1);
  assert.ok(slowVirtual > fastVirtual);
  assert.ok(slowBle > fastBle);
  assert.ok(slowWifi > fastWifi);
});

