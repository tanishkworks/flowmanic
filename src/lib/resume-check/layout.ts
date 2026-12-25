import type { Row } from './types';

export interface TextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  size?: number;
}

const GAP = 24;

/**
 * Looks for an empty strip down the page with text on both sides. For each possible strip, it takes the lines on the
 * left and counts how many have a line beside them on the right. `share` is the highest found (0 to 1).
 */
export function findGutter(items: TextItem[], pageWidth: number): { share: number; left: number } {
  const rows = new Map<number, TextItem[]>();
  for (const it of items) {
    if (!it.str.trim()) continue;
    const key = Math.round(it.y / 3);
    rows.set(key, [...(rows.get(key) ?? []), it]);
  }
  const best = { share: 0, left: 0 };
  for (let s = 0.22; s <= 0.7; s += 0.02) {
    const left = pageWidth * s;
    const right = left + GAP;
    const lefts: number[] = [];
    const rights: number[] = [];
    let crossed = 0;
    for (const row of rows.values()) {
      if (row.some((i) => i.x < right && i.x + i.width > left)) {
        crossed += 1;
        continue;
      }
      if (row.some((i) => i.x + i.width <= left)) lefts.push(row[0].y);
      const r = row.filter((i) => i.x >= right);
      // A date or city pushed to the right edge is normal in a one-column resume.
      if (r.length && Math.min(...r.map((i) => i.x)) <= pageWidth * 0.68) rights.push(row[0].y);
    }
    if (crossed / rows.size >= 0.3 || lefts.length < 5) continue;
    // The two sides rarely share a baseline, so a line within 9 points counts as beside it.
    const beside = lefts.filter((y) => rights.some((q) => Math.abs(q - y) <= 9)).length;
    if (beside >= 5 && beside / lefts.length > best.share) Object.assign(best, { share: beside / lefts.length, left });
  }
  return best;
}

export const splitRowShare = (items: TextItem[], pageWidth: number) => findGutter(items, pageWidth).share;

function group(items: TextItem[]): TextItem[][] {
  const rows: TextItem[][] = [];
  for (const it of [...items].filter((i) => i.str.trim()).sort((a, b) => b.y - a.y)) {
    const row = rows.at(-1);
    if (row && Math.abs(row[0].y - it.y) <= 3) row.push(it);
    else rows.push([it]);
  }
  return rows.map((r) => r.sort((a, b) => a.x - b.x));
}

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/** One string per line of each column, so what stands in the left column cannot hide how a line on the right begins. */
export function columnLines(items: TextItem[]): string[] {
  return group(items).flatMap((row) => {
    const out: string[] = [];
    let end = -Infinity;
    for (const it of row) {
      const last = out.length - 1;
      const gap = it.x - end;
      // A bullet mark stays with its text, however far it is pushed in
      if (last < 0 || (gap >= GAP && !/^\W+$/.test(out[last]))) out.push(it.str);
      else out[last] += (gap > 1 ? ' ' : '') + it.str;
      end = it.x + it.width;
    }
    return out.map(clean);
  });
}

/** The page's lines in reading order, with their places. `gutter` is where the left column ends, if there are two. */
export function pageRows(items: TextItem[], page: number, pageHeight: number, gutter: number | null): Row[] {
  const join = (its: TextItem[]): Row[] =>
    group(its).map((row) => {
      let text = '';
      let end = -Infinity;
      for (const it of row) {
        // Three spaces keep a date on the right apart from the title on the left
        text += (it.x - end >= GAP && text && !/^\W+$/.test(text) ? '   ' : it.x - end > 1 && text ? ' ' : '') + it.str;
        end = Math.max(end, it.x + it.width);
      }
      const size = Math.max(...row.map((i) => i.size ?? 0));
      return { text: text.replace(/\s{3,}/g, '\u0001').replace(/\s+/g, ' ').replace(/\u0001/g, '   ').trim(), page, x: row[0].x, y: pageHeight - row[0].y, w: end - row[0].x, size: size || undefined };
    });
  if (gutter === null) return join(items);
  const top: TextItem[] = [];
  const left: TextItem[] = [];
  const right: TextItem[] = [];
  let split = false;
  for (const row of group(items)) {
    const l = row.filter((i) => i.x + i.width <= gutter + GAP / 2);
    const r = row.filter((i) => i.x >= gutter);
    const crosses = l.length + r.length < row.length;
    if (crosses && !split) top.push(...row);
    else {
      split = true;
      left.push(...l);
      right.push(...row.filter((i) => !l.includes(i)));
    }
  }
  return [...join(top), ...join(left), ...join(right)];
}
