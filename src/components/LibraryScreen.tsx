import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Clock,
  Download,
  Pencil,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { DeckName, StudyCard, StudySummaryDoc } from '../types';
import { DECK_NAMES } from '../types';
import { formatRelativeDue, getFsrsStateLabel, isCardDue } from '../lib/fsrsEngine';
import { exportCardsToAnkiTxt, exportCardsToCsv } from '../lib/parsers';

interface LibraryScreenProps {
  cards: StudyCard[];
  summaries: StudySummaryDoc[];
  lastBackupAt?: number | null;
  onUpdateCard: (card: StudyCard) => Promise<void>;
  onDeleteCard: (cardId: string) => Promise<void>;
  onRescheduleNow: (cardId: string) => Promise<void>;
  onDeleteSummary: (docId: string) => Promise<void>;
  onUpdateSummary: (doc: StudySummaryDoc) => Promise<void>;
  onExtractFromSummary: (doc: StudySummaryDoc) => void;
  onExportBackup: () => Promise<void>;
  onImportBackup: (jsonText: string) => Promise<void>;
}

function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function LibraryScreen({
  cards,
  summaries,
  lastBackupAt,
  onUpdateCard,
  onDeleteCard,
  onRescheduleNow,
  onDeleteSummary,
  onUpdateSummary,
  onExtractFromSummary,
  onExportBackup,
  onImportBackup,
}: LibraryScreenProps) {
  const [subTab, setSubTab] = useState<'cards' | 'summaries'>('cards');
  const [search, setSearch] = useState('');
  const [deckFilter, setDeckFilter] = useState<DeckName | 'Todos'>('Todos');
  const [statusFilter, setStatusFilter] = useState<'all' | 'due' | 'scheduled'>('all');

  // Card inline editor state
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [editFront, setEditFront] = useState('');
  const [editBack, setEditBack] = useState('');
  const [editDeck, setEditDeck] = useState<DeckName>('Pediatria & Plantão');
  const [editTag, setEditTag] = useState('');
  const [editTip, setEditTip] = useState('');

  // Summary inline reader/editor state
  const [openDocId, setOpenDocId] = useState<string | null>(null);
  const [editingDoc, setEditingDoc] = useState(false);
  const [docEditTitle, setDocEditTitle] = useState('');
  const [docEditContent, setDocEditContent] = useState('');

  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const filteredCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cards
      .filter((c) => {
        if (deckFilter !== 'Todos' && c.deck !== deckFilter) return false;
        const due = isCardDue(c, now);
        if (statusFilter === 'due' && !due) return false;
        if (statusFilter === 'scheduled' && due) return false;
        if (!q) return true;
        return (
          c.front.toLowerCase().includes(q) ||
          c.back.toLowerCase().includes(q) ||
          c.tag.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [cards, deckFilter, statusFilter, search, now]);

  const filteredSummaries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return summaries.filter((s) => {
      if (deckFilter !== 'Todos' && s.deck !== deckFilter) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.content.toLowerCase().includes(q) ||
        s.deck.toLowerCase().includes(q)
      );
    });
  }, [summaries, deckFilter, search]);

  const openCardEditor = (c: StudyCard) => {
    setEditingCardId(c.id);
    setEditFront(c.front);
    setEditBack(c.back);
    setEditDeck(c.deck);
    setEditTag(c.tag);
    setEditTip(c.tip ?? '');
  };

  const commitCardEdit = async (original: StudyCard) => {
    if (!editFront.trim() || !editBack.trim()) return;
    await onUpdateCard({
      ...original,
      front: editFront.trim(),
      back: editBack.trim(),
      deck: editDeck,
      tag: editTag.trim() || 'Geral',
      tip: editTip.trim() || undefined,
      updatedAt: Date.now(),
    });
    setEditingCardId(null);
  };

  const openDoc = summaries.find((s) => s.id === openDocId) ?? null;

  return (
    <section className="page-section">
      <div className="page-header">
        <div>
          <h1 className="page-title">Biblioteca</h1>
          <p className="page-subtitle">
            Gerencie seus flashcards com datas reais do FSRS, leia resumos e faça backup portátil.
          </p>
        </div>
        <div className="chip-row" role="tablist" aria-label="Tipo de item na biblioteca">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'cards'}
            data-active={subTab === 'cards'}
            className="chip"
            onClick={() => setSubTab('cards')}
          >
            Meus Cards ({cards.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'summaries'}
            data-active={subTab === 'summaries'}
            className="chip"
            onClick={() => setSubTab('summaries')}
          >
            Meus Resumos ({summaries.length})
          </button>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="card card-compact row-between">
        <div style={{ position: 'relative', flex: '1 1 220px' }}>
          <Search
            size={14}
            className="muted"
            style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)' }}
          />
          <input
            type="search"
            className="input"
            style={{ paddingLeft: 32 }}
            placeholder={
              subTab === 'cards' ? 'Buscar pergunta, resposta ou tag...' : 'Buscar título ou conteúdo...'
            }
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="row-gap">
          <select
            className="select"
            style={{ width: 'auto' }}
            aria-label="Filtrar por deck"
            value={deckFilter}
            onChange={(e) => setDeckFilter(e.target.value as DeckName | 'Todos')}
          >
            <option value="Todos">Todos os decks</option>
            {DECK_NAMES.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          {subTab === 'cards' && (
            <select
              className="select"
              style={{ width: 'auto' }}
              aria-label="Filtrar por status FSRS"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'due' | 'scheduled')}
            >
              <option value="all">Todos os status</option>
              <option value="due">Pendentes agora</option>
              <option value="scheduled">Agendados (futuro)</option>
            </select>
          )}
        </div>
      </div>

      {/* CARDS TAB */}
      {subTab === 'cards' && (
        <div className="card divider-list" style={{ padding: 0, overflow: 'hidden' }}>
          {filteredCards.length === 0 ? (
            <div style={{ padding: 28, textAlign: 'center' }} className="muted">
              Nenhum card encontrado para este filtro.
            </div>
          ) : (
            filteredCards.map((c) => {
              const due = isCardDue(c, now);
              const isEditing = editingCardId === c.id;
              return (
                <div key={c.id} style={{ padding: '14px 18px' }}>
                  {isEditing ? (
                    <div className="stack-sm">
                      <div className="form-grid-2">
                        <select
                          className="select"
                          value={editDeck}
                          onChange={(e) => setEditDeck(e.target.value as DeckName)}
                        >
                          {DECK_NAMES.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                        <input
                          className="input"
                          value={editTag}
                          onChange={(e) => setEditTag(e.target.value)}
                          placeholder="Tag"
                        />
                      </div>
                      <textarea
                        className="textarea"
                        rows={2}
                        value={editFront}
                        onChange={(e) => setEditFront(e.target.value)}
                      />
                      <textarea
                        className="textarea"
                        rows={2}
                        value={editBack}
                        onChange={(e) => setEditBack(e.target.value)}
                      />
                      <input
                        className="input"
                        value={editTip}
                        onChange={(e) => setEditTip(e.target.value)}
                        placeholder="Nota / pegadinha (opcional)"
                      />
                      <div className="row-gap" style={{ justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setEditingCardId(null)}
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => void commitCardEdit(c)}
                        >
                          Salvar alterações
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="row-between" style={{ alignItems: 'flex-start' }}>
                      <div className="stack-sm" style={{ flex: 1, minWidth: 220 }}>
                        <div className="row-gap">
                          <span className="badge badge-brand">{c.deck}</span>
                          <span className="badge badge-muted">{c.tag}</span>
                          <span className={`badge ${due ? 'badge-warn' : 'badge-muted'}`}>
                            <Clock size={11} />
                            {due ? 'Pendente agora' : formatRelativeDue(c.fsrs.due, now)}
                          </span>
                          <span className="muted" style={{ fontSize: 11 }}>
                            {getFsrsStateLabel(c.fsrs.state)} • {c.fsrs.reps} rev
                          </span>
                        </div>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>{c.front}</div>
                        <div className="muted" style={{ fontSize: 13 }}>
                          {c.back}
                        </div>
                      </div>

                      <div className="row-gap" style={{ flexShrink: 0 }}>
                        {!due && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => void onRescheduleNow(c.id)}
                          >
                            Revisar hoje
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => openCardEditor(c)}
                          aria-label="Editar card"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger-ghost btn-sm"
                          onClick={() => {
                            if (window.confirm('Excluir este card e retirar da fila de estudo?')) void onDeleteCard(c.id);
                          }}
                          aria-label="Excluir card"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* SUMMARIES TAB */}
      {subTab === 'summaries' && (
        <div className="stack-md">
          {openDoc && (
            <div className="card stack-md">
              <div className="row-between">
                <div className="row-gap">
                  <span className="badge badge-brand">{openDoc.format}</span>
                  <span className="badge badge-muted">{openDoc.deck}</span>
                </div>
                <div className="row-gap">
                  {!editingDoc ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setDocEditTitle(openDoc.title);
                        setDocEditContent(openDoc.content);
                        setEditingDoc(true);
                      }}
                    >
                      <Pencil size={13} />
                      Editar
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={async () => {
                        await onUpdateSummary({
                          ...openDoc,
                          title: docEditTitle.trim() || openDoc.title,
                          content: docEditContent.trim() || openDoc.content,
                          updatedAt: Date.now(),
                        });
                        setEditingDoc(false);
                      }}
                    >
                      Salvar
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setOpenDocId(null);
                      setEditingDoc(false);
                    }}
                  >
                    Fechar
                  </button>
                </div>
              </div>

              {editingDoc ? (
                <div className="stack-sm">
                  <input
                    className="input"
                    value={docEditTitle}
                    onChange={(e) => setDocEditTitle(e.target.value)}
                  />
                  <textarea
                    className="textarea"
                    rows={6}
                    value={docEditContent}
                    onChange={(e) => setDocEditContent(e.target.value)}
                  />
                </div>
              ) : (
                <>
                  <h2 className="card-title" style={{ fontSize: 17 }}>
                    {openDoc.title}
                  </h2>
                  <div className="stack-sm">
                    {openDoc.content
                      .split(/\r?\n/)
                      .filter((l) => l.trim())
                      .map((line, i) => (
                        <div key={i} className="card-subtle" style={{ fontSize: 13 }}>
                          {line}
                        </div>
                      ))}
                  </div>
                </>
              )}

              <div className="row-between" style={{ paddingTop: 6, borderTop: '1px solid var(--border)' }}>
                <span className="muted" style={{ fontSize: 12 }}>
                  {openDoc.cardsGenerated} cards já gerados deste resumo
                </span>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onExtractFromSummary(openDoc)}
                >
                  <Sparkles size={14} />
                  Extrair flashcards editáveis
                </button>
              </div>
            </div>
          )}

          <div className="two-col two-col-even">
            {filteredSummaries.length === 0 ? (
              <div className="card muted" style={{ gridColumn: '1 / -1', textAlign: 'center' }}>
                Nenhum resumo salvo ainda. Use a aba Adicionar para colar ou subir resumos .txt / .md.
              </div>
            ) : (
              filteredSummaries.map((doc) => (
                <article key={doc.id} className="card card-compact stack-sm" style={{ justifyContent: 'space-between' }}>
                  <div className="stack-sm">
                    <div className="row-between">
                      <div className="row-gap">
                        <span className="badge badge-brand">{doc.format}</span>
                        <span className="badge badge-muted">{doc.deck}</span>
                      </div>
                      <span className="muted" style={{ fontSize: 11 }}>
                        {doc.cardsGenerated} cards
                      </span>
                    </div>
                    <h3 className="card-title">{doc.title}</h3>
                    <p className="muted" style={{ margin: 0, fontSize: 12 }}>
                      {doc.content.slice(0, 140)}
                      {doc.content.length > 140 ? '...' : ''}
                    </p>
                  </div>

                  <div className="row-between" style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-sm"
                      onClick={() => {
                        if (!window.confirm('Excluir este resumo? Os flashcards já criados serão mantidos.')) return;
                        if (openDocId === doc.id) setOpenDocId(null);
                        void onDeleteSummary(doc.id);
                      }}
                    >
                      <Trash2 size={13} />
                      Excluir
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setOpenDocId(doc.id);
                        setEditingDoc(false);
                      }}
                    >
                      <BookOpen size={13} />
                      Ler / Editar
                    </button>
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
      )}

      {/* Portability & Backup Bar */}
      <div className="card card-compact row-between">
        <div>
          <h2 className="card-title">Exportar &amp; Backup (Celular ↔ Computador)</h2>
          <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
            Seus dados ficam salvos offline neste aparelho. Exporte para o Anki (.txt/CSV são parciais) ou salve o backup completo (.json) com o planner, os estudos e o cronograma. Guarde esse arquivo em um lugar privado.
          </p>
          <div style={{ marginTop: 6 }}>
            <span className={`badge ${lastBackupAt ? 'badge-brand' : 'badge-warn'}`}>
              {lastBackupAt
                ? `Último backup .json: ${new Date(lastBackupAt).toLocaleDateString('pt-BR')}`
                : 'Nenhum backup .json salvo ainda — recomendado no iPhone'}
            </span>
          </div>
        </div>

        <div className="row-gap">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() =>
              downloadText(
                'pedir1_anki.txt',
                exportCardsToAnkiTxt(cards),
                'text/plain;charset=utf-8'
              )
            }
          >
            <Download size={13} />
            Anki (.txt)
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() =>
              downloadText('pedir1_cards.csv', exportCardsToCsv(cards), 'text/csv;charset=utf-8')
            }
          >
            <Download size={13} />
            CSV
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void onExportBackup()}
          >
            <Download size={13} />
            Backup (.json)
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => backupInputRef.current?.click()}
          >
            <Upload size={13} />
            Restaurar
          </button>
          <input
            ref={backupInputRef}
            type="file"
            accept=".json"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file || !window.confirm('Restaurar este backup substituirá os cards, resumos, revisões, cronograma e perfil neste aparelho. Se o arquivo incluir um planner, ele também substituirá o atual. Continuar?')) return;
              const reader = new FileReader();
              reader.onload = () => void onImportBackup(String(reader.result ?? ''));
              reader.onerror = () => window.alert('Não foi possível ler o backup.');
              reader.readAsText(file, 'UTF-8');
            }}
          />
        </div>
      </div>
    </section>
  );
}
