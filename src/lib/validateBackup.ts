import { validPlanner } from './planner';
import { DECK_NAMES, SCHEDULE_CATEGORIES, WEEKDAYS } from '../types';
import type { ExportBundleV1, ScheduleBlock } from '../types';
import { toLocalDateKey } from './fsrsEngine';

const validText = (v: unknown) => typeof v === 'string' && v.trim().length > 0;
const nonNegative = (v: number) => Number.isFinite(v) && v >= 0;
const validDay = (day: string) =>
  typeof day === 'string' &&
  /^20\d\d-\d\d-\d\d$/.test(day) &&
  toLocalDateKey(new Date(day + 'T12:00:00')) === day;
const validTime = (v: unknown) =>
  (typeof v === 'string' || typeof v === 'number') && Number.isFinite(new Date(v).getTime());
const validIds = (items: { id: string }[]) =>
  Array.isArray(items) &&
  items.every((item) => validText(item?.id)) &&
  new Set(items.map((item) => item.id)).size === items.length;

function validBlock(b: ScheduleBlock) {
  return (
    validText(b.title) &&
    typeof b.duration === 'string' &&
    typeof b.done === 'boolean' &&
    WEEKDAYS.some((d) => d.key === b.day) &&
    SCHEDULE_CATEGORIES.includes(b.category) &&
    (b.startsOn === undefined || validDay(b.startsOn)) &&
    (b.completedOn === undefined || validDay(b.completedOn)) &&
    (b.xpAwarded === undefined || typeof b.xpAwarded === 'boolean')
  );
}

// Reject incomplete/corrupt exports before the restore transaction clears any table.
export function validateBackup(text: string): ExportBundleV1 {
  try {
    const data = JSON.parse(text.replace(/^\uFEFF/, '')) as ExportBundleV1;
    const { cards, reviewLogs, summaries, settings, pet, schedule } = data;
    if (
      data.version !== 1 ||
      (data.planner !== undefined && !validPlanner(data.planner)) ||
      !validIds(cards) ||
      !validIds(reviewLogs) ||
      !validIds(summaries) ||
      !cards.every(
        (c) =>
          validText(c.front) &&
          validText(c.back) &&
          typeof c.tag === 'string' &&
          (c.tip === undefined || typeof c.tip === 'string') &&
          DECK_NAMES.includes(c.deck) &&
          validTime(c.fsrs.due) &&
          (c.fsrs.last_review == null || validTime(c.fsrs.last_review)) &&
          [0, 1, 2, 3].includes(c.fsrs.state) &&
          [
            c.createdAt,
            c.updatedAt,
            c.fsrs.reps,
            c.fsrs.lapses,
            c.fsrs.stability,
            c.fsrs.difficulty,
            c.fsrs.elapsed_days,
            c.fsrs.scheduled_days,
          ].every(nonNegative)
      ) ||
      !reviewLogs.every(
        (l) =>
          validText(l.cardId) &&
          nonNegative(l.reviewedAt) &&
          validTime(l.reviewedAt) &&
          typeof l.correct === 'boolean' &&
          ['again', 'hard', 'good', 'easy'].includes(l.rating) &&
          (l.dueBefore === undefined || Number.isFinite(l.dueBefore))
      ) ||
      !summaries.every(
        (d) =>
          validText(d.title) &&
          validText(d.content) &&
          DECK_NAMES.includes(d.deck) &&
          nonNegative(d.updatedAt) &&
          typeof d.format === 'string' &&
          nonNegative(d.cardsGenerated)
      ) ||
      !Number.isSafeInteger(settings.dailyGoal) ||
      settings.dailyGoal <= 0 ||
      !['light', 'dark'].includes(settings.theme) ||
      !['two', 'four'].includes(settings.ratingButtonsMode) ||
      (settings.lastBackupAt != null && !validTime(settings.lastBackupAt)) ||
      !validText(pet.name) ||
      typeof pet.lastSpeech !== 'string' ||
      !pet.equipped ||
      ![pet.xp, pet.snacks, pet.meals, pet.coffees, pet.energy, pet.mood].every(nonNegative) ||
      (schedule !== undefined &&
        (!WEEKDAYS.every((d) => ['study', 'off', 'shift'].includes(schedule.dayModes[d.key])) ||
          !nonNegative(schedule.updatedAt) ||
          (schedule.periodStart !== undefined && !validDay(schedule.periodStart)) ||
          !Array.isArray(schedule.blocks) ||
          !schedule.blocks.every(validBlock) ||
          (schedule.backlog !== undefined &&
            (!schedule.periodStart ||
              !Array.isArray(schedule.backlog) ||
              !schedule.backlog.every((b) => validBlock(b) && validDay(b.originalDate)))) ||
          !validIds([...schedule.blocks, ...(schedule.backlog ?? [])])))
    )
      throw new Error();
    return data;
  } catch {
    throw new Error('Backup inválido ou incompleto. Seus dados foram mantidos.');
  }
}
