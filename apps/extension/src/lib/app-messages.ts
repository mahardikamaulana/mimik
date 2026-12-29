import { browser } from '#imports';
import type { Messages } from '@/core/i18n/translate';
import { logger } from '@/core/logger';
import { localStorage } from './browser-api/local-storage';

export const appMessages: { chosen: Messages | null; ready: Promise<void> } = {
  chosen: null,
  ready: localStorage
    .get(['appMessages'])
    .then((stored) => {
      appMessages.chosen = stored.appMessages ?? null;
    })
    .catch((err) => logger.error('Reading the app language failed', err)),
};

browser.storage.local.onChanged.addListener((changes: { appMessages?: { newValue?: unknown } }) => {
  if (changes.appMessages) appMessages.chosen = (changes.appMessages.newValue as Messages | null | undefined) ?? null;
});
