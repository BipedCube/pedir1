import { emptyPlanner, migratePlanner, validPlanner, type Planner } from './planner';
import { dateOfDay, reviewPlan, rollSchedule, weekday } from './studyPlan';
import { validateBackup } from './validateBackup';
import Dexie, { type Table } from 'dexie';
import type {
  AppSettings,
  CardDraft,
  CardSource,
  DeckName,
  ExportBundleV1,
  PetProfile,
  RatingChoice,
  ReviewLogEntry,
  ScheduleState,
  StudyCard,
  StudySummaryDoc,
} from '../types';
import {
  createNewFsrsCard,
  normalizeFsrsCard,
  scheduleCard,
  toLocalDateKey,
} from './fsrsEngine';
import {
  buildInitialPet,
  buildInitialSchedule,
  buildInitialSettings,
  buildSeedCards,
  buildSeedSummaries,
  refreshSeedText,
} from './seedData';

export class PediR1Database extends Dexie {
  cards!: Table<StudyCard, string>;
  reviewLogs!: Table<ReviewLogEntry, string>;
  summaries!: Table<StudySummaryDoc, string>;
  pet!: Table<PetProfile, string>;
  settings!: Table<AppSettings, string>;
  schedule!: Table<ScheduleState, string>;
  planner!: Table<Planner, string>;

  constructor(name = 'PediR1DB_v1') {
    super(name);
    this.version(1).stores({
      cards: 'id, deck, createdAt, updatedAt',
      reviewLogs: 'id, cardId, deck, reviewedAt',
      summaries: 'id, deck, updatedAt',
      pet: 'id',
      settings: 'id',
    });
    this.version(2).stores({
      cards: 'id, deck, createdAt, updatedAt',
      reviewLogs: 'id, cardId, deck, reviewedAt',
      summaries: 'id, deck, updatedAt',
      pet: 'id',
      settings: 'id',
      schedule: 'id',
    });
    this.version(3).stores({ planner: 'id' });
  }
}

export const db = new PediR1Database();

export interface ReviewUndoSnapshot {
  cardBefore: StudyCard;
  logId: string;
  gainedXp: number;
  gainedSnack: number;
  bonusDate: string | null;
  previousBonusDate: string | null;
}

export async function ensureDatabaseSeeded(
  database: PediR1Database = db,
  now: Date = new Date()
): Promise<void> {
  const [existingSettings, existingSchedule] = await Promise.all([
    database.settings.get('singleton'),
    database.schedule.get('singleton'),
  ]);
  const today = toLocalDateKey(now);
  if (existingSettings && existingSchedule?.periodStart && existingSchedule.periodStart >= dateOfDay(today, 'seg')) return;

  await database.transaction(
    'rw',
    [database.cards, database.summaries, database.pet, database.settings, database.schedule],
    async () => {
      const checkSettings = await database.settings.get('singleton');
      if (!checkSettings) {
        await database.cards.bulkPut(buildSeedCards(now));
        await database.summaries.bulkPut(buildSeedSummaries(now));
        await database.pet.put(buildInitialPet(now));
        await database.settings.put(buildInitialSettings());
      }
      const checkSchedule = await database.schedule.get('singleton');
      if (checkSettings && !checkSchedule?.periodStart) {
        const cards = await database.cards.where('id').anyOf([
          'seed_pni_meningo_pneumo_2026', 'seed_sbp_reanimacao_neo', 'seed_ms_desidratacao_b',
        ]).toArray();
        const summaries = await database.summaries.where('id').equals('sum_pni_2026').toArray();
        refreshSeedText(cards, summaries);
        await database.cards.bulkPut(cards);
        await database.summaries.bulkPut(summaries);
      }
      const current = rollSchedule(checkSchedule ?? buildInitialSchedule(now), today);
      if (current !== checkSchedule) await database.schedule.put(current);
    }
  );
}

export async function loadAllData(database: PediR1Database = db, now = new Date()): Promise<{
  cards: StudyCard[];
  reviewLogs: ReviewLogEntry[];
  summaries: StudySummaryDoc[];
  pet: PetProfile;
  settings: AppSettings;
  schedule: ScheduleState;
}> {
  await ensureDatabaseSeeded(database, now);
  const [rawCards, reviewLogs, summaries, petRow, settingsRow, scheduleRow] = await Promise.all([
    database.cards.toArray(),
    database.reviewLogs.orderBy('reviewedAt').toArray(),
    database.summaries.orderBy('updatedAt').reverse().toArray(),
    database.pet.get('singleton'),
    database.settings.get('singleton'),
    database.schedule.get('singleton'),
  ]);

  const cards = rawCards.map((c) => ({ ...c, fsrs: normalizeFsrsCard(c.fsrs) }));
  return {
    cards,
    reviewLogs,
    summaries,
    pet: petRow ?? buildInitialPet(),
    settings: settingsRow ?? buildInitialSettings(),
    schedule: scheduleRow ?? buildInitialSchedule(),
  };
}

export async function recordCardReview(
  cardId: string,
  rating: RatingChoice,
  database: PediR1Database = db,
  now: Date = new Date()
): Promise<{
  updatedCard: StudyCard;
  log: ReviewLogEntry;
  gainedXp: number;
  hitDailyGoalBonus: boolean;
  undo: ReviewUndoSnapshot;
}> {
  return database.transaction(
    'rw',
    [database.cards, database.reviewLogs, database.pet, database.settings, database.schedule],
    async () => {
      const existing = await database.cards.get(cardId);
      if (!existing) throw new Error(`Card não encontrado: ${cardId}`);

      const cardBefore: StudyCard = {
        ...existing,
        fsrs: normalizeFsrsCard(existing.fsrs),
      };
      const petBefore = (await database.pet.get('singleton')) ?? buildInitialPet(now);
      const settingsBefore = (await database.settings.get('singleton')) ?? buildInitialSettings();

      const { nextCard, nextDueAt } = scheduleCard(cardBefore.fsrs, rating, now);

      const updatedCard: StudyCard = {
        ...cardBefore,
        updatedAt: now.getTime(),
        fsrs: nextCard,
      };

      const log: ReviewLogEntry = {
        id: `rev_${now.getTime()}_${Math.random().toString(36).slice(2, 7)}`,
        cardId: cardBefore.id,
        deck: cardBefore.deck,
        rating,
        correct: rating !== 'again',
        reviewedAt: now.getTime(),
        stateBefore: cardBefore.fsrs.state,
        dueBefore: cardBefore.fsrs.due.getTime(),
        nextDueAt,
      };

      const gainedXp = rating === 'again' ? 5 : rating === 'easy' ? 20 : 15;
      const gainedSnack = rating === 'again' ? 0 : 1;

      // Count today's reviews to see if daily goal bonus triggers (once per calendar day)
      const todayKey = toLocalDateKey(now);
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const [logs, cards, schedule] = await Promise.all([
        database.reviewLogs.where('reviewedAt').between(midnight.getTime(), now.getTime(), true, true).toArray(),
        database.cards.toArray(),
        database.schedule.get('singleton'),
      ]);
      const mode = (schedule ?? buildInitialSchedule(now)).dayModes[weekday(todayKey)];
      const plan = reviewPlan(cards, [...logs, log], settingsBefore.dailyGoal, mode, now);

      let hitDailyGoalBonus = false;
      const updatedSettings: AppSettings = { ...settingsBefore };
      let gainedCoffee = 0;

      if (
        plan.target > 0 && plan.completed >= plan.target &&
        settingsBefore.lastGoalBonusDate !== todayKey
      ) {
        hitDailyGoalBonus = true;
        gainedCoffee = 1;
        updatedSettings.lastGoalBonusDate = todayKey;
      }

      const updatedPet: PetProfile = {
        ...petBefore,
        xp: petBefore.xp + gainedXp,
        snacks: petBefore.snacks + gainedSnack,
        coffees: petBefore.coffees + gainedCoffee,
        lastUpdatedAt: now.getTime(),
      };

      await database.cards.put(updatedCard);
      await database.reviewLogs.add(log);
      await database.pet.put(updatedPet);
      if (hitDailyGoalBonus) {
        await database.settings.put(updatedSettings);
      }

      return {
        updatedCard,
        log,
        gainedXp,
        hitDailyGoalBonus,
        undo: {
          cardBefore,
          logId: log.id,
          gainedXp,
          gainedSnack,
          bonusDate: hitDailyGoalBonus ? todayKey : null,
          previousBonusDate: settingsBefore.lastGoalBonusDate,
        },
      };
    }
  );
}

export async function undoCardReview(
  snapshot: ReviewUndoSnapshot,
  database: PediR1Database = db
): Promise<void> {
  await database.transaction(
    'rw',
    [database.cards, database.reviewLogs, database.pet, database.settings],
    async () => {
      const [log, card, pet, settings] = await Promise.all([
        database.reviewLogs.get(snapshot.logId), database.cards.get(snapshot.cardBefore.id),
        database.pet.get('singleton'), database.settings.get('singleton'),
      ]);
      if (!log || !card || !pet || !settings ||
          card.fsrs.last_review?.getTime() !== log.reviewedAt || card.fsrs.due.getTime() !== log.nextDueAt) {
        throw new Error('A revisão mudou em outra sessão. Atualizei a fila.');
      }
      // Restore just the review. Keep later edits, schedule XP, meals and preferences.
      await database.cards.put({ ...card, fsrs: snapshot.cardBefore.fsrs });
      await database.reviewLogs.delete(snapshot.logId);
      await database.pet.update('singleton', {
        xp: Math.max(0, pet.xp - snapshot.gainedXp),
        snacks: Math.max(0, pet.snacks - snapshot.gainedSnack),
        coffees: Math.max(0, pet.coffees - (snapshot.bonusDate ? 1 : 0)),
      });
      if (snapshot.bonusDate && settings.lastGoalBonusDate === snapshot.bonusDate) {
        await database.settings.update('singleton', { lastGoalBonusDate: snapshot.previousBonusDate });
      }
    }
  );
}

export async function addCardsFromDrafts(
  drafts: CardDraft[],
  source: CardSource,
  database: PediR1Database = db,
  now: Date = new Date()
): Promise<StudyCard[]> {
  const validDrafts = drafts.filter((d) => d.front.trim() && d.back.trim());
  if (validDrafts.length === 0) return [];

  const created: StudyCard[] = validDrafts.map((d, idx) => ({
    id: `card_${now.getTime()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
    deck: d.deck,
    tag: d.tag.trim() || 'Geral',
    source,
    front: d.front.trim(),
    back: d.back.trim(),
    tip: d.tip?.trim() || undefined,
    createdAt: now.getTime() + idx,
    updatedAt: now.getTime() + idx,
    fsrs: createNewFsrsCard(now),
  }));

  await database.transaction('rw', [database.cards, database.pet], async () => {
    await database.cards.bulkAdd(created);
    const pet = (await database.pet.get('singleton')) ?? buildInitialPet(now);
    const bonusXp = Math.min(60, created.length * 10);
    const bonusSnacks = Math.max(1, Math.min(3, Math.ceil(created.length / 2)));
    await database.pet.put({
      ...pet,
      xp: pet.xp + bonusXp,
      snacks: pet.snacks + bonusSnacks,
      lastUpdatedAt: now.getTime(),
    });
  });

  return created;
}

export async function saveSummaryDocument(
  input: {
    id?: string;
    title: string;
    deck: DeckName;
    format: StudySummaryDoc['format'];
    content: string;
    cardsGeneratedDelta?: number;
  },
  database: PediR1Database = db,
  now: Date = new Date()
): Promise<StudySummaryDoc> {
  return database.transaction('rw', [database.summaries, database.pet], async () => {
    const existing = input.id ? await database.summaries.get(input.id) : undefined;
    const doc: StudySummaryDoc = {
      id: existing?.id ?? `sum_${now.getTime()}_${Math.random().toString(36).slice(2, 6)}`,
      title: input.title.trim(),
      deck: input.deck,
      format: input.format,
      content: input.content.trim(),
      createdAt: existing?.createdAt ?? now.getTime(),
      updatedAt: now.getTime(),
      cardsGenerated: (existing?.cardsGenerated ?? 0) + (input.cardsGeneratedDelta ?? 0),
    };
    await database.summaries.put(doc);

    if (!existing) {
      const pet = (await database.pet.get('singleton')) ?? buildInitialPet(now);
      await database.pet.put({
        ...pet,
        xp: pet.xp + 20,
        meals: pet.meals + 1,
        lastUpdatedAt: now.getTime(),
      });
    }
    return doc;
  });
}

export async function saveScheduleState(
  next: ScheduleState,
  database: PediR1Database = db
): Promise<ScheduleState> {
  return database.transaction('rw', database.schedule, async () => {
    const current = await database.schedule.get('singleton');
    if (current && (current.periodStart !== next.periodStart || current.updatedAt !== next.updatedAt)) {
      throw new Error('O cronograma mudou. Confira os blocos e tente novamente.');
    }
    const stamped: ScheduleState = { ...next, id: 'singleton', updatedAt: Math.max(Date.now(), next.updatedAt + 1) };
    await database.schedule.put(stamped);
    return stamped;
  });
}

export async function toggleScheduleBlock(
  blockId: string,
  database: PediR1Database = db,
  now: Date = new Date(),
  expectedPeriod?: string
): Promise<{ schedule: ScheduleState; gainedXp: number }> {
  return database.transaction('rw', [database.schedule, database.pet], async () => {
    const today = toLocalDateKey(now);
    const current = rollSchedule((await database.schedule.get('singleton')) ?? buildInitialSchedule(now), today);
    if (expectedPeriod && expectedPeriod !== current.periodStart) {
      throw new Error('A semana mudou. Confira a agenda atualizada.');
    }
    const block = current.blocks.find(b => b.id === blockId) ?? current.backlog?.find(b => b.id === blockId);
    if (!block) throw new Error('Bloco não encontrado. Confira a agenda atualizada.');
    const gainedXp = block.done || block.xpAwarded ? 0 : 15;
    block.done = !block.done;
    block.completedOn = block.done ? today : undefined;
    block.xpAwarded = true;
    current.updatedAt = Math.max(now.getTime(), current.updatedAt + 1);
    await database.schedule.put(current);
    if (gainedXp) {
      const pet = (await database.pet.get('singleton')) ?? buildInitialPet(now);
      await database.pet.put({ ...pet, xp: pet.xp + gainedXp, lastUpdatedAt: now.getTime() });
    }
    return { schedule: current, gainedXp };
  });
}

export async function savePlanner(rawNext: Planner, database: PediR1Database = db) {
  const next = migratePlanner(rawNext);
  if (!validPlanner(next)) throw new Error('Confira os campos e as datas do planner.');
  return database.transaction('rw', database.planner, async () => {
    const current = await database.planner.get('singleton');
    if ((current?.revision ?? 0) !== next.revision) {
      throw new Error('O planner mudou em outra aba. Confira a versão atual antes de editar.');
    }
    const saved = { ...next, revision: next.revision + 1 };
    await database.planner.put(saved);
    return saved;
  });
}

export async function exportFullBackup(database: PediR1Database = db): Promise<ExportBundleV1> {
  const data = await loadAllData(database);
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    ...data,
    planner: migratePlanner((await database.planner.get('singleton')) ?? emptyPlanner()),
  };
}

export async function importFullBackup(
  jsonText: string,
  database: PediR1Database = db
): Promise<{ cardsCount: number; summariesCount: number }> {
  const parsed = validateBackup(jsonText);
  const normalizedCards = parsed.cards.map((c) => ({
    ...c,
    fsrs: normalizeFsrsCard(c.fsrs),
  }));
  const { reviewLogs: logs, summaries } = parsed;
  if (!parsed.schedule?.periodStart) refreshSeedText(normalizedCards, summaries);

  await database.transaction(
    'rw',
    [
      database.cards,
      database.reviewLogs,
      database.summaries,
      database.pet,
      database.settings,
      database.schedule,
      database.planner,
    ],
    async () => {
      await database.cards.clear();
      await database.reviewLogs.clear();
      await database.summaries.clear();
      if (normalizedCards.length) await database.cards.bulkPut(normalizedCards);
      if (logs.length) await database.reviewLogs.bulkPut(logs);
      if (summaries.length) await database.summaries.bulkPut(summaries);
      await database.pet.put({ ...buildInitialPet(), ...parsed.pet, id: 'singleton' });
      await database.settings.put({ ...buildInitialSettings(), ...parsed.settings, id: 'singleton' });
      // Older exports contain no planner. Keep the local one in that case.
      if (parsed.planner) {
        const previous = await database.planner.get('singleton');
        await database.planner.put({ ...migratePlanner(parsed.planner), revision: (previous?.revision ?? 0) + 1 });
      }
      const schedule = parsed.schedule ?? buildInitialSchedule();
      await database.schedule.put(rollSchedule(schedule, toLocalDateKey(new Date())));
    }
  );

  return { cardsCount: normalizedCards.length, summariesCount: summaries.length };
}
