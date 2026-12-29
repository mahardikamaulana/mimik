import { i18n } from '#imports';
import { configureCore } from '@/core/env';
import { translate } from '@/core/i18n/translate';
import { getExtensionURL } from '@/lib/browser-api/get-extension-url';
import { localStorage } from '@/lib/browser-api/local-storage';
import { appMessages } from './app-messages';

configureCore({
  client: 'extension',
  t: (key, substitutions) => {
    const text = appMessages.chosen ? translate(appMessages.chosen, key, substitutions) : key;
    return text === key ? i18n.t(key as never, substitutions as never) : text;
  },
  assetUrl: (path) => getExtensionURL(path as never),
  storage: localStorage,
});
