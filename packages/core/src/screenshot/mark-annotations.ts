import type { ScreenshotBounds } from '@/core/guides/types';
import { clamp } from './geometry';
import type { Annotation } from './types';

const MARK_COLOR = '#EF4444';
const LABEL_COLOR = '#FFFFFF';
const BOX_GAP = 6;
const LABEL_GAP = 8;
const LABEL_SIZE = 16;
const LABEL_LINE_HEIGHT = 1.35;
const LABEL_PAD_X = 12;
const LABEL_PAD_Y = 8;
const LABEL_LINE_CHARS = 38;
const CHAR_WIDTH = 0.6;
const BASELINE = 0.8;
const CAPTION = { left: 0.22, right: 0.78, top: 0.85 };

export interface ScreenMark {
  rect: ScreenshotBounds;
  label?: string;
}

function wrap(text: string): string[] {
  const lines: string[] = [];
  for (const word of text.trim().split(/\s+/)) {
    const last = lines.at(-1);
    if (last !== undefined && last.length + word.length < LABEL_LINE_CHARS) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

const overlaps = (a: ScreenshotBounds, b: ScreenshotBounds) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

export function markAnnotations(
  marks: ScreenMark[],
  image: { width: number; height: number },
  pageWidth: number,
): Annotation[] {
  const scale = image.width / pageWidth;
  const gap = BOX_GAP * scale;
  const boxes = marks.map(({ rect }) => {
    const x = clamp(rect.x * scale - gap, 0, image.width);
    const y = clamp(rect.y * scale - gap, 0, image.height);
    return {
      x,
      y,
      width: clamp((rect.x + rect.width) * scale + gap, 0, image.width) - x,
      height: clamp((rect.y + rect.height) * scale + gap, 0, image.height) - y,
    };
  });
  const caption = {
    x: image.width * CAPTION.left,
    y: image.height * CAPTION.top,
    width: image.width * (CAPTION.right - CAPTION.left),
    height: image.height * (1 - CAPTION.top),
  };
  const taken = [...boxes, caption];

  return marks.flatMap(({ label }, index) => {
    const box = boxes[index]!;
    const outline: Annotation = {
      id: crypto.randomUUID(),
      type: 'box',
      x: box.x,
      y: box.y,
      w: box.width,
      h: box.height,
      color: MARK_COLOR,
      lineWidth: scale > 1.5 ? 'ml' : 'ms',
      radius: Math.min(8 * scale, box.width / 2, box.height / 2),
    };
    if (!label?.trim()) return [outline];

    const lines = wrap(label);
    const size = LABEL_SIZE * scale;
    const width = Math.max(...lines.map((line) => line.length)) * size * CHAR_WIDTH + 2 * LABEL_PAD_X * scale;
    const height = lines.length * size * LABEL_LINE_HEIGHT + 2 * LABEL_PAD_Y * scale;
    const at = (x: number, y: number) => ({
      x: clamp(x, 0, Math.max(0, image.width - width)),
      y: clamp(y, 0, Math.max(0, image.height - height)),
      width,
      height,
    });
    const space = LABEL_GAP * scale;
    const spots = [
      at(box.x, box.y + box.height + space),
      at(box.x, box.y - height - space),
      at(box.x + box.width + space, box.y),
      at(box.x - width - space, box.y),
    ];
    const spot = spots.find((candidate) => !taken.some((other) => overlaps(candidate, other))) ?? spots[1]!;
    taken.push(spot);
    return [
      outline,
      {
        id: crypto.randomUUID(),
        type: 'box',
        x: spot.x,
        y: spot.y,
        w: width,
        h: height,
        color: MARK_COLOR,
        fill: MARK_COLOR,
        lineWidth: 'none',
        radius: 8 * scale,
      },
      {
        id: crypto.randomUUID(),
        type: 'text',
        x: spot.x + LABEL_PAD_X * scale,
        y: spot.y + LABEL_PAD_Y * scale + size * (BASELINE + (LABEL_LINE_HEIGHT - 1) / 2),
        text: lines.join('\n'),
        color: LABEL_COLOR,
        size,
        w: width - 2 * LABEL_PAD_X * scale,
        h: lines.length * size * LABEL_LINE_HEIGHT,
        bold: true,
        lineHeight: LABEL_LINE_HEIGHT,
      },
    ];
  });
}
