import { AI_LANGUAGES } from '@mimik/core/capture/ai/prompts';
import { i18n, localStorage } from '@mimik/core/env';
import { APP_LOCALES } from '@mimik/core/i18n/app-locale';
import { useEffect, useState } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { LanguageLabel } from './LanguageLabel';

interface AppLanguageProps {
  automaticLabel: string;
  onChoose: (language: string) => Promise<void>;
  className: string;
}

export function AppLanguage({ automaticLabel, onChoose, className }: AppLanguageProps) {
  const [chosen, setChosen] = useState('system');

  useEffect(() => {
    localStorage.get(['appLanguage']).then(({ appLanguage }) => appLanguage && setChosen(appLanguage));
  }, []);

  const change = (next: string) => {
    setChosen(next);
    void onChoose(next);
  };

  return (
    <Select value={chosen} onValueChange={change}>
      <SelectTrigger aria-label={i18n.t('desktop.appLanguage')} className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="system">{automaticLabel}</SelectItem>
        {AI_LANGUAGES.filter(({ code }) => APP_LOCALES.some((locale) => locale === code)).map((language) => (
          <SelectItem key={language.code} value={language.code}>
            <LanguageLabel language={language} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
