import assert from 'node:assert/strict';
import test from 'node:test';

// Minimal localStorage stub before importing modules that read language preference
const mem = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, String(v));
    },
    removeItem: (k: string) => {
      mem.delete(k);
    },
    clear: () => mem.clear(),
  },
  configurable: true,
});

const { aes128DecryptBlock, aes128EncryptBlock } = await import('../src/protocols/aes128.ts');
const {
  ALL_PROTOCOL_IDS,
  buildWeekdayMask,
  bytesToHex,
  encodeBrightness,
  encodeColor,
  encodeEffect,
  encodeHardwareSchedule,
  encodePower,
  encodeSpeed,
  encodeSyncClock,
  hexToBytes,
} = await import('../src/protocols/encoders.ts');

test('AES-128 block encrypt/decrypt round-trips cleanly', () => {
  const plain = new Uint8Array([
    0x06, 0x4c, 0x45, 0x44, 0x4f, 0x4e, 0x01, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  ]);
  const enc = aes128EncryptBlock(plain);
  assert.equal(enc.length, 16);
  assert.notDeepEqual(enc, plain);
  const dec = aes128DecryptBlock(enc);
  assert.deepEqual(dec, plain);
});

test('bytesToHex and hexToBytes handle spacing and invalid inputs', () => {
  const bytes = new Uint8Array([0x7e, 0x00, 0x04, 0xef]);
  assert.equal(bytesToHex(bytes), '7E 00 04 EF');
  assert.deepEqual(hexToBytes('7e 00-04:ef'), bytes);
  assert.equal(hexToBytes('ABC'), null);
  assert.equal(hexToBytes('ZZ'), null);
});

test('encodePower emits exact documented frames for all 5 BLE protocols', () => {
  assert.deepEqual(
    encodePower('lotus', true).bytes,
    new Uint8Array([0x7e, 0x00, 0x04, 0xf0, 0x00, 0x01, 0xff, 0x00, 0xef]),
  );
  assert.deepEqual(
    encodePower('lotus', false).bytes,
    new Uint8Array([0x7e, 0x00, 0x04, 0x00, 0x00, 0x00, 0xff, 0x00, 0xef]),
  );
  assert.deepEqual(
    encodePower('magic', true).bytes,
    new Uint8Array([0x7e, 0x04, 0x04, 0xf0, 0x00, 0x01, 0xff, 0x00, 0xef]),
  );
  assert.deepEqual(encodePower('triones', true).bytes, new Uint8Array([0xcc, 0x23, 0x33]));
  assert.deepEqual(encodePower('triones', false).bytes, new Uint8Array([0xcc, 0x24, 0x33]));

  const t1 = encodePower('ideal-t1', true);
  assert.equal(t1.encrypted, true);
  assert.equal(t1.bytes.length, 16);
  const t1Plain = aes128DecryptBlock(t1.bytes);
  assert.equal(t1Plain[0], 0x06);
  assert.equal(t1Plain[6], 0x01);

  const t2 = encodePower('ideal-t2', false);
  assert.equal(t2.encrypted, true);
  assert.equal(t2.bytes.length, 16);
  const t2Plain = aes128DecryptBlock(t2.bytes);
  assert.equal(t2Plain[0], 0x05);
  assert.equal(t2Plain[5], 0x00);
});

test('encodeColor handles RGB order and Triones brightness scaling', () => {
  assert.deepEqual(
    encodeColor('lotus', { r: 10, g: 20, b: 30 }, 100, 'light', 'GRB').bytes,
    new Uint8Array([0x7e, 0x00, 0x05, 0x03, 20, 10, 30, 0x00, 0xef]),
  );
  assert.deepEqual(
    encodeColor('magic', { r: 255, g: 128, b: 0 }).bytes,
    new Uint8Array([0x7e, 0x07, 0x05, 0x03, 255, 128, 0, 0x10, 0xef]),
  );
  assert.deepEqual(
    encodeColor('triones', { r: 200, g: 100, b: 50 }, 50).bytes,
    new Uint8Array([0x56, 100, 50, 25, 0x00, 0xf0, 0xaa]),
  );
});

test('encodeBrightness, encodeEffect, encodeSpeed work across all 5 protocols', () => {
  for (const proto of ALL_PROTOCOL_IDS) {
    const brt = encodeBrightness(proto, 65, { r: 255, g: 64, b: 32 });
    assert.ok(brt.bytes.length > 0);
    const eff = encodeEffect(proto, 'rainbow-wave', { r: 255, g: 64, b: 32 }, 80, 50);
    assert.ok(eff.bytes.length > 0);
    const spd = encodeSpeed(proto, 70, 'rainbow-wave');
    assert.ok(spd.bytes.length > 0);
  }
});

test('hardware clock and schedule encoders build valid packets', () => {
  // ELK-BLEDOM bitmask: bit 0 (0x01) = Mon .. bit 6 (0x40) = Sun, bit 7 (0x80) = enabled
  assert.equal(buildWeekdayMask([1, 2, 3], true), 0x80 | 0x01 | 0x02 | 0x04);
  assert.equal(buildWeekdayMask([0], false), 0x40);

  const date = new Date(2026, 11, 30, 21, 15, 30);
  const lotusClock = encodeSyncClock('lotus', date);
  assert.ok(lotusClock);
  assert.equal(lotusClock.bytes[0], 0x7e);
  assert.equal(lotusClock.bytes[8], 0xef);

  const idealClock = encodeSyncClock('ideal-t1', date);
  assert.ok(idealClock);
  assert.equal(idealClock.encrypted, true);
  assert.equal(idealClock.bytes.length, 16);

  assert.equal(encodeSyncClock('triones', date), null);

  const sched = encodeHardwareSchedule('magic', {
    hour: 20,
    minute: 30,
    days: [1, 2, 3, 4, 5],
    action: 'on',
    enabled: true,
  });
  assert.ok(sched);
  assert.equal(sched.bytes[0], 0x7e);
  assert.equal(sched.bytes[8], 0xef);
  assert.equal(
    encodeHardwareSchedule('triones', {
      hour: 23,
      minute: 0,
      days: [0],
      action: 'off',
      enabled: true,
    }),
    null,
  );
});
