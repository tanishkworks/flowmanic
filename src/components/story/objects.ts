import {
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** The stationery on the desk. Every object is one mesh with its colours in the vertices, so each costs one draw call. */

export const GREEN = '#0b3d2e';
export const LEAF = '#14614a';
export const PINK = '#ff8fb0';
export const MARIGOLD = '#ffb71b';
export const WHITE = '#ffffff';

/** Gives a geometry one flat colour and drops what merging does not need. */
export function paint(g: BufferGeometry, hex: string): BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  out.deleteAttribute('uv');
  const c = new Color(hex);
  const n = out.getAttribute('position').count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  out.setAttribute('color', new Float32BufferAttribute(a, 3));
  return out;
}

export function merge(parts: BufferGeometry[]): BufferGeometry {
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  if (!g) throw new Error('geometry merge failed');
  return g;
}

/** A turned part: pairs of [radius, height], bottom to top. Points are doubled so the edges stay crisp. */
function turned(profile: [number, number][], hex: string, seg = 28): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < profile.length - 1; i++) {
    const [r0, y0] = profile[i];
    const [r1, y1] = profile[i + 1];
    parts.push(paint(new LatheGeometry([new Vector2(r0, y0), new Vector2(r1, y1)], seg), hex));
  }
  return merge(parts);
}

/** Pink felt marker. The nib is at the origin and the body points up. */
export function markerGeometry(): BufferGeometry {
  return merge([
    turned([[0, 0], [0.028, 0.012], [0.05, 0.13], [0.05, 0.16]], PINK),
    turned([[0.05, 0.15], [0.09, 0.17], [0.125, 0.36], [0.125, 0.4]], WHITE),
    turned([[0.125, 0.4], [0.165, 0.42], [0.175, 0.47], [0.175, 1.62], [0.165, 1.65]], PINK),
    turned([[0.165, 1.65], [0.178, 1.66], [0.178, 1.78]], WHITE),
    turned([[0.178, 1.78], [0.178, 1.9], [0.15, 1.96], [0, 1.97]], GREEN),
  ]);
}

/** Fat marigold highlighter with a slanted nib. The nib is at the origin and the body points up. */
export function highlighterGeometry(): BufferGeometry {
  const nib = new BoxGeometry(0.15, 0.24, 0.1);
  const p = nib.getAttribute('position');
  for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setY(i, p.getY(i) + (p.getX(i) > 0 ? 0.075 : 0));
  nib.translate(0, 0.12, 0);
  nib.computeVertexNormals();
  const body = merge([
    turned([[0.1, 0.18], [0.14, 0.2], [0.17, 0.42], [0.17, 0.46]], WHITE, 32),
    turned([[0.17, 0.46], [0.25, 0.5], [0.27, 0.56], [0.27, 1.5]], GREEN, 32),
    turned([[0.273, 1.5], [0.273, 1.6]], WHITE, 32),
    turned([[0.27, 1.6], [0.27, 1.88], [0.24, 1.94], [0, 1.95]], MARIGOLD, 32),
  ]);
  body.scale(1.12, 1, 0.82);
  body.computeVertexNormals();
  return merge([paint(nib, MARIGOLD), body]);
}

/** Rubber stamp: green turned handle on a white block with a pink pad. The pad is at the origin. */
export function stampGeometry(): BufferGeometry {
  const curve: [number, number][] = [];
  for (let i = 0; i <= 22; i++) {
    const t = i / 22;
    // waist, then a round knob
    const r = t < 0.55 ? 0.27 - 0.15 * Math.sin((t / 0.55) * Math.PI * 0.62) : 0.13 + 0.17 * Math.sin(((t - 0.55) / 0.45) * Math.PI);
    curve.push([Math.max(0, t === 1 ? 0 : r), 0.34 + t * 0.92]);
  }
  const knob = new LatheGeometry(curve.map(([r, y]) => new Vector2(r, y)), 30);
  return merge([
    turned([[0, 0], [0.4, 0], [0.4, 0.09]], PINK, 34),
    turned([[0.4, 0.09], [0.46, 0.1], [0.46, 0.28], [0.42, 0.34], [0, 0.34]], WHITE, 34),
    paint(knob, GREEN),
  ]);
}

/** Paper clip, bent from one wire. Lies in the XY plane, about 1.3 tall. */
export function clipGeometry(): BufferGeometry {
  const pts: Vector3[] = [];
  const line = (x0: number, y0: number, x1: number, y1: number) => {
    for (let i = 0; i < 4; i++) pts.push(new Vector3(x0 + ((x1 - x0) * i) / 4, y0 + ((y1 - y0) * i) / 4, 0));
  };
  const arc = (cx: number, cy: number, r: number, a0: number, a1: number) => {
    for (let i = 0; i < 9; i++) {
      const a = a0 + ((a1 - a0) * i) / 9;
      pts.push(new Vector3(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 0));
    }
  };
  line(-0.11, 0.18, -0.11, -0.3);
  arc(0, -0.3, 0.11, Math.PI, Math.PI * 2);
  line(0.11, -0.3, 0.11, 0.42);
  arc(-0.06, 0.42, 0.17, 0, Math.PI);
  line(-0.23, 0.42, -0.23, -0.42);
  arc(0, -0.42, 0.23, Math.PI, Math.PI * 2);
  line(0.23, -0.42, 0.23, 0.26);
  pts.push(new Vector3(0.23, 0.28, 0));
  // Bend the inner loop forward a little so it reads as wire holding something
  pts.forEach((v, i) => (v.z = i < 16 ? 0.045 : 0));
  return paint(new TubeGeometry(new CatmullRomCurve3(pts), 130, 0.036, 8), GREEN);
}

/** Paper plane, nose towards +Z. White wings, pink keel. */
export function planeGeometry(): BufferGeometry {
  const tri = (v: number[], hex: string) => {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(v, 3));
    g.computeVertexNormals();
    g.setAttribute('uv', new Float32BufferAttribute(new Float32Array((v.length / 3) * 2), 2));
    return paint(g, hex);
  };
  const nose = [0, 0, 0.8];
  const wing = (s: number) => [
    ...tri([...nose, s * 0.05, 0.02, -0.6, s * 0.62, 0.12, -0.6], WHITE).getAttribute('position').array,
  ];
  const keel = (s: number) => [...nose, 0, -0.3, -0.55, s * 0.05, 0.02, -0.6];
  return merge([tri(wing(1), WHITE), tri(wing(-1), WHITE), tri(keel(1), PINK), tri(keel(-1), PINK)]);
}

/** Eraser: pink block in a green and white sleeve. */
export function eraserGeometry(): BufferGeometry {
  const slab = (w: number, h: number, d: number, x: number, hex: string) => paint(new BoxGeometry(w, h, d).translate(x, h / 2, 0), hex);
  return merge([slab(0.86, 0.24, 0.42, 0, PINK), slab(0.36, 0.255, 0.435, 0.2, GREEN), slab(0.07, 0.258, 0.438, -0.01, WHITE)]);
}

export function poleGeometry(): BufferGeometry {
  return new CylinderGeometry(0.012, 0.012, 1, 6).translate(0, 0.5, 0);
}
