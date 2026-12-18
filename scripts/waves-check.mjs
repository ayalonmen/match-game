// Win rates for a few wave line-ups built from ranks (2026-12-18, the fight setup's waves): node scripts/waves-check.mjs [fights]
import { createServer } from 'vite';

const n = Number(process.argv[2] ?? 600);
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
const E = await server.ssrLoadModule('/src/features/engine/index.ts');
const [p, d] = E.CLASH_ENEMIES;
const of = (rank, look = p) => E.enemyOfRank(rank, look);
const lineups = {
  "Hadar's (2 soldiers, boss)": undefined,
  'soldier x2, then boss (ranks)': [
    { enemies: [of('soldier'), of('soldier')] },
    { enemies: [of('boss', d)], boss: true },
  ],
  'boss alone': [{ enemies: [of('boss', d)], boss: true }],
  'minion x3, boss': [
    { enemies: [of('minion'), of('minion'), of('minion')] },
    { enemies: [of('boss', d)], boss: true },
  ],
  'soldier x3, boss': [
    { enemies: [of('soldier'), of('soldier'), of('soldier')] },
    { enemies: [of('boss', d)], boss: true },
  ],
  'minion x2, soldier x3, elite x2, boss': [
    { enemies: [of('minion'), of('minion')] },
    { enemies: [of('soldier'), of('soldier'), of('soldier')] },
    { enemies: [of('elite'), of('elite')] },
    { enemies: [of('boss', d)], boss: true },
  ],
  'elite x2, boss + 2 minions': [
    { enemies: [of('elite'), of('elite')] },
    { enemies: [of('minion'), of('boss', d), of('minion')], boss: true },
  ],
};
for (const [name, waves] of Object.entries(lineups)) {
  const N = E.clashRulesFor({ difficulty: 'normal', waves });
  console.log(name.padEnd(42), `win ${(E.winRate(N, n, 500000) * 100).toFixed(1)}%`);
}
await server.close();
