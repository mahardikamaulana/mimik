import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Step } from '@/core/guides/types';

const { generateTextMock, applyMock, settings } = vi.hoisted(() => ({
  generateTextMock: vi.fn(),
  applyMock: vi.fn(),
  settings: { value: {} as Record<string, unknown> },
}));

vi.mock('ai', () => ({ generateText: generateTextMock, jsonSchema: (schema: unknown) => schema }));
vi.mock('../provider', () => ({ createModel: () => ({ id: 'test-model' }) }));
vi.mock('@/core/guides/service', () => ({ applyAiExpectedResults: applyMock }));
vi.mock('@/core/env', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/core/env')>()),
  localStorage: { get: async () => settings.value },
}));

import { writeExpectedResults } from '../expected-results';

const step = (n: number, extra: Partial<Step> = {}): Step => ({
  id: `s${n}`,
  guideId: 'g',
  index: n,
  description: `Click ${n}`,
  action: 'click',
  url: `https://example.test/${n}`,
  timestamp: n,
  ...extra,
});

const answer = (results: unknown) => ({ text: `\`\`\`json\n${JSON.stringify({ results })}\n\`\`\`` });

describe('writeExpectedResults', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    settings.value = { aiApiKey: 'key', aiProvider: 'openai', aiModel: 'gpt-4o', aiLanguage: 'id' };
  });

  it('writes what the model could tell and leaves out the rest', async () => {
    generateTextMock.mockResolvedValue(
      answer([
        { step: 1, result: 'Page 2 opens' },
        { step: 2, result: null },
        { step: 9, result: 'Made up' },
      ]),
    );
    await writeExpectedResults([step(1), step(2), step(3)]);
    expect(applyMock).toHaveBeenCalledWith([{ stepId: 's1', expectedResult: 'Page 2 opens' }]);
    expect(generateTextMock.mock.calls[0]![0].prompt).toContain('PENTING');
  });

  it('asks only for steps with something after them, and never for captures or filled steps', async () => {
    generateTextMock.mockResolvedValue(answer([]));
    await writeExpectedResults([
      step(1, { expectedResult: 'Mine' }),
      step(2, { action: 'capture' }),
      step(3),
      step(4, { blockType: 'callout' }),
      step(5),
    ]);
    expect(generateTextMock.mock.calls[0]![0].prompt).toContain('Write for steps: 3\n');
  });

  it('covers a long guide in several requests, each step once', async () => {
    generateTextMock.mockImplementation(async ({ prompt }: { prompt: string }) => {
      const wanted = /Write for steps: (.*)/.exec(prompt)![1]!.split(', ').map(Number);
      return answer(wanted.map((n) => ({ step: n, result: `After ${n}` })));
    });
    await writeExpectedResults(Array.from({ length: 45 }, (_, i) => step(i)));
    const written = applyMock.mock.calls.flatMap(([results]) => results.map((r: { stepId: string }) => r.stepId));
    expect(written).toEqual(Array.from({ length: 44 }, (_, i) => `s${i}`));
  });

  it('never sends spoken words, whether or not the step was edited since', async () => {
    generateTextMock.mockResolvedValue(answer([]));
    const elementMeta = {
      textContent: 'Approve',
      ariaLabel: null,
      placeholder: null,
      altText: null,
      name: null,
      role: 'button',
      rect: { x: 0, y: 0, width: 1, height: 1 },
      devicePixelRatio: 1,
    };
    await writeExpectedResults([
      step(1, { description: 'secret words', descriptionSource: 'narration', elementMeta }),
      step(2, {
        description: 'secret words, edited',
        descriptionSource: 'manual',
        narratedDescription: 'secret words',
      }),
      step(3),
    ]);
    const { prompt } = generateTextMock.mock.calls[0]![0];
    expect(prompt).not.toContain('secret words');
    expect(prompt).toContain('Approve');
    expect(prompt).toContain('Write for steps: 1\n');
  });

  it('goes on with the rest of a long guide when one request fails', async () => {
    generateTextMock
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce({ text: 'not JSON' })
      .mockResolvedValueOnce(answer([{ step: 1, result: 'Done' }]));
    await writeExpectedResults(Array.from({ length: 45 }, (_, i) => step(i)));
    expect(applyMock.mock.calls).toEqual([[[{ stepId: 's40', expectedResult: 'Done' }]]]);
  });

  it('writes nothing when the reply is not JSON', async () => {
    generateTextMock.mockResolvedValue({ text: 'Sorry, I cannot do that.' });
    await expect(writeExpectedResults([step(1), step(2)])).resolves.toBeUndefined();
    expect(applyMock).not.toHaveBeenCalled();
  });

  it.each([
    ['there is no key', {}],
    ['AI is off for steps', { aiApiKey: 'key', aiProvider: 'openai', aiForSteps: false }],
  ])('sends nothing when %s', async (_name, stored) => {
    settings.value = stored;
    await writeExpectedResults([step(1), step(2)]);
    expect(generateTextMock).not.toHaveBeenCalled();
  });
});
