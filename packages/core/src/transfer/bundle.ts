import { strToU8, Zip, ZipPassThrough, zipSync } from 'fflate';
import { extractDomain } from '@/core/export/utils';
import type { Guide, Screenshot, Step } from '@/core/guides/types';
import { renderScreenshot } from '@/core/screenshot/render';
import { type FlattenedScreenshot, flattenScreenshot } from './flatten';
import { markScreenshot } from './mark-screenshot';
import {
  BUNDLE_MIME,
  BUNDLE_VERSION,
  type BundleManifest,
  type BundleScreenshot,
  type BundleStep,
  MANIFEST_PATH,
  README_PATH,
  RENDERED_DIR,
  SCREENSHOT_DIR,
} from './schema';
import { scrubUrl, scrubValues, typedValues } from './scrub';

export type BundleUrlMode = 'full' | 'path' | 'origin';

export interface BundleOptions {
  stripInputValues: boolean;
  urls: BundleUrlMode;
  pictures?: 'editable' | 'both';
}

export const DEFAULT_BUNDLE_OPTIONS: BundleOptions = {
  stripInputValues: true,
  urls: 'path',
};

export function trimUrl(url: string, mode: BundleUrlMode): string {
  if (mode === 'full' || !url) return url;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return '';
  }
  if (parsed.origin === 'null') {
    if (parsed.protocol === 'data:') return 'data:';
    if (mode === 'origin' && parsed.protocol === 'file:') return 'file://';
    return url.split(/[?#]/)[0]!;
  }
  return mode === 'origin' ? parsed.origin : `${parsed.origin}${parsed.pathname}`;
}

function bundleStep(step: Step, urls: BundleUrlMode): BundleStep {
  const {
    guideId: _guideId,
    aiPending: _aiPending,
    replayUnconfirmed: _replayUnconfirmed,
    screenshotId: _screenshotId,
    narratedDescription: _narratedDescription,
    ...rest
  } = step;
  const meta = rest.elementMeta;
  return {
    ...rest,
    url: trimUrl(step.url, urls),
    ...(meta ? { elementMeta: { ...meta, href: meta.href ? trimUrl(meta.href, urls) : null } } : {}),
  };
}

function stripTypedValues(manifest: BundleManifest, steps: Step[]): void {
  const secrets = typedValues(steps);
  const { guide } = manifest;
  guide.title = scrubValues(guide.title, secrets);
  if (guide.description) guide.description = scrubValues(guide.description, secrets);
  guide.glossary = guide.glossary?.map(({ term, meaning }) => ({
    term: scrubValues(term, secrets),
    meaning: scrubValues(meaning, secrets),
  }));

  for (const step of manifest.steps) {
    const meta = step.elementMeta;
    if (meta) {
      if (meta.href) meta.href = scrubUrl(meta.href, secrets);
      if (step.inputValue) meta.textContent = null;
      else if (meta.textContent) meta.textContent = scrubValues(meta.textContent, secrets);
    }
    step.url = scrubUrl(step.url, secrets);
    step.description = scrubValues(step.description, secrets);
    if (step.expectedResult) step.expectedResult = scrubValues(step.expectedResult, secrets);
    delete step.inputValue;
  }
  manifest.redacted.inputValues = true;
}

async function collectGuide(
  guide: Guide,
  steps: Step[],
  screenshots: Map<string, Screenshot>,
  urls: BundleUrlMode,
  takePicture: (screenshot: Screenshot) => Promise<FlattenedScreenshot>,
) {
  const pictures: Record<string, Uint8Array> = {};
  const manifestScreenshots: BundleScreenshot[] = [];
  let anyRedaction = false;

  for (const step of steps) {
    const screenshot = screenshots.get(step.id);
    if (!screenshot) continue;

    const { meta, blob, redacted } = await takePicture(screenshot);
    anyRedaction ||= redacted;

    const file = `${SCREENSHOT_DIR}/${meta.id}.webp`;
    pictures[file] = new Uint8Array(await blob.arrayBuffer());

    manifestScreenshots.push({
      id: meta.id,
      stepId: meta.stepId,
      file,
      mimeType: meta.mimeType,
      width: meta.width,
      height: meta.height,
      ...(meta.bounds ? { bounds: meta.bounds } : {}),
      ...(meta.pixelRatio !== undefined ? { pixelRatio: meta.pixelRatio } : {}),
      ...(meta.clickPoint ? { clickPoint: meta.clickPoint } : {}),
      ...(meta.edits ? { edits: meta.edits } : {}),
    });
  }

  const manifest: BundleManifest = {
    version: BUNDLE_VERSION,
    exportedAt: Date.now(),
    guide: {
      id: guide.id,
      title: guide.title,
      ...(guide.description ? { description: guide.description } : {}),
      ...(guide.glossary ? { glossary: guide.glossary.map(({ term, meaning }) => ({ term, meaning })) } : {}),
      createdAt: guide.createdAt,
    },
    sourceDomain: extractDomain(steps),
    redacted: { screenshots: anyRedaction, inputValues: false, urls },
    steps: steps.map((step) => bundleStep(step, urls)),
    screenshots: manifestScreenshots,
  };

  return { manifest, pictures };
}

export async function exportMarkedGuide(
  guide: Guide,
  steps: Step[],
  screenshots: Map<string, Screenshot>,
  urls: BundleUrlMode,
): Promise<Blob> {
  const { manifest, pictures } = await collectGuide(guide, steps, screenshots, urls, markScreenshot);
  const chunks: BlobPart[] = [];
  const zip = new Zip((error, chunk) => {
    if (error) throw error;
    chunks.push(chunk as unknown as BlobPart);
  });
  for (const [name, bytes] of Object.entries({ [MANIFEST_PATH]: strToU8(JSON.stringify(manifest)), ...pictures })) {
    const file = new ZipPassThrough(name);
    zip.add(file);
    file.push(bytes, true);
  }
  zip.end();
  return new Blob(chunks, { type: BUNDLE_MIME });
}

export async function exportGuideAsBundle(
  guide: Guide,
  steps: Step[],
  screenshots: Map<string, Screenshot>,
  options: BundleOptions = DEFAULT_BUNDLE_OPTIONS,
): Promise<Blob> {
  const { manifest, pictures } = await collectGuide(guide, steps, screenshots, options.urls, flattenScreenshot);
  if (options.stripInputValues) stripTypedValues(manifest, steps);

  if (options.pictures === 'both') {
    for (const shot of manifest.screenshots) {
      const marked = await renderScreenshot(screenshots.get(shot.stepId)!);
      shot.rendered = `${RENDERED_DIR}/${shot.id}.webp`;
      pictures[shot.rendered] = new Uint8Array(await marked.arrayBuffer());
    }
  }

  const files: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = {
    [MANIFEST_PATH]: strToU8(JSON.stringify(manifest, null, 2)),
  };
  for (const [name, bytes] of Object.entries(pictures)) files[name] = [bytes, { level: 0 }];

  const { exportGuideAsMarkdown } = await import('@/core/export/markdown-export');
  const readmeGuide: Guide = { ...guide, ...manifest.guide, id: guide.id };
  const readmeSteps = steps.map((step, index) => {
    const { description, expectedResult } = manifest.steps[index]!;
    return { ...step, description, expectedResult };
  });
  files[README_PATH] = strToU8(await exportGuideAsMarkdown(readmeGuide, readmeSteps, screenshots));

  const zipped = zipSync(files);
  return new Blob([zipped as unknown as BlobPart], { type: BUNDLE_MIME });
}
