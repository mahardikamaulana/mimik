import type { ElementMeta, StoredScreenshot } from '@/core/guides/types';
import { screenshotForElement } from '@/core/screenshot/record';
import { captureVisibleTab } from '@/lib/browser-api/capture-visible-tab';
import { localStorage } from '@/lib/browser-api/local-storage';
import { withAssistantOverlayHidden } from './assistant-overlay';
import { withCardHidden } from './card';

export async function photographElement(
  stepId: string,
  meta: ElementMeta,
  tabId?: number,
): Promise<{ screenshot: StoredScreenshot; src: string }> {
  const { targetColor } = await localStorage.get(['targetColor']);
  const src = await withCardHidden(tabId, () => withAssistantOverlayHidden(tabId, () => captureVisibleTab('jpeg', 90)));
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
