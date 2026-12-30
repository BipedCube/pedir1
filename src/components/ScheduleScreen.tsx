import { useMemo, useState } from 'react';
import {
  CalendarCheck,
  CalendarDays,
  Check,
  Play,
  Plus,
  Stethoscope,
  Trash2,
} from 'lucide-react';
import {
  SCHEDULE_CATEGORIES,
  WEEKDAYS,
  type DayMode,
  type ScheduleBlock,
  type ScheduleCategory,
  type ScheduleState,
  type WeekdayKey,
} from '../types';

import { dateOfDay, shortDate, weekday, type BlockPlan, type ReviewPlan } from '../lib/studyPlan';

interface ScheduleScreenProps {
  plan: BlockPlan;
  reviews: ReviewPlan;
  schedule: ScheduleState;
  onSaveSchedule: (next: ScheduleState) => Promise<boolean>;
  onToggleBlock: (blockId: string) => Promise<void>;
  onGoStudy: () => void;
}

const DAY_MODE_INFO: Record<DayMode, { label: string; hint: string; badgeClass: string }> = {
  study: {
    label: 'Dia de Estudo',
    hint: 'Ritmo cheio: revisão FSRS + questões ou resumos.',
    badgeClass: 'badge badge-brand',
  },
  shift: {
    label: 'Dia de Plantão',
    hint: 'Modo leve: só 10–15 min de FSRS para manter a sequência.',
    badgeClass: 'badge badge-warn',
  },
  off: {
    label: 'Folga / Leve',
    hint: 'Descanso prioritário + revisão rápida opcional.',
    badgeClass: 'badge',
  },
};

const DURATION_PRESETS = ['15 min', '30 min', '45 min', '60 min', '12h'];

export function ScheduleScreen({
  schedule,
  plan,
  reviews,
  onSaveSchedule,
  onToggleBlock,
  onGoStudy,
}: ScheduleScreenProps) {
  const todayKey = weekday(plan.today);
  const [selectedDay, setSelectedDay] = useState<WeekdayKey>(todayKey);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<ScheduleCategory>('Revisão FSRS');
  const [newDuration, setNewDuration] = useState('20 min');

  const dayMeta = useMemo(
    () => WEEKDAYS.find((d) => d.key === selectedDay) ?? WEEKDAYS[0],
    [selectedDay]
  );

  const dayBlocks = useMemo(
    () => schedule.blocks.filter((b) => b.day === selectedDay),
    [schedule.blocks, selectedDay]
  );

  const selectedDate = dateOfDay(plan.today, selectedDay);
  const assigned = plan.recovery.filter(r => r.date === selectedDate);
  const scheduledDates = new Map(plan.recovery.map(r => [r.block.id, r.date]));

  const currentMode = schedule.dayModes[selectedDay] ?? 'study';

  const handleSetDayMode = async (mode: DayMode) => {
    await onSaveSchedule({
      ...schedule,
      dayModes: { ...schedule.dayModes, [selectedDay]: mode },
    });
  };

  const handleAddBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const block: ScheduleBlock = {
      id: `sch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      day: selectedDay,
      title: newTitle.trim(),
      category: newCategory,
      duration: newDuration.trim() || '20 min',
      done: false,
      startsOn: plan.today,
    };
    const saved = await onSaveSchedule({
      ...schedule,
      blocks: [...schedule.blocks, block],
    });
    if (saved) setNewTitle('');
  };

  const handleDeleteBlock = async (id: string) => {
    if (!window.confirm('Excluir este bloco da rotina semanal? As pendências das semanas anteriores serão mantidas.')) return;
    await onSaveSchedule({
      ...schedule,
      blocks: schedule.blocks.filter((b) => b.id !== id),
    });
  };

  return (
    <section className="page-section">
      <div className="page-header">
        <div>
          <h1 className="page-title">Cronograma</h1>
          <p className="page-subtitle">
            Semana de {shortDate(dateOfDay(plan.today, 'seg'))} a {shortDate(dateOfDay(plan.today, 'dom'))} · Renovação automática
          </p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onGoStudy}>
          <Play size={14} /> {reviews.mode === 'off' ? 'Revisão opcional' : 'Cards de hoje'} · {reviews.completed}/{reviews.target}
        </button>
      </div>

      <section className="card card-compact stack-sm history-panel" aria-label="Aproveitamento da agenda">
        <div className="row-between">
          <div className="row-gap">
            <CalendarDays size={17} style={{ color: 'var(--brand-link)' }} />
            <h2 className="card-title">Aproveitamento até hoje</h2>
          </div>
          <span className="badge badge-brand">{plan.percent === null ? '—' : plan.percent + '%'}</span>
        </div>
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${plan.percent ?? 0}%` }} />
        </div>
        <div className="plan-caption">
          {plan.total === 0 ? 'Nenhum bloco de estudo previsto até hoje.'
            : `${plan.done} de ${plan.total} blocos de estudo concluídos. `}
          {plan.pending.length > 0 && `${plan.pending.length} em atraso.`}
        </div>
        {plan.pending.length > 0 && (
          <details className="planner-details">
            <summary>Ver pendências e próximas datas</summary>
            <ul className="backlog-list">
              {plan.pending.map(b => (
                <li key={b.id}>
                  <button type="button" className="btn btn-secondary btn-sm"
                    aria-label={`Concluir pendência de ${shortDate(b.originalDate)} · ${b.title}`}
                    onClick={() => void onToggleBlock(b.id)}><Check size={15} /></button>
                  <span style={{ flex: 1 }}>{b.title}<small>De {shortDate(b.originalDate)} · {b.duration}</small></span>
                  <span className="badge badge-warn">
                    {scheduledDates.has(b.id) ? shortDate(scheduledDates.get(b.id)!) : 'Na fila'}
                  </span>
                </li>
              ))}
            </ul>
            {plan.remaining > 0 && <p>
              {plan.remaining} na fila para depois dos próximos 7 dias. Reserve dias de estudo para recuperar esses blocos.
            </p>}
          </details>
        )}
        <details className="planner-details">
          <summary>Como o plano se ajusta</summary>
          <p>Semana completa, sem retomadas de semanas anteriores · {plan.weekDone} de {plan.weekTotal} blocos de estudo.</p>
          <p>O percentual considera os blocos de estudo da semana até hoje e as pendências trazidas de outras semanas. Blocos de plantão ou descanso e atividades em folgas ficam fora da conta. Revisões marcadas no dia de plantão contam normalmente.</p>
          <p>Marque os blocos ao terminar. A primeira conclusão de cada ocorrência rende 15 XP. Toda segunda a rotina recomeça. A agenda distribui um bloco atrasado por dia de estudo, começando pelo mais antigo. Você também pode concluir pendências direto na lista.</p>
          <p>A meta considera os cards disponíveis até o fim do dia. A meta base recebe um terço da fila anterior, arredondado para cima, com acréscimo máximo de 50%. Em plantões são até 10 cards e na folga a revisão é opcional.</p>
          <p>O progresso conta cada card uma vez por dia. A taxa de acertos considera todas as respostas. Só o FSRS determina a próxima revisão.</p>
        </details>
      </section>

      {/* Day Selector Strip */}
      <div className="weekday-strip" role="tablist" aria-label="Dias da semana">
        {WEEKDAYS.map((day) => {
          const date = dateOfDay(plan.today, day.key);
          const blocks = [...schedule.blocks.filter(b => b.day === day.key),
            ...plan.recovery.filter(r => r.date === date).map(r => r.block)];
          const done = blocks.filter((b) => b.done).length;
          const mode = schedule.dayModes[day.key] ?? 'study';
          const isToday = day.key === todayKey;
          return (
            <button
              key={day.key}
              type="button"
              role="tab"
              aria-selected={selectedDay === day.key}
              aria-label={`${day.label}, ${shortDate(date)}${isToday ? ', hoje' : ''}, ${done} de ${blocks.length} blocos`}
              className="weekday-pill"
              data-active={selectedDay === day.key}
              onClick={() => setSelectedDay(day.key)}
            >
              <span style={{ fontWeight: 700, fontSize: 13 }}>
                {day.short}
                {isToday ? ' •' : ''}
              </span>
              <span
                className="mono"
                style={{
                  fontSize: 10.5,
                  opacity: 0.88,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 2,
                }}
              >
                {mode === 'shift' && <Stethoscope size={10} aria-label="Dia de plantão" />}
                {done}/{blocks.length}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected Day Panel */}
      <div className="card stack-md">
        <div className="row-between">
          <div>
            <div className="row-gap">
              <h2 className="card-title">{dayMeta.label} · {shortDate(selectedDate)}</h2>
              {selectedDay === todayKey && <span className="badge badge-brand">Hoje</span>}
            </div>
            <p className="muted" style={{ margin: '3px 0 0', fontSize: 12 }}>
              {DAY_MODE_INFO[currentMode].hint}
            </p>
          </div>

          <div className="segmented" aria-label="Tipo de dia">
            {(['study', 'shift', 'off'] as DayMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                className="seg-btn"
                data-active={currentMode === mode}
                aria-pressed={currentMode === mode}
                onClick={() => void handleSetDayMode(mode)}
              >
                {mode === 'study' ? 'Estudo' : mode === 'shift' ? 'Plantão' : 'Folga'}
              </button>
            ))}
          </div>
        </div>

        {assigned.map(({ block }) => (
          <div className="schedule-row recovery-row" key={block.id} data-done={block.done}>
            <button type="button" className="schedule-check" data-done={block.done}
              aria-label={`Retomada de ${shortDate(block.originalDate)} · ${block.title}`}
              aria-pressed={block.done} onClick={() => void onToggleBlock(block.id)}>
              {block.done && <Check size={16} />}
            </button>
            <div className="stack-sm">
              <div className="row-gap">
                <span className="badge badge-warn"><CalendarCheck size={13} /> Retomada de {shortDate(block.originalDate)}</span>
                <span className="muted">{block.duration}</span>
              </div>
              <strong>{block.title}</strong>
              {!block.done && block.category === 'Revisão FSRS' &&
                <button type="button" className="btn btn-secondary btn-sm" onClick={onGoStudy}>
                  <Play size={13} /> Revisar cards
                </button>}
            </div>
          </div>
        ))}

        {dayBlocks.length === 0 && !assigned.length ? (
          <div className="card-subtle" style={{ textAlign: 'center', padding: '18px 14px' }}>
            <div className="muted" style={{ fontSize: 13 }}>
              Nenhum bloco agendado para {dayMeta.label}. Adicione um abaixo.
            </div>
          </div>
        ) : (
          <div className="stack-sm">
            {dayBlocks.map((block) => (
              <div
                key={block.id}
                className="schedule-row"
                data-done={block.done}
              >
                <button
                  type="button"
                  className="schedule-check"
                  data-done={block.done}
                  aria-pressed={block.done}
                  aria-label={`${block.done ? 'Desmarcar bloco' : 'Marcar bloco como concluído'} · ${block.title}`}
                  onClick={() => void onToggleBlock(block.id)}
                >
                  {block.done && <Check size={14} />}
                </button>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontWeight: 600,
                      fontSize: 14,
                      textDecoration: block.done ? 'line-through' : 'none',
                      opacity: block.done ? 0.65 : 1,
                    }}
                  >
                    {block.title}
                  </div>
                  <div className="row-gap" style={{ marginTop: 4 }}>
                    <span
                      className={
                        block.category === 'Plantão / Residência'
                          ? 'badge badge-warn'
                          : block.category === 'Revisão FSRS'
                            ? 'badge badge-brand'
                            : 'badge'
                      }
                    >
                      {block.category === 'Plantão / Residência' && <Stethoscope size={11} />}
                      {block.category}
                    </span>
                    <span className="muted mono" style={{ fontSize: 12 }}>
                      {block.duration}
                    </span>
                    {scheduledDates.has(block.id) && !block.done &&
                      <span className="badge badge-warn">Retomar em {shortDate(scheduledDates.get(block.id)!)}</span>}
                    {!block.done && selectedDate < (block.startsOn ?? schedule.periodStart ?? plan.today) &&
                      <span className="muted">A partir da próxima semana</span>}
                  </div>
                </div>

                <div className="row-gap schedule-actions">
                  {block.category === 'Revisão FSRS' && !block.done && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={onGoStudy}
                    >
                      <Play size={12} /> Revisar
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-danger-ghost btn-sm"
                    aria-label="Excluir bloco"
                    onClick={() => void handleDeleteBlock(block.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Quick Add Block Form */}
        <form
          className="card-subtle stack-sm"
          style={{ marginTop: 4 }}
          onSubmit={(e) => void handleAddBlock(e)}
        >
          <div style={{ fontWeight: 600, fontSize: 13 }}>
            Adicionar bloco em {dayMeta.short}
          </div>

          <div className="field">
            <input
              type="text"
              className="input"
              placeholder="Ex: 15 questões de Neonatologia, Plantão 12h, Revisar PNI..."
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
          </div>

          <div className="form-grid-2">
            <select
              className="select"
              aria-label="Categoria do bloco"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as ScheduleCategory)}
            >
              {SCHEDULE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <div className="row-gap" style={{ flexWrap: 'nowrap' }}>
              <input
                type="text"
                className="input"
                aria-label="Duração"
                style={{ width: 96, flexShrink: 0 }}
                value={newDuration}
                onChange={(e) => setNewDuration(e.target.value)}
              />
              <button
                type="submit"
                disabled={!newTitle.trim()}
                className="btn btn-primary"
                style={{ flex: 1 }}
              >
                <Plus size={15} /> Adicionar
              </button>
            </div>
          </div>

          <div className="pills-row">
            {DURATION_PRESETS.map((dur) => (
              <button
                key={dur}
                type="button"
                className="pill-btn"
                style={{ padding: '3px 10px', fontSize: 11 }}
                data-active={newDuration === dur}
                onClick={() => setNewDuration(dur)}
              >
                {dur}
              </button>
            ))}
          </div>
        </form>
      </div>
    </section>
  );
}
