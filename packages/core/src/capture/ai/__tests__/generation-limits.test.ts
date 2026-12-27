import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/core/env', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/core/env')>()),
  coreFetch: (...args: Parameters<typeof fetch>) => fetch(...args),
  localStorage: { get: vi.fn().mockResolvedValue({ aiLanguage: 'en' }) },
}));

import { getAIDescription } from '../description';
import { generateGuideMeta } from '../meta';

const STEPS = [{ description: 'Click Directory', place: 'https://admin.okta.com/users' }];
const META = '{"title":"Open the directory","description":"For IT staff."}';

function answer(text: string) {
  const fetchMock = vi.fn(async (url: RequestInfo | URL, _init?: RequestInit) => {
    const body = String(url).endsWith('/messages')
      ? {
          id: 'msg',
          type: 'message',
          role: 'assistant',
          model: 'm',
          content: [
            { type: 'thinking', thinking: '', signature: 'sig' },
            { type: 'text', text },
          ],
          stop_reason: 'end_turn',
          usage: { input_tokens: 1, output_tokens: 1 },
        }
      : {
          id: 'chat',
          object: 'chat.completion',
          created: 1,
          model: 'm',
          choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        };
    return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fetchMock);
  return () => JSON.parse(String(fetchMock.mock.calls[0]![1]!.body));
}

afterEach(() => vi.unstubAllGlobals());

describe('requests to models that always think', () => {
  it('leaves room to think before the answer', async () => {
    const model = 'claude-sonnet-5-6';
    const sent = answer('Click the Submit button');
    expect(await getAIDescription('ctx', 'anthropic', model, 'key')).toBe('Click the Submit button');
    expect(sent()).toMatchObject({ model, max_tokens: 9216, output_config: { effort: 'low' } });
    expect(sent()).not.toHaveProperty('temperature');
  });

  it('asks for guide titles without forcing a tool', async () => {
    const sent = answer(META);
    expect(await generateGuideMeta(STEPS, 'anthropic', 'claude-sonnet-5-6', 'key')).toMatchObject({
      title: 'Open the directory',
    });
    expect(sent()).toMatchObject({ output_config: { effort: 'low', format: { type: 'json_schema' } } });
    expect(sent()).not.toHaveProperty('tool_choice');
  });

  it('does the same through OpenRouter', async () => {
    const model = 'anthropic/claude-sonnet-5.6';
    const sent = answer('Click the Submit button');
    expect(await getAIDescription('ctx', 'openrouter', model, 'key')).toBe('Click the Submit button');
    expect(sent()).toMatchObject({ model, max_tokens: 9216, reasoning_effort: 'low' });
  });

  it('leaves the request of every other model as it was', async () => {
    const sent = answer('Click the Submit button');
    await getAIDescription('ctx', 'anthropic', 'claude-haiku-5-5', 'key');
    expect(sent().max_tokens).toBe(1024);
    expect(sent()).not.toHaveProperty('output_config');
  });
});
