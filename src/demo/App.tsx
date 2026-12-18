import {
  CLASH_LINEUP,
  CLASH_BACKGROUND,
  RuneBattle,
  enemyOfRank,
  type ClashWave,
  type ComicMoment,
  type ComicPanel,
  type Difficulty,
  type FigureFraming,
  type HeroId,
} from '../index';
import eddaImg from './assets/edda.webp';
import eddaHurtImg from './assets/edda-angry.webp';
import ghoulImg from './assets/drowned-ghoul.webp';
import ghoulArt from './assets/drowned-ghoul-art.webp';

// The demo page: the solo fight (?wards for the Ash and Hex wards), ?difficulty=easy|normal|hard|brutal, ?seed=123, ?card for the enemy
// card, ?dev for the test buttons, ?clash for Clash (three enemies, rune elements), ?painting for Vexa's painting in place of the figure, ?edda for Edda in place of the drowned ghoul, ?framing=full|auto (default close), ?party=mara,elin for who fights beside Kael.
const q = new URLSearchParams(location.search);
const difficulty = (q.get('difficulty') ?? 'normal') as Difficulty;
const seed = q.has('seed') ? Number(q.get('seed')) : undefined;
const figure = !q.has('painting');
const edda = q.has('edda');
// ?comic plays a clip in a comic panel: ?comic=boss|half|final picks the moment (Clash; the classic fight has only
// half), ?clip=<url> another clip. A build with VITE_COMIC=1 opens on Clash with it, for the test page. The clip is not
// in git: put one at public/comic.mp4.
const comic = q.has('comic') || import.meta.env.VITE_COMIC === '1';
const clash = q.has('clash') || comic;
const comicPanel: ComicPanel | undefined = comic
  ? {
      src: q.get('clip') || 'comic.mp4',
      when: (q.get('comic') || 'boss') as ComicMoment,
      caption: 'Steel meets steel in the old square...',
      sfx: 'CLANG!',
      sfxAt: 2.4,
    }
  : undefined;

// On the comic test page: once the boss is in, drop her to just over half (or nearly out), so the next match plays it.
function bossTo(f: number) {
  type Boss = { hp: number; max: number; armor?: number[] };
  const er = (window as unknown as { __er?: { state: { wave?: number; foes: { vexa: Boss } } } }).__er;
  const v = er?.state.foes.vexa;
  if (!v || er.state.wave !== 2) return;
  v.hp = Math.min(v.hp, Math.ceil(v.max * f) + 3);
  // nearly down: her armor goes too, so the next blow lands on her
  if (f === 0 && v.armor) v.armor = v.armor.map(() => 0);
}
const clashEnemies = CLASH_LINEUP;
// ?waves=3,2,1b: the fight's own waves (2026-12-18), how many in each, b for a boss wave (the Duelist, rank boss);
// the others are the Percher and the Prowler by turns, as soldiers (m after the count: minions, e: elites).
const clashWaves: ClashWave[] | undefined = q.get('waves')
  ? q
      .get('waves')!
      .split(',')
      .map((w) => {
        const n = Math.max(1, Math.min(3, parseInt(w) || 1)),
          boss = w.includes('b'),
          rank = w.includes('m') ? 'minion' : w.includes('e') ? 'elite' : 'soldier';
        const [p, d, r] = CLASH_LINEUP;
        return {
          boss,
          enemies: Array.from({ length: n }, (_, i) => {
            const mid = boss && i === Math.floor((n - 1) / 2);
            return enemyOfRank(mid ? 'boss' : rank, mid ? d : i % 2 ? r : p);
          }),
        };
      })
  : undefined;

export function App() {
  if (clash)
    return (
      <>
        {comicPanel?.when === 'half' || comicPanel?.when === 'final' ? (
          <button type="button" className="demo-half" onClick={() => bossTo(comicPanel.when === 'half' ? 0.5 : 0)}>
            {comicPanel.when === 'half' ? 'Boss to half health' : 'Boss nearly down'}
          </button>
        ) : null}
        <RuneBattle
          mode="clash"
          enemies={clashEnemies}
          waves={clashWaves}
          background={CLASH_BACKGROUND}
          difficulty={difficulty}
          seed={seed}
          introSub={clashWaves ? `${clashWaves.length} waves` : 'Two waves'}
          tutorial={!q.has('notut')}
          devTools={q.has('dev')}
          skipToBoss
          comicPanel={comicPanel}
          members={q.has('party') ? (q.get('party')!.split(',').filter(Boolean) as HeroId[]) : undefined}
          onEnd={(r) => console.info('[ember-runes] fight over', r)}
          handleRef={(h) => ((window as unknown as { __er: unknown }).__er = h?.debug)}
        />
      </>
    );
  return (
    <>
      <RuneBattle
        wards={q.has('wards')}
        difficulty={difficulty}
        seed={seed}
        {...(figure
          ? {
              ...(edda
                ? {
                    enemyName: 'Edda',
                    enemyTitle: 'Huntress of the Pines',
                    enemyFigure: eddaImg,
                    enemyFigureHurt: eddaHurtImg,
                  }
                : {
                    enemyName: 'The Drowned',
                    enemyTitle: 'Ghoul of the Black Fen',
                    enemyFigure: ghoulImg,
                    enemyImage: ghoulArt,
                  }),
              figureFraming: (q.get('framing') ?? 'close') as FigureFraming,
            }
          : {})}
        introSub={q.has('wards') ? 'Combat demo' : 'Solo fight'}
        tutorial={!q.has('card')}
        introCard={q.has('card')}
        devTools={q.has('dev')}
        members={q.has('party') ? (q.get('party')!.split(',').filter(Boolean) as HeroId[]) : undefined}
        onEnd={(r) => console.info('[ember-runes] fight over', r)}
        handleRef={(h) => ((window as unknown as { __er: unknown }).__er = h?.debug)}
      />
    </>
  );
}
