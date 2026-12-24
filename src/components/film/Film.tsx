'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { BOXES, CARDS, FLOOR, LIGHT, MATCHES, look, places, shadowBox, type Box, type Place } from './scene';

/** Settled moments, one per step. Visitors who asked for less motion jump between these. */
const REST = [0, 1.4, 2.24, 3.45, 5];

/**
 * From scroll position to story position. The paper starts to move with the first turn of the wheel, and the
 * parts of the story where nothing happens take up little scrolling.
 */
function story(s: number, narrow: boolean): number {
  const i = Math.min(4, Math.floor(s));
  const u = s - i;
  if (i === 4) return 4 + 0.72 * Math.min(1, u / 0.85) + (u > 0.85 ? (u - 0.85) * 1.86 : 0);
  if (i === 1) return s;
  // One turn of a wheel is about 0.065 here: by then the clip is clearly on its way up
  if (i === 0 && !narrow && u < 0.065) return u < 0.012 ? 35 * u : 0.42 + (0.085 * (u - 0.012)) / 0.053;
  if (i === 0 && !narrow) return 0.505 + (0.495 * (u - 0.065)) / 0.935;
  const [hold, still] = [[0.04, 0.42], [0, 0], [0.22, 0.46], [0.42, 0.48]][i];
  return i + (u < hold ? (still * u) / hold : still + ((1 - still) * (u - hold)) / (1 - hold));
}

interface Layer {
  id: string;
  file: string;
  box: Box;
  kind: 'face' | 'back' | 'shadow' | 'soft';
  of: string;
  style?: CSSProperties;
}

const thing = (of: string, sprite: string, box: Box, soft?: string): Layer[] => [
  { id: `${of}-s`, of, kind: 'shadow', file: `${sprite}-s`, box: shadowBox(box, sprite === 'tab' ? 0.25 : sprite === 'card' ? 0.3 : 0.7) },
  ...(soft ? [{ id: `${of}-z`, of, kind: 'soft', file: soft, box: [box[0] - 0.2, box[1] - 0.2, box[2] + 0.2, box[3] + 0.2] } as Layer] : []),
  { id: of, of, kind: 'face', file: sprite, box },
];

/** Bottom to top does not matter here: `o` in scene.ts decides. */
const LAYERS: Layer[] = [
  ...thing('old', 'old', BOXES.old),
  ...thing('slip', 'slip', BOXES.slip, 'soft'),
  ...thing('new', 'new', BOXES.new, 'soft'),
  ...thing('hero', 'hero', BOXES.hero, 'soft'),
  ...thing('pen', 'pen', BOXES.pen),
  ...thing('clip', 'binder', BOXES.clip),
  ...thing('flag0', 'tab', BOXES.tab),
  ...thing('flag1', 'tab', BOXES.tab),
  ...Array.from({ length: CARDS }, (_, k) => {
    const [shadow, soft, face] = thing(`card${k}`, 'card', BOXES.card, 'soft-card');
    if (k === 0) return [shadow, soft, face];
    const sheet: CSSProperties = { backgroundSize: '300% 400%', backgroundPosition: `${(k % 3) * 50}% ${(Math.floor(k / 3) * 100) / 3}%` };
    const front: Layer = { ...face, file: 'cards', style: sheet };
    return k in MATCHES ? [shadow, soft, front] : [shadow, soft, front, { ...face, id: `card${k}-b`, kind: 'back', file: 'back' } as Layer];
  }).flat(),
  ...Object.keys(MATCHES).flatMap((k) => thing(`mark${k}`, 'tab', BOXES.tab)),
];
const FILES = [...new Set(LAYERS.map((l) => l.file))];
const src = (file: string) => `/film/${file}.webp`;

/**
 * Pins the desk while the `.beat` blocks scroll past, and turns scroll position into a moment of the story.
 * Every paper is its own picture and only ever moves, turns and tilts, which the browser hands to the graphics chip:
 * no picture is decoded or drawn while scrolling, and the motion has no fixed number of steps.
 */
export default function Film({ children }: { children: ReactNode }) {
  const root = useRef<HTMLElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [narrow, setNarrow] = useState<boolean | null>(null);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 900px)');
    const set = () => setNarrow(mq.matches);
    set();
    mq.addEventListener('change', set);
    return () => mq.removeEventListener('change', set);
  }, []);

  useEffect(() => {
    const el = root.current;
    const stage = scene.current;
    if (narrow === null || !el || !stage) return;
    const less = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const byTouch = window.matchMedia('(pointer: coarse)').matches;
    const nodes = Array.from(stage.children) as HTMLElement[];
    const beats = Array.from(el.querySelectorAll<HTMLElement>('.beat'));
    const copies = beats.map((b) => b.querySelector<HTMLElement>('.beat-copy'));
    const floor: Box = narrow ? FLOOR.narrow : FLOOR.wide;
    let stopped = false;
    let raf = 0;
    let at = -1;
    let drawn = -1;
    let width = 0;
    let height = 0;
    let unit = 1;
    let starts: number[] = [];

    const resize = () => {
      width = stage.clientWidth;
      height = stage.clientHeight;
      const top = el.getBoundingClientRect().top;
      starts = beats.map((b) => b.getBoundingClientRect().top - top);
      starts.push(el.offsetHeight - height);
      unit = look(0, Boolean(narrow), width, height).unit;
      nodes.forEach((node, i) => {
        const layer = i ? LAYERS[i - 1] : null;
        const box = layer?.box ?? floor;
        // Cards are kept a little larger than they lie, so the one that comes closer stays sharp
        const px = layer?.of === 'card0' ? unit * 1.6 : unit;
        node.style.width = `${(box[2] - box[0]) * px}px`;
        node.style.height = `${(box[3] - box[1]) * px}px`;
      });
      drawn = -1;
    };

    const scrolled = () => {
      const y = -el.getBoundingClientRect().top;
      let i = 0;
      while (i < beats.length - 1 && y >= starts[i + 1]) i++;
      return i + Math.min(1, Math.max(0, (y - starts[i]) / Math.max(1, starts[i + 1] - starts[i])));
    };

    // Words fade in place while the paper moves, instead of sliding over it
    const words = (s: number, p: number) => {
      copies.forEach((copy, i) => {
        if (!copy) return;
        const last = i === copies.length - 1;
        const gone = narrow && i === 0 ? 0.54 : 0.68;
        const enter = i === 0 ? 1 : Math.min(1, Math.max(0, (p - i + 0.2) / 0.16));
        const leave = last ? 1 : Math.min(1, Math.max(0, (i + gone - p) / 0.16));
        const seen = Math.min(enter, leave);
        const free = 1 - height / (starts[i + 1] - starts[i]);
        const shift = !last && s > i + free ? (s - i - free) * (starts[i + 1] - starts[i]) : s < i ? (s - i) * (starts[i] - starts[i - 1]) : 0;
        copy.style.opacity = seen === 1 ? '' : seen.toFixed(3);
        copy.style.transform = seen > 0 && shift ? `translate3d(0,${shift.toFixed(1)}px,0)` : '';
        copy.toggleAttribute('data-off', seen < 0.5);
      });
    };

    const draw = (s: number) => {
      const p = less ? REST[Math.min(4, Math.round(s))] : story(s, Boolean(narrow));
      const view = look(p, Boolean(narrow), width, height);
      const now = places(p, Boolean(narrow));
      nodes.forEach((node, i) => {
        if (!i) {
          node.style.transform = view.project(floor, { x: 0, y: 0, z: 0, r: 0, o: 0 }, unit);
          return;
        }
        const { of, kind, box } = LAYERS[i - 1];
        const place = now[of];
        let seen = place ? 1 : 0;
        let where: Place | null = place;
        if (place) {
          const lift = Math.max(0, place.z - (place.rest ?? 0));
          const turned = Math.abs(place.ry ?? 0) > Math.PI / 2;
          if (kind === 'face') seen = turned ? 0 : 1;
          else if (kind === 'back') seen = turned ? 1 : 0;
          else {
            const away = Math.min(1, lift / 0.14);
            const hasSoft = LAYERS[i - 1].kind === 'soft' || LAYERS[i]?.kind === 'soft';
            seen = !hasSoft ? 1 : kind === 'soft' ? away * (1 - 0.35 * Math.min(1, lift)) : 1 - away;
            where = { ...place, x: place.x + LIGHT.x * lift, y: place.y + LIGHT.y * lift, z: Math.min(place.z, place.rest ?? 0), rx: 0, ry: of.startsWith('card') ? place.ry : 0 };
          }
        }
        if (where && kind === 'shadow' && of.startsWith('flag')) {
          // The flags lie the other way round, but the light still comes from the same side
          const r = where.r - Math.PI;
          where = { ...where, r, x: where.x - 0.44 * Math.cos(r), y: where.y - 0.44 * Math.sin(r) };
        }
        if (!where || seen < 0.01) {
          node.style.visibility = 'hidden';
          return;
        }
        node.style.visibility = 'visible';
        node.style.transform = view.project(box, where, of === 'card0' ? unit * 1.6 : unit);
        node.style.zIndex = String(where.o * 2 + (kind === 'shadow' || kind === 'soft' ? 0 : 1));
        if (kind === 'shadow' || kind === 'soft') node.style.opacity = seen.toFixed(3);
      });
      words(s, p);
      drawn = s;
    };

    const tick = () => {
      raf = 0;
      if (stopped) return;
      const target = scrolled();
      // A finger already moves the page smoothly; this only rounds off the last bit of a wheel or a jump
      const gap = target - at;
      at = less || at < 0 || Math.abs(gap) < 0.0004 ? target : at + gap * (byTouch ? 0.5 : 0.35);
      if (at !== drawn) draw(at);
      if (at !== target) raf = requestAnimationFrame(tick);
    };
    const wake = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const onResize = () => {
      resize();
      wake();
    };

    resize();
    draw((at = scrolled()));
    // The scene takes over from the still picture once every paper has arrived
    void Promise.all(
      [narrow ? 'floor-p' : 'floor', ...FILES].map((file) => {
        const img = new Image();
        img.src = src(file);
        return img.decode();
      }),
    ).then(
      () => {
        if (!stopped) setReady(true);
      },
      () => undefined,
    );
    window.addEventListener('scroll', wake, { passive: true });
    const watch = new ResizeObserver(onResize);
    watch.observe(stage);
    watch.observe(el);
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      watch.disconnect();
      window.removeEventListener('scroll', wake);
      setReady(false);
    };
  }, [narrow]);

  const papers = useMemo(
    () => (
      <>
        <div style={{ backgroundImage: narrow === null ? undefined : `url(${src(narrow ? 'floor-p' : 'floor')})` }} />
        {LAYERS.map((l) => (
          <div key={l.id} style={{ backgroundImage: narrow === null ? undefined : `url(${src(l.file)})`, ...l.style }} />
        ))}
      </>
    ),
    [narrow],
  );

  return (
    <section ref={root} className="film" data-ready={ready ? '' : undefined} id="top">
      <div className="film-stage" aria-hidden="true">
        <picture>
          <source media="(max-width: 900px)" srcSet="/film/first-phone.webp" />
          <img className="film-poster" src="/film/first.webp" alt="" fetchPriority="high" />
        </picture>
        <div ref={scene} className="film-scene">
          {papers}
        </div>
      </div>
      <div className="film-text">{children}</div>
    </section>
  );
}
