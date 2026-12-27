'use client';

import { useEffect, useRef } from 'react';
import { drawCells, readPalette, sample } from '@/lib/letters/draw';

/**
 * Autumn leaves drifting down the page, from section 01 onwards.
 *
 * One fixed, click-through canvas over the viewport, clipped every frame to
 * whatever lies below the top of `#about`: the hero stays clear, and as it
 * scrolls away the leaves seem to fall out of the seam between the two. The
 * leaves live in screen space but are nudged by a fraction of each scroll, so
 * they drift with the page a little instead of feeling pinned to the glass.
 *
 * Every so often a leaf is swapped for the mark of a tool from the stack (see
 * LOGOS), recoloured as a leaf and
 * falling the same way: an easter egg, so rare.
 *
 * In the letter style each leaf is itself drawn with characters, and a little
 * larger so that they can be made out.
 *
 * Sits under the sticky header (z-40 vs z-50) and is skipped entirely when the
 * visitor prefers reduced motion.
 */

const START_SECTION_ID = 'about';

// Fall colours that read on both the cream and the coffee theme.
const COLORS = ['#c2410c', '#d97706', '#b45309', '#9a3412', '#ca8a04', '#e07a2e', '#a16207'];

/** How much of a scroll the leaves follow: 0 pins them to the screen, 1 to the page. */
const SCROLL_FOLLOW = 0.3;

/** One leaf per this many px of viewport width, within [MIN_LEAVES, MAX_LEAVES]. */
const PX_PER_LEAF = 55;
const MIN_LEAVES = 10;
const MAX_LEAVES = 32;

type Shape = 'maple' | 'oval';

/**
 * The marks that can fall in place of a leaf, from the vendored icons. Only the
 * silhouette is used: it is filled with a leaf colour, so the logos' own
 * colours never show. `aspect` is width over height, from each viewBox.
 */
const LOGOS = [
  { src: '/icons/apache.svg', aspect: 1 },
  { src: '/icons/apachespark.svg', aspect: 1 },
  { src: '/icons/datafusion.svg', aspect: 153 / 168 },
  { src: '/icons/dbt.svg', aspect: 1 },
  { src: '/icons/redpanda.svg', aspect: 41.4 / 39.6 },
  { src: '/icons/grafana.svg', aspect: 1 },
  { src: '/icons/apachekafka.svg', aspect: 1 },
  { src: '/icons/apacheflink.svg', aspect: 1 },
  { src: '/icons/snowflake.svg', aspect: 1 },
  // Java is drawn with the OpenJDK mark, as in the skills list.
  { src: '/icons/openjdk.svg', aspect: 1 },
  { src: '/icons/python.svg', aspect: 1 },
  { src: '/icons/scala.svg', aspect: 1 },
  { src: '/icons/databricks.svg', aspect: 1 },
  { src: '/icons/terraform.svg', aspect: 1 },
  { src: '/icons/git.svg', aspect: 1 },
  { src: '/icons/linux.svg', aspect: 1 },
  { src: '/icons/rabbitmq.svg', aspect: 1 },
  { src: '/icons/apachehadoop.svg', aspect: 1 },
  { src: '/icons/apachehive.svg', aspect: 1 },
] as const;

/** Chance that a newly spawned leaf is a logo instead. Several can be on screen at once. */
const LOGO_CHANCE = 1 / 10;

/** Side of the square a logo silhouette is rasterised into, in px. */
const LOGO_SPRITE = 96;

/** How much larger a leaf made of characters is, and the px each of its cells takes in the sprite. */
const LETTER_SCALE = 1.7;
const LETTER_CELL = 6.5;

interface Leaf {
  x: number;
  y: number;
  size: number;
  fall: number; // px per second
  swayAmp: number;
  swayFreq: number;
  phase: number;
  rotation: number;
  spin: number; // rad per second
  flipPhase: number;
  flipSpeed: number;
  color: string;
  shape: Shape;
  alpha: number;
  /** Index into LOGOS when this one falls as a logo rather than a leaf. */
  logo?: number;
}

// A maple leaf as a polar outline around its centre, in unit radius: lobe tips
// with their teeth and the valleys between them, mirrored about the vertical
// axis, with the stem gap at the bottom (90°).
const MAPLE_POINTS: [number, number][] = [
  [-150, 0.8],
  [-138, 0.62],
  [-128, 0.7],
  [-112, 0.38],
  [-100, 0.78],
  [-95, 0.7],
  [-90, 1],
  [-85, 0.7],
  [-80, 0.78],
  [-68, 0.38],
  [-52, 0.7],
  [-42, 0.62],
  [-30, 0.8],
  [-12, 0.4],
  [5, 0.55],
  [22, 0.62],
  [50, 0.35],
  [90, 0.18],
  [130, 0.35],
  [158, 0.62],
  [175, 0.55],
  [192, 0.4],
];

function buildMaple(): Path2D {
  const path = new Path2D();
  MAPLE_POINTS.forEach(([deg, r], i) => {
    const a = (deg * Math.PI) / 180;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  });
  path.closePath();
  return path;
}

function buildOval(): Path2D {
  const path = new Path2D();
  path.moveTo(0, -1);
  path.bezierCurveTo(0.65, -0.55, 0.6, 0.55, 0, 1);
  path.bezierCurveTo(-0.6, 0.55, -0.65, -0.55, 0, -1);
  path.closePath();
  return path;
}

const rand = (min: number, max: number) => min + Math.random() * (max - min);

function makeLeaf(width: number, height: number, anywhere: boolean, allowLogo = false): Leaf {
  if (allowLogo && Math.random() < LOGO_CHANCE) {
    // A touch bigger, steadier and more opaque than a leaf, so that the mark
    // is recognisable for most of its fall rather than only between tumbles.
    return {
      ...makeLeaf(width, height, anywhere),
      size: rand(16, 22),
      spin: rand(-0.5, 0.5),
      flipSpeed: rand(0.5, 1.1),
      alpha: rand(0.8, 0.95),
      logo: Math.floor(Math.random() * LOGOS.length),
    };
  }
  const size = rand(10, 19);
  return {
    x: rand(0, width),
    y: anywhere ? rand(-height * 0.1, height) : rand(-60, -size * 2),
    size,
    fall: rand(28, 62),
    swayAmp: rand(18, 46),
    swayFreq: rand(0.35, 0.9),
    phase: rand(0, Math.PI * 2),
    rotation: rand(0, Math.PI * 2),
    spin: rand(-1.2, 1.2),
    flipPhase: rand(0, Math.PI * 2),
    flipSpeed: rand(1.2, 3),
    color: COLORS[Math.floor(Math.random() * COLORS.length)],
    shape: Math.random() < 0.6 ? 'maple' : 'oval',
    alpha: rand(0.55, 0.9),
  };
}

export default function AutumnLeaves() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const shapes: Record<Shape, Path2D> = { maple: buildMaple(), oval: buildOval() };

    // Logo images, loaded once; a logo only falls after its image has loaded.
    const logoImages = LOGOS.map((logo) => {
      const img = new Image();
      img.src = logo.src;
      return img;
    });
    const logoReady = (index: number) => logoImages[index].complete && logoImages[index].naturalWidth > 0;

    // One silhouette per logo and colour, rasterised on first use: the image
    // drawn into a square sprite, then filled with the colour through its
    // alpha ('source-in'), so the logo keeps its shape and loses its palette.
    const sprites = new Map<string, HTMLCanvasElement>();
    const spriteFor = (index: number, color: string) => {
      const key = `${index}|${color}`;
      let sprite = sprites.get(key);
      if (sprite) return sprite;
      sprite = document.createElement('canvas');
      sprite.width = sprite.height = LOGO_SPRITE;
      const sctx = sprite.getContext('2d');
      if (sctx) {
        const { aspect } = LOGOS[index];
        const w = aspect >= 1 ? LOGO_SPRITE : LOGO_SPRITE * aspect;
        const h = aspect >= 1 ? LOGO_SPRITE / aspect : LOGO_SPRITE;
        sctx.drawImage(logoImages[index], (LOGO_SPRITE - w) / 2, (LOGO_SPRITE - h) / 2, w, h);
        sctx.globalCompositeOperation = 'source-in';
        sctx.fillStyle = color;
        sctx.fillRect(0, 0, LOGO_SPRITE, LOGO_SPRITE);
      }
      sprites.set(key, sprite);
      return sprite;
    };

    // The same silhouettes made of characters, one per outline and colour.
    const lettered = new Map<string, HTMLCanvasElement>();
    const letteredFor = (leaf: Leaf) => {
      const key = `${leaf.logo ?? leaf.shape}|${leaf.color}`;
      let sprite = lettered.get(key);
      if (!sprite) {
        const cells = sample(LOGO_SPRITE, LOGO_SPRITE, LETTER_CELL, null, (sctx) => {
          if (leaf.logo !== undefined) {
            sctx.drawImage(spriteFor(leaf.logo, leaf.color), 0, 0);
            return;
          }
          sctx.translate(LOGO_SPRITE / 2, LOGO_SPRITE / 2);
          sctx.scale(LOGO_SPRITE / 2, LOGO_SPRITE / 2);
          sctx.fillStyle = leaf.color;
          sctx.fill(shapes[leaf.shape]);
        });
        sprite = drawCells(cells, readPalette().mono, 0.65);
        lettered.set(key, sprite);
      }
      return sprite;
    };

    let width = 0;
    let height = 0;
    let leaves: Leaf[] = [];
    let frame = 0;
    let last = 0;
    let lastScroll = window.scrollY;
    let cleared = true;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const count = Math.max(MIN_LEAVES, Math.min(MAX_LEAVES, Math.round(width / PX_PER_LEAF)));
      leaves = leaves.slice(0, count);
      while (leaves.length < count) leaves.push(makeLeaf(width, height, true));
    };

    // The leaves follow part of every scroll, wrapping around the screen rather
    // than leaving it: a menu jump scrolls thousands of pixels at once, and
    // without the wrap it would sweep every leaf off the top and leave the
    // screen bare until new ones fell from the top edge.
    const onScroll = () => {
      const delta = window.scrollY - lastScroll;
      lastScroll = window.scrollY;
      for (const leaf of leaves) {
        const margin = leaf.size * 2 + leaf.swayAmp;
        const span = height + margin * 2;
        leaf.y = ((((leaf.y - delta * SCROLL_FOLLOW + margin) % span) + span) % span) - margin;
      }
    };

    const draw = (leaf: Leaf, time: number) => {
      const sway = Math.sin(time * leaf.swayFreq + leaf.phase) * leaf.swayAmp;
      // cos of the flip phase squashes the leaf sideways, so it seems to tumble
      // in depth; the face turned away is drawn a little darker.
      const flip = Math.cos(leaf.flipPhase);

      ctx.save();
      ctx.translate(leaf.x + sway, leaf.y);
      ctx.rotate(leaf.rotation);
      ctx.scale(leaf.size * Math.max(0.15, Math.abs(flip)), leaf.size);
      ctx.globalAlpha = leaf.alpha * (flip < 0 ? 0.75 : 1);

      if (document.documentElement.dataset.style === 'letters') {
        if (leaf.logo === undefined || logoReady(leaf.logo)) {
          ctx.drawImage(letteredFor(leaf), -LETTER_SCALE, -LETTER_SCALE, LETTER_SCALE * 2, LETTER_SCALE * 2);
        }
        ctx.restore();
        return;
      }

      if (leaf.logo !== undefined) {
        // Unit square around the centre, matching the leaf paths' unit radius.
        // Never rasterised before the image loads, or the cached sprite would stay blank.
        if (logoReady(leaf.logo)) ctx.drawImage(spriteFor(leaf.logo, leaf.color), -1, -1, 2, 2);
        ctx.restore();
        return;
      }

      ctx.fillStyle = leaf.color;
      ctx.fill(shapes[leaf.shape]);

      // Midrib and stem: a dark brown hairline.
      ctx.globalAlpha *= 0.55;
      ctx.strokeStyle = '#3b1d0e';
      ctx.lineWidth = 1 / leaf.size;
      ctx.beginPath();
      ctx.moveTo(0, -0.6);
      ctx.lineTo(0, 1.15);
      ctx.stroke();
      ctx.restore();
    };

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
      last = now;

      const start = document.getElementById(START_SECTION_ID);
      const clipTop = start ? Math.max(0, start.getBoundingClientRect().top) : 0;

      // Still on the hero: nothing to show, so skip the work.
      if (clipTop >= height) {
        if (!cleared) {
          ctx.clearRect(0, 0, width, height);
          cleared = true;
        }
        return;
      }
      cleared = false;

      const time = now / 1000;
      ctx.clearRect(0, 0, width, height);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, clipTop, width, height - clipTop);
      ctx.clip();

      for (let i = 0; i < leaves.length; i++) {
        const leaf = leaves[i];
        leaf.y += leaf.fall * dt;
        leaf.rotation += leaf.spin * dt;
        leaf.flipPhase += leaf.flipSpeed * dt;

        const margin = leaf.size * 2 + leaf.swayAmp;
        // Fallen past the bottom: a fresh leaf comes in from just above the screen.
        if (leaf.y > height + margin) {
          const next = makeLeaf(width, height, false, true);
          if (next.logo !== undefined && !logoReady(next.logo)) delete next.logo;
          leaves[i] = next;
          continue;
        }
        draw(leaf, time);
      }
      ctx.restore();
    };

    const start = () => {
      if (frame || motion.matches) return;
      resize();
      last = 0;
      lastScroll = window.scrollY;
      frame = requestAnimationFrame(tick);
    };

    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      ctx.clearRect(0, 0, width, height);
      cleared = true;
    };

    const onMotionChange = () => (motion.matches ? stop() : start());

    window.addEventListener('resize', resize);
    window.addEventListener('scroll', onScroll, { passive: true });
    motion.addEventListener('change', onMotionChange);
    start();

    return () => {
      stop();
      window.removeEventListener('resize', resize);
      window.removeEventListener('scroll', onScroll);
      motion.removeEventListener('change', onMotionChange);
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden className="pointer-events-none fixed inset-0 z-40 h-full w-full" />;
}
