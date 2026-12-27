import {
  cellFont,
  css,
  drawCell,
  drawCells,
  frameArt,
  glyphArt,
  hash,
  luma,
  makeCanvas,
  paintText,
  readPalette,
  sample,
  sharpness,
  textArt,
  type Cells,
  type Palette,
  type RGB,
} from './draw';

/**
 * Redraws the page that is already there in characters.
 *
 * The components render the same markup in both styles. This looks through it
 * for the things that are not plain text (pictures, icons, headings, covers),
 * draws each as letters and hands the result back as a CSS image in `--art`.
 * globals.css hides the original only once `data-art` says its letters are
 * ready, so nothing is ever blank, and layout, links, hover and the accessible
 * text stay exactly as they were.
 *
 * The name and the portrait are the exception: they are live canvases, because
 * they shimmer and brighten under the pointer.
 */

const TARGETS = 'main img, main svg, header svg, h1, h2, [data-letters]';

/** How far off screen things are drawn ahead of the scroll. */
const AHEAD = '700px';

/** Room around lettered type, in em. Matches the ::before inset in globals.css. */
const TEXT_PAD = 0.25;

const LIVE_FRAME = 1000 / 20;
const LIGHT_RADIUS = 120;

/** How far a brand mark has to stand from the page, in luma. */
const MIN_CONTRAST = 0.3;

/** Night, whatever the theme: the portrait and the covers are always lit from the dark. */
const NIGHT = [20, 13, 10] as const;

type Kind = 'text' | 'image' | 'glyph' | 'cover' | 'name' | 'portrait';

interface Live {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  cells: Cells;
  under: number;
  /** Last light each cell was drawn with, to redraw only what changes. */
  lit: Float32Array;
  salt: Float32Array;
}

const isImage = (el: Element): el is HTMLImageElement => el instanceof HTMLImageElement;

function kindOf(el: Element): Kind | null {
  const asked = el.getAttribute('data-letters');
  if (asked === 'off' || el.closest('[data-letters="off"]')) return null;
  if (asked) return asked as Kind;
  if (el.closest('[data-letters="portrait"]')) return null;
  if (isImage(el)) return 'image';
  if (el instanceof SVGSVGElement) return el.dataset.glyph ? 'glyph' : 'image';
  return 'text';
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** An inline icon as a picture, with `currentColor` resolved. */
function svgSource(svg: SVGSVGElement, width: number, height: number) {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copy.setAttribute('width', String(width * 2));
  copy.setAttribute('height', String(height * 2));
  copy.removeAttribute('class');
  copy.removeAttribute('style');
  copy.style.color = getComputedStyle(svg).color;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
}

/** Draws an image into a box the way `object-fit` would. */
function fit(ctx: CanvasRenderingContext2D, img: HTMLImageElement, width: number, height: number, cover: boolean) {
  const iw = img.naturalWidth || width;
  const ih = img.naturalHeight || height;
  const scale = cover ? Math.max(width / iw, height / ih) : Math.min(width / iw, height / ih);
  const w = iw * scale;
  const h = ih * scale;
  ctx.drawImage(img, (width - w) / 2, cover ? 0 : (height - h) / 2, w, h);
}

/**
 * Brand marks bring their own colours, and some are nearly the colour of the
 * page. A crisp logo survives that; one made of thin signs does not, so its
 * cells are moved towards the text colour until they stand out.
 */
function lift({ color, level }: Cells, page: number, fg: RGB) {
  const far = Math.abs(luma(...fg) - page);
  for (let i = 0; i < level.length; i++) {
    const p = i * 3;
    const stands = Math.abs(luma(color[p], color[p + 1], color[p + 2]) - page);
    if (stands >= MIN_CONTRAST) continue;
    const mix = (MIN_CONTRAST - stands) / Math.max(0.01, far - stands);
    for (let c = 0; c < 3; c++) color[p + c] += (fg[c] - color[p + c]) * mix;
    level[i] = Math.min(1, level[i] * 1.5);
  }
}

const toUrl = (canvas: HTMLCanvasElement) =>
  new Promise<string | null>((resolve) =>
    canvas.toBlob((blob) => resolve(blob ? URL.createObjectURL(blob) : null)),
  );

export function startLetters(): { ready: Promise<void>; stop: () => void } {
  const root = document.documentElement;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let palette: Palette = readPalette();
  let stopped = false;
  /** Goes up with the theme, so that everything drawn before is out of date. */
  let era = 0;

  const known = new Set<Element>();
  const near = new Set<Element>();
  const drawn = new Map<Element, string>();
  const urls = new Map<Element, string>();
  const live = new Map<Element, Live>();
  const queue = new Set<Element>();
  /** Small icons repeat dozens of times, so each drawing is made once and shared. */
  const glyphs = new Map<string, Promise<string | null>>();
  let frameUrls: string[] = [];
  let flushing = 0;
  let settle: () => void = () => {};
  const ready = new Promise<void>((resolve) => (settle = resolve));

  const release = (el: Element) => {
    const url = urls.get(el);
    if (url) URL.revokeObjectURL(url);
    urls.delete(el);
    drawn.delete(el);
    live.get(el)?.canvas.remove();
    live.delete(el);
    el.removeAttribute('data-art');
    (el as HTMLElement).style.removeProperty('--art');
  };

  const show = async (el: Element, kind: Kind, canvas: HTMLCanvasElement, key: string) => {
    const url = await toUrl(canvas);
    if (!url) return;
    // Decoded first, so swapping one picture for the next never flashes.
    await loadImage(url);
    if (stopped || drawn.get(el) !== key) return URL.revokeObjectURL(url);
    const old = urls.get(el);
    urls.set(el, url);
    (el as HTMLElement).style.setProperty('--art', `url("${url}")`);
    el.setAttribute('data-art', kind);
    if (old) setTimeout(() => URL.revokeObjectURL(old), 200);
  };

  const makeLive = (el: Element, kind: Kind, cells: Cells, under: number, pad: number) => {
    live.get(el)?.canvas.remove();
    const scale = sharpness();
    const [canvas, ctx] = makeCanvas(cells.cols * cells.cw * scale, cells.rows * cells.ch * scale);
    canvas.setAttribute('aria-hidden', 'true');
    canvas.className = 'letters-live';
    canvas.style.inset = `${-pad}px`;
    canvas.style.width = `${cells.cols * cells.cw}px`;
    canvas.style.height = `${cells.rows * cells.ch}px`;
    ctx.scale(scale, scale);
    cellFont(ctx, cells, palette.mono);
    const total = cells.level.length;
    const salt = new Float32Array(total);
    const lit = new Float32Array(total).fill(1);
    for (let i = 0; i < total; i++) {
      salt[i] = hash(i % cells.cols, Math.floor(i / cells.cols));
      drawCell(ctx, cells, i, salt[i], 1, under);
    }
    live.set(el, { canvas, ctx, cells, under, lit, salt });
    el.appendChild(canvas);
    el.setAttribute('data-art', kind);
  };

  const paint = async (el: Element) => {
    const kind = kindOf(el);
    const rect = el.getBoundingClientRect();
    // Hover and entrance transforms change the rectangle but not the layout.
    const width = (el as HTMLElement).offsetWidth || el.clientWidth || rect.width;
    const height = (el as HTMLElement).offsetHeight || el.clientHeight || rect.height;
    if (!kind || !el.isConnected || width < 2 || height < 2) return;

    const src = isImage(el) ? el.currentSrc || el.src : '';
    const says = kind === 'text' || kind === 'name' ? el.textContent : (el as SVGElement).dataset.glyph;
    const key = [era, kind, Math.round(width), Math.round(height), src, says].join('|');
    if (drawn.get(el) === key) return;
    drawn.set(el, key);

    const style = getComputedStyle(el);
    const page = luma(...palette.bg);

    if (kind === 'glyph') {
      const sign = (el as SVGElement).dataset.glyph!;
      const id = [sign, width, height].join('|');
      if (!glyphs.has(id)) glyphs.set(id, toUrl(glyphArt(sign, width, height, palette.mono)));
      const url = await glyphs.get(id);
      if (!url || stopped || drawn.get(el) !== key) return;
      (el as SVGElement).style.setProperty('--art', `url("${url}")`);
      el.setAttribute('data-art', kind);
      return;
    }

    if (kind === 'text') {
      return show(el, kind, textArt(el, parseFloat(style.fontSize) * TEXT_PAD, palette), key);
    }

    if (kind === 'name') {
      const size = parseFloat(style.fontSize);
      const pad = size * TEXT_PAD;
      const cells = sample(width + pad * 2, height + pad * 2, Math.max(3, size * 0.041), null, (ctx) =>
        paintText(ctx, el, pad),
      );
      // Dark letters on a pale page thin out sooner than pale ones on night.
      return makeLive(el, kind, cells, palette.dark ? 0.3 : 0.62, pad);
    }

    if (kind === 'portrait') {
      const source = el.querySelector('img');
      const img = source && (await loadImage(source.currentSrc || source.src));
      if (!img || stopped || drawn.get(el) !== key) return;
      // Out past the disc, where the ring runs.
      const pad = 14;
      const side = width + pad * 2;
      const cells = sample(side, side, Math.max(2.6, Math.min(4.2, width / 84)), luma(...NIGHT), (ctx) => {
        const centre = side / 2;
        ctx.strokeStyle = css(palette.accent);
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(centre, centre, centre - 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(centre, centre, width / 2, 0, Math.PI * 2);
        ctx.clip();
        const glow = ctx.createRadialGradient(centre, centre * 0.8, 0, centre, centre, width / 2);
        glow.addColorStop(0, '#8a5529');
        glow.addColorStop(1, '#2a1a12');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, side, side);
        ctx.translate(pad, pad);
        ctx.filter = 'brightness(1.1)';
        fit(ctx, img, width, width, true);
      });
      return makeLive(el, kind, cells, 0.55, pad);
    }

    if (kind === 'cover') {
      const [from, to] = (el as HTMLElement).dataset.accent!.split(',');
      const cells = sample(width, height, 6.5, null, (ctx) => {
        const gradient = ctx.createLinearGradient(0, 0, width, height);
        gradient.addColorStop(0, from);
        gradient.addColorStop(1, to);
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);
        // Lifted a little: a deep brand colour vanishes when most of its cell is night.
        ctx.fillStyle = 'rgba(255,255,255,0.2)';
        ctx.fillRect(0, 0, width, height);
      });
      // Slow waves of fuller and emptier signs, fading where the name sits.
      for (let i = 0; i < cells.level.length; i++) {
        const x = i % cells.cols;
        const y = Math.floor(i / cells.cols);
        const wave = Math.sin(x * 0.11 + y * 0.32) + Math.sin(x * 0.047 - y * 0.21 + 2);
        cells.level[i] = Math.max(0.12, (0.5 + wave * 0.2) * (1 - (y / cells.rows) * 0.55));
      }
      return show(el, kind, drawCells(cells, palette.mono, 0.35), key);
    }

    const img = await loadImage(isImage(el) ? src : svgSource(el as SVGSVGElement, width, height));
    if (!img || stopped || drawn.get(el) !== key) return;
    const flat = style.filter !== 'none';
    const cell = width < 60 ? 2.9 : Math.min(5, width / 90);
    const cells = sample(width, height, cell, flat ? null : page, (ctx) =>
      fit(ctx, img, width, height, style.objectFit === 'cover'),
    );
    if (!flat && width < 60) lift(cells, page, palette.fg);
    return show(el, 'image', drawCells(cells, palette.mono, width < 60 ? 0.55 : 0.4), key);
  };

  const flush = async () => {
    flushing = 0;
    const batch = [...queue];
    queue.clear();
    await Promise.all(batch.map((el) => paint(el).catch(() => release(el))));
    if (batch.length) settle();
  };

  const ask = (el: Element) => {
    if (!near.has(el)) return;
    queue.add(el);
    if (!flushing) flushing = window.setTimeout(flush, 30);
  };

  const seen = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting) {
          near.add(target);
          ask(target);
        } else {
          near.delete(target);
        }
      }
    },
    { rootMargin: AHEAD },
  );
  const sized = new ResizeObserver((entries) => entries.forEach((entry) => ask(entry.target)));

  const scan = () => {
    for (const el of known) {
      if (el.isConnected) continue;
      seen.unobserve(el);
      sized.unobserve(el);
      near.delete(el);
      known.delete(el);
      release(el);
    }
    document.querySelectorAll(TARGETS).forEach((el) => {
      if (!kindOf(el)) return;
      if (known.has(el)) return ask(el);
      known.add(el);
      seen.observe(el);
      sized.observe(el);
    });
  };

  let scanning = 0;
  const changed = new MutationObserver((records) => {
    const ours = (node: Node) => node instanceof Element && node.classList.contains('letters-live');
    if (records.every((r) => r.type === 'childList' && [...r.addedNodes, ...r.removedNodes].every(ours))) return;
    if (!scanning) {
      scanning = requestAnimationFrame(() => {
        scanning = 0;
        scan();
      });
    }
  });

  /** Borders come from CSS, so they only need their pictures on the root element. */
  const frames = async () => {
    const mine = era;
    const { mono, line, accent, dark } = palette;
    const wanted: [string, HTMLCanvasElement][] = [
      ['--frame', frameArt(css(line, dark ? 0.42 : 0.5), mono, ['+', '-=-~', '|:'])],
      ['--frame-on', frameArt(css(accent), mono, ['#', '=*=+', '|!'])],
      ['--rule', frameArt(css(line, dark ? 0.32 : 0.4), mono, ['-', '-.-~-=', '|'])],
    ];
    const made = await Promise.all(wanted.map(([, canvas]) => toUrl(canvas)));
    const fresh = made.filter((url): url is string => url !== null);
    if (stopped || mine !== era) return fresh.forEach((url) => URL.revokeObjectURL(url));
    wanted.forEach(([name], i) => made[i] && root.style.setProperty(name, `url("${made[i]}")`));
    frameUrls.forEach((url) => URL.revokeObjectURL(url));
    frameUrls = fresh;
  };

  const themed = new MutationObserver(() => {
    const next = readPalette();
    if (next.dark === palette.dark) return;
    palette = next;
    era++;
    frames();
    // Colours ease over 150ms; read them after they have landed.
    setTimeout(() => !stopped && scan(), 180);
  });

  const pointer = { x: -9999, y: -9999 };
  const onPointer = (event: PointerEvent) => {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
  };

  let frame = 0;
  let last = 0;
  const animate = (now: number) => {
    frame = requestAnimationFrame(animate);
    if (now - last < LIVE_FRAME) return;
    last = now;
    for (const [el, art] of live) {
      if (!near.has(el)) continue;
      const rect = art.canvas.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) continue;
      const { cells, ctx, lit, salt, under } = art;
      const px = pointer.x - rect.left;
      const py = pointer.y - rect.top;
      for (let i = 0; i < cells.level.length; i++) {
        if (cells.level[i] < 0.04) continue;
        const x = (i % cells.cols) * cells.cw;
        const y = Math.floor(i / cells.cols) * cells.ch;
        const reach = 1 - Math.hypot(x - px, y - py) / LIGHT_RADIUS;
        const light = reach > 0 ? 1 + reach * 0.32 : 1;
        const turn = Math.random() < (reach > 0 ? 0.05 : 0.004);
        if (!turn && Math.abs(light - lit[i]) < 0.03) continue;
        if (turn) salt[i] = Math.random();
        lit[i] = light;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, cells.cw, cells.ch);
        ctx.clip();
        ctx.clearRect(x, y, cells.cw, cells.ch);
        drawCell(ctx, cells, i, salt[i], light, under);
        ctx.restore();
      }
    }
  };

  // Everything is measured from laid-out type, so the fonts have to be in.
  Promise.all([document.fonts.ready, document.fonts.load(`700 12px ${palette.mono}`).catch(() => [])]).then(() => {
    if (stopped) return;
    frames();
    scan();
    changed.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['src', 'data-glyph'],
    });
    themed.observe(root, { attributes: true, attributeFilter: ['class'] });
    if (!calm) {
      window.addEventListener('pointermove', onPointer, { passive: true });
      frame = requestAnimationFrame(animate);
    }
  });

  return {
    ready,
    stop: () => {
      stopped = true;
      settle();
      clearTimeout(flushing);
      cancelAnimationFrame(scanning);
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onPointer);
      [seen, sized, changed, themed].forEach((observer) => observer.disconnect());
      [...known].forEach(release);
      frameUrls.forEach((url) => URL.revokeObjectURL(url));
      glyphs.forEach((made) => made.then((url) => url && URL.revokeObjectURL(url)));
      ['--frame', '--frame-on', '--rule'].forEach((name) => root.style.removeProperty(name));
    },
  };
}
