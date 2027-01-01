import { Plus, X } from 'lucide-react';
import type { RGB } from '../types';
import { hexToRgb, rgbCss, rgbToHex } from '../utils/color';
import { useLanguage } from '../i18n';

function buildGradientCss(colors: RGB[]): string {
  if (colors.length === 0) return '#334155';
  if (colors.length === 1) return rgbCss(colors[0]);
  return `linear-gradient(90deg, ${colors.map((c) => rgbCss(c)).join(', ')})`;
}

interface PaletteEditorPanelProps {
  editingPaletteId: string | null;
  paletteName: string;
  paletteColors: RGB[];
  paletteError: string | null;
  onNameChange: (val: string) => void;
  onColorsChange: (updater: (prev: RGB[]) => RGB[]) => void;
  onSave: () => void;
  onClose: () => void;
}

export function PaletteEditorPanel({
  editingPaletteId,
  paletteName,
  paletteColors,
  paletteError,
  onNameChange,
  onColorsChange,
  onSave,
  onClose,
}: PaletteEditorPanelProps) {
  const { t } = useLanguage();

  return (
    <div className="rounded-2xl border border-white/[0.14] bg-[#151A24] p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-slate-100">
          {editingPaletteId
            ? t('Редактор палитры', 'Edit palette')
            : t('Создать палитру перелива', 'Create gradient palette')}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('Закрыть редактор палитры', 'Close palette editor')}
          className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div
        className="h-5 w-full rounded-full border border-white/[0.12]"
        style={{ background: buildGradientCss(paletteColors) }}
      />

      <label className="space-y-1 block">
        <span className="text-xs text-slate-400">{t('Название палитры', 'Palette name')}</span>
        <input
          type="text"
          value={paletteName}
          onChange={(e) => onNameChange(e.target.value)}
          placeholder={t('Например: Неон ночной город', 'e.g., Neon night')}
          maxLength={32}
          className="w-full rounded-xl border border-white/[0.12] bg-[#0D1017] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-white/30"
        />
      </label>

      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>{t('Цвета (от 2 до 6)', 'Color stops (2 to 6)')}</span>
          {paletteColors.length < 6 && (
            <button
              type="button"
              onClick={() => onColorsChange((prev) => [...prev, { r: 120, g: 180, b: 255 }])}
              className="text-sky-300 hover:text-sky-200 inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              {t('Добавить цвет', 'Add stop')}
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {paletteColors.map((col, idx) => (
            <div
              key={idx}
              className="flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#0D1017] px-2 py-1.5"
            >
              <input
                type="color"
                value={rgbToHex(col)}
                onChange={(e) => {
                  const parsed = hexToRgb(e.target.value);
                  if (!parsed) return;
                  onColorsChange((prev) => prev.map((c, i) => (i === idx ? parsed : c)));
                }}
                className="w-7 h-7 rounded border-0 bg-transparent cursor-pointer"
              />
              <span className="font-mono text-[11px] text-slate-300">
                {rgbToHex(col).toUpperCase()}
              </span>
              {paletteColors.length > 2 && (
                <button
                  type="button"
                  onClick={() => onColorsChange((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label={t('Удалить цвет', 'Remove stop')}
                  className="p-0.5 text-slate-500 hover:text-rose-300"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {paletteError && <p className="text-xs text-rose-300">{paletteError}</p>}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-xl text-xs sm:text-sm text-slate-300 hover:bg-white/[0.06]"
        >
          {t('Отмена', 'Cancel')}
        </button>
        <button
          type="button"
          onClick={onSave}
          className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-slate-100 text-[#0B0D12] hover:bg-white"
        >
          {editingPaletteId ? t('Сохранить изменения', 'Save changes') : t('Сохранить палитру', 'Save palette')}
        </button>
      </div>
    </div>
  );
}
