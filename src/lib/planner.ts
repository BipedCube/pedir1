import { validSessions, type Session } from './studyLog';
import { validBills, type Bill } from './finances';
import { toLocalDateKey } from './fsrsEngine';
import { dateOfDay, shiftDay } from './studyPlan';

interface Item {
  id: string;
  title: string;
  area: string;
}

export interface Task extends Item {
  kind: 'task';
  type: 'Tarefa' | 'Compromisso' | 'Prova' | 'Revisão' | 'Estudo';
  sessionId?: string;
  date: string;
  start: string;
  end: string;
  priority: boolean;
  done: boolean;
  detail: string;
}

export interface Goal extends Item {
  kind: 'goal';
  period: string; // YYYY or YYYY-MM
  status: 'Em andamento' | 'Concluída' | 'Adiada' | 'Encerrada';
  yearlyId: string;
  detail: string;
}

export interface Note extends Item {
  kind: 'note';
  text: string;
  pinned: boolean;
  checklist: { text: string; done: boolean }[];
  // Campos legados: livros/compras antigos eram Note com area 'Livros'/'Compras'.
  // Continuam aceitos na validação para backups antigos importarem; a migração
  // (migratePlanner) converte para Book/ShoppingList no carregamento.
  image?: string;
  rating?: number;
  status?: BookStatus;
}

export type BookStatus = 'Quero ler' | 'Lendo' | 'Terminado';

export interface Book extends Item {
  kind: 'book';
  text: string; // autor, onde parei, o que achei
  pinned: boolean;
  checklist: { text: string; done: boolean }[];
  image: string; // capa: foto do aparelho (data URL) ou URL https
  rating: number; // avaliação de 0 a 5 estrelas
  status: BookStatus;
}

export interface ShoppingList extends Item {
  kind: 'shopping';
  text: string;
  pinned: boolean;
  checklist: { text: string; done: boolean }[]; // itens riscáveis
}

export interface Routine extends Item {
  kind: 'routine';
  type: 'Hábito' | 'Treino' | 'Desafio';
  from: string;
  until: string;
  days: number[]; // Sunday = 0
  checks: string[];
}

export interface Wish extends Item {
  kind: 'wish';
  image: string;
  year: string;
  priceCents?: number | null; // preço em centavos, sem erro de ponto flutuante
  link?: string;
  priority?: 'Baixa' | 'Média' | 'Alta';
  bought?: boolean;
}

export type Entry = Task | Goal | Note | Book | ShoppingList | Routine | Wish;
export interface Planner {
  id: 'singleton';
  revision: number;
  name: string;
  entries: Entry[];
  bills?: Bill[];
  sessions?: Session[];
}

export function emptyPlanner(): Planner {
  return { id: 'singleton', revision: 0, name: '', entries: [] };
}

export const localDay = (key: string) => new Date(key + 'T12:00:00');
export const weekOf = (key: string) => dateOfDay(key, 'seg');
export const daysFrom = (key: string, count: number) => Array.from({ length: count }, (_, i) => shiftDay(key, i));
export const gap = (from: string, to: string) => Math.round((localDay(to).getTime() - localDay(from).getTime()) / 86400000);

export function changeMonth(key: string, amount: number) {
  const d = localDay(key.slice(0, 7) + '-01');
  d.setMonth(d.getMonth() + amount);
  const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  d.setDate(Math.min(localDay(key).getDate(), end.getDate()));
  return toLocalDateKey(d);
}

export function monthDays(day: string) {
  const first = day.slice(0, 7) + '-01';
  const start = weekOf(first);
  return daysFrom(start, 7 * Math.ceil(gap(start, changeMonth(first, 1)) / 7));
}

export function priorities(tasks: Task[], day: string) {
  const first = weekOf(day);
  const last = shiftDay(first, 6);
  return tasks.filter(t => t.priority && t.date >= first && t.date <= last);
}

export function sortedTasks(entries: Entry[]) {
  return entries.filter((e): e is Task => e.kind === 'task').sort((a, b) =>
    a.date.localeCompare(b.date) || (a.start || '24:00').localeCompare(b.start || '24:00') ||
    Number(b.priority) - Number(a.priority));
}

export function isPlanned(r: Routine, day: string) {
  return day >= r.from && (!r.until || day <= r.until) && r.days.includes(localDay(day).getDay());
}

export function checkRoutine(r: Routine, day: string, today: string): Routine {
  if (day > today || !isPlanned(r, day)) return r;
  return { ...r, checks: r.checks.includes(day) ? r.checks.filter(d => d !== day) : [...r.checks, day] };
}

// Only suggest days. Moving an item always requires a separate action.
export function lighterDay(tasks: Task[], day: string) {
  const days = daysFrom(shiftDay(day, 1), 7);
  const count = (key: string) => tasks.filter(t => !t.done && t.date === key).length;
  return days.sort((a, b) => count(a) - count(b))[0];
}

export function carryGoal(goal: Goal, newId: string): Goal {
  const monthly = goal.period.length === 7;
  const period = monthly ? changeMonth(goal.period + '-01', 1).slice(0, 7) : String(Number(goal.period) + 1);
  return { ...goal, id: newId, period, status: 'Em andamento',
    yearlyId: period.slice(0, 4) === goal.period.slice(0, 4) ? goal.yearlyId : '' };
}

export function withoutEntry(entries: Entry[], remove: Entry): Entry[] {
  return entries.filter(e => e.id !== remove.id).map(e =>
    e.kind === 'goal' && e.yearlyId === remove.id ? { ...e, yearlyId: '' } : e);
}

// Converte dados antigos (livro/compra como Note, wish sem campos novos) para os
// tipos próprios, sem perder nenhum campo. Idempotente: rodar de novo não muda nada.
export function migratePlanner(planner: Planner): Planner {
  let changed = false;
  const entries = planner.entries.map((e): Entry => {
    if (e.kind === 'note' && e.area === 'Livros') {
      changed = true;
      return { kind: 'book', id: e.id, title: e.title, area: e.area, text: e.text,
        pinned: e.pinned, checklist: e.checklist, image: e.image ?? '',
        rating: e.rating ?? 0, status: e.status ?? 'Quero ler' };
    }
    if (e.kind === 'note' && e.area === 'Compras') {
      changed = true;
      return { kind: 'shopping', id: e.id, title: e.title, area: e.area, text: e.text,
        pinned: e.pinned, checklist: e.checklist };
    }
    if (e.kind === 'wish' && (e.priceCents === undefined || e.link === undefined ||
        e.priority === undefined || e.bought === undefined)) {
      changed = true;
      return { ...e, priceCents: e.priceCents ?? null, link: e.link ?? '',
        priority: e.priority ?? 'Média', bought: e.bought ?? false };
    }
    return e;
  });
  return changed ? { ...planner, entries } : planner;
}

const isText = (s: unknown): s is string => typeof s === 'string';
const filled = (s: unknown) => isText(s) && Boolean(s.trim());
const validDay = (key: string) => isText(key) && /^20\d\d-\d\d-\d\d$/.test(key) && toLocalDateKey(localDay(key)) === key;
const validTime = (time: string) => isText(time) && (!time || /^([01]\d|2[0-3]):[0-5]\d$/.test(time));

const validChecklist = (list: unknown) => Array.isArray(list) &&
  list.every(c => filled(c?.text) && typeof c.done === 'boolean');
const validCover = (image: unknown) => image === '' ||
  (isText(image) && image.length <= 500000 &&
    (/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(image) ||
     (image.length <= 500 && /^https:\/\/[^\s]+$/.test(image))));
const validLegacyBookFields = (e: Note) =>
  (e.rating === undefined || (Number.isInteger(e.rating) && e.rating >= 0 && e.rating <= 5)) &&
  (e.status === undefined || ['Quero ler', 'Lendo', 'Terminado'].includes(e.status)) &&
  (e.image === undefined || validCover(e.image));

function validEntry(e: Entry): boolean {
  if (!filled(e?.id) || !filled(e.title) || !filled(e.area)) return false;
  switch (e.kind) {
    case 'task':
      return ['Tarefa', 'Compromisso', 'Prova', 'Revisão', 'Estudo'].includes(e.type) &&
        (e.sessionId === undefined || (filled(e.sessionId) && e.type === 'Revisão')) && validDay(e.date) &&
        validTime(e.start) && validTime(e.end) && (!e.end || (!!e.start && e.end > e.start)) &&
        typeof e.priority === 'boolean' && typeof e.done === 'boolean' && isText(e.detail);
    case 'goal':
      return isText(e.period) && /^20\d\d(-(?:0[1-9]|1[0-2]))?$/.test(e.period) &&
        ['Em andamento', 'Concluída', 'Adiada', 'Encerrada'].includes(e.status) && isText(e.yearlyId) && isText(e.detail);
    case 'note':
    case 'shopping':
      return isText(e.text) && typeof e.pinned === 'boolean' && validChecklist(e.checklist) &&
        (e.kind === 'shopping' || validLegacyBookFields(e));
    case 'book':
      return isText(e.text) && typeof e.pinned === 'boolean' && validChecklist(e.checklist) &&
        Number.isInteger(e.rating) && e.rating >= 0 && e.rating <= 5 &&
        ['Quero ler', 'Lendo', 'Terminado'].includes(e.status) && validCover(e.image);
    case 'routine':
      return ['Hábito', 'Treino', 'Desafio'].includes(e.type) && validDay(e.from) &&
        (e.until === '' || (validDay(e.until) && e.until >= e.from)) &&
        Array.isArray(e.days) && e.days.length > 0 && e.days.every(n => Number.isInteger(n) && n >= 0 && n <= 6) &&
        Array.isArray(e.checks) && e.checks.every(validDay) && new Set(e.checks).size === e.checks.length;
    case 'wish':
      return isText(e.year) && /^20\d\d$/.test(e.year) && isText(e.image) &&
        (!e.image || (e.image.length <= 500000 && /^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(e.image))) &&
        (e.priceCents === undefined || e.priceCents === null ||
          (Number.isSafeInteger(e.priceCents) && e.priceCents >= 0)) &&
        (e.link === undefined || e.link === '' ||
          (isText(e.link) && e.link.length <= 500 && /^https?:\/\/[^\s]+$/.test(e.link))) &&
        (e.priority === undefined || ['Baixa', 'Média', 'Alta'].includes(e.priority)) &&
        (e.bought === undefined || typeof e.bought === 'boolean');
    default: return false;
  }
}

export function validPlanner(p: Planner) {
  if (p?.id !== 'singleton' || (p.sessions !== undefined && !validSessions(p.sessions)) || (p.bills !== undefined && !validBills(p.bills)) || !Number.isSafeInteger(p.revision) || p.revision < 0 ||
      !isText(p.name) || !Array.isArray(p.entries) || !p.entries.every(validEntry)) return false;
  const index = new Map(p.entries.map(e => [e.id, e]));
  const count = new Map<string, number>();
  return index.size === p.entries.length && p.entries.every(e => {
    if (e.kind === 'task' && e.priority) {
      const week = weekOf(e.date);
      const n = (count.get(week) ?? 0) + 1;
      count.set(week, n);
      return n <= 3;
    }
    if (e.kind === 'goal' && e.yearlyId) {
      const parent = index.get(e.yearlyId);
      return e.period.length === 7 && parent?.kind === 'goal' && parent.period === e.period.slice(0, 4);
    }
    return true;
  });
}
