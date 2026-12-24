/**
 * The desk, as numbers. Every sheet, card and clip is a real picture (see scripts/film/layers.py); this file says
 * where each one is at a moment `p` of the story, and how a camera above the desk sees it. Step 1 starts at p = 0,
 * step 2 at p = 1, and so on. One unit is about half the width of a sheet of paper, x points right, y away from the viewer,
 * z up from the desk.
 */

const { sin, cos, PI } = Math;
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (v: number) => {
  const x = clamp(v);
  return x * x * x * (x * (6 * x - 15) + 10);
};
const seg = (p: number, a: number, b: number) => ease((p - a) / (b - a));
const rad = (d: number) => (d * PI) / 180;

/** What the picture covers, in desk units, with the thing's own origin at 0,0: left, bottom, right, top. */
export type Box = readonly [number, number, number, number];

export interface Place {
  x: number;
  y: number;
  z: number;
  /** Turn on the desk, then tilts. */
  r: number;
  rx?: number;
  ry?: number;
  s?: number;
  /** Stacking order. */
  o: number;
  /** How high it lies when at rest; its drawn shadow belongs to that height. */
  rest?: number;
}

const sheet = (w: number, h: number, a = 0.25): Box => [-w / 2 - a, -h / 2 - a, w / 2 + a, h / 2 + a];
const W = 2.1;
const H = 2.97;
export const CARDS = 12;
/** Cards that fit, in the order they get a tab. */
export const MATCHES: Record<number, number> = { 0: 0, 2: 1, 5: 2, 9: 3 };

export const BOXES = {
  hero: sheet(W, H),
  old: sheet(W, H),
  new: sheet(W, H),
  slip: sheet(1.12, 1.925),
  clip: [-0.6, -0.55, 0.6, 1] as Box,
  pen: [-0.25, -1.5, 0.25, 1.3] as Box,
  tab: [-0.1, -0.15, 0.55, 0.15] as Box,
  card: sheet(1, 0.717, 0.08),
};
export const FLOOR: { wide: Box; narrow: Box } = { wide: [-8, -5, 8, 7], narrow: [-4, -7, 4, 8] };
/** Shadow pictures reach further: a little up and left, more down and right. */
export const shadowBox = (b: Box, m = 0.7): Box => [b[0] - 0.3, b[1] - m, b[2] + m, b[3] + 0.3];
/** Where a shadow moves when the thing is lifted by one unit. */
export const LIGHT = { x: 0.86 / 0.72, y: -0.42 / 0.72 };

const RZ = rad(13);
const turned = (x: number, y: number, r = RZ): [number, number] => [x * cos(r) - y * sin(r), x * sin(r) + y * cos(r)];

export type Places = Record<string, Place | null>;

export function places(p: number, narrow: boolean): Places {
  const out: Places = {};
  const wide = narrow ? 0.93 : 1;
  const sc = narrow ? 0.76 : 1;

  // The finished resume leaves, clip first
  const a = seg(p, 0.42, 0.66);
  const b = seg(p, 0.52, 0.95);
  if (p < 3) {
    const [cx, cy] = turned(0.5, H / 2 + 0.06 + a * 2.6);
    out.clip = a < 1 ? { x: cx, y: cy, z: 0.024 + sin(PI * Math.min(1, a * 1.3)) * 0.35, r: RZ, o: 40, rest: 0.024 } : null;
  } else {
    const k = seg(p, 4.28, 4.52);
    const [cx, cy] = turned(0.44, H / 2 + 0.06 + (1 - k) * 2.4);
    out.clip = k > 0 ? { x: cx, y: cy, z: 0.024 + sin(PI * k) * 0.3, r: RZ, o: 40, rest: 0.024 } : null;
  }
  const up = sin(PI * b);
  out.hero = b < 1 ? { x: b * 5.2, y: b, z: 0.016 + up, r: RZ - b * 0.55, rx: 0.2 * up, ry: -0.45 * up, o: 30, rest: 0.016 } : null;
  const pa = p < 3 ? seg(p, 0.45, 0.9) : 1 - seg(p, 4.4, 4.72);
  out.pen = pa < 1 ? { x: lerp(1.62, 3.6, pa) * wide, y: lerp(-0.5, -1.6, pa), z: 0.064, r: rad(-11), o: 35, rest: 0.064 } : null;

  // The old resume, its two flags and the slip
  const settle = seg(p, 0.5, 1.05);
  const r1 = lerp(RZ - 0.05, rad(narrow ? 4 : 6), settle);
  const ox = lerp(0.03, narrow ? -0.06 : -0.42, settle);
  const oy = lerp(-0.05, 0.05, settle);
  out.old = p < 2.05 ? { x: ox, y: oy, z: 0.002, r: r1, o: 10, rest: 0.002 } : null;
  [0.92, 0.17].forEach((ly, k) => {
    const on = seg(p, 0.98 + k * 0.12, 1.16 + k * 0.12) * (1 - seg(p, 1.5, 1.62));
    const [x, y] = turned(-W / 2 + 0.62 - 0.52 - (1 - on) * 1.2, ly, r1);
    out[`flag${k}`] = on > 0.001 ? { x: ox + x, y: oy + y, z: 0.03 + (1 - on) * 0.5, r: r1 + PI, o: 12 + k, rest: 0.03 } : null;
  });
  const sl = seg(p, 0.86, 1.12) * (1 - seg(p, 1.5, 1.74));
  out.slip =
    sl > 0.001
      ? {
          x: lerp(3.6, narrow ? 0.82 : 1.02, sl),
          y: lerp(-1.5, -0.62, sl),
          z: 0.06 + (1 - sl) * 0.5,
          r: rad(lerp(-24, -5, sl)),
          ry: -0.3 * (1 - sl),
          o: 14,
          rest: 0.06,
        }
      : null;

  // The rewritten resume comes in, later makes room for the jobs, and returns under the job that was kept
  const n = seg(p, 1.55, 1.98);
  const aw = seg(p, 2.48, 2.8);
  const back = seg(p, 3.58, 3.98);
  if (n > 0 && aw < 1) {
    const l1 = sin(PI * n);
    const l2 = sin(PI * aw);
    out.new = {
      x: lerp(4.6, 0, n) - aw,
      y: lerp(-1.2, 0, n) + aw * 5.2,
      z: 0.022 + l1 * 0.9 + l2 * 0.7,
      r: lerp(-0.5, rad(9), n) + aw * 0.3,
      rx: 0.12 * l1 - 0.4 * l2,
      ry: -0.42 * l1,
      o: 20,
      rest: 0.022,
    };
  } else if (back > 0) {
    const l = sin(PI * back);
    out.new = { x: lerp(4.6, 0, back), y: lerp(0.8, 0, back), z: 0.006 + l * 0.8, r: lerp(-0.4, RZ, back), rx: 0.12 * l, ry: -0.42 * l, o: 15, rest: 0.006 };
  } else out.new = null;

  // The job cards are dealt, the ones that do not fit turn over, one is kept
  for (let k = 0; k < CARDS; k++) {
    const col = k % 3;
    const row = Math.floor(k / 3);
    const d = seg(p, 2.56 + 0.024 * k, 2.76 + 0.024 * k);
    const fx = (col - 1) * sc * 1.07 + 0.018 * sin(k * 5.1);
    const fy = (1.5 - row) * 0.717 * sc * 1.1 + 0.02 * cos(k * 3);
    let x = lerp(4.4, fx, d);
    let y = lerp(-2.4, fy, d);
    let z = 0.012 + sin(PI * d) * 0.7;
    let r = lerp(-1.1, 0.03 * sin(k * 7.7), d);
    let ry = 0;
    let s = 1;
    let raised = false;
    if (k in MATCHES) {
      const lift = seg(p, 3.05 + 0.05 * MATCHES[k], 3.19 + 0.05 * MATCHES[k]);
      z += 0.16 * lift;
      s = 1 + 0.06 * lift;
      raised = lift > 0;
    } else {
      const f = seg(p, 3.02 + 0.03 * (col + row), 3.18 + 0.03 * (col + row));
      ry = PI * f;
      z += sin(PI * f) * 0.5 * sc;
      raised = f > 0 && f < 1;
    }
    const leave = seg(p, 3.5 + 0.012 * k, 3.74 + 0.012 * k);
    if (k === 0) {
      const m = seg(p, 3.62, 4);
      const q = seg(p, 4.02, 4.3);
      const [tx, ty] = turned(-0.31, H / 2 - 0.49);
      x = lerp(lerp(x, -0.1, m), tx, q);
      y = lerp(lerp(y, 0, m), ty, q);
      z = lerp(lerp(z, 0.9, m), 0.036, q);
      r = lerp(lerp(r, 0.03, m), RZ, q);
      s = lerp(lerp(s, 1.7 / sc, m), 1.3 / sc, q);
    } else {
      x -= leave * 1.2;
      y += leave * 5;
      z += sin(PI * leave) * 0.5;
      r += leave * 0.5;
    }
    const seen = d > 0 && (k === 0 || leave < 1);
    const size = s * sc;
    out[`card${k}`] = seen ? { x, y, z, r, ry, s: size, o: k === 0 && p > 3.6 ? 18 : raised ? 17 : 16, rest: 0.012 } : null;
    if (k in MATCHES) {
      const on = seg(p, 3.14 + 0.05 * MATCHES[k], 3.27 + 0.05 * MATCHES[k]);
      const [tx, ty] = turned((0.43 + ((1 - on) * 0.8) / sc) * size, -0.08 * size, r);
      out[`mark${k}`] =
        seen && on > 0 ? { x: x + tx, y: y + ty, z: z + 0.02 + (1 - on) * 0.3, r, s: 0.6 * size, o: 19, rest: z + 0.02 } : null;
    }
  }
  return out;
}

// --- the cursor: the paper under it is picked up a little and leans to where the cursor is

/** How far a paper is picked up (0 to 1) and where on it the cursor is (-1 to 1 each way). */
export interface Hold {
  a: number;
  u: number;
  v: number;
}
type Grip = { half: readonly [number, number]; lift: number; lean: readonly [number, number]; free: (p: number) => number };
const SHEET = { half: [W / 2, H / 2], lift: 0.3, lean: [0.1, 0.1] } as const;
/** What can be picked up, and when: never while it is flying. */
export const GRIPS: Record<string, Grip> = {
  hero: { ...SHEET, free: (p) => 1 - seg(p, 0.52, 0.66) },
  old: { ...SHEET, free: (p) => seg(p, 0.86, 1.02) * (1 - seg(p, 1.88, 2.02)) },
  new: { ...SHEET, free: (p) => (p < 3 ? seg(p, 1.9, 2.04) * (1 - seg(p, 2.42, 2.54)) : seg(p, 4.28, 4.48)) },
  slip: { half: [0.56, 0.9625], lift: 0.25, lean: [0.14, 0.12], free: (p) => seg(p, 1.02, 1.14) * (1 - seg(p, 1.48, 1.58)) },
  pen: { half: [0.17, 1.45], lift: 0.14, lean: [0, 0.05], free: (p) => (p < 3 ? 1 - seg(p, 0.45, 0.58) : seg(p, 4.62, 4.74)) },
};
for (let k = 0; k < CARDS; k++) {
  const free = (p: number) => seg(p, 2.7 + 0.024 * k, 2.82 + 0.024 * k) * (1 - seg(p, 3.48, 3.56));
  GRIPS[`card${k}`] = { half: [0.5, 0.36], lift: 0.2, lean: [0.2, 0.2], free };
}

/** The topmost loose paper at a point on the desk, or null. Judged where it lies, so picking it up cannot make it flicker. */
export function under(all: Places, p: number, x: number, y: number): { id: string; u: number; v: number } | null {
  let best: { id: string; u: number; v: number } | null = null;
  let order = -1;
  for (const id in GRIPS) {
    const at = all[id];
    if (!at || at.o <= order || GRIPS[id].free(p) < 0.3) continue;
    const [lx, ly] = turned(x - at.x, y - at.y, -at.r);
    const u = lx / (GRIPS[id].half[0] * (at.s ?? 1));
    const v = ly / (GRIPS[id].half[1] * (at.s ?? 1));
    if (Math.abs(u) > 1 || Math.abs(v) > 1) continue;
    best = { id, u, v };
    order = at.o;
  }
  return best;
}

/** Moves every held paper, and whatever lies on or is clipped to it. */
export function hold(all: Places, p: number, holds: Record<string, Hold>): void {
  for (const id in holds) {
    const at = all[id];
    const { a, u, v } = holds[id];
    const g = GRIPS[id];
    const w = at ? a * g.free(p) : 0;
    if (!at || w < 0.001) continue;
    const { x, y, r } = at;
    const [ry, rx] = [g.lean[0] * u * w, -g.lean[1] * v * w];
    const lift = g.lift * w;
    const carry = (child: string, part = 1, lying = true) => {
      const c = all[child];
      if (!c || part <= 0) return;
      const [lx, ly] = turned(c.x - x, c.y - y, -r);
      const up = (lift - lx * ry + ly * rx) * part;
      const way = cos(c.r - r);
      c.z += up;
      // Its shadow falls on the paper it lies on, which came up too
      if (lying) c.rest = (c.rest ?? 0) + up;
      c.rx = (c.rx ?? 0) + rx * way * part;
      c.ry = (c.ry ?? 0) + ry * way * part;
    };
    if (id === 'hero') {
      carry('old', 1 - seg(p, 0.5, 0.6), false);
      carry('clip', 1 - seg(p, 0.42, 0.5));
    } else if (id === 'old') ['flag0', 'flag1'].forEach((c) => carry(c));
    else if (id === 'new' && p > 3) ['card0', 'mark0', 'clip'].forEach((c) => carry(c));
    else if (id.startsWith('card')) carry(id.replace('card', 'mark'));
    at.z += lift;
    // A card that lies face down is seen from its back
    at.rx = (at.rx ?? 0) + rx * Math.sign(cos(at.ry ?? 0));
    at.ry = (at.ry ?? 0) + ry;
    if (at.o === 16) at.o = 17;
  }
}

// --- the camera: slow, always moving a little. [p, y, z, x, looks at y, shift across, shift down]
type Key = readonly [number, number, number, number, number, number, number];
const WIDE: readonly Key[] = [
  [0, -3.6, 8.6, 0, 0.12, -0.27, 0],
  [0.5, -3.7, 8.75, 0, 0.1, -0.27, 0],
  [1, -2.7, 9, -0.2, 0, -0.265, 0],
  [1.5, -2.5, 8.8, -0.2, 0, -0.265, 0],
  [2, -3.2, 8.4, 0.1, 0.08, -0.27, 0],
  [2.5, -3.4, 8.1, 0.1, 0.1, -0.27, 0],
  [3, -4.6, 8.6, 0, -0.02, -0.262, 0],
  [3.5, -5, 8.3, 0, -0.02, -0.262, 0],
  [4, -4.2, 8.6, 0, 0.1, -0.27, 0],
  [5, -3.6, 8.6, 0, 0.12, -0.27, 0],
];
const NARROW: readonly Key[] = [
  [0, -3.8, 13.2, 0, 0.1, 0, 0.155],
  [0.5, -3.8, 13.2, 0, 0.1, 0, 0.155],
  [1, -3.4, 15.5, 0.05, 0, 0, -0.183],
  [1.5, -3.2, 15.3, 0.05, 0, 0, -0.183],
  [2, -3.8, 15.5, 0, 0, 0, -0.183],
  [2.5, -4, 15.1, 0, 0, 0, -0.183],
  [3, -5.4, 14.8, 0, 0, 0, -0.183],
  [3.5, -5.8, 14.5, 0, 0, 0, -0.183],
  [4, -4.6, 15.5, 0, 0.1, 0, -0.183],
  [5, -4, 15.5, 0, 0.1, 0, -0.183],
];

export interface View {
  /** Pixels per unit at a typical distance: the size at which pictures are laid out. */
  unit: number;
  project: (box: Box, at: Place, ppu: number) => string;
  /** The point on the desk behind a point on the screen. */
  desk: (x: number, y: number) => [number, number];
}

/** What the camera sees at moment p on a screen of this size. `lean` moves the viewer's head, -1 to 1 each way. */
export function look(p: number, narrow: boolean, width: number, height: number, lean = [0, 0]): View {
  const keys = narrow ? NARROW : WIDE;
  let i = 0;
  while (i < keys.length - 2 && p > keys[i + 1][0]) i++;
  const t = ease((p - keys[i][0]) / (keys[i + 1][0] - keys[i][0]));
  const [, y0, cz, x0, ty, sx, sy] = keys[i].map((v, k) => lerp(v, keys[i + 1][k], t));
  const cx = x0 + lean[0] * 0.32;
  const cy = y0 + lean[1] * 0.4;
  // The scene is framed for one shape of screen and fills any other, cut at the sides that matter least
  const aspect = narrow ? 720 / 1558 : 1.6;
  const cover = Math.max(height, width / aspect);
  // Tablets start filled edge to edge like the still picture, then step back so the paper stays clear of the words
  const h = narrow && width > height * 0.62 ? lerp(cover, height, seg(p, 0.42, 0.8)) : cover;
  const w = h * aspect;
  const left = narrow ? (width - w) / 2 : width - w;
  const top = (height - h) * (narrow ? 0.5 * Math.min(1, p / 0.8) : 0.5);
  const K = ((narrow ? 58 : 50) / 24) * h;
  const midX = left + w / 2 - sx * h;
  const midY = top + h / 2 + sy * h;
  // Camera axes: it looks at (0, ty, 0) with "up" pointing away from the viewer
  const fl = Math.hypot(cx, ty - cy, cz);
  const f = [-cx / fl, (ty - cy) / fl, -cz / fl];
  const rl = Math.hypot(f[1], f[0]);
  const r = [f[1] / rl, -f[0] / rl, 0];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const see = (x: number, y: number, z: number, point: number) => {
    const dx = x - cx * point;
    const dy = y - cy * point;
    const dz = z - cz * point;
    const a = r[0] * dx + r[1] * dy + r[2] * dz;
    const b = u[0] * dx + u[1] * dy + u[2] * dz;
    const d = f[0] * dx + f[1] * dy + f[2] * dz;
    return [K * a + midX * d, -K * b + midY * d, d];
  };
  return {
    unit: K / (narrow ? 15 : 9.3),
    desk(px, py) {
      const a = (px - midX) / K;
      const b = (midY - py) / K;
      const [dx, dy, dz] = [0, 1, 2].map((k) => f[k] + r[k] * a + u[k] * b);
      return [cx - (dx * cz) / dz, cy - (dy * cz) / dz];
    },
    project(box, at, ppu) {
      const { x, y, z, r: rz, rx = 0, ry = 0, s = 1 } = at;
      const [cr, sr, cX, sX, cY, sY] = [cos(rz), sin(rz), cos(rx), sin(rx), cos(ry), sin(ry)];
      // The thing's own right and up, turned by rx, then ry, then rz
      const A = see(cr * cY * s, sr * cY * s, -sY * s, 0);
      const B = see((cr * sY * sX - sr * cX) * s, (sr * sY * sX + cr * cX) * s, cY * sX * s, 0);
      const O = see(x, y, z, 1);
      const m = [0, 1, 2].map((k) => [A[k] / ppu, -B[k] / ppu, O[k] + A[k] * box[0] + B[k] * box[3]]);
      const q = m[2][2];
      const v = (n: number) => (n / q).toFixed(7);
      return `matrix3d(${v(m[0][0])},${v(m[1][0])},0,${v(m[2][0])},${v(m[0][1])},${v(m[1][1])},0,${v(m[2][1])},0,0,1,0,${v(m[0][2])},${v(m[1][2])},0,1)`;
    },
  };
}
