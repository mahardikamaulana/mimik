import { logger } from '@mimik/core/logger';
import { type Browser, browser } from '#imports';
import { MCP_HOST_NAME, type McpHostMessage, type McpReply, type McpStatus } from '@/core/mcp/bridge';
import { createTab } from '@/lib/browser-api/create-tab';
import { getExtensionURL } from '@/lib/browser-api/get-extension-url';
import { localStorage } from '@/lib/browser-api/local-storage';
import type { McpAnswer, McpTools } from './mcp-tools';

const RETRY_MS = 60_000;

export function startMcpBridge(tools: McpTools): { connect: () => Promise<void> } {
  let port: Browser.runtime.Port | null = null;
  let status: McpStatus | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;

  const report = (next: McpStatus | null) => {
    status = next;
    void localStorage.set({ mcpStatus: next });
  };

  const answer = async (from: Browser.runtime.Port, id: number, run: () => Promise<McpAnswer>) => {
    const reply: McpReply = await run()
      .then((done) => ({ id, ...done }))
      .catch((err: unknown) => ({ id, error: err instanceof Error ? err.message : String(err) }));
    if (from === port) from.postMessage(reply);
  };

  const onHostMessage = (from: Browser.runtime.Port, message: McpHostMessage) => {
    if ('type' in message) {
      report(message.type === 'ready' ? 'connected' : 'busy');
      return;
    }
    const tool = tools[message.tool] as ((args: unknown) => Promise<McpAnswer>) | undefined;
    void answer(from, message.id, async () => {
      if (!tool) throw new Error(`This version of Mimik has no ${message.tool}.`);
      return tool(message.args);
    });
  };

  const connect = async () => {
    const { mcpEnabled } = await localStorage.get(['mcpEnabled']);
    if (port || mcpEnabled !== true) return;
    if (!browser.runtime.connectNative) {
      if (await browser.permissions.contains({ permissions: ['nativeMessaging'] })) return report('restart');
      await localStorage.set({ mcpEnabled: false });
      return;
    }
    clearTimeout(retry);
    const opened = browser.runtime.connectNative(MCP_HOST_NAME);
    port = opened;
    status = null;
    opened.onMessage.addListener((message: McpHostMessage) => onHostMessage(opened, message));
    opened.onDisconnect.addListener(() => {
      logger.debug('MCP helper disconnected', browser.runtime.lastError?.message);
      if (port !== opened) return;
      port = null;
      if (status !== 'busy') report('unavailable');
      retry = setTimeout(() => void connect(), RETRY_MS);
    });
  };

  const disconnect = () => {
    clearTimeout(retry);
    const open = port;
    port = null;
    open?.disconnect();
    report(null);
  };

  browser.storage.local.onChanged.addListener((changes) => {
    if (!changes.mcpEnabled) return;
    if (changes.mcpEnabled.newValue === true) void connect();
    else disconnect();
  });
  void connect();
  void localStorage.get(['mcpReopenSettings']).then(async ({ mcpReopenSettings }) => {
    if (!mcpReopenSettings) return;
    await localStorage.set({ mcpReopenSettings: false });
    await createTab({ url: getExtensionURL('/options.html#mcp') });
  });
  return { connect };
}
