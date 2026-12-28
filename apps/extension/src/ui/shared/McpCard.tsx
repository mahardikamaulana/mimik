import { isLive } from '@mimik/core/capture/is-live';
import { i18n } from '@mimik/core/env';
import type { McpStatus } from '@mimik/core/mcp/bridge';
import { Button, SettingsCard, Switch } from '@mimik/ui';
import { Bot } from 'lucide-react';
import { useEffect, useState } from 'react';
import { browser } from '#imports';
import { localStorage } from '@/lib/browser-api/local-storage';
import { sendMessage } from '@/lib/messaging';

const NATIVE_MESSAGING = { permissions: ['nativeMessaging' as const] };

export function McpCard() {
  const [enabled, setEnabled] = useState(false);
  const [status, setStatus] = useState<McpStatus | null>(null);
  const [recording, setRecording] = useState(false);

  useEffect(() => {
    const refresh = () =>
      void localStorage.get(['mcpEnabled', 'mcpStatus']).then((stored) => {
        setEnabled(stored.mcpEnabled === true);
        setStatus(stored.mcpStatus ?? null);
      });
    const reconnect = () => {
      void sendMessage('connectMcp', undefined).catch(() => undefined);
      void sendMessage('getState', undefined)
        .then(({ state }) => setRecording(isLive(state)))
        .catch(() => undefined);
    };
    refresh();
    reconnect();
    browser.storage.local.onChanged.addListener(refresh);
    window.addEventListener('focus', reconnect);
    return () => {
      browser.storage.local.onChanged.removeListener(refresh);
      window.removeEventListener('focus', reconnect);
    };
  }, []);

  const toggle = async (on: boolean) => {
    if (on && !(await browser.permissions.request(NATIVE_MESSAGING))) return;
    await localStorage.set({ mcpEnabled: on });
    if (!on) await browser.permissions.remove(NATIVE_MESSAGING);
  };

  return (
    <SettingsCard icon={Bot} title={i18n.t('settings.mcp')} hint={i18n.t('settings.mcpHint')}>
      <div className="flex items-center justify-between gap-3 py-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-foreground">{i18n.t('settings.mcpAllow')}</p>
          <p className="text-[11px] text-muted-foreground">{i18n.t('settings.mcpAllowHint')}</p>
        </div>
        <Switch checked={enabled} label={i18n.t('settings.mcpAllow')} onChange={(on) => void toggle(on)} />
      </div>
      {enabled && status && (
        <div role="status" className="space-y-2 border-t border-secondary pt-3 text-[11px] text-muted-foreground">
          {status === 'connected' && <p>{i18n.t('settings.mcpReady')}</p>}
          {status === 'busy' && <p>{i18n.t('settings.mcpBusy')}</p>}
          {status === 'restart' && (
            <div className="flex items-center justify-between gap-3">
              <p>{i18n.t('settings.mcpRestart')}</p>
              <Button
                type="button"
                size="sm"
                className="h-7 shrink-0 px-2.5 text-[11px]"
                disabled={recording}
                onClick={() => void sendMessage('restartForMcp', undefined).then((r) => setRecording(!r.restarting))}
              >
                {i18n.t('settings.mcpRestartAction')}
              </Button>
            </div>
          )}
          {status === 'unavailable' && (
            <>
              <p>{i18n.t('settings.mcpUnavailable')}</p>
              <code className="block select-all break-all rounded-lg bg-secondary px-2.5 py-2 text-foreground">
                pnpm mcp:install {browser.runtime.id}
              </code>
            </>
          )}
        </div>
      )}
    </SettingsCard>
  );
}
