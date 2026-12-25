import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { WEEKDAYS } from '../types';
import type { ExportBundleV1, ReviewLogEntry, StudyCard } from '../types';
import {
  PediR1Database,
  exportFullBackup,
  importFullBackup,
  loadAllData,
  recordCardReview,
  saveScheduleState,
  toggleScheduleBlock,
  undoCardReview,
} from './db';
import { buildInitialSchedule, buildSeedCards } from './seedData';
import { computeRealStats, createNewFsrsCard, toLocalDateKey } from './fsrsEngine';
import { blockPlan, dateOfDay, reviewPlan, rollSchedule, shiftDay } from './studyPlan';

const monday = '2026-12-28';
const local = (key: string) => new Date(key + 'T12:00:00');
const now = local(monday);
const initial = () => rollSchedule(buildInitialSchedule(now), monday);
const card = buildSeedCards(now)[0];
const queue = (count: number, overdue: number): StudyCard[] =>
  Array.from({ length: count }, (_, i) => ({
    ...card,
    id: 'card' + i,
    fsrs: createNewFsrsCard(local(shiftDay(monday, i < overdue ? -1 : 0))),
  }));

describe('Retomada de blocos', () => {
  it('não inventa atrasos antes da primeira abertura nem conta blocos futuros', () => {
    const legacy = buildInitialSchedule();
    legacy.blocks[0].done = true;
    const plan = blockPlan(legacy, '2026-12-31');
    expect(plan.total).toBe(2);
    expect(plan.pending).toHaveLength(0);
    expect(rollSchedule(legacy, plan.today).blocks[0].done).toBe(true);
    const sunday = blockPlan(legacy, '2027-01-03');
    expect(sunday.percent).toBeNull();
    expect(sunday.todayBlocks).toHaveLength(0);
  });

  it('prioriza o atraso mais antigo sem lotar o plantão ou a folga', () => {
    const schedule = initial();
    schedule.blocks[0].done = true;
    const tuesday = blockPlan(schedule, '2026-12-29');
    expect(tuesday).toMatchObject({ done: 1, total: 3, percent: 33 });
    expect(tuesday.pending.map((b) => b.id)).toEqual(['sch_seg_2']);
    expect(tuesday.todayBlocks.map((b) => b.id)).toEqual(['sch_ter_2']);
    expect(tuesday.recovery[0].date).toBe('2026-12-30');
    const wed = blockPlan(schedule, '2026-12-30');
    expect(wed.recovery.map((r) => r.date)).toEqual(['2026-12-30', '2026-12-31']);
    expect(wed.todayBlocks).toHaveLength(3);
    expect(blockPlan(schedule, '2027-01-03').recovery[0].date).toBe('2027-01-04');
  });

  it('mantém o saldo por várias semanas offline, inclusive na virada do ano, sem duplicar', () => {
    const schedule = initial();
    schedule.blocks[1].done = true;
    const next = rollSchedule(schedule, '2027-01-11');
    expect(next.periodStart).toBe('2027-01-11');
    expect(next.backlog).toHaveLength(19);
    expect(new Set(next.backlog?.map((b) => b.id)).size).toBe(19);
    expect(next.blocks.every((b) => !b.done)).toBe(true);
    expect(rollSchedule(next, '2027-01-13')).toBe(next);
    expect(next).toEqual(rollSchedule(rollSchedule(schedule, '2027-01-04'), '2027-01-11'));
    const plan = blockPlan(next, '2027-01-11');
    expect(plan.recovery).toHaveLength(4);
    expect(plan.remaining).toBe(15);
    expect(plan.total).toBe(21);
    expect(plan.pending[0].originalDate).toBe(monday);
  });

  it('não cria faltas para blocos inseridos depois da data nem dias marcados como folga', () => {
    const schedule = initial();
    schedule.blocks[0].startsOn = '2026-12-31';
    schedule.dayModes.ter = 'off';
    expect(blockPlan(schedule, '2026-12-30').pending.map((b) => b.id)).toEqual(['sch_seg_2']);
    expect(rollSchedule(schedule, '2027-01-04').backlog).toHaveLength(8);
  });

  it('não entra em loop nem descarta o saldo quando não há dia de estudo', () => {
    const schedule = rollSchedule(initial(), '2027-01-04');
    for (const { key } of WEEKDAYS) schedule.dayModes[key] = 'off';
    const plan = blockPlan(schedule, '2027-01-05');
    expect(plan.remaining).toBe(10);
    expect(plan.recovery).toHaveLength(0);
    expect(plan.todayBlocks).toHaveLength(0);
    expect(dateOfDay('2027-01-03', 'seg')).toBe(monday);
  });
});

describe('Meta de cards e qualidade das respostas', () => {
  it('ajusta a meta ao atraso real, respeita o teto e deixa datas futuras intactas', () => {
    const cards = queue(60, 12);
    cards.push({ ...card, fsrs: createNewFsrsCard(local('2026-12-29')) });
    const original = structuredClone(cards);
    expect(reviewPlan(cards, [], 20, 'study', now)).toMatchObject({ target: 24, extra: 4, overdue: 12 });
    expect(reviewPlan(cards, [], 20, 'shift', now)).toMatchObject({ target: 10, extra: 0 });
    expect(reviewPlan(cards, [], 30, 'off', now)).toMatchObject({ target: 10, extra: 0 });
    expect(reviewPlan(queue(100, 100), [], 20, 'study', now).target).toBe(30);
    expect(reviewPlan(queue(2, 2), [], 20, 'study', now).target).toBe(2);
    expect(reviewPlan(cards.slice(-1), [], 20, 'study', now)).toMatchObject({ target: 0, percent: null });
    expect(cards).toEqual(original);
  });

  it('conta cada card uma vez na meta, todas as respostas nos acertos e ignora logs futuros', () => {
    const cards = queue(40, 4);
    const entry: ReviewLogEntry = {
      cardId: cards[0].id,
      id: 'r1',
      correct: false,
      rating: 'again',
      deck: card.deck,
      stateBefore: 0,
      dueBefore: cards[0].fsrs.due.getTime(),
      reviewedAt: now.getTime() - 1000,
      nextDueAt: now.getTime(),
    };
    const logs: ReviewLogEntry[] = [
      entry,
      {
        ...entry,
        id: 'r2',
        correct: true,
        rating: 'good',
        dueBefore: now.getTime(),
      },
      { ...entry, id: 'r3', cardId: 'future', reviewedAt: now.getTime() + 1000 },
    ];
    const before = reviewPlan(cards, [], 20, 'study', now);
    cards[0].fsrs.due = local('2027-01-03');
    expect(reviewPlan(cards, logs, 20, 'study', now)).toMatchObject({
      completed: 1,
      target: before.target,
      extra: 2,
      overdue: 3,
    });
    expect(computeRealStats(logs, now)).toMatchObject({ reviewedToday: 2, retention30d: 50 });
  });
});

let db: PediR1Database;
const fresh = async () => {
  db = new PediR1Database('plan_' + Math.random());
  return loadAllData(db, now);
};
afterEach(async () => {
  if (db?.isOpen()) await db.delete();
});

describe('Transações e compatibilidade do plano', () => {
  it('recalcula o aproveitamento e não repete a recompensa nem repõe outro bloco no mesmo dia', async () => {
    await fresh();
    const today = '2027-01-04';
    const date = local(today);
    const { schedule } = await loadAllData(db, date);
    const plan = blockPlan(schedule, today);
    const id = plan.recovery[0].block.id;
    const result = await toggleScheduleBlock(id, db, date);
    const updated = blockPlan(result.schedule, today);
    expect(updated.recovery.filter((r) => r.date === today)).toHaveLength(1);
    expect(updated).toMatchObject({ done: 1, total: 12, percent: 8 });
    expect(updated.pending).toHaveLength(9);
    expect(result.gainedXp).toBe(15);
    await toggleScheduleBlock(id, db, date);
    expect((await toggleScheduleBlock(id, db, date)).gainedXp).toBe(0);
    expect((await loadAllData(db, date)).pet.xp).toBe(15);
    await expect(saveScheduleState(schedule, db)).rejects.toThrow('mudou');
    expect((await loadAllData(db, local('2027-01-11'))).schedule.backlog).toHaveLength(19);
  });

  it('alinha o bônus ao alvo adaptado e o desfazer preserva mudanças posteriores', async () => {
    const data = await fresh();
    await db.cards.clear();
    const cards = queue(18, 6);
    await db.cards.bulkAdd(cards);
    await db.settings.update('singleton', { dailyGoal: 10 });
    for (const c of cards.slice(0, 11)) {
      expect((await recordCardReview(c.id, 'easy', db, now)).hitDailyGoalBonus).toBe(false);
    }
    const review = await recordCardReview(cards[11].id, 'good', db, now);
    expect(review.hitDailyGoalBonus).toBe(true);
    await toggleScheduleBlock(data.schedule.blocks[0].id, db, now);
    await db.cards.update(cards[11].id, { front: 'Minha edição' });
    await db.settings.update('singleton', { theme: 'dark' });
    await undoCardReview(review.undo, db);
    const undone = await loadAllData(db, now);
    expect(undone.pet).toMatchObject({ xp: 11 * 20 + 15, coffees: 0 });
    expect(undone.settings).toMatchObject({ theme: 'dark', lastGoalBonusDate: null });
    expect(undone.cards.find((c) => c.id === cards[11].id)?.front).toBe('Minha edição');
    expect(undone.reviewLogs).toHaveLength(11);
    expect((await recordCardReview(cards[11].id, 'good', db, now)).hitDailyGoalBonus).toBe(true);
    expect((await recordCardReview(cards[12].id, 'good', db, now)).hitDailyGoalBonus).toBe(false);
    expect((await db.pet.get('singleton'))?.coffees).toBe(1);
  });

  it('restaura backups com e sem cronograma e rejeita dados inválidos antes de substituir o banco', async () => {
    await fresh();
    const bundle = await exportFullBackup(db);
    delete bundle.schedule;
    await importFullBackup(JSON.stringify(bundle), db);
    const saved = await exportFullBackup(db);
    expect(saved.schedule?.periodStart).toBe(toLocalDateKey(new Date()));
    for (const corrupt of [
      { version: 1, cards: [] },
      { ...bundle, cards: [bundle.cards[0], bundle.cards[0]] },
      { ...bundle, cards: [{ ...bundle.cards[0], fsrs: { ...card.fsrs, due: 'invalid' } }] },
      { ...saved, schedule: { ...saved.schedule, periodStart: '2026-02-31' } },
      { ...bundle, settings: { ...bundle.settings, dailyGoal: 0 } },
    ]) {
      await expect(importFullBackup(JSON.stringify(corrupt), db)).rejects.toThrow('inválido');
    }
    const result = await loadAllData(db);
    expect(result.cards).toEqual(saved.cards);
    expect(result.schedule).toEqual(saved.schedule);
  });

  it('preserva datas FSRS e blocos recuperados no JSON v1', async () => {
    await fresh();
    const date = new Date();
    const today = toLocalDateKey(date);
    const previous = rollSchedule(buildInitialSchedule(), shiftDay(dateOfDay(today, 'seg'), -7));
    await db.schedule.put(previous);
    const { schedule, cards } = await loadAllData(db, date);
    await toggleScheduleBlock(schedule.backlog![0].id, db, date);
    await recordCardReview(cards[0].id, 'good', db, date);
    const json = JSON.stringify(await exportFullBackup(db));
    const before = JSON.parse(json) as ExportBundleV1;
    await db.schedule.clear();
    await importFullBackup(json, db);
    const after = await loadAllData(db);
    expect(after.schedule).toEqual(before.schedule);
    expect(after.cards[0].fsrs.due).toBeInstanceOf(Date);
    expect(after.reviewLogs).toEqual(before.reviewLogs);
    expect(after.schedule.backlog?.[0].done).toBe(true);
  });
});
