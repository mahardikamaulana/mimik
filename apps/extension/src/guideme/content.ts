import { logger } from '@mimik/core/logger';
import { browser } from '#imports';
import { extractElementMeta } from '@/core/capture/dom/element-meta';
import { i18n } from '@/core/env';
import { findElement } from '@/core/guideme/finder';
import type { GuideMeSession } from '@/core/guideme/session';
import { BLOCKED_KEY, MANUAL_KEY, REPAIR_KEY, SESSION_KEY, STEP_KEY, setRepair } from '@/core/guideme/session';
import type { Step } from '@/core/guides/types';
import { DEFAULT_TARGET_COLOR } from '@/core/screenshot/types';
import { sendMessage } from '@/lib/messaging';
import { waitForPaint } from '@/lib/wait-for-paint';
import { ElementPicker } from '@/page-ui/element-picker';
import { GuideMeOverlay } from './guide-me-overlay';
import { repairTarget } from './repair-target';

const MAX_RETRIES = 5;
const RETRY_INTERVAL_MS = 1000;

export class GuideMeController {
  private overlay: GuideMeOverlay | null = null;
  private storageListener: ((changes: Record<string, { newValue?: unknown }>) => void) | null = null;
  private actionHandler: ((e: Event) => void) | null = null;
  private actionEvent: 'click' | 'change' | 'focusout' = 'click';
  private currentTarget: HTMLElement | null = null;
  private currentStepIndex = -1;
  private currentStep: Step | null = null;
  private picker: ElementPicker | null = null;
  private repairing = false;
  private watchTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    if (window.self !== window.top) return;
    this.storageListener = (changes) => {
      const repairEnded = this.repairing && changes[REPAIR_KEY] && changes[REPAIR_KEY].newValue !== 'picking';
      if (repairEnded) this.endRepair();
      if (repairEnded || changes[SESSION_KEY] || changes[STEP_KEY]) {
        this.onStorageChange();
      }
    };
    browser.storage.local.onChanged.addListener(this.storageListener);
    this.checkForActiveSession();
  }

  dispose() {
    if (this.storageListener) {
      browser.storage.local.onChanged.removeListener(this.storageListener);
      this.storageListener = null;
    }
    this.endRepair();
    this.stopWatching();
    this.removeActionDetection();
    this.destroyOverlay();
  }

  startPicking() {
    const step = this.currentStep;
    if (!step) {
      this.saveRepair('failed');
      return;
    }
    this.endRepair();
    this.repairing = true;
    this.stopWatching();
    this.removeActionDetection();
    this.destroyOverlay();
    this.picker = new ElementPicker({
      color: DEFAULT_TARGET_COLOR,
      hint: i18n.t(step.action === 'input' ? 'guideme.pickingField' : 'guideme.picking'),
      closeLabel: i18n.t('common.cancel'),
      closeOnEscape: true,
      targetOf: (event) => repairTarget(event, step.action),
      onPick: (target, { clientX, clientY }) => void this.repair(step, target, { x: clientX, y: clientY }),
      onClose: () => this.saveRepair(null),
    });
    this.picker.start();
  }

  private async repair(step: Step, target: HTMLElement, clickPoint: { x: number; y: number }) {
    this.stopPicker();
    const elementMeta = { ...extractElementMeta(target), clickPoint };
    if (findElement(elementMeta).element !== target) {
      this.saveRepair('failed');
      return;
    }
    await waitForPaint();
    if (!this.repairing) return;
    await sendMessage('guideMeRepairStep', { stepId: step.id, elementMeta }).catch((err) => {
      logger.warn('Failed to repair guide me step', err);
      this.saveRepair('failed');
    });
  }

  private saveRepair(repair: 'failed' | null) {
    setRepair(repair).catch((err) => logger.warn('Failed to update the guide me repair', err));
  }

  private stopPicker() {
    this.picker?.stop();
    this.picker = null;
  }

  private endRepair() {
    this.repairing = false;
    this.stopPicker();
  }

  private async checkForActiveSession() {
    const data = await browser.storage.local.get([SESSION_KEY, STEP_KEY, MANUAL_KEY]);
    const session = data[SESSION_KEY] as GuideMeSession | null;
    const step = data[STEP_KEY] as Step | null;
    if (session?.active && step) {
      this.showStep(step, session.activeStepIndex, data[MANUAL_KEY] === true);
    }
  }

  private async onStorageChange() {
    const data = await browser.storage.local.get([SESSION_KEY, STEP_KEY, MANUAL_KEY]);
    const session = data[SESSION_KEY] as GuideMeSession | null;
    const step = data[STEP_KEY] as Step | null;

    if (!session?.active || !step) {
      this.currentStep = null;
      this.endRepair();
      this.stopWatching();
      this.removeActionDetection();
      this.destroyOverlay();
      return;
    }

    this.showStep(step, session.activeStepIndex, data[MANUAL_KEY] === true);
  }

  private showStep(step: Step, stepIndex: number, requiresManual: boolean) {
    this.removeActionDetection();
    this.destroyOverlay();
    this.stopWatching();
    this.currentStepIndex = stepIndex;
    this.currentStep = step;

    const meta = step.elementMeta;
    if (!meta || requiresManual) {
      this.setBlocked(stepIndex);
      return;
    }

    let attempts = 0;
    const attach = () => {
      if (document.hidden) return;
      const { element } = findElement(meta);
      if (!element) {
        attempts += 1;
        if (attempts === MAX_RETRIES) this.setBlocked(stepIndex);
        return;
      }
      this.stopWatching();
      this.setBlocked(null);
      this.overlay = new GuideMeOverlay();
      this.overlay.show(step.description, stepIndex + 1, element);
      this.setupActionDetection(step, element);
    };

    attach();
    if (!this.overlay) this.watchTimer = setInterval(attach, RETRY_INTERVAL_MS);
  }

  private setBlocked(stepIndex: number | null) {
    browser.storage.local
      .set({ [BLOCKED_KEY]: stepIndex })
      .catch((err) => logger.warn('Failed to flag guide me roadblock', err));
  }

  private stopWatching() {
    if (this.watchTimer) clearInterval(this.watchTimer);
    this.watchTimer = null;
  }

  private setupActionDetection(step: Step, target: HTMLElement) {
    this.currentTarget = target;

    if (step.action === 'input') {
      const host = target.closest('[contenteditable]');
      if (host instanceof HTMLElement && host.getAttribute('contenteditable') !== 'false') {
        const typedBefore = host.textContent ?? '';
        this.currentTarget = host;
        this.actionHandler = (event) => {
          const next = (event as FocusEvent).relatedTarget;
          if (next instanceof Node && host.contains(next)) return;
          if ((host.textContent ?? '') !== typedBefore) this.advanceStep();
        };
        this.actionEvent = 'focusout';
        host.addEventListener('focusout', this.actionHandler);
        return;
      }
      this.actionHandler = () => this.advanceStep();
      this.actionEvent = 'change';
      target.addEventListener('change', this.actionHandler, { once: true });
      return;
    }

    this.actionHandler = () => this.advanceStep();
    this.actionEvent = 'click';
    target.addEventListener('click', this.actionHandler, { once: true });
  }

  private advanceStep() {
    sendMessage('guideMeStepCompleted', { stepIndex: this.currentStepIndex }).catch((err) =>
      logger.warn('Failed to advance guide me step', err),
    );
  }

  private removeActionDetection() {
    if (this.actionHandler && this.currentTarget) {
      this.currentTarget.removeEventListener(this.actionEvent, this.actionHandler);
    }
    this.actionHandler = null;
    this.currentTarget = null;
  }

  private destroyOverlay() {
    this.overlay?.destroy();
    this.overlay = null;
  }
}
