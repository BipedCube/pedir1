import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { buildInitialPet, buildInitialSettings, buildSeedCards } from './seedData';
import { describe, expect, it } from 'vitest';
import {
  computeRealStats,
  createNewFsrsCard,
  isCardDue,
  previewIntervals,
  scheduleCard,
} from './fsrsEngine';
import { extractDraftsFromNotes, parseDelimitedFlashcards, exportCardsToCsv, exportCardsToAnkiTxt } from './parsers';
import {
  addCardsFromDrafts,
  exportFullBackup,
  importFullBackup,
  loadAllData,
  PediR1Database,
  recordCardReview,
  toggleScheduleBlock,
  undoCardReview,
} from './db';
import {
  CLINICAL_SCORES,
  PNI_2026_MILESTONES,
  checkWeightAgePlausibility,
  computeHydration,
  computePalsReference,
  computePediatricDoses,
  parseAge,
  parseWeight,
  type PatientAge,
} from './clinicalData';

const age = (value: number, unit: PatientAge['unit']): PatientAge => ({ value, unit });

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

    expect(isCardDue(studyCard, new Date(t0.getTime() + 1000))).toBe(false);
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

    await undoCardReview(rev.undo, testDb);
    const undone = await loadAllData(testDb);
    expect(undone.reviewLogs).toHaveLength(0);
    expect(undone.pet.xp).toBe(0);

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

  it('persists weekly schedule toggle with +15 XP and includes schedule in JSON backup', async () => {
    const testDb = new PediR1Database(`PediR1ScheduleTest_${Date.now()}`);
    const initial = await loadAllData(testDb);
    expect(initial.schedule.blocks.length).toBeGreaterThan(5);
    const firstBlockId = initial.schedule.blocks[0].id;

    const toggled = await toggleScheduleBlock(firstBlockId, testDb);
    expect(toggled.gainedXp).toBe(15);
    expect(toggled.schedule.blocks[0].done).toBe(true);

    const backupJson = JSON.stringify(await exportFullBackup(testDb));
    const restoredDb = new PediR1Database(`PediR1ScheduleRestore_${Date.now()}`);
    await importFullBackup(backupJson, restoredDb);
    const restored = await loadAllData(restoredDb);
    expect(restored.schedule.blocks[0].done).toBe(true);

    await testDb.delete();
    await restoredDb.delete();
  });
});

describe('Clinical Pocket safety rules (PNI 2026 & SBP)', () => {
  const prefs = { amox: '250', ibu: '100', pred: '3' } as const;

  it('recalculates Amoxicillin volume dynamically for 250 mg/5 mL vs 400 mg/5 mL without concentration mismatch', () => {
    const d250 = computePediatricDoses(16, age(4, 'years'), { amox: '250', ibu: '100', pred: '3' });
    const d400 = computePediatricDoses(16, age(4, 'years'), { amox: '400', ibu: '100', pred: '3' });
    const amox250 = d250.find((d) => d.id === 'amox')!;
    const amox400 = d400.find((d) => d.id === 'amox')!;

    expect(amox250.primaryDose).toContain('5,3 mL');
    expect(amox400.primaryDose).toContain('3,3 mL');
    expect(amox250.primaryDose).not.toBe(amox400.primaryDose);
  });

  it('blocks Holliday-Segar in newborns (0–28d) while keeping MS Plano B/C volumes available', () => {
    const rn = computeHydration(3.2, age(10, 'days'));
    expect(rn.applicable).toBe(false);
    expect(rn.neonatalWarning).toContain('NÃO deve ser aplicado');
    expect(rn.planoBMinMl).toBe(160);
    expect(rn.planoCFase1Ml).toBe(96);
    expect(rn.planoCFase2Ml).toBe(224);
    expect(rn.planoCCardioStartMl).toBe(32);

    const child = computeHydration(14, age(3, 'years'));
    expect(child.applicable).toBe(true);
    expect(child.dailyMl).toBe(1200);
    expect(child.hourlyMl).toBe(50);
  });

  it('checks weight-for-age plausibility to catch typos like 120 kg for a 2-year-old', () => {
    expect(checkWeightAgePlausibility(120, age(2, 'years')).plausible).toBe(false);
    expect(checkWeightAgePlausibility(12, age(2, 'years')).plausible).toBe(true);
    expect(checkWeightAgePlausibility(1.5, age(6, 'years')).plausible).toBe(false);
    expect(checkWeightAgePlausibility(3.2, age(10, 'days')).plausible).toBe(true);
  });

  it('enforces exact age boundaries for Ivermectin, Griseofulvin, Mebendazole, Albendazole, Miconazole, and SMX-TMP', () => {
    // Ivermectin: 4a11m (59m) + 16 kg blocked; 5a0m (60m) + 15 kg allowed; 5a + 14.9 kg blocked
    expect(computePediatricDoses(16, age(59, 'months'), prefs).find((d) => d.id === 'ivermectina')?.primaryDose).toContain('bloqueado');
    expect(computePediatricDoses(15, age(60, 'months'), prefs).find((d) => d.id === 'ivermectina')?.primaryDose).toContain('½ comprimido');
    expect(computePediatricDoses(14.9, age(5, 'years'), prefs).find((d) => d.id === 'ivermectina')?.primaryDose).toContain('bloqueado');

    // Griseofulvin & Mebendazole: blocked at 18m (<24m), allowed at 24m
    const at18m = computePediatricDoses(11, age(18, 'months'), prefs);
    expect(at18m.find((d) => d.id === 'griseofulvina')?.primaryDose).toContain('bloqueado');
    expect(at18m.find((d) => d.id === 'mebendazol')?.primaryDose).toContain('bloqueado');
    expect(at18m.find((d) => d.id === 'albendazol')?.primaryDose).toContain('200 mg');

    const at24m = computePediatricDoses(12, age(24, 'months'), prefs);
    expect(at24m.find((d) => d.id === 'griseofulvina')?.primaryDose).not.toContain('bloqueado');
    expect(at24m.find((d) => d.id === 'mebendazol')?.primaryDose).toContain('5,0 mL');
    expect(at24m.find((d) => d.id === 'albendazol')?.primaryDose).toContain('400 mg');

    // Miconazole exact 6m boundary
    expect(computePediatricDoses(7, age(5, 'months'), prefs).find((d) => d.id === 'miconazol_oral')?.primaryDose).toContain('bloqueado');
    expect(computePediatricDoses(7.5, age(6, 'months'), prefs).find((d) => d.id === 'miconazol_oral')?.primaryDose).toContain('1,25 mL');

    // SMX-TMP, Ceftazidime, Permethrin exact 2m boundary
    const at1m = computePediatricDoses(4.2, age(1, 'months'), prefs);
    expect(at1m.find((d) => d.id === 'smx_tmp')?.primaryDose).toContain('bloqueado');
    expect(at1m.find((d) => d.id === 'ceftazidima')?.primaryDose).toContain('bloqueado');
    expect(at1m.find((d) => d.id === 'permetrina')?.primaryDose).toContain('bloqueado');

    const at2m = computePediatricDoses(5.2, age(2, 'months'), prefs);
    expect(at2m.find((d) => d.id === 'smx_tmp')?.primaryDose).not.toContain('bloqueado');
    expect(at2m.find((d) => d.id === 'ceftazidima')?.primaryDose).not.toContain('bloqueado');
    expect(at2m.find((d) => d.id === 'permetrina')?.primaryDose).toContain('Aplicação tópica');
  });

  it('preserves 2-decimal precision on CPR Epinephrine for small infants and calculates pure PALS reference', () => {
    const infant = computePediatricDoses(3.4, age(2, 'months'), prefs);
    expect(infant.find((d) => d.id === 'adrenalina_rcp')?.primaryDose).toBe('0,34 mL IV/IO');

    expect(computePalsReference(3.2, age(10, 'days'))).toBeNull();
    const pals = computePalsReference(18, age(5, 'years'))!;
    expect(pals.totCuffedLabel).toBe('5,0 mm');
    expect(pals.defibFirstJ).toBe(36);
    expect(pals.defibSecondJ).toBe(72);
    expect(pals.sg10Ml).toBe(36);
  });

  it('supports Apgar minute labels, closes WDF gaps at 30 irpm/120 bpm, and avoids duplicating SCR at 15m PNI', () => {
    const apgar = CLINICAL_SCORES.find((s) => s.id === 'apgar')!;
    expect(apgar.interpret(9, '1º minuto').title).toContain('1º minuto');
    expect(apgar.interpret(3, '5º minuto').title.toLowerCase()).not.toContain('asfixia');
    for (let score = 0; score <= 10; score++) {
      expect(apgar.interpret(score).conduct).toContain('não decide o início da reanimação');
      expect(apgar.interpret(score).conduct).toContain('não diagnostica isoladamente asfixia');
    }

    const wdf = CLINICAL_SCORES.find((s) => s.id === 'wdf')!;
    expect(wdf.criteria.find((c) => c.id === 'rr')?.options[0].label).toContain('≤ 30');
    expect(wdf.criteria.find((c) => c.id === 'hr')?.options[0].label).toContain('≤ 120');

    const pni15m = PNI_2026_MILESTONES.find((m) => m.age === '15 meses')!;
    expect(pni15m.vaccines.filter((v) => v.includes('SCR'))).toHaveLength(1);
    expect(pni15m.vaccines.join(' ')).toContain('Tetraviral');

    const allPniText = PNI_2026_MILESTONES.map((m) => `${m.age} ${m.vaccines.join(' ')} ${m.highlight ?? ''}`).join('\n');
    expect(allPniText).toContain('11m29d');
    expect(allPniText).toContain('23m29d');
    expect(allPniText).toContain('Meningocócica C — 2ª dose');
    expect(allPniText).toContain('Meningocócica ACWY');
    expect(allPniText).toContain('Pneumocócica 20');
  });
});

describe('Travas de entrada, frascos e novos antibióticos/antifúngicos/antiparasitários', () => {
  const prefs = { amox: '250', ibu: '100', pred: '3' } as const;

  it('recusa pesos e idades inválidos sem fallback silencioso', () => {
    for (const value of ['', '2,', '12kg', '1e1', '-2', '0,4', '120,001', '1.2.3']) {
      expect(parseWeight(value)).toBeNull();
    }
    expect(parseWeight(' 3,025 ')).toBe(3.025);
    expect(parseWeight('12.5')).toBe(12.5);
    expect(parseAge('', 'years')).toBeNull();
    expect(parseAge('1.5', 'years')).toBeNull();
    expect(parseAge('19', 'years')).toBeNull();
    expect(parseAge('59', 'months')).toEqual({ value: 59, unit: 'months' });

    for (const kg of [NaN, Infinity, -3, 0.49, 121]) {
      expect(() => computeHydration(kg, age(2, 'years'))).toThrow();
      expect(() => computePediatricDoses(kg, age(2, 'years'), prefs)).toThrow();
    }
  });

  it('bloqueia os cálculos gerais em RN (≤ 28d) e abaixo de 3 kg sem arredondar peso para cima', () => {
    expect(computeHydration(2.999, age(2, 'months')).applicable).toBe(false);
    expect(computeHydration(3, age(2, 'months')).applicable).toBe(true);
    expect(computeHydration(3, age(28, 'days')).applicable).toBe(false);
    expect(computeHydration(3, age(29, 'days')).applicable).toBe(true);
    expect(computePediatricDoses(4, age(28, 'days'), prefs)).toHaveLength(0);
    expect(computePediatricDoses(2.99, age(2, 'months'), prefs)).toHaveLength(0);
    const young = computePediatricDoses(6, age(4, 'months'), prefs);
    expect(young.find((d) => d.id === 'ibuprofeno')?.primaryDose).toContain('bloqueado');
  });

  it('mantém volume, tetos diários e concentrações coerentes com o frasco selecionado', () => {
    const a = computePediatricDoses(12, age(2, 'years'), prefs);
    const b = computePediatricDoses(12, age(2, 'years'), { amox: '400', cefaclor: '375', ibu: '50', pred: '1' });
    expect(a.find((d) => d.id === 'amox')?.detail).toContain('10,8 mL');
    expect(b.find((d) => d.id === 'amox')?.detail).toContain('6,8 mL');
    expect(a.find((d) => d.id === 'ibuprofeno')?.primaryDose).toContain('1,20 mL');
    expect(b.find((d) => d.id === 'ibuprofeno')?.primaryDose).toContain('2,40 mL');
    expect(a.find((d) => d.id === 'prednisolona')?.primaryDose).toContain('4,0 mL');
    expect(b.find((d) => d.id === 'prednisolona')?.primaryDose).toContain('12,0 mL');
    expect(a.find((d) => d.id === 'dipirona')?.primaryDose).toContain('0,36 mL');
    expect(a.find((d) => d.id === 'paracetamol')?.primaryDose).toContain('0,60–0,90 mL');
    expect(a.find((d) => d.id === 'paracetamol')?.detail).toContain('900 mg/dia');
    expect(a.every((d) => !d.primaryDose.includes('gotas'))).toBe(true);
  });

  it('calcula SMX-TMP, Cefalexina, Cefaclor 250/375, Ceftazidima, Fluconazol, Metronidazol (25 mg/mL) e Nitazoxanida', () => {
    const c250 = computePediatricDoses(18, age(5, 'years'), { amox: '250', cefaclor: '250', ibu: '100', pred: '3' });
    const c375 = computePediatricDoses(18, age(5, 'years'), { amox: '250', cefaclor: '375', ibu: '100', pred: '3' });

    expect(c250.find((d) => d.id === 'smx_tmp')?.primaryDose).toContain('6,8–9,0 mL');
    expect(c250.find((d) => d.id === 'cefalexina')?.primaryDose).toContain('4,5 mL');
    expect(c250.find((d) => d.id === 'cefaclor')?.primaryDose).toContain('2,4 mL');
    expect(c375.find((d) => d.id === 'cefaclor')?.primaryDose).toContain('1,6 mL');
    expect(c250.find((d) => d.id === 'ceftazidima')?.primaryDose).toContain('600 mg');

    const child20 = computePediatricDoses(20, age(6, 'years'), prefs);
    expect(child20.find((d) => d.id === 'fluconazol')?.primaryDose).toContain('120 mg');
    expect(child20.find((d) => d.id === 'metronidazol')?.primaryDose).toContain('4,0 mL');
    expect(child20.find((d) => d.id === 'nitazoxanida')?.primaryDose).toContain('7,5 mL');
    expect(child20.find((d) => d.id === 'ivermectina')?.primaryDose).toContain('½ comprimido');
  });
});

describe('Interoperabilidade e migração de dados reais', () => {
  it('lê os próprios arquivos CSV e Anki sem importar o cabeçalho e preserva deck e tag', () => {
    const cards = buildSeedCards();
    cards[0].front = 'Pergunta com "aspas"; ponto e vírgula?';
    for (const text of [exportCardsToCsv(cards), exportCardsToAnkiTxt(cards)]) {
      const parsed = parseDelimitedFlashcards(text, { deck:'Português & RLM', separator:'auto', skipHeader:false });
      expect(parsed.drafts).toHaveLength(cards.length);
      parsed.drafts.forEach((d, i) => {
        const {deck, tag, front, back} = cards[i];
        expect(d).toMatchObject({deck, tag, front, back});
      });
    }
  });

  it('migra banco Dexie v1 sem repetir a carga inicial nem substituir texto personalizado', async () => {
    const name = 'legacy_' + Math.random();
    const old = new Dexie(name);
    old.version(1).stores({
      cards: 'id, deck, createdAt, updatedAt', reviewLogs: 'id, cardId, deck, reviewedAt',
      summaries: 'id, deck, updatedAt', pet: 'id', settings: 'id',
    });
    const selected = buildSeedCards().find(c=>c.id === 'seed_sbp_reanimacao_neo')!;
    selected.tip = 'Anotação da usuária';
    await old.table('cards').put(selected);
    await old.table('settings').put(buildInitialSettings());
    await old.table('pet').put({...buildInitialPet(), xp:124});
    old.close();
    const current = new PediR1Database(name);
    try {
      const data = await loadAllData(current);
      expect(data.cards).toEqual([selected]);
      expect(data.pet.xp).toBe(124);
      expect(data.schedule.periodStart).toBeTruthy();
      expect(data.summaries).toHaveLength(0);
    } finally {
      await current.delete();
    }
  });
});
