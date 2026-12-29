import { writeExpectedResults } from '@/core/capture/ai/expected-results';
import { finishGuide } from '@/core/capture/ai/finish-guide';
import { i18n } from '@/core/env';
import { getGuideDomain, getStepsForGuide } from '@/core/guides/service';
import { logger } from '@/core/logger';
import { whenNarrationSettled } from './voice';

const naming = new Map<string, Promise<void>>();

async function domainTitle(guideId: string): Promise<string> {
  const domain = await getGuideDomain(guideId);
  return domain ? i18n.t('guide.onDomain', [domain]) : i18n.t('guide.newGuide');
}

export function generateGuideMetaOnStop(
  guideId: string,
  narrationStopped: Promise<void> = Promise.resolve(),
): Promise<void> {
  const named = narrationStopped
    .then(() => finishGuide(guideId, { fallbackTitle: domainTitle, settleNarration: whenNarrationSettled }))
    .finally(() => naming.delete(guideId));
  naming.set(guideId, named);
  named
    .then(async () => writeExpectedResults(await getStepsForGuide(guideId)))
    .catch((err) => logger.error('Expected results were not written', err));
  return named;
}

export async function whenGuideNamed(guideId: string): Promise<void> {
  await naming.get(guideId)?.catch(() => undefined);
}
