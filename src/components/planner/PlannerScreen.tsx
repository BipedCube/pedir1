import { useState } from 'react';
import { usePlanner } from './usePlanner';
import { ArrowUpRight, Bell, Wallet, BookOpen, CalendarDays, Check, ChevronRight, CircleCheck, Download, Flower2, Gift,
  LayoutDashboard, ListChecks, NotebookPen, Pencil, Plus, ShieldCheck, Star, Target } from 'lucide-react';
import { savePlanner } from '../../lib/db';
import { gap, isPlanned, priorities, sortedTasks, checkRoutine,
  type Planner, type Task, type Entry, type Book, type Note, type ShoppingList, type Wish } from '../../lib/planner';
import { shortDate, type BlockPlan, type ReviewPlan } from '../../lib/studyPlan';
import { BillEditor, Finances, PaymentRow } from './Finances';
import { reminders, recordPayment, type Due, type Bill, type BillType } from '../../lib/finances';
import { Editor } from './Editor';
import { Calendar, Pending, TaskRow } from './Agenda';
import { Board, Goals, Notes, RoutineList } from './Collections';
import './planner.css';

const sections = [
  { title: 'Painel', icon: LayoutDashboard, add: 'Tarefa' },
  { title: 'Agenda', icon: CalendarDays, add: 'Novo' },
  { title: 'Hábitos', icon: Flower2, add: 'Rotina' },
  { title: 'Finanças', icon: Wallet, add: 'Novo' },
  { title: 'Metas', icon: Target, add: 'Meta' },
  { title: 'Notas', icon: NotebookPen, add: 'Nota' },
  { title: 'Lazer', icon: Gift, add: 'Comprinha' },
] as const;
type Page = typeof sections[number]['title'];
export type PlannerSection = 'inicio' | 'vida' | 'lazer' | 'financas';
interface Props {
  section: PlannerSection;
  sub: string;
  navigate: (hash: string) => void;
  lastBackupAt?: number | null;
  onExportBackup: () => Promise<void>;
  now: Date;
  reviews: ReviewPlan;
  blocks: BlockPlan;
  study: () => void;
  schedule: () => void;
  toggleBlock: (id: string) => Promise<void>;
  notify: (message: string) => void;
}

function Metric({ label, value, icon: Icon, action, caption, count, total }: {
  label: string; value: string; icon: typeof Star; action: () => void; caption: string; count?: number; total?: number;
}) {
  return <button className="pl-metric" onClick={action}>
    <span className="pl-between">{label}<Icon size={16}/></span>
    <strong>{value}</strong><small>{caption}</small>
    {total ? <progress value={Math.min(count ?? 0, total)} max={total}/> : null}
  </button>;
}

export default function PlannerScreen({ section, sub, navigate, lastBackupAt, onExportBackup, now, reviews, blocks, study, schedule, toggleBlock, notify }: Props) {
  const today = blocks.today;
  const { planner: p, setPlanner, failed } = usePlanner();
  const [day, setDay] = useState(today);
  const [period, setPeriod] = useState(today.slice(0, 7));
  const [bookFilter, setBookFilter] = useState<string[]>(['Quero ler', 'Lendo', 'Terminado']);
  const [financeMonth, setFinanceMonth] = useState(today.slice(0, 7));
  const [payment, setPayment] = useState<{ item: Due; base: Planner } | null>(null);
  const [draft, setDraft] = useState<{ entry: Entry | { kind: 'name'; name: string }; base: Planner } | null>(null);

  if (failed) return <div role="alert" className="card">Não foi possível abrir o planner. Reabra o aplicativo.</div>;
  if (!p) return <div role="status">Abrindo o planner…</div>;

  const bills = p.bills ?? [];
  const alerts = reminders(bills, today);
  const tasks = sortedTasks(p.entries);
  const routines = p.entries.filter(e => e.kind === 'routine');
  const daily = routines.filter(r => isPlanned(r, today));
  const checked = daily.filter(r => r.checks.includes(today)).length;
  const top = priorities(tasks, today);
  const todaysTasks = tasks.filter(t => t.date === today);
  const done = todaysTasks.filter(t => t.done).length;
  const events = todaysTasks.filter(t => t.start || t.type !== 'Tarefa');
  const checklist = todaysTasks.filter(t => !events.includes(t));
  const exam = tasks.find(t => t.date >= today && !t.done && t.type === 'Prova');
  const distance = exam ? gap(today, exam.date) : null;
  const countdown = distance === null ? 'Agendar' : distance === 0 ? 'Hoje' : distance === 1 ? 'Amanhã' : distance + ' dias';
  const hour = now.getHours();
  const greeting = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite';
  const page: Page = section === 'inicio' ? 'Painel' : section === 'financas' ? 'Finanças' : section === 'lazer' ? 'Lazer'
    : sub === 'habitos' ? 'Hábitos' : sub === 'metas' ? 'Metas' : sub === 'notas' ? 'Notas' : 'Agenda';
  const leisure = sub === 'livros' ? 'livros' : sub === 'compras' ? 'compras' : 'wishlist';
  const current = sections.find(s => s.title === page)!;
  const fullDate = now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });

  function go(destination: Page) {
    const routes: Record<Page, string> = { Painel: '#/inicio', Agenda: '#/vida/agenda', Hábitos: '#/vida/habitos',
      Finanças: '#/financas', Metas: '#/vida/metas', Notas: '#/vida/notas', Lazer: '#/lazer/' + leisure };
    navigate(routes[destination]);
    window.scrollTo(0, 0);
  }

  const edit = (entry: Entry) => setDraft({ entry, base: p });
  async function save(next: Planner) {
    try {
      const saved = await savePlanner(next);
      setPlanner(saved);
    } catch (err) {
      if (err instanceof Error && err.name === 'Error') throw err;
      throw new Error('Não foi possível salvar. Confira o espaço disponível no aparelho.');
    }
  }
  const update = (entry: Entry) => {
    void save({ ...p, entries: p.entries.map(e => e.id === entry.id ? entry : e) })
      .catch(err => notify(err.message));
  };
  const base = () => ({ id: crypto.randomUUID(), title: '', area: 'Pessoal' });
  const task = (patch: Partial<Task> = {}) => edit({ ...base(), kind: 'task', type: 'Tarefa', date: today,
    priority: false, start: '', end: '', detail: '', done: false, ...patch });
  function newRoutine() {
    edit({ ...base(), kind: 'routine', type: 'Hábito', from: today, until: '', days: [1, 2, 3, 4, 5, 6, 0], checks: [] });
  }
  const openBill = (item: Due) => setPayment({ item, base: p });
  const newBill = (type: BillType, month = financeMonth) => {
    const date = month === today.slice(0, 7) ? today : month + '-01';
    openBill({ bill: {
      id: crypto.randomUUID(), title: '', first: date, monthly: type === 'Cartão',
      type, until: '', amount: null, lead: 3, records: [],
    }, date, paid: false, cents: null });
  };
  const saveBill = async (bill: Bill, remove: boolean) => {
    if (!payment) return;
    const rest = (payment.base.bills ?? []).filter(b => b.id !== bill.id);
    await save({ ...payment.base, bills: remove ? rest : [...rest, bill] });
    if (!remove && !payment.base.bills?.some(b => b.id === bill.id)) setFinanceMonth(bill.first.slice(0, 7));
  };
  const pay = (item: Due) => {
    if (!item.paid && item.cents === null) return openBill({ ...item, paid: true });
    const changed = recordPayment(item.bill, { ...item, paid: !item.paid });
    void save({ ...p, bills: bills.map(b => b.id === changed.id ? changed : b) })
      .then(() => notify(item.paid ? 'Marcação desfeita.' : item.bill.type === 'Receita' ? 'Recebimento registrado.' : 'Pagamento registrado.'))
      .catch(err => notify(err.message));
  };
  const financeActions = { today, pay, edit: openBill };
  function create() {
    switch (page) {
      case 'Painel': return task();
      case 'Agenda': return task({ date: day, type: 'Compromisso' });
      case 'Hábitos': return newRoutine();
      case 'Finanças': return newBill('Despesa');
      case 'Metas': return edit({ ...base(), kind: 'goal', period, status: 'Em andamento', yearlyId: '', detail: '' });
      case 'Notas': return edit({ ...base(), kind: 'note', pinned: false, text: '', checklist: [] });
      case 'Lazer':
        if (leisure === 'livros') return edit({ ...base(), kind: 'book', area: 'Livros', pinned: false, text: '', checklist: [], image: '', rating: 0, status: 'Quero ler' });
        if (leisure === 'compras') return edit({ ...base(), kind: 'shopping', area: 'Compras', title: 'Lista de compras', pinned: false, text: '', checklist: [] });
        return edit({ ...base(), kind: 'wish', area: 'Lazer', image: '', year: today.slice(0, 4), priceCents: null, link: '', priority: 'Média', bought: false });
    }
  }

  const actions = { edit, update, today, create };
  const openDay = () => { setDay(today); go('Agenda'); };
  return <section className="page-section pl">
    <header className="page-header">
      <div>
        <div className="pl-date">{fullDate}</div>
        <div className="pl-title">
          <h1 className="page-title">{page === 'Painel' ? greeting + (p.name ? ', ' + p.name : '') : page === 'Hábitos' ? 'Minha rotina' : page}</h1>
          {page === 'Painel' && <button className="pl-icon" aria-label="Personalizar meu nome" title="Personalizar meu nome"
            onClick={() => setDraft({ entry: { kind: 'name', name: p.name }, base: p })}><Pencil size={14}/></button>}
        </div>
      </div>
      <button className="btn btn-primary" onClick={create}><Plus size={17}/>{page === 'Lazer' ? (leisure === 'livros' ? 'Livro' : leisure === 'compras' ? 'Lista' : 'Comprinha') : current.add}</button>
    </header>
    {section === 'vida' && <nav className="pl-nav" aria-label="Vida pessoal">
      {sections.filter(({ title }) => ['Agenda', 'Hábitos', 'Metas', 'Notas'].includes(title)).map(({ title, icon: Icon }) =>
        <button key={title} aria-current={page === title ? 'page' : undefined} onClick={() => go(title)}><Icon size={16}/>{title}</button>)}
    </nav>}
    {page === 'Painel' && <>
      <div className="pl-metrics">
        <Metric label="Tarefas de hoje" icon={ListChecks} value={todaysTasks.length ? done + ' de ' + todaysTasks.length : 'Sem tarefas'} count={done} total={todaysTasks.length}
          caption={todaysTasks.length ? 'Tarefas e compromissos' : 'Planejar meu dia'} action={openDay}/>
        <Metric label="Hábitos hoje" icon={CircleCheck} value={daily.length ? checked + ' de ' + daily.length : 'Criar hábito'} count={checked} total={daily.length}
          caption={daily.length ? 'Rotina de hoje' : 'Organizar rotina'} action={() => go('Hábitos')}/>
        <Metric label="Flashcards" icon={BookOpen} value={reviews.target ? reviews.completed + ' de ' + reviews.target : 'Em dia'} count={reviews.completed} total={reviews.target}
          caption={reviews.target && reviews.completed >= reviews.target ? 'Meta atingida' : 'Ir para os estudos'} action={study}/>
        <Metric label="Próxima prova" icon={CalendarDays} value={countdown} caption={exam ? shortDate(exam.date) + ' · ' + exam.title : 'Escolher data'}
          action={() => exam ? edit(exam) : task({ type: 'Prova', area: 'Estudos' })}/>
      </div>
      <section className="card pl-backup">
        <div className="pl-between">
          <h2><ShieldCheck size={16}/> Backup dos seus dados</h2>
          <button className="btn btn-secondary btn-sm" onClick={() => void onExportBackup()}><Download size={14}/> Exportar agora</button>
        </div>
        <p className="muted">{lastBackupAt
          ? 'Último backup em ' + new Date(lastBackupAt).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' }) +
            ' às ' + new Date(lastBackupAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) +
            '. Guarde o arquivo num lugar seguro — é ele que restaura tudo se trocar de aparelho.'
          : 'Você ainda não exportou um backup. Um toque aqui baixa um arquivo com planner, estudos e cronograma para guardar em lugar seguro.'}</p>
      </section>
      {alerts.length > 0 && <section className="card pl-alerts">
        <div className="pl-between"><h2><Bell size={16}/> Pagamentos ({alerts.length})</h2>
          <button className="pl-link" onClick={() => { setFinanceMonth(alerts[0].date.slice(0, 7)); go('Finanças'); }}>Finanças <ChevronRight size={14}/></button>
        </div>
        {alerts.slice(0, 3).map(item => <PaymentRow key={item.bill.id + item.date} item={item} {...financeActions}/>)}
        {alerts.length > 3 && <details className="pl-pending"><summary>Mais {alerts.length - 3} vencimentos</summary>
          {alerts.slice(3).map(item => <PaymentRow key={item.bill.id + item.date} item={item} {...financeActions}/>)}</details>}
      </section>}
      <section className="card pl-top">
        <div className="pl-between"><h2><Star size={17}/> Prioridades da semana</h2>
          <small>{top.length ? top.filter(t => t.done).length + ' de ' + top.length + ' concluídas' : 'Escolha até 3'}</small></div>
        <div className="pl-three">
          {top.map(t => <TaskRow key={t.id} task={t} edit={edit} update={update} date/>)}
          {Array.from({ length: 3 - top.length }, (_, i) => <button key={i} className="pl-slot" onClick={() => task({ priority: true })}>
            <span>0{top.length + i + 1}</span>Escolher prioridade<Plus size={15}/></button>)}
        </div>
      </section>
      <div className="pl-columns">
        <div className="pl-stack">
          <section className="card">
            <div className="pl-between"><h2>Minhas tarefas</h2><button className="pl-icon" aria-label="Adicionar tarefa" onClick={() => task()}><Plus size={19}/></button></div>
            {checklist.map(t => <TaskRow key={t.id} task={t} edit={edit} update={update}/>)}
            {!checklist.length && <button className="pl-empty" onClick={() => task()}><Plus size={16}/> O que você quer fazer hoje?</button>}
          </section>
          <Pending tasks={tasks} {...actions}/>
          <section className="card">
            <div className="pl-between"><h2>Rotina de hoje</h2><button className="pl-link" onClick={() => go('Hábitos')}>Ver semana<ChevronRight size={15}/></button></div>
            {daily.map(r => <div key={r.id} className="pl-row">
              <button className="pl-check" role="checkbox" aria-label={r.title} aria-checked={r.checks.includes(today)}
                onClick={() => update(checkRoutine(r, today, today))}><span>{r.checks.includes(today) && <Check size={14}/>}</span></button>
              <button className="pl-text" onClick={() => edit(r)}><span className={r.checks.includes(today) ? 'pl-done' : ''}>{r.title}</span><small>{r.type}</small></button>
            </div>)}
            {!daily.length && <button className="pl-empty" onClick={newRoutine}><Plus size={16}/> Adicionar hábito ou treino</button>}
          </section>
        </div>
        <div className="pl-stack">
          <section className="card">
            <div className="pl-between"><h2>Agenda de hoje</h2><button className="pl-link" onClick={openDay}>Calendário<ChevronRight size={15}/></button></div>
            {events.map(t => <TaskRow key={t.id} task={t} edit={edit} update={update}/>)}
            <button className={events.length ? 'pl-link' : 'pl-empty'} onClick={() => task({ type: 'Compromisso' })}><Plus size={16}/> Agendar compromisso</button>
          </section>
          <section className="card pl-study">
            <div className="pl-between"><h2>Estudos de hoje</h2><button className="pl-link" onClick={schedule}>Cronograma<ArrowUpRight size={15}/></button></div>
            {blocks.todayBlocks.map(b => <div className="pl-row" key={b.id}>
              <button className="pl-check" role="checkbox" aria-checked={b.done} aria-label={b.title}
                onClick={() => void toggleBlock(b.id)}><span>{b.done && <Check size={14}/>}</span></button>
              <button className="pl-text" onClick={schedule}><span className={b.done ? 'pl-done' : ''}>{b.title}</span>
                <small>{b.duration}{b.originalDate !== today && ' · Retomar ' + shortDate(b.originalDate)}</small></button>
            </div>)}
            <button className="btn btn-primary btn-full" onClick={study}>Revisar flashcards <ChevronRight size={16}/></button>
          </section>
        </div>
      </div>
    </>}
    {page === 'Agenda' && <Calendar {...actions} tasks={tasks} day={day} select={setDay} create={date => task({ date, type: 'Compromisso' })}/>}
    {page === 'Hábitos' && <RoutineList {...actions} routines={routines}/>}
    {page === 'Metas' && <Goals {...actions} goals={p.entries.filter(e => e.kind === 'goal')} period={period} select={setPeriod}/>}
    {page === 'Finanças' && <Finances bills={bills} alerts={alerts} month={financeMonth} select={setFinanceMonth} create={newBill} {...financeActions}/>}
    {page === 'Notas' && <Notes {...actions} notes={p.entries.filter((e): e is Note => e.kind === 'note')}/>}
    {page === 'Lazer' && <>
      <div className="pl-options" role="tablist" aria-label="Lazer">
        <button aria-pressed={leisure === 'wishlist'} onClick={() => navigate('#/lazer/wishlist')}>Wishlist de comprinhas</button>
        <button aria-pressed={leisure === 'livros'} onClick={() => navigate('#/lazer/livros')}>Livros</button>
        <button aria-pressed={leisure === 'compras'} onClick={() => navigate('#/lazer/compras')}>Lista de compras</button>
      </div>
      {leisure === 'wishlist' && <Board {...actions} wishes={p.entries.filter((e): e is Wish => e.kind === 'wish')}/>}
      {leisure === 'livros' && <>
        <div>
          <span className="field-label">Situação do livro — toque para mostrar ou esconder</span>
          <div className="pl-book-filters">
            {(['Quero ler', 'Lendo', 'Terminado'] as const).map(f => {
              const count = p.entries.filter(e => e.kind === 'book' && e.status === f).length;
              const active = bookFilter.includes(f);
              return <button key={f} aria-pressed={active} data-status={f}
                onClick={() => setBookFilter(active ? bookFilter.filter(v => v !== f) : [...bookFilter, f])}>
                {f} ({count})</button>;
            })}
          </div>
        </div>
        {!bookFilter.length && <p className="muted">Nenhuma situação selecionada — toque numa cor acima para ver os livros.</p>}
        <Notes {...actions} emptyLabel="Adicionar um livro (lendo, quero ler ou terminei)"
          notes={p.entries.filter((e): e is Book => e.kind === 'book' && bookFilter.includes(e.status))}/>
      </>}
      {leisure === 'compras' && <Notes {...actions} emptyLabel="Criar uma lista de compras"
        notes={p.entries.filter((e): e is ShoppingList => e.kind === 'shopping')}/>}
    </>}
    {payment && <BillEditor initial={payment.item} existing={!!payment.base.bills?.some(b => b.id === payment.item.bill.id)}
      save={saveBill} close={() => setPayment(null)}/>}
    {draft && <Editor initial={draft.entry} planner={draft.base} close={() => setDraft(null)} save={save}/>}
  </section>;
}
