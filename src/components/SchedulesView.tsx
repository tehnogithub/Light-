import { useMemo, useState } from 'react';
import { Clock } from 'lucide-react';
import type { LedScene, LedStrip, RGB, ScheduleItem, SleepTimerState, SunriseState } from '../types';
import { getStripCapabilities } from '../drivers/registry';
import { localizeDefaultText, useLanguage } from '../i18n';
import { ScheduleTimerBlock } from './schedules/ScheduleTimerBlock';
import { CountdownTools } from './schedules/CountdownTools';

interface SchedulesViewProps {
  strips: LedStrip[];
  scenes: LedScene[];
  schedules: ScheduleItem[];
  sleepTimer: SleepTimerState | null;
  remainingSeconds: number;
  sunrise: SunriseState | null;
  sunriseRemainingSeconds: number;
  currentColor: RGB;
  onUpsertSchedule: (item: ScheduleItem) => void;
  onSyncAllClocks: () => Promise<void>;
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

export function SchedulesView({
  strips,
  scenes,
  schedules,
  sleepTimer,
  remainingSeconds,
  sunrise,
  sunriseRemainingSeconds,
  onUpsertSchedule,
  onSyncAllClocks,
  onStartSleepTimer,
  onCancelSleepTimer,
  onStartSunrise,
  onCancelSunrise,
}: SchedulesViewProps) {
  const { lang, t } = useLanguage();
  const [selectedTarget, setSelectedTarget] = useState<string>('all');

  const scopeKey = selectedTarget === 'all' ? 'all' : selectedTarget;
  const onSlotId = `slot-on-${scopeKey}`;
  const offSlotId = `slot-off-${scopeKey}`;
  const targetIds = selectedTarget === 'all' ? [] : [selectedTarget];

  const targetStrips = useMemo(
    () => (selectedTarget === 'all' ? strips : strips.filter((s) => s.id === selectedTarget)),
    [strips, selectedTarget],
  );
  const hwSupported = targetStrips.some((s) => getStripCapabilities(s).hardwareSchedule);
  const hwAllSupported =
    targetStrips.length > 0 && targetStrips.every((s) => getStripCapabilities(s).hardwareSchedule);
  const hwClockSupported = targetStrips.some((s) => getStripCapabilities(s).hardwareClock);

  const fallbackBrightness = targetStrips[0]?.brightness ?? 50;

  const onSchedule: ScheduleItem = useMemo(() => {
    const found = schedules.find((s) => s.id === onSlotId);
    if (found) return found;
    return {
      id: onSlotId,
      name: t('Включение света', 'Turn on lights'),
      time: '19:00',
      days: [1, 2, 3, 4, 5, 6, 0],
      action: 'on',
      targetIds: selectedTarget === 'all' ? [] : [selectedTarget],
      enabled: false,
    };
  }, [schedules, onSlotId, selectedTarget, t]);

  const offSchedule: ScheduleItem = useMemo(() => {
    const found = schedules.find((s) => s.id === offSlotId);
    if (found) return found;
    return {
      id: offSlotId,
      name: t('Выключение света', 'Turn off lights'),
      time: '23:30',
      days: [1, 2, 3, 4, 5, 6, 0],
      action: 'off',
      targetIds: selectedTarget === 'all' ? [] : [selectedTarget],
      enabled: false,
    };
  }, [schedules, offSlotId, selectedTarget, t]);

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t('Расписание', 'Schedules')}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {targetStrips.length === 0
              ? t(
                  'Добавьте ленту, чтобы настроить включение и выключение по времени.',
                  'Add a strip to configure daily on/off schedules.',
                )
              : hwAllSupported
                ? t(
                    'Настройки пишутся в память контроллера (Lotus / Magic) — сработают даже без телефона.',
                    'Saved in controller memory (Lotus / Magic) — runs even without your phone.',
                  )
                : hwSupported
                  ? t(
                      'Lotus / Magic хранят расписание в памяти контроллера. Остальные ленты сработают, только пока открыт СветоПульт.',
                      'Lotus / Magic store schedules in hardware memory. Other strips run only while SvetoPult is open.',
                    )
                  : t(
                      'Этот контроллер не поддерживает встроенные часы — расписание сработает, пока открыт СветоПульт.',
                      'This controller lacks a built-in clock — schedules run only while SvetoPult is open.',
                    )}
          </p>
        </div>

        <button
          type="button"
          disabled={!hwClockSupported}
          onClick={() => void onSyncAllClocks()}
          title={
            hwClockSupported
              ? t('Синхронизировать встроенные часы Lotus / Magic', 'Sync built-in RTC on Lotus / Magic')
              : t('Выбранные ленты не имеют встроенных часов', 'Selected strips do not have a built-in clock')
          }
          className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-xl text-xs font-medium sh-card text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
        >
          <Clock className="w-3.5 h-3.5" />
          <span>{t('Синхронизировать часы', 'Sync clock')}</span>
        </button>
      </div>

      {strips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedTarget('all')}
            className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70 ${
              selectedTarget === 'all'
                ? 'bg-[var(--text-primary)] border-[var(--text-primary)] text-[var(--bg-canvas)]'
                : 'sh-card text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t(`Все ленты (${strips.length})`, `All strips (${strips.length})`)}
          </button>
          {strips.map((strip) => (
            <button
              key={strip.id}
              type="button"
              onClick={() => setSelectedTarget(strip.id)}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70 ${
                selectedTarget === strip.id
                  ? 'bg-[var(--text-primary)] border-[var(--text-primary)] text-[var(--bg-canvas)]'
                  : 'sh-card text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {localizeDefaultText(strip.name, lang)}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-5">
        <ScheduleTimerBlock
          title={t('Включение света', 'Turn on lights')}
          timeLabel={t('Время включения', 'On time')}
          item={onSchedule}
          scenes={scenes}
          showHex={hwSupported}
          fallbackBrightness={fallbackBrightness}
          onChange={onUpsertSchedule}
        />

        <ScheduleTimerBlock
          title={t('Выключение света', 'Turn off lights')}
          timeLabel={t('Время выключения', 'Off time')}
          item={offSchedule}
          scenes={scenes}
          showHex={hwSupported}
          onChange={onUpsertSchedule}
        />
      </div>

      <CountdownTools
        hasStrips={strips.length > 0}
        targetIds={targetIds}
        sleepTimer={sleepTimer}
        remainingSeconds={remainingSeconds}
        sunrise={sunrise}
        sunriseRemainingSeconds={sunriseRemainingSeconds}
        onStartSleepTimer={onStartSleepTimer}
        onCancelSleepTimer={onCancelSleepTimer}
        onStartSunrise={onStartSunrise}
        onCancelSunrise={onCancelSunrise}
      />
    </div>
  );
}
