import { columnLines, findGutter, pageRows, type TextItem } from './layout';
import type { FileFacts, ResumeText, Row } from './types';

/** Reads a resume in the visitor's browser. Nothing here sends the file anywhere. */

const MAX_PAGES = 10;
/** Bullets that Word stores in its Symbol and Wingdings fonts. A person sees a dot, a square or an arrow. */
const FONT_BULLETS = /[\uF0B7\uF0A7\uF0D8\uF0FC\uF076\uF0A8\uF02D]/g;
const tidyMarks = (s: string) => s.replace(FONT_BULLETS, '•').replace(/[\u200b-\u200f\ufeff\u00ad]/g, '');

export type DrawPage = (page: number, canvas: HTMLCanvasElement, width: number) => Promise<{ scale: number }>;
export interface OpenedResume {
  resume: ResumeText;
  /** Draws a page as it looks. Only PDFs can be drawn. */
  draw?: DrawPage;
}

export async function openResume(bytes: Uint8Array, name: string): Promise<OpenedResume> {
  const head = String.fromCharCode(...bytes.subarray(0, 1024));
  // The first bytes decide, not the name: people rename files
  if (head.startsWith('PK')) return { resume: await readDocx(bytes, name) };
  if (!head.includes('%PDF-')) throw new Error('not a resume file');
  return readPdf(bytes, name);
}

async function readPdf(bytes: Uint8Array, name: string): Promise<OpenedResume> {
  const size = bytes.length;
  const { getDocumentProxy, inspectPages } = await import('unpdf');
  const pdf = await getDocumentProxy(bytes);
  const parts: string[] = [];
  const lines: string[] = [];
  const rows: Row[] = [];
  const links = new Set<string>();
  let splitRows = 0;
  const count = Math.min(pdf.numPages, MAX_PAGES);
  for (let n = 1; n <= count; n += 1) {
    const page = await pdf.getPage(n);
    const view = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items: TextItem[] = [];
    let text = '';
    let lastY: number | null = null;
    for (const it of content.items) {
      if (!('str' in it)) continue;
      const m = it.transform as number[];
      const str = tidyMarks(it.str);
      const y = m[5] - view.viewBox[1];
      if (str.trim()) {
        items.push({ str, x: m[4] - view.viewBox[0], y, width: it.width, size: Math.hypot(m[2], m[3]) });
        if (lastY !== null && Math.abs(y - lastY) > 3 && !text.endsWith('\n')) text += '\n';
        lastY = y;
      }
      text += str;
      if (it.hasEOL && !text.endsWith('\n')) text += '\n';
    }
    const g = findGutter(items, view.width);
    splitRows = Math.max(splitRows, g.share);
    lines.push(...columnLines(items));
    rows.push(...pageRows(items, n, view.height, g.share >= 0.5 ? g.left : null));
    parts.push(text.trim());
    for (const a of await page.getAnnotations().catch(() => [])) if (typeof a?.url === 'string') links.add(a.url);
  }
  const file: FileFacts = { name, bytes: size, links: [...links] };
  try {
    const { pages } = await inspectPages(pdf, { pages: Array.from({ length: Math.min(count, 4) }, (_, i) => i + 1) });
    // Icons cover almost nothing. A photo covers about 1 percent of the page or more.
    file.pictures = pages.filter((p) => p.imageCount > 0 && p.imageCoverage >= 0.008).length;
    file.hiddenLetters = pages.reduce((a, p) => a + p.invisibleTextLength, 0);
  } catch {
    // Without these two facts the picture check is left out of the score
  }
  return {
    resume: { kind: 'pdf', text: parts.join('\n').trim(), pages: pdf.numPages, splitRows, lines, rows, file },
    draw: async (n, canvas, width) => {
      const page = await pdf.getPage(n);
      const scale = width / page.getViewport({ scale: 1 }).width;
      const ratio = Math.min(globalThis.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: scale * ratio });
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const canvasContext = canvas.getContext('2d');
      if (!canvasContext) throw new Error('no canvas');
      await page.render({ canvas, canvasContext, viewport }).promise;
      return { scale };
    },
  };
}

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, c: string) => {
    if (c[0] !== '#') return ENTITY[c] ?? all;
    const n = c[1].toLowerCase() === 'x' ? parseInt(c.slice(2), 16) : Number(c.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  });

interface WordText {
  rows: Row[];
  box: string[];
  tables: number;
  pictures: number;
  /** Most columns any part of the page is set in */
  columns: number;
}

/** Walks through a Word file's XML. Table cells and text boxes are kept as lines of their own. */
export function readWordXml(xml: string): WordText {
  const out: WordText = { rows: [], box: [], tables: 0, pictures: 0, columns: 1 };
  // Word writes each text box twice, the second time for old versions
  const src = xml.replace(/<mc:Fallback\b[\s\S]*?<\/mc:Fallback>/g, '');
  interface Para { text: string; list: boolean; size: number }
  const open: Para[] = [];
  let inBox = 0;
  let inText = false;
  let inTable = 0;
  let cells = 0;
  /** Where the current table row and its cells begin in `rows` */
  let line = 0;
  let cellStarts: number[] = [];
  for (const m of src.matchAll(/<(\/?)([\w:]+)([^>]*?)(\/?)>|([^<]+)/g)) {
    const [, close, tag, attrs, self, chars] = m;
    const p = open.at(-1);
    if (chars !== undefined) {
      if (inText && p) p.text += decode(chars);
      continue;
    }
    switch (tag) {
      case 'w:p':
        if (self) break;
        if (!close) open.push({ text: '', list: false, size: 0 });
        else {
          const done = open.pop();
          if (!done) break;
          for (const [i, part] of done.text.split('\n').entries()) {
            const t = tidyMarks(part).replace(/\t+/g, '   ').trim();
            if (!t) continue;
            const text = done.list && i === 0 && !/^\W/.test(t) ? `• ${t}` : t;
            out.rows.push({ text, size: done.size || undefined });
            if (inBox) out.box.push(text);
          }
        }
        break;
      case 'w:t': inText = !close && !self; break;
      case 'w:tab': if (p && !attrs.includes('w:pos')) p.text += '\t'; break;
      case 'w:br': case 'w:cr': if (p) p.text += '\n'; break;
      case 'w:numPr': if (p && !close) p.list = true; break;
      case 'w:pStyle': if (p && /List(Bullet|Paragraph|Number)/i.test(attrs) && /Bullet|Number/i.test(attrs)) p.list = true; break;
      case 'w:sz': if (p) p.size = Math.max(p.size, Number(/w:val="(\d+)"/.exec(attrs)?.[1] ?? 0) / 2); break;
      case 'w:txbxContent': inBox += close ? -1 : 1; break;
      case 'w:tbl':
        inTable += close ? -1 : 1;
        if (close && !inTable) {
          if (cells > 1) out.tables += 1;
          cells = 0;
        }
        break;
      case 'w:tr':
        if (inTable !== 1) break;
        if (!close) {
          line = out.rows.length;
          cellStarts = [];
        } else if (cellStarts.length > 1 && cellStarts.every((at, i) => (cellStarts[i + 1] ?? out.rows.length) - at <= 1)) {
          // One short line per cell is a real table, so its row reads as one line
          const parts = out.rows.splice(line);
          if (parts.length) out.rows.push({ text: parts.map((x) => x.text).join('   '), size: parts[0].size });
        }
        break;
      case 'w:tc':
        if (!close) {
          cells += 1;
          if (inTable === 1) cellStarts.push(out.rows.length);
        }
        break;
      case 'pic:pic': case 'v:imagedata': if (!close) out.pictures += 1; break;
      case 'w:cols': out.columns = Math.max(out.columns, Number(/w:num="(\d+)"/.exec(attrs)?.[1] ?? 1)); break;
    }
  }
  return out;
}

export async function readDocx(bytes: Uint8Array, name: string): Promise<ResumeText> {
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(bytes);
  const xmlOf = async (path: string) => (await zip.file(path)?.async('string')) ?? '';
  const main = Object.keys(zip.files).find((f) => /^word\/document\d*\.xml$/.test(f));
  if (!main) throw new Error('not a Word file');
  const body = readWordXml(await xmlOf(main));
  const headers: string[] = [];
  for (const f of Object.keys(zip.files).filter((x) => /^word\/(header|footer)\d*\.xml$/.test(x))) headers.push(...readWordXml(await xmlOf(f)).rows.map((r) => r.text));
  const rels = await xmlOf(main.replace('word/', 'word/_rels/') + '.rels');
  const links = [...rels.matchAll(/Target="((?:https?:|mailto:)[^"]+)"/g)].map((m) => decode(m[1])).filter((l) => !/schemas\.|\/officeDocument\//.test(l));
  const pages = Number(/<Pages>(\d+)<\/Pages>/.exec(await xmlOf('docProps/app.xml'))?.[1] ?? 0);
  return {
    kind: 'docx',
    text: body.rows.map((r) => r.text).join('\n'),
    pages: pages || null,
    splitRows: body.columns > 1 ? 1 : 0,
    rows: body.rows,
    file: { name, bytes: bytes.length, pictures: body.pictures, tables: body.tables, headerText: headers.join('\n'), boxText: body.box.join('\n'), links },
  };
}
