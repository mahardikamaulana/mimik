import { i18n } from '@mimik/core/env';
import { updateStepExpectedResult } from '@mimik/core/guides/service';
import type { Step } from '@mimik/core/guides/types';
import { useLayoutEffect, useRef, useState } from 'react';

interface ExpectedResultFieldProps {
  step: Step;
  readOnly?: boolean;
  onChanged?: () => void;
}

export function ExpectedResultField({ step, readOnly, onChanged }: ExpectedResultFieldProps) {
  const saved = step.expectedResult ?? '';
  const [draft, setDraft] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const text = draft ?? saved;

  // biome-ignore lint/correctness/useExhaustiveDependencies: the height follows the text
  useLayoutEffect(() => {
    if (!field.current) return;
    field.current.style.height = '0';
    field.current.style.height = `${field.current.scrollHeight}px`;
  }, [text]);

  if (readOnly && !saved) return null;

  const handleBlur = async () => {
    if (draft === null) return;
    if (draft.trim() !== saved) {
      await updateStepExpectedResult(step.id, draft);
      await onChanged?.();
    }
    setDraft((current) => (current === draft ? null : current));
  };

  return (
    <div className="mt-1.5 ml-[30px] border-l-2 border-border pl-2">
      <span className="block text-[11px] font-semibold text-muted-foreground">{i18n.t('guide.expectedResult')}</span>
      {readOnly ? (
        <p className="text-[12px] leading-snug whitespace-pre-wrap text-foreground">{saved}</p>
      ) : (
        <textarea
          ref={field}
          className="block w-full resize-none border-0 bg-transparent p-0 text-[12px] leading-snug text-foreground outline-none placeholder:text-muted-foreground"
          value={text}
          rows={1}
          aria-label={i18n.t('guide.expectedResult')}
          placeholder={i18n.t('guide.expectedResultPlaceholder')}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void handleBlur()}
        />
      )}
    </div>
  );
}
