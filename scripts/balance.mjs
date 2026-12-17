// Balance search for Clash (2026-12-16, Hadar: "I want the balance to be 50% victory for normal player").
// Runs headless fights (src/features/engine/sim.ts) with a "normal player" bot and binary-searches one multiplier on
// every enemy's health and damage to a 50% win rate. Usage: node scripts/balance.mjs [fights per step, default 2000]
// [check | target]: with "check", only report the win rate at each difficulty with the current numbers; a number (such
// as 0.55, 2026-12-17, Hadar: "make it 55%") searches to that win rate instead of 50%.
import { createServer } from 'vite';

const n = Number(process.argv[2] ?? 2000);
const target = process.argv[3] && process.argv[3] !== 'check' ? Number(process.argv[3]) : 0.5;
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
const E = await server.ssrLoadModule('/src/features/engine/index.ts');
const S = await server.ssrLoadModule('/src/features/engine/sim.ts');
const base = E.clashRulesFor({ difficulty: 'normal' });
if (process.argv[3] === 'check') {
  for (const d of ['easy', 'normal', 'hard', 'brutal']) {
    const N = E.clashRulesFor({ difficulty: d });
    let w = 0;
    for (let i = 0; i < n; i++) w += S.simulateClash(N, 500000 + i).won ? 1 : 0;
    console.log(d.padEnd(7), `win ${((w / n) * 100).toFixed(1)}%`);
  }
  await server.close();
  process.exit(0);
}
const rate = (k, seed0 = 1) => {
  const N = S.scaleEnemies(base, k);
  let w = 0,
    moves = 0,
    left = 0;
  for (let i = 0; i < n; i++) {
    const r = S.simulateClash(N, seed0 + i);
    if (r.won) (w++, (left += r.partyHpFrac));
    moves += r.moves;
  }
  return { k, win: w / n, moves: moves / n, hpLeftWhenWon: w ? left / w : 0 };
};
const fmt = (r) =>
  `x${r.k.toFixed(3)}  win ${(r.win * 100).toFixed(1)}%  moves ${r.moves.toFixed(1)}  hp left on a win ${(r.hpLeftWhenWon * 100).toFixed(0)}%`;
console.log('now ', fmt(rate(1)));
let lo = 0.5,
  hi = 3;
for (let i = 0; i < 12; i++) {
  const mid = (lo + hi) / 2,
    r = rate(mid);
  console.log('try ', fmt(r));
  if (r.win > target) lo = mid;
  else hi = mid;
}
const k = (lo + hi) / 2;
console.log('best', fmt(rate(k, 100000)));
await server.close();
