import type { Rune } from './board';
import { DIFFICULTY, rulesFor, type Difficulty, type Rules } from './rules';

/*
  Clash (2026-12-16, Hadar: "make a plan to create a version of ember ruins with the Empires & Puzzles rules ...
  make 3 enemies instead of one"; plan approved the same day). A second fight mode beside the approved Vexa fight:
  three enemies stand over the board, every rune attacks the enemy above its column, and the runes carry elements.
  - The five runes form a cycle, each beating the next: blade > vial > ember > ruby > ward > blade.
  - A rune hits for its attack x group size, x2 on the element it beats, x0.5 on the one that beats it.
  - Ward and vial runes attack too, and keep half their old effect (+1 armor, +1 HP a rune).
  - A group in a fallen enemy's column hits nothing (open sky) and charges its hero x2.
  - Each enemy hits the party every turn, and its charge bar fills from the matches that hit it plus a trickle;
    full, it fires its special instead and empties.
  Everything here is pure; the controller decides with the seeded RNG before anything animates.
*/

/** Each rune beats the next one in the cycle (and the last beats the first). */
export const ELEMENT_CYCLE: readonly Rune[] = ['blade', 'vial', 'ember', 'ruby', 'ward'];

/** The rune that `rune` beats. */
export const beats = (rune: Rune): Rune => ELEMENT_CYCLE[(ELEMENT_CYCLE.indexOf(rune) + 1) % ELEMENT_CYCLE.length];
/** The rune that beats `rune`. */
export const beatenBy = (rune: Rune): Rune =>
  ELEMENT_CYCLE[(ELEMENT_CYCLE.indexOf(rune) + ELEMENT_CYCLE.length - 1) % ELEMENT_CYCLE.length];

export type Affinity = 'strong' | 'weak' | 'even';

/** How a rune fares against an enemy of the given element. */
export function affinity(rune: Rune, element: Rune): Affinity {
  if (beats(rune) === element) return 'strong';
  if (beatenBy(rune) === element) return 'weak';
  return 'even';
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
}

export interface EnemyDef {
  name: string;
  /** The line under the name on the intro card. */
  title?: string;
  element: Rune;
  hp: number;
  /** The basic attack, every turn. */
  atk: number;
  /** Under half health the basic attack becomes this (enraged). Unset: no enrage. */
  rageAtk?: number;
  special: SpecialDef;
  /** A full-figure cutout (transparent), and the same figure hurt. */
  figure?: string;
  figureHurt?: string;
  /** A painting, shown in an arched frame when there is no cutout. */
  portrait?: string;
}

export interface ClashRules {
  /** Left (columns 0-1), centre (2-4), right (5-6). */
  enemies: [EnemyDef, EnemyDef, EnemyDef];
  /** Attack per rune. */
  atk: Record<Rune, number>;
  /** Runes to fill the hero who charges from this rune (rubies charge everyone `rubyCharge`). */
  pace: Record<Exclude<Rune, 'ruby'>, number>;
  rubyCharge: number;
  strongMult: number;
  weakMult: number;
  /** Armor and health each ward or vial rune adds besides its hit. */
  wardArmor: number;
  vialHeal: number;
  /** Charge an enemy gains from each match that hits it, and every turn, in percent. */
  chargePerHit: number;
  chargeTrickle: number;
  /** A hero's charge from a match in an open-sky column is multiplied by this. */
  openSkyCharge: number;
  /** Shield Wall takes this share of every enemy's charge. */
  wallDrain: number;
}

/** The demo's line-up: three enemies over the board, numbers from the plan (to tune in play). */
export const CLASH_ENEMIES: [EnemyDef, EnemyDef, EnemyDef] = [
  {
    name: 'The Drowned',
    title: 'Ghoul of the Black Fen',
    element: 'vial',
    hp: 520,
    atk: 6,
    special: { name: 'Undertow', text: '18 damage, 2 runes to skulls', dmg: 18, curse: 2 },
  },
  {
    name: 'Vexa',
    title: 'Mistress of the Red Hall',
    element: 'ruby',
    hp: 800,
    atk: 9,
    rageAtk: 12,
    special: { name: 'Soul Lash', text: '32 damage', dmg: 32 },
  },
  {
    name: 'Edda',
    title: 'Huntress of the Pines',
    element: 'ward',
    hp: 520,
    atk: 6,
    special: { name: 'Hex', text: '3 runes to skulls, +15% charge to her allies', curse: 3, allyCharge: 15 },
  },
];

export const CLASH_DEFAULTS: Omit<ClashRules, 'enemies'> = {
  atk: { blade: 10, ember: 9, ward: 6, vial: 6, ruby: 5 },
  pace: { blade: 10, ember: 10, ward: 8, vial: 12 },
  rubyCharge: 4,
  strongMult: 2,
  weakMult: 0.5,
  wardArmor: 1,
  vialHeal: 1,
  chargePerHit: 10,
  chargeTrickle: 5,
  openSkyCharge: 2,
  wallDrain: 0.3,
};

export interface ClashOptions {
  difficulty?: Difficulty;
  /** The three enemies (default CLASH_ENEMIES). */
  enemies?: [EnemyDef, EnemyDef, EnemyDef];
}

/**
 * Rules for a Clash fight: the usual `Rules` (party, burn, cascades, powers, dice) with `clash` set. Difficulty scales
 * the enemies' health and damage as it does Vexa's.
 */
export function clashRulesFor(opts: ClashOptions = {}): Rules {
  const d = DIFFICULTY[opts.difficulty ?? 'normal'];
  const dmg = (n: number | undefined) => (n == null ? n : Math.round(n * d.dmg));
  const enemies = (opts.enemies ?? CLASH_ENEMIES).map((e) => ({
    ...e,
    hp: Math.round(e.hp * d.hp),
    atk: dmg(e.atk)!,
    rageAtk: dmg(e.rageAtk),
    special: { ...e.special, dmg: dmg(e.special.dmg) },
  })) as ClashRules['enemies'];
  const base = rulesFor({ wards: true, difficulty: opts.difficulty, enemyName: enemies[1].name });
  return { ...base, clash: { ...CLASH_DEFAULTS, enemies } };
}

/** What a matched group does to the enemy it hits. */
export interface RuneHit {
  dmg: number;
  affinity: Affinity;
}

/** A group of `n` runes hitting an enemy of `element`, at combo multiplier `m`. */
export function runeHit(rune: Rune, n: number, m: number, element: Rune, C: ClashRules): RuneHit {
  const a = affinity(rune, element);
  const k = a === 'strong' ? C.strongMult : a === 'weak' ? C.weakMult : 1;
  return { dmg: Math.max(1, Math.round(C.atk[rune] * n * m * k)), affinity: a };
}

/** Charge (percent) a hero gains per rune of its own kind; rubies give `rubyCharge` to everyone. */
export const chargePerRune = (rune: Rune, C: ClashRules): number =>
  rune === 'ruby' ? C.rubyCharge : 100 / C.pace[rune];

/** An enemy's charge after its turn: what it had, the matches that hit it and the trickle. */
export function chargeAfterTurn(charge: number, hits: number, C: ClashRules): number {
  return Math.min(100, charge + hits * C.chargePerHit + C.chargeTrickle);
}

/** The enemy's basic attack now: enraged under half health when it has a rage attack. */
export function basicAttack(e: Pick<EnemyDef, 'atk' | 'rageAtk'>, hp: number, max: number): number {
  return e.rageAtk != null && hp <= max / 2 ? e.rageAtk : e.atk;
}
