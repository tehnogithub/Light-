import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Bluetooth,
  BluetoothSearching,
  Check,
  Copy,
  Download,
  Gauge,
  Link2,
  Lock,
  Moon,
  Plus,
  Power,
  Settings2,
  Sparkles,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import type {
  AppTab,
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
  ScheduleItem,
  SleepTimerState,
} from './types';
import {
  COLOR_SWATCHES,
  DEFAULT_SCENES,
  EFFECT_LIST,
  IDEAL_MULT_EFFECTS,
  MAGIC_CLASSIC_EFFECTS,
  PROTOCOL_SPECS,
  RAINBOW_PALETTE_BYTES,
  WHITE_PRESETS,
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
import { hexToRgb, hsvToRgb, rgbCss, rgbToHex, rgbToHsv } from './utils/color';
import { ColorWheel } from './components/ColorWheel';
import { StripVisualizer } from './components/StripVisualizer';
import { DevicesHome } from './components/DevicesHome';
import { DeviceSettingsModal, type IdealTestVariant } from './components/DeviceSettingsModal';
import { SchedulesView } from './components/SchedulesView';
import { MusicSyncCard } from './components/MusicSyncCard';
import { ScenesView } from './components/ScenesView';
import { ProtocolsView } from './components/ProtocolsView';
import { PWAInstallButton } from './components/PWAInstallButton';

const STORAGE_SCENES_KEY = 'svetopult_custom_scenes_v1';
const STORAGE_STRIPS_KEY = 'svetopult_strips_v2';
const STORAGE_SCHEDULES_KEY = 'svetopult_schedules_v1';
const STORAGE_FAVORITES_KEY = 'svetopult_fav_colors_v1';

const DEMO_STRIPS_TEMPLATE: LedStrip[] = [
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
  },
];

function formatTime(): string {
  return new Date().toLocaleTimeString('ru-RU', { hour12: false });
}

function loadInitialStrips(): LedStrip[] {
  try {
    const raw = localStorage.getItem(STORAGE_STRIPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LedStrip[];
    if (!Array.isArray(parsed)) return [];
    const migratedGrad9Key = 'svetopult_rainbow_wave_grad9_v1';
    const shouldMigrateGrad9 = !localStorage.getItem(migratedGrad9Key);
    const result = parsed.map((s) => {
      const rawCode =
        typeof s.idealRainbowMultCode === 'number'
          ? Math.min(9, Math.max(0, Math.round(s.idealRainbowMultCode)))
          : 9;
      const magicModeSubtype: 3 | 6 = s.magicModeSubtype === 6 ? 6 : 3;
      const magicEffectCode =
        typeof s.magicEffectCode === 'number'
          ? Math.min(255, Math.max(0, Math.round(s.magicEffectCode)))
          : 0x8a;
      return {
        ...s,
        effect: s.effect === 'spectrum-flow' ? 'static' : s.effect,
        idealMultMode: (s.idealMultMode === 'palette' ? 'palette' : 'short') as IdealMultMode,
        rainbowDirection: (s.rainbowDirection === 'rtl' ? 'rtl' : 'ltr') as RainbowDirection,
        idealRainbowMultCode: shouldMigrateGrad9 && rawCode === 2 ? 9 : rawCode,
        magicModeSubtype,
        magicEffectCode,
        connected: s.connectionType === 'ble' ? false : s.connected,
        isBusy: s.connectionType === 'ble' ? false : s.isBusy,
      };
    });
    if (shouldMigrateGrad9) {
      localStorage.setItem(migratedGrad9Key, '1');
      localStorage.setItem(STORAGE_STRIPS_KEY, JSON.stringify(result));
    }
    return result;
  } catch {
    return [];
  }
}

function loadInitialScenes(): LedScene[] {
  try {
    const raw = localStorage.getItem(STORAGE_SCENES_KEY);
    if (!raw) return DEFAULT_SCENES;
    const custom = JSON.parse(raw) as LedScene[];
    if (!Array.isArray(custom)) return DEFAULT_SCENES;
    return [...DEFAULT_SCENES, ...custom.filter((s) => !s.isPreset)];
  } catch {
    return DEFAULT_SCENES;
  }
}

function loadInitialSchedules(): ScheduleItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_SCHEDULES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ScheduleItem[];
    if (!Array.isArray(parsed)) return [];
    const migratedKey = 'svetopult_sched_keep_state_v1';
    if (!localStorage.getItem(migratedKey)) {
      const migrated = parsed.map((item) => {
        if (item.id.startsWith('slot-on-') && item.action === 'on') {
          const { brightness: _b, color: _c, effect: _e, ...rest } = item;
          return rest;
        }
        return item;
      });
      localStorage.setItem(migratedKey, '1');
      localStorage.setItem(STORAGE_SCHEDULES_KEY, JSON.stringify(migrated));
      return migrated;
    }
    return parsed;
  } catch {
    return [];
  }
}

function loadInitialFavorites(): RGB[] {
  try {
    const raw = localStorage.getItem(STORAGE_FAVORITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RGB[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function formatTimerShort(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('devices');
  const [strips, setStrips] = useState<LedStrip[]>(loadInitialStrips);
  const [scenes, setScenes] = useState<LedScene[]>(loadInitialScenes);
  const [schedules, setSchedules] = useState<ScheduleItem[]>(loadInitialSchedules);
  const [favoriteColors, setFavoriteColors] = useState<RGB[]>(loadInitialFavorites);
  const [sleepTimer, setSleepTimer] = useState<SleepTimerState | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [logs, setLogs] = useState<PacketLogEntry[]>([]);
  const [settingsStripId, setSettingsStripId] = useState<string | null>(null);
  const [reconnectingId, setReconnectingId] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [hexDraft, setHexDraft] = useState('#FF8430');
  const [notice, setNotice] = useState<string | null>(null);

  const throttleTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const isScanningRef = useRef(false);
  const bgDisconnectTimerRef = useRef<number | null>(null);
  const stripsRef = useRef<LedStrip[]>(strips);
  stripsRef.current = strips;

  const saveStripsNow = useCallback((list: LedStrip[]) => {
    try {
      const toSave = list.map((s) =>
        s.effect === 'spectrum-flow' ? { ...s, effect: 'static' as EffectId } : s,
      );
      localStorage.setItem(STORAGE_STRIPS_KEY, JSON.stringify(toSave));
    } catch {
      // ignore storage quota
    }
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

  useEffect(() => {
    if (!hasSpectrumActive) {
      saveStripsNow(strips);
      return;
    }
    const id = window.setTimeout(() => saveStripsNow(strips), 500);
    return () => window.clearTimeout(id);
  }, [strips, hasSpectrumActive, saveStripsNow]);

  useEffect(() => {
    try {
      const custom = scenes.filter((s) => !s.isPreset);
      localStorage.setItem(STORAGE_SCENES_KEY, JSON.stringify(custom));
    } catch {
      // ignore storage quota
    }
  }, [scenes]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SCHEDULES_KEY, JSON.stringify(schedules));
    } catch {
      // ignore storage quota
    }
  }, [schedules]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_FAVORITES_KEY, JSON.stringify(favoriteColors));
    } catch {
      // ignore storage quota
    }
  }, [favoriteColors]);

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
  const presetFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setHexDraft(rgbToHex(activeColor));
  }, [activeColor.r, activeColor.g, activeColor.b]);

  const appendLog = useCallback((entry: Omit<PacketLogEntry, 'id' | 'timestamp'>) => {
    const newEntry: PacketLogEntry = {
      ...entry,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: formatTime(),
    };
    setLogs((prev) => [newEntry, ...prev].slice(0, 60));
  }, []);

  const dispatchToStrips = useCallback(
    async (
      targets: LedStrip[],
      encoder: (strip: LedStrip) => EncodedPacket,
      options?: { silentLog?: boolean },
    ) => {
      const silent = Boolean(options?.silentLog);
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
                errorMessage: 'Лента не подключена.',
              });
            }
            return;
          }

          try {
            const ok = await writeBytesToStrip(strip.id, packet.bytes, strip.protocol);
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
                errorMessage: ok ? undefined : 'Нет активного GATT-соединения.',
              });
            }
          } catch (err) {
            if (!silent) {
              const msg = formatBluetoothError(err) || 'Ошибка записи Bluetooth.';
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
        void dispatchToStrips(targets, encoder);
      }, 65);
    },
    [dispatchToStrips],
  );

  // Instant 1-click Bluetooth scan (just like Lotus Lantern / Magic Lantern / ideal LED+)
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
          showNotice('Bluetooth-лента отключена.');
        },
      );

      const newStrip: LedStrip = {
        id: res.id,
        name: res.bleDeviceName,
        room: 'Комната',
        protocol: res.protocol,
        connectionType: 'ble',
        connected: true,
        selected: true,
        power: true,
        color: { r: 255, g: 132, b: 48 },
        brightness: 80,
        effect: 'static',
        speed: 45,
        idealBrightnessMode: res.protocol === 'ideal-t2' ? 'light' : undefined,
        bleDeviceId: res.bleDeviceId,
        bleDeviceName: res.bleDeviceName,
        serviceUuid: res.serviceUuid,
        characteristicUuid: res.characteristicUuid,
      };

      setStrips((prev) => {
        const existing = prev.find((s) => s.id === res.id);
        const others = prev.filter((s) => s.id !== res.id).map((s) => ({ ...s, selected: false }));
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

      setActiveTab('control');
      // Only auto-sync RTC clock on controllers with verified 0x83 support (Lotus / Magic)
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
              errorMessage: ok ? undefined : 'Нет активного GATT-соединения.',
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
              errorMessage: formatBluetoothError(err) || 'Не удалось синхронизировать часы.',
            });
          });
      }
      showNotice(
        clockPkt
          ? `Подключено: ${newStrip.name} (${PROTOCOL_SPECS[res.protocol].shortName}) — время синхронизировано`
          : `Подключено: ${newStrip.name} (${PROTOCOL_SPECS[res.protocol].shortName})`,
      );
    } catch (err) {
      const msg = formatBluetoothError(err);
      if (msg) {
        setScanError(msg);
      }
    } finally {
      isScanningRef.current = false;
      setIsScanning(false);
    }
  };

  const handleLoadDemo = () => {
    setStrips(DEMO_STRIPS_TEMPLATE.map((s) => ({ ...s })));
    setScanError(null);
    showNotice('Добавлены 3 демо-ленты для проверки интерфейса');
  };

  const handleClearDemo = () => {
    setStrips((prev) => prev.filter((s) => s.connectionType !== 'virtual'));
    setActiveTab('devices');
    showNotice('Демо-ленты удалены');
  };

  const handleOpenStrip = (id: string) => {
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

  const restoreBrightnessTimerRef = useRef<number | null>(null);
  const restoreLightTimerRef = useRef<number | null>(null);
  const sceneSpeedTimerRef = useRef<number | null>(null);

  const cancelPendingDispatches = useCallback(() => {
    if (throttleTimerRef.current) {
      window.clearTimeout(throttleTimerRef.current);
      throttleTimerRef.current = null;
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
            const col = overrideColor ?? s.color;
            // Preserve dynamic effects (e.g. ideal-t2 MULT) when restoring power without a forced color
            if (!overrideColor && s.effect !== 'static') {
              return encodeEffect(s.protocol, s.effect, col, brt, s.speed, s.idealBrightnessMode, {
                rainbowDirection: s.rainbowDirection,
                idealRainbowMultCode: s.idealRainbowMultCode,
                magicModeSubtype: s.magicModeSubtype,
                magicEffectCode: s.magicEffectCode,
              });
            }
            return encodeColor(s.protocol, col, brt, s.idealBrightnessMode);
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
              ),
            );
          }, skipColor ? 0 : 120);
        }
      }, skipColor ? 130 : 260);
    },
    [dispatchToStrips],
  );

  const handleToggleSinglePower = (id: string) => {
    const target = strips.find((s) => s.id === id);
    if (!target) return;
    const nextPower = !target.power;
    setStrips((prev) => prev.map((s) => (s.id === id ? { ...s, power: nextPower } : s)));
    void dispatchToStrips([{ ...target, power: nextPower }], () =>
      encodePower(target.protocol, nextPower),
    );
    if (nextPower) {
      scheduleRestoreState([{ ...target, power: true }]);
    }
  };

  const handleMasterPower = (nextPower: boolean) => {
    const targets = stripsRef.current.filter((s) => s.selected);
    if (targets.length === 0) return;
    setStrips((prev) => prev.map((s) => (s.selected ? { ...s, power: nextPower } : s)));
    void dispatchToStrips(targets, (s) => encodePower(s.protocol, nextPower));
    if (nextPower) {
      scheduleRestoreState(targets.map((t) => ({ ...t, power: true })));
    }
  };

  const handleColorChange = (rgb: RGB) => {
    const targets = stripsRef.current.filter((s) => s.selected);
    if (targets.length === 0) return;
    setStrips((prev) =>
      prev.map((s) => (s.selected ? { ...s, color: rgb, power: true, effect: 'static' } : s)),
    );
    scheduleDispatch(targets, (s) =>
      encodeColor(s.protocol, rgb, s.brightness, s.idealBrightnessMode),
    );
    // Re-send brightness after color when firmware expects a separate LIGHT command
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
      encodeBrightness(s.protocol, brightness, s.color, s.idealBrightnessMode),
    );
  };

  const handleEffectChange = (effect: EffectId) => {
    const targets = stripsRef.current.filter((s) => s.selected);
    if (targets.length === 0) return;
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
            const ackLabel = res.replyText
              ? `ответ: ${res.replyText}`
              : res.gotAck
                ? `ответ HEX: ${res.replyHex ?? 'получен'}`
                : res.hasNotifyChar
                  ? 'без ответа 9601'
                  : 'нет канала 9601';
            appendLog({
              stripId: s.id,
              stripName: s.name,
              protocol: s.protocol,
              commandLabel: res.usedDataChar
                ? `${headerPkt.commandLabel} + RGB18 (${ackLabel})`
                : `${headerPkt.commandLabel} (нет канала 960a, ${ackLabel})`,
              hex: bytesToHex(headerPkt.bytes),
              plaintextHex: headerPkt.plaintextBytes ? bytesToHex(headerPkt.plaintextBytes) : undefined,
              encrypted: true,
              delivery: res.ok ? 'sent' : 'error',
              errorMessage: res.errorMessage,
            });
            if (res.ok && !res.usedDataChar) {
              showNotice(`Нет канала 960a (${ackLabel}) — переключите на «07 MULT»`);
            } else if (res.ok) {
              showNotice(`Отправлена палитра 6 цветов (${ackLabel})`);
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
          magicEffectCode: isMagicIc && typeof nextMagicCode === 'number' ? nextMagicCode : s.magicEffectCode,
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
      const hexLabel = `0x${nextMagicCode.toString(16).toUpperCase().padStart(2, '0')}`;
      showNotice(
        direction === 'ltr'
          ? `Волна радуги → (адресный код ${hexLabel})`
          : `← Волна радуги (адресный код ${hexLabel})`,
      );
    } else {
      showNotice(
        direction === 'ltr'
          ? 'Волна радуги: слева направо →'
          : 'Волна радуги: справа налево ←',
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
    const label = IDEAL_MULT_EFFECTS.find((e) => e.code === safeCode)?.label ?? `#${safeCode}`;
    showNotice(`Волна радуги: #${safeCode} ${label}`);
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
        ? 'Волна радуги: 10 MULT + палитра из 7 цветов'
        : 'Волна радуги: стандартная команда 07 MULT',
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
    void dispatchRainbowWave(targets, {
      magicModeSubtype: subType,
      magicEffectCode: nextCode,
    });
    const hexLabel = `0x${nextCode.toString(16).toUpperCase().padStart(2, '0')}`;
    showNotice(
      subType === 6
        ? `Magic Lantern: адресные эффекты 0x06 (код ${hexLabel})`
        : `Magic Lantern: классика 0x03 (код ${hexLabel})`,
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
    const hexLabel = `0x${safeCode.toString(16).toUpperCase().padStart(2, '0')}`;
    const presetLabel = MAGIC_CLASSIC_EFFECTS.find((e) => e.code === safeCode)?.label;
    showNotice(presetLabel ? `Режим ${hexLabel} (${presetLabel})` : `Magic Lantern: код ${hexLabel}`);
  };

  // --- Smooth software-driven full-spectrum color transition (all colors, silky smooth) ---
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
        if (hue === undefined) {
          hue = rgbToHsv(s.color).h;
        }
        // Speed 1..100 -> ~4.7..72 deg/sec (full 360° cycle in ~77s down to ~5s)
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

      // Drop stale entries for strips that exited spectrum-flow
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

      if (toSend.length > 0) {
        for (const item of toSend) {
          void dispatchToStrips(
            [item.strip],
            (st) => encodeColor(st.protocol, item.rgb, st.brightness, st.idealBrightnessMode),
            { silentLog: true },
          );
        }
      }
    }, TICK_MS);

    return () => window.clearInterval(intervalId);
  }, [hasSpectrumActive, dispatchToStrips]);

  const handleUpdateStripProtocol = (id: string, protocol: ProtocolId) => {
    setStrips((prev) => prev.map((s) => (s.id === id ? { ...s, protocol } : s)));
    showNotice(`Протокол изменён: ${PROTOCOL_SPECS[protocol].shortName}`);
  };

  const handleUpdateIdealBrightnessMode = (id: string, mode: IdealBrightnessMode) => {
    setStrips((prev) => prev.map((s) => (s.id === id ? { ...s, idealBrightnessMode: mode } : s)));
    const target = stripsRef.current.find((s) => s.id === id);
    if (target) {
      void dispatchToStrips([{ ...target, idealBrightnessMode: mode }], (s) =>
        encodeBrightness(s.protocol, s.brightness, s.color, mode),
      );
    }
    const labels: Record<IdealBrightnessMode, string> = {
      byte7: 'SGLS: байт 7',
      rgb: 'RGB-масштаб',
      light: 'Команда LIGHT',
      byte15: 'SGLS: байт 15',
    };
    showNotice(`Режим яркости: ${labels[mode]}`);
  };

  const handleRenameStrip = (id: string, name: string) => {
    setStrips((prev) => prev.map((s) => (s.id === id ? { ...s, name } : s)));
  };

  const handleUpdateStripRoom = (id: string, room: string) => {
    setStrips((prev) => prev.map((s) => (s.id === id ? { ...s, room } : s)));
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
    showNotice('Лента отключена — можно управлять из родного приложения');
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
    showNotice('Bluetooth освобождён — можно управлять из родного приложения');
  };

  // Stop background streaming safely without breaking the Bluetooth picker or wiping user settings
  useEffect(() => {
    const clearBgDisconnectTimer = () => {
      if (bgDisconnectTimerRef.current) {
        window.clearTimeout(bgDisconnectTimerRef.current);
        bgDisconnectTimerRef.current = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        saveStripsNow(stripsRef.current);
        if (isScanningRef.current) {
          return;
        }
        cancelPendingDispatches();
        spectrumHueRef.current.clear();
        spectrumLastRgbRef.current.clear();
        clearBgDisconnectTimer();
        // Release GATT only if app stays in background (avoids breaking transient dialogs/switches)
        bgDisconnectTimerRef.current = window.setTimeout(() => {
          bgDisconnectTimerRef.current = null;
          if (!document.hidden || isScanningRef.current) return;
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
      saveStripsNow(stripsRef.current);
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
  }, [cancelPendingDispatches, saveStripsNow]);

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
          showNotice(`Лента «${strip.name}» отключена.`);
        },
      );
      setStrips((prev) =>
        prev.map((s) =>
          s.id === strip.id
            ? {
                ...s,
                connected: true,
                bleDeviceId: res.bleDeviceId,
                bleDeviceName: res.bleDeviceName,
                serviceUuid: res.serviceUuid,
                characteristicUuid: res.characteristicUuid,
              }
            : s,
        ),
      );
      showNotice(`Подключено: ${strip.name}`);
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
      if (next.length === 0) setActiveTab('devices');
      return next;
    });
    if (settingsStripId === id) setSettingsStripId(null);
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
          : encodeColor('ideal-t2', strip.color, 25, mode);
      await dispatchToStrips([{ ...strip, protocol: 'ideal-t2', idealBrightnessMode: mode }], () => pkt);
      showNotice(`Тест яркости 25%: ${pkt.commandLabel}`);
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
      showNotice(`Тест эффекта: ${pkt.commandLabel}`);
      return;
    }

    const protocol: ProtocolId = variant.startsWith('t1') ? 'ideal-t1' : 'ideal-t2';
    const pkt = variant.endsWith('-on')
      ? encodePower(protocol, true)
      : encodeColor(protocol, { r: 255, g: 0, b: 0 }, strip.brightness, strip.idealBrightnessMode);
    await dispatchToStrips([{ ...strip, protocol }], () => pkt);
    if (variant === 't1-red') {
      if (restoreLightTimerRef.current) window.clearTimeout(restoreLightTimerRef.current);
      restoreLightTimerRef.current = window.setTimeout(() => {
        void dispatchToStrips([{ ...strip, protocol }], () =>
          encodeBrightness('ideal-t1', strip.brightness, { r: 255, g: 0, b: 0 }),
        );
      }, 120);
    }
    showNotice(`Тест отправлен: ${pkt.commandLabel}`);
  };

  const handleApplyScene = (scene: LedScene) => {
    let targets = stripsRef.current.filter((s) => s.selected);
    if (targets.length === 0) {
      targets = stripsRef.current;
      if (targets.length === 0) {
        showNotice('Сначала найдите и добавьте хотя бы одну ленту');
        setActiveTab('devices');
        return;
      }
      setStrips((prev) => prev.map((s) => ({ ...s, selected: true })));
    }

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
            }
          : s,
      ),
    );

    void dispatchToStrips(targets, (s) =>
      scene.effect === 'static'
        ? encodeColor(s.protocol, scene.color, scene.brightness, s.idealBrightnessMode)
        : encodeEffect(
            s.protocol,
            scene.effect,
            scene.color,
            scene.brightness,
            scene.speed,
            s.idealBrightnessMode,
            {
              rainbowDirection: scene.rainbowDirection ?? s.rainbowDirection,
              idealRainbowMultCode: scene.idealRainbowMultCode ?? s.idealRainbowMultCode,
              magicModeSubtype: s.magicModeSubtype,
              magicEffectCode: s.magicEffectCode,
            },
          ),
    );
    // Lotus/Magic/ideal-t1 carry speed in a separate packet from effect code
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
    showNotice(`Сцена «${scene.name}» применена (${targets.length})`);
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
      isPreset: false,
    };
    setScenes((prev) => [...prev, newScene]);
    showNotice(`Сцена «${name}» сохранена`);
  };

  const handleDeleteScene = (id: string) => {
    setScenes((prev) => prev.filter((s) => s.id !== id));
  };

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
        showNotice(`Расписание «${item.name}»: выключено (${targets.length})`);
      } else {
        const nextBrt = item.brightness;
        const nextColor = item.color;
        const updatedTargets = targets.map((s) => ({
          ...s,
          power: true,
          brightness: nextBrt ?? s.brightness,
          color: nextColor ?? s.color,
          effect: item.effect ?? s.effect,
        }));
        setStrips((prev) =>
          prev.map((s) => updatedTargets.find((t) => t.id === s.id) ?? s),
        );
        void dispatchToStrips(updatedTargets, (s) => encodePower(s.protocol, true));
        scheduleRestoreState(updatedTargets, nextColor, nextBrt, false);
        showNotice(`Расписание «${item.name}»: включено (${targets.length})`);
      }
    },
    [dispatchToStrips, scheduleRestoreState, showNotice],
  );

  // Live scheduler loop checking every 10 seconds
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
      showNotice('Нет лент с поддержкой синхронизации встроенных часов');
      return;
    }
    const now = new Date();
    await dispatchToStrips(all, (s) => encodeSyncClock(s.protocol, now)!);
    showNotice(`Время синхронизировано (${all.length}): ${now.toLocaleTimeString('ru-RU', { hour12: false })}`);
  }, [dispatchToStrips, showNotice]);

  const handlePushScheduleToHardware = useCallback(
    async (item: ScheduleItem) => {
      const all = stripsRef.current;
      const targets = (
        item.targetIds.length === 0 ? all : all.filter((s) => item.targetIds.includes(s.id))
      ).filter((s) => supportsHardwareSchedule(s.protocol));

      if (targets.length === 0) {
        showNotice('Для этого протокола расписание работает только через браузер');
        return;
      }

      const [hhStr, mmStr] = item.time.split(':');
      const hour = Number(hhStr) || 0;
      const minute = Number(mmStr) || 0;

      // Sync controller clock first so the schedule fires at the exact real time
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
      showNotice(`Расписание «${item.name}» записано в память (${targets.length})`);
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
      // Immediately push updated schedule to hardware memory (0x83 + 0x82)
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
    showNotice(`Таймер сна запущен на ${minutes} мин`);
  };

  const handleCancelSleepTimer = () => {
    setSleepTimer(null);
    setRemainingSeconds(0);
    showNotice('Таймер сна отменён');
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
          );
        });
      }

      if (rem <= 0) {
        setSleepTimer(null);
        setStrips((prev) =>
          prev.map((s) => (targets.some((t) => t.id === s.id) ? { ...s, power: false } : s)),
        );
        void dispatchToStrips(targets, (s) => encodePower(s.protocol, false));
        showNotice('Таймер сна: ленты выключены');
      }
    }, 1000);

    return () => window.clearInterval(id);
  }, [sleepTimer, dispatchToStrips, showNotice]);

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
          ? encodeColor(s.protocol, source.color, source.brightness, s.idealBrightnessMode)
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
              },
            ),
    );
    if (source.power) {
      scheduleRestoreState(stripsRef.current, source.color, source.brightness, true);
    }
    showNotice(`Настройки скопированы на все ленты (${strips.length})`);
  };

  // --- Favorite Colors ---
  const handleSaveFavoriteColor = () => {
    const exists = favoriteColors.some(
      (c) => c.r === activeColor.r && c.g === activeColor.g && c.b === activeColor.b,
    );
    if (exists) {
      showNotice('Этот цвет уже в избранном');
      return;
    }
    setFavoriteColors((prev) => [activeColor, ...prev].slice(0, 12));
    showNotice('Цвет сохранён в избранное');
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
      void dispatchToStrips(targets, (s) =>
        encodeColor(s.protocol, rgb, brightness, s.idealBrightnessMode),
      );
    },
    [dispatchToStrips],
  );

  // --- JSON Settings File Export / Import ---
  const handleExportBackup = () => {
    const payload = {
      version: 2,
      exportedAt: new Date().toISOString(),
      rainbowWavePreset: {
        name: 'Волна радуги',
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
      schedules,
      favoriteColors,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `svetopult-settings-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showNotice('Файл настроек скачан (svetopult-settings.json)');
  };

  const handleImportBackup = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result ?? '{}')) as {
          strips?: LedStrip[];
          customScenes?: LedScene[];
          schedules?: ScheduleItem[];
          favoriteColors?: RGB[];
          rainbowWavePreset?: {
            brightness?: number;
            speed?: number;
            direction?: RainbowDirection;
            idealRainbowMultCode?: number;
          };
        };
        if (Array.isArray(data.strips)) {
          const sanitized: LedStrip[] = data.strips.map((s) => {
            const liveConn = stripsRef.current.find((cur) => cur.id === s.id);
            return {
              ...s,
              effect: s.effect === 'spectrum-flow' ? 'static' : s.effect,
              idealMultMode: s.idealMultMode === 'palette' ? 'palette' : 'short',
              rainbowDirection: s.rainbowDirection === 'rtl' ? 'rtl' : 'ltr',
              idealRainbowMultCode:
                typeof s.idealRainbowMultCode === 'number'
                  ? Math.min(9, Math.max(0, Math.round(s.idealRainbowMultCode)))
                  : 9,
              magicModeSubtype: s.magicModeSubtype === 6 ? 6 : 3,
              magicEffectCode:
                typeof s.magicEffectCode === 'number'
                  ? Math.min(255, Math.max(0, Math.round(s.magicEffectCode)))
                  : 0x8a,
              connected:
                s.connectionType === 'ble' ? Boolean(liveConn?.connected) : s.connected,
            };
          });
          setStrips(sanitized);
          saveStripsNow(sanitized);
          // Immediately push imported preset if a BLE strip is currently connected
          const connectedNow = sanitized.filter((s) => s.selected && s.connectionType === 'ble' && s.connected);
          if (connectedNow.length > 0) {
            void dispatchToStrips(connectedNow, (s) =>
              !s.power
                ? encodePower(s.protocol, false)
                : s.effect === 'static'
                  ? encodeColor(s.protocol, s.color, s.brightness, s.idealBrightnessMode)
                  : encodeEffect(s.protocol, s.effect, s.color, s.brightness, s.speed, s.idealBrightnessMode, {
                      rainbowDirection: s.rainbowDirection,
                      idealRainbowMultCode: s.idealRainbowMultCode,
                      magicModeSubtype: s.magicModeSubtype,
                      magicEffectCode: s.magicEffectCode,
                    }),
            );
            scheduleRestoreState(connectedNow, undefined, undefined, true);
          }
        }
        if (Array.isArray(data.customScenes)) {
          setScenes([...DEFAULT_SCENES, ...data.customScenes.filter((s) => !s.isPreset)]);
        }
        if (Array.isArray(data.schedules)) setSchedules(data.schedules);
        if (Array.isArray(data.favoriteColors)) setFavoriteColors(data.favoriteColors);
        showNotice('Файл настроек загружен и сохранён');
      } catch {
        showNotice('Не удалось прочитать файл настроек');
      }
    };
    reader.readAsText(file);
  };

  const handleSendRawHex = async (stripId: string, bytes: Uint8Array, rawHexLabel: string) => {
    const target = strips.find((s) => s.id === stripId);
    if (!target) return;

    if (target.connectionType === 'virtual') {
      appendLog({
        stripId: target.id,
        stripName: target.name,
        protocol: target.protocol,
        commandLabel: 'Ручная HEX-команда',
        hex: rawHexLabel,
        encrypted: false,
        delivery: 'simulated',
      });
      showNotice(`Симуляция HEX отправлена в «${target.name}»`);
      return;
    }

    try {
      const ok = await writeBytesToStrip(target.id, bytes, target.protocol);
      appendLog({
        stripId: target.id,
        stripName: target.name,
        protocol: target.protocol,
        commandLabel: 'Ручная HEX-команда',
        hex: rawHexLabel,
        encrypted: false,
        delivery: ok ? 'sent' : 'error',
        errorMessage: ok ? undefined : 'Лента не подключена.',
      });
      if (ok) showNotice(`HEX-пакет отправлен в «${target.name}»`);
    } catch (err) {
      appendLog({
        stripId: target.id,
        stripName: target.name,
        protocol: target.protocol,
        commandLabel: 'Ручная HEX-команда',
        hex: rawHexLabel,
        encrypted: false,
        delivery: 'error',
        errorMessage: formatBluetoothError(err) || 'Ошибка отправки.',
      });
    }
  };

  const liveTranslationPreview = useMemo(() => {
    const uniqueProtocols = Array.from(new Set(selectedStrips.map((s) => s.protocol)));
    return uniqueProtocols.map((protocol) => {
      const sample = selectedStrips.find((s) => s.protocol === protocol);
      const mode = sample?.idealBrightnessMode;
      const pkt =
        !anySelectedOn
          ? encodePower(protocol, false)
          : activeEffect !== 'static'
            ? encodeEffect(protocol, activeEffect, activeColor, activeBrightness, activeSpeed, mode, {
                rainbowDirection: sample?.rainbowDirection,
                idealRainbowMultCode: sample?.idealRainbowMultCode,
                magicModeSubtype: sample?.magicModeSubtype,
                magicEffectCode: sample?.magicEffectCode,
              })
            : encodeColor(protocol, activeColor, activeBrightness, mode);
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

  const singleSelectedBleOffline =
    selectedStrips.length === 1 &&
    selectedStrips[0].connectionType === 'ble' &&
    !selectedStrips[0].connected;

  return (
    <div className="min-h-screen bg-[#0B0D12] text-[#F1F5F9] flex flex-col">
      {/* Clean 3-zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0B0D12]/90 backdrop-blur-md">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-2.5 md:py-0 md:h-16 flex flex-wrap md:flex-nowrap items-center justify-between gap-y-2 gap-x-4 md:gap-6">
          <button
            type="button"
            onClick={() => setActiveTab('devices')}
            className="text-base sm:text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
          >
            СветоПульт
          </button>

          <nav className="order-3 md:order-2 w-full md:w-auto flex items-center justify-between md:justify-center gap-2 sm:gap-6 text-xs sm:text-sm font-medium border-t border-white/[0.06] md:border-t-0 pt-2 md:pt-0">
            {([
              ['devices', 'Устройства'],
              ['schedules', 'Расписание'],
              ['scenes', 'Сцены'],
              ['protocols', 'Протоколы'],
            ] as const).map(([id, label]) => {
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

          <div className="order-2 md:order-3 flex items-center gap-2 shrink-0">
            <PWAInstallButton />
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
              <span className="hidden sm:inline">{isScanning ? 'Поиск...' : 'Найти ленту'}</span>
              <span className="sm:hidden">{isScanning ? 'Поиск...' : 'Поиск'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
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
              Скрыть
            </button>
          </div>
        )}

        {activeTab === 'devices' && (
          <DevicesHome
            strips={strips}
            isScanning={isScanning}
            scanError={scanError}
            reconnectingId={reconnectingId}
            onScan={handleScanBle}
            onOpenStrip={handleOpenStrip}
            onOpenGroup={handleOpenGroup}
            onTogglePower={handleToggleSinglePower}
            onReconnect={handleReconnectStrip}
            onOpenSettings={(strip) => setSettingsStripId(strip.id)}
            onDisconnectAll={handleDisconnectAllBle}
            onLoadDemo={handleLoadDemo}
            onClearDemo={handleClearDemo}
          />
        )}

        {activeTab === 'control' && (
          <div className="space-y-6">
            {/* App-style back bar for single strip or group */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setActiveTab('devices')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-slate-300 bg-[#12151D] border border-white/[0.08] hover:bg-[#191E2A] hover:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Устройства</span>
                </button>
                <div className="min-w-0">
                  <h1 className="text-xl font-semibold tracking-tight text-slate-100 truncate">
                    {selectedStrips.length === 1
                      ? selectedStrips[0].name
                      : selectedStrips.length > 1
                        ? `Группа (${selectedStrips.length})`
                        : 'Лента не выбрана'}
                  </h1>
                  <p className="text-xs text-slate-400 truncate">
                    {selectedStrips.length === 1
                      ? `${PROTOCOL_SPECS[selectedStrips[0].protocol].shortName} · ${
                          selectedStrips[0].connectionType === 'virtual'
                            ? 'Демо'
                            : selectedStrips[0].connected
                              ? 'Подключено'
                              : 'Не в сети'
                        }`
                      : selectedStrips.length > 1
                        ? Array.from(
                            new Set(selectedStrips.map((s) => PROTOCOL_SPECS[s.protocol].shortName)),
                          ).join(' · ')
                        : 'Отметьте нужные ленты ниже'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {selectedStrips.length === 1 && strips.length >= 2 && (
                  <button
                    type="button"
                    onClick={handleCopyToAllStrips}
                    title="Скопировать цвет, яркость и режим на все ленты"
                    className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-white/[0.1] bg-[#12151D] text-xs font-medium text-slate-300 hover:text-white hover:bg-[#191E2A] transition-colors whitespace-nowrap"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>На все</span>
                  </button>
                )}

                {selectedStrips.length === 1 && (
                  <button
                    type="button"
                    onClick={() => setSettingsStripId(selectedStrips[0].id)}
                    aria-label="Настройки ленты"
                    className="p-2.5 rounded-xl border border-white/[0.1] bg-[#12151D] text-slate-300 hover:text-white hover:bg-[#191E2A] transition-colors"
                  >
                    <Settings2 className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  disabled={selectedStrips.length === 0}
                  onClick={() => handleMasterPower(!anySelectedOn)}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap disabled:opacity-40 ${
                    anySelectedOn
                      ? 'bg-white/[0.12] text-slate-100 hover:bg-white/[0.18]'
                      : 'bg-[#12151D] border border-white/[0.14] text-slate-300 hover:text-white'
                  }`}
                >
                  <Power
                    className="w-4 h-4"
                    style={anySelectedOn ? { color: rgbCss(activeColor) } : undefined}
                  />
                  <span>{anySelectedOn ? 'Выключить' : 'Включить'}</span>
                </button>
              </div>
            </div>

            {singleSelectedBleOffline && (
              <div className="rounded-2xl border border-amber-400/25 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-sm text-amber-100">
                  Эта лента сейчас не в сети. Подключите её по Bluetooth, чтобы команды доходили до контроллера.
                </p>
                <button
                  type="button"
                  disabled={reconnectingId === selectedStrips[0].id}
                  onClick={() => void handleReconnectStrip(selectedStrips[0])}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-amber-400 text-[#0B0D12] hover:bg-amber-300 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>
                    {reconnectingId === selectedStrips[0].id ? 'Подключение...' : 'Подключить'}
                  </span>
                </button>
              </div>
            )}

            {/* Quick strip switcher / group selector bar */}
            {strips.length > 1 && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleSelectAll}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                    allSelected
                      ? 'bg-slate-100 border-slate-100 text-[#0B0D12]'
                      : 'bg-[#12151D] border-white/[0.1] text-slate-300 hover:border-white/[0.25]'
                  }`}
                >
                  Все ({strips.length})
                </button>
                {strips.map((strip) => (
                  <button
                    key={strip.id}
                    type="button"
                    onClick={() => handleToggleSelectStrip(strip.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                      strip.selected
                        ? 'bg-[#1C2332] border-white/[0.25] text-slate-100'
                        : 'bg-[#12151D] border-white/[0.08] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {strip.selected && <Check className="w-3 h-3" />}
                    <span>{strip.name}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Live Strip Visualizer */}
            <div className="rounded-2xl border border-white/[0.08] bg-[#12151D] p-5">
              <StripVisualizer strips={selectedStrips} />
            </div>

            {/* 2-Column Main Controls */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-6 rounded-2xl border border-white/[0.08] bg-[#12151D] p-5 sm:p-6 flex flex-col justify-between gap-6">
                <div className="flex items-center justify-between gap-4">
                  <h2 className="text-sm font-semibold text-slate-200">Цвет свечения</h2>
                  <div className="flex items-center gap-2">
                    <span
                      className="w-4 h-4 rounded-full border border-white/25"
                      style={{ backgroundColor: rgbCss(activeColor) }}
                    />
                    <input
                      type="text"
                      value={hexDraft}
                      onChange={(e) => handleHexCommit(e.target.value)}
                      aria-label="HEX код цвета"
                      className="w-[82px] bg-[#0B0D12] border border-white/[0.1] rounded-md px-2 py-1 font-mono text-xs text-slate-200 tabular-nums focus:border-white/30 focus:outline-none"
                    />
                  </div>
                </div>

                <ColorWheel
                  color={activeColor}
                  brightness={activeBrightness}
                  power={anySelectedOn}
                  onChange={handleColorChange}
                  size={252}
                />

                <div className="space-y-4">
                  <div className="grid grid-cols-8 gap-2">
                    {COLOR_SWATCHES.map((swatch) => {
                      const isActive =
                        swatch.rgb.r === activeColor.r &&
                        swatch.rgb.g === activeColor.g &&
                        swatch.rgb.b === activeColor.b &&
                        activeEffect === 'static';
                      return (
                        <button
                          key={swatch.name}
                          type="button"
                          title={swatch.name}
                          aria-label={swatch.name}
                          disabled={selectedStrips.length === 0}
                          onClick={() => handleColorChange(swatch.rgb)}
                          className={`aspect-square rounded-full transition-transform hover:scale-110 ${
                            isActive ? 'ring-2 ring-white ring-offset-2 ring-offset-[#12151D]' : ''
                          }`}
                          style={{ backgroundColor: rgbCss(swatch.rgb) }}
                        />
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    {WHITE_PRESETS.map((wp) => (
                      <button
                        key={wp.kelvin}
                        type="button"
                        disabled={selectedStrips.length === 0}
                        onClick={() => handleColorChange(wp.rgb)}
                        className="rounded-lg border border-white/[0.08] bg-[#0B0D12] px-2 py-2 text-center hover:border-white/[0.2] transition-colors disabled:opacity-40"
                      >
                        <div
                          className="mx-auto mb-1.5 h-1.5 w-8 rounded-full"
                          style={{ backgroundColor: rgbCss(wp.rgb) }}
                        />
                        <div className="text-[11px] font-medium text-slate-200">{wp.label}</div>
                        <div className="text-[10px] font-mono tabular-nums text-slate-500">
                          {wp.kelvin}
                        </div>
                      </button>
                    ))}
                  </div>

                  {/* Saved favorite colors */}
                  <div className="pt-2 border-t border-white/[0.06] space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500">Избранные цвета</span>
                      <button
                        type="button"
                        onClick={handleSaveFavoriteColor}
                        className="inline-flex items-center gap-1 text-slate-300 hover:text-white transition-colors"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Сохранить текущий</span>
                      </button>
                    </div>
                    {favoriteColors.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {favoriteColors.map((fav, idx) => (
                          <div key={`${fav.r}-${fav.g}-${fav.b}-${idx}`} className="relative group">
                            <button
                              type="button"
                              onClick={() => handleColorChange(fav)}
                              aria-label={`Применить избранный цвет RGB(${fav.r}, ${fav.g}, ${fav.b})`}
                              className="w-7 h-7 rounded-full border border-white/20 hover:scale-110 transition-transform"
                              style={{ backgroundColor: rgbCss(fav) }}
                            />
                            <button
                              type="button"
                              onClick={() => handleRemoveFavoriteColor(idx)}
                              aria-label="Удалить из избранного"
                              className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#0B0D12] border border-white/25 text-slate-300 hidden group-hover:flex items-center justify-center"
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6 flex flex-col gap-6">
                <div className="rounded-2xl border border-white/[0.08] bg-[#12151D] p-5 sm:p-6 space-y-6">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-sm">
                      <label htmlFor="brightness-range" className="inline-flex items-center gap-2 font-semibold text-slate-200">
                        <Sun className="w-4 h-4 text-slate-400" />
                        <span>Яркость</span>
                      </label>
                      <span className="font-mono text-sm tabular-nums text-slate-100">
                        {activeBrightness}%
                      </span>
                    </div>
                    <input
                      id="brightness-range"
                      type="range"
                      min={1}
                      max={100}
                      value={activeBrightness}
                      disabled={selectedStrips.length === 0}
                      onChange={(e) => handleBrightnessChange(Number(e.target.value))}
                      className="studio-slider w-full disabled:opacity-40"
                      style={{
                        background: `linear-gradient(90deg, #1E2430 0%, ${rgbCss(activeColor)} ${activeBrightness}%, #1E2430 ${activeBrightness}%)`,
                      }}
                    />
                  </div>

                  <div className="space-y-3 pt-4 border-t border-white/[0.06]">
                    <div className="inline-flex items-center gap-2 text-sm font-semibold text-slate-200">
                      <Sparkles className="w-4 h-4 text-slate-400" />
                      <span>Режимы свечения</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {EFFECT_LIST.map((eff) => {
                        const isActive = activeEffect === eff.id;
                        return (
                          <button
                            key={eff.id}
                            type="button"
                            disabled={selectedStrips.length === 0}
                            onClick={() => handleEffectChange(eff.id)}
                            className={`px-3 py-2.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap disabled:opacity-40 ${
                              isActive
                                ? 'bg-slate-100 border-slate-100 text-[#0B0D12]'
                                : 'bg-[#0B0D12] border-white/[0.08] text-slate-300 hover:border-white/[0.2] hover:text-white'
                            }`}
                          >
                            {eff.shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-3 pt-4 border-t border-white/[0.06]">
                    <div className="flex items-center justify-between text-sm">
                      <label htmlFor="speed-range" className="inline-flex items-center gap-2 font-semibold text-slate-200">
                        <Gauge className="w-4 h-4 text-slate-400" />
                        <span>Скорость эффекта</span>
                      </label>
                      <span className="font-mono text-sm tabular-nums text-slate-300">
                        {activeSpeed}%
                      </span>
                    </div>
                    <input
                      id="speed-range"
                      type="range"
                      min={1}
                      max={100}
                      value={activeSpeed}
                      disabled={selectedStrips.length === 0 || activeEffect === 'static'}
                      onChange={(e) => handleSpeedChange(Number(e.target.value))}
                      className="studio-slider w-full disabled:opacity-35"
                      style={{
                        background: `linear-gradient(90deg, #1E2430 0%, #94A3B8 ${activeSpeed}%, #1E2430 ${activeSpeed}%)`,
                      }}
                    />
                    {activeEffect === 'spectrum-flow' && (
                      <p className="text-xs text-slate-400">
                        Плавный перелив всех цветов спектра с сохранением вашей яркости (работает, пока открыта вкладка или приложение).
                      </p>
                    )}

                    {activeEffect === 'rainbow-wave' && (
                      <div className="mt-2 rounded-xl border border-white/[0.1] bg-[#0B0D12] p-4 space-y-4">
                        <div className="space-y-1">
                          <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-100">
                            <ArrowLeftRight className="w-3.5 h-3.5 text-sky-400" />
                            <span>Пресет «Волна радуги»</span>
                          </div>
                          <p className="text-[11px] leading-relaxed text-slate-400">
                            Сплошной поток цветов без пробелов с выбором направления. Команда отправляется в память ленты — после закрытия приложения ничего не сбивается.
                          </p>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={selectedStrips.length === 0}
                            onClick={() => handleRainbowDirectionChange('rtl')}
                            className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap disabled:opacity-40 ${
                              activeRainbowDirection === 'rtl'
                                ? 'bg-slate-100 border-slate-100 text-[#0B0D12]'
                                : 'bg-[#12151D] border-white/[0.08] text-slate-300 hover:border-white/[0.2] hover:text-white'
                            }`}
                          >
                            ← Справа налево
                          </button>
                          <button
                            type="button"
                            disabled={selectedStrips.length === 0}
                            onClick={() => handleRainbowDirectionChange('ltr')}
                            className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap disabled:opacity-40 ${
                              activeRainbowDirection === 'ltr'
                                ? 'bg-slate-100 border-slate-100 text-[#0B0D12]'
                                : 'bg-[#12151D] border-white/[0.08] text-slate-300 hover:border-white/[0.2] hover:text-white'
                            }`}
                          >
                            Слева направо →
                          </button>
                        </div>

                        {hasSelectedMagic && (
                          <div className="space-y-3 pt-2 border-t border-white/[0.06]">
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between text-[11px] text-slate-400">
                                <span>Magic Lantern / MELK (Lotus)</span>
                                <span className="font-mono text-slate-200">
                                  тип 0x0{activeMagicSubtype} · код 0x
                                  {activeMagicEffectCode.toString(16).toUpperCase().padStart(2, '0')}
                                </span>
                              </div>
                              <div className="grid grid-cols-2 gap-1.5">
                                <button
                                  type="button"
                                  disabled={selectedStrips.length === 0}
                                  onClick={() => handleMagicSubtypeChange(3)}
                                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors disabled:opacity-40 ${
                                    activeMagicSubtype === 3
                                      ? 'bg-slate-100 border-slate-100 text-[#0B0D12]'
                                      : 'bg-[#12151D] border-white/[0.08] text-slate-300 hover:border-white/[0.2]'
                                  }`}
                                >
                                  0x03 · 7 цв. градиент
                                </button>
                                <button
                                  type="button"
                                  disabled={selectedStrips.length === 0}
                                  onClick={() => handleMagicSubtypeChange(6)}
                                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors disabled:opacity-40 ${
                                    activeMagicSubtype === 6
                                      ? 'bg-sky-500/25 border-sky-400/60 text-sky-100'
                                      : 'bg-[#12151D] border-white/[0.08] text-slate-300 hover:border-white/[0.2]'
                                  }`}
                                >
                                  0x06 · адресные IC
                                </button>
                              </div>
                            </div>

                            {activeMagicSubtype === 3 && (
                              <div className="grid grid-cols-2 gap-1.5">
                                {MAGIC_CLASSIC_EFFECTS.map((eff) => (
                                  <button
                                    key={eff.code}
                                    type="button"
                                    disabled={selectedStrips.length === 0}
                                    onClick={() => handleMagicEffectCodeChange(eff.code)}
                                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border text-left transition-colors tabular-nums disabled:opacity-40 ${
                                      activeMagicEffectCode === eff.code
                                        ? 'bg-sky-500/25 border-sky-400/60 text-sky-100'
                                        : 'bg-[#12151D] border-white/[0.08] text-slate-300 hover:border-white/[0.2] hover:text-white'
                                    }`}
                                  >
                                    <span className="font-mono text-[10px] opacity-75 mr-1">
                                      0x{eff.code.toString(16).toUpperCase().padStart(2, '0')}
                                    </span>
                                    {eff.label}
                                  </button>
                                ))}
                              </div>
                            )}

                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  disabled={selectedStrips.length === 0}
                                  onClick={() =>
                                    handleMagicEffectCodeChange(
                                      Math.max(activeMagicSubtype === 6 ? 0 : 0x80, activeMagicEffectCode - 1),
                                    )
                                  }
                                  className="px-3 py-1.5 rounded-lg text-xs font-medium border border-white/[0.12] bg-[#12151D] text-slate-200 hover:border-white/[0.25] disabled:opacity-40"
                                >
                                  − Код
                                </button>
                                <span className="font-mono text-xs text-slate-100 tabular-nums">
                                  0x{activeMagicEffectCode.toString(16).toUpperCase().padStart(2, '0')} ({activeMagicEffectCode})
                                </span>
                                <button
                                  type="button"
                                  disabled={selectedStrips.length === 0}
                                  onClick={() =>
                                    handleMagicEffectCodeChange(
                                      Math.min(activeMagicSubtype === 6 ? 0xd4 : 0xff, activeMagicEffectCode + 1),
                                    )
                                  }
                                  className="px-3 py-1.5 rounded-lg text-xs font-medium border border-white/[0.12] bg-[#12151D] text-slate-200 hover:border-white/[0.25] disabled:opacity-40"
                                >
                                  Код +
                                </button>
                              </div>
                              <input
                                type="range"
                                min={activeMagicSubtype === 6 ? 0 : 0x80}
                                max={activeMagicSubtype === 6 ? 0xd4 : 0xff}
                                value={Math.min(
                                  activeMagicSubtype === 6 ? 0xd4 : 0xff,
                                  Math.max(activeMagicSubtype === 6 ? 0 : 0x80, activeMagicEffectCode),
                                )}
                                disabled={selectedStrips.length === 0}
                                onChange={(e) => handleMagicEffectCodeChange(Number(e.target.value))}
                                className="w-full accent-sky-400"
                              />
                              <p className="text-[11px] leading-relaxed text-slate-400">
                                {activeMagicSubtype === 6
                                  ? 'Для адресных MELK/duoCo лент перебирайте коды 0x00–0xD4 (кнопки ← / → тоже шагают на соседний код). Найдя нужную волну радуги, сохраните файл.'
                                  : 'Для обычных RGB-лент по умолчанию стоит 0x8A (плавный градиент 7 цветов). Если нужна бегущая волна по диодам, переключитесь на «0x06 · адресные IC».'}
                              </p>
                            </div>
                          </div>
                        )}

                        {hasSelectedIdealT2 && (
                          <div className="space-y-3 pt-2 border-t border-white/[0.06]">
                            <div className="space-y-1.5">
                              <div className="text-[11px] text-slate-400">
                                Формат команды (ideal LED+ T2)
                              </div>
                              <div className="grid grid-cols-2 gap-1.5">
                                <button
                                  type="button"
                                  disabled={selectedStrips.length === 0}
                                  onClick={() => handleRainbowFormatChange('short')}
                                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors disabled:opacity-40 ${
                                    activeIdealMultMode === 'short'
                                      ? 'bg-slate-100 border-slate-100 text-[#0B0D12]'
                                      : 'bg-[#12151D] border-white/[0.08] text-slate-300 hover:border-white/[0.2]'
                                  }`}
                                >
                                  07 MULT (стандарт)
                                </button>
                                <button
                                  type="button"
                                  disabled={selectedStrips.length === 0}
                                  onClick={() => handleRainbowFormatChange('palette')}
                                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors disabled:opacity-40 ${
                                    activeIdealMultMode === 'palette'
                                      ? 'bg-sky-500/25 border-sky-400/60 text-sky-100'
                                      : 'bg-[#12151D] border-white/[0.08] text-slate-300 hover:border-white/[0.2]'
                                  }`}
                                >
                                  10 MULT + палитра
                                </button>
                              </div>
                            </div>

                            <div className="space-y-2">
                              <div className="flex items-center justify-between text-[11px] text-slate-400">
                                <span>Режим ленты (для кругового перехода — #9)</span>
                                <span className="font-mono text-slate-200">MULT #{activeRainbowMultCode}</span>
                              </div>
                              <div className="grid grid-cols-2 gap-1.5">
                                {IDEAL_MULT_EFFECTS.map((eff) => (
                                  <button
                                    key={eff.code}
                                    type="button"
                                    disabled={selectedStrips.length === 0}
                                    onClick={() => handleRainbowMultCodeChange(eff.code)}
                                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border text-left transition-colors tabular-nums disabled:opacity-40 ${
                                      activeRainbowMultCode === eff.code
                                        ? 'bg-sky-500/25 border-sky-400/60 text-sky-100'
                                        : 'bg-[#12151D] border-white/[0.08] text-slate-300 hover:border-white/[0.2] hover:text-white'
                                    }`}
                                  >
                                    #{eff.code} {eff.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>
                        )}

                        <div className="pt-2 border-t border-white/[0.06] flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={handleExportBackup}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white/[0.08] text-slate-100 hover:bg-white/[0.14] transition-colors whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Сохранить файл</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => presetFileInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-white/[0.12] text-slate-300 hover:text-white hover:border-white/[0.25] transition-colors whitespace-nowrap"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>Загрузить файл</span>
                          </button>
                          <input
                            ref={presetFileInputRef}
                            type="file"
                            accept="application/json,.json"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleImportBackup(file);
                              e.target.value = '';
                            }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Quick Sleep Timer Strip */}
                <div className="rounded-2xl border border-white/[0.08] bg-[#12151D] px-5 py-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-2 text-sm font-semibold text-slate-200">
                    <Moon className="w-4 h-4 text-slate-400" />
                    <span>
                      {sleepTimer?.active
                        ? `Выкл через ${formatTimerShort(remainingSeconds)}`
                        : 'Таймер выключения'}
                    </span>
                  </div>
                  {sleepTimer?.active ? (
                    <button
                      type="button"
                      onClick={handleCancelSleepTimer}
                      className="text-xs font-medium text-rose-300 hover:text-rose-200 transition-colors"
                    >
                      Отменить
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      {[15, 30, 60].map((min) => (
                        <button
                          key={min}
                          type="button"
                          disabled={selectedStrips.length === 0}
                          onClick={() =>
                            handleStartSleepTimer(
                              min,
                              true,
                              selectedStrips.map((s) => s.id),
                            )
                          }
                          className="px-2.5 py-1 rounded-lg text-xs font-medium bg-[#0B0D12] border border-white/[0.08] text-slate-300 hover:border-white/[0.22] hover:text-white disabled:opacity-40 transition-colors tabular-nums"
                        >
                          {min === 60 ? '1 ч' : `${min} мин`}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setActiveTab('schedules')}
                        className="ml-1 text-xs text-slate-400 hover:text-slate-100 transition-colors whitespace-nowrap"
                      >
                        Ещё
                      </button>
                    </div>
                  )}
                </div>

                <MusicSyncCard
                  disabled={selectedStrips.length === 0}
                  baseColor={activeColor}
                  onBeatFrame={handleMusicBeatFrame}
                />

                <div className="rounded-2xl border border-white/[0.08] bg-[#12151D] p-5 flex-1 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold text-slate-200">Команда контроллеру</h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('protocols')}
                      className="text-xs text-slate-400 hover:text-slate-100 transition-colors whitespace-nowrap"
                    >
                      Все байты →
                    </button>
                  </div>
                  <div className="space-y-2">
                    {liveTranslationPreview.map((item) => (
                      <div
                        key={item.protocol}
                        className="rounded-xl bg-[#0B0D12] border border-white/[0.06] px-3.5 py-2.5 space-y-1"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-300">{item.spec.shortName}</span>
                          <span className="text-slate-500 inline-flex items-center gap-1">
                            {item.encrypted && <Lock className="w-3 h-3 text-amber-400" />}
                            {item.encrypted ? 'AES-128' : item.spec.writeCharacteristicUuids[0].slice(4, 8).toUpperCase()}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-400 break-all tabular-nums">
                          {item.hex}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'schedules' && (
          <SchedulesView
            strips={strips}
            schedules={schedules}
            sleepTimer={sleepTimer}
            remainingSeconds={remainingSeconds}
            currentColor={activeColor}
            onUpsertSchedule={handleUpsertSchedule}
            onSyncAllClocks={handleSyncAllClocks}
            onStartSleepTimer={handleStartSleepTimer}
            onCancelSleepTimer={handleCancelSleepTimer}
          />
        )}

        {activeTab === 'scenes' && (
          <ScenesView
            scenes={scenes}
            selectedCount={selectedStrips.length || strips.length}
            currentColor={activeColor}
            currentBrightness={activeBrightness}
            currentEffect={activeEffect}
            currentSpeed={activeSpeed}
            onApplyScene={handleApplyScene}
            onSaveScene={handleSaveScene}
            onDeleteScene={handleDeleteScene}
          />
        )}

        {activeTab === 'protocols' && (
          <ProtocolsView
            strips={strips}
            logs={logs}
            onClearLogs={() => setLogs([])}
            onSendRawHex={handleSendRawHex}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
          />
        )}
      </main>

      <DeviceSettingsModal
        strip={settingsStrip}
        isReconnecting={Boolean(settingsStrip && reconnectingId === settingsStrip.id)}
        onClose={() => setSettingsStripId(null)}
        onRename={handleRenameStrip}
        onUpdateRoom={handleUpdateStripRoom}
        onUpdateProtocol={handleUpdateStripProtocol}
        onUpdateIdealBrightnessMode={handleUpdateIdealBrightnessMode}
        onReconnect={handleReconnectStrip}
        onDisconnect={handleDisconnectStrip}
        onRemove={handleRemoveStrip}
        onTestIdealCommand={handleTestIdealCommand}
      />
    </div>
  );
}
