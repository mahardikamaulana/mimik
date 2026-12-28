import { describe, expect, it } from 'vitest';
import { layoutBlock, pageAt } from '../block-layout';

const measure = (text: string, fontSize: number) => text.length * fontSize * 0.55;
const shown = (layout: ReturnType<typeof layoutBlock>) => layout!.pages.flat().map(({ text }) => text);
const words = (text: string) => text.split(/\s+/).filter(Boolean);

const NOTE = `Bagian atas form\n${'• Can be Maintenance: untuk barang yang dirawat, misalnya mesin, dan jumlahnya harus bulat.\n'.repeat(7)}`;

describe('layoutBlock', () => {
  it('keeps a short note large and centred', () => {
    expect(layoutBlock('Remember to save', 'callout', measure)).toMatchObject({ fontSize: 36, centered: true });
  });

  it('shows every word of a long note, whatever its length', () => {
    for (const times of [1, 3, 12]) {
      const text = NOTE.repeat(times);
      expect(words(shown(layoutBlock(text, 'callout', measure)).join(' '))).toEqual(words(text));
    }
  });

  it('shrinks to one page first, then splits into pages that fit the frame', () => {
    const one = layoutBlock(NOTE, 'callout', measure)!;
    expect(one.pages).toHaveLength(1);
    expect(one.fontSize).toBeLessThan(36);
    const many = layoutBlock(NOTE.repeat(6), 'callout', measure)!;
    expect(many.pages.length).toBeGreaterThan(1);
    expect(many.fontSize).toBe(26);
    for (const page of [...one.pages, ...many.pages]) expect(page.length * 36).toBeLessThanOrEqual(720);
  });

  it('starts each line of the note on its own row and hangs a wrapped bullet', () => {
    const { pages } = layoutBlock(NOTE, 'callout', measure)!;
    expect(pages[0]![0]!.text).toBe('Bagian atas form');
    const wrapped = pages[0]!.findIndex(({ text, indent }) => indent > 0 && !text.startsWith('•'));
    expect(pages[0]![wrapped - 1]).toMatchObject({ indent: 0, text: expect.stringMatching(/^•/) });
  });

  it('shares the lines between pages and never strands a title at the bottom', () => {
    const group = (title: string) => `${title}\n${'• One setting explained on a line of its own here.\n'.repeat(8)}`;
    const { pages } = layoutBlock(`${group('First')}\n${group('Second')}`, 'callout', measure)!;
    expect(pages.map((lines) => lines[0]!.text)).toEqual(['First', 'Second']);
  });

  it('keeps text without spaces inside the frame', () => {
    const { pages, fontSize } = layoutBlock('値'.repeat(300), 'callout', measure)!;
    for (const { text } of pages.flat()) expect(measure(text, fontSize)).toBeLessThanOrEqual(1080);
  });

  it('has nothing to lay out for an empty note', () => {
    expect(layoutBlock('  \n ', 'callout', measure)).toBeNull();
  });
});

describe('pageAt', () => {
  it('gives each page time in proportion to its text and ends on the last', () => {
    const pages = [[{ text: 'a'.repeat(30), indent: 0 }], [{ text: 'b'.repeat(10), indent: 0 }]];
    expect([0, 0.7, 0.8, 1, 1.2].map((elapsed) => pageAt(pages, elapsed))).toEqual([0, 0, 1, 1, 1]);
  });
});
