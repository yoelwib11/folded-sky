// FOLDED SKY — paper post over the origami archipelago.
// You are the evening post plane: one sheet of paper, refolded in
// mid-air between Glider, Dart and Kite, carrying letters across
// 36 origami islands through 12 dusk-to-night routes.
//
// Controls: arrows / WASD steer and pitch, 1/2/3 refold,
// Space paper brake, P pause, M mute, mouse steers while held.

import { buildArchipelago, buildRoutes, paletteAt, POSTMARKS, UPGRADES, SENDERS, freshModifiers, WORLD_SIZE } from './world.js';
import { FOLDS, freshPlane, refold, stepFlight, angleDelta } from './flight.js';
import { makeCamera, project, drawSky, drawSea, drawIsland, drawGate, drawLetter, drawCloud, drawBird, drawBoat, drawLantern, drawPaperPlane } from './render.js';
import { panel, text, keyCap, drawCompass, drawInstruments, drawFoldDiagram, drawWind, drawPostmark, menuButton, statChip, drawPostmasterPortrait, FONT_DISPLAY, FONT_UI, INK, CREAM, CORAL, GOLD } from './hud.js';
import { ensureAudio, setWind, toggleMute, isMuted, sfx } from './audio.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
let W = 1280, H = 720;
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// ---------- campaign state (persisted) ----------
const SAVE_KEY = 'folded-sky-save-v1';
function freshSave() {
  return {
    routeUnlocked: 0, bestScore: 0, lettersGathered: [], postmarks: [],
    upgrades: [], totalDeliveries: 0, totalGates: 0,
  };
}
let save = freshSave();
try {
  const raw = localStorage.getItem(SAVE_KEY);
  if (raw) {
    const parsed = JSON.parse(raw);
    save = { ...freshSave(), ...parsed };
    for (const k of ['lettersGathered', 'postmarks', 'upgrades'])
      if (!Array.isArray(save[k])) save[k] = [];
    for (const k of ['routeUnlocked', 'bestScore', 'totalDeliveries', 'totalGates'])
      if (!Number.isFinite(save[k])) save[k] = 0;
    save.routeUnlocked = Math.max(0, Math.min(11, save.routeUnlocked));
  }
} catch { /* private mode: play without saving */ }
function persist() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* ignore */ }
}

// ---------- world ----------
const archipelago = buildArchipelago();
const routes = buildRoutes(archipelago);
const homeIsland = archipelago.islands[14];
for (const letter of archipelago.letters) {
  letter.taken = save.lettersGathered.includes(letter.id);
}
function modifiers() {
  const mods = freshModifiers();
  for (const id of save.upgrades) {
    const up = UPGRADES.find((u) => u.id === id);
    if (up) up.apply(mods);
  }
  return mods;
}

// ---------- game state ----------
const G = {
  screen: 'title',        // title | brief | fly | routeDone | upgrade | win | lose | pause | how | logbook
  prevScreen: 'title',
  time: 0,
  routeIndex: Math.min(save.routeUnlocked, 11),
  plane: freshPlane(homeIsland),
  leg: 1,                 // next chain index to deliver to
  phase: 'deliver',       // deliver | land
  clock: 0,
  score: 0,
  routeScore: 0,
  deliveries: 0,
  gatesThreaded: 0,
  routeGates: 0,
  lettersThisRoute: 0,
  lanternsThisRoute: 0,
  lanternChain: 0,
  lanternChainUntil: 0,
  bestChain: 0,
  message: '',
  messageUntil: 0,
  loseReason: '',
  upgradeChoices: [],
  newPostmarks: [],
  verticalSpeed: 0,
  lastY: 0,
  buttons: [],
  titleOrbit: 0,
  mode: 'campaign', // campaign | free | daily
};
const keys = new Set();
let mouseSteer = null;

function route() { return routes[G.routeIndex]; }
function wind() {
  const r = route();
  return { speed: r.windSpeed, heading: r.windHeading };
}
function say(message, seconds = 3.2) {
  G.message = message;
  G.messageUntil = G.time + seconds;
}
function awardPostmark(id) {
  if (save.postmarks.includes(id)) return;
  save.postmarks.push(id);
  G.newPostmarks.push(POSTMARKS.find((p) => p.id === id));
  persist();
}

function startRoute(index, mode = 'campaign') {
  G.mode = mode;
  G.buttons = []; // no stale menu buttons live under the flight HUD
  G.routeIndex = index;
  const r = route();
  for (const gate of r.gates) gate.passed = false;
  G.plane = freshPlane(homeIsland);
  // Face the first delivery island from the start.
  const first = archipelago.islands[r.chain[1]];
  G.plane.heading = Math.atan2(first.x - G.plane.x, first.z - G.plane.z);
  G.leg = 1;
  G.phase = 'deliver';
  G.clock = mode === 'free' ? Infinity : r.timeLimit + modifiers().timeBonus;
  G.routeScore = 0;
  G.deliveries = 0;
  G.routeGates = 0;
  G.lettersThisRoute = 0;
  G.lanternsThisRoute = 0;
  G.lanternChain = 0;
  G.lanternChainUntil = 0;
  G.bestChain = 0;
  for (const lantern of archipelago.lanterns) lantern.taken = false;
  G.newPostmarks = [];
  G.lastY = G.plane.y;
  markChainGuides();
  G.screen = 'fly';
  say(mode === 'free' ? 'Free flight — gather letters, thread gates, land slow on any island.' : `Route ${index + 1} — ${r.name}. Deliver to ${first.name} Island.`, 4);
}

// The lantern chain: lanterns drifting near the current leg's line
// wear a coral ring. Threading them one after another, before the
// chain timer fades, builds the chain — each link worth more light
// and score, every fifth link a burst of evening back on the clock.
function markChainGuides() {
  const r = route();
  const a = archipelago.islands[r.chain[Math.max(0, G.leg - 1)]];
  const b = archipelago.islands[r.chain[Math.min(G.leg, r.chain.length - 1)]];
  const vx = b.x - a.x, vz = b.z - a.z;
  const len2 = vx * vx + vz * vz || 1;
  for (const lantern of archipelago.lanterns) {
    if (G.phase !== 'deliver' || lantern.taken) { lantern.chainGuide = false; continue; }
    const t = Math.max(0, Math.min(1, ((lantern.x - a.x) * vx + (lantern.z - a.z) * vz) / len2));
    const d = Math.hypot(lantern.x - (a.x + vx * t), lantern.z - (a.z + vz * t));
    lantern.chainGuide = d < 320;
  }
}

function targetIsland() {
  const r = route();
  return archipelago.islands[r.chain[Math.min(G.leg, r.chain.length - 1)]];
}

function finishRoute() {
  const r = route();
  const campaign = G.mode === 'campaign';
  if (Number.isFinite(G.clock)) G.routeScore += Math.round(G.clock) * 15;
  if (campaign) {
    G.score += G.routeScore;
    if (G.score > save.bestScore) save.bestScore = G.score;
    save.routeUnlocked = Math.max(save.routeUnlocked, Math.min(11, G.routeIndex + 1));
    if (G.routeIndex === 5) awardPostmark('half-campaign');
    if (G.routeIndex === 11) { awardPostmark('night-post'); awardPostmark('full-campaign'); }
  }
  if (G.plane.refolds === 0) awardPostmark('no-refold');
  if (G.routeGates === r.gates.length) awardPostmark('perfect-route');
  persist();
  if (campaign && G.routeIndex === 11) { sfx.win(); G.screen = 'win'; }
  else { sfx.stamp(); G.screen = 'routeDone'; }
}

function lose(reason) {
  G.loseReason = reason;
  G.screen = 'lose';
  setWind(0, false);
  sfx.crash();
}

// ---------- flight update ----------
function currentInput() {
  let turn = 0, pitch = 0;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) turn -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) turn += 1;
  if (keys.has('ArrowUp') || keys.has('KeyW')) pitch += 1;
  if (keys.has('ArrowDown') || keys.has('KeyS')) pitch -= 1;
  if (mouseSteer) {
    turn += Math.max(-1, Math.min(1, (mouseSteer.x - W / 2) / (W * 0.28)));
    pitch += Math.max(-1, Math.min(1, (H / 2 - mouseSteer.y) / (H * 0.3)));
  }
  return { turn: Math.max(-1, Math.min(1, turn)), pitch: Math.max(-1, Math.min(1, pitch)), brake: keys.has('Space') };
}

function updateFlight(dt) {
  const plane = G.plane;
  const mods = modifiers();
  const prevY = plane.y;
  stepFlight(plane, currentInput(), wind(), mods, dt);
  G.verticalSpeed = dt > 0 ? (plane.y - prevY) / dt : 0;
  G.clock -= dt;
  setWind(plane.speed, true);

  // Keep the paper world bounded: a gentle headwind at the edge.
  const bound = WORLD_SIZE / 2 + 700;
  if (Math.abs(plane.x) > bound || Math.abs(plane.z) > bound) {
    // A soft headwind turns the sheet back toward the archipelago.
    const home = Math.atan2(-plane.x, -plane.z);
    plane.heading += angleDelta(plane.heading, home) * Math.min(1, dt * 0.8);
    if (G.time > (G.boundWarnedUntil || 0)) {
      say('The evening wind turns you back to the islands.', 2.6);
      G.boundWarnedUntil = G.time + 12;
    }
  }
  plane.x = Math.max(-bound - 300, Math.min(bound + 300, plane.x));
  plane.z = Math.max(-bound - 300, Math.min(bound + 300, plane.z));
  plane.y = Math.min(950, plane.y);

  if (Number.isFinite(G.clock) && G.clock <= 0) { lose('The light went, and the post with it.'); return; }
  if (plane.y <= 4) { lose('You settled onto the paper sea. The letters got wet.'); return; }

  // Island collision: slopes are solid below their folded height.
  for (const isl of archipelago.islands) {
    const d = Math.hypot(plane.x - isl.x, plane.z - isl.z);
    if (d < isl.radius * 1.05) {
      // Ground height follows the folded profile the player sees:
      // summit plateau, then shelves down to the shore.
      const f = d / isl.radius;
      const prof = f < 0.46 ? 1 : f < 0.76 ? 1 - (f - 0.46) / 0.3 * 0.32
        : 0.68 - (f - 0.76) / 0.28 * 0.34;
      const groundY = isl.height * prof;
      const isLandingStrip = G.phase === 'land' && isl.id === targetIsland().id && d < isl.radius * 0.5;
      if (plane.y < groundY && !isLandingStrip) {
        lose(`You crumpled against ${isl.name} Island.`);
        return;
      }
    }
  }

  const r = route();
  // Wind gates: cross the ring plane inside its radius. In free
  // flight every gate on the route is live, not just the next leg.
  const gate = G.mode === 'free'
    ? r.gates.find((g) => !g.passed &&
        Math.hypot(plane.x - g.x, plane.y - g.y, plane.z - g.z) < g.radius)
    : r.gates[G.leg - 1];
  if (gate && !gate.passed) {
    const d = Math.hypot(plane.x - gate.x, plane.y - gate.y, plane.z - gate.z);
    if (d < gate.radius) {
      gate.passed = true;
      G.routeGates += 1;
      save.totalGates += 1;
      const bonus = 10 + mods.gateTime;
      G.clock += bonus;
      G.routeScore += 250;
      say(`Wind gate threaded! +${bonus}s, +250`, 2.6);
      sfx.gate();
      if (save.totalGates >= 5) awardPostmark('gate-thread');
      persist();
    }
  }

  // Loose letters.
  for (const letter of archipelago.letters) {
    if (letter.taken) continue;
    const d = Math.hypot(plane.x - letter.x, plane.y - letter.y, plane.z - letter.z);
    if (d < 60) {
      letter.taken = true;
      save.lettersGathered.push(letter.id);
      G.lettersThisRoute += 1;
      G.routeScore += 100 * mods.letterValue;
      if (G.lettersThisRoute === 1 || save.lettersGathered.length % 10 === 0)
        say(`Loose letter gathered (${save.lettersGathered.length}/144)`, 2.2);
      sfx.letter();
      if (save.lettersGathered.length >= 25) awardPostmark('letters-25');
      if (save.lettersGathered.length >= 75) awardPostmark('letters-75');
      if (save.lettersGathered.length >= 144) awardPostmark('letters-144');
      persist();
    }
  }

  // Sky lanterns: fly through one to relight the post. Lanterns
  // lit in quick succession chain: each link scores more, every
  // fifth link returns a burst of light to the clock. The coral-
  // ringed lanterns along the leg are the chain laid out for you.
  if (G.lanternChain > 0 && G.time > G.lanternChainUntil) G.lanternChain = 0;
  for (const lantern of archipelago.lanterns) {
    if (lantern.taken) continue;
    const d = Math.hypot(plane.x - lantern.x, plane.y - lantern.y, plane.z - lantern.z);
    if (d < 55) {
      const guided = lantern.chainGuide;
      lantern.taken = true;
      lantern.chainGuide = false;
      G.lanternsThisRoute += 1;
      G.lanternChain = G.time <= G.lanternChainUntil ? G.lanternChain + 1 : 1;
      G.lanternChainUntil = G.time + 7;
      G.bestChain = Math.max(G.bestChain, G.lanternChain);
      const points = (guided ? 50 : 25) + 10 * Math.min(7, G.lanternChain - 1);
      G.routeScore += points;
      if (Number.isFinite(G.clock)) G.clock += 1;
      if (G.lanternChain % 5 === 0) {
        if (Number.isFinite(G.clock)) G.clock += 4;
        say(`Lantern chain ×${G.lanternChain}! +4s of evening back`, 2.6);
      } else if (G.lanternChain >= 3) {
        say(`Lantern chain ×${G.lanternChain} — keep threading! +${points}`, 2);
      } else if (G.lanternsThisRoute === 1) {
        say('Sky lantern lit — chain them for more light', 2.2);
      }
      sfx.letter();
    }
  }

  if (G.mode === 'free') {
    // Land slow and low over any island summit to end free flight.
    for (const isl of archipelago.islands) {
      const d = Math.hypot(plane.x - isl.x, plane.z - isl.z);
      if (d < isl.radius * 0.5 && plane.y <= isl.height + 40 && plane.speed <= 48) {
        G.routeScore += 500;
        say(`A soft paper landing on ${isl.name} Island.`, 3);
        finishRoute();
        return;
      }
    }
    return;
  }
  const target = targetIsland();
  const distTarget = Math.hypot(plane.x - target.x, plane.z - target.z);
  if (G.phase === 'deliver') {
    // Delivery: pass over the island inside the beacon's height band.
    if (distTarget < target.radius * 0.95 && plane.y < target.height + 300 && plane.y > target.height - 40) {
      G.deliveries += 1;
      save.totalDeliveries += 1;
      G.routeScore += 1000;
      awardPostmark('first-delivery');
      if (plane.foldTarget === 1) awardPostmark('dart-delivery');
      sfx.deliver();
      if (G.leg >= r.chain.length - 1) {
        G.phase = 'land';
        markChainGuides();
        say(`Last parcel delivered to ${target.name}. Land on the paper strip — slow and low.`, 4.5);
      } else {
        G.leg += 1;
        markChainGuides();
        say(`Delivered to ${target.name}! Next: ${targetIsland().name} Island.`, 3.4);
      }
      persist();
    }
  } else if (G.phase === 'land') {
    const stripY = target.height + 6;
    if (distTarget < target.radius * 0.7 && plane.y <= stripY + 34) {
      if (plane.speed <= 48) {
        if (plane.foldTarget === 2) awardPostmark('kite-landing');
        G.routeScore += 500;
        say('A soft paper landing.', 3);
        finishRoute();
      } else if (plane.y <= stripY + 8) {
        lose('Too fast for the paper strip — you tore through it.');
      } else {
        say('Too fast to land — brake (Space) or refold to Kite.', 2.4);
      }
    }
  }
}

// ---------- camera & scene ----------
function flightCamera() {
  const p = G.plane;
  const back = 150, up = 52;
  return makeCamera(
    p.x - Math.sin(p.heading) * back,
    p.y + up,
    p.z - Math.cos(p.heading) * back,
    p.heading,
    -0.16 + p.pitch * 0.35,
  );
}
function titleCamera() {
  const a = G.titleOrbit;
  const cx = homeIsland.x + Math.cos(a) * 1500;
  const cz = homeIsland.z + Math.sin(a) * 1500;
  return makeCamera(cx, homeIsland.height + 420, cz, Math.atan2(homeIsland.x - cx, homeIsland.z - cz), -0.14);
}

function drawScene(cam, pal, showPlane) {
  drawSky(ctx, W, H, pal, cam, G.time);
  drawSea(ctx, W, H, pal, cam, G.time);
  const sorted = [...archipelago.islands]
    .sort((a, b) => Math.hypot(b.x - cam.x, b.z - cam.z) - Math.hypot(a.x - cam.x, a.z - cam.z));
  const target = (G.screen === 'fly' || G.screen === 'pause')
    ? (G.mode === 'free' ? homeIsland : targetIsland()) : null;
  for (const isl of sorted) {
    drawIsland(ctx, W, H, pal, cam, isl, {
      beacon: target && isl.id === target.id,
      runway: target && isl.id === target.id && G.phase === 'land',
      time: G.time,
    });
  }
  for (const boat of archipelago.boats) drawBoat(ctx, W, H, pal, cam, boat, archipelago.islands[boat.island], G.time);
  // Painter's order for the floating layer: far lanterns and clouds
  // first, so a distant bank never paints over a near island glow.
  const byDepth = (a, b) =>
    Math.hypot(b.x - cam.x, b.z - cam.z) - Math.hypot(a.x - cam.x, a.z - cam.z);
  for (const lantern of [...archipelago.lanterns].sort(byDepth)) drawLantern(ctx, W, H, pal, cam, lantern, G.time);
  for (const cloud of [...archipelago.clouds].sort(byDepth)) drawCloud(ctx, W, H, pal, cam, cloud);
  for (const bird of archipelago.birds) drawBird(ctx, W, H, pal, cam, bird, archipelago.islands[bird.island], G.time);
  // Gates and letters draw over clouds: the objective stays readable.
  if (G.screen === 'fly' || G.screen === 'pause') {
    const r = route();
    r.gates.forEach((gate, i) => drawGate(ctx, W, H, cam, gate, G.time, G.mode === 'free' || (i === G.leg - 1 && G.phase === 'deliver')));
    for (const letter of archipelago.letters) drawLetter(ctx, W, H, cam, letter, G.time);
  }
  if (showPlane) drawPaperPlane(ctx, W, H, pal, G.plane, G.time);
}

// ---------- screens ----------
function drawTitle(pal) {
  drawScene(titleCamera(), pal, false);
  // A hero plane sweeping across the sun, folded as a Glider.
  const hero = { ...G.plane, foldFrom: 0, foldTarget: 0, foldBlend: 1, roll: -0.3 + Math.sin(G.time * 0.6) * 0.14, pitch: 0.05, flutter: G.time * 6, speed: 40 };
  ctx.save();
  ctx.translate(W * 0.30, -H * 0.10);
  drawPaperPlane(ctx, W, H, pal, hero, G.time, 1.12);
  ctx.restore();
  // A dotted trail of evening letters curving behind the hero plane.
  ctx.save();
  for (let i = 0; i < 7; i++) {
    const tx = W * 0.80 - i * 46, ty = H * 0.66 + Math.sin(i * 0.9 + G.time * 1.4) * 10 + i * 7;
    ctx.save(); ctx.translate(tx, ty); ctx.rotate(Math.sin(G.time * 1.2 + i) * 0.4);
    const es = 11 - i * 0.9;
    ctx.globalAlpha = 0.95 - i * 0.11;
    ctx.fillStyle = '#fff6e8'; ctx.fillRect(-es, -es * 0.66, es * 2, es * 1.32);
    ctx.strokeStyle = 'rgba(58,43,79,0.55)'; ctx.lineWidth = 1; ctx.strokeRect(-es, -es * 0.66, es * 2, es * 1.32);
    ctx.beginPath(); ctx.moveTo(-es, -es * 0.66); ctx.lineTo(0, es * 0.1); ctx.lineTo(es, -es * 0.66); ctx.stroke();
    ctx.fillStyle = '#d94f43'; ctx.fillRect(es * 0.55, -es * 0.55, es * 0.34, es * 0.4);
    ctx.restore();
  }
  ctx.restore(); ctx.globalAlpha = 1;

  const left = Math.max(48, W * 0.055);
  text(ctx, 'FOLDED SKY', left, H * 0.16, Math.min(96, W * 0.082), CREAM, 'left', FONT_DISPLAY, 700);
  text(ctx, 'Paper post over the origami archipelago', left + 4, H * 0.16 + 58, 23, GOLD, 'left', FONT_DISPLAY, 400);
  text(ctx, 'Refold your wings mid-air — Glider, Dart or Kite — and carry', left + 4, H * 0.16 + 92, 17, 'rgba(255,246,232,0.92)');
  text(ctx, 'the evening letters home before the light goes.', left + 4, H * 0.16 + 116, 17, 'rgba(255,246,232,0.92)');

  G.buttons = [];
  const bw = 340;
  let by = H * 0.47;
  const nextRoute = Math.min(save.routeUnlocked, 11);
  G.buttons.push({ ...menuButton(ctx, left, by, bw, save.routeUnlocked > 0 ? `Continue — Route ${nextRoute + 1}` : 'Begin the Evening Post', 'ENTER', true), action: 'brief' });
  by += 66;
  G.buttons.push({ ...menuButton(ctx, left, by, bw, 'How to Fly', 'H'), action: 'how' });
  by += 66;
  G.buttons.push({ ...menuButton(ctx, left, by, bw, `Logbook — ${save.postmarks.length}/12 postmarks`, 'L'), action: 'logbook' });
  by += 62;
  const half = (bw - 12) / 2;
  G.buttons.push({ ...menuButton(ctx, left, by, half, 'Free Flight', 'F'), action: 'free' });
  G.buttons.push({ ...menuButton(ctx, left + half + 12, by, half, 'Daily Post', 'D'), action: 'daily' });

  // The scale of the game, readable at a glance — all of it real.
  const chips = [
    [432, 'SKY LANTERNS'], [144, 'LETTERS'], [36, 'ISLANDS'],
    [48, 'WIND GATES'], [72, 'PAPER BIRDS'], [36, 'PAPER BOATS'],
    [12, 'POSTMASTERS'],
  ];
  const chipW = 118, gap = 12;
  let cx = left;
  const cy = H - 108;
  for (const [value, label] of chips) {
    if (cx + chipW > W - 24) break;
    statChip(ctx, cx, cy, value, label);
    cx += chipW + gap;
  }
  text(ctx, `12 routes · 9 upgrades · 12 postmarks · 96 clouds · Best score ${save.bestScore.toLocaleString()} · Letters ${save.lettersGathered.length}/144 · M ${isMuted() ? 'unmute' : 'mute'}`,
    left + 2, H - 26, 14, 'rgba(255,246,232,0.8)');
}

function drawBrief(pal) {
  drawScene(titleCamera(), pal, false);
  const r = route();
  const pw = Math.min(980, W - 80), ph = Math.min(560, H - 90);
  const x0 = (W - pw) / 2, y0 = (H - ph) / 2;
  // The briefing is a postcard: cream paper, dashed stamp corner.
  ctx.beginPath(); ctx.roundRect(x0, y0, pw, ph, 18);
  ctx.fillStyle = 'rgba(255,246,232,0.97)'; ctx.fill();
  ctx.strokeStyle = 'rgba(58,43,79,0.35)'; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, `${G.mode === 'daily' ? 'DAILY POST · ' : ''}ROUTE ${r.index + 1} OF 12 · ${r.letters} PARCELS · ${r.gates.length} WIND GATES`, W / 2, y0 + 40, 15, CORAL, 'center');
  text(ctx, r.name, W / 2, y0 + 86, 52, INK, 'center', FONT_DISPLAY, 700);
  const chainNames = r.chain.map((id) => archipelago.islands[id].name).join('  →  ');
  text(ctx, chainNames, W / 2, y0 + 128, 17, 'rgba(58,43,79,0.85)', 'center');

  // Chart: the archipelago from above, route inked in coral.
  const chartX = x0 + 44, chartY = y0 + 140, chartS = Math.min(228, ph - 336);
  ctx.beginPath(); ctx.roundRect(chartX, chartY, chartS, chartS, 12);
  ctx.fillStyle = '#dcefe9'; ctx.fill();
  ctx.strokeStyle = 'rgba(58,43,79,0.3)'; ctx.stroke();
  const toChart = (isl) => ({
    x: chartX + ((isl.x + WORLD_SIZE / 2) / WORLD_SIZE) * chartS,
    y: chartY + chartS - ((isl.z + WORLD_SIZE / 2) / WORLD_SIZE) * chartS,
  });
  for (const isl of archipelago.islands) {
    const p = toChart(isl);
    ctx.beginPath(); ctx.arc(p.x, p.y, 3 + isl.radius / 90, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(127,174,90,0.75)'; ctx.fill();
  }
  ctx.beginPath();
  r.chain.forEach((id, i) => {
    const p = toChart(archipelago.islands[id]);
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  });
  ctx.strokeStyle = CORAL; ctx.lineWidth = 2.6; ctx.setLineDash([7, 6]); ctx.stroke(); ctx.setLineDash([]);
  // Chart labels get a cream pill and collision-free placement:
  // each label tries offsets around its dot and takes the first
  // that stays inside the chart and clears earlier labels and
  // route dots, so close stops never print over each other.
  const placedLabels = [];
  const routeDots = r.chain.map((id) => toChart(archipelago.islands[id]));
  r.chain.forEach((id, i) => {
    const p = routeDots[i];
    ctx.beginPath(); ctx.arc(p.x, p.y, i === 0 ? 7 : 6, 0, Math.PI * 2);
    ctx.fillStyle = i === 0 ? INK : CORAL; ctx.fill();
    ctx.strokeStyle = '#fff6e8'; ctx.lineWidth = 2; ctx.stroke();
    const label = i === 0 ? 'POST' : `${i} ${archipelago.islands[id].name}`;
    const lw = label.length * 6.4 + 12, lh = 17;
    const offsets = [[0, -20], [0, 24], [-lw / 2 - 12, -6], [lw / 2 + 12, -6],
      [-lw / 2 - 10, 18], [lw / 2 + 10, 18], [0, -40], [0, 44],
      [-lw / 2 - 14, -30], [lw / 2 + 14, -30], [-lw / 2 - 14, 40], [lw / 2 + 14, 40],
      [0, -62], [0, 66], [-lw / 2 - 30, -52], [lw / 2 + 30, 58]];
    // Score every candidate: overlap area with placed labels is
    // the heavy cost, covering another stop's dot the lighter
    // one, distance from the dot the tie-break. The best score
    // wins, so crowded charts spread labels instead of stacking.
    let box = null, bestScore = Infinity;
    for (const [ox, oy] of offsets) {
      const cx = Math.max(chartX + lw / 2 + 3, Math.min(chartX + chartS - lw / 2 - 3, p.x + ox));
      const cy = Math.max(chartY + lh / 2 + 3, Math.min(chartY + chartS - lh / 2 - 3, p.y + oy));
      const cand = { x: cx - lw / 2, y: cy - lh / 2, w: lw, h: lh, cx, cy };
      let score = Math.hypot(cx - p.x, cy - p.y) * 0.6;
      for (const b of placedLabels) {
        const ow = Math.min(cand.x + cand.w, b.x + b.w) - Math.max(cand.x, b.x);
        const oh = Math.min(cand.y + cand.h, b.y + b.h) - Math.max(cand.y, b.y);
        if (ow > -3 && oh > -3) score += 400 + Math.max(0, ow) * Math.max(0, oh) * 4;
      }
      routeDots.forEach((d, j) => {
        if (j !== i && d.x > cand.x - 8 && d.x < cand.x + cand.w + 8 &&
          d.y > cand.y - 8 && d.y < cand.y + cand.h + 8) score += 160;
      });
      if (score < bestScore) { bestScore = score; box = cand; }
    }
    placedLabels.push(box);
    ctx.beginPath(); ctx.roundRect(box.x, box.y, box.w, box.h, 8);
    ctx.fillStyle = 'rgba(255,246,232,0.92)'; ctx.fill();
    ctx.strokeStyle = 'rgba(58,43,79,0.28)'; ctx.lineWidth = 1; ctx.stroke();
    text(ctx, label, box.cx, box.cy + 4, 11, INK, 'center');
  });

  // Route facts + the three folds, as a fold diagram on paper.
  const fx = chartX + chartS + 44;
  let fy = chartY + 6;
  const facts = [
    ['Distance', `${(r.distance / 1000).toFixed(1)} km of paper sea`],
    ['Light left', `${r.timeLimit + modifiers().timeBonus} seconds`],
    ['Wind', `${Math.round(r.windSpeed * 3.6)} km/h across the route`],
    ['Sky', r.dusk < 0.33 ? 'Sunset' : r.dusk < 0.72 ? 'Violet dusk' : 'Paper night'],
  ];
  for (const [k, v] of facts) {
    text(ctx, k.toUpperCase(), fx, fy, 12, CORAL);
    text(ctx, v, fx, fy + 21, 19, INK, 'left', FONT_DISPLAY, 700);
    fy += 39;
  }
  fy += 2;
  text(ctx, 'REFOLD IN MID-AIR', fx, fy, 12, CORAL); fy += 20;
  for (const fold of FOLDS) {
    keyCap(ctx, fold.key, fx + 14, fy);
    text(ctx, `${fold.name} — ${fold.blurb}`, fx + 38, fy, 15.5, INK);
    fy += 22;
  }
  drawPostmark(ctx, x0 + pw - 92, y0 + 92, 56, archipelago.islands[r.chain[r.chain.length - 1]].name.toUpperCase(), 'EVENING POST');
  const sender = SENDERS[r.index];
  ctx.beginPath(); ctx.roundRect(x0 + 44, y0 + ph - 172, pw - 88, 82, 12);
  ctx.fillStyle = 'rgba(58,43,79,0.08)'; ctx.fill();
  drawPostmasterPortrait(ctx, x0 + 96, y0 + ph - 131, 38, r.index);
  text(ctx, sender[0], x0 + 152, y0 + ph - 146, 15, CORAL);
  text(ctx, `“${sender[1]}”`, x0 + 152, y0 + ph - 116, 20, INK, 'left', FONT_DISPLAY, 400);

  G.buttons = [{ ...menuButton(ctx, W / 2 - 170, y0 + ph - 76, 340, 'Take Off', 'ENTER', true), action: 'takeoff' }];
  text(ctx, 'Esc — back to title', W / 2, y0 + ph - 14, 13, 'rgba(58,43,79,0.65)', 'center');
}

function drawFlyHud(pal) {
  G.buttons = [];
  const r = route();
  const target = G.mode === 'free' ? homeIsland : targetIsland();
  drawCompass(ctx, W, G.plane);
  drawWind(ctx, W, wind(), G.plane);
  drawInstruments(ctx, W, H, G.plane, G.verticalSpeed);
  drawFoldDiagram(ctx, W, H, G.plane);

  // Route card, top-left.
  panel(ctx, 22, 14, 300, 132);
  text(ctx, G.mode === 'free' ? 'FREE FLIGHT' : `${G.mode === 'daily' ? 'DAILY POST · ' : ''}ROUTE ${r.index + 1} · ${r.name.toUpperCase()}`, 40, 36, 14, GOLD);
  const objective = G.mode === 'free' ? 'Gather letters · land on any island'
    : G.phase === 'land' ? `Land on ${target.name} Island`
    : `Deliver to ${target.name} Island (${G.deliveries}/${r.letters})`;
  text(ctx, objective, 40, 62, 18, CREAM, 'left', FONT_DISPLAY, 700);
  const clockDanger = G.clock < 20 && Math.floor(G.time * 2.4) % 2 === 0;
  text(ctx, Number.isFinite(G.clock) ? `Light left ${Math.max(0, Math.ceil(G.clock))}s` : `${save.lettersGathered.length}/144 letters`, 40, 90, 16, clockDanger ? '#ff9d8a' : 'rgba(255,246,232,0.9)');
  text(ctx, `Score ${G.score + G.routeScore}`, 196, 90, 16, 'rgba(255,246,232,0.9)');
  // Lantern chain: count, best, and the fading timer bar.
  const chainLeft = Math.max(0, G.lanternChainUntil - G.time);
  text(ctx, G.lanternChain > 0 ? `Lantern chain ×${G.lanternChain}` : `Lanterns ${G.lanternsThisRoute} · best chain ×${G.bestChain}`,
    40, 116, 15, G.lanternChain >= 3 ? '#ffb37a' : 'rgba(255,246,232,0.85)');
  if (G.lanternChain > 0) {
    ctx.beginPath(); ctx.roundRect(196, 108, 104, 7, 3.5);
    ctx.fillStyle = 'rgba(255,246,232,0.22)'; ctx.fill();
    ctx.beginPath(); ctx.roundRect(196, 108, 104 * Math.min(1, chainLeft / 7), 7, 3.5);
    ctx.fillStyle = '#ffc94d'; ctx.fill();
  }

  // Target marker projected on the island, with distance.
  const cam = flightCamera();
  const tp = project(cam, W, H, target.x, target.height + 150, target.z);
  const dist = Math.round(Math.hypot(G.plane.x - target.x, G.plane.z - target.z));
  if (tp && tp.x > -80 && tp.x < W + 80 && tp.y > 0 && tp.y < H) {
    ctx.beginPath();
    ctx.moveTo(tp.x, tp.y - 16); ctx.lineTo(tp.x + 11, tp.y); ctx.lineTo(tp.x, tp.y + 16); ctx.lineTo(tp.x - 11, tp.y);
    ctx.closePath(); ctx.fillStyle = GOLD; ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.font = `700 15px ${FONT_UI}`;
    const lw = ctx.measureText(`${target.name} · ${dist}m`).width + 26;
    panel(ctx, tp.x - lw / 2, tp.y - 74, lw, 30, 'rgba(38,28,58,0.82)', 'rgba(255,201,77,0.7)');
    text(ctx, `${target.name} · ${dist}m`, tp.x, tp.y - 58, 15, CREAM, 'center');
  } else {
    // Off-screen: an edge arrow pointing the way.
    const bearing = Math.atan2(target.x - G.plane.x, target.z - G.plane.z);
    const rel = angleDelta(G.plane.heading, bearing);
    const ex = W / 2 + Math.sin(rel) * (W * 0.38);
    const ey = H * 0.3 - Math.cos(rel) * 40;
    ctx.save(); ctx.translate(ex, ey); ctx.rotate(rel);
    ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(13, 12); ctx.lineTo(0, 5); ctx.lineTo(-13, 12);
    ctx.closePath(); ctx.fillStyle = GOLD; ctx.fill(); ctx.restore();
    text(ctx, `${target.name} · ${dist}m`, ex, ey + 34, 15, CREAM, 'center');
  }

  if (G.message && G.time < G.messageUntil) {
    ctx.font = `700 19px ${FONT_UI}`;
    const mw = ctx.measureText(G.message).width + 44;
    panel(ctx, W / 2 - mw / 2, H * 0.16, mw, 46, 'rgba(38,28,58,0.82)', 'rgba(255,201,77,0.6)');
    text(ctx, G.message, W / 2, H * 0.16 + 24, 19, CREAM, 'center');
  }
  panel(ctx, W / 2 - 252, H - 34, 504, 26, 'rgba(38,28,58,0.62)', 'rgba(255,246,232,0.25)');
  text(ctx, '←→ steer · ↑↓ pitch · 1/2/3 refold · Space brake · P pause', W / 2, H - 20, 13, 'rgba(255,246,232,0.9)', 'center');
}

function drawRouteDone(pal, campaignWin) {
  drawScene(titleCamera(), pal, false);
  const r = route();
  const pw = Math.min(760, W - 80), ph = 520;
  const x0 = (W - pw) / 2, y0 = (H - ph) / 2;
  ctx.beginPath(); ctx.roundRect(x0, y0, pw, ph, 18);
  ctx.fillStyle = 'rgba(255,246,232,0.97)'; ctx.fill();
  ctx.strokeStyle = 'rgba(58,43,79,0.35)'; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, campaignWin ? 'THE LAST LIGHT IS HOME'
    : G.mode === 'free' ? 'FREE FLIGHT · LANDED'
    : G.mode === 'daily' ? `DAILY POST · ROUTE ${r.index + 1} COMPLETE`
    : `ROUTE ${r.index + 1} COMPLETE`, W / 2, y0 + 52, 16, CORAL, 'center');
  text(ctx, campaignWin ? 'Folded Sky' : G.mode === 'free' ? 'Home by Lantern Light' : r.name, W / 2, y0 + 104, 54, INK, 'center', FONT_DISPLAY, 700);
  const lines = G.mode === 'free' ? [
    [`Loose letters gathered`, `${G.lettersThisRoute}  (${save.lettersGathered.length}/144 in all)`],
    [`Wind gates threaded`, `${G.routeGates}/${r.gates.length}`],
    [`Sky lanterns lit`, `${G.lanternsThisRoute} of 432 · best chain ×${G.bestChain}`],
    [`Refolds`, `${G.plane.refolds}`],
    [`Free flight score`, `${G.routeScore.toLocaleString()}`],
  ] : [
    [`Parcels delivered`, `${G.deliveries}/${r.letters}`],
    [`Wind gates threaded`, `${G.routeGates}/${r.gates.length}`],
    [`Loose letters gathered`, `${G.lettersThisRoute}  (${save.lettersGathered.length}/144 in all)`],
    [`Sky lanterns lit`, `${G.lanternsThisRoute} of 432 · best chain ×${G.bestChain}`],
    [`Refolds`, `${G.plane.refolds}`],
    [`Route score`, `${G.routeScore.toLocaleString()}`],
    G.mode === 'daily'
      ? [`Daily score`, `${G.routeScore.toLocaleString()}`]
      : [`Campaign score`, `${G.score.toLocaleString()}  ·  best ${Math.max(save.bestScore, G.score).toLocaleString()}`],
  ];
  let ly = y0 + 168;
  for (const [k, v] of lines) {
    text(ctx, k, x0 + 70, ly, 17, 'rgba(58,43,79,0.8)');
    text(ctx, v, x0 + pw - 70, ly, 17, INK, 'right', FONT_UI, 700);
    ly += 33;
  }
  if (G.newPostmarks.length) {
    text(ctx, `New postmark: ${G.newPostmarks.map((p) => p.name).join(' · ')}`, W / 2, ly + 8, 16, CORAL, 'center');
  }
  drawPostmark(ctx, x0 + pw - 96, y0 + 92, 52,
    archipelago.islands[r.chain[r.chain.length - 1]].name.toUpperCase(), 'DELIVERED');
  drawPostmasterPortrait(ctx, x0 + 92, y0 + 88, 42, r.index);
  G.buttons = [];
  if (campaignWin) {
    G.buttons.push({ ...menuButton(ctx, W / 2 - 170, y0 + ph - 84, 340, 'Fly the Post Again', 'ENTER', true), action: 'restart' });
  } else if (G.mode !== 'campaign') {
    G.buttons.push({ ...menuButton(ctx, W / 2 - 170, y0 + ph - 84, 340, 'Back to Title', 'ENTER', true), action: 'title' });
  } else {
    G.buttons.push({ ...menuButton(ctx, W / 2 - 170, y0 + ph - 84, 340, 'Choose a Paper Upgrade', 'ENTER', true), action: 'upgrade' });
  }
}

function drawUpgrade(pal) {
  drawScene(titleCamera(), pal, false);
  text(ctx, 'FOLD SOMETHING NEW IN', W / 2, H * 0.16, 17, GOLD, 'center');
  text(ctx, 'Choose one paper upgrade', W / 2, H * 0.16 + 48, 46, CREAM, 'center', FONT_DISPLAY, 700);
  if (!G.upgradeChoices.length) {
    const pool = UPGRADES.filter((u) => !save.upgrades.includes(u.id));
    // Deterministic rotation by route: every unowned upgrade
    // reaches the table, no biased shuffle, no dead choices.
    const start = (G.routeIndex * 3) % Math.max(1, pool.length);
    G.upgradeChoices = [0, 1, 2].map((i) => pool[(start + i) % pool.length]).filter(Boolean);
  }
  G.buttons = [];
  const cardW = Math.min(300, (W - 160) / 3), cardH = 250;
  const totalW = cardW * 3 + 36;
  G.upgradeChoices.forEach((up, i) => {
    const x = (W - totalW) / 2 + i * (cardW + 18);
    const y = H * 0.36;
    ctx.beginPath(); ctx.roundRect(x, y, cardW, cardH, 16);
    ctx.fillStyle = 'rgba(255,246,232,0.97)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,201,77,0.8)'; ctx.lineWidth = 2.4; ctx.stroke();
    // Folded corner.
    ctx.beginPath();
    ctx.moveTo(x + cardW - 44, y); ctx.lineTo(x + cardW, y + 44); ctx.lineTo(x + cardW - 44, y + 44);
    ctx.closePath(); ctx.fillStyle = 'rgba(217,79,67,0.25)'; ctx.fill();
    text(ctx, up.name, x + cardW / 2, y + 74, 25, INK, 'center', FONT_DISPLAY, 700);
    text(ctx, up.text, x + cardW / 2, y + 122, 16.5, 'rgba(58,43,79,0.85)', 'center');
    keyCap(ctx, String(i + 1), x + cardW / 2, y + cardH - 42);
    G.buttons.push({ x, y, w: cardW, h: cardH, action: `upgrade-${i}` });
  });
  text(ctx, 'It stays folded in for every route to come.', W / 2, H * 0.36 + cardH + 44, 15, 'rgba(255,246,232,0.85)', 'center');
}

function drawLose(pal) {
  drawScene(flightCamera(), pal, false);
  ctx.fillStyle = 'rgba(20,14,38,0.55)';
  ctx.fillRect(0, 0, W, H);
  text(ctx, 'THE POST IS LATE', W / 2, H * 0.3, 17, GOLD, 'center');
  text(ctx, 'Crumpled', W / 2, H * 0.3 + 56, 64, CREAM, 'center', FONT_DISPLAY, 700);
  text(ctx, G.loseReason, W / 2, H * 0.3 + 112, 19, 'rgba(255,246,232,0.92)', 'center');
  text(ctx, `Delivered ${G.deliveries} of ${route().letters} parcels · ${G.routeGates} gates · score ${G.score + G.routeScore}`,
    W / 2, H * 0.3 + 148, 16, 'rgba(255,246,232,0.8)', 'center');
  G.buttons = [
    { ...menuButton(ctx, W / 2 - 170, H * 0.58, 340, 'Smooth the Paper, Retry', 'ENTER', true), action: 'retry' },
    { ...menuButton(ctx, W / 2 - 170, H * 0.58 + 68, 340, 'Back to Title', 'ESC'), action: 'title' },
  ];
}

function drawHow(pal) {
  drawScene(titleCamera(), pal, false);
  const pw = Math.min(820, W - 80), ph = Math.min(580, H - 80);
  const x0 = (W - pw) / 2, y0 = (H - ph) / 2;
  ctx.beginPath(); ctx.roundRect(x0, y0, pw, ph, 18);
  ctx.fillStyle = 'rgba(255,246,232,0.97)'; ctx.fill();
  ctx.strokeStyle = 'rgba(58,43,79,0.35)'; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, 'HOW TO FLY THE POST', W / 2, y0 + 48, 34, INK, 'center', FONT_DISPLAY, 700);
  const rows = [
    ['← →  or  A D', 'Bank and turn. Hold the mouse to steer instead.'],
    ['↑ ↓  or  W S', 'Pitch up and down. Diving trades height for speed.'],
    ['1 · GLIDER', 'Broad wings, strong lift, wide turns. Climb and cruise.'],
    ['2 · DART', 'Narrow and fast, weak lift. Dive through gates, chase the clock.'],
    ['3 · KITE', 'Upright wings, sharp turns, holds in crosswind. Land as a Kite.'],
    ['SPACE', 'Paper air-brake. Slow down for the landing strip.'],
    ['DELIVER', 'Fly over the beacon island, inside the light, to drop a parcel.'],
    ['WIND GATES', 'Thread the golden rings for +10 seconds and 250 points.'],
    ['LAND', 'After the last parcel, touch the paper strip slow and low.'],
    ['LANTERN CHAIN', 'Chain coral-ringed lanterns fast: every 5th link returns +4s.'],
  ];
  let ry = y0 + 100;
  for (const [k, v] of rows) {
    text(ctx, k, x0 + 56, ry, 16, CORAL);
    text(ctx, v, x0 + 238, ry, 16, INK);
    ry += 37;
  }
  text(ctx, 'Gather the 144 loose letters drifting over the islands. Earn all 12 postmarks.', W / 2, ry + 14, 15, 'rgba(58,43,79,0.75)', 'center');
  G.buttons = [{ ...menuButton(ctx, W / 2 - 140, y0 + ph - 76, 280, 'Back', 'ESC', true), action: 'title' }];
}

function drawLogbook(pal) {
  drawScene(titleCamera(), pal, false);
  const pw = Math.min(900, W - 80), ph = Math.min(580, H - 80);
  const x0 = (W - pw) / 2, y0 = (H - ph) / 2;
  ctx.beginPath(); ctx.roundRect(x0, y0, pw, ph, 18);
  ctx.fillStyle = 'rgba(255,246,232,0.97)'; ctx.fill();
  ctx.strokeStyle = 'rgba(58,43,79,0.35)'; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, 'THE POST LOGBOOK', W / 2, y0 + 48, 34, INK, 'center', FONT_DISPLAY, 700);
  text(ctx, `${save.postmarks.length} of 12 postmarks · ${save.lettersGathered.length}/144 letters · best score ${save.bestScore.toLocaleString()}`,
    W / 2, y0 + 86, 16, 'rgba(58,43,79,0.8)', 'center');
  POSTMARKS.forEach((mark, i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const cx = x0 + pw * (0.2 + col * 0.3);
    const cy = y0 + 168 + row * 104;
    const earned = save.postmarks.includes(mark.id);
    drawPostmark(ctx, cx, cy, 42, earned ? '★' : '·', '', earned ? CORAL : 'rgba(58,43,79,0.3)');
    text(ctx, mark.name, cx, cy + 58, 15, earned ? INK : 'rgba(58,43,79,0.5)', 'center');
    text(ctx, mark.hint, cx, cy + 78, 12, 'rgba(58,43,79,0.6)', 'center');
  });
  G.buttons = [{ ...menuButton(ctx, W / 2 - 140, y0 + ph - 72, 280, 'Back', 'ESC', true), action: 'title' }];
}

function drawPause(pal) {
  drawScene(flightCamera(), pal, true);
  drawFlyHud(pal);
  ctx.fillStyle = 'rgba(20,14,38,0.55)';
  ctx.fillRect(0, 0, W, H);
  text(ctx, 'HELD IN THE WIND', W / 2, H * 0.34, 48, CREAM, 'center', FONT_DISPLAY, 700);
  G.buttons = [
    { ...menuButton(ctx, W / 2 - 170, H * 0.46, 340, 'Keep Flying', 'P', true), action: 'resume' },
    { ...menuButton(ctx, W / 2 - 170, H * 0.46 + 68, 340, 'Restart Route', 'R'), action: 'retry' },
    { ...menuButton(ctx, W / 2 - 170, H * 0.46 + 136, 340, 'Abandon Route', 'ESC'), action: 'title' },
  ];
}

// ---------- actions & input ----------
function doAction(action) {
  ensureAudio();
  sfx.click();
  if (action === 'brief') { G.mode = 'campaign'; G.routeIndex = Math.min(save.routeUnlocked, 11); G.screen = 'brief'; }
  else if (action === 'takeoff') startRoute(G.routeIndex, G.mode === 'daily' ? 'daily' : 'campaign');
  else if (action === 'free') startRoute(G.routeIndex, 'free');
  else if (action === 'daily') { const now = new Date(); const day = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 86400000); G.routeIndex = day % 12; G.mode = 'daily'; G.screen = 'brief'; }
  else if (action === 'retry') startRoute(G.routeIndex, G.mode);
  else if (action === 'title') { G.mode = 'campaign'; G.screen = 'title'; setWind(0, false); }
  else if (action === 'how') G.screen = 'how';
  else if (action === 'logbook') G.screen = 'logbook';
  else if (action === 'resume') G.screen = 'fly';
  else if (action === 'restart') { G.mode = 'campaign'; G.score = 0; G.routeIndex = 0; G.screen = 'brief'; }
  else if (action === 'upgrade') {
    // All nine upgrades folded in: straight to the next briefing.
    if (UPGRADES.every((u) => save.upgrades.includes(u.id))) {
      G.routeIndex = Math.min(11, G.routeIndex + 1); G.screen = 'brief';
    } else { G.upgradeChoices = []; G.screen = 'upgrade'; }
  }
  else if (action.startsWith('upgrade-')) {
    const pick = G.upgradeChoices[Number(action.slice(8))];
    if (pick && !save.upgrades.includes(pick.id)) save.upgrades.push(pick.id);
    G.upgradeChoices = [];
    persist();
    G.routeIndex = Math.min(11, G.routeIndex + 1);
    G.screen = 'brief';
  }
}

window.addEventListener('keydown', (event) => {
  ensureAudio();
  const code = event.code;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(code)) event.preventDefault();
  keys.add(code);
  if (code === 'KeyM') { toggleMute(); return; }

  if (G.screen === 'fly') {
    if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3') {
      const index = Number(code.slice(5)) - 1;
      if (refold(G.plane, index)) {
        sfx.refold();
        say(`Refolded — ${FOLDS[index].name}. ${FOLDS[index].blurb}.`, 2.2);
      }
    }
    if (code === 'KeyP' || code === 'Escape') { G.screen = 'pause'; setWind(0, false); }
  } else if (G.screen === 'pause') {
    if (code === 'KeyP' || code === 'Enter') G.screen = 'fly';
    else if (code === 'KeyR') startRoute(G.routeIndex, G.mode);
    else if (code === 'Escape') { G.screen = 'title'; setWind(0, false); }
  } else if (G.screen === 'title') {
    if (code === 'Enter') doAction('brief');
    else if (code === 'KeyH') G.screen = 'how';
    else if (code === 'KeyL') G.screen = 'logbook';
    else if (code === 'KeyF') doAction('free');
    else if (code === 'KeyD') doAction('daily');
  } else if (G.screen === 'brief') {
    if (code === 'Enter') startRoute(G.routeIndex, G.mode === 'daily' ? 'daily' : 'campaign');
    else if (code === 'Escape') G.screen = 'title';
  } else if (G.screen === 'routeDone' || G.screen === 'win') {
    if (code === 'Enter') doAction(G.screen === 'win' ? 'restart' : G.mode !== 'campaign' ? 'title' : 'upgrade');
  } else if (G.screen === 'upgrade') {
    if (['Digit1', 'Digit2', 'Digit3'].includes(code)) doAction(`upgrade-${Number(code.slice(5)) - 1}`);
  } else if (G.screen === 'lose') {
    if (code === 'Enter') startRoute(G.routeIndex, G.mode);
    else if (code === 'Escape') G.screen = 'title';
  } else if (G.screen === 'how' || G.screen === 'logbook') {
    if (code === 'Escape' || code === 'Enter') G.screen = 'title';
  }
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => {
  keys.clear(); mouseSteer = null;
  if (G.screen === 'fly') { G.screen = 'pause'; setWind(0, false); }
});
canvas.addEventListener('pointerdown', (event) => {
  ensureAudio();
  const rect = canvas.getBoundingClientRect();
  const mx = event.clientX - rect.left, my = event.clientY - rect.top;
  for (const button of G.buttons) {
    if (mx >= button.x && mx <= button.x + button.w && my >= button.y && my <= button.y + button.h) {
      doAction(button.action);
      return;
    }
  }
  if (G.screen === 'fly') mouseSteer = { x: mx, y: my };
});
canvas.addEventListener('pointermove', (event) => {
  if (!mouseSteer) return;
  const rect = canvas.getBoundingClientRect();
  mouseSteer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
});
window.addEventListener('pointerup', () => { mouseSteer = null; });

// Touch fold buttons: three big zones along the bottom edge in flight.
canvas.addEventListener('touchstart', (event) => {
  ensureAudio();
  if (G.screen !== 'fly') return;
  for (const touch of event.changedTouches) {
    if (touch.clientY > H - 90) {
      const index = Math.min(2, Math.floor((touch.clientX / W) * 3));
      if (refold(G.plane, index)) sfx.refold();
    }
  }
}, { passive: true });

// ---------- main loop ----------
let lastStamp = performance.now();
function frame(stamp) {
  const dt = Math.min(0.05, (stamp - lastStamp) / 1000);
  lastStamp = stamp;
  G.time += dt;
  G.titleOrbit += dt * 0.045;
  for (const cloud of archipelago.clouds) {
    cloud.x += cloud.drift * dt;
    if (cloud.x > WORLD_SIZE * 0.62) cloud.x = -WORLD_SIZE * 0.62;
  }

  const pal = paletteAt(G.screen === 'title' || G.screen === 'how' || G.screen === 'logbook' ? 0.18 : route().dusk);
  if (G.screen === 'fly') {
    if (!G.poseFrozen) {
      // Two physics substeps keep gate and letter checks honest.
      updateFlight(dt / 2);
      if (G.screen === 'fly') updateFlight(dt / 2);
    }
    if (G.screen === 'fly') { drawScene(flightCamera(), pal, true); drawFlyHud(pal); }
  } else if (G.screen === 'title') drawTitle(pal);
  else if (G.screen === 'brief') drawBrief(pal);
  else if (G.screen === 'routeDone') drawRouteDone(pal, false);
  else if (G.screen === 'win') drawRouteDone(pal, true);
  else if (G.screen === 'upgrade') drawUpgrade(pal);
  else if (G.screen === 'lose') drawLose(pal);
  else if (G.screen === 'how') drawHow(pal);
  else if (G.screen === 'logbook') drawLogbook(pal);
  else if (G.screen === 'pause') drawPause(pal);

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Screenshot poses + an autopilot hook for honest playthrough tests.
// #brief, #play, #win and #lose pose real game states; the test
// harness flies with the same stepFlight the player uses.
function poseFromHash() {
  const hash = window.location.hash.replace('#', '');
  if (hash === 'brief') { G.routeIndex = 0; G.screen = 'brief'; }
  if (hash === 'play') {
    startRoute(2);
    const r = route();
    G.leg = 2; G.deliveries = 1; G.routeGates = 1; G.routeScore = 1875; markChainGuides();
    const gate = r.gates[1];
    const target = archipelago.islands[r.chain[2]];
    G.plane.x = gate.x - Math.sin(gate.heading) * 390;
    G.plane.z = gate.z - Math.cos(gate.heading) * 390;
    G.plane.y = gate.y - 30;
    G.plane.heading = gate.heading;
    G.plane.speed = 44;
    G.clock = 96;
    G.plane.foldFrom = 1; G.plane.foldTarget = 1; G.plane.foldBlend = 1; G.plane.speed = 62;
    G.lanternsThisRoute = 11; G.lanternChain = 4; G.bestChain = 4; G.lanternChainUntil = G.time + 5.2;
    say(`Deliver to ${target.name} Island — thread the wind gate!`, 30);
    G.poseFrozen = true;
  }
  if (hash === 'win') {
    G.routeIndex = 11;
    G.deliveries = route().letters;
    G.routeGates = route().gates.length;
    G.lettersThisRoute = 9;
    if (save.lettersGathered.length < 63)
      save.lettersGathered = Array.from({ length: 63 }, (_, i) => i); // pose only, never persisted here
    G.lanternsThisRoute = 37; G.bestChain = 9;
    G.plane.refolds = 14;
    G.routeScore = 8450;
    G.score = 61250;
    G.screen = 'win';
  }
  if (hash === 'lose') {
    startRoute(4);
    G.deliveries = 2;
    G.routeGates = 1;
    G.routeScore = 2350; G.score = 4200;
    G.loseReason = 'You crumpled against Suar Island.';
    G.screen = 'lose';
  }
}
poseFromHash();

window.FOLDED = {
  G, archipelago, routes, save,
  startRoute,
  step(dt) { if (G.screen === 'fly') updateFlight(dt); },
  setInput(codes) { keys.clear(); for (const c of codes) keys.add(c); },
  refoldTo(index) { return refold(G.plane, index); },
};
document.getElementById('status').textContent = 'FOLDED SKY ready. Press Enter to begin the evening post.';
