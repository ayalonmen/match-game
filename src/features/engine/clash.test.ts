import { describe, expect, it } from 'vitest';
import {
  phaseDef,
  phaseOrder,
  phasesReached,
  CLASH_ENEMIES,
  ELEMENT_CYCLE,
  RUNES,
  affinity,
  attackOnHero,
  basicAttack,
  blastCells,
  clashForge,
  clashSlot,
  waveSlot,
  enemyOfRank,
  RANK_STATS,
  MAX_WAVES,
  findGroups,
  key,
  shardCells,
  soak,
  COLS,
  ROWS,
  type TypeGrid,
  beatenBy,
  beats,
  chargeAfterTurn,
  chargePerRune,
  clashRulesFor,
  runeHit,
  rulesFor,
} from './index';

const C = clashRulesFor().clash!;

describe('clash factions', () => {
  it('Fire > Nature > Frost > Fire, Light and Blood beat each other', () => {
    expect([...ELEMENT_CYCLE].sort()).toEqual([...RUNES].sort());
    expect(affinity('ember', 'vial')).toBe('strong');
    expect(affinity('vial', 'ward')).toBe('strong');
    expect(affinity('ward', 'ember')).toBe('strong');
    expect(affinity('vial', 'ember')).toBe('weak');
    expect(affinity('ember', 'ward')).toBe('weak');
    expect(affinity('blade', 'ruby')).toBe('strong');
    expect(affinity('ruby', 'blade')).toBe('strong');
    expect(affinity('blade', 'ember')).toBe('even');
    expect(affinity('ruby', 'ruby')).toBe('even');
    for (const r of RUNES) expect(beatenBy(beats(r))).toBe(r);
  });
  it('enemy attacks on heroes follow the same rules', () => {
    const C = { strongMult: 2, weakMult: 0.5 };
    expect(attackOnHero(10, 'ruby', 'blade', C)).toEqual({ dmg: 20, affinity: 'strong' });
    expect(attackOnHero(6, 'ember', 'ward', C)).toEqual({ dmg: 3, affinity: 'weak' });
    expect(attackOnHero(6, 'ember', 'blade', C)).toEqual({ dmg: 6, affinity: 'even' });
  });
});

describe('clash rune hits', () => {
  it('a group hits for attack x size x combo, doubled when strong and halved when weak', () => {
    expect(runeHit('blade', 3, 1, 'ember', C)).toEqual({ dmg: 30, affinity: 'even' });
    expect(runeHit('blade', 3, 1, 'ruby', C)).toEqual({ dmg: 60, affinity: 'strong' });
    expect(runeHit('ember', 3, 1, 'ward', C)).toEqual({ dmg: 14, affinity: 'weak' });
    expect(runeHit('ember', 4, 1.25, 'vial', C).dmg).toBe(Math.round(9 * 4 * 1.25 * 2));
  });
  it('ward and vial runes attack too', () => {
    expect(runeHit('ward', 3, 1, 'blade', C).dmg).toBe(18);
    expect(runeHit('vial', 3, 1, 'ward', C)).toEqual({ dmg: 36, affinity: 'strong' });
  });
});

describe('clash board rules', () => {
  it('a rune with no hero of its kind in the party hits for 1', () => {
    expect(runeHit('blade', 3, 1, 'ember', C, false).dmg).toBe(3);
    expect(runeHit('ruby', 1, 1, 'ember', C).dmg).toBe(1);
  });
  it('each cascade adds 10%', () => {
    expect(clashRulesFor().comboStep).toBe(0.1);
  });
  const board = (): TypeGrid =>
    Array.from({ length: ROWS }, (_, r) =>
      Array.from({ length: COLS }, (_, c) => (['ward', 'vial'] as const)[(r + c) % 2]),
    );
  it('a straight 4 leaves a cross rune, a 5 or an L of five a shard, a 3 nothing', () => {
    const g = board();
    g[0][0] = g[0][1] = g[0][2] = 'blade';
    g[2][0] = g[2][1] = g[2][2] = g[2][3] = 'ember';
    g[5][0] = g[5][1] = g[5][2] = g[5][3] = g[5][4] = 'ruby';
    const made = Object.fromEntries(findGroups(g).map((x) => [x.t, clashForge(x)]));
    expect(made).toEqual({ blade: null, ember: 'plus', ruby: 'shard' });
    const l = board();
    l[0][4] = l[1][4] = l[2][4] = l[2][5] = l[2][6] = 'blade';
    expect(findGroups(l).map(clashForge)).toEqual(['shard']);
  });
  it('a cross rune clears itself and its four neighbours; a shard every rune of its kind', () => {
    expect(blastCells('plus', 2, 3).sort((a, b) => a - b)).toEqual(
      [key(1, 3), key(2, 2), key(2, 3), key(2, 4), key(3, 3)].sort((a, b) => a - b),
    );
    expect(blastCells('plus', 0, 0)).toHaveLength(3);
    const g = board();
    g[1][1] = g[4][6] = 'ruby';
    expect(shardCells(g, 'ruby', key(1, 1)).sort((a, b) => a - b)).toEqual([key(1, 1), key(4, 6)]);
  });
});

describe('clash charge', () => {
  it('heroes fill at their pace; rubies give everyone a little', () => {
    expect(chargePerRune('blade', C)).toBe(10);
    expect(chargePerRune('ward', C)).toBe(12.5);
    expect(chargePerRune('vial', C)).toBeCloseTo(100 / 12);
    expect(chargePerRune('ruby', C)).toBe(4);
  });
  it('an enemy charges from hits and a trickle, capped at full', () => {
    expect(chargeAfterTurn(0, 0, C)).toBe(C.chargeTrickle);
    expect(chargeAfterTurn(20, 3, C)).toBe(20 + 3 * C.chargePerTile + C.chargeTrickle);
    expect(chargeAfterTurn(90, 2, C)).toBe(100);
  });
  it('the centre enemy enrages under half health', () => {
    const v = CLASH_ENEMIES[1];
    expect(basicAttack(v, v.hp, v.hp)).toBe(v.atk);
    expect(basicAttack(v, v.hp / 2, v.hp)).toBe(v.rageAtk);
    const g = CLASH_ENEMIES[0];
    expect(g.rageAtk).toBeUndefined();
    expect(basicAttack(g, 1, g.hp)).toBe(g.atk);
  });
});

describe('clash rules', () => {
  it('keeps the party and power numbers of the Vexa fight', () => {
    const N = clashRulesFor(),
      V = rulesFor();
    expect(N.heroHp).toBe(Math.round(V.heroHp * 1.3));
    expect(V.comboStep).toBe(0.25);
    expect(N.volleyDmg).toBe(V.volleyDmg);
    expect(N.clash!.waves.map((w) => w.enemies.map((e) => e.name))).toEqual([['Percher', 'Prowler'], ['Duelist']]);
    expect(N.clash!.waves[1].boss).toBe(true);
    expect(V.clash).toBeUndefined();
  });
  it('difficulty scales the enemies', () => {
    const hard = clashRulesFor({ difficulty: 'hard' }).clash!.waves[1].enemies[0],
      v = CLASH_ENEMIES[1];
    expect(hard.hp).toBe(Math.round(v.hp * 1.25));
    expect(hard.atk).toBe(Math.round(v.atk * 1.15));
    expect(hard.special.dmg).toBe(Math.round(v.special.dmg! * 1.15));
  });
});

describe('clash waves', () => {
  it('puts the side enemies over 3 columns each, then the centre one over 5', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map((c) => clashSlot(c, 1))).toEqual([0, 0, 0, 1, 2, 2, 2]);
    expect([0, 1, 2, 3, 4, 5, 6].map((c) => clashSlot(c, 2))).toEqual([0, 1, 1, 1, 1, 1, 2]);
  });
  it('splits the columns by how many stand in a wave', () => {
    const at = (n: number) => [0, 1, 2, 3, 4, 5, 6].map((c) => waveSlot(c, n));
    expect(at(1)).toEqual([-1, 0, 0, 0, 0, 0, -1]);
    expect(at(2)).toEqual([0, 0, 0, -1, 1, 1, 1]);
    expect(at(3)).toEqual([0, 0, 1, 1, 1, 2, 2]);
  });
  it("takes a fight's own waves: at most four, one to three enemies each", () => {
    const e = enemyOfRank('minion', { name: 'Rat', element: 'vial' });
    const waves = Array.from({ length: 6 }, () => ({ enemies: [e, e, e, e] }));
    const W = clashRulesFor({ waves: [{ enemies: [] }, ...waves] }).clash!.waves;
    expect(W.length).toBe(MAX_WAVES);
    expect(W.every((w) => w.enemies.length === 3)).toBe(true);
    expect(clashRulesFor({ waves: [] }).clash!.waves.length).toBe(2); // none given: Hadar's
  });
  it('gives each rank its numbers, keeping her own name and look', () => {
    const b = enemyOfRank('boss', { name: 'Saevra', element: 'ruby', sprite: { src: 's.webp' } });
    expect(b.name).toBe('Saevra');
    expect(b.hp).toBe(RANK_STATS.boss.hp);
    expect(b.armor).toEqual(RANK_STATS.boss.armor);
    expect(b.sprite?.src).toBe('s.webp');
    expect(enemyOfRank('minion', { name: 'x', element: 'ember' }).hp).toBeLessThan(RANK_STATS.soldier.hp);
  });
});

describe('clash armor', () => {
  it('breaks her pieces one by one before her health', () => {
    expect(soak([50, 40], 100, 30)).toEqual({ armor: [20, 40], hp: 100, broke: -1 });
    // a blow that breaks a piece is spent on it
    expect(soak([20, 40], 100, 30)).toEqual({ armor: [0, 40], hp: 100, broke: 0 });
    expect(soak([0, 40], 100, 45)).toEqual({ armor: [0, 0], hp: 100, broke: 1 });
    expect(soak([0, 0], 100, 30)).toEqual({ armor: [0, 0], hp: 70, broke: -1 });
    expect(soak([], 5, 30)).toEqual({ armor: [], hp: 0, broke: -1 });
  });
});

describe('enemy phases', () => {
  const base = CLASH_ENEMIES[1];
  const phases = phaseOrder([
    { at: 0.3, name: 'Inferno', power: 1.5 },
    { at: 0.5, name: 'Fury', element: 'ember', power: 1.25 },
    { at: 1.2 },
  ]);
  it('orders them highest mark first and drops marks outside 0..1', () => {
    expect(phases.map((p) => p.at)).toEqual([0.5, 0.3]);
  });
  it('counts the marks her health has dropped to, never going back', () => {
    expect(phasesReached(phases, 0, 60, 100)).toBe(0);
    expect(phasesReached(phases, 0, 50, 100)).toBe(1);
    expect(phasesReached(phases, 0, 20, 100)).toBe(2); // one big blow past both
    expect(phasesReached(phases, 1, 90, 100)).toBe(1);
    expect(phasesReached(phases, 0, 0, 100)).toBe(0); // she fell: no change
  });
  it('makes her new self from her first one, power not stacking', () => {
    const fury = phaseDef(base, phases[0]);
    expect(fury.name).toBe('Fury');
    expect(fury.element).toBe('ember');
    expect(fury.atk).toBe(Math.round(base.atk * 1.25));
    expect(fury.special.dmg).toBe(Math.round(base.special.dmg! * 1.25));
    const inferno = phaseDef(base, phases[1], fury);
    expect(inferno.element).toBe('ember'); // left out: stays as in the phase before
    expect(inferno.name).toBe('Inferno');
    expect(inferno.atk).toBe(Math.round(base.atk * 1.5));
    expect(inferno.hp).toBe(base.hp);
  });
  it('keeps her stand and armor pieces on a new figure', () => {
    const b = {
      ...base,
      sprite: {
        src: 'idle.webp',
        base: 0.9,
        armor: [{ src: 'a.webp', frames: 4, box: [0, 0, 10, 10] as [number, number, number, number] }],
      },
    };
    const d = phaseDef(b, { at: 0.5, sprite: { src: 'p2.webp', cols: 4, rows: 4 } });
    expect(d.sprite).toMatchObject({ src: 'p2.webp', base: 0.9, armor: b.sprite.armor });
  });
});
