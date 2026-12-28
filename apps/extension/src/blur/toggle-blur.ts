import { REDACT_ATTR } from '@/core/blur/redactor';
import { PICKED_CLASS } from '@/core/blur/styles';

export function toggleBlur(el: HTMLElement) {
  if (el.classList.contains(PICKED_CLASS)) {
    el.classList.remove(PICKED_CLASS);
    el.removeAttribute(REDACT_ATTR);
  } else {
    el.classList.add(PICKED_CLASS);
    el.setAttribute(REDACT_ATTR, 'manual');
  }
}
