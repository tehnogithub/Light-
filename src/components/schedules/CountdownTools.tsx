import { useState } from 'react';
import { Moon, Sunrise, Sunset } from 'lucide-react';
import type { SleepTimerState, SunriseState } from '../../types';
import { useLanguage } from '../../i18n';

function formatCountdown(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

interface CountdownToolsProps {
  hasStrips: boolean;
  targetIds: string[];
  sleepTimer: SleepTimerState | null;
  remainingSeconds: number;
  sunrise: SunriseState | null;
  sunriseRemainingSeconds: number;
  onStartSleepTimer: (
    minutes: number,
    fadeOut: boolean,
    targetIds: string[],
    fadeDurationSeconds?: number,
    isSunset?: boolean,
  ) => void;
  onCancelSleepTimer: () => void;
  onStartSunrise: (
    minutes: number,
    targetBrightness: number,
    useWarmPreset: boolean,
    targetIds: string[],
  ) => void;
  onCancelSunrise: () => void;
}

export function CountdownTools({
  hasStrips,
  targetIds,
  sleepTimer,
  remainingSeconds,
  sunrise,
  sunriseRemainingSeconds,
  onStartSleepTimer,
  onCancelSleepTimer,
  onStartSunrise,
  onCancelSunrise,
}: CountdownToolsProps) {
  const { t } = useLanguage();
  const [customMinutes, setCustomMinutes] = useState(20);
  const [fadeOut, setFadeOut] = useState(true);
  const [sunriseCustomMinutes, setSunriseCustomMinutes] = useState(15);
  const [sunriseTargetBrightness, setSunriseTargetBrightness] = useState(85);
  const [sunriseWarmPreset, setSunriseWarmPreset] = useState(true);

  const timerPresets = [
    { minutes: 15, label: t('15 мин', '15m') },
    { minutes: 30, label: t('30 мин', '30m') },
    { minutes: 45, label: t('45 мин', '45m') },
    { minutes: 60, label: t('1 час', '1h') },
    { minutes: 120, label: t('2 часа', '2h') },
  ];

  const sunrisePresets = [
    { minutes: 10, label: t('10 мин', '10m') },
    { minutes: 15, label: t('15 мин', '15m') },
    { minutes: 20, label: t('20 мин', '20m') },
    { minutes: 30, label: t('30 мин', '30m') },
  ];

  const sunriseProgress = sunrise?.active
    ? Math.min(1, Math.max(0, 1 - sunriseRemainingSeconds / Math.max(1, sunrise.totalSeconds)))
    : 0;

  return (
    <>
      <section className="rounded-3xl sh-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Moon className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <span>{t('Таймер сна (обратный отсчёт)', 'Sleep timer (countdown)')}</span>
          </div>
          {!sleepTimer?.active && (
            <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 select-none">
              <input
                type="checkbox"
                checked={fadeOut}
                onChange={(e) => setFadeOut(e.target.checked)}
                className="rounded border-slate-300 dark:border-white/25 accent-amber-500 w-3.5 h-3.5"
              />
              <span>{t('Плавное затухание', 'Smooth fade-out')}</span>
            </label>
          )}
        </div>

        {sleepTimer?.active ? (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl sh-inset px-5 py-4">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {sleepTimer.fadeOut
                  ? t('Плавное выключение через', 'Fading off in')
                  : t('Выключение через', 'Turning off in')}
              </div>
              <div className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                {formatCountdown(remainingSeconds)}
              </div>
            </div>
            <button
              type="button"
              onClick={onCancelSleepTimer}
              className="px-4 py-2 rounded-xl text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 transition-colors"
            >
              {t('Отменить', 'Cancel')}
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {timerPresets.map((preset) => (
              <button
                key={preset.minutes}
                type="button"
                disabled={!hasStrips}
                onClick={() => onStartSleepTimer(preset.minutes, fadeOut, targetIds)}
                className="min-h-[40px] px-3.5 py-2 rounded-xl sh-inset text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 transition-colors tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
              >
                {preset.label}
              </button>
            ))}

            <div className="flex items-center gap-1.5 ml-auto">
              <input
                type="number"
                min={1}
                max={720}
                value={customMinutes}
                onChange={(e) => setCustomMinutes(Math.max(1, Math.min(720, Number(e.target.value) || 1)))}
                aria-label={t('Своё время в минутах', 'Custom minutes')}
                className="w-16 min-h-[40px] rounded-xl sh-inset px-2.5 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
              />
              <span className="text-xs text-slate-500">{t('мин', 'min')}</span>
              <button
                type="button"
                disabled={!hasStrips}
                onClick={() => onStartSleepTimer(customMinutes, fadeOut, targetIds)}
                className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 text-white dark:bg-slate-100 dark:text-[var(--bg-canvas)] hover:opacity-90 disabled:opacity-40 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
              >
                {t('Старт', 'Start')}
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-3xl sh-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Sunrise className="w-4 h-4 text-amber-500 dark:text-amber-400" />
            <span>{t('Плавный рассвет', 'Gentle sunrise')}</span>
          </div>
          {!sunrise?.active && (
            <div className="inline-flex rounded-xl sh-inset p-0.5 text-[11px] font-medium">
              <button
                type="button"
                onClick={() => setSunriseWarmPreset(true)}
                className={`px-2.5 py-1 rounded-lg transition-colors ${
                  sunriseWarmPreset
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {t('Тёплый рассвет', 'Warm sunrise')}
              </button>
              <button
                type="button"
                onClick={() => setSunriseWarmPreset(false)}
                className={`px-2.5 py-1 rounded-lg transition-colors ${
                  !sunriseWarmPreset
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {t('Текущий цвет', 'Current color')}
              </button>
            </div>
          )}
        </div>

        {sunrise?.active ? (
          <div className="space-y-3 rounded-2xl sh-inset border-amber-500/25 px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs text-amber-700 dark:text-amber-200/80">
                  {t(
                    `Разгорание до ${sunrise.targetBrightness}% · осталось`,
                    `Rising to ${sunrise.targetBrightness}% · remaining`,
                  )}
                </div>
                <div className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatCountdown(sunriseRemainingSeconds)}
                </div>
              </div>
              <button
                type="button"
                onClick={onCancelSunrise}
                className="px-4 py-2 rounded-xl text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 transition-colors"
              >
                {t('Остановить', 'Stop')}
              </button>
            </div>
            <div className="h-2.5 rounded-full bg-slate-900/[0.08] dark:bg-white/[0.08] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-700"
                style={{
                  width: `${Math.max(2, Math.round(sunriseProgress * 100))}%`,
                  background: 'linear-gradient(90deg, #EA580C 0%, #F59E0B 55%, #FDE68A 100%)',
                }}
              />
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{t('Целевая яркость', 'Target brightness')}</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-200">
                  {sunriseTargetBrightness}%
                </span>
              </div>
              <input
                type="range"
                min={20}
                max={100}
                value={sunriseTargetBrightness}
                onChange={(e) => setSunriseTargetBrightness(Number(e.target.value))}
                className="studio-slider w-full"
                style={{
                  background: `linear-gradient(90deg, #EA580C 0%, #F59E0B ${sunriseTargetBrightness}%, var(--slider-track) ${sunriseTargetBrightness}%)`,
                }}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {sunrisePresets.map((preset) => (
                <button
                  key={preset.minutes}
                  type="button"
                  disabled={!hasStrips}
                  onClick={() =>
                    onStartSunrise(
                      preset.minutes,
                      sunriseTargetBrightness,
                      sunriseWarmPreset,
                      targetIds,
                    )
                  }
                  className="min-h-[40px] px-3.5 py-2 rounded-xl sh-inset text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-amber-500/40 disabled:opacity-40 transition-colors tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
                >
                  {preset.label}
                </button>
              ))}

              <div className="flex items-center gap-1.5 ml-auto">
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={sunriseCustomMinutes}
                  onChange={(e) =>
                    setSunriseCustomMinutes(Math.max(1, Math.min(60, Number(e.target.value) || 1)))
                  }
                  aria-label={t('Длительность рассвета в минутах', 'Sunrise duration in minutes')}
                  className="w-16 min-h-[40px] rounded-xl sh-inset px-2.5 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
                />
                <span className="text-xs text-slate-500">{t('мин', 'min')}</span>
                <button
                  type="button"
                  disabled={!hasStrips}
                  onClick={() =>
                    onStartSunrise(
                      sunriseCustomMinutes,
                      sunriseTargetBrightness,
                      sunriseWarmPreset,
                      targetIds,
                    )
                  }
                  className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
                >
                  {t('Запустить', 'Start')}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-3xl sh-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Sunset className="w-4 h-4 text-sky-500 dark:text-sky-400" />
            <span>{t('Плавный закат (сейчас)', 'Smooth sunset (now)')}</span>
          </div>
          <span className="text-[11px] text-slate-500">
            {t('Убавляет только яркость, цвет не меняется', 'Dims brightness only, keeps your color')}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {[5, 10, 15, 20, 30].map((min) => (
            <button
              key={`sunset-${min}`}
              type="button"
              disabled={!hasStrips || Boolean(sleepTimer?.active)}
              onClick={() => onStartSleepTimer(min, true, targetIds, min * 60, true)}
              className="min-h-[40px] px-3.5 py-2 rounded-xl sh-inset text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-sky-500/40 disabled:opacity-40 transition-colors tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/70"
            >
              {t(`${min} мин`, `${min}m`)}
            </button>
          ))}
        </div>
      </section>
    </>
  );
}
