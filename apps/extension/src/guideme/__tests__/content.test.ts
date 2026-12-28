// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { findElement } from '@/core/guideme/finder';
import { BLOCKED_KEY, MANUAL_KEY, REPAIR_KEY, SESSION_KEY, STEP_KEY } from '@/core/guideme/session';
import type { ElementMeta, Step } from '@/core/guides/types';
import { sendMessage } from '@/lib/messaging';
import { GuideMeController } from '../content';

const { showSpy } = vi.hoisted(() => ({ showSpy: vi.fn() }));

vi.mock('@/lib/messaging', () => ({ sendMessage: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/core/guideme/finder', () => ({ findElement: vi.fn() }));
vi.mock('../guide-me-overlay', () => ({
  GuideMeOverlay: class {
    show = showSpy;
    destroy() {}
  },
}));

const meta: ElementMeta = {
  textContent: null,
  ariaLabel: null,
  placeholder: 'Full name',
  altText: null,
  name: null,
  role: null,
  rect: { x: 0, y: 0, width: 100, height: 20 },
  devicePixelRatio: 1,
};

function inputStep(overrides: Partial<Step> = {}): Step {
  return {
    id: 'step-1',
    guideId: 'guide-1',
    index: 0,
    description: 'Type your name',
    action: 'input',
    url: 'https://example.com/form',
    timestamp: 0,
    elementMeta: meta,
    ...overrides,
  };
}

const advanced = () => vi.mocked(sendMessage).mock.calls.some(([name]) => name === 'guideMeStepCompleted');

async function startOn(step: Step, target: HTMLElement) {
  vi.mocked(findElement).mockReturnValue({ element: target } as ReturnType<typeof findElement>);
  await fakeBrowser.storage.local.set({
    [SESSION_KEY]: { guideId: 'guide-1', activeStepIndex: 0, totalSteps: 2, active: true },
    [STEP_KEY]: step,
    [MANUAL_KEY]: false,
  });
  const controller = new GuideMeController();
  await vi.waitFor(() => expect(showSpy).toHaveBeenCalled());
  return controller;
}

describe('GuideMeController repair', () => {
  let controller: GuideMeController;
  let pageClicks: Mock<() => void>;
  let button: HTMLButtonElement;

  const click = (el: Element) =>
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true }));
  const repairs = () => vi.mocked(sendMessage).mock.calls.filter(([name]) => name === 'guideMeRepairStep');
  const repairState = async () => (await fakeBrowser.storage.local.get(REPAIR_KEY))[REPAIR_KEY];

  async function pickOn(step: Step) {
    vi.mocked(findElement).mockReturnValue({ element: null } as ReturnType<typeof findElement>);
    await fakeBrowser.storage.local.set({
      [SESSION_KEY]: { guideId: 'guide-1', activeStepIndex: 0, totalSteps: 2, active: true },
      [STEP_KEY]: step,
      [REPAIR_KEY]: 'picking',
    });
    controller = new GuideMeController();
    await vi.waitFor(() => expect(findElement).toHaveBeenCalled());
    controller.startPicking();
  }

  beforeEach(async () => {
    vi.clearAllMocks();
    await fakeBrowser.storage.local.clear();
    document.body.innerHTML = '';
    button = document.createElement('button');
    pageClicks = vi.fn<() => void>();
    button.addEventListener('click', pageClicks);
    document.body.append(button);
  });

  afterEach(() => controller.dispose());

  it('sends the picked element without letting the click reach the page', async () => {
    await pickOn(inputStep({ action: 'click' }));
    vi.mocked(findElement).mockReturnValue({ element: button } as unknown as ReturnType<typeof findElement>);

    click(button);

    await vi.waitFor(() => expect(repairs()).toHaveLength(1));
    expect(repairs()[0]![1]).toMatchObject({ stepId: 'step-1', elementMeta: { tag: 'button' } });
    expect(pageClicks).not.toHaveBeenCalled();
  });

  it('refuses an element it could not find again', async () => {
    await pickOn(inputStep({ action: 'click' }));

    click(button);

    await vi.waitFor(async () => expect(await repairState()).toBe('failed'));
    expect(repairs()).toHaveLength(0);
  });

  it('only accepts a field on a typing step', async () => {
    const field = document.createElement('input');
    document.body.append(field);
    await pickOn(inputStep());
    vi.mocked(findElement).mockReturnValue({ element: field } as unknown as ReturnType<typeof findElement>);

    click(button);
    expect(pageClicks).not.toHaveBeenCalled();
    click(field);

    await vi.waitFor(() => expect(repairs()).toHaveLength(1));
    expect(repairs()[0]![1]).toMatchObject({ elementMeta: { tag: 'input' } });
  });

  it('gives the page back on Escape', async () => {
    await pickOn(inputStep({ action: 'click' }));

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

    await vi.waitFor(async () => expect(await repairState()).not.toBe('picking'));
    await vi.waitFor(() => {
      click(button);
      expect(pageClicks).toHaveBeenCalled();
    });
    expect(repairs()).toHaveLength(0);
  });

  it('gives the page back when the walkthrough ends mid-pick', async () => {
    await pickOn(inputStep({ action: 'click' }));

    await fakeBrowser.storage.local.set({ [SESSION_KEY]: null, [STEP_KEY]: null });

    await vi.waitFor(() => {
      click(button);
      expect(pageClicks).toHaveBeenCalled();
    });
    expect(repairs()).toHaveLength(0);
  });

  it('never reports a step as missing from a background tab', async () => {
    vi.useFakeTimers();
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    try {
      vi.mocked(findElement).mockReturnValue({ element: null } as ReturnType<typeof findElement>);
      await fakeBrowser.storage.local.set({
        [SESSION_KEY]: { guideId: 'guide-1', activeStepIndex: 0, totalSteps: 2, active: true },
        [STEP_KEY]: inputStep(),
      });
      controller = new GuideMeController();
      const blocked = async () => (await fakeBrowser.storage.local.get(BLOCKED_KEY))[BLOCKED_KEY];

      await vi.advanceTimersByTimeAsync(10_000);
      expect(await blocked()).toBeUndefined();

      hidden.mockReturnValue(false);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await blocked()).toBe(0);
    } finally {
      hidden.mockRestore();
      vi.useRealTimers();
    }
  });
});

describe('GuideMeController typing steps', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await fakeBrowser.storage.local.clear();
    document.body.innerHTML = '';
  });

  it('leaves the field alone on a step that recorded typed text', async () => {
    const field = document.createElement('input');
    field.value = 'already here';
    document.body.append(field);

    await startOn(inputStep({ inputValue: 'Ada Lovelace' }), field);
    await new Promise((resolve) => setTimeout(resolve, 700));

    expect(field.value).toBe('already here');
    expect(advanced()).toBe(false);
  });

  it('advances once the user types and leaves the field', async () => {
    const field = document.createElement('input');
    document.body.append(field);

    await startOn(inputStep({ inputValue: 'Ada Lovelace' }), field);

    field.value = 'Ada Lovelace';
    field.dispatchEvent(new Event('change', { bubbles: true }));

    expect(sendMessage).toHaveBeenCalledWith('guideMeStepCompleted', { stepIndex: 0 });
  });

  it('still advances on change when the step recorded no text', async () => {
    const field = document.createElement('input');
    document.body.append(field);

    await startOn(inputStep(), field);

    field.dispatchEvent(new Event('change', { bubbles: true }));

    expect(sendMessage).toHaveBeenCalledWith('guideMeStepCompleted', { stepIndex: 0 });
  });

  it('tells the user what to type', async () => {
    const field = document.createElement('input');
    document.body.append(field);

    await startOn(inputStep({ inputValue: 'Ada Lovelace' }), field);

    expect(showSpy).toHaveBeenCalledWith('Type your name', 1, field);
  });

  it('waits for a real edit on a contenteditable field', async () => {
    const field = document.createElement('div');
    field.setAttribute('contenteditable', '');
    field.textContent = 'draft';
    document.body.append(field);

    await startOn(inputStep({ inputValue: 'Ada Lovelace' }), field);

    expect(field.textContent).toBe('draft');

    field.dispatchEvent(new Event('focusout', { bubbles: true }));
    expect(advanced()).toBe(false);

    field.textContent = 'Ada Lovelace';
    field.dispatchEvent(new Event('focusout', { bubbles: true }));
    expect(sendMessage).toHaveBeenCalledWith('guideMeStepCompleted', { stepIndex: 0 });
  });

  it('advances when the matched element sits inside the editable host', async () => {
    const host = document.createElement('div');
    host.setAttribute('contenteditable', '');
    const line = document.createElement('p');
    line.textContent = 'draft';
    host.append(line);
    document.body.append(host);

    await startOn(inputStep({ inputValue: 'Ada Lovelace' }), line);

    line.textContent = 'Ada Lovelace';
    line.dispatchEvent(new Event('focusout', { bubbles: true }));

    expect(sendMessage).toHaveBeenCalledWith('guideMeStepCompleted', { stepIndex: 0 });
  });

  it('treats a contenteditable="false" element as an ordinary field', async () => {
    const field = document.createElement('div');
    field.setAttribute('contenteditable', 'false');
    document.body.append(field);

    await startOn(inputStep({ inputValue: 'Ada Lovelace' }), field);

    field.dispatchEvent(new Event('change', { bubbles: true }));

    expect(sendMessage).toHaveBeenCalledWith('guideMeStepCompleted', { stepIndex: 0 });
  });

  it('advances on click for a step that is not typing', async () => {
    const button = document.createElement('button');
    document.body.append(button);

    await startOn(inputStep({ action: 'click', inputValue: undefined }), button);

    button.dispatchEvent(new Event('click', { bubbles: true }));

    expect(sendMessage).toHaveBeenCalledWith('guideMeStepCompleted', { stepIndex: 0 });
  });
});
