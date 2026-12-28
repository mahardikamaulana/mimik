import type { Route } from '../types';

export function guideHash({ guideId, stepId, copied }: Extract<Route, { page: 'guide' }>): string {
  if (stepId) return `#guide/${guideId}?${new URLSearchParams({ step: stepId })}`;
  if (!copied) return `#guide/${guideId}`;
  return `#guide/${guideId}?${new URLSearchParams({ copied: copied.stepIds.join(','), from: copied.from })}`;
}
