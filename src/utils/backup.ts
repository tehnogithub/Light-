import type {
  EffectBookmark,
  IdealMultMode,
  LedScene,
  LedStrip,
  RGB,
  RainbowDirection,
  ScheduleItem,
} from '../types';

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
}

export function buildBackupPayload(input: BackupPayloadInput) {
  return {
    version: 3,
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
