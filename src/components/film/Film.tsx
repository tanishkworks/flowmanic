'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FRAMES } from './frames';

/** One settled picture per step. Visitors who asked for less motion or less data get only these. */
const REST = [0, 1.4, 2.24, 3.45, 5];
/** Then every 8th picture, so the film can already move, then the gaps. Phones stop at every 2nd to save memory. */
const PASSES = [8, 4, 2, 1];
const PARALLEL = 6;

function nearest(list: number[], p: number): number {
  let best = 0;
  for (let i = 1; i < list.length; i++) if (Math.abs(list[i] - p) < Math.abs(list[best] - p)) best = i;
  return best;
}

function wantsLess(): boolean {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } };
  return Boolean(connection?.saveData) || /2g/.test(connection?.effectiveType ?? '');
}

/**
 * Pins the desk while the `.beat` blocks scroll past, and turns scroll position into a place in the film.
 * The film is ordinary pictures drawn one at a time, so it needs no graphics engine and runs the same on every phone.
 */
export default function Film({ children }: { children: ReactNode }) {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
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
    const cv = canvas.current;
    const ctx = cv?.getContext('2d', { alpha: false });
    if (narrow === null || !el || !cv || !ctx) return;
    let stopped = false;
    let raf = 0;
    let shown = -1;
    let at = 0;
    let target = 0;
    const less = wantsLess();
    const pictures = new Map<number, HTMLImageElement>();
    const beats = Array.from(el.querySelectorAll<HTMLElement>('.beat'));
    const copies = beats.map((b) => b.querySelector<HTMLElement>('.beat-copy'));

    const measure = () => {
      const tops = beats.map((b) => b.getBoundingClientRect().top);
      tops.push(beats[beats.length - 1].getBoundingClientRect().bottom - window.innerHeight);
      let p = 0;
      for (let i = 0; i < beats.length; i++) {
        p = i + Math.min(1, Math.max(0, -tops[i] / Math.max(1, tops[i + 1] - tops[i])));
        if (tops[i + 1] > 0) break;
      }
      target = p;
      // Words fade in place while the paper moves, instead of sliding over it
      copies.forEach((copy, i) => {
        if (!copy) return;
        const enter = i === 0 ? 1 : Math.min(1, Math.max(0, (p - i + 0.2) / 0.16));
        // On a phone the clip rises behind the headline, so the headline goes first
        const gone = narrow && i === 0 ? 0.42 : 0.68;
        const leave = i === copies.length - 1 ? 1 : Math.min(1, Math.max(0, (i + gone - p) / 0.16));
        const seen = Math.min(enter, leave);
        const unit = tops[i + 1] - tops[i];
        const shift = i < copies.length - 1 && p > i + 0.5 ? (p - i - 0.5) * unit : p < i ? (p - i) * (tops[i] - (tops[i - 1] ?? 0)) : 0;
        copy.style.opacity = seen === 1 ? '' : seen.toFixed(3);
        copy.style.transform = seen > 0 && seen < 1 ? `translateY(${Math.round(shift)}px)` : '';
        copy.toggleAttribute('data-off', seen < 0.5);
      });
    };

    const draw = () => {
      // The closest picture that has arrived
      let pick = -1;
      for (const i of pictures.keys()) if (pick < 0 || Math.abs(FRAMES[i] - at) < Math.abs(FRAMES[pick] - at)) pick = i;
      const img = pictures.get(pick);
      if (!img || pick === shown) return;
      const { width: W, height: H } = cv;
      const k = Math.max(W / img.naturalWidth, H / img.naturalHeight);
      const w = img.naturalWidth * k;
      const h = img.naturalHeight * k;
      // Short phones and tablets cut the picture: off the bottom while the headline is up, off both ends after that
      const cut = narrow ? 0.5 * Math.min(1, FRAMES[pick] / 0.8) : 0.5;
      ctx.drawImage(img, narrow ? (W - w) / 2 : W - w, (H - h) * cut, w, h);
      shown = pick;
    };

    const tick = () => {
      raf = 0;
      const gap = target - at;
      at = less || Math.abs(gap) < 0.004 ? target : at + gap * 0.22;
      draw();
      if (at !== target) raf = requestAnimationFrame(tick);
    };
    const wake = () => {
      measure();
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(cv.clientWidth * dpr);
      cv.height = Math.round(cv.clientHeight * dpr);
      shown = -1;
      measure();
      draw();
    };

    // One settled picture for each step comes first, so the words never sit on the wrong paper for long
    const first = REST.map((p) => nearest(FRAMES, p));
    const later: number[] = [];
    if (!less) for (const step of narrow ? PASSES.slice(0, 3) : PASSES) for (let i = 0; i < FRAMES.length; i += step) if (!first.includes(i) && !later.includes(i)) later.push(i);
    const fetchPicture = async (i: number, tries = 2): Promise<void> => {
      const img = new Image();
      img.decoding = 'async';
      img.src = `/film/${narrow ? 'p' : 'd'}/${String(i).padStart(3, '0')}.webp`;
      try {
        await img.decode();
        pictures.set(i, img);
      } catch {
        if (tries > 1 && !stopped) await fetchPicture(i, tries - 1);
      }
    };
    const load = async () => {
      await Promise.all(first.map((i) => fetchPicture(i)));
      if (stopped || !pictures.size) return;
      at = target;
      shown = -1;
      draw();
      setReady(true);
      await Promise.all(
        Array.from({ length: PARALLEL }, async () => {
          while (!stopped && later.length) {
            const i = later.shift() as number;
            await fetchPicture(i);
            if (!stopped && Math.abs(FRAMES[i] - at) < 0.2) draw();
          }
        }),
      );
    };
    resize();
    // The first picture is already on screen, so the rest can wait until the page is usable
    const start = window.setTimeout(() => void load(), 100);
    window.addEventListener('scroll', wake, { passive: true });
    window.addEventListener('resize', resize);
    return () => {
      stopped = true;
      window.clearTimeout(start);
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', wake);
      window.removeEventListener('resize', resize);
      setReady(false);
    };
  }, [narrow]);

  return (
    <section ref={root} className="film" data-ready={ready ? '' : undefined} id="top">
      <div className="film-stage" aria-hidden="true">
        <picture>
          <source media="(max-width: 900px)" srcSet="/film/first-phone.webp" />
          <img className="film-poster" src="/film/first.webp" alt="" fetchPriority="high" />
        </picture>
        <canvas ref={canvas} />
      </div>
      <div className="film-text">{children}</div>
    </section>
  );
}
