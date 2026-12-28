import type { Guide, Step } from '@mimik/core/guides/types';
import { describe, expect, it } from 'vitest';
import { matchGuides } from '../match-guides';

const guide = (id: string, title: string) => ({ id, title }) as Guide;
const step = (id: string, extra: Partial<Step>) => ({ id, description: '', url: '', ...extra }) as Step;

describe('matchGuides', () => {
  it('ranks titles, then step text, then places, whatever order the guides come in', () => {
    const guides = [guide('place', 'Deploy'), guide('text', 'Onboard'), guide('title', 'GitHub setup')];
    const steps = new Map([
      ['place', [step('p1', { url: 'https://www.github.com/a?token=x' })]],
      ['text', [step('t1', {}), step('t2', { description: 'Open GitHub' })]],
      ['title', [step('n1', { description: 'Open GitHub' })]],
    ]);

    expect(matchGuides(guides, steps, 'github', 8)).toEqual([
      { guide: guides[2] },
      { guide: guides[1], step: { id: 't2', text: 'Open GitHub' } },
      { guide: guides[0], step: { id: 'p1', text: 'github.com' } },
    ]);
  });

  it('prefers a step that says the word over an earlier one that only happens there', () => {
    const steps = new Map([
      ['g', [step('a', { app: { name: 'Excel' } }), step('b', { description: 'Save the Excel file' })]],
    ]);
    expect(matchGuides([guide('g', 'Report')], steps, 'excel', 8)[0]?.step?.id).toBe('b');
  });

  it('finds headings, callouts and desktop applications', () => {
    const guides = [guide('h', 'One'), guide('c', 'Two'), guide('a', 'Three')];
    const steps = new Map([
      ['h', [step('h1', { blockType: 'heading', description: 'Payroll' })]],
      ['c', [step('c1', { blockType: 'callout', description: 'Ask payroll first' })]],
      ['a', [step('a1', { app: { name: 'Payroll Pro' } })]],
    ]);
    expect(matchGuides(guides, steps, 'PAYROLL', 8).map((m) => m.step?.id)).toEqual(['h1', 'c1', 'a1']);
  });

  it('never matches typed values, narration or the rest of an address', () => {
    const steps = new Map([
      [
        'g',
        [step('a', { inputValue: 'secret', narratedDescription: 'secret', url: 'https://a.test/secret?q=secret' })],
      ],
    ]);
    expect(matchGuides([guide('g', 'Report')], steps, 'secret', 8)).toEqual([]);
  });

  it('keeps a late match visible by starting the excerpt near it', () => {
    const description = `${'Fill in the form and then '.repeat(4)}press Submit now`;
    const steps = new Map([['g', [step('a', { description })]]]);
    const text = matchGuides([guide('g', 'Report')], steps, 'submit', 8)[0]?.step?.text ?? '';
    expect(text).toBe('…in the form and then press Submit now');
  });

  it('matches titles before the steps have loaded, and stops at the limit', () => {
    const guides = [guide('a', 'Tax 1'), guide('b', 'Tax 2'), guide('c', 'Tax 3')];
    expect(matchGuides(guides, null, 'tax', 2).map((m) => m.guide.id)).toEqual(['a', 'b']);
  });
});
