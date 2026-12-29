// @vitest-environment jsdom

import type { Step } from '@mimik/core/guides/types';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const update = vi.fn();
vi.mock('@mimik/core/guides/service', () => ({
  updateStepExpectedResult: (...args: unknown[]) => update(...args),
}));

import { ExpectedResultField } from '../ExpectedResultField';

const step = (expectedResult?: string): Step => ({
  id: 's1',
  guideId: 'g1',
  index: 0,
  description: 'Click Save',
  action: 'click',
  url: 'https://a.test',
  timestamp: 1,
  expectedResult,
});

const field = () => screen.getByRole('textbox', { name: 'guide.expectedResult' }) as HTMLTextAreaElement;

describe('ExpectedResultField', () => {
  beforeEach(() => update.mockReset());

  it('saves on leaving the field and tells the page to reload', async () => {
    const onChanged = vi.fn();
    render(<ExpectedResultField step={step()} onChanged={onChanged} />);
    fireEvent.change(field(), { target: { value: 'The form closes' } });
    fireEvent.blur(field());
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(update).toHaveBeenCalledWith('s1', 'The form closes');
  });

  it('keeps what is being typed when an automatic result arrives', () => {
    const { rerender } = render(<ExpectedResultField step={step()} />);
    fireEvent.change(field(), { target: { value: 'My own' } });
    rerender(<ExpectedResultField step={step('Automatic')} />);
    expect(field().value).toBe('My own');
  });

  it('does not erase an automatic result that arrives while the empty field has focus', () => {
    const { rerender } = render(<ExpectedResultField step={step()} />);
    fireEvent.focus(field());
    rerender(<ExpectedResultField step={step('Automatic')} />);
    fireEvent.blur(field());
    expect(field().value).toBe('Automatic');
    expect(update).not.toHaveBeenCalled();
  });

  it('shows nothing on a read-only step without one', () => {
    const { container } = render(<ExpectedResultField step={step()} readOnly />);
    expect(container.innerHTML).toBe('');
  });
});
