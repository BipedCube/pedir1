import { useEffect, useRef, useState } from 'react';
import { Bell, Check, CreditCard, Download, Plus, Trash2, X } from 'lucide-react';
import { balances, calendarFile, monthLedger, parseReais, reais, recordPayment, type Bill, type BillType, type Due } from '../../lib/finances';
import { changeMonth, gap, localDay } from '../../lib/planner';
import { shortDate } from '../../lib/studyPlan';
import { Period } from './Agenda';

interface Actions {
  today: string;
  edit: (item: Due) => void;
  pay: (item: Due) => void;
}

function status(item: Due, today: string) {
  if (item.bill.type === 'Receita') return item.paid ? 'Recebida' : 'A receber';
  if (item.paid) return 'Pago';
  const n = gap(today, item.date);
  if (n < 0) return 'Em atraso';
  if (n === 0) return 'Vence hoje';
  if (n === 1) return 'Vence amanhã';
  return 'Vence em ' + n + ' dias';
}

export function PaymentRow({ item, today, edit, pay }: Actions & { item: Due }) {
  const { bill, date, paid, cents } = item;
  const due = !paid && bill.type !== 'Receita' && date <= today;
  return <div className="pl-row pl-payment">
    <button className="pl-check" role="checkbox" aria-checked={paid}
      aria-label={(bill.type === 'Receita' ? 'Recebimento de ' : 'Pagamento de ') + bill.title + ' em ' + date}
      onClick={() => pay(item)}><span>{paid && <Check size={14}/>}</span></button>
    <button className="pl-text pl-between" onClick={() => edit(item)}>
      <span><span className={paid ? 'pl-done' : ''}>{bill.title}</span>
        <small className={due ? 'pl-late' : ''}>{shortDate(date)} · {status(item, today)}</small>
      </span>
      <span className="pl-value">{reais(cents)}<small>{bill.type}{bill.monthly ? ' · mensal' : ''}</small></span>
    </button>
  </div>;
}

function download(rows: Due[], month: string) {
  const url = URL.createObjectURL(new Blob([calendarFile(rows, new Date())], { type: 'text/calendar;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'vencimentos-' + month + '.ics';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function Finances({ today, bills, alerts, month, select, create, edit, pay }: Actions & {
  bills: Bill[]; alerts: Due[]; month: string; select: (m: string) => void; create: (type: BillType) => void;
}) {
  const ledger = monthLedger(bills, month);
  const totals = balances(ledger);
  const pending = ledger.filter(d => d.bill.type !== 'Receita' && !d.paid && d.date >= today);
  const previous = alerts.filter(d => d.date < month + '-01' && d.date < today);
  const [tab, setTab] = useState('Todos');
  const visible = ledger.filter(d => tab === 'Todos' || (tab === 'Em aberto' ? !d.paid : d.bill.type === 'Cartão'));
  const props = { edit, pay, today };
  return <>
    <div className="pl-between">
      <Period label={localDay(month + '-01').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}
        change={n => select(changeMonth(month + '-01', n).slice(0, 7))} reset={() => select(today.slice(0, 7))}/>
      <div className="pl-actions">{(['Cartão', 'Despesa', 'Receita'] as const).map(t =>
        <button className="pl-link" key={t} onClick={() => create(t)}><Plus size={15}/>{t}</button>)}</div>
    </div>
    <div className="pl-metrics pl-money">
      {([['A pagar', totals.open], ['Já pago', totals.spent], ['Recebido', totals.received], ['Saldo do mês', totals.balance]] as const)
        .map(([label, value]) => <div className="pl-metric" key={label}><span>{label}</span><strong>{reais(value)}</strong></div>)}
    </div>
    <small className="pl-legend">O saldo é o que você recebeu menos o que pagou neste mês.
      {totals.missing > 0 && ' Os totais são parciais. Há lançamentos sem valor informado.'}</small>
    <section className="card">
      <div className="pl-between pl-flex"><h2>Lançamentos</h2>
        <div className="pl-options">{['Todos', 'Em aberto', 'Cartões'].map(label =>
          <button key={label} aria-pressed={tab === label} onClick={() => setTab(label)}>{label}</button>)}</div>
      </div>
      {visible.map(item => <PaymentRow key={item.bill.id} item={item} {...props}/>)}
      {!visible.length && <button onClick={() => create(tab === 'Cartões' ? 'Cartão' : 'Despesa')} className="pl-empty">
        <Plus size={16}/>{tab === 'Cartões' ? 'Cadastrar cartão' : 'Adicionar lançamento'}</button>}
      {!!visible.length && <small>Toque no quadrado para registrar o pagamento ou recebimento. Toque no nome para editar.</small>}
    </section>
    {previous.length > 0 && <details className="card pl-pending"><summary>Pagamentos atrasados de meses anteriores ({previous.length})</summary>
      {previous.map(item => <PaymentRow key={item.bill.id + item.date} item={item} {...props}/>)}
    </details>}
    <section className="card pl-help">
      <h2><Bell size={17}/> Lembretes de pagamento</h2>
      <p>Os avisos aparecem no painel ao abrir o aplicativo. Contas vencidas ficam em destaque até você marcar o pagamento.</p>
      {pending.length > 0 && <>
        <button className="btn btn-secondary" onClick={() => download(pending, month)}><Download size={15}/> Baixar vencimentos do mês (.ics)</button>
        <p>Para receber avisos fora do app, importe o arquivo no seu calendário e confira os alertas. Ele inclui nomes e datas das contas a vencer, sem valores. Alterações e pagamentos posteriores não atualizam o arquivo.</p>
      </>}
    </section>
  </>;
}

interface FormProps {
  initial: Due;
  existing: boolean;
  close: () => void;
  save: (bill: Bill, remove: boolean) => Promise<void>;
}

export function BillEditor({ initial, existing, close, save }: FormProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [bill, setBill] = useState(initial.bill);
  const [date, setDate] = useState(initial.date);
  const [value, setValue] = useState(initial.cents === null ? '' : (initial.cents / 100).toFixed(2).replace('.', ','));
  const [paid, setPaid] = useState(initial.paid);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const card = bill.type === 'Cartão';
  const income = bill.type === 'Receita';
  const month = initial.date.slice(0, 7);
  const locked = existing && bill.monthly;
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);

  async function submit(remove = false) {
    if (busy) return;
    const cents = parseReais(value);
    if (remove && !window.confirm('Excluir ' + initial.bill.title + (initial.bill.monthly ? ' e todo o histórico mensal?' : '?'))) return;
    if (!remove) {
      if (!bill.title.trim()) return setError('Preencha o nome.');
      if (card && bill.title.replace(/\D/g, '').length >= 12) return setError('Use só um apelido para o cartão.');
      if (!date || (locked && !date.startsWith(month))) return setError('Escolha uma data dentro do mês selecionado.');
      if (Number.isNaN(cents)) return setError('Use um valor positivo, como 125,90.');
      if ((income || paid) && cents === null) return setError('Informe o valor para registrar a movimentação.');
    }
    const next: Bill = {
      ...bill, title: bill.title.trim(), first: locked ? bill.first : date,
      amount: card || !bill.monthly ? null : locked ? bill.amount : cents,
      records: locked ? bill.records : [],
    };
    setBusy(true);
    try {
      await save(remove ? initial.bill : recordPayment(next, { date, cents, paid }), remove);
      close();
    } catch (err) { setError(err instanceof Error ? err.message : 'Não foi possível salvar.'); }
    finally { setBusy(false); }
  }
  return <dialog ref={ref} className="pl-editor" aria-labelledby="finance-title"
    onCancel={ev => { ev.preventDefault(); if (!busy) close(); }}>
    <form onSubmit={ev => { ev.preventDefault(); void submit(); }}>
      <header className="pl-between"><h2 id="finance-title"><CreditCard size={19}/>{existing ? 'Editar lançamento' : 'Novo lançamento'}</h2>
        <button type="button" aria-label="Fechar" className="pl-icon" disabled={busy} onClick={close}><X size={18}/></button></header>
      <div className="pl-fields">
        {!existing && <div className="pl-options">{(['Cartão','Despesa','Receita'] as const).map(type =>
          <button key={type} type="button" aria-pressed={bill.type === type}
            onClick={() => setBill({ ...bill, type, monthly: type === 'Cartão' })}>{type}</button>)}</div>}
        <label className="field"><span className="field-label">{card ? 'Apelido do cartão' : 'Nome'}</span>
          <input required className="input" maxLength={64} value={bill.title} placeholder={card ? 'Ex. Cartão principal' : income ? 'Ex. Salário' : 'Ex. Internet'}
            autoComplete="off" onChange={ev => setBill({ ...bill, title: ev.target.value })}/>
          {card && <small>Use apenas um apelido. Não informe número, senha nem código de segurança.</small>}
        </label>
        <div className="pl-pair">
          <label className="field"><span className="field-label">{income ? 'Recebimento' : 'Vencimento'}</span>
            <input type="date" required className="input" value={date} min="2000-01-01" max="2099-12-31" onChange={ev => setDate(ev.target.value)}/></label>
          <label className="field"><span className="field-label">{card ? 'Fatura (R$)' : 'Valor (R$)'}</span>
            <input className="input" inputMode="decimal" value={value} placeholder="0,00" onChange={ev => setValue(ev.target.value)}/></label>
        </div>
        {card && <small>Você pode preencher o valor quando a fatura fechar. Cada mês tem seu próprio valor.</small>}
        {!income && <label className="field"><span className="field-label">Lembrar no painel</span>
          <select value={bill.lead} className="select" onChange={ev => setBill({ ...bill, lead: Number(ev.target.value) })}>
            {[0,1,3,5,7,10].map(n => <option key={n} value={n}>{n ? n + (n === 1 ? ' dia antes' : ' dias antes') : 'No vencimento'}</option>)}</select></label>}
        {!existing && <label className="pl-toggle"><input type="checkbox" checked={bill.monthly} onChange={ev => setBill({ ...bill, monthly: ev.target.checked })}/>Repetir todo mês</label>}
        {locked && <>
          <small>Data e valor valem só para este mês. O nome e a antecedência dos avisos valem para toda a série.</small>
          <label className="pl-toggle"><input type="checkbox" checked={bill.until === month}
            onChange={ev => setBill({ ...bill, until: ev.target.checked ? month : '' })}/>Encerrar as repetições neste mês</label>
        </>}
        <label className="pl-toggle"><input type="checkbox" checked={paid} onChange={ev => setPaid(ev.target.checked)}/>{income ? 'Já recebi' : 'Já paguei'}</label>
        {error && <div role="alert">{error}</div>}
      </div>
      <footer>{existing && <button type="button" disabled={busy} className="btn btn-danger-ghost" onClick={() => void submit(true)}><Trash2 size={15}/>Excluir{locked ? ' série' : ''}</button>}
        <button type="submit" className="btn btn-primary" disabled={busy}><Check size={16}/>Salvar</button></footer>
    </form>
  </dialog>;
}
