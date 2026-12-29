import type { Step } from '@/core/guides/types';

export interface GuideSection {
  stepId: string;
  title: string;
  anchor: string;
}

export function guideSections(steps: Step[]): GuideSection[] {
  return steps
    .filter((step) => step.blockType === 'heading' && step.description.trim())
    .map((step, index) => ({
      stepId: step.id,
      title: step.description.trim().replace(/\s+/g, ' '),
      anchor: `section-${index + 1}`,
    }));
}
