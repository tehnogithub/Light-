import assert from 'node:assert/strict';
import test from 'node:test';
import type { LedStrip } from '../src/types.ts';

const {
  buildWledBrightnessPayload,
  buildWledColorPayload,
  buildWledEffectPayload,
  buildWledPowerPayload,
  buildWledSpeedPayload,
  effectToWledFx,
  extractStripStateFromWled,
  isMixedContentUrl,
  normalizeWledUrl,
  probeWledDevice,
} = await import('../src/drivers/wledClient.ts');
const { getCommonGroupCapabilities, getDriverForStrip, getStripCapabilities } = await import(
  '../src/drivers/registry.ts'
);

test('normalizeWledUrl cleans IPs, hostnames, trailing slashes, and rejects invalid schemes', () => {
  assert.equal(normalizeWledUrl('192.168.1.50'), 'http://192.168.1.50');
  assert.equal(normalizeWledUrl('  wled-desk.local/  '), 'http://wled-desk.local');
  assert.equal(normalizeWledUrl('https://wled.home.local:8443/'), 'https://wled.home.local:8443');
  assert.equal(normalizeWledUrl('ftp://192.168.1.50'), null);
  assert.equal(normalizeWledUrl(''), null);
});

test('isMixedContentUrl flags http targets when app runs on https', () => {
  assert.equal(isMixedContentUrl('http://192.168.1.50', true), true);
  assert.equal(isMixedContentUrl('https://wled.local', true), false);
  assert.equal(isMixedContentUrl('http://192.168.1.50', false), false);
});

test('WLED state payload builders produce valid WLED JSON API payloads', () => {
  assert.deepEqual(buildWledPowerPayload(true), { on: true });
  assert.deepEqual(buildWledColorPayload({ r: 255, g: 128, b: 0 }, 50), {
    on: true,
    bri: 128,
    seg: [{ id: 0, fx: 0, col: [[255, 128, 0]] }],
  });
  assert.deepEqual(buildWledBrightnessPayload(100), { on: true, bri: 255 });
  assert.equal(effectToWledFx('rainbow-wave'), 9);
  assert.equal(effectToWledFx('breathe'), 2);
  assert.deepEqual(buildWledEffectPayload('rainbow', 50, 80), {
    on: true,
    bri: 204,
    seg: [{ id: 0, fx: 9, sx: 128 }],
  });
  assert.deepEqual(buildWledSpeedPayload(100), { seg: [{ id: 0, sx: 255 }] });
});

test('extractStripStateFromWled converts WLED state into strip fields', () => {
  assert.deepEqual(
    extractStripStateFromWled({ on: true, bri: 128, seg: [{ col: [[10, 200, 30]] }] }),
    { power: true, brightness: 50, color: { r: 10, g: 200, b: 30 } },
  );
  assert.equal(extractStripStateFromWled(null), null);
});

test('probeWledDevice parses real WLED JSON and rejects non-WLED responses', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async (url: string | URL | Request) => {
      const s = String(url);
      if (s.endsWith('/json/info')) {
        return new Response(JSON.stringify({ name: 'Desk WLED', ver: '0.14.4', leds: { count: 60 } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ on: true, bri: 200, seg: [{ col: [[255, 100, 20]] }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const ok = await probeWledDevice('192.168.1.99');
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(ok.info.name, 'Desk WLED');
      assert.equal(ok.info.leds?.count, 60);
      assert.equal(ok.state?.on, true);
    }

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ hello: 'world' }), { status: 200 })) as typeof fetch;
    const bad = await probeWledDevice('192.168.1.100');
    assert.equal(bad.ok, false);
    if (!bad.ok) assert.equal(bad.code, 'not-wled');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('wledDriver integrates with registry and intersects capabilities in mixed BLE+Wi-Fi groups', () => {
  const wifiStrip: LedStrip = {
    id: 'wled-1',
    name: 'WLED Desk',
    room: 'Office',
    protocol: 'lotus',
    connectionType: 'wifi',
    wifiProtocol: 'wled',
    wifiUrl: 'http://192.168.1.50',
    connected: true,
    selected: true,
    power: true,
    color: { r: 255, g: 130, b: 40 },
    brightness: 80,
    effect: 'static',
    speed: 50,
  };
  const bleStrip: LedStrip = { ...wifiStrip, id: 'ble-1', connectionType: 'ble', protocol: 'magic' };

  assert.equal(getDriverForStrip(wifiStrip).id, 'wifi-wled');
  assert.equal(getStripCapabilities(wifiStrip).stateQuery, true);
  assert.equal(getStripCapabilities(wifiStrip).hardwareSchedule, false);

  const mixed = getCommonGroupCapabilities([wifiStrip, bleStrip]);
  assert.equal(mixed.power, true);
  assert.equal(mixed.color, true);
  assert.equal(mixed.brightness, true);
  assert.equal(mixed.stateQuery, false);
  assert.equal(mixed.magicSubtypes, false);
  assert.equal(mixed.hardwareSchedule, false);
});
