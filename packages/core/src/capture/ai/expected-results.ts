import { generateText } from 'ai';
import { buildFallbackDescription } from '@/core/capture/step-description';
import { localStorage } from '@/core/env';
import { actionSteps } from '@/core/guides/blocks';
import { applyAiExpectedResults } from '@/core/guides/service';
import type { Step } from '@/core/guides/types';
import { logger } from '@/core/logger';
import { generationLimits } from './generation-limits';
import { stepPlace } from './meta';
import { EXPECTED_RESULTS_PROMPT, getLanguageSuffix } from './prompts';
import { createModel } from './provider';
import { readAiCredentials } from './read-ai-credentials';
import { readAiUse } from './read-ai-use';
import { unwrapQuotes } from './text';

const STEPS_PER_REQUEST = 20;
const REQUEST_TIMEOUT_MS = 45_000;

function parseResults(raw: string): Map<number, string> {
  const parsed: unknown = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
  const found = new Map<number, string>();
  if (!parsed || typeof parsed !== 'object' || !('results' in parsed) || !Array.isArray(parsed.results)) return found;
  const entries: unknown[] = parsed.results;
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object' || !('step' in entry) || !('result' in entry)) continue;
    if (typeof entry.step !== 'number' || typeof entry.result !== 'string') continue;
    const text = unwrapQuotes(entry.result);
    if (text) found.set(entry.step, text);
  }
  return found;
}

function unspokenText(step: Step): string {
  if (step.descriptionSource !== 'narration' && !step.narratedDescription) return step.description;
  return step.elementMeta ? buildFallbackDescription(step.action, step.elementMeta) : '';
}

export async function writeExpectedResults(steps: Step[]): Promise<void> {
  try {
    const [keys, use] = await Promise.all([readAiCredentials(), readAiUse()]);
    if (!keys || !use.steps) return;

    const actions = actionSteps(steps);
    const { aiLanguage } = await localStorage.get(['aiLanguage']);
    const model = createModel(keys.provider, keys.model, keys.apiKey, keys.baseUrl, keys.headers);

    for (let from = 0; from < actions.length - 1; from += STEPS_PER_REQUEST) {
      const listed = actions.slice(from, from + STEPS_PER_REQUEST + 1);
      const texts = listed.map(unspokenText);
      const wanted = listed
        .slice(0, -1)
        .flatMap((step, i) => (texts[i] && !step.expectedResult && step.action !== 'capture' ? [i + 1] : []));
      if (wanted.length === 0) continue;

      const listing = listed.map((step, i) => `${i + 1}. [${stepPlace(step)}] ${texts[i]}`).join('\n');
      try {
        const { text } = await generateText({
          model,
          prompt: `Steps:\n${listing}\n\nWrite for steps: ${wanted.join(', ')}\n\n${EXPECTED_RESULTS_PROMPT}${getLanguageSuffix((aiLanguage as string) || 'en')}`,
          ...generationLimits(keys.provider, keys.model, 4096),
          abortSignal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        const results = parseResults(text);
        await applyAiExpectedResults(
          wanted.flatMap((number) => {
            const expectedResult = results.get(number);
            return expectedResult ? [{ stepId: listed[number - 1]!.id, expectedResult }] : [];
          }),
        );
      } catch (err) {
        logger.error('Writing some expected results failed', err);
      }
    }
  } catch (err) {
    logger.error('Writing expected results failed', err);
  }
}
