// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { extractDOMContext, serializeDOMContext } from '../context';

function targetName(html: string): string | null {
  document.body.innerHTML = html;
  return extractDOMContext(document.getElementById('target')!, 'click').target.name;
}

describe('extractDOMContext target name', () => {
  it('drops a glyph glued to the label', () => {
    expect(targetName('<div id="target" tabindex="9"><span>✓</span><span>Save</span></div>')).toBe('Save');
  });

  it('falls back to the tooltip when the only text is an icon', () => {
    expect(targetName('<div id="target" tabindex="-1" title="Print list">▤</div>')).toBe('Print list');
  });

  it('falls back to the tooltip when the text carries no letters or digits', () => {
    expect(targetName('<div id="target" tabindex="-1" title="More actions">⋯</div>')).toBe('More actions');
  });

  it('keeps symbols that are part of the label', () => {
    expect(targetName('<button id="target">C++</button>')).toBe('C++');
  });

  it('leaves out text hidden from assistive technology', () => {
    expect(targetName('<button id="target"><span aria-hidden="true">save</span>Save draft</button>')).toBe(
      'Save draft',
    );
  });

  it('keeps punctuation that belongs to the label', () => {
    expect(targetName('<div id="target" role="menuitem">Open…</div>')).toBe('Open…');
  });
});

describe('serializeDOMContext', () => {
  it('calls a secondary-button click a right-click', () => {
    document.body.innerHTML = '<button id="target">Open</button>';
    const ctx = extractDOMContext(document.getElementById('target')!, 'auxclick');
    expect(serializeDOMContext(ctx)).toContain('→ Target: button "Open" (right-click)');
  });
});

describe('a capture of the whole page', () => {
  function shown(html: string): string {
    document.body.innerHTML = html;
    for (const el of document.querySelectorAll('input')) {
      const top = el.hasAttribute('data-below') ? innerHeight + 50 : 10;
      el.getBoundingClientRect = () => new DOMRect(10, top, 100, 20);
    }
    return serializeDOMContext(extractDOMContext(document.body, 'capture'));
  }

  it('lists the fields on screen with their values, and says nothing was clicked', () => {
    const text = shown(
      '<label for="a">Sales Price<sup>?</sup></label><input id="a" value="15.000"><label for="b">Notes</label><input id="b" data-below>',
    );
    expect(text).toContain('On screen: input "Sales Price" [value=15.000]\n');
    expect(text).toContain('nothing was clicked');
  });

  it('never carries a password or a blurred value', () => {
    const text = shown(
      '<input type="password" aria-label="Password" value="hunter2"><div data-mimik-redact><input aria-label="Email" value="ada@example.com"></div>',
    );
    expect(text).toContain('"Email" [***]');
    expect(text).not.toMatch(/hunter2|ada@example/);
  });
});
