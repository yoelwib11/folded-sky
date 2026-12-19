// FOLDED SKY — paper post over the origami archipelago.
//
// A flight game about one sheet of paper: you are the evening post
// plane, refolding your wings in mid-air between Glider (broad,
// strong lift), Dart (narrow, very fast) and Kite (upright, sharp
// turns, holds in crosswind). The fold you wear is the flight model
// you get, and the plane in the middle of the frame visibly refolds.
//
// The world is one material — folded card — at dusk: 36 named
// origami islands on a faceted paper sea, 144 loose letters drifting
// over them, 12 routes of the evening post from sunset to paper
// night, 48 golden wind gates, 432 sky lanterns to relight the post,
// 72 origami birds, 36 paper boats, 96 soft clouds, a beacon over every delivery island,
// a paper landing strip to finish each route, 9 paper upgrades
// folded in between routes, and 12 postmarks to earn in the logbook.
//
// Chase view with the aircraft in frame, recognisable terrain below,
// target ring and beacon ahead, altitude / speed / heading lit on
// the HUD, title, briefing postcard, route-complete stamp, campaign
// win and crumpled-paper loss screens. Keyboard and mouse, touch
// fold zones, synthesized WebAudio paper-and-wind sound, no network.
//
// Run it:  node serve.ts   then open http://localhost:8080
// Hand in: MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Caps from this competition's kit.json: dossier at most 1.5 MiB,
// at most 4 screenshots of at most 256 KiB each.
const caps: DossierCaps = {
  text_max_bytes: 1572864,
  screenshots: { max: 4, max_bytes: 262144 },
};

function main(): void {
  mkdirSync(out, { recursive: true });
  const gameDir = join(here, 'game');
  const shotsDir = join(here, 'screenshots');
  if (!existsSync(join(gameDir, 'index.html'))) {
    throw new Error('game/index.html is missing');
  }
  cpSync(gameDir, join(out, 'game'), { recursive: true });
  cpSync(shotsDir, join(out, 'screenshots'), { recursive: true });
  try {
    const dossier = buildDossier(out, caps);
    writeFileSync(join(out, 'dossier.json'), dossier);
    console.log(`FOLDED SKY handed in: game/, screenshots/ and dossier.json (${dossier.length} bytes) in ${out}`);
  } catch (error) {
    if (error instanceof DossierError) {
      console.error(`dossier refused: ${error.message}`);
      process.exitCode = 1;
      return;
    }
    throw error;
  }
}

main();
