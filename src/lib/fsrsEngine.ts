import {
  createEmptyCard,
  fsrs,
  generatorParameters,
  Rating,
  State,
  type Card as FsrsCard,
  type Grade,
} from 'ts-fsrs';
import type { RatingChoice, ReviewLogEntry, StudyCard } from '../types';

const params = generatorParameters({
  enable_fuzz: true,
  enable_short_term: true,
  maximum_interval: 365,
});

const scheduler = fsrs(params);

export const RATING_MAP: Record<RatingChoice, Grade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
};

export function createNewFsrsCard(now: Date = new Date()): FsrsCard {
  return createEmptyCard(now);
}

/** Ensures deserialized dates (from JSON or IndexedDB) are valid Date instances. */
export function normalizeFsrsCard(raw: FsrsCard): FsrsCard {
  return {
    ...raw,
    due: raw.due instanceof Date ? raw.due : new Date(raw.due),
    last_review: raw.last_review
      ? raw.last_review instanceof Date
        ? raw.last_review
        : new Date(raw.last_review)
      : undefined,
  };
}

export function isCardDue(card: StudyCard, now: Date = new Date()): boolean {
  const dueMs = new Date(card.fsrs.due).getTime();
  return dueMs <= now.getTime();
}

export function formatIntervalMs(ms: number): string {
  const safeMs = Math.max(0, ms);
  const mins = Math.round(safeMs / 60_000);
  if (mins < 60) return `${Math.max(1, mins)} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h`;
  const days = Math.round(hours / 24);
  if (days === 1) return '1 dia';
  if (days < 30) return `${days} dias`;
  const months = Math.round(days / 30);
  if (months === 1) return '1 mês';
  if (months < 12) return `${months} meses`;
  const years = (days / 365).toFixed(1).replace('.', ',');
  return `${years} anos`;
}

export function formatRelativeDue(dueInput: Date | string | number, now: Date = new Date()): string {
  const dueMs = new Date(dueInput).getTime();
  const diff = dueMs - now.getTime();
  if (diff <= 0) return 'Agora';
  return `Em ${formatIntervalMs(diff)}`;
}

export function getFsrsStateLabel(state: State): string {
  switch (state) {
    case State.New:
      return 'Novo';
    case State.Learning:
      return 'Aprendendo';
    case State.Review:
      return 'Revisão';
    case State.Relearning:
      return 'Reaprendendo';
    default:
      return 'Card';
  }
}

export function previewIntervals(
  card: FsrsCard,
  now: Date = new Date()
): Record<RatingChoice, string> {
  const normalized = normalizeFsrsCard(card);
  const record = scheduler.repeat(normalized, now);
  return {
    again: formatIntervalMs(record[Rating.Again].card.due.getTime() - now.getTime()),
    hard: formatIntervalMs(record[Rating.Hard].card.due.getTime() - now.getTime()),
    good: formatIntervalMs(record[Rating.Good].card.due.getTime() - now.getTime()),
    easy: formatIntervalMs(record[Rating.Easy].card.due.getTime() - now.getTime()),
  };
}

export function scheduleCard(
  card: FsrsCard,
  choice: RatingChoice,
  now: Date = new Date()
): { nextCard: FsrsCard; nextDueAt: number } {
  const normalized = normalizeFsrsCard(card);
  const grade = RATING_MAP[choice];
  const result = scheduler.next(normalized, now, grade);
  return {
    nextCard: result.card,
    nextDueAt: result.card.due.getTime(),
  };
}

export function toLocalDateKey(input: Date | number): string {
  const d = input instanceof Date ? input : new Date(input);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export interface RealStudyStats {
  reviewedToday: number;
  streakDays: number;
  retention30d: number | null;
  totalReviews30d: number;
  last7Days: { key: string; label: string; count: number; isToday: boolean }[];
}

const WEEKDAY_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

/** Computes 100% real metrics strictly from actual persisted ReviewLogEntry records. */
export function computeRealStats(
  logs: ReviewLogEntry[],
  now: Date = new Date()
): RealStudyStats {
  const todayKey = toLocalDateKey(now);
  const countsByDay = new Map<string, number>();

  const thirtyDaysAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29).getTime();
  let total30d = 0;
  let correct30d = 0;

  for (const log of logs) {
    if (log.reviewedAt > now.getTime()) continue;
    const key = toLocalDateKey(log.reviewedAt);
    countsByDay.set(key, (countsByDay.get(key) ?? 0) + 1);
    if (log.reviewedAt >= thirtyDaysAgo) {
      total30d += 1;
      if (log.correct) correct30d += 1;
    }
  }

  // Last 7 days ending today
  const last7Days: RealStudyStats['last7Days'] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
    const key = toLocalDateKey(d);
    last7Days.push({
      key,
      label: offset === 0 ? 'Hoje' : WEEKDAY_PT[d.getDay()],
      count: countsByDay.get(key) ?? 0,
      isToday: offset === 0,
    });
  }

  // Consecutive streak ending today (or yesterday if not yet reviewed today)
  let streakDays = 0;
  const startOffset = (countsByDay.get(todayKey) ?? 0) > 0 ? 0 : 1;
  for (let offset = startOffset; offset < 3650; offset++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
    const key = toLocalDateKey(d);
    if ((countsByDay.get(key) ?? 0) > 0) {
      streakDays += 1;
    } else {
      break;
    }
  }

  return {
    reviewedToday: countsByDay.get(todayKey) ?? 0,
    streakDays,
    retention30d: total30d > 0 ? Math.round((correct30d / total30d) * 100) : null,
    totalReviews30d: total30d,
    last7Days,
  };
}
