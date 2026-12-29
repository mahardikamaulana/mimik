import { MAX_GLOSSARY_ENTRIES, MAX_MEANING_LENGTH, MAX_TERM_LENGTH } from './glossary-limits';
import type { GlossaryEntry } from './types';

const line = (value: unknown, max: number) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

export function glossaryEntries(value: unknown): GlossaryEntry[] {
  if (!Array.isArray(value)) return [];
  const entries: unknown[] = value;
  return entries
    .flatMap((entry) => {
      if (!entry || typeof entry !== 'object' || !('term' in entry) || !('meaning' in entry)) return [];
      const term = line(entry.term, MAX_TERM_LENGTH);
      const meaning = line(entry.meaning, MAX_MEANING_LENGTH);
      return term && meaning ? [{ term, meaning }] : [];
    })
    .slice(0, MAX_GLOSSARY_ENTRIES);
}
