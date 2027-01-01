import { X } from 'lucide-react';
import type { EffectId, RGB, RainbowDirection } from '../types';
import { rgbCss, rgbToHex } from '../utils/color';
import { EFFECT_LABELS, useLanguage } from '../i18n';

const EDITOR_EFFECTS: ReadonlyArray<EffectId> = [
  'static',
  'spectrum-flow',
  'rainbow-wave',
  'rainbow',
  'breathe',
  'fade',
  'jump',
  'chase',
  'strobe',
];

const QUICK_SWATCHES: ReadonlyArray<string> = [
  '#FF440C',
  '#FF8430',
  '#FFD27D',
  '#FFF2D6',
  '#22C55E',
  '#06B6D4',
  '#3B82F6',
  '#8B5CF6',
  '#EC4899',
  '#EF4444',
];

interface SceneEditorPanelProps {
  editingSceneId: string | null;
  draftName: string;
  draftDesc: string;
  draftColor: RGB;
  draftHex: string;
  draftBrightness: number;
  draftEffect: EffectId;
  draftSpeed: number;
  draftDirection: RainbowDirection;
  draftError: string | null;
  onNameChange: (val: string) => void;
  onDescChange: (val: string) => void;
  onEffectChange: (eff: EffectId) => void;
  onHexChange: (hex: string) => void;
  onBrightnessChange: (val: number) => void;
  onSpeedChange: (val: number) => void;
  onDirectionChange: (dir: RainbowDirection) => void;
  onCopyFromCurrentStrip: () => void;
  onSave: () => void;
  onClose: () => void;
}

export function SceneEditorPanel({
  editingSceneId,
  draftName,
  draftDesc,
  draftColor,
  draftHex,
  draftBrightness,
  draftEffect,
  draftSpeed,
  draftDirection,
  draftError,
  onNameChange,
  onDescChange,
  onEffectChange,
  onHexChange,
  onBrightnessChange,
  onSpeedChange,
  onDirectionChange,
  onCopyFromCurrentStrip,
  onSave,
  onClose,
}: SceneEditorPanelProps) {
  const { lang, t } = useLanguage();

  return (
    <div className="sh-card rounded-3xl p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {editingSceneId
              ? t('Редактор сцены', 'Edit scene')
              : t('Создать свою сцену', 'Create custom scene')}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {t(
              'Настройте цвет, эффект, яркость и скорость — или скопируйте текущие с ленты.',
              'Configure color, effect, brightness, and speed — or copy from your active strip.',
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('Закрыть редактор', 'Close editor')}
          className="p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-900/[0.06] dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/[0.08]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="space-y-1.5">
        <div
          className="h-5 w-full rounded-full border border-slate-900/10 dark:border-white/[0.12] transition-all shadow-inner"
          style={{
            background:
              draftEffect === 'spectrum-flow' ||
              draftEffect === 'rainbow-wave' ||
              draftEffect === 'rainbow'
                ? 'linear-gradient(90deg, #ff3b30, #ffcc00, #34c759, #00c7be, #007aff, #af52de, #ff2d55)'
                : rgbCss(draftColor),
            opacity: Math.max(0.18, draftBrightness / 100),
          }}
        />
        <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
          <span>{lang === 'en' ? EFFECT_LABELS[draftEffect].en : EFFECT_LABELS[draftEffect].ru}</span>
          <span className="font-mono tabular-nums">
            {draftHex.toUpperCase()} · {draftBrightness}%
            {draftEffect !== 'static' ? ` · ${t('ск.', 'spd')} ${draftSpeed}%` : ''}
          </span>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        <label className="space-y-1 block">
          <span className="text-xs text-slate-600 dark:text-slate-400">{t('Название', 'Name')}</span>
          <input
            type="text"
            value={draftName}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder={t('Например: Вечерний кинозал', 'e.g., Movie night')}
            maxLength={40}
            className="w-full rounded-xl border border-slate-900/12 dark:border-white/[0.12] bg-slate-100/80 dark:bg-[#0D1017] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none focus:border-amber-500/50 dark:focus:border-white/30"
          />
        </label>

        <label className="space-y-1 block">
          <span className="text-xs text-slate-600 dark:text-slate-400">
            {t('Описание (необязательно)', 'Description (optional)')}
          </span>
          <input
            type="text"
            value={draftDesc}
            onChange={(e) => onDescChange(e.target.value)}
            placeholder={t('Короткая заметка о настроении', 'Short mood note')}
            maxLength={80}
            className="w-full rounded-xl border border-slate-900/12 dark:border-white/[0.12] bg-slate-100/80 dark:bg-[#0D1017] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none focus:border-amber-500/50 dark:focus:border-white/30"
          />
        </label>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs text-slate-600 dark:text-slate-400">{t('Режим / эффект', 'Mode / effect')}</span>
          <button
            type="button"
            onClick={onCopyFromCurrentStrip}
            className="text-xs text-amber-600 hover:text-amber-700 dark:text-sky-300 dark:hover:text-sky-200 underline underline-offset-2"
          >
            {t('Взять с текущей ленты', 'Copy from active strip')}
          </button>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
          {EDITOR_EFFECTS.map((eff) => (
            <button
              key={eff}
              type="button"
              onClick={() => onEffectChange(eff)}
              className={`px-2.5 py-2 rounded-xl text-xs font-medium border transition-colors ${
                draftEffect === eff
                  ? 'border-slate-900 bg-slate-900 text-white dark:border-white/30 dark:bg-white/[0.14] dark:text-white'
                  : 'border-slate-900/10 bg-slate-100/70 text-slate-600 hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#0D1017] dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {lang === 'en' ? EFFECT_LABELS[eff].en : EFFECT_LABELS[eff].ru}
            </button>
          ))}
        </div>
      </div>

      <div className="grid sm:grid-cols-[auto_1fr] gap-3 items-center">
        <div className="flex items-center gap-2">
          <input
            type="color"
            aria-label={t('Цвет сцены', 'Scene color')}
            value={rgbToHex(draftColor)}
            onChange={(e) => onHexChange(e.target.value)}
            className="w-10 h-10 rounded-xl border border-slate-900/12 dark:border-white/[0.14] bg-transparent cursor-pointer"
          />
          <input
            type="text"
            value={draftHex}
            onChange={(e) => onHexChange(e.target.value)}
            maxLength={7}
            className="w-24 rounded-xl border border-slate-900/12 dark:border-white/[0.12] bg-slate-100/80 dark:bg-[#0D1017] px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-slate-200 focus:outline-none focus:border-amber-500/50 dark:focus:border-white/30"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_SWATCHES.map((hex) => (
            <button
              key={hex}
              type="button"
              aria-label={hex}
              onClick={() => onHexChange(hex)}
              className={`w-6 h-6 rounded-full border transition-transform hover:scale-110 ${
                rgbToHex(draftColor).toLowerCase() === hex.toLowerCase()
                  ? 'border-slate-900 dark:border-white scale-110 ring-2 ring-slate-900/20 dark:ring-white/30'
                  : 'border-slate-900/15 dark:border-white/20'
              }`}
              style={{ backgroundColor: hex }}
            />
          ))}
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <label className="space-y-1.5 block">
          <div className="flex justify-between text-xs">
            <span className="text-slate-600 dark:text-slate-400">{t('Яркость', 'Brightness')}</span>
            <span className="font-mono text-slate-900 dark:text-slate-200 tabular-nums">{draftBrightness}%</span>
          </div>
          <input
            type="range"
            min={1}
            max={100}
            value={draftBrightness}
            onChange={(e) => onBrightnessChange(Number(e.target.value))}
            className="studio-slider w-full"
          />
        </label>

        {draftEffect !== 'static' && (
          <label className="space-y-1.5 block">
            <div className="flex justify-between text-xs">
              <span className="text-slate-600 dark:text-slate-400">{t('Скорость эффекта', 'Effect speed')}</span>
              <span className="font-mono text-slate-900 dark:text-slate-200 tabular-nums">{draftSpeed}%</span>
            </div>
            <input
              type="range"
              min={1}
              max={100}
              value={draftSpeed}
              onChange={(e) => onSpeedChange(Number(e.target.value))}
              className="studio-slider w-full"
            />
          </label>
        )}
      </div>

      {draftEffect === 'rainbow-wave' && (
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-600 dark:text-slate-400">{t('Направление:', 'Direction:')}</span>
          {(['ltr', 'rtl'] as const).map((dir) => (
            <button
              key={dir}
              type="button"
              onClick={() => onDirectionChange(dir)}
              className={`px-3 py-1.5 rounded-xl text-xs border transition-colors ${
                draftDirection === dir
                  ? 'border-slate-900 bg-slate-900 text-white dark:border-white/30 dark:bg-white/[0.12] dark:text-white'
                  : 'border-slate-900/10 bg-slate-100/70 text-slate-600 dark:border-white/[0.08] dark:bg-[#0D1017] dark:text-slate-400'
              }`}
            >
              {dir === 'ltr' ? t('Слева → направо', 'Left → Right') : t('Справа → налево', 'Right → Left')}
            </button>
          ))}
        </div>
      )}

      {draftError && <p className="text-xs text-rose-600 dark:text-rose-300">{draftError}</p>}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-xl text-xs sm:text-sm text-slate-600 hover:bg-slate-900/[0.06] dark:text-slate-300 dark:hover:bg-white/[0.06]"
        >
          {t('Отмена', 'Cancel')}
        </button>
        <button
          type="button"
          onClick={onSave}
          className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-[#0B0D12] dark:hover:bg-white"
        >
          {editingSceneId ? t('Сохранить изменения', 'Save changes') : t('Сохранить сцену', 'Save scene')}
        </button>
      </div>
    </div>
  );
}
