import { CanvasTexture, SRGBColorSpace } from 'three';

/** Everything printed on the paper is drawn here, so there are no image files to keep in step with the copy. */

const GREEN = '#0b3d2e';
const PINK = '#ff8fb0';
const MARIGOLD = '#ffb71b';
const INK = '#0a1f18';
const GREY = '#4a5c54';

export const SHEET_W = 1024;
export const SHEET_H = 1448;

type Ctx = CanvasRenderingContext2D;

function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('no 2d canvas');
  return [c, ctx];
}

function texture(c: HTMLCanvasElement, anisotropy: number): CanvasTexture {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = anisotropy;
  return t;
}

/** A pen stroke in sheet pixels, drawn by one of the 3D pens. */
export interface Stroke {
  points: [number, number][];
  width: number;
}

/** Wrapped text. Words inside [square brackets] are collected in `marks` for the 3D highlighter. Returns the next baseline. */
function write(ctx: Ctx, text: string, x: number, y: number, width: number, line: number, marks?: Stroke[]): number {
  let cx = x;
  let on = false;
  // The stroke being drawn, so one phrase on one line is one sweep
  let live: Stroke | null = null;
  const space = ctx.measureText(' ').width;
  for (const raw of text.split(' ')) {
    if (raw.startsWith('[')) on = true;
    const word = raw.replace(/[[\]]/g, '');
    const w = ctx.measureText(word).width;
    if (cx + w > x + width && cx > x) {
      cx = x;
      y += line;
      live = null;
    }
    if (on) {
      const mid = y - line * 0.26;
      if (!live) {
        live = { points: [[cx - 6, mid], [cx, mid]], width: line * 0.94 };
        marks?.push(live);
      }
      live.points[1] = [cx + w + 6, mid];
    }
    ctx.fillText(word, cx, y);
    cx += w + space;
    if (raw.includes(']')) {
      on = false;
      live = null;
    }
  }
  return y + line;
}

/** The resume before: two columns, a photo, skill bars, vague bullets. */
export function drawBefore(font: string, anisotropy: number) {
  const [c, x] = canvas(SHEET_W, SHEET_H);
  x.fillStyle = '#fff';
  x.fillRect(0, 0, SHEET_W, SHEET_H);
  x.fillStyle = GREEN;
  x.fillRect(0, 0, 370, SHEET_H);

  x.fillStyle = '#d9e5de';
  x.beginPath();
  x.arc(185, 190, 108, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = '#7f9d90';
  x.beginPath();
  x.arc(185, 165, 42, 0, Math.PI * 2);
  x.fill();
  x.beginPath();
  x.ellipse(185, 268, 74, 52, 0, Math.PI, 0);
  x.fill();

  x.fillStyle = '#fff';
  x.font = `600 34px ${font}`;
  x.fillText('My skills', 46, 400);
  const skills: [string, number][] = [['Node.js', 0.85], ['SQL', 0.6], ['React', 0.7], ['Teamwork', 0.95], ['Hard work', 1]];
  skills.forEach(([name, amount], i) => {
    const y = 462 + i * 84;
    x.fillStyle = '#fff';
    x.font = `400 28px ${font}`;
    x.fillText(name, 46, y);
    x.fillStyle = '#3c6a59';
    x.fillRect(46, y + 16, 278, 14);
    x.fillStyle = MARIGOLD;
    x.fillRect(46, y + 16, 278 * amount, 14);
  });
  x.fillStyle = '#fff';
  x.font = `600 34px ${font}`;
  x.fillText('Hobbies', 46, 950);
  for (let i = 0; i < 4; i++) {
    x.strokeStyle = MARIGOLD;
    x.lineWidth = 6;
    x.beginPath();
    if (i % 2) x.rect(52 + i * 70, 985, 44, 44);
    else x.arc(74 + i * 70, 1007, 23, 0, Math.PI * 2);
    x.stroke();
  }

  x.fillStyle = GREEN;
  x.font = `700 84px ${font}`;
  x.fillText('Aarav', 420, 160);
  x.fillText('Sharma', 420, 240);
  x.fillStyle = '#5d7167';
  x.font = `500 32px ${font}`;
  x.fillText('Passionate tech enthusiast', 420, 296);

  const block = (title: string, lines: string[], y: number) => {
    x.fillStyle = GREEN;
    x.font = `700 38px ${font}`;
    x.fillText(title, 420, y);
    x.fillRect(420, y + 14, 554, 4);
    x.fillStyle = '#33443c';
    x.font = `400 29px ${font}`;
    let at = y + 62;
    for (const l of lines) at = write(x, l, 420, at, 550, 38) + 14;
    return at;
  };
  let y = block('Objective', ['To obtain a challenging position in a reputed organisation where I can utilise my skills.'], 390);
  y = block('My journey', ['Worked on backend APIs and helped the team fix bugs in the web app.', 'Was responsible for database queries during my internship.', 'Took part in various team activities.'], y + 36);
  block('Projects', ['Made a website using React for my college.', 'Worked on many other mini projects.'], y + 36);
  return texture(c, anisotropy);
}

/** The pen marks on the "before" side, in the order the pink marker draws them. */
export function markStrokes(font: string): Stroke[] {
  const [, x] = canvas(8, 8);
  const out: Stroke[] = [];
  const width = 13;
  const ring = (cx: number, cy: number, rx: number, ry: number, tilt: number) => {
    const points: [number, number][] = [];
    for (let i = 0; i <= 64; i++) {
      const a = -1.9 + (i / 64) * (Math.PI * 2 + 0.35);
      const grow = 1 + i * 0.0011;
      const ex = Math.cos(a) * rx * grow;
      const ey = Math.sin(a) * ry * grow;
      points.push([cx + ex * Math.cos(tilt) - ey * Math.sin(tilt), cy + ex * Math.sin(tilt) + ey * Math.cos(tilt)]);
    }
    out.push({ points, width });
  };
  const underline = (x0: number, x1: number, y: number) => {
    const points: [number, number][] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      points.push([x0 + (x1 - x0) * t, y + Math.sin(t * Math.PI) * 6 - t * 2]);
    }
    out.push({ points, width });
  };
  // The line between two columns that software reads straight across
  for (let y = 350; y < 1370; y += 60) out.push({ points: [[394, y], [394, y + 18], [394, y + 34]], width });
  ring(186, 620, 172, 262, 0.03);
  ring(196, 992, 172, 80, -0.03);
  x.font = `400 29px ${font}`;
  const under = (lead: string, words: string, y: number) => {
    const from = 420 + x.measureText(lead).width;
    underline(from, from + x.measureText(words).width, y);
  };
  under('', 'Worked on', 650);
  under('Worked on backend APIs and ', 'helped', 650);
  under('', 'Was responsible', 740);
  return out;
}

/** The resume after: one column, plain headings. Also returns where the matched words are, for the highlighter. */
export function drawAfter(font: string, anisotropy: number): { map: CanvasTexture; marks: Stroke[] } {
  const marks: Stroke[] = [];
  const [c, x] = canvas(SHEET_W, SHEET_H);
  x.fillStyle = '#fff';
  x.fillRect(0, 0, SHEET_W, SHEET_H);
  x.fillStyle = INK;
  x.font = `700 82px ${font}`;
  x.fillText('Aarav Sharma', 84, 146);
  x.fillStyle = GREY;
  x.font = `400 31px ${font}`;
  x.fillText('Backend developer, Pune', 84, 196);
  x.fillText('aarav@example.com', 84, 238);

  const head = (t: string, y: number) => {
    x.fillStyle = INK;
    x.font = `700 40px ${font}`;
    x.fillText(t, 84, y);
    x.fillRect(84, y + 16, 856, 3);
  };
  const bullets = (items: string[], y: number) => {
    for (const b of items) {
      x.fillStyle = INK;
      x.font = `400 32px ${font}`;
      x.beginPath();
      x.arc(94, y - 10, 5, 0, Math.PI * 2);
      x.fill();
      y = write(x, b, 118, y, 822, 43, marks) + 14;
    }
    return y;
  };
  const role = (t: string, y: number) => {
    x.fillStyle = INK;
    x.font = `600 33px ${font}`;
    x.fillText(t, 84, y);
  };

  head('Experience', 332);
  role('Backend intern, 6 months', 400);
  let y = bullets(
    [
      'Built 6 [REST endpoints] in [Node.js] and [PostgreSQL] serving 14,000 requests a day.',
      'Cut p95 [response time] from 840 ms to 190 ms by adding [indexed pagination.]',
      'Wrote [unit tests] for the payments module and fixed 23 reported bugs.',
    ],
    452,
  );
  head('Projects', y + 46);
  role('Campus library site', y + 114);
  y = bullets(['Built the search page in [React] and [TypeScript;] 1,200 students use it.', 'Set up [CI] so every change is tested before release.'], y + 166);
  head('Skills', y + 46);
  x.fillStyle = INK;
  x.font = `400 32px ${font}`;
  y = write(x, '[Node.js,] [PostgreSQL,] [REST,] React, TypeScript, Git, Docker', 84, y + 114, 856, 43, marks);
  head('Education', y + 50);
  role('B.Tech, Computer Science, 2026', y + 118);
  return { map: texture(c, anisotropy), marks };
}

/** Pink and green slanted stripes around the edge, like an airmail letter. */
function stripes(x: Ctx, w: number, h: number, t: number) {
  x.save();
  x.beginPath();
  x.rect(0, 0, w, h);
  x.rect(t, t, w - t * 2, h - t * 2);
  x.clip('evenodd');
  const step = 46;
  for (let i = -h; i < w + h; i += step * 2) {
    for (const [d, c] of [[0, GREEN], [step, PINK]] as const) {
      x.fillStyle = c;
      x.beginPath();
      x.moveTo(i + d, h);
      x.lineTo(i + d + h * 0.6, 0);
      x.lineTo(i + d + h * 0.6 + step * 0.55, 0);
      x.lineTo(i + d + step * 0.55, h);
      x.fill();
    }
  }
  x.restore();
}

/** Address side of an envelope. */
export function drawEnvelopeFront(font: string, anisotropy: number, size = 1024) {
  const [c, x] = canvas(size, size / 2);
  const s = size / 1024;
  x.scale(s, s);
  x.fillStyle = '#fff';
  x.fillRect(0, 0, 1024, 512);
  stripes(x, 1024, 512, 30);
  // postage stamp: a sun over a green hill
  x.fillStyle = PINK;
  x.fillRect(828, 64, 132, 156);
  x.fillStyle = MARIGOLD;
  x.beginPath();
  x.arc(894, 128, 34, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = GREEN;
  x.beginPath();
  x.moveTo(828, 190);
  x.quadraticCurveTo(894, 128, 960, 176);
  x.lineTo(960, 220);
  x.lineTo(828, 220);
  x.fill();
  x.fillStyle = INK;
  x.font = `600 52px ${font}`;
  x.fillText('Hiring team', 300, 306);
  x.fillStyle = GREY;
  x.font = `400 40px ${font}`;
  x.fillText('Backend developer, 0–1 year', 300, 362);
  x.fillText('Pune', 300, 414);
  return texture(c, anisotropy);
}

/** The round mark the rubber stamp leaves. */
export function drawPostmark(font: string, anisotropy: number) {
  const [c, x] = canvas(256, 256);
  x.strokeStyle = x.fillStyle = GREEN;
  x.lineWidth = 9;
  for (const r of [112, 82]) {
    x.beginPath();
    x.arc(128, 128, r, 0, Math.PI * 2);
    x.stroke();
  }
  x.textAlign = 'center';
  x.font = `700 50px ${font}`;
  x.fillText('Ready', 128, 145);
  return texture(c, anisotropy);
}

/** Sign on some of the town roofs. */
export function drawSign(font: string, anisotropy: number) {
  const [c, x] = canvas(256, 96);
  x.fillStyle = '#fff';
  x.fillRect(0, 0, 256, 96);
  x.strokeStyle = GREEN;
  x.lineWidth = 8;
  x.strokeRect(4, 4, 248, 88);
  x.fillStyle = GREEN;
  x.font = `700 58px ${font}`;
  x.textAlign = 'center';
  x.fillText('Hiring', 128, 68);
  return texture(c, anisotropy);
}

/** Back of the envelope: the pocket with its folded seams. */
export function drawPocket(anisotropy: number) {
  const [c, x] = canvas(1024, 512);
  x.fillStyle = '#fff';
  x.fillRect(0, 0, 1024, 512);
  stripes(x, 1024, 512, 30);
  x.strokeStyle = '#b4c6bc';
  x.lineWidth = 4;
  x.beginPath();
  x.moveTo(0, 512);
  x.lineTo(440, 250);
  x.quadraticCurveTo(512, 210, 584, 250);
  x.lineTo(1024, 512);
  x.stroke();
  return texture(c, anisotropy);
}

/** The text software pulls out of the resume, printed on a paper slip. Same words as the sheet, in the order software meets them. */
export function drawSlip(font: string, anisotropy: number, side: 'before' | 'after') {
  const [c, x] = canvas(512, 1200);
  x.fillStyle = '#fff';
  x.fillRect(0, 0, 512, 1200);
  x.fillStyle = side === 'before' ? PINK : MARIGOLD;
  x.fillRect(0, 0, 512, 132);
  x.fillStyle = GREEN;
  x.font = `700 46px ${font}`;
  x.fillText('What software reads', 36, 84);
  x.fillStyle = INK;
  x.font = `500 40px ${font}`;
  const lines =
    side === 'before'
      ? [
          'Aarav Sharma My',
          'skills Passionate tech',
          'Node.js enthusiast',
          'Objective SQL To',
          'obtain a challenging',
          'React position in a',
          'reputed organisation',
          'Teamwork where I can',
          'utilise Hard work my',
          'skills. My journey',
          'Worked on backend',
          'APIs Hobbies and',
          'helped the team fix',
          'bugs in the web app.',
          'Was responsible for',
          'database queries',
        ]
      : [
          'Aarav Sharma',
          'Backend developer, Pune',
          'aarav@example.com',
          '',
          'Experience',
          'Backend intern, 6 months',
          'Built 6 REST endpoints',
          'in Node.js and',
          'PostgreSQL serving',
          '14,000 requests a day.',
          'Cut p95 response time',
          'from 840 ms to 190 ms',
          'by adding indexed',
          'pagination.',
          'Wrote unit tests for the',
          'payments module',
        ];
  lines.forEach((l, i) => x.fillText(l, 36, 206 + i * 61));
  return texture(c, anisotropy);
}
