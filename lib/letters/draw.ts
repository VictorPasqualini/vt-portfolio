/**
 * Turning pictures and type into characters.
 *
 * Everything here works on a grid of small cells. A source is painted small,
 * each cell is averaged into one colour and one coverage, and the cell is then
 * drawn as a character: emptier signs where the source fades into the page,
 * fuller ones where it stands out. That is the whole trick of the letter style.
 */

/** From nearly nothing to nearly solid. */
export const RAMP = " .,:;-~=+*ox%zsXO0&#8@";

/** What solid areas are filled with, so a heading is made of many signs. */
const SOLID = '#%&8@$0X#B&W';

/** Samples per cell side when averaging a source. */
const OVERSAMPLE = 4;

export type RGB = [number, number, number];

export interface Palette {
  dark: boolean;
  bg: RGB;
  fg: RGB;
  accent: RGB;
  line: RGB;
  mono: string;
}

export interface Cells {
  cols: number;
  rows: number;
  /** Size of one cell, in CSS px. */
  cw: number;
  ch: number;
  /** How full each cell is, from 0 to 1. */
  level: Float32Array;
  color: Uint8Array;
}

const triplet = (value: string): RGB => {
  const [r = 0, g = 0, b = 0] = value.trim().split(/\s+/).map(Number);
  return [r, g, b];
};

export const css = ([r, g, b]: RGB, alpha = 1) => `rgba(${r | 0},${g | 0},${b | 0},${alpha})`;

export const luma = (r: number, g: number, b: number) => (r * 0.299 + g * 0.587 + b * 0.114) / 255;

/** A stable pseudo-random number in [0, 1) for a cell. */
export const hash = (x: number, y: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

export function readPalette(): Palette {
  const root = document.documentElement;
  const style = getComputedStyle(root);
  return {
    dark: root.classList.contains('dark'),
    bg: triplet(style.getPropertyValue('--bg')),
    fg: triplet(style.getPropertyValue('--fg')),
    accent: triplet(style.getPropertyValue('--accent')),
    line: triplet(style.getPropertyValue('--line')),
    mono: `${style.getPropertyValue('--font-mono') || 'ui-monospace'}, ui-monospace, monospace`,
  };
}

export function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return [canvas, canvas.getContext('2d', { willReadFrequently: true })!];
}

/** Letters are small, so they are always drawn at two device pixels or more. */
export const sharpness = () => Math.max(2, Math.min(3, window.devicePixelRatio || 1));

/**
 * Averages whatever `paint` draws in a `width` x `height` box into cells.
 *
 * @param against luma of what the cells will sit on: a colour close to it gets
 * an emptier sign. `null` fills by coverage alone, which is what type wants.
 */
export function sample(
  width: number,
  height: number,
  cell: number,
  against: number | null,
  paint: (ctx: CanvasRenderingContext2D) => void,
): Cells {
  const cols = Math.max(1, Math.round(width / cell));
  const rows = Math.max(1, Math.round(height / (cell * 1.4)));
  const [, ctx] = makeCanvas(cols * OVERSAMPLE, rows * OVERSAMPLE);
  ctx.imageSmoothingQuality = 'high';
  ctx.scale((cols * OVERSAMPLE) / width, (rows * OVERSAMPLE) / height);
  paint(ctx);

  const { data } = ctx.getImageData(0, 0, cols * OVERSAMPLE, rows * OVERSAMPLE);
  const level = new Float32Array(cols * rows);
  const color = new Uint8Array(cols * rows * 3);

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < OVERSAMPLE; sy++) {
        for (let sx = 0; sx < OVERSAMPLE; sx++) {
          const p = ((y * OVERSAMPLE + sy) * cols * OVERSAMPLE + x * OVERSAMPLE + sx) * 4;
          const alpha = data[p + 3];
          r += data[p] * alpha;
          g += data[p + 1] * alpha;
          b += data[p + 2] * alpha;
          a += alpha;
        }
      }
      if (!a) continue;
      const i = y * cols + x;
      r /= a;
      g /= a;
      b /= a;
      color[i * 3] = r;
      color[i * 3 + 1] = g;
      color[i * 3 + 2] = b;
      const coverage = a / (255 * OVERSAMPLE * OVERSAMPLE);
      const contrast = against === null ? 1 : Math.min(1, 0.3 + Math.abs(luma(r, g, b) - against) * 1.1);
      level[i] = coverage * contrast;
    }
  }
  return { cols, rows, cw: width / cols, ch: height / rows, level, color };
}

/** The sign for a level. `salt` moves it a step or two, so flat areas are not one repeated letter. */
export function signFor(level: number, salt: number) {
  if (level > 0.93) return SOLID[Math.floor(salt * SOLID.length) % SOLID.length];
  const at = Math.round(level * (RAMP.length - 1) + (salt - 0.5) * 2.4);
  return RAMP[Math.max(level > 0.12 ? 1 : 0, Math.min(RAMP.length - 1, at))];
}

/** Sets the type the cells are drawn with: a little larger than a cell, so solid areas close up. */
export function cellFont(ctx: CanvasRenderingContext2D, cells: Pick<Cells, 'ch'>, mono: string) {
  ctx.font = `700 ${cells.ch * 1.12}px ${mono}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
}

/** Draws one cell. `light` above 1 pushes it brighter, as if a lantern were near. */
export function drawCell(
  ctx: CanvasRenderingContext2D,
  cells: Cells,
  index: number,
  salt: number,
  light: number,
  under: number,
) {
  const level = cells.level[index];
  if (level < 0.04) return;
  const { cw, ch, cols, color } = cells;
  const x = (index % cols) * cw;
  const y = Math.floor(index / cols) * ch;
  // Towards a warm white, not multiplied: channels that clip one by one turn skin green.
  const lift = Math.max(0, light - 1);
  const r = color[index * 3] + (255 - color[index * 3]) * lift;
  const g = color[index * 3 + 1] + (236 - color[index * 3 + 1]) * lift;
  const b = color[index * 3 + 2] + (205 - color[index * 3 + 2]) * lift;
  if (under) {
    ctx.fillStyle = `rgba(${r | 0},${g | 0},${b | 0},${under * Math.min(1, level * 1.4)})`;
    ctx.fillRect(x, y, cw, ch);
  }
  ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
  ctx.fillText(signFor(Math.min(1, level * (0.75 + light * 0.25)), salt), x + cw / 2, y + ch * 0.54);
}

/** A whole grid as a picture. */
export function drawCells(cells: Cells, mono: string, under = 0.3): HTMLCanvasElement {
  const scale = sharpness();
  const [canvas, ctx] = makeCanvas(cells.cols * cells.cw * scale, cells.rows * cells.ch * scale);
  ctx.scale(scale, scale);
  cellFont(ctx, cells, mono);
  for (let i = 0; i < cells.level.length; i++) {
    drawCell(ctx, cells, i, hash(i % cells.cols, Math.floor(i / cells.cols)), 1, under);
  }
  return canvas;
}

/**
 * Paints the text of an element exactly where the browser laid it out: one
 * character at a time, at the box the browser reports for it, so wrapping,
 * kerning and tracking come for free.
 *
 * @param pad room around the element, for descenders under a tight line height.
 */
export function paintText(ctx: CanvasRenderingContext2D, el: Element, pad: number) {
  const box = el.getBoundingClientRect();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent) continue;
    const style = getComputedStyle(parent);
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    // The type itself is hidden by a transparent fill, so `color` still holds the real one.
    ctx.fillStyle = style.color;
    let at = 0;
    for (const char of node.textContent ?? '') {
      range.setStart(node, at);
      at += char.length;
      range.setEnd(node, at);
      if (!char.trim()) continue;
      const rect = range.getBoundingClientRect();
      if (!rect.width) continue;
      const metrics = ctx.measureText(char);
      const tall = metrics.fontBoundingBoxAscent + metrics.fontBoundingBoxDescent;
      const baseline = rect.top + (rect.height - tall) / 2 + metrics.fontBoundingBoxAscent;
      ctx.fillText(char, rect.left - box.left + pad, baseline - box.top + pad);
    }
  }
}

/**
 * Type too small for a mosaic: its own outline, filled with little letters over
 * a faint copy of itself. It stays as readable as the type it replaces.
 */
export function textArt(el: Element, pad: number, palette: Palette): HTMLCanvasElement {
  const box = el.getBoundingClientRect();
  const width = box.width + pad * 2;
  const height = box.height + pad * 2;
  const scale = sharpness();

  const [mask, maskCtx] = makeCanvas(width * scale, height * scale);
  maskCtx.scale(scale, scale);
  paintText(maskCtx, el, pad);

  const [letters, ctx] = makeCanvas(width * scale, height * scale);
  ctx.scale(scale, scale);
  const cw = 4.6;
  const ch = 6.6;
  ctx.font = `800 7.6px ${palette.mono}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#000';
  for (let row = 0; row * ch < height; row++) {
    for (let col = 0; col * cw < width; col++) {
      ctx.fillText(SOLID[Math.floor(hash(col, row) * SOLID.length)], (col + 0.5) * cw, (row + 0.5) * ch);
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.drawImage(mask, 0, 0);
  ctx.globalCompositeOperation = 'destination-over';
  ctx.globalAlpha = 0.6;
  ctx.drawImage(mask, 0, 0);
  return letters;
}

/** One or two characters filling a box, used as a mask so it keeps the text colour. */
export function glyphArt(glyph: string, width: number, height: number, mono: string): HTMLCanvasElement {
  const scale = sharpness();
  const [canvas, ctx] = makeCanvas(width * scale, height * scale);
  ctx.scale(scale, scale);
  const size = Math.min(height * 1.15, (width / glyph.length) * 1.75);
  ctx.font = `700 ${size}px ${mono}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(glyph, width / 2, height / 2 + size * 0.04);
  return canvas;
}

/** The nine-slice picture behind every border: corners, a run of signs, and uprights. */
export function frameArt(color: string, mono: string, [corner, across, down]: [string, string, string]) {
  const unit = 10;
  const step = 6;
  const scale = 3;
  const width = unit * 2 + across.length * step;
  const height = unit * 2 + down.length * unit;
  const [canvas, ctx] = makeCanvas(width * scale, height * scale);
  ctx.scale(scale, scale);
  ctx.font = `600 10px ${mono}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  for (const x of [unit / 2, width - unit / 2]) {
    for (const y of [unit / 2, height - unit / 2]) ctx.fillText(corner, x, y);
    [...down].forEach((sign, i) => ctx.fillText(sign, x, unit * (i + 1.5)));
  }
  for (const y of [unit / 2, height - unit / 2]) {
    [...across].forEach((sign, i) => ctx.fillText(sign, unit + step * (i + 0.5), y));
  }
  return canvas;
}
