/** The spider's body: how she walks, jumps and is drawn. Where she goes is up to the component. */

export interface SpiderColors {
  /** From the lightest, on the hairs, to the deepest, on the abdomen. */
  light: string;
  soft: string;
  mid: string;
  deep: string;
  shadow: string;
}

interface Leg {
  side: 1 | -1;
  index: number;
  angle: number;
  reach: number;
  /** The planted foot, and where its current step started. */
  x: number;
  y: number;
  fromX: number;
  fromY: number;
  /** Progress of the step: 1 is planted. */
  step: number;
  /** Legs move in two alternating sets of four. */
  set: 0 | 1;
}

const LEG_ANGLE = [0.42, 1.02, 1.86, 2.58];
const LEG_REACH = [47, 41, 41, 49];
const HIP_X = [9, 4, -1, -5];
const HIP_Y = [6, 8, 8, 6];
const LEG_WIDTH = [7.6, 6, 3.8];
/** x, y and radius of each pair of eyes. */
const EYES = [
  [14, 4, 3.7],
  [12.2, 9.2, 2.3],
  [6, 10.4, 1.6],
];

const TAU = Math.PI * 2;
const JUMP_SECONDS = 0.4;
const JUMP_HEIGHT = 58;

export class Spider {
  angle = 2.6;
  speed = 0;
  /** Height off the page, while jumping. */
  z = 0;
  /** Front legs up, from 0 to 1. */
  raised = 0;

  private time = 0;
  private jump: { t: number; x: number; y: number; toX: number; toY: number } | null = null;
  private legs: Leg[];

  constructor(
    public x: number,
    public y: number,
    public scale: number,
  ) {
    this.legs = Array.from({ length: 8 }, (_, i) => {
      const side = i < 4 ? -1 : 1;
      const index = i % 4;
      const set = ((index + (side > 0 ? 1 : 0)) % 2) as 0 | 1;
      return { side, index, angle: side * LEG_ANGLE[index], reach: LEG_REACH[index], x, y, fromX: x, fromY: y, step: 1, set };
    });
    this.plant();
  }

  get jumping() {
    return this.jump !== null;
  }

  moveTo(x: number, y: number) {
    this.x = x;
    this.y = y;
    this.speed = 0;
    this.jump = null;
    this.z = 0;
    this.plant();
  }

  turn(angle: number, dt: number, rate = 6) {
    const off = Math.atan2(Math.sin(angle - this.angle), Math.cos(angle - this.angle));
    this.angle += off * Math.min(1, dt * rate);
  }

  /** Walks towards a point, stopping `short` of it. Returns the distance left. */
  walk(x: number, y: number, speed: number, dt: number, short = 4) {
    const dx = x - this.x;
    const dy = y - this.y;
    const distance = Math.hypot(dx, dy);
    if (distance > short) {
      const heading = Math.atan2(dy, dx);
      this.turn(heading, dt, 10);
      // Slows down to turn, and on arrival.
      const wanted = Math.min(speed, distance * 5) * Math.max(0.1, Math.cos(heading - this.angle));
      this.speed += (wanted - this.speed) * Math.min(1, dt * 10);
    } else {
      this.speed *= Math.max(0, 1 - dt * 12);
    }
    this.x += Math.cos(this.angle) * this.speed * dt;
    this.y += Math.sin(this.angle) * this.speed * dt;
    return distance;
  }

  stand(dt: number) {
    this.walk(this.x, this.y, 0, dt);
  }

  leap(toX: number, toY: number) {
    this.jump = { t: 0, x: this.x, y: this.y, toX, toY };
    this.angle = Math.atan2(toY - this.y, toX - this.x);
  }

  /** Moves the legs, and the whole body while in the air. */
  step(dt: number) {
    this.time += dt;
    if (this.jump) {
      const { jump } = this;
      jump.t = Math.min(1, jump.t + dt / JUMP_SECONDS);
      this.x = jump.x + (jump.toX - jump.x) * jump.t;
      this.y = jump.y + (jump.toY - jump.y) * jump.t;
      this.z = Math.sin(jump.t * Math.PI) * JUMP_HEIGHT * this.scale;
      this.speed = 0;
      if (jump.t === 1) {
        this.jump = null;
        this.z = 0;
        this.plant();
        return;
      }
    }

    const moving = [0, 0];
    for (const leg of this.legs) if (leg.step < 1) moving[leg.set]++;
    const ahead = Math.min(16 * this.scale, Math.abs(this.speed) * 0.09);
    for (const leg of this.legs) {
      const [x, y] = this.footing(leg, ahead);
      if (this.jump) {
        // Trailing behind her in the air.
        leg.x += (x - Math.cos(this.angle) * 14 - leg.x) * 0.3;
        leg.y += (y - Math.sin(this.angle) * 14 - leg.y) * 0.3;
        leg.step = 1;
      } else if (leg.step < 1) {
        leg.step = Math.min(1, leg.step + dt * (7 + Math.abs(this.speed) * 0.05));
        const eased = leg.step * leg.step * (3 - 2 * leg.step);
        leg.x = leg.fromX + (x - leg.fromX) * eased;
        leg.y = leg.fromY + (y - leg.fromY) * eased;
      } else {
        const off = Math.hypot(x - leg.x, y - leg.y);
        const due = off > (17 + leg.index) * this.scale && !moving[1 - leg.set];
        if (!due && off <= 46 * this.scale) continue;
        leg.step = 0;
        leg.fromX = leg.x;
        leg.fromY = leg.y;
        moving[leg.set]++;
      }
    }
  }

  private footing(leg: Leg, ahead = 0): [number, number] {
    const angle = this.angle + leg.angle;
    return [
      this.x + Math.cos(angle) * leg.reach * this.scale + Math.cos(this.angle) * ahead,
      this.y + Math.sin(angle) * leg.reach * this.scale + Math.sin(this.angle) * ahead,
    ];
  }

  private plant() {
    for (const leg of this.legs) {
      [leg.x, leg.y] = this.footing(leg);
      leg.step = 1;
    }
  }

  /** A point of her body, given facing right, as a point of the page. */
  private toPage(x: number, y: number): [number, number] {
    const cos = Math.cos(this.angle);
    const sin = Math.sin(this.angle);
    return [this.x + (x * cos - y * sin) * this.scale, this.y + (x * sin + y * cos) * this.scale - this.z];
  }

  /** Where the silk comes out. */
  get spinneret() {
    return this.toPage(-36, 0);
  }

  draw(ctx: CanvasRenderingContext2D, colors: SpiderColors, shadow = true) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (shadow) this.drawShadow(ctx, colors);
    const legs = this.legs.map((leg) => this.bend(leg));
    if (shadow) for (const joints of legs) this.drawLegShadow(ctx, joints, colors);
    for (const joints of legs) this.drawLeg(ctx, joints, colors);
    this.drawBody(ctx, colors);
  }

  private drawShadow(ctx: CanvasRenderingContext2D, colors: SpiderColors) {
    const s = this.scale * (1 - this.z / 400);
    ctx.fillStyle = colors.shadow;
    ctx.beginPath();
    ctx.ellipse(this.x + 5 * this.scale, this.y + 9 * this.scale + this.z * 0.25, 27 * s, 17 * s, this.angle, 0, TAU);
    ctx.fill();
  }

  /** The hip, the two joints and the foot of a leg. */
  private bend(leg: Leg): [number, number][] {
    const { scale } = this;
    const [hipX, hipY] = this.toPage(HIP_X[leg.index], leg.side * HIP_Y[leg.index]);
    let footX = leg.x;
    let footY = leg.y - this.z;
    if (leg.index === 0 && this.raised > 0.02) {
      const wave = Math.sin(this.time * 9 + (leg.side > 0 ? 1 : 0)) * 5 * this.raised;
      const [upX, upY] = this.toPage(45, leg.side * (15 + wave));
      footX += (upX - footX) * this.raised;
      footY += (upY - footY) * this.raised;
    }
    const lift = leg.step < 1 ? Math.sin(leg.step * Math.PI) * 7 * scale : 0;
    footY -= lift;
    const dx = footX - hipX;
    const dy = footY - hipY;
    const distance = Math.hypot(dx, dy) || 1;
    const length = 55 * scale * (1 + this.z / 240);
    const knee = Math.sqrt(Math.max(30, (length * length - distance * distance) / 4)) * 0.62 + lift * 0.5;
    const out = leg.side * (leg.index < 2 ? -1 : 1);
    const nx = (-dy / distance) * out;
    const ny = (dx / distance) * out;
    return [
      [hipX, hipY],
      [hipX + dx * 0.3 + nx * knee, hipY + dy * 0.3 + ny * knee - 3 * scale],
      [hipX + dx * 0.72 + nx * knee * 0.62, hipY + dy * 0.72 + ny * knee * 0.62],
      [footX, footY],
    ];
  }

  private drawLegShadow(ctx: CanvasRenderingContext2D, joints: [number, number][], colors: SpiderColors) {
    const off = 2.6 * this.scale;
    ctx.strokeStyle = colors.shadow;
    ctx.lineWidth = 7 * this.scale;
    ctx.beginPath();
    joints.forEach(([x, y], i) => (i ? ctx.lineTo(x + off, y + off * 1.4) : ctx.moveTo(x + off, y + off * 1.4)));
    ctx.stroke();
  }

  private drawLeg(ctx: CanvasRenderingContext2D, joints: [number, number][], colors: SpiderColors) {
    const shades = [colors.mid, colors.soft, colors.light];
    for (let i = 0; i < 3; i++) {
      const [x1, y1] = joints[i];
      const [x2, y2] = joints[i + 1];
      ctx.strokeStyle = shades[i];
      ctx.lineWidth = LEG_WIDTH[i] * this.scale;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      // Hairs, on alternating sides.
      const length = Math.hypot(x2 - x1, y2 - y1) || 1;
      ctx.strokeStyle = colors.light;
      ctx.lineWidth = 0.9 * this.scale;
      ctx.beginPath();
      for (let j = 1; j < 5; j++) {
        const x = x1 + ((x2 - x1) * j) / 5;
        const y = y1 + ((y2 - y1) * j) / 5;
        const hair = (5.5 * this.scale * (j % 2 ? 1 : -1)) / length;
        ctx.moveTo(x, y);
        ctx.lineTo(x + (y2 - y1) * hair, y - (x2 - x1) * hair);
      }
      ctx.stroke();
    }
  }

  private drawBody(ctx: CanvasRenderingContext2D, colors: SpiderColors) {
    const breath = 1 + Math.sin(this.time * 3) * 0.022;
    const size = this.scale * (1 + this.z / 240) * breath;
    ctx.save();
    ctx.translate(this.x, this.y - this.z);
    ctx.rotate(this.angle);
    ctx.scale(size, size);

    const ball = (x: number, rx: number, ry: number, glow: number, hairs: number, from: string, to: string) => {
      ctx.strokeStyle = colors.light;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < hairs; i++) {
        const angle = (i / hairs) * TAU;
        const out = 1.13 + ((i * 7) % 5) * 0.035;
        ctx.moveTo(x + Math.cos(angle) * rx * 0.9, Math.sin(angle) * ry * 0.9);
        ctx.lineTo(x + Math.cos(angle + 0.1) * rx * out, Math.sin(angle + 0.1) * ry * out);
      }
      ctx.stroke();
      const fill = ctx.createRadialGradient(x + 5, -6, 1, x, 0, glow);
      fill.addColorStop(0, from);
      fill.addColorStop(1, to);
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.ellipse(x, 0, rx, ry, 0, 0, TAU);
      ctx.fill();
    };

    ball(-19, 18, 14.5, 21, 44, colors.soft, colors.deep);
    ctx.strokeStyle = colors.light;
    ctx.globalAlpha = 0.75;
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(-15 - i * 6, -7 + i);
      ctx.quadraticCurveTo(-10 - i * 6, 0, -15 - i * 6, 7 - i);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = colors.soft;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(17, side * 5, 6, 3.5, side * 0.3, 0, TAU);
      ctx.fill();
    }
    ball(5, 14, 13, 18, 38, colors.light, colors.mid);

    for (const [x, y, radius] of EYES) {
      for (const side of [-1, 1]) {
        ctx.fillStyle = '#1a0f0a';
        ctx.beginPath();
        ctx.arc(x, side * y, radius, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(x + radius * 0.25, side * y - radius * 0.3, radius * 0.33, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}
