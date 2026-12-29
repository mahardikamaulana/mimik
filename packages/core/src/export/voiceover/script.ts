import { expectedResultLine } from '@/core/guides/expected-result-line';
import type { Guide, Step } from '@/core/guides/types';

export const COVER_SEGMENT = -1;

export const MAX_SEGMENT_CHARS = 1500;

const LIST_MARK = /^[•\-*–]\s+/;
const ENDS_SENTENCE = /[.!?:;,…。！？：]$/;

export interface VoiceoverSegment {
  index: number;
  text: string;
}

function spokenLines(value: string): string {
  const listed = value.split('\n').some((line) => LIST_MARK.test(line.trim()));
  if (!listed) return value.replace(/\s+/g, ' ').trim();
  return value
    .split('\n')
    .map((line) => line.trim().replace(LIST_MARK, '').replace(/\s+/g, ' '))
    .filter(Boolean)
    .map((line) => (ENDS_SENTENCE.test(line) ? line : `${line}.`))
    .join(' ');
}

export function narrationText(value: string | undefined): string {
  const text = spokenLines(value ?? '');
  if (text.length <= MAX_SEGMENT_CHARS) return text;
  const cut = text.slice(0, MAX_SEGMENT_CHARS);
  const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf(', '), cut.lastIndexOf(' '));
  return (stop > MAX_SEGMENT_CHARS / 2 ? cut.slice(0, stop) : cut).trim();
}

export function stepNarration(step: Step): string {
  const action = narrationText(step.description);
  const expected = expectedResultLine(step);
  if (!expected) return action;
  return narrationText([action && !ENDS_SENTENCE.test(action) ? `${action}.` : action, expected].join(' '));
}

export function voiceoverScript(guide: Guide, frames: Step[], cover: boolean): VoiceoverSegment[] {
  const segments: VoiceoverSegment[] = [];

  if (cover) {
    const title = narrationText(guide.title);
    if (title) segments.push({ index: COVER_SEGMENT, text: title });
  }

  frames.forEach((step, index) => {
    const text = stepNarration(step);
    if (text) segments.push({ index, text });
  });

  return segments;
}
