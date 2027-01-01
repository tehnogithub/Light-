import { Plus, X } from 'lucide-react';
import type { EffectId, RGB } from '../../types';
import { COLOR_SWATCHES, WHITE_PRESETS } from '../../protocols/encoders';
import { rgbCss } from '../../utils/color';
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
  onHexCommit,
  onSaveFavoriteColor,
  onRemoveFavoriteColor,
}: ColorControlCardProps) {
  const { lang, t } = useLanguage();

  return (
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
                disabled={disabled}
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
                disabled={disabled}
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
  );
}
