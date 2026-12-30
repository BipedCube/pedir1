import { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  RefreshCcw,
  Flame,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import type {
  AppSettings,
  DeckName,
  PetProfile,
  RatingChoice,
  ReviewLogEntry,
  StudyCard,
} from '../types';
import { DECK_NAMES } from '../types';
import {
  computeRealStats,
  formatRelativeDue,
  getFsrsStateLabel,
  isCardDue,
  previewIntervals,
} from '../lib/fsrsEngine';
import type { BlockPlan, ReviewPlan } from '../lib/studyPlan';
import { PetSvg } from './PetSvg';

interface TodayScreenProps {
  cards: StudyCard[];
  reviewLogs: ReviewLogEntry[];
  pet: PetProfile;
  settings: AppSettings;
  activeDeck: DeckName | 'Todos';
  now: Date;
  reviews: ReviewPlan;
  blocks: BlockPlan;
  onGoSchedule: () => void;
  canUndo: boolean;
  onSelectDeck: (deck: DeckName | 'Todos') => void;
  onRateCard: (cardId: string, rating: RatingChoice) => Promise<void>;
  onUndo: () => Promise<void>;
  onCycleGoal: () => Promise<void>;
  onToggleRatingMode: () => Promise<void>;
  onGoAdd: () => void;
  onGoPet: () => void;
}

export function TodayScreen({
  cards,
  reviewLogs,
  pet,
  settings,
  activeDeck,
  canUndo,
  now,
  reviews,
  blocks,
  onGoSchedule,
  onSelectDeck,
  onRateCard,
  onUndo,
  onCycleGoal,
  onToggleRatingMode,
  onGoAdd,
  onGoPet,
}: TodayScreenProps) {
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const stats = useMemo(() => computeRealStats(reviewLogs, now), [reviewLogs, now]);

  const dueByDeck = useMemo(() => {
    const counts = new Map<string, number>();
    let total = 0;
    for (const c of cards) {
      if (isCardDue(c, now)) {
        total += 1;
        counts.set(c.deck, (counts.get(c.deck) ?? 0) + 1);
      }
    }
    counts.set('Todos', total);
    return counts;
  }, [cards, now]);

  const dueQueue = useMemo(() => {
    return cards
      .filter((c) => isCardDue(c, now) && (activeDeck === 'Todos' || c.deck === activeDeck))
      // Do not bury a due review behind a large batch of never-studied imports.
      .sort((a, b) => Number(a.fsrs.reps === 0) - Number(b.fsrs.reps === 0)
        || a.fsrs.due.getTime() - b.fsrs.due.getTime());
  }, [cards, activeDeck, now]);

  const nextUpcomingCard = useMemo(() => {
    const future = cards
      .filter((c) => !isCardDue(c, now) && (activeDeck === 'Todos' || c.deck === activeDeck))
      .sort((a, b) => new Date(a.fsrs.due).getTime() - new Date(b.fsrs.due).getTime());
    return future[0] ?? null;
  }, [cards, activeDeck, now]);

  const currentCard = dueQueue[0] ?? null;
  const currentCardKey = currentCard ? `${activeDeck}::${currentCard.id}` : null;
  const revealed = currentCardKey !== null && revealedKey === currentCardKey;

  const intervals = useMemo(() => {
    if (!currentCard) return null;
    return previewIntervals(currentCard.fsrs, now);
  }, [currentCard, now]);

  const handleRate = async (choice: RatingChoice) => {
    if (!currentCard || busy) return;
    setBusy(true);
    try {
      await onRateCard(currentCard.id, choice);
      setRevealedKey(null);
    } finally {
      setBusy(false);
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName ?? '').toUpperCase();
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || tag === 'BUTTON' && ['Space','Enter'].includes(e.code)) return;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!currentCard || busy) return;

      if (e.code === 'Space' && !revealed) {
        e.preventDefault();
        setRevealedKey(currentCardKey);
        return;
      }

      if (revealed) {
        if (settings.ratingButtonsMode === 'two') {
          if (e.key === '1') {
            e.preventDefault();
            void handleRate('again');
          } else if (e.key === '2' || e.code === 'Enter') {
            e.preventDefault();
            void handleRate('good');
          }
        } else {
          const map: Record<string, RatingChoice> = {
            '1': 'again',
            '2': 'hard',
            '3': 'good',
            '4': 'easy',
          };
          if (map[e.key]) {
            e.preventDefault();
            void handleRate(map[e.key]);
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const nextBlock = blocks.todayBlocks.find(b => !b.done && b.originalDate < blocks.today)
    ?? blocks.todayBlocks.find(b => !b.done);
  const blockDone = blocks.todayBlocks.filter(b => b.done).length;
  const isRecovery = blocks.recovery.some(r => r.date === blocks.today && !r.block.done);
  const totalPantry = pet.snacks + pet.meals + pet.coffees;
  const maxBar = Math.max(settings.dailyGoal, 10, ...stats.last7Days.map((d) => d.count));

  return (
    <section className="page-section">
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Hoje</h1>
          <p className="page-subtitle">
            {now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
        </div>
      </div>

      <section className="study-plan" aria-label="Plano de hoje">
        <div className="plan-tile plan-goal">
          <div className="row-between">
            <div>
              <div className="plan-label">
                {reviews.mode === 'off' ? 'Folga · revisão opcional'
                  : reviews.mode === 'shift' ? 'Plantão · meta leve' : 'Meta de hoje'}
              </div>
              <h2 className="plan-number">
                {reviews.target ? <>{reviews.completed} de {reviews.target} {reviews.target === 1 ? 'card' : 'cards'}</>
                  : 'Sem cards previstos'}
                {reviews.percent !== null && <span>{reviews.percent}%</span>}
              </h2>
            </div>
            <button type="button" className="btn btn-secondary btn-sm"
              title="Alterar a meta base de estudo entre 10, 20 e 30 cards"
              aria-label={`Alterar meta base de ${settings.dailyGoal} cards. Opções de 10, 20 ou 30`}
              onClick={() => void onCycleGoal()}>
              <RefreshCcw size={13} /> Base {settings.dailyGoal}
            </button>
          </div>
          <div className="progress-track" aria-hidden="true">
            <div className="progress-fill" style={{ width: `${reviews.percent ?? 0}%` }} />
          </div>
          <div className="plan-caption" aria-live="polite">
            {reviews.extra > 0
              ? `${reviews.base} da base + ${reviews.extra} para recuperar o atraso. `
              : reviews.mode === 'study' && reviews.base < settings.dailyGoal
                ? 'Meta ajustada aos cards disponíveis hoje. ' : ''}
            {reviews.overdue > 0
              ? `${reviews.overdue} ${reviews.overdue === 1 ? 'card da fila anterior' : 'cards da fila anterior'}.`
              : 'Cada card conta uma vez por dia, em todos os baralhos.'}
          </div>
        </div>

        <button type="button" className="plan-tile plan-agenda" onClick={onGoSchedule}>
          <span className="plan-label">
            <CalendarDays size={16} aria-hidden="true" />
            Blocos de hoje
            <ChevronRight size={16} aria-hidden="true" />
          </span>
          <span className="plan-number">
            {blocks.todayBlocks.length ? `${blockDone} de ${blocks.todayBlocks.length}` : 'Ver agenda'}
          </span>
          <small className="plan-caption">
            {isRecovery && '1 retomada · '}
            {nextBlock?.title ?? (blocks.todayBlocks.length ? 'Blocos de hoje concluídos'
              : blocks.pending.length ? 'Consulte a próxima retomada' : 'Nenhum bloco obrigatório hoje')}
          </small>
        </button>

        <div className="plan-tile plan-streak">
          <div className="plan-label"><Flame size={16} aria-hidden="true" /> Sequência</div>
          <div className="plan-number">
            {stats.streakDays} {stats.streakDays === 1 ? 'dia' : 'dias'}
          </div>
          <div className="plan-caption">Dias seguidos de revisão</div>
          <div className="streak-week" aria-hidden="true">
            {stats.last7Days.map(day => (
              <span key={day.key} data-studied={day.count > 0} title={`${day.label} · ${day.count} ${day.count === 1 ? 'revisão' : 'revisões'}`} />
            ))}
          </div>
        </div>
      </section>

      {/* Deck filter strip */}
      <div className="chip-row" role="tablist" aria-label="Filtrar revisões por deck">
        {(['Todos', ...DECK_NAMES] as const).map((deck) => {
          const count = dueByDeck.get(deck) ?? 0;
          return (
            <button
              key={deck}
              type="button"
              role="tab"
              aria-selected={activeDeck === deck}
              data-active={activeDeck === deck}
              className="chip"
              onClick={() => onSelectDeck(deck)}
            >
              {deck} ({count})
            </button>
          );
        })}
      </div>

      {/* Primary FSRS Review Stage */}
      <div className="card flashcard-stage">
        {currentCard && intervals ? (
          <>
            <div className="flashcard-meta">
              <div className="row-gap">
                <span className="badge badge-brand">{currentCard.deck}</span>
                <span className="badge badge-muted">{currentCard.tag}</span>
              </div>
              <span className="muted" style={{ fontSize: 12 }}>
                {getFsrsStateLabel(currentCard.fsrs.state)} • {dueQueue.length}{' '}
                {dueQueue.length === 1 ? 'pendente' : 'pendentes'}
              </span>
            </div>

            <div className="stack-md" style={{ flex: 1, justifyContent: 'center' }}>
              <div className="flashcard-front">{currentCard.front}</div>

              {revealed && (
                <div className="flashcard-answer">
                  <div
                    className="muted"
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                    }}
                  >
                    Resposta &amp; Conduta
                  </div>
                  <div className="flashcard-back">{currentCard.back}</div>
                  {currentCard.tip && (
                    <div className="card-subtle" style={{ fontSize: 12 }}>
                      <strong>Ponto de atenção: </strong>
                      <span className="muted">{currentCard.tip}</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div>
              {!revealed ? (
                <button
                  id="reveal-answer-btn"
                  type="button"
                  className="btn btn-primary btn-lg btn-full"
                  onClick={() => setRevealedKey(currentCardKey)}
                >
                  Mostrar resposta
                </button>
              ) : settings.ratingButtonsMode === 'two' ? (
                <div className="rating-grid-2">
                  <button
                    id="rate-again-btn"
                    type="button"
                    disabled={busy}
                    className="rate-btn rate-again"
                    onClick={() => void handleRate('again')}
                  >
                    <span>Errei</span>
                    <small>Volta em {intervals.again}</small>
                  </button>
                  <button
                    id="rate-good-btn"
                    type="button"
                    disabled={busy}
                    className="rate-btn rate-good"
                    onClick={() => void handleRate('good')}
                  >
                    <span>Acertei</span>
                    <small>Volta em {intervals.good}</small>
                  </button>
                </div>
              ) : (
                <div className="rating-grid-4">
                  <button
                    id="rate-again-btn"
                    type="button"
                    disabled={busy}
                    className="rate-btn rate-again"
                    onClick={() => void handleRate('again')}
                  >
                    <span>Errei</span>
                    <small>{intervals.again}</small>
                  </button>
                  <button
                    id="rate-hard-btn"
                    type="button"
                    disabled={busy}
                    className="rate-btn rate-hard"
                    onClick={() => void handleRate('hard')}
                  >
                    <span>Difícil</span>
                    <small>{intervals.hard}</small>
                  </button>
                  <button
                    id="rate-good-btn"
                    type="button"
                    disabled={busy}
                    className="rate-btn rate-good"
                    onClick={() => void handleRate('good')}
                  >
                    <span>Bom</span>
                    <small>{intervals.good}</small>
                  </button>
                  <button
                    id="rate-easy-btn"
                    type="button"
                    disabled={busy}
                    className="rate-btn rate-easy"
                    onClick={() => void handleRate('easy')}
                  >
                    <span>Fácil</span>
                    <small>{intervals.easy}</small>
                  </button>
                </div>
              )}
            </div>
          </>
        ) : (
          <div
            className="stack-md"
            style={{ alignItems: 'center', textAlign: 'center', margin: 'auto', padding: '24px 8px' }}
          >
            <div
              className="badge badge-brand"
              style={{ width: 48, height: 48, justifyContent: 'center', borderRadius: '50%' }}
            >
              <CheckCircle2 size={24} />
            </div>
            <div className="stack-sm">
              <h2 className="card-title" style={{ fontSize: 18 }}>
                Tudo revisado em &ldquo;{activeDeck}&rdquo;!
              </h2>
              <p className="muted" style={{ margin: 0, maxWidth: 420, fontSize: 13 }}>
                {nextUpcomingCard
                  ? `Seu próximo card neste filtro volta automaticamente: ${formatRelativeDue(nextUpcomingCard.fsrs.due, now)}.`
                  : 'Nenhum card agendado neste deck ainda. Adicione casos, erros ou importe seus flashcards.'}
              </p>
            </div>
            <div className="row-gap" style={{ justifyContent: 'center', paddingTop: 4 }}>
              <button type="button" className="btn btn-primary" onClick={onGoAdd}>
                <Plus size={15} />
                Adicionar ou importar cards
              </button>
              <button type="button" className="btn btn-secondary" onClick={onGoPet}>
                <Sparkles size={15} />
                Ver {pet.name}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Review footer bar: shortcuts, mode toggle, undo */}
      <div className="row-between" style={{ fontSize: 12, padding: '0 4px' }}>
        <div className="row-gap muted">
          <button
            type="button"
            className="link-btn"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
            onClick={() => void onToggleRatingMode()}
          >
            <SlidersHorizontal size={13} />
            {settings.ratingButtonsMode === 'two'
              ? 'Usar 4 botões'
              : 'Usar 2 botões'}
          </button>
          <span className="muted shortcuts">
            • <span className="kbd">Espaço</span> virar{' '}
            <span className="kbd">
              {settings.ratingButtonsMode === 'two' ? '1–2' : '1–4'}
            </span>{' '}
            classificar
          </span>
        </div>

        {canUndo && (
          <button
            id="undo-review-btn"
            type="button"
            className="link-btn"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            onClick={() => void onUndo()}
          >
            <RotateCcw size={13} />
            Desfazer última revisão
          </button>
        )}
      </div>

      {/* Real Metrics + Compact Mascot Row */}
      <div className="two-col">
        {/* 100% Real 7-day history */}
        <div className="card card-compact stack-md history-panel">
          <div className="row-between">
            <div>
              <h2 className="card-title">Revisões nos últimos 7 dias</h2>
              <p className="muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                Inclui as repetições de um mesmo card.
              </p>
            </div>
            <span className="badge badge-muted">
              Acertos em 30 dias:{' '}
              {stats.retention30d !== null ? `${stats.retention30d}%` : '—'}
            </span>
          </div>

          <div style={{ width: '100%', overflowX: 'auto' }}>
            <svg
              viewBox="0 0 320 135"
              style={{ width: '100%', height: 'auto', display: 'block' }}
              role="img"
              aria-label="Gráfico real de revisões dos últimos 7 dias"
            >
              {stats.last7Days.map((day, idx) => {
                const barW = 28;
                const gap = 15;
                const x = 16 + idx * (barW + gap);
                const chartH = 82;
                const baseY = 104;
                const h = day.count > 0 ? Math.max(8, Math.round((day.count / maxBar) * chartH)) : 4;
                const y = baseY - h;
                const fill =
                  day.count === 0
                    ? 'var(--border)'
                    : day.isToday
                      ? 'var(--brand)'
                      : 'var(--brand-bar-muted)';
                return (
                  <g key={day.key}>
                    <rect x={x} y={y} width={barW} height={h} rx={5} fill={fill} />
                    <text
                      x={x + barW / 2}
                      y={y - 6}
                      textAnchor="middle"
                      fill="var(--ink)"
                      fontSize="12"
                      fontWeight={day.isToday ? '700' : '500'}
                    >
                      {day.count}
                    </text>
                    <text
                      x={x + barW / 2}
                      y={124}
                      textAnchor="middle"
                      fill={day.isToday ? 'var(--ink)' : 'var(--ink-muted)'}
                      fontSize="12"
                      fontWeight={day.isToday ? '700' : '400'}
                    >
                      {day.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Mini Companheiro Card */}
        <div className="card card-compact stack-md pet-panel" style={{ justifyContent: 'space-between' }}>
          <div className="row-between" style={{ alignItems: 'flex-start' }}>
            <div className="stack-sm" style={{ flex: 1, minWidth: 0 }}>
              <div className="row-gap">
                <h2 className="card-title">{pet.name}</h2>
                <span className="badge badge-brand mono">{pet.xp} XP</span>
              </div>
              <p className="muted" style={{ margin: 0, fontSize: 12 }}>
                {totalPantry > 0
                  ? `${totalPantry} ${totalPantry === 1 ? 'item' : 'itens'} na despensa pronto${totalPantry === 1 ? '' : 's'} para alimentar.`
                  : 'Revise flashcards para ganhar lanchinhos na despensa!'}
              </p>
            </div>
            <div className="pet-idle" style={{ flexShrink: 0 }}>
              <PetSvg pet={pet} size={78} />
            </div>
          </div>

          <div className="stack-sm">
            <div className="row-between" style={{ fontSize: 12 }}>
              <span className="muted">Energia do companheiro</span>
              <span className="mono" style={{ fontWeight: 600 }}>
                {Math.round(pet.energy)}%
              </span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${Math.round(pet.energy)}%` }} />
            </div>
            <div style={{ paddingTop: 4 }}>
              <button type="button" className="btn btn-secondary btn-sm btn-full" onClick={onGoPet}>
                Alimentar &amp; vestir {pet.name}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
