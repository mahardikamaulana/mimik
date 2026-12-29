import { createSnapshot, getStepsForGuide, mergeGuideInto } from '@/core/guides/service';
import type { CaptureInsert } from '../capture-insert';
import { writeExpectedResults } from './expected-results';
import { settleDescriptions } from './settle-descriptions';

export async function mergeRecording(
  guideId: string,
  { insertTargetGuideId, insertAtIndex }: Pick<CaptureInsert, 'insertTargetGuideId' | 'insertAtIndex'>,
  settleNarration: () => Promise<void>,
): Promise<void> {
  await settleNarration();
  await settleDescriptions(guideId);
  const steps = await getStepsForGuide(guideId);
  await createSnapshot(insertTargetGuideId);
  await mergeGuideInto(guideId, insertTargetGuideId, insertAtIndex);
  void writeExpectedResults(steps);
}
