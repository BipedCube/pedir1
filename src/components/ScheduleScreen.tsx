import { useMemo, useState } from 'react';
import {
  CalendarDays,
  Check,
  Play,
  Plus,
  RotateCcw,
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

interface ScheduleScreenProps {
  schedule: ScheduleState;
  onSaveSchedule: (next: ScheduleState) => Promise<void>;
  onToggleBlock: (blockId: string) => Promise<void>;
  onGoStudy: () => void;
}

function getTodayWeekdayKey(): WeekdayKey {
  const day = new Date().getDay(); // 0=Sun..6=Sat
  const map: WeekdayKey[] = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
  return map[day] ?? 'seg';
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
  onSaveSchedule,
  onToggleBlock,
  onGoStudy,
}: ScheduleScreenProps) {
  const [todayKey] = useState<WeekdayKey>(() => getTodayWeekdayKey());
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

  const weekStats = useMemo(() => {
    const total = schedule.blocks.length;
    const done = schedule.blocks.filter((b) => b.done).length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    return { total, done, pct };
  }, [schedule.blocks]);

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
    };
    await onSaveSchedule({
      ...schedule,
      blocks: [...schedule.blocks, block],
    });
    setNewTitle('');
  };

  const handleDeleteBlock = async (id: string) => {
    await onSaveSchedule({
      ...schedule,
      blocks: schedule.blocks.filter((b) => b.id !== id),
    });
  };

  const handleResetWeek = async () => {
    await onSaveSchedule({
      ...schedule,
      blocks: schedule.blocks.map((b) => ({ ...b, done: false })),
    });
  };

  return (
    <section className="page-section">
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Cronograma</h1>
          <p className="page-sub">
            Organize plantões e blocos curtos de estudo da semana — cada bloco concluído rende +15 XP.
          </p>
        </div>

        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleResetWeek()}>
          <RotateCcw size={13} /> Nova semana
        </button>
      </div>

      {/* Weekly Progress Card */}
      <div className="card card-compact stack-sm">
        <div className="row-between">
          <div className="row-gap">
            <CalendarDays size={16} style={{ color: 'var(--brand-link)' }} />
            <strong style={{ fontSize: 14 }}>Progresso da semana</strong>
          </div>
          <span className="badge badge-brand mono">
            {weekStats.done}/{weekStats.total} blocos ({weekStats.pct}%)
          </span>
        </div>
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${weekStats.pct}%` }} />
        </div>
      </div>

      {/* Day Selector Strip */}
      <div className="weekday-strip" role="tablist" aria-label="Dias da semana">
        {WEEKDAYS.map((day) => {
          const blocks = schedule.blocks.filter((b) => b.day === day.key);
          const done = blocks.filter((b) => b.done).length;
          const mode = schedule.dayModes[day.key] ?? 'study';
          const isToday = day.key === todayKey;
          return (
            <button
              key={day.key}
              type="button"
              role="tab"
              aria-selected={selectedDay === day.key}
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
              <h2 className="card-title">{dayMeta.label}</h2>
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
                onClick={() => void handleSetDayMode(mode)}
              >
                {mode === 'study' ? 'Estudo' : mode === 'shift' ? 'Plantão' : 'Folga'}
              </button>
            ))}
          </div>
        </div>

        {/* Blocks List */}
        {dayBlocks.length === 0 ? (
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
                  aria-label={block.done ? 'Desmarcar bloco' : 'Marcar bloco como concluído'}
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
                  </div>
                </div>

                <div className="row-gap">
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
