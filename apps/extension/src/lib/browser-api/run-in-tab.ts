import { browser } from '#imports';

export async function runInTab<Args extends unknown[], Result>(
  tabId: number,
  func: (...args: Args) => Result,
  args: Args,
): Promise<Awaited<Result> | undefined> {
  const [frame] = await browser.scripting.executeScript({ target: { tabId }, func, args });
  return frame?.result as Awaited<Result> | undefined;
}
