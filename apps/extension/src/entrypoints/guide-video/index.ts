import '@/lib/core-env';
import { browser } from '#imports';
import { loadExportOptions } from '@/core/export/options';
import { exportGuideAsVideo } from '@/core/export/video-export';
import { getGuide } from '@/core/guides/service';
import { blobToDataUrl } from '@/entrypoints/background/blob-to-data-url';
import { type GuideVideoMessage, PICTURE_SECONDS } from '@/entrypoints/background/make-guide-video';
import { pageLanguage } from '@/lib/page-language';

const guideId = window.location.hash.slice(1);
const port = browser.runtime.connect({ name: `guide-video:${guideId}` });

async function makeVideo(): Promise<GuideVideoMessage> {
  await pageLanguage();
  const found = await getGuide(guideId);
  if (!found) throw new Error(`There is no guide with id ${guideId}.`);
  const { blob, extension } = await exportGuideAsVideo(found.guide, found.steps, found.screenshots, {
    ...(await loadExportOptions()),
    pictureSeconds: PICTURE_SECONDS,
  });
  return { data: (await blobToDataUrl(blob)).split(',')[1]!, extension };
}

makeVideo()
  .catch((err: unknown) => ({ error: err instanceof Error ? err.message : String(err) }))
  .then((message) => port.postMessage(message));
