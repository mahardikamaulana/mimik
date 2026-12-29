import type { browser } from '#imports';
import { runInTab } from '@/lib/browser-api/run-in-tab';

const HIDE_TIMEOUT_MS = 300;

async function setOverlayHidden(hidden: boolean): Promise<void> {
  const page: typeof globalThis & { chrome?: Partial<Pick<typeof browser, 'dom'>> } = globalThis;
  const overlays = [...document.querySelectorAll<HTMLElement>('body > div, html > div')].flatMap((el) => {
    const root = page.chrome?.dom?.openOrClosedShadowRoot(el);
    return root?.querySelector('[id^="claude-"]') ? [root] : [];
  });
  for (const overlay of overlays) {
    overlay.querySelector('style[data-mimik-hide]')?.remove();
    if (!hidden) continue;
    const style = document.createElement('style');
    style.dataset.mimikHide = '';
    style.textContent = '*, *::before, *::after { visibility: hidden !important; transition: none !important; }';
    overlay.append(style);
  }
  if (!hidden || overlays.length === 0) return;
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    setTimeout(resolve, 80);
  });
}

export async function withAssistantOverlayHidden<T>(tabId: number | undefined, run: () => Promise<T>): Promise<T> {
  if (tabId === undefined) return run();
  const hiding = runInTab(tabId, setOverlayHidden, [true]).catch(() => undefined);
  await Promise.race([hiding, new Promise((resolve) => setTimeout(resolve, HIDE_TIMEOUT_MS))]);
  try {
    return await run();
  } finally {
    void hiding.then(() => runInTab(tabId, setOverlayHidden, [false])).catch(() => undefined);
  }
}
