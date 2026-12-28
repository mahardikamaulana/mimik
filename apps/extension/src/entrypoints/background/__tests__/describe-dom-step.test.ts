import { expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ describe: vi.fn(), clear: vi.fn() }));
vi.mock('@/core/capture/ai/describe-step', () => ({ describeStep: mocks.describe }));
vi.mock('@/core/guides/service', () => ({ clearStepAiPending: mocks.clear }));

import type { DOMContext } from '@/core/capture/dom/context';
import { describeDomStep } from '../describe-dom-step';

const context = { page: { title: '', path: '' }, siblings: [], target: { tag: 'input', action: 'input' } };

it.each([
  ['Masukkan "15.000" di kolom Sales Price', '15.000', true],
  ['Masukkan "15,000" di kolom Sales Price', '15.000', false],
  ['Tulis "satu dua" di kolom Catatan', 'satu\ndua', true],
  ['Klik tombol Simpan', undefined, true],
])('takes "%s" for typed %j: %s', async (text, typed, taken) => {
  mocks.describe.mockResolvedValue({ text, failure: null });
  await describeDomStep('s1', context as unknown as DOMContext, typed);
  expect(mocks.clear).toHaveBeenLastCalledWith('s1', taken ? text : undefined);
});
