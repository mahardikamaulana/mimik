import type { ScreenshotBounds } from '@/core/guides/types';
import type { McpInput } from '@/core/mcp/tools';
import type { ScreenMark } from '@/core/screenshot/mark-annotations';
import { runInTab } from '@/lib/browser-api/run-in-tab';

type Mark = NonNullable<McpInput<'capture_screen'>['marks']>[number];
type Found = { rect: ScreenshotBounds } | { problem: string };

function findOnPage(marks: Mark[]): { pageWidth: number; found: Found[] } {
  const tidy = (value: string | null | undefined) => (value ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  const fieldText = (el: Element) => {
    if (el instanceof HTMLSelectElement) return el.selectedOptions[0]?.textContent;
    if (el instanceof HTMLInputElement) return el.type === 'password' ? '' : el.value;
    return el instanceof HTMLTextAreaElement ? el.value : null;
  };
  const holdsWhole = (value: string, wanted: string) => {
    for (let at = value.indexOf(wanted); at >= 0; at = value.indexOf(wanted, at + 1)) {
      const joinedBefore = /[\p{L}\p{N}]$|\d[.,]$|(^|\s)[-−]$/u.test(value.slice(0, at));
      const joinedAfter = /^[\p{L}\p{N}]|^[.,]\d/u.test(value.slice(at + wanted.length));
      if (!joinedBefore && !joinedAfter) return true;
    }
    return false;
  };
  const skipped = (el: Element) => el.matches('script, style, noscript, template, [data-mimik-ignore]');
  const words = (el: Element): string =>
    fieldText(el) ??
    [...el.childNodes].map((node) => (node instanceof Element ? words(node) : (node.nodeValue ?? ''))).join(' ');
  const textOf = (el: Element) => tidy(words(el));
  const holding = (el: Element, wanted: string): Element[] => {
    if (skipped(el)) return [];
    const inside = el instanceof HTMLSelectElement ? [] : [...el.children].flatMap((child) => holding(child, wanted));
    return inside.length > 0 ? inside : holdsWhole(textOf(el), wanted) ? [el] : [];
  };
  const onScreen = (el: Element) => {
    const { left, top, width, height } = el.getBoundingClientRect();
    if (width <= 0 || height <= 0) return false;
    const x = left + width / 2;
    const y = top + height / 2;
    const hit = document.elementFromPoint(x, y);
    return hit !== null && (el.contains(hit) || hit.contains(el));
  };
  const stepsTo = (el: Element, wanted: string) => {
    let steps = 0;
    for (let up: Element | null = el; up; up = up.parentElement, steps++) {
      if (up !== el && holding(up, wanted).some((other) => other !== el)) return steps;
    }
    return Number.POSITIVE_INFINITY;
  };

  const found = marks.map(({ text, selector, near }): Found => {
    const name = text ? `"${text}"` : `"${selector}"`;
    let matches: Element[];
    try {
      const scope = selector ? [...document.querySelectorAll(selector)] : [document.body];
      const wanted = tidy(text);
      matches = wanted ? scope.flatMap((el) => holding(el, wanted)) : scope;
      const exact = matches.filter((el) => textOf(el) === wanted);
      if (wanted && exact.length > 0) matches = exact;
    } catch {
      return { problem: `${name} is not a valid selector.` };
    }
    if (matches.length === 0) return { problem: `${name} is not on this page.` };
    let visible = [...new Set(matches)].filter(onScreen);
    if (visible.length === 0) return { problem: `${name} is not visible. Scroll to it or close what covers it.` };
    if (near) {
      const ranked = visible.map((el) => ({ el, steps: stepsTo(el, tidy(near)) }));
      const closest = Math.min(...ranked.map(({ steps }) => steps));
      if (closest === Number.POSITIVE_INFINITY) return { problem: `"${near}" is not on this page.` };
      visible = ranked.filter(({ steps }) => steps === closest).map(({ el }) => el);
    }
    if (visible.length > 1) {
      return { problem: `${name} is on the screen ${visible.length} times. Say which with near or selector.` };
    }
    const { x, y, width, height } = visible[0]!.getBoundingClientRect();
    return { rect: { x, y, width, height } };
  });
  return { pageWidth: window.innerWidth, found };
}

export async function locateMarks(tabId: number, marks: Mark[]): Promise<{ pageWidth: number; marks: ScreenMark[] }> {
  const page = await runInTab(tabId, findOnPage, [marks]);
  if (!page) throw new Error('Mimik could not look at this page.');
  const problems = page.found.flatMap((mark) => ('problem' in mark ? [mark.problem] : []));
  if (problems.length > 0) throw new Error(`Nothing was captured. ${problems.join(' ')}`);
  return {
    pageWidth: page.pageWidth,
    marks: page.found.flatMap((mark, index) =>
      'rect' in mark ? [{ rect: mark.rect, label: marks[index]?.label }] : [],
    ),
  };
}
