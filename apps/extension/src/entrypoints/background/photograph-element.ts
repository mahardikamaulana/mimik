import type { ElementMeta, StoredScreenshot } from '@/core/guides/types';
import { screenshotForElement } from '@/core/screenshot/record';
import { captureVisibleTab } from '@/lib/browser-api/capture-visible-tab';
import { localStorage } from '@/lib/browser-api/local-storage';
import { withAssistantOverlayHidden } from './assistant-overlay';
import { withCardHidden } from './card';

const REUSE_MS = 1500;
const last: { picture?: { tabId?: number; src: string; at: number } } = {};

async function photographTab(tabId?: number): Promise<string> {
  last.picture = undefined;
  const src = await withCardHidden(tabId, () => withAssistantOverlayHidden(tabId, () => captureVisibleTab('jpeg', 90)));
  last.picture = { tabId, src, at: Date.now() };
  return src;
}

export async function photographElement(
  stepId: string,
  meta: ElementMeta,
  tabId?: number,
  screenUnchanged = false,
): Promise<{ screenshot: StoredScreenshot; src: string }> {
  const { targetColor } = await localStorage.get(['targetColor']);
  const earlier = last.picture;
  const reusable = screenUnchanged && earlier?.tabId === tabId && Date.now() - (earlier?.at ?? 0) < REUSE_MS;
  const src = earlier && reusable ? earlier.src : await photographTab(tabId);
  const blob = await fetch(src).then((r) => r.blob());
  const img = await createImageBitmap(blob);
  const { width, height } = img;
  img.close();
  const wholePage = meta.tag === 'body';
  const screenshot = screenshotForElement(
    {
      id: crypto.randomUUID(),
      stepId,
      blob,
      mimeType: 'image/jpeg',
      width,
      height,
      targetColor: targetColor as string,
      zoom: wholePage ? 'none' : 'element',
    },
    meta,
  );
  return { screenshot: wholePage ? { ...screenshot, edits: { target: null } } : screenshot, src };
}
