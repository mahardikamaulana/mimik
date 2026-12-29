// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const update = vi.fn();
vi.mock('@mimik/core/guides/service', () => ({ updateGuideGlossary: (...args: unknown[]) => update(...args) }));

import type { GlossaryEntry } from '@mimik/core/guides/types';
import { useState } from 'react';
import { GuideGlossary } from '../GuideGlossary';

function Page({ start }: { start: GlossaryEntry[] }) {
  const [entries, setEntries] = useState(start);
  const reload = async () => setEntries(update.mock.lastCall![1]);
  return <GuideGlossary guideId="g" entries={entries} readOnly={false} onChanged={reload} />;
}

const BOM = { term: 'BoM', meaning: 'Bill of Materials' };
const fields = (name: string) => screen.getAllByRole('textbox', { name }) as HTMLInputElement[];

describe('GuideGlossary', () => {
  beforeEach(() => update.mockReset());

  it('keeps a half-written term on screen, saves it once it has a meaning, and still shows it', async () => {
    render(<Page start={[BOM]} />);
    fireEvent.click(screen.getByRole('button', { name: 'guide.glossaryAdd' }));
    fireEvent.change(fields('guide.glossaryTerm')[1]!, { target: { value: 'UoM' } });
    fireEvent.blur(fields('guide.glossaryTerm')[1]!);
    expect(update).not.toHaveBeenCalled();
    expect(fields('guide.glossaryTerm')[1]!.value).toBe('UoM');

    fireEvent.change(fields('guide.glossaryMeaning')[1]!, { target: { value: 'Unit of Measure' } });
    fireEvent.blur(fields('guide.glossaryMeaning')[1]!);
    await waitFor(() => expect(update).toHaveBeenCalledWith('g', [BOM, { term: 'UoM', meaning: 'Unit of Measure' }]));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fields('guide.glossaryTerm').map(({ value }) => value)).toEqual(['BoM', 'UoM']);
  });

  it('takes over a glossary written elsewhere, keeping only the unfinished row', () => {
    const props = { guideId: 'g', readOnly: false, onChanged: vi.fn() };
    const { rerender } = render(<GuideGlossary {...props} entries={[BOM]} />);
    fireEvent.click(screen.getByRole('button', { name: 'guide.glossaryAdd' }));
    fireEvent.change(fields('guide.glossaryTerm')[1]!, { target: { value: 'Mine' } });

    rerender(<GuideGlossary {...props} entries={[{ term: 'HPP', meaning: 'Cost of goods' }]} />);
    fireEvent.blur(fields('guide.glossaryTerm')[1]!);
    expect(update).not.toHaveBeenCalled();
    expect(fields('guide.glossaryTerm').map(({ value }) => value)).toEqual(['HPP', 'Mine']);
  });

  it('keeps what is typed while an earlier change is still being saved', async () => {
    render(<Page start={[BOM]} />);
    fireEvent.change(fields('guide.glossaryTerm')[0]!, { target: { value: 'BOM' } });
    fireEvent.blur(fields('guide.glossaryTerm')[0]!);
    fireEvent.change(fields('guide.glossaryMeaning')[0]!, { target: { value: 'Parts list' } });
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fields('guide.glossaryMeaning')[0]!.value).toBe('Parts list');
  });

  it('removes a term', () => {
    render(<Page start={[BOM]} />);
    fireEvent.click(screen.getByRole('button', { name: 'guide.glossaryRemove' }));
    expect(update).toHaveBeenCalledWith('g', []);
  });

  it('shows nothing to a reader when there are no terms', () => {
    const { container } = render(<GuideGlossary guideId="g" entries={[]} readOnly onChanged={vi.fn()} />);
    expect(container.innerHTML).toBe('');
  });
});
