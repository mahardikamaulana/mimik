import { z } from 'zod';
import { MAX_GLOSSARY_ENTRIES, MAX_MEANING_LENGTH, MAX_TERM_LENGTH } from '../guides/glossary-limits';

const guideId = z.string().describe('Guide id, from list_guides');
const stepId = z.string().describe('Step id, from get_guide');
const expectedResult = z
  .string()
  .trim()
  .describe(
    'What the reader sees once the step is done, in the language of the guide, so they can tell it worked. Only what you saw happen.',
  );
const tabId = z
  .number()
  .int()
  .optional()
  .describe('Browser tab id to bring to the front and use. Leave out for the tab in front.');

const mark = z
  .object({
    text: z.string().trim().min(1).optional().describe('Text or field value on the screen to put the box on, as shown'),
    near: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('When the text is on the screen more than once: other text in the same row or section'),
    selector: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('CSS selector, to box a whole element such as a dialog, or to search for text only inside it'),
    label: z.string().trim().min(1).max(90).optional().describe('A few words next to the box, in the guide language'),
  })
  .refine(({ text, selector }) => text || selector, 'Give text or selector.');

export const MCP_TOOLS = {
  get_status: {
    description:
      'Report whether Mimik is recording, which guide it is recording into, the tab in front, and any Guide Me replay in progress.',
    access: 'read',
    input: z.object({}),
  },
  list_guides: {
    description: 'List saved guides, most recently changed first. Guides in the trash are left out unless asked for.',
    access: 'read',
    input: z.object({
      query: z.string().optional().describe('Only guides whose title or description contains this text'),
      trashed: z.boolean().optional().describe('List the trash instead'),
      limit: z.number().int().min(1).max(200).default(50),
    }),
  },
  get_guide: {
    description: 'Read a guide: title, description and every step in order, with the page each step was recorded on.',
    access: 'read',
    input: z.object({ guideId }),
  },
  get_step_screenshot: {
    description: "Get a step's screenshot as an image, with its marks, crop and blur applied.",
    access: 'read',
    input: z.object({ guideId, stepId }),
  },
  open_guide: {
    description: 'Open a guide in a Mimik tab for the user to see.',
    access: 'write',
    input: z.object({ guideId }),
  },
  start_recording: {
    description:
      'Start recording a new guide. Every click and typed field on the page then becomes a step with a screenshot, whether the user or a browser automation tool does it. Screenshots show the tab in front, so keep the recorded tab in front. Give url to open a new tab, or tabId to use an existing one.',
    access: 'write',
    input: z.object({ tabId, url: z.url().optional().describe('http or https page to open in a new tab') }),
  },
  pause_recording: {
    description: 'Pause the recording in progress. Nothing is captured until it is resumed.',
    access: 'write',
    input: z.object({}),
  },
  resume_recording: {
    description: 'Resume a paused recording.',
    access: 'write',
    input: z.object({}),
  },
  capture_screen: {
    description:
      'While recording, save the tab in front as a step without clicking anything. Returns the step id. Give description to say what the reader should look at; left out, Mimik writes one. Give marks to box the exact values; if one cannot be found, nothing is captured and the answer says why.',
    access: 'write',
    input: z.object({
      description: z.string().trim().min(1).optional().describe('The text of the step, in the language of the guide'),
      expectedResult: expectedResult.optional(),
      marks: z
        .array(mark)
        .max(6)
        .optional()
        .describe('Red boxes with a short label on what the reader should look at. The user can edit them later.'),
    }),
  },
  stop_recording: {
    description: 'Finish the recording and save the guide. Returns the guide id.',
    access: 'write',
    input: z.object({}),
  },
  discard_recording: {
    description: 'Stop the recording and move what was recorded to the trash.',
    access: 'destructive',
    input: z.object({}),
  },
  update_guide: {
    description: "Change a guide's title, description, glossary or star. Fields left out stay as they are.",
    access: 'write',
    input: z.object({
      guideId,
      title: z.string().trim().min(1).optional(),
      description: z.string().optional(),
      glossary: z
        .array(
          z.object({
            term: z.string().trim().min(1).max(MAX_TERM_LENGTH),
            meaning: z.string().trim().min(1).max(MAX_MEANING_LENGTH),
          }),
        )
        .max(MAX_GLOSSARY_ENTRIES)
        .optional()
        .describe(
          'Words, abbreviations and field names in the guide that a newcomer may not know, each with a one-sentence meaning in the language of the guide. Exports show it on the page after the table of contents. This replaces the whole glossary, so send every entry; an empty list removes it.',
        ),
      starred: z.boolean().optional(),
    }),
  },
  update_step: {
    description: "Change a step's text, its expected result, or both. Fields left out stay as they are.",
    access: 'write',
    input: z.object({
      guideId,
      stepId,
      description: z.string().trim().min(1).optional(),
      expectedResult: expectedResult.optional(),
    }),
  },
  add_block: {
    description: 'Add a heading or a callout note between steps.',
    access: 'write',
    input: z.object({
      guideId,
      type: z.enum(['heading', 'callout']),
      text: z.string().trim().min(1),
      beforeStepId: z.string().optional().describe('Put it before this step. Leave out to add it at the end.'),
    }),
  },
  copy_steps: {
    description:
      'Copy some steps and notes of a guide, with their screenshots, into a new guide. The original stays as it is. Use it to split a long guide into short ones.',
    access: 'write',
    input: z.object({
      guideId,
      stepIds: z.array(z.string()).min(1).describe('Ids of the steps, headings and callouts to copy, from get_guide'),
      title: z.string().trim().min(1).describe('Title of the new guide'),
    }),
  },
  delete_step: {
    description:
      "Delete a step. The guide is saved to its version history first, so it can be restored in Mimik's app.",
    access: 'destructive',
    input: z.object({ guideId, stepId }),
  },
  trash_guide: {
    description: 'Move a guide to the trash. It can be brought back with restore_guide.',
    access: 'destructive',
    input: z.object({ guideId }),
  },
  restore_guide: {
    description: 'Bring a guide back from the trash.',
    access: 'write',
    input: z.object({ guideId }),
  },
  start_guide_me: {
    description:
      'Replay a guide on the live page: Mimik opens the first page and highlights what to click, step by step. This navigates the tab.',
    access: 'write',
    input: z.object({ guideId, tabId }),
  },
  stop_guide_me: {
    description: 'End the Guide Me replay in progress.',
    access: 'write',
    input: z.object({}),
  },
  publish_guide: {
    description:
      'Send a finished guide to the documentation server the user set up, where it arrives as a draft for review. Sending the same guide again replaces the earlier version. Review the text of every step first. Works only when the user has set up a server.',
    access: 'write',
    input: z.object({
      guideId,
      videoPath: z
        .string()
        .trim()
        .min(1)
        .optional()
        .describe('Full path of an exported MP4 or WebM video of this guide, to send along'),
      makeVideo: z
        .boolean()
        .optional()
        .describe(
          'Make a silent video of the guide and send it along. Takes up to a few minutes, for videos of up to six minutes. Without this and videoPath, a video sent earlier stays.',
        ),
    }),
  },
} as const satisfies Record<
  string,
  { description: string; access: 'read' | 'write' | 'destructive'; input: z.ZodObject }
>;

export type McpToolName = keyof typeof MCP_TOOLS;
export type McpInput<N extends McpToolName> = z.infer<(typeof MCP_TOOLS)[N]['input']>;
