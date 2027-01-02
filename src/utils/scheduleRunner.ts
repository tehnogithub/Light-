import type { ScheduleItem } from '../types';

export interface DueScheduleMatch {
  item: ScheduleItem;
  dateKey: string;
  triggerKey: string;
  missedMinutes: number;
}

export interface EvaluateDueSchedulesOptions {
  /**
   * Maximum minutes after the scheduled time during which a missed schedule
   * may still catch up when the user returns to the app after minimizing it.
   * Defaults to 5 minutes. Set to 0 for exact-minute matching only.
   */
  graceMinutes?: number;
}

export function formatScheduleHHMM(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatScheduleDateKey(date: Date, timeOverride?: string): string {
  const hhmm = timeOverride ?? formatScheduleHHMM(date);
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()} ${hhmm}`;
}

export function parseScheduleTimeToMinutes(hhmm: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

export function makeScheduleTriggerKey(scheduleId: string, dateKey: string): string {
  return `${scheduleId}@${dateKey}`;
}

/**
 * Pure schedule evaluator kept separate from React state updaters so checks
 * are side-effect free, idempotent, and safe against React StrictMode double calls.
 */
export function evaluateDueSchedules(
  schedules: readonly ScheduleItem[],
  now: Date,
  triggeredKeys: ReadonlySet<string>,
  options?: EvaluateDueSchedulesOptions,
): DueScheduleMatch[] {
  const graceMinutes = Math.max(0, Math.floor(options?.graceMinutes ?? 5));
  const day = now.getDay();
  const nowTotalMinutes = now.getHours() * 60 + now.getMinutes();
  const due: DueScheduleMatch[] = [];

  for (const item of schedules) {
    if (!item.enabled) continue;
    if (!item.days.includes(day)) continue;

    const scheduledMinutes = parseScheduleTimeToMinutes(item.time);
    if (scheduledMinutes === null) continue;

    const delta = nowTotalMinutes - scheduledMinutes;
    if (delta < 0 || delta > graceMinutes) continue;

    const normalizedTime = `${String(Math.floor(scheduledMinutes / 60)).padStart(2, '0')}:${String(scheduledMinutes % 60).padStart(2, '0')}`;
    const dateKey = formatScheduleDateKey(now, normalizedTime);
    const triggerKey = makeScheduleTriggerKey(item.id, dateKey);

    if (item.lastTriggeredKey === dateKey || triggeredKeys.has(triggerKey)) {
      continue;
    }

    due.push({
      item,
      dateKey,
      triggerKey,
      missedMinutes: delta,
    });
  }

  return due;
}
