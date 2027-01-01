import { useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bookmark,
  ChevronDown,
  ChevronUp,
  Download,
  Pencil,
  Plus,
  QrCode,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  EffectBookmark,
  IdealMultMode,
  LedStrip,
  RainbowDirection,
} from '../../types';
import { IDEAL_MULT_EFFECTS, MAGIC_CLASSIC_EFFECTS } from '../../protocols/encoders';
import { formatHexByte } from '../../utils/storage';
import { IDEAL_MULT_LABELS, MAGIC_CLASSIC_LABELS, useLanguage } from '../../i18n';

interface RainbowWavePanelProps {
  selectedStrips: LedStrip[];
  activeRainbowDirection: RainbowDirection;
  activeRainbowMultCode: number;
  activeIdealMultMode: IdealMultMode;
  activeMagicSubtype: 3 | 6;
  activeMagicEffectCode: number;
  hasSelectedIdealT2: boolean;
  hasSelectedMagic: boolean;
  hasRainbowDirectionSupport: boolean;
  effectBookmarks: EffectBookmark[];
  onRainbowDirectionChange: (direction: RainbowDirection) => void;
  onRainbowMultCodeChange: (code: number) => void;
  onRainbowFormatChange: (mode: IdealMultMode) => void;
  onMagicSubtypeChange: (subType: 3 | 6) => void;
  onMagicEffectCodeChange: (code: number) => void;
  onSaveBookmark: (name: string) => void;
  onRenameBookmark: (id: string, name: string) => void;
  onApplyBookmark: (bookmark: EffectBookmark) => void;
  onDeleteBookmark: (id: string) => void;
  onOpenQrSync: () => void;
  onExportPresets: () => void;
  onImportPresets: (file: File) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
}

export function RainbowWavePanel({
  selectedStrips,
  activeRainbowDirection,
  activeRainbowMultCode,
  activeIdealMultMode,
  activeMagicSubtype,
  activeMagicEffectCode,
  hasSelectedIdealT2,
  hasSelectedMagic,
  hasRainbowDirectionSupport,
  effectBookmarks,
  onRainbowDirectionChange,
  onRainbowMultCodeChange,
  onRainbowFormatChange,
  onMagicSubtypeChange,
  onMagicEffectCodeChange,
  onSaveBookmark,
  onRenameBookmark,
  onApplyBookmark,
  onDeleteBookmark,
  onOpenQrSync,
  onExportPresets,
  onImportPresets,
  onExportBackup,
  onImportBackup,
}: RainbowWavePanelProps) {
  const { lang, t } = useLanguage();
  const presetFileInputRef = useRef<HTMLInputElement | null>(null);
  const presetsOnlyFileInputRef = useRef<HTMLInputElement | null>(null);
  const [showFirmwareTuning, setShowFirmwareTuning] = useState(false);
  const [showBookmarkCreator, setShowBookmarkCreator] = useState(false);
  const [bookmarkName, setBookmarkName] = useState('');
  const [bookmarkQuery, setBookmarkQuery] = useState('');
  const [editingBookmarkId, setEditingBookmarkId] = useState<string | null>(null);
  const [editingBookmarkName, setEditingBookmarkName] = useState('');

  const disabled = selectedStrips.length === 0;
  const activeBleProtocols = new Set(
    selectedStrips.filter((s) => s.connectionType !== 'wifi').map((s) => s.protocol),
  );
  const protocolBookmarks =
    activeBleProtocols.size === 0
      ? []
      : effectBookmarks.filter(
          (b) =>
            activeBleProtocols.has(b.protocol) ||
            ((b.protocol === 'magic' || b.protocol === 'lotus') &&
              (activeBleProtocols.has('magic') || activeBleProtocols.has('lotus'))),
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
    <div className="sh-inset mt-2 rounded-2xl p-4 space-y-4">
      <div className="space-y-1">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
          <ArrowLeftRight className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
          <span>{t('Пресет «Волна радуги»', 'Rainbow Wave preset')}</span>
        </div>
        <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
          {t(
            'Сплошной поток цветов без пробелов с выбором направления. Команда записывается в контроллер — после закрытия приложения ничего не сбивается.',
            'Seamless color stream with direction control. Stored directly in the controller so nothing resets when you close the app.',
          )}
        </p>
      </div>

      {hasRainbowDirectionSupport && (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onRainbowDirectionChange('rtl')}
            className={`px-3 py-2 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap disabled:opacity-40 ${
              activeRainbowDirection === 'rtl'
                ? 'bg-slate-900 border-slate-900 text-white dark:bg-slate-100 dark:border-slate-100 dark:text-[#0B0D12]'
                : 'bg-white border-slate-900/10 text-slate-700 hover:border-slate-900/25 hover:text-slate-900 dark:bg-[#12151D] dark:border-white/[0.08] dark:text-slate-300 dark:hover:border-white/[0.2] dark:hover:text-white'
            }`}
          >
            {t('← Справа налево', '← Right to left')}
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onRainbowDirectionChange('ltr')}
            className={`px-3 py-2 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap disabled:opacity-40 ${
              activeRainbowDirection === 'ltr'
                ? 'bg-slate-900 border-slate-900 text-white dark:bg-slate-100 dark:border-slate-100 dark:text-[#0B0D12]'
                : 'bg-white border-slate-900/10 text-slate-700 hover:border-slate-900/25 hover:text-slate-900 dark:bg-[#12151D] dark:border-white/[0.08] dark:text-slate-300 dark:hover:border-white/[0.2] dark:hover:text-white'
            }`}
          >
            {t('Слева направо →', 'Left to right →')}
          </button>
        </div>
      )}

      {hasSelectedMagic && (
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            disabled={disabled}
            onClick={() => handleStepMagicCode(-1)}
            className="px-3 py-1.5 rounded-xl text-xs font-medium border border-slate-900/12 bg-white text-slate-800 hover:border-slate-900/25 dark:border-white/[0.1] dark:bg-[#12151D] dark:text-slate-200 dark:hover:border-white/[0.25] disabled:opacity-40 whitespace-nowrap"
          >
            {t('← Пред.', '← Prev')}
          </button>
          <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300 tabular-nums text-center truncate">
            0x0{activeMagicSubtype} · {formatHexByte(activeMagicEffectCode)}
          </span>
          <button
            type="button"
            disabled={disabled}
            onClick={() => handleStepMagicCode(1)}
            className="px-3 py-1.5 rounded-xl text-xs font-medium border border-slate-900/12 bg-white text-slate-800 hover:border-slate-900/25 dark:border-white/[0.1] dark:bg-[#12151D] dark:text-slate-200 dark:hover:border-white/[0.25] disabled:opacity-40 whitespace-nowrap"
          >
            {t('След. →', 'Next →')}
          </button>
        </div>
      )}

      <div className="space-y-2 pt-2 border-t border-slate-900/[0.08] dark:border-white/[0.06]">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
            <Bookmark className="w-3 h-3" />
            <span>{t('Закладки кодов', 'Code bookmarks')}</span>
          </span>
          <button
            type="button"
            disabled={disabled}
            onClick={() => setShowBookmarkCreator((v) => !v)}
            className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white disabled:opacity-40 transition-colors"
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
              className="flex-1 min-w-0 rounded-xl border border-slate-900/12 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-amber-500/50 dark:border-white/[0.12] dark:bg-[#12151D] dark:text-slate-100 dark:placeholder:text-slate-600 dark:focus:border-white/30 focus:outline-none"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-[#0B0D12] dark:hover:bg-white transition-colors shrink-0"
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
              className="w-full rounded-xl border border-slate-900/10 bg-white pl-8 pr-3 py-1.5 text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-amber-500/50 dark:border-white/[0.08] dark:bg-[#12151D] dark:text-slate-200 dark:placeholder:text-slate-600 dark:focus:border-white/25 focus:outline-none"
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
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-900/20 bg-white dark:border-white/[0.2] dark:bg-[#12151D] p-1"
                  >
                    <input
                      type="text"
                      required
                      value={editingBookmarkName}
                      onChange={(e) => setEditingBookmarkName(e.target.value)}
                      className="w-32 bg-slate-100 dark:bg-[#0B0D12] rounded-lg px-2 py-0.5 text-[11px] text-slate-900 dark:text-slate-100 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-slate-900 text-white dark:bg-slate-100 dark:text-[#0B0D12]"
                    >
                      OK
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingBookmarkId(null)}
                      className="p-0.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </form>
                );
              }

              return (
                <div
                  key={bm.id}
                  className="inline-flex items-center rounded-xl border border-slate-900/10 bg-white dark:border-white/[0.1] dark:bg-[#12151D] overflow-hidden"
                >
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onApplyBookmark(bm)}
                    className="px-2.5 py-1.5 text-[11px] font-medium text-slate-800 hover:bg-slate-900/[0.05] dark:text-slate-200 dark:hover:bg-white/[0.06] transition-colors flex items-center gap-1.5 disabled:opacity-40"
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
                    className="px-1.5 py-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-900/[0.05] dark:hover:text-slate-100 dark:hover:bg-white/[0.06] transition-colors border-l border-slate-900/[0.08] dark:border-white/[0.06]"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteBookmark(bm.id)}
                    aria-label={t(`Удалить закладку ${bm.name}`, `Delete bookmark ${bm.name}`)}
                    className="px-1.5 py-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-500/10 dark:hover:text-rose-400 transition-colors border-l border-slate-900/[0.08] dark:border-white/[0.06]"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {(hasSelectedMagic || hasSelectedIdealT2) && (
        <div className="rounded-xl border border-slate-900/10 bg-white/80 dark:border-white/[0.08] dark:bg-[#12151D] overflow-hidden">
          <button
            type="button"
            aria-expanded={showFirmwareTuning}
            onClick={() => setShowFirmwareTuning((v) => !v)}
            className="w-full px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-900/[0.04] dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/[0.03] transition-colors"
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
            <div className="px-3 pb-3 pt-2 space-y-3 border-t border-slate-900/[0.08] dark:border-white/[0.06]">
              {hasSelectedMagic && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
                      <span>Magic Lantern / MELK (Lotus)</span>
                      <span className="font-mono text-slate-800 dark:text-slate-200">
                        {t(
                          `тип 0x0${activeMagicSubtype} · код ${formatHexByte(activeMagicEffectCode)}`,
                          `type 0x0${activeMagicSubtype} · code ${formatHexByte(activeMagicEffectCode)}`,
                        )}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onMagicSubtypeChange(3)}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium border transition-colors disabled:opacity-40 ${
                          activeMagicSubtype === 3
                            ? 'bg-slate-900 border-slate-900 text-white dark:bg-slate-100 dark:border-slate-100 dark:text-[#0B0D12]'
                            : 'bg-slate-100 border-slate-900/10 text-slate-700 hover:border-slate-900/25 dark:bg-[#0B0D12] dark:border-white/[0.08] dark:text-slate-300 dark:hover:border-white/[0.2]'
                        }`}
                      >
                        {t('0x03 · 7 цв. градиент', '0x03 · 7-color gradient')}
                      </button>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onMagicSubtypeChange(6)}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium border transition-colors disabled:opacity-40 ${
                          activeMagicSubtype === 6
                            ? 'bg-sky-500/15 border-sky-500/50 text-sky-800 dark:bg-sky-500/25 dark:border-sky-400/60 dark:text-sky-100'
                            : 'bg-slate-100 border-slate-900/10 text-slate-700 hover:border-slate-900/25 dark:bg-[#0B0D12] dark:border-white/[0.08] dark:text-slate-300 dark:hover:border-white/[0.2]'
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
                            disabled={disabled}
                            onClick={() => onMagicEffectCodeChange(eff.code)}
                            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium border text-left transition-colors tabular-nums disabled:opacity-40 ${
                              activeMagicEffectCode === eff.code
                                ? 'bg-sky-500/15 border-sky-500/50 text-sky-800 dark:bg-sky-500/25 dark:border-sky-400/60 dark:text-sky-100'
                                : 'bg-slate-100 border-slate-900/10 text-slate-700 hover:border-slate-900/25 hover:text-slate-900 dark:bg-[#0B0D12] dark:border-white/[0.08] dark:text-slate-300 dark:hover:border-white/[0.2] dark:hover:text-white'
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
                        disabled={disabled}
                        onClick={() =>
                          onMagicEffectCodeChange(
                            Math.max(activeMagicSubtype === 6 ? 0 : 0x80, activeMagicEffectCode - 1),
                          )
                        }
                        className="px-3 py-1.5 rounded-xl text-xs font-medium border border-slate-900/12 bg-slate-100 text-slate-800 hover:border-slate-900/25 dark:border-white/[0.12] dark:bg-[#0B0D12] dark:text-slate-200 dark:hover:border-white/[0.25] disabled:opacity-40"
                      >
                        {t('− Код', '− Code')}
                      </button>
                      <span className="font-mono text-xs text-slate-900 dark:text-slate-100 tabular-nums">
                        {formatHexByte(activeMagicEffectCode)} ({activeMagicEffectCode})
                      </span>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() =>
                          onMagicEffectCodeChange(
                            Math.min(activeMagicSubtype === 6 ? 0xd4 : 0xff, activeMagicEffectCode + 1),
                          )
                        }
                        className="px-3 py-1.5 rounded-xl text-xs font-medium border border-slate-900/12 bg-slate-100 text-slate-800 hover:border-slate-900/25 dark:border-white/[0.12] dark:bg-[#0B0D12] dark:text-slate-200 dark:hover:border-white/[0.25] disabled:opacity-40"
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
                      disabled={disabled}
                      onChange={(e) => onMagicEffectCodeChange(Number(e.target.value))}
                      className="studio-slider w-full"
                    />
                    <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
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
                <div className="space-y-3 pt-2 border-t border-slate-900/[0.08] dark:border-white/[0.06] first:pt-0 first:border-t-0">
                  <div className="space-y-1.5">
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">
                      {t('Формат команды (ideal LED+ T2)', 'Command format (ideal LED+ T2)')}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onRainbowFormatChange('short')}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium border transition-colors disabled:opacity-40 ${
                          activeIdealMultMode === 'short'
                            ? 'bg-slate-900 border-slate-900 text-white dark:bg-slate-100 dark:border-slate-100 dark:text-[#0B0D12]'
                            : 'bg-slate-100 border-slate-900/10 text-slate-700 hover:border-slate-900/25 dark:bg-[#0B0D12] dark:border-white/[0.08] dark:text-slate-300 dark:hover:border-white/[0.2]'
                        }`}
                      >
                        {t('07 MULT (стандарт)', '07 MULT (standard)')}
                      </button>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onRainbowFormatChange('palette')}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium border transition-colors disabled:opacity-40 ${
                          activeIdealMultMode === 'palette'
                            ? 'bg-sky-500/15 border-sky-500/50 text-sky-800 dark:bg-sky-500/25 dark:border-sky-400/60 dark:text-sky-100'
                            : 'bg-slate-100 border-slate-900/10 text-slate-700 hover:border-slate-900/25 dark:bg-[#0B0D12] dark:border-white/[0.08] dark:text-slate-300 dark:hover:border-white/[0.2]'
                        }`}
                      >
                        {t('10 MULT + палитра', '10 MULT + palette')}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
                      <span>{t('Режим ленты (для кругового перехода — #9)', 'Strip mode (#9 for circular gradient)')}</span>
                      <span className="font-mono text-slate-800 dark:text-slate-200">MULT #{activeRainbowMultCode}</span>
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
                            disabled={disabled}
                            onClick={() => onRainbowMultCodeChange(eff.code)}
                            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium border text-left transition-colors tabular-nums disabled:opacity-40 ${
                              activeRainbowMultCode === eff.code
                                ? 'bg-sky-500/15 border-sky-500/50 text-sky-800 dark:bg-sky-500/25 dark:border-sky-400/60 dark:text-sky-100'
                                : 'bg-slate-100 border-slate-900/10 text-slate-700 hover:border-slate-900/25 hover:text-slate-900 dark:bg-[#0B0D12] dark:border-white/[0.08] dark:text-slate-300 dark:hover:border-white/[0.2] dark:hover:text-white'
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

      <div className="pt-2 border-t border-slate-900/[0.08] dark:border-white/[0.06] flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onOpenQrSync}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-sky-500/12 text-sky-700 border border-sky-500/25 hover:bg-sky-500/20 dark:bg-sky-500/15 dark:text-sky-100 dark:border-sky-400/25 dark:hover:bg-sky-500/25 transition-colors whitespace-nowrap"
        >
          <QrCode className="w-3.5 h-3.5" />
          <span>{t('QR-перенос', 'QR transfer')}</span>
        </button>
        <button
          type="button"
          onClick={onExportPresets}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-900/[0.07] text-slate-900 hover:bg-slate-900/[0.12] dark:bg-white/[0.08] dark:text-slate-100 dark:hover:bg-white/[0.14] transition-colors whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{t('Пресеты JSON', 'Export presets')}</span>
        </button>
        <button
          type="button"
          onClick={() => presetsOnlyFileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border border-slate-900/12 text-slate-700 hover:text-slate-900 hover:border-slate-900/25 dark:border-white/[0.12] dark:text-slate-300 dark:hover:text-white dark:hover:border-white/[0.25] transition-colors whitespace-nowrap"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>{t('Импорт пресетов', 'Import presets')}</span>
        </button>
        <button
          type="button"
          onClick={onExportBackup}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-900/[0.05] text-slate-700 hover:bg-slate-900/[0.1] dark:bg-white/[0.06] dark:text-slate-300 dark:hover:bg-white/[0.12] transition-colors whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{t('Весь бэкап', 'Full backup')}</span>
        </button>
        <button
          type="button"
          onClick={() => presetFileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border border-slate-900/10 text-slate-600 hover:text-slate-900 hover:border-slate-900/25 dark:border-white/[0.1] dark:text-slate-400 dark:hover:text-white dark:hover:border-white/[0.25] transition-colors whitespace-nowrap"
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
  );
}
