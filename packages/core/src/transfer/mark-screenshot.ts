import type { Screenshot } from '@/core/guides/types';
import { resolveViewport } from '@/core/screenshot/geometry';
import { renderScreenshot } from '@/core/screenshot/render';
import type { FlattenedScreenshot } from './flatten';

export async function markScreenshot(screenshot: Screenshot): Promise<FlattenedScreenshot> {
  const blob = await renderScreenshot(screenshot);
  const { width, height } = resolveViewport(screenshot);
  return {
    meta: {
      id: screenshot.id,
      stepId: screenshot.stepId,
      mimeType: blob.type,
      width: Math.round(width),
      height: Math.round(height),
    },
    blob,
    redacted: (screenshot.edits?.annotations ?? []).some(({ type }) => type === 'redact'),
  };
}
