import { describe, expect, it } from 'vitest';
import { clashRulesFor } from './clash';
import { scaleEnemies, simulateClash } from './sim';

describe('clash balance sim', () => {
  it('plays a whole fight, the same way for the same seed', () => {
    const N = clashRulesFor();
    const a = simulateClash(N, 42);
    expect(a).toEqual(simulateClash(N, 42));
    expect(a.moves).toBeGreaterThan(0);
  });
  it('stronger enemies win more often', () => {
    const N = clashRulesFor();
    const wins = (k: number) =>
      Array.from({ length: 40 }, (_, i) => simulateClash(scaleEnemies(N, k), i + 1).won).filter(Boolean).length;
    expect(wins(0.5)).toBeGreaterThan(wins(2));
  });
});
