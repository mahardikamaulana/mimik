// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/browser-api/run-in-tab', () => ({
  runInTab: async (_tab: number, func: (...args: unknown[]) => unknown, args: unknown[]) => func(...args),
}));

import { locateMarks } from '../locate-marks';

const ROW = 20;

beforeEach(() => {
  document.body.innerHTML = `<table>
    <tr><td>Botol Minum</td><td id="bottle">60,00</td><td id="price">9.000,00</td></tr>
    <tr><td>Gelas Plastik</td><td id="cup">60,00</td><td id="hundred">100</td><td id="minus">-48,00</td></tr>
  </table><p id="total">Total: 165.000,00 (IDR)</p>
  <select id="policy"><option>Ordered quantities</option><option selected>Delivered quantities</option></select>
  <input id="secret" type="password" value="rahasia">`;
  const all = [...document.querySelectorAll('*')];
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return new DOMRect(0, all.indexOf(this) * ROW, 100, ROW);
  });
  document.elementFromPoint = (_x, y) => all[Math.floor(y / ROW)] ?? null;
});

const boxed = async (mark: Parameters<typeof locateMarks>[1][number]) => {
  const { marks } = await locateMarks(1, [mark]);
  return [...document.querySelectorAll('*')][marks[0]!.rect.y / ROW]!.id;
};

describe('locateMarks', () => {
  it('finds a value by its row, inside a sentence and in a dropdown', async () => {
    expect(await boxed({ text: '60,00', near: 'Gelas Plastik' })).toBe('cup');
    expect(await boxed({ text: '165.000,00' })).toBe('total');
    expect(await boxed({ text: 'Delivered quantities' })).toBe('policy');
    expect(await boxed({ text: '-48,00' })).toBe('minus');
  });

  it.each(['0,00', '10', '60', '000,00', '9.000', '48,00', 'Botol Min', 'rahasia'])(
    'does not take %s for part of another value',
    async (text) => {
      await expect(locateMarks(1, [{ text }])).rejects.toThrow('is not on this page');
    },
  );

  it('asks which one when a value is there twice', async () => {
    await expect(locateMarks(1, [{ text: '60,00' }])).rejects.toThrow('2 times');
  });
});
