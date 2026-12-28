import { i18n } from '#imports';
import { finishGuide } from '@/core/capture/ai/finish-guide';
import { getGuideDomain } from '@/core/guides/service';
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
  return named;
}

export async function whenGuideNamed(guideId: string): Promise<void> {
  await naming.get(guideId)?.catch(() => undefined);
}
