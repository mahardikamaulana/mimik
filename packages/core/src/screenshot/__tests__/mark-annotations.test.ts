import { describe, expect, it } from 'vitest';
import { annotationBounds } from '../geometry';
import { markAnnotations, type ScreenMark } from '../mark-annotations';

const image = { width: 2560, height: 1560 };
const pageWidth = 1280;
const mark = (x: number, y: number, label?: string): ScreenMark => ({ rect: { x, y, width: 80, height: 20 }, label });
const labelOf = (marks: ScreenMark[], index = 0) =>
  markAnnotations(marks, image, pageWidth).filter((a) => a.type === 'box' && a.fill)[index]!;

describe('markAnnotations', () => {
  it('draws the box around the element in image pixels', () => {
    const [box, ...rest] = markAnnotations([mark(100, 50)], image, pageWidth);
    expect(rest).toEqual([]);
    expect(annotationBounds(box!)).toEqual({ x: 188, y: 88, width: 184, height: 64 });
  });

  it('puts the label below, and above when a video caption would cover it', () => {
    expect(annotationBounds(labelOf([mark(600, 200, 'Ditagih 60')])).y).toBeGreaterThan(440);
    const low = annotationBounds(labelOf([mark(600, 690, 'Ditagih 60')]));
    expect(low.y + low.height).toBeLessThan(1380);
  });

  it('keeps labels inside the image and off other marks', () => {
    const marks = [mark(1190, 300, 'Label yang cukup panjang untuk dua baris teks'), mark(1190, 345, 'Kedua')];
    const labels = [0, 1].map((index) => annotationBounds(labelOf(marks, index)));
    for (const { x, y, width, height } of labels) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x + width).toBeLessThanOrEqual(image.width);
      expect(y + height).toBeLessThanOrEqual(image.height);
    }
    const [first, second] = labels as [(typeof labels)[0], (typeof labels)[0]];
    expect(first.y + first.height <= second.y || second.y + second.height <= first.y).toBe(true);
    expect(first.y + first.height).toBeLessThanOrEqual(300 * 2);
  });
});
