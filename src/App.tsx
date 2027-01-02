import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LogOut, Sparkles } from 'lucide-react';
import type {
  AppTab,
  CustomGradientPreset,
  EffectBookmark,
  EffectId,
  IdealBrightnessMode,
  IdealMultMode,
  LedScene,
  LedStrip,
  ProtocolId,
  RGB,
  RainbowDirection,
  RgbOrder,
  ScenePlaylistState,
  ScheduleItem,
  WhiteBalance,
} from './types';
import {
  PROTOCOL_SPECS,
  RAINBOW_PALETTE_BYTES,
  bytesToHex,
  encodeBrightness,
  encodeColor,
  encodeEffect,
  encodeIdealLightCommand,
  encodeIdealMultEffect,
  encodeIdealMultHeader,
  encodePower,
  encodeSpeed,
  encodeSyncClock,
  supportsHardwareClock,
} from './protocols/encoders';
import {
  connectBleStrip,
  disconnectAllBleStrips,
  disconnectBleStrip,
  formatBluetoothError,
  sendIdealRainbowPalette,
  writeBytesToStrip,
} from './protocols/webBluetooth';
import { getStripCapabilities } from './drivers/registry';
import { getWledPowerOffEpoch, wledDriver } from './drivers/wledDriver';
import {
  buildWledBrightnessPayload,
  buildWledColorPayload,
  buildWledEffectPayload,
  buildWledPowerPayload,
  buildWledSpeedPayload,
  extractStripStateFromWled,
  probeWledDevice,
} from './drivers/wledClient';
import {
  applyWhiteBalance,
  hexToRgb,
  lerpRgb,
  rgbToHex,
  sanitizeWhiteBalance,
} from './utils/color';
import {
  DEMO_STRIPS_TEMPLATE,
  formatHexByte,
  loadAutoOpenLast,
  loadInitialStrips,
  loadLastStripId,
  saveLastStripId,
  saveStripsToStorage,
} from './utils/storage';
import { attachWifi } from './utils/backup';
import { buildLiveTranslationPreview } from './utils/packetPreview';
import { triggerHaptic } from './utils/haptics';
import { useWakeLock } from './hooks/useWakeLock';
import { usePersistentSettings } from './hooks/usePersistentSettings';
import { useStripTransport } from './hooks/useStripTransport';
import { useAutomation } from './hooks/useAutomation';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { useImportExport } from './hooks/useImportExport';
import { useTheme } from './hooks/useTheme';
import {
  useGradientFlow,
  usePlaylistRunner,
  useSpectrumFlow,
} from './hooks/useBackgroundEffects';
import {
  IDEAL_MULT_LABELS,
  MAGIC_CLASSIC_LABELS,
  PRESET_SCENE_TEXT,
  localizeDefaultText,
  useLanguage,
} from './i18n';
import { ControlView } from './components/ControlView';
import { DevicesHome } from './components/DevicesHome';
import { DeviceSettingsModal, type IdealTestVariant } from './components/DeviceSettingsModal';
import { AppHeader, BottomNav } from './components/AppShellChrome';
import { SwUpdateBanner } from './components/SwUpdateBanner';

import type { SceneDraft } from './components/ScenesView';

const QrSyncModal = lazy(() =>
  import('./components/QrSyncModal').then((m) => ({ default: m.QrSyncModal })),
);
const ProtocolsView = lazy(() =>
  import('./components/ProtocolsView').then((m) => ({ default: m.ProtocolsView })),
);
const SchedulesView = lazy(() =>
  import('./components/SchedulesView').then((m) => ({ default: m.SchedulesView })),
);
const ScenesView = lazy(() =>
  import('./components/ScenesView').then((m) => ({ default: m.ScenesView })),
);
const WifiWledModal = lazy(() =>
  import('./components/WifiWledModal').then((m) => ({ default: m.WifiWledModal })),
);
const ManualDeviceModal = lazy(() =>
  import('./components/ManualDeviceModal').then((m) => ({ default: m.ManualDeviceModal })),
);

export default function App() {
  const { lang, t } = useLanguage();
  const { isDark, toggleTheme } = useTheme();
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
  const {
    autoOpenLast,
    setAutoOpenLast,
    compactMode,
    setCompactMode,
    hapticsEnabled,
    setHapticsEnabled,
    keepAliveActive,
    setKeepAliveActive,
    scenes,
    setScenes,
    pinnedSceneIds,
    setPinnedSceneIds,
    schedules,
    setSchedules,
    favoriteColors,
    setFavoriteColors,
    effectBookmarks,
    setEffectBookmarks,
    customGradients,
    setCustomGradients,
    smoothTransitionMs,
    setSmoothTransitionMs,
    playlistSceneIds,
    setPlaylistSceneIds,
  } = usePersistentSettings(initialSetup.autoOpen);
  const [activeGradientId, setActiveGradientId] = useState<string | null>(null);
  const [playlist, setPlaylist] = useState<ScenePlaylistState | null>(null);
  const [playlistRemainingSec, setPlaylistRemainingSec] = useState(0);
  const [qrSyncOpen, setQrSyncOpen] = useState(false);
  const [wifiModalOpen, setWifiModalOpen] = useState(false);
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [settingsStripId, setSettingsStripId] = useState<string | null>(null);
  const [reconnectingId, setReconnectingId] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [hexDraft, setHexDraft] = useState('#FF8430');
  const [notice, setNotice] = useState<string | null>(null);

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

  const {
    logs,
    setLogs,
    appendLog,
    dispatchToStrips,
    scheduleDispatch,
    cancelPendingDispatches,
    clearStripDispatchSlots,
    scheduleRestoreState,
    restoreStripAfterConnect,
    fadeTimerRef,
    restoreLightTimersRef,
    sceneSpeedTimerRef,
    sunriseStartTimersRef,
  } = useStripTransport(langRef);

  const {
    sleepTimer,
    remainingSeconds,
    sunrise,
    sunriseRemainingSeconds,
    handleStartSleepTimer,
    handleCancelSleepTimer,
    handleStartSunrise,
    handleCancelSunrise,
    handleSyncAllClocks,
    handleUpsertSchedule,
  } = useAutomation({
    schedules,
    stripsRef,
    scenesRef,
    langRef,
    sunriseStartTimersRef,
    setStrips,
    setSchedules,
    dispatchToStrips,
    scheduleRestoreState,
    showNotice,
  });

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

  const selectedStrips = useMemo(() => strips.filter((s) => s.selected), [strips]);
  const primaryStrip = selectedStrips[0] ?? strips[0] ?? null;
  const settingsStrip = useMemo(
    () => (settingsStripId ? strips.find((s) => s.id === settingsStripId) ?? null : null),
    [strips, settingsStripId],
  );

  const activeColor: RGB = useMemo(
    () => primaryStrip?.color ?? { r: 255, g: 132, b: 48 },
    [primaryStrip?.color],
  );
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
  const hasSelectedIdealT2 = selectedStrips.some(
    (s) => s.connectionType !== 'wifi' && getStripCapabilities(s).multEffect,
  );
  const hasSelectedMagic = selectedStrips.some(
    (s) => s.connectionType !== 'wifi' && getStripCapabilities(s).magicSubtypes,
  );
  const anySelectedOn = selectedStrips.some((s) => s.power);
  const allSelected = strips.length > 0 && selectedStrips.length === strips.length;

  const quickReconnectTarget = useMemo(() => {
    const selectedOffline = selectedStrips.find(
      (s) => (s.connectionType === 'ble' || s.connectionType === 'wifi') && !s.connected,
    );
    if (selectedOffline) return selectedOffline;
    return (
      strips.find((s) => (s.connectionType === 'ble' || s.connectionType === 'wifi') && !s.connected) ??
      null
    );
  }, [selectedStrips, strips]);

  const activeR = activeColor.r;
  const activeG = activeColor.g;
  const activeB = activeColor.b;
  useEffect(() => {
    setHexDraft(rgbToHex({ r: activeR, g: activeG, b: activeB }));
  }, [activeR, activeG, activeB]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) {
        window.clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = null;
      }
      if (bgDisconnectTimerRef.current) {
        window.clearTimeout(bgDisconnectTimerRef.current);
        bgDisconnectTimerRef.current = null;
      }
    };
  }, []);

  // Sync live state of saved Wi-Fi WLED controllers once on startup (epoch-guarded).
  useEffect(() => {
    let cancelled = false;
    const wifiStrips = stripsRef.current.filter(
      (s) => s.connectionType === 'wifi' && Boolean(s.wifiUrl),
    );
    if (wifiStrips.length === 0) return;

    void Promise.allSettled(
      wifiStrips.map(async (strip) => {
        const epochBefore = getWledPowerOffEpoch(strip.id);
        const liveState = await wledDriver.queryState?.(strip);
        if (cancelled || !liveState) return;
        if (getWledPowerOffEpoch(strip.id) !== epochBefore) return;
        setStrips((prev) =>
          prev.map((s) => (s.id === strip.id ? { ...s, connected: true, ...liveState } : s)),
        );
      }),
    );

    return () => {
      cancelled = true;
    };
  }, []);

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

      const prevStrips = stripsRef.current;
      const existing = prevStrips.find(
        (s) => s.bleDeviceId === res.bleDeviceId || s.id === res.id,
      );
      const others = prevStrips
        .filter((s) => s.id !== existing?.id && s.id !== res.id)
        .map((s) => ({ ...s, selected: false }));
      const nextStrips: LedStrip[] = existing
        ? [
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
          ]
        : [newStrip, ...others];
      setStrips(nextStrips);
      saveStripsToStorage(nextStrips);

      saveLastStripId(res.id);
      setActiveTab('control');
      const clockPkt = supportsHardwareClock(res.protocol)
        ? encodeSyncClock(res.protocol, new Date())
        : null;
      if (clockPkt) {
        const loggedStripName = existing?.name ?? newStrip.name;
        void writeBytesToStrip(res.id, clockPkt.bytes, res.protocol)
          .then((ok) => {
            appendLog({
              stripId: res.id,
              stripName: loggedStripName,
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
              stripName: loggedStripName,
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
      if (existing && existing.autoRestoreOnConnect !== false) {
        restoreStripAfterConnect({
          ...existing,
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
    const demoItems = DEMO_STRIPS_TEMPLATE.map((s) => ({
      ...s,
      name: localizeDefaultText(s.name, langRef.current),
      room: localizeDefaultText(s.room, langRef.current),
    }));
    setStrips((prev) => {
      const existingReal = prev.filter((s) => s.connectionType !== 'virtual');
      if (existingReal.length === 0) return demoItems;
      const existingIds = new Set(prev.map((s) => s.id));
      const newDemos = demoItems
        .filter((d) => !existingIds.has(d.id))
        .map((d) => ({ ...d, selected: false }));
      return newDemos.length > 0 ? [...prev, ...newDemos] : prev;
    });
    setScanError(null);
    showNotice(
      t('Добавлены 3 демо-ленты для проверки интерфейса', 'Added 3 demo strips to preview the interface'),
    );
  };

  const handleClearDemo = () => {
    const prevAll = stripsRef.current;
    const removedIds = new Set(
      prevAll.filter((s) => s.connectionType === 'virtual').map((s) => s.id),
    );
    for (const id of removedIds) {
      clearStripDispatchSlots(id);
    }
    const remaining = prevAll.filter((s) => s.connectionType !== 'virtual');
    setStrips(remaining);
    if (settingsStripId && removedIds.has(settingsStripId)) {
      setSettingsStripId(null);
    }
    const lastId = loadLastStripId();
    if (lastId && removedIds.has(lastId)) {
      saveLastStripId(remaining[0]?.id ?? null);
    }
    setActiveTab('devices');
    showNotice(t('Вы вышли из демо-режима', 'Exited demo mode'));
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

  const handleOpenRoom = (room: string) => {
    const targetRoom = room.trim();
    setStrips((prev) => prev.map((s) => ({ ...s, selected: s.room.trim() === targetRoom })));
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
    if (!nextPower) {
      clearStripDispatchSlots(id);
    }
    setStrips((prev) => prev.map((s) => (s.id === id ? { ...s, power: nextPower } : s)));
    void dispatchToStrips([{ ...target, power: nextPower }], (s) =>
      attachWifi(s, encodePower(target.protocol, nextPower), buildWledPowerPayload(nextPower)),
    );
    if (nextPower && target.connectionType !== 'wifi') {
      scheduleRestoreState([{ ...target, power: true }]);
    }
  };

  const handleToggleRoomPower = (room: string, nextPower: boolean) => {
    const targets = stripsRef.current.filter((s) => s.room.trim() === room);
    if (targets.length === 0) return;
    tapHaptic(12);
    if (!nextPower) {
      for (const target of targets) clearStripDispatchSlots(target.id);
    }
    setStrips((prev) =>
      prev.map((s) => (s.room.trim() === room ? { ...s, power: nextPower } : s)),
    );
    void dispatchToStrips(targets, (s) =>
      attachWifi(s, encodePower(s.protocol, nextPower), buildWledPowerPayload(nextPower)),
    );
    if (nextPower) {
      const bleTargets = targets.filter((s) => s.connectionType !== 'wifi');
      if (bleTargets.length > 0) {
        scheduleRestoreState(bleTargets.map((s) => ({ ...s, power: true })));
      }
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
    scheduleDispatch(
      targets,
      (s) =>
        attachWifi(
          s,
          encodeBrightness(s.protocol, brightness, s.color, s.idealBrightnessMode, s.rgbOrder),
          buildWledBrightnessPayload(brightness),
        ),
      { channel: 'room-brightness', silentLog: true },
    );
  };

  const handleStripBrightnessChange = (id: string, brightness: number) => {
    const target = stripsRef.current.find((s) => s.id === id);
    if (!target) return;
    setStrips((prev) =>
      prev.map((s) => (s.id === id ? { ...s, brightness, power: true } : s)),
    );
    scheduleDispatch(
      [target],
      (s) =>
        attachWifi(
          s,
          encodeBrightness(s.protocol, brightness, s.color, s.idealBrightnessMode, s.rgbOrder),
          buildWledBrightnessPayload(brightness),
        ),
      { channel: 'strip-brightness', silentLog: true },
    );
  };

  const handleMasterPower = (nextPower: boolean, explicitTargets?: LedStrip[]) => {
    const targets = explicitTargets ?? stripsRef.current.filter((s) => s.selected);
    if (targets.length === 0) return;
    const targetIds = new Set(targets.map((t) => t.id));
    tapHaptic(12);
    if (!nextPower) {
      for (const target of targets) clearStripDispatchSlots(target.id);
    }
    setStrips((prev) =>
      prev.map((s) =>
        targetIds.has(s.id) ? { ...s, power: nextPower, ...(explicitTargets ? { selected: true } : {}) } : s,
      ),
    );
    void dispatchToStrips(targets, (s) =>
      attachWifi(s, encodePower(s.protocol, nextPower), buildWledPowerPayload(nextPower)),
    );
    if (nextPower) {
      const bleTargets = targets.filter((t) => t.connectionType !== 'wifi');
      if (bleTargets.length > 0) {
        scheduleRestoreState(bleTargets.map((t) => ({ ...t, power: true })));
      }
    }
  };

  const handleTurnOffAll = () => {
    const poweredOn = stripsRef.current.filter((s) => s.power);
    if (poweredOn.length === 0) return;
    tapHaptic(16);
    for (const target of poweredOn) clearStripDispatchSlots(target.id);
    setStrips((prev) => prev.map((s) => (s.power ? { ...s, power: false } : s)));
    void dispatchToStrips(poweredOn, (s) =>
      attachWifi(s, encodePower(s.protocol, false), buildWledPowerPayload(false)),
    );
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

  const handleColorChange = (rgb: RGB, explicitTargets?: LedStrip[]) => {
    const targets = explicitTargets ?? stripsRef.current.filter((s) => s.selected);
    if (targets.length === 0) return;
    const targetIds = new Set(targets.map((t) => t.id));
    if (fadeTimerRef.current) {
      window.clearInterval(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
    setActiveGradientId(null);
    setStrips((prev) =>
      prev.map((s) =>
        targetIds.has(s.id)
          ? { ...s, color: rgb, power: true, effect: 'static', ...(explicitTargets ? { selected: true } : {}) }
          : s,
      ),
    );
    scheduleDispatch(
      targets,
      (s) => {
        const calibrated = applyWhiteBalance(rgb, s.whiteBalance);
        return attachWifi(
          s,
          encodeColor(s.protocol, calibrated, s.brightness, s.idealBrightnessMode, s.rgbOrder),
          buildWledColorPayload(calibrated, s.brightness),
        );
      },
      { channel: 'color', silentLog: true },
    );
    const needLightFollowup = targets.filter(
      (s) =>
        s.connectionType !== 'wifi' &&
        (s.protocol === 'ideal-t1' ||
          (s.protocol === 'ideal-t2' && (s.idealBrightnessMode ?? 'light') === 'light')),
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

  const handleBrightnessChange = (brightness: number, explicitTargets?: LedStrip[]) => {
    const targets = explicitTargets ?? stripsRef.current.filter((s) => s.selected);
    if (targets.length === 0) return;
    const targetIds = new Set(targets.map((t) => t.id));
    setStrips((prev) =>
      prev.map((s) =>
        targetIds.has(s.id)
          ? { ...s, brightness, power: true, ...(explicitTargets ? { selected: true } : {}) }
          : s,
      ),
    );
    scheduleDispatch(
      targets,
      (s) =>
        attachWifi(
          s,
          encodeBrightness(s.protocol, brightness, s.color, s.idealBrightnessMode, s.rgbOrder),
          buildWledBrightnessPayload(brightness),
        ),
      { channel: 'brightness', silentLog: true },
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
          attachWifi(
            s,
            encodeEffect(s.protocol, 'rainbow-wave', s.color, s.brightness, s.speed, s.idealBrightnessMode, {
              rainbowDirection: overrides?.direction ?? s.rainbowDirection,
              idealRainbowMultCode: overrides?.multCode ?? s.idealRainbowMultCode,
              magicModeSubtype: overrides?.magicModeSubtype ?? s.magicModeSubtype,
              magicEffectCode: overrides?.magicEffectCode ?? s.magicEffectCode,
              rgbOrder: s.rgbOrder,
            }),
            buildWledEffectPayload('rainbow-wave', s.speed, s.brightness),
          ),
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
      attachWifi(
        s,
        encodeEffect(s.protocol, effect, s.color, s.brightness, s.speed, s.idealBrightnessMode, {
          rainbowDirection: s.rainbowDirection,
          idealRainbowMultCode: s.idealRainbowMultCode,
          magicModeSubtype: s.magicModeSubtype,
          magicEffectCode: s.magicEffectCode,
          rgbOrder: s.rgbOrder,
        }),
        buildWledEffectPayload(effect, s.speed, s.brightness, s.color),
      ),
    );
    const needLightFollowup = targets.filter(
      (s) =>
        s.connectionType !== 'wifi' &&
        (s.protocol === 'ideal-t1' ||
          (s.protocol === 'ideal-t2' && (s.idealBrightnessMode ?? 'light') === 'light')),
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
      scheduleDispatch(
        hwSpeedTargets,
        (s) =>
          attachWifi(
            s,
            encodeSpeed(s.protocol, speed, s.effect, {
              rainbowDirection: s.rainbowDirection,
              idealRainbowMultCode: s.idealRainbowMultCode,
            }),
            buildWledSpeedPayload(speed),
          ),
        { channel: 'speed', silentLog: true },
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
  const { reset: resetSpectrumFlow } = useSpectrumFlow({
    active: hasSpectrumActive,
    stripsRef,
    setStrips,
    dispatchToStrips,
  });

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
      scheduleDispatch(
        [{ ...target, whiteBalance: clean }],
        (s) =>
          encodeColor(
            s.protocol,
            applyWhiteBalance(s.color, clean),
            s.brightness,
            s.idealBrightnessMode,
            s.rgbOrder,
          ),
        { channel: 'white-balance', silentLog: true },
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
    const target = stripsRef.current.find((s) => s.id === id);
    clearStripDispatchSlots(id);
    if (target?.connectionType !== 'wifi') {
      disconnectBleStrip(id);
    }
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
      target?.connectionType === 'wifi'
        ? t('Wi-Fi контроллер отмечен как отключённый', 'Wi-Fi controller marked offline')
        : t(
            'Лента отключена — можно управлять из родного приложения',
            'Strip disconnected — you can use the native app now',
          ),
    );
  };

  const handleDisconnectAllBle = () => {
    cancelPendingDispatches();
    disconnectAllBleStrips();
    resetSpectrumFlow();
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
        resetSpectrumFlow();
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
      resetSpectrumFlow();
      disconnectAllBleStrips();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      clearBgDisconnectTimer();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [cancelPendingDispatches, resetSpectrumFlow]);

  const handleAddWledStrip = (payload: {
    name: string;
    room: string;
    baseUrl: string;
    version?: string;
    ledCount?: number;
    initialPower?: boolean;
    initialBrightness?: number;
    initialColor?: RGB;
    verified?: boolean;
  }) => {
    const id = `wled-${Date.now()}`;
    const isVerified = payload.verified !== false;
    const newStrip: LedStrip = {
      id,
      name: payload.name,
      room: payload.room,
      protocol: 'lotus',
      connectionType: 'wifi',
      wifiProtocol: 'wled',
      wifiUrl: payload.baseUrl,
      wifiVersion: payload.version,
      wifiLedCount: payload.ledCount,
      connected: isVerified,
      selected: true,
      power: payload.initialPower ?? true,
      color: payload.initialColor ?? { r: 255, g: 132, b: 48 },
      brightness: payload.initialBrightness ?? 80,
      effect: 'static',
      speed: 45,
      autoRestoreOnConnect: true,
    };
    const nextStrips = [...stripsRef.current, newStrip];
    setStrips(nextStrips);
    saveStripsToStorage(nextStrips);
    saveLastStripId(id);
    showNotice(
      isVerified
        ? t(`Добавлен WLED: ${newStrip.name}`, `Added WLED: ${newStrip.name}`)
        : t(
            `Сохранён WLED: ${newStrip.name} (проверить можно позже)`,
            `Saved WLED: ${newStrip.name} (test connection later)`,
          ),
    );
  };

  const handleAddManualStrip = (payload: {
    name: string;
    room: string;
    connectionType: LedStrip['connectionType'];
    protocol: ProtocolId;
    wifiUrl?: string;
  }) => {
    const isWifi = payload.connectionType === 'wifi';
    const isVirtual = payload.connectionType === 'virtual';
    const id = `${isWifi ? 'wled' : isVirtual ? 'virt' : 'ble'}-${Date.now()}`;
    const newStrip: LedStrip = {
      id,
      name: payload.name,
      room: payload.room,
      protocol: isWifi ? 'lotus' : payload.protocol,
      connectionType: payload.connectionType,
      ...(isWifi && payload.wifiUrl ? { wifiProtocol: 'wled' as const, wifiUrl: payload.wifiUrl } : {}),
      connected: isVirtual,
      selected: true,
      power: true,
      color: { r: 255, g: 132, b: 48 },
      brightness: 80,
      effect: 'static',
      speed: 45,
      rgbOrder: 'RGB',
      idealBrightnessMode: payload.protocol === 'ideal-t2' ? 'light' : undefined,
      magicModeSubtype: 3,
      magicEffectCode: 0x8a,
      autoRestoreOnConnect: true,
    };
    const nextStrips = [...stripsRef.current, newStrip];
    setStrips(nextStrips);
    saveStripsToStorage(nextStrips);
    saveLastStripId(id);
    showNotice(t(`Устройство сохранено: ${newStrip.name}`, `Device saved: ${newStrip.name}`));
  };

  const handleReconnectStrip = async (strip: LedStrip) => {
    if (strip.connectionType === 'wifi') {
      if (!strip.wifiUrl) return;
      setReconnectingId(strip.id);
      const epochBefore = getWledPowerOffEpoch(strip.id);
      try {
        const res = await probeWledDevice(strip.wifiUrl);
        if (!res.ok) {
          setStrips((prev) =>
            prev.map((s) => (s.id === strip.id ? { ...s, connected: false } : s)),
          );
          showNotice(langRef.current === 'en' ? res.messageEn : res.messageRu);
          return;
        }
        const canApplyLiveState = getWledPowerOffEpoch(strip.id) === epochBefore;
        const liveState = canApplyLiveState ? extractStripStateFromWled(res.state) : null;
        setStrips((prev) =>
          prev.map((s) =>
            s.id === strip.id
              ? {
                  ...s,
                  connected: true,
                  wifiVersion: res.info.ver ?? s.wifiVersion,
                  wifiLedCount: res.info.leds?.count ?? s.wifiLedCount,
                  ...(liveState ?? {}),
                }
              : s,
          ),
        );
        showNotice(t(`WLED в сети: ${strip.name}`, `WLED online: ${strip.name}`));
      } finally {
        setReconnectingId(null);
      }
      return;
    }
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
    clearStripDispatchSlots(id);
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
        const prevTimer = restoreLightTimersRef.current.get(strip.id);
        if (prevTimer !== undefined) window.clearTimeout(prevTimer);
        const timerId = window.setTimeout(() => {
          restoreLightTimersRef.current.delete(strip.id);
          void dispatchToStrips([{ ...strip, protocol: 'ideal-t2' }], () =>
            encodeIdealLightCommand(strip.brightness),
          );
        }, 120);
        restoreLightTimersRef.current.set(strip.id, timerId);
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
      const prevTimer = restoreLightTimersRef.current.get(strip.id);
      if (prevTimer !== undefined) window.clearTimeout(prevTimer);
      const timerId = window.setTimeout(() => {
        restoreLightTimersRef.current.delete(strip.id);
        void dispatchToStrips([{ ...strip, protocol }], () =>
          encodeBrightness('ideal-t1', strip.brightness, { r: 255, g: 0, b: 0 }),
        );
      }, 120);
      restoreLightTimersRef.current.set(strip.id, timerId);
    }
    showNotice(t(`Тест отправлен: ${pkt.commandLabel}`, `Test sent: ${pkt.commandLabel}`));
  };

  // --- Unified Scenes, Scene Editor, Playlists & Gradient Palettes ---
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
            ? { ...s, power: true, effect: 'static' as const, speed: scene.speed }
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
              effect: 'static' as const,
              color: lerpRgb(st.color, scene.color, k),
              brightness: Math.round(st.brightness + (scene.brightness - st.brightness) * k),
            };
          }),
        );
        void dispatchToStrips(
          targets,
          (s) => {
            const st = startMap.get(s.id) ?? { color: s.color, brightness: s.brightness };
            const col = applyWhiteBalance(lerpRgb(st.color, scene.color, k), s.whiteBalance);
            const brt = Math.round(st.brightness + (scene.brightness - st.brightness) * k);
            return attachWifi(
              s,
              encodeColor(s.protocol, col, brt, s.idealBrightnessMode, s.rgbOrder),
              buildWledColorPayload(col, brt),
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

      void dispatchToStrips(targets, (s) => {
        const calibrated = applyWhiteBalance(scene.color, s.whiteBalance);
        if (scene.effect === 'static') {
          return attachWifi(
            s,
            encodeColor(s.protocol, calibrated, scene.brightness, s.idealBrightnessMode, s.rgbOrder),
            buildWledColorPayload(calibrated, scene.brightness),
          );
        }
        return attachWifi(
          s,
          encodeEffect(s.protocol, scene.effect, calibrated, scene.brightness, scene.speed, s.idealBrightnessMode, {
            rainbowDirection: scene.rainbowDirection ?? s.rainbowDirection,
            idealRainbowMultCode: scene.idealRainbowMultCode ?? s.idealRainbowMultCode,
            magicModeSubtype: scene.magicModeSubtype ?? s.magicModeSubtype,
            magicEffectCode: scene.magicEffectCode ?? s.magicEffectCode,
            rgbOrder: s.rgbOrder,
          }),
          buildWledEffectPayload(scene.effect, scene.speed, scene.brightness, calibrated),
        );
      });

      if (scene.effect !== 'static' && scene.effect !== 'spectrum-flow') {
        const needSpeed = targets.filter(
          (s) =>
            s.connectionType !== 'wifi' &&
            (s.protocol === 'lotus' || s.protocol === 'magic' || s.protocol === 'ideal-t1'),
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
  };

  const handleSaveScene = (draft: SceneDraft) => {
    const newScene: LedScene = {
      id: `scene-${Date.now()}`,
      name: draft.name,
      description: draft.description,
      color: draft.color,
      brightness: draft.brightness,
      effect: draft.effect,
      speed: draft.speed,
      rainbowDirection: draft.rainbowDirection,
      idealRainbowMultCode: draft.idealRainbowMultCode,
      magicModeSubtype: draft.magicModeSubtype,
      magicEffectCode: draft.magicEffectCode,
      isPreset: false,
    };
    setScenes((prev) => [...prev, newScene]);
    showNotice(t(`Сцена «${draft.name}» сохранена`, `Scene "${draft.name}" saved`));
  };

  const handleUpdateScene = (id: string, draft: SceneDraft) => {
    setScenes((prev) =>
      prev.map((s) =>
        s.id === id && !s.isPreset
          ? {
              ...s,
              name: draft.name,
              description: draft.description,
              color: draft.color,
              brightness: draft.brightness,
              effect: draft.effect,
              speed: draft.speed,
              rainbowDirection: draft.rainbowDirection,
              idealRainbowMultCode: draft.idealRainbowMultCode,
              magicModeSubtype: draft.magicModeSubtype,
              magicEffectCode: draft.magicEffectCode,
            }
          : s,
      ),
    );
    showNotice(t(`Сцена «${draft.name}» обновлена`, `Scene "${draft.name}" updated`));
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

  const handleTogglePlaylistScene = (id: string) => {
    setPlaylistSceneIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleStartPlaylist = (intervalSec: number, shuffle: boolean) => {
    const validIds = playlistSceneIds.filter((id) => scenesRef.current.some((s) => s.id === id));
    if (validIds.length < 2) return;
    const firstScene = scenesRef.current.find((s) => s.id === validIds[0]);
    if (firstScene) handleApplyScene(firstScene);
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
    void dispatchToStrips(targets, (s) => {
      const calibrated = applyWhiteBalance(scene.color, s.whiteBalance);
      if (scene.effect === 'static') {
        return attachWifi(
          s,
          encodeColor(s.protocol, calibrated, scene.brightness, s.idealBrightnessMode, s.rgbOrder),
          buildWledColorPayload(calibrated, scene.brightness),
        );
      }
      return attachWifi(
        s,
        encodeEffect(s.protocol, scene.effect, calibrated, scene.brightness, scene.speed, s.idealBrightnessMode, {
          rainbowDirection: scene.rainbowDirection ?? s.rainbowDirection,
          idealRainbowMultCode: scene.idealRainbowMultCode ?? s.idealRainbowMultCode,
          magicModeSubtype: scene.magicModeSubtype ?? s.magicModeSubtype,
          magicEffectCode: scene.magicEffectCode ?? s.magicEffectCode,
          rgbOrder: s.rgbOrder,
        }),
        buildWledEffectPayload(scene.effect, scene.speed, scene.brightness, calibrated),
      );
    });
    scheduleRestoreState(targets, scene.color, scene.brightness, true);
  };

  usePlaylistRunner({
    playlist,
    scenesRef,
    applySceneQuietRef,
    setPlaylist,
    setPlaylistRemainingSec,
  });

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

  const handleUpdateGradient = (id: string, name: string, colors: RGB[]) => {
    setCustomGradients((prev) =>
      prev.map((g) => (g.id === id && !g.isPreset ? { ...g, name, colors } : g)),
    );
    showNotice(t(`Палитра «${name}» обновлена`, `Palette "${name}" updated`));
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

  useGradientFlow({
    activeGradientId,
    customGradients,
    stripsRef,
    setStrips,
    setActiveGradientId,
    dispatchToStrips,
  });

  // --- Sleep Timer, Smooth Sunset, Gentle Sunrise, and Schedules moved to useAutomation ---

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

  const lastMusicBrtRef = useRef<number>(-1);
  const handleMusicBeatFrame = useCallback(
    (rgb: RGB, brightness: number) => {
      const targets = stripsRef.current.filter((s) => s.selected);
      if (targets.length === 0) return;
      setActiveGradientId(null);
      setStrips((prev) =>
        prev.map((s) =>
          s.selected ? { ...s, power: true, color: rgb, brightness, effect: 'static' as const } : s,
        ),
      );
      void dispatchToStrips(
        targets,
        (s) => {
          const calibrated = applyWhiteBalance(rgb, s.whiteBalance);
          return attachWifi(
            s,
            encodeColor(s.protocol, calibrated, brightness, s.idealBrightnessMode, s.rgbOrder),
            buildWledColorPayload(calibrated, brightness),
          );
        },
        { silentLog: true, coalesceKey: 'music' },
      );
      // Send dedicated brightness frames for BLE controllers that ignore brightness in color packets.
      if (Math.abs(brightness - lastMusicBrtRef.current) >= 5) {
        lastMusicBrtRef.current = brightness;
        const bleTargets = targets.filter(
          (s) =>
            s.connectionType !== 'wifi' &&
            (s.protocol === 'ideal-t1' ||
              s.protocol === 'lotus' ||
              s.protocol === 'magic' ||
              (s.protocol === 'ideal-t2' && (s.idealBrightnessMode ?? 'light') === 'light')),
        );
        if (bleTargets.length > 0) {
          void dispatchToStrips(
            bleTargets,
            (s) => encodeBrightness(s.protocol, brightness, rgb, s.idealBrightnessMode, s.rgbOrder),
            { silentLog: true, coalesceKey: 'music-brt' },
          );
        }
      }
    },
    [dispatchToStrips],
  );

  const {
    handleExportBackup,
    handleImportBackup,
    handleExportPresets,
    handleImportPresets,
    handleImportQrPayload,
  } = useImportExport({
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
  });

  useKeyboardShortcuts({
    hasSelected: selectedStrips.length > 0,
    togglePower: () => handleMasterPower(!anySelectedOn),
    stepBrightness: (delta) =>
      handleBrightnessChange(Math.max(1, Math.min(100, activeBrightness + delta))),
  });

  const handleSendRawHex = async (stripId: string, bytes: Uint8Array, rawHexLabel: string) => {
    const target = strips.find((s) => s.id === stripId);
    if (!target) return;
    const cmdLabel = t('Ручная HEX-команда', 'Manual HEX command');

    if (target.connectionType === 'wifi') {
      const msg = t(
        'Ручные HEX-пакеты поддерживаются только для Bluetooth-контроллеров. WLED использует JSON API.',
        'Raw HEX packets are only supported for Bluetooth controllers. WLED uses the JSON API.',
      );
      appendLog({
        stripId: target.id,
        stripName: target.name,
        protocol: target.protocol,
        commandLabel: cmdLabel,
        hex: rawHexLabel,
        encrypted: false,
        delivery: 'error',
        errorMessage: msg,
      });
      showNotice(msg);
      return;
    }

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

  const liveTranslationPreview = useMemo(
    () =>
      buildLiveTranslationPreview({
        selectedStrips,
        anySelectedOn,
        activeEffect,
        activeColor,
        activeBrightness,
        activeSpeed,
      }),
    [
      selectedStrips,
      anySelectedOn,
      activeEffect,
      activeColor,
      activeBrightness,
      activeSpeed,
    ],
  );

  return (
    <div className="min-h-screen bg-[#F3F5F9] dark:bg-[#080A0F] text-slate-900 dark:text-[#F1F5F9] flex flex-col transition-colors duration-200">
      <AppHeader
        activeTab={activeTab}
        isDark={isDark}
        isScanning={isScanning}
        reconnectingId={reconnectingId}
        quickReconnectTarget={quickReconnectTarget}
        onToggleTheme={toggleTheme}
        onSelectTab={setActiveTab}
        onReconnect={handleReconnectStrip}
        onScan={() => {
          setActiveTab('devices');
          void handleScanBle();
        }}
      />

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 pt-5 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:pt-7 md:pb-8">
        <SwUpdateBanner
          hasActiveControl={
            hasActiveBackgroundMode ||
            strips.some((s) => s.connectionType !== 'virtual' && s.connected)
          }
        />
        {(() => {
          const demoCount = strips.filter((s) => s.connectionType === 'virtual').length;
          if (demoCount === 0) return null;
          const realCount = strips.length - demoCount;
          return (
            <div
              role="region"
              aria-label={t('Демо-режим', 'Demo mode')}
              className="mb-5 rounded-2xl sh-card border-sky-500/35 bg-sky-500/[0.08] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start sm:items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center shrink-0 text-sky-600 dark:text-sky-300">
                  <Sparkles className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-sky-900 dark:text-sky-100">
                    {realCount === 0
                      ? t(`Демо-режим (${demoCount})`, `Demo mode (${demoCount})`)
                      : t(`В списке демо-ленты (${demoCount})`, `Demo strips active (${demoCount})`)}
                  </p>
                  <p className="text-xs text-sky-800/80 dark:text-sky-200/80">
                    {realCount === 0
                      ? t(
                          'Команды имитируются и не отправляются на реальные ленты.',
                          'Commands are simulated and not sent to real strips.',
                        )
                      : t(
                          'Реальные ленты сохранятся при удалении демо-лент.',
                          'Your real strips will stay when removing demo strips.',
                        )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleClearDemo}
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/70"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>
                  {realCount === 0
                    ? t('Выйти из демо', 'Exit demo')
                    : t('Убрать демо', 'Remove demo')}
                </span>
              </button>
            </div>
          );
        })()}
        {notice && (
          <div
            role="status"
            className="mb-5 rounded-2xl sh-card px-4 py-3 text-sm text-slate-800 dark:text-slate-100 flex items-center justify-between gap-4"
          >
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap"
            >
              {t('Скрыть', 'Dismiss')}
            </button>
          </div>
        )}

        {activeTab === 'devices' && (
          <DevicesHome
            strips={strips}
            scenes={scenes}
            pinnedSceneIds={pinnedSceneIds}
            activeColor={activeColor}
            activeBrightness={activeBrightness}
            favoriteColors={favoriteColors}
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
            onOpenAddWifi={() => setWifiModalOpen(true)}
            onOpenAddManual={() => setManualModalOpen(true)}
            onOpenStrip={handleOpenStrip}
            onOpenGroup={handleOpenGroup}
            onOpenRoom={handleOpenRoom}
            onOpenScenesTab={() => setActiveTab('scenes')}
            onApplyScene={(sc) => handleApplyScene(sc)}
            onQuickColorChange={(rgb) => {
              const allTargets = stripsRef.current;
              const explicit = selectedStrips.length === 0 && allTargets.length > 0 ? allTargets : undefined;
              handleColorChange(rgb, explicit);
            }}
            onQuickBrightnessChange={(brightness) => {
              const allTargets = stripsRef.current;
              const explicit = selectedStrips.length === 0 && allTargets.length > 0 ? allTargets : undefined;
              handleBrightnessChange(brightness, explicit);
            }}
            onTogglePower={handleToggleSinglePower}
            onToggleRoomPower={handleToggleRoomPower}
            onRoomBrightnessChange={handleRoomBrightnessChange}
            onStripBrightnessChange={handleStripBrightnessChange}
            onTurnOffAll={handleTurnOffAll}
            onMasterPowerAll={(nextPower) => {
              const allTargets = stripsRef.current;
              const explicit = selectedStrips.length === 0 && allTargets.length > 0 ? allTargets : undefined;
              handleMasterPower(nextPower, explicit);
            }}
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
            smoothTransitionMs={smoothTransitionMs}
            compactMode={compactMode}
            sleepTimer={sleepTimer}
            remainingSeconds={remainingSeconds}
            reconnectingId={reconnectingId}
            liveTranslationPreview={liveTranslationPreview}
            onNavigate={setActiveTab}
            onOpenSettings={setSettingsStripId}
            onToggleCompactMode={() => setCompactMode((v) => !v)}
            onSmoothTransitionChange={setSmoothTransitionMs}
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
          />
        )}

        {activeTab === 'schedules' && (
          <Suspense
            fallback={
              <div className="py-12 text-center text-sm text-slate-400">
                {t('Загрузка...', 'Loading...')}
              </div>
            }
          >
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
          </Suspense>
        )}

        {activeTab === 'scenes' && (
          <Suspense
            fallback={
              <div className="py-12 text-center text-sm text-slate-400">
                {t('Загрузка...', 'Loading...')}
              </div>
            }
          >
            <ScenesView
              scenes={scenes}
              pinnedSceneIds={pinnedSceneIds}
              playlistSceneIds={playlistSceneIds}
              playlist={playlist}
              playlistRemainingSec={playlistRemainingSec}
              customGradients={customGradients}
              activeGradientId={activeGradientId}
              selectedCount={selectedStrips.length}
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
              onDeleteScene={handleDeleteScene}
              onTogglePlaylistScene={handleTogglePlaylistScene}
              onStartPlaylist={handleStartPlaylist}
              onStopPlaylist={handleStopPlaylist}
              onPlayGradient={handlePlayGradient}
              onStopGradient={handleStopGradient}
              onSaveGradient={handleSaveGradient}
              onUpdateGradient={handleUpdateGradient}
              onDeleteGradient={handleDeleteGradient}
              onSpeedChange={handleSpeedChange}
              onMusicBeatFrame={handleMusicBeatFrame}
              onOpenQrSync={() => setQrSyncOpen(true)}
            />
          </Suspense>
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

      <BottomNav activeTab={activeTab} onSelectTab={setActiveTab} />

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
      {wifiModalOpen && (
        <Suspense fallback={null}>
          <WifiWledModal
            open={wifiModalOpen}
            onClose={() => setWifiModalOpen(false)}
            onAdd={handleAddWledStrip}
          />
        </Suspense>
      )}
      {manualModalOpen && (
        <Suspense fallback={null}>
          <ManualDeviceModal
            open={manualModalOpen}
            onClose={() => setManualModalOpen(false)}
            onAdd={handleAddManualStrip}
          />
        </Suspense>
      )}
    </div>
  );
}
