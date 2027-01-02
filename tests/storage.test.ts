import assert from 'node:assert/strict';
import test from 'node:test';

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

const {
  STORAGE_SCHEDULES_KEY,
  STORAGE_STRIPS_KEY,
  loadInitialSchedules,
  loadInitialStrips,
  loadKeepAliveActive,
  sanitizeStrip,
  saveKeepAliveActive,
} = await import('../src/utils/storage.ts');

test('sanitizeStrip normalizes BLE state, RGB order, and white balance', () => {
  const clean = sanitizeStrip(
    {
      id: 'ble-1',
      name: 'LED',
      room: 'Room',
      protocol: 'ideal-t2',
      connectionType: 'ble',
      connected: true,
      selected: true,
      power: true,
      color: { r: 100, g: 150, b: 200 },
      brightness: 70,
      effect: 'spectrum-flow',
      speed: 50,
      rgbOrder: 'INVALID' as never,
      whiteBalance: { r: 0.1, g: 0.9, b: 2 },
      idealRainbowMultCode: 2,
    },
    { migrateGrad9: true },
  );

  assert.equal(clean.connected, false);
  assert.equal(clean.effect, 'static');
  assert.equal(clean.rgbOrder, 'RGB');
  assert.deepEqual(clean.whiteBalance, { r: 0.4, g: 0.9, b: 1 });
  assert.equal(clean.idealRainbowMultCode, 9);
  assert.equal(clean.autoRestoreOnConnect, true);
});

test('loadInitialStrips migrates legacy grad=2 to grad=9 and survives bad JSON', () => {
  mem.clear();
  mem.set(
    STORAGE_STRIPS_KEY,
    JSON.stringify([
      {
        id: 's1',
        name: 'Strip',
        room: 'Desk',
        protocol: 'ideal-t2',
        connectionType: 'virtual',
        connected: true,
        selected: true,
        power: true,
        color: { r: 255, g: 0, b: 0 },
        brightness: 80,
        effect: 'rainbow-wave',
        speed: 45,
        idealRainbowMultCode: 2,
      },
    ]),
  );
  const loaded = loadInitialStrips();
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].idealRainbowMultCode, 9);

  mem.set(STORAGE_STRIPS_KEY, '{broken-json');
  assert.deepEqual(loadInitialStrips(), []);
});

test('loadInitialSchedules migrates legacy slot-on items and keeps custom items intact', () => {
  mem.clear();
  mem.set(
    STORAGE_SCHEDULES_KEY,
    JSON.stringify([
      {
        id: 'slot-on-1',
        name: 'Morning',
        time: '08:00',
        days: [1, 2, 3],
        action: 'on',
        enabled: true,
        targetIds: [],
        brightness: 100,
        color: { r: 255, g: 255, b: 255 },
        effect: 'static',
      },
    ]),
  );
  const loaded = loadInitialSchedules();
  assert.equal(loaded.length, 1);
  assert.equal('brightness' in loaded[0], false);
  assert.equal('color' in loaded[0], false);
  assert.equal('effect' in loaded[0], false);
});

test('keepAliveActive defaults to true and persists false', () => {
  mem.clear();
  assert.equal(loadKeepAliveActive(), true);
  saveKeepAliveActive(false);
  assert.equal(loadKeepAliveActive(), false);
  saveKeepAliveActive(true);
  assert.equal(loadKeepAliveActive(), true);
});

test('loadInitialSchedules preserves valid lastTriggeredKey across reload', () => {
  mem.clear();
  mem.set('svetopult_sched_keep_state_v1', '1');
  mem.set(
    STORAGE_SCHEDULES_KEY,
    JSON.stringify([
      {
        id: 'slot-on-all',
        name: 'Evening',
        time: '19:00',
        days: [1, 2, 3, 4, 5],
        action: 'on',
        enabled: true,
        targetIds: [],
        lastTriggeredKey: '2027-0-2 19:00',
      },
      {
        id: 'slot-off-all',
        name: 'Night',
        time: '23:30',
        days: [1, 2, 3, 4, 5],
        action: 'off',
        enabled: true,
        targetIds: [],
        lastTriggeredKey: 'bad-format',
      },
    ]),
  );
  const loaded = loadInitialSchedules();
  assert.equal(loaded.length, 2);
  assert.equal(loaded[0].lastTriggeredKey, '2027-0-2 19:00');
  assert.equal(loaded[1].lastTriggeredKey, undefined);
});

