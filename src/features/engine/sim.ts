import type { Group, Rune, TypeGrid } from './board';
import { COLS, ROWS, RUNES, findGroups, hasMoves, key, newBoard, rc, swapCells } from './board';
import {
  attackOnHero,
  basicAttack,
  soak,
  phaseDef,
  phaseOrder,
  phasesReached,
  specialTargets,
  chargeAfterTurn,
  chargePerRune,
  clashForge,
  waveSlot,
  type EnemyDef,
  runeHit,
  shardCells,
} from './clash';
import { blastCells } from './fate';
import { createRng, pick, type Rng } from './rng';
import type { Rules } from './rules';

/*
  A fast, headless Clash fight for balancing (2026-12-16, Hadar: "I want the balance to be 50% victory for normal
  player"; the plan they approved: a "normal player" bot, thousands of fights, one strength multiplier searched to a
  50% win rate). It follows the controller's rules without the animation: the board dropping upward, cascades at +10%
  each, cross runes and shards, open sky, factions, each hero's own health, the waves, enemy countdowns, charge
  bars and specials, and the four powers. Small things the screen adds (lock-on aiming) are left out.
*/

type HeroId = 'kael' | 'garran' | 'mara' | 'elin';
const PARTY: { id: HeroId; rune: Rune }[] = [
  { id: 'kael', rune: 'blade' },
  { id: 'garran', rune: 'ward' },
  { id: 'mara', rune: 'ember' },
  { id: 'elin', rune: 'vial' },
];
type Cell = { t: Rune | 'skull'; ch?: 'plus' | 'shard' } | null;

/** How a simulated player plays. */
export interface PlayerModel {
  /** Chance of taking the best-looking swap (by its first match's damage); otherwise any legal swap. */
  skill: number;
  /** Chance each turn of using a full hero's power (a normal player doesn't always notice at once). */
  powerUse: number;
  /** Take the first legal swap scanning from the bottom row (the browser test bot, for checking the sim). */
  firstFound?: boolean;
}
/** A "normal" player: often sees a good match, misses the best one some of the time, uses powers a turn or two late. */
export const NORMAL_PLAYER: PlayerModel = { skill: 0.55, powerUse: 0.6 };

export interface SimResult {
  won: boolean;
  moves: number;
  heroesLeft: number;
  partyHpFrac: number;
}

export function simulateClash(N: Rules, seed: number, P: PlayerModel = NORMAL_PLAYER): SimResult {
  const C = N.clash!;
  const rng: Rng = createRng(seed);
  const rand = (n: number) => pick(rng, n);
  // board
  const g: Cell[][] = newBoard(rng).map((row) => row.map((t) => ({ t: t as Rune })));
  const types = (): TypeGrid => g.map((row) => row.map((x) => (x ? x.t : null)));
  // party
  const each = Math.floor(N.heroHp / PARTY.length);
  const hhMax = PARTY.map((_, i) => each + (i < N.heroHp - each * PARTY.length ? 1 : 0));
  const hh = [...hhMax];
  const charge = PARTY.map(() => Math.min(100, N.startCharge ?? 0));
  let armor = 0;
  const up = (i: number) => hh[i] > 0;
  const fielded = (t: Rune) => PARTY.some((h, i) => h.rune === t && up(i));
  // the wave's enemies, left to right
  const fresh = (e: EnemyDef) => ({
    def: e,
    base: e,
    phases: phaseOrder(e.phases),
    phase: 0,
    hp: e.hp,
    max: e.hp,
    armor: [...(e.armor ?? [])],
    cd: e.every + (N.foeDelay ?? 0),
    mana: 0,
    hits: 0,
    burn: 0,
    alive: true,
    last: -1,
  });
  type SimFoe = ReturnType<typeof fresh>;
  let wave = 0;
  let foes: SimFoe[] = C.waves[0].enemies.map(fresh);
  const lastWave = C.waves.length - 1;
  const enemyAt = (c: number): SimFoe | undefined => foes[waveSlot(c, foes.length)];
  const allDead = () => foes.every((f) => !f.alive) && wave === lastWave;
  const hurtFoe = (f: SimFoe, d: number) => {
    if (!f.alive) return;
    const r = soak(f.armor, f.hp, Math.max(1, Math.round(d)));
    f.armor = r.armor;
    f.hp = r.hp;
    // her phases: she changes as her health drops past each mark
    const reached = phasesReached(f.phases, f.phase, f.hp, f.max);
    for (; f.phase < reached; f.phase++) f.def = phaseDef(f.base, f.phases[f.phase], f.def);
    if (f.hp === 0) {
      f.alive = false;
      f.burn = 0;
      f.mana = 0;
    }
    // the wave is down: the next one steps in
    if (wave < lastWave && foes.every((x) => !x.alive)) foes = C.waves[++wave].enemies.map(fresh);
  };
  const addCharge = (t: Rune, n: number, mult = 1) => {
    const per = chargePerRune(t, C) * n * mult;
    PARTY.forEach((h, i) => {
      if (up(i) && (t === 'ruby' || h.rune === t)) charge[i] = Math.min(100, charge[i] + per);
    });
  };
  const heal = (n: number) =>
    PARTY.forEach((_, i) => {
      if (up(i)) hh[i] = Math.min(hhMax[i], hh[i] + Math.round((n * hhMax[i]) / N.heroHp));
    });
  const hurtHero = (i: number, d: number) => {
    const a = Math.min(armor, d);
    armor -= a;
    hh[i] = Math.max(0, hh[i] - (d - a));
    if (hh[i] === 0) charge[i] = 0;
  };
  const partyDown = () => hh.every((x) => x <= 0);

  /** Every rune in `cells` flies up its column (skulls just break); returns nothing, applies hits and charge. */
  function strikeCells(cells: number[], m: number) {
    const dmg = new Map<SimFoe, number>();
    for (const k of cells) {
      const [r, c] = rc(k),
        cell = g[r][c];
      if (!cell || cell.t === 'skull') continue;
      const t = cell.t,
        f = enemyAt(c);
      if (!f?.alive) addCharge(t, 1, C.openSkyCharge);
      else {
        dmg.set(f, (dmg.get(f) ?? 0) + runeHit(t, 1, m, f.def.element, C, fielded(t)).dmg);
        f.hits++;
        addCharge(t, 1);
      }
    }
    dmg.forEach((d, f) => d && hurtFoe(f, d));
  }
  /** Runes slide up to fill the gaps; new ones come in from below. */
  function collapse() {
    for (let c = 0; c < COLS; c++) {
      const col = [] as Cell[];
      for (let r = 0; r < ROWS; r++) if (g[r][c]) col.push(g[r][c]);
      while (col.length < ROWS) col.push({ t: RUNES[rand(RUNES.length)] });
      for (let r = 0; r < ROWS; r++) g[r][c] = col[r];
    }
  }
  /** Clears matches and cascades; `origins` are the swapped cells (where a forged rune stays). */
  function resolve(origins: number[] | null, mult = 1) {
    let combo = 0;
    for (;;) {
      const groups = findGroups(types());
      if (!groups.length || allDead()) break;
      combo++;
      const m = (1 + N.comboStep * (combo - 1)) * mult;
      const hit = new Set<number>();
      const spawns: { at: number; t: Rune; ch: 'plus' | 'shard' }[] = [];
      for (const gr of groups) {
        gr.cells.forEach((k) => hit.add(k));
        const ch = clashForge(gr);
        if (ch)
          spawns.push({
            at: origins?.find((k) => gr.cells.includes(k)) ?? gr.longest[Math.floor(gr.longest.length / 2)],
            t: gr.t,
            ch,
          });
      }
      // charged runes in the clear go off (and chain)
      const queue = [...hit];
      while (queue.length) {
        const k = queue.pop()!;
        const [r, c] = rc(k),
          cell = g[r][c];
        if (!cell?.ch) continue;
        const more = cell.ch === 'shard' ? shardCells(types(), cell.t as Rune, k) : blastCells(cell.ch, r, c);
        cell.ch = undefined;
        for (const x of more)
          if (!hit.has(x)) {
            hit.add(x);
            queue.push(x);
          }
      }
      for (const sp of spawns) hit.delete(sp.at);
      strikeCells([...hit], m);
      for (const k of hit) {
        const [r, c] = rc(k);
        g[r][c] = null;
      }
      for (const sp of spawns) {
        const [r, c] = rc(sp.at);
        g[r][c] = { t: sp.t, ch: sp.ch };
      }
      collapse();
      origins = null;
    }
    if (!hasMoves(types())) {
      const fresh = newBoard(rng);
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) g[r][c] = { t: fresh[r][c] as Rune };
    }
  }
  function curse(n: number) {
    const runes: number[] = [];
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) if (g[r][c] && g[r][c]!.t !== 'skull') runes.push(key(r, c));
    for (let i = 0; i < n && runes.length; i++) {
      const [r, c] = rc(runes.splice(rand(runes.length), 1)[0]);
      g[r][c] = { t: 'skull' };
    }
  }
  function pickHero(f: (typeof foes)[number]) {
    const live = PARTY.map((_, i) => i).filter(up);
    const fresh = live.filter((i) => i !== f.last);
    const pool = fresh.length ? fresh : live;
    const i = pool[rand(pool.length)];
    f.last = i;
    return i;
  }
  function enemyTurn() {
    for (const f of foes)
      if (f.alive && f.burn > 0) {
        const d = N.burnPerStack * f.burn;
        f.burn--;
        hurtFoe(f, d);
        if (allDead()) return;
      }
    for (const f of foes) {
      f.mana = f.alive ? chargeAfterTurn(f.mana, f.hits, C) : 0;
      f.hits = 0;
    }
    for (const f of foes) {
      if (!f.alive || partyDown()) continue;
      const D = f.def;
      if (f.mana >= 100) {
        f.mana = 0;
        const sp = D.special;
        if (sp.dmg)
          for (const i of specialTargets(sp.pattern, PARTY.map((_, j) => j).filter(up), rand))
            if (up(i)) hurtHero(i, attackOnHero(sp.dmg, D.element, PARTY[i].rune, C).dmg);
        if (sp.curse) curse(sp.curse);
        if (sp.allyCharge) for (const o of foes) if (o !== f && o.alive) o.mana = Math.min(100, o.mana + sp.allyCharge);
      } else if (--f.cd <= 0) {
        const i = pickHero(f);
        hurtHero(i, attackOnHero(basicAttack(D, f.hp, f.max), D.element, PARTY[i].rune, C).dmg);
        f.cd = D.every;
      }
    }
  }
  // the powers (free, no enemy turn)
  function power(i: number) {
    charge[i] = 0;
    const id = PARTY[i].id;
    if (id === 'kael') {
      const cells: number[] = [];
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (g[r][c]?.t === 'blade') cells.push(key(r, c));
      strikeCells(cells, N.focusMult);
      for (const k of cells) {
        const [r, c] = rc(k);
        g[r][c] = null;
      }
      collapse();
      resolve(null);
    } else if (id === 'garran') {
      armor = Math.min(N.armorCap, armor + N.wallArmor);
      foes.forEach((f) => f.cd++);
    } else if (id === 'mara') {
      for (let v = 0; v < N.volley; v++) {
        const live = foes.filter((x) => x.alive);
        if (!live.length) break;
        const f = live[rand(live.length)];
        hurtFoe(f, v === N.volley - 1 ? N.volleyDmg * 2 : N.volleyDmg);
        if (f.alive) f.burn++;
      }
    } else {
      heal(N.herbs);
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (g[r][c]?.t === 'skull') g[r][c] = { t: 'vial' };
      resolve(null);
    }
  }
  /** The damage a swap's first clear would do (what a player can see). */
  function looks(gr: Group[]) {
    let d = 0;
    for (const x of gr)
      for (const k of x.cells) {
        const c = rc(k)[1],
          f = enemyAt(c);
        d += f?.alive ? runeHit(x.t, 1, 1, f.def.element, C, fielded(x.t)).dmg : 2;
      }
    return d + gr.reduce((n, x) => n + (x.cells.length >= 4 ? 15 : 0), 0);
  }

  let moves = 0;
  while (!allDead() && !partyDown() && moves < 200) {
    // powers first, if noticed
    for (let i = 0; i < PARTY.length; i++)
      if (up(i) && charge[i] >= 100 && rng() < P.powerUse) {
        // a sensible player saves the heal until someone is hurt
        if (PARTY[i].id === 'elin' && hh.every((x, j) => x === 0 || x > hhMax[j] * 0.7)) continue;
        power(i);
        if (allDead()) break;
      }
    if (allDead()) break;
    const options: { a: number; b: number; score: number }[] = [];
    const t = types();
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++)
        for (const [dr, dc] of [
          [0, 1],
          [1, 0],
        ]) {
          const r2 = r + dr,
            c2 = c + dc;
          if (r2 >= ROWS || c2 >= COLS) continue;
          const a = key(r, c),
            b = key(r2, c2);
          swapCells(t, a, b);
          const gr = findGroups(t);
          swapCells(t, a, b);
          if (gr.length) options.push({ a, b, score: looks(gr) });
        }
    if (!options.length) break;
    const first = options.reduce((x, y) => (rc(y.a)[0] > rc(x.a)[0] ? y : x));
    options.sort((x, y) => y.score - x.score);
    const o = P.firstFound ? first : rng() < P.skill ? options[0] : options[rand(options.length)];
    const [r1, c1] = rc(o.a),
      [r2, c2] = rc(o.b);
    [g[r1][c1], g[r2][c2]] = [g[r2][c2], g[r1][c1]];
    moves++;
    resolve([o.a, o.b]);
    if (allDead()) break;
    enemyTurn();
  }
  return {
    won: allDead(),
    moves,
    heroesLeft: hh.filter((x) => x > 0).length,
    partyHpFrac: hh.reduce((n, x) => n + x, 0) / N.heroHp,
  };
}

/** A Clash rule set with every enemy's health and damage scaled by `k`. */
export function scaleEnemies(N: Rules, k: number): Rules {
  const C = N.clash!;
  const s = (n: number | undefined) => (n == null ? n : Math.max(1, Math.round(n * k)));
  return {
    ...N,
    clash: {
      ...C,
      waves: C.waves.map((w) => ({
        ...w,
        enemies: w.enemies.map((e) => ({
          ...e,
          hp: s(e.hp)!,
          armor: e.armor?.map((a) => s(a)!),
          atk: s(e.atk)!,
          rageAtk: s(e.rageAtk),
          special: { ...e.special, dmg: s(e.special.dmg) },
        })),
      })),
    },
  };
}

/**
 * The share of `fights` simulated fights a normal player wins (2026-12-18, for the editor's win rate on a Battle
 * node's own waves). Seeded, so the same rules always give the same answer.
 */
export function winRate(N: Rules, fights = 300, seed0 = 1, P: PlayerModel = NORMAL_PLAYER): number {
  let w = 0;
  for (let i = 0; i < fights; i++) if (simulateClash(N, seed0 + i, P).won) w++;
  return w / fights;
}
