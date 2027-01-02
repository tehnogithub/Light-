import type {
  CustomGradientPreset,
  EffectBookmark,
  EffectId,
  IdealMultMode,
  LedScene,
  LedStrip,
  ProtocolId,
  RGB,
  RainbowDirection,
  ScheduleItem,
} from '../types';
import { EFFECT_LIST, PROTOCOL_SPECS } from '../protocols/encoders';

const VALID_PROTOCOLS = new Set<string>(Object.keys(PROTOCOL_SPECS));
const VALID_EFFECTS = new Set<string>(EFFECT_LIST.map((e) => e.id));

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, Math.round(val)));
}

function isNonEmptyString(val: unknown, maxLen = 160): val is string {
  return typeof val === 'string' && val.trim().length > 0 && val.length <= maxLen;
}

export function sanitizeRgb(value: unknown, fallback?: RGB): RGB | null {
  if (!value || typeof value !== 'object') return fallback ?? null;
  const obj = value as Partial<Record<'r' | 'g' | 'b', unknown>>;
  if (typeof obj.r !== 'number' || typeof obj.g !== 'number' || typeof obj.b !== 'number') {
    return fallback ?? null;
  }
  if (!Number.isFinite(obj.r) || !Number.isFinite(obj.g) || !Number.isFinite(obj.b)) {
    return fallback ?? null;
  }
  return {
    r: clampInt(obj.r, 0, 255, 255),
    g: clampInt(obj.g, 0, 255, 255),
    b: clampInt(obj.b, 0, 255, 255),
  };
}

export function sanitizeStringArray(value: unknown, maxItems = 100): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (isNonEmptyString(item, 120) && !seen.has(item)) {
      seen.add(item);
      out.push(item);
      if (out.length >= maxItems) break;
    }
  }
  return out;
}

export function sanitizeScene(raw: unknown): LedScene | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.isPreset === true) return null;
  if (!isNonEmptyString(obj.id, 100) || !isNonEmptyString(obj.name, 100)) return null;
  const color = sanitizeRgb(obj.color);
  if (!color) return null;
  const effect =
    typeof obj.effect === 'string' && VALID_EFFECTS.has(obj.effect)
      ? (obj.effect as EffectId)
      : 'static';
  const scene: LedScene = {
    id: obj.id,
    name: obj.name.trim(),
    description: typeof obj.description === 'string' ? obj.description.slice(0, 240) : '',
    color,
    brightness: clampInt(obj.brightness, 1, 100, 80),
    effect,
    speed: clampInt(obj.speed, 1, 100, 45),
    isPreset: false,
  };
  if (obj.rainbowDirection === 'ltr' || obj.rainbowDirection === 'rtl') {
    scene.rainbowDirection = obj.rainbowDirection;
  }
  if (typeof obj.idealRainbowMultCode === 'number' && Number.isFinite(obj.idealRainbowMultCode)) {
    scene.idealRainbowMultCode = clampInt(obj.idealRainbowMultCode, 0, 9, 9);
  }
  if (obj.magicModeSubtype === 3 || obj.magicModeSubtype === 6) {
    scene.magicModeSubtype = obj.magicModeSubtype;
  }
  if (typeof obj.magicEffectCode === 'number' && Number.isFinite(obj.magicEffectCode)) {
    scene.magicEffectCode = clampInt(obj.magicEffectCode, 0, 255, 0x8a);
  }
  return scene;
}

export function sanitizeBookmark(raw: unknown): EffectBookmark | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!isNonEmptyString(obj.id, 100) || !isNonEmptyString(obj.name, 100)) return null;
  if (typeof obj.protocol !== 'string' || !VALID_PROTOCOLS.has(obj.protocol)) return null;
  const bm: EffectBookmark = {
    id: obj.id,
    name: obj.name.trim(),
    protocol: obj.protocol as ProtocolId,
    direction: obj.direction === 'rtl' ? 'rtl' : 'ltr',
  };
  if (typeof obj.speed === 'number' && Number.isFinite(obj.speed)) {
    bm.speed = clampInt(obj.speed, 1, 100, 45);
  }
  if (typeof obj.idealMultCode === 'number' && Number.isFinite(obj.idealMultCode)) {
    bm.idealMultCode = clampInt(obj.idealMultCode, 0, 9, 9);
  }
  if (obj.idealMultMode === 'short' || obj.idealMultMode === 'palette') {
    bm.idealMultMode = obj.idealMultMode;
  }
  if (obj.magicModeSubtype === 3 || obj.magicModeSubtype === 6) {
    bm.magicModeSubtype = obj.magicModeSubtype;
  }
  if (typeof obj.magicEffectCode === 'number' && Number.isFinite(obj.magicEffectCode)) {
    bm.magicEffectCode = clampInt(obj.magicEffectCode, 0, 255, 0x8a);
  }
  return bm;
}

export function sanitizeGradient(raw: unknown): CustomGradientPreset | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.isPreset === true) return null;
  if (!isNonEmptyString(obj.id, 100) || !isNonEmptyString(obj.name, 100)) return null;
  if (!Array.isArray(obj.colors)) return null;
  const colors = obj.colors
    .map((c) => sanitizeRgb(c))
    .filter((c): c is RGB => c !== null)
    .slice(0, 8);
  if (colors.length < 2) return null;
  return {
    id: obj.id,
    name: obj.name.trim(),
    ...(isNonEmptyString(obj.nameEn, 100) ? { nameEn: obj.nameEn.trim() } : {}),
    colors,
    isPreset: false,
  };
}

const TRIGGER_KEY_RE = /^\d{4}-\d{1,2}-\d{1,2} \d{2}:\d{2}$/;

export function sanitizeSchedule(
  raw: unknown,
  options?: { preserveLastTriggered?: boolean },
): ScheduleItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!isNonEmptyString(obj.id, 100) || !isNonEmptyString(obj.name, 100)) return null;
  if (typeof obj.time !== 'string' || !/^\d{2}:\d{2}$/.test(obj.time)) return null;
  const [hh, mm] = obj.time.split(':').map(Number);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  if (obj.action !== 'on' && obj.action !== 'off') return null;
  const days = Array.isArray(obj.days)
    ? Array.from(
        new Set(
          obj.days.filter((d): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6),
        ),
      )
    : [];
  const item: ScheduleItem = {
    id: obj.id,
    name: obj.name.trim(),
    time: obj.time,
    days,
    action: obj.action,
    targetIds: sanitizeStringArray(obj.targetIds, 50),
    enabled: Boolean(obj.enabled),
  };
  if (typeof obj.brightness === 'number' && Number.isFinite(obj.brightness)) {
    item.brightness = clampInt(obj.brightness, 1, 100, 80);
  }
  const color = sanitizeRgb(obj.color);
  if (color) item.color = color;
  if (typeof obj.effect === 'string' && VALID_EFFECTS.has(obj.effect)) {
    item.effect = obj.effect as EffectId;
  }
  if (isNonEmptyString(obj.sceneId, 100)) {
    item.sceneId = obj.sceneId;
  }
  if (typeof obj.smoothDurationMin === 'number' && Number.isFinite(obj.smoothDurationMin) && obj.smoothDurationMin > 0) {
    item.smoothDurationMin = clampInt(obj.smoothDurationMin, 1, 120, 15);
  }
  if (typeof obj.sunriseWarm === 'boolean') {
    item.sunriseWarm = obj.sunriseWarm;
  }
  if (
    options?.preserveLastTriggered &&
    typeof obj.lastTriggeredKey === 'string' &&
    TRIGGER_KEY_RE.test(obj.lastTriggeredKey)
  ) {
    item.lastTriggeredKey = obj.lastTriggeredKey;
  }
  return item;
}

export interface ValidatedQrSyncPayload {
  v: 1;
  s?: LedScene[];
  p?: string[];
  b?: EffectBookmark[];
  g?: CustomGradientPreset[];
  sc?: ScheduleItem[];
}

export function sanitizeQrPayload(raw: unknown): ValidatedQrSyncPayload | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.v !== 1) return null;

  const result: ValidatedQrSyncPayload = { v: 1 };

  if (Array.isArray(obj.s)) {
    result.s = obj.s.map(sanitizeScene).filter((x): x is LedScene => x !== null).slice(0, 60);
  }
  if (Array.isArray(obj.p)) {
    result.p = sanitizeStringArray(obj.p, 60);
  }
  if (Array.isArray(obj.b)) {
    result.b = obj.b.map(sanitizeBookmark).filter((x): x is EffectBookmark => x !== null).slice(0, 30);
  }
  if (Array.isArray(obj.g)) {
    result.g = obj.g.map(sanitizeGradient).filter((x): x is CustomGradientPreset => x !== null).slice(0, 40);
  }
  if (Array.isArray(obj.sc)) {
    result.sc = obj.sc
      .map((item) => sanitizeSchedule(item))
      .filter((x): x is ScheduleItem => x !== null)
      .slice(0, 40);
  }

  return result;
}

export function attachWifi<T extends { wifiPayload?: Record<string, unknown> }>(
  strip: LedStrip,
  packet: T,
  wifiPayload: Record<string, unknown>,
): T {
  return strip.connectionType === 'wifi' ? { ...packet, wifiPayload } : packet;
}

export function downloadJsonFile(payload: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export interface BackupPreferences {
  autoOpenLast?: boolean;
  compactMode?: boolean;
  hapticsEnabled?: boolean;
  keepAliveActive?: boolean;
}

export interface BackupPayloadInput {
  lang: string;
  activeBrightness: number;
  activeSpeed: number;
  activeRainbowDirection: RainbowDirection;
  activeRainbowMultCode: number;
  activeIdealMultMode: IdealMultMode;
  activeMagicSubtype: 3 | 6;
  activeMagicEffectCode: number;
  strips: LedStrip[];
  scenes: LedScene[];
  pinnedSceneIds: string[];
  schedules: ScheduleItem[];
  favoriteColors: RGB[];
  effectBookmarks: EffectBookmark[];
  customGradients?: CustomGradientPreset[];
  smoothTransitionMs?: number;
  playlistSceneIds?: string[];
  preferences?: BackupPreferences;
}

export function buildBackupPayload(input: BackupPayloadInput) {
  return {
    version: 4,
    exportedAt: new Date().toISOString(),
    rainbowWavePreset: {
      name: input.lang === 'en' ? 'Rainbow Wave' : 'Волна радуги',
      brightness: input.activeBrightness,
      speed: input.activeSpeed,
      direction: input.activeRainbowDirection,
      idealRainbowMultCode: input.activeRainbowMultCode,
      idealMultMode: input.activeIdealMultMode,
      magicModeSubtype: input.activeMagicSubtype,
      magicEffectCode: input.activeMagicEffectCode,
    },
    strips: input.strips.map((s) => ({
      ...s,
      effect: s.effect === 'spectrum-flow' ? 'static' : s.effect,
      connected: s.connectionType === 'virtual',
    })),
    customScenes: input.scenes.filter((s) => !s.isPreset),
    pinnedSceneIds: input.pinnedSceneIds,
    schedules: input.schedules,
    favoriteColors: input.favoriteColors,
    effectBookmarks: input.effectBookmarks,
    ...(input.customGradients
      ? { customGradients: input.customGradients.filter((g) => !g.isPreset) }
      : {}),
    ...(typeof input.smoothTransitionMs === 'number'
      ? { smoothTransitionMs: input.smoothTransitionMs }
      : {}),
    ...(input.playlistSceneIds ? { playlistSceneIds: input.playlistSceneIds } : {}),
    ...(input.preferences ? { preferences: input.preferences } : {}),
  };
}

export function buildPresetsPayload(
  scenes: LedScene[],
  pinnedSceneIds: string[],
  effectBookmarks: EffectBookmark[],
) {
  return {
    type: 'svetopult-presets',
    version: 1,
    exportedAt: new Date().toISOString(),
    customScenes: scenes.filter((s) => !s.isPreset),
    pinnedSceneIds,
    effectBookmarks,
  };
}
