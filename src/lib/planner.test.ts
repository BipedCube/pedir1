import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PediR1Database, exportFullBackup, importFullBackup, loadAllData, savePlanner } from './db';
import {
  carryGoal, changeMonth, checkRoutine, emptyPlanner, gap, isPlanned, lighterDay, monthDays,
  migratePlanner, priorities, sortedTasks, validPlanner, withoutEntry, type Book, type Task, type Routine, type Goal, type Note, type Wish
} from './planner';

const task: Task = {
  kind: 'task', type: 'Tarefa', title: 'Revisar', area: 'Estudos', id: '1',
  date: '2026-12-31', start: '', end: '', done: false, priority: true, detail: ''
};
const habit: Routine = {
  kind: 'routine', id: 'h', title: 'Ler', area: 'Pessoal', type: 'Desafio',
  from: '2026-12-29', until: '2027-01-31', checks: [], days: [2, 4]
};
const goal: Goal = {
  kind: 'goal', id: 'm', title: 'Livros', area: 'Pessoal', period: '2026-12',
  yearlyId: 'y', status: 'Em andamento', detail: ''
};

describe('Planner pessoal', () => {
  it('organiza semanas de segunda a domingo mesmo na virada do ano e em fevereiro bissexto', () => {
    expect(changeMonth('2028-01-31', 1)).toBe('2028-02-29');
    expect(monthDays('2026-12-31').at(-1)).toBe('2027-01-03');
    expect(monthDays('2027-01-01')[0]).toBe('2026-12-28');
    expect(gap('2026-12-31', '2027-01-01')).toBe(1);
  });
  it('ordena por horário, separa semanas e sugere um dia livre sem mover tarefas', () => {
    const tasks = sortedTasks([task, { ...task, start: '10:00', id: '2' }, { ...task, date: '2027-01-01', id: '3' }]);
    expect(tasks[0].id).toBe('2');
    expect(priorities(tasks, '2027-01-03')).toHaveLength(3);
    expect(priorities(tasks, '2027-01-04')).toHaveLength(0);
    expect(lighterDay(tasks, task.date)).toBe('2027-01-02');
    expect(task.date).toBe('2026-12-31');
    expect(validPlanner({ ...emptyPlanner(), entries: [...tasks, { ...task, id: '4' }] })).toBe(false);
  });
  it('conta somente os dias escolhidos e permite desmarcar sem duplicar', () => {
    expect(isPlanned(habit, '2026-12-22')).toBe(false);
    expect(isPlanned(habit, '2026-12-30')).toBe(false);
    expect(isPlanned(habit, '2027-02-02')).toBe(false);
    expect(checkRoutine(habit, '2026-12-31', '2026-12-30')).toBe(habit);
    const done = checkRoutine(habit, '2026-12-31', '2026-12-31');
    expect(done.checks).toEqual(['2026-12-31']);
    expect(checkRoutine(done, '2026-12-31', '2026-12-31')).toEqual(habit);
  });
  it('aceita livro com capa e avaliação de até cinco estrelas e rejeita avaliação fora da faixa', () => {
    const book: Book = { kind: 'book', id: 'b', title: 'Quarta Asa', area: 'Livros', text: '',
      pinned: false, checklist: [], rating: 5, status: 'Terminado', image: 'https://covers.openlibrary.org/b/id/1-M.jpg' };
    expect(validPlanner({ ...emptyPlanner(), entries: [book] })).toBe(true);
    expect(validPlanner({ ...emptyPlanner(), entries: [{ ...book, rating: 6 }] })).toBe(false);
    expect(validPlanner({ ...emptyPlanner(), entries: [{ ...book, status: 'Lendo' }] })).toBe(true);
    expect(validPlanner({ ...emptyPlanner(), entries: [{ ...book, image: 'http://exemplo.com/capa.jpg' }] })).toBe(false);
  });
  it('migra livro, lista de compras e wish antigos sem perder campos, e é idempotente', () => {
    const legacyBook: Note = { kind: 'note', id: 'b', title: 'Quarta Asa', area: 'Livros',
      text: 'Autor(a): Rebecca Yarros', pinned: true, checklist: [{ text: 'cap 1', done: true }],
      rating: 5, status: 'Lendo', image: 'https://covers.openlibrary.org/b/id/1-M.jpg' };
    const legacyList: Note = { kind: 'note', id: 'c', title: 'Mercado', area: 'Compras',
      text: '', pinned: false, checklist: [{ text: 'leite', done: false }] };
    const legacyWish: Wish = { kind: 'wish', id: 'w', title: 'Tênis', area: 'Lazer', image: '', year: '2026' };
    const note: Note = { kind: 'note', id: 'n', title: 'Ideia', area: 'Pessoal', text: 'x', pinned: false, checklist: [] };
    const planner = { ...emptyPlanner(), entries: [legacyBook, legacyList, legacyWish, note] };
    expect(validPlanner(planner)).toBe(true); // backup antigo continua válido
    const migrated = migratePlanner(planner);
    expect(migrated.entries[0]).toEqual({ kind: 'book', id: 'b', title: 'Quarta Asa', area: 'Livros',
      text: 'Autor(a): Rebecca Yarros', pinned: true, checklist: [{ text: 'cap 1', done: true }],
      rating: 5, status: 'Lendo', image: 'https://covers.openlibrary.org/b/id/1-M.jpg' });
    expect(migrated.entries[1]).toEqual({ kind: 'shopping', id: 'c', title: 'Mercado', area: 'Compras',
      text: '', pinned: false, checklist: [{ text: 'leite', done: false }] });
    expect(migrated.entries[2]).toMatchObject({ kind: 'wish', priceCents: null, link: '', priority: 'Média', bought: false });
    expect(migrated.entries[3]).toEqual(note);
    expect(validPlanner(migrated)).toBe(true);
    expect(migratePlanner(migrated)).toBe(migrated);
  });
  it('valida preço, link, prioridade e comprado da wishlist', () => {
    const wish: Wish = { kind: 'wish', id: 'w', title: 'Tênis', area: 'Lazer', image: '', year: '2026',
      priceCents: 4990, link: 'https://loja.exemplo/tenis', priority: 'Alta', bought: true };
    expect(validPlanner({ ...emptyPlanner(), entries: [wish] })).toBe(true);
    expect(validPlanner({ ...emptyPlanner(), entries: [{ ...wish, priceCents: -1 }] })).toBe(false);
    expect(validPlanner({ ...emptyPlanner(), entries: [{ ...wish, priceCents: 49.9 }] })).toBe(false);
    expect(validPlanner({ ...emptyPlanner(), entries: [{ ...wish, link: 'javascript:alert(1)' }] })).toBe(false);
  });
  it('desvincula metas ao trocar de ano e preserva as metas mensais ao excluir a anual', () => {
    expect(carryGoal(goal, 'n')).toMatchObject({ period: '2027-01', yearlyId: '' });
    expect(carryGoal({ ...goal, period: '2026-11' }, 'n')).toMatchObject({ period: '2026-12', yearlyId: 'y' });
    const year = { ...goal, period: '2026', id: 'y', yearlyId: '' };
    expect(withoutEntry([goal, year], year)).toEqual([{ ...goal, yearlyId: '' }]);
  });
});

describe('Persistência do planner', () => {
  let db: PediR1Database;
  beforeEach(() => { db = new PediR1Database('planner-test'); });
  afterEach(async () => { await db.delete(); });
  it('restaura o planner no backup e mantém os dados locais ao ler um arquivo anterior ao planner', async () => {
    const initial = await loadAllData(db);
    const legacy = await exportFullBackup(db);
    delete legacy.planner;
    const saved = await savePlanner({ ...emptyPlanner(), name: 'Teste', entries: [task, habit] }, db);
    const full = await exportFullBackup(db);
    expect(full.planner).toEqual(saved);
    await importFullBackup(JSON.stringify(legacy), db);
    expect(await db.planner.get('singleton')).toEqual(saved);
    await savePlanner({ ...saved, entries: [] }, db);
    await importFullBackup(JSON.stringify(full), db);
    expect((await db.planner.get('singleton'))?.entries).toEqual(saved.entries);
    expect((await loadAllData(db)).cards).toEqual(initial.cards);
  });
  it('rejeita uma cópia desatualizada e um arquivo com data impossível antes de substituir os dados', async () => {
    const saved = await savePlanner({ ...emptyPlanner(), entries: [task] }, db);
    await expect(savePlanner(emptyPlanner(), db)).rejects.toThrow('outra aba');
    const data = await exportFullBackup(db);
    const bad = { ...data, cards: [], planner: { ...saved, entries: [{ ...task, date: '2027-02-29' }] } };
    await expect(importFullBackup(JSON.stringify(bad), db)).rejects.toThrow('inválido');
    expect((await exportFullBackup(db)).planner).toEqual(saved);
    expect(await db.cards.count()).toBe(data.cards.length);
  });
  it('importa backup antigo com livro como nota e grava já migrado', async () => {
    const data = await exportFullBackup(db);
    const old = { ...data, planner: { ...emptyPlanner(), entries: [
      { kind: 'note', id: 'b', title: 'Quarta Asa', area: 'Livros', text: '', pinned: false,
        checklist: [], rating: 4, status: 'Terminado', image: '' },
      { kind: 'wish', id: 'w', title: 'Tênis', area: 'Lazer', image: '', year: '2026' },
    ] } };
    await importFullBackup(JSON.stringify(old), db);
    const stored = await db.planner.get('singleton');
    expect(stored?.entries[0]).toMatchObject({ kind: 'book', rating: 4, status: 'Terminado' });
    expect(stored?.entries[1]).toMatchObject({ kind: 'wish', bought: false, priority: 'Média' });
    expect(validPlanner(stored!)).toBe(true);
  });
});
