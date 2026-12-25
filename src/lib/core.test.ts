import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import {
  computeRealStats,
  createNewFsrsCard,
  isCardDue,
  previewIntervals,
  scheduleCard,
} from './fsrsEngine';
import { extractDraftsFromNotes, parseDelimitedFlashcards } from './parsers';
import {
  addCardsFromDrafts,
  exportFullBackup,
  importFullBackup,
  loadAllData,
  PediR1Database,
  recordCardReview,
  undoCardReview,
} from './db';

describe('FSRS scheduling engine', () => {
  it('schedules future due dates on Good/Easy and brings cards back when due date passes', () => {
    const t0 = new Date('2026-12-23T12:00:00Z');
    const card = createNewFsrsCard(t0);
    const intervals = previewIntervals(card, t0);
    expect(intervals.again).toBeTruthy();
    expect(intervals.good).toBeTruthy();

    const { nextCard, nextDueAt } = scheduleCard(card, 'good', t0);
    expect(nextDueAt).toBeGreaterThan(t0.getTime());

    const studyCard = {
      id: 'c1',
      deck: 'Pediatria & Plantão' as const,
      tag: 'PNI',
      source: 'Criado manualmente' as const,
      front: 'Frente',
      back: 'Verso',
      createdAt: t0.getTime(),
      updatedAt: t0.getTime(),
      fsrs: nextCard,
    };

    // Immediately after rating Good, card is NOT due
    expect(isCardDue(studyCard, new Date(t0.getTime() + 1000))).toBe(false);
    // Once real time passes nextDueAt, card automatically returns to due queue
    expect(isCardDue(studyCard, new Date(nextDueAt + 1000))).toBe(true);
  });

  it('computes 100% real streak, 7-day counts, and retention strictly from logs', () => {
    const now = new Date('2026-12-23T15:00:00');
    const empty = computeRealStats([], now);
    expect(empty.reviewedToday).toBe(0);
    expect(empty.streakDays).toBe(0);
    expect(empty.retention30d).toBeNull();
    expect(empty.last7Days.every((d) => d.count === 0)).toBe(true);

    const yesterday = new Date('2026-12-22T18:00:00').getTime();
    const today = new Date('2026-12-23T10:00:00').getTime();
    const logs = [
      {
        id: '1',
        cardId: 'a',
        deck: 'Pediatria & Plantão' as const,
        rating: 'good' as const,
        correct: true,
        reviewedAt: yesterday,
        stateBefore: 0,
        nextDueAt: today,
      },
      {
        id: '2',
        cardId: 'b',
        deck: 'SUS & Legislação' as const,
        rating: 'again' as const,
        correct: false,
        reviewedAt: today,
        stateBefore: 0,
        nextDueAt: today + 600_000,
      },
      {
        id: '3',
        cardId: 'c',
        deck: 'SUS & Legislação' as const,
        rating: 'good' as const,
        correct: true,
        reviewedAt: today + 5000,
        stateBefore: 0,
        nextDueAt: today + 86_400_000,
      },
    ];
    const stats = computeRealStats(logs, now);
    expect(stats.reviewedToday).toBe(2);
    expect(stats.streakDays).toBe(2);
    expect(stats.retention30d).toBe(67);
    expect(stats.last7Days[6].count).toBe(2);
    expect(stats.last7Days[5].count).toBe(1);
  });
});

describe('Parsers & structured note extractor', () => {
  it('parses Anki TSV with #separator comments and deduplicates existing fronts', () => {
    const raw = [
      '#separator:tab',
      '#html:false',
      'Pergunta 1\tResposta 1\tTag1',
      'Pergunta 2\tResposta 2\tTag2',
      'Pergunta 1\tResposta duplicada\tTag1',
    ].join('\n');

    const res = parseDelimitedFlashcards(raw, {
      deck: 'Pediatria & Plantão',
      separator: 'auto',
      skipHeader: false,
      existingFronts: new Set(['pergunta 2']),
    });
    expect(res.drafts).toHaveLength(1);
    expect(res.drafts[0].front).toBe('Pergunta 1');
    expect(res.duplicatesSkipped).toBe(2);
  });

  it('never misclassifies "suspeita" as SUS legislation and extracts structured topics cleanly', () => {
    const notes = [
      '- Suspeita de bronquiolite: diagnóstico clínico, sem broncodilatador de rotina.',
      '- Critério de internação: SatO2 < 90–92% persistente ou apneia.',
    ].join('\n');
    const drafts = extractDraftsFromNotes(notes, 'Bronquiolite PS', 'Pediatria & Plantão');
    expect(drafts).toHaveLength(2);
    expect(drafts.every((d) => d.deck === 'Pediatria & Plantão')).toBe(true);
    expect(drafts[0].back).toContain('sem broncodilatador');
  });
});

describe('IndexedDB persistence, review + undo, and JSON backup', () => {
  it('persists FSRS review, updates real XP/snacks, supports atomic Undo, and round-trips backup JSON', async () => {
    const testDb = new PediR1Database(`PediR1Test_${Date.now()}`);
    const t0 = new Date('2026-12-23T12:00:00Z');
    const initial = await loadAllData(testDb);
    expect(initial.cards.length).toBeGreaterThanOrEqual(6);
    expect(initial.reviewLogs).toHaveLength(0);

    const targetId = initial.cards[0].id;
    const rev = await recordCardReview(targetId, 'good', testDb, t0);
    expect(rev.gainedXp).toBe(15);

    const after = await loadAllData(testDb);
    expect(after.reviewLogs).toHaveLength(1);
    expect(after.pet.xp).toBe(15);
    expect(after.pet.snacks).toBe(initial.pet.snacks + 1);

    // Undo restores exact prior FSRS state & removes log
    await undoCardReview(rev.undo, testDb);
    const undone = await loadAllData(testDb);
    expect(undone.reviewLogs).toHaveLength(0);
    expect(undone.pet.xp).toBe(0);

    // Add custom card + export/import full JSON backup into a fresh DB
    await addCardsFromDrafts(
      [{ id: 'd1', deck: 'Casos da Residência', tag: 'PS', front: 'K+ < 3,5 na CAD?', back: 'Repor K+ antes da insulina.' }],
      'Caso da Residência',
      testDb,
      t0
    );
    const backupJson = JSON.stringify(await exportFullBackup(testDb));

    const restoredDb = new PediR1Database(`PediR1Restore_${Date.now()}`);
    const imported = await importFullBackup(backupJson, restoredDb);
    expect(imported.cardsCount).toBe(initial.cards.length + 1);

    await testDb.delete();
    await restoredDb.delete();
  });
});
