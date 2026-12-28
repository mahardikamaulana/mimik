// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaptureSink, CaptureStepData } from '@/core/capture/sink';
import { type CaptureHandle, startCapture } from '../handlers';

vi.mock('@/lib/browser-api/local-storage', () => ({
  localStorage: { get: vi.fn().mockResolvedValue({}), set: vi.fn().mockResolvedValue(undefined) },
}));

let handle: CaptureHandle;
let captured: CaptureStepData[];

function slowSink() {
  const release: (() => void)[] = [];
  const updateInputStep = vi.fn(async (_: { stepId: string; description: string; inputValue?: string }) => ({
    updated: true,
  }));
  const finalizeInputStep = vi.fn(async (_: { stepId: string; typed: boolean }) => ({ updated: true }));
  const sink = {
    captureStep: (data: CaptureStepData) => {
      captured.push(data);
      const stepId = `step-${captured.length}`;
      return new Promise((resolve) => release.push(() => resolve({ stepId })));
    },
    updateInputStep,
    finalizeInputStep,
  } as unknown as CaptureSink;
  return { sink, updateInputStep, finalizeInputStep, saveNext: () => release.shift()?.() };
}

function typeInto(el: HTMLElement, text: string) {
  const input = el as HTMLInputElement;
  for (const char of text) {
    input.value += char;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

function recordingSink(): CaptureSink {
  return {
    captureStep: async (data) => {
      captured.push(data);
      return { stepId: `step-${captured.length}` };
    },
    updateInputStep: async () => ({ updated: true }),
    finalizeInputStep: async () => ({ updated: true }),
  };
}

function place(tag: string): HTMLElement {
  const el = document.createElement(tag);
  Object.defineProperty(el, 'getBoundingClientRect', {
    value: () => ({ x: 4, y: 6, top: 6, left: 4, right: 124, bottom: 46, width: 120, height: 40 }),
  });
  document.body.appendChild(el);
  return el;
}

function userClick(el: Element) {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 10, clientY: 20 });
  Object.defineProperty(event, 'isTrusted', { configurable: true, value: true });
  el.dispatchEvent(event);
}

async function settle(turns = 16) {
  for (let i = 0; i < turns; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

beforeEach(() => {
  document.body.innerHTML = '';
  captured = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    setTimeout(() => cb(0), 0);
    return 0;
  });
});

afterEach(() => {
  handle?.stop();
  vi.unstubAllGlobals();
});

describe('typing before the step has finished saving', () => {
  it('keeps a clicked field and everything typed into it as one step', async () => {
    const { sink, updateInputStep, saveNext } = slowSink();
    handle = startCapture('guide-1', true, sink);
    const field = place('input');

    userClick(field);
    typeInto(field, 'Ac');
    await settle();
    typeInto(field, 'me');
    saveNext();
    await settle();

    expect(captured).toHaveLength(1);
    expect(updateInputStep).toHaveBeenLastCalledWith(expect.objectContaining({ stepId: 'step-1', inputValue: 'Acme' }));
  });

  it('records one step when the field was reached without a click', async () => {
    const { sink, updateInputStep, saveNext } = slowSink();
    handle = startCapture('guide-1', true, sink);

    typeInto(place('input'), 'Acme');
    await settle();
    saveNext();
    await settle();

    expect(captured).toHaveLength(1);
    expect(updateInputStep).toHaveBeenLastCalledWith(expect.objectContaining({ inputValue: 'Acme' }));
  });

  it.each([
    ['leaving the field', () => new FocusEvent('focusout', { bubbles: true })],
    ['pressing Enter', () => new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })],
  ])('still finishes the step after %s', async (_, event) => {
    const { sink, finalizeInputStep, saveNext } = slowSink();
    handle = startCapture('guide-1', true, sink);
    const field = place('input');

    typeInto(field, 'Acme');
    field.dispatchEvent(event());
    await settle();
    saveNext();
    await settle();

    expect(finalizeInputStep).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ stepId: 'step-1', typed: true }),
    );
  });

  it('gives two fields a step each with their own text', async () => {
    const { sink, updateInputStep, saveNext } = slowSink();
    handle = startCapture('guide-1', true, sink);

    typeInto(place('input'), 'Acme');
    typeInto(place('input'), 'Paris');
    await settle();
    saveNext();
    await settle();
    saveNext();
    await settle();

    expect(captured).toHaveLength(2);
    expect(updateInputStep.mock.calls.map(([data]) => [data.stepId, data.inputValue])).toEqual([
      ['step-1', 'Acme'],
      ['step-2', 'Paris'],
    ]);
  });

  it('records again on the next key when the first step was refused', async () => {
    const captureStep = vi.fn().mockResolvedValueOnce({ ignored: true }).mockResolvedValue({ stepId: 'step-2' });
    const { sink, updateInputStep } = slowSink();
    handle = startCapture('guide-1', true, { ...sink, captureStep });
    const field = place('input');

    typeInto(field, 'A');
    await settle();
    typeInto(field, 'c');
    await settle();

    expect(captureStep).toHaveBeenCalledTimes(2);
    expect(updateInputStep).toHaveBeenLastCalledWith(expect.objectContaining({ stepId: 'step-2', inputValue: 'Ac' }));
  });
});

describe('the text a typing step ends up with', () => {
  const formats = (field: HTMLElement) =>
    field.addEventListener('input', () => {
      const input = field as HTMLInputElement;
      input.value = input.value.replace(/\D/g, '').replace(/\B(?=(\d{3})+$)/g, '.');
    });
  const lastValue = ({ updateInputStep }: ReturnType<typeof slowSink>) => updateInputStep.mock.lastCall?.[0].inputValue;

  it.each([
    ['the field is left', (el: HTMLElement) => void el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))],
    ['the recording stops or pauses', () => void handle.stop()],
  ])('is what the page made of it once %s', async (_, finish) => {
    const slow = slowSink();
    handle = startCapture('guide-1', true, slow.sink);
    const field = place('input');
    formats(field);

    typeInto(field, '15000');
    await settle();
    slow.saveNext();
    await settle();
    finish(field);
    await settle();

    expect((field as HTMLInputElement).value).toBe('15.000');
    expect(lastValue(slow)).toBe('15.000');
  });

  it('is kept when the page empties the field on Enter', async () => {
    const slow = slowSink();
    handle = startCapture('guide-1', true, slow.sink);
    const field = place('input') as HTMLInputElement;
    field.addEventListener('keydown', () => {
      field.value = '';
    });

    typeInto(field, 'hello');
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
    slow.saveNext();
    await settle();
    await handle.stop();

    expect(lastValue(slow)).toBe('hello');
    expect(slow.finalizeInputStep).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        domContext: expect.objectContaining({ target: expect.objectContaining({ value: 'value=hello' }) }),
      }),
    );
  });

  it('stays empty for a field that was only clicked', async () => {
    const slow = slowSink();
    handle = startCapture('guide-1', true, slow.sink);
    const field = place('input') as HTMLInputElement;
    field.value = 'already here';

    userClick(field);
    await settle();
    slow.saveNext();
    await settle();
    await handle.stop();

    expect(lastValue(slow)).toBeUndefined();
    expect(slow.finalizeInputStep).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ typed: false }));
  });
});

describe('capturing the screen without a click', () => {
  it('records what the pointer is on as a capture, not a click', async () => {
    handle = startCapture('guide-1', true, recordingSink());
    const button = place('button');
    button.textContent = 'Save';
    document.elementFromPoint = () => button;
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 10, clientY: 20 }));

    handle.captureNow();
    await settle();

    expect(captured).toMatchObject([{ action: 'capture', elementMeta: { tag: 'button', textContent: 'Save' } }]);
  });

  it('records the whole page by its title, wherever the pointer was left', async () => {
    handle = startCapture('guide-1', true, recordingSink());
    document.title = 'Orders';
    document.elementFromPoint = () => place('button');
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 10, clientY: 20 }));

    const stepId = handle.captureNow(true);
    await settle();
    expect(await stepId).toBe('step-1');

    expect(captured).toMatchObject([
      {
        action: 'capture',
        elementMeta: { tag: 'body', ariaLabel: 'Orders', textContent: null, rect: { x: 0, y: 0, width: innerWidth } },
      },
    ]);
  });
});

describe('startCapture against a sink that is not the extension', () => {
  it('emits steps into whatever sink it is handed', async () => {
    handle = startCapture('guide-1', true, recordingSink());
    const button = place('button');
    button.textContent = 'Save';

    userClick(button);
    await settle();

    expect(captured).toHaveLength(1);
    expect(captured[0]).toMatchObject({ guideId: 'guide-1', action: 'click' });
    expect(captured[0]!.elementMeta.source).toBe('dom');
  });

  it('never reaches for extension messaging to do it', async () => {
    const messaging = await import('@/lib/messaging');
    const spy = vi.spyOn(messaging, 'sendMessage');

    handle = startCapture('guide-2', true, recordingSink());
    userClick(place('button'));
    await settle();

    expect(captured).toHaveLength(1);
    expect(spy).not.toHaveBeenCalled();
  });
});
