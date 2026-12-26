/**
 * Auto-escaping HTML templates. Page state can hold text written by the visitor, the
 * model or a partner site, so it must never reach innerHTML unescaped: a script running
 * on the page could read the visitor's BYOK key.
 */

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

class SafeHtml {
  constructor(markup) {
    this.markup = markup;
  }

  toString() {
    return this.markup;
  }
}

function render(value) {
  if (value instanceof SafeHtml) return value.markup;
  if (Array.isArray(value)) return value.map(render).join('');
  return escapeHtml(value);
}

/**
 * Tagged template that escapes every interpolated value, except nested html`...` results
 * and arrays of them. Do not .join('') a nested array: that turns it back into plain text.
 */
export function html(strings, ...values) {
  return new SafeHtml(
    strings.reduce((out, part, i) => out + part + (i < values.length ? render(values[i]) : ''), '')
  );
}

/** Returns an http(s) URL unchanged, or "#" for anything else, such as javascript: links. */
export function safeUrl(value) {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:' ? String(value) : '#';
  } catch {
    return '#';
  }
}
