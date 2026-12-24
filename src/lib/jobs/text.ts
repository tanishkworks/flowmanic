/** Plain-text helpers for job posts. Everything a job post says is untrusted data. */

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '-', mdash: '-', lsquo: "'", rsquo: "'",
  ldquo: '"', rdquo: '"', bull: '- ', middot: '- ', hellip: '...', rarr: '->', copy: '(c)', reg: '', trade: '', eacute: 'é', zwnj: '', zwj: '',
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (all, code: string) => {
    if (code[0] !== '#') return NAMED[code.toLowerCase()] ?? all;
    const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : ' ';
  });
}

const stripTags = (s: string) =>
  s
    .replace(/<!--[\s\S]*?(?:-->|$)/g, ' ')
    .replace(/<(script|style|noscript|template|iframe|svg)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, ' ')
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<br\s*\/?>|<\/?(?:p|div|ul|ol|li|h[1-6]|tr|table|section|article|header|footer|blockquote|hr)\b[^>]*>/gi, '\n')
    .replace(/<\/?[a-z!][^>]*>/gi, '');

/** HTML (or HTML that was escaped once more, as Greenhouse sends it) to readable plain text. */
export function htmlToText(html: string | null | undefined): string {
  if (!html) return '';
  let s = String(html).slice(0, 200_000);
  // Escaped markup becomes real markup first, then it is removed. The second pass catches double escaping.
  if (/&lt;\/?[a-z]/i.test(s)) s = decodeEntities(s);
  s = decodeEntities(stripTags(s));
  return tidy(stripTags(s));
}

export function tidy(s: string): string {
  return s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function clip(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const at = cut.lastIndexOf(' ');
  return (at > max * 0.8 ? cut.slice(0, at) : cut).trimEnd();
}

/** Only normal web links are stored, so a post can never put a javascript: link in the portal. */
export function safeUrl(u: unknown): string | null {
  if (typeof u !== 'string' || u.length > 1000) return null;
  try {
    const url = new URL(u.trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}
