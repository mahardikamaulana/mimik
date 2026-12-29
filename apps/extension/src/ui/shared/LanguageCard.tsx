import { i18n } from '@mimik/core/env';
import { logger } from '@mimik/core/logger';
import { AppLanguage, SettingsCard } from '@mimik/ui';
import { Languages } from 'lucide-react';
import { setAppLanguage } from '@/lib/set-app-language';

export function LanguageCard() {
  return (
    <SettingsCard
      icon={Languages}
      title={i18n.t('desktop.appLanguage')}
      hint={i18n.t('desktop.appLanguageHint')}
      action={
        <AppLanguage
          automaticLabel={i18n.t('settings.languageBrowser')}
          className="h-8 w-fit min-w-[140px] shrink-0 gap-2"
          onChoose={(language) =>
            setAppLanguage(language)
              .then(() => window.location.reload())
              .catch((err) => logger.error('Changing the app language failed', err))
          }
        />
      }
    />
  );
}
