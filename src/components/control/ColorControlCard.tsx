import { useMemo } from 'react';
import { Droplets, Plus, X } from 'lucide-react';
import type { EffectId, RGB } from '../../types';
import { COLOR_SWATCHES, WHITE_PRESETS } from '../../protocols/encoders';
import { hsvToRgb, rgbCss, rgbToHsv } from '../../utils/color';
import { SWATCH_LABELS, WHITE_LABELS, useLanguage } from '../../i18n';
import { ColorWheel } from '../ColorWheel';

interface ColorControlCardProps {
  activeColor: RGB;
  activeBrightness: number;
  activeEffect: EffectId;
  anySelectedOn: boolean;
  hexDraft: string;
  favoriteColors: RGB[];
  disabled: boolean;
  onColorChange: (rgb: RGB) => void;
  onTogglePower?: () => void;
  onHexCommit: (value: string) => void;
  onSaveFavoriteColor: () => void;
  onRemoveFavoriteColor: (idx: number) => void;
}

export function ColorControlCard({
  activeColor,
  activeBrightness,
  activeEffect,
  anySelectedOn,
  hexDraft,
  favoriteColors,
  disabled,
  onColorChange,
  onTogglePower,
  onHexCommit,
  onSaveFavoriteColor,
  onRemoveFavoriteColor,
}: ColorControlCardProps) {
  const { lang, t } = useLanguage();

  const hsv = useMemo(() => rgbToHsv(activeColor), [activeColor]);
  const saturationPct = Math.round(hsv.s * 100);
  const fullSatColor = useMemo(
    () => hsvToRgb({ h: hsv.h, s: 1, v: 1 }),
    [hsv.h],
  );

  const handleSaturationChange = (nextPct: number) => {
    const nextSat = Math.max(0, Math.min(1, nextPct / 100));
    onColorChange(hsvToRgb({ h: hsv.h, s: nextSat, v: 1 }));
  };

  return (
    <div className="lg:col-span-6 rounded-3xl sh-card p-5 sm:p-6 flex flex-col justify-between gap-6">
      {/* Header with inline HEX input */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t('Цвет свечения', 'Color')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('Коснитесь кольца или введите HEX', 'Drag the ring or type HEX')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className="w-5 h-5 rounded-full border border-black/10 dark:border-white/25 shrink-0"
            style={{ backgroundColor: rgbCss(activeColor) }}
          />
          <input
            type="text"
            value={hexDraft}
            onChange={(e) => onHexCommit(e.target.value)}
            aria-label={t('HEX код цвета', 'HEX color code')}
            className="w-[88px] sh-inset rounded-xl px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:border-slate-900/30 dark:focus:border-white/30 focus:outline-none"
          />
        </div>
      </div>

      {/* Ring Color Wheel */}
      <div className="py-1">
        <ColorWheel
          color={activeColor}
          brightness={activeBrightness}
          power={anySelectedOn}
          disabled={disabled}
          onChange={onColorChange}
          onTogglePower={onTogglePower}
          size={268}
        />
      </div>

      {/* Saturation Slider */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between text-xs font-medium">
          <label
            htmlFor="saturation-range"
            className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300"
          >
            <Droplets className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            <span>{t('Насыщенность', 'Saturation')}</span>
          </label>
          <span className="font-mono tabular-nums text-slate-900 dark:text-slate-200">
            {saturationPct}%
          </span>
        </div>
        <input
          id="saturation-range"
          type="range"
          min={0}
          max={100}
          value={saturationPct}
          disabled={disabled}
          onChange={(e) => handleSaturationChange(Number(e.target.value))}
          className="studio-slider w-full disabled:opacity-40"
          style={{
            background: `linear-gradient(90deg, #FFFFFF 0%, ${rgbCss(fullSatColor)} 100%)`,
          }}
        />
      </div>

      {/* Presets & Favorites */}
      <div className="space-y-4">
        <div className="space-y-2">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t('Популярные оттенки', 'Popular presets')}
          </div>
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
                  disabled={disabled}
                  onClick={() => onColorChange(swatch.rgb)}
                  className={`aspect-square rounded-full transition-transform hover:scale-110 active:scale-95 border border-black/10 dark:border-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/80 ${
                    isActive
                      ? 'ring-2 ring-amber-500 dark:ring-amber-400 ring-offset-2 ring-offset-[var(--bg-surface)]'
                      : ''
                  }`}
                  style={{
                    backgroundColor: rgbCss(swatch.rgb),
                    boxShadow: isActive ? `0 0 12px ${rgbCss(swatch.rgb, 0.6)}` : undefined,
                  }}
                />
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {WHITE_PRESETS.map((wp) => {
            const label =
              lang === 'en' ? (WHITE_LABELS[wp.kelvin]?.en ?? wp.label) : wp.label;
            return (
              <button
                key={wp.kelvin}
                type="button"
                disabled={disabled}
                onClick={() => onColorChange(wp.rgb)}
                className="rounded-xl sh-inset px-2 py-2.5 text-center hover:border-slate-900/20 dark:hover:border-white/25 transition-colors disabled:opacity-40"
              >
                <div
                  className="mx-auto mb-1.5 h-1.5 w-8 rounded-full border border-black/10 dark:border-white/10"
                  style={{ backgroundColor: rgbCss(wp.rgb) }}
                />
                <div className="text-[11px] font-medium text-slate-800 dark:text-slate-200 truncate">
                  {label}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                  {wp.kelvin}
                </div>
              </button>
            );
          })}
        </div>

        <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--text-secondary)]">
              {t('Избранные цвета', 'Favorite colors')}
            </span>
            <button
              type="button"
              onClick={onSaveFavoriteColor}
              className="inline-flex items-center gap-1 min-h-[32px] font-medium text-amber-600 dark:text-amber-400 hover:opacity-80 transition-opacity"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('Сохранить', 'Save')}</span>
            </button>
          </div>
          {favoriteColors.length > 0 && (
            <div className="flex flex-wrap gap-3">
              {favoriteColors.map((fav, idx) => (
                <div key={`${fav.r}-${fav.g}-${fav.b}-${idx}`} className="relative group">
                  <button
                    type="button"
                    onClick={() => onColorChange(fav)}
                    aria-label={t(
                      `Применить избранный цвет RGB(${fav.r}, ${fav.g}, ${fav.b})`,
                      `Apply favorite RGB(${fav.r}, ${fav.g}, ${fav.b})`,
                    )}
                    className="w-10 h-10 rounded-full border border-black/10 dark:border-white/20 hover:scale-105 active:scale-95 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/80"
                    style={{ backgroundColor: rgbCss(fav) }}
                  />
                  <button
                    type="button"
                    onClick={() => onRemoveFavoriteColor(idx)}
                    aria-label={t('Удалить из избранного', 'Remove favorite')}
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-primary)] shadow-sm flex sm:hidden sm:group-hover:flex focus-visible:flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/80"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
