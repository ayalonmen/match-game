import type { Group, Rune, TypeGrid } from './board';
import { COLS, ROWS, key } from './board';
import { DIFFICULTY, rulesFor, type Difficulty, type Rules } from './rules';

/*
  Clash (2026-12-16, Hadar: "make a plan to create a version of ember ruins with the Empires & Puzzles rules ...
  make 3 enemies instead of one"; plan approved the same day). A second fight mode beside the approved Vexa fight:
  three enemies stand over the board, every rune attacks the enemy above its column, and the runes carry elements.
  - The runes carry factions (see FACTION below; the first plan had a five-rune cycle).
  - Board rules as in that game (2026-12-16, Hadar: "I want to make the rules and animations identical to Empires &
    Puzzles in the gameplay board mechanics"):
  - Every rune only attacks (no healing or armor from wards and vials). Each matched rune flies up its own column
    and hits the first enemy there: its hero's attack, x2 on the element it beats, x0.5 on the one that beats it,
    1 when no hero of that rune fights. Each cascade adds +10%.
  - A rune in a fallen enemy's column hits nothing (open sky) and charges its hero x2.
  - A straight 4 leaves a cross rune (clears itself and its four neighbours), a 5 (or an L / T of five) a shard
    (clears every rune of its kind); both go off when matched.
  - Each enemy attacks on its own countdown; its charge bar fills from the runes that hit it plus a trickle, and
    full, it fires its special on the next enemy turn.
  Everything here is pure; the controller decides with the seeded RNG before anything animates.
*/

/**
 * Factions (2026-12-16, Hadar: "add factions to the heros and enemies based on the colors ... create rules"), as in
 * Empires & Puzzles: Fire beats Nature, Nature beats Frost, Frost beats Fire; Light and Blood each beat the other.
 */
export type Faction = 'fire' | 'nature' | 'frost' | 'light' | 'blood';
export const FACTION: Record<Rune, Faction> = {
  ember: 'fire',
  vial: 'nature',
  ward: 'frost',
  blade: 'light',
  ruby: 'blood',
};
export const FACTION_NAME: Record<Faction, string> = {
  fire: 'Fire',
  nature: 'Nature',
  frost: 'Frost',
  light: 'Light',
  blood: 'Blood',
};
/** Each rune and the one it hits hard. */
const STRONG_VS: Record<Rune, Rune> = { ember: 'vial', vial: 'ward', ward: 'ember', blade: 'ruby', ruby: 'blade' };
/** The order the intro draws them in: the triangle, then the pair. */
export const ELEMENT_CYCLE: readonly Rune[] = ['ember', 'vial', 'ward', 'blade', 'ruby'];

/** The rune that `rune` hits hard. */
export const beats = (rune: Rune): Rune => STRONG_VS[rune];
/** The rune that hits `rune` hard. */
export const beatenBy = (rune: Rune): Rune => (Object.keys(STRONG_VS) as Rune[]).find((r) => STRONG_VS[r] === rune)!;

export type Affinity = 'strong' | 'weak' | 'even';

/** How a rune fares against an enemy of the given element. */
export function affinity(rune: Rune, element: Rune): Affinity {
  if (STRONG_VS[rune] === element) return 'strong';
  // Light and Blood hit each other hard: neither is weak
  if (STRONG_VS[element] === rune) return 'weak';
  return 'even';
}

/** An enemy's attack on a hero: x2 on the faction it beats, x0.5 on the one that beats it (rounded). */
export function attackOnHero(
  dmg: number,
  element: Rune,
  heroRune: Rune,
  C: Pick<ClashRules, 'strongMult' | 'weakMult'>,
) {
  const a = affinity(element, heroRune);
  return {
    dmg: Math.max(1, Math.round(dmg * (a === 'strong' ? C.strongMult : a === 'weak' ? C.weakMult : 1))),
    affinity: a,
  };
}

/** An enemy's special: fired when its charge bar is full, in place of its basic attack. */
export interface SpecialDef {
  name: string;
  /** What it does, for the enemy card and the banner. */
  text: string;
  /** Damage to the party. */
  dmg?: number;
  /** Runes it curses into skulls. */
  curse?: number;
  /** Charge it gives every other living enemy, in percent. */
  allyCharge?: number;
  /**
   * Who `dmg` lands on, each hit for the full `dmg` (2026-12-16, Hadar: "enemy left hit twice one hero, enemy right hit
   * two heros, boss hit all"): 'double' one hero twice, 'pair' two different heroes, 'all' every living hero
   * (the default).
   */
  pattern?: 'double' | 'pair' | 'all';
}

/** The heroes a special hits, in order (indexes into `live`, picked with `pick`), for the controller and the sim. */
export function specialTargets<T>(pattern: SpecialDef['pattern'], live: T[], pick: (n: number) => number): T[] {
  if (!live.length) return [];
  if (pattern === 'double') {
    const h = live[pick(live.length)];
    return [h, h];
  }
  if (pattern === 'pair') {
    const pool = [...live];
    const a = pool.splice(pick(pool.length), 1)[0];
    return pool.length ? [a, pool[pick(pool.length)]] : [a];
  }
  return [...live];
}

export interface EnemyDef {
  name: string;
  /** The line under the name on the intro card. */
  title?: string;
  element: Rune;
  hp: number;
  /** The basic attack, every `every` turns. */
  atk: number;
  every: number;
  /** Under half health the basic attack becomes this (enraged). Unset: no enrage. */
  rageAtk?: number;
  special: SpecialDef;
  /** A full-figure cutout (transparent), and the same figure hurt. */
  figure?: string;
  figureHurt?: string;
  /** A painting, shown in an arched frame when there is no cutout. */
  portrait?: string;
  /**
   * Armor over her health (2026-12-16, Hadar: "add this armor for the boss, devide part of her hp for it, as you hit it
   * it shatters and then you hit her"): hits take it down first, then her health. Unset: none.
   * Each piece has its own health, in the order they break (2026-12-17, Hadar: "each item has its own hp so they fall
   * one by one"): a hit lands on the outermost piece left, and what breaks it is spent on it, not carried on.
   */
  armor?: number[];
  /** An animated cutout: a sheet of `cols` x `rows` frames (transparent), played left to right, top to bottom, in a
   * loop. `aspect` is one frame's width over its height. Wins over `figure`. */
  sprite?: EnemySprite;
  /**
   * Her phases (2026-12-17, Ayalon: "reaching 50% or reaching 30% ... a new idle and hit animation because the new
   * phase can be a different look"): as her health drops to each mark she changes, once, in order of `at` (highest
   * first). Unset: she stays as she is.
   */
  phases?: EnemyPhase[];
}

/** One of her phases: what changes once her health drops to `at` of her full. Anything left out stays as it was. */
export interface EnemyPhase {
  /** The mark, a share of her full health (0.5 is half). */
  at: number;
  name?: string;
  title?: string;
  /** Her new rune (faction). */
  element?: Rune;
  /** Her attacks and her special hit this many times harder than her first phase's (default 1). */
  power?: number;
  /** The banner's second line as she changes (default: her new name). */
  banner?: string;
  /** Her change: a sheet played once, in place of her idle, while the fight waits. */
  change?: SpriteMove;
  /** Her new figure (idle and moves). Unset: the one she had. Her armor pieces and stand stay. */
  sprite?: EnemySprite;
  /** A clip before her change: a slanted comic panel, or the whole screen (`full`). */
  cut?: PhaseCut;
}

/** A clip played before a phase change (as the Battle node's comic panel). */
export interface PhaseCut {
  src: string;
  /** The host's own name for this clip, handed back through `onClip` (e.g. to show its subtitles). */
  id?: string;
  /** Fill the screen, straight, in place of the slanted comic panel. */
  full?: boolean;
  caption?: string;
  sfx?: string;
  sfxAt?: number;
  /** Play the clip's own sound (default true). */
  sound?: boolean;
}

/** Her phases in the order they come: highest mark first, marks outside (0, 1) left out. */
export function phaseOrder(phases: readonly EnemyPhase[] | undefined): EnemyPhase[] {
  return (phases ?? []).filter((p) => p.at > 0 && p.at < 1).sort((a, b) => b.at - a.at);
}

/** How many of her phases (in `phaseOrder`) she has reached at `hp` of `max`: never fewer than `from`. */
export function phasesReached(phases: readonly EnemyPhase[], from: number, hp: number, max: number): number {
  let n = from;
  while (n < phases.length && hp > 0 && hp <= phases[n].at * max) n++;
  return n;
}

/**
 * Her definition in a phase: `prev` (who she was until now; her first self by default) with the phase's name, rune
 * and figure; what the phase leaves out stays as in `prev`. Power scales from `base` (her first self, after
 * difficulty), so phases don't stack.
 */
export function phaseDef(base: EnemyDef, p: EnemyPhase, prev: EnemyDef = base): EnemyDef {
  const k = p.power ?? 1;
  const up = (n: number | undefined) => (n == null ? n : Math.max(1, Math.round(n * k)));
  const sprite = p.sprite
    ? { ...p.sprite, base: p.sprite.base ?? prev.sprite?.base, armor: base.sprite?.armor }
    : prev.sprite;
  return {
    ...prev,
    name: p.name ?? prev.name,
    title: p.title ?? (p.name ? undefined : prev.title),
    element: p.element ?? prev.element,
    atk: up(base.atk)!,
    rageAtk: up(base.rageAtk),
    special: { ...prev.special, dmg: up(base.special.dmg) },
    sprite,
  };
}

export interface EnemySprite {
  src: string;
  /** Frames across and down (default 1 each: a still picture, such as a miniature on its stand). */
  cols?: number;
  rows?: number;
  /** One frame's width over its height (default: measured from the picture once it loads). */
  aspect?: number;
  /** Frames a second (default 12). */
  fps?: number;
  /** The width of her platform over the frame's width (default 1): she is sized so it spans her columns. */
  base?: number;
  /**
   * Her moves (2026-12-17, the Studio's Sprite maker): sheets that play once in place of the idle loop, on cue. `hit`
   * as a blow lands, `attack` as she strikes the party, `falls` when she goes down (its last frame holds while she
   * dissolves). Each is drawn the same size and stands on the same spot as the idle frame; a move left out keeps the
   * idle loop with its recoil, lunge or fade.
   */
  moves?: Partial<Record<EnemyMove, SpriteMove>>;
  /**
   * Her armor pieces, worn over the sprite, in the order they break (one for each of her `armor` healths): each a strip of `frames`
   * shatter frames (the first intact) and its box over the sprite frame, in percent [left, top, width, height].
   */
  armor?: {
    src: string;
    frames: number;
    box: [number, number, number, number];
    /** Its name. */
    name?: string; /** Where the intact piece sits in its box, in percent [x, y] (default the middle): the camera aims there. */
    at?: [number, number];
  }[];
}

/** The cues an enemy's moves play on. */
export type EnemyMove = 'hit' | 'attack' | 'falls';

/** One move: a sheet of `cols` x `rows` frames, played once. */
export interface SpriteMove {
  src: string;
  cols?: number;
  rows?: number;
  /** Frames a second (default 12). */
  fps?: number;
  /** One frame's width over its height (default: the idle frame's). */
  aspect?: number;
}

/**
 * One wave of enemies (2026-12-18, Ayalon's fight setup: up to four waves of one to three enemies each). They stand
 * over the board left to right, splitting its seven columns by how many there are (`waveSpans`); the next wave steps
 * in when all of them fall.
 */
export interface ClashWave {
  enemies: EnemyDef[];
  /** A boss wave: the banner calls her in by name, and the Battle node's comic panel ('boss') plays before it. */
  boss?: boolean;
}

/** At most this many waves, and enemies in one. */
export const MAX_WAVES = 4;
export const MAX_IN_WAVE = 3;

/**
 * The columns each enemy of a wave of `n` stands over, [first, last]: one over the middle five (the edges are open
 * sky), two over three each with the middle column open, three over two, three and two.
 */
export function waveSpans(n: number): [number, number][] {
  if (n <= 1) return [[1, 5]];
  if (n === 2)
    return [
      [0, 2],
      [4, 6],
    ];
  return [
    [0, 1],
    [2, 4],
    [5, 6],
  ];
}

/** Which enemy of a wave of `n` stands over column `c` (an index into the wave's enemies), or -1 for open sky. */
export function waveSlot(c: number, n: number): number {
  return waveSpans(n).findIndex(([a, b]) => c >= a && c <= b);
}

/** Hadar's line-up as waves: the two side enemies, then the centre one alone (the boss). */
export function wavesOfThree(enemies: readonly [EnemyDef, EnemyDef, EnemyDef]): ClashWave[] {
  return [{ enemies: [enemies[0], enemies[2]] }, { enemies: [enemies[1]], boss: true }];
}

/** Waves as a fight takes them: at most `MAX_WAVES`, each with one to `MAX_IN_WAVE` enemies, empty ones left out. */
export function cleanWaves(waves: readonly ClashWave[]): ClashWave[] {
  return waves
    .map((w) => ({ ...w, enemies: w.enemies.slice(0, MAX_IN_WAVE) }))
    .filter((w) => w.enemies.length)
    .slice(0, MAX_WAVES);
}

/**
 * Ranks (2026-12-18, Ayalon's fight setup): an enemy's strength in a wave, so the author picks Minion / Soldier /
 * Elite / Boss and not numbers. Soldier and Boss are Hadar's balanced Percher and Duelist; Minion and Elite sit either
 * side of the Soldier.
 */
export type Rank = 'minion' | 'soldier' | 'elite' | 'boss';
export const RANKS: readonly Rank[] = ['minion', 'soldier', 'elite', 'boss'];
export const RANK_NAME: Record<Rank, string> = { minion: 'Minion', soldier: 'Soldier', elite: 'Elite', boss: 'Boss' };
export const RANK_STATS: Record<Rank, Pick<EnemyDef, 'hp' | 'atk' | 'every' | 'rageAtk' | 'armor' | 'special'>> = {
  minion: {
    hp: 230,
    atk: 6,
    every: 2,
    special: { name: 'Quick Cut', text: 'hits one hero twice for 7', dmg: 7, pattern: 'double' },
  },
  soldier: {
    hp: 420,
    atk: 9,
    every: 2,
    special: {
      name: 'Twin Talons',
      text: 'hits one hero twice for 10, +15% charge to her allies',
      dmg: 10,
      pattern: 'double',
      allyCharge: 15,
    },
  },
  elite: {
    hp: 560,
    atk: 11,
    every: 2,
    rageAtk: 14,
    special: {
      name: 'Cinder Pounce',
      text: '13 damage to two heroes, 2 runes to skulls',
      dmg: 13,
      pattern: 'pair',
      curse: 2,
    },
  },
  boss: {
    hp: 385,
    armor: [24, 28, 28, 40, 51],
    atk: 14,
    every: 3,
    rageAtk: 19,
    special: { name: 'Soul Lash', text: '13 damage to every hero', dmg: 13, pattern: 'all' },
  },
};

/**
 * An enemy of a rank: her own name, faction, look and phases, with the rank's health, armor, attacks and special
 * (any numbers `e` carries are replaced).
 */
export function enemyOfRank(
  rank: Rank,
  e: Omit<EnemyDef, 'hp' | 'atk' | 'every' | 'special'> & Partial<Pick<EnemyDef, 'hp' | 'atk' | 'every' | 'special'>>,
): EnemyDef {
  const r = RANK_STATS[rank];
  return {
    ...e,
    hp: r.hp,
    atk: r.atk,
    every: r.every,
    rageAtk: r.rageAtk,
    armor: r.armor && [...r.armor],
    special: { ...r.special },
  };
}

export interface ClashRules {
  /** The waves, in order (default Hadar's: the two side enemies, then the centre one alone). */
  waves: ClashWave[];
  /** Attack per rune, from the hero who fights with it; a rune with no hero of its kind in the party hits for
   * `unfieldedAtk` (rubies have no hero). */
  atk: Record<Rune, number>;
  unfieldedAtk: number;
  /** Each cascade after the first adds this share. */
  comboStep: number;
  /** Runes to fill the hero who charges from this rune (rubies charge everyone `rubyCharge`). */
  pace: Record<Exclude<Rune, 'ruby'>, number>;
  rubyCharge: number;
  strongMult: number;
  weakMult: number;
  /** Charge an enemy gains from each rune that hits it, and every turn, in percent. */
  chargePerTile: number;
  chargeTrickle: number;
  /** A hero's charge from a match in an open-sky column is multiplied by this. */
  openSkyCharge: number;
}

/** The demo's line-up: three enemies over the board (30% weaker since 2026-12-16, Hadar's ask). */
/**
 * Health and damage are the balanced ones (2026-12-16, Hadar: "I want the balance to be 50% victory for normal
 * player"): x1.89 on the earlier numbers, found by `scripts/balance.mjs` (thousands of simulated fights, sim.ts) to
 * give the "normal player" bot a 50% win rate on normal.
 */
export const CLASH_ENEMIES: [EnemyDef, EnemyDef, EnemyDef] = [
  {
    name: 'Percher',
    title: 'Ash Percher',
    element: 'ward',
    hp: 420,
    atk: 9,
    every: 2,
    special: {
      name: 'Twin Talons',
      text: 'hits one hero twice for 10, +15% charge to her allies',
      dmg: 10,
      pattern: 'double',
      allyCharge: 15,
    },
  },
  {
    name: 'Duelist',
    title: 'Velvet Duelist',
    element: 'blade',
    hp: 385,
    // pauldron, sword-arm vambrace, hip-arm vambrace, plated skirt, breastplate
    armor: [24, 28, 28, 40, 51],
    atk: 14,
    every: 3,
    rageAtk: 19,
    special: { name: 'Soul Lash', text: '13 damage to every hero', dmg: 13, pattern: 'all' },
  },
  {
    name: 'Prowler',
    title: 'Ember Prowler',
    element: 'ember',
    hp: 420,
    atk: 9,
    every: 2,
    special: {
      name: 'Cinder Pounce',
      text: '13 damage to two heroes, 2 runes to skulls',
      dmg: 13,
      pattern: 'pair',
      curse: 2,
    },
  },
];

/** The party's health in Clash (2026-12-16, Hadar: "make the enemies 30% weaker and me 30% more HP"): 140 x 1.3. */
export const CLASH_PARTY_HP = 182;

export const CLASH_DEFAULTS: Omit<ClashRules, 'waves'> = {
  atk: { blade: 10, ember: 9, ward: 6, vial: 6, ruby: 1 },
  unfieldedAtk: 1,
  comboStep: 0.1,
  pace: { blade: 10, ember: 10, ward: 8, vial: 12 },
  rubyCharge: 4,
  strongMult: 2,
  weakMult: 0.5,
  chargePerTile: 6,
  chargeTrickle: 3,
  openSkyCharge: 2,
};

export interface ClashOptions {
  difficulty?: Difficulty;
  /** The waves (wins over `enemies`). */
  waves?: ClashWave[];
  /** Hadar's three (default CLASH_ENEMIES): the left and right ones first, then the centre one alone. */
  enemies?: [EnemyDef, EnemyDef, EnemyDef];
}

/** An enemy at a difficulty: health, armor and damage scaled. */
function atDifficulty(e: EnemyDef, d: { hp: number; dmg: number }): EnemyDef {
  const dmg = (n: number | undefined) => (n == null ? n : Math.round(n * d.dmg));
  return {
    ...e,
    hp: Math.round(e.hp * d.hp),
    armor: e.armor?.map((a) => Math.round(a * d.hp)),
    atk: dmg(e.atk)!,
    rageAtk: dmg(e.rageAtk),
    special: { ...e.special, dmg: dmg(e.special.dmg) },
  };
}

/**
 * Rules for a Clash fight: the usual `Rules` (party, burn, cascades, powers, dice) with `clash` set. Difficulty scales
 * the enemies' health and damage as it does Vexa's.
 */
export function clashRulesFor(opts: ClashOptions = {}): Rules {
  const d = DIFFICULTY[opts.difficulty ?? 'normal'];
  const given = opts.waves ? cleanWaves(opts.waves) : [];
  const waves = (given.length ? given : wavesOfThree(opts.enemies ?? CLASH_ENEMIES)).map((w) => ({
    ...w,
    enemies: w.enemies.map((e) => atDifficulty(e, d)),
  }));
  const last = waves[waves.length - 1].enemies[0];
  const base = rulesFor({ wards: true, difficulty: opts.difficulty, enemyName: last.name });
  return {
    ...base,
    heroHp: CLASH_PARTY_HP,
    comboStep: CLASH_DEFAULTS.comboStep,
    clash: { ...CLASH_DEFAULTS, waves },
  };
}

/** What a matched group does to the enemy it hits. */
export interface RuneHit {
  dmg: number;
  affinity: Affinity;
}

/**
 * `n` runes hitting an enemy of `element`, at combo multiplier `m`; `fielded` is whether a hero of this rune fights
 * (else each rune hits for `unfieldedAtk`).
 */
export function runeHit(rune: Rune, n: number, m: number, element: Rune, C: ClashRules, fielded = true): RuneHit {
  const a = affinity(rune, element);
  const k = a === 'strong' ? C.strongMult : a === 'weak' ? C.weakMult : 1;
  const atk = fielded ? C.atk[rune] : C.unfieldedAtk;
  return { dmg: Math.max(1, Math.round(atk * n * m * k)), affinity: a };
}

/** What a match leaves behind in Clash: a straight 4 a cross rune, a 5 (or an L / T of five) a shard. */
export function clashForge(group: Group): 'plus' | 'shard' | null {
  if (group.maxRun >= 5 || group.cells.length >= 5) return 'shard';
  if (group.maxRun >= 4) return 'plus';
  return null;
}

/** The cells a shard clears: every rune of its kind on the board (its own cell included). */
export function shardCells(g: TypeGrid, rune: Rune, at: number): number[] {
  const out = new Set<number>([at]);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (g[r][c] === rune) out.add(key(r, c));
  return [...out];
}

/** Charge (percent) a hero gains per rune of its own kind; rubies give `rubyCharge` to everyone. */
export const chargePerRune = (rune: Rune, C: ClashRules): number =>
  rune === 'ruby' ? C.rubyCharge : 100 / C.pace[rune];

/** An enemy's charge after the player's move: what it had, the runes that hit it and the trickle. */
export function chargeAfterTurn(charge: number, tiles: number, C: ClashRules): number {
  return Math.min(100, charge + tiles * C.chargePerTile + C.chargeTrickle);
}

/**
 * A hit on an enemy. While she has armor, the hit lands on her outermost piece left (the first above 0); a blow that
 * breaks it is spent on it. With no armor left it goes to her health. `broke` is the index of the piece it broke, or -1.
 */
export function soak(
  armor: readonly number[],
  hp: number,
  dmg: number,
): { armor: number[]; hp: number; broke: number } {
  const i = armor.findIndex((a) => a > 0);
  if (i < 0) return { armor: [...armor], hp: Math.max(0, hp - dmg), broke: -1 };
  const next = [...armor];
  next[i] = Math.max(0, armor[i] - dmg);
  return { armor: next, hp, broke: next[i] === 0 ? i : -1 };
}

/** Her armor left, all pieces together. */
export const armorLeft = (armor: readonly number[]) => armor.reduce((a, b) => a + b, 0);

/** The enemy's basic attack now: enraged under half health when it has a rage attack. */
export function basicAttack(e: Pick<EnemyDef, 'atk' | 'rageAtk'>, hp: number, max: number): number {
  return e.rageAtk != null && hp <= max / 2 ? e.rageAtk : e.atk;
}

/**
 * The two waves (2026-12-16, Hadar: "break the fight to two sections"): first the left and right enemies, 3 columns
 * each, then the centre one alone, 5 columns wide. Which enemy (0 left, 1 centre, 2 right) stands over column `c`;
 * the enemy named for a column no one stands over is not in the fight, so its runes fly into open sky (wave 1: the
 * middle column; wave 2: the two outer ones).
 */
/** @deprecated Hadar's two waves only; use `waveSlot`. */
export function clashSlot(c: number, wave: 1 | 2): 0 | 1 | 2 {
  if (wave === 1) return c <= 2 ? 0 : c >= 4 ? 2 : 1;
  return c <= 0 ? 0 : c >= 6 ? 2 : 1;
}
/** Which of Hadar's three fight in each wave (the default waves; `ClashRules.waves` holds a fight's own). */
export const CLASH_WAVES: readonly (readonly (0 | 1 | 2)[])[] = [[0, 2], [1]];
