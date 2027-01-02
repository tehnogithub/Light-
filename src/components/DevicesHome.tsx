import { memo, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bluetooth,
  BluetoothSearching,
  Check,
  ChevronRight,
  Copy,
  Layers,
  Link2,
  Link2Off,
  Minus,
  Plus,
  Power,
  Search,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Wifi,
} from 'lucide-react';
import type { LedScene, LedStrip, RGB } from '../types';
import { COLOR_SWATCHES, PROTOCOL_SPECS } from '../protocols/encoders';
import {
  getBluetoothUnavailableReason,
  isEmbeddedIframe,
  isWebBluetoothSupported,
} from '../protocols/webBluetooth';
import { isVirtualStrip } from '../drivers/registry';
import { rgbCss } from '../utils/color';
import { PRESET_SCENE_TEXT, localizeDefaultText, useLanguage } from '../i18n';
import { IosBluefyBanner } from './IosBluefyBanner';

interface DevicesHomeProps {
  strips: LedStrip[];
  scenes: LedScene[];
  pinnedSceneIds: string[];
  activeColor: RGB;
  activeBrightness: number;
  favoriteColors: RGB[];
  isScanning: boolean;
  scanError: string | null;
  reconnectingId: string | null;
  autoOpenLast: boolean;
  hapticsEnabled: boolean;
  keepAliveActive: boolean;
  onToggleAutoOpenLast: (enabled: boolean) => void;
  onToggleHapticsEnabled: (enabled: boolean) => void;
  onToggleKeepAliveActive: (enabled: boolean) => void;
  onScan: () => Promise<void>;
  onOpenAddWifi: () => void;
  onOpenAddManual: () => void;
  onOpenStrip: (id: string) => void;
  onOpenGroup: () => void;
  onOpenRoom: (room: string) => void;
  onOpenScenesTab: () => void;
  onApplyScene: (scene: LedScene) => void;
  onQuickColorChange: (rgb: RGB) => void;
  onQuickBrightnessChange: (brightness: number) => void;
  onTogglePower: (id: string) => void;
  onToggleRoomPower: (room: string, nextPower: boolean) => void;
  onRoomBrightnessChange: (room: string, brightness: number) => void;
  onStripBrightnessChange: (id: string, brightness: number) => void;
  onTurnOffAll: () => void;
  onMasterPowerAll: (nextPower: boolean) => void;
  onReconnect: (strip: LedStrip) => Promise<void>;
  onOpenSettings: (strip: LedStrip) => void;
  onDisconnectAll: () => void;
  onLoadDemo: () => void;
  onClearDemo: () => void;
}

export const DevicesHome = memo(function DevicesHome({
  strips,
  scenes,
  pinnedSceneIds,
  activeColor,
  activeBrightness,
  favoriteColors,
  isScanning,
  scanError,
  reconnectingId,
  autoOpenLast,
  hapticsEnabled,
  keepAliveActive,
  onToggleAutoOpenLast,
  onToggleHapticsEnabled,
  onToggleKeepAliveActive,
  onScan,
  onOpenAddWifi,
  onOpenAddManual,
  onOpenStrip,
  onOpenGroup,
  onOpenRoom,
  onOpenScenesTab,
  onApplyScene,
  onQuickColorChange,
  onQuickBrightnessChange,
  onTogglePower,
  onToggleRoomPower,
  onRoomBrightnessChange,
  onStripBrightnessChange,
  onTurnOffAll,
  onMasterPowerAll,
  onReconnect,
  onOpenSettings,
  onDisconnectAll,
  onLoadDemo,
  onClearDemo,
}: DevicesHomeProps) {
  const { lang, t } = useLanguage();
  const [query, setQuery] = useState('');
  const [selectedRoom, setSelectedRoom] = useState<string>('all');
  const [copied, setCopied] = useState(false);

  const bleSupported = isWebBluetoothSupported();
  const bleReason = getBluetoothUnavailableReason(lang);
  const embedded = isEmbeddedIframe();
  const hasDemo = strips.some(isVirtualStrip);
  const realCount = strips.filter((s) => !isVirtualStrip(s)).length;
  const activeCount = strips.filter((s) => s.power).length;
  const anyOn = activeCount > 0;
  const onlineCount = strips.filter((s) => isVirtualStrip(s) || s.connected).length;

  const avgAllBrightness = useMemo(() => {
    if (strips.length === 0) return activeBrightness;
    const target = anyOn ? strips.filter((s) => s.power) : strips;
    return Math.round(target.reduce((sum, s) => sum + s.brightness, 0) / target.length);
  }, [strips, anyOn, activeBrightness]);

  const quickScenes = useMemo(() => {
    const pinnedSet = new Set(pinnedSceneIds);
    const pinned = scenes.filter((sc) => pinnedSet.has(sc.id));
    const rest = scenes.filter((sc) => !pinnedSet.has(sc.id));
    return [...pinned, ...rest].slice(0, 8);
  }, [scenes, pinnedSceneIds]);

  const quickSwatches = useMemo(() => {
    const base = favoriteColors.length > 0 ? favoriteColors.slice(0, 5) : [];
    const presets = COLOR_SWATCHES.map((s) => s.rgb);
    const merged: RGB[] = [...base];
    for (const c of presets) {
      if (merged.length >= 6) break;
      if (!merged.some((m) => m.r === c.r && m.g === c.g && m.b === c.b)) {
        merged.push(c);
      }
    }
    return merged;
  }, [favoriteColors]);

  const rooms = Array.from(
    new Set(strips.map((s) => s.room.trim()).filter((r) => r.length > 0)),
  );
  const effectiveRoom = selectedRoom !== 'all' && !rooms.includes(selectedRoom) ? 'all' : selectedRoom;

  const filtered = strips.filter((s) => {
    if (effectiveRoom !== 'all' && s.room.trim() !== effectiveRoom) return false;
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return (
      s.name.toLowerCase().includes(q) ||
      s.room.toLowerCase().includes(q) ||
      PROTOCOL_SPECS[s.protocol].shortName.toLowerCase().includes(q)
    );
  });

  const realStrips = filtered.filter((s) => !isVirtualStrip(s));
  const virtualStrips = filtered.filter(isVirtualStrip);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const getSceneTitle = (sc: LedScene) => {
    const loc = sc.isPreset ? PRESET_SCENE_TEXT[sc.id] : undefined;
    return loc ? (lang === 'en' ? loc.nameEn : loc.nameRu) : sc.name;
  };

  // Empty state: calm ambient smart-lighting onboarding
  if (strips.length === 0) {
    return (
      <div className="max-w-xl mx-auto py-8 sm:py-16 flex flex-col items-center text-center space-y-8">
        <div className="relative flex items-center justify-center">
          <div
            aria-hidden="true"
            className="absolute w-64 h-64 rounded-full opacity-40 dark:opacity-50 pointer-events-none"
            style={{
              background:
                'radial-gradient(circle, rgba(245,183,98,0.45) 0%, rgba(245,183,98,0.12) 45%, transparent 72%)',
            }}
          />
          {isScanning && (
            <>
              <span
                aria-hidden="true"
                className="absolute w-40 h-40 rounded-full border border-amber-500/40 animate-ping"
              />
              <span
                aria-hidden="true"
                className="absolute w-32 h-32 rounded-full border border-amber-500/25"
              />
            </>
          )}

          <button
            type="button"
            disabled={isScanning || !bleSupported}
            onClick={() => void onScan()}
            className="relative w-28 h-28 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:scale-[1.03] active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed transition-transform flex flex-col items-center justify-center gap-2 shadow-[0_16px_44px_rgba(15,23,42,0.12)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.55)]"
            aria-label={t('Найти Bluetooth-ленты рядом', 'Scan for nearby Bluetooth strips')}
          >
            {isScanning ? (
              <BluetoothSearching className="w-10 h-10 text-amber-500" />
            ) : (
              <Bluetooth className="w-10 h-10 text-slate-900 dark:text-slate-100" />
            )}
          </button>
        </div>

        <div className="space-y-2.5">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 text-balance">
            {isScanning ? t('Ищем ленты рядом...', 'Scanning for strips...') : t('Найдите ваши LED-ленты', 'Find your LED strips')}
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-md mx-auto">
            {t(
              'Включите ленту, закройте родные приложения и другие вкладки с пультом, включите Bluetooth и «Устройства поблизости».',
              'Power on your strip, close native apps and other controller tabs, and enable Bluetooth & Nearby Devices.',
            )}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-center justify-center gap-2.5 w-full sm:w-auto">
          <button
            type="button"
            disabled={isScanning || !bleSupported}
            onClick={() => void onScan()}
            className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl text-sm font-semibold bg-[var(--text-primary)] text-[var(--bg-canvas)] hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed transition-opacity whitespace-nowrap"
          >
            <BluetoothSearching className="w-4 h-4" />
            <span>{isScanning ? t('Открыт список Bluetooth...', 'Bluetooth picker open...') : t('Найти ленту', 'Scan for strip')}</span>
          </button>

          <button
            type="button"
            onClick={onOpenAddWifi}
            className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl text-sm font-medium text-sky-700 dark:text-sky-200 border border-sky-500/25 bg-sky-500/10 hover:bg-sky-500/18 transition-colors whitespace-nowrap"
          >
            <Wifi className="w-4 h-4" />
            <span>Wi-Fi (WLED)</span>
          </button>

          <button
            type="button"
            onClick={onOpenAddManual}
            className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl text-sm font-medium text-slate-800 dark:text-slate-200 sh-card hover:border-slate-900/20 dark:hover:border-white/25 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{t('Добавить вручную', 'Add manually')}</span>
          </button>

          <button
            type="button"
            onClick={onLoadDemo}
            className="w-full sm:w-auto min-h-[44px] px-5 py-3 rounded-2xl text-sm font-medium text-slate-600 dark:text-slate-300 sh-card hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap"
          >
            {t('Попробовать демо', 'Try demo')}
          </button>
        </div>

        <IosBluefyBanner />

        {(scanError || !bleSupported) && (
          <div className="w-full rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-left space-y-3">
            <div className="flex items-start gap-3 text-sm text-amber-900 dark:text-amber-100">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <p className="leading-relaxed">{scanError || bleReason}</p>
            </div>
            <div className="flex items-center gap-3 pl-7">
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-200 hover:underline transition-colors"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? t('Ссылка скопирована', 'Link copied') : t('Скопировать ссылку', 'Copy link')}</span>
              </button>
            </div>
          </div>
        )}

        {embedded && bleSupported && !scanError && (
          <div className="w-full rounded-2xl sh-card p-4 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {t(
                'Если окно Bluetooth не открывается внутри предпросмотра — откройте ссылку в отдельной вкладке Chrome/Edge (или Bluefy на iOS).',
                'If the Bluetooth picker does not appear inside the preview frame, open this link in a standalone Chrome/Edge tab (or Bluefy on iOS).',
              )}
            </p>
            <button
              type="button"
              onClick={() => void handleCopyUrl()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-900/[0.06] dark:bg-white/[0.08] hover:bg-slate-900/[0.1] dark:hover:bg-white/[0.14] transition-colors whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? t('Готово', 'Done') : t('Копировать', 'Copy link')}</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Ambient Smart Lighting Hero Block */}
      <section
        aria-label={t('Общее управление светом', 'Master lighting control')}
        className="relative overflow-hidden rounded-3xl sh-card p-5 sm:p-7"
      >
        {/* Soft GPU-friendly ambient color wash (pure radial-gradient, no blur filter) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-20 w-[420px] h-[420px] sm:w-[520px] sm:h-[520px] rounded-full transition-opacity duration-300"
          style={{
            background: `radial-gradient(circle, ${rgbCss(activeColor, 0.42)} 0%, ${rgbCss(activeColor, 0.14)} 38%, transparent 68%)`,
            opacity: anyOn ? 0.5 + (avgAllBrightness / 100) * 0.45 : 0.1,
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 -left-24 w-80 h-80 rounded-full opacity-25 dark:opacity-30"
          style={{
            background: 'radial-gradient(circle, rgba(245,183,98,0.34) 0%, transparent 68%)',
          }}
        />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          {/* Left: Status headline & primary counts */}
          <div className="space-y-3 min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <span>
                {anyOn
                  ? t(`Горит ${activeCount} из ${strips.length}`, `${activeCount} of ${strips.length} on`)
                  : t('Весь свет выключен', 'All lights off')}
              </span>
              <span aria-hidden="true" className="opacity-40">·</span>
              <span className="tabular-nums">
                {t(`В сети ${onlineCount}`, `${onlineCount} online`)}
              </span>
            </div>

            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => onMasterPowerAll(!anyOn)}
                aria-label={anyOn ? t('Выключить все ленты', 'Turn off all strips') : t('Включить все ленты', 'Turn on all strips')}
                className={`w-14 h-14 sm:w-16 sm:h-16 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-95 border ${
                  anyOn
                    ? 'bg-slate-900 dark:bg-white/[0.12] border-slate-900/10 dark:border-white/[0.22] text-white'
                    : 'bg-[var(--bg-surface-inset)] border-[var(--border-hairline)] text-slate-500 dark:text-slate-400 hover:text-[var(--text-primary)]'
                }`}
                style={
                  anyOn
                    ? {
                        boxShadow: `0 0 28px ${rgbCss(activeColor, 0.36)}`,
                      }
                    : undefined
                }
              >
                <Power
                  className="w-6 h-6 sm:w-7 sm:h-7"
                  style={anyOn ? { color: rgbCss(activeColor) } : undefined}
                />
              </button>

              <div className="min-w-0">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 tabular-nums">
                  {anyOn ? `${avgAllBrightness}%` : t('Выкл', 'Off')}
                </h1>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 truncate">
                  {anyOn
                    ? t('Общая яркость активного света', 'Average active brightness')
                    : t('Нажмите кнопку питания или выберите сцену', 'Tap power or choose a scene')}
                </p>
              </div>
            </div>
          </div>

          {/* Right: Quick brightness slider & color swatches */}
          <div className="flex flex-col gap-4 lg:w-[390px] shrink-0">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <Sun className="w-3.5 h-3.5" />
                  <span>{t('Яркость', 'Brightness')}</span>
                </span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-200">
                  {avgAllBrightness}%
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={100}
                value={avgAllBrightness}
                onChange={(e) => onQuickBrightnessChange(Number(e.target.value))}
                aria-label={t('Общая яркость всех лент', 'Master brightness')}
                className="studio-slider w-full"
                style={{
                  background: `linear-gradient(90deg, ${anyOn ? rgbCss(activeColor) : '#64748B'} 0%, ${anyOn ? rgbCss(activeColor) : '#94A3B8'} ${avgAllBrightness}%, var(--slider-track) ${avgAllBrightness}%)`,
                }}
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {quickSwatches.map((rgb, idx) => {
                  const selected =
                    anyOn &&
                    rgb.r === activeColor.r &&
                    rgb.g === activeColor.g &&
                    rgb.b === activeColor.b;
                  return (
                    <button
                      key={`${rgb.r}-${rgb.g}-${rgb.b}-${idx}`}
                      type="button"
                      onClick={() => onQuickColorChange(rgb)}
                      aria-label={`RGB(${rgb.r}, ${rgb.g}, ${rgb.b})`}
                      className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full transition-transform hover:scale-110 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-surface)] ${
                        selected
                          ? 'ring-2 ring-amber-500 ring-offset-2 ring-offset-[var(--bg-surface)]'
                          : 'border border-black/10 dark:border-white/15'
                      }`}
                      style={{
                        backgroundColor: rgbCss(rgb),
                        boxShadow: selected ? `0 0 12px ${rgbCss(rgb, 0.55)}` : undefined,
                      }}
                    />
                  );
                })}
              </div>

              <button
                type="button"
                onClick={strips.length >= 2 ? onOpenGroup : () => onOpenStrip(strips[0].id)}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold text-slate-900 dark:text-slate-100 bg-slate-900/[0.06] dark:bg-white/[0.08] hover:bg-slate-900/[0.11] dark:hover:bg-white/[0.14] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{t('Цвет и эффекты', 'Color')}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Horizontal Quick Scenes Bar (inspired by smart-home scene pills) */}
      {quickScenes.length > 0 && (
        <section className="space-y-2.5" aria-label={t('Быстрые сцены', 'Quick scenes')}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('Быстрые сцены', 'Your scenes')}
            </h2>
            <button
              type="button"
              onClick={onOpenScenesTab}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap"
            >
              <span>{t('Все сцены', 'Configure')}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
            {quickScenes.map((sc) => {
              const isRainbow =
                sc.effect === 'rainbow' ||
                sc.effect === 'rainbow-wave' ||
                sc.effect === 'spectrum-flow';
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => onApplyScene(sc)}
                  className="shrink-0 min-h-[44px] inline-flex items-center gap-2.5 px-4 py-2.5 rounded-2xl sh-card hover:border-slate-900/20 dark:hover:border-white/25 active:scale-[0.98] transition-all text-left"
                >
                  <span
                    aria-hidden="true"
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{
                      background: isRainbow
                        ? 'conic-gradient(#FF3B5C, #FF9F1C, #2DD881, #22B8CF, #5C6BFF, #E03CC4, #FF3B5C)'
                        : rgbCss(sc.color),
                      boxShadow: `0 0 10px ${rgbCss(sc.color, 0.45)}`,
                    }}
                  />
                  <span className="text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap">
                    {getSceneTitle(sc)}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <IosBluefyBanner />

      {scanError && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-amber-900 dark:text-amber-100">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <p>{scanError}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyUrl()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-white/60 dark:bg-white/[0.1] hover:bg-white dark:hover:bg-white/[0.16] transition-colors whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? t('Скопировано', 'Copied') : t('Копировать ссылку', 'Copy link')}</span>
          </button>
        </div>
      )}

      {/* Room filter + search + quick room cards with inline brightness +/- */}
      {(rooms.length >= 1 && strips.length >= 2) || strips.length >= 5 ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {rooms.length >= 1 && strips.length >= 2 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => setSelectedRoom('all')}
                className={`px-3.5 py-2 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                  effectiveRoom === 'all'
                    ? 'bg-[var(--text-primary)] border-[var(--text-primary)] text-[var(--bg-canvas)]'
                    : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t('Все комнаты', 'All rooms')}
              </button>
              {rooms.map((room) => (
                <button
                  key={room}
                  type="button"
                  onClick={() => setSelectedRoom(room)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                    effectiveRoom === room
                      ? 'bg-[var(--text-primary)] border-[var(--text-primary)] text-[var(--bg-canvas)]'
                      : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {localizeDefaultText(room, lang)}
                </button>
              ))}
            </div>
          )}

          {strips.length >= 5 && (
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('Поиск по названию или комнате', 'Search by name or room')}
                className="w-full rounded-xl sh-card pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-amber-500/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60"
              />
            </div>
          )}
        </div>
      ) : null}

      {/* Selected Room Bar */}
      {effectiveRoom !== 'all' && (() => {
        const roomStrips = strips.filter((s) => s.room.trim() === effectiveRoom);
        if (roomStrips.length === 0) return null;
        const roomAnyOn = roomStrips.some((s) => s.power);
        const avgBrightness = Math.round(
          roomStrips.reduce((sum, s) => sum + s.brightness, 0) / roomStrips.length,
        );
        return (
          <div className="rounded-2xl sh-card px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onToggleRoomPower(effectiveRoom, !roomAnyOn)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap ${
                  roomAnyOn
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-200 hover:bg-emerald-500/22'
                    : 'sh-inset text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                <span>
                  {localizeDefaultText(effectiveRoom, lang)}:{' '}
                  {roomAnyOn ? t('Выкл все', 'Turn off') : t('Вкл все', 'Turn on')}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onOpenRoom(effectiveRoom)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium sh-inset text-slate-700 dark:text-slate-200 hover:border-slate-900/20 dark:hover:border-white/25 transition-colors whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{t('Пульт комнаты', 'Room remote')}</span>
              </button>
              <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
                {t(`${roomStrips.length} шт.`, `${roomStrips.length} strips`)}
              </span>
            </div>

            <div className="flex items-center gap-3 sm:w-64">
              <button
                type="button"
                onClick={() => onRoomBrightnessChange(effectiveRoom, Math.max(1, avgBrightness - 10))}
                aria-label={t('Уменьшить яркость комнаты', 'Decrease room brightness')}
                className="w-10 h-10 rounded-full sh-inset flex items-center justify-center shrink-0 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <Minus className="w-4 h-4" />
              </button>
              <input
                type="range"
                min={1}
                max={100}
                value={avgBrightness}
                onChange={(e) => onRoomBrightnessChange(effectiveRoom, Number(e.target.value))}
                aria-label={t(
                  `Яркость комнаты ${localizeDefaultText(effectiveRoom, 'ru')}`,
                  `Room brightness for ${localizeDefaultText(effectiveRoom, 'en')}`,
                )}
                className="studio-slider studio-slider-sm flex-1"
                style={{
                  background: `linear-gradient(90deg, ${roomAnyOn ? 'var(--accent-warm)' : '#94A3B8'} ${avgBrightness}%, var(--slider-track) ${avgBrightness}%)`,
                }}
              />
              <button
                type="button"
                onClick={() => onRoomBrightnessChange(effectiveRoom, Math.min(100, avgBrightness + 10))}
                aria-label={t('Увеличить яркость комнаты', 'Increase room brightness')}
                className="w-10 h-10 rounded-full sh-inset flex items-center justify-center shrink-0 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <Plus className="w-4 h-4" />
              </button>
              <span className="w-9 text-right font-mono text-xs text-slate-700 dark:text-slate-200 tabular-nums">
                {avgBrightness}%
              </span>
            </div>
          </div>
        );
      })()}

      {/* Sleek Room Cards with inline brightness +/- (matching reference design) */}
      {effectiveRoom === 'all' && rooms.length >= 2 && (
        <section className="space-y-2.5" aria-label={t('Комнаты', 'Rooms')}>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t('Комнаты', 'Your rooms')}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {rooms.map((room) => {
              const roomStrips = strips.filter((s) => s.room.trim() === room);
              const roomAnyOn = roomStrips.some((s) => s.power);
              const firstOn = roomStrips.find((s) => s.power) ?? roomStrips[0];
              const avgBrightness = Math.round(
                roomStrips.reduce((sum, s) => sum + s.brightness, 0) / Math.max(1, roomStrips.length),
              );
              const tint = firstOn ? rgbCss(firstOn.color, 0.25) : 'rgba(148,163,184,0.12)';
              return (
                <div
                  key={`room-ctrl-${room}`}
                  className="relative overflow-hidden rounded-2xl sh-card p-4 flex flex-col gap-3.5"
                >
                  {roomAnyOn && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -top-12 -right-12 w-48 h-48 rounded-full"
                      style={{
                        background: `radial-gradient(circle, ${tint} 0%, transparent 68%)`,
                      }}
                    />
                  )}
                  <div className="relative flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onOpenRoom(room)}
                      className="min-w-0 text-left flex-1 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-surface)] group"
                    >
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 group-hover:text-amber-600 dark:group-hover:text-amber-300 transition-colors truncate">
                        {localizeDefaultText(room, lang)}
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums truncate mt-0.5">
                        {t(`${roomStrips.length} устр.`, `${roomStrips.length} devices`)}
                        <span aria-hidden="true" className="mx-1.5 opacity-50">·</span>
                        {roomAnyOn ? t('Включено', 'On') : t('Выкл', 'Off')}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleRoomPower(room, !roomAnyOn)}
                      aria-label={t(
                        `${roomAnyOn ? 'Выключить' : 'Включить'} комнату ${localizeDefaultText(room, 'ru')}`,
                        `${roomAnyOn ? 'Turn off' : 'Turn on'} room ${localizeDefaultText(room, 'en')}`,
                      )}
                      className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                        roomAnyOn
                          ? 'bg-slate-900 text-amber-300 border-slate-900/10 dark:bg-white/[0.12] dark:border-white/[0.2] dark:text-amber-300'
                          : 'sh-inset text-slate-500 hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Power className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Thin inline brightness slider */}
                  <div className="relative flex items-center gap-3 pt-2.5 border-t border-[var(--border-hairline)]">
                    <Sun className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <input
                      type="range"
                      min={1}
                      max={100}
                      value={avgBrightness}
                      onChange={(e) => onRoomBrightnessChange(room, Number(e.target.value))}
                      aria-label={t(
                        `Яркость комнаты ${localizeDefaultText(room, 'ru')}`,
                        `Room brightness for ${localizeDefaultText(room, 'en')}`,
                      )}
                      className="studio-slider studio-slider-sm flex-1"
                      style={{
                        background: `linear-gradient(90deg, ${roomAnyOn ? 'var(--accent-warm)' : '#94A3B8'} ${avgBrightness}%, var(--slider-track) ${avgBrightness}%)`,
                      }}
                    />
                    <span className="w-9 text-right font-mono text-xs font-medium text-[var(--text-secondary)] tabular-nums shrink-0">
                      {roomAnyOn ? `${avgBrightness}%` : '0%'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Devices Section */}
      {(() => {
        const renderStripCard = (strip: LedStrip) => {
          const spec = PROTOCOL_SPECS[strip.protocol];
          const isDemo = isVirtualStrip(strip);
          const isWifi = strip.connectionType === 'wifi';
          const isOfflineReal = !isDemo && !strip.connected;
          const isBusy = reconnectingId === strip.id;
          const isRainbow =
            strip.effect === 'rainbow' ||
            strip.effect === 'rainbow-wave' ||
            strip.effect === 'spectrum-flow';

          return (
            <div
              key={strip.id}
              className={`relative overflow-hidden rounded-2xl p-5 flex flex-col justify-between gap-4 transition-all ${
                isDemo
                  ? 'border border-dashed border-sky-500/35 bg-[var(--bg-surface)]'
                  : 'sh-card hover:border-[var(--border-strong)]'
              }`}
            >
              {strip.power && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-16 -left-14 w-56 h-56 rounded-full transition-opacity duration-200"
                  style={{
                    background: isRainbow
                      ? 'radial-gradient(circle, rgba(245,183,98,0.42) 0%, rgba(168,85,247,0.16) 42%, transparent 68%)'
                      : `radial-gradient(circle, ${rgbCss(strip.color, 0.4)} 0%, ${rgbCss(strip.color, 0.12)} 42%, transparent 68%)`,
                    opacity: 0.25 + (strip.brightness / 100) * 0.4,
                  }}
                />
              )}

              <div className="relative flex items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onOpenStrip(strip.id)}
                  className="flex items-center gap-3.5 text-left min-w-0 flex-1 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-surface)]"
                >
                  <span
                    className="w-12 h-12 rounded-2xl shrink-0 border border-black/[0.08] dark:border-white/[0.14] flex items-center justify-center transition-all"
                    style={{
                      background: strip.power
                        ? isRainbow
                          ? 'conic-gradient(#FF3B5C, #FF9F1C, #2DD881, #22B8CF, #5C6BFF, #E03CC4, #FF3B5C)'
                          : rgbCss(strip.color)
                        : 'var(--bg-surface-inset)',
                      opacity: strip.power ? 0.5 + (strip.brightness / 100) * 0.5 : 0.85,
                      boxShadow: strip.power
                        ? `0 0 22px ${rgbCss(strip.color, 0.36)}`
                        : 'none',
                    }}
                  >
                    {!strip.power && (
                      isWifi ? (
                        <Wifi className="w-5 h-5 text-slate-400" />
                      ) : isDemo ? (
                        <Sparkles className="w-5 h-5 text-sky-400/70" />
                      ) : (
                        <Bluetooth className="w-5 h-5 text-slate-400" />
                      )
                    )}
                  </span>

                  <div className="min-w-0">
                    <div className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {localizeDefaultText(strip.name, lang)}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5">
                      {strip.room.trim() && (
                        <>
                          <span>{localizeDefaultText(strip.room.trim(), lang)}</span>
                          <span aria-hidden="true" className="opacity-40">·</span>
                        </>
                      )}
                      <span>
                        {isWifi
                          ? `WLED${strip.wifiLedCount ? ` ${strip.wifiLedCount}` : ''}`
                          : spec.shortName}
                      </span>
                      <span aria-hidden="true" className="opacity-40">·</span>
                      <span
                        className={
                          isDemo
                            ? 'text-sky-600 dark:text-sky-300'
                            : isOfflineReal
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                        }
                      >
                        {isDemo
                          ? t('Демо', 'Demo')
                          : isWifi
                            ? strip.connected
                              ? t('Wi-Fi', 'Wi-Fi')
                              : t('Не в сети', 'Offline')
                            : strip.connected
                              ? t('В сети', 'Online')
                              : t('Не в сети', 'Offline')}
                      </span>
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onTogglePower(strip.id)}
                  aria-label={
                    strip.power
                      ? t(`Выключить ${localizeDefaultText(strip.name, 'ru')}`, `Turn off ${localizeDefaultText(strip.name, 'en')}`)
                      : t(`Включить ${localizeDefaultText(strip.name, 'ru')}`, `Turn on ${localizeDefaultText(strip.name, 'en')}`)
                  }
                  className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 border transition-transform active:scale-95 ${
                    strip.power
                      ? 'bg-slate-900 border-slate-900/10 text-white dark:bg-white/[0.14] dark:border-white/[0.22]'
                      : 'sh-inset text-slate-500 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Power
                    className="w-4 h-4"
                    style={strip.power ? { color: rgbCss(strip.color) } : undefined}
                  />
                </button>
              </div>

              {/* Thin inline brightness slider */}
              <div className="relative flex items-center gap-3">
                <Sun className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <input
                  type="range"
                  min={1}
                  max={100}
                  value={strip.brightness}
                  onChange={(e) => onStripBrightnessChange(strip.id, Number(e.target.value))}
                  aria-label={t(
                    `Яркость ${localizeDefaultText(strip.name, 'ru')}`,
                    `Brightness for ${localizeDefaultText(strip.name, 'en')}`,
                  )}
                  className="studio-slider studio-slider-sm flex-1"
                  style={{
                    background: `linear-gradient(90deg, ${strip.power ? (isRainbow ? 'var(--accent-warm)' : rgbCss(strip.color)) : '#94A3B8'} ${strip.brightness}%, var(--slider-track) ${strip.brightness}%)`,
                  }}
                />
                <span className="w-9 text-right font-mono text-xs text-[var(--text-secondary)] tabular-nums shrink-0">
                  {strip.power ? `${strip.brightness}%` : '0%'}
                </span>
              </div>

              <div className="relative pt-2.5 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => onOpenStrip(strip.id)}
                  className="inline-flex items-center gap-1 min-h-[40px] pr-2 text-[var(--text-secondary)] hover:text-amber-600 dark:hover:text-amber-300 font-medium transition-colors rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
                >
                  <span>{t('Открыть пульт', 'Open remote')}</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>

                <div className="flex items-center gap-1.5">
                  {isOfflineReal && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void onReconnect(strip)}
                      className="inline-flex items-center gap-1 min-h-[40px] px-3 rounded-xl text-amber-700 dark:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 disabled:opacity-50 font-medium transition-colors"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>
                        {isBusy
                          ? t('Связь...', 'Linking...')
                          : isWifi
                            ? t('Проверить', 'Check')
                            : t('Подкл.', 'Connect')}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenSettings(strip)}
                    aria-label={t(`Настройки ${strip.name}`, `Settings for ${strip.name}`)}
                    className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 hover:text-[var(--text-primary)] hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.08] transition-colors"
                  >
                    <Settings2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          );
        };

        return (
          <div className="space-y-7">
            <section className="space-y-3" aria-label={t('Реальные устройства', 'Real devices')}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t(`Устройства (${realCount})`, `Devices (${realCount})`)}
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  {anyOn && (
                    <button
                      type="button"
                      onClick={onTurnOffAll}
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium sh-card text-rose-600 dark:text-rose-300 hover:bg-rose-500/[0.06] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/70"
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>{t('Выключить всё', 'All off')}</span>
                    </button>
                  )}
                  {strips.some((s) => s.connectionType === 'ble' && s.connected) && (
                    <button
                      type="button"
                      onClick={onDisconnectAll}
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium sh-card text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
                    >
                      <Link2Off className="w-3.5 h-3.5" />
                      <span>{t('Отключить BLE', 'Disconnect')}</span>
                    </button>
                  )}
                  {strips.length >= 2 && (
                    <button
                      type="button"
                      onClick={onOpenGroup}
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium sh-card text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>{t(`Группа (${strips.length})`, `Group (${strips.length})`)}</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {realStrips.map(renderStripCard)}

                {/* Add device actions card */}
                <div className="grid grid-cols-3 gap-2.5 min-h-[144px]">
                  <button
                    type="button"
                    disabled={isScanning}
                    onClick={() => void onScan()}
                    className="rounded-2xl border border-dashed border-slate-900/[0.16] dark:border-white/[0.14] hover:border-slate-900/[0.32] dark:hover:border-white/[0.32] bg-white/50 dark:bg-transparent hover:bg-white dark:hover:bg-white/[0.03] p-3 flex flex-col items-center justify-center gap-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white disabled:opacity-50 transition-colors text-center"
                  >
                    {isScanning ? (
                      <BluetoothSearching className="w-5 h-5 text-amber-500" />
                    ) : (
                      <Bluetooth className="w-5 h-5" />
                    )}
                    <span className="text-xs font-medium leading-tight">
                      {isScanning ? t('Поиск...', 'Scan...') : 'Bluetooth'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenAddWifi}
                    className="rounded-2xl border border-dashed border-sky-500/30 hover:border-sky-500/55 bg-sky-500/[0.05] hover:bg-sky-500/[0.1] p-3 flex flex-col items-center justify-center gap-2 text-sky-700 dark:text-sky-300 transition-colors text-center"
                  >
                    <Wifi className="w-5 h-5" />
                    <span className="text-xs font-medium leading-tight">Wi-Fi WLED</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenAddManual}
                    className="rounded-2xl border border-dashed border-slate-900/[0.16] dark:border-white/[0.14] hover:border-slate-900/[0.32] dark:hover:border-white/[0.32] bg-white/50 dark:bg-transparent hover:bg-white dark:hover:bg-white/[0.03] p-3 flex flex-col items-center justify-center gap-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors text-center"
                  >
                    <Plus className="w-5 h-5" />
                    <span className="text-xs font-medium leading-tight">
                      {t('Вручную', 'Manual')}
                    </span>
                  </button>
                </div>
              </div>
            </section>

            {virtualStrips.length > 0 && (
              <section
                className="space-y-3 pt-4 border-t border-slate-900/[0.07] dark:border-white/[0.07]"
                aria-label={t('Демо-режим', 'Demo mode')}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <h2 className="text-sm font-semibold text-sky-700 dark:text-sky-300">
                      {t(
                        `Виртуальные демо-ленты (${virtualStrips.length})`,
                        `Virtual demo strips (${virtualStrips.length})`,
                      )}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {t(
                        'Для проверки сцен и групп без физического контроллера.',
                        'Preview scenes and groups without physical hardware.',
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onClearDemo}
                    className="inline-flex items-center justify-center min-h-[40px] px-3.5 py-2 rounded-xl border border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/20 text-xs font-semibold text-sky-800 dark:text-sky-200 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/70"
                  >
                    {realCount === 0
                      ? t('Выйти из демо', 'Exit demo')
                      : t('Убрать демо', 'Remove demo')}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {virtualStrips.map(renderStripCard)}
                </div>
              </section>
            )}
          </div>
        );
      })()}

      {/* Preferences strip */}
      <div className="pt-3 border-t border-slate-900/[0.06] dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
          <label className="inline-flex items-center gap-2 select-none cursor-pointer hover:text-slate-900 dark:hover:text-slate-200 transition-colors">
            <input
              type="checkbox"
              checked={autoOpenLast}
              onChange={(e) => onToggleAutoOpenLast(e.target.checked)}
              className="rounded border-slate-300 dark:border-white/25 accent-amber-500 w-4 h-4"
            />
            <span>
              {t(
                'Открывать пульт последней ленты при входе',
                'Open last used strip on launch',
              )}
            </span>
          </label>

          <label className="inline-flex items-center gap-2 select-none cursor-pointer hover:text-slate-900 dark:hover:text-slate-200 transition-colors">
            <input
              type="checkbox"
              checked={hapticsEnabled}
              onChange={(e) => onToggleHapticsEnabled(e.target.checked)}
              className="rounded border-slate-300 dark:border-white/25 accent-amber-500 w-4 h-4"
            />
            <span>{t('Вибрация при нажатиях', 'Haptic feedback')}</span>
          </label>

          <label className="inline-flex items-center gap-2 select-none cursor-pointer hover:text-slate-900 dark:hover:text-slate-200 transition-colors">
            <input
              type="checkbox"
              checked={keepAliveActive}
              onChange={(e) => onToggleKeepAliveActive(e.target.checked)}
              className="rounded border-slate-300 dark:border-white/25 accent-amber-500 w-4 h-4"
            />
            <span>
              {t(
                'Держать Bluetooth активным во время таймеров',
                'Keep Bluetooth alive during timers',
              )}
            </span>
          </label>
        </div>

        {!hasDemo && realCount > 0 && (
          <button
            type="button"
            onClick={onLoadDemo}
            className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 underline-offset-4 hover:underline whitespace-nowrap"
          >
            {t('Добавить демо-ленты', 'Add demo devices')}
          </button>
        )}
      </div>
    </div>
  );
});
