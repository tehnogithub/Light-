import { useCallback } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type {
  CustomGradientPreset,
  EffectBookmark,
  EncodedPacket,
  IdealMultMode,
  LedScene,
  LedStrip,
  RGB,
  RainbowDirection,
  ScheduleItem,
} from '../types';
import {
  DEFAULT_SCENES,
  encodeColor,
  encodeEffect,
  encodePower,
} from '../protocols/encoders';
import { DEFAULT_GRADIENT_PRESETS, sanitizeStrip, saveStripsToStorage } from '../utils/storage';
import {
  buildBackupPayload,
  buildPresetsPayload,
  downloadJsonFile,
  sanitizeBookmark,
  sanitizeGradient,
  sanitizeQrPayload,
  sanitizeRgb,
  sanitizeScene,
  sanitizeSchedule,
  sanitizeStringArray,
} from '../utils/backup';
import type { QrSyncPayload } from '../components/QrSyncModal';

export interface UseImportExportParams {
  langRef: MutableRefObject<'ru' | 'en'>;
  t: (ru: string, en: string) => string;
  showNotice: (message: string) => void;
  stripsRef: MutableRefObject<LedStrip[]>;
  strips: LedStrip[];
  scenes: LedScene[];
  pinnedSceneIds: string[];
  schedules: ScheduleItem[];
  favoriteColors: RGB[];
  effectBookmarks: EffectBookmark[];
  customGradients?: CustomGradientPreset[];
  smoothTransitionMs?: number;
  playlistSceneIds?: string[];
  autoOpenLast?: boolean;
  compactMode?: boolean;
  hapticsEnabled?: boolean;
  keepAliveActive?: boolean;
  activeBrightness: number;
  activeSpeed: number;
  activeRainbowDirection: RainbowDirection;
  activeRainbowMultCode: number;
  activeIdealMultMode: IdealMultMode;
  activeMagicSubtype: 3 | 6;
  activeMagicEffectCode: number;
  setStrips: Dispatch<SetStateAction<LedStrip[]>>;
  setScenes: Dispatch<SetStateAction<LedScene[]>>;
  setPinnedSceneIds: Dispatch<SetStateAction<string[]>>;
  setSchedules: Dispatch<SetStateAction<ScheduleItem[]>>;
  setFavoriteColors: Dispatch<SetStateAction<RGB[]>>;
  setEffectBookmarks: Dispatch<SetStateAction<EffectBookmark[]>>;
  setCustomGradients: Dispatch<SetStateAction<CustomGradientPreset[]>>;
  setSmoothTransitionMs?: Dispatch<SetStateAction<number>>;
  setPlaylistSceneIds?: Dispatch<SetStateAction<string[]>>;
  setAutoOpenLast?: Dispatch<SetStateAction<boolean>>;
  setCompactMode?: Dispatch<SetStateAction<boolean>>;
  setHapticsEnabled?: Dispatch<SetStateAction<boolean>>;
  setKeepAliveActive?: Dispatch<SetStateAction<boolean>>;
  dispatchToStrips: (
    targets: LedStrip[],
    encoder: (strip: LedStrip) => EncodedPacket,
    options?: { silentLog?: boolean; coalesceKey?: string },
  ) => Promise<void>;
  scheduleRestoreState: (
    targets: LedStrip[],
    overrideColor?: RGB,
    overrideBrightness?: number,
    skipColor?: boolean,
  ) => void;
}

export function useImportExport({
  langRef,
  t,
  showNotice,
  stripsRef,
  strips,
  scenes,
  pinnedSceneIds,
  schedules,
  favoriteColors,
  effectBookmarks,
  customGradients,
  smoothTransitionMs,
  playlistSceneIds,
  autoOpenLast,
  compactMode,
  hapticsEnabled,
  keepAliveActive,
  activeBrightness,
  activeSpeed,
  activeRainbowDirection,
  activeRainbowMultCode,
  activeIdealMultMode,
  activeMagicSubtype,
  activeMagicEffectCode,
  setStrips,
  setScenes,
  setPinnedSceneIds,
  setSchedules,
  setFavoriteColors,
  setEffectBookmarks,
  setCustomGradients,
  setSmoothTransitionMs,
  setPlaylistSceneIds,
  setAutoOpenLast,
  setCompactMode,
  setHapticsEnabled,
  setKeepAliveActive,
  dispatchToStrips,
  scheduleRestoreState,
}: UseImportExportParams) {
  const handleExportBackup = useCallback(() => {
    const payload = buildBackupPayload({
      lang: langRef.current,
      activeBrightness,
      activeSpeed,
      activeRainbowDirection,
      activeRainbowMultCode,
      activeIdealMultMode,
      activeMagicSubtype,
      activeMagicEffectCode,
      strips,
      scenes,
      pinnedSceneIds,
      schedules,
      favoriteColors,
      effectBookmarks,
      customGradients,
      smoothTransitionMs,
      playlistSceneIds,
      preferences: {
        autoOpenLast,
        compactMode,
        hapticsEnabled,
        keepAliveActive,
      },
    });
    downloadJsonFile(payload, `svetopult-settings-${new Date().toISOString().slice(0, 10)}.json`);
    showNotice(
      t(
        'Файл настроек скачан (svetopult-settings.json)',
        'Settings backup downloaded (svetopult-settings.json)',
      ),
    );
  }, [
    langRef,
    activeBrightness,
    activeSpeed,
    activeRainbowDirection,
    activeRainbowMultCode,
    activeIdealMultMode,
    activeMagicSubtype,
    activeMagicEffectCode,
    strips,
    scenes,
    pinnedSceneIds,
    schedules,
    favoriteColors,
    effectBookmarks,
    customGradients,
    smoothTransitionMs,
    playlistSceneIds,
    autoOpenLast,
    compactMode,
    hapticsEnabled,
    keepAliveActive,
    showNotice,
    t,
  ]);

  const handleImportBackup = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed: unknown = JSON.parse(String(reader.result ?? '{}'));
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            showNotice(t('Неверный формат файла настроек', 'Invalid settings file format'));
            return;
          }
          const data = parsed as Record<string, unknown>;

          if (Array.isArray(data.strips)) {
            const sanitized: LedStrip[] = data.strips
              .filter(
                (item): item is LedStrip =>
                  Boolean(
                    item &&
                      typeof item === 'object' &&
                      typeof (item as { id?: unknown }).id === 'string' &&
                      typeof (item as { name?: unknown }).name === 'string',
                  ),
              )
              .slice(0, 50)
              .map((s) => {
                const liveConn = stripsRef.current.find((cur) => cur.id === s.id);
                return sanitizeStrip(s, {
                  preserveLiveConnection: true,
                  liveConnected: liveConn?.connected,
                });
              });
            setStrips(sanitized);
            saveStripsToStorage(sanitized);
            const connectedNow = sanitized.filter(
              (s) => s.selected && s.connectionType === 'ble' && s.connected,
            );
            if (connectedNow.length > 0) {
              void dispatchToStrips(connectedNow, (s) =>
                !s.power
                  ? encodePower(s.protocol, false)
                  : s.effect === 'static'
                    ? encodeColor(s.protocol, s.color, s.brightness, s.idealBrightnessMode, s.rgbOrder)
                    : encodeEffect(s.protocol, s.effect, s.color, s.brightness, s.speed, s.idealBrightnessMode, {
                        rainbowDirection: s.rainbowDirection,
                        idealRainbowMultCode: s.idealRainbowMultCode,
                        magicModeSubtype: s.magicModeSubtype,
                        magicEffectCode: s.magicEffectCode,
                        rgbOrder: s.rgbOrder,
                      }),
              );
              scheduleRestoreState(connectedNow, undefined, undefined, true);
            }
          }

          if (Array.isArray(data.customScenes)) {
            const validScenes = data.customScenes
              .map(sanitizeScene)
              .filter((x): x is LedScene => x !== null)
              .slice(0, 100);
            setScenes([...DEFAULT_SCENES, ...validScenes]);
          }
          if (Array.isArray(data.pinnedSceneIds)) {
            setPinnedSceneIds(sanitizeStringArray(data.pinnedSceneIds, 100));
          }
          if (Array.isArray(data.schedules)) {
            const validSchedules = data.schedules
              .map((item) => sanitizeSchedule(item))
              .filter((x): x is ScheduleItem => x !== null)
              .slice(0, 100);
            setSchedules(validSchedules);
          }
          if (Array.isArray(data.favoriteColors)) {
            const validColors = data.favoriteColors
              .map((c) => sanitizeRgb(c))
              .filter((x): x is RGB => x !== null)
              .slice(0, 48);
            setFavoriteColors(validColors);
          }
          if (Array.isArray(data.effectBookmarks)) {
            const validBookmarks = data.effectBookmarks
              .map(sanitizeBookmark)
              .filter((x): x is EffectBookmark => x !== null)
              .slice(0, 30);
            setEffectBookmarks(validBookmarks);
          }
          if (Array.isArray(data.customGradients)) {
            const validGradients = data.customGradients
              .map(sanitizeGradient)
              .filter((x): x is CustomGradientPreset => x !== null)
              .slice(0, 60);
            setCustomGradients([...DEFAULT_GRADIENT_PRESETS, ...validGradients]);
          }
          if (
            setSmoothTransitionMs &&
            typeof data.smoothTransitionMs === 'number' &&
            Number.isFinite(data.smoothTransitionMs)
          ) {
            setSmoothTransitionMs(Math.min(4000, Math.max(0, Math.round(data.smoothTransitionMs))));
          }
          if (setPlaylistSceneIds && Array.isArray(data.playlistSceneIds)) {
            setPlaylistSceneIds(sanitizeStringArray(data.playlistSceneIds, 100));
          }
          if (data.preferences && typeof data.preferences === 'object' && !Array.isArray(data.preferences)) {
            const prefs = data.preferences as Record<string, unknown>;
            if (setAutoOpenLast && typeof prefs.autoOpenLast === 'boolean') {
              setAutoOpenLast(prefs.autoOpenLast);
            }
            if (setCompactMode && typeof prefs.compactMode === 'boolean') {
              setCompactMode(prefs.compactMode);
            }
            if (setHapticsEnabled && typeof prefs.hapticsEnabled === 'boolean') {
              setHapticsEnabled(prefs.hapticsEnabled);
            }
            if (setKeepAliveActive && typeof prefs.keepAliveActive === 'boolean') {
              setKeepAliveActive(prefs.keepAliveActive);
            }
          }

          showNotice(
            t('Файл настроек загружен и сохранён', 'Settings file imported and saved'),
          );
        } catch {
          showNotice(t('Не удалось прочитать файл настроек', 'Failed to read settings file'));
        }
      };
      reader.readAsText(file);
    },
    [
      stripsRef,
      setStrips,
      setScenes,
      setPinnedSceneIds,
      setSchedules,
      setFavoriteColors,
      setEffectBookmarks,
      setCustomGradients,
      setSmoothTransitionMs,
      setPlaylistSceneIds,
      setAutoOpenLast,
      setCompactMode,
      setHapticsEnabled,
      setKeepAliveActive,
      dispatchToStrips,
      scheduleRestoreState,
      showNotice,
      t,
    ],
  );

  const handleExportPresets = useCallback(() => {
    const payload = buildPresetsPayload(scenes, pinnedSceneIds, effectBookmarks);
    downloadJsonFile(payload, `svetopult-presets-${new Date().toISOString().slice(0, 10)}.json`);
    showNotice(
      t('Пресеты и закладки скачаны (JSON)', 'Presets and bookmarks downloaded (JSON)'),
    );
  }, [scenes, pinnedSceneIds, effectBookmarks, showNotice, t]);

  const handleImportPresets = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed: unknown = JSON.parse(String(reader.result ?? '{}'));
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            showNotice(t('Неверный формат файла пресетов', 'Invalid presets file format'));
            return;
          }
          const data = parsed as Record<string, unknown>;

          if (Array.isArray(data.customScenes)) {
            const validScenes = data.customScenes
              .map(sanitizeScene)
              .filter((x): x is LedScene => x !== null)
              .slice(0, 100);
            setScenes((prev) => {
              const existingIds = new Set(prev.map((s) => s.id));
              const merged = [...prev];
              for (const sc of validScenes) {
                if (!existingIds.has(sc.id)) merged.push(sc);
              }
              return merged;
            });
          }
          if (Array.isArray(data.effectBookmarks)) {
            const validBookmarks = data.effectBookmarks
              .map(sanitizeBookmark)
              .filter((x): x is EffectBookmark => x !== null)
              .slice(0, 30);
            setEffectBookmarks((prev) => {
              const existingIds = new Set(prev.map((b) => b.id));
              const merged = [...validBookmarks.filter((b) => !existingIds.has(b.id)), ...prev];
              return merged.slice(0, 30);
            });
          }
          if (Array.isArray(data.pinnedSceneIds)) {
            const validPins = sanitizeStringArray(data.pinnedSceneIds, 100);
            setPinnedSceneIds((prev) => Array.from(new Set([...prev, ...validPins])));
          }
          showNotice(t('Пресеты и закладки импортированы', 'Presets and bookmarks imported'));
        } catch {
          showNotice(t('Не удалось прочитать файл пресетов', 'Failed to read presets file'));
        }
      };
      reader.readAsText(file);
    },
    [setScenes, setEffectBookmarks, setPinnedSceneIds, showNotice, t],
  );

  const handleImportQrPayload = useCallback(
    (rawPayload: QrSyncPayload) => {
      const payload = sanitizeQrPayload(rawPayload);
      if (!payload) {
        showNotice(t('Некорректный формат QR-настроек', 'Invalid QR settings format'));
        return;
      }

      if (payload.s && payload.s.length > 0) {
        setScenes((prev) => {
          const ids = new Set(prev.map((x) => x.id));
          return [...prev, ...payload.s!.filter((x) => !x.isPreset && !ids.has(x.id))];
        });
      }
      if (payload.p && payload.p.length > 0) {
        setPinnedSceneIds((prev) => Array.from(new Set([...prev, ...payload.p!])));
      }
      if (payload.b && payload.b.length > 0) {
        setEffectBookmarks((prev) => {
          const ids = new Set(prev.map((x) => x.id));
          return [...payload.b!.filter((x) => !ids.has(x.id)), ...prev].slice(0, 30);
        });
      }
      if (payload.g && payload.g.length > 0) {
        setCustomGradients((prev) => {
          const ids = new Set(prev.map((x) => x.id));
          return [...prev, ...payload.g!.filter((x) => !x.isPreset && !ids.has(x.id))];
        });
      }
      if (payload.sc && payload.sc.length > 0) {
        setSchedules((prev) => {
          const ids = new Set(prev.map((x) => x.id));
          return [...prev, ...payload.sc!.filter((x) => !ids.has(x.id))];
        });
      }
      showNotice(t('Настройки перенесены через QR', 'Settings transferred via QR'));
    },
    [setScenes, setPinnedSceneIds, setEffectBookmarks, setCustomGradients, setSchedules, showNotice, t],
  );

  return {
    handleExportBackup,
    handleImportBackup,
    handleExportPresets,
    handleImportPresets,
    handleImportQrPayload,
  };
}
