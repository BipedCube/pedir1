import type { Card as FsrsCard, State as FsrsState } from 'ts-fsrs';

export type DeckName =
  | 'Pediatria & Plantão'
  | 'SUS & Legislação'
  | 'Português & RLM'
  | 'Casos da Residência';

export const DECK_NAMES: DeckName[] = [
  'Pediatria & Plantão',
  'SUS & Legislação',
  'Português & RLM',
  'Casos da Residência',
];

export type CardSource =
  | 'Base PNI/SBP 2026'
  | 'Criado manualmente'
  | 'Caso da Residência'
  | 'Erro de Questão'
  | 'Resumo importado'
  | 'Importado (Anki/CSV)';

export interface StudyCard {
  id: string;
  deck: DeckName;
  tag: string;
  source: CardSource;
  front: string;
  back: string;
  tip?: string;
  createdAt: number;
  updatedAt: number;
  /** Real FSRS scheduling state persisted in IndexedDB */
  fsrs: FsrsCard;
}

export type RatingChoice = 'again' | 'hard' | 'good' | 'easy';

export interface ReviewLogEntry {
  id: string;
  cardId: string;
  deck: DeckName;
  rating: RatingChoice;
  correct: boolean;
  reviewedAt: number; // epoch ms
  stateBefore: FsrsState;
  nextDueAt: number; // epoch ms
  dueBefore?: number; // keeps the day’s queue stable as reviews are answered
}

export interface StudySummaryDoc {
  id: string;
  title: string;
  deck: DeckName;
  format: 'TXT' | 'MD' | 'NOTA' | 'CASO' | 'ERRO';
  content: string;
  createdAt: number;
  updatedAt: number;
  cardsGenerated: number;
}

export type PetSpecies = 'bear' | 'cat' | 'dog';

export interface PetProfile {
  id: 'singleton';
  name: string;
  species: PetSpecies;
  energy: number; // 0..100
  mood: number; // 0..100
  xp: number;
  snacks: number; // earned by reviewing cards
  meals: number; // earned by saving a case/summary
  coffees: number; // earned by completing daily goal
  equipped: {
    stetho: boolean;
    cap: boolean;
    glasses: boolean;
    cape: boolean;
    crown: boolean;
  };
  lastSpeech: string;
  lastUpdatedAt: number;
}

export interface AppSettings {
  id: 'singleton';
  dailyGoal: number;
  ratingButtonsMode: 'two' | 'four';
  theme: 'light' | 'dark';
  lastGoalBonusDate: string | null; // YYYY-MM-DD local date
  lastBackupAt?: number | null;
}

export interface CardDraft {
  id: string;
  deck: DeckName;
  tag: string;
  front: string;
  back: string;
  tip?: string;
}

export type WeekdayKey = 'seg' | 'ter' | 'qua' | 'qui' | 'sex' | 'sab' | 'dom';

export const WEEKDAYS: { key: WeekdayKey; short: string; label: string }[] = [
  { key: 'seg', short: 'Seg', label: 'Segunda-feira' },
  { key: 'ter', short: 'Ter', label: 'Terça-feira' },
  { key: 'qua', short: 'Qua', label: 'Quarta-feira' },
  { key: 'qui', short: 'Qui', label: 'Quinta-feira' },
  { key: 'sex', short: 'Sex', label: 'Sexta-feira' },
  { key: 'sab', short: 'Sáb', label: 'Sábado' },
  { key: 'dom', short: 'Dom', label: 'Domingo' },
];

export type ScheduleCategory =
  | 'Revisão FSRS'
  | 'Questões'
  | 'Plantão / Residência'
  | 'Resumo / Leitura'
  | 'Descanso';

export const SCHEDULE_CATEGORIES: ScheduleCategory[] = [
  'Revisão FSRS',
  'Questões',
  'Plantão / Residência',
  'Resumo / Leitura',
  'Descanso',
];

export type DayMode = 'study' | 'shift' | 'off';

export interface ScheduleBlock {
  id: string;
  day: WeekdayKey;
  title: string;
  category: ScheduleCategory;
  duration: string;
  done: boolean;
  startsOn?: string;
  completedOn?: string;
  xpAwarded?: boolean;
}

export interface CarryBlock extends ScheduleBlock {
  originalDate: string;
}

export interface ScheduleState {
  id: 'singleton';
  dayModes: Record<WeekdayKey, DayMode>;
  blocks: ScheduleBlock[];
  /** First tracked local date of this week. Absent in pre-planner v1 backups. */
  periodStart?: string;
  backlog?: CarryBlock[];
  updatedAt: number;
}

export interface ExportBundleV1 {
  version: 1;
  exportedAt: string;
  cards: StudyCard[];
  reviewLogs: ReviewLogEntry[];
  summaries: StudySummaryDoc[];
  pet: PetProfile;
  settings: AppSettings;
  schedule?: ScheduleState;
  planner?: import('./lib/planner').Planner;
}
