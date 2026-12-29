import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browser } from '#imports';
import { captureVisibleTab } from '../capture-visible-tab';

const capture = vi.fn();
const limited = new Error('This request exceeds the MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND quota.');

beforeEach(() => {
  vi.useFakeTimers();
  capture.mockReset();
  browser.tabs.captureVisibleTab = capture as never;
});

afterEach(() => vi.useRealTimers());

describe('captureVisibleTab', () => {
  it('waits and tries again when the browser limits pictures per second', async () => {
    capture.mockRejectedValueOnce(limited).mockRejectedValueOnce(limited).mockResolvedValue('data:image/jpeg,x');
    const picture = captureVisibleTab();
    await vi.advanceTimersByTimeAsync(600);
    await expect(picture).resolves.toBe('data:image/jpeg,x');
  });

  it('reports any other failure at once, and gives up when the limit stays', async () => {
    capture.mockRejectedValue(new Error('No active tab'));
    await expect(captureVisibleTab()).rejects.toThrow('No active tab');
    expect(capture).toHaveBeenCalledTimes(1);
    capture.mockRejectedValue(limited);
    const picture = expect(captureVisibleTab()).rejects.toThrow('quota');
    await vi.advanceTimersByTimeAsync(5000);
    await picture;
  });
});
