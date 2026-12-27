import { useMemo, useState } from 'react';
import { Clock, Cpu, Moon } from 'lucide-react';
import type { LedStrip, RGB, ScheduleItem, SleepTimerState } from '../types';
import {
  bytesToHex,
  encodeHardwareSchedule,
  supportsHardwareSchedule,
} from '../protocols/encoders';

interface SchedulesViewProps {
  strips: LedStrip[];
  schedules: ScheduleItem[];
  sleepTimer: SleepTimerState | null;
  remainingSeconds: number;
  currentColor: RGB;
  onUpsertSchedule: (item: ScheduleItem) => void;
  onSyncAllClocks: () => Promise<void>;
  onStartSleepTimer: (minutes: number, fadeOut: boolean, targetIds: string[]) => void;
  onCancelSleepTimer: () => void;
}

const WEEKDAYS = [
  { day: 1, label: 'Пн' },
  { day: 2, label: 'Вт' },
  { day: 3, label: 'Ср' },
  { day: 4, label: 'Чт' },
  { day: 5, label: 'Пт' },
  { day: 6, label: 'Сб' },
  { day: 0, label: 'Вс' },
];

const TIMER_PRESETS = [
  { minutes: 15, label: '15 мин' },
  { minutes: 30, label: '30 мин' },
  { minutes: 45, label: '45 мин' },
  { minutes: 60, label: '1 час' },
  { minutes: 120, label: '2 часа' },
];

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
  showHex: boolean;
  fallbackBrightness?: number;
  onChange: (next: ScheduleItem) => void;
}

function TimerBlock({
  title,
  timeLabel,
  item,
  showHex,
  fallbackBrightness = 50,
  onChange,
}: TimerBlockProps) {
  const toggleDay = (day: number) => {
    const nextDays = item.days.includes(day)
      ? item.days.filter((d) => d !== day)
      : [...item.days, day];
    onChange({ ...item, days: nextDays });
  };

  const [hhStr, mmStr] = item.time.split(':');
  const pkt = showHex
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
      {/* Row 1: Title + Switch (matches wl.smartled screenshot) */}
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

      {/* Row 2: Time picker */}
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

      {/* Row 3: Repeat weekday circles */}
      <div className="px-5 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-center gap-4">
        <span className="text-sm text-slate-400 shrink-0 w-16">Повтор</span>
        <div className="flex flex-wrap items-center gap-2.5">
          {WEEKDAYS.map((w) => {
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
                {w.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Optional brightness preference for ON timer (default keeps strip's current state) */}
      {item.action === 'on' && (
        <div className="px-5 sm:px-6 py-4 border-t border-white/[0.07] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm text-slate-400">Яркость при включении</span>
            <div className="inline-flex rounded-lg border border-white/[0.1] bg-[#0B0D12] p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => {
                  const { brightness: _b, color: _c, effect: _e, ...rest } = item;
                  onChange(rest);
                }}
                className={`px-3 py-1.5 rounded-md transition-colors ${
                  item.brightness == null
                    ? 'bg-slate-100 text-[#0B0D12]'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                Текущая
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...item, brightness: fallbackBrightness })}
                className={`px-3 py-1.5 rounded-md transition-colors ${
                  item.brightness != null
                    ? 'bg-slate-100 text-[#0B0D12]'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                Своя
              </button>
            </div>
          </div>

          {item.brightness != null && (
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={1}
                max={100}
                value={item.brightness}
                onChange={(e) => onChange({ ...item, brightness: Number(e.target.value) })}
                aria-label="Яркость при включении"
                className="flex-1"
              />
              <span className="w-11 text-right font-mono text-xs text-slate-200 tabular-nums">
                {item.brightness}%
              </span>
            </div>
          )}
        </div>
      )}

      {/* Quiet hardware command preview for compatible controllers */}
      {pkt && (
        <div className="px-5 sm:px-6 py-3 bg-[#0E1118] border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 text-slate-500">
            <Cpu className="w-3.5 h-3.5" />
            <span>Команда памяти ленты (0x82):</span>
          </span>
          <span className="font-mono text-slate-400 tabular-nums">{bytesToHex(pkt.bytes)}</span>
        </div>
      )}
    </section>
  );
}

export function SchedulesView({
  strips,
  schedules,
  sleepTimer,
  remainingSeconds,
  currentColor,
  onUpsertSchedule,
  onSyncAllClocks,
  onStartSleepTimer,
  onCancelSleepTimer,
}: SchedulesViewProps) {
  const [selectedTarget, setSelectedTarget] = useState<string>('all');
  const [customMinutes, setCustomMinutes] = useState(20);
  const [fadeOut, setFadeOut] = useState(true);

  const scopeKey = selectedTarget === 'all' ? 'all' : selectedTarget;
  const onSlotId = `slot-on-${scopeKey}`;
  const offSlotId = `slot-off-${scopeKey}`;

  const targetStrips = useMemo(
    () => (selectedTarget === 'all' ? strips : strips.filter((s) => s.id === selectedTarget)),
    [strips, selectedTarget],
  );
  const hwSupported = targetStrips.some((s) => supportsHardwareSchedule(s.protocol));

  const fallbackBrightness = targetStrips[0]?.brightness ?? 50;

  const onSchedule: ScheduleItem = useMemo(() => {
    const found = schedules.find((s) => s.id === onSlotId);
    if (found) return found;
    return {
      id: onSlotId,
      name: 'Включение света',
      time: '19:00',
      days: [1, 2, 3, 4, 5, 6, 0],
      action: 'on',
      targetIds: selectedTarget === 'all' ? [] : [selectedTarget],
      enabled: false,
    };
  }, [schedules, onSlotId, selectedTarget]);

  const offSchedule: ScheduleItem = useMemo(() => {
    const found = schedules.find((s) => s.id === offSlotId);
    if (found) return found;
    return {
      id: offSlotId,
      name: 'Выключение света',
      time: '23:30',
      days: [1, 2, 3, 4, 5, 6, 0],
      action: 'off',
      targetIds: selectedTarget === 'all' ? [] : [selectedTarget],
      enabled: false,
    };
  }, [schedules, offSlotId, selectedTarget]);

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Top compact header: target selector + sync RTC clock */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
            Расписание
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Выберите время и дни недели — настройки сразу сохраняются и отправляются в память контроллера.
          </p>
        </div>

        <button
          type="button"
          disabled={strips.length === 0}
          onClick={() => void onSyncAllClocks()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-medium border border-white/[0.12] bg-[#12151D] text-slate-200 hover:bg-[#191E2A] hover:text-white disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
        >
          <Clock className="w-3.5 h-3.5" />
          <span>Синхронизировать часы</span>
        </button>
      </div>

      {/* Strip target selector when strips exist */}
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
            Все ленты ({strips.length})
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
              {strip.name}
            </button>
          ))}
        </div>
      )}

      {/* Exact 2-block layout: Turn On & Turn Off */}
      <div className="space-y-5">
        <TimerBlock
          title="Включение света"
          timeLabel="Время включения"
          item={onSchedule}
          showHex={hwSupported}
          fallbackBrightness={fallbackBrightness}
          onChange={onUpsertSchedule}
        />

        <TimerBlock
          title="Выключение света"
          timeLabel="Время выключения"
          item={offSchedule}
          showHex={hwSupported}
          onChange={onUpsertSchedule}
        />
      </div>

      {/* Compact Sleep Timer section below */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#12151D] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Moon className="w-4 h-4 text-slate-400" />
            <span>Таймер сна (обратный отсчёт)</span>
          </div>
          {!sleepTimer?.active && (
            <label className="flex items-center gap-2 text-xs text-slate-400 select-none">
              <input
                type="checkbox"
                checked={fadeOut}
                onChange={(e) => setFadeOut(e.target.checked)}
                className="rounded border-white/25 bg-[#0B0D12] accent-slate-100 w-3.5 h-3.5"
              />
              <span>Плавное затухание</span>
            </label>
          )}
        </div>

        {sleepTimer?.active ? (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-[#0B0D12] border border-white/[0.08] px-5 py-4">
            <div>
              <div className="text-xs text-slate-400">
                {sleepTimer.fadeOut ? 'Плавное выключение через' : 'Выключение через'}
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
              Отменить
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {TIMER_PRESETS.map((preset) => (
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
                aria-label="Своё время в минутах"
                className="w-16 rounded-lg border border-white/[0.1] bg-[#0B0D12] px-2.5 py-2 font-mono text-xs text-slate-100 tabular-nums focus:border-white/30 focus:outline-none"
              />
              <span className="text-xs text-slate-500">мин</span>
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
                Старт
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
