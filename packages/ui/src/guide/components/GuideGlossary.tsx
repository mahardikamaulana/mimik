import { i18n } from '@mimik/core/env';
import { glossaryEntries } from '@mimik/core/guides/glossary';
import { MAX_MEANING_LENGTH, MAX_TERM_LENGTH } from '@mimik/core/guides/glossary-limits';
import { updateGuideGlossary } from '@mimik/core/guides/service';
import type { GlossaryEntry } from '@mimik/core/guides/types';
import { Plus, X } from 'lucide-react';
import { useState } from 'react';

interface GuideGlossaryProps {
  guideId: string;
  entries: GlossaryEntry[];
  readOnly: boolean;
  onChanged: () => Promise<void>;
}

interface GlossaryDraft {
  seen: string;
  saved?: string;
  rows: GlossaryEntry[];
}

const FIELD =
  'min-w-0 rounded-md border border-border bg-transparent px-2 py-1 text-[13px] text-foreground outline-none focus:border-accent placeholder:text-muted-foreground';

export function GuideGlossary({ guideId, entries, readOnly, onChanged }: GuideGlossaryProps) {
  const [draft, setDraft] = useState<GlossaryDraft | null>(null);
  const current = JSON.stringify(entries);
  const changedElsewhere = draft !== null && current !== draft.seen && current !== draft.saved;
  const unfinished = draft?.rows.filter((row) => glossaryEntries([row]).length === 0) ?? [];
  const drafted = changedElsewhere ? [...entries, ...unfinished] : (draft?.rows ?? entries);
  const rows = readOnly ? entries : drafted;

  if (readOnly && rows.length === 0) return null;

  const change = (next: GlossaryEntry[]) => setDraft({ seen: current, saved: draft?.saved, rows: next });

  const edit = (index: number, part: Partial<GlossaryEntry>) =>
    change(rows.map((row, i) => (i === index ? { ...row, ...part } : row)));

  const save = async (next: GlossaryEntry[]) => {
    const complete = glossaryEntries(next);
    const saved = JSON.stringify(complete);
    const mine: GlossaryDraft = { seen: current, saved, rows: next };
    setDraft(mine);
    if (saved !== current) {
      await updateGuideGlossary(guideId, complete);
      await onChanged();
    }
    setDraft((latest) => {
      if (latest === mine && complete.length === next.length) return null;
      return latest && { ...latest, seen: saved, saved: undefined };
    });
  };

  return (
    <section className="mb-6 rounded-xl border border-border bg-card px-4 py-3" aria-label={i18n.t('guide.glossary')}>
      <h2 className="text-[13px] font-bold text-foreground">{i18n.t('guide.glossary')}</h2>
      {readOnly ? (
        <dl className="mt-2 space-y-1.5 text-[13px] leading-snug">
          {rows.map(({ term, meaning }, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: terms have no id and can repeat
            <div key={index} className="flex gap-3">
              <dt className="w-1/3 shrink-0 break-words font-semibold text-foreground">{term}</dt>
              <dd className="min-w-0 flex-1 break-words text-muted-foreground">{meaning}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <div className="mt-2 space-y-1.5">
          {rows.map(({ term, meaning }, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a key from the text would lose focus while typing
            <div key={index} className="flex items-start gap-2">
              <input
                value={term}
                maxLength={MAX_TERM_LENGTH}
                aria-label={i18n.t('guide.glossaryTerm')}
                placeholder={i18n.t('guide.glossaryTerm')}
                onChange={(e) => edit(index, { term: e.target.value })}
                onBlur={() => draft && void save(rows)}
                className={`${FIELD} w-1/3 font-semibold`}
              />
              <textarea
                ref={(el) => {
                  if (!el) return;
                  el.style.height = '0';
                  el.style.height = `${el.scrollHeight + 2}px`;
                }}
                rows={1}
                value={meaning}
                maxLength={MAX_MEANING_LENGTH}
                aria-label={i18n.t('guide.glossaryMeaning')}
                placeholder={i18n.t('guide.glossaryMeaning')}
                onChange={(e) => edit(index, { meaning: e.target.value })}
                onBlur={() => draft && void save(rows)}
                className={`${FIELD} flex-1 resize-none overflow-hidden`}
              />
              <button
                type="button"
                aria-label={i18n.t('guide.glossaryRemove')}
                onClick={() => void save(rows.filter((_, i) => i !== index))}
                className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:text-destructive"
              >
                <X size={14} />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => change([...rows, { term: '', meaning: '' }])}
            className="inline-flex items-center gap-1 text-[12px] font-semibold text-accent"
          >
            <Plus size={13} />
            {i18n.t('guide.glossaryAdd')}
          </button>
        </div>
      )}
    </section>
  );
}
