import { logger } from '@mimik/core/logger';
import { type DOMContext, extractDOMContext } from '@/core/capture/dom/context';
import { extractElementMeta, type FrozenRect, freezeRect } from '@/core/capture/dom/element-meta';
import { getFieldLabel, getFieldValue, isRedactedField, isSensitiveField } from '@/core/capture/dom/element-utils';
import { locateFrame, placeInTab } from '@/core/capture/dom/frame-placement';
import type { CaptureSink } from '@/core/capture/sink';
import { buildFallbackDescription } from '@/core/capture/step-description';
import { typedTitle } from '@/core/capture/typed-title';
import { i18n } from '@/core/env';

export class InputSession {
  stepId: string | null = null;
  target: HTMLElement | null = null;
  closing = false;

  private guideId: string;
  private latest: { description: string; inputValue?: string } | null = null;
  private atEvent: FrozenRect | undefined;
  private typed = false;
  private context: DOMContext | undefined;

  constructor(
    guideId: string,
    private sink: CaptureSink,
  ) {
    this.guideId = guideId;
  }

  async start(target: HTMLElement, atEvent?: FrozenRect) {
    this.atEvent ??= atEvent;
    const placement = locateFrame();
    const elementMeta = extractElementMeta(target, atEvent);
    const res = await this.sink.captureStep({
      guideId: this.guideId,
      action: 'input',
      elementMeta: placeInTab(elementMeta, await placement),
      domContext: extractDOMContext(target, 'input'),
    });
    if ('stepId' in res) {
      this.stepId = res.stepId;
      this.target = target;
      this.latest ??= { description: buildFallbackDescription('click', elementMeta) };
      this.sendLatest();
    }
  }

  private sendLatest() {
    if (!this.stepId || !this.latest) return;
    this.sink
      .updateInputStep({ stepId: this.stepId, ...this.latest })
      .catch((err) => logger.warn('Failed to update input step', err));
  }

  update(target: HTMLElement) {
    this.typed = true;
    this.atEvent = freezeRect(target);
    const field = getFieldLabel(target);
    const label = field ?? i18n.t('steps.textField');
    if (isSensitiveField(target) || isRedactedField(target)) {
      const description = isSensitiveField(target) ? i18n.t('steps.typeSecret') : i18n.t('steps.typeInto', [label]);
      this.latest = { description };
      this.sendLatest();
      return;
    }
    const val = getFieldValue(target);
    const desc = val ? typedTitle(val, field) : i18n.t('steps.clearField', [label]);
    this.latest = { description: desc, inputValue: val || undefined };
    this.sendLatest();
  }

  settle() {
    if (!this.typed || !this.target?.isConnected) return;
    this.update(this.target);
    this.context = extractDOMContext(this.target, 'input');
  }

  async finalize() {
    if (!this.target || !this.stepId) return;
    const target = this.target;
    const stepId = this.stepId;
    const atEvent = this.atEvent;
    this.stepId = null;
    this.target = null;
    this.atEvent = undefined;
    const placement = locateFrame();
    const elementMeta = extractElementMeta(target, atEvent);
    const typed = this.typed;
    await this.sink.finalizeInputStep({
      stepId,
      elementMeta: placeInTab(elementMeta, await placement),
      domContext: this.context ?? extractDOMContext(target, typed ? 'input' : 'click'),
      typed,
    });
  }
}
