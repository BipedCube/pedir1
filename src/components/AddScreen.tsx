import { useMemo, useRef, useState } from 'react';
import { FileUp, Plus, Trash2, Upload } from 'lucide-react';
import type { CardDraft, CardSource, DeckName, StudyCard, StudySummaryDoc } from '../types';
import { DECK_NAMES } from '../types';
import {
  extractDraftsFromNotes,
  parseDelimitedFlashcards,
  type SeparatorChoice,
} from '../lib/parsers';

type AddMode = 'quick' | 'notes' | 'import';

interface AddScreenProps {
  existingCards: StudyCard[];
  prefillNotes?: { title: string; deck: DeckName; content: string } | null;
  onClearPrefill: () => void;
  onSaveCards: (drafts: CardDraft[], source: CardSource) => Promise<void>;
  onSaveSummary: (input: {
    title: string;
    deck: DeckName;
    format: StudySummaryDoc['format'];
    content: string;
    cardsGeneratedDelta?: number;
  }, drafts: CardDraft[], source: CardSource) => Promise<void>;
}

const ANKI_SAMPLE = `#separator:tab
Qual o principal agente da sepse neonatal precoce (< 48-72h)?\tStreptococcus agalactiae (GBS) e Escherichia coli.\tNeonatologia
No teste do coraçãozinho (RN ≥ 35 sem), qual o critério de normalidade?\tSatO2 ≥ 95% em MSD e MI, com diferença < 3% entre eles (realizado entre 24h e 48h).\tTriagem Neonatal
Qual vitamina é feita ao nascimento para prevenir doença hemorrágica do RN?\tVitamina K1 (fitomenadiona) 1 mg IM dose única (0,5 mg se < 1.500 g).\tSala de Parto`;

const NOTES_SAMPLE = `Icterícia patológica: início < 24h de vida, aumento > 5 mg/dL/dia, bilirrubina direta > 1-2 mg/dL ou duração > 14 dias no RNT.
Icterícia do aleitamento materno vs leite materno: aleitamento é precoce (1ª semana, perda de peso > 7-10% por baixa ingesta); leite materno é tardia (após 1ª semana, RN saudável ganhando peso).
Fototerapia (SBP): indicada conforme idade gestacional, horas de vida e fatores de risco (isoimunização, G6PD, sepse, asfixia) pelos gráficos da SBP.`;

export function AddScreen({
  existingCards,
  prefillNotes,
  onClearPrefill,
  onSaveCards,
  onSaveSummary,
}: AddScreenProps) {
  const [mode, setMode] = useState<AddMode>(prefillNotes ? 'notes' : 'quick');

  // Mode 1: Quick single card
  const [qDeck, setQDeck] = useState<DeckName>('Pediatria & Plantão');
  const [qTag, setQTag] = useState('');
  const [qFront, setQFront] = useState('');
  const [qBack, setQBack] = useState('');
  const [qTip, setQTip] = useState('');

  // Mode 2: Case / Error / Summary -> Editable Drafts
  const [nOrigin, setNOrigin] = useState<'CASO' | 'ERRO' | 'NOTA'>(prefillNotes ? 'NOTA' : 'CASO');
  const [nDeck, setNDeck] = useState<DeckName>(prefillNotes?.deck ?? 'Pediatria & Plantão');
  const [nTitle, setNTitle] = useState(prefillNotes?.title ?? '');
  const [nContent, setNContent] = useState(prefillNotes?.content ?? '');
  const [nSaveDoc, setNSaveDoc] = useState(!prefillNotes);
  const [nDrafts, setNDrafts] = useState<CardDraft[]>(() =>
    prefillNotes
      ? extractDraftsFromNotes(prefillNotes.content, prefillNotes.title, prefillNotes.deck)
      : []
  );

  // Mode 3: Anki / CSV / Quizlet importer
  const [impDeck, setImpDeck] = useState<DeckName>('Pediatria & Plantão');
  const [impSep, setImpSep] = useState<SeparatorChoice>('auto');
  const [impSkipHeader, setImpSkipHeader] = useState(false);
  const [impRaw, setImpRaw] = useState('');
  const [impEditableDrafts, setImpEditableDrafts] = useState<CardDraft[] | null>(null);

  const [saving, setSaving] = useState(false);
  const noteFileRef = useRef<HTMLInputElement | null>(null);
  const impFileRef = useRef<HTMLInputElement | null>(null);

  const existingFrontSet = useMemo(
    () => new Set(existingCards.map((c) => c.front.trim().toLowerCase())),
    [existingCards]
  );

  const parsedImport = useMemo(
    () =>
      parseDelimitedFlashcards(impRaw, {
        deck: impDeck,
        separator: impSep,
        skipHeader: impSkipHeader,
        existingFronts: existingFrontSet,
      }),
    [impRaw, impDeck, impSep, impSkipHeader, existingFrontSet]
  );

  const activeImportDrafts = impEditableDrafts ?? parsedImport.drafts;
  const importable = useMemo(() => {
    const seen = new Set(existingFrontSet);
    return activeImportDrafts.filter(d => {
      const front = d.front.trim().toLowerCase();
      if (!front || !d.back.trim() || seen.has(front)) return false;
      seen.add(front);
      return true;
    });
  }, [activeImportDrafts, existingFrontSet]);

  const handleSaveQuick = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qFront.trim() || !qBack.trim() || saving) return;
    setSaving(true);
    try {
      await onSaveCards(
        [
          {
            id: `q_${Date.now()}`,
            deck: qDeck,
            tag: qTag.trim() || 'Anotação pessoal',
            front: qFront.trim(),
            back: qBack.trim(),
            tip: qTip.trim() || undefined,
          },
        ],
        'Criado manualmente'
      );
      setQFront('');
      setQBack('');
      setQTip('');
      setQTag('');
    } catch {
      window.alert('Não foi possível concluir o salvamento. Confira o armazenamento do dispositivo.');
    } finally {
      setSaving(false);
    }
  };

  const handleReadNoteFile = (file: File | undefined) => {
    if (!file) return;
    const ext = (file.name.split('.').pop() ?? '').toLowerCase();
    if (ext !== 'txt' && ext !== 'md') {
      window.alert('Escolha um arquivo TXT ou Markdown, ou cole o texto do documento.');
      return;
    }
    const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
    setNTitle(cleanName);
    setNOrigin('NOTA');
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '').trim();
      setNContent(text);
      setNDrafts(extractDraftsFromNotes(text, cleanName, nDeck));
    };
    reader.readAsText(file, 'UTF-8');
  };

  const handleGenerateDrafts = () => {
    if (!nContent.trim()) return;
    const extracted = extractDraftsFromNotes(nContent, nTitle || 'Resumo de estudo', nDeck);
    setNDrafts(extracted);
  };

  const updateNoteDraft = (id: string, patch: Partial<CardDraft>) => {
    setNDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  };

  const removeNoteDraft = (id: string) => {
    setNDrafts((prev) => prev.filter((d) => d.id !== id));
  };

  const addBlankNoteDraft = () => {
    setNDrafts((prev) => [
      ...prev,
      {
        id: `blank_${Date.now()}`,
        deck: nDeck,
        tag: nTitle.trim().slice(0, 28) || 'Novo card',
        front: '',
        back: '',
      },
    ]);
  };

  const handleCommitNotes = async () => {
    const valid = nDrafts.filter((d) => d.front.trim() && d.back.trim());
    if (saving || (valid.length === 0 && !nSaveDoc)) return;
    if (nSaveDoc && (!nTitle.trim() || !nContent.trim())) {
      window.alert('Preencha o título e o texto ou desmarque a opção de salvar o resumo.');
      return;
    }
    setSaving(true);
    try {
      const source: CardSource =
        nOrigin === 'CASO'
          ? 'Caso da Residência'
          : nOrigin === 'ERRO'
            ? 'Erro de Questão'
            : 'Resumo importado';

      if (nSaveDoc && nTitle.trim() && nContent.trim()) {
        await onSaveSummary({
          title: nTitle.trim(),
          deck: nDeck,
          format: nOrigin,
          content: nContent.trim(),
          cardsGeneratedDelta: valid.length,
        }, valid, source);
      } else if (valid.length > 0) {
        await onSaveCards(valid, source);
      }
      setNTitle('');
      setNContent('');
      setNDrafts([]);
      setNSaveDoc(true);
      onClearPrefill();
    } catch {
      window.alert('Não foi possível concluir o salvamento. Confira o armazenamento do dispositivo.');
    } finally {
      setSaving(false);
    }
  };

  const handleReadImportFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setImpEditableDrafts(null);
      setImpRaw(String(reader.result ?? '').trim());
    };
    reader.readAsText(file, 'UTF-8');
  };

  const handleCommitImport = async () => {
    const valid = importable;
    if (valid.length === 0 || saving) return;
    setSaving(true);
    try {
      await onSaveCards(valid, 'Importado (Anki/CSV)');
      setImpRaw('');
      setImpEditableDrafts(null);
    } catch {
      window.alert('Não foi possível concluir o salvamento. Confira o armazenamento do dispositivo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="page-section">
      <div className="page-header">
        <div>
          <h1 className="page-title">Adicionar</h1>
          <p className="page-subtitle">
            Crie flashcards, transforme casos/resumos em cards ou importe do Anki — sempre editando antes de salvar.
          </p>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="chip-row" role="tablist" aria-label="Como deseja adicionar conteúdo">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'quick'}
          data-active={mode === 'quick'}
          className="chip"
          onClick={() => setMode('quick')}
        >
          Flashcard rápido
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'notes'}
          data-active={mode === 'notes'}
          className="chip"
          onClick={() => setMode('notes')}
        >
          Caso, Erro ou Resumo → Cards
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'import'}
          data-active={mode === 'import'}
          className="chip"
          onClick={() => setMode('import')}
        >
          Importar Anki / CSV
        </button>
      </div>

      {/* MODE 1: QUICK CARD */}
      {mode === 'quick' && (
        <form className="card stack-md" onSubmit={(e) => void handleSaveQuick(e)}>
          <div className="form-grid-2">
            <div className="field">
              <label className="field-label" htmlFor="q-deck">
                Deck
              </label>
              <select
                id="q-deck"
                className="select"
                value={qDeck}
                onChange={(e) => setQDeck(e.target.value as DeckName)}
              >
                {DECK_NAMES.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="q-tag">
                Subtema / Banca
              </label>
              <input
                id="q-tag"
                className="input"
                type="text"
                placeholder="Ex: PNI 2026 / EBSERH / Neo"
                value={qTag}
                onChange={(e) => setQTag(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="q-front">
              Pergunta (Frente)
            </label>
            <textarea
              id="q-front"
              className="textarea"
              rows={3}
              placeholder="Escreva a pergunta, caso clínico ou conceito..."
              value={qFront}
              onChange={(e) => setQFront(e.target.value)}
              required
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="q-back">
              Resposta objetiva (Verso)
            </label>
            <textarea
              id="q-back"
              className="textarea"
              rows={3}
              placeholder="Conduta, regra ou explicação direta..."
              value={qBack}
              onChange={(e) => setQBack(e.target.value)}
              required
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="q-tip">
              Pegadinha / Nota (opcional)
            </label>
            <input
              id="q-tip"
              className="input"
              type="text"
              placeholder="Ex: Cuidado para não confundir com..."
              value={qTip}
              onChange={(e) => setQTip(e.target.value)}
            />
          </div>

          <div className="row-between">
            <span className="muted" style={{ fontSize: 12 }}>
              O card entra imediatamente na fila FSRS de hoje (+10 XP).
            </span>
            <button
              type="submit"
              disabled={saving || !qFront.trim() || !qBack.trim()}
              className="btn btn-primary"
            >
              <Plus size={15} />
              Salvar flashcard
            </button>
          </div>
        </form>
      )}

      {/* MODE 2: CASE / ERROR / SUMMARY -> EDITABLE DRAFTS */}
      {mode === 'notes' && (
        <div className="stack-md">
          <div className="card stack-md">
            <div className="row-between">
              <div>
                <h2 className="card-title">Anotar caso, erro ou subir resumo (.txt / .md)</h2>
                <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                  Use linhas no formato <strong>Tópico: resposta</strong> ou <strong>P: / R:</strong> para extrair vários cards automaticamente.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setNTitle('Icterícia Neonatal — SBP');
                  setNDeck('Pediatria & Plantão');
                  setNOrigin('NOTA');
                  setNContent(NOTES_SAMPLE);
                  setNDrafts(extractDraftsFromNotes(NOTES_SAMPLE, 'Icterícia Neonatal — SBP', 'Pediatria & Plantão'));
                }}
              >
                Carregar exemplo
              </button>
            </div>

            <div
              className="dropzone"
              onClick={() => noteFileRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleReadNoteFile(e.dataTransfer.files?.[0]);
              }}
            >
              <input
                ref={noteFileRef}
                type="file"
                accept=".txt,.md"
                style={{ display: 'none' }}
                onChange={(e) => {
                  handleReadNoteFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <div className="row-gap" style={{ justifyContent: 'center' }}>
                <FileUp size={16} />
                <span style={{ fontWeight: 600 }}>
                  Arraste um resumo .txt ou .md aqui, ou clique para escolher
                </span>
              </div>
            </div>

            <div className="form-grid-2">
              <div className="field">
                <label className="field-label" htmlFor="n-title">
                  Título (anonimizado — sem nome de paciente)
                </label>
                <input
                  id="n-title"
                  className="input"
                  type="text"
                  placeholder="Ex: Lactente 4m com bronquiolite no PS"
                  value={nTitle}
                  onChange={(e) => setNTitle(e.target.value)}
                />
              </div>
              <div className="form-grid-2">
                <div className="field">
                  <label className="field-label" htmlFor="n-deck">
                    Deck
                  </label>
                  <select
                    id="n-deck"
                    className="select"
                    value={nDeck}
                    onChange={(e) => {
                      const deck = e.target.value as DeckName;
                      setNDeck(deck);
                      setNDrafts(prev => prev.map(draft => ({ ...draft, deck })));
                    }}
                  >
                    {DECK_NAMES.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="n-origin">
                    Tipo
                  </label>
                  <select
                    id="n-origin"
                    className="select"
                    value={nOrigin}
                    onChange={(e) => setNOrigin(e.target.value as 'CASO' | 'ERRO' | 'NOTA')}
                  >
                    <option value="CASO">Caso da Residência</option>
                    <option value="ERRO">Erro de Questão</option>
                    <option value="NOTA">Resumo / Diretriz</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="n-content">
                Texto do caso, erro ou resumo
              </label>
              <textarea
                id="n-content"
                className="textarea"
                rows={5}
                placeholder="Ex:&#10;Critério de internação na bronquiolite: SatO2 < 90-92%, apneia, esforço moderado/grave ou < 3 meses.&#10;Conduta de rotina: suporte (SF nasal, hidratação e O2 se hipoxemia), sem salbutamol nem corticoide."
                value={nContent}
                onChange={(e) => setNContent(e.target.value)}
              />
            </div>

            <div className="row-between">
              <label className="row-gap" style={{ fontSize: 12, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={nSaveDoc}
                  onChange={(e) => setNSaveDoc(e.target.checked)}
                  style={{ accentColor: 'var(--brand)' }}
                />
                Salvar este texto também na Biblioteca de Resumos (+1 Marmita)
              </label>
              <button
                type="button"
                disabled={!nContent.trim()}
                className="btn btn-primary"
                onClick={handleGenerateDrafts}
              >
                Extrair rascunhos editáveis
              </button>
            </div>
          </div>

          {/* Editable Drafts Review Stage */}
          {nDrafts.length > 0 && (
            <div className="card stack-md">
              <div className="row-between">
                <div>
                  <h2 className="card-title">
                    Revisar e editar antes de salvar ({nDrafts.length})
                  </h2>
                  <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                    Ajuste cada pergunta e resposta como preferir antes de enviar para o FSRS.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={addBlankNoteDraft}
                >
                  <Plus size={14} />
                  Mais um card
                </button>
              </div>

              <div className="stack-md">
                {nDrafts.map((draft, idx) => (
                  <div key={draft.id} className="card-subtle stack-sm">
                    <div className="row-between">
                      <span className="badge badge-brand">Rascunho #{idx + 1}</span>
                      <div className="row-gap">
                        <input
                          className="input"
                          style={{ width: 'min(220px, 54vw)', padding: '4px 8px', fontSize: 12 }}
                          value={draft.tag}
                          aria-label={`Tag do rascunho ${idx + 1}`}
                          onChange={(e) => updateNoteDraft(draft.id, { tag: e.target.value })}
                        />
                        <button
                          type="button"
                          className="btn btn-danger-ghost btn-sm"
                          onClick={() => removeNoteDraft(draft.id)}
                          aria-label={`Remover rascunho ${idx + 1}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    <div className="field">
                      <label className="field-label">Frente</label>
                      <textarea
                        className="textarea"
                        rows={2}
                        value={draft.front}
                        onChange={(e) => updateNoteDraft(draft.id, { front: e.target.value })}
                      />
                    </div>
                    <div className="field">
                      <label className="field-label">Verso</label>
                      <textarea
                        className="textarea"
                        rows={2}
                        value={draft.back}
                        onChange={(e) => updateNoteDraft(draft.id, { back: e.target.value })}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="row-between">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setNDrafts([])}
                >
                  Limpar rascunhos
                </button>
                <button
                  type="button"
                  disabled={saving}
                  className="btn btn-primary"
                  onClick={() => void handleCommitNotes()}
                >
                  Salvar {nDrafts.filter((d) => d.front.trim() && d.back.trim()).length} cards no FSRS
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODE 3: IMPORT ANKI / CSV / QUIZLET */}
      {mode === 'import' && (
        <div className="card stack-md">
          <div className="row-between">
            <div>
              <h2 className="card-title">Importar Flashcards (Anki, CSV ou Quizlet)</h2>
              <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                Suporta arquivos .txt / .tsv / .csv (incluindo cabeçalhos <code>#separator:tab</code> do Anki) e remove duplicados automaticamente.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setImpEditableDrafts(null);
                setImpDeck('Pediatria & Plantão');
                setImpSep('auto');
                setImpSkipHeader(false);
                setImpRaw(ANKI_SAMPLE);
              }}
            >
              Testar exemplo Anki
            </button>
          </div>

          <div
            className="dropzone"
            onClick={() => impFileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleReadImportFile(e.dataTransfer.files?.[0]);
            }}
          >
            <input
              ref={impFileRef}
              type="file"
              accept=".txt,.tsv,.csv"
              style={{ display: 'none' }}
              onChange={(e) => {
                handleReadImportFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <div className="row-gap" style={{ justifyContent: 'center' }}>
              <Upload size={16} />
              <span style={{ fontWeight: 600 }}>
                Arraste um arquivo .txt, .tsv ou .csv ou clique para escolher
              </span>
            </div>
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label className="field-label" htmlFor="imp-deck">
                Deck de destino
              </label>
              <select
                id="imp-deck"
                className="select"
                value={impDeck}
                onChange={(e) => {
                  setImpEditableDrafts(null);
                  setImpDeck(e.target.value as DeckName);
                }}
              >
                {DECK_NAMES.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="imp-sep">
                Separador
              </label>
              <select
                id="imp-sep"
                className="select"
                value={impSep}
                onChange={(e) => {
                  setImpEditableDrafts(null);
                  setImpSep(e.target.value as SeparatorChoice);
                }}
              >
                <option value="auto">Auto-detectar (Tab, ; , |)</option>
                <option value="tab">Tabulação (Anki / Quizlet)</option>
                <option value=";">Ponto e vírgula (;)</option>
                <option value=",">Vírgula (,)</option>
                <option value="|">Barra vertical (|)</option>
              </select>
            </div>
          </div>

          <label className="row-gap" style={{ fontSize: 12, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={impSkipHeader}
              onChange={(e) => {
                setImpEditableDrafts(null);
                setImpSkipHeader(e.target.checked);
              }}
              style={{ accentColor: 'var(--brand)' }}
            />
            Ignorar 1ª linha (cabeçalho da planilha)
          </label>

          <div className="field">
            <label className="field-label" htmlFor="imp-raw">
              Conteúdo (Frente ; Verso ; Tag opcional)
            </label>
            <textarea
              id="imp-raw"
              className="textarea mono"
              rows={5}
              placeholder="Pergunta 1;Resposta 1;Vacinas&#10;Pergunta 2;Resposta 2;SUS"
              value={impRaw}
              onChange={(e) => {
                setImpEditableDrafts(null);
                setImpRaw(e.target.value);
              }}
            />
          </div>

          {impRaw.trim().length > 0 && (
            <div className="stack-md" style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
              <div className="row-between">
                <div className="row-gap">
                  <span className="badge badge-brand">
                    {importable.length} pronto{importable.length === 1 ? '' : 's'}
                  </span>
                  <span className="badge badge-muted">
                    Separador: {parsedImport.detectedSeparator}
                  </span>
                  {activeImportDrafts.length > importable.length &&
                    <span className="badge badge-warn">Revise as edições. Há cards repetidos ou incompletos.</span>}
                  {parsedImport.duplicatesSkipped > 0 && (
                    <span className="badge badge-warn">
                      {parsedImport.duplicatesSkipped} duplicado
                      {parsedImport.duplicatesSkipped === 1 ? '' : 's'} ignorado
                      {parsedImport.duplicatesSkipped === 1 ? '' : 's'}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={saving || importable.length === 0}
                  className="btn btn-primary"
                  onClick={() => void handleCommitImport()}
                >
                  Importar {importable.length} cards para o FSRS
                </button>
              </div>

              {activeImportDrafts.length > 0 && (
                <div className="stack-sm">
                  {activeImportDrafts.slice(0, 15).map((d, idx) => (
                    <div key={d.id} className="card-subtle stack-sm">
                      <div className="row-between">
                        <span className="badge badge-muted">
                          #{idx + 1} • {d.tag}
                        </span>
                        <button
                          type="button"
                          className="btn btn-danger-ghost btn-sm"
                          onClick={() =>
                            setImpEditableDrafts(
                              activeImportDrafts.filter((item) => item.id !== d.id)
                            )
                          }
                          aria-label={`Remover linha ${idx + 1}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <div className="form-grid-2">
                        <input
                          className="input"
                          value={d.front}
                          aria-label={`Frente da linha ${idx + 1}`}
                          onChange={(e) =>
                            setImpEditableDrafts(
                              activeImportDrafts.map((item) =>
                                item.id === d.id ? { ...item, front: e.target.value } : item
                              )
                            )
                          }
                        />
                        <input
                          className="input"
                          value={d.back}
                          aria-label={`Verso da linha ${idx + 1}`}
                          onChange={(e) =>
                            setImpEditableDrafts(
                              activeImportDrafts.map((item) =>
                                item.id === d.id ? { ...item, back: e.target.value } : item
                              )
                            )
                          }
                        />
                      </div>
                    </div>
                  ))}
                  {activeImportDrafts.length > 15 && (
                    <p className="muted" style={{ margin: 0, fontSize: 12, textAlign: 'center' }}>
                      + {activeImportDrafts.length - 15} cards adicionais prontos para importar.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
