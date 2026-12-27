/**
 * A spider web hung in a corner: points and threads under simple Verlet
 * physics. It can be woven thread by thread, plucked, and cut. Whatever a cut
 * leaves hanging from nothing falls.
 */

interface Point {
  x: number;
  y: number;
  /** Where it was on the last step: the difference is its speed. */
  px: number;
  py: number;
  homeX: number;
  homeY: number;
  pinned: boolean;
}

interface Thread {
  a: number;
  b: number;
  length: number;
  width: number;
  /** When in the weaving it is laid, from 0 to 1. */
  order: number;
  cut: boolean;
  laid: boolean;
}

export interface Corner {
  /** The corner itself, in canvas px, and which way the web opens from it. */
  x: number;
  y: number;
  right: boolean;
  bottom: boolean;
  /** How far it reaches along each edge. */
  side: number;
}

const SPOKES = 19;
const RINGS = 9;
const GRAVITY = 620;
/** Below this share of its threads the whole web comes down. */
const COLLAPSE = 0.55;

/** The four thread weights, drawn one path each. */
const WIDTHS = [0.55, 0.9, 1.3, 1.6];

/** Signs for a thread made of characters, by slope, an eighth of a turn apart. */
const SLOPES = ['-', '\\', '|', '/'];

/** Do segments ab and cd cross? */
function crosses(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number) {
  const side = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) =>
    (qx - px) * (ry - py) - (qy - py) * (rx - px);
  return (
    side(ax, ay, bx, by, cx, cy) * side(ax, ay, bx, by, dx, dy) < 0 &&
    side(cx, cy, dx, dy, ax, ay) * side(cx, cy, dx, dy, bx, by) < 0
  );
}

export class Web {
  readonly centre: { x: number; y: number };
  /** Share of the web already woven, from 0 to 1. */
  progress: number;
  torn = false;

  private points: Point[] = [];
  private threads: Thread[] = [];
  private loose: boolean[] | null = null;

  constructor(
    readonly corner: Corner,
    woven: boolean,
  ) {
    const L = corner.side;
    // Laid out as if in a top-right corner, L wide, then mirrored into place.
    const cx = L * 0.64;
    const cy = L * 0.33;
    const place = (x: number, y: number) => ({
      x: corner.right ? corner.x - L + x : corner.x + L - x,
      y: corner.bottom ? corner.y - y : corner.y + y,
    });
    this.centre = place(cx, cy);
    this.progress = woven ? 1 : 0;

    // Seeded, so a rebuilt web is the same web.
    let seed = 11;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const point = (lx: number, ly: number, pinned = false) => {
      const { x, y } = place(lx, ly);
      return this.points.push({ x, y, px: x, py: y, homeX: x, homeY: y, pinned }) - 1;
    };
    const thread = (a: number, b: number, width: number, order: number) => {
      if (a === b) return;
      const [p, q] = [this.points[a], this.points[b]];
      const length = Math.hypot(p.x - q.x, p.y - q.y) * 0.985;
      this.threads.push({ a, b, length, width, order, cut: false, laid: woven });
    };
    /** How far a spoke runs before it meets an edge, or the open diagonal. */
    const reach = (angle: number): [number, boolean] => {
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      const hits: [number, boolean][] = [];
      if (dy < 0) hits.push([-cy / dy, true]);
      if (dx > 0) hits.push([(L - cx) / dx, true]);
      if (dy > dx) hits.push([(cx - cy) / (dy - dx), false]);
      return hits.filter(([distance]) => distance > 0).sort((p, q) => p[0] - q[0])[0];
    };

    const middle = point(cx, cy);
    const spokes: number[][] = [];
    const openEnds: { index: number; x: number }[] = [];
    for (let i = 0; i < SPOKES; i++) {
      const angle = (i / SPOKES) * Math.PI * 2 + random() * 0.12;
      const [distance, onEdge] = reach(angle);
      const spoke = [middle];
      for (let j = 1; j <= RINGS; j++) {
        const along = distance * (j / RINGS) ** 1.08;
        const loose = j < RINGS ? 5 : 0;
        const x = cx + Math.cos(angle) * along + (random() - 0.5) * loose;
        const y = cy + Math.sin(angle) * along + (random() - 0.5) * loose;
        spoke.push(point(x, y, onEdge && j === RINGS));
        thread(spoke[j - 1], spoke[j], 1.3, (j / RINGS) * 0.35);
        if (!onEdge && j === RINGS) openEnds.push({ index: spoke[j], x });
      }
      spokes.push(spoke);
    }
    for (let j = 1; j < RINGS; j++) {
      for (let i = 0; i < SPOKES; i++) {
        const next = spokes[(i + 1) % SPOKES];
        const order = 0.35 + ((j + i / SPOKES) / RINGS) * 0.5;
        thread(spokes[i][j], next[j], 0.9, order);
        if (j < 4) thread(spokes[i][j], next[j + 1], 0.55, order);
      }
    }
    // The long thread across the open side, from edge to edge.
    let last = point(-6, 0, true);
    for (const { index } of openEnds.sort((p, q) => p.x - q.x)) {
      thread(last, index, 1.6, 0.05);
      last = index;
    }
    thread(last, point(L, L + 6, true), 1.6, 0.05);
  }

  weave(progress: number) {
    this.progress = Math.min(1, progress);
    for (const thread of this.threads) if (thread.order <= this.progress || this.progress === 1) thread.laid = true;
  }

  /** Is a point over the web, give or take `margin`? */
  covers(x: number, y: number, margin = 0) {
    const { corner } = this;
    const dx = corner.right ? corner.x - x : x - corner.x;
    const dy = corner.bottom ? corner.y - y : y - corner.y;
    return dx >= -margin && dy >= -margin && dx + dy < corner.side + margin;
  }

  /** Cuts what the stroke from one point to the other crosses, and what is right under its end. */
  cut(x1: number, y1: number, x2: number, y2: number, radius: number) {
    let count = 0;
    for (const thread of this.threads) {
      if (thread.cut || !thread.laid) continue;
      const a = this.points[thread.a];
      const b = this.points[thread.b];
      const under = Math.hypot((a.x + b.x) / 2 - x2, (a.y + b.y) / 2 - y2) < radius;
      if (!under && !crosses(a.x, a.y, b.x, b.y, x1, y1, x2, y2)) continue;
      thread.cut = true;
      count++;
      for (const p of [a, b]) {
        p.px += (Math.random() - 0.5) * 3;
        p.py += Math.random() * 1.5;
      }
    }
    if (!count) return false;
    this.torn = true;
    this.loose = null;
    const left = this.threads.filter((thread) => !thread.cut).length;
    if (left < this.threads.length * COLLAPSE) this.drop();
    return true;
  }

  /** Lets go of the walls. */
  drop() {
    this.torn = true;
    for (const p of this.points) p.pinned = false;
    this.loose = null;
  }

  pluck(x: number, y: number, force: number) {
    for (const p of this.points) {
      const distance = Math.hypot(p.x - x, p.y - y);
      if (!p.pinned && distance < 46) p.y += force * (1 - distance / 46);
    }
  }

  /** Which points no longer lead back to a wall. */
  private findLoose() {
    if (this.loose) return this.loose;
    const near: number[][] = this.points.map(() => []);
    for (const { a, b, cut } of this.threads) {
      if (cut) continue;
      near[a].push(b);
      near[b].push(a);
    }
    const loose = this.points.map((p) => !p.pinned);
    const open = this.points.flatMap((p, i) => (p.pinned ? [i] : []));
    while (open.length) {
      for (const next of near[open.pop()!]) {
        if (!loose[next]) continue;
        loose[next] = false;
        open.push(next);
      }
    }
    return (this.loose = loose);
  }

  step(dt: number) {
    const pull = GRAVITY * dt * dt;
    const loose = this.findLoose();
    this.points.forEach((p, i) => {
      if (p.pinned) return;
      const vx = (p.x - p.px) * 0.985;
      const vy = (p.y - p.py) * 0.985;
      p.px = p.x;
      p.py = p.y;
      p.x += vx;
      p.y += vy + (loose[i] ? pull : pull * 0.012);
      if (!loose[i] && !this.torn) {
        p.x += (p.homeX - p.x) * 0.06;
        p.y += (p.homeY - p.y) * 0.06;
      }
    });
    for (let pass = 0; pass < 5; pass++) {
      for (const thread of this.threads) {
        if (thread.cut || !thread.laid) continue;
        const a = this.points[thread.a];
        const b = this.points[thread.b];
        if (a.pinned && b.pinned) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distance = Math.hypot(dx, dy) || 1;
        const slack = (distance - thread.length) / distance;
        if (slack < 0) continue;
        const share = a.pinned || b.pinned ? 1 : 0.5;
        if (!a.pinned) {
          a.x += dx * slack * share;
          a.y += dy * slack * share;
        }
        if (!b.pinned) {
          b.x -= dx * slack * share;
          b.y -= dy * slack * share;
        }
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D, color: string) {
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    for (const width of WIDTHS) {
      ctx.lineWidth = width;
      ctx.beginPath();
      for (const thread of this.threads) {
        if (thread.cut || !thread.laid || thread.width !== width) continue;
        const a = this.points[thread.a];
        const b = this.points[thread.b];
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();
    }
  }

  /** The same web in the letter style: each thread a run of signs that follow its slope. */
  drawLetters(ctx: CanvasRenderingContext2D, color: string, mono: string) {
    ctx.fillStyle = color;
    ctx.font = `700 9px ${mono}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const thread of this.threads) {
      if (thread.cut || !thread.laid || thread.width < 0.9) continue;
      const a = this.points[thread.a];
      const b = this.points[thread.b];
      const turn = Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 4);
      const sign = SLOPES[((Math.round(turn) % 4) + 4) % 4];
      const count = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 7));
      for (let i = 0; i < count; i++) {
        const at = (i + 0.5) / count;
        ctx.fillText(sign, a.x + (b.x - a.x) * at, a.y + (b.y - a.y) * at);
      }
    }
  }
}
