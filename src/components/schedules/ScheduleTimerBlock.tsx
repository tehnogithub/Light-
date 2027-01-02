import { Cpu, Sunrise, Sunset } from 'lucide-react';
import type { LedScene, ScheduleItem } from '../../types';
import { bytesToHex, encodeHardwareSchedule } from '../../protocols/encoders';
import { PRESET_SCENE_TEXT, WEEKDAY_LABELS, useLanguage } from '../../i18n';

const SMOOTH_DURATIONS = [5, 10, 15, 20, 30];

interface ScheduleTimerBlockProps {
  title: string;
  timeLabel: string;
  item: ScheduleItem;
  scenes: LedScene[];
  showHex: boolean;
  fallbackBrightness?: number;
  onChange: (next: ScheduleItem) => void;
}

export function ScheduleTimerBlock({
  title,
  timeLabel,
  item,
  scenes,
  showHex,
  fallbackBrightness = 50,
  onChange,
}: ScheduleTimerBlockProps) {
  const { lang, t } = useLanguage();
  const mode: 'keep' | 'custom' | 'scene' = item.sceneId
    ? 'scene'
    : item.brightness != null
      ? 'custom'
      : 'keep';

  const toggleDay = (day: number) => {
    const nextDays = item.days.includes(day)
      ? item.days.filter((d) => d !== day)
      : [...item.days, day];
    onChange({ ...item, days: nextDays });
  };

  const isSmoothEnabled = (item.smoothDurationMin ?? 0) > 0;

  const [hhStr, mmStr] = item.time.split(':');
  const pkt =
    showHex && !isSmoothEnabled
      ? encodeHardwareSchedule('lotus', {
          hour: Number(hhStr) || 0,
          minute: Number(mmStr) || 0,
          days: item.days,
          action: item.action,
          enabled: item.enabled,
        })
      : null;

  return (
    <section className="rounded-3xl sh-card overflow-hidden">
      <div className="px-5 sm:px-6 py-4 flex items-center justify-between gap-4 border-b border-slate-900/[0.07] dark:border-white/[0.07]">
        <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">{title}</h2>

        <button
          type="button"
          role="switch"
          aria-checked={item.enabled}
          aria-label={title}
          onClick={() => onChange({ ...item, enabled: !item.enabled })}
          className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
            item.enabled ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-[#2A3040]'
          }`}
        >
          <span
            className={`inline-block h-6 w-6 rounded-full bg-white shadow-md transition-transform duration-200 ${
              item.enabled ? 'translate-x-7' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      <label className="px-5 sm:px-6 py-4 flex items-center justify-between gap-4 border-b border-slate-900/[0.07] dark:border-white/[0.07] hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.02] transition-colors cursor-pointer">
        <div className="space-y-1">
          <div className="text-sm text-slate-500 dark:text-slate-400">{timeLabel}</div>
          <div className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {item.time}
          </div>
        </div>
        <input
          type="time"
          value={item.time}
          onChange={(e) => {
            if (!e.target.value) return;
            onChange({ ...item, time: e.target.value });
          }}
          className="min-h-[42px] rounded-xl sh-inset px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
        />
      </label>

      <div className="px-5 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-center gap-4">
        <span className="text-sm text-slate-500 dark:text-slate-400 shrink-0 w-16">{t('Повтор', 'Repeat')}</span>
        <div className="flex flex-wrap items-center gap-2">
          {WEEKDAY_LABELS.map((w) => {
            const active = item.days.includes(w.day);
            return (
              <button
                key={w.day}
                type="button"
                aria-pressed={active}
                onClick={() => toggleDay(w.day)}
                className={`w-11 h-11 rounded-full text-xs font-semibold transition-all border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-surface)] ${
                  active
                    ? 'bg-amber-500 border-amber-500 text-slate-950 dark:bg-amber-400 dark:border-amber-400 shadow-sm'
                    : 'sh-inset text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {lang === 'en' ? w.en : w.ru}
              </button>
            );
          })}
        </div>
      </div>

      {item.action === 'on' && (
        <div className="px-5 sm:px-6 py-4 border-t border-slate-900/[0.07] dark:border-white/[0.07] space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-sm text-slate-800 dark:text-slate-200">
              <Sunrise className="w-4 h-4 text-amber-500 dark:text-amber-400" />
              <span>{t('Плавный рассвет', 'Smooth sunrise')}</span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={isSmoothEnabled}
              onClick={() =>
                onChange(
                  isSmoothEnabled
                    ? { ...item, smoothDurationMin: undefined }
                    : {
                        ...item,
                        smoothDurationMin: 15,
                        sunriseWarm: item.sunriseWarm ?? false,
                        brightness: item.brightness ?? Math.max(fallbackBrightness, 80),
                        sceneId: undefined,
                      },
                )
              }
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                isSmoothEnabled ? 'bg-amber-400' : 'bg-slate-300 dark:bg-[#2A3040]'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                  isSmoothEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {isSmoothEnabled ? (
            <div className="space-y-3 rounded-2xl sh-inset border-amber-500/25 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">{t('Длительность', 'Duration')}</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {SMOOTH_DURATIONS.map((min) => (
                    <button
                      key={min}
                      type="button"
                      onClick={() => onChange({ ...item, smoothDurationMin: min })}
                      className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-mono tabular-nums border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70 ${
                        item.smoothDurationMin === min
                          ? 'bg-amber-500 border-amber-500 text-slate-950 dark:bg-amber-400 dark:border-amber-400 font-semibold'
                          : 'sh-card text-slate-700 dark:text-slate-300 hover:border-amber-500/40'
                      }`}
                    >
                      {min} {t('мин', 'm')}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>{t('Выход на яркость', 'Target brightness')}</span>
                  <span className="font-mono text-slate-900 dark:text-slate-200 tabular-nums">
                    {item.brightness ?? 85}%
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={item.brightness ?? 85}
                  onChange={(e) => onChange({ ...item, brightness: Number(e.target.value) })}
                  className="studio-slider w-full"
                  style={{
                    background: `linear-gradient(90deg, #EA580C 0%, #F59E0B ${item.brightness ?? 85}%, var(--slider-track) ${item.brightness ?? 85}%)`,
                  }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">{t('Цвет при рассвете', 'Sunrise color')}</span>
                <div className="inline-flex rounded-xl sh-card p-0.5 text-[11px] font-medium">
                  <button
                    type="button"
                    onClick={() => onChange({ ...item, sunriseWarm: false })}
                    className={`px-2.5 py-1 rounded-lg transition-colors ${
                      !item.sunriseWarm
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {t('Мой текущий цвет', 'Current color')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onChange({ ...item, sunriseWarm: true })}
                    className={`px-2.5 py-1 rounded-lg transition-colors ${
                      item.sunriseWarm
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {t('Тёплый рассвет', 'Warm sunrise')}
                  </button>
                </div>
              </div>

              <p className="text-[11px] leading-relaxed text-amber-700 dark:text-amber-200/75">
                {t(
                  'Плавно разгорается с 1% до выбранной яркости (работает, пока открыт СветоПульт).',
                  'Smoothly ramps from 1% to target brightness while SvetoPult is open.',
                )}
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm text-slate-500 dark:text-slate-400">
                  {t('Яркость при включении', 'Brightness on wake')}
                </span>
                <div className="inline-flex rounded-xl sh-inset p-0.5 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => {
                      const { brightness: _b, color: _c, effect: _e, sceneId: _s, ...rest } = item;
                      onChange(rest);
                    }}
                    className={`px-3 py-1.5 rounded-lg transition-colors ${
                      mode === 'keep'
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {t('Текущая', 'Current')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const { sceneId: _s, ...rest } = item;
                      onChange({ ...rest, brightness: item.brightness ?? fallbackBrightness });
                    }}
                    className={`px-3 py-1.5 rounded-lg transition-colors ${
                      mode === 'custom'
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {t('Своя', 'Custom')}
                  </button>
                </div>
              </div>

              {mode === 'custom' && item.brightness != null && (
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={1}
                    max={100}
                    value={item.brightness}
                    onChange={(e) => onChange({ ...item, brightness: Number(e.target.value) })}
                    aria-label={t('Яркость при включении', 'Brightness on wake')}
                    className="flex-1 studio-slider"
                    style={{
                      background: `linear-gradient(90deg, #F59E0B ${item.brightness}%, var(--slider-track) ${item.brightness}%)`,
                    }}
                  />
                  <span className="w-11 text-right font-mono text-xs text-slate-800 dark:text-slate-200 tabular-nums">
                    {item.brightness}%
                  </span>
                </div>
              )}

              {mode === 'scene' && item.sceneId && (
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    {t('Ранее привязанная сцена:', 'Previously linked scene:')}{' '}
                    {(() => {
                      const sc = scenes.find((x) => x.id === item.sceneId);
                      const loc = sc?.isPreset ? PRESET_SCENE_TEXT[sc.id] : undefined;
                      return loc ? (lang === 'en' ? loc.nameEn : loc.nameRu) : (sc?.name ?? item.sceneId);
                    })()}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const { sceneId: _s, ...rest } = item;
                      onChange(rest);
                    }}
                    className="text-slate-800 dark:text-slate-200 hover:underline"
                  >
                    {t('Сбросить', 'Clear')}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {item.action === 'off' && (
        <div className="px-5 sm:px-6 py-4 border-t border-slate-900/[0.07] dark:border-white/[0.07] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-sm text-slate-800 dark:text-slate-200">
              <Sunset className="w-4 h-4 text-sky-500 dark:text-sky-400" />
              <span>{t('Плавный закат', 'Smooth sunset')}</span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={isSmoothEnabled}
              onClick={() =>
                onChange(
                  isSmoothEnabled
                    ? { ...item, smoothDurationMin: undefined }
                    : { ...item, smoothDurationMin: 15 },
                )
              }
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                isSmoothEnabled ? 'bg-sky-500 dark:bg-sky-400' : 'bg-slate-300 dark:bg-[#2A3040]'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                  isSmoothEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {isSmoothEnabled && (
            <div className="space-y-2.5 rounded-2xl sh-inset border-sky-500/25 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">{t('Затухание за', 'Fade over')}</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {SMOOTH_DURATIONS.map((min) => (
                    <button
                      key={min}
                      type="button"
                      onClick={() => onChange({ ...item, smoothDurationMin: min })}
                      className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-mono tabular-nums border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/70 ${
                        item.smoothDurationMin === min
                          ? 'bg-sky-500 border-sky-500 text-white dark:bg-sky-400 dark:border-sky-400 dark:text-slate-950 font-semibold'
                          : 'sh-card text-slate-700 dark:text-slate-300 hover:border-sky-500/40'
                      }`}
                    >
                      {min} {t('мин', 'm')}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-[11px] leading-relaxed text-sky-700 dark:text-sky-200/80">
                {t(
                  'Плавно убавляет яркость до 1% и выключает ленту, не меняя ваш выбранный цвет или режим (работает, пока открыт СветоПульт).',
                  'Smoothly fades brightness down to 1% and turns off without changing your color or mode (runs while SvetoPult is open).',
                )}
              </p>
            </div>
          )}
        </div>
      )}

      {pkt && (
        <div className="px-5 sm:px-6 py-3 bg-[var(--bg-surface-inset)] border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 text-slate-500">
            <Cpu className="w-3.5 h-3.5" />
            <span>{t('Команда памяти ленты (0x82):', 'Controller memory packet (0x82):')}</span>
          </span>
          <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">{bytesToHex(pkt.bytes)}</span>
        </div>
      )}
    </section>
  );
}
