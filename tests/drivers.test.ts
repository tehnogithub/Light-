import assert from 'node:assert/strict';
import test from 'node:test';
import type { LedStrip } from '../src/types.ts';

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
  getAnyGroupCapabilities,
  getCommonGroupCapabilities,
  getDriverByTransport,
  getDriverForStrip,
  getStripCapabilities,
  isVirtualStrip,
  registerDriver,
  sendPacketViaDriver,
  summarizeGroupCapabilities,
} = await import('../src/drivers/registry.ts');
const { encodePower } = await import('../src/protocols/encoders.ts');

function makeStrip(overrides: Partial<LedStrip>): LedStrip {
  return {
    id: 's-1',
    name: 'Test',
    room: 'Room',
    protocol: 'lotus',
    connectionType: 'ble',
    connected: false,
    selected: true,
    power: true,
    color: { r: 255, g: 128, b: 0 },
    brightness: 80,
    effect: 'static',
    speed: 50,
    ...overrides,
  };
}

test('virtual driver always marks delivery as simulated and stays separated from BLE', async () => {
  const virtualStrip = makeStrip({ id: 'demo-1', connectionType: 'virtual', connected: true });
  const bleStrip = makeStrip({ id: 'ble-1', connectionType: 'ble', connected: false });

  assert.equal(isVirtualStrip(virtualStrip), true);
  assert.equal(isVirtualStrip(bleStrip), false);
  assert.equal(getDriverForStrip(virtualStrip).transport, 'virtual');
  assert.equal(getDriverForStrip(bleStrip).transport, 'ble');

  const pkt = encodePower('lotus', true);
  const simRes = await sendPacketViaDriver(virtualStrip, pkt);
  assert.equal(simRes.delivered, true);
  assert.equal(simRes.simulated, true);

  const offlineRes = await sendPacketViaDriver(bleStrip, pkt);
  assert.equal(offlineRes.delivered, false);
  assert.equal(offlineRes.simulated, false);
  assert.ok(offlineRes.errorMessage);
});

test('getStripCapabilities accurately reflects protocol differences', () => {
  const lotus = getStripCapabilities(makeStrip({ protocol: 'lotus' }));
  const magic = getStripCapabilities(makeStrip({ protocol: 'magic' }));
  const idealT1 = getStripCapabilities(makeStrip({ protocol: 'ideal-t1' }));
  const idealT2 = getStripCapabilities(makeStrip({ protocol: 'ideal-t2' }));
  const triones = getStripCapabilities(makeStrip({ protocol: 'triones' }));

  assert.equal(lotus.hardwareSchedule, true);
  assert.equal(magic.magicSubtypes, true);
  assert.equal(idealT1.hardwareClock, true);
  assert.equal(idealT1.hardwareSchedule, false);
  assert.equal(idealT2.multEffect, true);
  assert.equal(triones.hardwareClock, false);
  assert.equal(triones.hardwareSchedule, false);
});

test('getCommonGroupCapabilities intersects mixed protocol groups', () => {
  const group = getCommonGroupCapabilities([
    makeStrip({ protocol: 'lotus' }),
    makeStrip({ protocol: 'triones' }),
  ]);
  assert.equal(group.power, true);
  assert.equal(group.color, true);
  assert.equal(group.brightness, true);
  assert.equal(group.hardwareClock, false);
  assert.equal(group.hardwareSchedule, false);
  assert.equal(group.multEffect, false);
  assert.equal(group.magicSubtypes, false);

  const empty = getCommonGroupCapabilities([]);
  assert.equal(empty.power, false);
  assert.equal(empty.color, false);
});

test('registerDriver supports plugging in a future Wi-Fi driver', () => {
  const mockWifi = {
    id: 'wifi-test',
    transport: 'wifi' as const,
    getCapabilities: () => ({
      power: true,
      color: true,
      brightness: true,
      effects: true,
      speed: true,
      stateQuery: true,
      hardwareClock: false,
      hardwareSchedule: false,
      multEffect: false,
      magicSubtypes: false,
      whiteBalance: true,
      rgbOrder: false,
    }),
    sendPacket: async () => ({ delivered: true, simulated: false }),
  };

  registerDriver(mockWifi);
  assert.equal(getDriverByTransport('wifi')?.id, 'wifi-test');
});

test('getAnyGroupCapabilities and summarizeGroupCapabilities handle mixed BLE, Wi-Fi, and virtual groups', () => {
  const bleLotus = makeStrip({ id: 'ble-1', connectionType: 'ble', protocol: 'lotus', connected: false });
  const bleIdeal = makeStrip({ id: 'ble-2', connectionType: 'ble', protocol: 'ideal-t2', connected: true });
  const wifiWled = makeStrip({ id: 'wifi-1', connectionType: 'wifi', protocol: 'lotus', connected: false, wifiUrl: 'http://192.168.1.50' });
  const demo = makeStrip({ id: 'demo-1', connectionType: 'virtual', protocol: 'triones', connected: true });

  const anyCaps = getAnyGroupCapabilities([bleLotus, bleIdeal, wifiWled, demo]);
  assert.equal(anyCaps.power, true);
  assert.equal(anyCaps.multEffect, true);
  assert.equal(anyCaps.magicSubtypes, true);
  assert.equal(anyCaps.stateQuery, true);

  const summary = summarizeGroupCapabilities([bleLotus, wifiWled, demo]);
  assert.equal(summary.hasMixedTransports, true);
  assert.deepEqual(summary.transports.sort(), ['ble', 'virtual', 'wifi']);
  assert.equal(summary.bleOfflineCount, 1);
  assert.equal(summary.wifiOfflineCount, 1);
  assert.equal(summary.offlineCount, 2);
  assert.equal(summary.common.rgbOrder, false);
  assert.equal(summary.common.hardwareSchedule, false);
  assert.equal(summary.common.color, true);
});

