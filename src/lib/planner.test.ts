import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PediR1Database, exportFullBackup, importFullBackup, loadAllData, savePlanner } from './db';
import {
  carryGoal, changeMonth, checkRoutine, emptyPlanner, gap, isPlanned, lighterDay, monthDays,
  priorities, sortedTasks, validPlanner, withoutEntry, type Task, type Routine, type Goal, type Note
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
    const book: Note = { kind: 'note', id: 'b', title: 'Quarta Asa', area: 'Livros', text: '',
      pinned: false, checklist: [], rating: 5, status: 'Terminado', image: 'https://covers.openlibrary.org/b/id/1-M.jpg' };
    expect(validPlanner({ ...emptyPlanner(), entries: [book] })).toBe(true);
    expect(validPlanner({ ...emptyPlanner(), entries: [{ ...book, rating: 6 }] })).toBe(false);
    expect(validPlanner({ ...emptyPlanner(), entries: [{ ...book, status: 'Lendo' }] })).toBe(true);
    expect(validPlanner({ ...emptyPlanner(), entries: [{ ...book, image: 'http://exemplo.com/capa.jpg' }] })).toBe(false);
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
});
