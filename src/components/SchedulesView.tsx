import { useMemo, useState } from 'react';
import { Clock, Cpu, Moon, Sunrise, Sunset } from 'lucide-react';
import type { LedScene, LedStrip, RGB, ScheduleItem, SleepTimerState, SunriseState } from '../types';
import { bytesToHex, encodeHardwareSchedule } from '../protocols/encoders';
import { getStripCapabilities } from '../drivers/registry';
import { PRESET_SCENE_TEXT, WEEKDAY_LABELS, localizeDefaultText, useLanguage } from '../i18n';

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

function formatCountdown(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

interface TimerBlockProps {
  title: string;
  timeLabel: string;
  item: ScheduleItem;
  scenes: LedScene[];
  showHex: boolean;
  fallbackBrightness?: number;
  onChange: (next: ScheduleItem) => void;
}

function TimerBlock({
  title,
  timeLabel,
  item,
  scenes,
  showHex,
  fallbackBrightness = 50,
  onChange,
}: TimerBlockProps) {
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

  const SMOOTH_DURATIONS = [5, 10, 15, 20, 30];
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
    <section className="rounded-2xl border border-white/[0.08] bg-[#12151D] overflow-hidden">
      <div className="px-5 sm:px-6 py-4 flex items-center justify-between gap-4 border-b border-white/[0.07]">
        <h2 className="text-base sm:text-lg font-medium text-slate-100">{title}</h2>

        <button
          type="button"
          role="switch"
          aria-checked={item.enabled}
          aria-label={title}
          onClick={() => onChange({ ...item, enabled: !item.enabled })}
          className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 ${
            item.enabled ? 'bg-emerald-500' : 'bg-[#2A3040]'
          }`}
        >
          <span
            className={`inline-block h-6 w-6 rounded-full bg-white shadow-md transition-transform duration-200 ${
              item.enabled ? 'translate-x-7' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      <label className="px-5 sm:px-6 py-4 flex items-center justify-between gap-4 border-b border-white/[0.07] hover:bg-white/[0.02] transition-colors cursor-pointer">
        <div className="space-y-1">
          <div className="text-sm text-slate-300">{timeLabel}</div>
          <div className="font-mono text-2xl sm:text-3xl font-medium tabular-nums text-slate-100">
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
          className="rounded-xl border border-white/[0.12] bg-[#0B0D12] px-3 py-2 font-mono text-sm text-slate-100 tabular-nums focus:border-white/35 focus:outline-none"
        />
      </label>

      <div className="px-5 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-center gap-4">
        <span className="text-sm text-slate-400 shrink-0 w-16">{t('Повтор', 'Repeat')}</span>
        <div className="flex flex-wrap items-center gap-2.5">
          {WEEKDAY_LABELS.map((w) => {
            const active = item.days.includes(w.day);
            return (
              <button
                key={w.day}
                type="button"
                aria-pressed={active}
                onClick={() => toggleDay(w.day)}
                className={`w-10 h-10 rounded-full text-xs font-semibold transition-all border ${
                  active
                    ? 'bg-slate-100 border-slate-100 text-[#0B0D12]'
                    : 'bg-[#0B0D12] border-white/[0.14] text-slate-400 hover:text-slate-100 hover:border-white/[0.3]'
                }`}
              >
                {lang === 'en' ? w.en : w.ru}
              </button>
            );
          })}
        </div>
      </div>

      {item.action === 'on' && (
        <div className="px-5 sm:px-6 py-4 border-t border-white/[0.07] space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-sm text-slate-300">
              <Sunrise className="w-4 h-4 text-amber-400" />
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
                isSmoothEnabled ? 'bg-amber-400' : 'bg-[#2A3040]'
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
            <div className="space-y-3 rounded-xl bg-[#0B0D12] border border-amber-400/20 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-400">{t('Длительность', 'Duration')}</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {SMOOTH_DURATIONS.map((min) => (
                    <button
                      key={min}
                      type="button"
                      onClick={() => onChange({ ...item, smoothDurationMin: min })}
                      className={`px-2.5 py-1 rounded-md text-xs font-mono tabular-nums border transition-colors ${
                        item.smoothDurationMin === min
                          ? 'bg-amber-400 border-amber-400 text-[#0B0D12] font-semibold'
                          : 'bg-[#12151D] border-white/[0.1] text-slate-300 hover:border-amber-400/40'
                      }`}
                    >
                      {min} {t('мин', 'm')}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>{t('Выход на яркость', 'Target brightness')}</span>
                  <span className="font-mono text-slate-200 tabular-nums">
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
                    background: `linear-gradient(90deg, #EA580C 0%, #F59E0B ${item.brightness ?? 85}%, #1E2430 ${item.brightness ?? 85}%)`,
                  }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-400">{t('Цвет при рассвете', 'Sunrise color')}</span>
                <div className="inline-flex rounded-lg border border-white/[0.1] bg-[#12151D] p-0.5 text-[11px] font-medium">
                  <button
                    type="button"
                    onClick={() => onChange({ ...item, sunriseWarm: false })}
                    className={`px-2.5 py-1 rounded-md transition-colors ${
                      !item.sunriseWarm ? 'bg-slate-100 text-[#0B0D12]' : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {t('Мой текущий цвет', 'Current color')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onChange({ ...item, sunriseWarm: true })}
                    className={`px-2.5 py-1 rounded-md transition-colors ${
                      item.sunriseWarm ? 'bg-amber-400 text-[#0B0D12]' : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {t('Тёплый рассвет', 'Warm sunrise')}
                  </button>
                </div>
              </div>

              <p className="text-[11px] leading-relaxed text-amber-200/70">
                {t(
                  'Плавно разгорается с 1% до выбранной яркости (работает, пока открыт СветоПульт).',
                  'Smoothly ramps from 1% to target brightness while SvetoPult is open.',
                )}
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm text-slate-400">
                  {t('Яркость при включении', 'Brightness on wake')}
                </span>
                <div className="inline-flex rounded-lg border border-white/[0.1] bg-[#0B0D12] p-0.5 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => {
                      const { brightness: _b, color: _c, effect: _e, sceneId: _s, ...rest } = item;
                      onChange(rest);
                    }}
                    className={`px-3 py-1.5 rounded-md transition-colors ${
                      mode === 'keep'
                        ? 'bg-slate-100 text-[#0B0D12]'
                        : 'text-slate-400 hover:text-slate-100'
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
                    className={`px-3 py-1.5 rounded-md transition-colors ${
                      mode === 'custom'
                        ? 'bg-slate-100 text-[#0B0D12]'
                        : 'text-slate-400 hover:text-slate-100'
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
                  />
                  <span className="w-11 text-right font-mono text-xs text-slate-200 tabular-nums">
                    {item.brightness}%
                  </span>
                </div>
              )}

              {mode === 'scene' && item.sceneId && (
                <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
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
                    className="text-slate-200 hover:text-white underline"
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
        <div className="px-5 sm:px-6 py-4 border-t border-white/[0.07] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-sm text-slate-300">
              <Sunset className="w-4 h-4 text-sky-400" />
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
                isSmoothEnabled ? 'bg-sky-400' : 'bg-[#2A3040]'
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
            <div className="space-y-2.5 rounded-xl bg-[#0B0D12] border border-sky-400/20 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-400">{t('Затухание за', 'Fade over')}</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {SMOOTH_DURATIONS.map((min) => (
                    <button
                      key={min}
                      type="button"
                      onClick={() => onChange({ ...item, smoothDurationMin: min })}
                      className={`px-2.5 py-1 rounded-md text-xs font-mono tabular-nums border transition-colors ${
                        item.smoothDurationMin === min
                          ? 'bg-sky-400 border-sky-400 text-[#0B0D12] font-semibold'
                          : 'bg-[#12151D] border-white/[0.1] text-slate-300 hover:border-sky-400/40'
                      }`}
                    >
                      {min} {t('мин', 'm')}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-[11px] leading-relaxed text-sky-200/75">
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
        <div className="px-5 sm:px-6 py-3 bg-[#0E1118] border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 text-slate-500">
            <Cpu className="w-3.5 h-3.5" />
            <span>{t('Команда памяти ленты (0x82):', 'Controller memory packet (0x82):')}</span>
          </span>
          <span className="font-mono text-slate-400 tabular-nums">{bytesToHex(pkt.bytes)}</span>
        </div>
      )}
    </section>
  );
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

  const scopeKey = selectedTarget === 'all' ? 'all' : selectedTarget;
  const onSlotId = `slot-on-${scopeKey}`;
  const offSlotId = `slot-off-${scopeKey}`;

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
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
            {t('Расписание', 'Schedules')}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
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
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-medium border border-white/[0.12] bg-[#12151D] text-slate-200 hover:bg-[#191E2A] hover:text-white disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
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
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
              selectedTarget === 'all'
                ? 'bg-slate-100 border-slate-100 text-[#0B0D12]'
                : 'bg-[#12151D] border-white/[0.08] text-slate-300 hover:border-white/[0.22]'
            }`}
          >
            {t(`Все ленты (${strips.length})`, `All strips (${strips.length})`)}
          </button>
          {strips.map((strip) => (
            <button
              key={strip.id}
              type="button"
              onClick={() => setSelectedTarget(strip.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                selectedTarget === strip.id
                  ? 'bg-slate-100 border-slate-100 text-[#0B0D12]'
                  : 'bg-[#12151D] border-white/[0.08] text-slate-300 hover:border-white/[0.22]'
              }`}
            >
              {localizeDefaultText(strip.name, lang)}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-5">
        <TimerBlock
          title={t('Включение света', 'Turn on lights')}
          timeLabel={t('Время включения', 'On time')}
          item={onSchedule}
          scenes={scenes}
          showHex={hwSupported}
          fallbackBrightness={fallbackBrightness}
          onChange={onUpsertSchedule}
        />

        <TimerBlock
          title={t('Выключение света', 'Turn off lights')}
          timeLabel={t('Время выключения', 'Off time')}
          item={offSchedule}
          scenes={scenes}
          showHex={hwSupported}
          onChange={onUpsertSchedule}
        />
      </div>

      <section className="rounded-2xl border border-white/[0.08] bg-[#12151D] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Moon className="w-4 h-4 text-slate-400" />
            <span>{t('Таймер сна (обратный отсчёт)', 'Sleep timer (countdown)')}</span>
          </div>
          {!sleepTimer?.active && (
            <label className="flex items-center gap-2 text-xs text-slate-400 select-none">
              <input
                type="checkbox"
                checked={fadeOut}
                onChange={(e) => setFadeOut(e.target.checked)}
                className="rounded border-white/25 bg-[#0B0D12] accent-slate-100 w-3.5 h-3.5"
              />
              <span>{t('Плавное затухание', 'Smooth fade-out')}</span>
            </label>
          )}
        </div>

        {sleepTimer?.active ? (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-[#0B0D12] border border-white/[0.08] px-5 py-4">
            <div>
              <div className="text-xs text-slate-400">
                {sleepTimer.fadeOut
                  ? t('Плавное выключение через', 'Fading off in')
                  : t('Выключение через', 'Turning off in')}
              </div>
              <div className="font-mono text-2xl font-semibold tabular-nums text-slate-100 mt-0.5">
                {formatCountdown(remainingSeconds)}
              </div>
            </div>
            <button
              type="button"
              onClick={onCancelSleepTimer}
              className="px-4 py-2 rounded-lg text-xs font-medium text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 transition-colors"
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
                disabled={strips.length === 0}
                onClick={() =>
                  onStartSleepTimer(
                    preset.minutes,
                    fadeOut,
                    selectedTarget === 'all' ? [] : [selectedTarget],
                  )
                }
                className="px-3 py-2 rounded-lg border border-white/[0.08] bg-[#0B0D12] text-xs font-medium text-slate-200 hover:border-white/[0.22] hover:text-white disabled:opacity-40 transition-colors tabular-nums"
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
                className="w-16 rounded-lg border border-white/[0.1] bg-[#0B0D12] px-2.5 py-2 font-mono text-xs text-slate-100 tabular-nums focus:border-white/30 focus:outline-none"
              />
              <span className="text-xs text-slate-500">{t('мин', 'min')}</span>
              <button
                type="button"
                disabled={strips.length === 0}
                onClick={() =>
                  onStartSleepTimer(
                    customMinutes,
                    fadeOut,
                    selectedTarget === 'all' ? [] : [selectedTarget],
                  )
                }
                className="px-3 py-2 rounded-lg text-xs font-semibold bg-white/[0.1] text-slate-100 hover:bg-white/[0.16] disabled:opacity-40 transition-colors"
              >
                {t('Старт', 'Start')}
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-white/[0.08] bg-[#12151D] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Sunrise className="w-4 h-4 text-amber-400" />
            <span>{t('Плавный рассвет', 'Gentle sunrise')}</span>
          </div>
          {!sunrise?.active && (
            <div className="inline-flex rounded-lg border border-white/[0.1] bg-[#0B0D12] p-0.5 text-[11px] font-medium">
              <button
                type="button"
                onClick={() => setSunriseWarmPreset(true)}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  sunriseWarmPreset
                    ? 'bg-amber-400 text-[#0B0D12]'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {t('Тёплый рассвет', 'Warm sunrise')}
              </button>
              <button
                type="button"
                onClick={() => setSunriseWarmPreset(false)}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  !sunriseWarmPreset
                    ? 'bg-slate-100 text-[#0B0D12]'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {t('Текущий цвет', 'Current color')}
              </button>
            </div>
          )}
        </div>

        {sunrise?.active ? (
          <div className="space-y-3 rounded-xl bg-[#0B0D12] border border-amber-400/20 px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs text-amber-200/80">
                  {t(
                    `Разгорание до ${sunrise.targetBrightness}% · осталось`,
                    `Rising to ${sunrise.targetBrightness}% · remaining`,
                  )}
                </div>
                <div className="font-mono text-2xl font-semibold tabular-nums text-slate-100 mt-0.5">
                  {formatCountdown(sunriseRemainingSeconds)}
                </div>
              </div>
              <button
                type="button"
                onClick={onCancelSunrise}
                className="px-4 py-2 rounded-lg text-xs font-medium text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 transition-colors"
              >
                {t('Остановить', 'Stop')}
              </button>
            </div>
            <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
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
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>{t('Целевая яркость', 'Target brightness')}</span>
                <span className="font-mono tabular-nums text-slate-200">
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
                  background: `linear-gradient(90deg, #EA580C 0%, #F59E0B ${sunriseTargetBrightness}%, #1E2430 ${sunriseTargetBrightness}%)`,
                }}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {sunrisePresets.map((preset) => (
                <button
                  key={preset.minutes}
                  type="button"
                  disabled={strips.length === 0}
                  onClick={() =>
                    onStartSunrise(
                      preset.minutes,
                      sunriseTargetBrightness,
                      sunriseWarmPreset,
                      selectedTarget === 'all' ? [] : [selectedTarget],
                    )
                  }
                  className="px-3 py-2 rounded-lg border border-white/[0.08] bg-[#0B0D12] text-xs font-medium text-slate-200 hover:border-amber-400/40 hover:text-white disabled:opacity-40 transition-colors tabular-nums"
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
                  className="w-16 rounded-lg border border-white/[0.1] bg-[#0B0D12] px-2.5 py-2 font-mono text-xs text-slate-100 tabular-nums focus:border-white/30 focus:outline-none"
                />
                <span className="text-xs text-slate-500">{t('мин', 'min')}</span>
                <button
                  type="button"
                  disabled={strips.length === 0}
                  onClick={() =>
                    onStartSunrise(
                      sunriseCustomMinutes,
                      sunriseTargetBrightness,
                      sunriseWarmPreset,
                      selectedTarget === 'all' ? [] : [selectedTarget],
                    )
                  }
                  className="px-3 py-2 rounded-lg text-xs font-semibold bg-amber-400/20 text-amber-100 hover:bg-amber-400/30 disabled:opacity-40 transition-colors"
                >
                  {t('Запустить', 'Start')}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
      <section className="rounded-2xl border border-white/[0.08] bg-[#12151D] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Sunset className="w-4 h-4 text-sky-400" />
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
              disabled={strips.length === 0 || Boolean(sleepTimer?.active)}
              onClick={() =>
                onStartSleepTimer(
                  min,
                  true,
                  selectedTarget === 'all' ? [] : [selectedTarget],
                  min * 60,
                  true,
                )
              }
              className="px-3 py-2 rounded-lg border border-white/[0.08] bg-[#0B0D12] text-xs font-medium text-slate-200 hover:border-sky-400/40 hover:text-white disabled:opacity-40 transition-colors tabular-nums"
            >
              {t(`${min} мин`, `${min}m`)}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
