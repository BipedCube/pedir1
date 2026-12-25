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
} from './seedData';

export class PediR1Database extends Dexie {
  cards!: Table<StudyCard, string>;
  reviewLogs!: Table<ReviewLogEntry, string>;
  summaries!: Table<StudySummaryDoc, string>;
  pet!: Table<PetProfile, string>;
  settings!: Table<AppSettings, string>;
  schedule!: Table<ScheduleState, string>;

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
  }
}

export const db = new PediR1Database();

export interface ReviewUndoSnapshot {
  cardBefore: StudyCard;
  logId: string;
  petBefore: PetProfile;
  settingsBefore: AppSettings;
}

export async function ensureDatabaseSeeded(
  database: PediR1Database = db,
  now: Date = new Date()
): Promise<void> {
  const [existingSettings, existingSchedule] = await Promise.all([
    database.settings.get('singleton'),
    database.schedule.get('singleton'),
  ]);
  if (existingSettings && existingSchedule) return;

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
      if (!checkSchedule) {
        await database.schedule.put(buildInitialSchedule(now));
      }
    }
  );
}

export async function loadAllData(database: PediR1Database = db): Promise<{
  cards: StudyCard[];
  reviewLogs: ReviewLogEntry[];
  summaries: StudySummaryDoc[];
  pet: PetProfile;
  settings: AppSettings;
  schedule: ScheduleState;
}> {
  await ensureDatabaseSeeded(database);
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
    [database.cards, database.reviewLogs, database.pet, database.settings],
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
        nextDueAt,
      };

      const gainedXp = rating === 'again' ? 5 : rating === 'easy' ? 20 : 15;
      const gainedSnack = rating === 'again' ? 0 : 1;

      // Count today's reviews to see if daily goal bonus triggers (once per calendar day)
      const todayKey = toLocalDateKey(now);
      const allLogs = await database.reviewLogs.toArray();
      const reviewedTodayAfter =
        allLogs.filter((l) => toLocalDateKey(l.reviewedAt) === todayKey).length + 1;

      let hitDailyGoalBonus = false;
      const updatedSettings: AppSettings = { ...settingsBefore };
      let gainedCoffee = 0;

      if (
        reviewedTodayAfter >= settingsBefore.dailyGoal &&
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
          petBefore,
          settingsBefore,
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
      await database.cards.put(snapshot.cardBefore);
      await database.reviewLogs.delete(snapshot.logId);
      await database.pet.put(snapshot.petBefore);
      await database.settings.put(snapshot.settingsBefore);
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
  const stamped: ScheduleState = { ...next, id: 'singleton', updatedAt: Date.now() };
  await database.schedule.put(stamped);
  return stamped;
}

export async function toggleScheduleBlock(
  blockId: string,
  database: PediR1Database = db,
  now: Date = new Date()
): Promise<{ schedule: ScheduleState; gainedXp: number }> {
  return database.transaction('rw', [database.schedule, database.pet], async () => {
    const current = (await database.schedule.get('singleton')) ?? buildInitialSchedule(now);
    let becameDone = false;
    const blocks = current.blocks.map((b) => {
      if (b.id !== blockId) return b;
      becameDone = !b.done;
      return { ...b, done: !b.done };
    });
    const nextSchedule: ScheduleState = {
      ...current,
      blocks,
      updatedAt: now.getTime(),
    };
    await database.schedule.put(nextSchedule);

    let gainedXp = 0;
    if (becameDone) {
      gainedXp = 15;
      const pet = (await database.pet.get('singleton')) ?? buildInitialPet(now);
      await database.pet.put({
        ...pet,
        xp: pet.xp + gainedXp,
        lastUpdatedAt: now.getTime(),
      });
    }
    return { schedule: nextSchedule, gainedXp };
  });
}

export async function exportFullBackup(database: PediR1Database = db): Promise<ExportBundleV1> {
  const data = await loadAllData(database);
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    ...data,
  };
}

export async function importFullBackup(
  jsonText: string,
  database: PediR1Database = db
): Promise<{ cardsCount: number; summariesCount: number }> {
  const parsed = JSON.parse(jsonText) as Partial<ExportBundleV1>;
  if (parsed.version !== 1 || !Array.isArray(parsed.cards)) {
    throw new Error('Arquivo de backup inválido. Exporte um arquivo .json do PediR1.');
  }

  const normalizedCards = parsed.cards.map((c) => ({
    ...c,
    fsrs: normalizeFsrsCard(c.fsrs),
  }));
  const logs = Array.isArray(parsed.reviewLogs) ? parsed.reviewLogs : [];
  const summaries = Array.isArray(parsed.summaries) ? parsed.summaries : [];

  await database.transaction(
    'rw',
    [
      database.cards,
      database.reviewLogs,
      database.summaries,
      database.pet,
      database.settings,
      database.schedule,
    ],
    async () => {
      await database.cards.clear();
      await database.reviewLogs.clear();
      await database.summaries.clear();
      if (normalizedCards.length) await database.cards.bulkPut(normalizedCards);
      if (logs.length) await database.reviewLogs.bulkPut(logs);
      if (summaries.length) await database.summaries.bulkPut(summaries);
      if (parsed.pet) await database.pet.put({ ...buildInitialPet(), ...parsed.pet, id: 'singleton' });
      if (parsed.settings) {
        await database.settings.put({ ...buildInitialSettings(), ...parsed.settings, id: 'singleton' });
      }
      if (parsed.schedule && Array.isArray(parsed.schedule.blocks)) {
        await database.schedule.put({
          ...buildInitialSchedule(),
          ...parsed.schedule,
          id: 'singleton',
        });
      }
    }
  );

  return { cardsCount: normalizedCards.length, summariesCount: summaries.length };
}
