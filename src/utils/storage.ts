import type {
  CustomGradientPreset,
  EffectBookmark,
  EffectId,
  IdealMultMode,
  LedScene,
  LedStrip,
  RGB,
  RainbowDirection,
  RgbOrder,
  ScheduleItem,
} from '../types';
import { DEFAULT_SCENES, EFFECT_LIST, PROTOCOL_SPECS } from '../protocols/encoders';
import { RGB_ORDERS, clamp, sanitizeWhiteBalance } from './color';
import {
  sanitizeBookmark,
  sanitizeGradient,
  sanitizeRgb,
  sanitizeScene,
  sanitizeSchedule,
  sanitizeStringArray,
} from './backup';

const VALID_PROTOCOL_IDS = new Set<string>(Object.keys(PROTOCOL_SPECS));
const VALID_EFFECT_IDS = new Set<string>(EFFECT_LIST.map((e) => e.id));
const DEFAULT_STRIP_COLOR: RGB = { r: 255, g: 132, b: 48 };

export const STORAGE_SCENES_KEY = 'svetopult_custom_scenes_v1';
export const STORAGE_STRIPS_KEY = 'svetopult_strips_v2';
export const STORAGE_SCHEDULES_KEY = 'svetopult_schedules_v1';
export const STORAGE_FAVORITES_KEY = 'svetopult_fav_colors_v1';
export const STORAGE_BOOKMARKS_KEY = 'svetopult_effect_bookmarks_v1';

export const DEMO_STRIPS_TEMPLATE: LedStrip[] = [
  {
    id: 'demo-lotus',
    name: 'Стол и монитор',
    room: 'Кабинет',
    protocol: 'lotus',
    connectionType: 'virtual',
    connected: true,
    selected: true,
    power: true,
    color: { r: 255, g: 132, b: 48 },
    brightness: 78,
    effect: 'static',
    speed: 45,
    rgbOrder: 'RGB',
  },
  {
    id: 'demo-magic',
    name: 'Потолочная ниша',
    room: 'Гостиная',
    protocol: 'magic',
    connectionType: 'virtual',
    connected: true,
    selected: true,
    power: true,
    color: { r: 42, g: 176, b: 255 },
    brightness: 72,
    effect: 'static',
    speed: 45,
    rgbOrder: 'RGB',
    magicModeSubtype: 3,
    magicEffectCode: 0x8a,
  },
  {
    id: 'demo-ideal',
    name: 'Гирлянда-штора',
    room: 'Спальня',
    protocol: 'ideal-t1',
    connectionType: 'virtual',
    connected: true,
    selected: true,
    power: true,
    color: { r: 224, g: 82, b: 196 },
    brightness: 68,
    effect: 'breathe',
    speed: 32,
    rgbOrder: 'RGB',
  },
];

export function formatHexByte(code: number): string {
  const safe = Math.min(255, Math.max(0, Math.round(code)));
  return `0x${safe.toString(16).toUpperCase().padStart(2, '0')}`;
}

export function sanitizeRgbOrder(value: unknown): RgbOrder {
  if (typeof value === 'string' && (RGB_ORDERS as readonly string[]).includes(value)) {
    return value as RgbOrder;
  }
  return 'RGB';
}

export function sanitizeStrip(
  s: LedStrip,
  options?: { preserveLiveConnection?: boolean; liveConnected?: boolean; migrateGrad9?: boolean },
): LedStrip {
  const safeProtocol =
    typeof s.protocol === 'string' && VALID_PROTOCOL_IDS.has(s.protocol) ? s.protocol : 'lotus';
  const safeConnectionType: LedStrip['connectionType'] =
    s.connectionType === 'wifi' || s.connectionType === 'virtual' ? s.connectionType : 'ble';
  const safeColor = sanitizeRgb(s.color, DEFAULT_STRIP_COLOR) ?? DEFAULT_STRIP_COLOR;
  const safeBrightness =
    typeof s.brightness === 'number' && Number.isFinite(s.brightness)
      ? clamp(Math.round(s.brightness), 1, 100)
      : 80;
  const safeSpeed =
    typeof s.speed === 'number' && Number.isFinite(s.speed)
      ? clamp(Math.round(s.speed), 1, 100)
      : 45;
  const safeEffect: EffectId =
    typeof s.effect === 'string' && VALID_EFFECT_IDS.has(s.effect) && s.effect !== 'spectrum-flow'
      ? (s.effect as EffectId)
      : 'static';
  const rawCode =
    typeof s.idealRainbowMultCode === 'number' && Number.isFinite(s.idealRainbowMultCode)
      ? Math.min(9, Math.max(0, Math.round(s.idealRainbowMultCode)))
      : 9;
  const magicModeSubtype: 3 | 6 = s.magicModeSubtype === 6 ? 6 : 3;
  const magicEffectCode =
    typeof s.magicEffectCode === 'number' && Number.isFinite(s.magicEffectCode)
      ? Math.min(255, Math.max(0, Math.round(s.magicEffectCode)))
      : 0x8a;
  const connected =
    safeConnectionType === 'ble' || safeConnectionType === 'wifi'
      ? options?.preserveLiveConnection
        ? Boolean(options.liveConnected)
        : false
      : Boolean(s.connected);

  return {
    ...s,
    id: typeof s.id === 'string' && s.id.trim() ? s.id : `strip-${Date.now()}`,
    name: typeof s.name === 'string' && s.name.trim() ? s.name.trim() : 'LED',
    room: typeof s.room === 'string' ? s.room : '',
    protocol: safeProtocol,
    connectionType: safeConnectionType,
    power: Boolean(s.power),
    selected: Boolean(s.selected),
    color: safeColor,
    brightness: safeBrightness,
    speed: safeSpeed,
    effect: safeEffect,
    rgbOrder: sanitizeRgbOrder(s.rgbOrder),
    whiteBalance: sanitizeWhiteBalance(s.whiteBalance),
    idealMultMode: (s.idealMultMode === 'palette' ? 'palette' : 'short') as IdealMultMode,
    rainbowDirection: (s.rainbowDirection === 'rtl' ? 'rtl' : 'ltr') as RainbowDirection,
    idealRainbowMultCode: options?.migrateGrad9 && rawCode === 2 ? 9 : rawCode,
    magicModeSubtype,
    magicEffectCode,
    autoRestoreOnConnect: s.autoRestoreOnConnect !== false,
    connected,
    isBusy: safeConnectionType === 'ble' ? false : s.isBusy,
  };
}

export function loadInitialStrips(): LedStrip[] {
  try {
    const raw = localStorage.getItem(STORAGE_STRIPS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const migratedGrad9Key = 'svetopult_rainbow_wave_grad9_v1';
    const shouldMigrateGrad9 = !localStorage.getItem(migratedGrad9Key);
    const result = parsed
      .filter(
        (item): item is LedStrip =>
          Boolean(item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string'),
      )
      .map((s) => sanitizeStrip(s, { migrateGrad9: shouldMigrateGrad9 }));
    if (shouldMigrateGrad9) {
      localStorage.setItem(migratedGrad9Key, '1');
      localStorage.setItem(STORAGE_STRIPS_KEY, JSON.stringify(result));
    }
    return result;
  } catch {
    return [];
  }
}

export function saveStripsToStorage(list: LedStrip[]): void {
  try {
    const toSave = list.map((s) =>
      s.effect === 'spectrum-flow' ? { ...s, effect: 'static' as EffectId } : s,
    );
    localStorage.setItem(STORAGE_STRIPS_KEY, JSON.stringify(toSave));
  } catch {
    // ignore storage quota
  }
}

export function loadInitialScenes(): LedScene[] {
  try {
    const raw = localStorage.getItem(STORAGE_SCENES_KEY);
    if (!raw) return DEFAULT_SCENES;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_SCENES;
    const custom = parsed.map(sanitizeScene).filter((s): s is LedScene => s !== null);
    return [...DEFAULT_SCENES, ...custom];
  } catch {
    return DEFAULT_SCENES;
  }
}

export function saveCustomScenesToStorage(scenes: LedScene[]): void {
  try {
    const custom = scenes.filter((s) => !s.isPreset);
    localStorage.setItem(STORAGE_SCENES_KEY, JSON.stringify(custom));
  } catch {
    // ignore storage quota
  }
}

export function loadInitialSchedules(): ScheduleItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_SCHEDULES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const migratedKey = 'svetopult_sched_keep_state_v1';
    if (!localStorage.getItem(migratedKey)) {
      const migrated = parsed
        .map((item) => {
          if (item && typeof item === 'object') {
            const obj = item as Record<string, unknown>;
            if (typeof obj.id === 'string' && obj.id.startsWith('slot-on-') && obj.action === 'on') {
              const { brightness: _b, color: _c, effect: _e, ...rest } = obj;
              return sanitizeSchedule(rest, { preserveLastTriggered: true });
            }
          }
          return sanitizeSchedule(item, { preserveLastTriggered: true });
        })
        .filter((item): item is ScheduleItem => item !== null);
      localStorage.setItem(migratedKey, '1');
      localStorage.setItem(STORAGE_SCHEDULES_KEY, JSON.stringify(migrated));
      return migrated;
    }
    return parsed
      .map((item) => sanitizeSchedule(item, { preserveLastTriggered: true }))
      .filter((item): item is ScheduleItem => item !== null);
  } catch {
    return [];
  }
}

export function saveSchedulesToStorage(schedules: ScheduleItem[]): void {
  try {
    localStorage.setItem(STORAGE_SCHEDULES_KEY, JSON.stringify(schedules));
  } catch {
    // ignore storage quota
  }
}

export function loadInitialFavorites(): RGB[] {
  try {
    const raw = localStorage.getItem(STORAGE_FAVORITES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((c) => sanitizeRgb(c)).filter((c): c is RGB => c !== null);
  } catch {
    return [];
  }
}

export function saveFavoritesToStorage(favs: RGB[]): void {
  try {
    localStorage.setItem(STORAGE_FAVORITES_KEY, JSON.stringify(favs));
  } catch {
    // ignore storage quota
  }
}

export function loadInitialBookmarks(): EffectBookmark[] {
  try {
    const raw = localStorage.getItem(STORAGE_BOOKMARKS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(sanitizeBookmark).filter((b): b is EffectBookmark => b !== null);
  } catch {
    return [];
  }
}

export function saveBookmarksToStorage(bookmarks: EffectBookmark[]): void {
  try {
    localStorage.setItem(STORAGE_BOOKMARKS_KEY, JSON.stringify(bookmarks));
  } catch {
    // ignore storage quota
  }
}

export const STORAGE_PINNED_SCENES_KEY = 'svetopult_pinned_scenes_v1';
export const STORAGE_LAST_STRIP_KEY = 'svetopult_last_strip_v1';
export const STORAGE_AUTO_OPEN_LAST_KEY = 'svetopult_auto_open_last_v1';

export function loadPinnedSceneIds(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_PINNED_SCENES_KEY);
    if (!raw) return ['rainbow-wave-preset'];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? sanitizeStringArray(parsed, 100) : [];
  } catch {
    return ['rainbow-wave-preset'];
  }
}

export function savePinnedSceneIds(ids: string[]): void {
  try {
    localStorage.setItem(STORAGE_PINNED_SCENES_KEY, JSON.stringify(ids));
  } catch {
    // ignore storage quota
  }
}

export function loadLastStripId(): string | null {
  try {
    return localStorage.getItem(STORAGE_LAST_STRIP_KEY);
  } catch {
    return null;
  }
}

export function saveLastStripId(id: string | null): void {
  try {
    if (id) localStorage.setItem(STORAGE_LAST_STRIP_KEY, id);
    else localStorage.removeItem(STORAGE_LAST_STRIP_KEY);
  } catch {
    // ignore storage quota
  }
}

export function loadAutoOpenLast(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_AUTO_OPEN_LAST_KEY);
    if (raw === null) return true;
    return raw === '1';
  } catch {
    return true;
  }
}

export function saveAutoOpenLast(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_AUTO_OPEN_LAST_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage quota
  }
}

export const STORAGE_COMPACT_MODE_KEY = 'svetopult_compact_mode_v1';
export const STORAGE_HAPTICS_KEY = 'svetopult_haptics_v1';

export function loadCompactMode(): boolean {
  try {
    return localStorage.getItem(STORAGE_COMPACT_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveCompactMode(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_COMPACT_MODE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage quota
  }
}

export function loadHapticsEnabled(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_HAPTICS_KEY);
    if (raw === null) return true;
    return raw === '1';
  } catch {
    return true;
  }
}

export function saveHapticsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_HAPTICS_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage quota
  }
}

export const STORAGE_GRADIENTS_KEY = 'svetopult_custom_gradients_v1';
export const STORAGE_TRANSITION_MS_KEY = 'svetopult_transition_ms_v1';
export const STORAGE_PLAYLIST_IDS_KEY = 'svetopult_playlist_ids_v1';

export const DEFAULT_GRADIENT_PRESETS: CustomGradientPreset[] = [
  {
    id: 'grad-sunset',
    name: 'Закат',
    nameEn: 'Sunset',
    colors: [
      { r: 255, g: 56, b: 92 },
      { r: 255, g: 138, b: 42 },
      { r: 255, g: 214, b: 78 },
      { r: 168, g: 64, b: 255 },
    ],
    isPreset: true,
  },
  {
    id: 'grad-cyberpunk',
    name: 'Киберпанк',
    nameEn: 'Cyberpunk',
    colors: [
      { r: 255, g: 24, b: 148 },
      { r: 112, g: 52, b: 255 },
      { r: 0, g: 229, b: 255 },
    ],
    isPreset: true,
  },
  {
    id: 'grad-aurora',
    name: 'Северное сияние',
    nameEn: 'Aurora',
    colors: [
      { r: 16, g: 220, b: 160 },
      { r: 34, g: 184, b: 255 },
      { r: 120, g: 96, b: 255 },
    ],
    isPreset: true,
  },
];

export function loadInitialGradients(): CustomGradientPreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_GRADIENTS_KEY);
    if (!raw) return DEFAULT_GRADIENT_PRESETS;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_GRADIENT_PRESETS;
    const custom = parsed
      .map(sanitizeGradient)
      .filter((g): g is CustomGradientPreset => g !== null);
    return [...DEFAULT_GRADIENT_PRESETS, ...custom];
  } catch {
    return DEFAULT_GRADIENT_PRESETS;
  }
}

export function saveCustomGradientsToStorage(list: CustomGradientPreset[]): void {
  try {
    localStorage.setItem(
      STORAGE_GRADIENTS_KEY,
      JSON.stringify(list.filter((g) => !g.isPreset)),
    );
  } catch {
    // ignore storage quota
  }
}

export function loadSmoothTransitionMs(): number {
  try {
    const raw = localStorage.getItem(STORAGE_TRANSITION_MS_KEY);
    if (raw === null) return 0;
    const val = Number(raw);
    return Number.isFinite(val) && val >= 0 && val <= 4000 ? val : 0;
  } catch {
    return 0;
  }
}

export function saveSmoothTransitionMs(ms: number): void {
  try {
    localStorage.setItem(STORAGE_TRANSITION_MS_KEY, String(Math.round(ms)));
  } catch {
    // ignore storage quota
  }
}

export function loadPlaylistSceneIds(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_PLAYLIST_IDS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? sanitizeStringArray(parsed, 100) : [];
  } catch {
    return [];
  }
}

export function savePlaylistSceneIds(ids: string[]): void {
  try {
    localStorage.setItem(STORAGE_PLAYLIST_IDS_KEY, JSON.stringify(ids));
  } catch {
    // ignore storage quota
  }
}

export const STORAGE_KEEP_ALIVE_KEY = 'svetopult_keep_alive_active_v1';

export function loadKeepAliveActive(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_KEEP_ALIVE_KEY);
    if (raw === null) return true;
    return raw === '1';
  } catch {
    return true;
  }
}

export function saveKeepAliveActive(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEEP_ALIVE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage quota
  }
}

