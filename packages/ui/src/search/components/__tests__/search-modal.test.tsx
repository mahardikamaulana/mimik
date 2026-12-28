// @vitest-environment jsdom

import type { Guide, Step } from '@mimik/core/guides/types';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFullviewStore } from '../../../stores/fullview';
import { SearchModal } from '../SearchModal';

const { guides, steps, stepsRead } = vi.hoisted(() => ({
  guides: [{ id: 'g1', title: 'Onboard', stepIds: ['s1', 's2'], updatedAt: 1 }] as unknown as Guide[],
  steps: [
    { id: 's1', guideId: 'g1', description: 'Open the app', url: '' },
    { id: 's2', guideId: 'g1', description: 'Approve payroll', url: '' },
  ] as unknown as Step[],
  stepsRead: vi.fn(),
}));

vi.mock('@mimik/core/guides/service', () => ({
  getGuides: async () => guides,
  getStepsByGuide: async () => {
    stepsRead();
    return new Map([['g1', steps]]);
  },
  getStepsForGuide: async () => steps,
  getFirstScreenshot: async () => undefined,
}));

async function search(text: string) {
  render(<SearchModal />);
  fireEvent.change(await screen.findByRole('textbox'), { target: { value: text } });
}

beforeEach(() => {
  window.history.replaceState(null, '', '/#library');
  useFullviewStore.setState({ searchOpen: true, scrollToStepId: null });
});

afterEach(() => {
  cleanup();
  stepsRead.mockClear();
});

describe('SearchModal', () => {
  it('opens a guide at the step that matched', async () => {
    await search('payroll');
    fireEvent.click(await screen.findByRole('button', { name: /Approve payroll/ }));
    expect(window.location.hash).toBe('#guide/g1?step=s2');
    expect(useFullviewStore.getState().searchOpen).toBe(false);
  });

  it('scrolls instead of navigating when that guide is already open', async () => {
    window.history.replaceState(null, '', '/#guide/g1');
    await search('payroll');
    fireEvent.click(await screen.findByRole('button', { name: /Approve payroll/ }));
    expect(window.location.hash).toBe('#guide/g1');
    expect(useFullviewStore.getState().scrollToStepId).toBe('s2');
  });

  it('opens a title match at the top', async () => {
    await search('onboard');
    fireEvent.click(await screen.findByRole('button', { name: /Onboard/ }));
    expect(window.location.hash).toBe('#guide/g1');
  });

  it('reads the steps only once something is typed', async () => {
    render(<SearchModal />);
    await screen.findByRole('button', { name: /Onboard/ });
    expect(stepsRead).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'pay' } });
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'payroll' } });
    await waitFor(() => expect(stepsRead).toHaveBeenCalledTimes(1));
  });
});
