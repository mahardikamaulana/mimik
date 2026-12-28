import { logger } from '@mimik/core/logger';
import { finishRepair, getActiveStep, setRepair } from '@/core/guideme/session';
import { createSnapshot, getScreenshotsForSteps, getStep, repairStep } from '@/core/guides/service';
import type { Screenshot, Step } from '@/core/guides/types';
import { getActiveTab } from '@/lib/browser-api/get-active-tab';
import { sendMessageToTab } from '@/lib/browser-api/send-message-to-tab';
import type { GuideMeRepairStepData } from '@/lib/messaging';
import { TabMessage } from '@/lib/tab-messages';
import { photographElement } from './photograph-element';
import { injectContentScript, isInjectableTab } from './tab-manager';

export async function startPicking(): Promise<boolean> {
  if (!(await getActiveStep())) return false;
  const tab = await getActiveTab();
  if (!tab?.id || !isInjectableTab(tab)) {
    await setRepair('no-page');
    return false;
  }
  await injectContentScript(tab.id);
  await setRepair('picking');
  try {
    await sendMessageToTab(tab.id, { type: TabMessage.GUIDEME_PICK });
    return true;
  } catch (err) {
    logger.warn('Guide me could not start picking on this tab', err);
    await setRepair('no-page');
    return false;
  }
}

async function currentScreenshot(step: Step): Promise<Screenshot | undefined> {
  if (!step.screenshotId) return undefined;
  return (await getScreenshotsForSteps([step.screenshotId])).get(step.id);
}

export async function handleRepairStep(
  { stepId, elementMeta }: GuideMeRepairStepData,
  tab?: { id?: number; url?: string },
): Promise<boolean> {
  if ((await getActiveStep())?.id !== stepId) return false;
  try {
    const step = await getStep(stepId);
    if (!step) throw new Error('The step is gone');

    const previous = await currentScreenshot(step);
    const edited = Boolean(previous?.edits?.annotations?.length || previous?.edits?.viewport);
    const shot = edited
      ? null
      : await photographElement(stepId, elementMeta, tab?.id).catch((err) => {
          logger.warn('Guide me could not retake the screenshot', err);
          return null;
        });
    const alt = previous?.edits?.alt;
    const screenshot =
      shot && alt ? { ...shot.screenshot, edits: { ...shot.screenshot.edits, alt } } : shot?.screenshot;

    await createSnapshot(step.guideId);
    const repaired = await repairStep(stepId, { elementMeta, url: tab?.url || step.url }, screenshot);
    if (!repaired) throw new Error('The step is gone');
    await finishRepair(repaired, screenshot ? 'retaken' : 'kept');
    return true;
  } catch (err) {
    logger.error('Guide me could not save the repaired step', err);
    await setRepair('failed');
    return false;
  }
}
