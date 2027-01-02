import assert from 'node:assert/strict';
import test from 'node:test';

const {
  buildBackupPayload,
  sanitizeQrPayload,
  sanitizeScene,
  sanitizeSchedule,
  sanitizeRgb,
} = await import('../src/utils/backup.ts');

test('sanitizeQrPayload rejects wrong version, arrays, and non-objects', () => {
  assert.equal(sanitizeQrPayload(null), null);
  assert.equal(sanitizeQrPayload([]), null);
  assert.equal(sanitizeQrPayload({ v: 2, s: [] }), null);
  assert.equal(sanitizeQrPayload({ s: [] }), null);
});

test('sanitizeQrPayload filters out presets, malformed items, and clamps numeric values', () => {
  const result = sanitizeQrPayload({
    v: 1,
    s: [
      {
        id: 'preset-skip',
        name: 'Preset',
        color: { r: 10, g: 20, b: 30 },
        brightness: 50,
        effect: 'static',
        speed: 40,
        isPreset: true,
      },
      {
        id: 'ok-1',
        name: '  Evening  ',
        description: 'Warm',
        color: { r: 300, g: -5, b: 120.4 },
        brightness: 150,
        effect: 'unknown-effect',
        speed: 0,
      },
      { id: 'bad-rgb', name: 'Broken', color: { r: 'x', g: 0, b: 0 } },
    ],
    p: ['ok-1', '', 'ok-1', 123, 'pin-2'],
    b: [
      { id: 'bm-ok', name: 'Wave', protocol: 'lotus', direction: 'rtl', speed: 120 },
      { id: 'bm-bad', name: 'Bad', protocol: 'nonexistent', direction: 'ltr' },
    ],
    g: [
      { id: 'g-ok', name: 'Sunset', colors: [{ r: 255, g: 80, b: 0 }, { r: 120, g: 0, b: 255 }] },
      { id: 'g-short', name: 'OneColor', colors: [{ r: 255, g: 0, b: 0 }] },
    ],
    sc: [
      {
        id: 'sc-ok',
        name: 'Wake',
        time: '07:30',
        days: [1, 2, 7, 1, -1],
        action: 'on',
        targetIds: ['strip-1', 'strip-1'],
        enabled: 1,
        smoothDurationMin: 200,
      },
      { id: 'sc-bad-time', name: 'BadTime', time: '25:99', days: [0], action: 'on', targetIds: [] },
      { id: 'sc-bad-action', name: 'BadAct', time: '08:00', days: [0], action: 'toggle', targetIds: [] },
    ],
  });

  assert.ok(result);
  assert.equal(result.v, 1);
  assert.equal(result.s?.length, 1);
  assert.equal(result.s?.[0].name, 'Evening');
  assert.deepEqual(result.s?.[0].color, { r: 255, g: 0, b: 120 });
  assert.equal(result.s?.[0].brightness, 100);
  assert.equal(result.s?.[0].effect, 'static');
  assert.equal(result.s?.[0].speed, 1);

  assert.deepEqual(result.p, ['ok-1', 'pin-2']);
  assert.equal(result.b?.length, 1);
  assert.equal(result.b?.[0].speed, 100);
  assert.equal(result.g?.length, 1);
  assert.equal(result.sc?.length, 1);
  assert.deepEqual(result.sc?.[0].days, [1, 2]);
  assert.deepEqual(result.sc?.[0].targetIds, ['strip-1']);
  assert.equal(result.sc?.[0].smoothDurationMin, 120);
  assert.equal(result.sc?.[0].enabled, true);
});

test('individual backup sanitizers reject corrupt shapes', () => {
  assert.equal(sanitizeRgb({ r: NaN, g: 0, b: 0 }), null);
  assert.equal(sanitizeScene({ id: '', name: 'X', color: { r: 0, g: 0, b: 0 } }), null);
  assert.equal(sanitizeSchedule({ id: '1', name: 'X', time: '7:00', action: 'on' }), null);
});

test('gzip helpers round-trip small payloads and reject oversized decompressed streams', async () => {
  const { compressGzip, decompressGzip } = await import('../src/utils/gzip.ts');
  const small = new TextEncoder().encode(JSON.stringify({ v: 1, p: ['scene-1'] }));
  const compressed = await compressGzip(small);
  assert.ok(compressed);
  const restored = await decompressGzip(compressed!);
  assert.deepEqual(restored, small);

  // Highly compressible payload exceeding custom maxBytes limit
  const big = new Uint8Array(4096).fill(65);
  const bigCompressed = await compressGzip(big);
  assert.ok(bigCompressed);
  assert.ok(bigCompressed!.byteLength < 1024);
  assert.equal(await decompressGzip(bigCompressed!, 1024), null);

  // Corrupt gzip input fails cleanly without throwing
  assert.equal(await decompressGzip(new Uint8Array([1, 2, 3, 4])), null);
});

test('sanitizeSchedule preserves valid lastTriggeredKey only when requested', () => {
  const raw = {
    id: 'sc-1',
    name: 'Morning',
    time: '07:30',
    days: [1, 2, 3],
    action: 'on',
    targetIds: [],
    enabled: true,
    lastTriggeredKey: '2027-0-2 07:30',
  };
  const imported = sanitizeSchedule(raw);
  assert.ok(imported);
  assert.equal(imported.lastTriggeredKey, undefined);

  const persisted = sanitizeSchedule(raw, { preserveLastTriggered: true });
  assert.ok(persisted);
  assert.equal(persisted.lastTriggeredKey, '2027-0-2 07:30');

  const malformed = sanitizeSchedule(
    { ...raw, lastTriggeredKey: 'invalid-key' },
    { preserveLastTriggered: true },
  );
  assert.ok(malformed);
  assert.equal(malformed.lastTriggeredKey, undefined);
});

test('buildBackupPayload outputs v4 with gradients, transition, playlist, and preferences', () => {
  const payload = buildBackupPayload({
    lang: 'ru',
    activeBrightness: 80,
    activeSpeed: 45,
    activeRainbowDirection: 'ltr',
    activeRainbowMultCode: 9,
    activeIdealMultMode: 'short',
    activeMagicSubtype: 3,
    activeMagicEffectCode: 0x8a,
    strips: [],
    scenes: [],
    pinnedSceneIds: ['rainbow-wave-preset'],
    schedules: [],
    favoriteColors: [],
    effectBookmarks: [],
    customGradients: [
      {
        id: 'grad-preset',
        name: 'Preset',
        colors: [
          { r: 255, g: 0, b: 0 },
          { r: 0, g: 0, b: 255 },
        ],
        isPreset: true,
      },
      {
        id: 'grad-custom',
        name: 'Custom',
        colors: [
          { r: 10, g: 20, b: 30 },
          { r: 200, g: 100, b: 50 },
        ],
        isPreset: false,
      },
    ],
    smoothTransitionMs: 650,
    playlistSceneIds: ['sc-a', 'sc-b'],
    preferences: {
      autoOpenLast: false,
      compactMode: true,
      hapticsEnabled: false,
      keepAliveActive: true,
    },
  });

  assert.equal(payload.version, 4);
  assert.deepEqual(payload.pinnedSceneIds, ['rainbow-wave-preset']);
  assert.equal(payload.customGradients?.length, 1);
  assert.equal(payload.customGradients?.[0].id, 'grad-custom');
  assert.equal(payload.smoothTransitionMs, 650);
  assert.deepEqual(payload.playlistSceneIds, ['sc-a', 'sc-b']);
  assert.deepEqual(payload.preferences, {
    autoOpenLast: false,
    compactMode: true,
    hapticsEnabled: false,
    keepAliveActive: true,
  });
});
