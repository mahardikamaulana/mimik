import { describeStep } from '@/core/capture/ai/describe-step';
import { type DOMContext, serializeDOMContext } from '@/core/capture/dom/context';
import { clearStepAiPending } from '@/core/guides/service';
import { broadcastAiToPanel } from '@/lib/port/broadcast-ai-to-panel';

const QUOTED_LIMIT = 50;

const onOneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

export async function describeDomStep(stepId: string, domContext: DOMContext, typed = ''): Promise<void> {
  const value = onOneLine(typed);
  const context = serializeDOMContext(domContext);
  const { text, failure } = await describeStep(
    value && value.length <= QUOTED_LIMIT
      ? `${context}\nTyped text: "${value}". The description must quote the typed text exactly as written here and name the field.`
      : context,
  );
  const faithful = text && onOneLine(text).includes(value);
  await clearStepAiPending(stepId, faithful ? text : undefined);
  if (failure) broadcastAiToPanel({ type: 'AI_UPDATE', ...failure });
}
