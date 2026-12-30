import { useState } from 'react';
import { ArrowRight, CalendarDays, Check, ChevronLeft, ChevronRight, Plus, Star } from 'lucide-react';
import { WEEKDAYS } from '../../types';
import { changeMonth, daysFrom, lighterDay, localDay, monthDays, weekOf, type Task } from '../../lib/planner';
import { shiftDay, shortDate } from '../../lib/studyPlan';

interface TaskActions {
  edit: (task: Task) => void;
  update: (task: Task) => void;
}

export function TaskRow({ task, edit, update, date = false }: TaskActions & { task: Task; date?: boolean }) {
  const time = task.start + (task.end ? ' – ' + task.end : '');
  return <div className="pl-row">
    <button className="pl-check" role="checkbox" aria-checked={task.done} aria-label={task.title}
      onClick={() => update({ ...task, done: !task.done })}><span>{task.done && <Check size={14}/>}</span></button>
    <button className="pl-text" onClick={() => edit(task)}>
      <span className={task.done ? 'pl-done' : ''}>{task.priority && <Star size={12} fill="currentColor"/>} {task.title}</span>{' '}
      <small>{[date ? shortDate(task.date) : '', time, task.type === 'Tarefa' ? '' : task.type, task.area].filter(Boolean).join(' · ')}</small>
    </button>
  </div>;
}

export function Period({ label, change, reset }: { label: string; change: (offset: number) => void; reset: () => void }) {
  return <div className="pl-period">
    <button className="pl-icon" aria-label="Período anterior" onClick={() => change(-1)}><ChevronLeft size={18}/></button>
    <button className="pl-link" onClick={reset} title="Voltar ao período atual">{label}</button>
    <button className="pl-icon" aria-label="Próximo período" onClick={() => change(1)}><ChevronRight size={18}/></button>
  </div>;
}

interface CalendarProps extends TaskActions {
  today: string;
  tasks: Task[];
  day: string;
  select: (date: string) => void;
  create: (day: string) => void;
}

export function Calendar({ today, day, select, tasks, create, edit, update }: CalendarProps) {
  const [mode, setMode] = useState<'Semana' | 'Mês'>('Semana');
  const [area, setArea] = useState('');
  const [areaList, setAreaList] = useState(false);
  const filteredAreas = [...new Set(tasks.map(t => t.area))];
  const filter = filteredAreas.includes(area) ? area : '';
  const visible = tasks.filter(t => !filter || t.area === filter);
  const week = mode === 'Semana';
  const days = week ? daysFrom(weekOf(day), 7) : monthDays(day);
  const title = week ? shortDate(days[0]) + ' – ' + shortDate(days[6]) + ' · ' + days[6].slice(0, 4)
    : localDay(day).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  const selected = visible.filter(t => t.date === day);
  const choose = (date: string) => { setAreaList(false); select(date); };
  return <>
    <section className="card pl-calendar">
      <div className="pl-between">
        <Period label={title} reset={() => choose(today)} change={n => choose(week ? shiftDay(day, n * 7) : changeMonth(day, n))}/>
        <div className="pl-options">{(['Semana', 'Mês'] as const).map(m => <button key={m} aria-pressed={m === mode} onClick={() => setMode(m)}>{m}</button>)}</div>
      </div>
      <div className="pl-seven pl-weekdays">{WEEKDAYS.map(d => <small key={d.key}>{d.short}</small>)}</div>
      <div className={'pl-seven pl-grid ' + (week ? 'pl-week' : '')}>
        {days.map(key => {
          const events = visible.filter(t => t.date === key);
          return <button key={key} className="pl-day" aria-pressed={key === day} data-today={key === today}
            aria-label={localDay(key).toLocaleDateString('pt-BR') + ', ' + events.length + ' na agenda'}
            data-out={!week && key.slice(0, 7) !== day.slice(0, 7)} onClick={() => choose(key)}>
            <span>{Number(key.slice(-2))}</span>
            <span className="pl-dots">{events.slice(0, 3).map(t => <i key={t.id} data-done={t.done}/>)}</span>
            {week && events.slice(0, 4).map(t => <small key={t.id} className={t.done ? 'pl-done' : ''}>
              {t.start && <b>{t.start}</b>}{t.title}</small>)}
            {week && events.length > 4 && <small>+ {events.length - 4}</small>}
          </button>;
        })}
      </div>
      <div className="pl-between pl-cal-foot">
        <button className="pl-link" onClick={() => choose(today)}><CalendarDays size={15}/>Hoje</button>
        {filteredAreas.length > 0 && <select className="select" aria-label="Filtrar por área" value={filter} onChange={ev => setArea(ev.target.value)}>
          <option value="">Todas as áreas</option>{filteredAreas.map(a => <option key={a}>{a}</option>)}</select>}
        <button className="pl-link" onClick={() => setAreaList(!areaList)}>{areaList ? 'Só este dia' : 'Ver lista'}</button>
      </div>
    </section>
    <section className="card">
      <div className="pl-between"><h2>{areaList ? 'Todos os registros' : localDay(day).toLocaleDateString('pt-BR', {weekday: 'long', day: 'numeric', month: 'long'})}</h2>
        <button className="pl-icon" aria-label="Adicionar nesta data" onClick={() => create(day)}><Plus size={18}/></button></div>
      {(areaList ? visible : selected).map(t => <TaskRow key={t.id} task={t} edit={edit} update={update} date={areaList}/>)}
      {!(areaList ? visible : selected).length && <button className="pl-empty" onClick={() => create(day)}><Plus size={16}/>Adicionar em {shortDate(day)}</button>}
    </section>
  </>;
}

export function Pending({ today, tasks, edit, update }: TaskActions & { today: string; tasks: Task[] }) {
  const pending = tasks.filter(t => !t.done && t.date < today);
  const movable = tasks.filter(t => !t.done && !t.priority && !t.start && t.type === 'Tarefa' && t.date <= today);
  const suggestion = lighterDay(tasks, today);
  if (!pending.length && !movable.length) return null;
  return <details className="card pl-pending">
    <summary>{pending.length ? 'Pendências anteriores (' + pending.length + ')' : 'Reorganizar o dia'}</summary>
    {pending.map(t => <TaskRow key={t.id} task={t} edit={edit} update={update} date/>)}
    {movable.length > 0 && <>
      <p className="muted">O dia {shortDate(suggestion)} está entre os que têm menos tarefas e compromissos em aberto nos próximos 7 dias. Escolha o que quer adiar.</p>
      {movable.map(t => <div className="pl-between" key={t.id}><span>{t.title}</span>
        <button className="pl-link" onClick={() => update({ ...t, date: suggestion })}>Mover para {shortDate(suggestion)} <ArrowRight size={14}/></button></div>)}
    </>}
  </details>;
}
