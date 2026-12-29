import { jsPDF } from 'jspdf';
import { i18n } from '@/core/env';
import { fitLogo, loadBranding } from '@/core/export/branding';
import { type ExportOptions, IMAGE_SCALE_FACTORS, loadExportOptions } from '@/core/export/options';
import { CONTENT_BOTTOM_MM, HEAD_BAND_MM, PAGE_MARGIN_MM, STEP_TOP_MM } from '@/core/export/page';
import { measurer, needsRaster, rasterize, symbolRuns, wrap } from '@/core/export/pdf-text';
import { guideSections } from '@/core/export/sections';
import { SYMBOL_FONT } from '@/core/export/symbol-font';
import {
  blobToDataUrl,
  clampLines,
  containFit,
  extractDomain,
  fitImage,
  formatDate,
  LEAD_FONT_PX,
  LEAD_LINE_RATIO,
  LEAD_MARGIN_PX,
  MAX_DESC_LINES,
  MAX_LEAD_LINES,
  MAX_TITLE_LINES,
  pxToMm,
  stepContext,
} from '@/core/export/utils';
import { actionSteps, calloutAccent, isBlock, stepNumbers, tint } from '@/core/guides/blocks';
import { expectedResultLine } from '@/core/guides/expected-result-line';
import type { GlossaryEntry, Guide, Screenshot, Step } from '@/core/guides/types';
import { logger } from '@/core/logger';
import { hexToRgb } from '@/core/screenshot/color';
import { dominantRatio, resolveViewport } from '@/core/screenshot/geometry';
import { renderScreenshot } from '@/core/screenshot/render';

const JPEG_QUALITY = 0.85;

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = PAGE_MARGIN_MM;
const CONTENT_W = PAGE_W - MARGIN * 2;
const NUM_COL = 22;
const COL_GAP = 8;
const TEXT_COL = CONTENT_W - NUM_COL - COL_GAP;
const TEXT_X = MARGIN + NUM_COL + COL_GAP;
const RIGHT = PAGE_W - MARGIN;
const FOOTER_Y = PAGE_H - 24;
const HEAD_BOTTOM = MARGIN + HEAD_BAND_MM;
const STEP_TOP = STEP_TOP_MM;
const STEP_GAP = 13;
const LOGO_MAX_W = 34;
const LOGO_MAX_H = 15;
const HEAD_LOGO_W = 18;
const HEAD_LOGO_H = 5;
const COVER_RULE_GAP = 8;
const TITLE_LINE_H = 11;
const TEXT_LINE_H = 5;
const EXPECTED_SIZE = 10;
const EXPECTED_BASELINE = 6;
const LEAD_SIZE = (LEAD_FONT_PX * 72) / 96;
const LEAD_LINE_H = pxToMm(LEAD_FONT_PX * LEAD_LINE_RATIO);
const LEAD_BASELINE = 4;
const LEAD_GAP = pxToMm(LEAD_MARGIN_PX) + LEAD_LINE_H - LEAD_BASELINE;
const META_COL_W = 43;
const META_DROP = 9;
const META_NUM_SIZE = 30;
const META_VALUE_SIZE = 11;
const META_CAP_RATIO = 0.7;
const META_VALUE_LIFT = (((META_NUM_SIZE - META_VALUE_SIZE) * META_CAP_RATIO) / 72) * 25.4 * 0.5;
const BLOCK_GAP = 9;
const HEADING_SIZE = 14;
const HEADING_LINE_H = 6.5;
const HEADING_BASELINE = 5;
const HEADING_RULE_GAP = 3.2;
const CONTENTS_SIZE = 11;
const CONTENTS_LINE_H = 5;
const CONTENTS_ROW_GAP = 2.5;
const CONTENTS_ASCENT = 4;
const CONTENTS_PAGE_COL = 14;
const COVER_FRONT_GAP = 16;
const TERM_COL = 50;
const CALLOUT_SIZE = 11;
const CALLOUT_LINE_H = 5;
const CALLOUT_BASELINE = 4;
const CALLOUT_PAD_X = 5;
const CALLOUT_PAD_Y = 4;
const CALLOUT_BAR_W = 2;
const CALLOUT_RADIUS = 2;

const INK: [number, number, number] = [30, 27, 75];
const MUTED: [number, number, number] = [107, 114, 128];
const HAIR: [number, number, number] = [229, 231, 235];
const PAPER: [number, number, number] = [255, 255, 255];

type Rgb = readonly [number, number, number];

const SYMBOL_FILE = 'mimik-symbols.ttf';
const SYMBOL_FAMILY = 'MimikSymbols';
const symbolFontState = new WeakMap<jsPDF, boolean>();

function symbolFontReady(doc: jsPDF): boolean {
  const known = symbolFontState.get(doc);
  if (known !== undefined) return known;
  const previous = doc.getFont();
  let ready = false;
  try {
    doc.addFileToVFS(SYMBOL_FILE, SYMBOL_FONT);
    doc.addFont(SYMBOL_FILE, SYMBOL_FAMILY, 'normal');
    doc.setFont(SYMBOL_FAMILY, 'normal');
    ready = Number.isFinite(doc.getTextWidth('\u2318'));
  } catch (err) {
    logger.warn('PDF: the symbol font did not load, falling back to rasterised glyphs', err);
    ready = false;
  }
  doc.setFont(previous.fontName, previous.fontStyle);
  symbolFontState.set(doc, ready);
  return ready;
}

function hasSymbols(text: string): boolean {
  return symbolRuns(text).some((run) => run.symbol);
}

function needsPicture(doc: jsPDF, text: string): boolean {
  if (needsRaster(text)) return true;
  return hasSymbols(text) && !symbolFontReady(doc);
}

function mixedWidth(doc: jsPDF, text: string, bold: boolean): number {
  let total = 0;
  for (const run of symbolRuns(text)) {
    doc.setFont(run.symbol ? SYMBOL_FAMILY : 'helvetica', run.symbol ? 'normal' : bold ? 'bold' : 'normal');
    total += doc.getTextWidth(run.text);
  }
  doc.setFont('helvetica', bold ? 'bold' : 'normal');
  return total;
}

function splitFor(doc: jsPDF, text: string, maxWidth: number, size: number, bold: boolean): string[] {
  if (needsPicture(doc, text)) {
    const measure = measurer(size, bold);
    return measure ? wrap(text, maxWidth, measure) : doc.splitTextToSize(text, maxWidth);
  }
  if (!hasSymbols(text)) return doc.splitTextToSize(text, maxWidth);
  doc.setFontSize(size);
  return wrap(text, maxWidth, (part) => mixedWidth(doc, part, bold));
}

function widthOf(doc: jsPDF, text: string, size: number, bold: boolean): number {
  if (needsPicture(doc, text)) return measurer(size, bold)?.(text) ?? doc.getTextWidth(text);
  if (!hasSymbols(text)) return doc.getTextWidth(text);
  doc.setFontSize(size);
  return mixedWidth(doc, text, bold);
}

function writeLines(
  doc: jsPDF,
  lines: string[],
  x: number,
  baseline: number,
  size: number,
  bold: boolean,
  color: Rgb,
  lineHeight: number,
): void {
  doc.setFontSize(size);
  doc.setFont('helvetica', bold ? 'bold' : 'normal');
  doc.setTextColor(color[0], color[1], color[2]);
  const raster = lines.some((line) => needsPicture(doc, line))
    ? rasterize(lines, size, bold, lineHeight, `rgb(${color[0]},${color[1]},${color[2]})`)
    : null;
  if (raster) {
    try {
      doc.addImage(raster.dataUrl, 'PNG', x, baseline - raster.ascent, raster.width, raster.height);
      return;
    } catch (err) {
      logger.warn('PDF: failed to draw rasterised text, falling back to the base font', err);
    }
  }
  if (!lines.some(hasSymbols) || !symbolFontReady(doc)) {
    doc.text(lines, x, baseline);
    return;
  }
  const step = doc.getLineHeight() / doc.internal.scaleFactor;
  lines.forEach((line, index) => {
    let cursor = x;
    for (const run of symbolRuns(line)) {
      doc.setFont(run.symbol ? SYMBOL_FAMILY : 'helvetica', run.symbol ? 'normal' : bold ? 'bold' : 'normal');
      doc.text(run.text, cursor, baseline + index * step);
      cursor += doc.getTextWidth(run.text);
    }
  });
  doc.setFont('helvetica', bold ? 'bold' : 'normal');
}

export async function exportGuideAsPDF(
  guide: Guide,
  steps: Step[],
  screenshots: Map<string, Screenshot>,
  options?: ExportOptions,
): Promise<Blob> {
  const opts = options ?? (await loadExportOptions());
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const actions = actionSteps(steps);
  const numbers = stepNumbers(steps);
  const domain = extractDomain(steps);
  const brand = await loadBranding();
  const accent = hexToRgb(brand.accent) ?? [30, 27, 75];
  const logo = brand.logo ? fitLogo(brand.logo, LOGO_MAX_W, LOGO_MAX_H) : null;
  const headLogo = !opts.cover && brand.logo ? fitLogo(brand.logo, HEAD_LOGO_W, HEAD_LOGO_H) : null;
  const headRight = headLogo ? RIGHT - headLogo.width - 4 : RIGHT;
  const imgWidth = TEXT_COL * IMAGE_SCALE_FACTORS[opts.imageScale];
  const frameRatio = dominantRatio(screenshots);
  let coverBottom = 0;
  if (opts.cover) {
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...MUTED);
    doc.text(i18n.t('export.guideLabel'), MARGIN, MARGIN + 4, { charSpace: 0.6 });

    doc.setFontSize(30);
    doc.setTextColor(...INK);
    const titleLines = clampLines(splitFor(doc, guide.title, CONTENT_W * 0.82, 30, true), MAX_TITLE_LINES);
    writeLines(doc, titleLines, MARGIN, MARGIN + 26, 30, true, INK, TITLE_LINE_H);

    const titleBottom = MARGIN + 26 + (titleLines.length - 1) * TITLE_LINE_H;
    if (brand.logo && logo) {
      try {
        doc.addImage(brand.logo.dataUrl, 'PNG', RIGHT - logo.width, titleBottom - logo.height, logo.width, logo.height);
      } catch (err) {
        logger.warn('PDF: failed to draw brand logo', err);
      }
    }

    let y = titleBottom + COVER_RULE_GAP;
    if (guide.description) {
      doc.setFontSize(11);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...MUTED);
      const descLines = clampLines(splitFor(doc, guide.description, CONTENT_W * 0.7, 11, false), MAX_DESC_LINES);
      writeLines(doc, descLines, MARGIN, y + 4, 11, false, MUTED, 5);
      y += 4 + (descLines.length - 1) * 5 + COVER_RULE_GAP;
    }

    doc.setDrawColor(...INK);
    doc.setLineWidth(0.4);
    doc.line(MARGIN, y, RIGHT, y);

    const yLabel = y + 12;
    const yValue = yLabel + META_DROP;
    const drawLabel = (text: string, x: number) => {
      doc.setFontSize(7.5);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...MUTED);
      doc.text(text, x, yLabel, { charSpace: 0.4 });
    };

    coverBottom = yValue + COVER_FRONT_GAP;
    const yText = yValue - META_VALUE_LIFT;

    drawLabel(i18n.t('export.steps').toUpperCase(), MARGIN);
    doc.setFontSize(META_NUM_SIZE);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...accent);
    doc.text(String(actions.length).padStart(2, '0'), MARGIN, yValue);

    drawLabel(i18n.t('export.created').toUpperCase(), MARGIN + META_COL_W);
    doc.setFontSize(META_VALUE_SIZE);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...INK);
    doc.text(formatDate(guide.createdAt), MARGIN + META_COL_W, yText);

    if (domain) {
      const x = MARGIN + META_COL_W * 2;
      drawLabel(i18n.t('export.source').toUpperCase(), x);
      doc.setFontSize(META_VALUE_SIZE);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...accent);
      doc.textWithLink(domain, x, yText, { url: `https://${domain}` });
    }
  }
  const pageSteps: number[][] = [];
  const coverPages = opts.cover ? 1 : 0;

  const startStepPage = () => {
    if (coverPages > 0 || pageSteps.length > 0) doc.addPage();
    pageSteps.push([]);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...INK);
    writeLines(doc, [splitFor(doc, guide.title, CONTENT_W * 0.7, 8, true)[0]!], MARGIN, MARGIN + 3, 8, true, INK, 3);
    if (brand.logo && headLogo) {
      try {
        doc.addImage(
          brand.logo.dataUrl,
          'PNG',
          RIGHT - headLogo.width,
          MARGIN + (HEAD_BOTTOM - MARGIN - headLogo.height) / 2,
          headLogo.width,
          headLogo.height,
        );
      } catch (err) {
        logger.warn('PDF: failed to draw brand logo in running head', err);
      }
    }
    doc.setDrawColor(...HAIR);
    doc.setLineWidth(0.3);
    doc.line(MARGIN, HEAD_BOTTOM, RIGHT, HEAD_BOTTOM);
    return STEP_TOP;
  };

  let sy = opts.cover ? coverBottom : startStepPage();

  if (!opts.cover && guide.description) {
    doc.setFontSize(LEAD_SIZE);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...MUTED);
    const leadLines = clampLines(splitFor(doc, guide.description, CONTENT_W * 0.8, LEAD_SIZE, false), MAX_LEAD_LINES);
    writeLines(doc, leadLines, MARGIN, sy + LEAD_BASELINE, LEAD_SIZE, false, MUTED, LEAD_LINE_H);
    sy += LEAD_BASELINE + (leadLines.length - 1) * LEAD_LINE_H + LEAD_GAP;
  }

  const contentsRows: { stepId: string; page: number; top: number; height: number }[] = [];
  const sectionAt = new Map<string, { page: number; top: number }>();
  const sections = guideSections(steps);
  if (sections.length > 0) {
    doc.setFontSize(HEADING_SIZE);
    doc.setFont('helvetica', 'bold');
    writeLines(doc, [i18n.t('outline.title')], MARGIN, sy + HEADING_BASELINE, HEADING_SIZE, true, INK, HEADING_LINE_H);
    sy += HEADING_BASELINE + HEADING_RULE_GAP + CONTENTS_ROW_GAP;
    for (const [index, { stepId, title }] of sections.entries()) {
      doc.setFontSize(CONTENTS_SIZE);
      doc.setFont('helvetica', 'normal');
      const lines = splitFor(doc, `${index + 1}. ${title}`, CONTENT_W - CONTENTS_PAGE_COL, CONTENTS_SIZE, false);
      const height = lines.length * CONTENTS_LINE_H;
      if (sy + height > CONTENT_BOTTOM_MM) sy = startStepPage();
      writeLines(doc, lines, MARGIN, sy + CONTENTS_ASCENT, CONTENTS_SIZE, false, accent, CONTENTS_LINE_H);
      doc.setDrawColor(...accent);
      doc.setLineWidth(0.2);
      for (const [row, line] of lines.entries()) {
        const underline = sy + CONTENTS_ASCENT + row * CONTENTS_LINE_H + 0.9;
        doc.line(MARGIN, underline, MARGIN + widthOf(doc, line, CONTENTS_SIZE, false), underline);
      }
      contentsRows.push({ stepId, page: doc.getNumberOfPages(), top: sy, height });
      sy += height + CONTENTS_ROW_GAP;
    }
    sy += BLOCK_GAP;
  }
  if (guide.glossary?.length) {
    drawGlossary(doc, guide.glossary, opts.cover || sy > STEP_TOP ? startStepPage() : sy, startStepPage);
  }
  if (opts.cover || guide.glossary?.length) sy = startStepPage();

  const layoutStep = (step: Step, headingRoom: number, shown = true) => {
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    const descLines = splitFor(doc, step.description, TEXT_COL, 11, true);

    const expected = expectedResultLine(step);
    doc.setFontSize(EXPECTED_SIZE);
    doc.setFont('helvetica', 'normal');
    const expectedLines = expected ? splitFor(doc, expected, TEXT_COL, EXPECTED_SIZE, false) : [];
    const expectedH = expected ? EXPECTED_BASELINE + (expectedLines.length - 1) * TEXT_LINE_H : 0;

    const textOverhead = 6 + descLines.length * TEXT_LINE_H + 4 + expectedH;
    const screenshot = opts.screenshots && shown ? screenshots.get(step.id) : undefined;
    let frame = { width: imgWidth, height: 0 };
    let img = { width: 0, height: 0, x: 0, y: 0 };
    if (screenshot) {
      const viewport = resolveViewport(screenshot);
      const ratio = frameRatio ?? viewport.width / viewport.height;
      const room = CONTENT_BOTTOM_MM - STEP_TOP - textOverhead;
      frame = fitImage(imgWidth, imgWidth / ratio, headingRoom < room / 2 ? room - headingRoom : room);
      img = containFit(viewport.width, viewport.height, frame.width, frame.height);
    }
    const height = textOverhead - TEXT_LINE_H + frame.height;
    return { descLines, expectedLines, expectedH, screenshot, frame, img, height };
  };

  const heightWithNext = (from: number) => {
    let height = 0;
    let index = from;
    while (steps[index]?.blockType === 'heading') {
      height += layoutHeading(doc, steps[index]!).height + BLOCK_GAP;
      index += 1;
    }
    const next = steps[index];
    if (!next) return height - BLOCK_GAP;
    return height + (isBlock(next) ? layoutCallout(doc, next).height : layoutStep(next, height).height);
  };

  let headingRoom = 0;
  for (const [index, step] of steps.entries()) {
    if (isBlock(step)) {
      const together = step.blockType === 'heading' ? heightWithNext(index) : 0;
      if (sy > STEP_TOP && sy + together > CONTENT_BOTTOM_MM && STEP_TOP + together <= CONTENT_BOTTOM_MM) {
        sy = startStepPage();
      }
      const drawn = drawBlock(doc, step, sy, startStepPage);
      headingRoom = step.blockType === 'heading' ? headingRoom + drawn.next - drawn.top : 0;
      sectionAt.set(step.id, { page: doc.getNumberOfPages(), top: drawn.top });
      sy = drawn.next;
      continue;
    }
    const stepNum = String(numbers.get(step.id) ?? 0).padStart(2, '0');

    let layout = layoutStep(step, headingRoom);
    let imgDataUrl: string | null = null;
    const { screenshot } = layout;
    if (screenshot) {
      try {
        const rendered = await renderScreenshot(screenshot, { format: 'image/jpeg', quality: JPEG_QUALITY });
        imgDataUrl = await blobToDataUrl(rendered);
      } catch (err) {
        layout = layoutStep(step, headingRoom, false);
        logger.warn('PDF: failed to load screenshot for step', step.index, err);
      }
    }

    headingRoom = 0;
    const { descLines, expectedLines, expectedH, frame, img, height } = layout;
    if (sy + height > CONTENT_BOTTOM_MM && sy > STEP_TOP) {
      sy = startStepPage();
    }
    pageSteps[pageSteps.length - 1]!.push(numbers.get(step.id) ?? 0);

    doc.setFontSize(30);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...accent);
    doc.text(stepNum, MARGIN, sy + 8);

    doc.setDrawColor(...INK);
    doc.setLineWidth(0.3);
    doc.line(TEXT_X, sy, RIGHT, sy);

    writeLines(doc, descLines, TEXT_X, sy + 6, 11, true, INK, TEXT_LINE_H);

    let ux = TEXT_X + widthOf(doc, descLines[descLines.length - 1]!, 11, true);
    let uy = sy + 6 + (descLines.length - 1) * 5;

    const stepCtx = opts.stepUrls ? stepContext(step, 64) : null;
    if (stepCtx) {
      const label = stepCtx.label;
      doc.setFontSize(9);
      doc.setFont('helvetica', 'normal');
      const sep = '   ·   ';
      const sepW = doc.getTextWidth(sep);
      const urlW = doc.getTextWidth(label);
      if (ux + sepW + urlW > RIGHT) {
        ux = TEXT_X;
        uy += 5;
      } else {
        doc.setTextColor(...MUTED);
        doc.text(sep, ux, uy);
        ux += sepW;
      }
      doc.setTextColor(...accent);
      if (stepCtx.href) {
        doc.textWithLink(label, ux, uy, { url: stepCtx.href });
        doc.setDrawColor(...accent);
        doc.setLineWidth(0.2);
        doc.line(ux, uy + 0.9, ux + urlW, uy + 0.9);
      } else {
        doc.text(label, ux, uy);
      }
    }

    let iy = uy + 4;
    if (imgDataUrl) {
      doc.addImage(imgDataUrl, 'JPEG', TEXT_X + img.x, iy + img.y, img.width, img.height);
      const altText = screenshot?.edits?.alt || i18n.t('export.stepLabel', [stepNum]);
      doc.text(doc.splitTextToSize(altText, frame.width), TEXT_X, iy + 4, { renderingMode: 'invisible' });
      iy += frame.height;
    }
    if (expectedLines.length > 0) {
      writeLines(doc, expectedLines, TEXT_X, iy + EXPECTED_BASELINE, EXPECTED_SIZE, false, INK, TEXT_LINE_H);
    }
    sy = iy + expectedH + STEP_GAP;
  }
  for (const { stepId, page, top, height } of contentsRows) {
    const target = sectionAt.get(stepId)!;
    doc.setPage(page);
    doc.setFontSize(CONTENTS_SIZE);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...accent);
    doc.text(String(target.page), RIGHT, top + CONTENTS_ASCENT, { align: 'right' });
    doc.link(MARGIN, top, CONTENT_W, height, { pageNumber: target.page, magFactor: 'XYZ', top: target.top });
  }
  const totalPages = doc.getNumberOfPages();
  const attribution = brand.attribution ? i18n.t('export.madeWith') : '';
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...MUTED);

    const onPage = pageSteps[p - 1 - coverPages];
    if (onPage?.length) {
      const range =
        onPage.length > 1
          ? i18n.t('export.stepsRange', [String(onPage[0]), String(onPage[onPage.length - 1]), String(actions.length)])
          : i18n.t('export.stepOf', [String(onPage[0]), String(actions.length)]);
      doc.text(range, headRight, MARGIN + 3, { align: 'right' });
    }

    doc.setDrawColor(...HAIR);
    doc.setLineWidth(0.3);
    doc.line(MARGIN, FOOTER_Y, RIGHT, FOOTER_Y);
    const fy = FOOTER_Y + 4;
    if (brand.footer) writeLines(doc, [brand.footer], MARGIN, fy, 8, false, MUTED, 3);
    if (attribution) doc.text(attribution, PAGE_W / 2, fy, { align: 'center' });
    doc.text(`${p} / ${totalPages}`, RIGHT, fy, { align: 'right' });
  }

  return doc.output('blob');
}

function drawGlossary(doc: jsPDF, entries: GlossaryEntry[], y: number, nextPage: () => number): void {
  const title = i18n.t('guide.glossary');
  writeLines(doc, [title], MARGIN, y + HEADING_BASELINE, HEADING_SIZE, true, INK, HEADING_LINE_H);
  let sy = y + HEADING_BASELINE + HEADING_RULE_GAP + CONTENTS_ROW_GAP;
  for (const { term, meaning } of entries) {
    doc.setFontSize(CONTENTS_SIZE);
    doc.setFont('helvetica', 'bold');
    const terms = splitFor(doc, term, TERM_COL - COL_GAP, CONTENTS_SIZE, true);
    doc.setFont('helvetica', 'normal');
    const meanings = splitFor(doc, meaning, CONTENT_W - TERM_COL, CONTENTS_SIZE, false);
    const height = Math.max(terms.length, meanings.length) * CONTENTS_LINE_H;
    if (sy + height > CONTENT_BOTTOM_MM) sy = nextPage();
    const baseline = sy + CONTENTS_ASCENT;
    writeLines(doc, terms, MARGIN, baseline, CONTENTS_SIZE, true, INK, CONTENTS_LINE_H);
    writeLines(doc, meanings, MARGIN + TERM_COL, baseline, CONTENTS_SIZE, false, INK, CONTENTS_LINE_H);
    sy += height + CONTENTS_ROW_GAP;
  }
}

function layoutHeading(doc: jsPDF, step: Step): { lines: string[]; height: number } {
  doc.setFontSize(HEADING_SIZE);
  doc.setFont('helvetica', 'bold');
  const lines = splitFor(doc, step.description, CONTENT_W, HEADING_SIZE, true);
  return { lines, height: HEADING_BASELINE + (lines.length - 1) * HEADING_LINE_H + HEADING_RULE_GAP };
}

function layoutCallout(doc: jsPDF, step: Step): { lines: string[]; height: number } {
  doc.setFontSize(CALLOUT_SIZE);
  doc.setFont('helvetica', 'normal');
  const width = CONTENT_W - CALLOUT_BAR_W - CALLOUT_PAD_X * 2;
  const lines = splitFor(doc, step.description, width, CALLOUT_SIZE, false);
  return { lines, height: CALLOUT_PAD_Y * 2 + lines.length * CALLOUT_LINE_H };
}

function drawBlock(doc: jsPDF, step: Step, y: number, nextPage: () => number): { top: number; next: number } {
  if (step.blockType === 'heading') {
    const { lines, height: blockH } = layoutHeading(doc, step);
    let sy = y;
    if (sy + blockH > CONTENT_BOTTOM_MM && sy > STEP_TOP) sy = nextPage();
    writeLines(doc, lines, MARGIN, sy + HEADING_BASELINE, HEADING_SIZE, true, INK, HEADING_LINE_H);
    const ruleY = sy + blockH;
    doc.setDrawColor(...INK);
    doc.setLineWidth(0.3);
    doc.line(MARGIN, ruleY, RIGHT, ruleY);
    return { top: sy, next: ruleY + BLOCK_GAP };
  }

  const accent = calloutAccent(step);
  const bar = hexToRgb(accent) ?? INK;
  const fill = hexToRgb(tint(accent)) ?? PAPER;
  const textX = MARGIN + CALLOUT_BAR_W + CALLOUT_PAD_X;
  const { lines, height: boxH } = layoutCallout(doc, step);
  let sy = y;
  if (sy + boxH > CONTENT_BOTTOM_MM && sy > STEP_TOP) sy = nextPage();
  doc.setFillColor(...fill);
  doc.roundedRect(MARGIN, sy, CONTENT_W, boxH, CALLOUT_RADIUS, CALLOUT_RADIUS, 'F');
  doc.setFillColor(...bar);
  doc.rect(MARGIN, sy + CALLOUT_RADIUS, CALLOUT_BAR_W, boxH - CALLOUT_RADIUS * 2, 'F');
  writeLines(doc, lines, textX, sy + CALLOUT_PAD_Y + CALLOUT_BASELINE, CALLOUT_SIZE, false, INK, CALLOUT_LINE_H);
  return { top: sy, next: sy + boxH + BLOCK_GAP };
}
