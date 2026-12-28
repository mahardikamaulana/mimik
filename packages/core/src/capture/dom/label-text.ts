const READABLE = /[\p{L}\p{N}]/u;

export function labelText(label: HTMLElement, text = label.innerText ?? label.textContent ?? ''): string {
  let tidy = text.trim();
  const markers = [...label.querySelectorAll('*')]
    .filter((el) => el.children.length === 0)
    .map((el) => el.textContent?.trim() ?? '')
    .filter((mark) => mark !== '' && !READABLE.test(mark));
  for (const mark of markers.reverse()) {
    if (tidy.endsWith(mark)) tidy = tidy.slice(0, -mark.length).trim();
  }
  return tidy;
}
