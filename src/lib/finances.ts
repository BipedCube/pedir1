import { toLocalDateKey } from './fsrsEngine';

export type BillType = 'Cartão' | 'Despesa' | 'Receita';
export interface Payment {
  date: string;
  cents: number | null;
  paid: boolean;
}
export interface Bill {
  id: string;
  title: string;
  type: BillType;
  first: string;
  monthly: boolean;
  until: string; // Last included month, or blank
  lead: number;
  amount: number | null; // Default for fixed bills only
  records: Payment[];
}
export interface Due extends Payment { bill: Bill }

const monthOf = (key: string) => key.slice(0, 7);
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const reais = (cents: number | null) => cents === null ? 'A informar' : money.format(cents / 100);

export function parseReais(text: string) {
  const raw = text.trim().replace(/^R\$\s*/i, '');
  if (!raw) return null;
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(raw) && !/^\d+\.\d{1,2}$/.test(raw)) return NaN;
  const value = /^\d+\.\d{1,2}$/.test(raw) ? raw : raw.replace(/\./g, '').replace(',', '.');
  const [units, fraction = ''] = value.split('.');
  const cents = Number(units) * 100 + Number(fraction.padEnd(2, '0'));
  return validAmount(cents) ? cents : NaN;
}

export function dueIn(bill: Bill, month: string): Due | null {
  if (month < monthOf(bill.first) || (!bill.monthly && month !== monthOf(bill.first)) ||
      (bill.until && month > bill.until)) return null;
  const record = bill.records.find(r => monthOf(r.date) === month);
  if (record) return { bill, ...record };
  // Always anchor to the original day. A short February never shifts March.
  const last = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate();
  const date = month + '-' + String(Math.min(last, Number(bill.first.slice(-2)))).padStart(2, '0');
  return { bill, date, paid: false, cents: bill.amount };
}

export function monthLedger(bills: Bill[], month: string) {
  return bills.map(b => dueIn(b, month)).filter((d): d is Due => !!d).sort((a, b) => a.date.localeCompare(b.date));
}

export function recordPayment(bill: Bill, { date, paid, cents }: Payment): Bill {
  return { ...bill, records: [...bill.records.filter(r => monthOf(r.date) !== monthOf(date)), { date, paid, cents }] };
}

export function reminders(bills: Bill[], today: string) {
  const alerts: Due[] = [];
  for (const bill of bills) {
    if (bill.type === 'Receita') continue;
    const limit = new Date(today + 'T12:00:00');
    limit.setDate(limit.getDate() + bill.lead);
    const last = toLocalDateKey(limit);
    const cursor = new Date(monthOf(bill.first) + '-01T12:00:00');
    for (let month = monthOf(bill.first); month <= monthOf(last); month = monthOf(toLocalDateKey(cursor))) {
      const due = dueIn(bill, month);
      if (!due) break;
      if (!due.paid && due.date <= last) alerts.push(due);
      if (!bill.monthly) break;
      cursor.setMonth(cursor.getMonth() + 1);
    }
  }
  return alerts.sort((a, b) => a.date.localeCompare(b.date));
}

export function balances(ledger: Due[]) {
  const total = (rows: Due[]) => rows.reduce((sum, r) => sum + (r.cents ?? 0), 0);
  const out = ledger.filter(r => r.bill.type !== 'Receita');
  const received = total(ledger.filter(r => r.bill.type === 'Receita' && r.paid));
  const spent = total(out.filter(r => r.paid));
  return { received, spent, open: total(out.filter(r => !r.paid)), balance: received - spent,
    missing: ledger.filter(r => r.cents === null).length };
}

const validAmount = (n: number | null) => n === null || (Number.isSafeInteger(n) && n > 0 && n <= 99999999999);
const isDate = (s: string) => typeof s === 'string' && /^20\d\d-\d\d-\d\d$/.test(s) && toLocalDateKey(new Date(s + 'T12:00:00')) === s;
export function validBills(items: Bill[]) {
  return Array.isArray(items) && items.every(b =>
    typeof b?.id === 'string' && !!b.id.trim() && typeof b.title === 'string' && !!b.title.trim() &&
    ['Cartão','Despesa','Receita'].includes(b.type) && isDate(b.first) && typeof b.monthly === 'boolean' &&
    [0, 1, 3, 5, 7, 10].includes(b.lead) && validAmount(b.amount) && (b.type !== 'Cartão' || b.amount === null) &&
    (b.until === '' || (typeof b.until === 'string' && isDate(b.until + '-01') && b.until >= monthOf(b.first))) &&
    Array.isArray(b.records) && b.records.every(r => isDate(r?.date) && validAmount(r.cents) &&
      typeof r.paid === 'boolean' && monthOf(r.date) >= monthOf(b.first) &&
      (b.monthly || monthOf(r.date) === monthOf(b.first))) &&
    new Set(b.records.map(r => monthOf(r.date))).size === b.records.length
  ) && new Set(items.map(b => b.id)).size === items.length;
}

// A user-initiated, one-way export of dates only. No amount or payment history.
export function calendarFile(rows: Due[], now: Date) {
  const stamp = now.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PediR1//Pagamentos//PT-BR'];
  for (const { date, bill, paid } of rows) {
    if (paid || bill.type === 'Receita') continue;
    const day = date.replace(/-/g, '');
    const title = bill.title.replace(/\\/g, '\\\\').replace(/[\r\n]+/g, ' ').replace(/([,;])/g, '\\$1');
    lines.push('BEGIN:VEVENT', 'UID:' + bill.id.replace(/[^A-Za-z0-9-]/g, '') + '-' + day + '@pedir1',
      'DTSTAMP:' + stamp, 'DTSTART:' + day + 'T090000', 'SUMMARY:Vencimento de ' + title,
      'BEGIN:VALARM', 'TRIGGER:' + (bill.lead ? '-P' + bill.lead + 'D' : 'PT0S'),
      'ACTION:DISPLAY', 'DESCRIPTION:Conferir vencimento', 'END:VALARM', 'END:VEVENT');
  }
  const encoder = new TextEncoder();
  return [...lines, 'END:VCALENDAR', ''].map(line => {
    let length = 0;
    let result = '';
    for (const ch of line) {
      const size = encoder.encode(ch).length;
      if (length + size > 75) { result += '\r\n '; length = 1; }
      result += ch;
      length += size;
    }
    return result;
  }).join('\r\n');
}
