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
  computeHydration,
  computePediatricDoses,
  parseWeight,
} from './clinicalData';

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
  it('recalculates Amoxicillin volume dynamically for 250 mg/5 mL vs 400 mg/5 mL without concentration mismatch', () => {
    // 16 kg child -> 50 mg/kg/day = 266.7 mg/dose (8/8h)
    // At 250 mg/5 mL (50 mg/mL): 5.3 mL | At 400 mg/5 mL (80 mg/mL): 3.3 mL
    const d250 = computePediatricDoses(16, '3-5a', { amox: '250', ibu: '100', pred: '3' });
    const d400 = computePediatricDoses(16, '3-5a', { amox: '400', ibu: '100', pred: '3' });
    const amox250 = d250.find((d) => d.id === 'amox')!;
    const amox400 = d400.find((d) => d.id === 'amox')!;

    expect(amox250.primaryDose).toContain('5,3 mL');
    expect(amox400.primaryDose).toContain('3,3 mL');
    expect(amox250.primaryDose).not.toBe(amox400.primaryDose);
  });

  it('blocks Holliday-Segar in newborns (0–28d) and computes exact 100/50/20 for older children', () => {
    const rn = computeHydration(3.2, 'rn');
    expect(rn.applicable).toBe(false);
    expect(rn.neonatalWarning).toContain('NÃO deve ser aplicado');

    const child = computeHydration(14, '3-5a');
    expect(child.applicable).toBe(true);
    expect(child.dailyMl).toBe(1200);
    expect(child.hourlyMl).toBe(50);
  });

  it('never uses Apgar to diagnose asphyxia and reflects 2026 PNI updates', () => {
    const apgar = CLINICAL_SCORES.find((s) => s.id === 'apgar')!;
    const low = apgar.interpret(3);
    expect(low.title.toLowerCase()).not.toContain('asfixia');
    expect(low.conduct).toContain('Reanimação Neonatal (SBP)');

    const allPniText = PNI_2026_MILESTONES.map((m) => `${m.age} ${m.vaccines.join(' ')} ${m.highlight ?? ''}`).join('\n');
    expect(allPniText).toContain('11m29d');
    expect(allPniText).toContain('23m29d');
    expect(allPniText).toContain('Meningocócica C — 2ª dose');
    expect(allPniText).toContain('Meningocócica ACWY');
    expect(allPniText).toContain('Pneumocócica 20');
  });
});

describe('Travas de entrada, frascos e calendário', () => {
  const prefs = { amox: '250', ibu: '100', pred: '3' } as const;
  it('recusa pesos incompletos, fora da faixa e notação científica sem recorrer a um peso padrão', () => {
    for (const value of ['', '2,', '12kg', '1e1', '-2', '0,4', '120,001', '1.2.3']) {
      expect(parseWeight(value)).toBeNull();
    }
    expect(parseWeight(' 3,025 ')).toBe(3.025);
    expect(parseWeight('12.5')).toBe(12.5);
    for (const kg of [NaN, Infinity, -3, 0.49, 121]) {
      expect(() => computeHydration(kg, '1-2a')).toThrow();
      expect(() => computePediatricDoses(kg, '1-2a', prefs)).toThrow();
    }
  });

  it('bloqueia os cálculos gerais em RN e abaixo de 3 kg, sem arredondar o peso para cima', () => {
    expect(computeHydration(2.999,'1-2m').applicable).toBe(false);
    expect(computeHydration(3, '1-2m').applicable).toBe(true);
    expect(computeHydration(3, 'rn').applicable).toBe(false);
    expect(computePediatricDoses(4, 'rn', prefs)).toHaveLength(0);
    expect(computePediatricDoses(2.99,'1-2m',prefs)).toHaveLength(0);
    const young = computePediatricDoses(6,'3-5m',prefs);
    expect(young.find(d => d.id === 'ibuprofeno')?.primaryDose).toContain('bloqueado');
  });

  it('mantém o volume e as duas alternativas de dose coerentes com o frasco selecionado', () => {
    const a = computePediatricDoses(12, '1-2a', prefs);
    const b = computePediatricDoses(12, '1-2a', { amox:'400', ibu:'50', pred:'1' });
    expect(a.find(d => d.id === 'amox')?.detail).toContain('10,8 mL');
    expect(b.find(d => d.id === 'amox')?.detail).toContain('6,8 mL');
    expect(a.find(d => d.id === 'ibuprofeno')?.primaryDose).toContain('1,20 mL');
    expect(b.find(d => d.id === 'ibuprofeno')?.primaryDose).toContain('2,40 mL');
    expect(a.find(d => d.id === 'prednisolona')?.primaryDose).toContain('4,0 mL');
    expect(b.find(d => d.id === 'prednisolona')?.primaryDose).toContain('12,0 mL');
    expect(a.find(d => d.id === 'dipirona')?.primaryDose).toContain('0,36 mL');
    expect(a.find(d => d.id === 'paracetamol')?.primaryDose).toContain('0,60–0,90 mL');
    expect(a.every(d => !d.primaryDose.includes('gotas'))).toBe(true);
  });

  it('mantém os alertas do Apgar em todas as faixas e o esquema do PNI por idade', () => {
    const apgar = CLINICAL_SCORES.find(s => s.id === 'apgar')!;
    for (let score = 0; score <= 10; score++) {
      expect(apgar.interpret(score).conduct).toContain('não decide o início da reanimação');
      expect(apgar.interpret(score).conduct).toContain('não diagnostica isoladamente asfixia');
    }
    const vaccines = (age: string) => PNI_2026_MILESTONES.find(m => m.age === age)!.vaccines.join(' ');
    for (const age of ['2 meses', '4 meses', '6 meses', '15 meses', '4 anos']) {
      expect(vaccines(age)).toContain('VIP');
    }
    expect(vaccines('3 meses')).toContain('Meningocócica C');
    expect(vaccines('5 meses')).toContain('Meningocócica C');
    expect(vaccines('12 meses')).toContain('Meningocócica ACWY');
    expect(vaccines('2 meses')).toContain('VPC20');
    expect(vaccines('4 meses')).toContain('VPC10');
    expect(vaccines('12 meses')).toContain('2+1');
  });

  it('calcula corretamente os novos antibióticos (SMX-TMP, Cefalexina, Cefaclor 250/375 e Ceftazidima) com travas de idade', () => {
    const c250 = computePediatricDoses(18, '3-5a', { amox: '250', cefaclor: '250', ibu: '100', pred: '3' });
    const c375 = computePediatricDoses(18, '3-5a', { amox: '250', cefaclor: '375', ibu: '100', pred: '3' });

    // SMX-TMP 18 kg: 6-8 mg/kg/d TMP -> 54-72 mg/dose -> /8 mg/mL = 6,8-9,0 mL 12/12h
    expect(c250.find((d) => d.id === 'smx_tmp')?.primaryDose).toContain('6,8–9,0 mL');
    // Cefalexina 18 kg @ 50 mg/kg/d = 225 mg/dose 6/6h -> /50 = 4,5 mL
    expect(c250.find((d) => d.id === 'cefalexina')?.primaryDose).toContain('4,5 mL');
    // Cefaclor 18 kg @ 20 mg/kg/d = 120 mg/dose 8/8h -> 2,4 mL (250/5) vs 1,6 mL (375/5)
    expect(c250.find((d) => d.id === 'cefaclor')?.primaryDose).toContain('2,4 mL');
    expect(c375.find((d) => d.id === 'cefaclor')?.primaryDose).toContain('1,6 mL');
    // Ceftazidima 18 kg @ 100 mg/kg/d 8/8h = 600 mg EV 8/8h
    expect(c250.find((d) => d.id === 'ceftazidima')?.primaryDose).toContain('600 mg');

    // Bloqueio em < 3 meses (1-2m) para SMX-TMP e Ceftazidima
    const infant = computePediatricDoses(4.5, '1-2m', prefs);
    expect(infant.find((d) => d.id === 'smx_tmp')?.primaryDose).toContain('bloqueado');
    expect(infant.find((d) => d.id === 'ceftazidima')?.primaryDose).toContain('bloqueado');
  });

  it('inclui Antifúngicos e Antiparasitários com equivalência do benzoilmetronidazol e travas de peso/idade', () => {
    const child = computePediatricDoses(20, '6-11a', prefs);
    expect(child.find((d) => d.id === 'fluconazol')?.category).toBe('Antifúngicos');
    expect(child.find((d) => d.id === 'fluconazol')?.primaryDose).toContain('120 mg');
    expect(child.find((d) => d.id === 'nistatina')?.category).toBe('Antifúngicos');
    expect(child.find((d) => d.id === 'ivermectina')?.category).toBe('Antiparasitários');
    expect(child.find((d) => d.id === 'ivermectina')?.primaryDose).toContain('½ comprimido');
    // Benzoilmetronidazol 40 mg/mL = 25 mg/mL base -> 20 kg @ 15 mg/kg/d = 100 mg/dose -> 4,0 mL
    expect(child.find((d) => d.id === 'metronidazol')?.primaryDose).toContain('4,0 mL');
    // Nitazoxanida 20 kg @ 7,5 mg/kg/dose = 150 mg / 20 mg/mL = 7,5 mL
    expect(child.find((d) => d.id === 'nitazoxanida')?.primaryDose).toContain('7,5 mL');

    // Bloqueios de segurança: Ivermectina < 15 kg; Miconazol < 6m; Nitazoxanida e Albendazol < 1a
    const toddler12kg = computePediatricDoses(12, '1-2a', prefs);
    expect(toddler12kg.find((d) => d.id === 'ivermectina')?.primaryDose).toContain('bloqueado');

    const baby5m = computePediatricDoses(7, '3-5m', prefs);
    expect(baby5m.find((d) => d.id === 'miconazol_oral')?.primaryDose).toContain('bloqueado');
    expect(baby5m.find((d) => d.id === 'nitazoxanida')?.primaryDose).toContain('bloqueado');
    expect(baby5m.find((d) => d.id === 'albendazol')?.primaryDose).toContain('bloqueado');
    expect(baby5m.find((d) => d.id === 'nistatina')?.primaryDose).toContain('1–2 mL');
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
