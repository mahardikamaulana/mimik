// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const runInTab = vi.hoisted(() => vi.fn());
vi.mock('@/lib/browser-api/run-in-tab', () => ({ runInTab }));

import { withAssistantOverlayHidden } from '../assistant-overlay';

const roots = new Map<Element, ShadowRoot>();

function addHost(inner: string): ShadowRoot {
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = inner;
  roots.set(host, root);
  document.body.append(host);
  return root;
}

const isHidden = (root: ShadowRoot) => root.querySelector('style')?.textContent?.includes('hidden') ?? false;

let sign: ShadowRoot;
let pageWidget: ShadowRoot;

beforeEach(() => {
  document.body.innerHTML = '';
  roots.clear();
  vi.stubGlobal('chrome', { dom: { openOrClosedShadowRoot: (el: Element) => roots.get(el) ?? null } });
  runInTab.mockImplementation(async (_tab: number, func: (hidden: boolean) => unknown, args: [boolean]) =>
    func(...args),
  );
  sign = addHost('<div id="claude-page-tag">Working</div>');
  pageWidget = addHost('<div id="chat">Help</div>');
});

afterEach(() => vi.unstubAllGlobals());

it('hides only the assistant sign while the picture is taken', async () => {
  const during = await withAssistantOverlayHidden(1, async () => [isHidden(sign), isHidden(pageWidget)]);
  expect(during).toEqual([true, false]);
  await vi.waitFor(() => expect(isHidden(sign)).toBe(false));
});

it('shows the sign again when the capture fails', async () => {
  await expect(withAssistantOverlayHidden(1, () => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
  await vi.waitFor(() => expect(isHidden(sign)).toBe(false));
});

it('still takes the picture on a page it cannot reach', async () => {
  runInTab.mockRejectedValue(new Error('Cannot access this page'));
  await expect(withAssistantOverlayHidden(1, async () => 'picture')).resolves.toBe('picture');
});

it('does not wait for a page that never answers', async () => {
  runInTab.mockReturnValue(new Promise(() => undefined));
  await expect(withAssistantOverlayHidden(1, async () => 'picture')).resolves.toBe('picture');
});
