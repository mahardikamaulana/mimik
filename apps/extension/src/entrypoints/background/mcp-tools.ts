import { isRecordableUrl } from '@/capture/recordable-tabs';
import { isLive } from '@/core/capture/is-live';
import { CaptureState } from '@/core/capture/machine';
import { cancelSession, getSession } from '@/core/guideme/session';
import { stepNumbers } from '@/core/guides/blocks';
import {
  clearStepAiPending,
  copySteps,
  createSnapshot,
  deleteStep,
  getGuide,
  getGuides,
  getTrashedGuides,
  insertBlock,
  restoreGuide,
  softDeleteGuide,
  toggleStar,
  updateGuideDescription,
  updateGuideGlossary,
  updateGuideTitle,
  updateScreenshotEdits,
  updateStepDescription,
  updateStepExpectedResult,
} from '@/core/guides/service';
import type { Guide } from '@/core/guides/types';
import type { McpImage } from '@/core/mcp/bridge';
import type { McpInput, McpToolName } from '@/core/mcp/tools';
import { markAnnotations } from '@/core/screenshot/mark-annotations';
import { renderScreenshot } from '@/core/screenshot/render';
import { exportMarkedGuide } from '@/core/transfer/bundle';
import { createTab } from '@/lib/browser-api/create-tab';
import { focusWindow } from '@/lib/browser-api/focus-window';
import { getActiveTab } from '@/lib/browser-api/get-active-tab';
import { getTab } from '@/lib/browser-api/get-tab';
import { localStorage } from '@/lib/browser-api/local-storage';
import { updateTab } from '@/lib/browser-api/update-tab';
import { openGuideInFullview } from '@/lib/open-guide-in-fullview';
import { getStateUpdate, waitUntilReady } from './actor';
import { blobToDataUrl } from './blob-to-data-url';
import { whenGuideNamed } from './guide-meta';
import { locateMarks } from './locate-marks';
import { makeGuideVideo } from './make-guide-video';

export interface McpAnswer {
  result: unknown;
  image?: McpImage;
}

export type McpTools = { [N in McpToolName]: (args: McpInput<N>) => Promise<McpAnswer> };

interface McpActions {
  startRecording: (data: { url: string }) => Promise<{ guideId: string }>;
  stopRecording: () => Promise<{ guideId?: string }>;
  discardRecording: () => Promise<{ discarded: boolean }>;
  pauseRecording: () => Promise<boolean>;
  resumeRecording: () => Promise<boolean>;
  capturePage: () => Promise<string | null>;
  startGuideMe: (guideId: string) => Promise<{ started: boolean; error?: string }>;
}

async function requireGuide(guideId: string, { trashed = false } = {}) {
  const found = await getGuide(guideId);
  if (!found || found.guide.staging) throw new Error(`There is no guide with id ${guideId}.`);
  if (!trashed && found.guide.deletedAt != null)
    throw new Error('This guide is in the trash. Use restore_guide first.');
  return found;
}

async function requireStep(guideId: string, stepId: string) {
  const found = await requireGuide(guideId);
  const step = found.steps.find(({ id }) => id === stepId);
  if (!step) throw new Error(`Guide ${guideId} has no step with id ${stepId}.`);
  return { ...found, step };
}

async function writeStepText(stepId: string, description: string) {
  await clearStepAiPending(stepId);
  await updateStepDescription(stepId, description, 'manual');
}

async function drawMarks(stepId: string, { marks, pageWidth }: Awaited<ReturnType<typeof locateMarks>>) {
  const { currentGuideId } = getStateUpdate();
  const screenshot = currentGuideId ? (await getGuide(currentGuideId))?.screenshots.get(stepId) : undefined;
  if (!screenshot) throw new Error(`Step ${stepId} was saved, but without a screenshot to mark.`);
  const annotations = markAnnotations(marks, screenshot, pageWidth);
  await updateScreenshotEdits(screenshot.id, { ...screenshot.edits, annotations });
}

async function requireLive(live: boolean) {
  await waitUntilReady();
  const { state } = getStateUpdate();
  if (isLive(state) !== live) throw new Error(live ? 'Mimik is not recording.' : 'Mimik is already recording.');
}

async function bringToFront(tabId: number) {
  const tab = await getTab(tabId).catch(() => undefined);
  if (!tab) throw new Error(`There is no tab with id ${tabId}.`);
  await updateTab(tabId, { active: true });
  await focusWindow(tab.windowId);
  return tab;
}

async function tabInFront(tabId?: number) {
  const tab = tabId === undefined ? await getActiveTab() : await bringToFront(tabId);
  const url = tab?.url || tab?.pendingUrl;
  if (!tab || !url || !isRecordableUrl(url)) {
    throw new Error('Mimik cannot work on this tab. Use an http or https page.');
  }
  return { ...tab, url };
}

function summary({ id, title, description, starred, stepIds, createdAt, updatedAt }: Guide) {
  return {
    id,
    title,
    description,
    starred,
    steps: stepIds.length,
    createdAt: new Date(createdAt).toISOString(),
    updatedAt: new Date(updatedAt).toISOString(),
  };
}

export function createMcpTools(actions: McpActions): McpTools {
  return {
    get_status: async () => {
      await waitUntilReady();
      const { state, stepCount, currentGuideId } = getStateUpdate();
      const [tab, session, { guideMeBlocked }] = await Promise.all([
        getActiveTab(),
        getSession(),
        localStorage.get(['guideMeBlocked']),
      ]);
      return {
        result: {
          recording: isLive(state) ? { state, guideId: currentGuideId, steps: stepCount } : null,
          tabInFront: tab && { id: tab.id, title: tab.title, url: tab.url },
          guideMe: session?.active
            ? {
                guideId: session.guideId,
                step: session.activeStepIndex + 1,
                totalSteps: session.totalSteps,
                needsHelp: guideMeBlocked != null,
              }
            : null,
        },
      };
    },

    list_guides: async ({ query, trashed, limit }) => {
      const wanted = query?.trim().toLocaleLowerCase();
      const all = await (trashed ? getTrashedGuides() : getGuides());
      const found = wanted
        ? all.filter(({ title, description }) => `${title}\n${description ?? ''}`.toLocaleLowerCase().includes(wanted))
        : all;
      return { result: { total: found.length, guides: found.slice(0, limit).map(summary) } };
    },

    get_guide: async ({ guideId }) => {
      const { guide, steps, screenshots } = await requireGuide(guideId, { trashed: true });
      const numbers = stepNumbers(steps);
      return {
        result: {
          ...summary(guide),
          glossary: guide.glossary,
          trashed: guide.deletedAt != null,
          steps: steps.map((step) => ({
            id: step.id,
            number: numbers.get(step.id),
            type: step.blockType ?? 'step',
            action: step.blockType ? undefined : step.action,
            description: step.description,
            expectedResult: step.expectedResult,
            url: step.url || undefined,
            hasScreenshot: step.blockType ? undefined : screenshots.has(step.id),
          })),
        },
      };
    },

    get_step_screenshot: async ({ guideId, stepId }) => {
      const { step, screenshots } = await requireStep(guideId, stepId);
      const screenshot = screenshots.get(stepId);
      if (!screenshot) throw new Error('This step has no screenshot.');
      const rendered = await renderScreenshot(screenshot);
      const data = (await blobToDataUrl(rendered)).split(',')[1]!;
      const { description, expectedResult } = step;
      return { result: { stepId, description, expectedResult }, image: { data, mimeType: rendered.type } };
    },

    open_guide: async ({ guideId }) => {
      await requireGuide(guideId);
      await openGuideInFullview(guideId);
      return { result: { opened: true } };
    },

    start_recording: async ({ tabId, url }) => {
      await requireLive(false);
      if (url && tabId !== undefined) throw new Error('Give url or tabId, not both.');
      if (url && !isRecordableUrl(url)) throw new Error('Mimik cannot record this page. Use an http or https page.');
      const tab = url ? { ...(await createTab({ url, active: true })), url } : await tabInFront(tabId);
      const { guideId } = await actions.startRecording({ url: tab.url });
      return { result: { guideId, tabId: tab.id, url: tab.url } };
    },

    pause_recording: async () => {
      await requireLive(true);
      return { result: { paused: await actions.pauseRecording() } };
    },

    resume_recording: async () => {
      await requireLive(true);
      return { result: { resumed: await actions.resumeRecording() } };
    },

    capture_screen: async ({ description, expectedResult, marks = [] }) => {
      await waitUntilReady();
      if (getStateUpdate().state !== CaptureState.RECORDING) throw new Error('Mimik is not recording, or is paused.');
      const located = marks.length > 0 ? await locateMarks((await tabInFront()).id!, marks) : null;
      const stepId = await actions.capturePage();
      if (!stepId) throw new Error('Mimik could not confirm the capture. Check the guide before trying again.');
      if (description) await writeStepText(stepId, description);
      if (expectedResult) await updateStepExpectedResult(stepId, expectedResult);
      if (located) await drawMarks(stepId, located);
      return { result: { stepId, description, expectedResult, marks: located?.marks.length ?? 0 } };
    },

    stop_recording: async () => {
      await requireLive(true);
      const { guideId } = await actions.stopRecording();
      const saved = guideId ? await getGuide(guideId) : null;
      return { result: { guideId, steps: saved?.steps.length ?? 0 } };
    },

    discard_recording: async () => {
      await requireLive(true);
      return { result: await actions.discardRecording() };
    },

    update_guide: async ({ guideId, title, description, glossary, starred }) => {
      const { guide } = await requireGuide(guideId);
      await whenGuideNamed(guideId);
      if (title !== undefined) await updateGuideTitle(guideId, title);
      if (description !== undefined) await updateGuideDescription(guideId, description);
      if (glossary !== undefined) await updateGuideGlossary(guideId, glossary);
      if (starred !== undefined && starred !== guide.starred) await toggleStar(guideId);
      const updated = (await requireGuide(guideId)).guide;
      return { result: { ...summary(updated), glossary: updated.glossary } };
    },

    update_step: async ({ guideId, stepId, description, expectedResult }) => {
      const { step } = await requireStep(guideId, stepId);
      if (description === undefined && expectedResult === undefined) {
        throw new Error('Give description, expectedResult, or both.');
      }
      if (expectedResult && step.blockType) throw new Error('Headings and callouts have no expected result.');
      if (description !== undefined) await writeStepText(stepId, description);
      if (expectedResult !== undefined) await updateStepExpectedResult(stepId, expectedResult);
      return { result: { stepId, description, expectedResult } };
    },

    add_block: async ({ guideId, type, text, beforeStepId }) => {
      const { steps } = beforeStepId ? await requireStep(guideId, beforeStepId) : await requireGuide(guideId);
      const at = beforeStepId ? steps.findIndex(({ id }) => id === beforeStepId) : steps.length;
      return { result: { stepId: await insertBlock(guideId, at, type, text) } };
    },

    copy_steps: async ({ guideId, stepIds, title }) => {
      const { steps } = await requireGuide(guideId);
      const known = new Set(steps.map(({ id }) => id));
      const missing = stepIds.filter((id) => !known.has(id));
      if (missing.length > 0) throw new Error(`Guide ${guideId} has no step with id ${missing.join(', ')}.`);
      const copied = await copySteps(guideId, stepIds, null);
      if (!copied) throw new Error('The steps could not be copied.');
      await updateGuideTitle(copied.guideId, title);
      return { result: { guideId: copied.guideId, title, steps: copied.stepIds.length } };
    },

    delete_step: async ({ guideId, stepId }) => {
      await requireStep(guideId, stepId);
      await createSnapshot(guideId);
      await deleteStep(guideId, stepId);
      return { result: { deleted: true } };
    },

    trash_guide: async ({ guideId }) => {
      await requireGuide(guideId);
      await waitUntilReady();
      const { state, currentGuideId } = getStateUpdate();
      if (isLive(state) && currentGuideId === guideId) throw new Error('This guide is being recorded.');
      await softDeleteGuide(guideId);
      return { result: { trashed: true } };
    },

    restore_guide: async ({ guideId }) => {
      await requireGuide(guideId, { trashed: true });
      await restoreGuide(guideId);
      return { result: { restored: true } };
    },

    start_guide_me: async ({ guideId, tabId }) => {
      await requireLive(false);
      await requireGuide(guideId);
      await tabInFront(tabId);
      const { started, error } = await actions.startGuideMe(guideId);
      if (!started) throw new Error(error ?? 'Guide Me could not start.');
      return { result: { started } };
    },

    publish_guide: async ({ guideId, makeVideo }) => {
      const { guide, steps, screenshots } = await requireGuide(guideId);
      const video = makeVideo ? await makeGuideVideo(guideId, steps, screenshots) : undefined;
      const bundle = await exportMarkedGuide(guide, steps, screenshots, 'path');
      return { result: { bundle: (await blobToDataUrl(bundle)).split(',')[1]!, video } };
    },

    stop_guide_me: async () => {
      await cancelSession();
      return { result: { stopped: true } };
    },
  };
}
