import {
  BackSide,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  FrontSide,
  Group,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshPhongMaterial,
  MultiplyBlending,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  Scene,
  ShadowMaterial,
  Vector3,
  WebGLRenderer,
  type Texture,
} from 'three';
import { clipGeometry, eraserGeometry, highlighterGeometry, markerGeometry, planeGeometry, stampGeometry } from './objects';
import {
  SHEET_H,
  SHEET_W,
  drawAfter,
  drawBefore,
  drawEnvelopeFront,
  drawPocket,
  drawPostmark,
  drawSign,
  drawSlip,
  markStrokes,
  type Stroke,
} from './textures';
import { MATCH_COUNT, createTown } from './town';

/**
 * The homepage story, driven by one number `p`:
 *   0  a two-column resume standing on a desk among pens, a stamp and a paper plane
 *   1  the same resume face on; the pink marker has drawn what software cannot read
 *   2  turned over: the rewritten version, with the matched words highlighted
 *   3  folded, sealed and stamped as ready
 *   4  a small town of companies; the few with a matching job keep their colour, and an application waits above each
 *   5  the reader has pressed Apply, and the applications drop to the doors
 * Nothing is drawn while `p` and the pointer are still, so an idle page costs no battery.
 */

const W = 2.1;
const H = 2.97;
const THIRD = H / 3;
const ENV_W = 2.26;
const ENV_H = 1.13;
const FLOOR = -1.56;
const TOWN_Z = -15;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const span = (v: number, a: number, b: number) => clamp((v - a) / (b - a));
const ease = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Repeatable "random" so the picture is the same on every visit. */
const rand = (i: number) => {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export interface StoryHandle {
  setProgress(p: number): void;
  destroy(): void;
}

interface Options {
  canvas: HTMLCanvasElement;
  font: string;
  /** The visitor asked for 3D, so a slow device is not turned away. */
  asked?: boolean;
  /** Draw fewer pixels and softer shadows from the start. */
  light?: boolean;
  /** Called after the first frame is on screen. */
  onReady: () => void;
  /** Called if the graphics chip drops the canvas; the page then shows a still picture. */
  onLost: () => void;
}

interface Pose {
  at: Vector3;
  turn: Quaternion;
}

const UP = new Vector3(0, 1, 0);
const pose = (x: number, y: number, z: number, body: [number, number, number], spin = 0): Pose => ({
  at: new Vector3(x, y, z),
  turn: new Quaternion().setFromUnitVectors(UP, new Vector3(...body).normalize()).multiply(new Quaternion().setFromAxisAngle(UP, spin)),
});

/** Camera stops: [p, target x, y, z, sideways angle, height angle, distance]. */
const SHOTS: number[][] = [
  [0, 0.02, -0.12, 0, 0, 0.17, 9.5],
  [0.7, 0, -0.06, 0, 0, 0.07, 8.9],
  [2.95, 0, -0.06, 0, 0, 0.07, 8.9],
  [3.18, 0, -0.1, -1, 0, 0.18, 9.8],
  [3.55, 0.55, FLOOR + 0.4, TOWN_Z, 0, 0.8, 21.4],
  [4, 0.55, FLOOR + 0.4, TOWN_Z, 0.03, 0.76, 20.8],
  [4.7, 0.45, FLOOR + 0.6, TOWN_Z + 0.2, 0.12, 0.62, 19],
  [5, 0.45, FLOOR + 0.6, TOWN_Z + 0.2, 0.14, 0.61, 18.8],
];

/** Pen strokes as flat ribbons that can be revealed from start to end. */
class Ribbon {
  readonly geometry = new BufferGeometry();
  private lengths: number[] = [];
  private spots: { at: number; x: number; y: number }[] = [];
  private total = 0;

  constructor(strokes: Stroke[], toLocal: (px: number, py: number) => [number, number], private lift: number) {
    const pos: number[] = [];
    const idx: number[] = [];
    let last: [number, number] | null = null;
    for (const s of strokes) {
      // Straight strokes get extra points so they follow the bend of the paper
      const pts: [number, number][] = [];
      s.points.forEach((pt, i) => {
        const next = s.points[i + 1];
        pts.push(pt);
        if (next && s.points.length === 2) for (let k = 1; k < 10; k++) pts.push([mix(pt[0], next[0], k / 10), mix(pt[1], next[1], k / 10)]);
      });
      pts.forEach((pt, i) => {
        const a = pts[Math.max(0, i - 1)];
        const b = pts[Math.min(pts.length - 1, i + 1)];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const nx = (-(b[1] - a[1]) / len) * (s.width / 2);
        const ny = ((b[0] - a[0]) / len) * (s.width / 2);
        const [x0, y0] = toLocal(pt[0] + nx, pt[1] + ny);
        const [x1, y1] = toLocal(pt[0] - nx, pt[1] - ny);
        const [x, y] = toLocal(pt[0], pt[1]);
        // Moving between strokes takes time too, but less
        if (last) this.total += Math.hypot(x - last[0], y - last[1]) * (i === 0 ? 0.45 : 1);
        last = [x, y];
        const n = pos.length / 3;
        pos.push(x0, y0, 0, x1, y1, 0);
        this.spots.push({ at: this.total, x, y });
        if (i > 0) {
          idx.push(n - 2, n - 1, n, n - 1, n + 1, n);
          this.lengths.push(this.total);
        }
      });
    }
    this.geometry.setAttribute('position', new Float32BufferAttribute(pos, 3));
    this.geometry.setAttribute('normal', new Float32BufferAttribute(new Float32Array(pos.length).fill(0).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
    this.geometry.setIndex(idx);
  }

  bend(k: number) {
    const p = this.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setZ(i, k * (p.getX(i) / (W / 2)) ** 2 + this.lift);
    p.needsUpdate = true;
    this.geometry.computeBoundingSphere();
  }

  /** Shows the first part of the strokes and returns where the pen is. */
  reveal(q: number, out: Vector3): Vector3 {
    const at = q * this.total;
    let n = 0;
    while (n < this.lengths.length && this.lengths[n] <= at) n++;
    this.geometry.setDrawRange(0, n * 6);
    let i = 1;
    while (i < this.spots.length - 1 && this.spots[i].at < at) i++;
    const a = this.spots[i - 1];
    const b = this.spots[i];
    const t = span(at, a.at, Math.max(a.at + 1e-6, b.at));
    return out.set(mix(a.x, b.x, t), mix(a.y, b.y, t), 0);
  }
}

export function createStory({ canvas, font, asked = false, light = false, onReady, onLost: onGone }: Options): StoryHandle | null {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  const small = Math.min(window.innerWidth, window.innerHeight) < 700;
  let ratio = light ? 1 : Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(ratio);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 1, 60);

  // Light bounces off a marigold desk, so the shaded sides turn warm instead of grey
  scene.add(new HemisphereLight(0xffffff, 0xffe9c4, 2.35));
  const sun = new DirectionalLight(0xfffaf0, 1.75);
  const SUN = new Vector3(-4.6, 7.2, 8.4);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(light ? 512 : small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -5.4, right: 5.4, top: 5.4, bottom: -5.4, near: 0.5, far: 26 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.radius = 3;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.025;
  scene.add(sun, sun.target);

  // The desk and the backdrop are the page's own marigold; only the shadows on them are drawn
  const SHADE = new Color('#a45a00');
  const floor = new Mesh(new PlaneGeometry(60, 60), new ShadowMaterial({ color: SHADE, opacity: 0.5 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, FLOOR, -10);
  const backdropMat = new ShadowMaterial({ color: SHADE, opacity: 0.4 });
  const backdrop = new Mesh(new PlaneGeometry(40, 24), backdropMat);
  backdrop.position.set(0, FLOOR + 12, -2.1);
  floor.receiveShadow = backdrop.receiveShadow = true;
  scene.add(floor, backdrop);

  // ---------- the sheet: three hinged panels, so it can be folded like a letter ----------
  const before = drawBefore(font, aniso);
  const { map: after, marks: matched } = drawAfter(font, aniso);
  // The rewritten side is on the back of the sheet, so its print is mirrored to read the right way round
  after.wrapS = RepeatWrapping;
  after.repeat.x = -1;

  const matBefore = new MeshLambertMaterial({ map: before, side: FrontSide });
  const matAfter = new MeshLambertMaterial({ map: after, side: BackSide });
  const matBlank = new MeshLambertMaterial({ color: 0xffffff, side: FrontSide });

  const SEG = 24;
  const panelGeometry = (third: number, yTop: number): BufferGeometry => {
    const g = new BufferGeometry();
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= SEG; i++) {
      const u = i / SEG;
      const x = (u - 0.5) * W;
      pos.push(x, yTop, 0, x, yTop - THIRD, 0);
      uv.push(u, 1 - third / 3, u, 1 - (third + 1) / 3);
      if (i < SEG) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(new Float32Array(pos.length).fill(0), 3));
    g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  };
  const geos = [panelGeometry(0, THIRD), panelGeometry(1, THIRD / 2), panelGeometry(2, 0)];
  const hingeY = [THIRD / 2, 0, -THIRD / 2];

  const PX = W / SHEET_W;
  const pen = new Ribbon(markStrokes(font), (x, y) => [x * PX - W / 2, H / 2 - (y / SHEET_H) * H], 0.008);
  const penMesh = new Mesh(pen.geometry, new MeshBasicMaterial({ color: '#ff6f9b', side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
  // Highlighter ink goes on each panel separately, so it folds with the letter
  const inkMat = new MeshBasicMaterial({ color: '#ffbf2e', side: DoubleSide, blending: MultiplyBlending, premultipliedAlpha: true, transparent: true, depthWrite: false });
  const panelOf = (s: Stroke) => Math.min(2, Math.floor((s.points[0][1] / SHEET_H) * 3));
  const perPanel = [0, 1, 2].map((i) => matched.filter((s) => panelOf(s) === i));
  const ink = perPanel.map((list, i) => new Ribbon(list, (x, y) => [W / 2 - x * PX, H / 2 - (y / SHEET_H) * H - hingeY[i]], -0.006));
  // How far along the whole job each panel starts and ends
  const share = perPanel.map((l) => l.length / matched.length);

  let curl = NaN;
  const setCurl = (k: number) => {
    if (Math.abs(k - curl) < 0.0005) return;
    curl = k;
    for (const g of geos) {
      const p = g.getAttribute('position');
      const n = g.getAttribute('normal');
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) / (W / 2);
        p.setZ(i, k * x * x);
        const slope = (2 * k * x) / (W / 2);
        const len = Math.hypot(slope, 1);
        n.setXYZ(i, -slope / len, 0, 1 / len);
      }
      p.needsUpdate = true;
      n.needsUpdate = true;
      g.computeBoundingSphere();
    }
    pen.bend(k);
    ink.forEach((r) => r.bend(k));
  };

  const sheet = new Group();
  const hinges: Group[] = [];
  const fronts: Mesh[] = [];
  const inkMeshes: Mesh[] = [];
  geos.forEach((g, i) => {
    const hinge = new Group();
    hinge.position.y = hingeY[i];
    const front = new Mesh(g, matBefore);
    const back = new Mesh(g, matAfter);
    front.castShadow = back.castShadow = true;
    front.receiveShadow = back.receiveShadow = true;
    const wet = new Mesh(ink[i].geometry, inkMat);
    wet.renderOrder = 2;
    hinge.add(front, back, wet);
    hinges.push(hinge);
    fronts.push(front);
    inkMeshes.push(wet);
    sheet.add(hinge);
  });
  penMesh.renderOrder = 2;
  sheet.add(penMesh);
  scene.add(sheet);

  // ---------- the slip: what software reads, jumbled on one side and clean on the other ----------
  const SLIP_W = 1.02;
  const SLIP_H = 2.39;
  const slipGeo = new PlaneGeometry(SLIP_W, SLIP_H, 1, 30);
  const sp = slipGeo.getAttribute('position');
  for (let i = 0; i < sp.count; i++) {
    const t = sp.getY(i) / SLIP_H + 0.5;
    sp.setZ(i, Math.sin(t * 5.2) * 0.045 + 0.3 * Math.max(0, t - 0.9) ** 1.2);
  }
  slipGeo.computeVertexNormals();
  const slipBack = drawSlip(font, aniso, 'after');
  slipBack.wrapS = RepeatWrapping;
  slipBack.repeat.x = -1;
  const slip = new Group();
  slip.add(
    new Mesh(slipGeo, new MeshLambertMaterial({ map: drawSlip(font, aniso, 'before'), side: FrontSide })),
    new Mesh(slipGeo, new MeshLambertMaterial({ map: slipBack, side: BackSide })),
  );
  slip.children.forEach((m) => (m.castShadow = m.receiveShadow = true));
  scene.add(slip);

  // ---------- one large envelope ----------
  const matAddress = new MeshLambertMaterial({ map: drawEnvelopeFront(font, aniso) });
  const matPocket = new MeshLambertMaterial({ map: drawPocket(aniso) });
  const matFlap = new MeshLambertMaterial({ color: '#e6efe9', side: DoubleSide });
  const envelope = new Group();
  const envGeo = new PlaneGeometry(ENV_W, ENV_H);
  const address = new Mesh(envGeo, matAddress);
  address.rotation.y = Math.PI;
  address.position.z = -0.05;
  const lining = new Mesh(envGeo, new MeshLambertMaterial({ color: '#ff8fb0' }));
  lining.position.z = -0.045;
  const pocket = new Mesh(new PlaneGeometry(ENV_W, ENV_H), matPocket);
  pocket.position.z = 0.09;
  const flap = new Group();
  flap.position.set(0, ENV_H / 2, 0.095);
  const flapGeo = new BufferGeometry();
  const fw = ENV_W / 2;
  const fh = ENV_H * 0.6;
  flapGeo.setAttribute('position', new Float32BufferAttribute([-fw, 0, 0, 0, fh, 0, fw, 0, 0, -fw * 0.16, fh * 0.95, 0, fw * 0.16, fh * 0.95, 0], 3));
  flapGeo.setIndex([0, 2, 4, 0, 4, 3, 3, 4, 1]);
  flapGeo.computeVertexNormals();
  const flapMesh = new Mesh(flapGeo, matFlap);
  flap.add(flapMesh);
  const postmark = new Mesh(new PlaneGeometry(0.5, 0.5), new MeshLambertMaterial({ map: drawPostmark(font, aniso), transparent: true, depthWrite: false }));
  postmark.position.set(-0.42, 0.2, -0.056);
  postmark.rotation.set(0, Math.PI, 0.25);
  for (const m of [address, pocket, flapMesh]) m.castShadow = m.receiveShadow = true;
  envelope.add(address, lining, pocket, flap, postmark);
  scene.add(envelope);

  // ---------- the stationery ----------
  const plastic = new MeshPhongMaterial({ vertexColors: true, shininess: 60, specular: 0x3a3a3a });
  const paper = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  const thing = (g: BufferGeometry, scale = 1, mat: MeshPhongMaterial | MeshLambertMaterial = plastic) => {
    const m = new Mesh(g, mat);
    m.castShadow = m.receiveShadow = true;
    m.scale.setScalar(scale);
    scene.add(m);
    return m;
  };
  const marker = thing(markerGeometry(), 1.08);
  const highlighter = thing(highlighterGeometry(), 1.02);
  const stamp = thing(stampGeometry(), 0.8);
  const clip = thing(clipGeometry(), 0.95);
  const eraser = thing(eraserGeometry(), 1);
  const plane = thing(planeGeometry(), 0.95, paper);

  // ---------- the town, and one application for each match ----------
  const town = createTown(rand, drawSign(font, aniso));
  town.group.position.set(0, FLOOR, TOWN_Z);
  town.group.rotation.y = 0.5;
  town.group.updateMatrixWorld(true);
  scene.add(town.group);

  const matSmall = new MeshLambertMaterial({ map: drawEnvelopeFront(font, aniso, 512), side: DoubleSide });
  const packs = new InstancedMesh(new PlaneGeometry(ENV_W, ENV_H), matSmall, MATCH_COUNT);
  packs.castShadow = packs.receiveShadow = true;
  packs.frustumCulled = false;
  scene.add(packs);
  const waiting = town.waiting.map((w) => w.applyMatrix4(town.group.matrixWorld));
  const doorsteps = town.doorsteps.map((l) => ({
    at: l.position.applyMatrix4(town.group.matrixWorld),
    turn: town.group.quaternion.clone().multiply(l.quaternion),
  }));

  // ---------- layout ----------
  let wide = true;
  let far = 1;
  const resize = () => {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    wide = window.innerWidth > 900;
    // The words take the left side on a wide screen, so the scene is centred in the right part
    if (wide) camera.setViewOffset(w, h, -0.235 * w, -0.02 * h, w, h);
    else camera.setViewOffset(w, h, 0, -0.045 * h, w, h);
    camera.updateProjectionMatrix();
    // Step back until the still life fits its part of the screen
    const room = 2 * Math.tan((15 * Math.PI) / 180) * 9.5 * camera.aspect * (wide ? 0.53 : 1);
    far = Math.max(wide ? 1 : 1.07, 4.25 / room);
  };

  let target = 0;
  let p = 0;
  let px = 0;
  let py = 0;
  let tx = 0;
  let ty = 0;

  const v = new Vector3();
  const v2 = new Vector3();
  const v3 = new Vector3();
  const q1 = new Quaternion();
  const q2 = new Quaternion();
  const dummy = new Object3D();
  const FACE = new Vector3(0, 0, 1);

  /** Moves an object between two poses, swinging out towards the viewer so it never cuts through the paper. */
  const place = (o: Object3D, a: Pose, b: Pose, t: number, swing = 0.7) => {
    o.position.lerpVectors(a.at, b.at, t);
    o.position.z += Math.sin(Math.PI * t) * swing;
    o.position.y += Math.sin(Math.PI * t) * swing * 0.4;
    o.quaternion.slerpQuaternions(a.turn, b.turn, t);
  };

  const G = FLOOR;
  const MARKER_HOME = pose(-0.22, G + 0.19, 1.5, [-0.92, 0.0, 0.39], 0.4);
  const MARKER_REST = pose(0.5, G + 0.19, 1.5, [-0.985, 0.0, 0.17], 0.4);
  const LIGHT_HOME = pose(1.42, G + 1.99, 0.35, [0, -1, 0], 0.5);
  const LIGHT_REST = pose(1.86, G + 1.99, -0.55, [0, -1, 0], 0.5);
  const STAMP_HOME = pose(-1.5, G, 0.62, [0, 1, 0]);
  const STAMP_AWAY = new Vector3(-0.9, G - 1.6, 4);
  const CLIP_HOME: Pose = { at: new Vector3(0.62, G + 0.05, 1.75), turn: new Quaternion().setFromAxisAngle(UP, 0.85).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2)) };
  const lightHome: Pose = { at: LIGHT_HOME.at.clone(), turn: LIGHT_HOME.turn };
  const drawing: Pose = { at: new Vector3(), turn: new Quaternion() };

  const shot = (at: number) => {
    let i = 0;
    while (i < SHOTS.length - 2 && at > SHOTS[i + 1][0]) i++;
    const a = SHOTS[i];
    const b = SHOTS[i + 1];
    const t = ease(span(at, a[0], b[0]));
    return a.map((x, k) => mix(x, b[k], t));
  };

  const arrange = () => {
    // ---------- camera and light ----------
    const [, cx, cy, cz, side, up, dist] = shot(p);
    const az = side - px * 0.07;
    const el = clamp(up + py * 0.035, 0.01, 1.4);
    const d = dist * far;
    v.set(cx, cy, cz);
    camera.position.set(cx + Math.sin(az) * Math.cos(el) * d, cy + Math.sin(el) * d, cz + Math.cos(az) * Math.cos(el) * d);
    camera.lookAt(v);
    camera.updateMatrixWorld();
    const away = ease(span(p, 3.1, 3.5));
    sun.target.position.set(0, mix(0, FLOOR, away), mix(-0.4, TOWN_Z, away));
    sun.position.copy(sun.target.position).add(SUN);
    backdropMat.opacity = 0.4 * (1 - ease(span(p, 3, 3.2)));
    backdrop.visible = p < 3.2;

    // ---------- sheet ----------
    const face = ease(span(p, 0, 0.42));
    const turn = ease(span(p, 1.05, 1.6));
    const u = p - 2;
    const flat = ease(span(u, 0.16, 0.3));
    const foldA = ease(span(u, 0.24, 0.45));
    const foldB = ease(span(u, 0.4, 0.62));
    const slide = ease(span(u, 0.55, 0.8));
    const seal = ease(span(u, 0.8, 0.98));
    const w = p - 3;
    const flip = ease(span(w, 0.02, 0.11));
    const loose = 1 - flat;
    sheet.visible = u < 0.99;
    const shift = 0.52 * ease(span(p, 0.4, 0.75)) * loose;
    sheet.position.set(mix(-0.12, 0, face) + shift, mix(-0.02, 0.06, face), mix(0, 0.35, Math.sin(Math.PI * turn)));
    sheet.scale.setScalar(mix(1.0, 1.06, face) * mix(1, 0.98, flat));
    sheet.rotation.set(
      mix(-0.1, 0, face) + py * 0.05 * loose,
      mix(-0.42, 0.05, face) + turn * (Math.PI - 0.14) + flat * 0.09 + px * 0.12 * loose,
      mix(0.045, -0.012, face) * (1 - turn) + turn * 0.02 * loose,
    );
    setCurl(mix(0.24, 0.05, face) * loose);
    // Once the old side faces away it becomes plain paper, so the folded letter looks clean
    for (const f of fronts) f.material = turn > 0.7 ? matBlank : matBefore;
    hinges[2].rotation.x = foldA * Math.PI * 0.992;
    hinges[0].rotation.x = -foldB * Math.PI * 0.984;
    sheet.updateMatrixWorld(true);

    const slipIn = ease(span(p, 0.45, 0.85)) * (1 - ease(span(u, 0.12, 0.3)));
    slip.visible = slipIn > 0;
    slip.position.set(-1.42, mix(FLOOR - 1.5, FLOOR + SLIP_H / 2 + 0.03, slipIn), 0.35);
    slip.rotation.set(0, 0.16 + ease(span(p, 1.2, 1.7)) * (Math.PI - 0.3) + px * 0.12, 0);

    // ---------- the pink marker draws its marks ----------
    MARKER_HOME.at.x = wide ? -0.22 : 0.06; // a phone has less room on the left
    const drawn = span(p, 0.44, 0.86);
    penMesh.visible = p > 0.44 && p < 1.5;
    pen.reveal(drawn, v);
    v.z = curl * (v.x / (W / 2)) ** 2 + 0.01;
    sheet.localToWorld(drawing.at.copy(v));
    drawing.turn.setFromUnitVectors(UP, v2.set(0.62, 0.5 + Math.sin(drawn * 40) * 0.02, 0.62).normalize());
    if (p < 0.7) place(marker, MARKER_HOME, drawing, ease(span(p, 0.18, 0.44)));
    else place(marker, drawing, MARKER_REST, ease(span(p, 0.87, 1.01)));

    // ---------- the highlighter sweeps the matched words ----------
    const swept = span(p, 1.56, 1.9);
    let from = 0;
    ink.forEach((r, i) => {
      inkMeshes[i].visible = swept > from;
      if (swept > from) r.reveal(span(swept, from, from + share[i]), v2);
      from += share[i];
    });
    // Follow the same three panels, so nib and ink stay together
    from = 0;
    v.set(0, 0, 0);
    for (let i = 0; i < 3; i++) {
      if (swept <= from + share[i] || i === 2) {
        ink[i].reveal(span(swept, from, from + share[i]), v);
        v.y += hingeY[i];
        break;
      }
      from += share[i];
    }
    v.z = curl * (v.x / (W / 2)) ** 2 - 0.012;
    sheet.localToWorld(drawing.at.copy(v));
    drawing.turn.setFromUnitVectors(UP, v2.set(0.55, 0.42, 0.72).normalize());
    lightHome.at.set(mix(1.42, 1.86, face), LIGHT_HOME.at.y, mix(0.35, -0.55, face));
    if (p < 1.75) place(highlighter, lightHome, drawing, ease(span(p, 1.36, 1.56)));
    else place(highlighter, drawing, LIGHT_REST, ease(span(p, 1.9, 1.99)));

    // ---------- the other things on the desk ----------
    const desk = p < 3.45;
    for (const o of [marker, highlighter, stamp, clip, eraser]) o.visible = desk;
    clip.position.copy(CLIP_HOME.at);
    clip.quaternion.copy(CLIP_HOME.turn);
    clip.position.z = mix(1.75, 1.95, face);
    eraser.position.set(mix(1.42, 1.5, face), G, mix(1.18, 0.95, face));
    eraser.rotation.set(0, -0.35, 0);

    // ---------- envelope, and the stamp that marks it ----------
    envelope.visible = slide > 0 && w < 0.25;
    envelope.scale.setScalar(1.06);
    envelope.position.set(0, mix(-4.2, 0.06, slide), 0.02);
    envelope.rotation.set(py * 0.05 * seal, flip * Math.PI + px * 0.1 * seal, 0);
    flap.rotation.x = seal * Math.PI * 0.995;
    flap.position.z = mix(-0.04, 0.095, seal);
    const press = span(w, 0.09, 0.21);
    postmark.visible = press > 0.5;
    const down = ease(span(press, 0, 0.5)) * (1 - ease(span(press, 0.55, 1)));
    v.set(0.45, 0.27, 0.075);
    q1.setFromUnitVectors(UP, FACE);
    const aside = ease(span(p, 0.12, 0.42));
    if (p < 1) stamp.position.copy(STAMP_HOME.at).lerp(STAMP_AWAY, aside);
    else stamp.position.lerpVectors(STAMP_AWAY, v, down);
    stamp.position.z += Math.sin(Math.PI * down) * 0.8;
    stamp.quaternion.slerpQuaternions(STAMP_HOME.turn, q1, clamp(down * 1.35));

    // ---------- the paper plane: hovers, leaves, then scouts the town ----------
    const lead = span(w, 0.23, 0.68);
    plane.visible = p < 0.6 || (w > 0.2 && w < 0.7);
    if (p < 1) {
      const go = span(p, 0, 0.55) ** 1.6;
      plane.position.set(mix(1.08, 3.4, go) + px * 0.12, mix(1.32, 3.2, go) - py * 0.1, mix(0.75, 3, go));
      plane.rotation.set(-0.42 - go * 0.5, 0.95 + px * 0.25, 0.42 + py * 0.15);
      plane.scale.setScalar(0.95);
    } else {
      const t = ease(lead);
      plane.position.set(Math.sin(t * 5) * 1.6, mix(0.6, FLOOR + 1.4, t) + Math.sin(Math.PI * t) * 3.2, mix(0.5, TOWN_Z - 7, t));
      plane.rotation.set(0.35 * (t - 0.4), Math.PI - Math.cos(t * 5) * 0.55, Math.cos(t * 5) * 0.4);
      plane.scale.setScalar(mix(0.7, 0.9, t));
    }

    // ---------- the applications: they wait above the matches, and land when the reader presses Apply ----------
    town.group.visible = w > 0.2;
    if (town.group.visible) {
      town.setGrown(ease(span(w, 0.22, 0.48)));
      town.setMatched(span(w, 0.42, 0.64));
    }
    packs.visible = w >= 0.23;
    if (packs.visible) {
      for (let i = 0; i < MATCH_COUNT; i++) {
        const t = ease(span(w, 0.23 + i * 0.016, 0.52 + i * 0.016));
        const s = 1 - t;
        const drop = ease(span(p, 4.15 + i * 0.085, 4.45 + i * 0.085));
        // out of the big envelope, up over the roofs, then down to its own match
        v.set(0, 0.06 - i * 0.002, 0.02 - i * 0.003);
        v2.set((rand(i + 900) - 0.5) * 7, 3 + rand(i + 500) * 2.4, TOWN_Z * 0.35);
        v3.copy(waiting[i]);
        dummy.position.set(
          v.x * s * s + v2.x * 2 * s * t + v3.x * t * t,
          v.y * s * s + v2.y * 2 * s * t + v3.y * t * t,
          v.z * s * s + v2.z * 2 * s * t + v3.z * t * t,
        );
        dummy.position.lerp(doorsteps[i].at, drop);
        dummy.position.y += Math.sin(Math.PI * drop) * 0.35;
        // face the reader while waiting, lie at the door afterwards
        q1.setFromAxisAngle(FACE, (rand(i + 3) - 0.5) * 0.45 + Math.sin(Math.PI * t) * (rand(i + 12) - 0.5) * 3).premultiply(camera.quaternion);
        q2.setFromAxisAngle(UP, (rand(i + 21) - 0.5) * 0.9);
        q1.multiply(q2).slerp(doorsteps[i].turn, drop);
        dummy.quaternion.copy(q1);
        dummy.scale.setScalar(mix(mix(1.06, 0.4, Math.min(1, t * 2.2) ** 0.6), 0.28, drop));
        dummy.updateMatrix();
        packs.setMatrixAt(i, dummy.matrix);
      }
      packs.instanceMatrix.needsUpdate = true;
    }
  };

  // ---------- draw only when something moved ----------
  let raf = 0;
  let last = 0;
  let slow = 0;
  let ready = false;
  let dead = false;
  const frame = (now: number) => {
    raf = 0;
    if (dead) return;
    const gap = last ? now - last : 16;
    last = now;
    const k = 1 - Math.exp(-Math.min(gap, 60) / 110);
    p += (target - p) * k;
    px += (tx - px) * k;
    py += (ty - py) * k;
    if (Math.abs(target - p) < 0.0006) p = target;
    arrange();
    renderer.render(scene, camera);
    if (!ready) {
      ready = true;
      onReady();
    } else if (gap > 50 && gap < 1000) {
      // Struggling: draw fewer pixels
      slow += 1;
      if (slow > 8 && ratio > 0.75) {
        slow = 0;
        ratio = ratio > 1 ? 1 : 0.75;
        renderer.setPixelRatio(ratio);
        resize();
      }
    } else if (slow > 0) slow -= 0.5;
    if (p !== target || Math.abs(tx - px) + Math.abs(ty - py) > 0.002) raf = requestAnimationFrame(frame);
    else last = 0;
  };
  const wake = () => {
    if (!raf && !dead) raf = requestAnimationFrame(frame);
  };
  const onScreen = () => canvas.getBoundingClientRect().bottom > 0;

  const onPointer = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || !onScreen()) return;
    const r = canvas.getBoundingClientRect();
    tx = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1) - (wide ? 0.46 : 0);
    ty = clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
    wake();
  };
  // Phones that share their tilt without asking (Android) move the scene a little when tilted
  let restB: number | null = null;
  const onTilt = (e: DeviceOrientationEvent) => {
    if (e.gamma === null || e.beta === null || wide || !onScreen()) return;
    restB ??= e.beta;
    const nx = clamp(e.gamma / 28, -1, 1);
    const ny = clamp((e.beta - restB) / 28, -1, 1);
    if (Math.abs(nx - tx) + Math.abs(ny - ty) < 0.05) return;
    tx = nx;
    ty = ny;
    wake();
  };
  const ro = new ResizeObserver(() => {
    resize();
    wake();
  });
  ro.observe(canvas);
  window.addEventListener('pointermove', onPointer, { passive: true });
  window.addEventListener('deviceorientation', onTilt, { passive: true });
  const onLost = (e: Event) => {
    e.preventDefault();
    onGone();
  };
  canvas.addEventListener('webglcontextlost', onLost);

  const destroy = () => {
    dead = true;
    cancelAnimationFrame(raf);
    ro.disconnect();
    window.removeEventListener('pointermove', onPointer);
    window.removeEventListener('deviceorientation', onTilt);
    canvas.removeEventListener('webglcontextlost', onLost);
    scene.traverse((o) => {
      if (o instanceof Mesh) {
        o.geometry.dispose();
        const m = o.material as MeshLambertMaterial;
        (m.map as Texture | null)?.dispose();
        m.dispose();
        if (o instanceof InstancedMesh) o.dispose();
      }
    });
    for (const m of [matBefore, matBlank]) {
      m.map?.dispose();
      m.dispose();
    }
    renderer.dispose();
  };

  // Try the heaviest pictures before showing anything, so a slow device gets the stills from the start
  resize();
  const gl = renderer.getContext();
  const pixel = new Uint8Array(4);
  const draw = (at: number) => {
    p = at;
    arrange();
    renderer.render(scene, camera);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  };
  draw(3.55);
  draw(4.6);
  draw(0);
  const cost = () => {
    const began = performance.now();
    for (let i = 0; i < 4; i++) draw(i % 2 ? 3.55 : 0.6);
    return (performance.now() - began) / 4;
  };
  // Phones start with a sleepy graphics chip, so a slow first result means "draw less", not "give up"
  if (cost() > 45) {
    ratio = 1;
    renderer.setPixelRatio(ratio);
    sun.shadow.mapSize.set(512, 512);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
    resize();
    draw(3.55);
    if (cost() > 160 && !asked) {
      destroy();
      return null;
    }
  }
  p = 0;
  wake();
  if (process.env.NODE_ENV === 'development') Object.assign(window, { __story: { info: renderer.info } });

  return {
    setProgress(next) {
      target = next;
      wake();
    },
    destroy,
  };
}
