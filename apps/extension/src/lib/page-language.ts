import { i18n } from '@/core/env';
import { appMessages } from './app-messages';

export async function pageLanguage(): Promise<void> {
  await appMessages.ready;
  document.documentElement.lang = i18n.t('meta.locale');
}
