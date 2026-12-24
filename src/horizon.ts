import type { Line } from './lines.ts';
import { settings, THEMES } from './settings';

const BACKGROUND = '10, 10, 10';
const FONT = '"Cascadia Mono", "JetBrains Mono", Consolas, ui-monospace, Menlo, "DejaVu Sans Mono", monospace';
/** The drift is slow enough that more frames would only cost power. */
const FRAME_MS = 1000 / 30;
/** Lively does not report the cursor leaving the desktop, so a still cursor lets go of its line. */
const POINTER_IDLE_MS = 20_000;

interface Item {
  line: Line;
  sprite: HTMLCanvasElement;
  x: number;
  width: number;
  /** 0 = resting, 1 = fully lit */
  glow: number;
}

/** One horizontal row. Rows near the horizon are smaller, dimmer and slower. */
interface Lane {
  y: number;
  /** Half the height in which the row reacts to the cursor. */
  reach: number;
  size: number;
  /** 0 at the horizon, 1 at the top and bottom edges */
  depth: number;
  /** 0 = held still, 1 = drifting */
  drift: number;
  items: Item[];
  random: () => number;
}

interface Hold {
  lane: Lane;
  item: Item;
  /** Where the line was when caught. It may slide away from the cursor as it moves into view. */
  from: number;
}

function seededRandom(seed: number): () => number {
  let state = (seed + 1) * 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;
/** Fraction of the remaining distance to cover in `dt` seconds, independent of frame rate. */
const approach = (dt: number, seconds: number) => 1 - Math.exp(-dt / seconds);

export class Horizon {
  private readonly ctx: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private margin = 0;
  private lanes: Lane[] = [];

  private deck: Line[] = [];
  private nextCard = 0;
  /** Lines waiting for the current ones to fade out. */
  private incoming: Line[] | null = null;
  private fade = 0;

  private pointer: { x: number; y: number; at: number } | null = null;
  private hold: Hold | null = null;
  /** 0–1: how far the other lines have stepped back for the held one. */
  private focus = 0;

  private paused = false;
  private frame = 0;
  private last = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    window.addEventListener('resize', () => this.layout());
    window.addEventListener('pointermove', (event) => {
      this.pointer = { x: event.clientX, y: event.clientY, at: performance.now() };
      this.wake();
    });
    document.documentElement.addEventListener('pointerleave', () => {
      this.pointer = null;
      this.wake();
    });
    this.layout();
  }

  /** Fades to a new set of lines. */
  show(lines: Line[]): void {
    this.incoming = lines;
    this.wake();
  }

  /** Swaps the lines without a fade: new ones drift in as old ones leave. */
  replenish(lines: Line[]): void {
    if (this.incoming) this.incoming = lines;
    else this.deck = lines;
    this.nextCard = 0;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    } else {
      this.wake();
    }
  }

  recolor(): void {
    for (const lane of this.lanes) {
      for (const item of lane.items) item.sprite = this.render(item.line, lane.size).sprite;
    }
    this.wake();
  }

  /** Starts the animation loop if it is idle and allowed to run. */
  wake(): void {
    if (this.paused || this.frame) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  /** Rebuilds every row for the current screen, font size and density. */
  layout(): void {
    this.dpr = window.devicePixelRatio || 1;
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.margin = Math.min(this.width * 0.07, 120);
    this.hold = null;
    this.nextCard = 0;

    // Follow the short side, so landscape and portrait get the same text size.
    const screen = Math.min(2, Math.max(0.8, Math.min(this.width, this.height) / 1080));
    const base = settings.fontSize * screen;
    const pitch = mix(5.4, 1.8, settings.lineDensity / 100);
    const horizon = this.height / 2;

    this.lanes = [];
    for (const side of [-1, 1]) {
      let distance = base * pitch * 0.42;
      for (;;) {
        const depth = Math.min(1, distance / horizon);
        const size = base * mix(0.68, 1.3, depth);
        // Leave out a row that the screen edge would cut.
        if (distance + size > horizon) break;
        const reach = (size * pitch) / 2;
        this.lanes.push({
          y: horizon + side * distance,
          reach,
          size,
          depth,
          drift: 1,
          items: [],
          random: seededRandom(this.lanes.length),
        });
        distance += reach * 2;
      }
    }
    for (const lane of this.lanes) this.fill(lane);
    // Resizing clears the canvas. Repaint now, also while paused.
    this.draw();
    this.wake();
  }

  /** Next line that is not already on screen. Short lists run out, and then repeat in random order. */
  private deal(lane: Lane): Line | null {
    const visible = new Set(this.lanes.flatMap((lane) => lane.items.map((item) => item.line.text)));
    for (let tries = 0; tries < this.deck.length; tries++) {
      const line = this.deck[this.nextCard++ % this.deck.length]!;
      if (!visible.has(line.text)) return line;
    }
    const previous = lane.items.at(-1)?.line.text;
    const others = this.deck.filter((line) => line.text !== previous);
    const pool = others.length ? others : this.deck;
    return pool[Math.floor(lane.random() * pool.length)] ?? null;
  }

  /** Adds lines until the row reaches past the right edge. */
  private fill(lane: Lane): void {
    if (!this.deck.length) return;
    const gap = () => lane.size * mix(8, 30, lane.random());
    for (;;) {
      const tail = lane.items.at(-1);
      const x = tail ? tail.x + tail.width + gap() : mix(-0.15, 0.6, lane.random()) * this.width;
      if (tail && tail.x + tail.width > this.width) return;
      const line = this.deal(lane);
      if (!line) return;
      lane.items.push({ line, x, glow: 0, ...this.render(line, lane.size) });
    }
  }

  /**
   * Draws a line once into its own bitmap. Moving a bitmap by fractions of a
   * pixel is smooth, while canvas text snaps to whole pixels and jitters.
   */
  private render({ text, note }: Line, size: number): Pick<Item, 'sprite' | 'width'> {
    const sprite = document.createElement('canvas');
    const ctx = sprite.getContext('2d')!;
    const font = `350 ${size * this.dpr}px ${FONT}`;
    ctx.font = font;

    const noteWidth = note ? ctx.measureText(`  ${note}`).width : 0;
    const room = (this.width - this.margin * 2) * this.dpr - noteWidth;
    let shown = text;
    let textWidth = ctx.measureText(shown).width;
    if (textWidth > room) {
      const letters = Array.from(text);
      const keep = Math.max(8, Math.floor((letters.length * room) / textWidth) - 1);
      shown = `${letters.slice(0, keep).join('').trimEnd()}…`;
      textWidth = ctx.measureText(shown).width;
    }

    sprite.width = Math.ceil(textWidth + noteWidth) + 2;
    sprite.height = Math.ceil(size * this.dpr * 1.6);
    ctx.font = font;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = THEMES[settings.colorTheme]!;
    ctx.fillText(shown, 1, sprite.height / 2);
    if (note) {
      ctx.globalAlpha = 0.5;
      ctx.fillText(`  ${note}`, 1 + textWidth, sprite.height / 2);
    }
    return { sprite, width: sprite.width / this.dpr };
  }

  private readonly tick = (now: number): void => {
    this.frame = requestAnimationFrame(this.tick);
    const elapsed = now - this.last;
    if (elapsed < FRAME_MS - 2) return;
    this.last = now;
    const moving = this.update(Math.min(elapsed / 1000, 0.1), now);
    this.draw();
    if (!moving) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
  };

  /** Advances the scene. Returns false once nothing is left to animate. */
  private update(dt: number, now: number): boolean {
    if (this.incoming) {
      this.fade = this.deck.length ? Math.max(0, this.fade - dt / 0.8) : 0;
      if (this.fade === 0) {
        this.deck = this.incoming;
        this.incoming = null;
        this.hold = null;
        this.nextCard = 0;
        for (const lane of this.lanes) {
          lane.items = [];
          this.fill(lane);
        }
      }
    } else {
      this.fade = Math.min(1, this.fade + dt / 2);
    }

    this.updateHold(now);
    this.focus += ((this.hold ? 1 : 0) - this.focus) * approach(dt, 0.35);

    const speed = 60 * (settings.scrollSpeed / 100) ** 1.5;
    let glowing = false;
    for (const lane of this.lanes) {
      const held = this.hold?.lane === lane ? this.hold.item : null;
      lane.drift += ((held ? 0 : 1) - lane.drift) * approach(dt, held ? 0.25 : 0.9);
      let shift = -speed * mix(0.4, 1, lane.depth) * lane.drift * dt;
      if (held) {
        // Bring a line that is partly off screen fully into view.
        const goal = Math.max(this.margin, Math.min(held.x, this.width - this.margin - held.width));
        shift += (goal - held.x) * approach(dt, 0.5);
      }
      for (const item of lane.items) {
        item.x += shift;
        item.glow += ((item === held ? 1 : 0) - item.glow) * approach(dt, 0.25);
        glowing ||= item.glow > 0.004;
      }
      while (lane.items[0] && lane.items[0].x + lane.items[0].width < 0) lane.items.shift();
      this.fill(lane);
    }
    return speed > 0 || glowing || this.focus > 0.004 || this.fade < 1 || this.incoming !== null;
  }

  /** Decides which line, if any, the cursor is holding. */
  private updateHold(now: number): void {
    const pointer = this.pointer;
    if (!pointer || now - pointer.at > POINTER_IDLE_MS || this.incoming) {
      this.hold = null;
      return;
    }
    if (this.hold) {
      const { lane, item, from } = this.hold;
      const inside =
        Math.abs(pointer.y - lane.y) <= lane.reach &&
        pointer.x >= Math.min(from, item.x) - lane.size &&
        pointer.x <= Math.max(from, item.x) + item.width + lane.size;
      if (inside) return;
      this.hold = null;
    }
    const lane = this.lanes.find(({ y, reach }) => Math.abs(pointer.y - y) <= reach);
    const item = lane?.items.find(({ x, width }) => pointer.x >= x && pointer.x <= x + width);
    if (lane && item) this.hold = { lane, item, from: item.x };
  }

  private draw(): void {
    const { ctx, dpr } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = `rgb(${BACKGROUND})`;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    const opacity = settings.opacity / 100;
    for (const lane of this.lanes) {
      const resting = opacity * mix(0.38, 1, lane.depth) * mix(1, 0.5, this.focus);
      for (const { sprite, x, width, glow } of lane.items) {
        if (x > this.width || x + width < 0) continue;
        ctx.globalAlpha = mix(resting, 1, glow) * this.fade;
        ctx.drawImage(sprite, x * dpr, Math.round(lane.y * dpr - sprite.height / 2));
      }
    }

    // Lines emerge from and dissolve into the background at both sides.
    ctx.globalAlpha = 1;
    const edge = this.margin * dpr;
    for (const [outer, inner] of [
      [0, edge],
      [this.canvas.width, this.canvas.width - edge],
    ] as const) {
      const gradient = ctx.createLinearGradient(outer, 0, inner, 0);
      gradient.addColorStop(0, `rgba(${BACKGROUND}, 1)`);
      gradient.addColorStop(1, `rgba(${BACKGROUND}, 0)`);
      ctx.fillStyle = gradient;
      ctx.fillRect(Math.min(outer, inner), 0, edge, this.canvas.height);
    }
  }
}
