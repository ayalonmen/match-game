import { CLASH_ENEMIES, type EnemyDef } from '../engine';
import percherSheet from './assets/clash/ash-percher.webp';
import duelistSheet from './assets/clash/velvet-duelist.webp';
import prowlerSheet from './assets/clash/ember-prowler.webp';
import moonHall from './assets/clash/moon-hall.webp';
import breastplate from './assets/clash/armor/steel-breastplate.webp';
import skirt from './assets/clash/armor/plated-skirt.webp';
import pauldron from './assets/clash/armor/sword-side-pauldron.webp';
import swordVambrace from './assets/clash/armor/sword-arm-vambrace.webp';
import hipVambrace from './assets/clash/armor/hip-arm-vambrace.webp';

/**
 * Clash's line-up with Hadar's art (2026-12-16): each one idles on a 6 x 4 sheet of frames. The two side sheets share
 * one crop and scale so both demons stand the same size. Shipped with the module since 2026-12-17 (Ayalon: Clash
 * becomes the game's fight), so a host that names no enemies of its own gets these.
 */
const [percher, duelist, prowler] = CLASH_ENEMIES;
export const CLASH_LINEUP: [EnemyDef, EnemyDef, EnemyDef] = [
  { ...percher, sprite: { src: percherSheet, cols: 6, rows: 4, aspect: 360 / 290, base: 0.94 } },
  {
    ...duelist,
    sprite: {
      src: duelistSheet,
      cols: 6,
      rows: 4,
      aspect: 480 / 348,
      base: 0.6,
      // Hadar's armor sheets, in the order they break (one for each of her armor healths in the engine)
      armor: [
        { src: pauldron, at: [51, 12], name: 'Pauldron', frames: 7, box: [36.74, 21.95, 13.23, 32.78] },
        { src: swordVambrace, at: [53.5, 17.8], name: 'Vambrace', frames: 7, box: [32.29, 32.33, 12.08, 33.67] },
        { src: hipVambrace, at: [58.1, 13.9], name: 'Vambrace', frames: 7, box: [52.21, 30.82, 12.95, 33.12] },
        { src: skirt, at: [49, 23.3], name: 'Plated skirt', frames: 7, box: [36.07, 37.35, 31.36, 48.71] },
        { src: breastplate, at: [54.5, 21.6], name: 'Breastplate', frames: 7, box: [37.25, 22.56, 24.25, 50.5] },
      ],
    },
  },
  { ...prowler, sprite: { src: prowlerSheet, cols: 6, rows: 4, aspect: 360 / 290, base: 0.94 } },
];

/** Hadar's moonlit hall, behind the whole Clash fight unless the host paints its own. */
export const CLASH_BACKGROUND = moonHall;
