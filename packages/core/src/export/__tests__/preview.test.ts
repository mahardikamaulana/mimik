// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { paginatePreview } from '@/core/export/preview';

describe('paginatePreview', () => {
  it.each([
    ['with a cover', '<header data-cover></header>', ['HEADER NAV', 'ASIDE', 'P P']],
    ['without a cover', '', ['NAV', 'ASIDE', 'P P']],
  ])('gives the glossary a page between the contents and the steps, %s', (_name, cover, pages) => {
    document.body.innerHTML = `${cover}<nav data-front></nav><aside data-own-page></aside><p></p><p></p>`;
    paginatePreview(document);
    const sheets = [...document.querySelectorAll('.mimik-sheet-body')];
    expect(sheets.map((sheet) => [...sheet.children].map((node) => node.tagName).join(' '))).toEqual(pages);
  });

  it('scrolls to a section itself, since the frame would otherwise load the page around it', () => {
    document.body.innerHTML = '<nav><a href="#section-1">Sales</a></nav><section id="section-1">Sales</section>';
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    paginatePreview(document);

    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    document.querySelector('a')!.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(scroll.mock.contexts[0]).toBe(document.getElementById('section-1'));
  });
});
