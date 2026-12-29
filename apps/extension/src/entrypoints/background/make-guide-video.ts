import { type Browser, browser } from '#imports';
import { silentTimeline, videoSeconds } from '@/core/export/video-support';
import { isBlock } from '@/core/guides/blocks';
import type { Screenshot, Step } from '@/core/guides/types';
import { createTab } from '@/lib/browser-api/create-tab';
import { getExtensionURL } from '@/lib/browser-api/get-extension-url';

export const PICTURE_SECONDS = 9.23;
const MAX_SECONDS = 360;

export interface GuideVideo {
  data: string;
  extension: string;
}

export type GuideVideoMessage = GuideVideo | { error: string };

export async function makeGuideVideo(
  guideId: string,
  steps: Step[],
  screenshots: Map<string, Screenshot>,
): Promise<GuideVideo> {
  const frames = steps.filter((step) => isBlock(step) || screenshots.has(step.id));
  const seconds = Math.round(videoSeconds(frames.length, true, silentTimeline(frames, true, PICTURE_SECONDS)));
  if (seconds > MAX_SECONDS) {
    throw new Error(
      `The video would be ${seconds} seconds long, and ${MAX_SECONDS} is the limit here. Split the guide with copy_steps, or let the user export the video in Mimik and give videoPath.`,
    );
  }
  let tabId: number | undefined;
  try {
    return await new Promise<GuideVideo>((resolve, reject) => {
      const onConnect = (port: Browser.runtime.Port) => {
        if (port.name !== `guide-video:${guideId}`) return;
        browser.runtime.onConnect.removeListener(onConnect);
        port.onDisconnect.addListener(() => reject(new Error('The video page was closed before the video was ready.')));
        port.onMessage.addListener((message: GuideVideoMessage) =>
          'error' in message ? reject(new Error(message.error)) : resolve(message),
        );
      };
      browser.runtime.onConnect.addListener(onConnect);
      createTab({ url: getExtensionURL(`/guide-video.html#${guideId}`), active: false }).then((tab) => {
        tabId = tab.id;
      }, reject);
    });
  } finally {
    if (tabId !== undefined) await browser.tabs.remove(tabId).catch(() => undefined);
  }
}
