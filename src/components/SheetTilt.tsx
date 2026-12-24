'use client';

import { useEffect } from 'react';

/** The price sheets lean a little towards the mouse. Nothing happens on touch screens or when less motion is asked for. */
export default function SheetTilt() {
  useEffect(() => {
    if (!window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)').matches) return;
    const sheets = Array.from(document.querySelectorAll<HTMLElement>('.plan'));
    const move = (e: PointerEvent) => {
      const el = e.currentTarget as HTMLElement;
      const box = el.getBoundingClientRect();
      const u = (2 * (e.clientX - box.left)) / box.width - 1;
      const v = (2 * (e.clientY - box.top)) / box.height - 1;
      // The same few pixels at the edge, whatever the size of the sheet
      el.style.transform = `perspective(1400px) translateZ(14px) rotateX(${(-v * Math.min(4, 900 / box.height)).toFixed(2)}deg) rotateY(${(u * Math.min(4, 1400 / box.width)).toFixed(2)}deg)`;
    };
    const leave = (e: PointerEvent) => {
      (e.currentTarget as HTMLElement).style.transform = '';
    };
    sheets.forEach((el) => {
      el.addEventListener('pointermove', move, { passive: true });
      el.addEventListener('pointerleave', leave);
    });
    return () =>
      sheets.forEach((el) => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerleave', leave);
      });
  }, []);
  return null;
}
