import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bluetooth, BluetoothSearching, Clock, Cpu, Layers, Link2, Sparkles } from 'lucide-react';
import type {
  AppTab,
  CustomGradientPreset,
  EffectBookmark,
  EffectId,
  EncodedPacket,
  IdealBrightnessMode,
  IdealMultMode,
  LedScene,
  LedStrip,
  PacketLogEntry,
  ProtocolId,
  RGB,
  RainbowDirection,
  RgbOrder,
  ScenePlaylistState,
  ScheduleItem,
  SleepTimerState,
  SunriseState,
  WhiteBalance,
} from './types';
import {
  DEFAULT_SCENES,
  PROTOCOL_SPECS,
  RAINBOW_PALETTE_BYTES,
  bytesToHex,
  encodeBrightness,
  encodeColor,
  encodeEffect,
  encodeHardwareSchedule,
  encodeIdealLightCommand,
  encodeIdealMultEffect,
  encodeIdealMultHeader,
  encodePower,
  encodeSpeed,
  encodeSyncClock,
  supportsHardwareClock,
  supportsHardwareSchedule,
} from './protocols/encoders';
import {
  connectBleStrip,
  disconnectAllBleStrips,
  disconnectBleStrip,
  formatBluetoothError,
  sendIdealRainbowPalette,
  writeBytesToStrip,
} from './protocols/webBluetooth';
import {
  applyWhiteBalance,
  hexToRgb,
  hsvToRgb,
  lerpRgb,
  rgbToHex,
  rgbToHsv,
  sanitizeWhiteBalance,
} from './utils/color';
import {
  DEMO_STRIPS_TEMPLATE,
  formatHexByte,
  loadAutoOpenLast,
  loadCompactMode,
  loadHapticsEnabled,
  loadInitialBookmarks,
  loadInitialFavorites,
  loadInitialGradients,
  loadInitialScenes,
  loadInitialSchedules,
  loadInitialStrips,
  loadKeepAliveActive,
  loadLastStripId,
  loadPinnedSceneIds,
  loadPlaylistSceneIds,
  loadSmoothTransitionMs,
  sanitizeStrip,
  saveAutoOpenLast,
  saveBookmarksToStorage,
  saveCompactMode,
  saveCustomGradientsToStorage,
  saveCustomScenesToStorage,
  saveFavoritesToStorage,
  saveHapticsEnabled,
  saveKeepAliveActive,
  saveLastStripId,
  savePinnedSceneIds,
  savePlaylistSceneIds,
  saveSchedulesToStorage,
  saveSmoothTransitionMs,
  saveStripsToStorage,
} from './utils/storage';
import { triggerHaptic } from './utils/haptics';
import { useWakeLock } from './hooks/useWakeLock';
import {
  IDEAL_MULT_LABELS,
  MAGIC_CLASSIC_LABELS,
  PRESET_SCENE_TEXT,
  localizeDefaultText,
  useLanguage,
} from './i18n';
import { ControlView, type LiveTranslationItem } from './components/ControlView';
import { DevicesHome } from './components/DevicesHome';
import { DeviceSettingsModal, type IdealTestVariant } from './components/DeviceSettingsModal';
import type { QrSyncPayload } from './components/QrSyncModal';
import { SchedulesView } from './components/SchedulesView';
import { ScenesView } from './components/ScenesView';
import { PWAInstallButton } from './components/PWAInstallButton';

const QrSyncModal = lazy(() =>
  import('./components/QrSyncModal').then((m) => ({ default: m.QrSyncModal })),
);
const ProtocolsView = lazy(() =>
  import('./components/ProtocolsView').then((m) => ({ default: m.ProtocolsView })),
);

function formatTime(locale: string): string {
  return new Date().toLocaleTimeString(locale, { hour12: false });
}

export default function App() {
  const { lang, toggleLang, t } = useLanguage();
  const [initialSetup] = useState(() => {
    const loadedStrips = loadInitialStrips();
    const shouldAutoOpen = loadAutoOpenLast();
    const lastId = loadLastStripId();
    if (shouldAutoOpen && loadedStrips.length > 0) {
      const targetId = loadedStrips.some((s) => s.id === lastId) ? lastId! : loadedStrips[0].id;
      return {
        tab: 'control' as AppTab,
        autoOpen: shouldAutoOpen,
        strips: loadedStrips.map((s) => ({ ...s, selected: s.id === targetId })),
      };
    }
    return {
      tab: 'devices' as AppTab,
      autoOpen: shouldAutoOpen,
      strips: loadedStrips,
    };
  });

  const [activeTab, setActiveTab] = useState<AppTab>(initialSetup.tab);
  const [strips, setStrips] = useState<LedStrip[]>(initialSetup.strips);
  const [autoOpenLast, setAutoOpenLast] = useState<boolean>(initialSetup.autoOpen);
  const [compactMode, setCompactMode] = useState<boolean>(loadCompactMode);
  const [hapticsEnabled, setHapticsEnabled] = useState<boolean>(loadHapticsEnabled);
  const [keepAliveActive, setKeepAliveActive] = useState<boolean>(loadKeepAliveActive);
  const [scenes, setScenes] = useState<LedScene[]>(loadInitialScenes);
  const [pinnedSceneIds, setPinnedSceneIds] = useState<string[]>(loadPinnedSceneIds);
  const [schedules, setSchedules] = useState<ScheduleItem[]>(loadInitialSchedules);
  const [favoriteColors, setFavoriteColors] = useState<RGB[]>(loadInitialFavorites);
  const [effectBookmarks, setEffectBookmarks] = useState<EffectBookmark[]>(loadInitialBookmarks);
  const [customGradients, setCustomGradients] = useState<CustomGradientPreset[]>(loadInitialGradients);
  const [activeGradientId, setActiveGradientId] = useState<string | null>(null);
  const [smoothTransitionMs, setSmoothTransitionMs] = useState<number>(loadSmoothTransitionMs);
  const [playlistSceneIds, setPlaylistSceneIds] = useState<string[]>(loadPlaylistSceneIds);
  const [playlist, setPlaylist] = useState<ScenePlaylistState | null>(null);
  const [playlistRemainingSec, setPlaylistRemainingSec] = useState(0);
  const [qrSyncOpen, setQrSyncOpen] = useState(false);
  const [sleepTimer, setSleepTimer] = useState<SleepTimerState | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [sunrise, setSunrise] = useState<SunriseState | null>(null);
  const [sunriseRemainingSeconds, setSunriseRemainingSeconds] = useState(0);
  const [logs, setLogs] = useState<PacketLogEntry[]>([]);
  const [settingsStripId, setSettingsStripId] = useState<string | null>(null);
  const [reconnectingId, setReconnectingId] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [hexDraft, setHexDraft] = useState('#FF8430');
  const [notice, setNotice] = useState<string | null>(null);

  const throttleTimerRef = useRef<number | null>(null);
  const fadeTimerRef = useRef<number | null>(null);
  const restoreBrightnessTimerRef = useRef<number | null>(null);
  const restoreLightTimerRef = useRef<number | null>(null);
  const sceneSpeedTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const isScanningRef = useRef(false);
  const bgDisconnectTimerRef = useRef<number | null>(null);
  const stripsRef = useRef<LedStrip[]>(strips);
  stripsRef.current = strips;
  const scenesRef = useRef<LedScene[]>(scenes);
  scenesRef.current = scenes;
  const hapticsEnabledRef = useRef<boolean>(hapticsEnabled);
  hapticsEnabledRef.current = hapticsEnabled;
  const keepAliveActiveRef = useRef<boolean>(keepAliveActive);
  keepAliveActiveRef.current = keepAliveActive;
  const langRef = useRef(lang);
  langRef.current = lang;

  const tapHaptic = useCallback((ms = 10) => {
    if (hapticsEnabledRef.current) triggerHaptic(ms);
  }, []);

  const showNotice = useCallback((text: string) => {
    setNotice(text);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 3200);
  }, []);

  const hasSpectrumActive = useMemo(
    () => strips.some((s) => s.power && s.effect === 'spectrum-flow'),
    [strips],
  );

  const hasActiveBackgroundMode = Boolean(
    sleepTimer?.active ||
      sunrise?.active ||
      playlist?.active ||
      activeGradientId ||
      hasSpectrumActive,
  );
  const hasActiveBackgroundModeRef = useRef<boolean>(hasActiveBackgroundMode);
  hasActiveBackgroundModeRef.current = hasActiveBackgroundMode;

  useWakeLock(hasActiveBackgroundMode);

  useEffect(() => {
    if (!hasSpectrumActive) {
      saveStripsToStorage(strips);
      return;
    }
    const id = window.setTimeout(() => saveStripsToStorage(strips), 500);
    return () => window.clearTimeout(id);
  }, [strips, hasSpectrumActive]);

  useEffect(() => {
    saveCustomScenesToStorage(scenes);
  }, [scenes]);

  useEffect(() => {
    savePinnedSceneIds(pinnedSceneIds);
  }, [pinnedSceneIds]);

  useEffect(() => {
    saveAutoOpenLast(autoOpenLast);
  }, [autoOpenLast]);

  useEffect(() => {
    saveCompactMode(compactMode);
  }, [compactMode]);

  useEffect(() => {
    saveHapticsEnabled(hapticsEnabled);
  }, [hapticsEnabled]);

  useEffect(() => {
    saveKeepAliveActive(keepAliveActive);
  }, [keepAliveActive]);

  useEffect(() => {
    saveSchedulesToStorage(schedules);
  }, [schedules]);

  useEffect(() => {
    saveFavoritesToStorage(favoriteColors);
  }, [favoriteColors]);

  useEffect(() => {
    saveBookmarksToStorage(effectBookmarks);
  }, [effectBookmarks]);

  useEffect(() => {
    saveCustomGradientsToStorage(customGradients);
  }, [customGradients]);

  useEffect(() => {
    saveSmoothTransitionMs(smoothTransitionMs);
  }, [smoothTransitionMs]);

  useEffect(() => {
    savePlaylistSceneIds(playlistSceneIds);
  }, [playlistSceneIds]);

  const selectedStrips = useMemo(() => strips.filter((s) => s.selected), [strips]);
  const primaryStrip = selectedStrips[0] ?? strips[0] ?? null;
  const settingsStrip = useMemo(
    () => (settingsStripId ? strips.find((s) => s.id === settingsStripId) ?? null : null),
    [strips, settingsStripId],
  );

  const activeColor: RGB = primaryStrip?.color ?? { r: 255, g: 132, b: 48 };
  const activeBrightness = primaryStrip?.brightness ?? 78;
  const activeEffect: EffectId = primaryStrip?.effect ?? 'static';
  const activeSpeed = primaryStrip?.speed ?? 45;
  const activeRainbowDirection: RainbowDirection = primaryStrip?.rainbowDirection ?? 'ltr';
  const activeRainbowMultCode = Math.min(
    9,
    Math.max(0, Math.round(primaryStrip?.idealRainbowMultCode ?? 9)),
  );
  const activeIdealMultMode: IdealMultMode = primaryStrip?.idealMultMode ?? 'short';
  const activeMagicSubtype: 3 | 6 = primaryStrip?.magicModeSubtype === 6 ? 6 : 3;
  const activeMagicEffectCode = Math.min(
    255,
    Math.max(0, Math.round(primaryStrip?.magicEffectCode ?? 0x8a)),
  );
  const hasSelectedIdealT2 = selectedStrips.some((s) => s.protocol === 'ideal-t2');
  const hasSelectedMagic = selectedStrips.some(
    (s) => s.protocol === 'magic' || s.protocol === 'lotus',
  );
  const anySelectedOn = selectedStrips.some((s) => s.power);
  const allSelected = strips.length > 0 && selectedStrips.length === strips.length;
  const pinnedScenes = useMemo(
    () =>
      pinnedSceneIds
        .map((id) => scenes.find((sc) => sc.id === id))
        .filter((sc): sc is LedScene => Boolean(sc)),
    [pinnedSceneIds, scenes],
  );

  const quickReconnectTarget = useMemo(() => {
    const selectedOffline = selectedStrips.find((s) => s.connectionType === 'ble' && !s.connected);
    if (selectedOffline) return selectedOffline;
    return strips.find((s) => s.connectionType === 'ble' && !s.connected) ?? null;
  }, [selectedStrips, strips]);

  useEffect(() => {
    setHexDraft(rgbToHex(activeColor));
  }, [activeColor.r, activeColor.g, activeColor.b]);

  const appendLog = useCallback((entry: Omit<PacketLogEntry, 'id' | 'timestamp'>) => {
    const newEntry: PacketLogEntry = {
      ...entry,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: formatTime(langRef.current === 'en' ? 'en-GB' : 'ru-RU'),
    };
    setLogs((prev) => [newEntry, ...prev].slice(0, 60));
  }, []);

  const dispatchToStrips = useCallback(
    async (
      targets: LedStrip[],
      encoder: (strip: LedStrip) => EncodedPacket,
      options?: { silentLog?: boolean; coalesceKey?: string },
    ) => {
      const silent = Boolean(options?.silentLog);
      const isEn = langRef.current === 'en';
      await Promise.all(
        targets.map(async (strip) => {
          const packet = encoder(strip);
          const hex = bytesToHex(packet.bytes);
          const plaintextHex = packet.plaintextBytes ? bytesToHex(packet.plaintextBytes) : undefined;

          if (strip.connectionType === 'virtual') {
            if (!silent) {
              appendLog({
                stripId: strip.id,
                stripName: strip.name,
                protocol: strip.protocol,
                commandLabel: packet.commandLabel,
                hex,
                plaintextHex,
                encrypted: packet.encrypted,
                delivery: 'simulated',
              });
            }
            return;
          }

          if (!strip.connected) {
            if (!silent) {
              appendLog({
                stripId: strip.id,
                stripName: strip.name,
                protocol: strip.protocol,
                commandLabel: packet.commandLabel,
                hex,
                plaintextHex,
                encrypted: packet.encrypted,
                delivery: 'error',
                errorMessage: isEn ? 'Strip is not connected.' : 'Лента не подключена.',
              });
            }
            return;
          }

          try {
            const ok = await writeBytesToStrip(
              strip.id,
              packet.bytes,
              strip.protocol,
              options?.coalesceKey,
            );
            if (!silent) {
              appendLog({
                stripId: strip.id,
                stripName: strip.name,
                protocol: strip.protocol,
                commandLabel: packet.commandLabel,
                hex,
                plaintextHex,
                encrypted: packet.encrypted,
                delivery: ok ? 'sent' : 'error',
                errorMessage: ok
                  ? undefined
                  : isEn
                    ? 'No active GATT connection.'
                    : 'Нет активного GATT-соединения.',
              });
            }
          } catch (err) {
            if (!silent) {
              const msg =
                formatBluetoothError(err) || (isEn ? 'Bluetooth write error.' : 'Ошибка записи Bluetooth.');
              appendLog({
                stripId: strip.id,
                stripName: strip.name,
                protocol: strip.protocol,
                commandLabel: packet.commandLabel,
                hex,
                plaintextHex,
                encrypted: packet.encrypted,
                delivery: 'error',
                errorMessage: msg,
              });
            }
          }
        }),
      );
    },
    [appendLog],
  );

  const scheduleDispatch = useCallback(
    (targets: LedStrip[], encoder: (strip: LedStrip) => EncodedPacket) => {
      if (throttleTimerRef.current) window.clearTimeout(throttleTimerRef.current);
      throttleTimerRef.current = window.setTimeout(() => {
        void dispatchToStrips(targets, encoder, { coalesceKey: 'live' });
      }, 65);
    },
    [dispatchToStrips],
  );

  const cancelPendingDispatches = useCallback(() => {
    if (throttleTimerRef.current) {
      window.clearTimeout(throttleTimerRef.current);
      throttleTimerRef.current = null;
    }
    if (fadeTimerRef.current) {
      window.clearInterval(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
    if (restoreBrightnessTimerRef.current) {
      window.clearTimeout(restoreBrightnessTimerRef.current);
      restoreBrightnessTimerRef.current = null;
    }
    if (restoreLightTimerRef.current) {
      window.clearTimeout(restoreLightTimerRef.current);
      restoreLightTimerRef.current = null;
    }
    if (sceneSpeedTimerRef.current) {
      window.clearTimeout(sceneSpeedTimerRef.current);
      sceneSpeedTimerRef.current = null;
    }
  }, []);

  const scheduleRestoreState = useCallback(
    (targets: LedStrip[], overrideColor?: RGB, overrideBrightness?: number, skipColor = false) => {
      if (restoreBrightnessTimerRef.current) {
        window.clearTimeout(restoreBrightnessTimerRef.current);
      }
      if (restoreLightTimerRef.current) {
        window.clearTimeout(restoreLightTimerRef.current);
      }
      restoreBrightnessTimerRef.current = window.setTimeout(() => {
        if (!skipColor) {
          void dispatchToStrips(targets, (s) => {
            const brt = overrideBrightness ?? s.brightness;
            const col = applyWhiteBalance(overrideColor ?? s.color, s.whiteBalance);
            if (!overrideColor && s.effect !== 'static') {
              return encodeEffect(s.protocol, s.effect, col, brt, s.speed, s.idealBrightnessMode, {
                rainbowDirection: s.rainbowDirection,
                idealRainbowMultCode: s.idealRainbowMultCode,
                magicModeSubtype: s.magicModeSubtype,
                magicEffectCode: s.magicEffectCode,
                rgbOrder: s.rgbOrder,
              });
            }
            return encodeColor(s.protocol, col, brt, s.idealBrightnessMode, s.rgbOrder);
          });
        }
        const needSeparateBrightness = targets.filter(
          (s) =>
            s.protocol === 'ideal-t1' ||
            s.protocol === 'lotus' ||
            s.protocol === 'magic' ||
            (s.protocol === 'ideal-t2' && (s.idealBrightnessMode ?? 'light') === 'light'),
        );
        if (needSeparateBrightness.length > 0) {
          restoreLightTimerRef.current = window.setTimeout(() => {
            void dispatchToStrips(needSeparateBrightness, (s) =>
              encodeBrightness(
                s.protocol,
                overrideBrightness ?? s.brightness,
                overrideColor ?? s.color,
                s.idealBrightnessMode,
                s.rgbOrder,
              ),
            );
          }, skipColor ? 0 : 120);
        }
      }, skipColor ? 130 : 260);
    },
    [dispatchToStrips],
  );

  const restoreStripAfterConnect = useCallback(
    (strip: LedStrip) => {
      if (strip.autoRestoreOnConnect === false) return;
      const connectedStrip: LedStrip = { ...strip, connected: true };
      window.setTimeout(() => {
        if (!connectedStrip.power) {
          void dispatchToStrips([connectedStrip], (s) => encodePower(s.protocol, false));
          return;
        }
        void dispatchToStrips([connectedStrip], (s) => encodePower(s.protocol, true));
        scheduleRestoreState([connectedStrip]);
      }, 280);
    },
    [dispatchToStrips, scheduleRestoreState],
  );

  // Instant 1-click Bluetooth scan
  const handleScanBle = async () => {
    setScanError(null);
    isScanningRef.current = true;
    setIsScanning(true);
    try {
      const res = await connectBleStrip(
        { preferredProtocol: 'auto', filterMode: 'all' },
        (disconnectedId) => {
          setStrips((prev) =>
            prev.map((s) => (s.id === disconnectedId ? { ...s, connected: false } : s)),
          );
          showNotice(t('Bluetooth-лента отключена.', 'Bluetooth strip disconnected.'));
        },
      );

      const newStrip: LedStrip = {
        id: res.id,
        name: res.bleDeviceName,
        room: t('Комната', 'Room'),
        protocol: res.protocol,
        connectionType: 'ble',
        connected: true,
        selected: true,
        power: true,
        color: { r: 255, g: 132, b: 48 },
        brightness: 80,
        effect: 'static',
        speed: 45,
        rgbOrder: 'RGB',
        idealBrightnessMode: res.protocol === 'ideal-t2' ? 'light' : undefined,
        magicModeSubtype: 3,
        magicEffectCode: 0x8a,
        bleDeviceId: res.bleDeviceId,
        bleDeviceName: res.bleDeviceName,
        serviceUuid: res.serviceUuid,
        characteristicUuid: res.characteristicUuid,
      };

      setStrips((prev) => {
        const existing = prev.find(
          (s) => s.bleDeviceId === res.bleDeviceId || s.id === res.id,
        );
        const others = prev
          .filter((s) => s.id !== existing?.id && s.id !== res.id)
          .map((s) => ({ ...s, selected: false }));
        if (existing) {
          return [
            {
              ...existing,
              connected: true,
              selected: true,
              bleDeviceId: res.bleDeviceId,
              bleDeviceName: res.bleDeviceName,
              serviceUuid: res.serviceUuid,
              characteristicUuid: res.characteristicUuid,
            },
            ...others,
          ];
        }
        return [newStrip, ...others];
      });

      saveLastStripId(res.id);
      setActiveTab('control');
      const clockPkt = supportsHardwareClock(res.protocol)
        ? encodeSyncClock(res.protocol, new Date())
        : null;
      if (clockPkt) {
        void writeBytesToStrip(res.id, clockPkt.bytes, res.protocol)
          .then((ok) => {
            appendLog({
              stripId: res.id,
              stripName: newStrip.name,
              protocol: res.protocol,
              commandLabel: clockPkt.commandLabel,
              hex: bytesToHex(clockPkt.bytes),
              plaintextHex: clockPkt.plaintextBytes ? bytesToHex(clockPkt.plaintextBytes) : undefined,
              encrypted: clockPkt.encrypted,
              delivery: ok ? 'sent' : 'error',
              errorMessage: ok
                ? undefined
                : t('Нет активного GATT-соединения.', 'No active GATT connection.'),
            });
          })
          .catch((err) => {
            appendLog({
              stripId: res.id,
              stripName: newStrip.name,
              protocol: res.protocol,
              commandLabel: clockPkt.commandLabel,
              hex: bytesToHex(clockPkt.bytes),
              plaintextHex: clockPkt.plaintextBytes ? bytesToHex(clockPkt.plaintextBytes) : undefined,
              encrypted: clockPkt.encrypted,
              delivery: 'error',
              errorMessage:
                formatBluetoothError(err) ||
                t('Не удалось синхронизировать часы.', 'Failed to sync hardware clock.'),
            });
          });
      }
      const existingMatch = stripsRef.current.find(
        (s) => s.bleDeviceId === res.bleDeviceId || s.id === res.id,
      );
      if (existingMatch && existingMatch.autoRestoreOnConnect !== false) {
        restoreStripAfterConnect({
          ...existingMatch,
          connected: true,
          bleDeviceId: res.bleDeviceId,
          bleDeviceName: res.bleDeviceName,
          serviceUuid: res.serviceUuid,
          characteristicUuid: res.characteristicUuid,
        });
      }
      showNotice(
        clockPkt
          ? t(
              `Подключено: ${newStrip.name} (${PROTOCOL_SPECS[res.protocol].shortName}) — время синхронизировано`,
              `Connected: ${newStrip.name} (${PROTOCOL_SPECS[res.protocol].shortName}) — clock synced`,
            )
          : t(
              `Подключено: ${newStrip.name} (${PROTOCOL_SPECS[res.protocol].shortName})`,
              `Connected: ${newStrip.name} (${PROTOCOL_SPECS[res.protocol].shortName})`,
            ),
      );
    } catch (err) {
      const msg = formatBluetoothError(err);
      if (msg) setScanError(msg);
    } finally {
      isScanningRef.current = false;
      setIsScanning(false);
    }
  };

  const handleLoadDemo = () => {
    setStrips(
      DEMO_STRIPS_TEMPLATE.map((s) => ({
        ...s,
        name: localizeDefaultText(s.name, langRef.current),
        room: localizeDefaultText(s.room, langRef.current),
      })),
    );
    setScanError(null);
    showNotice(
      t('Добавлены 3 демо-ленты для проверки интерфейса', 'Added 3 demo strips to preview the interface'),
    );
  };

  const handleClearDemo = () => {
    setStrips((prev) => prev.filter((s) => s.connectionType !== 'virtual'));
    setActiveTab('devices');
    showNotice(t('Демо-ленты удалены', 'Demo strips removed'));
  };

  const handleOpenStrip = (id: string) => {
    saveLastStripId(id);
    setStrips((prev) => prev.map((s) => ({ ...s, selected: s.id === id })));
    setActiveTab('control');
  };

  const handleOpenGroup = () => {
    setStrips((prev) => prev.map((s) => ({ ...s, selected: true })));
    setActiveTab('control');
  };

  const handleToggleSelectStrip = (id: string) => {
    setStrips((prev) => prev.map((s) => (s.id === id ? { ...s, selected: !s.selected } : s)));
  };

  const handleToggleSelectAll = () => {
    setStrips((prev) => prev.map((s) => ({ ...s, selected: !allSelected })));
  };

  const handleToggleSinglePower = (id: string) => {
    const target = strips.find((s) => s.id === id);
    if (!target) return;
    tapHaptic(10);
    const nextPower = !target.power;
    setStrips((prev) => prev.map((s) => (s.id === id ? { ...s, power: nextPower } : s)));
    void dispatchToStrips([{ ...target, power: nextPower }], () =>
      encodePower(target.protocol, nextPower),
    );
    if (nextPower) {
      scheduleRestoreState([{ ...target, power: true }]);
    }
  };

  const handleToggleRoomPower = (room: string, nextPower: boolean) => {
    const targets = stripsRef.current.filter((s) => s.room.trim() === room);
    if (targets.length === 0) return;
    tapHaptic(12);
    setStrips((prev) =>
      prev.map((s) => (s.room.trim() === room ? { ...s, power: nextPower } : s)),
    );
    void dispatchToStrips(targets, (s) => encodePower(s.protocol, nextPower));
    if (nextPower) {
      scheduleRestoreState(targets.map((s) => ({ ...s, power: true })));
    }
    const roomLabel = localizeDefaultText(room, langRef.current);
    showNotice(
      nextPower
        ? t(`Комната «${roomLabel}»: включено`, `Room "${roomLabel}": turned on`)
        : t(`Комната «${roomLabel}»: выключено`, `Room "${roomLabel}": turned off`),
    );
  };

  const handleRoomBrightnessChange = (room: string, brightness: number) => {
    const targets = stripsRef.current.filter((s) => s.room.trim() === room);
    if (targets.length === 0) return;
    setStrips((prev) =>
      prev.map((s) => (s.room.trim() === room ? { ...s, brightness, power: true } : s)),
    );
    scheduleDispatch(targets, (s) =>
      encodeBrightness(s.protocol, brightness, s.color, s.idealBrightnessMode, s.rgbOrder),
    );
  };

  const handleMasterPower = (nextPower: boolean) => {
    const targets = stripsRef.current.filter((s) => s.selected);
    if (targets.length === 0) return;
    tapHaptic(12);
    setStrips((prev) => prev.map((s) => (s.selected ? { ...s, power: nextPower } : s)));
    void dispatchToStrips(targets, (s) => encodePower(s.protocol, nextPower));
    if (nextPower) {
      scheduleRestoreState(targets.map((t) => ({ ...t, power: true })));
    }
  };

  const handleTurnOffAll = () => {
    const poweredOn = stripsRef.current.filter((s) => s.power);
    if (poweredOn.length === 0) return;
    tapHaptic(16);
    setStrips((prev) => prev.map((s) => (s.power ? { ...s, power: false } : s)));
    void dispatchToStrips(poweredOn, (s) => encodePower(s.protocol, false));
    showNotice(
      t(
        `Выключены все ленты (${poweredOn.length})`,
        `Turned off all strips (${poweredOn.length})`,
      ),
    );
  };

  const handleToggleAutoOpenLast = (enabled: boolean) => {
    setAutoOpenLast(enabled);
    if (enabled && primaryStrip) {
      saveLastStripId(primaryStrip.id);
    }
    showNotice(
      enabled
        ? t(
            'Последняя активная лента будет открываться при запуске',
            'Last active strip will open automatically on launch',
          )
        : t('Автооткрытие последней ленты выключено', 'Auto-open last strip disabled'),
    );
  };

  const handleColorChange = (rgb: RGB) => {
    const targets = stripsRef.current.filter((s) => s.selected);
    if (targets.length === 0) return;
    if (fadeTimerRef.current) {
      window.clearInterval(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
    setActiveGradientId(null);
    setStrips((prev) =>
      prev.map((s) => (s.selected ? { ...s, color: rgb, power: true, effect: 'static' } : s)),
    );
    scheduleDispatch(targets, (s) =>
      encodeColor(
        s.protocol,
        applyWhiteBalance(rgb, s.whiteBalance),
        s.brightness,
        s.idealBrightnessMode,
        s.rgbOrder,
      ),
    );
    const needLightFollowup = targets.filter(
      (s) =>
        s.protocol === 'ideal-t1' ||
        (s.protocol === 'ideal-t2' && (s.idealBrightnessMode ?? 'light') === 'light'),
    );
    if (needLightFollowup.length > 0) {
      scheduleRestoreState(needLightFollowup, rgb, undefined, true);
    }
  };

  const handleHexCommit = (value: string) => {
    setHexDraft(value);
    const parsed = hexToRgb(value);
    if (parsed) handleColorChange(parsed);
  };

  const handleBrightnessChange = (brightness: number) => {
    const targets = stripsRef.current.filter((s) => s.selected);
    if (targets.length === 0) return;
    setStrips((prev) => prev.map((s) => (s.selected ? { ...s, brightness, power: true } : s)));
    scheduleDispatch(targets, (s) =>
      encodeBrightness(s.protocol, brightness, s.color, s.idealBrightnessMode, s.rgbOrder),
    );
  };

  const dispatchRainbowWave = useCallback(
    async (
      targets: LedStrip[],
      overrides?: {
        direction?: RainbowDirection;
        multCode?: number;
        multMode?: IdealMultMode;
        magicModeSubtype?: 3 | 6;
        magicEffectCode?: number;
      },
    ) => {
      const paletteTargets = targets.filter(
        (s) =>
          s.protocol === 'ideal-t2' &&
          s.connectionType === 'ble' &&
          s.connected &&
          (overrides?.multMode ?? s.idealMultMode ?? 'short') === 'palette',
      );
      const standardTargets = targets.filter((s) => !paletteTargets.some((p) => p.id === s.id));

      if (standardTargets.length > 0) {
        void dispatchToStrips(standardTargets, (s) =>
          encodeEffect(s.protocol, 'rainbow-wave', s.color, s.brightness, s.speed, s.idealBrightnessMode, {
            rainbowDirection: overrides?.direction ?? s.rainbowDirection,
            idealRainbowMultCode: overrides?.multCode ?? s.idealRainbowMultCode,
            magicModeSubtype: overrides?.magicModeSubtype ?? s.magicModeSubtype,
            magicEffectCode: overrides?.magicEffectCode ?? s.magicEffectCode,
            rgbOrder: s.rgbOrder,
          }),
        );
      }

      if (paletteTargets.length > 0) {
        await Promise.all(
          paletteTargets.map(async (s) => {
            const slot = overrides?.multCode ?? s.idealRainbowMultCode ?? 9;
            const dir = overrides?.direction ?? s.rainbowDirection ?? 'ltr';
            const headerPkt = encodeIdealMultHeader(slot, s.speed, dir, s.brightness, 6);
            const res = await sendIdealRainbowPalette(
              s.id,
              headerPkt.bytes,
              RAINBOW_PALETTE_BYTES,
            );
            const isEn = langRef.current === 'en';
            const ackLabel = res.replyText
              ? `${isEn ? 'reply' : 'ответ'}: ${res.replyText}`
              : res.gotAck
                ? `${isEn ? 'HEX reply' : 'ответ HEX'}: ${res.replyHex ?? (isEn ? 'received' : 'получен')}`
                : res.hasNotifyChar
                  ? isEn
                    ? 'no 9601 reply'
                    : 'без ответа 9601'
                  : isEn
                    ? 'no 9601 channel'
                    : 'нет канала 9601';
            appendLog({
              stripId: s.id,
              stripName: s.name,
              protocol: s.protocol,
              commandLabel: res.usedDataChar
                ? `${headerPkt.commandLabel} + RGB18 (${ackLabel})`
                : `${headerPkt.commandLabel} (${isEn ? 'no 960a channel' : 'нет канала 960a'}, ${ackLabel})`,
              hex: bytesToHex(headerPkt.bytes),
              plaintextHex: headerPkt.plaintextBytes ? bytesToHex(headerPkt.plaintextBytes) : undefined,
              encrypted: true,
              delivery: res.ok ? 'sent' : 'error',
              errorMessage: res.errorMessage,
            });
            if (res.ok && !res.usedDataChar) {
              showNotice(
                isEn
                  ? `No 960a channel (${ackLabel}) — switch to "07 MULT"`
                  : `Нет канала 960a (${ackLabel}) — переключите на «07 MULT»`,
              );
            } else if (res.ok) {
              showNotice(
                isEn
                  ? `Sent 6-color palette (${ackLabel})`
                  : `Отправлена палитра 6 цветов (${ackLabel})`,
              );
            }
          }),
        );
      }

      const needLightFollowup = targets.filter(
        (s) =>
          s.protocol === 'ideal-t1' ||
          (s.protocol === 'ideal-t2' && (s.idealBrightnessMode ?? 'light') === 'light'),
      );
      if (needLightFollowup.length > 0) {
        scheduleRestoreState(needLightFollowup, undefined, undefined, true);
      }
    },
    [appendLog, dispatchToStrips, scheduleRestoreState, showNotice],
  );

  const handleEffectChange = (effect: EffectId) => {
    const targets = stripsRef.current.filter((s) => s.selected);
    if (targets.length === 0) return;
    setActiveGradientId(null);
    setStrips((prev) => prev.map((s) => (s.selected ? { ...s, effect, power: true } : s)));
    if (effect === 'rainbow-wave') {
      void dispatchRainbowWave(targets);
      return;
    }
    void dispatchToStrips(targets, (s) =>
      encodeEffect(s.protocol, effect, s.color, s.brightness, s.speed, s.idealBrightnessMode, {
        rainbowDirection: s.rainbowDirection,
        idealRainbowMultCode: s.idealRainbowMultCode,
        magicModeSubtype: s.magicModeSubtype,
        magicEffectCode: s.magicEffectCode,
        rgbOrder: s.rgbOrder,
      }),
    );
    const needLightFollowup = targets.filter(
      (s) =>
        s.protocol === 'ideal-t1' ||
        (s.protocol === 'ideal-t2' && (s.idealBrightnessMode ?? 'light') === 'light'),
    );
    if (needLightFollowup.length > 0) {
      scheduleRestoreState(needLightFollowup, undefined, undefined, true);
    }
  };

  const handleSpeedChange = (speed: number) => {
    const targets = stripsRef.current.filter((s) => s.selected);
    if (targets.length === 0) return;
    setStrips((prev) => prev.map((s) => (s.selected ? { ...s, speed } : s)));
    const hwSpeedTargets = targets.filter(
      (s) =>
        s.effect !== 'spectrum-flow' &&
        !(s.protocol === 'ideal-t2' && s.effect === 'rainbow-wave' && s.idealMultMode === 'palette'),
    );
    if (hwSpeedTargets.length > 0) {
      scheduleDispatch(hwSpeedTargets, (s) =>
        encodeSpeed(s.protocol, speed, s.effect, {
          rainbowDirection: s.rainbowDirection,
          idealRainbowMultCode: s.idealRainbowMultCode,
        }),
      );
    }
  };

  const handleRainbowDirectionChange = (direction: RainbowDirection) => {
    const targets = stripsRef.current.filter((s) => s.selected);
    if (targets.length === 0) return;

    const magicIcTargets = targets.filter(
      (s) => (s.protocol === 'magic' || s.protocol === 'lotus') && s.magicModeSubtype === 6,
    );
    let nextMagicCode: number | undefined;
    if (magicIcTargets.length > 0) {
      const cur = magicIcTargets[0].magicEffectCode ?? 0x01;
      const step = direction === 'ltr' ? 1 : -1;
      nextMagicCode = Math.min(0xd4, Math.max(0, cur + step));
    }

    setStrips((prev) =>
      prev.map((s) => {
        if (!s.selected) return s;
        const isMagicIc =
          (s.protocol === 'magic' || s.protocol === 'lotus') && s.magicModeSubtype === 6;
        return {
          ...s,
          rainbowDirection: direction,
          magicEffectCode:
            isMagicIc && typeof nextMagicCode === 'number' ? nextMagicCode : s.magicEffectCode,
          effect: 'rainbow-wave',
          power: true,
        };
      }),
    );
    void dispatchRainbowWave(targets, {
      direction,
      ...(typeof nextMagicCode === 'number' ? { magicEffectCode: nextMagicCode } : {}),
    });
    if (typeof nextMagicCode === 'number') {
      showNotice(
        direction === 'ltr'
          ? t(
              `Волна радуги → (адресный код ${formatHexByte(nextMagicCode)})`,
              `Rainbow Wave → (IC code ${formatHexByte(nextMagicCode)})`,
            )
          : t(
              `← Волна радуги (адресный код ${formatHexByte(nextMagicCode)})`,
              `← Rainbow Wave (IC code ${formatHexByte(nextMagicCode)})`,
            ),
      );
    } else {
      showNotice(
        direction === 'ltr'
          ? t('Волна радуги: слева направо →', 'Rainbow Wave: left to right →')
          : t('Волна радуги: справа налево ←', 'Rainbow Wave: right to left ←'),
      );
    }
  };

  const handleRainbowMultCodeChange = (code: number) => {
    const safeCode = Math.min(9, Math.max(0, Math.round(code)));
    const targets = stripsRef.current.filter((s) => s.selected);
    if (targets.length === 0) return;
    setStrips((prev) =>
      prev.map((s) =>
        s.selected ? { ...s, idealRainbowMultCode: safeCode, effect: 'rainbow-wave', power: true } : s,
      ),
    );
    void dispatchRainbowWave(targets, { multCode: safeCode });
    const loc = IDEAL_MULT_LABELS[safeCode];
    const label = loc ? (lang === 'en' ? loc.en : loc.ru) : `#${safeCode}`;
    showNotice(t(`Волна радуги: #${safeCode} ${label}`, `Rainbow Wave: #${safeCode} ${label}`));
  };

  const handleRainbowFormatChange = (multMode: IdealMultMode) => {
    const targets = stripsRef.current.filter((s) => s.selected);
    if (targets.length === 0) return;
    setStrips((prev) =>
      prev.map((s) =>
        s.selected ? { ...s, idealMultMode: multMode, effect: 'rainbow-wave', power: true } : s,
      ),
    );
    void dispatchRainbowWave(targets, { multMode });
    showNotice(
      multMode === 'palette'
        ? t('Волна радуги: 10 MULT + палитра', 'Rainbow Wave: 10 MULT + palette')
        : t('Волна радуги: стандартная команда 07 MULT', 'Rainbow Wave: standard 07 MULT frame'),
    );
  };

  const handleMagicSubtypeChange = (subType: 3 | 6) => {
    const targets = stripsRef.current.filter((s) => s.selected);
    if (targets.length === 0) return;
    const magicTargets = targets.filter((s) => s.protocol === 'magic' || s.protocol === 'lotus');
    const curCode = magicTargets[0]?.magicEffectCode ?? 0x8a;
    const nextCode =
      subType === 6
        ? curCode > 0xd4 || (curCode >= 0x87 && curCode <= 0x96)
          ? 0x01
          : curCode
        : curCode < 0x80
          ? 0x8a
          : curCode;
    setStrips((prev) =>
      prev.map((s) =>
        s.selected && (s.protocol === 'magic' || s.protocol === 'lotus')
          ? {
              ...s,
              magicModeSubtype: subType,
              magicEffectCode: nextCode,
              effect: 'rainbow-wave',
              power: true,
            }
          : s,
      ),
    );
    void dispatchRainbowWave(targets, { magicModeSubtype: subType, magicEffectCode: nextCode });
    showNotice(
      subType === 6
        ? t(
            `Magic Lantern: адресные эффекты 0x06 (код ${formatHexByte(nextCode)})`,
            `Magic Lantern: IC effects 0x06 (code ${formatHexByte(nextCode)})`,
          )
        : t(
            `Magic Lantern: классика 0x03 (код ${formatHexByte(nextCode)})`,
            `Magic Lantern: classic 0x03 (code ${formatHexByte(nextCode)})`,
          ),
    );
  };

  const handleMagicEffectCodeChange = (code: number) => {
    const safeCode = Math.min(255, Math.max(0, Math.round(code)));
    const targets = stripsRef.current.filter((s) => s.selected);
    if (targets.length === 0) return;
    setStrips((prev) =>
      prev.map((s) =>
        s.selected && (s.protocol === 'magic' || s.protocol === 'lotus')
          ? { ...s, magicEffectCode: safeCode, effect: 'rainbow-wave', power: true }
          : s,
      ),
    );
    void dispatchRainbowWave(targets, { magicEffectCode: safeCode });
    const hexLabel = formatHexByte(safeCode);
    const loc = MAGIC_CLASSIC_LABELS[safeCode];
    const presetLabel = loc ? (lang === 'en' ? loc.en : loc.ru) : undefined;
    showNotice(
      presetLabel
        ? t(`Режим ${hexLabel} (${presetLabel})`, `Mode ${hexLabel} (${presetLabel})`)
        : t(`Magic Lantern: код ${hexLabel}`, `Magic Lantern: code ${hexLabel}`),
    );
  };

  // --- Named effect code bookmarks ---
  const handleSaveBookmark = (name: string) => {
    if (!primaryStrip) return;
    const bm: EffectBookmark = {
      id: `bm-${Date.now()}`,
      name,
      protocol: primaryStrip.protocol,
      direction: activeRainbowDirection,
      speed: activeSpeed,
      ...(primaryStrip.protocol === 'ideal-t2'
        ? { idealMultCode: activeRainbowMultCode, idealMultMode: activeIdealMultMode }
        : { magicModeSubtype: activeMagicSubtype, magicEffectCode: activeMagicEffectCode }),
    };
    setEffectBookmarks((prev) => [bm, ...prev].slice(0, 20));
    showNotice(t(`Закладка «${name}» сохранена`, `Bookmark "${name}" saved`));
  };

  const handleRenameBookmark = (id: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setEffectBookmarks((prev) => prev.map((b) => (b.id === id ? { ...b, name: trimmed } : b)));
    showNotice(t(`Закладка переименована: «${trimmed}»`, `Bookmark renamed to "${trimmed}"`));
  };

  const handleApplyBookmark = (bm: EffectBookmark) => {
    const targets = stripsRef.current.filter((s) => s.selected);
    if (targets.length === 0) return;
    setStrips((prev) =>
      prev.map((s) => {
        if (!s.selected) return s;
        return {
          ...s,
          power: true,
          effect: 'rainbow-wave',
          rainbowDirection: bm.direction,
          speed: bm.speed ?? s.speed,
          idealRainbowMultCode:
            typeof bm.idealMultCode === 'number' ? bm.idealMultCode : s.idealRainbowMultCode,
          idealMultMode: bm.idealMultMode ?? s.idealMultMode,
          magicModeSubtype: bm.magicModeSubtype ?? s.magicModeSubtype,
          magicEffectCode:
            typeof bm.magicEffectCode === 'number' ? bm.magicEffectCode : s.magicEffectCode,
        };
      }),
    );
    void dispatchRainbowWave(targets, {
      direction: bm.direction,
      multCode: bm.idealMultCode,
      multMode: bm.idealMultMode,
      magicModeSubtype: bm.magicModeSubtype,
      magicEffectCode: bm.magicEffectCode,
    });
    showNotice(t(`Применена закладка «${bm.name}»`, `Applied bookmark "${bm.name}"`));
  };

  const handleDeleteBookmark = (id: string) => {
    setEffectBookmarks((prev) => prev.filter((b) => b.id !== id));
  };

  // --- Smooth software-driven full-spectrum color transition ---
  const spectrumHueRef = useRef<Map<string, number>>(new Map());
  const spectrumLastRgbRef = useRef<Map<string, RGB>>(new Map());

  useEffect(() => {
    if (!hasSpectrumActive) {
      spectrumHueRef.current.clear();
      spectrumLastRgbRef.current.clear();
      return;
    }

    const TICK_MS = 180;
    const intervalId = window.setInterval(() => {
      if (document.hidden) return;
      const current = stripsRef.current;
      const activeIds = new Set<string>();
      const updates = new Map<string, RGB>();
      const toSend: Array<{ strip: LedStrip; rgb: RGB }> = [];

      for (const s of current) {
        if (!s.power || s.effect !== 'spectrum-flow') continue;
        activeIds.add(s.id);

        let hue = spectrumHueRef.current.get(s.id);
        if (hue === undefined) hue = rgbToHsv(s.color).h;
        const degPerSec = 4 + (s.speed / 100) * 68;
        const nextHue = (hue + degPerSec * (TICK_MS / 1000)) % 360;
        spectrumHueRef.current.set(s.id, nextHue);

        const nextRgb = hsvToRgb({ h: nextHue, s: 1, v: 1 });
        const prevRgb = spectrumLastRgbRef.current.get(s.id);
        const changed =
          !prevRgb ||
          Math.abs(prevRgb.r - nextRgb.r) >= 1 ||
          Math.abs(prevRgb.g - nextRgb.g) >= 1 ||
          Math.abs(prevRgb.b - nextRgb.b) >= 1;

        if (changed) {
          spectrumLastRgbRef.current.set(s.id, nextRgb);
          updates.set(s.id, nextRgb);
          if (s.connectionType === 'ble' && s.connected) {
            toSend.push({ strip: s, rgb: nextRgb });
          }
        }
      }

      for (const id of spectrumHueRef.current.keys()) {
        if (!activeIds.has(id)) {
          spectrumHueRef.current.delete(id);
          spectrumLastRgbRef.current.delete(id);
        }
      }

      if (updates.size > 0) {
        setStrips((prev) =>
          prev.map((s) => {
            const nextRgb = updates.get(s.id);
            return nextRgb ? { ...s, color: nextRgb } : s;
          }),
        );
      }

      for (const item of toSend) {
        void dispatchToStrips(
          [item.strip],
          (st) => encodeColor(st.protocol, item.rgb, st.brightness, st.idealBrightnessMode, st.rgbOrder),
          { silentLog: true },
        );
      }
    }, TICK_MS);

    return () => window.clearInterval(intervalId);
  }, [hasSpectrumActive, dispatchToStrips]);

  const handleUpdateStripProtocol = (id: string, protocol: ProtocolId) => {
    setStrips((prev) => prev.map((s) => (s.id === id ? { ...s, protocol } : s)));
    showNotice(
      t(
        `Протокол изменён: ${PROTOCOL_SPECS[protocol].shortName}`,
        `Protocol changed: ${PROTOCOL_SPECS[protocol].shortName}`,
      ),
    );
  };

  const handleUpdateRgbOrder = (id: string, rgbOrder: RgbOrder) => {
    setStrips((prev) => prev.map((s) => (s.id === id ? { ...s, rgbOrder } : s)));
    const target = stripsRef.current.find((s) => s.id === id);
    if (target && target.effect === 'static') {
      void dispatchToStrips([{ ...target, rgbOrder }], (s) =>
        encodeColor(
          s.protocol,
          applyWhiteBalance(s.color, s.whiteBalance),
          s.brightness,
          s.idealBrightnessMode,
          rgbOrder,
        ),
      );
    }
    showNotice(t(`Порядок каналов: ${rgbOrder}`, `Channel order: ${rgbOrder}`));
  };

  const handleUpdateWhiteBalance = (id: string, wb: WhiteBalance) => {
    const clean = sanitizeWhiteBalance(wb);
    setStrips((prev) => prev.map((s) => (s.id === id ? { ...s, whiteBalance: clean } : s)));
    const target = stripsRef.current.find((s) => s.id === id);
    if (target && target.effect === 'static' && target.power) {
      scheduleDispatch([{ ...target, whiteBalance: clean }], (s) =>
        encodeColor(
          s.protocol,
          applyWhiteBalance(s.color, clean),
          s.brightness,
          s.idealBrightnessMode,
          s.rgbOrder,
        ),
      );
    }
  };

  const handleTestChannelColor = async (strip: LedStrip, color: RGB, label: string) => {
    await dispatchToStrips([strip], (s) =>
      encodeColor(
        s.protocol,
        applyWhiteBalance(color, s.whiteBalance),
        Math.max(40, s.brightness),
        s.idealBrightnessMode,
        s.rgbOrder,
      ),
    );
    showNotice(
      t(
        `Тест канала (${strip.rgbOrder ?? 'RGB'}): ${label}`,
        `Channel test (${strip.rgbOrder ?? 'RGB'}): ${label}`,
      ),
    );
  };

  const handleUpdateIdealBrightnessMode = (id: string, mode: IdealBrightnessMode) => {
    setStrips((prev) => prev.map((s) => (s.id === id ? { ...s, idealBrightnessMode: mode } : s)));
    const target = stripsRef.current.find((s) => s.id === id);
    if (target) {
      void dispatchToStrips([{ ...target, idealBrightnessMode: mode }], (s) =>
        encodeBrightness(s.protocol, s.brightness, s.color, mode, s.rgbOrder),
      );
    }
    const labels: Record<IdealBrightnessMode, string> = {
      byte7: t('SGLS: байт 7', 'SGLS: byte 7'),
      rgb: t('RGB-масштаб', 'RGB scaling'),
      light: t('Команда LIGHT', 'LIGHT command'),
      byte15: t('SGLS: байт 15', 'SGLS: byte 15'),
    };
    showNotice(t(`Режим яркости: ${labels[mode]}`, `Brightness mode: ${labels[mode]}`));
  };

  const handleRenameStrip = (id: string, name: string) => {
    setStrips((prev) => prev.map((s) => (s.id === id ? { ...s, name } : s)));
  };

  const handleUpdateStripRoom = (id: string, room: string) => {
    setStrips((prev) => prev.map((s) => (s.id === id ? { ...s, room } : s)));
  };

  const handleUpdateAutoRestore = (id: string, enabled: boolean) => {
    setStrips((prev) =>
      prev.map((s) => (s.id === id ? { ...s, autoRestoreOnConnect: enabled } : s)),
    );
  };

  const handleDisconnectStrip = (id: string) => {
    cancelPendingDispatches();
    disconnectBleStrip(id);
    setStrips((prev) =>
      prev.map((s) =>
        s.id === id
          ? {
              ...s,
              connected: false,
              effect: s.effect === 'spectrum-flow' ? 'static' : s.effect,
            }
          : s,
      ),
    );
    showNotice(
      t(
        'Лента отключена — можно управлять из родного приложения',
        'Strip disconnected — you can use the native app now',
      ),
    );
  };

  const handleDisconnectAllBle = () => {
    cancelPendingDispatches();
    disconnectAllBleStrips();
    spectrumHueRef.current.clear();
    spectrumLastRgbRef.current.clear();
    setStrips((prev) =>
      prev.map((s) =>
        s.connectionType === 'ble'
          ? {
              ...s,
              connected: false,
              effect: s.effect === 'spectrum-flow' ? 'static' : s.effect,
            }
          : s,
      ),
    );
    showNotice(
      t(
        'Bluetooth освобождён — можно управлять из родного приложения',
        'Bluetooth released — you can use native apps now',
      ),
    );
  };

  // Stop background streaming safely without breaking the Bluetooth picker or wiping settings
  useEffect(() => {
    const clearBgDisconnectTimer = () => {
      if (bgDisconnectTimerRef.current) {
        window.clearTimeout(bgDisconnectTimerRef.current);
        bgDisconnectTimerRef.current = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        saveStripsToStorage(stripsRef.current);
        if (isScanningRef.current) return;
        if (keepAliveActiveRef.current && hasActiveBackgroundModeRef.current) {
          clearBgDisconnectTimer();
          return;
        }
        cancelPendingDispatches();
        spectrumHueRef.current.clear();
        spectrumLastRgbRef.current.clear();
        clearBgDisconnectTimer();
        bgDisconnectTimerRef.current = window.setTimeout(() => {
          bgDisconnectTimerRef.current = null;
          if (!document.hidden || isScanningRef.current) return;
          if (keepAliveActiveRef.current && hasActiveBackgroundModeRef.current) return;
          disconnectAllBleStrips();
          setStrips((prev) => {
            const needsUpdate = prev.some((s) => s.connectionType === 'ble' && s.connected);
            if (!needsUpdate) return prev;
            return prev.map((s) => ({
              ...s,
              connected: s.connectionType === 'ble' ? false : s.connected,
            }));
          });
        }, 2000);
      } else {
        clearBgDisconnectTimer();
      }
    };

    const handlePageHide = () => {
      clearBgDisconnectTimer();
      saveStripsToStorage(stripsRef.current);
      cancelPendingDispatches();
      spectrumHueRef.current.clear();
      spectrumLastRgbRef.current.clear();
      disconnectAllBleStrips();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      clearBgDisconnectTimer();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [cancelPendingDispatches]);

  const handleReconnectStrip = async (strip: LedStrip) => {
    if (strip.connectionType !== 'ble') return;
    isScanningRef.current = true;
    setReconnectingId(strip.id);
    try {
      const res = await connectBleStrip(
        {
          preferredProtocol: strip.protocol,
          filterMode: 'all',
          existingConnId: strip.id,
          knownBleDeviceId: strip.bleDeviceId,
        },
        (disconnectedId) => {
          setStrips((prev) =>
            prev.map((s) => (s.id === disconnectedId ? { ...s, connected: false } : s)),
          );
          showNotice(
            t(`Лента «${strip.name}» отключена.`, `Strip "${strip.name}" disconnected.`),
          );
        },
      );
      const updatedStrip: LedStrip = {
        ...strip,
        connected: true,
        bleDeviceId: res.bleDeviceId,
        bleDeviceName: res.bleDeviceName,
        serviceUuid: res.serviceUuid,
        characteristicUuid: res.characteristicUuid,
      };
      setStrips((prev) => prev.map((s) => (s.id === strip.id ? updatedStrip : s)));
      restoreStripAfterConnect(updatedStrip);
      showNotice(
        updatedStrip.autoRestoreOnConnect !== false
          ? t(
              `Подключено: ${strip.name} — режим восстановлен`,
              `Connected: ${strip.name} — mode restored`,
            )
          : t(`Подключено: ${strip.name}`, `Connected: ${strip.name}`),
      );
    } catch (err) {
      const msg = formatBluetoothError(err);
      if (msg) showNotice(msg);
    } finally {
      isScanningRef.current = false;
      setReconnectingId(null);
    }
  };

  const handleRemoveStrip = (id: string) => {
    cancelPendingDispatches();
    const target = strips.find((s) => s.id === id);
    if (target?.connectionType === 'ble') disconnectBleStrip(id);
    setStrips((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (loadLastStripId() === id) {
        saveLastStripId(next[0]?.id ?? null);
      }
      if (next.length === 0) setActiveTab('devices');
      return next;
    });
    if (settingsStripId === id) setSettingsStripId(null);
    if (target) {
      showNotice(t(`Удалена лента «${target.name}»`, `Removed strip "${target.name}"`));
    }
  };

  const handleTestIdealCommand = async (strip: LedStrip, variant: IdealTestVariant) => {
    if (variant.startsWith('t2-brt-')) {
      const modeMap: Record<string, IdealBrightnessMode> = {
        't2-brt-byte7': 'byte7',
        't2-brt-rgb': 'rgb',
        't2-brt-light': 'light',
        't2-brt-byte15': 'byte15',
      };
      const mode = modeMap[variant];
      const pkt =
        mode === 'light'
          ? encodeIdealLightCommand(25)
          : encodeColor('ideal-t2', strip.color, 25, mode, strip.rgbOrder);
      await dispatchToStrips([{ ...strip, protocol: 'ideal-t2', idealBrightnessMode: mode }], () => pkt);
      showNotice(t(`Тест яркости 25%: ${pkt.commandLabel}`, `25% brightness test: ${pkt.commandLabel}`));
      return;
    }

    if (variant.startsWith('t2-mult-')) {
      const code = Number(variant.replace('t2-mult-', ''));
      const spd = strip.speed || 25;
      const pkt = encodeIdealMultEffect(code, spd, strip.rainbowDirection ?? 'ltr');
      await dispatchToStrips([{ ...strip, protocol: 'ideal-t2' }], () => pkt);
      if ((strip.idealBrightnessMode ?? 'light') === 'light') {
        if (restoreLightTimerRef.current) window.clearTimeout(restoreLightTimerRef.current);
        restoreLightTimerRef.current = window.setTimeout(() => {
          void dispatchToStrips([{ ...strip, protocol: 'ideal-t2' }], () =>
            encodeIdealLightCommand(strip.brightness),
          );
        }, 120);
      }
      showNotice(t(`Тест эффекта: ${pkt.commandLabel}`, `Effect test: ${pkt.commandLabel}`));
      return;
    }

    const protocol: ProtocolId = variant.startsWith('t1') ? 'ideal-t1' : 'ideal-t2';
    const pkt = variant.endsWith('-on')
      ? encodePower(protocol, true)
      : encodeColor(protocol, { r: 255, g: 0, b: 0 }, strip.brightness, strip.idealBrightnessMode, strip.rgbOrder);
    await dispatchToStrips([{ ...strip, protocol }], () => pkt);
    if (variant === 't1-red') {
      if (restoreLightTimerRef.current) window.clearTimeout(restoreLightTimerRef.current);
      restoreLightTimerRef.current = window.setTimeout(() => {
        void dispatchToStrips([{ ...strip, protocol }], () =>
          encodeBrightness('ideal-t1', strip.brightness, { r: 255, g: 0, b: 0 }),
        );
      }, 120);
    }
    showNotice(t(`Тест отправлен: ${pkt.commandLabel}`, `Test sent: ${pkt.commandLabel}`));
  };

  const handleApplyScene = (scene: LedScene) => {
    let targets = stripsRef.current.filter((s) => s.selected);
    if (targets.length === 0) {
      targets = stripsRef.current;
      if (targets.length === 0) {
        showNotice(
          t('Сначала найдите и добавьте хотя бы одну ленту', 'Scan and add at least one strip first'),
        );
        setActiveTab('devices');
        return;
      }
      setStrips((prev) => prev.map((s) => ({ ...s, selected: true })));
    }

    setActiveGradientId(null);
    if (fadeTimerRef.current) {
      window.clearInterval(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }

    const useFade =
      scene.effect === 'static' && smoothTransitionMs > 0 && targets.some((s) => s.power);

    if (useFade) {
      const startMap = new Map(targets.map((s) => [s.id, { color: s.color, brightness: s.brightness }]));
      const stepMs = 150;
      const totalSteps = Math.max(2, Math.round(smoothTransitionMs / stepMs));
      let step = 0;

      setStrips((prev) =>
        prev.map((s) =>
          targets.some((t) => t.id === s.id)
            ? {
                ...s,
                power: true,
                effect: 'static',
                speed: scene.speed,
              }
            : s,
        ),
      );

      fadeTimerRef.current = window.setInterval(() => {
        step += 1;
        const k = Math.min(1, step / totalSteps);
        setStrips((prev) =>
          prev.map((s) => {
            const st = startMap.get(s.id);
            if (!st) return s;
            return {
              ...s,
              power: true,
              effect: 'static',
              color: lerpRgb(st.color, scene.color, k),
              brightness: Math.round(st.brightness + (scene.brightness - st.brightness) * k),
            };
          }),
        );
        void dispatchToStrips(
          targets,
          (s) => {
            const st = startMap.get(s.id) ?? { color: s.color, brightness: s.brightness };
            const col = lerpRgb(st.color, scene.color, k);
            const brt = Math.round(st.brightness + (scene.brightness - st.brightness) * k);
            return encodeColor(
              s.protocol,
              applyWhiteBalance(col, s.whiteBalance),
              brt,
              s.idealBrightnessMode,
              s.rgbOrder,
            );
          },
          { silentLog: k < 1 },
        );
        if (k >= 1 && fadeTimerRef.current) {
          window.clearInterval(fadeTimerRef.current);
          fadeTimerRef.current = null;
          scheduleRestoreState(targets, scene.color, scene.brightness, true);
        }
      }, stepMs);
    } else {
      setStrips((prev) =>
        prev.map((s) =>
          targets.some((t) => t.id === s.id)
            ? {
                ...s,
                power: true,
                color: scene.color,
                brightness: scene.brightness,
                effect: scene.effect,
                speed: scene.speed,
                rainbowDirection: scene.rainbowDirection ?? s.rainbowDirection,
                idealRainbowMultCode: scene.idealRainbowMultCode ?? s.idealRainbowMultCode,
                magicModeSubtype: scene.magicModeSubtype ?? s.magicModeSubtype,
                magicEffectCode: scene.magicEffectCode ?? s.magicEffectCode,
              }
            : s,
        ),
      );

      void dispatchToStrips(targets, (s) =>
        scene.effect === 'static'
          ? encodeColor(
              s.protocol,
              applyWhiteBalance(scene.color, s.whiteBalance),
              scene.brightness,
              s.idealBrightnessMode,
              s.rgbOrder,
            )
          : encodeEffect(
              s.protocol,
              scene.effect,
              applyWhiteBalance(scene.color, s.whiteBalance),
              scene.brightness,
              scene.speed,
              s.idealBrightnessMode,
              {
                rainbowDirection: scene.rainbowDirection ?? s.rainbowDirection,
                idealRainbowMultCode: scene.idealRainbowMultCode ?? s.idealRainbowMultCode,
                magicModeSubtype: scene.magicModeSubtype ?? s.magicModeSubtype,
                magicEffectCode: scene.magicEffectCode ?? s.magicEffectCode,
                rgbOrder: s.rgbOrder,
              },
            ),
      );

      if (scene.effect !== 'static' && scene.effect !== 'spectrum-flow') {
        const needSpeed = targets.filter(
          (s) => s.protocol === 'lotus' || s.protocol === 'magic' || s.protocol === 'ideal-t1',
        );
        if (needSpeed.length > 0) {
          if (sceneSpeedTimerRef.current) window.clearTimeout(sceneSpeedTimerRef.current);
          sceneSpeedTimerRef.current = window.setTimeout(() => {
            void dispatchToStrips(needSpeed, (s) =>
              encodeSpeed(s.protocol, scene.speed, scene.effect, {
                rainbowDirection: scene.rainbowDirection ?? s.rainbowDirection,
                idealRainbowMultCode: scene.idealRainbowMultCode ?? s.idealRainbowMultCode,
              }),
            );
          }, 90);
        }
      }
      scheduleRestoreState(targets, scene.color, scene.brightness, true);
    }
    const locScene = scene.isPreset ? PRESET_SCENE_TEXT[scene.id] : undefined;
    const displayName = locScene ? (lang === 'en' ? locScene.nameEn : locScene.nameRu) : scene.name;
    showNotice(
      t(
        `Сцена «${displayName}» применена (${targets.length})`,
        `Scene "${displayName}" applied (${targets.length})`,
      ),
    );
    tapHaptic(10);
    setActiveTab('control');
  };

  const handleSaveScene = (name: string, description: string) => {
    const newScene: LedScene = {
      id: `scene-${Date.now()}`,
      name,
      description,
      color: activeColor,
      brightness: activeBrightness,
      effect: activeEffect,
      speed: activeSpeed,
      rainbowDirection: activeEffect === 'rainbow-wave' ? activeRainbowDirection : undefined,
      idealRainbowMultCode: activeEffect === 'rainbow-wave' ? activeRainbowMultCode : undefined,
      magicModeSubtype: activeEffect === 'rainbow-wave' ? activeMagicSubtype : undefined,
      magicEffectCode: activeEffect === 'rainbow-wave' ? activeMagicEffectCode : undefined,
      isPreset: false,
    };
    setScenes((prev) => [...prev, newScene]);
    showNotice(t(`Сцена «${name}» сохранена`, `Scene "${name}" saved`));
  };

  const handleUpdateScene = (
    id: string,
    name: string,
    description: string,
    overwriteLight: boolean,
  ) => {
    setScenes((prev) =>
      prev.map((s) => {
        if (s.id !== id || s.isPreset) return s;
        return {
          ...s,
          name: name.trim() || s.name,
          description: description.trim() || s.description,
          ...(overwriteLight
            ? {
                color: activeColor,
                brightness: activeBrightness,
                effect: activeEffect,
                speed: activeSpeed,
                rainbowDirection:
                  activeEffect === 'rainbow-wave' ? activeRainbowDirection : undefined,
                idealRainbowMultCode:
                  activeEffect === 'rainbow-wave' ? activeRainbowMultCode : undefined,
                magicModeSubtype: activeEffect === 'rainbow-wave' ? activeMagicSubtype : undefined,
                magicEffectCode:
                  activeEffect === 'rainbow-wave' ? activeMagicEffectCode : undefined,
              }
            : {}),
        };
      }),
    );
    showNotice(
      overwriteLight
        ? t(`Сцена «${name}» обновлена с текущим светом`, `Scene "${name}" updated with current light`)
        : t(`Сцена «${name}» обновлена`, `Scene "${name}" updated`),
    );
  };

  const handleTogglePinScene = (id: string) => {
    setPinnedSceneIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleDeleteScene = (id: string) => {
    setScenes((prev) => prev.filter((s) => s.id !== id));
    setPinnedSceneIds((prev) => prev.filter((item) => item !== id));
    setPlaylistSceneIds((prev) => prev.filter((item) => item !== id));
  };

  // --- Scene Playlist Auto-Cycle ---
  const handleTogglePlaylistScene = (id: string) => {
    setPlaylistSceneIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleStartPlaylist = (intervalSec: number, shuffle: boolean) => {
    const validIds = playlistSceneIds.filter((id) => scenesRef.current.some((s) => s.id === id));
    if (validIds.length < 2) return;
    const firstScene = scenesRef.current.find((s) => s.id === validIds[0]);
    if (firstScene) {
      handleApplyScene(firstScene);
    }
    setPlaylist({
      active: true,
      sceneIds: validIds,
      intervalSec,
      shuffle,
      currentIndex: 0,
      nextSwitchAt: Date.now() + intervalSec * 1000,
    });
    setPlaylistRemainingSec(intervalSec);
    showNotice(t('Плейлист сцен запущен', 'Scene playlist started'));
  };

  const handleStopPlaylist = useCallback(() => {
    setPlaylist(null);
    setPlaylistRemainingSec(0);
    showNotice(t('Плейлист остановлен', 'Playlist stopped'));
  }, [showNotice, t]);

  const applySceneQuietRef = useRef<(sc: LedScene) => void>(() => {});
  applySceneQuietRef.current = (scene: LedScene) => {
    const targets = stripsRef.current.filter((s) => s.selected);
    if (targets.length === 0) return;
    setActiveGradientId(null);
    setStrips((prev) =>
      prev.map((s) =>
        targets.some((t) => t.id === s.id)
          ? {
              ...s,
              power: true,
              color: scene.color,
              brightness: scene.brightness,
              effect: scene.effect,
              speed: scene.speed,
              rainbowDirection: scene.rainbowDirection ?? s.rainbowDirection,
              idealRainbowMultCode: scene.idealRainbowMultCode ?? s.idealRainbowMultCode,
              magicModeSubtype: scene.magicModeSubtype ?? s.magicModeSubtype,
              magicEffectCode: scene.magicEffectCode ?? s.magicEffectCode,
            }
          : s,
      ),
    );
    void dispatchToStrips(targets, (s) =>
      scene.effect === 'static'
        ? encodeColor(
            s.protocol,
            applyWhiteBalance(scene.color, s.whiteBalance),
            scene.brightness,
            s.idealBrightnessMode,
            s.rgbOrder,
          )
        : encodeEffect(
            s.protocol,
            scene.effect,
            applyWhiteBalance(scene.color, s.whiteBalance),
            scene.brightness,
            scene.speed,
            s.idealBrightnessMode,
            {
              rainbowDirection: scene.rainbowDirection ?? s.rainbowDirection,
              idealRainbowMultCode: scene.idealRainbowMultCode ?? s.idealRainbowMultCode,
              magicModeSubtype: scene.magicModeSubtype ?? s.magicModeSubtype,
              magicEffectCode: scene.magicEffectCode ?? s.magicEffectCode,
              rgbOrder: s.rgbOrder,
            },
          ),
    );
    scheduleRestoreState(targets, scene.color, scene.brightness, true);
  };

  useEffect(() => {
    if (!playlist?.active) return;
    const id = window.setInterval(() => {
      const rem = Math.max(0, Math.ceil((playlist.nextSwitchAt - Date.now()) / 1000));
      setPlaylistRemainingSec(rem);
      if (rem > 0 || document.hidden) return;

      const available = playlist.sceneIds
        .map((sid) => scenesRef.current.find((s) => s.id === sid))
        .filter((s): s is LedScene => Boolean(s));
      if (available.length < 2) {
        setPlaylist(null);
        return;
      }
      let nextIdx = (playlist.currentIndex + 1) % available.length;
      if (playlist.shuffle && available.length > 2) {
        do {
          nextIdx = Math.floor(Math.random() * available.length);
        } while (nextIdx === playlist.currentIndex);
      }
      const nextScene = available[nextIdx];
      applySceneQuietRef.current(nextScene);
      setPlaylist({
        ...playlist,
        currentIndex: nextIdx,
        nextSwitchAt: Date.now() + playlist.intervalSec * 1000,
      });
      setPlaylistRemainingSec(playlist.intervalSec);
    }, 1000);
    return () => window.clearInterval(id);
  }, [playlist]);

  // --- Custom Gradient Palette Flow Playback ---
  const handleSaveGradient = (name: string, colors: RGB[]) => {
    const preset: CustomGradientPreset = {
      id: `grad-${Date.now()}`,
      name,
      colors,
      isPreset: false,
    };
    setCustomGradients((prev) => [...prev, preset]);
    showNotice(t(`Палитра «${name}» сохранена`, `Palette "${name}" saved`));
  };

  const handleDeleteGradient = (id: string) => {
    if (activeGradientId === id) setActiveGradientId(null);
    setCustomGradients((prev) => prev.filter((g) => g.id !== id));
  };

  const handlePlayGradient = (preset: CustomGradientPreset) => {
    if (stripsRef.current.filter((s) => s.selected).length === 0) return;
    if (fadeTimerRef.current) {
      window.clearInterval(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
    setActiveGradientId(preset.id);
    const label = langRef.current === 'en' && preset.nameEn ? preset.nameEn : preset.name;
    showNotice(t(`Запущена палитра «${label}»`, `Playing palette "${label}"`));
  };

  const handleStopGradient = () => {
    setActiveGradientId(null);
    showNotice(t('Перелив палитры остановлен', 'Palette flow stopped'));
  };

  useEffect(() => {
    if (!activeGradientId) return;
    const preset = customGradients.find((g) => g.id === activeGradientId);
    if (!preset || preset.colors.length < 2) {
      setActiveGradientId(null);
      return;
    }

    let phase = 0;
    const TICK_MS = 200;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      const targets = stripsRef.current.filter((s) => s.selected && s.power);
      if (targets.length === 0) return;
      const spd = targets[0]?.speed ?? 45;
      const stopsPerSec = 0.08 + (spd / 100) * 0.65;
      phase = (phase + stopsPerSec * (TICK_MS / 1000)) % preset.colors.length;
      const i0 = Math.floor(phase) % preset.colors.length;
      const i1 = (i0 + 1) % preset.colors.length;
      const frac = phase - Math.floor(phase);
      const nextColor = lerpRgb(preset.colors[i0], preset.colors[i1], frac);

      setStrips((prev) =>
        prev.map((s) =>
          s.selected && s.power ? { ...s, color: nextColor, effect: 'static' } : s,
        ),
      );
      void dispatchToStrips(
        targets,
        (s) =>
          encodeColor(
            s.protocol,
            applyWhiteBalance(nextColor, s.whiteBalance),
            s.brightness,
            s.idealBrightnessMode,
            s.rgbOrder,
          ),
        { silentLog: true },
      );
    }, TICK_MS);

    return () => window.clearInterval(id);
  }, [activeGradientId, customGradients, dispatchToStrips]);

  // --- Schedules ---
  const executeSchedule = useCallback(
    (item: ScheduleItem) => {
      if (document.hidden) return;
      const all = stripsRef.current;
      const targets = (
        item.targetIds.length === 0 ? all : all.filter((s) => item.targetIds.includes(s.id))
      ).filter((s) => s.connectionType === 'virtual' || s.connected);
      if (targets.length === 0) return;

      if (item.action === 'off') {
        setStrips((prev) =>
          prev.map((s) => (targets.some((t) => t.id === s.id) ? { ...s, power: false } : s)),
        );
        void dispatchToStrips(targets, (s) => encodePower(s.protocol, false));
        showNotice(
          langRef.current === 'en'
            ? `Schedule "${item.name}": turned off (${targets.length})`
            : `Расписание «${item.name}»: выключено (${targets.length})`,
        );
      } else {
        const linkedScene = item.sceneId
          ? scenesRef.current.find((sc) => sc.id === item.sceneId)
          : undefined;

        if (linkedScene) {
          const updatedTargets = targets.map((s) => ({
            ...s,
            power: true,
            color: linkedScene.color,
            brightness: linkedScene.brightness,
            effect: linkedScene.effect,
            speed: linkedScene.speed,
            rainbowDirection: linkedScene.rainbowDirection ?? s.rainbowDirection,
            idealRainbowMultCode: linkedScene.idealRainbowMultCode ?? s.idealRainbowMultCode,
            magicModeSubtype: linkedScene.magicModeSubtype ?? s.magicModeSubtype,
            magicEffectCode: linkedScene.magicEffectCode ?? s.magicEffectCode,
          }));
          setStrips((prev) => prev.map((s) => updatedTargets.find((t) => t.id === s.id) ?? s));
          void dispatchToStrips(updatedTargets, (s) => encodePower(s.protocol, true));
          scheduleRestoreState(updatedTargets, linkedScene.color, linkedScene.brightness, false);
          const locSc = linkedScene.isPreset ? PRESET_SCENE_TEXT[linkedScene.id] : undefined;
          const scName = locSc
            ? langRef.current === 'en'
              ? locSc.nameEn
              : locSc.nameRu
            : linkedScene.name;
          showNotice(
            langRef.current === 'en'
              ? `Schedule "${item.name}": scene "${scName}" (${targets.length})`
              : `Расписание «${item.name}»: сцена «${scName}» (${targets.length})`,
          );
          return;
        }

        const nextBrt = item.brightness;
        const nextColor = item.color;
        const updatedTargets = targets.map((s) => ({
          ...s,
          power: true,
          brightness: nextBrt ?? s.brightness,
          color: nextColor ?? s.color,
          effect: item.effect ?? s.effect,
        }));
        setStrips((prev) => prev.map((s) => updatedTargets.find((t) => t.id === s.id) ?? s));
        void dispatchToStrips(updatedTargets, (s) => encodePower(s.protocol, true));
        scheduleRestoreState(updatedTargets, nextColor, nextBrt, false);
        showNotice(
          langRef.current === 'en'
            ? `Schedule "${item.name}": turned on (${targets.length})`
            : `Расписание «${item.name}»: включено (${targets.length})`,
        );
      }
    },
    [dispatchToStrips, scheduleRestoreState, showNotice],
  );

  useEffect(() => {
    const check = () => {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const currentHHMM = `${hh}:${mm}`;
      const day = now.getDay();
      const dateKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()} ${currentHHMM}`;

      setSchedules((prev) => {
        let changed = false;
        const next = prev.map((item) => {
          if (
            item.enabled &&
            item.time === currentHHMM &&
            item.days.includes(day) &&
            item.lastTriggeredKey !== dateKey
          ) {
            changed = true;
            executeSchedule(item);
            return { ...item, lastTriggeredKey: dateKey };
          }
          return item;
        });
        return changed ? next : prev;
      });
    };

    const id = window.setInterval(check, 10000);
    return () => window.clearInterval(id);
  }, [executeSchedule]);

  const handleSyncAllClocks = useCallback(async () => {
    const all = stripsRef.current.filter((s) => supportsHardwareClock(s.protocol));
    if (all.length === 0) {
      showNotice(
        langRef.current === 'en'
          ? 'No strips support hardware clock sync'
          : 'Нет лент с поддержкой синхронизации встроенных часов',
      );
      return;
    }
    const now = new Date();
    await dispatchToStrips(all, (s) => encodeSyncClock(s.protocol, now)!);
    const timeStr = now.toLocaleTimeString(langRef.current === 'en' ? 'en-GB' : 'ru-RU', {
      hour12: false,
    });
    showNotice(
      langRef.current === 'en'
        ? `Clock synced (${all.length}): ${timeStr}`
        : `Время синхронизировано (${all.length}): ${timeStr}`,
    );
  }, [dispatchToStrips, showNotice]);

  const handlePushScheduleToHardware = useCallback(
    async (item: ScheduleItem) => {
      const all = stripsRef.current;
      const targets = (
        item.targetIds.length === 0 ? all : all.filter((s) => item.targetIds.includes(s.id))
      ).filter((s) => supportsHardwareSchedule(s.protocol));

      if (targets.length === 0) {
        showNotice(
          langRef.current === 'en'
            ? 'For this protocol, schedules run while SvetoPult is open'
            : 'Для этого протокола расписание работает, пока открыт СветоПульт',
        );
        return;
      }

      const [hhStr, mmStr] = item.time.split(':');
      const hour = Number(hhStr) || 0;
      const minute = Number(mmStr) || 0;

      const now = new Date();
      await dispatchToStrips(targets, (s) => encodeSyncClock(s.protocol, now)!);
      await dispatchToStrips(targets, (s) =>
        encodeHardwareSchedule(s.protocol, {
          hour,
          minute,
          days: item.days,
          action: item.action,
          enabled: item.enabled,
        })!,
      );
      showNotice(
        langRef.current === 'en'
          ? `Schedule "${item.name}" saved to hardware (${targets.length})`
          : `Расписание «${item.name}» записано в память (${targets.length})`,
      );
    },
    [dispatchToStrips, showNotice],
  );

  const handleUpsertSchedule = useCallback(
    (item: ScheduleItem) => {
      setSchedules((prev) => {
        const idx = prev.findIndex((s) => s.id === item.id);
        if (idx === -1) return [...prev, item];
        const next = [...prev];
        next[idx] = { ...item, lastTriggeredKey: undefined };
        return next;
      });
      void handlePushScheduleToHardware(item);
    },
    [handlePushScheduleToHardware],
  );

  // --- Sleep Timer with optional 60s smooth fade-out ---
  const handleStartSleepTimer = (minutes: number, fadeOut: boolean, targetIds: string[]) => {
    const totalSeconds = Math.max(60, Math.round(minutes * 60));
    const initialBrightnessMap: Record<string, number> = {};
    stripsRef.current.forEach((s) => {
      initialBrightnessMap[s.id] = s.brightness;
    });
    setSleepTimer({
      active: true,
      endsAt: Date.now() + totalSeconds * 1000,
      totalSeconds,
      fadeOut,
      targetIds,
      initialBrightnessMap,
    });
    setRemainingSeconds(totalSeconds);
    showNotice(t(`Таймер сна запущен на ${minutes} мин`, `Sleep timer set for ${minutes} min`));
  };

  const handleCancelSleepTimer = () => {
    setSleepTimer(null);
    setRemainingSeconds(0);
    showNotice(t('Таймер сна отменён', 'Sleep timer cancelled'));
  };

  useEffect(() => {
    if (!sleepTimer?.active) return;

    const lastFadeStepRef = { value: -1 };
    const id = window.setInterval(() => {
      const rem = Math.max(0, Math.ceil((sleepTimer.endsAt - Date.now()) / 1000));
      setRemainingSeconds(rem);

      if (document.hidden) return;
      const all = stripsRef.current;
      const targets = (
        sleepTimer.targetIds.length === 0
          ? all
          : all.filter((s) => sleepTimer.targetIds.includes(s.id))
      ).filter((s) => s.connectionType === 'virtual' || s.connected);

      if (sleepTimer.fadeOut && rem > 0 && rem <= 60 && rem % 5 === 0 && lastFadeStepRef.value !== rem) {
        lastFadeStepRef.value = rem;
        const factor = Math.max(0.05, rem / 60);
        setStrips((prev) =>
          prev.map((s) => {
            if (!targets.some((t) => t.id === s.id)) return s;
            const base = sleepTimer.initialBrightnessMap[s.id] ?? s.brightness;
            return { ...s, brightness: Math.max(1, Math.round(base * factor)) };
          }),
        );
        void dispatchToStrips(targets, (s) => {
          const base = sleepTimer.initialBrightnessMap[s.id] ?? s.brightness;
          return encodeBrightness(
            s.protocol,
            Math.max(1, Math.round(base * factor)),
            s.color,
            s.idealBrightnessMode,
            s.rgbOrder,
          );
        });
      }

      if (rem <= 0) {
        setSleepTimer(null);
        setStrips((prev) =>
          prev.map((s) => (targets.some((t) => t.id === s.id) ? { ...s, power: false } : s)),
        );
        void dispatchToStrips(targets, (s) => encodePower(s.protocol, false));
        showNotice(
          langRef.current === 'en'
            ? 'Sleep timer: strips turned off'
            : 'Таймер сна: ленты выключены',
        );
      }
    }, 1000);

    return () => window.clearInterval(id);
  }, [sleepTimer, dispatchToStrips, showNotice]);

  // --- Gentle Sunrise Wake-up ---
  const handleStartSunrise = (
    minutes: number,
    targetBrightness: number,
    useWarmPreset: boolean,
    targetIds: string[],
  ) => {
    const totalSeconds = Math.max(60, Math.round(minutes * 60));
    const safeTargetBrt = Math.max(20, Math.min(100, Math.round(targetBrightness)));
    const startColor: RGB = useWarmPreset ? { r: 255, g: 68, b: 12 } : activeColor;
    const targetColor: RGB = useWarmPreset ? { r: 255, g: 224, b: 178 } : activeColor;
    const all = stripsRef.current;
    const targets = (targetIds.length === 0 ? all : all.filter((s) => targetIds.includes(s.id))).filter(
      (s) => s.connectionType === 'virtual' || s.connected,
    );

    if (targets.length > 0) {
      setStrips((prev) =>
        prev.map((s) =>
          targets.some((t) => t.id === s.id)
            ? { ...s, power: true, color: startColor, brightness: 5, effect: 'static' }
            : s,
        ),
      );
      void dispatchToStrips(targets, (s) =>
        encodeColor(s.protocol, startColor, 5, s.idealBrightnessMode, s.rgbOrder),
      );
    }

    setSunrise({
      active: true,
      endsAt: Date.now() + totalSeconds * 1000,
      totalSeconds,
      targetBrightness: safeTargetBrt,
      targetColor,
      useWarmPreset,
      targetIds,
    });
    setSunriseRemainingSeconds(totalSeconds);
    showNotice(t(`Рассвет запущен на ${minutes} мин`, `Sunrise started for ${minutes} min`));
  };

  const handleCancelSunrise = () => {
    setSunrise(null);
    setSunriseRemainingSeconds(0);
    showNotice(t('Рассвет остановлен', 'Sunrise stopped'));
  };

  useEffect(() => {
    if (!sunrise?.active) return;

    const lastStepRef = { value: -1 };
    const startWarm: RGB = { r: 255, g: 68, b: 12 };

    const id = window.setInterval(() => {
      const rem = Math.max(0, Math.ceil((sunrise.endsAt - Date.now()) / 1000));
      setSunriseRemainingSeconds(rem);

      if (document.hidden) return;
      const all = stripsRef.current;
      const targets = (
        sunrise.targetIds.length === 0
          ? all
          : all.filter((s) => sunrise.targetIds.includes(s.id))
      ).filter((s) => s.connectionType === 'virtual' || s.connected);

      const progress = Math.min(1, Math.max(0, 1 - rem / Math.max(1, sunrise.totalSeconds)));
      const bucket = Math.floor(progress * 100);
      const shouldPush = rem <= 0 || (rem % 10 === 0 && lastStepRef.value !== bucket);

      if (shouldPush && targets.length > 0) {
        lastStepRef.value = bucket;
        const nextBrt = Math.round(5 + (sunrise.targetBrightness - 5) * progress);
        const nextColor: RGB = sunrise.useWarmPreset
          ? {
              r: Math.round(startWarm.r + (sunrise.targetColor.r - startWarm.r) * progress),
              g: Math.round(startWarm.g + (sunrise.targetColor.g - startWarm.g) * progress),
              b: Math.round(startWarm.b + (sunrise.targetColor.b - startWarm.b) * progress),
            }
          : sunrise.targetColor;

        setStrips((prev) =>
          prev.map((s) =>
            targets.some((t) => t.id === s.id)
              ? { ...s, power: true, color: nextColor, brightness: nextBrt, effect: 'static' }
              : s,
          ),
        );
        void dispatchToStrips(targets, (s) =>
          encodeColor(s.protocol, nextColor, nextBrt, s.idealBrightnessMode, s.rgbOrder),
        );
      }

      if (rem <= 0) {
        setSunrise(null);
        showNotice(
          langRef.current === 'en' ? 'Sunrise completed' : 'Плавный рассвет завершён',
        );
      }
    }, 1000);

    return () => window.clearInterval(id);
  }, [sunrise, dispatchToStrips, showNotice]);

  // --- Copy single strip settings to all strips ---
  const handleCopyToAllStrips = () => {
    const source = primaryStrip;
    if (!source || strips.length < 2) return;
    setStrips((prev) =>
      prev.map((s) => ({
        ...s,
        power: source.power,
        color: source.color,
        brightness: source.brightness,
        effect: source.effect,
        speed: source.speed,
        rainbowDirection: source.rainbowDirection,
        idealRainbowMultCode: source.idealRainbowMultCode,
        magicModeSubtype: source.magicModeSubtype,
        magicEffectCode: source.magicEffectCode,
      })),
    );
    void dispatchToStrips(stripsRef.current, (s) =>
      !source.power
        ? encodePower(s.protocol, false)
        : source.effect === 'static'
          ? encodeColor(s.protocol, source.color, source.brightness, s.idealBrightnessMode, s.rgbOrder)
          : encodeEffect(
              s.protocol,
              source.effect,
              source.color,
              source.brightness,
              source.speed,
              s.idealBrightnessMode,
              {
                rainbowDirection: source.rainbowDirection,
                idealRainbowMultCode: source.idealRainbowMultCode,
                magicModeSubtype: source.magicModeSubtype,
                magicEffectCode: source.magicEffectCode,
                rgbOrder: s.rgbOrder,
              },
            ),
    );
    if (source.power) {
      scheduleRestoreState(stripsRef.current, source.color, source.brightness, true);
    }
    showNotice(
      t(
        `Настройки скопированы на все ленты (${strips.length})`,
        `Settings copied to all strips (${strips.length})`,
      ),
    );
  };

  // --- Favorite Colors ---
  const handleSaveFavoriteColor = () => {
    const exists = favoriteColors.some(
      (c) => c.r === activeColor.r && c.g === activeColor.g && c.b === activeColor.b,
    );
    if (exists) {
      showNotice(t('Этот цвет уже в избранном', 'This color is already saved'));
      return;
    }
    setFavoriteColors((prev) => [activeColor, ...prev].slice(0, 12));
    showNotice(t('Цвет сохранён в избранное', 'Color saved to favorites'));
  };

  const handleRemoveFavoriteColor = (idx: number) => {
    setFavoriteColors((prev) => prev.filter((_, i) => i !== idx));
  };

  // --- Music Sync live frame ---
  const handleMusicBeatFrame = useCallback(
    (rgb: RGB, brightness: number) => {
      const targets = stripsRef.current.filter((s) => s.selected);
      if (targets.length === 0) return;
      setStrips((prev) =>
        prev.map((s) =>
          s.selected ? { ...s, power: true, color: rgb, brightness, effect: 'static' } : s,
        ),
      );
      void dispatchToStrips(
        targets,
        (s) => encodeColor(s.protocol, rgb, brightness, s.idealBrightnessMode, s.rgbOrder),
        { coalesceKey: 'music' },
      );
    },
    [dispatchToStrips],
  );

  // --- JSON Settings File Export / Import (v3, backward compatible with v1/v2) ---
  const handleExportBackup = () => {
    const payload = {
      version: 3,
      exportedAt: new Date().toISOString(),
      rainbowWavePreset: {
        name: langRef.current === 'en' ? 'Rainbow Wave' : 'Волна радуги',
        brightness: activeBrightness,
        speed: activeSpeed,
        direction: activeRainbowDirection,
        idealRainbowMultCode: activeRainbowMultCode,
        idealMultMode: activeIdealMultMode,
        magicModeSubtype: activeMagicSubtype,
        magicEffectCode: activeMagicEffectCode,
      },
      strips: strips.map((s) => ({
        ...s,
        effect: s.effect === 'spectrum-flow' ? 'static' : s.effect,
        connected: s.connectionType === 'virtual',
      })),
      customScenes: scenes.filter((s) => !s.isPreset),
      pinnedSceneIds,
      schedules,
      favoriteColors,
      effectBookmarks,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `svetopult-settings-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showNotice(
      t(
        'Файл настроек скачан (svetopult-settings.json)',
        'Settings backup downloaded (svetopult-settings.json)',
      ),
    );
  };

  const handleImportBackup = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result ?? '{}')) as {
          strips?: LedStrip[];
          customScenes?: LedScene[];
          pinnedSceneIds?: string[];
          schedules?: ScheduleItem[];
          favoriteColors?: RGB[];
          effectBookmarks?: EffectBookmark[];
        };
        if (Array.isArray(data.strips)) {
          const sanitized: LedStrip[] = data.strips.map((s) => {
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
          setScenes([...DEFAULT_SCENES, ...data.customScenes.filter((s) => !s.isPreset)]);
        }
        if (Array.isArray(data.pinnedSceneIds)) {
          setPinnedSceneIds(data.pinnedSceneIds.filter((id): id is string => typeof id === 'string'));
        }
        if (Array.isArray(data.schedules)) setSchedules(data.schedules);
        if (Array.isArray(data.favoriteColors)) setFavoriteColors(data.favoriteColors);
        if (Array.isArray(data.effectBookmarks)) setEffectBookmarks(data.effectBookmarks);
        showNotice(
          t('Файл настроек загружен и сохранён', 'Settings file imported and saved'),
        );
      } catch {
        showNotice(t('Не удалось прочитать файл настроек', 'Failed to read settings file'));
      }
    };
    reader.readAsText(file);
  };

  // --- Presets & Bookmarks only Export / Import ---
  const handleExportPresets = () => {
    const payload = {
      type: 'svetopult-presets',
      version: 1,
      exportedAt: new Date().toISOString(),
      customScenes: scenes.filter((s) => !s.isPreset),
      pinnedSceneIds,
      effectBookmarks,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `svetopult-presets-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showNotice(
      t('Пресеты и закладки скачаны (JSON)', 'Presets and bookmarks downloaded (JSON)'),
    );
  };

  const handleImportPresets = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result ?? '{}')) as {
          customScenes?: LedScene[];
          pinnedSceneIds?: string[];
          effectBookmarks?: EffectBookmark[];
        };
        if (Array.isArray(data.customScenes)) {
          setScenes((prev) => {
            const existingIds = new Set(prev.map((s) => s.id));
            const merged = [...prev];
            for (const sc of data.customScenes!) {
              if (!sc.isPreset && !existingIds.has(sc.id)) merged.push(sc);
            }
            return merged;
          });
        }
        if (Array.isArray(data.effectBookmarks)) {
          setEffectBookmarks((prev) => {
            const existingIds = new Set(prev.map((b) => b.id));
            const merged = [...data.effectBookmarks!.filter((b) => !existingIds.has(b.id)), ...prev];
            return merged.slice(0, 30);
          });
        }
        if (Array.isArray(data.pinnedSceneIds)) {
          setPinnedSceneIds((prev) =>
            Array.from(new Set([...prev, ...data.pinnedSceneIds!.filter((id): id is string => typeof id === 'string')])),
          );
        }
        showNotice(t('Пресеты и закладки импортированы', 'Presets and bookmarks imported'));
      } catch {
        showNotice(t('Не удалось прочитать файл пресетов', 'Failed to read presets file'));
      }
    };
    reader.readAsText(file);
  };

  const handleImportQrPayload = (payload: QrSyncPayload) => {
    if (Array.isArray(payload.s)) {
      setScenes((prev) => {
        const ids = new Set(prev.map((x) => x.id));
        return [...prev, ...payload.s!.filter((x) => !x.isPreset && !ids.has(x.id))];
      });
    }
    if (Array.isArray(payload.p)) {
      setPinnedSceneIds((prev) => Array.from(new Set([...prev, ...payload.p!])));
    }
    if (Array.isArray(payload.b)) {
      setEffectBookmarks((prev) => {
        const ids = new Set(prev.map((x) => x.id));
        return [...payload.b!.filter((x) => !ids.has(x.id)), ...prev].slice(0, 30);
      });
    }
    if (Array.isArray(payload.g)) {
      setCustomGradients((prev) => {
        const ids = new Set(prev.map((x) => x.id));
        return [...prev, ...payload.g!.filter((x) => !x.isPreset && !ids.has(x.id))];
      });
    }
    if (Array.isArray(payload.sc)) {
      setSchedules((prev) => {
        const ids = new Set(prev.map((x) => x.id));
        return [...prev, ...payload.sc!.filter((x) => x && typeof x.id === 'string' && !ids.has(x.id))];
      });
    }
    showNotice(t('Настройки перенесены через QR', 'Settings transferred via QR'));
  };

  // --- Desktop keyboard shortcuts (Space power, Arrows brightness, 1-5 pinned scenes) ---
  const keyActionsRef = useRef({
    togglePower: () => handleMasterPower(!anySelectedOn),
    stepBrightness: (delta: number) =>
      handleBrightnessChange(Math.max(1, Math.min(100, activeBrightness + delta))),
    applyPinned: (index: number) => {
      const target = pinnedScenes[index];
      if (target) handleApplyScene(target);
    },
    hasSelected: selectedStrips.length > 0,
  });
  keyActionsRef.current = {
    togglePower: () => handleMasterPower(!anySelectedOn),
    stepBrightness: (delta: number) =>
      handleBrightnessChange(Math.max(1, Math.min(100, activeBrightness + delta))),
    applyPinned: (index: number) => {
      const target = pinnedScenes[index];
      if (target) handleApplyScene(target);
    },
    hasSelected: selectedStrips.length > 0,
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!keyActionsRef.current.hasSelected) return;

      if (e.code === 'Space') {
        if (target?.closest('button, a, [role="button"], [role="switch"]')) return;
        e.preventDefault();
        keyActionsRef.current.togglePower();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        keyActionsRef.current.stepBrightness(5);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        keyActionsRef.current.stepBrightness(-5);
      } else if (e.key >= '1' && e.key <= '5') {
        const idx = Number(e.key) - 1;
        keyActionsRef.current.applyPinned(idx);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSendRawHex = async (stripId: string, bytes: Uint8Array, rawHexLabel: string) => {
    const target = strips.find((s) => s.id === stripId);
    if (!target) return;
    const cmdLabel = t('Ручная HEX-команда', 'Manual HEX command');

    if (target.connectionType === 'virtual') {
      appendLog({
        stripId: target.id,
        stripName: target.name,
        protocol: target.protocol,
        commandLabel: cmdLabel,
        hex: rawHexLabel,
        encrypted: false,
        delivery: 'simulated',
      });
      showNotice(
        t(
          `Симуляция HEX отправлена в «${target.name}»`,
          `Simulated HEX sent to "${target.name}"`,
        ),
      );
      return;
    }

    try {
      const ok = await writeBytesToStrip(target.id, bytes, target.protocol);
      appendLog({
        stripId: target.id,
        stripName: target.name,
        protocol: target.protocol,
        commandLabel: cmdLabel,
        hex: rawHexLabel,
        encrypted: false,
        delivery: ok ? 'sent' : 'error',
        errorMessage: ok ? undefined : t('Лента не подключена.', 'Strip is not connected.'),
      });
      if (ok) {
        showNotice(
          t(`HEX-пакет отправлен в «${target.name}»`, `HEX packet sent to "${target.name}"`),
        );
      }
    } catch (err) {
      appendLog({
        stripId: target.id,
        stripName: target.name,
        protocol: target.protocol,
        commandLabel: cmdLabel,
        hex: rawHexLabel,
        encrypted: false,
        delivery: 'error',
        errorMessage: formatBluetoothError(err) || t('Ошибка отправки.', 'Send error.'),
      });
    }
  };

  const liveTranslationPreview: LiveTranslationItem[] = useMemo(() => {
    const uniqueProtocols = Array.from(new Set(selectedStrips.map((s) => s.protocol)));
    return uniqueProtocols.map((protocol) => {
      const sample = selectedStrips.find((s) => s.protocol === protocol);
      const mode = sample?.idealBrightnessMode;
      const pkt = !anySelectedOn
        ? encodePower(protocol, false)
        : activeEffect !== 'static'
          ? encodeEffect(protocol, activeEffect, activeColor, activeBrightness, activeSpeed, mode, {
              rainbowDirection: sample?.rainbowDirection,
              idealRainbowMultCode: sample?.idealRainbowMultCode,
              magicModeSubtype: sample?.magicModeSubtype,
              magicEffectCode: sample?.magicEffectCode,
              rgbOrder: sample?.rgbOrder,
            })
          : encodeColor(protocol, activeColor, activeBrightness, mode, sample?.rgbOrder);
      return {
        protocol,
        spec: PROTOCOL_SPECS[protocol],
        hex: bytesToHex(pkt.bytes),
        encrypted: pkt.encrypted,
      };
    });
  }, [
    selectedStrips,
    anySelectedOn,
    activeEffect,
    activeColor,
    activeBrightness,
    activeSpeed,
    activeRainbowDirection,
    activeRainbowMultCode,
    activeMagicSubtype,
    activeMagicEffectCode,
  ]);

  const navItems: ReadonlyArray<{ id: Exclude<AppTab, 'control'>; label: string; Icon: typeof Layers }> = [
    { id: 'devices', label: t('Устройства', 'Devices'), Icon: Layers },
    { id: 'schedules', label: t('Расписание', 'Schedules'), Icon: Clock },
    { id: 'scenes', label: t('Сцены', 'Scenes'), Icon: Sparkles },
    { id: 'protocols', label: t('Протоколы', 'Protocols'), Icon: Cpu },
  ];

  return (
    <div className="min-h-screen bg-[#0B0D12] text-[#F1F5F9] flex flex-col">
      {/* Clean 3-zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0B0D12]/90 backdrop-blur-md">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-3 md:gap-6">
          <button
            type="button"
            onClick={() => setActiveTab('devices')}
            className="text-base sm:text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
          >
            {t('СветоПульт', 'SvetoPult')}
          </button>

          <nav className="hidden md:flex items-center justify-center gap-6 text-sm font-medium">
            {navItems.map(({ id, label }) => {
              const isActive = activeTab === id || (id === 'devices' && activeTab === 'control');
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'border-slate-100 text-slate-100'
                      : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleLang}
              aria-label={t('Переключить язык на английский', 'Switch language to Russian')}
              className="px-2.5 py-1.5 rounded-lg border border-white/[0.12] bg-white/[0.04] text-[11px] font-mono font-semibold tracking-wider text-slate-200 hover:bg-white/[0.1] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {lang === 'ru' ? 'RU' : 'EN'}
            </button>
            <PWAInstallButton />
            {quickReconnectTarget && !isScanning && (
              <button
                type="button"
                disabled={reconnectingId === quickReconnectTarget.id}
                onClick={() => void handleReconnectStrip(quickReconnectTarget)}
                title={t(
                  `Подключить «${quickReconnectTarget.name}»`,
                  `Connect "${quickReconnectTarget.name}"`,
                )}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg text-xs font-medium border border-amber-400/35 bg-amber-500/15 text-amber-100 hover:bg-amber-500/25 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Link2 className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">
                  {reconnectingId === quickReconnectTarget.id
                    ? t('Связь...', 'Linking...')
                    : t('Подключить', 'Connect')}
                </span>
              </button>
            )}
            <button
              type="button"
              disabled={isScanning}
              onClick={() => {
                setActiveTab('devices');
                void handleScanBle();
              }}
              className="inline-flex items-center gap-2 px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-slate-100 text-[#0B0D12] hover:bg-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {isScanning ? (
                <BluetoothSearching className="w-4 h-4 shrink-0" />
              ) : (
                <Bluetooth className="w-4 h-4 shrink-0" />
              )}
              <span className="hidden sm:inline">
                {isScanning ? t('Поиск...', 'Scanning...') : t('Найти ленту', 'Scan strip')}
              </span>
              <span className="sm:hidden">
                {isScanning ? t('Поиск...', 'Scan...') : t('Поиск', 'Scan')}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 pt-6 pb-24 sm:pt-8 md:pb-8">
        {notice && (
          <div
            role="status"
            className="mb-5 rounded-xl border border-white/[0.12] bg-[#161B26] px-4 py-2.5 text-sm text-slate-200 flex items-center justify-between gap-4"
          >
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-xs text-slate-400 hover:text-slate-200 whitespace-nowrap"
            >
              {t('Скрыть', 'Dismiss')}
            </button>
          </div>
        )}

        {activeTab === 'devices' && (
          <DevicesHome
            strips={strips}
            isScanning={isScanning}
            scanError={scanError}
            reconnectingId={reconnectingId}
            autoOpenLast={autoOpenLast}
            hapticsEnabled={hapticsEnabled}
            keepAliveActive={keepAliveActive}
            onToggleAutoOpenLast={handleToggleAutoOpenLast}
            onToggleHapticsEnabled={setHapticsEnabled}
            onToggleKeepAliveActive={setKeepAliveActive}
            onScan={handleScanBle}
            onOpenStrip={handleOpenStrip}
            onOpenGroup={handleOpenGroup}
            onTogglePower={handleToggleSinglePower}
            onToggleRoomPower={handleToggleRoomPower}
            onRoomBrightnessChange={handleRoomBrightnessChange}
            onTurnOffAll={handleTurnOffAll}
            onReconnect={handleReconnectStrip}
            onOpenSettings={(strip) => setSettingsStripId(strip.id)}
            onDisconnectAll={handleDisconnectAllBle}
            onLoadDemo={handleLoadDemo}
            onClearDemo={handleClearDemo}
          />
        )}

        {activeTab === 'control' && (
          <ControlView
            strips={strips}
            selectedStrips={selectedStrips}
            activeColor={activeColor}
            activeBrightness={activeBrightness}
            activeEffect={activeEffect}
            activeSpeed={activeSpeed}
            activeRainbowDirection={activeRainbowDirection}
            activeRainbowMultCode={activeRainbowMultCode}
            activeIdealMultMode={activeIdealMultMode}
            activeMagicSubtype={activeMagicSubtype}
            activeMagicEffectCode={activeMagicEffectCode}
            hasSelectedIdealT2={hasSelectedIdealT2}
            hasSelectedMagic={hasSelectedMagic}
            anySelectedOn={anySelectedOn}
            allSelected={allSelected}
            hexDraft={hexDraft}
            favoriteColors={favoriteColors}
            effectBookmarks={effectBookmarks}
            pinnedScenes={pinnedScenes}
            customGradients={customGradients}
            activeGradientId={activeGradientId}
            smoothTransitionMs={smoothTransitionMs}
            playlist={playlist}
            playlistRemainingSec={playlistRemainingSec}
            compactMode={compactMode}
            sleepTimer={sleepTimer}
            remainingSeconds={remainingSeconds}
            reconnectingId={reconnectingId}
            liveTranslationPreview={liveTranslationPreview}
            onNavigate={setActiveTab}
            onOpenSettings={setSettingsStripId}
            onToggleCompactMode={() => setCompactMode((v) => !v)}
            onApplyScene={handleApplyScene}
            onStopPlaylist={handleStopPlaylist}
            onSmoothTransitionChange={setSmoothTransitionMs}
            onPlayGradient={handlePlayGradient}
            onStopGradient={handleStopGradient}
            onSaveGradient={handleSaveGradient}
            onDeleteGradient={handleDeleteGradient}
            onOpenQrSync={() => setQrSyncOpen(true)}
            onCopyToAllStrips={handleCopyToAllStrips}
            onMasterPower={handleMasterPower}
            onReconnectStrip={handleReconnectStrip}
            onToggleSelectAll={handleToggleSelectAll}
            onToggleSelectStrip={handleToggleSelectStrip}
            onColorChange={handleColorChange}
            onHexCommit={handleHexCommit}
            onSaveFavoriteColor={handleSaveFavoriteColor}
            onRemoveFavoriteColor={handleRemoveFavoriteColor}
            onBrightnessChange={handleBrightnessChange}
            onEffectChange={handleEffectChange}
            onSpeedChange={handleSpeedChange}
            onRainbowDirectionChange={handleRainbowDirectionChange}
            onRainbowMultCodeChange={handleRainbowMultCodeChange}
            onRainbowFormatChange={handleRainbowFormatChange}
            onMagicSubtypeChange={handleMagicSubtypeChange}
            onMagicEffectCodeChange={handleMagicEffectCodeChange}
            onSaveBookmark={handleSaveBookmark}
            onRenameBookmark={handleRenameBookmark}
            onApplyBookmark={handleApplyBookmark}
            onDeleteBookmark={handleDeleteBookmark}
            onExportPresets={handleExportPresets}
            onImportPresets={handleImportPresets}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
            onStartSleepTimer={handleStartSleepTimer}
            onCancelSleepTimer={handleCancelSleepTimer}
            onMusicBeatFrame={handleMusicBeatFrame}
          />
        )}

        {activeTab === 'schedules' && (
          <SchedulesView
            strips={strips}
            scenes={scenes}
            schedules={schedules}
            sleepTimer={sleepTimer}
            remainingSeconds={remainingSeconds}
            sunrise={sunrise}
            sunriseRemainingSeconds={sunriseRemainingSeconds}
            currentColor={activeColor}
            onUpsertSchedule={handleUpsertSchedule}
            onSyncAllClocks={handleSyncAllClocks}
            onStartSleepTimer={handleStartSleepTimer}
            onCancelSleepTimer={handleCancelSleepTimer}
            onStartSunrise={handleStartSunrise}
            onCancelSunrise={handleCancelSunrise}
          />
        )}

        {activeTab === 'scenes' && (
          <ScenesView
            scenes={scenes}
            pinnedSceneIds={pinnedSceneIds}
            playlistSceneIds={playlistSceneIds}
            playlist={playlist}
            playlistRemainingSec={playlistRemainingSec}
            selectedCount={selectedStrips.length || strips.length}
            currentColor={activeColor}
            currentBrightness={activeBrightness}
            currentEffect={activeEffect}
            currentSpeed={activeSpeed}
            currentProtocol={primaryStrip?.protocol}
            currentRainbowDirection={activeRainbowDirection}
            currentIdealMultCode={activeRainbowMultCode}
            currentMagicSubtype={activeMagicSubtype}
            currentMagicEffectCode={activeMagicEffectCode}
            onApplyScene={handleApplyScene}
            onSaveScene={handleSaveScene}
            onUpdateScene={handleUpdateScene}
            onTogglePinScene={handleTogglePinScene}
            onTogglePlaylistScene={handleTogglePlaylistScene}
            onStartPlaylist={handleStartPlaylist}
            onStopPlaylist={handleStopPlaylist}
            onOpenQrSync={() => setQrSyncOpen(true)}
            onDeleteScene={handleDeleteScene}
          />
        )}

        {activeTab === 'protocols' && (
          <Suspense
            fallback={
              <div className="py-12 text-center text-sm text-slate-400">
                {t('Загрузка...', 'Loading...')}
              </div>
            }
          >
            <ProtocolsView
              strips={strips}
              logs={logs}
              onClearLogs={() => setLogs([])}
              onSendRawHex={handleSendRawHex}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
            />
          </Suspense>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label={t('Основная навигация', 'Primary navigation')}
        className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-white/[0.08] bg-[#0B0D12]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-4 h-16">
          {navItems.map(({ id, label, Icon }) => {
            const isActive = activeTab === id || (id === 'devices' && activeTab === 'control');
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                  isActive ? 'text-slate-100' : 'text-slate-500 active:text-slate-300'
                }`}
              >
                <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.25]' : 'stroke-[1.75]'}`} />
                <span className="truncate max-w-full px-1">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <DeviceSettingsModal
        strip={settingsStrip}
        isReconnecting={Boolean(settingsStrip && reconnectingId === settingsStrip.id)}
        onClose={() => setSettingsStripId(null)}
        onRename={handleRenameStrip}
        onUpdateRoom={handleUpdateStripRoom}
        onUpdateProtocol={handleUpdateStripProtocol}
        onUpdateRgbOrder={handleUpdateRgbOrder}
        onUpdateWhiteBalance={handleUpdateWhiteBalance}
        onTestChannelColor={handleTestChannelColor}
        onUpdateIdealBrightnessMode={handleUpdateIdealBrightnessMode}
        onUpdateAutoRestore={handleUpdateAutoRestore}
        onReconnect={handleReconnectStrip}
        onDisconnect={handleDisconnectStrip}
        onRemove={handleRemoveStrip}
        onTestIdealCommand={handleTestIdealCommand}
      />

      {qrSyncOpen && (
        <Suspense fallback={null}>
          <QrSyncModal
            open={qrSyncOpen}
            customScenes={scenes.filter((s) => !s.isPreset)}
            pinnedSceneIds={pinnedSceneIds}
            effectBookmarks={effectBookmarks}
            customGradients={customGradients}
            schedules={schedules}
            onClose={() => setQrSyncOpen(false)}
            onImportPayload={handleImportQrPayload}
          />
        </Suspense>
      )}
    </div>
  );
}
