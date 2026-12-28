import { isMimikElement } from '@/core/capture/dom/element-utils';
import { createOverlayRoot } from '@/core/capture/dom/overlay-root';
import { svgElement } from '@/core/capture/dom/svg-element';
import { HoverRing } from '@/lib/hover-ring';
import { followTheme } from './follow-theme';

const STYLES = `
  :host {
    position: fixed;
    inset: 0;
    z-index: 2147483645;
    pointer-events: none;
  }
  .bar {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    background: rgba(255, 255, 255, 0.97);
    backdrop-filter: blur(8px);
    border-top: 1px solid #C7D2FE;
    padding: 10px 18px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    pointer-events: auto;
    font-family: 'Poppins', system-ui, sans-serif;
  }
  .bar-left {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    font-weight: 500;
    color: #1E1B4B;
  }
  .bar-left svg { color: #7C3AED; }
  .bar-done {
    padding: 6px 16px;
    border-radius: 8px;
    font-size: 11px;
    font-weight: 600;
    border: none;
    cursor: pointer;
    font-family: inherit;
    background: #1E1B4B;
    color: #C7D2FE;
  }
  .dark.bar {
    background: rgba(24, 25, 27, 0.97);
    border-top-color: #363A3F;
  }
  .dark .bar-left { color: #EDEEF0; }
  .dark .bar-done {
    background: #1E1B4B;
    color: #C7D2FE;
  }
`;

export interface ElementPickerOptions {
  color: string;
  hint: string;
  closeLabel: string;
  closeOnEscape?: boolean;
  targetOf: (event: Event) => HTMLElement | null;
  onPick: (target: HTMLElement, event: MouseEvent) => void;
  onClose: () => void;
}

export class ElementPicker {
  private host: HTMLElement | null = null;
  private ring: HoverRing;
  private listeners: [string, EventListener, AddEventListenerOptions][] = [];
  private stopTheme: (() => void) | null = null;

  constructor(private options: ElementPickerOptions) {
    this.ring = new HoverRing(options.color);
  }

  start() {
    this.mount();
    this.listeners = [
      ['click', this.onClick.bind(this), { capture: true }],
      ['mousedown', this.suppress.bind(this), { capture: true }],
      ['mouseup', this.suppress.bind(this), { capture: true }],
      ['pointerdown', this.suppress.bind(this), { capture: true }],
      ['pointerup', this.suppress.bind(this), { capture: true }],
      ['mouseover', this.onMouseOver.bind(this), { capture: true, passive: true }],
      ['mouseout', this.onMouseOut.bind(this), { capture: true, passive: true }],
    ];
    if (this.options.closeOnEscape) this.listeners.push(['keydown', this.onKeydown.bind(this), { capture: true }]);
    for (const [event, handler, opts] of this.listeners) {
      window.addEventListener(event, handler, opts);
    }
    document.documentElement.style.cursor = 'pointer';
  }

  stop() {
    for (const [event, handler, opts] of this.listeners) {
      window.removeEventListener(event, handler, opts);
    }
    this.listeners = [];
    this.stopTheme?.();
    this.stopTheme = null;
    this.host?.remove();
    this.host = null;
    this.ring.dispose();
    document.documentElement.style.removeProperty('cursor');
  }

  private mount() {
    const { host, shadow } = createOverlayRoot(STYLES);
    this.host = host;

    const bar = document.createElement('div');
    bar.className = 'bar';
    const left = document.createElement('div');
    left.className = 'bar-left';
    left.append(
      svgElement(
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z"/></svg>',
      ),
      ` ${this.options.hint}`,
    );
    bar.append(left);
    const doneBtn = document.createElement('button');
    doneBtn.className = 'bar-done';
    doneBtn.textContent = this.options.closeLabel;
    doneBtn.addEventListener('click', () => this.options.onClose());
    bar.appendChild(doneBtn);
    shadow.appendChild(bar);
    this.stopTheme = followTheme(bar);

    document.documentElement.appendChild(this.host);
  }

  private suppress(e: Event) {
    if (e.target instanceof Element && isMimikElement(e.target)) return;
    e.stopImmediatePropagation();
  }

  private onClick(e: Event) {
    if (e.target instanceof Element && isMimikElement(e.target)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const target = this.options.targetOf(e);
    if (target) this.options.onPick(target, e as MouseEvent);
  }

  private onKeydown(e: Event) {
    if ((e as KeyboardEvent).key !== 'Escape') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    this.options.onClose();
  }

  private onMouseOver(e: Event) {
    const target = this.options.targetOf(e);
    if (target) this.ring.show(target);
  }

  private onMouseOut() {
    this.ring.hide();
  }
}
