import {
  BoxGeometry,
  BufferGeometry,
  Color,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,

  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  Vector3,
  type Texture,
} from 'three';
import { GREEN, LEAF, MARIGOLD, PINK, WHITE, merge, paint, poleGeometry } from './objects';

/** The little town of companies: 40 buildings, of which a few have a job that fits. */

const COLS = 6;
const ROWS = 7;
const PITCH_X = 1.02;
const PITCH_Z = 1.34;
/** Two plots stay empty and hold trees. */
const PARKS = new Set([15, 32]);
/** The buildings with a matching job. */
const MATCHES = [2, 7, 10, 13, 18, 21, 28, 31, 36, 39];
export const MATCH_COUNT = MATCHES.length;

const DARK_MARIGOLD = '#f09d00';
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const spring = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.cos(t * Math.PI * 2.5) * (1 - t) ** 2);

interface Building {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  color: string;
  order: number;
}

export interface Spot {
  position: Vector3;
  quaternion: Quaternion;
}

export interface Town {
  group: Group;
  /** Where an application waits above each matching building, in town space. */
  waiting: Vector3[];
  /** Where it lands once the reader presses Apply. */
  doorsteps: Spot[];
  /** 0 flat ground, 1 built. */
  setGrown(t: number): void;
  /** 0 every building in full colour, 1 only the matching ones, each with its flag up. */
  setMatched(t: number): void;
}

export function createTown(rand: (i: number) => number, sign: Texture): Town {
  const group = new Group();
  const list: Building[] = [];
  const palette = [WHITE, GREEN, PINK, WHITE, DARK_MARIGOLD, GREEN, WHITE, GREEN];
  const parks: [number, number][] = [];
  for (let i = 0; i < COLS * ROWS; i++) {
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    const x = (col - (COLS - 1) / 2) * PITCH_X;
    const z = (row - (ROWS - 1) / 2) * PITCH_Z;
    if (PARKS.has(i)) {
      parks.push([x, z]);
      continue;
    }
    const back = 1 - row / (ROWS - 1);
    list.push({
      x: x + (rand(i + 3) - 0.5) * 0.08,
      z: z - 0.18,
      w: 0.56 + rand(i + 40) * 0.2,
      d: 0.42 + rand(i + 80) * 0.12,
      h: 0.42 + rand(i + 120) * 0.5 + back * 0.75 * rand(i + 160),
      color: palette[(col * 3 + row * 5 + Math.floor(rand(i + 9) * 2)) % palette.length],
      order: rand(i + 200),
    });
  }

  const lit = (extra = {}) => new MeshLambertMaterial(extra);
  const items: { mesh: InstancedMesh; base: Matrix4[]; owner: number[]; colors: Color[]; faded: Color[] }[] = [];
  const o = new Object3D();
  /** Collects instances for one shape; `owner` is the building each grows with. */
  const layer = (geo: BufferGeometry, mat: MeshLambertMaterial, shadow: boolean) => {
    const base: Matrix4[] = [];
    const colors: Color[] = [];
    const owner: number[] = [];
    return {
      add(b: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, color: string, ry = 0) {
        o.position.set(x, y, z);
        o.rotation.set(0, ry, 0);
        o.scale.set(sx, sy, sz);
        o.updateMatrix();
        base.push(o.matrix.clone());
        colors.push(new Color(color));
        owner.push(b);
      },
      done() {
        const mesh = new InstancedMesh(geo, mat, base.length);
        colors.forEach((c, i) => mesh.setColorAt(i, c));
        mesh.castShadow = shadow;
        mesh.receiveShadow = shadow;
        mesh.frustumCulled = false;
        group.add(mesh);
        // Buildings that do not match turn into plain marigold paper, light parts lighter than dark ones
        const faded = colors.map((c, i) => {
          if (MATCHES.includes(owner[i]) || mat.vertexColors) return c;
          const light = 0.3 * c.r + 0.6 * c.g + 0.1 * c.b;
          return new Color('#f0a417').lerp(new Color('#ffd98a'), owner[i] < 0 ? 0.15 : light);
        });
        items.push({ mesh, base, owner, colors, faded });
      },
    };
  };

  const box = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const pane = new PlaneGeometry(1, 1);
  // A ridge roof: the box with its top edge pinched together
  const ridge = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0).toNonIndexed();
  const rp = ridge.getAttribute('position');
  for (let i = 0; i < rp.count; i++) if (rp.getY(i) > 0.5) rp.setZ(i, 0);
  ridge.computeVertexNormals();

  const boxes = layer(box, lit(), true);
  const roofs = layer(ridge, lit(), true);
  const panes = layer(pane, lit(), false);
  const signs = layer(new PlaneGeometry(1, 1), lit({ map: sign }), false);

  list.forEach((b, i) => {
    const front = b.z + b.d / 2;
    const accent = b.color === GREEN ? MARIGOLD : GREEN;
    const second = b.color === PINK ? WHITE : PINK;
    boxes.add(i, b.x, 0, b.z, b.w, b.h, b.d, b.color);
    boxes.add(i, b.x, 0, b.z, b.w + 0.05, 0.04, b.d + 0.05, WHITE);
    const kind = Math.floor(rand(i + 300) * 3);
    const signed = i % 6 === 1 && !MATCHES.includes(i);
    if (kind === 0 && !signed && !MATCHES.includes(i)) {
      roofs.add(i, b.x, b.h, b.z, b.w + 0.1, 0.24, b.d + 0.12, b.color === GREEN ? PINK : b.color === WHITE ? GREEN : WHITE);
    } else {
      boxes.add(i, b.x, b.h, b.z, b.w + 0.06, 0.05, b.d + 0.06, b.color === WHITE ? (i % 2 ? GREEN : DARK_MARIGOLD) : WHITE);
      if (!signed) boxes.add(i, b.x - b.w * 0.2, b.h + 0.05, b.z - 0.05, 0.15, 0.1, 0.15, b.color === GREEN ? PINK : GREEN);
    }
    if (signed) {
      boxes.add(i, b.x, b.h + 0.05, b.z + b.d * 0.3, 0.56, 0.23, 0.03, WHITE);
      signs.add(i, b.x, b.h + 0.165, b.z + b.d * 0.3 + 0.018, 0.56, 0.22, 1, WHITE);
    }
    // door, step, letterbox
    boxes.add(i, b.x - b.w * 0.22, 0, front, 0.15, 0.24, 0.025, accent);
    boxes.add(i, b.x - b.w * 0.22, 0, front + 0.03, 0.2, 0.03, 0.08, WHITE);
    boxes.add(i, b.x + b.w * 0.36, 0, front + 0.1, 0.02, 0.12, 0.02, GREEN);
    boxes.add(i, b.x + b.w * 0.36, 0.12, front + 0.1, 0.09, 0.07, 0.12, b.color === PINK ? GREEN : PINK);
    // windows on the front and on the two sides
    const floors = Math.max(1, Math.floor((b.h - 0.16) / 0.21));
    for (let f = 0; f < floors; f++) {
      const y = 0.32 + f * 0.21;
      if (y + 0.08 > b.h) break;
      for (let k = 0; k < 3; k++) {
        const c = rand(i * 31 + f * 7 + k) > 0.82 ? second : accent;
        panes.add(i, b.x + (k - 1) * b.w * 0.29, y, front + 0.004, 0.1, 0.12, 1, c);
      }
      for (const s of [1, -1]) {
        for (let k = 0; k < 2; k++) {
          panes.add(i, b.x + s * (b.w / 2 + 0.004), y, b.z + (k - 0.5) * b.d * 0.46, 0.1, 0.12, 1, accent, (s * Math.PI) / 2);
        }
      }
    }
  });
  // white dashes down the streets
  for (let r = 0; r < ROWS; r++) {
    for (let k = 0; k < 13; k++) {
      boxes.add(-1, (k - 6) * 0.5, 0, (r - (ROWS - 1) / 2 + 0.5) * PITCH_Z - 0.02, 0.2, 0.006, 0.03, WHITE);
    }
  }
  [boxes, roofs, panes, signs].forEach((l) => l.done());

  const crown = paint(new IcosahedronGeometry(0.15, 1).translate(0, 0.36, 0), LEAF);
  const trunk = paint(new BoxGeometry(0.04, 0.26, 0.04).translate(0, 0.13, 0), PINK);
  const trees = layer(merge([crown, trunk]), lit({ vertexColors: true }), true);
  parks.forEach(([x, z], k) => {
    for (let i = 0; i < 6; i++) trees.add(-1, x + ((i % 3) - 1) * 0.3, 0, z + (i < 3 ? -0.22 : 0.14), 1, 0.85 + rand(k * 9 + i) * 0.5, 1, WHITE);
  });
  for (let i = 0; i < 16; i++) {
    const side = i % 2 ? 1 : -1;
    trees.add(-1, side * (COLS / 2 + 0.12) * PITCH_X, 0, (Math.floor(i / 2) - 3.5) * 1.2 + rand(i) * 0.3, 1.1, 0.9 + rand(i + 60) * 0.7, 1.1, WHITE);
  }
  trees.done();

  // ---------- one flag for each match ----------
  const poles = new InstancedMesh(poleGeometry(), lit({ color: GREEN }), MATCH_COUNT);
  const cloths = new InstancedMesh(new BoxGeometry(0.4, 0.25, 0.012).translate(0.2, 0, 0), lit({ color: PINK }), MATCH_COUNT);
  poles.castShadow = cloths.castShadow = true;
  poles.frustumCulled = cloths.frustumCulled = false;
  group.add(poles, cloths);
  const waiting = MATCHES.map((i) => new Vector3(list[i].x - list[i].w * 0.1, list[i].h + 1.15, list[i].z));
  const doorsteps: Spot[] = MATCHES.map((i) => ({
    position: new Vector3(list[i].x - list[i].w * 0.05, 0.13, list[i].z + list[i].d / 2 + 0.24),
    quaternion: new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -1.05),
  }));

  const m = new Matrix4();
  const squash = new Matrix4();
  let grown = -1;
  const setGrown = (t: number) => {
    if (t === grown) return;
    grown = t;
    const heights = list.map((b) => Math.max(0.0001, spring(clamp((t - b.order * 0.5) / 0.5))));
    for (const { mesh, base, owner } of items) {
      base.forEach((b, i) => {
        squash.makeScale(1, owner[i] < 0 ? Math.max(0.0001, clamp(t * 2)) : heights[owner[i]], 1);
        mesh.setMatrixAt(i, m.multiplyMatrices(squash, b));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  };

  let matched = -1;
  const tint = new Color();
  const setMatched = (t: number) => {
    if (t === matched) return;
    matched = t;
    const fade = clamp(t * 1.6);
    for (const { mesh, colors, faded } of items) {
      colors.forEach((c, i) => mesh.setColorAt(i, tint.lerpColors(c, faded[i], fade)));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    poles.visible = cloths.visible = t > 0;
    MATCHES.forEach((i, k) => {
      const b = list[i];
      const up = spring(clamp((t - 0.15 - k * 0.04) / 0.45));
      o.rotation.set(0, 0, 0);
      o.position.set(b.x + b.w * 0.3, b.h, b.z);
      o.scale.set(1.4, Math.max(0.0001, up * 0.8), 1.4);
      o.updateMatrix();
      poles.setMatrixAt(k, o.matrix);
      o.position.y = b.h + up * 0.8 - 0.14;
      o.scale.setScalar(Math.max(0.0001, clamp(up)));
      o.rotation.y = -0.25;
      o.updateMatrix();
      cloths.setMatrixAt(k, o.matrix);
    });
    poles.instanceMatrix.needsUpdate = cloths.instanceMatrix.needsUpdate = true;
  };
  setGrown(1);
  setMatched(0);
  return { group, waiting, doorsteps, setGrown, setMatched };
}
