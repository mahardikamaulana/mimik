import type { Guide } from '@mimik/core/guides/types';

export interface GuideMatch {
  guide: Guide;
  step?: { id: string; text: string };
}
