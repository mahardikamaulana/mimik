import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import type { McpHostMessage, McpRequest } from '@mimik/core/mcp/bridge';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { callMimik } from '../call-mimik';
import { runHost } from '../host';
import { install } from '../install';
import { encodeFrame, frameReader } from '../native-frames';

vi.mock('node:child_process', () => ({ execFileSync: vi.fn() }));

let home: string;
const open: { end: () => Promise<void> }[] = [];

function startHost(reply?: (request: McpRequest) => unknown) {
  const fromBrowser = new PassThrough();
  const toBrowser = new PassThrough();
  const seen: McpHostMessage[] = [];
  toBrowser.on(
    'data',
    frameReader((message) => {
      seen.push(message as McpHostMessage);
      if (!('type' in (message as McpHostMessage)) && reply) {
        const answer = reply(message as McpRequest);
        if (answer) fromBrowser.write(encodeFrame(answer));
      }
    }),
  );
  const done = runHost(fromBrowser, toBrowser);
  const end = () => {
    fromBrowser.end();
    return done;
  };
  open.push({ end });
  return { seen, end };
}

const ready = (host: { seen: McpHostMessage[] }) =>
  vi.waitFor(() => expect(host.seen).toContainEqual({ type: 'ready' }), 5000);

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'mimik-mcp-'));
  vi.stubEnv('MIMIK_HOME', home);
});

afterEach(async () => {
  for (const host of open.splice(0)) await host.end();
  vi.unstubAllEnvs();
  rmSync(home, { recursive: true, force: true });
});

describe('frameReader', () => {
  it('rebuilds messages split anywhere, or joined together', () => {
    const messages = [{ a: 'é✓' }, { b: 'x'.repeat(70_000) }, {}];
    const bytes = Buffer.concat(messages.map(encodeFrame));
    for (const size of [1, 3, 5000, bytes.length]) {
      const seen: unknown[] = [];
      const read = frameReader((message) => seen.push(message));
      for (let i = 0; i < bytes.length; i += size) read(bytes.subarray(i, i + size));
      expect(seen).toEqual(messages);
    }
  });
});

describe('the bridge between an assistant and the browser', () => {
  it('fails the calls still waiting when the browser closes', async () => {
    const held: McpRequest[] = [];
    const host = startHost();
    await ready(host);
    const calls = ['one', 'two'].map((query) => callMimik('list_guides', { query }));
    await vi.waitFor(() => {
      held.splice(0, held.length, ...(host.seen.filter((m) => !('type' in m)) as McpRequest[]));
      expect(held).toHaveLength(2);
    });
    expect(new Set(held.map(({ id }) => id)).size).toBe(2);
    await host.end();
    await expect(Promise.all(calls)).rejects.toThrow('disconnected');
  });

  it('answers calls made at the same time separately', async () => {
    const host = startHost(({ id, args }) => ({ id, result: args }));
    await ready(host);
    const answers = await Promise.all([1, 2, 3].map((limit) => callMimik('list_guides', { limit })));
    expect(answers.map(({ result }) => result)).toEqual([{ limit: 1 }, { limit: 2 }, { limit: 3 }]);
  });

  it('passes an error from Mimik on as the message', async () => {
    const host = startHost(({ id }) => ({ id, error: 'Mimik is not recording.' }));
    await ready(host);
    await expect(callMimik('stop_recording', {})).rejects.toThrow('Mimik is not recording.');
  });

  it('says how to connect when no browser is there', async () => {
    await expect(callMimik('get_status', {})).rejects.toThrow('Assistant access');
  });

  it.skipIf(process.platform === 'win32')('keeps the socket private to the user', async () => {
    await ready(startHost());
    expect(statSync(join(home, 'mcp.sock')).mode & 0o077).toBe(0);
    expect(statSync(home).mode & 0o077).toBe(0);
  });

  it('connects again after the browser was closed and reopened', async () => {
    const first = startHost(({ id }) => ({ id, result: 'first' }));
    await ready(first);
    await first.end();
    await expect(callMimik('get_status', {})).rejects.toThrow('Assistant access');
    await ready(startHost(({ id }) => ({ id, result: 'second' })));
    expect(await callMimik('get_status', {})).toMatchObject({ result: 'second' });
  });

  it('leaves the first browser connected and tells the second it is busy', async () => {
    const first = startHost(({ id }) => ({ id, result: 'first' }));
    await ready(first);
    const second = startHost();
    await vi.waitFor(() => expect(second.seen).toEqual([{ type: 'busy' }]), 8000);
    await second.end();
    expect(await callMimik('get_status', {})).toMatchObject({ result: 'first' });
  });
});

describe('install', () => {
  const read = (dir: string) =>
    JSON.parse(readFileSync(join(dir, 'NativeMessagingHosts/io.westpoint.mimik.json'), 'utf8'));

  it('lets only the given extensions start the helper, and keeps earlier ones', () => {
    const bundle = join(import.meta.dirname, 'bridge.test.ts');
    install('a'.repeat(32), bundle, [home]);
    install('b'.repeat(32), bundle, [home]);
    expect(read(home).allowed_origins).toEqual([
      `chrome-extension://${'a'.repeat(32)}/`,
      `chrome-extension://${'b'.repeat(32)}/`,
    ]);
  });

  it('refuses anything that is not an extension id', () => {
    expect(() => install('*', 'bundle', [home])).toThrow('extension id');
  });
});
