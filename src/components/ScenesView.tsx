import { useMemo, useState } from 'react';
import {
  Copy,
  ListMusic,
  Palette,
  Pencil,
  Pin,
  Play,
  Plus,
  QrCode,
  Radio,
  Shuffle,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import type {
  CustomGradientPreset,
  EffectId,
  LedScene,
  ProtocolId,
  RGB,
  RainbowDirection,
  ScenePlaylistState,
} from '../types';
import { hexToRgb, rgbCss, rgbToHex } from '../utils/color';
import { EFFECT_LABELS, PRESET_SCENE_TEXT, useLanguage } from '../i18n';
import { MusicSyncCard } from './MusicSyncCard';
import { SceneEditorPanel } from './SceneEditorPanel';
import { PaletteEditorPanel } from './PaletteEditorPanel';

type StudioSection = 'scenes' | 'palettes' | 'music';

const PLAYLIST_INTERVALS = [10, 20, 30, 60, 120] as const;

export interface SceneDraft {
  name: string;
  description: string;
  color: RGB;
  brightness: number;
  effect: EffectId;
  speed: number;
  rainbowDirection?: RainbowDirection;
  idealRainbowMultCode?: number;
  magicModeSubtype?: 3 | 6;
  magicEffectCode?: number;
}

interface ScenesViewProps {
  scenes: LedScene[];
  pinnedSceneIds: string[];
  playlistSceneIds: string[];
  playlist: ScenePlaylistState | null;
  playlistRemainingSec: number;
  customGradients: CustomGradientPreset[];
  activeGradientId: string | null;
  selectedCount: number;
  currentColor: RGB;
  currentBrightness: number;
  currentEffect: EffectId;
  currentSpeed: number;
  currentProtocol?: ProtocolId;
  currentRainbowDirection: RainbowDirection;
  currentIdealMultCode: number;
  currentMagicSubtype: 3 | 6;
  currentMagicEffectCode: number;
  onApplyScene: (scene: LedScene) => void;
  onSaveScene: (draft: SceneDraft) => void;
  onUpdateScene: (id: string, draft: SceneDraft) => void;
  onTogglePinScene: (id: string) => void;
  onDeleteScene: (id: string) => void;
  onTogglePlaylistScene: (id: string) => void;
  onStartPlaylist: (intervalSec: number, shuffle: boolean) => void;
  onStopPlaylist: () => void;
  onPlayGradient: (preset: CustomGradientPreset) => void;
  onStopGradient: () => void;
  onSaveGradient: (name: string, colors: RGB[]) => void;
  onUpdateGradient: (id: string, name: string, colors: RGB[]) => void;
  onDeleteGradient: (id: string) => void;
  onSpeedChange: (speed: number) => void;
  onMusicBeatFrame: (rgb: RGB, brightness: number) => void;
  onOpenQrSync: () => void;
}

function buildGradientCss(colors: RGB[]): string {
  if (colors.length === 0) return '#334155';
  if (colors.length === 1) return rgbCss(colors[0]);
  return `linear-gradient(90deg, ${colors.map((c) => rgbCss(c)).join(', ')})`;
}

/**
 * Pure-CSS, GPU-composited animated preview banner for every scene/effect card.
 */
function SceneEffectPreview({ scene, lang }: { scene: LedScene; lang: 'ru' | 'en' }) {
  const { effect, color, speed, brightness, id } = scene;
  const effectLabel = lang === 'en' ? EFFECT_LABELS[effect].en : EFFECT_LABELS[effect].ru;
  const duration = Math.max(1.6, 5.5 - (speed / 100) * 3.6);
  const alpha = Math.max(0.45, Math.min(1, 0.35 + (brightness / 100) * 0.65));

  const isWarmFire = id.includes('fire') || id.includes('sunset') || id.includes('candle') || (color.r > 210 && color.g < 140 && color.b < 90);
  const isAurora = id.includes('aurora') || id.includes('ocean') || (color.g > 150 && color.b > 170 && color.r < 120);

  let background = `radial-gradient(circle at 30% 40%, ${rgbCss(color, 0.95)}, ${rgbCss(color, 0.32)} 65%, rgba(12,16,24,0.85) 100%)`;
  let animClass = '';
  let animStyle: React.CSSProperties = { opacity: alpha };

  if (effect === 'rainbow' || effect === 'rainbow-wave' || effect === 'spectrum-flow') {
    background =
      'linear-gradient(120deg, #FF3B5C 0%, #FF9F1C 18%, #FFE600 34%, #2DD881 52%, #22B8CF 68%, #5C6BFF 84%, #E03CC4 100%)';
    animClass = 'effect-anim';
    animStyle = {
      width: '130%',
      opacity: alpha,
      animation: `effect-drift ${(duration * 1.4).toFixed(2)}s ease-in-out infinite`,
    };
  } else if (effect === 'fade') {
    background = isAurora
      ? 'linear-gradient(115deg, #10B981 0%, #06B6D4 38%, #6366F1 72%, #A855F7 100%)'
      : `linear-gradient(115deg, ${rgbCss(color)} 0%, rgba(139,92,246,0.92) 50%, rgba(34,211,238,0.88) 100%)`;
    animClass = 'effect-anim';
    animStyle = {
      width: '130%',
      opacity: alpha,
      animation: `effect-drift ${(duration * 1.8).toFixed(2)}s ease-in-out infinite`,
    };
  } else if (effect === 'breathe') {
    background = isWarmFire
      ? 'radial-gradient(circle at 50% 60%, #FF9F1C 0%, #FF5733 48%, #3A0D0A 100%)'
      : `radial-gradient(circle at 50% 50%, ${rgbCss(color)} 0%, ${rgbCss(color, 0.35)} 55%, rgba(10,13,20,0.88) 100%)`;
    animClass = 'effect-anim';
    animStyle = {
      opacity: alpha,
      animation: `effect-pulse-glow ${(duration * 1.15).toFixed(2)}s ease-in-out infinite`,
    };
  } else if (effect === 'strobe') {
    background = `linear-gradient(135deg, ${rgbCss(color)} 0%, rgba(255,255,255,0.9) 50%, ${rgbCss(color)} 100%)`;
    animClass = 'effect-anim';
    animStyle = {
      opacity: alpha,
      animation: `led-strobe ${Math.max(0.5, duration * 0.45).toFixed(2)}s ease-in-out infinite`,
    };
  } else if (effect === 'chase' || effect === 'jump') {
    background =
      effect === 'jump'
        ? 'linear-gradient(90deg, #FF4D4F 0%, #FF4D4F 25%, #22C55E 25%, #22C55E 50%, #3B82F6 50%, #3B82F6 75%, #F59E0B 75%, #F59E0B 100%)'
        : `repeating-linear-gradient(90deg, ${rgbCss(color, 0.22)} 0%, ${rgbCss(color)} 18%, ${rgbCss(color, 0.22)} 36%)`;
    animClass = 'effect-anim';
    animStyle = {
      width: '130%',
      opacity: alpha,
      animation: `effect-drift ${(duration * 0.95).toFixed(2)}s linear infinite`,
    };
  } else if (isWarmFire) {
    background = 'linear-gradient(125deg, #FF4500 0%, #FF8C00 45%, #FFD166 100%)';
    animClass = 'effect-anim';
    animStyle = {
      width: '115%',
      opacity: alpha,
      animation: 'effect-flicker 2.8s ease-in-out infinite',
    };
  } else if (isAurora) {
    background = 'linear-gradient(125deg, #0EA5E9 0%, #2DD4BF 45%, #818CF8 100%)';
    animClass = 'effect-anim';
    animStyle = {
      width: '120%',
      opacity: alpha,
      animation: 'effect-drift 6.5s ease-in-out infinite',
    };
  }

  return (
    <div className="relative h-20 w-full rounded-2xl overflow-hidden bg-[var(--bg-surface-inset)] border border-black/[0.06] dark:border-white/[0.06]">
      <div
        aria-hidden="true"
        className={`absolute inset-y-0 left-0 h-full will-change-transform ${animClass}`}
        style={{
          width: animStyle.width ?? '100%',
          backgroundImage: background,
          backgroundSize: 'cover',
          ...animStyle,
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-transparent"
      />
      <div className="relative z-10 h-full p-3 flex items-end justify-between gap-2 text-[11px] font-medium text-white/95">
        <span className="truncate drop-shadow-sm">
          {effectLabel}
        </span>
        <span className="font-mono tabular-nums px-2 py-0.5 rounded-lg bg-black/40 backdrop-blur-sm shrink-0">
          {brightness}%
        </span>
      </div>
    </div>
  );
}

export function ScenesView({
  scenes,
  pinnedSceneIds,
  playlistSceneIds,
  playlist,
  playlistRemainingSec,
  customGradients,
  activeGradientId,
  selectedCount,
  currentColor,
  currentBrightness,
  currentEffect,
  currentSpeed,
  currentRainbowDirection,
  currentIdealMultCode,
  currentMagicSubtype,
  currentMagicEffectCode,
  onApplyScene,
  onSaveScene,
  onUpdateScene,
  onTogglePinScene,
  onDeleteScene,
  onTogglePlaylistScene,
  onStartPlaylist,
  onStopPlaylist,
  onPlayGradient,
  onStopGradient,
  onSaveGradient,
  onUpdateGradient,
  onDeleteGradient,
  onSpeedChange,
  onMusicBeatFrame,
  onOpenQrSync,
}: ScenesViewProps) {
  const { lang, t } = useLanguage();
  const [section, setSection] = useState<StudioSection>('scenes');
  const [musicActive, setMusicActive] = useState(false);

  // Scene editor state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingSceneId, setEditingSceneId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftDesc, setDraftDesc] = useState('');
  const [draftColor, setDraftColor] = useState<RGB>(currentColor);
  const [draftHex, setDraftHex] = useState(rgbToHex(currentColor));
  const [draftBrightness, setDraftBrightness] = useState(currentBrightness);
  const [draftEffect, setDraftEffect] = useState<EffectId>(currentEffect);
  const [draftSpeed, setDraftSpeed] = useState(currentSpeed);
  const [draftDirection, setDraftDirection] = useState<RainbowDirection>(currentRainbowDirection);
  const [draftError, setDraftError] = useState<string | null>(null);

  // Playlist controls
  const [playlistInterval, setPlaylistInterval] = useState<number>(30);
  const [playlistShuffle, setPlaylistShuffle] = useState(false);

  // Palette editor state
  const [paletteEditorOpen, setPaletteEditorOpen] = useState(false);
  const [editingPaletteId, setEditingPaletteId] = useState<string | null>(null);
  const [paletteName, setPaletteName] = useState('');
  const [paletteColors, setPaletteColors] = useState<RGB[]>([
    { r: 255, g: 82, b: 82 },
    { r: 255, g: 196, b: 64 },
    { r: 64, g: 169, b: 255 },
  ]);
  const [paletteError, setPaletteError] = useState<string | null>(null);

  const pinnedSet = useMemo(() => new Set(pinnedSceneIds), [pinnedSceneIds]);
  const playlistSet = useMemo(() => new Set(playlistSceneIds), [playlistSceneIds]);

  const getSceneLabel = (sc: LedScene) => {
    const loc = sc.isPreset ? PRESET_SCENE_TEXT[sc.id] : undefined;
    return {
      name: loc ? (lang === 'en' ? loc.nameEn : loc.nameRu) : sc.name,
      desc: loc ? (lang === 'en' ? loc.descEn : loc.descRu) : sc.description,
    };
  };

  const openNewSceneEditor = () => {
    setEditingSceneId(null);
    setDraftName('');
    setDraftDesc('');
    setDraftColor(currentColor);
    setDraftHex(rgbToHex(currentColor));
    setDraftBrightness(currentBrightness);
    setDraftEffect(currentEffect);
    setDraftSpeed(currentSpeed);
    setDraftDirection(currentRainbowDirection);
    setDraftError(null);
    setEditorOpen(true);
    setSection('scenes');
  };

  const openEditSceneEditor = (sc: LedScene) => {
    setEditingSceneId(sc.id);
    setDraftName(sc.name);
    setDraftDesc(sc.description);
    setDraftColor(sc.color);
    setDraftHex(rgbToHex(sc.color));
    setDraftBrightness(sc.brightness);
    setDraftEffect(sc.effect);
    setDraftSpeed(sc.speed);
    setDraftDirection(sc.rainbowDirection ?? 'ltr');
    setDraftError(null);
    setEditorOpen(true);
  };

  const openDuplicateSceneEditor = (sc: LedScene) => {
    const { name, desc } = getSceneLabel(sc);
    setEditingSceneId(null);
    setDraftName(`${name} (${t('копия', 'copy')})`);
    setDraftDesc(desc);
    setDraftColor(sc.color);
    setDraftHex(rgbToHex(sc.color));
    setDraftBrightness(sc.brightness);
    setDraftEffect(sc.effect);
    setDraftSpeed(sc.speed);
    setDraftDirection(sc.rainbowDirection ?? 'ltr');
    setDraftError(null);
    setEditorOpen(true);
  };

  const handleCopyFromCurrentStrip = () => {
    setDraftColor(currentColor);
    setDraftHex(rgbToHex(currentColor));
    setDraftBrightness(currentBrightness);
    setDraftEffect(currentEffect);
    setDraftSpeed(currentSpeed);
    setDraftDirection(currentRainbowDirection);
  };

  const handleSaveSceneDraft = () => {
    const cleanName = draftName.trim();
    if (!cleanName) {
      setDraftError(t('Введите название сцены', 'Enter a scene name'));
      return;
    }
    const draft: SceneDraft = {
      name: cleanName,
      description:
        draftDesc.trim() ||
        t(
          `${EFFECT_LABELS[draftEffect].ru}, ${draftBrightness}%`,
          `${EFFECT_LABELS[draftEffect].en}, ${draftBrightness}%`,
        ),
      color: draftColor,
      brightness: draftBrightness,
      effect: draftEffect,
      speed: draftSpeed,
      rainbowDirection: draftEffect === 'rainbow-wave' ? draftDirection : undefined,
      idealRainbowMultCode:
        draftEffect === 'rainbow-wave' ? currentIdealMultCode : undefined,
      magicModeSubtype: draftEffect === 'rainbow-wave' ? currentMagicSubtype : undefined,
      magicEffectCode: draftEffect === 'rainbow-wave' ? currentMagicEffectCode : undefined,
    };
    if (editingSceneId) {
      onUpdateScene(editingSceneId, draft);
    } else {
      onSaveScene(draft);
    }
    setEditorOpen(false);
    setEditingSceneId(null);
    setDraftError(null);
  };

  const handleDraftHexChange = (val: string) => {
    setDraftHex(val);
    const parsed = hexToRgb(val);
    if (parsed) setDraftColor(parsed);
  };

  const openNewPaletteEditor = () => {
    setEditingPaletteId(null);
    setPaletteName('');
    setPaletteColors([
      currentColor,
      { r: 255, g: 164, b: 64 },
      { r: 80, g: 140, b: 255 },
    ]);
    setPaletteError(null);
    setPaletteEditorOpen(true);
    setSection('palettes');
  };

  const openEditPaletteEditor = (preset: CustomGradientPreset) => {
    setEditingPaletteId(preset.id);
    setPaletteName(preset.name);
    setPaletteColors(preset.colors.map((c) => ({ ...c })));
    setPaletteError(null);
    setPaletteEditorOpen(true);
  };

  const handleSavePaletteDraft = () => {
    const cleanName = paletteName.trim();
    if (!cleanName) {
      setPaletteError(t('Введите название палитры', 'Enter a palette name'));
      return;
    }
    if (paletteColors.length < 2) {
      setPaletteError(t('Нужно минимум 2 цвета', 'Add at least 2 colors'));
      return;
    }
    if (editingPaletteId) {
      onUpdateGradient(editingPaletteId, cleanName, paletteColors);
    } else {
      onSaveGradient(cleanName, paletteColors);
    }
    setPaletteEditorOpen(false);
    setEditingPaletteId(null);
    setPaletteError(null);
  };

  const validPlaylistCount = useMemo(
    () => playlistSceneIds.filter((id) => scenes.some((s) => s.id === id)).length,
    [playlistSceneIds, scenes],
  );

  const subTabs: ReadonlyArray<{
    id: StudioSection;
    label: string;
    Icon: typeof Sparkles;
    badge?: string;
    activeDot?: boolean;
  }> = [
    {
      id: 'scenes',
      label: t('Сцены', 'Scenes'),
      Icon: Sparkles,
      badge: String(scenes.length),
      activeDot: Boolean(playlist?.active),
    },
    {
      id: 'palettes',
      label: t('Палитры', 'Palettes'),
      Icon: Palette,
      badge: String(customGradients.length),
      activeDot: Boolean(activeGradientId),
    },
    {
      id: 'music',
      label: t('Светомузыка', 'Music sync'),
      Icon: Radio,
      activeDot: musicActive,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t('Эффекты и сцены', 'Effects & scenes')}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {t(
              'Живые световые сцены, плавные палитры перелива и светомузыка.',
              'Visual lighting scenes, smooth gradient palettes, and microphone music sync.',
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openNewSceneEditor}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-[var(--bg-canvas)] dark:hover:bg-white transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {t('Новая сцена', 'New scene')}
          </button>
          <button
            type="button"
            onClick={onOpenQrSync}
            title={t('Перенести через QR', 'Transfer via QR')}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl text-xs sm:text-sm font-medium sh-card text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            <QrCode className="w-4 h-4" />
            <span className="hidden sm:inline">QR</span>
          </button>
        </div>
      </div>

      {/* Segmented sub-navigation */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl sh-card p-1.5">
        {subTabs.map(({ id, label, Icon, badge, activeDot }) => {
          const active = section === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`relative flex items-center justify-center gap-2 min-h-[42px] px-3 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors ${
                active
                  ? 'bg-slate-900 text-white dark:bg-white/[0.12] dark:text-white'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.04]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{label}</span>
              {badge && (
                <span className={`hidden sm:inline text-[11px] font-mono tabular-nums ${active ? 'opacity-75' : 'opacity-60'}`}>
                  {badge}
                </span>
              )}
              {activeDot && (
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              )}
            </button>
          );
        })}
      </div>

      {/* --- SECTION 1: VISUAL EFFECT CARDS + EDITOR + PLAYLIST --- */}
      {section === 'scenes' && (
        <div className="space-y-6">
          {editorOpen && (
            <SceneEditorPanel
              editingSceneId={editingSceneId}
              draftName={draftName}
              draftDesc={draftDesc}
              draftColor={draftColor}
              draftHex={draftHex}
              draftBrightness={draftBrightness}
              draftEffect={draftEffect}
              draftSpeed={draftSpeed}
              draftDirection={draftDirection}
              draftError={draftError}
              onNameChange={(val) => {
                setDraftName(val);
                if (draftError) setDraftError(null);
              }}
              onDescChange={setDraftDesc}
              onEffectChange={setDraftEffect}
              onHexChange={handleDraftHexChange}
              onBrightnessChange={setDraftBrightness}
              onSpeedChange={setDraftSpeed}
              onDirectionChange={setDraftDirection}
              onCopyFromCurrentStrip={handleCopyFromCurrentStrip}
              onSave={handleSaveSceneDraft}
              onClose={() => setEditorOpen(false)}
            />
          )}

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {scenes.map((sc) => {
              const { name, desc } = getSceneLabel(sc);
              const isPinned = pinnedSet.has(sc.id);
              const inPlaylist = playlistSet.has(sc.id);
              return (
                <div
                  key={sc.id}
                  className="rounded-3xl sh-card p-3.5 flex flex-col justify-between gap-3 hover:border-slate-900/20 dark:hover:border-white/20 transition-colors"
                >
                  <div className="space-y-3">
                    <button
                      type="button"
                      onClick={() => onApplyScene(sc)}
                      className="block w-full text-left rounded-2xl active:scale-[0.99] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-surface)]"
                    >
                      <SceneEffectPreview scene={sc} lang={lang} />
                    </button>

                    <div className="px-1 space-y-1">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {name}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                        {desc}
                      </p>
                      <div className="text-[11px] text-slate-500 pt-0.5">
                        {sc.effect !== 'static' ? `${t('Скорость', 'Speed')} ${sc.speed}%` : t('Статический цвет', 'Static color')}
                      </div>
                    </div>
                  </div>

                  <div className="px-1 pt-2.5 border-t border-slate-900/[0.06] dark:border-white/[0.06] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onApplyScene(sc)}
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-[var(--bg-canvas)] dark:hover:bg-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      {t('Включить', 'Apply')}
                    </button>

                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => onTogglePinScene(sc.id)}
                        title={isPinned ? t('Открепить', 'Unpin') : t('Закрепить', 'Pin')}
                        className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70 ${
                          isPinned
                            ? 'text-amber-600 dark:text-amber-300 bg-amber-500/15'
                            : 'text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.06]'
                        }`}
                      >
                        <Pin className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onTogglePlaylistScene(sc.id)}
                        title={
                          inPlaylist
                            ? t('Убрать из плейлиста', 'Remove from playlist')
                            : t('Добавить в плейлист', 'Add to playlist')
                        }
                        className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70 ${
                          inPlaylist
                            ? 'text-amber-600 dark:text-amber-300 bg-amber-500/15'
                            : 'text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.06]'
                        }`}
                      >
                        <ListMusic className="w-4 h-4" />
                      </button>
                      {sc.isPreset ? (
                        <button
                          type="button"
                          onClick={() => openDuplicateSceneEditor(sc)}
                          title={t('Скопировать и изменить', 'Duplicate & edit')}
                          className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditSceneEditor(sc)}
                            title={t('Редактировать', 'Edit')}
                            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteScene(sc.id)}
                            title={t('Удалить', 'Delete')}
                            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-600 dark:hover:text-rose-300 hover:bg-rose-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/70"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Scene Playlist Auto-Cycle */}
          <div className="rounded-3xl sh-card p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ListMusic className="w-4 h-4 text-sky-600 dark:text-sky-300" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('Автосмена сцен (плейлист)', 'Scene playlist auto-cycle')}
                </h2>
                <span className="text-xs font-mono text-slate-500 tabular-nums">
                  {validPlaylistCount}
                </span>
              </div>

              {playlist?.active ? (
                <button
                  type="button"
                  onClick={onStopPlaylist}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-500/15 text-rose-700 dark:text-rose-100 border border-rose-500/35 hover:bg-rose-500/25"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  {t(`Стоп (${playlistRemainingSec} с)`, `Stop (${playlistRemainingSec}s)`)}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={validPlaylistCount < 2}
                  onClick={() => onStartPlaylist(playlistInterval, playlistShuffle)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-[var(--bg-canvas)] dark:hover:bg-white disabled:opacity-40"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  {t('Запустить', 'Start')}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-slate-500 dark:text-slate-400 mr-1">{t('Интервал:', 'Interval:')}</span>
                {PLAYLIST_INTERVALS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setPlaylistInterval(sec)}
                    className={`px-2.5 py-1.5 rounded-xl border font-mono transition-colors ${
                      playlistInterval === sec
                        ? 'bg-slate-900 border-slate-900 text-white dark:bg-white/[0.14] dark:border-white/30 dark:text-white'
                        : 'sh-inset text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {sec >= 60 ? `${sec / 60}${t('м', 'm')}` : `${sec}${t('с', 's')}`}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setPlaylistShuffle((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border transition-colors ${
                  playlistShuffle
                    ? 'border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-200'
                    : 'sh-inset text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Shuffle className="w-3.5 h-3.5" />
                {t('Вперемешку', 'Shuffle')}
              </button>
            </div>

            {validPlaylistCount < 2 && (
              <p className="text-[11px] text-slate-500">
                {t(
                  'Отметьте минимум 2 сцены иконкой плейлиста на карточках выше.',
                  'Mark at least 2 scenes with the playlist icon on the cards above.',
                )}
              </p>
            )}
          </div>
        </div>
      )}

      {/* --- SECTION 2: GRADIENT PALETTES + EDITOR --- */}
      {section === 'palettes' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl sh-card p-5">
            <label className="flex-1 min-w-[180px] space-y-2 block">
              <div className="flex justify-between text-xs font-medium">
                <span className="text-slate-600 dark:text-slate-400">{t('Скорость перелива', 'Flow speed')}</span>
                <span className="font-mono text-slate-900 dark:text-slate-200 tabular-nums">{currentSpeed}%</span>
              </div>
              <input
                type="range"
                min={1}
                max={100}
                value={currentSpeed}
                onChange={(e) => onSpeedChange(Number(e.target.value))}
                className="studio-slider w-full"
                style={{
                  background: `linear-gradient(90deg, #6366F1 ${currentSpeed}%, var(--slider-track) ${currentSpeed}%)`,
                }}
              />
            </label>

            <button
              type="button"
              onClick={openNewPaletteEditor}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-[var(--bg-canvas)] dark:hover:bg-white transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              {t('Новая палитра', 'New palette')}
            </button>
          </div>

          {paletteEditorOpen && (
            <PaletteEditorPanel
              editingPaletteId={editingPaletteId}
              paletteName={paletteName}
              paletteColors={paletteColors}
              paletteError={paletteError}
              onNameChange={(val) => {
                setPaletteName(val);
                if (paletteError) setPaletteError(null);
              }}
              onColorsChange={setPaletteColors}
              onSave={handleSavePaletteDraft}
              onClose={() => setPaletteEditorOpen(false)}
            />
          )}

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {customGradients.map((preset) => {
              const isPlaying = activeGradientId === preset.id;
              const label =
                lang === 'en' && preset.nameEn ? preset.nameEn : preset.name;
              return (
                <div
                  key={preset.id}
                  className={`rounded-3xl p-4 space-y-3 transition-colors ${
                    isPlaying
                      ? 'border border-emerald-500/45 bg-emerald-500/[0.08]'
                      : 'sh-card'
                  }`}
                >
                  <div className="relative h-14 w-full rounded-2xl overflow-hidden border border-black/10 dark:border-white/10">
                    <div
                      className={`absolute inset-y-0 left-0 h-full ${isPlaying ? 'effect-anim w-[130%]' : 'w-full'}`}
                      style={{
                        background: buildGradientCss(preset.colors),
                        animation: isPlaying ? 'effect-drift 5s ease-in-out infinite' : undefined,
                      }}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{label}</h3>
                      <p className="text-[11px] text-slate-500">
                        {t(`${preset.colors.length} цв.`, `${preset.colors.length} stops`)}
                        {preset.isPreset ? ` · ${t('пресет', 'preset')}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        isPlaying ? onStopGradient() : onPlayGradient(preset)
                      }
                      className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70 ${
                        isPlaying
                          ? 'bg-rose-500/15 text-rose-700 dark:text-rose-100 border border-rose-500/35 hover:bg-rose-500/25'
                          : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-[var(--bg-canvas)] dark:hover:bg-white'
                      }`}
                    >
                      {isPlaying ? (
                        <>
                          <Square className="w-3.5 h-3.5 fill-current" />
                          {t('Стоп', 'Stop')}
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 fill-current" />
                          {t('Запустить', 'Play')}
                        </>
                      )}
                    </button>

                    {!preset.isPreset && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditPaletteEditor(preset)}
                          title={t('Редактировать', 'Edit')}
                          className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteGradient(preset.id)}
                          title={t('Удалить', 'Delete')}
                          className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-600 dark:hover:text-rose-300 hover:bg-rose-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/70"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* --- SECTION 3: MUSIC SYNC (kept mounted while in Scenes tab so switching sub-tabs keeps mic alive) --- */}
      <div className={section === 'music' ? 'block' : 'hidden'}>
        <MusicSyncCard
          baseColor={currentColor}
          selectedCount={selectedCount}
          onBeatFrame={onMusicBeatFrame}
          onActiveChange={setMusicActive}
        />
      </div>
    </div>
  );
}
