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
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-100">
            {t('Сцены и студия', 'Scenes & studio')}
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            {t(
              'Конструктор сцен, плавные палитры перелива и светомузыка в одном разделе.',
              'Scene editor, smooth gradient palettes, and microphone music sync in one place.',
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openNewSceneEditor}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-slate-100 text-[#0B0D12] hover:bg-white transition-colors"
          >
            <Plus className="w-4 h-4" />
            {t('Новая сцена', 'New scene')}
          </button>
          <button
            type="button"
            onClick={onOpenQrSync}
            title={t('Перенести через QR', 'Transfer via QR')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium border border-white/[0.12] bg-white/[0.04] text-slate-200 hover:bg-white/[0.08] transition-colors"
          >
            <QrCode className="w-4 h-4" />
            <span className="hidden sm:inline">QR</span>
          </button>
        </div>
      </div>

      {/* Unified sub-navigation */}
      <div className="grid grid-cols-3 gap-2 rounded-2xl border border-white/[0.08] bg-[#13161E] p-1.5">
        {subTabs.map(({ id, label, Icon, badge, activeDot }) => {
          const active = section === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`relative flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs sm:text-sm font-medium transition-colors ${
                active
                  ? 'bg-white/[0.12] text-white'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{label}</span>
              {badge && (
                <span className="hidden sm:inline text-[11px] font-mono text-slate-400">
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

      {/* --- SECTION 1: SCENES + EDITOR + PLAYLIST --- */}
      {section === 'scenes' && (
        <div className="space-y-5">
          {/* Interactive Scene Editor */}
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

          {/* Scene cards grid */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {scenes.map((sc) => {
              const { name, desc } = getSceneLabel(sc);
              const isPinned = pinnedSet.has(sc.id);
              const inPlaylist = playlistSet.has(sc.id);
              const isRainbow =
                sc.effect === 'rainbow-wave' ||
                sc.effect === 'spectrum-flow' ||
                sc.effect === 'rainbow';
              return (
                <div
                  key={sc.id}
                  className="rounded-2xl border border-white/[0.08] bg-[#13161E] p-4 flex flex-col justify-between gap-3 hover:border-white/[0.16] transition-colors"
                >
                  <div className="space-y-2.5">
                    <div
                      className="h-2.5 w-full rounded-full"
                      style={{
                        background: isRainbow
                          ? 'linear-gradient(90deg, #ff3b30, #ffcc00, #34c759, #00c7be, #007aff, #af52de)'
                          : rgbCss(sc.color),
                        opacity: Math.max(0.25, sc.brightness / 100),
                      }}
                    />
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-slate-100 truncate">{name}</h3>
                        <p className="text-xs text-slate-400 line-clamp-2 mt-0.5">{desc}</p>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] text-slate-400 tabular-nums">
                        {sc.brightness}%
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {lang === 'en' ? EFFECT_LABELS[sc.effect].en : EFFECT_LABELS[sc.effect].ru}
                      {sc.effect !== 'static' ? ` · ${t('скорость', 'speed')} ${sc.speed}%` : ''}
                      {sc.isPreset ? ` · ${t('пресет', 'preset')}` : ''}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onApplyScene(sc)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-[#0B0D12] hover:bg-white transition-colors"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      {t('Включить', 'Apply')}
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onTogglePinScene(sc.id)}
                        title={isPinned ? t('Открепить', 'Unpin') : t('Закрепить', 'Pin')}
                        className={`p-1.5 rounded-lg transition-colors ${
                          isPinned
                            ? 'text-amber-300 bg-amber-500/15'
                            : 'text-slate-500 hover:text-slate-200 hover:bg-white/[0.06]'
                        }`}
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onTogglePlaylistScene(sc.id)}
                        title={
                          inPlaylist
                            ? t('Убрать из плейлиста', 'Remove from playlist')
                            : t('Добавить в плейлист', 'Add to playlist')
                        }
                        className={`p-1.5 rounded-lg transition-colors ${
                          inPlaylist
                            ? 'text-sky-300 bg-sky-500/15'
                            : 'text-slate-500 hover:text-slate-200 hover:bg-white/[0.06]'
                        }`}
                      >
                        <ListMusic className="w-3.5 h-3.5" />
                      </button>
                      {sc.isPreset ? (
                        <button
                          type="button"
                          onClick={() => openDuplicateSceneEditor(sc)}
                          title={t('Скопировать и изменить', 'Duplicate & edit')}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-200 hover:bg-white/[0.06]"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditSceneEditor(sc)}
                            title={t('Редактировать', 'Edit')}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-200 hover:bg-white/[0.06]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteScene(sc.id)}
                            title={t('Удалить', 'Delete')}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-300 hover:bg-rose-500/10"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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
          <div className="rounded-2xl border border-white/[0.08] bg-[#13161E] p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ListMusic className="w-4 h-4 text-sky-300" />
                <h2 className="text-sm font-semibold text-slate-100">
                  {t('Автосмена сцен (плейлист)', 'Scene playlist auto-cycle')}
                </h2>
                <span className="text-xs font-mono text-slate-400">
                  {validPlaylistCount}
                </span>
              </div>

              {playlist?.active ? (
                <button
                  type="button"
                  onClick={onStopPlaylist}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-500/20 text-rose-100 border border-rose-400/35 hover:bg-rose-500/30"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  {t(`Стоп (${playlistRemainingSec} с)`, `Stop (${playlistRemainingSec}s)`)}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={validPlaylistCount < 2}
                  onClick={() => onStartPlaylist(playlistInterval, playlistShuffle)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-[#0B0D12] hover:bg-white disabled:opacity-40"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  {t('Запустить', 'Start')}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-slate-400 mr-1">{t('Интервал:', 'Interval:')}</span>
                {PLAYLIST_INTERVALS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setPlaylistInterval(sec)}
                    className={`px-2.5 py-1 rounded-lg border font-mono transition-colors ${
                      playlistInterval === sec
                        ? 'border-white/30 bg-white/[0.12] text-white'
                        : 'border-white/[0.08] bg-[#0D1017] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {sec >= 60 ? `${sec / 60}${t('м', 'm')}` : `${sec}${t('с', 's')}`}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setPlaylistShuffle((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-colors ${
                  playlistShuffle
                    ? 'border-sky-400/40 bg-sky-500/15 text-sky-200'
                    : 'border-white/[0.08] bg-[#0D1017] text-slate-400 hover:text-slate-200'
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
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#13161E] p-4">
            <label className="flex-1 min-w-[180px] space-y-1.5 block">
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">{t('Скорость перелива', 'Flow speed')}</span>
                <span className="font-mono text-slate-200 tabular-nums">{currentSpeed}%</span>
              </div>
              <input
                type="range"
                min={1}
                max={100}
                value={currentSpeed}
                onChange={(e) => onSpeedChange(Number(e.target.value))}
                className="w-full accent-slate-100"
              />
            </label>

            <button
              type="button"
              onClick={openNewPaletteEditor}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-slate-100 text-[#0B0D12] hover:bg-white transition-colors"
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

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {customGradients.map((preset) => {
              const isPlaying = activeGradientId === preset.id;
              const label =
                lang === 'en' && preset.nameEn ? preset.nameEn : preset.name;
              return (
                <div
                  key={preset.id}
                  className={`rounded-2xl border p-4 space-y-3 transition-colors ${
                    isPlaying
                      ? 'border-emerald-400/40 bg-emerald-500/[0.06]'
                      : 'border-white/[0.08] bg-[#13161E]'
                  }`}
                >
                  <div
                    className="h-4 w-full rounded-full border border-white/[0.1]"
                    style={{ background: buildGradientCss(preset.colors) }}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-100 truncate">{label}</h3>
                      <p className="text-[11px] text-slate-500">
                        {t(`${preset.colors.length} цв.`, `${preset.colors.length} stops`)}
                        {preset.isPreset ? ` · ${t('пресет', 'preset')}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        isPlaying ? onStopGradient() : onPlayGradient(preset)
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        isPlaying
                          ? 'bg-rose-500/20 text-rose-100 border border-rose-400/35 hover:bg-rose-500/30'
                          : 'bg-slate-100 text-[#0B0D12] hover:bg-white'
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
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-200 hover:bg-white/[0.06]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteGradient(preset.id)}
                          title={t('Удалить', 'Delete')}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-300 hover:bg-rose-500/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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
