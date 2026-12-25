import { DECK_NAMES } from '../types';
import { toLocalDateKey } from './fsrsEngine';
import type { CardDraft, DeckName, StudyCard } from '../types';

export type SeparatorChoice = 'auto' | 'tab' | ';' | ',' | '|';

export interface ParsedImportResult {
  drafts: CardDraft[];
  duplicatesSkipped: number;
  invalidLines: number;
  detectedSeparator: string;
}

function stripBasicHtml(input: string): string {
  return input
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(div|p|b|strong|i|em|u|span|font|ul|ol|li)[^>]*>/gi, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .trim();
}

export function splitDelimitedLine(line: string, sep: string): string[] {
  if (sep === '\t') {
    return line.split('\t').map((cell) => stripBasicHtml(cell));
  }
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === sep && !inQuotes) {
      result.push(stripBasicHtml(current));
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(stripBasicHtml(current));
  return result;
}

export function detectSeparator(lines: string[], mode: SeparatorChoice): string {
  if (mode === 'tab') return '\t';
  if (mode !== 'auto') return mode;
  const sample = lines.slice(0, 8).join('\n');
  if (sample.includes('\t')) return '\t';
  if (sample.includes(';')) return ';';
  if (sample.includes('|')) return '|';
  return ',';
}

export function parseDelimitedFlashcards(
  rawText: string,
  options: {
    deck: DeckName;
    separator: SeparatorChoice;
    skipHeader: boolean;
    existingFronts?: Set<string>;
  }
): ParsedImportResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/^\uFEFF/, ''))
    .filter((l) => l.trim().length > 0 && !l.trimStart().startsWith('#'));

  if (lines.length === 0) {
    return { drafts: [], duplicatesSkipped: 0, invalidLines: 0, detectedSeparator: ';' };
  }

  const sep = detectSeparator(lines, options.separator);
  const ownCsv = sep === ';' && lines[0] === 'Frente;Verso;Deck;Tag;ProximaRevisao';
  const startIdx = options.skipHeader || ownCsv ? 1 : 0;
  const existing = options.existingFronts ?? new Set<string>();
  const seen = new Set<string>();

  const drafts: CardDraft[] = [];
  let duplicatesSkipped = 0;
  let invalidLines = 0;

  for (let i = startIdx; i < lines.length; i++) {
    const cols = splitDelimitedLine(lines[i], sep);
    const front = (cols[0] ?? '').trim();
    const back = (cols[1] ?? '').trim();
    const embeddedDeck = DECK_NAMES.find(deck => ownCsv ? cols[2] === deck
      : sep === '\t' && cols[2]?.startsWith(deck + '::'));
    const tagCell = ownCsv ? cols[3] : embeddedDeck ? cols[2].slice(embeddedDeck.length + 2) : cols[2];
    const tag = tagCell?.trim() || 'Importado';

    if (!front || !back) {
      invalidLines += 1;
      continue;
    }

    const norm = front.toLowerCase();
    if (existing.has(norm) || seen.has(norm)) {
      duplicatesSkipped += 1;
      continue;
    }
    seen.add(norm);

    drafts.push({
      id: `draft_${i}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      deck: embeddedDeck ?? options.deck,
      tag,
      front,
      back,
    });
  }

  return {
    drafts,
    duplicatesSkipped,
    invalidLines,
    detectedSeparator: sep === '\t' ? 'Tab (Anki)' : sep,
  };
}

/**
 * Extracts editable flashcard drafts from structured notes, cases, or summary text.
 * Uses transparent structural parsing (Q/A blocks, "Tópico: explicação", "Item -> conduta")
 * instead of brittle keyword substring guesses.
 */
export function extractDraftsFromNotes(
  rawNotes: string,
  title: string,
  deck: DeckName
): CardDraft[] {
  const cleanTitle = title.trim() || 'Anotação de estudo';
  const tag = cleanTitle.slice(0, 32);
  const lines = rawNotes
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-•*]\s*/, '').trim())
    .filter((l) => l.length > 0);

  const drafts: CardDraft[] = [];
  const makeId = (idx: number) =>
    `note_${idx}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  // 1) Explicit P:/R: or Q:/A: pairs
  for (let i = 0; i < lines.length - 1; i++) {
    const qMatch = lines[i].match(/^(?:P|Q|Pergunta)\s*:\s*(.+)$/i);
    const aMatch = lines[i + 1].match(/^(?:R|A|Resposta)\s*:\s*(.+)$/i);
    if (qMatch && aMatch) {
      drafts.push({
        id: makeId(drafts.length),
        deck,
        tag,
        front: qMatch[1].trim(),
        back: aMatch[1].trim(),
      });
      i += 1;
    }
  }

  if (drafts.length > 0) return drafts.slice(0, 10);

  // 2) Structured "Tema: definição/conduta" or "Tema -> conduta" lines
  for (const line of lines) {
    if (drafts.length >= 8) break;
    const arrowMatch = line.match(/^(.{4,90}?)\s*(?:->|→)\s*(.{8,})$/);
    if (arrowMatch) {
      drafts.push({
        id: makeId(drafts.length),
        deck,
        tag,
        front: `${arrowMatch[1].trim()} — qual a conduta ou definição?`,
        back: arrowMatch[2].trim(),
      });
      continue;
    }

    const colonIdx = line.indexOf(':');
    if (colonIdx >= 4 && colonIdx <= 90 && line.length - colonIdx > 10) {
      const topic = line.slice(0, colonIdx).trim();
      const body = line.slice(colonIdx + 1).trim();
      const front = topic.endsWith('?')
        ? topic
        : `${topic} (${cleanTitle.slice(0, 36)}) — qual o ponto-chave?`;
      drafts.push({
        id: makeId(drafts.length),
        deck,
        tag,
        front,
        back: body,
      });
    }
  }

  if (drafts.length > 0) return drafts;

  // 3) Free-form paragraph fallback: create 1 clean editable draft so user never gets stuck
  const joined = lines.join(' ').trim();
  if (joined.length > 0) {
    drafts.push({
      id: makeId(0),
      deck,
      tag,
      front: `${cleanTitle} — qual a conduta ou conceito-chave?`,
      back: joined,
    });
  }

  return drafts;
}

export function exportCardsToAnkiTxt(cards: StudyCard[]): string {
  const header = '#separator:tab\n#html:false\n';
  const rows = cards.map((c) =>
    [c.front, c.back, `${c.deck}::${c.tag}`]
      .map((field) => field.replace(/[\t\r\n]+/g, ' ').trim())
      .join('\t')
  );
  return header + rows.join('\n');
}

export function exportCardsToCsv(cards: StudyCard[]): string {
  const csvEsc = (v: string) =>
    `"${v.replace(/"/g, '""').replace(/[\r\n]+/g, ' ').trim()}"`;
  const rows = [
    'Frente;Verso;Deck;Tag;ProximaRevisao',
    ...cards.map((c) =>
      [
        csvEsc(c.front),
        csvEsc(c.back),
        csvEsc(c.deck),
        csvEsc(c.tag),
        csvEsc(toLocalDateKey(c.fsrs.due)),
      ].join(';')
    ),
  ];
  return '\uFEFF' + rows.join('\n');
}
