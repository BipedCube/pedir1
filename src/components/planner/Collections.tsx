import { useState } from 'react';
import { BookOpen, Check, ChevronRight, ImagePlus, Pin, Plus, Search, Star } from 'lucide-react';
import { WEEKDAYS } from '../../types';
import { shiftDay, shortDate } from '../../lib/studyPlan';
import { changeMonth, checkRoutine, daysFrom, isPlanned, localDay, weekOf,
  type Book, type Entry, type Goal, type Note, type Routine, type ShoppingList, type Wish } from '../../lib/planner';
import { Period } from './Agenda';

interface Actions {
  today: string;
  edit: (e: Entry) => void;
  update: (e: Entry) => void;
}

export function RoutineList({ routines, today, edit, update, create }: Actions & { routines: Routine[]; create: () => void }) {
  const [offset, setOffset] = useState(0);
  const days = daysFrom(shiftDay(weekOf(today), offset * 7), 7);
  const scheduled = routines.filter(r => r.from <= days[6] && (!r.until || r.until >= days[0]));
  const total = scheduled.flatMap(r => days.filter(d => isPlanned(r, d)).map(d => r.checks.includes(d)));
  const count = total.filter(Boolean).length;
  return <>
    <div className="pl-between">
      <Period label={shortDate(days[0]) + ' – ' + shortDate(days[6])} reset={() => setOffset(0)} change={n => setOffset(offset + n)}/>
      <span className="muted">{count} de {total.length} registros na semana</span>
    </div>
    <div className="pl-collection">
      {scheduled.map(r => {
        const planned = days.filter(d => isPlanned(r, d));
        const checked = planned.filter(d => r.checks.includes(d));
        const totalChecks = r.checks.filter(d => isPlanned(r, d)).length;
        return <section className="card" key={r.id}>
          <button className="pl-between pl-text" onClick={() => edit(r)}>
            <span><small>{r.type} · {r.area}</small><strong>{r.title}</strong></span><ChevronRight size={16}/>
          </button>
          <div className="pl-seven pl-habit">
            {days.map((day, i) => <button key={day} disabled={!isPlanned(r, day) || day > today}
              aria-pressed={r.checks.includes(day)} aria-label={r.title + ' em ' + shortDate(day)}
              onClick={() => update(checkRoutine(r, day, today))}>
              {WEEKDAYS[i].short}
              <span>{r.checks.includes(day) ? <Check size={15}/> : isPlanned(r, day) ? day.slice(-2) : '–'}</span>
            </button>)}
          </div>
          <small>{checked.length} de {planned.length} na semana · {totalChecks} no total{r.until && ' · até ' + shortDate(r.until)}</small>
        </section>;
      })}
      <button className="pl-empty" onClick={create}><Plus size={18}/> Criar hábito, treino ou desafio</button>
    </div>
    {routines.length > scheduled.length && <details className="card pl-pending"><summary>Fora desta semana</summary>
      {routines.filter(r => !scheduled.includes(r)).map(r => <button className="pl-text" key={r.id} onClick={() => edit(r)}>{r.title} · {r.checks.length} registros</button>)}
    </details>}
  </>;
}

export function Goals({ today, goals, period, select, edit, update, create }: Actions & {
  goals: Goal[]; period: string; select: (period: string) => void; create: () => void;
}) {
  const month = period.length === 7;
  const year = period.slice(0, 4);
  const current = goals.filter(g => g.period === period);
  const completed = current.filter(g => g.status === 'Concluída').length;
  return <>
    <div className="pl-between">
      <Period label={month ? localDay(period + '-01').toLocaleDateString('pt-BR', {month: 'long', year: 'numeric'}) : year}
        reset={() => select(today.slice(0, period.length))}
        change={n => select(month ? changeMonth(period + '-01', n).slice(0, 7) : String(Number(year) + n))}/>
      <div className="pl-options">
        <button aria-pressed={month} onClick={() => select(year + today.slice(4, 7))}>Mensais</button>
        <button aria-pressed={!month} onClick={() => select(year)}>Anuais</button>
      </div>
    </div>
    {month && <div className="pl-months">{Array.from({ length: 12 }, (_, i) => {
      const m = year + '-' + String(i + 1).padStart(2, '0');
      return <button key={m} aria-pressed={period === m} onClick={() => select(m)}>
        {localDay(m + '-01').toLocaleDateString('pt-BR', { month: 'short' }).slice(0, 3)}</button>;
    })}</div>}
    <section className="pl-progress"><strong>{completed} de {current.length} metas concluídas</strong>
      <progress value={completed} max={current.length || 1}/></section>
    <div className="pl-collection">
      {current.map(g => {
        const children = goals.filter(item => item.yearlyId === g.id);
        const parent = goals.find(a => a.id === g.yearlyId);
        const done = g.status === 'Concluída';
        return <div className="card" key={g.id}>
          <div className="pl-row">
            <button role="checkbox" className="pl-check" aria-label={g.title} aria-checked={done}
              onClick={() => update({ ...g, status: done ? 'Em andamento' : 'Concluída' })}><span>{done && <Check size={14}/>}</span></button>
            <button className="pl-text" onClick={() => edit(g)}><small>{g.area} · {g.status}</small>
              <strong className={done ? 'pl-done' : ''}>{g.title}</strong>{g.detail && <p>{g.detail}</p>}</button>
          </div>
          {parent && <button className="pl-link" onClick={() => select(year)}>Meta anual · {parent.title}<ChevronRight size={14}/></button>}
          {children.length > 0 && <small>{children.filter(c => c.status === 'Concluída').length} de {children.length} metas mensais concluídas</small>}
        </div>;
      })}
      <button className="pl-empty" onClick={create}><Plus size={18}/> Criar meta {month ? 'mensal' : 'anual'}</button>
    </div>
  </>;
}

export function Notes({ notes, edit, update, create, emptyLabel = 'Criar uma nota ou lista' }: Omit<Actions, 'today'> & { notes: (Note | Book | ShoppingList)[]; create: () => void; emptyLabel?: string }) {
  const [query, setQuery] = useState('');
  const visible = notes.filter(n => [n.title, n.text, n.area, ...n.checklist.map(c => c.text)].join(' ')
    .toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR').trim())).sort((a, b) => Number(b.pinned) - Number(a.pinned));
  return <>
    <label className="pl-search"><Search size={17}/><input className="input" type="search" placeholder="Buscar por título, texto ou área" aria-label="Buscar notas" value={query} onChange={ev => setQuery(ev.target.value)}/></label>
    {query && !visible.length && <span className="muted">Nenhuma nota encontrada.</span>}
    <div className="pl-collection">
      {visible.map(n => <section className={'card pl-note' + (n.kind === 'book' ? ' pl-book' : '')} key={n.id}>
        {n.kind === 'book' && <button className="pl-book-cover" onClick={() => edit(n)} aria-label={'Editar ' + n.title}>
          {n.image ? <img src={n.image} alt={'Capa de ' + n.title}/> : <span><BookOpen size={34}/></span>}
        </button>}
        <div className="pl-between">
          <button className="pl-text" onClick={() => edit(n)}><small>{n.area}</small><strong>{n.title}</strong></button>
          <button className="pl-icon" aria-label={n.pinned ? 'Desafixar nota' : 'Fixar nota'} onClick={() => update({ ...n, pinned: !n.pinned })}>
            <Pin size={16} fill={n.pinned ? 'currentColor' : 'none'}/></button>
        </div>
        {n.kind === 'book' && <span className="pl-book-status" data-status={n.status}>{n.status}</span>}
        {n.kind === 'book' && <div className="pl-stars pl-stars-view" aria-label={n.rating ? 'Avaliação: ' + n.rating + ' de 5 estrelas' : 'Sem avaliação ainda'}>
          {[1, 2, 3, 4, 5].map(i => <Star key={i} size={17} fill={n.kind === 'book' && n.rating >= i ? 'currentColor' : 'none'}/>)}
          <span className="muted">{n.rating ? n.rating + ' de 5' : 'Sem avaliação'}</span>
        </div>}
        {n.text && <button className="pl-text" onClick={() => edit(n)}><p>{n.text}</p></button>}
        {n.checklist.map((c, i) => <label key={i} className={'pl-toggle ' + (c.done ? 'pl-done' : '')}>
          <input type="checkbox" checked={c.done} onChange={() => update({ ...n, checklist: n.checklist.map((v, j) => j === i ? { ...v, done: !v.done } : v) })}/>{c.text}</label>)}
      </section>)}
      <button className="pl-empty" onClick={create}><Plus size={18}/> {emptyLabel}</button>
    </div>
  </>;
}

export function Board({ wishes, edit, create }: Pick<Actions, 'edit'> & {
  wishes: Wish[]; create: () => void;
}) {
  return <>
    <div className="pl-between"><h2>Wishlist de comprinhas</h2>
      <span className="muted">{wishes.length} {wishes.length === 1 ? 'item' : 'itens'}</span>
    </div>
    <div className="pl-collection pl-board">
      {wishes.map(w => <button key={w.id} className={'card pl-wish' + (w.bought ? ' pl-wish-bought' : '')} onClick={() => edit(w)}>
        {w.image && <img alt="" src={w.image}/>}<span>{w.title}</span>
        <small>{w.bought ? 'Comprado ✓' : [w.priceCents != null ? (w.priceCents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : null,
          w.priority && w.priority !== 'Média' ? 'Prioridade ' + w.priority.toLowerCase() : null, w.area].filter(Boolean).join(' · ')}</small>
      </button>)}
      <button className="pl-empty" onClick={create}><ImagePlus size={20}/> Adicionar comprinha (foto opcional)</button>
    </div>
  </>;
}
