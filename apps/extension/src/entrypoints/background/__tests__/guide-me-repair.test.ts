import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ElementMeta, Step } from '@/core/guides/types';
import type { ScreenshotEdits } from '@/core/screenshot/types';

const mocks = vi.hoisted(() => ({
  active: vi.fn(),
  finishRepair: vi.fn(),
  setRepair: vi.fn(),
  createSnapshot: vi.fn(),
  getStep: vi.fn(),
  shots: vi.fn(),
  repairStep: vi.fn(),
  photographElement: vi.fn(),
}));

vi.mock('@/core/guideme/session', () => ({
  getActiveStep: mocks.active,
  finishRepair: mocks.finishRepair,
  setRepair: mocks.setRepair,
}));
vi.mock('@/core/guides/service', () => ({
  createSnapshot: mocks.createSnapshot,
  getStep: mocks.getStep,
  getScreenshotsForSteps: mocks.shots,
  repairStep: mocks.repairStep,
}));
vi.mock('../photograph-element', () => ({ photographElement: mocks.photographElement }));

import { handleRepairStep } from '../guide-me-repair';

const step = { id: 's1', guideId: 'g1', url: 'https://old.test/', screenshotId: 'old' } as Step;
const elementMeta = { cssSelector: '#new' } as unknown as ElementMeta;
const repair = () => handleRepairStep({ stepId: 's1', elementMeta }, { id: 7, url: 'https://new.test/' });
const oldEdits = (edits: ScreenshotEdits) => mocks.shots.mockResolvedValue(new Map([['s1', { id: 'old', edits }]]));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.active.mockResolvedValue(step);
  mocks.getStep.mockResolvedValue(step);
  mocks.repairStep.mockResolvedValue(step);
  mocks.photographElement.mockResolvedValue({ screenshot: { id: 'new', edits: { target: null } }, src: '' });
  oldEdits({});
});

describe('handleRepairStep', () => {
  it('keeps a version from before the repair, then saves the new screenshot with the old alt text', async () => {
    oldEdits({ alt: 'The save button' });

    expect(await repair()).toBe(true);

    expect(mocks.repairStep).toHaveBeenCalledWith(
      's1',
      { elementMeta, url: 'https://new.test/' },
      { id: 'new', edits: { target: null, alt: 'The save button' } },
    );
    expect(mocks.createSnapshot.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.repairStep.mock.invocationCallOrder[0]!,
    );
    expect(mocks.finishRepair).toHaveBeenCalledWith(step, 'retaken');
  });

  it.each<[string, ScreenshotEdits]>([
    ['redacted', { annotations: [{ id: 'a', type: 'redact', x: 0, y: 0, w: 1, h: 1, style: 'solid' }] }],
    ['cropped', { viewport: { x: 0, y: 0, width: 5, height: 5 } }],
  ])('never replaces a %s screenshot', async (_, edits) => {
    oldEdits(edits);

    await repair();

    expect(mocks.photographElement).not.toHaveBeenCalled();
    expect(mocks.repairStep).toHaveBeenCalledWith('s1', expect.anything(), undefined);
    expect(mocks.finishRepair).toHaveBeenCalledWith(step, 'kept');
  });

  it('still repairs the element when the screenshot fails', async () => {
    mocks.photographElement.mockRejectedValue(new Error('no tab'));
    expect(await repair()).toBe(true);
    expect(mocks.finishRepair).toHaveBeenCalledWith(step, 'kept');
  });

  it('ignores a pick for a step the walkthrough has left', async () => {
    mocks.active.mockResolvedValue({ ...step, id: 's2' });
    expect(await repair()).toBe(false);
    expect(mocks.repairStep).not.toHaveBeenCalled();
  });

  it('says so when the step was deleted meanwhile', async () => {
    mocks.repairStep.mockResolvedValue(null);
    expect(await repair()).toBe(false);
    expect(mocks.setRepair).toHaveBeenCalledWith('failed');
    expect(mocks.finishRepair).not.toHaveBeenCalled();
  });
});
