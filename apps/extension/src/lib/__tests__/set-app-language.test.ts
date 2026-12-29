import { afterEach, describe, expect, it, vi } from 'vitest';
import { translate } from '@/core/i18n/translate';

const set = vi.hoisted(() => vi.fn());
vi.mock('../browser-api/local-storage', () => ({ localStorage: { set } }));
vi.mock('../browser-api/get-extension-url', () => ({ getExtensionURL: (path: string) => path }));

import { setAppLanguage } from '../set-app-language';

describe('setAppLanguage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('stores the packaged messages in the shape the translator reads', async () => {
    const packaged = {
      guide_expectedResultText: { message: 'Resultado: $1' },
      annotationEditor_width_none: { message: 'Sem contorno' },
    };
    const fetched = vi.fn(async () => ({ json: async () => packaged }));
    vi.stubGlobal('fetch', fetched);
    await setAppLanguage('pt-BR');

    expect(fetched).toHaveBeenCalledWith('/_locales/pt_BR/messages.json');
    const { appLanguage, appMessages } = set.mock.lastCall![0];
    expect(appLanguage).toBe('pt-BR');
    expect(translate(appMessages, 'guide.expectedResultText', ['60 $1'])).toBe('Resultado: 60 $1');
    expect(translate(appMessages, 'annotationEditor.width_none')).toBe('Sem contorno');
  });

  it('goes back to the browser language', async () => {
    await setAppLanguage('system');
    expect(set).toHaveBeenLastCalledWith({ appLanguage: 'system', appMessages: null });
  });
});
