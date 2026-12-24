/** Turning untrusted email content into plain, bounded text. */

/** Drops characters a database or a mail header cannot hold, then cuts to size. */
export function clean(value: unknown, max: number): string {
  return String(value ?? '')
    .slice(0, max)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
    .replace(/\p{Surrogate}/gu, '');
}

/** Same, on one line. Used for names, subjects and file names. */
export function cleanLine(value: unknown, max: number): string {
  return clean(String(value ?? '').slice(0, max * 4).replace(/\s+/g, ' ').trim(), max);
}

const HIDDEN = new Set(['script', 'style', 'head', 'title', 'template', 'noscript', 'svg', 'iframe', 'object']);
const NEW_LINE = new Set(['br', 'p', 'div', 'tr', 'li', 'ul', 'ol', 'table', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'hr', 'section']);
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '…', bull: '•', copy: '©' };

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,6});/gi, (whole, name: string) => {
    if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? whole;
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

/**
 * HTML to plain text in one pass over the input, so a hostile email cannot make it slow.
 * Web links keep their address, because an interview link hidden behind "Join" would be lost otherwise.
 * The result is still untrusted text: show it as text, never as HTML.
 */
export function htmlToText(input: string): string {
  const html = input.slice(0, 500_000);
  const lower = html.toLowerCase();
  let out = '';
  let link = '';
  let linkStart = 0;
  let i = 0;

  while (i < html.length) {
    const open = html.indexOf('<', i);
    if (open < 0) {
      out += decode(html.slice(i).replace(/\s+/g, ' '));
      break;
    }
    out += decode(html.slice(i, open).replace(/\s+/g, ' '));
    if (lower.startsWith('<!--', open)) {
      const end = html.indexOf('-->', open + 4);
      if (end < 0) break;
      i = end + 3;
      continue;
    }
    if (!/[a-z/!?]/.test(lower[open + 1] ?? '')) {
      out += '<';
      i = open + 1;
      continue;
    }
    const close = html.indexOf('>', open);
    if (close < 0) break;
    const closing = lower[open + 1] === '/';
    const name = /^[a-z0-9]+/.exec(lower.slice(open + (closing ? 2 : 1), open + 22))?.[0] ?? '';
    i = close + 1;

    if (!closing && HIDDEN.has(name) && html[close - 1] !== '/') {
      const end = lower.indexOf(`</${name}`, i);
      const endClose = end < 0 ? -1 : html.indexOf('>', end);
      if (endClose < 0) break;
      i = endClose + 1;
      continue;
    }
    if (name === 'a' && !closing) {
      const m = /\shref\s?=\s?(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(html.slice(open, Math.min(close, open + 4000)));
      const href = decode(m?.[1] ?? m?.[2] ?? m?.[3] ?? '').trim();
      link = /^https?:\/\//i.test(href) && href.length <= 2000 ? href : '';
      linkStart = out.length;
    } else if (name === 'a' && link) {
      if (!out.slice(linkStart).includes(link)) out += ` (${link})`;
      link = '';
    } else if (NEW_LINE.has(name)) {
      out += '\n';
    } else if (name === 'td' || name === 'th') {
      out += ' ';
    }
  }
  return out
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
