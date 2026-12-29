import { i18n } from '@/core/env';
import type { Step } from './types';

export function expectedResultLine(step: Step): string | null {
  const text = step.expectedResult?.trim();
  return text ? i18n.t('guide.expectedResultText', [text]) : null;
}
