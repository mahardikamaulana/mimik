import { CONTENT_BOTTOM_MM, HEAD_BAND_MM, PAGE_MARGIN_MM, STEP_TOP_MM } from '@/core/export/page';

const PREVIEW_CSS = `
  html { background: #3F3F46; }
  body {
    background: #3F3F46 !important;
    max-width: none !important;
    margin: 0 !important;
    padding: 22px 0 34px !important;
  }
  .mimik-sheets { display: flex; flex-direction: column; align-items: center; gap: 18px; }
  .mimik-sheet {
    width: 210mm;
    height: 297mm;
    background: #fff;
    box-shadow: 0 6px 22px rgba(0, 0, 0, 0.45);
    position: relative;
    overflow: hidden;
    flex-shrink: 0;
  }
  .mimik-sheet-body {
    padding: ${STEP_TOP_MM}mm ${PAGE_MARGIN_MM}mm 0;
    height: ${CONTENT_BOTTOM_MM}mm;
    overflow: hidden;
  }
  .mimik-sheet-body.mimik-sheet-cover { padding-top: ${PAGE_MARGIN_MM}mm; }
  .mimik-sheet-head {
    position: absolute;
    left: ${PAGE_MARGIN_MM}mm;
    right: ${PAGE_MARGIN_MM}mm;
    top: ${PAGE_MARGIN_MM}mm;
    height: ${HEAD_BAND_MM}mm;
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 11px;
    font-weight: 700;
    color: #1E1B4B;
    border-bottom: 1px solid #E5E7EB;
    overflow: hidden;
    white-space: nowrap;
  }
  .mimik-sheet-head .mimik-head-title { overflow: hidden; text-overflow: ellipsis; }
  .mimik-sheet-head img {
    width: 18mm;
    height: 5mm;
    object-fit: contain;
    object-position: right center;
    margin-left: auto;
  }
  .mimik-sheet-foot {
    position: absolute;
    left: ${PAGE_MARGIN_MM}mm;
    right: ${PAGE_MARGIN_MM}mm;
    bottom: 11mm;
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 11px;
    color: #6B7280;
    border-top: 1px solid #E5E7EB;
    padding-top: 7px;
  }
  .mimik-sheet-foot .mimik-page { margin-left: auto; }
  .mimik-sheet-body > *:last-child { margin-bottom: 0 !important; }
  .mimik-sheet-body header { margin-bottom: 34px !important; }
`;

export function withPreviewStyles(exportHtml: string): string {
  return exportHtml.replace('</head>', `<style id="mimik-preview">${PREVIEW_CSS}</style>\n</head>`);
}

const overflows = (sheet: HTMLElement) => sheet.scrollHeight > sheet.clientHeight;

function continueRows(block: HTMLElement, sheet: HTMLElement): HTMLElement | null {
  const list = block.querySelector('[data-rows]');
  if (!list) return null;
  const rest = block.cloneNode(false) as HTMLElement;
  const restList = list.cloneNode(false) as HTMLElement;
  rest.appendChild(restList);
  while (overflows(sheet) && list.lastElementChild) restList.prepend(list.lastElementChild);
  if (list.children.length === 0) {
    list.append(...restList.children);
    return null;
  }
  if (list.tagName === 'OL') {
    const first = Number(list.getAttribute('start') ?? 1);
    restList.setAttribute('start', String(first + list.children.length));
  }
  return rest;
}

export function paginatePreview(doc: Document): number {
  const body = doc.body;
  if (!body || body.querySelector('.mimik-sheets')) return 0;

  for (const link of doc.querySelectorAll('a[href^="#"]')) {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      doc.getElementById(link.getAttribute('href')!.slice(1))?.scrollIntoView({ behavior: 'smooth' });
    });
  }

  const blocks: HTMLElement[] = [];
  let footer: HTMLElement | null = null;
  let header: HTMLElement | null = null;

  for (const node of Array.from(body.children)) {
    if (!(node instanceof doc.defaultView!.HTMLElement)) continue;
    if (node.tagName === 'SCRIPT' || node.tagName === 'STYLE') continue;
    if (node.hasAttribute('data-doc-footer')) footer = node;
    else if (node.hasAttribute('data-doc-header')) header = node;
    else blocks.push(node);
  }

  for (const node of blocks) node.remove();
  footer?.remove();
  header?.remove();

  const headTitle = header?.querySelector('h1')?.textContent ?? doc.title;
  const headLogo = header?.querySelector('img') ?? null;

  const stack = doc.createElement('div');
  stack.className = 'mimik-sheets';
  body.appendChild(stack);

  const bodies: HTMLElement[] = [];
  const addSheet = () => {
    const sheet = doc.createElement('div');
    sheet.className = 'mimik-sheet';
    const inner = doc.createElement('div');
    inner.className = 'mimik-sheet-body';
    sheet.appendChild(inner);
    stack.appendChild(sheet);
    bodies.push(inner);
    return inner;
  };

  let current = addSheet();
  let pageDone = false;
  for (const block of blocks) {
    if (block.hasAttribute('data-cover')) {
      current.classList.add('mimik-sheet-cover');
      current.appendChild(block);
      pageDone = true;
      continue;
    }
    const ownPage = block.hasAttribute('data-own-page');
    if (!block.hasAttribute('data-front')) {
      if ((pageDone || ownPage) && current.children.length > 0) current = addSheet();
      pageDone = ownPage;
    }
    current.appendChild(block);
    let part = block;
    while (overflows(current)) {
      const rest = continueRows(part, current);
      if (!rest && current.children.length === 1) break;
      const titles: Element[] = [];
      for (let above = part.previousElementSibling; !rest && above; above = above.previousElementSibling) {
        if (above.getAttribute('data-block') !== 'heading') break;
        titles.unshift(above);
      }
      if (titles.length === current.children.length - 1) titles.length = 0;
      if (rest) part = rest;
      current = addSheet();
      current.append(...titles, part);
    }
  }

  const last = bodies[bodies.length - 1];
  if (bodies.length > 1 && last?.children.length === 0) {
    last.parentElement?.remove();
    bodies.pop();
  }

  bodies.forEach((inner, index) => {
    if (!inner.classList.contains('mimik-sheet-cover')) {
      const head = doc.createElement('div');
      head.className = 'mimik-sheet-head';
      const title = doc.createElement('span');
      title.className = 'mimik-head-title';
      title.textContent = headTitle;
      head.appendChild(title);
      if (headLogo) head.appendChild(headLogo.cloneNode(true));
      inner.parentElement?.appendChild(head);
    }

    const foot = doc.createElement('div');
    foot.className = 'mimik-sheet-foot';
    if (footer) {
      for (const span of Array.from(footer.children)) foot.appendChild(span.cloneNode(true));
    }
    const page = doc.createElement('span');
    page.className = 'mimik-page';
    page.textContent = `${index + 1} / ${bodies.length}`;
    foot.appendChild(page);
    inner.parentElement?.appendChild(foot);
  });

  return bodies.length;
}
