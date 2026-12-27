'use client';

import { useEffect, useRef } from 'react';
import { cellFont, drawCell, hash, readPalette, sample } from '@/lib/letters/draw';
import { Spider, type SpiderColors } from '@/lib/spider/spider';
import { Web, type Corner } from '@/lib/spider/web';

/**
 * Moca, the spider who lives in the contact section.
 *
 * She rests beside the coffee, follows the mouse from a distance and backs off
 * when it comes close, so she never sits on what is about to be clicked. She
 * weaves two webs; click or drag across one to tear it and she weaves it again.
 *
 * One click-through canvas over the section, so every link stays clickable even
 * with her on top. It only runs while the section is on screen, and with reduced
 * motion it is a still picture: her at rest, both webs up.
 */

const NAME = 'Moca';

/** Bright on the coffee theme, dark on the cream one: she has to stand out on both. */
const COLORS: Record<'dark' | 'light', SpiderColors & { web: string; tag: string; tagText: string }> = {
  dark: {
    light: '#fff1dc',
    soft: '#f3c07c',
    mid: '#e08f3e',
    deep: '#b4530f',
    shadow: 'rgba(0,0,0,0.38)',
    web: 'rgba(242,231,217,0.62)',
    tag: '#d99e5c',
    tagText: '#1a120e',
  },
  light: {
    light: '#e9a04f',
    soft: '#c2620c',
    mid: '#8f3f0a',
    deep: '#4f1f08',
    shadow: 'rgba(46,32,24,0.2)',
    web: 'rgba(74,58,47,0.62)',
    tag: '#b45309',
    tagText: '#faf5eb',
  },
};

/** Px from the mouse: closer than FLEE she runs, up to FAR she stays put, KEEP is where she stops. */
const FLEE = 150;
const KEEP = 200;
const FAR = 330;
/** This close, running is too slow: she jumps. */
const PANIC = 105;
const LEAP = 290;
const LEAP_REST = 0.7;

/** Seconds without a mouse move before she goes back to the coffee. */
const IDLE = 6;
const WEAVE_SECONDS = 3.6;
/** Seconds after the last cut before she repairs a web. */
const REPAIR_AFTER = 3;
const ANGRY = 1.2;

/** How far her feet reach at scale 1, and the scale below and above the sm breakpoint. */
const REACH = 56;
const SMALL = 0.56;
const LARGE = 1.15;

const LETTER_CELL = 3.4;

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
  /** Links and buttons weigh more than text. */
  weight: number;
}

interface Hung {
  web: Web;
  /** What is left of the previous one, still falling. */
  ruin: Web | null;
  tornAt: number;
}

export default function ContactSpider() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const section = canvas?.closest('section');
    const ctx = canvas?.getContext('2d');
    if (!canvas || !section || !ctx) return;

    const root = document.documentElement;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const mono = readPalette().mono;

    let width = 0;
    let height = 0;
    let home = { x: 0, y: 0 };
    let boxes: Box[] = [];
    let webs: Hung[] = [];
    let spider: Spider | null = null;

    let time = 0;
    let last = 0;
    let frame = 0;
    let visible = false;
    let spare = 0;

    /** Client coordinates, since the page can scroll under a mouse that stays still. */
    const mouse = { clientX: 0, clientY: 0, movedAt: -99, here: false };
    /** The same, on the canvas, refreshed every frame. */
    const at = { x: -9999, y: -9999, inside: false };
    let stroke: { x: number; y: number } | null = null;

    let goal: { angle: number; radius: number } | null = null;
    let plannedAt = -9;
    let leapedAt = -9;
    let cutAt = -9;
    let tagSide = 0;

    const reach = () => REACH * (spider?.scale ?? 1);

    // ---- layout ----

    /** The spot right of the coffee that hides the least text, as near to it as possible. */
    const restingPlace = (cupRight: number, cupY: number, room: number) => {
      let best = Infinity;
      let place = { x: Math.min(width - room, cupRight + room), y: cupY };
      for (let dx = 0.9; dx <= 3; dx += 0.1) {
        for (let dy = -0.6; dy <= 0.6; dy += 0.1) {
          const x = cupRight + room * dx;
          const y = cupY + room * dy;
          if (x > width - room) continue;
          let hidden = 0;
          for (const box of boxes) {
            // A line of text is taller than its letters.
            const trim = (box.bottom - box.top) * 0.15;
            const across = Math.min(x + room * 0.9, box.right) - Math.max(x - room * 0.9, box.left);
            const down = Math.min(y + room * 0.75, box.bottom - trim) - Math.max(y - room * 0.75, box.top + trim);
            // The coffee's own line does not count: she is past its end.
            if (across > 0 && down > 0 && box.right > cupRight + 4) hidden += across * down;
          }
          const cost = hidden + (dx + Math.abs(dy)) * 400;
          if (cost < best) {
            best = cost;
            place = { x, y };
          }
        }
      }
      return place;
    };

    const measure = () => {
      const footer = section.querySelector('footer');
      const box = section.getBoundingClientRect();
      const nextWidth = section.clientWidth;
      const nextHeight = section.clientHeight - (footer?.offsetHeight ?? 0);
      const resized = nextWidth !== width || nextHeight !== height;
      width = nextWidth;
      height = nextHeight;

      boxes = [];
      const add = (rect: DOMRect, weight: number) => {
        if (rect.width < 2) return;
        boxes.push({
          left: rect.left - box.left,
          right: rect.right - box.left,
          top: rect.top - box.top,
          bottom: rect.bottom - box.top,
          weight,
        });
      };
      section.querySelectorAll('a, button').forEach((el) => !footer?.contains(el) && add(el.getBoundingClientRect(), 500));
      // Text by the line, so the empty end of a line counts as free. Only text nodes: the box of a
      // block element runs the full width whatever it holds.
      const range = document.createRange();
      const texts = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) {
        const node = texts.currentNode;
        if (footer?.contains(node) || !node.textContent?.trim()) continue;
        range.selectNodeContents(node);
        for (const rect of Array.from(range.getClientRects())) add(rect, 240);
      }

      const scale = width < 640 ? SMALL : LARGE;
      const cup = section.querySelector('[data-cup]')?.getBoundingClientRect();
      const room = REACH * scale;
      home = restingPlace(
        cup ? cup.right - box.left : width / 2,
        cup ? (cup.top + cup.bottom) / 2 - box.top : height / 2,
        room,
      );

      if (resized) {
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

        const side = Math.min(320, Math.max(120, width * 0.17));
        // Opposite corners, unless the links are in the way on the left.
        const blocked = boxes.some((box) => box.left + (height - box.bottom) < side + 16);
        const corners: Corner[] = [
          { x: width, y: 0, right: true, bottom: false, side },
          { x: blocked ? width : 0, y: height, right: blocked, bottom: true, side },
        ];
        webs = corners.map((corner, i) => {
          const done = motion.matches || (webs[i]?.web.progress === 1 && !webs[i].web.torn);
          return { web: new Web(corner, done), ruin: null, tornAt: -99 };
        });
      }

      if (!spider) {
        spider = new Spider(home.x, home.y, scale);
      } else if (resized || motion.matches) {
        spider.scale = scale;
        spider.moveTo(home.x, home.y);
      }
      if (motion.matches) draw();
    };

    // ---- where to go ----

    const clampX = (x: number) => Math.max(reach(), Math.min(width - reach(), x));
    const clampY = (y: number) => Math.max(reach(), Math.min(height - reach(), y));

    /** How much she would be covering if she stood there. */
    const covering = (x: number, y: number) => {
      const r = reach() * 0.8;
      let worst = 0;
      for (const box of boxes) {
        if (x + r > box.left && x - r < box.right && y + r > box.top && y - r < box.bottom) {
          worst = Math.max(worst, box.weight);
        }
      }
      return worst;
    };

    const onRing = ({ angle, radius }: { angle: number; radius: number }) => ({
      x: at.x + Math.cos(angle) * radius,
      y: at.y + Math.sin(angle) * radius,
    });

    /** The best place around the mouse: near her, inside the section, covering nothing. */
    const plan = (from: Spider) => {
      if (goal && time - plannedAt < 0.25) return onRing(goal);
      plannedAt = time;
      const now = Math.atan2(from.y - at.y, from.x - at.x);
      let best = Infinity;
      let choice = { angle: now, radius: KEEP };
      for (const radius of [KEEP, KEEP + 50, KEEP + 110]) {
        for (let i = 0; i < 24; i++) {
          const angle = now + (i / 24) * Math.PI * 2;
          const { x, y } = onRing({ angle, radius });
          if (x !== clampX(x) || y !== clampY(y)) continue;
          const turn = Math.abs(Math.atan2(Math.sin(angle - now), Math.cos(angle - now)));
          let cost = turn * 110 + (radius - KEEP) * 0.7 + covering(x, y);
          // Sticks to a choice unless another is clearly better.
          if (goal) {
            const old = onRing(goal);
            cost += Math.min(80, Math.hypot(old.x - x, old.y - y) * 0.4);
          }
          if (cost < best) {
            best = cost;
            choice = { angle, radius };
          }
        }
      }
      goal = choice;
      return onRing(goal);
    };

    /** A step on the way to a point, going around the mouse rather than under it. */
    const around = (from: Spider, x: number, y: number) => {
      if (!at.inside) return { x, y };
      const dx = x - from.x;
      const dy = y - from.y;
      const length = dx * dx + dy * dy || 1;
      const along = Math.max(0, Math.min(1, ((at.x - from.x) * dx + (at.y - from.y) * dy) / length));
      if (Math.hypot(from.x + dx * along - at.x, from.y + dy * along - at.y) > FLEE + 10) return { x, y };
      const now = Math.atan2(from.y - at.y, from.x - at.x);
      const then = Math.atan2(y - at.y, x - at.x);
      const turn = Math.atan2(Math.sin(then - now), Math.cos(then - now));
      const next = onRing({ angle: now + Math.sign(turn) * Math.min(Math.abs(turn), 0.7), radius: KEEP });
      return { x: clampX(next.x), y: clampY(next.y) };
    };

    const go = (body: Spider, x: number, y: number, speed: number, dt: number, short: number) => {
      const next = around(body, x, y);
      const direct = next.x === x && next.y === y;
      const left = body.walk(next.x, next.y, speed, dt, direct ? short : 4);
      return direct ? left : Infinity;
    };

    const weave = (body: Spider, hung: Hung, dt: number) => {
      const { web } = hung;
      const { side } = web.corner;
      if (web.torn) {
        // Clear the old one only once she is there to replace it.
        if (go(body, web.centre.x, web.centre.y, 460, dt, side * 0.3) > side * 0.45) return;
        web.drop();
        hung.ruin = web;
        hung.web = new Web(web.corner, false);
        return;
      }
      if (web.progress === 0 && go(body, web.centre.x, web.centre.y, 460, dt, side * 0.2) > side * 0.35) return;
      web.weave(web.progress + dt / WEAVE_SECONDS);
      const turn = web.progress * 24;
      const radius = side * (0.05 + web.progress * 0.2);
      const x = web.centre.x + Math.cos(turn) * radius;
      const y = web.centre.y + Math.sin(turn) * radius;
      body.walk(Math.max(24, Math.min(width - 24, x)), Math.max(24, Math.min(height - 24, y)), 260, dt, 3);
    };

    const think = (body: Spider, dt: number) => {
      const distance = at.inside ? Math.hypot(at.x - body.x, at.y - body.y) : Infinity;
      const angry = time - cutAt < ANGRY && distance >= FLEE;
      body.raised += ((angry ? 1 : 0) - body.raised) * Math.min(1, dt * 7);
      if (body.jumping) return;

      if (distance < FLEE) {
        const { x, y } = plan(body);
        if (distance < PANIC && time - leapedAt > LEAP_REST) {
          leapedAt = time;
          const away = Math.hypot(x - body.x, y - body.y) || 1;
          const share = Math.min(1, LEAP / away);
          body.leap(clampX(body.x + (x - body.x) * share), clampY(body.y + (y - body.y) * share));
        } else {
          body.walk(clampX(x), clampY(y), 620, dt);
        }
        return;
      }

      if (angry) {
        body.stand(dt);
        body.turn(Math.atan2(at.y - body.y, at.x - body.x), dt);
        return;
      }

      const job = webs.find(({ web, tornAt }) => {
        if (at.inside && Math.hypot(at.x - web.centre.x, at.y - web.centre.y) < FLEE + web.corner.side * 0.25) return false;
        return web.torn ? time - tornAt > REPAIR_AFTER : web.progress < 1;
      });
      if (job) return weave(body, job, dt);

      if (at.inside && time - mouse.movedAt < IDLE) {
        // Close enough and in nobody's way: she stays and watches.
        if (distance < FAR && !covering(body.x, body.y)) {
          goal = null;
          body.stand(dt);
          body.turn(Math.atan2(at.y - body.y, at.x - body.x), dt);
          return;
        }
        const { x, y } = plan(body);
        go(body, clampX(x), clampY(y), Math.min(520, 150 + distance * 0.7), dt, 6);
        return;
      }

      goal = null;
      if (at.inside && Math.hypot(at.x - home.x, at.y - home.y) < FLEE + 10) return body.stand(dt);
      // Home, facing the coffee.
      if (go(body, home.x, home.y, 240, dt, 5) < 6) body.turn(2.75, dt, 4);
    };

    // ---- drawing ----

    const drawTag = (body: Spider, color: string, text: string) => {
      ctx.font = `600 12px ${mono}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const w = ctx.measureText(NAME).width + 14;
      const h = 20;
      const off = reach() + 6;
      const spots = [
        [body.x + off, body.y - h / 2],
        [body.x - off - w, body.y - h / 2],
        [body.x - w / 2, body.y - off - h],
        [body.x - w / 2, body.y + off],
      ];
      // The first side where it fits and covers nothing, starting from the current one.
      const free = ([x, y]: number[]) =>
        x > 4 &&
        x + w < width - 4 &&
        y > 4 &&
        y + h < height - 4 &&
        !boxes.some((box) => x + w > box.left && x < box.right && y + h > box.top && y < box.bottom);
      const side = [tagSide, 0, 1, 2, 3].find((i) => free(spots[i]));
      if (side === undefined) return;
      tagSide = side;
      const [x, y] = [spots[side][0], spots[side][1] - body.z];
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, root.dataset.style === 'letters' ? 0 : h / 2);
      ctx.fill();
      ctx.fillStyle = text;
      ctx.fillText(NAME, x + w / 2, y + h / 2 + 1);
    };

    /** Her, in characters: painted small, averaged into cells, and each cell drawn as a sign. */
    const drawLettered = (body: Spider, colors: SpiderColors) => {
      const box = (reach() + 24) * 2;
      const tall = LETTER_CELL * 1.4;
      // On the grid of cells, so the signs do not swim as she moves.
      const left = Math.round((body.x - box / 2) / LETTER_CELL) * LETTER_CELL;
      const top = Math.round((body.y - body.z - box / 2) / tall) * tall;
      const cells = sample(box, box, LETTER_CELL, null, (small) => {
        small.translate(-left, -top);
        body.draw(small, colors, false);
      });
      ctx.save();
      ctx.translate(left, top);
      cellFont(ctx, cells, mono);
      for (let i = 0; i < cells.level.length; i++) {
        drawCell(ctx, cells, i, hash(i % cells.cols, Math.floor(i / cells.cols)), 1, 0.6);
      }
      ctx.restore();
    };

    const draw = () => {
      if (!spider) return;
      const colors = COLORS[root.classList.contains('dark') ? 'dark' : 'light'];
      const letters = root.dataset.style === 'letters';
      ctx.clearRect(0, 0, width, height);
      for (const { web, ruin } of webs) {
        for (const each of [ruin, web]) {
          if (letters) each?.drawLetters(ctx, colors.web, mono);
          else each?.draw(ctx, colors.web);
        }
        if (web.progress > 0 && web.progress < 1 && !web.torn && web.covers(spider.x, spider.y, 60)) {
          const [x, y] = spider.spinneret;
          ctx.strokeStyle = colors.web;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(web.centre.x, web.centre.y);
          ctx.lineTo(x, y);
          ctx.stroke();
        }
      }
      if (letters) drawLettered(spider, colors);
      else spider.draw(ctx, colors);
      drawTag(spider, colors.tag, colors.tagText);
    };

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
      last = now;
      time += dt;
      if (!spider) return;

      const box = canvas.getBoundingClientRect();
      at.x = mouse.clientX - box.left;
      at.y = mouse.clientY - box.top;
      at.inside = mouse.here && at.x >= 0 && at.x <= width && at.y >= 0 && at.y <= height;

      think(spider, dt);
      spider.step(dt);
      spare += dt;
      for (; spare > 1 / 60; spare -= 1 / 60) {
        for (const { web, ruin } of webs) {
          web.step(1 / 60);
          ruin?.step(1 / 60);
        }
      }
      draw();
    };

    // ---- mouse ----

    const onCanvas = (event: PointerEvent | MouseEvent) => {
      const box = canvas.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    };
    const onControl = (event: Event) => event.target instanceof Element && !!event.target.closest('a, button');

    const cut = (from: { x: number; y: number }, to: { x: number; y: number }, radius: number) => {
      for (const hung of webs) {
        if (!hung.web.cut(from.x, from.y, to.x, to.y, radius)) continue;
        hung.tornAt = time;
        cutAt = time;
      }
    };

    const onMove = (event: PointerEvent) => {
      const point = onCanvas(event);
      // A finger scrolls the page; only a mouse or a pen leads her around.
      if (event.pointerType !== 'touch') {
        const from = { x: mouse.clientX, y: mouse.clientY };
        mouse.clientX = event.clientX;
        mouse.clientY = event.clientY;
        mouse.movedAt = time;
        mouse.here = true;
        const over = webs.some(({ web }) => !web.torn && web.progress === 1 && web.covers(point.x, point.y));
        section.style.cursor = over ? 'crosshair' : '';
        const push = Math.max(-3, Math.min(3, (event.clientY - from.y) * 0.3));
        if (over && !stroke) webs.forEach(({ web }) => web.pluck(point.x, point.y, push));
      }
      if (stroke) {
        cut(stroke, point, 9);
        stroke = point;
      }
    };
    const onDown = (event: PointerEvent) => {
      if (event.button || onControl(event)) return;
      const point = onCanvas(event);
      if (!webs.some(({ web }) => web.covers(point.x, point.y, 12))) return;
      stroke = point;
      cut(point, point, 24);
    };
    const onUp = () => {
      stroke = null;
    };
    const onLeave = () => {
      mouse.here = false;
    };
    /** Tearing a web should not select the text beside it. */
    const onMouseDown = (event: MouseEvent) => {
      if (stroke && !onControl(event)) event.preventDefault();
    };

    // ---- life ----

    const run = () => {
      const wanted = visible && !motion.matches;
      if (wanted && !frame) {
        last = 0;
        frame = requestAnimationFrame(tick);
      } else if (!wanted) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };
    const onMotion = () => {
      width = 0;
      measure();
      run();
    };

    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) measure();
      run();
    }, { threshold: 0.2 });
    const sized = new ResizeObserver(measure);
    // The still picture has no loop to notice a change of theme or style.
    const restyled = new MutationObserver(() => motion.matches && draw());

    seen.observe(section);
    sized.observe(section);
    section.querySelectorAll('p').forEach((el) => sized.observe(el));
    restyled.observe(root, { attributes: true, attributeFilter: ['class', 'data-style'] });
    document.fonts.ready.then(() => canvas.isConnected && measure());
    motion.addEventListener('change', onMotion);
    if (!motion.matches) measure();

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    root.addEventListener('pointerleave', onLeave);
    section.addEventListener('pointerdown', onDown);
    section.addEventListener('mousedown', onMouseDown);

    return () => {
      cancelAnimationFrame(frame);
      [seen, sized, restyled].forEach((observer) => observer.disconnect());
      motion.removeEventListener('change', onMotion);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      root.removeEventListener('pointerleave', onLeave);
      section.removeEventListener('pointerdown', onDown);
      section.removeEventListener('mousedown', onMouseDown);
      section.style.cursor = '';
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden data-spider className="pointer-events-none absolute left-0 top-0 z-10" />;
}
