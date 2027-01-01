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
  // Reject incomplete IPv4 / trailing-dot hosts that WHATWG URL would silently coerce.
  assert.equal(normalizeWledUrl('192.168.1.'), null);
  assert.equal(normalizeWledUrl('http://192.168.1./'), null);
  assert.equal(normalizeWledUrl('192.168.1'), null);
  assert.equal(normalizeWledUrl('192.168.1.999'), null);
  assert.equal(normalizeWledUrl('192.168..1.1'), null);
  assert.equal(normalizeWledUrl('wled-desk.local.'), null);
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

test('wledDriver coalescing queue sends next.packet and returns each caller its own result', async () => {
  const { wledDriver } = await import('../src/drivers/wledDriver.ts');
  const strip: LedStrip = {
    id: 'wled-coalesce-1',
    name: 'WLED Queue',
    room: 'Office',
    protocol: 'lotus',
    connectionType: 'wifi',
    wifiProtocol: 'wled',
    wifiUrl: 'http://192.168.1.77',
    connected: true,
    selected: true,
    power: true,
    color: { r: 255, g: 0, b: 0 },
    brightness: 80,
    effect: 'static',
    speed: 50,
  };

  const sentBodies: number[] = [];
  const originalFetch = globalThis.fetch;
  let releaseFirst!: () => void;
  const firstGate = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });

  try {
    let callIdx = 0;
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      callIdx += 1;
      const body = JSON.parse(String(init?.body ?? '{}')) as { bri?: number };
      sentBodies.push(body.bri ?? -1);
      if (callIdx === 1) {
        await firstGate;
        return new Response('', { status: 200 });
      }
      return new Response('', { status: 500 });
    }) as typeof fetch;

    const p1 = wledDriver.sendPacket(
      strip,
      { commandLabel: 'bri-10', bytes: new Uint8Array(), encrypted: false, wifiPayload: { bri: 10 } },
      { coalesceKey: 'drag' },
    );
    const p2 = wledDriver.sendPacket(
      strip,
      { commandLabel: 'bri-50', bytes: new Uint8Array(), encrypted: false, wifiPayload: { bri: 50 } },
      { coalesceKey: 'drag' },
    );
    const p3 = wledDriver.sendPacket(
      strip,
      { commandLabel: 'bri-99', bytes: new Uint8Array(), encrypted: false, wifiPayload: { bri: 99 } },
      { coalesceKey: 'drag' },
    );

    releaseFirst();
    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);

    assert.deepEqual(sentBodies, [10, 99]);
    assert.equal(r1.delivered, true);
    assert.equal(r1.packet?.commandLabel, 'bri-10');
    assert.equal(r2.delivered, false);
    assert.equal(r2.packet?.commandLabel, 'bri-99');
    assert.equal(r3.delivered, false);
    assert.equal(r3.packet?.commandLabel, 'bri-99');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('wledDriver power: false cancels queued live color updates for the same strip', async () => {
  const { wledDriver } = await import('../src/drivers/wledDriver.ts');
  const strip: LedStrip = {
    id: 'wled-poweroff-1',
    name: 'WLED PowerOff',
    room: 'Office',
    protocol: 'lotus',
    connectionType: 'wifi',
    wifiProtocol: 'wled',
    wifiUrl: 'http://192.168.1.88',
    connected: true,
    selected: true,
    power: true,
    color: { r: 255, g: 0, b: 0 },
    brightness: 80,
    effect: 'static',
    speed: 50,
  };

  const sentPayloads: Array<Record<string, unknown>> = [];
  const originalFetch = globalThis.fetch;
  let releaseFirst!: () => void;
  const firstGate = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });

  try {
    let callIdx = 0;
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      callIdx += 1;
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      sentPayloads.push(body);
      if (callIdx === 1) {
        await firstGate;
      }
      return new Response('', { status: 200 });
    }) as typeof fetch;

    const p1 = wledDriver.sendPacket(
      strip,
      { commandLabel: 'color-1', bytes: new Uint8Array(), encrypted: false, wifiPayload: { on: true, seg: [{ col: [[255, 0, 0]] }] } },
      { coalesceKey: 'color' },
    );
    const pQueued = wledDriver.sendPacket(
      strip,
      { commandLabel: 'color-2', bytes: new Uint8Array(), encrypted: false, wifiPayload: { on: true, seg: [{ col: [[0, 255, 0]] }] } },
      { coalesceKey: 'color' },
    );
    const pOff = wledDriver.sendPacket(
      strip,
      { commandLabel: 'power-off', bytes: new Uint8Array(), encrypted: false, wifiPayload: { on: false } },
      { coalesceKey: 'live' },
    );

    releaseFirst();
    const [r1, rQueued, rOff] = await Promise.all([p1, pQueued, pOff]);

    // Both the in-flight and queued on: true updates are cancelled by power: false.
    assert.equal(r1.delivered, false);
    assert.equal(rQueued.delivered, false);
    assert.equal(rOff.delivered, true);
    assert.equal(
      sentPayloads.some((p) => p.on === true && Array.isArray(p.seg) && (p.seg[0] as { col?: number[][] })?.col?.[0]?.[1] === 255),
      false,
    );
    assert.equal(sentPayloads.some((p) => p.on === false), true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('wledDriver power: false aborts in-flight non-power-off HTTP requests without retrying', async () => {
  const { wledDriver } = await import('../src/drivers/wledDriver.ts');
  const strip: LedStrip = {
    id: 'wled-abort-inflight-1',
    name: 'WLED Abort',
    room: 'Office',
    protocol: 'lotus',
    connectionType: 'wifi',
    wifiProtocol: 'wled',
    wifiUrl: 'http://192.168.1.91',
    connected: true,
    selected: true,
    power: true,
    color: { r: 255, g: 0, b: 0 },
    brightness: 80,
    effect: 'static',
    speed: 50,
  };

  const originalFetch = globalThis.fetch;
  let onTrueCalls = 0;
  let onTrueAborted = false;
  let onFalseDelivered = false;
  let notifyStarted!: () => void;
  const started = new Promise<void>((resolve) => {
    notifyStarted = resolve;
  });

  try {
    globalThis.fetch = ((_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      if (body.on === true) {
        onTrueCalls += 1;
        notifyStarted();
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            onTrueAborted = true;
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      }
      onFalseDelivered = body.on === false;
      return Promise.resolve(new Response('', { status: 200 }));
    }) as typeof fetch;

    const pOn = wledDriver.sendPacket(
      strip,
      { commandLabel: 'color-slow', bytes: new Uint8Array(), encrypted: false, wifiPayload: { on: true, bri: 200 } },
      { coalesceKey: 'color' },
    );

    await started;

    const pOff = wledDriver.sendPacket(
      strip,
      { commandLabel: 'power-off', bytes: new Uint8Array(), encrypted: false, wifiPayload: { on: false } },
      { coalesceKey: 'power' },
    );

    const [rOn, rOff] = await Promise.all([pOn, pOff]);

    assert.equal(onTrueAborted, true);
    assert.equal(onTrueCalls, 1);
    assert.equal(onFalseDelivered, true);
    assert.equal(rOn.delivered, false);
    assert.equal(rOff.delivered, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('wledDriver queryState discards stale on: true response if power: false arrived in flight', async () => {
  const { wledDriver } = await import('../src/drivers/wledDriver.ts');
  const strip: LedStrip = {
    id: 'wled-query-epoch-1',
    name: 'WLED Query Epoch',
    room: 'Office',
    protocol: 'lotus',
    connectionType: 'wifi',
    wifiProtocol: 'wled',
    wifiUrl: 'http://192.168.1.92',
    connected: true,
    selected: true,
    power: true,
    color: { r: 255, g: 0, b: 0 },
    brightness: 80,
    effect: 'static',
    speed: 50,
  };

  const originalFetch = globalThis.fetch;
  let releaseQuery!: () => void;
  const queryGate = new Promise<void>((resolve) => {
    releaseQuery = resolve;
  });

  try {
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === 'GET') {
        await queryGate;
        return new Response(JSON.stringify({ on: true, bri: 200 }), { status: 200 });
      }
      return new Response('', { status: 200 });
    }) as typeof fetch;

    const queryPromise = wledDriver.queryState!(strip);
    await wledDriver.sendPacket(
      strip,
      { commandLabel: 'power-off', bytes: new Uint8Array(), encrypted: false, wifiPayload: { on: false } },
      { coalesceKey: 'power' },
    );
    releaseQuery();

    const state = await queryPromise;
    assert.equal(state, null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});



