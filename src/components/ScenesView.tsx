import { useState } from 'react';
import { ListMusic, Pencil, Pin, Play, Plus, QrCode, Shuffle, Square, Trash2 } from 'lucide-react';
import type {
  EffectId,
  LedScene,
  ProtocolId,
  RGB,
  RainbowDirection,
  ScenePlaylistState,
} from '../types';
import { rgbCss } from '../utils/color';
import { formatHexByte } from '../utils/storage';
import { EFFECT_LABELS, PRESET_SCENE_TEXT, useLanguage } from '../i18n';

interface ScenesViewProps {
  scenes: LedScene[];
  pinnedSceneIds: string[];
  playlistSceneIds: string[];
  playlist: ScenePlaylistState | null;
  playlistRemainingSec: number;
  selectedCount: number;
  currentColor: RGB;
  currentBrightness: number;
  currentEffect: EffectId;
  currentSpeed: number;
  currentProtocol?: ProtocolId;
  currentRainbowDirection?: RainbowDirection;
  currentIdealMultCode?: number;
  currentMagicSubtype?: 3 | 6;
  currentMagicEffectCode?: number;
  onApplyScene: (scene: LedScene) => void;
  onSaveScene: (name: string, description: string) => void;
  onUpdateScene: (id: string, name: string, description: string, overwriteLight: boolean) => void;
  onTogglePinScene: (id: string) => void;
  onTogglePlaylistScene: (id: string) => void;
  onStartPlaylist: (intervalSec: number, shuffle: boolean) => void;
  onStopPlaylist: () => void;
  onOpenQrSync: () => void;
  onDeleteScene: (id: string) => void;
}

export function ScenesView({
  scenes,
  pinnedSceneIds,
  playlistSceneIds,
  playlist,
  playlistRemainingSec,
  selectedCount,
  currentColor,
  currentBrightness,
  currentEffect,
  currentSpeed,
  currentProtocol,
  currentRainbowDirection,
  currentIdealMultCode,
  currentMagicSubtype,
  currentMagicEffectCode,
  onApplyScene,
  onSaveScene,
  onUpdateScene,
  onTogglePinScene,
  onTogglePlaylistScene,
  onStartPlaylist,
  onStopPlaylist,
  onOpenQrSync,
  onDeleteScene,
}: ScenesViewProps) {
  const { lang, t } = useLanguage();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [showCreator, setShowCreator] = useState(false);
  const [intervalSec, setIntervalSec] = useState(30);
  const [shuffle, setShuffle] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editOverwriteLight, setEditOverwriteLight] = useState(false);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSaveScene(
      name.trim(),
      description.trim() || t('Пользовательская сцена', 'Custom scene'),
    );
    setName('');
    setDescription('');
    setShowCreator(false);
  };

  const startEdit = (scene: LedScene) => {
    setEditingId(scene.id);
    setEditName(scene.name);
    setEditDesc(scene.description);
    setEditOverwriteLight(false);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || !editName.trim()) return;
    onUpdateScene(
      editingId,
      editName.trim(),
      editDesc.trim() || t('Пользовательская сцена', 'Custom scene'),
      editOverwriteLight,
    );
    setEditingId(null);
  };

  const currentEffectLabel =
    lang === 'en' ? EFFECT_LABELS[currentEffect].en : EFFECT_LABELS[currentEffect].ru;
  const showMagicMeta =
    currentEffect === 'rainbow-wave' &&
    (currentProtocol === 'magic' || currentProtocol === 'lotus') &&
    typeof currentMagicEffectCode === 'number';
  const showIdealMeta =
    currentEffect === 'rainbow-wave' &&
    currentProtocol === 'ideal-t2' &&
    typeof currentIdealMultCode === 'number';

  const sortedScenes = [...scenes].sort((a, b) => {
    const aPinned = pinnedSceneIds.includes(a.id) ? 1 : 0;
    const bPinned = pinnedSceneIds.includes(b.id) ? 1 : 0;
    return bPinned - aPinned;
  });

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
            {t('Сцены освещения', 'Lighting scenes')}
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            {t(
              `Один клик переводит выбранные ленты (${selectedCount}) в нужный режим — команды автоматически конвертируются под протокол каждой ленты.`,
              `One tap switches selected strips (${selectedCount}) to the chosen mood — commands adapt automatically for each protocol.`,
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenQrSync}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium border border-white/[0.12] bg-[#12151D] text-slate-200 hover:bg-[#191E2A] hover:text-white transition-colors whitespace-nowrap"
          >
            <QrCode className="w-4 h-4 text-sky-400" />
            <span>{t('QR-перенос', 'QR transfer')}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreator((v) => !v)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold border border-white/[0.12] bg-[#161A24] text-slate-100 hover:bg-[#1E2331] transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{t('Сохранить текущий свет', 'Save current light')}</span>
          </button>
        </div>
      </div>

      {/* Scene Playlist Auto-Cycle Bar */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#12151D] p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <ListMusic className="w-4 h-4 text-sky-400" />
            <span>
              {t('Плейлист сцен (автосмена)', 'Scene playlist (auto-cycle)')}
            </span>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {playlistSceneIds.length}
            </span>
          </div>

          {playlist?.active ? (
            <div className="flex items-center gap-3">
              <span className="text-xs text-sky-200 font-mono tabular-nums">
                {t(`Следующая через ${playlistRemainingSec}с`, `Next in ${playlistRemainingSec}s`)}
              </span>
              <button
                type="button"
                onClick={onStopPlaylist}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-500/20 text-rose-200 hover:bg-rose-500/30 transition-colors"
              >
                <Square className="w-3 h-3" />
                <span>{t('Стоп', 'Stop')}</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1">
                {([
                  [15, t('15с', '15s')],
                  [30, t('30с', '30s')],
                  [60, t('1 мин', '1m')],
                  [120, t('2 мин', '2m')],
                  [300, t('5 мин', '5m')],
                ] as const).map(([sec, label]) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setIntervalSec(sec)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors tabular-nums ${
                      intervalSec === sec
                        ? 'bg-slate-100 border-slate-100 text-[#0B0D12]'
                        : 'bg-[#0B0D12] border-white/[0.08] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShuffle((v) => !v)}
                aria-pressed={shuffle}
                title={t('Случайный порядок', 'Shuffle order')}
                className={`p-1.5 rounded-lg border transition-colors ${
                  shuffle
                    ? 'bg-sky-500/20 border-sky-400/40 text-sky-200'
                    : 'bg-[#0B0D12] border-white/[0.08] text-slate-500 hover:text-slate-200'
                }`}
              >
                <Shuffle className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                disabled={playlistSceneIds.length < 2 || selectedCount === 0}
                onClick={() => onStartPlaylist(intervalSec, shuffle)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-[#0B0D12] hover:bg-white disabled:opacity-40 transition-colors whitespace-nowrap"
              >
                <Play className="w-3 h-3" />
                <span>{t('Запустить', 'Start')}</span>
              </button>
            </div>
          )}
        </div>
        {!playlist?.active && playlistSceneIds.length < 2 && (
          <p className="text-xs text-slate-500">
            {t(
              'Отметьте минимум 2 сцены значком списка на карточках ниже, чтобы запустить автосмену.',
              'Toggle at least 2 scenes using the playlist icon on the cards below to start cycling.',
            )}
          </p>
        )}
      </section>

      {showCreator && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-white/[0.1] bg-[#12151D] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-slate-400">
            <span
              className="w-4 h-4 rounded-full border border-white/20 shrink-0"
              style={{ backgroundColor: rgbCss(currentColor) }}
            />
            <span className="font-mono tabular-nums">
              RGB({currentColor.r}, {currentColor.g}, {currentColor.b})
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="tabular-nums">
              {t(`Яркость ${currentBrightness}%`, `Brightness ${currentBrightness}%`)}
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>
              {currentEffectLabel}
              {currentEffect === 'rainbow-wave'
                ? currentRainbowDirection === 'rtl'
                  ? ' ←'
                  : ' →'
                : ''}
            </span>
            {showMagicMeta && (
              <>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span className="font-mono text-slate-200">
                  0x0{currentMagicSubtype ?? 3} / {formatHexByte(currentMagicEffectCode!)}
                </span>
              </>
            )}
            {showIdealMeta && (
              <>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span className="font-mono text-slate-200">MULT #{currentIdealMultCode}</span>
              </>
            )}
            {currentEffect !== 'static' && (
              <>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span className="tabular-nums">
                  {t(`Скорость ${currentSpeed}%`, `Speed ${currentSpeed}%`)}
                </span>
              </>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('Название сцены (например, Игровой вечер)', 'Scene name (e.g. Gaming night)')}
              className="w-full rounded-lg border border-white/[0.1] bg-[#0B0D12] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-white/30 focus:outline-none"
            />
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('Короткое описание (необязательно)', 'Short description (optional)')}
              className="w-full rounded-lg border border-white/[0.1] bg-[#0B0D12] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-white/30 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowCreator(false)}
              className="px-4 py-2 rounded-lg text-sm font-medium text-slate-400 hover:text-slate-200 transition-colors"
            >
              {t('Отмена', 'Cancel')}
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-slate-100 text-[#0B0D12] hover:bg-white transition-colors"
            >
              {t('Добавить сцену', 'Add scene')}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {sortedScenes.map((scene) => {
          const isPinned = pinnedSceneIds.includes(scene.id);
          const isEditing = editingId === scene.id;
          const presetText = scene.isPreset ? PRESET_SCENE_TEXT[scene.id] : undefined;
          const displayName = presetText
            ? lang === 'en'
              ? presetText.nameEn
              : presetText.nameRu
            : scene.name;
          const displayDesc = presetText
            ? lang === 'en'
              ? presetText.descEn
              : presetText.descRu
            : scene.description;

          const effectLabel =
            lang === 'en' ? EFFECT_LABELS[scene.effect].en : EFFECT_LABELS[scene.effect].ru;
          const barBg =
            scene.effect === 'rainbow' || scene.effect === 'rainbow-wave' || scene.effect === 'spectrum-flow'
              ? 'linear-gradient(90deg, #FF3B5C, #FF9F1C, #FFE600, #2DD881, #22B8CF, #5C6BFF, #E03CC4)'
              : scene.effect === 'fade'
                ? `linear-gradient(90deg, ${rgbCss(scene.color)}, rgba(34,211,238,0.9), ${rgbCss(scene.color)})`
                : rgbCss(scene.color);

          return (
            <div
              key={scene.id}
              className={`group rounded-2xl border bg-[#12151D] p-5 flex flex-col justify-between gap-5 transition-colors ${
                isPinned ? 'border-sky-400/35' : 'border-white/[0.08] hover:border-white/[0.16]'
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div
                    aria-hidden="true"
                    className="h-2.5 flex-1 rounded-full"
                    style={{
                      background: barBg,
                      opacity: Math.max(0.35, scene.brightness / 100),
                      boxShadow: `0 0 24px ${rgbCss(scene.color, 0.25)}`,
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => onTogglePlaylistScene(scene.id)}
                    aria-label={
                      playlistSceneIds.includes(scene.id)
                        ? t('Убрать из плейлиста', 'Remove from playlist')
                        : t('Добавить в плейлист', 'Add to playlist')
                    }
                    title={
                      playlistSceneIds.includes(scene.id)
                        ? t('В плейлисте', 'In playlist')
                        : t('Добавить в плейлист', 'Add to playlist')
                    }
                    className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                      playlistSceneIds.includes(scene.id)
                        ? 'text-emerald-300 bg-emerald-500/15 hover:bg-emerald-500/25'
                        : 'text-slate-600 hover:text-slate-200 hover:bg-white/[0.06]'
                    }`}
                  >
                    <ListMusic className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onTogglePinScene(scene.id)}
                    aria-label={isPinned ? t('Открепить сцену', 'Unpin scene') : t('Закрепить сверху', 'Pin to top')}
                    title={isPinned ? t('Открепить', 'Unpin') : t('Закрепить сверху', 'Pin to top')}
                    className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                      isPinned
                        ? 'text-sky-300 bg-sky-500/15 hover:bg-sky-500/25'
                        : 'text-slate-600 hover:text-slate-200 hover:bg-white/[0.06]'
                    }`}
                  >
                    <Pin className="w-3.5 h-3.5" />
                  </button>
                </div>

                {isEditing ? (
                  <form onSubmit={handleEditSubmit} className="space-y-3">
                    <input
                      type="text"
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full rounded-lg border border-white/[0.14] bg-[#0B0D12] px-3 py-1.5 text-sm text-slate-100 focus:border-white/30 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                      className="w-full rounded-lg border border-white/[0.1] bg-[#0B0D12] px-3 py-1.5 text-xs text-slate-200 focus:border-white/30 focus:outline-none"
                    />
                    <label className="flex items-center gap-2 text-xs text-slate-400 select-none">
                      <input
                        type="checkbox"
                        checked={editOverwriteLight}
                        onChange={(e) => setEditOverwriteLight(e.target.checked)}
                        className="rounded border-white/25 bg-[#0B0D12] accent-slate-100 w-3.5 h-3.5"
                      />
                      <span>{t('Обновить цвет и режим из пульта', 'Update color & mode from active light')}</span>
                    </label>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-2.5 py-1 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-200"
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
                ) : (
                  <div>
                    <h3 className="text-base font-semibold text-slate-100">{displayName}</h3>
                    <p className="mt-1 text-sm text-slate-400 leading-relaxed">{displayDesc}</p>
                  </div>
                )}
              </div>

              {!isEditing && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                    <span className="tabular-nums">
                      {t(`Яркость ${scene.brightness}%`, `Brightness ${scene.brightness}%`)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {effectLabel}
                      {scene.effect === 'rainbow-wave'
                        ? scene.rainbowDirection === 'rtl'
                          ? ' ←'
                          : ' →'
                        : ''}
                    </span>
                    {scene.effect === 'rainbow-wave' && typeof scene.magicEffectCode === 'number' && !scene.isPreset && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-slate-400">
                          0x0{scene.magicModeSubtype ?? 3}/{formatHexByte(scene.magicEffectCode)}
                        </span>
                      </>
                    )}
                    {scene.effect !== 'static' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{scene.speed}%</span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={selectedCount === 0}
                      onClick={() => onApplyScene(scene)}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-white/[0.08] text-slate-100 hover:bg-white/[0.14] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{t('Применить', 'Apply')}</span>
                    </button>
                    {!scene.isPreset && (
                      <>
                        <button
                          type="button"
                          onClick={() => startEdit(scene)}
                          aria-label={t(`Редактировать сцену ${scene.name}`, `Edit scene ${scene.name}`)}
                          className="p-2 rounded-lg text-slate-500 hover:text-slate-100 hover:bg-white/[0.08] transition-colors"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteScene(scene.id)}
                          aria-label={t(`Удалить сцену ${scene.name}`, `Delete scene ${scene.name}`)}
                          className="p-2 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
