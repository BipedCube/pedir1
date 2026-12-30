import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  BookOpen,
  Gift,
  Heart,
  Layers,
  LayoutDashboard,
  Library,
  Menu,
  Moon,
  PlusCircle,
  RefreshCw,
  Stethoscope,
  Sun,
  Wallet,
} from 'lucide-react';
import type {
  AppSettings,
  CardDraft,
  CardSource,
  DeckName,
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
import { blockPlan, reviewPlan, weekday } from './lib/studyPlan';
import { TodayScreen } from './components/TodayScreen';
import { ClinicalPocketScreen } from './components/ClinicalPocketScreen';
import { ScheduleScreen } from './components/ScheduleScreen';
import { AddScreen } from './components/AddScreen';
import { LibraryScreen } from './components/LibraryScreen';
import { PetScreen } from './components/PetScreen';
import type { PetProfile } from './types';

const PlannerScreen = lazy(() => import('./components/planner/PlannerScreen'));

type SectionId = 'inicio' | 'estudos' | 'vida' | 'lazer' | 'financas' | 'pet' | 'plantao';
type StudyTab = 'today' | 'schedule' | 'add' | 'library';

// Roteamento por hash: #/inicio, #/estudos/hoje, #/lazer/livros…
function parseRoute(hash: string): { section: SectionId; sub: string } {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const sections: SectionId[] = ['inicio', 'estudos', 'vida', 'lazer', 'financas', 'pet', 'plantao'];
  const section = sections.includes(parts[0] as SectionId) ? parts[0] as SectionId : 'inicio';
  return { section, sub: parts[1] ?? '' };
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface AppDataState {
  cards: StudyCard[];
  reviewLogs: ReviewLogEntry[];
  summaries: StudySummaryDoc[];
  settings: AppSettings;
  schedule: ScheduleState;
  pet: PetProfile;
}

export default function App() {
  const [data, setData] = useState<AppDataState | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('pedir1-sidebar') === 'recolhida');
  const navigate = useCallback((hash: string) => {
    if (window.location.hash === hash) setRoute(parseRoute(hash));
    else window.location.hash = hash;
    setMenuOpen(false);
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenuOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    const onHash = () => { setRoute(parseRoute(window.location.hash)); setMenuOpen(false); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const studyTab: StudyTab = route.sub === 'cronograma' ? 'schedule' : route.sub === 'novo' ? 'add'
    : route.sub === 'biblioteca' ? 'library' : 'today';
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
  const [pwaUpdateReady, setPwaUpdateReady] = useState(false);
  const updateSwRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const [now, setNow] = useState<Date>(() => new Date());
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      const updateSW = registerSW({
        onNeedRefresh() {
          setPwaUpdateReady(true);
        },
      });
      updateSwRef.current = updateSW;
    } catch {
      // Non-SW environments (e.g. unit test / preview)
    }
  }, []);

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
    }).catch(() => { if (!cancelled) setLoadFailed(true); });
    let day = toLocalDateKey(new Date());
    const syncClock = () => {
      const current = new Date();
      const nextDay = toLocalDateKey(current);
      if (day !== nextDay) {
        day = nextDay;
        void refreshData().catch(() => showToast('Não foi possível atualizar o plano. Reabra o app.'));
      } else {
        setNow(current);
      }
    };
    const timer = window.setInterval(syncClock, 20_000);
    document.addEventListener('visibilitychange', syncClock);
    window.addEventListener('pageshow', syncClock);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', syncClock);
      window.removeEventListener('pageshow', syncClock);
    };
  }, [refreshData, showToast]);

  useEffect(() => { window.scrollTo(0, 0); }, [route.section, route.sub]);

  useEffect(() => {
    if (!data?.settings.theme) return;
    document.documentElement.setAttribute('data-theme', data.settings.theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
    }
  }, [data?.settings.theme]);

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

  const today = toLocalDateKey(now);
  const blocks = useMemo(() => data && blockPlan(data.schedule, today), [data, today]);
  const reviews = useMemo(() => data && reviewPlan(
    data.cards, data.reviewLogs, data.settings.dailyGoal, data.schedule.dayModes[weekday(today)], now
  ), [data, today, now]);

  const dueCount = useMemo(() => {
    if (!data) return 0;
    return data.cards.filter((c) => isCardDue(c, now)).length;
  }, [data, now]);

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
    const res = await recordCardReview(cardId, rating).catch(() => null);
    if (!res) {
      showToast('Não foi possível registrar essa revisão. Confira a fila e o espaço disponível.');
      await refreshData();
      return;
    }
    setUndoStack((prev) => [...prev.slice(-19), res.undo]);
    await refreshData();
    const dueLabel = formatRelativeDue(res.updatedCard.fsrs.due);
    if (res.hitDailyGoalBonus) {
      showToast(`Meta diária atingida! Próxima revisão em ${dueLabel}`);
    } else if (rating === 'again') {
      showToast(`Card volta ${dueLabel}`);
    } else {
      showToast(`Próxima revisão: ${dueLabel}`);
    }
  };

  const handleUndo = async () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    try {
      await undoCardReview(last);
      showToast('Última revisão desfeita.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Não foi possível desfazer a revisão.');
    }
    setUndoStack((prev) => prev.slice(0, -1));
    await refreshData();
  };

  const handleCycleGoal = async () => {
    if (!data) return;
    const nextGoal = data.settings.dailyGoal === 10 ? 20 : data.settings.dailyGoal === 20 ? 30 : 10;
    const nextSettings: AppSettings = { ...data.settings, dailyGoal: nextGoal };
    await db.settings.update('singleton', { dailyGoal: nextGoal });
    setData((prev) => (prev ? { ...prev, settings: nextSettings } : prev));
    showToast(`Meta base de ${nextGoal} cards nos dias de estudo.`);
  };

  const handleToggleRatingMode = async () => {
    if (!data) return;
    const nextMode = data.settings.ratingButtonsMode === 'two' ? 'four' : 'two';
    const nextSettings: AppSettings = { ...data.settings, ratingButtonsMode: nextMode };
    await db.settings.update('singleton', { ratingButtonsMode: nextMode });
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
    await db.settings.update('singleton', { theme: nextTheme });
    setData((prev) => (prev ? { ...prev, settings: nextSettings } : prev));
  };

  const handleSaveSchedule = async (nextSchedule: ScheduleState) => {
    try {
      const saved = await saveScheduleState(nextSchedule);
      setData(prev => prev && { ...prev, schedule: saved });
      return true;
    } catch (error) {
      await refreshData();
      showToast(error instanceof Error ? error.message : 'Não foi possível salvar a agenda.');
      return false;
    }
  };

  const handleToggleScheduleBlock = async (blockId: string) => {
    try {
      await toggleScheduleBlock(blockId, db, new Date(), data?.schedule.periodStart);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Não foi possível marcar o bloco.');
    }
    await refreshData();
  };

  const handleSaveCards = async (drafts: CardDraft[], source: CardSource) => {
    const created = await addCardsFromDrafts(drafts, source);
    await refreshData();
    if (created.length === 1) {
      showToast('1 flashcard salvo na fila de Hoje');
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
  }, drafts: CardDraft[], source: CardSource) => {
    await db.transaction('rw', [db.cards, db.summaries, db.pet], async () => {
      await saveSummaryDocument(input);
      await addCardsFromDrafts(drafts, source);
    });
    await refreshData();
    showToast(`Resumo salvo na Biblioteca com ${drafts.length} cards`);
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
    setUndoStack(prev => prev.filter(u => u.cardBefore.id !== cardId));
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
    navigate('#/estudos/novo');
    showToast('Rascunhos extraídos do resumo — edite antes de salvar.');
  };

  const handleExportBackup = async () => {
    const exportedNow = Date.now();
    if (data) {
      const nextSettings: AppSettings = { ...data.settings, lastBackupAt: exportedNow };
      await db.settings.put(nextSettings);
      setData((prev) => (prev ? { ...prev, settings: nextSettings } : prev));
    }
    const bundle = await exportFullBackup();
    const json = JSON.stringify(bundle, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pedir1-backup-${toLocalDateKey(new Date(exportedNow))}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Backup exportado com planner, estudos e cronograma.');
  };

  const handleImportBackup = async (jsonText: string) => {
    try {
      const { cardsCount, summariesCount } = await importFullBackup(jsonText);
      setPrefillNotes(null);
      setActiveDeck('Todos');
      setUndoStack([]);
      await refreshData();
      showToast(`Backup restaurado: ${cardsCount} cards e ${summariesCount} resumos.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao importar backup JSON.');
    }
  };

  if (loadFailed) {
    return <main className="main-wrap">
      <div role="alert" className="card stack-md">
        <h1 className="page-title">Não foi possível abrir o armazenamento local</h1>
        <p>Confira o espaço livre e o acesso aos dados do site neste navegador. Evite limpar os dados do PediR1.</p>
        <button className="btn btn-primary" onClick={() => window.location.reload()}>Tentar de novo</button>
      </div>
    </main>;
  }

  if (!data || !blocks || !reviews) {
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

  const navItems: { id: SectionId; label: string; hash: string; icon: typeof Layers; badge?: number }[] = [
    { id: 'inicio', label: 'Início', hash: '#/inicio', icon: LayoutDashboard },
    { id: 'estudos', label: 'Estudos', hash: '#/estudos/hoje', icon: BookOpen, badge: dueCount > 0 ? dueCount : undefined },
    { id: 'vida', label: 'Vida pessoal', hash: '#/vida/agenda', icon: CalendarDays },
    { id: 'lazer', label: 'Lazer', hash: '#/lazer/wishlist', icon: Gift },
    { id: 'financas', label: 'Finanças', hash: '#/financas', icon: Wallet },
    { id: 'pet', label: 'Pet', hash: '#/pet', icon: Heart },
    { id: 'plantao', label: 'Plantão Clínico', hash: '#/plantao', icon: Stethoscope },
  ];

  const studyNavItems: { id: StudyTab; label: string; hash: string; icon: typeof Layers; badge?: number }[] = [
    { id: 'today', label: 'Estudar hoje', hash: '#/estudos/hoje', icon: Layers, badge: dueCount > 0 ? dueCount : undefined },
    { id: 'schedule', label: 'Cronograma', hash: '#/estudos/cronograma', icon: CalendarDays },
    { id: 'add', label: 'Novo resumo / flashcards', hash: '#/estudos/novo', icon: PlusCircle },
    { id: 'library', label: 'Biblioteca', hash: '#/estudos/biblioteca', icon: Library },
  ];

  const goStudy = (tab: StudyTab) => navigate(studyNavItems.find(i => i.id === tab)!.hash);
  const handleUpdatePet = async (next: PetProfile) => {
    await db.pet.put(next);
    setData(prev => prev && { ...prev, pet: next });
  };

  const isDark = data.settings.theme === 'dark';

  return (
    <div className="app-shell" data-collapsed={collapsed}>
      {menuOpen && <button className="sidebar-backdrop" aria-label="Fechar menu" onClick={() => setMenuOpen(false)} />}
      <aside className={"sidebar" + (menuOpen ? " sidebar-open" : "")} aria-label="Navegação principal">
        <div>
          <div className="brand-row">
            <div className="brand-mark" aria-hidden="true">
              P1
            </div>
            <div>
              <div className="brand-title">PediR1</div>
              <div className="brand-sub">Seu Life OS</div>
            </div>
          </div>

          <nav className="side-nav">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = route.section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className="side-nav-btn"
                  data-active={active}
                  aria-current={active ? 'page' : undefined}
                  title={item.label}
                  onClick={() => navigate(item.hash)}
                >
                  <span className="side-nav-label">
                    <Icon size={17} />
                    <span className="side-nav-text">{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span className={active ? 'badge badge-brand' : 'badge'}>{item.badge}</span>
                  )}
                </button>
              );
            })}
          </nav>
          <button type="button" className="side-nav-btn sidebar-collapse" aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
            onClick={() => { const next = !collapsed; setCollapsed(next);
              localStorage.setItem('pedir1-sidebar', next ? 'recolhida' : 'aberta'); }}>
            <span className="side-nav-label">{collapsed ? <ChevronRight size={17}/> : <ChevronLeft size={17}/>}
              <span className="side-nav-text">Recolher menu</span></span>
          </button>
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
                FSRS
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
        <button type="button" className="btn btn-secondary btn-icon" aria-label="Abrir menu"
          aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
          <Menu size={18} />
        </button>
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
        {pwaUpdateReady && (
          <div className="clinical-alert-ok row-between" role="status" style={{ marginBottom: 14 }}>
            <div className="row-gap" style={{ gap: 8 }}>
              <RefreshCw size={15} style={{ flexShrink: 0 }} />
              <span>
                <strong>Nova versão do PediR1 disponível.</strong> Atualize quando terminar o que está fazendo.
              </span>
            </div>
            <div className="row-gap">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void updateSwRef.current?.(true)}
              >
                Atualizar agora
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setPwaUpdateReady(false)}
              >
                Depois
              </button>
            </div>
          </div>
        )}

        {(route.section === 'inicio' || route.section === 'vida' || route.section === 'lazer' || route.section === 'financas') && (
          <Suspense fallback={<div role="status">Abrindo o planner…</div>}>
            <PlannerScreen
              section={route.section}
              sub={route.sub}
              navigate={navigate}
              lastBackupAt={data.settings.lastBackupAt}
              onExportBackup={handleExportBackup}
              now={now}
              blocks={blocks}
              reviews={reviews}
              toggleBlock={handleToggleScheduleBlock}
              study={() => { setActiveDeck('Todos'); goStudy('today'); }}
              schedule={() => goStudy('schedule')}
              notify={showToast}
            />
          </Suspense>
        )}

        {route.section === 'estudos' && <>
          <nav className="study-nav" aria-label="Estudos">
            {studyNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <button key={item.id} type="button" aria-current={studyTab === item.id ? 'page' : undefined}
                  onClick={() => navigate(item.hash)}>
                  <Icon size={15} /> {item.label}
                  {item.badge !== undefined && <span className="badge">{item.badge}</span>}
                </button>
              );
            })}
          </nav>
        {studyTab === 'today' && (
          <TodayScreen
            cards={data.cards}
            reviewLogs={data.reviewLogs}
            settings={data.settings}
            activeDeck={activeDeck}
            now={now}
            reviews={reviews}
            blocks={blocks}
            onGoSchedule={() => goStudy('schedule')}
            canUndo={undoStack.length > 0}
            onSelectDeck={setActiveDeck}
            onRateCard={handleRateCard}
            onUndo={handleUndo}
            onCycleGoal={handleCycleGoal}
            onToggleRatingMode={handleToggleRatingMode}
            onGoAdd={() => goStudy('add')}
          />
        )}

        {studyTab === 'schedule' && (
          <ScheduleScreen
            key={today}
            schedule={data.schedule}
            plan={blocks}
            reviews={reviews}
            onSaveSchedule={handleSaveSchedule}
            onToggleBlock={handleToggleScheduleBlock}
            onGoStudy={() => { setActiveDeck('Todos'); goStudy('today'); }}
          />
        )}

        {studyTab === 'add' && (
          <AddScreen
            key={prefillNonce}
            existingCards={data.cards}
            prefillNotes={prefillNotes}
            onClearPrefill={() => setPrefillNotes(null)}
            onSaveCards={handleSaveCards}
            onSaveSummary={handleSaveSummary}
          />
        )}

        {studyTab === 'library' && (
          <LibraryScreen
            cards={data.cards}
            summaries={data.summaries}
            lastBackupAt={data.settings.lastBackupAt}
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
        </>}

        {route.section === 'pet' && <PetScreen pet={data.pet} onUpdatePet={handleUpdatePet}
          onGoStudy={() => { setActiveDeck('Todos'); goStudy('today'); }} />}
        {route.section === 'plantao' && <ClinicalPocketScreen />}

      </main>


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
