import { reschedule } from '../../lib/studyLog';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Plus, Search, Star, Trash2, X } from 'lucide-react';
import { WEEKDAYS } from '../../types';
import { shiftDay } from '../../lib/studyPlan';
import { carryGoal, priorities, sortedTasks, withoutEntry, type Entry, type Planner } from '../../lib/planner';

type Draft = Entry | { kind: 'name'; name: string };
interface Props {
  initial: Draft;
  planner: Planner;
  save: (next: Planner) => Promise<void>;
  close: () => void;
}

const labels = { task: 'Agenda', goal: 'Meta', routine: 'Minha rotina', note: 'Nota', book: 'Livro', shopping: 'Lista de compras', wish: 'Wishlist de comprinhas', name: 'Meu painel' };
const areas = ['Pessoal', 'Estudos', 'Trabalho', 'Casa', 'Saúde', 'Leitura', 'Livros', 'Compras', 'Autocuidado', 'Lazer'];

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span className="field-label">{label}</span>{children}</label>;
}

// Store an offline thumbnail, without the original photo or EXIF metadata.
async function thumbnail(file: File) {
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 720 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/jpeg', 0.8);
    if (data.length > 500000) throw new Error();
    return data;
  } finally { URL.revokeObjectURL(url); }
}

export function Editor({ initial, planner, save, close }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [e, set] = useState(initial);
  const [following, setFollowing] = useState(false);
  const [list, setList] = useState('checklist' in initial ? initial.checklist.map(c => c.text).join('\n') : '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [covers, setCovers] = useState<{ image: string; title: string; author: string }[]>([]);
  const existing = e.kind !== 'name' && planner.entries.some(i => i.id === e.id);
  const monthly = e.kind === 'goal' && e.period.length === 7;
  const update = (patch: Partial<Draft>) => set(prev => ({ ...prev, ...patch }) as Draft);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  async function submit(action: 'save' | 'delete' | 'carry') {
    if (busy) return;
    setError('');
    let next = planner;
    if (e.kind === 'name') next = { ...planner, name: e.name.trim() };
    else if (action === 'delete') {
      if (!window.confirm('Excluir “' + e.title + '” e os registros deste item?')) return;
      next = { ...planner, entries: withoutEntry(planner.entries, e) };
    } else {
      let item = { ...e, title: e.title.trim(), area: e.area.trim() || 'Pessoal' };
      if (!item.title) return setError('Escreva um título.');
      if (item.kind === 'task') {
        if (item.end && (!item.start || item.end <= item.start)) return setError('Informe o início e um fim mais tarde no mesmo dia.');
        const others = sortedTasks(planner.entries).filter(t => t.id !== item.id);
        if (item.priority && priorities(others, item.date).length >= 3) return setError('Você já escolheu três prioridades nessa semana. Desmarque uma para trocar.');
      }
      if (item.kind === 'routine') {
        if (!item.days.length) return setError('Escolha pelo menos um dia da semana.');
        if (item.until && item.until < item.from) return setError('Confira as datas de início e fim.');
      }
      if (item.kind === 'note' || item.kind === 'book' || item.kind === 'shopping') {
        const previous = [...item.checklist];
        const checklist = list.split('\n').map(line => line.trim()).filter(Boolean).map(text => {
          const index = previous.findIndex(c => c.text === text);
          return index < 0 ? { text, done: false } : previous.splice(index, 1)[0];
        });
        item = { ...item, checklist };
      }
      const source = initial.kind === 'task' && item.kind === 'task' && item.date !== initial.date && following
        ? reschedule(planner.entries, initial, item.date, true) : planner.entries;
      const entries = source.filter(i => i.id !== item.id);
      if (action === 'carry' && item.kind === 'goal') {
        entries.push(carryGoal(item, crypto.randomUUID()));
        item = { ...item, status: 'Adiada' };
      }
      next = { ...planner, entries: [item, ...entries] };
    }
    setBusy(true);
    try { await save(next); close(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível salvar.'); }
    finally { setBusy(false); }
  }

  return <dialog className="pl-editor" aria-labelledby="pl-title" ref={ref}
    onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
    <form onSubmit={event => { event.preventDefault(); void submit('save'); }}>
      <header className="pl-between"><h2 id="pl-title">{labels[e.kind]}</h2>
        <button type="button" className="pl-icon" aria-label="Fechar" disabled={busy} onClick={close}><X size={19}/></button>
      </header>
      <div className="pl-fields">
        {e.kind === 'name' ? <Field label="Como você quer ser chamada no painel?">
          <input className="input" autoFocus value={e.name} maxLength={36} placeholder="Seu nome (opcional)" onChange={ev => update({ name: ev.target.value })}/>
        </Field> : <>
          {e.kind === 'task' && !e.sessionId && <div className="pl-options">{(['Tarefa', 'Compromisso', 'Prova'] as const).map(type =>
            <button type="button" key={type} aria-pressed={e.type === type} onClick={() => update({ type })}>{type}</button>)}</div>}
          {e.kind === 'routine' && <div className="pl-options">{(['Hábito', 'Treino', 'Desafio'] as const).map(type =>
            <button type="button" key={type} aria-pressed={e.type === type} onClick={() => update({ type,
              until: type === 'Desafio' ? (e.until || shiftDay(e.from, 29)) : e.type === 'Desafio' ? '' : e.until })}>{type}</button>)}</div>}
          <Field label={e.kind === 'wish' ? 'O que você quer comprar?' : e.kind === 'book' ? 'Título do livro' : e.kind === 'shopping' ? 'Nome da lista' : 'Título'}>
            <input autoFocus className="input" value={e.title} required maxLength={160} onChange={ev => update({ title: ev.target.value })}/>
          </Field>
          {e.kind === 'task' && <>
            <Field label="Data"><input className="input" type="date" required min="2000-01-01" max="2099-12-31" value={e.date} onChange={ev => update({ date: ev.target.value })}/></Field>
            {e.sessionId && initial.kind === 'task' && e.date !== initial.date && !e.done &&
              <label className="pl-toggle"><input type="checkbox" checked={following} onChange={ev => setFollowing(ev.target.checked)}/>
                Mover também as próximas revisões pendentes deste estudo, mantendo os intervalos</label>}
            <div className="pl-pair">
              <Field label="Início (opcional)"><input type="time" className="input" value={e.start} onChange={ev => update({ start: ev.target.value })}/></Field>
              <Field label="Fim (opcional)"><input type="time" className="input" value={e.end} onChange={ev => update({ end: ev.target.value })}/></Field>
            </div>
            <label className="pl-toggle"><input type="checkbox" checked={e.priority} onChange={ev => update({ priority: ev.target.checked })}/>Uma das três prioridades da semana</label>
          </>}
          {e.kind === 'routine' && <>
            <div className="pl-pair">
              <Field label="Começa em"><input type="date" className="input" required min="2000-01-01" max="2099-12-31" value={e.from} onChange={ev => update({ from: ev.target.value })}/></Field>
              <Field label={e.type === 'Desafio' ? 'Termina em' : 'Fim (opcional)'}><input type="date" className="input" required={e.type === 'Desafio'} min={e.from} max="2099-12-31" value={e.until} onChange={ev => update({ until: ev.target.value })}/></Field>
            </div>
            <div><span className="field-label">Repetir nos dias</span>
              <div className="pl-seven">{WEEKDAYS.map((d, i) => {
                const n = (i + 1) % 7;
                return <button key={d.key} type="button" aria-pressed={e.days.includes(n)}
                  onClick={() => update({ days: e.days.includes(n) ? e.days.filter(v => v !== n) : [...e.days, n] })}>{d.short}</button>;
              })}</div>
            </div>
          </>}
          {e.kind === 'goal' && <>
            <Field label={monthly ? 'Mês da meta' : 'Ano da meta'}>
              {monthly ? <input className="input" type="month" min="2000-01" max="2099-12" required value={e.period}
                onChange={ev => update({ period: ev.target.value, yearlyId: ev.target.value.slice(0, 4) === e.period.slice(0, 4) ? e.yearlyId : '' })}/>
                : <input className="input" type="number" min="2000" max="2099" required value={e.period} disabled={existing} onChange={ev => update({ period: ev.target.value })}/>}
            </Field>
            {monthly && <Field label="Vincular à meta anual"><select className="select" value={e.yearlyId} onChange={ev => update({ yearlyId: ev.target.value })}>
              <option value="">Sem vínculo</option>
              {planner.entries.map(g => g.kind === 'goal' && g.period === e.period.slice(0, 4) && <option key={g.id} value={g.id}>{g.title}</option>)}
            </select></Field>}
            <Field label="Situação"><select className="select" value={e.status} onChange={ev => update({ status: ev.target.value as typeof e.status })}>
              {['Em andamento', 'Concluída', 'Adiada', 'Encerrada'].map(status => <option key={status}>{status}</option>)}
            </select></Field>
          </>}
          {e.kind !== 'book' && e.kind !== 'shopping' && <Field label="Área">
            <input className="input" list="pl-areas" maxLength={48} value={e.area} onChange={ev => update({ area: ev.target.value })}/>
            <datalist id="pl-areas">{[...new Set([...areas, ...planner.entries.map(i => i.area)])].map(a => <option key={a} value={a}/>)}</datalist>
          </Field>}
          {(e.kind === 'task' || e.kind === 'goal') && <Field label="Detalhes (opcional)">
            <textarea className="textarea" rows={2} value={e.detail} onChange={ev => update({ detail: ev.target.value })}/></Field>}
          {e.kind === 'book' && <>
            <div>
              <span className="field-label">Situação do livro</span>
              <div className="pl-options">
                {(['Quero ler', 'Lendo', 'Terminado'] as const).map(st =>
                  <button type="button" key={st} aria-pressed={e.status === st}
                    onClick={() => update({ status: st })}>{st}</button>)}
              </div>
            </div>
            <div>
              <span className="field-label">Sua avaliação</span>
              <div className="pl-stars" role="radiogroup" aria-label="Avaliação em estrelas">
                {[1, 2, 3, 4, 5].map(n => <button type="button" key={n} role="radio"
                  aria-checked={e.rating === n} aria-label={n + (n === 1 ? ' estrela' : ' estrelas')}
                  onClick={() => update({ rating: e.rating === n ? 0 : n })}>
                  <Star size={26} fill={e.rating >= n ? 'currentColor' : 'none'}/></button>)}
                <span className="muted">{e.rating ? e.rating + ' de 5' : 'Toque para avaliar'}</span>
              </div>
            </div>
            <Field label="Capa do livro">
              {e.image && <img className="pl-book-cover-editor" src={e.image} alt={'Capa de ' + (e.title || 'livro')}/>}
              <div className="pl-cover-actions">
                <button type="button" className="btn btn-secondary" disabled={busy || !e.title.trim()} onClick={async () => {
                  setBusy(true); setError('');
                  try {
                    const title = e.title.trim();
                    const search = async (param: string) => {
                      const res = await fetch('https://openlibrary.org/search.json?limit=6&fields=cover_i,title,author_name&' + param + '=' + encodeURIComponent(title));
                      const data = await res.json();
                      return (data?.docs ?? []).filter((d: { cover_i?: number }) => d.cover_i);
                    };
                    // Título em português costuma não estar no catálogo: tenta o título exato
                    // e depois a busca geral, mostrando as opções para ela escolher a certa.
                    let docs = await search('title');
                    if (!docs.length) docs = await search('q');
                    if (!docs.length) { setCovers([]); setError('Não achei a capa desse livro. Tente o título original ou envie uma foto da capa.'); return; }
                    const options = docs.slice(0, 4).map((d: { cover_i: number; title?: string; author_name?: string[] }) => ({
                      image: 'https://covers.openlibrary.org/b/id/' + d.cover_i + '-M.jpg',
                      title: d.title ?? title, author: d.author_name?.[0] ?? '',
                    }));
                    if (options.length === 1) {
                      setCovers([]);
                      update({ image: options[0].image,
                        text: e.text || (options[0].author ? 'Autor(a): ' + options[0].author : e.text) });
                    } else setCovers(options);
                  } catch { setError('Não consegui buscar a capa agora. Confira a internet ou envie uma foto.'); }
                  finally { setBusy(false); }
                }}><Search size={15}/> Buscar capa pelo nome</button>
                {e.image && <button type="button" className="btn btn-secondary" onClick={() => update({ image: '' })}>Remover capa</button>}
              </div>
              {covers.length > 0 && <div>
                <span className="field-label">Toque na capa certa</span>
                <div className="pl-cover-options">
                  {covers.map(c => <button type="button" key={c.image} onClick={() => {
                    setCovers([]);
                    update({ image: c.image, text: e.text || (c.author ? 'Autor(a): ' + c.author : e.text) });
                  }}>
                    <img src={c.image} alt={'Capa de ' + c.title}/>
                    <span>{c.title}{c.author ? ' · ' + c.author : ''}</span>
                  </button>)}
                </div>
              </div>}
              <input type="file" accept="image/*" className="input" disabled={busy} aria-label="Enviar foto da capa" onChange={async ev => {
                const file = ev.target.files?.[0];
                if (!file) return;
                setBusy(true); setError('');
                try { update({ image: await thumbnail(file) }); }
                catch { setError('Não consegui abrir essa foto. Tente uma imagem JPEG ou PNG menor.'); }
                finally { setBusy(false); }
              }}/>
            </Field>
          </>}
          {(e.kind === 'note' || e.kind === 'book' || e.kind === 'shopping') && <>
            <Field label={e.kind === 'book' ? 'Autor, onde parei, o que achei' : e.kind === 'shopping' ? 'Observações (opcional)' : 'Anotações'}><textarea className="textarea" rows={4} value={e.text} onChange={ev => update({ text: ev.target.value })}/></Field>
            <Field label={e.kind === 'shopping' ? 'Itens da lista (um por linha)' : e.kind === 'book' ? 'Capítulos ou metas de leitura (uma por linha)' : 'Lista de tarefas (uma por linha)'}><textarea className="textarea" rows={3} value={list} onChange={ev => setList(ev.target.value)}/></Field>
            <label className="pl-toggle"><input type="checkbox" checked={e.pinned} onChange={ev => update({ pinned: ev.target.checked })}/>Fixar no início das notas</label>
          </>}
          {e.kind === 'wish' && <>
            <div className="pl-pair">
              <Field label="Preço (opcional)"><input className="input" inputMode="decimal" placeholder="Ex.: 49,90"
                value={e.priceCents != null ? (e.priceCents / 100).toFixed(2).replace('.', ',') : ''}
                onChange={ev => { const v = ev.target.value.replace(/[^0-9,]/g, ''); const n = parseFloat(v.replace(',', '.'));
                  update({ priceCents: v && Number.isFinite(n) ? Math.round(n * 100) : null }); }}/></Field>
              <Field label="Prioridade"><select className="select" value={e.priority ?? 'Média'}
                onChange={ev => update({ priority: ev.target.value as typeof e.priority })}>
                {['Baixa', 'Média', 'Alta'].map(pr => <option key={pr}>{pr}</option>)}
              </select></Field>
            </div>
            <Field label="Link (opcional)"><input className="input" type="url" placeholder="https://…" value={e.link ?? ''}
              onChange={ev => update({ link: ev.target.value.trim() })}/></Field>
            <label className="pl-toggle"><input type="checkbox" checked={!!e.bought}
              onChange={ev => update({ bought: ev.target.checked })}/>Já comprei</label>
            <Field label="Foto do aparelho (opcional)"><input type="file" accept="image/*" className="input" disabled={busy} onChange={async ev => {
              const file = ev.target.files?.[0];
              if (!file) return;
              setBusy(true); setError('');
              try { update({ image: await thumbnail(file) }); }
              catch { setError('Não consegui abrir essa foto. Tente uma imagem JPEG ou PNG menor.'); }
              finally { setBusy(false); }
            }}/></Field>
            {e.image && <button type="button" className="btn btn-secondary" onClick={() => update({ image: '' })}><img src={e.image} alt="" width="50"/> Remover foto</button>}
          </>}
          {e.kind === 'goal' && existing && e.status === 'Em andamento' && <button type="button" className="btn btn-secondary" disabled={busy}
            onClick={() => void submit('carry')}>Adiar para o próximo {monthly ? 'mês' : 'ano'}</button>}
        </>}
        {error && <div role="alert">{error}</div>}
      </div>
      <footer>
        {existing && <button className="btn btn-danger-ghost" type="button" disabled={busy} onClick={() => void submit('delete')}><Trash2 size={16}/> Excluir</button>}
        <button type="submit" className="btn btn-primary" disabled={busy}>{existing ? <Check size={16}/> : <Plus size={16}/>} Salvar</button>
      </footer>
    </form>
  </dialog>;
}
