import { intervals, makeReviews } from './studyLog';
import { localDay, sortedTasks, type Entry, type Task } from './planner';
import { toLocalDateKey } from './fsrsEngine';

export const model = 'data;area;assunto;hora;revisoes';
export const example = '15/01/2027;Pediatria;Neonatologia;14:00;1 7 15 30';

function cells(line: string, sep: string) {
  const values: string[] = [];
  let quote = false;
  let part = '';
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') {
      if (quote && line[i+1] === '"') { part += '"'; i++; }
      else quote = !quote;
    } else if (line[i] === sep && !quote) {
      values.push(part.trim()); part = '';
    } else part += line[i];
  }
  if (quote) return [];
  return [...values, part.trim()];
}

export function parseSchedule(text: string, entries: Entry[]) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
  const header = lines.shift()?.trim().toLowerCase() ?? '';
  const sep = header.includes('\t') ? '\t' : header.includes(';') ? ';' : ',';
  const normalized = cells(header, sep).join(';').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (normalized !== model) throw new Error('Use a primeira linha do modelo com as cinco colunas.');
  if (!lines.length || lines.length > 1000) throw new Error('Inclua entre 1 e 1.000 linhas de estudo.');
  const result: Task[] = [];
  const seen = new Set(sortedTasks(entries).map(t => t.id));
  const key = (t: Task) => JSON.stringify([t.date, t.area, t.title, t.start].map(s => s.trim().toLowerCase()));
  const known = new Set(sortedTasks(entries).map(key));
  let skipped = 0;
  for (const [i, line] of lines.entries()) {
    const values = cells(line, sep);
    const [raw, area, topic, time, plan] = values;
    const date = raw?.replace(/^(\d\d)\/(\d\d)\/(20\d\d)$/, '$3-$2-$1');
    const days = plan ? intervals(plan) : [];
    if (values.length !== 5 || !area || !topic || !/^20\d\d-\d\d-\d\d$/.test(date) ||
        toLocalDateKey(localDay(date)) !== date || (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) ||
        (plan && !days.length)) throw new Error('Confira a linha ' + (i + 2) + '. Verifique a data, a hora e os intervalos.');
    const id = 'import/' + JSON.stringify([date, area, topic, time].map(s => s.toLowerCase()));
    const study: Task = { kind: 'task', id, title: topic, area, date, type: 'Estudo', start: time, end: '', detail: '', done: false, priority: false };
    if (seen.has(id) || known.has(key(study))) { skipped++; continue; }
    const reviews = makeReviews({ id, area, topic, date, minutes: 0, questions: 0, cards: 0 }, days);
    for (const item of [study, ...reviews]) {
      if (seen.has(item.id) || known.has(key(item))) { skipped++; continue; }
      seen.add(item.id);
      known.add(key(item));
      result.push(item);
    }
  }
  return { rows: sortedTasks(result), skipped };
}
