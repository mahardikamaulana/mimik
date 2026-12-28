import { localStorage } from '@/core/env';
import { type ElementMeta, elementSource, type Step } from '@/core/guides/types';

export interface GuideMeSession {
  guideId: string;
  activeStepIndex: number;
  totalSteps: number;
  active: boolean;
}

export type GuideMeRepair = 'picking' | 'retaken' | 'kept' | 'failed' | 'no-page';

const SESSION_KEY = 'guideMeSession';
const STEP_KEY = 'guideMeStep';
const BLOCKED_KEY = 'guideMeBlocked';
const MANUAL_KEY = 'guideMeManual';
const REPAIR_KEY = 'guideMeRepair';

export async function startSession(
  guideId: string,
  totalSteps: number,
  firstStep: Step,
  requiresManual: boolean,
): Promise<void> {
  const session: GuideMeSession = { guideId, activeStepIndex: 0, totalSteps, active: true };
  await localStorage.set({
    [SESSION_KEY]: session,
    [STEP_KEY]: firstStep,
    [MANUAL_KEY]: requiresManual,
    [BLOCKED_KEY]: requiresManual ? 0 : null,
    [REPAIR_KEY]: null,
  });
}

export async function advanceSession(nextStep: Step, nextIndex: number, requiresManual: boolean): Promise<void> {
  const data = await localStorage.get([SESSION_KEY]);
  const session = data[SESSION_KEY] as GuideMeSession | undefined;
  if (!session?.active) return;
  await localStorage.set({
    [SESSION_KEY]: { ...session, activeStepIndex: nextIndex },
    [STEP_KEY]: nextStep,
    [MANUAL_KEY]: requiresManual,
    [BLOCKED_KEY]: requiresManual ? nextIndex : null,
    [REPAIR_KEY]: null,
  });
}

export async function completeSession(): Promise<void> {
  const data = await localStorage.get([SESSION_KEY]);
  const session = data[SESSION_KEY] as GuideMeSession | undefined;
  if (!session) return;
  await localStorage.set({
    [SESSION_KEY]: { ...session, active: false },
    [STEP_KEY]: null,
    [MANUAL_KEY]: false,
    [BLOCKED_KEY]: null,
    [REPAIR_KEY]: null,
  });
}

export async function cancelSession(): Promise<void> {
  await localStorage.set({
    [SESSION_KEY]: null,
    [STEP_KEY]: null,
    [MANUAL_KEY]: false,
    [BLOCKED_KEY]: null,
    [REPAIR_KEY]: null,
  });
}

export async function getActiveStep(): Promise<Step | null> {
  const data = await localStorage.get([SESSION_KEY, STEP_KEY]);
  return data[SESSION_KEY]?.active ? (data[STEP_KEY] ?? null) : null;
}

export async function setRepair(repair: GuideMeRepair | null): Promise<void> {
  await localStorage.set({ [REPAIR_KEY]: repair });
}

export async function finishRepair(step: Step, repair: 'retaken' | 'kept'): Promise<void> {
  if ((await getActiveStep())?.id !== step.id) return;
  await localStorage.set({ [STEP_KEY]: step, [BLOCKED_KEY]: null, [REPAIR_KEY]: repair });
}

export async function getSession(): Promise<GuideMeSession | null> {
  const data = await localStorage.get([SESSION_KEY]);
  return (data[SESSION_KEY] as GuideMeSession) || null;
}

export { BLOCKED_KEY, MANUAL_KEY, REPAIR_KEY, SESSION_KEY, STEP_KEY };

export function isReplayable(step: { elementMeta?: ElementMeta }): boolean {
  return step.elementMeta !== undefined && elementSource(step.elementMeta) === 'dom';
}
