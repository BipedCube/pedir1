import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  Download,
  Heart,
  Layers,
  Library,
  Moon,
  PlusCircle,
  Stethoscope,
  Sun,
} from 'lucide-react';
import type {
  AppSettings,
  CardDraft,
  CardSource,
  DeckName,
  PetProfile,
  RatingChoice,
  ReviewLogEntry,
  ScheduleState,
  StudyCard,
  StudySummaryDoc,
} from './types';
import {
  addCardsFromDrafts,
  db,
  exportFullBackup,
  importFullBackup,
  loadAllData,
  recordCardReview,
  saveScheduleState,
  saveSummaryDocument,
  toggleScheduleBlock,
  undoCardReview,
  type ReviewUndoSnapshot,
} from './lib/db';
import { formatRelativeDue, isCardDue, toLocalDateKey } from './lib/fsrsEngine';
import { TodayScreen } from './components/TodayScreen';
import { ClinicalPocketScreen } from './components/ClinicalPocketScreen';
import { ScheduleScreen } from './components/ScheduleScreen';
import { AddScreen } from './components/AddScreen';
import { LibraryScreen } from './components/LibraryScreen';
import { PetScreen } from './components/PetScreen';

type TabId = 'today' | 'clinical' | 'schedule' | 'add' | 'library' | 'pet';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface AppDataState {
  cards: StudyCard[];
  reviewLogs: ReviewLogEntry[];
  summaries: StudySummaryDoc[];
  pet: PetProfile;
  settings: AppSettings;
  schedule: ScheduleState;
}

export default function App() {
  const [data, setData] = useState<AppDataState | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('today');
  const [activeDeck, setActiveDeck] = useState<DeckName | 'Todos'>('Todos');
  const [undoStack, setUndoStack] = useState<ReviewUndoSnapshot[]>([]);
  const [prefillNotes, setPrefillNotes] = useState<{
    title: string;
    deck: DeckName;
    content: string;
  } | null>(null);
  const [prefillNonce, setPrefillNonce] = useState(0);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [now, setNow] = useState<Date>(() => new Date());
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3400);
  }, []);

  const refreshData = useCallback(async () => {
    const loaded = await loadAllData();
    setData(loaded);
    setNow(new Date());
  }, []);

  useEffect(() => {
    let cancelled = false;
    void loadAllData().then((loaded) => {
      if (!cancelled) {
        setData(loaded);
        setNow(new Date());
      }
    });
    const timer = window.setInterval(() => setNow(new Date()), 20_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!data) return;
    document.documentElement.setAttribute('data-theme', data.settings.theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', data.settings.theme === 'dark' ? '#0b1310' : '#117A50');
    }
  }, [data]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    const handler = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const dueCount = useMemo(() => {
    if (!data) return 0;
    return data.cards.filter((c) => isCardDue(c, now)).length;
  }, [data, now]);

  const pantryCount = useMemo(() => {
    if (!data) return 0;
    return data.pet.snacks + data.pet.meals + data.pet.coffees;
  }, [data]);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const result = await installPrompt.userChoice;
    if (result.outcome === 'accepted') {
      showToast('PediR1 instalado! Pronto para uso offline.');
    }
    setInstallPrompt(null);
  };

  const handleRateCard = async (cardId: string, rating: RatingChoice) => {
    const res = await recordCardReview(cardId, rating);
    setUndoStack((prev) => [...prev.slice(-19), res.undo]);
    await refreshData();
    const dueLabel = formatRelativeDue(res.updatedCard.fsrs.due);
    if (res.hitDailyGoalBonus) {
      showToast(`Meta diária batida! +${res.gainedXp} XP e +1 Cafézinho • Próxima: ${dueLabel}`);
    } else if (rating === 'again') {
      showToast(`Card volta ${dueLabel} • +${res.gainedXp} XP`);
    } else {
      showToast(`Próxima revisão: ${dueLabel} • +${res.gainedXp} XP e +1 Lanchinho`);
    }
  };

  const handleUndo = async () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    await undoCardReview(last);
    setUndoStack((prev) => prev.slice(0, -1));
    await refreshData();
    showToast('Última revisão desfeita.');
  };

  const handleCycleGoal = async () => {
    if (!data) return;
    const nextGoal = data.settings.dailyGoal === 10 ? 20 : data.settings.dailyGoal === 20 ? 30 : 10;
    const nextSettings: AppSettings = { ...data.settings, dailyGoal: nextGoal };
    await db.settings.put(nextSettings);
    setData((prev) => (prev ? { ...prev, settings: nextSettings } : prev));
    showToast(`Meta diária ajustada para ${nextGoal} cards.`);
  };

  const handleToggleRatingMode = async () => {
    if (!data) return;
    const nextMode = data.settings.ratingButtonsMode === 'two' ? 'four' : 'two';
    const nextSettings: AppSettings = { ...data.settings, ratingButtonsMode: nextMode };
    await db.settings.put(nextSettings);
    setData((prev) => (prev ? { ...prev, settings: nextSettings } : prev));
    showToast(
      nextMode === 'two'
        ? 'Modo 2 botões ativo (Errei / Acertei).'
        : 'Modo 4 botões ativo (Errei / Difícil / Bom / Fácil).'
    );
  };

  const handleToggleTheme = async () => {
    if (!data) return;
    const nextTheme = data.settings.theme === 'light' ? 'dark' : 'light';
    const nextSettings: AppSettings = { ...data.settings, theme: nextTheme };
    await db.settings.put(nextSettings);
    setData((prev) => (prev ? { ...prev, settings: nextSettings } : prev));
  };

  const handleSaveSchedule = async (nextSchedule: ScheduleState) => {
    const saved = await saveScheduleState(nextSchedule);
    setData((prev) => (prev ? { ...prev, schedule: saved } : prev));
  };

  const handleToggleScheduleBlock = async (blockId: string) => {
    const { gainedXp } = await toggleScheduleBlock(blockId);
    await refreshData();
    if (gainedXp > 0) {
      showToast(`Bloco concluído! +${gainedXp} XP para o companheiro.`);
    }
  };

  const handleSaveCards = async (drafts: CardDraft[], source: CardSource) => {
    const created = await addCardsFromDrafts(drafts, source);
    await refreshData();
    if (created.length === 1) {
      showToast('1 flashcard salvo na fila de Hoje • +10 XP');
    } else if (created.length > 1) {
      showToast(`${created.length} flashcards salvos na fila de Hoje!`);
    }
  };

  const handleSaveSummary = async (input: {
    title: string;
    deck: DeckName;
    format: StudySummaryDoc['format'];
    content: string;
    cardsGeneratedDelta?: number;
  }) => {
    await saveSummaryDocument(input);
    await refreshData();
    showToast('Resumo salvo na Biblioteca • +20 XP e +1 Marmita');
  };

  const handleUpdateCard = async (card: StudyCard) => {
    await db.cards.put(card);
    await refreshData();
    showToast('Card atualizado.');
  };

  const handleDeleteCard = async (cardId: string) => {
    await db.cards.delete(cardId);
    setUndoStack((prev) => prev.filter((u) => u.cardBefore.id !== cardId));
    await refreshData();
    showToast('Card excluído.');
  };

  const handleRescheduleNow = async (cardId: string) => {
    const existing = await db.cards.get(cardId);
    if (!existing) return;
    const ts = new Date();
    await db.cards.put({
      ...existing,
      updatedAt: ts.getTime(),
      fsrs: { ...existing.fsrs, due: ts },
    });
    await refreshData();
    showToast('Card reagendado para a fila de Hoje.');
  };

  const handleUpdateSummary = async (doc: StudySummaryDoc) => {
    await db.summaries.put(doc);
    await refreshData();
    showToast('Resumo atualizado.');
  };

  const handleDeleteSummary = async (docId: string) => {
    await db.summaries.delete(docId);
    await refreshData();
    showToast('Resumo excluído.');
  };

  const handleExtractFromSummary = (doc: StudySummaryDoc) => {
    setPrefillNotes({ title: doc.title, deck: doc.deck, content: doc.content });
    setPrefillNonce((n) => n + 1);
    setActiveTab('add');
    showToast('Rascunhos extraídos do resumo — edite antes de salvar.');
  };

  const handleUpdatePet = async (nextPet: PetProfile) => {
    await db.pet.put(nextPet);
    setData((prev) => (prev ? { ...prev, pet: nextPet } : prev));
  };

  const handleExportBackup = async () => {
    const bundle = await exportFullBackup();
    const json = JSON.stringify(bundle, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pedir1-backup-${toLocalDateKey(new Date())}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Backup JSON exportado com datas FSRS e cronograma.');
  };

  const handleImportBackup = async (jsonText: string) => {
    try {
      const { cardsCount, summariesCount } = await importFullBackup(jsonText);
      setUndoStack([]);
      await refreshData();
      showToast(`Backup restaurado: ${cardsCount} cards e ${summariesCount} resumos.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao importar backup JSON.');
    }
  };

  if (!data) {
    return (
      <div
        className="app-shell"
        style={{ alignItems: 'center', justifyContent: 'center', padding: 24 }}
      >
        <div className="card" style={{ textAlign: 'center', maxWidth: 320 }}>
          <div className="brand-mark" style={{ margin: '0 auto 12px' }}>
            P1
          </div>
          <div style={{ fontWeight: 700, fontSize: 15 }}>Carregando PediR1…</div>
          <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
            Abrindo banco local IndexedDB
          </div>
        </div>
      </div>
    );
  }

  const navItems: {
    id: TabId;
    label: string;
    mobileLabel: string;
    icon: typeof Layers;
    badge?: number;
  }[] = [
    {
      id: 'today',
      label: 'Hoje',
      mobileLabel: 'Hoje',
      icon: Layers,
      badge: dueCount > 0 ? dueCount : undefined,
    },
    { id: 'clinical', label: 'Plantão Clínico', mobileLabel: 'Plantão', icon: Stethoscope },
    { id: 'schedule', label: 'Cronograma', mobileLabel: 'Agenda', icon: CalendarDays },
    { id: 'add', label: 'Adicionar', mobileLabel: 'Novo', icon: PlusCircle },
    { id: 'library', label: 'Biblioteca', mobileLabel: 'Cards', icon: Library },
    {
      id: 'pet',
      label: 'Companheiro',
      mobileLabel: 'Pet',
      icon: Heart,
      badge: pantryCount > 0 ? pantryCount : undefined,
    },
  ];

  const isDark = data.settings.theme === 'dark';

  return (
    <div className="app-shell">
      {/* Desktop Sidebar */}
      <aside className="sidebar" aria-label="Navegação principal">
        <div>
          <div className="brand-row">
            <div className="brand-mark" aria-hidden="true">
              P1
            </div>
            <div>
              <div className="brand-title">PediR1</div>
              <div className="brand-sub">Pediatria &amp; Concursos</div>
            </div>
          </div>

          <nav className="side-nav">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className="side-nav-btn"
                  data-active={active}
                  onClick={() => setActiveTab(item.id)}
                >
                  <span className="side-nav-label">
                    <Icon size={17} />
                    {item.label}
                  </span>
                  {item.badge !== undefined && (
                    <span className={active ? 'badge badge-brand' : 'badge'}>{item.badge}</span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="sidebar-footer">
          {installPrompt && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ width: '100%' }}
              onClick={() => void handleInstallPwa()}
            >
              <Download size={14} /> Instalar app (PWA)
            </button>
          )}

          <div className="status-box">
            <div className="status-row">
              <span className="row-gap" style={{ gap: 7, fontWeight: 600 }}>
                <span className={`status-dot ${isOnline ? 'online' : 'offline'}`} />
                {isOnline ? 'Online' : 'Offline'}
              </span>
              <span className="mono muted" style={{ fontSize: 11 }}>
                FSRS v5
              </span>
            </div>
            <div className="muted" style={{ fontSize: 11, lineHeight: 1.4 }}>
              Dados salvos localmente no dispositivo (IndexedDB).
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ width: '100%' }}
            onClick={() => void handleToggleTheme()}
          >
            {isDark ? <Sun size={14} /> : <Moon size={14} />}
            {isDark ? 'Tema Claro' : 'Tema Escuro'}
          </button>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="mobile-header">
        <div className="brand-row" style={{ padding: 0 }}>
          <div className="brand-mark" aria-hidden="true">
            P1
          </div>
          <div>
            <div className="brand-title">PediR1</div>
            <div className="brand-sub" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <span className={`status-dot ${isOnline ? 'online' : 'offline'}`} />
              {isOnline ? 'Salvo no aparelho' : 'Modo offline ativo'}
            </div>
          </div>
        </div>

        <div className="row-gap">
          {installPrompt && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void handleInstallPwa()}
            >
              <Download size={14} /> Instalar
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-icon"
            aria-label={isDark ? 'Ativar tema claro' : 'Ativar tema escuro'}
            title={isDark ? 'Ativar tema claro' : 'Ativar tema escuro'}
            onClick={() => void handleToggleTheme()}
          >
            {isDark ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="main-wrap">
        {activeTab === 'today' && (
          <TodayScreen
            cards={data.cards}
            reviewLogs={data.reviewLogs}
            pet={data.pet}
            settings={data.settings}
            activeDeck={activeDeck}
            canUndo={undoStack.length > 0}
            onSelectDeck={setActiveDeck}
            onRateCard={handleRateCard}
            onUndo={handleUndo}
            onCycleGoal={handleCycleGoal}
            onToggleRatingMode={handleToggleRatingMode}
            onGoAdd={() => setActiveTab('add')}
            onGoPet={() => setActiveTab('pet')}
          />
        )}

        {activeTab === 'clinical' && <ClinicalPocketScreen />}

        {activeTab === 'schedule' && (
          <ScheduleScreen
            schedule={data.schedule}
            onSaveSchedule={handleSaveSchedule}
            onToggleBlock={handleToggleScheduleBlock}
            onGoStudy={() => setActiveTab('today')}
          />
        )}

        {activeTab === 'add' && (
          <AddScreen
            key={prefillNonce}
            existingCards={data.cards}
            prefillNotes={prefillNotes}
            onClearPrefill={() => setPrefillNotes(null)}
            onSaveCards={handleSaveCards}
            onSaveSummary={handleSaveSummary}
          />
        )}

        {activeTab === 'library' && (
          <LibraryScreen
            cards={data.cards}
            summaries={data.summaries}
            onUpdateCard={handleUpdateCard}
            onDeleteCard={handleDeleteCard}
            onRescheduleNow={handleRescheduleNow}
            onDeleteSummary={handleDeleteSummary}
            onUpdateSummary={handleUpdateSummary}
            onExtractFromSummary={handleExtractFromSummary}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
          />
        )}

        {activeTab === 'pet' && (
          <PetScreen
            pet={data.pet}
            onUpdatePet={handleUpdatePet}
            onGoStudy={() => setActiveTab('today')}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav className="mobile-bottom-nav" aria-label="Navegação inferior">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className="mobile-nav-btn"
              data-active={active}
              onClick={() => setActiveTab(item.id)}
            >
              <Icon size={18} />
              <span>{item.mobileLabel}</span>
              {item.badge !== undefined && <span className="mobile-nav-dot">{item.badge}</span>}
            </button>
          );
        })}
      </nav>

      {/* Toast Notification */}
      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <CheckCircle2 size={16} style={{ color: 'var(--brand)', flexShrink: 0 }} />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
