import { eventTarget, findFocusableAncestor, isMimikElement } from '@/core/capture/dom/element-utils';

export function repairTarget(event: Event, action: string): HTMLElement | null {
  const raw = eventTarget(event);
  if (!raw || isMimikElement(raw)) return null;
  const target = findFocusableAncestor(raw);
  if (target === document.body || target === document.documentElement) return null;
  if (action === 'input' && !target.matches('input, textarea, select') && !target.isContentEditable) return null;
  return target;
}
