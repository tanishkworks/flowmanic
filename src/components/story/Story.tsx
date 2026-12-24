'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { StoryHandle } from './scene';

type Mode = 'loading' | 'live' | 'still' | 'lost';

/** `asked` = the visitor pressed "Play in 3D", so only a missing graphics engine says no. */
function canRun3d(asked: boolean): boolean {
  if (asked) return hasWebgl();
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  const nav = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string }; deviceMemory?: number };
  if (nav.connection?.saveData || /2g/.test(nav.connection?.effectiveType ?? '')) return false;
  if ((nav.deviceMemory ?? 8) <= 2) return false;
  return hasWebgl();
}

function hasWebgl(): boolean {
  try {
    return Boolean(document.createElement('canvas').getContext('webgl2'));
  } catch {
    return false;
  }
}

/**
 * Pins the 3D stage while its children (`.beat` blocks) scroll past, and turns scroll position into story progress.
 * The still pictures in /public/story are shown until 3D is ready, and instead of it on devices that cannot run it.
 */
export default function Story({ children }: { children: ReactNode }) {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState<Mode>('loading');
  // Each try gets a new canvas: a phone that dropped the first one gets a lighter second one
  const [attempt, setAttempt] = useState({ n: 0, asked: false, light: false });
  const [playable, setPlayable] = useState(false);

  useEffect(() => {
    const el = root.current;
    const cv = canvas.current;
    if (!el || !cv) return;
    // The still version is shorter. If the visitor is already further down, keep their place.
    const useStills = () => {
      const was = el.offsetHeight;
      const past = el.getBoundingClientRect().bottom < window.innerHeight / 2;
      flushSync(() => {
        setMode('still');
        setPlayable(hasWebgl());
      });
      if (past) {
        const top = window.scrollY + el.offsetHeight - was;
        if (window.__lenis) {
          window.__lenis.resize();
          window.__lenis.scrollTo(top, { immediate: true, force: true });
        } else window.scrollTo(0, top);
      }
    };
    if (!canRun3d(attempt.asked)) {
      const t = window.setTimeout(useStills, 0);
      return () => window.clearTimeout(t);
    }
    let handle: StoryHandle | undefined;
    let cancelled = false;
    const beats = Array.from(el.querySelectorAll<HTMLElement>('.beat'));

    const progress = () => {
      // Each block is one step; the last block is taller, and its extra height plays the final step
      const line = window.innerWidth > 900 ? 0 : window.innerHeight * 0.5;
      const tops = beats.map((b) => b.getBoundingClientRect().top - line);
      const lastBox = beats[beats.length - 1].getBoundingClientRect();
      tops.push(lastBox.bottom - window.innerHeight);
      let p = 0;
      for (let i = 0; i < tops.length - 1; i++) {
        const len = Math.max(1, tops[i + 1] - tops[i]);
        p = i + Math.min(1, Math.max(0, -tops[i] / len));
        if (tops[i + 1] > 0) break;
      }
      return p;
    };
    const update = () => handle?.setProgress(progress());

    const start = async () => {
      try {
        const [{ createStory }] = await Promise.all([import('./scene'), document.fonts?.ready]);
        if (cancelled) return;
        const made = createStory({
          canvas: cv,
          font: getComputedStyle(document.body).fontFamily,
          asked: attempt.asked,
          light: attempt.light,
          onReady: () => setMode('live'),
          onLost: () => {
            handle?.destroy();
            handle = undefined;
            setMode('lost');
            if (!attempt.light) setAttempt({ n: attempt.n + 1, asked: attempt.asked, light: true });
          },
        });
        if (!made) {
          useStills();
          return;
        }
        handle = made;
        update();
      } catch {
        if (!cancelled) useStills();
      }
    };
    // Let the page paint and become usable first
    const idle = window.requestIdleCallback ? window.requestIdleCallback(start, { timeout: 1200 }) : window.setTimeout(start, 300);

    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      cancelled = true;
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle as number);
      else window.clearTimeout(idle as number);
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      handle?.destroy();
    };
  }, [attempt]);

  return (
    <section ref={root} className="story" data-mode={mode} id="top">
      <div className="story-stage" aria-hidden="true">
        <picture>
          <source media="(max-width: 900px)" srcSet="/story/1-phone.webp" />
          <img className="story-poster" src="/story/1.webp" alt="" fetchPriority="high" />
        </picture>
        <canvas key={attempt.n} ref={canvas} />
      </div>
      {mode === 'still' && playable ? (
        <button
          type="button"
          className="btn story-play"
          onClick={() => {
            setMode('loading');
            setAttempt({ n: attempt.n + 1, asked: true, light: true });
          }}
        >
          Play in 3D
        </button>
      ) : null}
      <div className="story-text">{children}</div>
    </section>
  );
}
