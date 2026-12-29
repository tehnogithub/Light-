import { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Gauge,
  Image as ImageIcon,
  Link2,
  Lock,
  Minimize2,
  Maximize2,
  Moon,
  Palette,
  Pencil,
  Play,
  Plus,
  Power,
  QrCode,
  Search,
  Settings2,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AppTab,
  CustomGradientPreset,
  EffectBookmark,
  EffectId,
  IdealMultMode,
  LedScene,
  LedStrip,
  ProtocolSpec,
  RGB,
  RainbowDirection,
  ScenePlaylistState,
  SleepTimerState,
} from '../types';
import {
  COLOR_SWATCHES,
  EFFECT_LIST,
  IDEAL_MULT_EFFECTS,
  MAGIC_CLASSIC_EFFECTS,
  PROTOCOL_SPECS,
  WHITE_PRESETS,
} from '../protocols/encoders';
import { hexToRgb, rgbCss, rgbToHex } from '../utils/color';
import { extractPaletteFromImage } from '../utils/extractPalette';
import { formatHexByte } from '../utils/storage';
import {
  EFFECT_LABELS,
  IDEAL_MULT_LABELS,
  MAGIC_CLASSIC_LABELS,
  PRESET_SCENE_TEXT,
  SWATCH_LABELS,
  WHITE_LABELS,
  localizeDefaultText,
  useLanguage,
} from '../i18n';
import { ColorWheel } from './ColorWheel';
import { StripVisualizer } from './StripVisualizer';
import { MusicSyncCard } from './MusicSyncCard';

export interface LiveTranslationItem {
  protocol: LedStrip['protocol'];
  spec: ProtocolSpec;
  hex: string;
  encrypted: boolean;
}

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
  pinnedScenes: LedScene[];
  customGradients: CustomGradientPreset[];
  activeGradientId: string | null;
  smoothTransitionMs: number;
  playlist: ScenePlaylistState | null;
  playlistRemainingSec: number;
  compactMode: boolean;
  sleepTimer: SleepTimerState | null;
  remainingSeconds: number;
  reconnectingId: string | null;
  liveTranslationPreview: LiveTranslationItem[];
  onNavigate: (tab: AppTab) => void;
  onOpenSettings: (stripId: string) => void;
  onToggleCompactMode: () => void;
  onApplyScene: (scene: LedScene) => void;
  onStopPlaylist: () => void;
  onSmoothTransitionChange: (ms: number) => void;
  onPlayGradient: (preset: CustomGradientPreset) => void;
  onStopGradient: () => void;
  onSaveGradient: (name: string, colors: RGB[]) => void;
  onDeleteGradient: (id: string) => void;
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
  onMusicBeatFrame: (rgb: RGB, brightness: number) => void;
}

const BRIGHTNESS_PRESETS = [10, 30, 65, 100];

function formatTimerShort(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function ControlView({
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
  pinnedScenes,
  customGradients,
  activeGradientId,
  smoothTransitionMs,
  playlist,
  playlistRemainingSec,
  compactMode,
  sleepTimer,
  remainingSeconds,
  reconnectingId,
  liveTranslationPreview,
  onNavigate,
  onOpenSettings,
  onToggleCompactMode,
  onApplyScene,
  onStopPlaylist,
  onSmoothTransitionChange,
  onPlayGradient,
  onStopGradient,
  onSaveGradient,
  onDeleteGradient,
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
  onMusicBeatFrame,
}: ControlViewProps) {
  const { lang, t } = useLanguage();
  const presetFileInputRef = useRef<HTMLInputElement | null>(null);
  const presetsOnlyFileInputRef = useRef<HTMLInputElement | null>(null);
  const photoPaletteInputRef = useRef<HTMLInputElement | null>(null);
  const [showFirmwareTuning, setShowFirmwareTuning] = useState(false);
  const [showBookmarkCreator, setShowBookmarkCreator] = useState(false);
  const [bookmarkName, setBookmarkName] = useState('');
  const [bookmarkQuery, setBookmarkQuery] = useState('');
  const [editingBookmarkId, setEditingBookmarkId] = useState<string | null>(null);
  const [editingBookmarkName, setEditingBookmarkName] = useState('');
  const [showGradientCreator, setShowGradientCreator] = useState(false);
  const [extractingPalette, setExtractingPalette] = useState(false);
  const [newGradName, setNewGradName] = useState('');
  const [newGradColors, setNewGradColors] = useState<RGB[]>([
    { r: 255, g: 64, b: 120 },
    { r: 255, g: 180, b: 50 },
    { r: 64, g: 180, b: 255 },
  ]);

  const handlePhotoPalettePick = async (file: File) => {
    setExtractingPalette(true);
    try {
      const colors = await extractPaletteFromImage(file, 4);
      if (colors.length >= 2) {
        setNewGradColors(colors);
        if (!newGradName.trim()) {
          const base = file.name.replace(/\.[^.]+$/, '').slice(0, 20).trim();
          setNewGradName(base || t('Из фото', 'From photo'));
        }
      }
    } catch {
      // ignore invalid image files silently
    } finally {
      setExtractingPalette(false);
    }
  };

  const offlineSelectedBle = selectedStrips.filter(
    (s) => s.connectionType === 'ble' && !s.connected,
  );
  const primaryOffline = offlineSelectedBle[0] ?? null;

  const activeProtocols = new Set(selectedStrips.map((s) => s.protocol));
  const protocolBookmarks =
    activeProtocols.size === 0
      ? effectBookmarks
      : effectBookmarks.filter(
          (b) =>
            activeProtocols.has(b.protocol) ||
            ((b.protocol === 'magic' || b.protocol === 'lotus') &&
              (activeProtocols.has('magic') || activeProtocols.has('lotus'))),
        );
  const visibleBookmarks = bookmarkQuery.trim()
    ? protocolBookmarks.filter((b) =>
        b.name.toLowerCase().includes(bookmarkQuery.trim().toLowerCase()),
      )
    : protocolBookmarks;

  const handleStepMagicCode = (delta: number) => {
    const min = activeMagicSubtype === 6 ? 0x00 : 0x87;
    const max = activeMagicSubtype === 6 ? 0xd4 : 0x96;
    let next = activeMagicEffectCode + delta;
    if (next > max) next = min;
    if (next < min) next = max;
    onMagicEffectCodeChange(next);
  };

  const handleBookmarkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = bookmarkName.trim();
    if (!trimmed) return;
    onSaveBookmark(trimmed);
    setBookmarkName('');
    setShowBookmarkCreator(false);
  };

  const handleBookmarkRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = editingBookmarkName.trim();
    if (!editingBookmarkId || !trimmed) return;
    onRenameBookmark(editingBookmarkId, trimmed);
    setEditingBookmarkId(null);
    setEditingBookmarkName('');
  };

  return (
    <div className="space-y-6">
      {/* App-style back bar for single strip or group */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('devices')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-slate-300 bg-[#12151D] border border-white/[0.08] hover:bg-[#191E2A] hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t('Устройства', 'Devices')}</span>
          </button>
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight text-slate-100 truncate">
              {selectedStrips.length === 1
                ? localizeDefaultText(selectedStrips[0].name, lang)
                : selectedStrips.length > 1
                  ? t(`Группа (${selectedStrips.length})`, `Group (${selectedStrips.length})`)
                  : t('Лента не выбрана', 'No strip selected')}
            </h1>
            <p className="text-xs text-slate-400 truncate">
              {selectedStrips.length === 1
                ? `${selectedStrips[0].room.trim() ? `${localizeDefaultText(selectedStrips[0].room.trim(), lang)} · ` : ''}${PROTOCOL_SPECS[selectedStrips[0].protocol].shortName} · ${
                    selectedStrips[0].connectionType === 'virtual'
                      ? t('Демо', 'Demo')
                      : selectedStrips[0].connected
                        ? t('Подключено', 'Connected')
                        : t('Не в сети', 'Offline')
                  }`
                : selectedStrips.length > 1
                  ? Array.from(
                      new Set(selectedStrips.map((s) => PROTOCOL_SPECS[s.protocol].shortName)),
                    ).join(' · ')
                  : t('Отметьте нужные ленты ниже', 'Select strips below')}
            </p>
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
            className={`inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
              compactMode
                ? 'border-sky-400/40 bg-sky-500/15 text-sky-100'
                : 'border-white/[0.1] bg-[#12151D] text-slate-300 hover:text-white hover:bg-[#191E2A]'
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
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-white/[0.1] bg-[#12151D] text-xs font-medium text-slate-300 hover:text-white hover:bg-[#191E2A] transition-colors whitespace-nowrap"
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
              className="p-2.5 rounded-xl border border-white/[0.1] bg-[#12151D] text-slate-300 hover:text-white hover:bg-[#191E2A] transition-colors"
            >
              <Settings2 className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            disabled={selectedStrips.length === 0}
            onClick={() => onMasterPower(!anySelectedOn)}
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
            <span>{anySelectedOn ? t('Выключить', 'Turn off') : t('Включить', 'Turn on')}</span>
          </button>
        </div>
      </div>

      {primaryOffline && (
        <div className="rounded-2xl border border-amber-400/25 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-amber-100">
            {offlineSelectedBle.length === 1
              ? t(
                  `Лента «${localizeDefaultText(primaryOffline.name, 'ru')}» сейчас не в сети. Подключите её по Bluetooth, чтобы команды доходили до контроллера.`,
                  `Strip "${localizeDefaultText(primaryOffline.name, 'en')}" is offline. Connect over Bluetooth to send commands.`,
                )
              : t(
                  `${offlineSelectedBle.length} из выбранных лент не в сети. Нажмите, чтобы подключить «${localizeDefaultText(primaryOffline.name, 'ru')}».`,
                  `${offlineSelectedBle.length} selected strips are offline. Tap to connect "${localizeDefaultText(primaryOffline.name, 'en')}".`,
                )}
          </p>
          <button
            type="button"
            disabled={reconnectingId === primaryOffline.id}
            onClick={() => void onReconnectStrip(primaryOffline)}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-amber-400 text-[#0B0D12] hover:bg-amber-300 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>
              {reconnectingId === primaryOffline.id ? t('Подключение...', 'Connecting...') : t('Подключить', 'Connect')}
            </span>
          </button>
        </div>
      )}

      {/* Quick strip switcher / group selector bar */}
      {strips.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleSelectAll}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
              allSelected
                ? 'bg-slate-100 border-slate-100 text-[#0B0D12]'
                : 'bg-[#12151D] border-white/[0.1] text-slate-300 hover:border-white/[0.25]'
            }`}
          >
            {t(`Все (${strips.length})`, `All (${strips.length})`)}
          </button>
          {strips.map((strip) => (
            <button
              key={strip.id}
              type="button"
              onClick={() => onToggleSelectStrip(strip.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                strip.selected
                  ? 'bg-[#1C2332] border-white/[0.25] text-slate-100'
                  : 'bg-[#12151D] border-white/[0.08] text-slate-400 hover:text-slate-200'
              }`}
            >
              {strip.selected && <Check className="w-3 h-3" />}
              <span>{localizeDefaultText(strip.name, lang)}</span>
            </button>
          ))}
        </div>
      )}

      {/* Pinned Scenes quick bar + active playlist pill */}
      {(pinnedScenes.length > 0 || playlist?.active) && (
        <div className="flex flex-wrap items-center gap-2">
          {playlist?.active && (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 text-xs font-medium text-emerald-100 whitespace-nowrap">
              <span className="font-mono tabular-nums">
                {t(`Плейлист · ${playlistRemainingSec}с`, `Playlist · ${playlistRemainingSec}s`)}
              </span>
              <button
                type="button"
                onClick={onStopPlaylist}
                aria-label={t('Остановить плейлист', 'Stop playlist')}
                className="text-emerald-200 hover:text-white"
              >
                <Square className="w-3 h-3" />
              </button>
            </div>
          )}
          {pinnedScenes.length > 0 && (
            <>
              <span className="text-[11px] font-medium text-slate-500 mr-1">
                {t('Закреплённые:', 'Pinned:')}
              </span>
              {pinnedScenes.slice(0, 6).map((sc, idx) => {
                const loc = sc.isPreset ? PRESET_SCENE_TEXT[sc.id] : undefined;
                const label = loc ? (lang === 'en' ? loc.nameEn : loc.nameRu) : sc.name;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    disabled={selectedStrips.length === 0}
                    onClick={() => onApplyScene(sc)}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-white/[0.1] bg-[#12151D] text-xs font-medium text-slate-200 hover:border-white/[0.25] hover:text-white disabled:opacity-40 transition-colors whitespace-nowrap"
                  >
                    <span
                      aria-hidden="true"
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{
                        background:
                          sc.effect === 'rainbow-wave' || sc.effect === 'rainbow' || sc.effect === 'spectrum-flow'
                            ? 'conic-gradient(#FF3B5C, #FF9F1C, #2DD881, #22B8CF, #5C6BFF, #E03CC4, #FF3B5C)'
                            : rgbCss(sc.color),
                      }}
                    />
                    <span>{label}</span>
                    {idx < 5 && (
                      <span className="hidden lg:inline font-mono text-[10px] text-slate-600">
                        {idx + 1}
                      </span>
                    )}
                  </button>
                );
              })}
            </>
          )}
        </div>
      )}

      {/* Live Strip Visualizer */}
      {!compactMode && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#12151D] p-5">
          <StripVisualizer strips={selectedStrips} />
        </div>
      )}

      {/* 2-Column Main Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-6 rounded-2xl border border-white/[0.08] bg-[#12151D] p-5 sm:p-6 flex flex-col justify-between gap-6">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold text-slate-200">{t('Цвет свечения', 'Color')}</h2>
            <div className="flex items-center gap-2">
              <span
                className="w-4 h-4 rounded-full border border-white/25"
                style={{ backgroundColor: rgbCss(activeColor) }}
              />
              <input
                type="text"
                value={hexDraft}
                onChange={(e) => onHexCommit(e.target.value)}
                aria-label={t('HEX код цвета', 'HEX color code')}
                className="w-[82px] bg-[#0B0D12] border border-white/[0.1] rounded-md px-2 py-1 font-mono text-xs text-slate-200 tabular-nums focus:border-white/30 focus:outline-none"
              />
            </div>
          </div>

          <ColorWheel
            color={activeColor}
            brightness={activeBrightness}
            power={anySelectedOn}
            onChange={onColorChange}
            size={252}
          />

          <div className="space-y-4">
            <div className="grid grid-cols-8 gap-2">
              {COLOR_SWATCHES.map((swatch) => {
                const label =
                  lang === 'en'
                    ? (SWATCH_LABELS[swatch.name]?.en ?? swatch.name)
                    : swatch.name;
                const isActive =
                  swatch.rgb.r === activeColor.r &&
                  swatch.rgb.g === activeColor.g &&
                  swatch.rgb.b === activeColor.b &&
                  activeEffect === 'static';
                return (
                  <button
                    key={swatch.name}
                    type="button"
                    title={label}
                    aria-label={label}
                    disabled={selectedStrips.length === 0}
                    onClick={() => onColorChange(swatch.rgb)}
                    className={`aspect-square rounded-full transition-transform hover:scale-110 ${
                      isActive ? 'ring-2 ring-white ring-offset-2 ring-offset-[#12151D]' : ''
                    }`}
                    style={{ backgroundColor: rgbCss(swatch.rgb) }}
                  />
                );
              })}
            </div>

            <div className="grid grid-cols-4 gap-2">
              {WHITE_PRESETS.map((wp) => {
                const label =
                  lang === 'en' ? (WHITE_LABELS[wp.kelvin]?.en ?? wp.label) : wp.label;
                return (
                  <button
                    key={wp.kelvin}
                    type="button"
                    disabled={selectedStrips.length === 0}
                    onClick={() => onColorChange(wp.rgb)}
                    className="rounded-lg border border-white/[0.08] bg-[#0B0D12] px-2 py-2 text-center hover:border-white/[0.2] transition-colors disabled:opacity-40"
                  >
                    <div
                      className="mx-auto mb-1.5 h-1.5 w-8 rounded-full"
                      style={{ backgroundColor: rgbCss(wp.rgb) }}
                    />
                    <div className="text-[11px] font-medium text-slate-200">{label}</div>
                    <div className="text-[10px] font-mono tabular-nums text-slate-500">
                      {wp.kelvin}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Saved favorite colors */}
            <div className="pt-2 border-t border-white/[0.06] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">{t('Избранные цвета', 'Favorite colors')}</span>
                <button
                  type="button"
                  onClick={onSaveFavoriteColor}
                  className="inline-flex items-center gap-1 text-slate-300 hover:text-white transition-colors"
                >
                  <Plus className="w-3 h-3" />
                  <span>{t('Сохранить текущий', 'Save current')}</span>
                </button>
              </div>
              {favoriteColors.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {favoriteColors.map((fav, idx) => (
                    <div key={`${fav.r}-${fav.g}-${fav.b}-${idx}`} className="relative group">
                      <button
                        type="button"
                        onClick={() => onColorChange(fav)}
                        aria-label={t(
                          `Применить избранный цвет RGB(${fav.r}, ${fav.g}, ${fav.b})`,
                          `Apply favorite RGB(${fav.r}, ${fav.g}, ${fav.b})`,
                        )}
                        className="w-7 h-7 rounded-full border border-white/20 hover:scale-110 transition-transform"
                        style={{ backgroundColor: rgbCss(fav) }}
                      />
                      <button
                        type="button"
                        onClick={() => onRemoveFavoriteColor(idx)}
                        aria-label={t('Удалить из избранного', 'Remove favorite')}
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
                  <span>{t('Яркость', 'Brightness')}</span>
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
                onChange={(e) => onBrightnessChange(Number(e.target.value))}
                className="studio-slider w-full disabled:opacity-40"
                style={{
                  background: `linear-gradient(90deg, #1E2430 0%, ${rgbCss(activeColor)} ${activeBrightness}%, #1E2430 ${activeBrightness}%)`,
                }}
              />
              <div className="grid grid-cols-4 gap-2">
                {BRIGHTNESS_PRESETS.map((val) => {
                  const isActive = Math.abs(activeBrightness - val) <= 1;
                  return (
                    <button
                      key={val}
                      type="button"
                      disabled={selectedStrips.length === 0}
                      onClick={() => onBrightnessChange(val)}
                      className={`py-1.5 rounded-lg text-xs font-mono tabular-nums border transition-colors disabled:opacity-40 ${
                        isActive
                          ? 'bg-slate-100 border-slate-100 text-[#0B0D12] font-semibold'
                          : 'bg-[#0B0D12] border-white/[0.08] text-slate-400 hover:text-slate-100 hover:border-white/[0.2]'
                      }`}
                    >
                      {val}%
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-white/[0.06]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-400">{t('Плавность смены цвета', 'Color fade duration')}</span>
                <div className="inline-flex rounded-lg border border-white/[0.1] bg-[#0B0D12] p-0.5 font-mono text-[11px]">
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
                      className={`px-2 py-1 rounded-md transition-colors ${
                        smoothTransitionMs === ms
                          ? 'bg-slate-100 text-[#0B0D12] font-semibold'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-white/[0.06]">
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-slate-200">
                <Sparkles className="w-4 h-4 text-slate-400" />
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
                      disabled={selectedStrips.length === 0}
                      onClick={() => onEffectChange(eff.id)}
                      className={`px-3 py-2.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap disabled:opacity-40 ${
                        isActive
                          ? 'bg-slate-100 border-slate-100 text-[#0B0D12]'
                          : 'bg-[#0B0D12] border-white/[0.08] text-slate-300 hover:border-white/[0.2] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-white/[0.06]">
              <div className="flex items-center justify-between text-sm">
                <label htmlFor="speed-range" className="inline-flex items-center gap-2 font-semibold text-slate-200">
                  <Gauge className="w-4 h-4 text-slate-400" />
                  <span>{t('Скорость эффекта', 'Effect speed')}</span>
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
                onChange={(e) => onSpeedChange(Number(e.target.value))}
                className="studio-slider w-full disabled:opacity-35"
                style={{
                  background: `linear-gradient(90deg, #1E2430 0%, #94A3B8 ${activeSpeed}%, #1E2430 ${activeSpeed}%)`,
                }}
              />
              {activeEffect === 'spectrum-flow' && (
                <p className="text-xs text-slate-400">
                  {t(
                    'Плавный перелив всех цветов спектра с сохранением вашей яркости (работает, пока открыта вкладка или приложение).',
                    'Smooth full-spectrum transition preserving your exact brightness (runs while the app is open).',
                  )}
                </p>
              )}

              {activeEffect === 'rainbow-wave' && (
                <div className="mt-2 rounded-xl border border-white/[0.1] bg-[#0B0D12] p-4 space-y-4">
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-100">
                      <ArrowLeftRight className="w-3.5 h-3.5 text-sky-400" />
                      <span>{t('Пресет «Волна радуги»', 'Rainbow Wave preset')}</span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-400">
                      {t(
                        'Сплошной поток цветов без пробелов с выбором направления. Команда записывается в контроллер — после закрытия приложения ничего не сбивается.',
                        'Seamless color stream with direction control. Stored directly in the controller so nothing resets when you close the app.',
                      )}
                    </p>
                  </div>

                  {/* Everyday direction controls */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={selectedStrips.length === 0}
                      onClick={() => onRainbowDirectionChange('rtl')}
                      className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap disabled:opacity-40 ${
                        activeRainbowDirection === 'rtl'
                          ? 'bg-slate-100 border-slate-100 text-[#0B0D12]'
                          : 'bg-[#12151D] border-white/[0.08] text-slate-300 hover:border-white/[0.2] hover:text-white'
                      }`}
                    >
                      {t('← Справа налево', '← Right to left')}
                    </button>
                    <button
                      type="button"
                      disabled={selectedStrips.length === 0}
                      onClick={() => onRainbowDirectionChange('ltr')}
                      className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap disabled:opacity-40 ${
                        activeRainbowDirection === 'ltr'
                          ? 'bg-slate-100 border-slate-100 text-[#0B0D12]'
                          : 'bg-[#12151D] border-white/[0.08] text-slate-300 hover:border-white/[0.2] hover:text-white'
                      }`}
                    >
                      {t('Слева направо →', 'Left to right →')}
                    </button>
                  </div>

                  {/* Quick Magic Lantern / MELK mode stepper */}
                  {hasSelectedMagic && (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        disabled={selectedStrips.length === 0}
                        onClick={() => handleStepMagicCode(-1)}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium border border-white/[0.1] bg-[#12151D] text-slate-200 hover:border-white/[0.25] disabled:opacity-40 whitespace-nowrap"
                      >
                        {t('← Пред.', '← Prev')}
                      </button>
                      <span className="font-mono text-[11px] text-slate-300 tabular-nums text-center truncate">
                        0x0{activeMagicSubtype} · {formatHexByte(activeMagicEffectCode)}
                      </span>
                      <button
                        type="button"
                        disabled={selectedStrips.length === 0}
                        onClick={() => handleStepMagicCode(1)}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium border border-white/[0.1] bg-[#12151D] text-slate-200 hover:border-white/[0.25] disabled:opacity-40 whitespace-nowrap"
                      >
                        {t('След. →', 'Next →')}
                      </button>
                    </div>
                  )}

                  {/* Named Effect Code Bookmarks with inline rename */}
                  <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="inline-flex items-center gap-1.5 text-slate-400">
                        <Bookmark className="w-3 h-3" />
                        <span>{t('Закладки кодов', 'Code bookmarks')}</span>
                      </span>
                      <button
                        type="button"
                        disabled={selectedStrips.length === 0}
                        onClick={() => setShowBookmarkCreator((v) => !v)}
                        className="inline-flex items-center gap-1 text-slate-300 hover:text-white disabled:opacity-40 transition-colors"
                      >
                        <Plus className="w-3 h-3" />
                        <span>{t('Сохранить код', 'Save code')}</span>
                      </button>
                    </div>

                    {showBookmarkCreator && (
                      <form onSubmit={handleBookmarkSubmit} className="flex items-center gap-2">
                        <input
                          type="text"
                          required
                          value={bookmarkName}
                          onChange={(e) => setBookmarkName(e.target.value)}
                          placeholder={
                            hasSelectedMagic
                              ? t(
                                  `Например, Радуга ${activeRainbowDirection === 'rtl' ? '←' : '→'} ${formatHexByte(activeMagicEffectCode)}`,
                                  `e.g. Rainbow ${activeRainbowDirection === 'rtl' ? '←' : '→'} ${formatHexByte(activeMagicEffectCode)}`,
                                )
                              : t(`Например, Волна #${activeRainbowMultCode}`, `e.g. Wave #${activeRainbowMultCode}`)
                          }
                          className="flex-1 min-w-0 rounded-lg border border-white/[0.12] bg-[#12151D] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-600 focus:border-white/30 focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-[#0B0D12] hover:bg-white transition-colors shrink-0"
                        >
                          OK
                        </button>
                      </form>
                    )}

                    {protocolBookmarks.length >= 3 && (
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
                        <input
                          type="text"
                          value={bookmarkQuery}
                          onChange={(e) => setBookmarkQuery(e.target.value)}
                          placeholder={t('Поиск по закладкам', 'Search bookmarks')}
                          className="w-full rounded-lg border border-white/[0.08] bg-[#12151D] pl-8 pr-3 py-1.5 text-[11px] text-slate-200 placeholder:text-slate-600 focus:border-white/25 focus:outline-none"
                        />
                      </div>
                    )}

                    {visibleBookmarks.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {visibleBookmarks.map((bm) => {
                          const codeTag =
                            bm.protocol === 'ideal-t2'
                              ? `#${bm.idealMultCode ?? 9}`
                              : `0x0${bm.magicModeSubtype ?? 3}/${formatHexByte(bm.magicEffectCode ?? 0x8a)}`;
                          const isRenaming = editingBookmarkId === bm.id;

                          if (isRenaming) {
                            return (
                              <form
                                key={bm.id}
                                onSubmit={handleBookmarkRenameSubmit}
                                className="inline-flex items-center gap-1 rounded-lg border border-white/[0.2] bg-[#12151D] p-1"
                              >
                                <input
                                  type="text"
                                  required
                                  value={editingBookmarkName}
                                  onChange={(e) => setEditingBookmarkName(e.target.value)}
                                  className="w-32 bg-[#0B0D12] rounded px-2 py-0.5 text-[11px] text-slate-100 focus:outline-none"
                                />
                                <button
                                  type="submit"
                                  className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-[#0B0D12]"
                                >
                                  OK
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingBookmarkId(null)}
                                  className="p-0.5 text-slate-400 hover:text-white"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </form>
                            );
                          }

                          return (
                            <div
                              key={bm.id}
                              className="inline-flex items-center rounded-lg border border-white/[0.1] bg-[#12151D] overflow-hidden"
                            >
                              <button
                                type="button"
                                disabled={selectedStrips.length === 0}
                                onClick={() => onApplyBookmark(bm)}
                                className="px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-white/[0.06] transition-colors flex items-center gap-1.5 disabled:opacity-40"
                              >
                                <span>{bm.name}</span>
                                <span className="font-mono text-[10px] text-slate-500">{codeTag}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingBookmarkId(bm.id);
                                  setEditingBookmarkName(bm.name);
                                }}
                                aria-label={t(`Переименовать закладку ${bm.name}`, `Rename bookmark ${bm.name}`)}
                                className="px-1.5 py-1.5 text-slate-500 hover:text-slate-100 hover:bg-white/[0.06] transition-colors border-l border-white/[0.06]"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteBookmark(bm.id)}
                                aria-label={t(`Удалить закладку ${bm.name}`, `Delete bookmark ${bm.name}`)}
                                className="px-1.5 py-1.5 text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors border-l border-white/[0.06]"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Collapsible Firmware / Code Tuning Spoiler */}
                  {(hasSelectedMagic || hasSelectedIdealT2) && (
                    <div className="rounded-lg border border-white/[0.08] bg-[#12151D] overflow-hidden">
                      <button
                        type="button"
                        aria-expanded={showFirmwareTuning}
                        onClick={() => setShowFirmwareTuning((v) => !v)}
                        className="w-full px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-medium text-slate-300 hover:text-white hover:bg-white/[0.03] transition-colors"
                      >
                        <span className="truncate">
                          {t('Настройка прошивки / подбор кода', 'Firmware tuning / code finder')}{' '}
                          <span className="font-mono text-slate-500 ml-1">
                            {hasSelectedMagic
                              ? `0x0${activeMagicSubtype} · ${formatHexByte(activeMagicEffectCode)}`
                              : `MULT #${activeRainbowMultCode}`}
                          </span>
                        </span>
                        {showFirmwareTuning ? (
                          <ChevronUp className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        )}
                      </button>

                      {showFirmwareTuning && (
                        <div className="px-3 pb-3 pt-2 space-y-3 border-t border-white/[0.06]">
                          {hasSelectedMagic && (
                            <div className="space-y-3">
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between text-[11px] text-slate-400">
                                  <span>Magic Lantern / MELK (Lotus)</span>
                                  <span className="font-mono text-slate-200">
                                    {t(`тип 0x0${activeMagicSubtype} · код ${formatHexByte(activeMagicEffectCode)}`, `type 0x0${activeMagicSubtype} · code ${formatHexByte(activeMagicEffectCode)}`)}
                                  </span>
                                </div>
                                <div className="grid grid-cols-2 gap-1.5">
                                  <button
                                    type="button"
                                    disabled={selectedStrips.length === 0}
                                    onClick={() => onMagicSubtypeChange(3)}
                                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors disabled:opacity-40 ${
                                      activeMagicSubtype === 3
                                        ? 'bg-slate-100 border-slate-100 text-[#0B0D12]'
                                        : 'bg-[#0B0D12] border-white/[0.08] text-slate-300 hover:border-white/[0.2]'
                                    }`}
                                  >
                                    {t('0x03 · 7 цв. градиент', '0x03 · 7-color gradient')}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={selectedStrips.length === 0}
                                    onClick={() => onMagicSubtypeChange(6)}
                                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors disabled:opacity-40 ${
                                      activeMagicSubtype === 6
                                        ? 'bg-sky-500/25 border-sky-400/60 text-sky-100'
                                        : 'bg-[#0B0D12] border-white/[0.08] text-slate-300 hover:border-white/[0.2]'
                                    }`}
                                  >
                                    {t('0x06 · адресные IC', '0x06 · addressable IC')}
                                  </button>
                                </div>
                              </div>

                              {activeMagicSubtype === 3 && (
                                <div className="grid grid-cols-2 gap-1.5">
                                  {MAGIC_CLASSIC_EFFECTS.map((eff) => {
                                    const label =
                                      lang === 'en'
                                        ? (MAGIC_CLASSIC_LABELS[eff.code]?.en ?? eff.label)
                                        : (MAGIC_CLASSIC_LABELS[eff.code]?.ru ?? eff.label);
                                    return (
                                      <button
                                        key={eff.code}
                                        type="button"
                                        disabled={selectedStrips.length === 0}
                                        onClick={() => onMagicEffectCodeChange(eff.code)}
                                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border text-left transition-colors tabular-nums disabled:opacity-40 ${
                                          activeMagicEffectCode === eff.code
                                            ? 'bg-sky-500/25 border-sky-400/60 text-sky-100'
                                            : 'bg-[#0B0D12] border-white/[0.08] text-slate-300 hover:border-white/[0.2] hover:text-white'
                                        }`}
                                      >
                                        <span className="font-mono text-[10px] opacity-75 mr-1">
                                          {formatHexByte(eff.code)}
                                        </span>
                                        {label}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}

                              <div className="space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <button
                                    type="button"
                                    disabled={selectedStrips.length === 0}
                                    onClick={() =>
                                      onMagicEffectCodeChange(
                                        Math.max(activeMagicSubtype === 6 ? 0 : 0x80, activeMagicEffectCode - 1),
                                      )
                                    }
                                    className="px-3 py-1.5 rounded-lg text-xs font-medium border border-white/[0.12] bg-[#0B0D12] text-slate-200 hover:border-white/[0.25] disabled:opacity-40"
                                  >
                                    {t('− Код', '− Code')}
                                  </button>
                                  <span className="font-mono text-xs text-slate-100 tabular-nums">
                                    {formatHexByte(activeMagicEffectCode)} ({activeMagicEffectCode})
                                  </span>
                                  <button
                                    type="button"
                                    disabled={selectedStrips.length === 0}
                                    onClick={() =>
                                      onMagicEffectCodeChange(
                                        Math.min(activeMagicSubtype === 6 ? 0xd4 : 0xff, activeMagicEffectCode + 1),
                                      )
                                    }
                                    className="px-3 py-1.5 rounded-lg text-xs font-medium border border-white/[0.12] bg-[#0B0D12] text-slate-200 hover:border-white/[0.25] disabled:opacity-40"
                                  >
                                    {t('Код +', 'Code +')}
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
                                  onChange={(e) => onMagicEffectCodeChange(Number(e.target.value))}
                                  className="w-full accent-sky-400"
                                />
                                <p className="text-[11px] leading-relaxed text-slate-400">
                                  {activeMagicSubtype === 6
                                    ? t(
                                        'В режиме 0x06 кнопки ← / → тоже шагают на соседний код. Найдя нужный эффект, сохраните его в «Закладки кодов» выше.',
                                        'In 0x06 mode, ← / → also step to adjacent codes. Save your favorite code in Bookmarks above.',
                                      )
                                    : t(
                                        'По умолчанию стоит 0x8A (плавный градиент 7 цветов). Для адресных лент переключитесь на «0x06 · адресные IC».',
                                        'Defaults to 0x8A (smooth 7-color gradient). Switch to "0x06 · addressable IC" for pixel strips.',
                                      )}
                                </p>
                              </div>
                            </div>
                          )}

                          {hasSelectedIdealT2 && (
                            <div className="space-y-3 pt-2 border-t border-white/[0.06] first:pt-0 first:border-t-0">
                              <div className="space-y-1.5">
                                <div className="text-[11px] text-slate-400">
                                  {t('Формат команды (ideal LED+ T2)', 'Command format (ideal LED+ T2)')}
                                </div>
                                <div className="grid grid-cols-2 gap-1.5">
                                  <button
                                    type="button"
                                    disabled={selectedStrips.length === 0}
                                    onClick={() => onRainbowFormatChange('short')}
                                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors disabled:opacity-40 ${
                                      activeIdealMultMode === 'short'
                                        ? 'bg-slate-100 border-slate-100 text-[#0B0D12]'
                                        : 'bg-[#0B0D12] border-white/[0.08] text-slate-300 hover:border-white/[0.2]'
                                    }`}
                                  >
                                    {t('07 MULT (стандарт)', '07 MULT (standard)')}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={selectedStrips.length === 0}
                                    onClick={() => onRainbowFormatChange('palette')}
                                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors disabled:opacity-40 ${
                                      activeIdealMultMode === 'palette'
                                        ? 'bg-sky-500/25 border-sky-400/60 text-sky-100'
                                        : 'bg-[#0B0D12] border-white/[0.08] text-slate-300 hover:border-white/[0.2]'
                                    }`}
                                  >
                                    {t('10 MULT + палитра', '10 MULT + palette')}
                                  </button>
                                </div>
                              </div>

                              <div className="space-y-2">
                                <div className="flex items-center justify-between text-[11px] text-slate-400">
                                  <span>{t('Режим ленты (для кругового перехода — #9)', 'Strip mode (#9 for circular gradient)')}</span>
                                  <span className="font-mono text-slate-200">MULT #{activeRainbowMultCode}</span>
                                </div>
                                <div className="grid grid-cols-2 gap-1.5">
                                  {IDEAL_MULT_EFFECTS.map((eff) => {
                                    const label =
                                      lang === 'en'
                                        ? (IDEAL_MULT_LABELS[eff.code]?.en ?? eff.label)
                                        : (IDEAL_MULT_LABELS[eff.code]?.ru ?? eff.label);
                                    return (
                                      <button
                                        key={eff.code}
                                        type="button"
                                        disabled={selectedStrips.length === 0}
                                        onClick={() => onRainbowMultCodeChange(eff.code)}
                                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border text-left transition-colors tabular-nums disabled:opacity-40 ${
                                          activeRainbowMultCode === eff.code
                                            ? 'bg-sky-500/25 border-sky-400/60 text-sky-100'
                                            : 'bg-[#0B0D12] border-white/[0.08] text-slate-300 hover:border-white/[0.2] hover:text-white'
                                        }`}
                                      >
                                        #{eff.code} {label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="pt-2 border-t border-white/[0.06] flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={onOpenQrSync}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-sky-500/15 text-sky-100 border border-sky-400/25 hover:bg-sky-500/25 transition-colors whitespace-nowrap"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>{t('QR-перенос', 'QR transfer')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onExportPresets}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white/[0.08] text-slate-100 hover:bg-white/[0.14] transition-colors whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{t('Пресеты JSON', 'Export presets')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => presetsOnlyFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-white/[0.12] text-slate-300 hover:text-white hover:border-white/[0.25] transition-colors whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{t('Импорт пресетов', 'Import presets')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onExportBackup}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white/[0.06] text-slate-300 hover:bg-white/[0.12] transition-colors whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{t('Весь бэкап', 'Full backup')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => presetFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-white/[0.1] text-slate-400 hover:text-white hover:border-white/[0.25] transition-colors whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{t('Загрузить бэкап', 'Load backup')}</span>
                    </button>
                    <input
                      ref={presetsOnlyFileInputRef}
                      type="file"
                      accept="application/json,.json"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) onImportPresets(file);
                        e.target.value = '';
                      }}
                    />
                    <input
                      ref={presetFileInputRef}
                      type="file"
                      accept="application/json,.json"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) onImportBackup(file);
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
                  ? t(`Выкл через ${formatTimerShort(remainingSeconds)}`, `Off in ${formatTimerShort(remainingSeconds)}`)
                  : t('Таймер выключения', 'Sleep timer')}
              </span>
            </div>
            {sleepTimer?.active ? (
              <button
                type="button"
                onClick={onCancelSleepTimer}
                className="text-xs font-medium text-rose-300 hover:text-rose-200 transition-colors"
              >
                {t('Отменить', 'Cancel')}
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                {[15, 30, 60].map((min) => (
                  <button
                    key={min}
                    type="button"
                    disabled={selectedStrips.length === 0}
                    onClick={() =>
                      onStartSleepTimer(
                        min,
                        true,
                        selectedStrips.map((s) => s.id),
                      )
                    }
                    className="px-2.5 py-1 rounded-lg text-xs font-medium bg-[#0B0D12] border border-white/[0.08] text-slate-300 hover:border-white/[0.22] hover:text-white disabled:opacity-40 transition-colors tabular-nums"
                  >
                    {min === 60 ? t('1 ч', '1h') : t(`${min} мин`, `${min}m`)}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => onNavigate('schedules')}
                  className="ml-1 text-xs text-slate-400 hover:text-slate-100 transition-colors whitespace-nowrap"
                >
                  {t('Ещё', 'More')}
                </button>
              </div>
            )}
          </div>

          {!compactMode && (
            <>
              {/* Custom Gradient Palette Flow */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#12151D] p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-2 text-sm font-semibold text-slate-200">
                    <Palette className="w-4 h-4 text-sky-400" />
                    <span>{t('Свои палитры перелива', 'Custom gradient flows')}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowGradientCreator((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-300 hover:text-white transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('Создать', 'New')}</span>
                  </button>
                </div>

                {showGradientCreator && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!newGradName.trim() || newGradColors.length < 2) return;
                      onSaveGradient(newGradName.trim(), newGradColors);
                      setNewGradName('');
                      setShowGradientCreator(false);
                    }}
                    className="rounded-xl border border-white/[0.1] bg-[#0B0D12] p-3.5 space-y-3"
                  >
                    <input
                      type="text"
                      required
                      value={newGradName}
                      onChange={(e) => setNewGradName(e.target.value)}
                      placeholder={t('Название (например, Неон)', 'Name (e.g. Neon)')}
                      className="w-full rounded-lg border border-white/[0.1] bg-[#12151D] px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-600 focus:border-white/30 focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      {newGradColors.map((col, idx) => (
                        <div key={idx} className="inline-flex items-center gap-1 rounded-lg bg-[#12151D] border border-white/[0.1] p-1">
                          <input
                            type="color"
                            value={rgbToHex(col)}
                            onChange={(e) => {
                              const parsed = hexToRgb(e.target.value);
                              if (!parsed) return;
                              setNewGradColors((prev) =>
                                prev.map((c, i) => (i === idx ? parsed : c)),
                              );
                            }}
                            className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent p-0"
                            aria-label={t(`Цвет ${idx + 1}`, `Color ${idx + 1}`)}
                          />
                          {newGradColors.length > 2 && (
                            <button
                              type="button"
                              onClick={() =>
                                setNewGradColors((prev) => prev.filter((_, i) => i !== idx))
                              }
                              aria-label={t('Убрать цвет', 'Remove color')}
                              className="text-slate-500 hover:text-rose-400 px-0.5"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      ))}
                      {newGradColors.length < 6 && (
                        <button
                          type="button"
                          onClick={() =>
                            setNewGradColors((prev) => [...prev, { r: 64, g: 224, b: 196 }])
                          }
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium border border-dashed border-white/[0.2] text-slate-300 hover:text-white"
                        >
                          <Plus className="w-3 h-3" />
                          <span>{t('Цвет', 'Color')}</span>
                        </button>
                      )}
                      <input
                        ref={photoPaletteInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handlePhotoPalettePick(file);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        disabled={extractingPalette}
                        onClick={() => photoPaletteInputRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium border border-sky-400/25 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20 disabled:opacity-50 transition-colors"
                      >
                        <ImageIcon className="w-3 h-3" />
                        <span>
                          {extractingPalette
                            ? t('Анализ...', 'Scanning...')
                            : t('Из фото', 'From photo')}
                        </span>
                      </button>
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowGradientCreator(false)}
                        className="px-2.5 py-1 text-xs text-slate-400 hover:text-slate-200"
                      >
                        {t('Отмена', 'Cancel')}
                      </button>
                      <button
                        type="submit"
                        className="px-3 py-1 rounded-lg text-xs font-semibold bg-slate-100 text-[#0B0D12] hover:bg-white"
                      >
                        {t('Сохранить', 'Save')}
                      </button>
                    </div>
                  </form>
                )}

                <div className="flex flex-wrap gap-2">
                  {customGradients.map((preset) => {
                    const isRunning = activeGradientId === preset.id;
                    const gradCss = `linear-gradient(90deg, ${preset.colors.map((c) => rgbCss(c)).join(', ')})`;
                    const displayName =
                      lang === 'en' && preset.nameEn ? preset.nameEn : preset.name;
                    return (
                      <div
                        key={preset.id}
                        className={`inline-flex items-center rounded-xl border overflow-hidden transition-colors ${
                          isRunning
                            ? 'border-sky-400/60 bg-sky-500/15'
                            : 'border-white/[0.1] bg-[#0B0D12]'
                        }`}
                      >
                        <button
                          type="button"
                          disabled={selectedStrips.length === 0 && !isRunning}
                          onClick={() => (isRunning ? onStopGradient() : onPlayGradient(preset))}
                          className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-white/[0.06] disabled:opacity-40 transition-colors"
                        >
                          <span
                            aria-hidden="true"
                            className="w-8 h-2.5 rounded-full shrink-0"
                            style={{ background: gradCss }}
                          />
                          <span>{displayName}</span>
                          {isRunning ? (
                            <Square className="w-3 h-3 text-sky-300" />
                          ) : (
                            <Play className="w-3 h-3 text-slate-400" />
                          )}
                        </button>
                        {!preset.isPreset && (
                          <button
                            type="button"
                            onClick={() => onDeleteGradient(preset.id)}
                            aria-label={t(`Удалить палитру ${displayName}`, `Delete palette ${displayName}`)}
                            className="px-2 py-2 text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 border-l border-white/[0.06] transition-colors"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <MusicSyncCard
                disabled={selectedStrips.length === 0}
                baseColor={activeColor}
                onBeatFrame={onMusicBeatFrame}
              />

              <div className="rounded-2xl border border-white/[0.08] bg-[#12151D] p-5 flex-1 flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-slate-200">
                    {t('Команда контроллеру', 'Controller packet')}
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate('protocols')}
                    className="text-xs text-slate-400 hover:text-slate-100 transition-colors whitespace-nowrap"
                  >
                    {t('Все байты →', 'All bytes →')}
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
            </>
          )}
        </div>
      </div>

      {/* Subtle desktop keyboard shortcut legend */}
      <div className="hidden lg:flex items-center justify-center gap-5 pt-1 text-[11px] text-slate-600">
        <span>
          <kbd className="font-mono px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] text-slate-400">Space</kbd>{' '}
          {t('питание', 'power')}
        </span>
        <span>
          <kbd className="font-mono px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] text-slate-400">↑ ↓</kbd>{' '}
          {t('яркость ±5%', 'brightness ±5%')}
        </span>
        <span>
          <kbd className="font-mono px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] text-slate-400">1–5</kbd>{' '}
          {t('закреплённые сцены', 'pinned scenes')}
        </span>
      </div>
    </div>
  );
}
