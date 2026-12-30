import { useMemo, useState } from 'react';
import { CalendarPlus, FileUp, Plus } from 'lucide-react';
import { savePlanner } from '../../lib/db';
import { sortedTasks, weekOf, type Planner, type Task } from '../../lib/planner';
import { duration, intervals, makeReviews, summaries, type Session } from '../../lib/studyLog';
import { model, example, parseSchedule } from '../../lib/importSchedule';
import { shortDate } from '../../lib/studyPlan';
import { Modal } from './Modal';
import { Editor } from './Editor';
import { usePlanner } from './usePlanner';
import './planner.css';

function ScheduleImport({ planner, close }: { planner: Planner; close: () => void }) {
  const [text, setText] = useState('');
  const [fileError, setFileError] = useState('');
  const { rows, skipped, error } = useMemo(() => {
    try { return { ...parseSchedule(text, planner.entries), error: '' }; }
    catch (e) { return { rows: [], skipped: 0, error: e instanceof Error ? e.message : 'Tabela inválida.' }; }
  }, [text, planner]);
  return <Modal title="Importar cronograma" close={close} action={'Adicionar à agenda (' + rows.length + ')'} submit={async () => {
    if (!rows.length || fileError) throw new Error('Confira o arquivo. Não há novos itens para adicionar.');
    await savePlanner({ ...planner, entries: [...planner.entries, ...rows] });
  }}>
    <small>Peça ao Muse uma tabela CSV com este cabeçalho. A hora e os dias de revisão após o estudo podem ficar vazios.</small>
    <code className="pl-code">{model}<br/>{example}</code>
    <label className="field">Escolher CSV ou TXT<input className="input" type="file" accept=".csv,.txt,.tsv" onChange={async e => {
      const file = e.target.files?.[0]; if (!file) return;
      try {
        if (file.size > 1500000) throw new Error();
        setText(await file.text()); setFileError('');
      } catch { setText(''); setFileError('Use um CSV de até 1,5 MB.'); }
    }}/></label>
    <label className="field">Ou cole a tabela<textarea className="textarea" rows={4} value={text} onChange={e => { setText(e.target.value); setFileError(''); }}/></label>
    {(fileError || (text && error)) && <span role="alert">{fileError || error}</span>}
    {!!text && !error && <div><b>Prévia · {rows.length} novos · {skipped} repetidos</b>
      {rows.map(t => <p key={t.id}>{shortDate(t.date)}/{t.date.slice(0, 4)} {t.start} · {t.area} · {t.title}</p>)}</div>}
  </Modal>;
}

function SessionEditor({ initial, planner, close, today }: { initial: Session; planner: Planner; close: () => void; today: string }) {
  const [s, set] = useState(initial);
  const existing = planner.sessions?.some(item => item.id === s.id);
  const [plan, setPlan] = useState(false);
  const [steps, setSteps] = useState('1, 7, 15, 30');
  const reviews = makeReviews(s, intervals(steps));
  const hasSeries = planner.entries.some(e => e.kind === 'task' && e.sessionId === initial.id);
  const [hours, setHours] = useState(Math.floor(s.minutes / 60));
  const [minutes, setMinutes] = useState(s.minutes % 60);
  const [removePending, setRemovePending] = useState(false);
  const areas = [...new Set(['Pediatria','Clínica médica','Cirurgia','Ginecologia e obstetrícia','Preventiva', ...(planner.sessions ?? []).map(r => r.area)])];
  return <Modal title={existing ? 'Editar estudo' : 'Registrar estudo'} close={close}
    remove={existing ? 'Excluir este registro de estudo?' : undefined}
    submit={async remove => {
      const rest = (planner.sessions ?? []).filter(r => r.id !== s.id);
      const record = { ...s, area: s.area.trim(), topic: s.topic.trim(), minutes: hours * 60 + minutes };
      if (!remove && (!record.area || record.minutes > 1440)) throw new Error('Confira a área e o tempo de estudo.');
      if (!remove && plan && !reviews.length) throw new Error('Escolha de 1 a 20 intervalos em dias inteiros, entre 1 e 3650.');
      if (!remove && !plan && !record.minutes && !record.questions && !record.cards && !record.topic) throw new Error('Preencha o assunto ou a atividade realizada.');
      let entries = planner.entries;
      if (remove && removePending) entries = entries.filter(e => e.kind !== 'task' || e.done || e.sessionId !== s.id);
      if (!remove && plan) entries = [...entries, ...makeReviews(record, intervals(steps))];
      await savePlanner({ ...planner, entries, sessions: remove ? rest : [record, ...rest] });
    }}>
    <label className="field">Data do estudo<input type="date" className="input" required min="2000-01-01" max={today} value={s.date} onChange={ev => set({ ...s, date: ev.target.value })}/></label>
    <label className="field">Área<input className="input" list="study-areas" required value={s.area} placeholder="Ex. Pediatria" onChange={ev => set({ ...s, area: ev.target.value })}/></label>
    <datalist id="study-areas">{areas.map(a => <option key={a} value={a}/>)}</datalist>
    <label className="field">Assunto<input className="input" value={s.topic} placeholder="Ex. Neonatologia" onChange={ev => set({ ...s, topic: ev.target.value })}/></label>
    <div className="pl-pair">
      <label className="field">Horas<input className="input" type="number" inputMode="numeric" min="0" max="24" placeholder="0" value={hours || ''} onChange={ev => setHours(Number(ev.target.value))}/></label>
      <label className="field">Minutos<input className="input" type="number" inputMode="numeric" min="0" max="59" placeholder="0" value={minutes || ''} onChange={ev => setMinutes(Number(ev.target.value))}/></label>
      {(['questions','cards'] as const).map(key => <label key={key} className="field">{key === 'cards' ? 'Flashcards feitos' : 'Questões feitas'}
        <input className="input" inputMode="numeric" type="number" min="0" max="999999" placeholder="0" value={s[key] || ''} onChange={ev => set({ ...s, [key]: Number(ev.target.value) })}/></label>)}
    </div>
    {hasSeries ? <>
      <small>Edite as revisões já agendadas diretamente na agenda. Alterar o registro não muda essas datas.</small>
      <label className="pl-toggle"><input type="checkbox" checked={removePending} onChange={ev => setRemovePending(ev.target.checked)}/>Ao excluir, remover também as revisões pendentes</label>
    </> : <label className="pl-toggle"><input type="checkbox" checked={plan} onChange={ev => setPlan(ev.target.checked)}/>Agendar revisões espaçadas</label>}
    {plan && <label className="field">Dias após o estudo<input className="input" required value={steps} onChange={ev => setSteps(ev.target.value)}/>
      <small>{s.date && reviews.map(t => shortDate(t.date) + '/' + t.date.slice(0,4)).join(' · ')}</small></label>}
  </Modal>;
}

export function StudyLog({ today }: { today: string }) {
  const { planner, failed } = usePlanner();
  const [period, setPeriod] = useState('Hoje');
  const [area, setArea] = useState('');
  const [draft, open] = useState<{ base: Planner; item: Session | Task | 'csv' } | null>(null);
  if (failed) return <div role="alert">Não foi possível carregar os registros.</div>;
  if (!planner) return null;
  const all = planner.sessions ?? [];
  const sessions = all.filter(s => (!area || s.area === area) && (period === 'Hoje' ? s.date === today :
    period === 'Semana' ? weekOf(s.date) === weekOf(today) : period === 'Mês' ? s.date.slice(0,7) === today.slice(0,7) : true))
    .sort((a,b) => b.date.localeCompare(a.date));
  const reviews = sortedTasks(planner.entries).filter(t => (t.type === 'Revisão' || t.type === 'Estudo') && !t.done);
  const overdue = reviews.filter(t => t.date < today);
  const totals = summaries(sessions);
  const close = () => open(null);
  return <div className="pl pl-log">
    <div className="pl-between pl-flex">
      <button className="btn btn-primary" onClick={() => open({ base: planner, item: { id: crypto.randomUUID(), date: today, area: '', topic: '', minutes: 0, cards: 0, questions: 0 } })}><Plus size={16}/> Registrar estudo</button>
      <button className="pl-link" onClick={() => open({ base: planner, item: 'csv' })}><FileUp size={16}/>Importar cronograma</button>
    </div>
    <details className="card pl-pending">
      <summary>Meus registros · {period} · {duration(totals.minutes)} · {totals.questions} questões · {totals.cards} flashcards</summary>
      <div className="pl-stack">
        <small>Registros manuais. A meta automática de cards aparece separadamente.</small>
        <div className="pl-options">{['Hoje','Semana','Mês','Tudo'].map(k => <button key={k} aria-pressed={period === k} onClick={() => setPeriod(k)}>{k}</button>)}</div>
        <select className="select" aria-label="Filtrar estudos por área" value={area} onChange={ev => setArea(ev.target.value)}>
          <option value="">Todas as áreas</option>{[...new Set(all.map(s => s.area))].map(a => <option key={a}>{a}</option>)}</select>
        {sessions.map(s => <button key={s.id} className="pl-text" onClick={() => open({ base: planner, item: s })}>
          {shortDate(s.date)} · {s.area} {s.topic && '· ' + s.topic}
          <small>{duration(s.minutes)} · {s.questions} questões · {s.cards} flashcards</small></button>)}
      </div>
    </details>
    {reviews.length > 0 && <details className="card pl-pending">
      <summary>Estudos e revisões na agenda · {reviews.length} pendentes · {overdue.length} em atraso</summary>
      <small>Toque para alterar a data. Para concluir, use o quadrado na agenda.</small>
      {reviews.map(t => <button key={t.id} className="pl-text" onClick={() => open({ base: planner, item: t })}>
        <CalendarPlus size={14}/> {shortDate(t.date)} · {t.title} · {t.area}
        {t.date < today && <small>Em atraso · reagendar</small>}</button>)}
    </details>}
    {draft && (draft.item === 'csv' ? <ScheduleImport planner={draft.base} close={close}/> :
      'kind' in draft.item ? <Editor initial={draft.item} planner={draft.base} close={close} save={async next => { await savePlanner(next); }}/> :
      <SessionEditor initial={draft.item} planner={draft.base} today={today} close={close}/>)}
  </div>;
}
