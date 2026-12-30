import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X, Trash2, Check } from 'lucide-react';

interface Props {
  title: string;
  close: () => void;
  submit: (remove: boolean) => Promise<unknown>;
  remove?: string;
  action?: string;
  children: ReactNode;
}

export function Modal({ title, close, submit, remove, action, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  async function commit(deleting: boolean) {
    if (busy || (deleting && !window.confirm(remove))) return;
    setBusy(true); setError('');
    try { await submit(deleting); close(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível salvar.'); }
    finally { setBusy(false); }
  }
  return <dialog className="pl-editor" aria-label={title} ref={ref} onCancel={ev => { ev.preventDefault(); if (!busy) close(); }}>
    <form onSubmit={ev => { ev.preventDefault(); void commit(false); }}>
      <header className="pl-between"><h2>{title}</h2>
        <button className="pl-icon" disabled={busy} type="button" aria-label="Fechar" onClick={close}><X size={17}/></button></header>
      <div className="pl-fields">{children}</div>
      {error && <div role="alert" style={{padding: '5px 16px'}}>{error}</div>}
      <footer>{remove && <button className="btn btn-danger-ghost" type="button" disabled={busy} onClick={() => void commit(true)}><Trash2 size={15}/>Excluir</button>}
        <button className="btn btn-primary" type="submit" disabled={busy}><Check size={16}/>{action ?? 'Salvar'}</button></footer>
    </form>
  </dialog>;
}
