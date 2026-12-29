import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  state: { state: 'IDLE', stepCount: 0, currentGuideId: null as string | null },
  createTab: vi.fn(),
  activeTab: vi.fn(),
  finishGuide: vi.fn(),
  runInTab: vi.fn(),
}));

vi.mock('../actor', () => ({ waitUntilReady: async () => undefined, getStateUpdate: () => mocks.state }));
vi.mock('../voice', () => ({ whenNarrationSettled: async () => undefined }));
vi.mock('@/core/capture/ai/finish-guide', () => ({ finishGuide: mocks.finishGuide }));
vi.mock('@/lib/browser-api/create-tab', () => ({ createTab: mocks.createTab }));
vi.mock('@/lib/browser-api/run-in-tab', () => ({ runInTab: mocks.runInTab }));
vi.mock('@/lib/browser-api/get-active-tab', () => ({ getActiveTab: mocks.activeTab }));

import {
  clearStepAiPending,
  createGuide,
  createStep,
  getGuide,
  getSnapshots,
  softDeleteGuide,
  updateGuideTitle,
} from '@/core/guides/service';
import type { Step } from '@/core/guides/types';
import { generateGuideMetaOnStop } from '../guide-meta';
import { createMcpTools } from '../mcp-tools';

const actions = {
  startRecording: vi.fn(async () => ({ guideId: 'new' })),
  stopRecording: vi.fn(),
  discardRecording: vi.fn(),
  pauseRecording: vi.fn(),
  resumeRecording: vi.fn(),
  capturePage: vi.fn(),
  startGuideMe: vi.fn(),
};
const tools = createMcpTools(actions);
let guideId: string;

const step = (id: string, index: number): Step => ({
  id,
  guideId,
  index,
  description: `Step ${id}`,
  action: 'click',
  url: 'https://example.test/',
  timestamp: index,
  inputValue: 'typed text',
  narratedDescription: 'spoken text',
});

beforeEach(async () => {
  vi.clearAllMocks();
  Object.assign(mocks.state, { state: 'IDLE', currentGuideId: null });
  guideId = crypto.randomUUID();
  await createGuide(guideId);
});

describe('MCP tools', () => {
  it('reads a guide without its narration', async () => {
    await createStep(step(`${guideId}-1`, 0));
    const { result } = await tools.get_guide({ guideId });
    expect(result).toMatchObject({ steps: [{ id: `${guideId}-1`, number: 1, type: 'step', hasScreenshot: false }] });
    expect(JSON.stringify(result)).not.toContain('spoken text');
  });

  it('keeps a version before deleting a step', async () => {
    await createStep(step(`${guideId}-1`, 0));
    await tools.delete_step({ guideId, stepId: `${guideId}-1` });
    expect((await getGuide(guideId))?.steps).toEqual([]);
    expect((await getSnapshots(guideId))[0]?.steps).toHaveLength(1);
  });

  it('puts a block before the step it names', async () => {
    await createStep(step(`${guideId}-1`, 0));
    await createStep(step(`${guideId}-2`, 1));
    await tools.add_block({ guideId, type: 'heading', text: 'Second', beforeStepId: `${guideId}-2` });
    expect((await getGuide(guideId))?.steps.map(({ description }) => description)).toEqual([
      `Step ${guideId}-1`,
      'Second',
      `Step ${guideId}-2`,
    ]);
  });

  it('splits chosen steps into a new guide and leaves the original whole', async () => {
    const ids = [1, 2, 3].map((n) => `${guideId}-${n}`);
    for (const [index, id] of ids.entries()) await createStep(step(id, index));
    const { result } = await tools.copy_steps({ guideId, stepIds: [ids[2]!, ids[0]!], title: 'Part one' });
    const copy = await getGuide((result as { guideId: string }).guideId);
    expect(copy?.guide.title).toBe('Part one');
    expect(copy?.steps.map(({ description }) => description)).toEqual([`Step ${ids[0]}`, `Step ${ids[2]}`]);
    expect((await getGuide(guideId))?.steps).toHaveLength(3);
    await expect(tools.copy_steps({ guideId, stepIds: ['nope'], title: 'x' })).rejects.toThrow('no step');
  });

  it('does not edit a step through another guide, or a guide in the trash', async () => {
    await createStep(step(`${guideId}-1`, 0));
    const other = crypto.randomUUID();
    await createGuide(other);
    const edit = (id: string) => tools.update_step({ guideId: id, stepId: `${guideId}-1`, description: 'x' });
    await expect(edit(other)).rejects.toThrow('no step');
    await softDeleteGuide(guideId);
    await expect(edit(guideId)).rejects.toThrow('trash');
  });

  it('refuses a video too long to wait for, before opening a page', async () => {
    for (let n = 0; n < 90; n++) await tools.add_block({ guideId, type: 'heading', text: `Part ${n}` });
    await expect(tools.publish_guide({ guideId, makeVideo: true })).rejects.toThrow('copy_steps');
    expect(mocks.createTab).not.toHaveBeenCalled();
  });

  it('writes, reads back and clears an expected result without touching the text', async () => {
    const stepId = `${guideId}-1`;
    await createStep(step(stepId, 0));
    const expected = async () => {
      const { result } = await tools.get_guide({ guideId });
      return (result as { steps: { description: string; expectedResult?: string }[] }).steps[0];
    };
    await tools.update_step({ guideId, stepId, expectedResult: 'The order is confirmed' });
    expect(await expected()).toMatchObject({
      description: `Step ${stepId}`,
      expectedResult: 'The order is confirmed',
    });
    await tools.update_step({ guideId, stepId, expectedResult: '' });
    expect((await expected())?.expectedResult).toBeUndefined();
  });

  it('writes, reads back and clears a glossary without touching the title', async () => {
    await updateGuideTitle(guideId, 'Products');
    await tools.update_guide({ guideId, glossary: [{ term: 'BoM', meaning: 'Bill of\nMaterials' }] });
    expect((await tools.get_guide({ guideId })).result).toMatchObject({
      title: 'Products',
      glossary: [{ term: 'BoM', meaning: 'Bill of Materials' }],
    });
    await tools.update_guide({ guideId, title: 'Goods' });
    expect((await getGuide(guideId))?.guide.glossary).toHaveLength(1);
    await tools.update_guide({ guideId, glossary: [] });
    expect((await getGuide(guideId))?.guide.glossary).toBeUndefined();
  });

  it('refuses an empty step update and an expected result on a block', async () => {
    await createStep(step(`${guideId}-1`, 0));
    const { result } = await tools.add_block({ guideId, type: 'callout', text: 'Note' });
    const { stepId } = result as { stepId: string };
    await expect(tools.update_step({ guideId, stepId: `${guideId}-1` })).rejects.toThrow('Give description');
    await expect(tools.update_step({ guideId, stepId, expectedResult: 'x' })).rejects.toThrow('no expected result');
  });

  it('keeps its title when Mimik is still naming the guide', async () => {
    let finishNaming = () => {};
    const slow = new Promise<void>((resolve) => {
      finishNaming = resolve;
    });
    mocks.finishGuide.mockImplementation(() => slow.then(() => updateGuideTitle(guideId, 'Automatic title')));
    void generateGuideMetaOnStop(guideId);
    const updated = tools.update_guide({ guideId, title: 'Chosen title' });
    finishNaming();
    await updated;
    expect((await getGuide(guideId))?.guide.title).toBe('Chosen title');
  });

  it('keeps the text it is given when Mimik is still writing its own', async () => {
    const stepId = `${guideId}-1`;
    await createStep({ ...step(stepId, 0), action: 'capture', aiPending: true });
    actions.capturePage.mockResolvedValue(stepId);
    Object.assign(mocks.state, { state: 'RECORDING', currentGuideId: guideId });
    await tools.capture_screen({ description: 'Check the price' });
    await clearStepAiPending(stepId, 'Automatic text');
    expect((await getGuide(guideId))?.steps[0]?.description).toBe('Check the price');
  });

  it('captures nothing when a mark cannot be found', async () => {
    Object.assign(mocks.state, { state: 'RECORDING', currentGuideId: guideId });
    mocks.activeTab.mockResolvedValue({ id: 1, url: 'https://example.test/' });
    mocks.runInTab.mockResolvedValue({ pageWidth: 1280, found: [{ problem: '"60" is not on this page.' }] });
    await expect(tools.capture_screen({ marks: [{ text: '60' }] })).rejects.toThrow('"60" is not on this page');
    expect(actions.capturePage).not.toHaveBeenCalled();
  });

  it('refuses to capture while paused', async () => {
    Object.assign(mocks.state, { state: 'PAUSED', currentGuideId: guideId });
    await expect(tools.capture_screen({})).rejects.toThrow('paused');
    expect(actions.capturePage).not.toHaveBeenCalled();
  });

  it('will not trash the guide being recorded or start a second recording', async () => {
    Object.assign(mocks.state, { state: 'RECORDING', currentGuideId: guideId });
    await expect(tools.trash_guide({ guideId })).rejects.toThrow('being recorded');
    await expect(tools.start_recording({})).rejects.toThrow('already recording');
    expect(actions.startRecording).not.toHaveBeenCalled();
  });

  it('refuses pages Mimik cannot record before opening anything', async () => {
    await expect(tools.start_recording({ url: 'file:///etc/hosts' })).rejects.toThrow('http or https');
    expect(mocks.createTab).not.toHaveBeenCalled();
    mocks.activeTab.mockResolvedValue({ id: 1, url: 'chrome://settings' });
    await expect(tools.start_recording({})).rejects.toThrow('http or https');
    expect(actions.startRecording).not.toHaveBeenCalled();
  });
});
