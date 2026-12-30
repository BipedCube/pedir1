import type { Entry, Task } from './planner';
import { toLocalDateKey } from './fsrsEngine';
import { shiftDay } from './studyPlan';

export interface Session {
  id: string;
  date: string;
  area: string;
  topic: string;
  minutes: number;
  questions: number;
  cards: number;
}

const natural = (n: number) => Number.isSafeInteger(n) && n >= 0 && n <= 999999;
export function validSessions(rows: Session[]) {
  return Array.isArray(rows) && rows.every(s =>
    typeof s?.id === 'string' && !!s.id.trim() && typeof s.area === 'string' && !!s.area.trim() &&
    typeof s.topic === 'string' && typeof s.date === 'string' && /^20\d\d-\d\d-\d\d$/.test(s.date) &&
    toLocalDateKey(new Date(s.date + 'T12:00:00')) === s.date &&
    natural(s.minutes) && s.minutes <= 1440 && natural(s.questions) && natural(s.cards)) &&
    new Set(rows.map(s => s.id)).size === rows.length;
}

export function intervals(value: string) {
  const days = value.trim().split(/[,;\s]+/).map(Number);
  if (!days.length || days.length > 20 || days.some(n => !Number.isInteger(n) || n < 1 || n > 3650)) return [];
  return [...new Set(days)].sort((a,b) => a - b);
}

export function summaries(sessions: Session[]) {
  return sessions.reduce((total, s) => ({
    minutes: total.minutes + s.minutes, questions: total.questions + s.questions, cards: total.cards + s.cards,
  }), { minutes: 0, questions: 0, cards: 0 });
}

export function duration(minutes: number) {
  return minutes < 60 ? minutes + ' min' : Math.floor(minutes / 60) + 'h' + (minutes % 60 ? ' ' + (minutes % 60) + ' min' : '');
}

export function makeReviews(s: Session, days: number[]): Task[] {
  return days.map((offset, i) => ({
    kind: 'task', type: 'Revisão', id: s.id + '/' + offset, sessionId: s.id, area: s.area,
    title: 'Revisão ' + (i + 1) + ' · ' + (s.topic || s.area),
    date: shiftDay(s.date, offset), start: '', end: '', priority: false, done: false, detail: '',
  }));
}

export function reschedule(entries: Entry[], current: Task, date: string, following: boolean): Entry[] {
  const distance = Math.round((Date.parse(date) - Date.parse(current.date)) / 86400000);
  return entries.map(e => {
    if (e.id === current.id) return { ...current, date };
    if (following && current.sessionId && e.kind === 'task' && e.sessionId === current.sessionId &&
        !e.done && e.date >= current.date) return { ...e, date: shiftDay(e.date, distance) };
    return e;
  });
}
