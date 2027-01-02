import { memo, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Gauge,
  Link2,
  Maximize2,
  Minimize2,
  Power,
  Settings2,
  Sparkles,
  Sun,
} from 'lucide-react';
import type {
  AppTab,
  EffectBookmark,
  EffectId,
  IdealMultMode,
  LedStrip,
  RGB,
  RainbowDirection,
  SleepTimerState,
} from '../types';
import { EFFECT_LIST, PROTOCOL_SPECS } from '../protocols/encoders';
import { isVirtualStrip, summarizeGroupCapabilities } from '../drivers/registry';
import { rgbCss } from '../utils/color';
import { EFFECT_LABELS, localizeDefaultText, useLanguage } from '../i18n';
import { StripVisualizer } from './StripVisualizer';
import { ColorControlCard } from './control/ColorControlCard';
import { RainbowWavePanel } from './control/RainbowWavePanel';
import {
  ControlPacketPreview,
  QuickSleepTimerStrip,
  type LiveTranslationItem,
} from './control/ControlExtras';

export type { LiveTranslationItem };

interface ControlViewProps {
  strips: LedStrip[];
  selectedStrips: LedStrip[];
  activeColor: RGB;
  activeBrightness: number;
  activeEffect: EffectId;
  activeSpeed: number;
  activeRainbowDirection: RainbowDirection;
  activeRainbowMultCode: number;
  activeIdealMultMode: IdealMultMode;
  activeMagicSubtype: 3 | 6;
  activeMagicEffectCode: number;
  hasSelectedIdealT2: boolean;
  hasSelectedMagic: boolean;
  anySelectedOn: boolean;
  allSelected: boolean;
  hexDraft: string;
  favoriteColors: RGB[];
  effectBookmarks: EffectBookmark[];
  smoothTransitionMs: number;
  compactMode: boolean;
  sleepTimer: SleepTimerState | null;
  remainingSeconds: number;
  reconnectingId: string | null;
  liveTranslationPreview: LiveTranslationItem[];
  onNavigate: (tab: AppTab) => void;
  onOpenSettings: (stripId: string) => void;
  onToggleCompactMode: () => void;
  onSmoothTransitionChange: (ms: number) => void;
  onOpenQrSync: () => void;
  onCopyToAllStrips: () => void;
  onMasterPower: (nextPower: boolean) => void;
  onReconnectStrip: (strip: LedStrip) => Promise<void>;
  onToggleSelectAll: () => void;
  onToggleSelectStrip: (id: string) => void;
  onColorChange: (rgb: RGB) => void;
  onHexCommit: (value: string) => void;
  onSaveFavoriteColor: () => void;
  onRemoveFavoriteColor: (idx: number) => void;
  onBrightnessChange: (brightness: number) => void;
  onEffectChange: (effect: EffectId) => void;
  onSpeedChange: (speed: number) => void;
  onRainbowDirectionChange: (direction: RainbowDirection) => void;
  onRainbowMultCodeChange: (code: number) => void;
  onRainbowFormatChange: (mode: IdealMultMode) => void;
  onMagicSubtypeChange: (subType: 3 | 6) => void;
  onMagicEffectCodeChange: (code: number) => void;
  onSaveBookmark: (name: string) => void;
  onRenameBookmark: (id: string, name: string) => void;
  onApplyBookmark: (bookmark: EffectBookmark) => void;
  onDeleteBookmark: (id: string) => void;
  onExportPresets: () => void;
  onImportPresets: (file: File) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onStartSleepTimer: (minutes: number, fadeOut: boolean, targetIds: string[]) => void;
  onCancelSleepTimer: () => void;
}

const BRIGHTNESS_PRESETS = [10, 30, 65, 100];

export const ControlView = memo(function ControlView({
  strips,
  selectedStrips,
  activeColor,
  activeBrightness,
  activeEffect,
  activeSpeed,
  activeRainbowDirection,
  activeRainbowMultCode,
  activeIdealMultMode,
  activeMagicSubtype,
  activeMagicEffectCode,
  hasSelectedIdealT2,
  hasSelectedMagic,
  anySelectedOn,
  allSelected,
  hexDraft,
  favoriteColors,
  effectBookmarks,
  smoothTransitionMs,
  compactMode,
  sleepTimer,
  remainingSeconds,
  reconnectingId,
  liveTranslationPreview,
  onNavigate,
  onOpenSettings,
  onToggleCompactMode,
  onSmoothTransitionChange,
  onOpenQrSync,
  onCopyToAllStrips,
  onMasterPower,
  onReconnectStrip,
  onToggleSelectAll,
  onToggleSelectStrip,
  onColorChange,
  onHexCommit,
  onSaveFavoriteColor,
  onRemoveFavoriteColor,
  onBrightnessChange,
  onEffectChange,
  onSpeedChange,
  onRainbowDirectionChange,
  onRainbowMultCodeChange,
  onRainbowFormatChange,
  onMagicSubtypeChange,
  onMagicEffectCodeChange,
  onSaveBookmark,
  onRenameBookmark,
  onApplyBookmark,
  onDeleteBookmark,
  onExportPresets,
  onImportPresets,
  onExportBackup,
  onImportBackup,
  onStartSleepTimer,
  onCancelSleepTimer,
}: ControlViewProps) {
  const { lang, t } = useLanguage();
  const [mobileSection, setMobileSection] = useState<'color' | 'effects' | 'settings'>('color');

  const offlineSelectedReal = useMemo(
    () => selectedStrips.filter((s) => !isVirtualStrip(s) && !s.connected),
    [selectedStrips],
  );
  const primaryOffline = offlineSelectedReal[0] ?? null;

  const groupSummary = useMemo(
    () => summarizeGroupCapabilities(selectedStrips),
    [selectedStrips],
  );
  const supportsProtocolCodes = groupSummary.any.magicSubtypes || groupSummary.any.multEffect;
  const hasRainbowDirectionSupport = supportsProtocolCodes;

  const rooms = useMemo(
    () => Array.from(new Set(strips.map((s) => s.room.trim()).filter((r) => r.length > 0))),
    [strips],
  );

  const selectedSubtitle = useMemo(() => {
    if (selectedStrips.length === 0) return t('Отметьте нужные ленты ниже', 'Select strips below');
    if (selectedStrips.length === 1) {
      const s = selectedStrips[0];
      const roomPrefix = s.room.trim() ? `${localizeDefaultText(s.room.trim(), lang)} · ` : '';
      const techLabel =
        s.connectionType === 'wifi'
          ? `WLED${s.wifiLedCount ? ` ${s.wifiLedCount} LED` : ''} · Wi-Fi`
          : PROTOCOL_SPECS[s.protocol].shortName;
      const statusLabel =
        s.connectionType === 'virtual'
          ? t('Демо', 'Demo')
          : s.connected
            ? t('Подключено', 'Connected')
            : t('Не в сети', 'Offline');
      return `${roomPrefix}${techLabel} · ${statusLabel}`;
    }
    const labels = Array.from(
      new Set(
        selectedStrips.map((s) =>
          s.connectionType === 'wifi' ? 'WLED Wi-Fi' : PROTOCOL_SPECS[s.protocol].shortName,
        ),
      ),
    );
    return labels.join(' · ');
  }, [selectedStrips, lang, t]);

  const disabled = selectedStrips.length === 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('devices')}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-300 sh-card hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t('Устройства', 'Devices')}</span>
          </button>
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
              {selectedStrips.length === 1
                ? localizeDefaultText(selectedStrips[0].name, lang)
                : selectedStrips.length > 1
                  ? t(`Группа (${selectedStrips.length})`, `Group (${selectedStrips.length})`)
                  : t('Лента не выбрана', 'No strip selected')}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{selectedSubtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleCompactMode}
            title={
              compactMode
                ? t('Развернуть полный пульт', 'Show full remote')
                : t('Компактный пульт (только главное)', 'Compact remote (essentials only)')
            }
            aria-label={
              compactMode
                ? t('Развернуть полный пульт', 'Show full remote')
                : t('Компактный пульт', 'Compact remote')
            }
            className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
              compactMode
                ? 'border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                : 'sh-card text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {compactMode ? <Maximize2 className="w-3.5 h-3.5" /> : <Minimize2 className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">
              {compactMode ? t('Полный', 'Full') : t('Компакт', 'Compact')}
            </span>
          </button>

          {selectedStrips.length === 1 && strips.length >= 2 && (
            <button
              type="button"
              onClick={onCopyToAllStrips}
              title={t('Скопировать цвет, яркость и режим на все ленты', 'Copy color, brightness, and mode to all strips')}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl sh-card text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{t('На все', 'Sync all')}</span>
            </button>
          )}

          {selectedStrips.length === 1 && (
            <button
              type="button"
              onClick={() => onOpenSettings(selectedStrips[0].id)}
              aria-label={t('Настройки ленты', 'Strip settings')}
              className="min-h-[40px] min-w-[40px] p-2.5 rounded-xl sh-card text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors flex items-center justify-center"
            >
              <Settings2 className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            disabled={disabled}
            onClick={() => onMasterPower(!anySelectedOn)}
            className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl text-sm font-semibold transition-all whitespace-nowrap disabled:opacity-40 ${
              anySelectedOn
                ? 'bg-slate-900 text-white dark:bg-white/[0.14] dark:text-slate-100 hover:opacity-95'
                : 'sh-card text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
            style={
              anySelectedOn
                ? { boxShadow: `0 0 20px ${rgbCss(activeColor, 0.3)}` }
                : undefined
            }
          >
            <Power
              className="w-4 h-4"
              style={anySelectedOn ? { color: rgbCss(activeColor) } : undefined}
            />
            <span>{anySelectedOn ? t('Выключить', 'Turn off') : t('Включить', 'Turn on')}</span>
          </button>
        </div>
      </div>

      {primaryOffline && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-amber-900 dark:text-amber-100">
            {offlineSelectedReal.length === 1
              ? primaryOffline.connectionType === 'wifi'
                ? t(
                    `Wi-Fi контроллер «${localizeDefaultText(primaryOffline.name, 'ru')}» сейчас не в сети. Проверьте доступность в локальной сети.`,
                    `Wi-Fi controller "${localizeDefaultText(primaryOffline.name, 'en')}" is offline. Check local network reachability.`,
                  )
                : t(
                    `Лента «${localizeDefaultText(primaryOffline.name, 'ru')}» сейчас не в сети. Подключите её по Bluetooth, чтобы команды доходили до контроллера.`,
                    `Strip "${localizeDefaultText(primaryOffline.name, 'en')}" is offline. Connect over Bluetooth to send commands.`,
                  )
              : t(
                  `${offlineSelectedReal.length} из выбранных лент не в сети. Нажмите, чтобы подключить «${localizeDefaultText(primaryOffline.name, 'ru')}».`,
                  `${offlineSelectedReal.length} selected strips are offline. Tap to connect "${localizeDefaultText(primaryOffline.name, 'en')}".`,
                )}
          </p>
          <button
            type="button"
            disabled={reconnectingId === primaryOffline.id}
            onClick={() => void onReconnectStrip(primaryOffline)}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>
              {reconnectingId === primaryOffline.id
                ? t('Проверка...', 'Linking...')
                : primaryOffline.connectionType === 'wifi'
                  ? t('Проверить', 'Check')
                  : t('Подключить', 'Connect')}
            </span>
          </button>
        </div>
      )}

      {strips.length > 1 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onToggleSelectAll}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap ${
                allSelected
                  ? 'bg-[var(--text-primary)] border-[var(--text-primary)] text-[var(--bg-canvas)]'
                  : 'sh-card text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t(`Все (${strips.length})`, `All (${strips.length})`)}
            </button>
            {strips.map((strip) => (
              <button
                key={strip.id}
                type="button"
                onClick={() => onToggleSelectStrip(strip.id)}
                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap ${
                  strip.selected
                    ? 'bg-[var(--bg-surface-elevated)] border-amber-500/45 text-[var(--text-primary)]'
                    : 'sh-card text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {strip.selected && <Check className="w-3 h-3 text-amber-500 dark:text-amber-400" />}
                <span>{localizeDefaultText(strip.name, lang)}</span>
                {strip.connectionType === 'wifi' && (
                  <span className="font-mono text-[11px] text-sky-600 dark:text-sky-300/90">Wi-Fi</span>
                )}
              </button>
            ))}
          </div>
          {rooms.length >= 1 && groupSummary.hasMixedTransports && selectedStrips.length > 1 && (
            <p className="text-[11px] text-[var(--text-muted)]">
              {t(
                'Смешанная группа: общие команды (питание, цвет, яркость, эффекты, скорость) отправляются на все контроллеры. Спецнастройки показываются только для поддерживающих их лент.',
                'Mixed group: shared commands (power, color, brightness, effects, speed) are sent to all controllers. Protocol-specific options apply only where supported.',
              )}
            </p>
          )}
        </div>
      )}

      {/* Compact sticky LED visualizer bar right beneath the header */}
      {!compactMode && selectedStrips.length > 0 && (
        <div className="sticky top-[56px] md:top-[64px] z-20 -mx-4 px-4 sm:mx-0 sm:px-0 py-2 bg-[var(--bg-canvas)]/90 backdrop-blur-md">
          <div className="rounded-2xl sh-card px-3.5 py-2.5">
            <StripVisualizer strips={selectedStrips} compact />
          </div>
        </div>
      )}

      {/* Always-available brightness slider on mobile (above segmented tabs) */}
      <div className="lg:hidden rounded-2xl sh-card p-4 space-y-3">
        <div className="flex items-center justify-between text-sm">
          <label htmlFor="brightness-range-mobile" className="inline-flex items-center gap-2 font-semibold text-[var(--text-primary)]">
            <Sun className="w-4 h-4 text-[var(--text-secondary)]" />
            <span>{t('Интенсивность (яркость)', 'Color intensity')}</span>
          </label>
          <span className="font-mono text-sm font-semibold tabular-nums text-[var(--text-primary)]">
            {activeBrightness}%
          </span>
        </div>
        <input
          id="brightness-range-mobile"
          type="range"
          min={1}
          max={100}
          value={activeBrightness}
          disabled={disabled}
          onChange={(e) => onBrightnessChange(Number(e.target.value))}
          className="studio-slider w-full disabled:opacity-40"
          style={{
            background: `linear-gradient(90deg, ${rgbCss(activeColor, 0.35)} 0%, ${rgbCss(activeColor)} ${activeBrightness}%, var(--slider-track) ${activeBrightness}%)`,
          }}
        />
        <div className="grid grid-cols-4 gap-2">
          {BRIGHTNESS_PRESETS.map((val) => {
            const isActive = Math.abs(activeBrightness - val) <= 1;
            return (
              <button
                key={val}
                type="button"
                disabled={disabled}
                onClick={() => onBrightnessChange(val)}
                className={`min-h-[40px] py-2 rounded-xl text-xs font-mono tabular-nums border transition-colors disabled:opacity-40 ${
                  isActive
                    ? 'bg-amber-500 border-amber-500 text-slate-950 dark:bg-amber-400 dark:border-amber-400 font-semibold'
                    : 'sh-inset text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {val}%
              </button>
            );
          })}
        </div>
      </div>

      {/* Mobile segmented tabs to cut vertical scrolling */}
      <div
        role="tablist"
        aria-label={t('Разделы пульта', 'Control sections')}
        className="lg:hidden sh-inset grid grid-cols-3 gap-1 rounded-2xl p-1"
      >
        {([
          { id: 'color', label: t('Цвет', 'Color') },
          { id: 'effects', label: t('Эффекты', 'Effects') },
          { id: 'settings', label: t('Настройки', 'Settings') },
        ] as const).map((tab) => {
          const isActive = mobileSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setMobileSection(tab.id)}
              className={`min-h-[42px] rounded-xl text-xs font-semibold transition-colors ${
                isActive
                  ? 'bg-amber-500 text-slate-950 dark:bg-amber-400 shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className={`lg:col-span-6 ${mobileSection === 'color' ? 'block' : 'hidden lg:block'}`}>
          <ColorControlCard
            activeColor={activeColor}
            activeBrightness={activeBrightness}
            activeEffect={activeEffect}
            anySelectedOn={anySelectedOn}
            hexDraft={hexDraft}
            favoriteColors={favoriteColors}
            disabled={disabled}
            onColorChange={onColorChange}
            onTogglePower={() => onMasterPower(!anySelectedOn)}
            onHexCommit={onHexCommit}
            onSaveFavoriteColor={onSaveFavoriteColor}
            onRemoveFavoriteColor={onRemoveFavoriteColor}
          />
        </div>

        <div className={`lg:col-span-6 flex flex-col gap-6 ${mobileSection !== 'color' ? 'flex' : 'hidden lg:flex'}`}>
          <div className="rounded-3xl sh-card p-5 sm:p-6 space-y-6">
            {/* Brightness & intensity (desktop only here; mobile shows it above the tabs) */}
            <div className="hidden lg:block space-y-3">
              <div className="flex items-center justify-between text-sm">
                <label htmlFor="brightness-range" className="inline-flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                  <Sun className="w-4 h-4 text-[var(--text-secondary)]" />
                  <span>{t('Интенсивность (яркость)', 'Color intensity')}</span>
                </label>
                <span className="font-mono text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                  {activeBrightness}%
                </span>
              </div>
              <input
                id="brightness-range"
                type="range"
                min={1}
                max={100}
                value={activeBrightness}
                disabled={disabled}
                onChange={(e) => onBrightnessChange(Number(e.target.value))}
                className="studio-slider w-full disabled:opacity-40"
                style={{
                  background: `linear-gradient(90deg, ${rgbCss(activeColor, 0.35)} 0%, ${rgbCss(activeColor)} ${activeBrightness}%, var(--slider-track) ${activeBrightness}%)`,
                }}
              />
              <div className="grid grid-cols-4 gap-2">
                {BRIGHTNESS_PRESETS.map((val) => {
                  const isActive = Math.abs(activeBrightness - val) <= 1;
                  return (
                    <button
                      key={val}
                      type="button"
                      disabled={disabled}
                      onClick={() => onBrightnessChange(val)}
                      className={`min-h-[40px] py-2 rounded-xl text-xs font-mono tabular-nums border transition-colors disabled:opacity-40 ${
                        isActive
                          ? 'bg-amber-500 border-amber-500 text-slate-950 dark:bg-amber-400 dark:border-amber-400 font-semibold'
                          : 'sh-inset text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {val}%
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Effects & speed (visible in Effects on mobile + always on desktop) */}
            <div className={`space-y-6 ${mobileSection === 'settings' ? 'hidden lg:block' : 'block'}`}>
              <div className="space-y-3 pt-0 border-t-0 lg:pt-4 lg:border-t lg:border-[var(--border-hairline)]">
                <div className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                  <Sparkles className="w-4 h-4 text-[var(--text-secondary)]" />
                  <span>{t('Режимы свечения', 'Effects')}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {EFFECT_LIST.map((eff) => {
                    const isActive = activeEffect === eff.id;
                    const label = lang === 'en' ? EFFECT_LABELS[eff.id].en : EFFECT_LABELS[eff.id].ru;
                    return (
                      <button
                        key={eff.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => onEffectChange(eff.id)}
                        className={`min-h-[44px] px-3 py-2.5 rounded-xl text-xs font-medium border transition-all whitespace-nowrap disabled:opacity-40 ${
                          isActive
                            ? 'bg-amber-500 border-amber-500 text-slate-950 dark:bg-amber-400 dark:border-amber-400 font-semibold'
                            : 'sh-inset text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-3 pt-4 border-t border-[var(--border-hairline)]">
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="speed-range" className="inline-flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                    <Gauge className="w-4 h-4 text-[var(--text-secondary)]" />
                    <span>{t('Скорость эффекта', 'Effect speed')}</span>
                  </label>
                  <span className="font-mono text-sm tabular-nums text-[var(--text-secondary)]">
                    {activeSpeed}%
                  </span>
                </div>
                <input
                  id="speed-range"
                  type="range"
                  min={1}
                  max={100}
                  value={activeSpeed}
                  disabled={disabled || activeEffect === 'static'}
                  onChange={(e) => onSpeedChange(Number(e.target.value))}
                  className="studio-slider w-full disabled:opacity-35"
                  style={{
                    background: `linear-gradient(90deg, var(--accent-warm) ${activeSpeed}%, var(--slider-track) ${activeSpeed}%)`,
                  }}
                />
                {activeEffect === 'spectrum-flow' && (
                  <p className="text-xs text-[var(--text-secondary)]">
                    {t(
                      'Плавный перелив всех цветов спектра с сохранением вашей яркости (работает, пока открыта вкладка или приложение).',
                      'Smooth full-spectrum transition preserving your exact brightness (runs while the app is open).',
                    )}
                  </p>
                )}

                {activeEffect === 'rainbow-wave' && supportsProtocolCodes && (
                  <RainbowWavePanel
                    selectedStrips={selectedStrips}
                    activeRainbowDirection={activeRainbowDirection}
                    activeRainbowMultCode={activeRainbowMultCode}
                    activeIdealMultMode={activeIdealMultMode}
                    activeMagicSubtype={activeMagicSubtype}
                    activeMagicEffectCode={activeMagicEffectCode}
                    hasSelectedIdealT2={hasSelectedIdealT2}
                    hasSelectedMagic={hasSelectedMagic}
                    hasRainbowDirectionSupport={hasRainbowDirectionSupport}
                    effectBookmarks={effectBookmarks}
                    onRainbowDirectionChange={onRainbowDirectionChange}
                    onRainbowMultCodeChange={onRainbowMultCodeChange}
                    onRainbowFormatChange={onRainbowFormatChange}
                    onMagicSubtypeChange={onMagicSubtypeChange}
                    onMagicEffectCodeChange={onMagicEffectCodeChange}
                    onSaveBookmark={onSaveBookmark}
                    onRenameBookmark={onRenameBookmark}
                    onApplyBookmark={onApplyBookmark}
                    onDeleteBookmark={onDeleteBookmark}
                    onOpenQrSync={onOpenQrSync}
                    onExportPresets={onExportPresets}
                    onImportPresets={onImportPresets}
                    onExportBackup={onExportBackup}
                    onImportBackup={onImportBackup}
                  />
                )}

                {activeEffect === 'rainbow-wave' && !supportsProtocolCodes && !disabled && (
                  <p className="text-xs text-[var(--text-secondary)]">
                    {t(
                      'Для выбранного контроллера отправляется встроенный режим «Радуга» (выбор направления и кодов поддерживается только на Lotus / Magic / Ideal T2).',
                      'Sends the built-in Rainbow effect for this controller (direction & code tuning are only supported on Lotus / Magic / Ideal T2).',
                    )}
                  </p>
                )}
              </div>
            </div>

            {/* Settings block (fade duration) — visible in Settings on mobile + always on desktop */}
            <div className={`space-y-3 pt-0 border-t-0 lg:pt-4 lg:border-t lg:border-[var(--border-hairline)] ${mobileSection === 'effects' ? 'hidden lg:block' : 'block'}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[var(--text-secondary)]">{t('Плавность смены цвета', 'Color fade duration')}</span>
                <div className="inline-flex rounded-xl sh-inset p-0.5 font-mono text-[11px]">
                  {([
                    [0, t('Сразу', 'Off')],
                    [600, '0.6s'],
                    [1500, '1.5s'],
                    [3000, '3s'],
                  ] as const).map(([ms, label]) => (
                    <button
                      key={ms}
                      type="button"
                      onClick={() => onSmoothTransitionChange(ms)}
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg transition-colors ${
                        smoothTransitionMs === ms
                          ? 'bg-amber-500 text-slate-950 dark:bg-amber-400 font-semibold'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className={mobileSection === 'effects' ? 'hidden lg:block' : 'block'}>
            <QuickSleepTimerStrip
              sleepTimer={sleepTimer}
              remainingSeconds={remainingSeconds}
              selectedStripIds={selectedStrips.map((s) => s.id)}
              onStartSleepTimer={onStartSleepTimer}
              onCancelSleepTimer={onCancelSleepTimer}
              onNavigateSchedules={() => onNavigate('schedules')}
            />
          </div>

          {!compactMode && (
            <div className={mobileSection === 'effects' ? 'hidden lg:block' : 'block'}>
              <ControlPacketPreview items={liveTranslationPreview} onNavigate={onNavigate} />
            </div>
          )}
        </div>
      </div>

      <div className="hidden lg:flex items-center justify-center gap-5 pt-1 text-[11px] text-slate-500">
        <span>
          <kbd className="font-mono px-1.5 py-0.5 rounded sh-inset text-slate-700 dark:text-slate-300">Space</kbd>{' '}
          {t('питание', 'power')}
        </span>
        <span>
          <kbd className="font-mono px-1.5 py-0.5 rounded sh-inset text-slate-700 dark:text-slate-300">↑ ↓</kbd>{' '}
          {t('яркость ±5%', 'brightness ±5%')}
        </span>
      </div>
    </div>
  );
});
