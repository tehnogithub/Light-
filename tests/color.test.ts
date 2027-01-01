import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyRgbOrder,
  applyWhiteBalance,
  clamp,
  hexToRgb,
  hsvToRgb,
  lerpRgb,
  rgbToHex,
  rgbToHsv,
  sanitizeWhiteBalance,
} from '../src/utils/color.ts';

test('clamp limits values to range', () => {
  assert.equal(clamp(-10, 0, 100), 0);
  assert.equal(clamp(42, 0, 100), 42);
  assert.equal(clamp(150, 0, 100), 100);
});

test('rgbToHex and hexToRgb round-trip accurately', () => {
  const sample = { r: 255, g: 132, b: 48 };
  const hex = rgbToHex(sample);
  assert.equal(hex, '#FF8430');
  assert.deepEqual(hexToRgb(hex), sample);
  assert.deepEqual(hexToRgb('ff8430'), sample);
  assert.equal(hexToRgb('#123'), null);
  assert.equal(hexToRgb('invalid'), null);
});

test('rgbToHsv and hsvToRgb preserve primaries and neutrals', () => {
  for (const rgb of [
    { r: 255, g: 0, b: 0 },
    { r: 0, g: 255, b: 0 },
    { r: 0, g: 0, b: 255 },
    { r: 255, g: 255, b: 0 },
    { r: 0, g: 255, b: 255 },
    { r: 255, g: 0, b: 255 },
    { r: 255, g: 255, b: 255 },
    { r: 0, g: 0, b: 0 },
  ]) {
    assert.deepEqual(hsvToRgb(rgbToHsv(rgb)), rgb);
  }
  // Wrap-around hue stays valid
  assert.deepEqual(hsvToRgb({ h: 360, s: 1, v: 1 }), { r: 255, g: 0, b: 0 });
  assert.deepEqual(hsvToRgb({ h: -60, s: 1, v: 1 }), { r: 255, g: 0, b: 255 });
});

test('applyRgbOrder remaps channels correctly for all 6 permutations', () => {
  const base = { r: 10, g: 20, b: 30 };
  assert.deepEqual(applyRgbOrder(base, 'RGB'), { r: 10, g: 20, b: 30 });
  assert.deepEqual(applyRgbOrder(base, 'RBG'), { r: 10, g: 30, b: 20 });
  assert.deepEqual(applyRgbOrder(base, 'GRB'), { r: 20, g: 10, b: 30 });
  assert.deepEqual(applyRgbOrder(base, 'GBR'), { r: 20, g: 30, b: 10 });
  assert.deepEqual(applyRgbOrder(base, 'BRG'), { r: 30, g: 10, b: 20 });
  assert.deepEqual(applyRgbOrder(base, 'BGR'), { r: 30, g: 20, b: 10 });
});

test('sanitizeWhiteBalance clamps channels into [0.4, 1]', () => {
  assert.deepEqual(sanitizeWhiteBalance(null), { r: 1, g: 1, b: 1 });
  assert.deepEqual(sanitizeWhiteBalance({ r: 0.1, g: 0.824, b: 2 }), {
    r: 0.4,
    g: 0.82,
    b: 1,
  });
});

test('applyWhiteBalance scales RGB channels cleanly', () => {
  assert.deepEqual(applyWhiteBalance({ r: 200, g: 100, b: 100 }, { r: 1, g: 1, b: 1 }), {
    r: 200,
    g: 100,
    b: 100,
  });
  assert.deepEqual(applyWhiteBalance({ r: 200, g: 100, b: 200 }, { r: 1, g: 0.5, b: 0.5 }), {
    r: 200,
    g: 50,
    b: 100,
  });
});

test('lerpRgb interpolates and clamps t', () => {
  assert.deepEqual(lerpRgb({ r: 0, g: 100, b: 200 }, { r: 100, g: 200, b: 0 }, 0.5), {
    r: 50,
    g: 150,
    b: 100,
  });
  assert.deepEqual(lerpRgb({ r: 10, g: 20, b: 30 }, { r: 200, g: 210, b: 220 }, -1), {
    r: 10,
    g: 20,
    b: 30,
  });
  assert.deepEqual(lerpRgb({ r: 10, g: 20, b: 30 }, { r: 200, g: 210, b: 220 }, 5), {
    r: 200,
    g: 210,
    b: 220,
  });
});
