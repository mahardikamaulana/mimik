import { APP_LOCALES } from '@/core/i18n/app-locale';
import type { Messages } from '@/core/i18n/translate';
import { getExtensionURL } from './browser-api/get-extension-url';
import { localStorage } from './browser-api/local-storage';

async function packagedMessages(locale: string): Promise<Messages> {
  const response = await fetch(getExtensionURL(`/_locales/${locale.replace('-', '_')}/messages.json` as never));
  const packaged: Record<string, { message: string }> = await response.json();
  const sections: Record<string, Record<string, string>> = {};
  for (const [name, { message }] of Object.entries(packaged)) {
    const at = name.indexOf('_');
    const section = name.slice(0, at);
    sections[section] ??= {};
    sections[section][name.slice(at + 1)] = message;
  }
  return sections;
}

export async function setAppLanguage(chosen: string): Promise<void> {
  const locale = APP_LOCALES.find((code) => code === chosen);
  await localStorage.set({ appLanguage: chosen, appMessages: locale ? await packagedMessages(locale) : null });
}
