import { browser } from '#imports';

const RATE_LIMIT = 'MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND';
const RETRY_MS = 300;
const MAX_RETRIES = 4;

export async function captureVisibleTab(format: 'jpeg' | 'png' = 'jpeg', quality = 90): Promise<string> {
  for (let retries = 0; ; retries++) {
    try {
      return await browser.tabs.captureVisibleTab({ format, quality });
    } catch (err) {
      if (retries === MAX_RETRIES || !String(err).includes(RATE_LIMIT)) throw err;
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
    }
  }
}
