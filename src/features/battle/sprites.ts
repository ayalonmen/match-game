/**
 * Sprite sheets drawn on a canvas from frames decoded ahead of time (2026-12-26, Ayalon: "make sure the sprites are
 * already pre-loaded, so there will not be any jumps"). A sheet used to be a CSS background stepped by a CSS animation:
 * the browser unpacked the whole picture the moment it first showed (a boss's idle can be 2240 x 6240, half a second
 * of work on a phone, with her box empty meanwhile), and the stepping restyled the page on every frame. Here a sheet
 * is unpacked once, off the page, and cut into its frames; a player then copies one small frame onto its canvas each
 * time the frame changes, which costs next to nothing and never waits.
 */
export interface SheetSpec {
  src: string;
  cols?: number;
  rows?: number;
  /** Frames a second (default 12). */
  fps?: number;
}

/** A sheet's frames, ready to draw. */
interface Frames {
  /** One frame's size in the picture's own pixels. */
  w: number;
  h: number;
  n: number;
  draw(ctx: CanvasRenderingContext2D, i: number): void;
  close(): void;
}

interface Player {
  ctx: CanvasRenderingContext2D;
  mirror: CanvasRenderingContext2D | null;
  key: string;
  fps: number;
  loop: boolean;
  /** When its first frame was drawn (ms), -1 until its sheet is ready. */
  t0: number;
  last: number;
}

export interface Sheets {
  /** Loads and cuts a sheet (once: later calls share it). Resolves false if the picture can't be had. */
  load(s: SheetSpec): Promise<boolean>;
  /** Whether a sheet is cut and ready to draw this instant. */
  ready(s: SheetSpec): boolean;
  /**
   * The sheets to have ready from now on: missing ones start loading (in this order), and any other sheet that no
   * canvas is playing is let go, so a long fight never holds more than it shows next.
   */
  keep(list: readonly SheetSpec[]): void;
  /**
   * Plays a sheet on a canvas from its first frame: round and round, or `once` (its last frame stays). A sheet still
   * loading starts when it is ready. `mirror` gets a copy of every frame (her red hit flash).
   */
  play(cv: HTMLCanvasElement, s: SheetSpec, opts?: { once?: boolean; mirror?: HTMLCanvasElement | null }): void;
  /** The pictures held cut right now (for tests and the debug handle). */
  held(): string[];
  /** Sheets still being cut wait until `busy` is over: cutting takes the main thread in turns an animation needs. */
  after(busy: Promise<unknown>): void;
  dispose(): void;
}

const key = (s: SheetSpec) => `${s.cols ?? 1}x${s.rows ?? 1}|${s.src}`;

/** How many frames are cut before the page gets a turn: cutting a 100-frame sheet in one go would hold a frame. */
const CUT_BATCH = 2;

/** A picture as an element, loaded and (where the browser can) decoded. */
async function picture(src: string): Promise<HTMLImageElement | null> {
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  try {
    await img.decode();
  } catch {
    // some browsers refuse to decode a very large picture this way though they can show it: wait for it to load
    if (!img.complete)
      await new Promise<void>((r) => {
        img.onload = img.onerror = () => r();
      });
  }
  return img.naturalWidth ? img : null;
}

async function decode(s: SheetSpec, gate: { until: Promise<unknown> }): Promise<Frames | null> {
  // From the file's bytes the browser unpacks the picture off the page's thread; from an <img> some do it on the
  // page's thread, which would hold the fight for as long as a big sheet takes.
  let whole: ImageBitmap | null = null;
  if (typeof createImageBitmap === 'function' && typeof fetch === 'function')
    try {
      const res = await fetch(s.src);
      if (res.ok) whole = await createImageBitmap(await res.blob());
    } catch {
      // another site's file without leave to read it: the <img> below can still show it
    }
  const img = whole ? null : await picture(s.src);
  const from = whole ?? img;
  if (!from) return null;
  const W = whole ? whole.width : img!.naturalWidth,
    H = whole ? whole.height : img!.naturalHeight;
  const cols = Math.max(1, s.cols ?? 1),
    rows = Math.max(1, s.rows ?? 1),
    n = cols * rows,
    w = Math.max(1, Math.round(W / cols)),
    h = Math.max(1, Math.round(H / rows));
  const cell = (i: number): [number, number, number, number] => {
    const c = i % cols,
      r = Math.floor(i / cols),
      x = Math.round((c * W) / cols),
      y = Math.round((r * H) / rows);
    return [x, y, Math.round(((c + 1) * W) / cols) - x, Math.round(((r + 1) * H) / rows) - y];
  };
  if (whole && n > 1) {
    // each frame its own small bitmap: drawing one is a plain copy, and no phone has to hold a 6000px texture
    const cells: ImageBitmap[] = [];
    try {
      for (let i = 0; i < n; i += CUT_BATCH) {
        const batch = [];
        for (let j = i; j < Math.min(n, i + CUT_BATCH); j++) batch.push(createImageBitmap(whole, ...cell(j)));
        cells.push(...(await Promise.all(batch)));
        await new Promise<void>((r) => setTimeout(r, 0));
        await gate.until;
      }
      whole.close();
      return {
        w,
        h,
        n,
        draw: (ctx, i) => ctx.drawImage(cells[i], 0, 0, w, h),
        close: () => cells.forEach((c) => c.close()),
      };
    } catch {
      // cutting failed (memory, most likely): the whole picture is drawn from instead
      cells.forEach((c) => c.close());
    }
  }
  return {
    w,
    h,
    n,
    draw: (ctx, i) => {
      const [x, y, cw, ch] = cell(i);
      ctx.drawImage(from, x, y, cw, ch, 0, 0, w, h);
    },
    close: () => {
      whole?.close();
      if (img) img.src = '';
    },
  };
}

/** `still`: the player asked for less motion, so every sheet shows its first frame only. */
export function createSheets(still: boolean): Sheets {
  const have = new Map<string, Frames>();
  const loading = new Map<string, Promise<boolean>>();
  const players = new Map<HTMLCanvasElement, Player>();
  let want = new Set<string>();
  // one sheet at a time: while a big one is cut it takes its size twice over
  let line: Promise<unknown> = Promise.resolve();
  let gone = false;
  /** Cutting waits for this between batches (see `after`). */
  const gate = { until: Promise.resolve() as Promise<unknown> };
  let raf = 0;

  function load(s: SheetSpec): Promise<boolean> {
    const k = key(s);
    want.add(k);
    if (have.has(k)) return Promise.resolve(true);
    let p = loading.get(k);
    if (!p) {
      p = (line = line.then(() => (gone || !want.has(k) ? null : decode(s, gate)))).then((f) => {
        loading.delete(k);
        const fr = f as Frames | null;
        if (!fr) return false;
        if (gone || !want.has(k)) {
          fr.close();
          return false;
        }
        have.set(k, fr);
        return true;
      });
      loading.set(k, p);
    }
    return p;
  }

  /** Draws a player's frame for `now` if it changed. False once it has nothing more to draw. */
  function step(_cv: HTMLCanvasElement, p: Player, now: number): boolean {
    const f = have.get(p.key);
    if (!f) return true;
    if (p.t0 < 0) p.t0 = now;
    // (a frame's own time can lie a little before the time its player was started at)
    let i = still ? 0 : Math.floor((Math.max(0, now - p.t0) / 1000) * p.fps);
    i = p.loop ? i % f.n : Math.min(i, f.n - 1);
    if (i !== p.last) {
      p.last = i;
      for (const ctx of [p.ctx, p.mirror]) {
        if (!ctx) continue;
        const c = ctx.canvas;
        // sizing a canvas also clears it
        if (c.width !== f.w || c.height !== f.h) {
          c.width = f.w;
          c.height = f.h;
        } else ctx.clearRect(0, 0, f.w, f.h);
        f.draw(ctx, i);
      }
    }
    // done: its last frame stays on the canvas
    return !(still || f.n === 1 || (!p.loop && i === f.n - 1));
  }
  function tick(now: number) {
    raf = 0;
    for (const [cv, p] of players) if (!cv.isConnected || !step(cv, p, now)) players.delete(cv);
    if (players.size && !gone) raf = requestAnimationFrame(tick);
  }

  return {
    load,
    ready: (s) => have.has(key(s)),
    keep(list) {
      const playing = new Set([...players.values()].map((p) => p.key));
      want = new Set([...list.map(key), ...playing]);
      for (const [k, f] of have) {
        if (want.has(k)) continue;
        f.close();
        have.delete(k);
      }
      for (const s of list) void load(s);
    },
    play(cv, s, opts = {}) {
      const ctx = cv.getContext('2d');
      if (!ctx) return;
      void load(s);
      const p: Player = {
        ctx,
        mirror: opts.mirror?.getContext('2d') ?? null,
        key: key(s),
        fps: s.fps ?? 12,
        loop: !opts.once,
        t0: -1,
        last: -1,
      };
      // its first frame at once when the sheet is ready, so what it replaces can go in the same frame
      if (!step(cv, p, performance.now())) return void players.delete(cv);
      players.set(cv, p);
      if (!raf) raf = requestAnimationFrame(tick);
    },
    after(busy) {
      gate.until = busy.then(
        () => {},
        () => {},
      );
    },
    held: () => [...have.keys()].map((k) => k.slice(k.indexOf('|') + 1)),
    dispose() {
      gone = true;
      if (raf) cancelAnimationFrame(raf);
      players.clear();
      for (const f of have.values()) f.close();
      have.clear();
    },
  };
}
