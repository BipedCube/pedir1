import { WEEKDAYS } from '../types';
import type {
  CarryBlock,
  DayMode,
  ReviewLogEntry,
  ScheduleBlock,
  ScheduleState,
  StudyCard,
  WeekdayKey,
} from '../types';
import { toLocalDateKey } from './fsrsEngine';

// Calendar arithmetic at local noon also works across daylight-saving transitions.
export function shiftDay(key: string, days: number): string {
  const d = new Date(key + 'T12:00:00');
  d.setDate(d.getDate() + days);
  return toLocalDateKey(d);
}

export function weekday(key: string): WeekdayKey {
  return WEEKDAYS[(new Date(key + 'T12:00:00').getDay() + 6) % 7].key;
}

export function dateOfDay(today: string, day: WeekdayKey): string {
  return shiftDay(
    today,
    WEEKDAYS.findIndex((d) => d.key === day) - WEEKDAYS.findIndex((d) => d.key === weekday(today))
  );
}

export function shortDate(key: string) {
  return key.slice(8) + '/' + key.slice(5, 7);
}

export function isStudyBlock(block: ScheduleBlock) {
  return block.category !== 'Descanso' && block.category !== 'Plantão / Residência';
}

function occurrences(schedule: ScheduleState, start: string): CarryBlock[] {
  return schedule.blocks
    .filter((b) => isStudyBlock(b) && schedule.dayModes[b.day] !== 'off')
    .map((b) => ({ ...b, originalDate: dateOfDay(start, b.day) }))
    .filter((b) => b.originalDate >= start && (!b.startsOn || b.originalDate >= b.startsOn));
}

/**
 * The weekly template stays editable. Only expired weeks produce separate rows.
 * No assumptions about when an undated legacy checklist was started.
 */
export function rollSchedule(schedule: ScheduleState, today: string): ScheduleState {
  if (!schedule.periodStart) return { ...schedule, periodStart: today, backlog: [] };
  const monday = dateOfDay(today, 'seg');
  if (schedule.periodStart >= monday) return schedule;

  const backlog = (schedule.backlog ?? []).filter((b) => !b.done);
  const blocks = schedule.blocks.map((b) => ({
    ...b,
    done: false,
    completedOn: undefined,
    xpAwarded: false,
  }));
  let week = schedule;
  for (let start = schedule.periodStart; start < monday; start = shiftDay(dateOfDay(start, 'seg'), 7)) {
    for (const b of occurrences(week, start)) {
      if (!b.done) backlog.push({ ...b, id: b.originalDate + '/' + b.id });
    }
    week = { ...schedule, blocks };
  }
  return { ...schedule, periodStart: monday, blocks, backlog };
}

export function blockPlan(input: ScheduleState, today: string) {
  const schedule = rollSchedule(input, today);
  const current = occurrences(schedule, schedule.periodStart ?? today);
  const elapsed = [...(schedule.backlog ?? []), ...current.filter((b) => b.originalDate <= today)];
  const done = elapsed.filter((b) => b.done).length;
  const pending = elapsed
    .filter((b) => !b.done && b.originalDate < today)
    .sort((a, b) => a.originalDate.localeCompare(b.originalDate));

  // Do not assign another extra immediately after the first one was completed.
  const recovered = elapsed.filter((b) => b.done && b.originalDate < today && b.completedOn === today);
  const slots: string[] = [];
  for (let i = recovered.length ? 1 : 0; i < 7; i++) {
    const day = shiftDay(today, i);
    if (schedule.dayModes[weekday(day)] === 'study') slots.push(day);
  }
  const recovery = [
    ...recovered.map((block) => ({ block, date: today })),
    ...pending.slice(0, slots.length).map((block, i) => ({ block, date: slots[i] })),
  ];
  const todayBlocks = [
    ...current.filter((b) => b.originalDate === today),
    ...recovery.filter((r) => r.date === today).map((r) => r.block),
  ];
  return {
    today,
    pending,
    recovery,
    todayBlocks,
    done,
    total: elapsed.length,
    weekTotal: current.length,
    weekDone: current.filter((b) => b.done).length,
    percent: elapsed.length ? Math.round((done * 100) / elapsed.length) : null,
    remaining: Math.max(0, pending.length - slots.length),
  };
}

export type BlockPlan = ReturnType<typeof blockPlan>;

/** One target per distinct card across all decks. FSRS dates are read only. */
export function reviewPlan(
  cards: StudyCard[],
  logs: ReviewLogEntry[],
  dailyGoal: number,
  mode: DayMode,
  now: Date
) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  const reviewed = new Set<string>();
  const previous = new Set<string>();
  for (const log of logs) {
    if (log.reviewedAt < start || log.reviewedAt > now.getTime()) continue;
    reviewed.add(log.cardId);
    if (log.dueBefore !== undefined && log.dueBefore < start) previous.add(log.cardId);
  }

  let available = reviewed.size;
  let overdue = 0;
  for (const card of cards) {
    if (reviewed.has(card.id)) continue;
    const due = card.fsrs.due.getTime();
    if (due < end) available++;
    if (due < start) {
      previous.add(card.id);
      overdue++;
    }
  }

  const limit = mode === 'study' ? dailyGoal : Math.min(10, dailyGoal);
  const base = Math.min(available, limit);
  // Recover about one third of the earlier queue, adding at most half a normal day.
  const extra =
    mode === 'study' ? Math.min(available - base, Math.ceil(previous.size / 3), Math.floor(limit / 2)) : 0;
  const target = base + extra;
  return {
    mode,
    base,
    extra,
    target,
    overdue,
    completed: reviewed.size,
    percent: target ? Math.min(100, Math.round((100 * reviewed.size) / target)) : null,
  };
}
export type ReviewPlan = ReturnType<typeof reviewPlan>;
