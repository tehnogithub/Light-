import assert from 'node:assert/strict';
import test from 'node:test';
import type { ScheduleItem } from '../src/types.ts';
import {
  evaluateDueSchedules,
  formatScheduleDateKey,
  parseScheduleTimeToMinutes,
} from '../src/utils/scheduleRunner.ts';

function makeSchedule(overrides: Partial<ScheduleItem> = {}): ScheduleItem {
  return {
    id: 'sch-1',
    name: 'Morning',
    enabled: true,
    time: '07:30',
    days: [0, 1, 2, 3, 4, 5, 6],
    action: 'on',
    targetIds: [],
    ...overrides,
  };
}

test('parseScheduleTimeToMinutes parses valid HH:MM values and rejects invalid input', () => {
  assert.equal(parseScheduleTimeToMinutes('00:00'), 0);
  assert.equal(parseScheduleTimeToMinutes('07:30'), 450);
  assert.equal(parseScheduleTimeToMinutes('23:59'), 1439);
  assert.equal(parseScheduleTimeToMinutes('24:00'), null);
  assert.equal(parseScheduleTimeToMinutes('07:60'), null);
  assert.equal(parseScheduleTimeToMinutes('bad'), null);
});

test('evaluateDueSchedules matches exact minute and enforces idempotency via triggeredKeys and lastTriggeredKey', () => {
  const now = new Date(2027, 0, 5, 7, 30, 15);
  const item = makeSchedule();
  const triggered = new Set<string>();

  const first = evaluateDueSchedules([item], now, triggered);
  assert.equal(first.length, 1);
  assert.equal(first[0].item.id, 'sch-1');
  assert.equal(first[0].missedMinutes, 0);

  // Synchronous double-fire guard before React state commits
  triggered.add(first[0].triggerKey);
  assert.equal(evaluateDueSchedules([item], now, triggered).length, 0);

  // Persisted lastTriggeredKey guard across remounts/reloads
  const persisted = makeSchedule({ lastTriggeredKey: formatScheduleDateKey(now, '07:30') });
  assert.equal(evaluateDueSchedules([persisted], now, new Set()).length, 0);
});

test('evaluateDueSchedules catches up schedules missed briefly while backgrounded within graceMinutes', () => {
  const item = makeSchedule({ time: '08:00' });
  const twoMinLate = new Date(2027, 0, 5, 8, 2, 0);
  const sixMinLate = new Date(2027, 0, 5, 8, 6, 0);

  const catchUp = evaluateDueSchedules([item], twoMinLate, new Set(), { graceMinutes: 5 });
  assert.equal(catchUp.length, 1);
  assert.equal(catchUp[0].missedMinutes, 2);

  // Exact mode (graceMinutes: 0) does not catch up late schedules
  assert.equal(evaluateDueSchedules([item], twoMinLate, new Set(), { graceMinutes: 0 }).length, 0);

  // Too old to safely auto-fire
  assert.equal(evaluateDueSchedules([item], sixMinLate, new Set(), { graceMinutes: 5 }).length, 0);
});

test('evaluateDueSchedules skips disabled schedules, wrong weekday, and future times', () => {
  const now = new Date(2027, 0, 5, 9, 0, 0); // Tuesday (getDay() === 2)
  const items = [
    makeSchedule({ id: 'disabled', enabled: false, time: '09:00' }),
    makeSchedule({ id: 'wrong-day', days: [1, 3], time: '09:00' }),
    makeSchedule({ id: 'future', time: '09:01' }),
  ];

  assert.equal(evaluateDueSchedules(items, now, new Set()).length, 0);
});
