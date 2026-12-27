import { RAMP, css, hash, makeCanvas, readPalette } from './draw';

const CELL_W = 13;
const CELL_H = 19;
/** How long the wave takes to reach the far corner, and how long one cell takes to fill. */
const SPREAD = 420;
const FILL = 260;
/** The most the page is kept covered while the other style gets ready. */
const PATIENCE = 900;

/**
 * Covers the screen in characters from a point outwards, swaps the page under
 * them, and lets them thin out again the same way.
 *
 * @param swap changes the style; the cover lifts when its promise resolves.
 */
export async function sweep(from: { x: number; y: number }, swap: () => Promise<void>) {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const scale = Math.min(2, window.devicePixelRatio || 1);
  const [canvas, ctx] = makeCanvas(width * scale, height * scale);
  canvas.setAttribute('aria-hidden', 'true');
  canvas.className = 'letters-sweep';
  ctx.scale(scale, scale);
  const { bg, fg, accent, mono } = readPalette();
  ctx.font = `600 15px ${mono}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  document.body.appendChild(canvas);

  const cols = Math.ceil(width / CELL_W);
  const rows = Math.ceil(height / CELL_H);
  const far = Math.hypot(Math.max(from.x, width - from.x), Math.max(from.y, height - from.y));
  const delay = new Float32Array(cols * rows);
  for (let i = 0; i < delay.length; i++) {
    const x = i % cols;
    const y = Math.floor(i / cols);
    const reach = Math.hypot((x + 0.5) * CELL_W - from.x, (y + 0.5) * CELL_H - from.y) / far;
    delay[i] = (reach * 0.85 + hash(x, y) * 0.15) * SPREAD;
  }

  const paint = (elapsed: number, opening: boolean) => {
    ctx.clearRect(0, 0, width, height);
    for (let i = 0; i < delay.length; i++) {
      const filled = Math.min(1, Math.max(0, (elapsed - delay[i]) / FILL));
      const level = opening ? 1 - filled : filled;
      if (level <= 0) continue;
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = col * CELL_W;
      const y = row * CELL_H;
      // The page is hidden by the cell's own ground, which closes before the letters are full.
      ctx.fillStyle = css(bg, Math.min(1, level * 1.6));
      ctx.fillRect(x, y, CELL_W + 0.5, CELL_H + 0.5);
      const edge = level < 0.95;
      ctx.fillStyle = css(edge || hash(row, col) > 0.86 ? accent : fg, edge ? 0.95 : 0.12 + hash(col, row) * 0.3);
      const step = Math.floor(level * (RAMP.length - 1) * (0.7 + hash(col + 9, row) * 0.3));
      ctx.fillText(RAMP[step], x + CELL_W / 2, y + CELL_H / 2);
    }
  };

  const run = (opening: boolean) =>
    new Promise<void>((done) => {
      const begin = performance.now();
      const step = (now: number) => {
        const elapsed = now - begin;
        paint(elapsed, opening);
        if (elapsed < SPREAD + FILL) requestAnimationFrame(step);
        else done();
      };
      requestAnimationFrame(step);
    });

  try {
    await run(false);
    await Promise.race([swap(), new Promise((done) => setTimeout(done, PATIENCE))]);
    await run(true);
  } finally {
    canvas.remove();
  }
}
