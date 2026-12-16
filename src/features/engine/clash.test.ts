import { describe, expect, it } from 'vitest';
import {
  CLASH_ENEMIES,
  ELEMENT_CYCLE,
  RUNES,
  affinity,
  basicAttack,
  beatenBy,
  beats,
  chargeAfterTurn,
  chargePerRune,
  clashRulesFor,
  runeHit,
  rulesFor,
} from './index';

const C = clashRulesFor().clash!;

describe('clash elements', () => {
  it('the cycle holds every rune once, and each beats the next', () => {
    expect([...ELEMENT_CYCLE].sort()).toEqual([...RUNES].sort());
    expect(beats('blade')).toBe('vial');
    expect(beats('vial')).toBe('ember');
    expect(beats('ember')).toBe('ruby');
    expect(beats('ruby')).toBe('ward');
    expect(beats('ward')).toBe('blade');
    for (const r of RUNES) expect(beatenBy(beats(r))).toBe(r);
  });
  it('every rune is strong on one element, weak on one and even on the rest', () => {
    for (const r of RUNES) {
      const a = RUNES.map((e) => affinity(r, e));
      expect(a.filter((x) => x === 'strong')).toHaveLength(1);
      expect(a.filter((x) => x === 'weak')).toHaveLength(1);
      expect(a.filter((x) => x === 'even')).toHaveLength(3);
    }
  });
});

describe('clash rune hits', () => {
  it('a group hits for attack x size x combo, doubled when strong and halved when weak', () => {
    expect(runeHit('blade', 3, 1, 'ember', C)).toEqual({ dmg: 30, affinity: 'even' });
    expect(runeHit('blade', 3, 1, 'vial', C)).toEqual({ dmg: 60, affinity: 'strong' });
    expect(runeHit('blade', 3, 1, 'ward', C)).toEqual({ dmg: 15, affinity: 'weak' });
    expect(runeHit('ember', 4, 1.25, 'ruby', C).dmg).toBe(Math.round(9 * 4 * 1.25 * 2));
  });
  it('ward and vial runes attack too', () => {
    expect(runeHit('ward', 3, 1, 'ember', C).dmg).toBe(18);
    expect(runeHit('vial', 3, 1, 'ember', C)).toEqual({ dmg: 36, affinity: 'strong' });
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
    expect(chargeAfterTurn(0, 0, C)).toBe(5);
    expect(chargeAfterTurn(20, 3, C)).toBe(20 + 3 * C.chargePerHit + C.chargeTrickle);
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
    expect(N.heroHp).toBe(V.heroHp);
    expect(N.comboStep).toBe(V.comboStep);
    expect(N.volleyDmg).toBe(V.volleyDmg);
    expect(N.clash!.enemies.map((e) => e.name)).toEqual(['The Drowned', 'Vexa', 'Edda']);
    expect(V.clash).toBeUndefined();
  });
  it('difficulty scales the enemies', () => {
    const hard = clashRulesFor({ difficulty: 'hard' }).clash!.enemies[1],
      v = CLASH_ENEMIES[1];
    expect(hard.hp).toBe(Math.round(v.hp * 1.25));
    expect(hard.atk).toBe(Math.round(v.atk * 1.15));
    expect(hard.special.dmg).toBe(Math.round(v.special.dmg! * 1.15));
  });
});
