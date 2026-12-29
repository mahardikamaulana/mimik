import { extractDomain } from '@mimik/core/guides/domain';
import type { Guide, Step } from '@mimik/core/guides/types';
import type { GuideMatch } from '../types';

const LEAD_CHARS = 30;

function excerpt(text: string, matchAt: number): string {
  if (matchAt <= LEAD_CHARS) return text;
  const earliest = matchAt - LEAD_CHARS;
  const space = text.indexOf(' ', earliest);
  return `…${text.slice(space >= 0 && space < matchAt ? space + 1 : earliest)}`;
}

export function matchGuides(
  guides: Guide[],
  stepsByGuide: Map<string, Step[]> | null,
  query: string,
  limit: number,
): GuideMatch[] {
  const needle = query.toLowerCase();
  const byTitle: GuideMatch[] = [];
  const byText: GuideMatch[] = [];
  const byPlace: GuideMatch[] = [];

  for (const guide of guides) {
    if (guide.title.toLowerCase().includes(needle)) {
      byTitle.push({ guide });
      if (byTitle.length === limit) return byTitle;
      continue;
    }

    let place: GuideMatch['step'];
    let text: GuideMatch['step'];
    for (const step of stepsByGuide?.get(guide.id) ?? []) {
      const found = [step.description, step.expectedResult].find((part) => part?.toLowerCase().includes(needle));
      if (found) {
        text = { id: step.id, text: excerpt(found, found.toLowerCase().indexOf(needle)) };
        break;
      }
      if (place) continue;
      const name = [step.url && extractDomain(step.url), step.app?.name].find((n) => n?.toLowerCase().includes(needle));
      if (name) place = { id: step.id, text: name };
    }
    if (text) byText.push({ guide, step: text });
    else if (place) byPlace.push({ guide, step: place });
  }

  return [...byTitle, ...byText, ...byPlace].slice(0, limit);
}
