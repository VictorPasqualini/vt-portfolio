'use client';

import { useEffect, useRef } from 'react';
import { css, hash, readPalette } from '@/lib/letters/draw';
import { startLetters } from '@/lib/letters/engine';

const CELL_W = 15;
const CELL_H = 22;
const SIGNS = '..,::;~-+=*';
const FRAME = 1000 / 14;
const LIGHT_RADIUS = 210;
/** How much of a scroll the ground follows: it sits further back than the page. */
const SCROLL_FOLLOW = 0.35;

/**
 * The letter style, for as long as it is mounted: starts the engine that
 * redraws the page in characters, and lays a ground of faint signs behind
 * everything that lights up around the pointer.
 */
export default function LetterStyle({ onReady }: { onReady: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const letters = startLetters();
    letters.ready.then(onReady);
    return letters.stop;
  }, [onReady]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let palette = readPalette();
    let width = 0;
    let height = 0;
    let frame = 0;
    let last = 0;
    const light = { x: -999, y: -999, toX: -999, toY: -999 };

    const draw = (time: number) => {
      ctx.clearRect(0, 0, width, height);
      ctx.font = `13px ${palette.mono}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const scroll = window.scrollY * SCROLL_FOLLOW;
      const first = Math.floor(scroll / CELL_H);
      const base = palette.dark ? 0.13 : 0.16;

      for (let r = 0; r <= height / CELL_H + 1; r++) {
        const row = first + r;
        const y = row * CELL_H - scroll + CELL_H / 2;
        for (let col = 0; col < width / CELL_W; col++) {
          const salt = hash(col, row);
          const drift = Math.sin(col * 0.13 + time * 0.25) + Math.sin(row * 0.21 - time * 0.18 + col * 0.05);
          const x = (col + 0.5) * CELL_W;
          const near = Math.max(0, 1 - Math.hypot(x - light.x, y - light.y) / LIGHT_RADIUS);
          const level = 0.3 + drift * 0.16 + near * 0.5;
          if (salt > level + 0.25) continue;
          ctx.fillStyle = near > 0.05 ? css(palette.accent, base + near * 0.42) : css(palette.fg, base);
          const sign = Math.floor(Math.max(0, Math.min(0.999, level * 0.8 + salt * 0.2)) * SIGNS.length);
          ctx.fillText(SIGNS[sign], x, y);
        }
      }
    };

    const resize = () => {
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      draw(0);
    };

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - last < FRAME) return;
      last = now;
      light.x += (light.toX - light.x) * 0.4;
      light.y += (light.toY - light.y) * 0.4;
      draw(now / 1000);
    };

    const onPointer = (event: PointerEvent) => {
      light.toX = event.clientX;
      light.toY = event.clientY;
    };

    const themed = new MutationObserver(() => {
      palette = readPalette();
      if (calm) draw(0);
    });
    themed.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', resize);
    resize();
    if (!calm) {
      window.addEventListener('pointermove', onPointer, { passive: true });
      frame = requestAnimationFrame(tick);
    }

    return () => {
      cancelAnimationFrame(frame);
      themed.disconnect();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointer);
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden className="pointer-events-none fixed inset-0 -z-10 h-full w-full" />;
}
