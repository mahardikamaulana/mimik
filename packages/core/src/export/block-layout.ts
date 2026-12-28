import type { BlockType } from '@/core/guides/types';

export interface BlockLine {
  text: string;
  indent: number;
}

export interface BlockLayout {
  pages: BlockLine[][];
  fontSize: number;
  lineHeight: number;
  weight: number;
  centered: boolean;
}

export type MeasureText = (text: string, fontSize: number, weight: number) => number;

const LIST_MARK = /^(?:[•\-*–]|\d+[.)])\s+/;
const LINE_RATIO = 1.38;
const SHORT_LINES = 4;
const HEADING_SIZES = [58, 48, 40, 34];
const CALLOUT_SIZES = [36, 32, 28, 26];
const SHORT_WIDTH = 920;
const LONG_WIDTH = 1080;
const MAX_HEIGHT = 600;
const MAX_CARRIED_LINES = 3;

function splitLongWord(word: string, width: number, measure: (text: string) => number): string[] {
  if (measure(word) <= width) return [word];
  const parts: string[] = [];
  let part = '';
  for (const char of word) {
    if (part && measure(part + char) > width) {
      parts.push(part);
      part = char;
    } else {
      part += char;
    }
  }
  return part ? [...parts, part] : parts;
}

function wrapParagraph(paragraph: string, width: number, measure: (text: string) => number): BlockLine[] {
  const mark = LIST_MARK.exec(paragraph)?.[0] ?? '';
  const indent = mark ? measure(mark.trimEnd().concat(' ')) : 0;
  const lines: BlockLine[] = [];
  let current = '';
  for (const word of paragraph.split(/\s+/).flatMap((part) => splitLongWord(part, width - indent, measure))) {
    const candidate = current ? `${current} ${word}` : word;
    const room = width - (lines.length > 0 ? indent : 0);
    if (current && measure(candidate) > room) {
      lines.push({ text: current, indent: lines.length > 0 ? indent : 0 });
      current = word;
    } else {
      current = candidate;
    }
  }
  lines.push({ text: current, indent: lines.length > 0 ? indent : 0 });
  return lines;
}

function paginate(paragraphs: BlockLine[][], perPage: number): BlockLine[][] {
  const pages: BlockLine[][] = [];
  let page: BlockLine[] = [];
  for (const paragraph of paragraphs) {
    if (page.length > 0 && page.length + paragraph.length > perPage) {
      const gap = page.findLastIndex((line) => !line.text);
      const cut = gap > 0 && gap >= page.length - MAX_CARRIED_LINES ? gap : page.length;
      pages.push(page.slice(0, cut));
      page = page.slice(cut + 1);
    }
    for (const line of paragraph) {
      if (page.length === perPage) {
        pages.push(page);
        page = [];
      }
      if (line.text || page.length > 0) page.push(line);
    }
  }
  if (page.some((line) => line.text)) pages.push(page);
  return pages.map((lines) => {
    const end = lines.findLastIndex((line) => line.text) + 1;
    return lines.slice(0, end);
  });
}

function paginateEvenly(paragraphs: BlockLine[][], perPage: number): BlockLine[][] {
  const fewest = paginate(paragraphs, perPage);
  for (let lines = Math.ceil(paragraphs.flat().length / fewest.length); lines < perPage; lines++) {
    const pages = paginate(paragraphs, lines);
    if (pages.length <= fewest.length) return pages;
  }
  return fewest;
}

export function layoutBlock(description: string, blockType: BlockType, measure: MeasureText): BlockLayout | null {
  const text = description.trim();
  if (!text) return null;
  const heading = blockType === 'heading';
  const paragraphs = text.split('\n').map((line) => line.trim());
  const sizes = heading ? HEADING_SIZES : CALLOUT_SIZES;

  const wrapped = (fontSize: number, weight: number, width: number) =>
    paragraphs.map((paragraph) => wrapParagraph(paragraph, width, (value) => measure(value, fontSize, weight)));

  const short = wrapped(sizes[0]!, 700, SHORT_WIDTH);
  if (paragraphs.length === 1 && short.flat().length <= SHORT_LINES) {
    const lineHeight = Math.round(sizes[0]! * LINE_RATIO);
    return { pages: [short.flat()], fontSize: sizes[0]!, lineHeight, weight: 700, centered: true };
  }

  const weight = heading ? 700 : 500;
  let fitted = { fontSize: sizes[0]!, lineHeight: 0, lines: short };
  for (const fontSize of sizes) {
    const lineHeight = Math.round(fontSize * LINE_RATIO);
    fitted = { fontSize, lineHeight, lines: wrapped(fontSize, weight, LONG_WIDTH) };
    if (fitted.lines.flat().length * lineHeight <= MAX_HEIGHT) break;
  }
  const { fontSize, lineHeight, lines } = fitted;
  return {
    pages: paginateEvenly(lines, Math.floor(MAX_HEIGHT / lineHeight)),
    fontSize,
    lineHeight,
    weight,
    centered: heading,
  };
}

export function pageAt(pages: BlockLine[][], elapsed: number): number {
  const sizes = pages.map((lines) => lines.reduce((sum, line) => sum + line.text.length, 0));
  const total = sizes.reduce((sum, size) => sum + size, 0);
  let read = 0;
  for (let page = 0; page < pages.length - 1; page++) {
    read += sizes[page]!;
    if (elapsed * total < read) return page;
  }
  return Math.max(0, pages.length - 1);
}
