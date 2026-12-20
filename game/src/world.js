// FOLDED SKY world: one seeded origami archipelago.
// 36 named islands in six recognisable kinds (lighthouse, village,
// pine forest, cliff, harbour, lantern terraces), 144 loose letters
// (4 drifting over every island), 432 sky lanterns (12 rising over
// every island, each one collectable for light), 72 paper birds,
// 36 paper boats, 96 soft layered clouds, 12 evening-post routes
// with 48 wind
// gates, and a dusk-to-night palette that deepens as the campaign
// goes on. Everything is paper: faceted islands, a folded sea,
// a coral sun.

export const ISLAND_KINDS = ['lighthouse', 'village', 'pine', 'cliff', 'harbour', 'terraces'];

export function makeRng(seed) {
  let s = seed >>> 0;
  return function rng() {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const ISLAND_NAMES = [
  'Kertas', 'Lipat', 'Senja', 'Angin', 'Surat', 'Pos', 'Suar', 'Ombak',
  'Bintang', 'Bulan', 'Awan', 'Hujan', 'Pelangi', 'Karang', 'Pasir', 'Daun',
  'Bunga', 'Kupu', 'Burung', 'Ikan', 'Perahu', 'Layar', 'Jangkar', 'Mercu',
  'Taman', 'Bukit', 'Lembah', 'Sungai', 'Danau', 'Hutan', 'Sawah', 'Kebun',
  'Warung', 'Pasar', 'Kampung', 'Pulang',
];

export const WORLD_SIZE = 6400; // metres, square paper sea

export function buildArchipelago(seed = 20261219) {
  const rng = makeRng(seed);
  const islands = [];
  // 6x6 jittered grid keeps every island reachable yet scattered.
  for (let gy = 0; gy < 6; gy++) {
    for (let gx = 0; gx < 6; gx++) {
      const i = gy * 6 + gx;
      const x = -WORLD_SIZE / 2 + (gx + 0.5) * (WORLD_SIZE / 6) + (rng() - 0.5) * 560;
      const z = -WORLD_SIZE / 2 + (gy + 0.5) * (WORLD_SIZE / 6) + (rng() - 0.5) * 560;
      const radius = 210 + rng() * 190;
      const height = 90 + rng() * 210;
      islands.push({
        id: i,
        name: ISLAND_NAMES[i],
        x, z, radius, height,
        hue: rng(),                 // paper tint variant
        facets: 9 + Math.floor(rng() * 4),
        twist: rng() * Math.PI * 2,
        houses: 3 + Math.floor(rng() * 6),
        trees: 5 + Math.floor(rng() * 9),
        seed: Math.floor(rng() * 1e9),
        // Six kinds dealt like cards so neighbours never match;
        // the post office island is a village with a big post house.
        kind: i === 14 ? 'village' : ISLAND_KINDS[(i * 5 + Math.floor(i / 6)) % 6],
        home: i === 14,             // Kampung Pos, the post office island
      });
    }
  }
  // 144 loose letters: four drifting in a slow ring over every island.
  const letters = [];
  for (const isl of islands) {
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + isl.twist;
      const r = isl.radius * (1.25 + 0.35 * ((k * 37) % 3) / 2);
      letters.push({
        id: letters.length,
        island: isl.id,
        x: isl.x + Math.cos(a) * r,
        z: isl.z + Math.sin(a) * r,
        y: isl.height + 70 + k * 26,
        spin: rng() * Math.PI * 2,
        taken: false,
      });
    }
  }
  // Paper clouds: layered folded clusters drifting at cruise height.
  const clouds = [];
  for (let i = 0; i < 96; i++) {
    clouds.push({
      x: (rng() - 0.5) * WORLD_SIZE * 1.15,
      z: (rng() - 0.5) * WORLD_SIZE * 1.15,
      y: 400 + rng() * 340,
      scale: 58 + rng() * 104,
      drift: 2 + rng() * 5,
      seed: Math.floor(rng() * 1e9),
    });
  }
  // 72 paper birds: two origami cranes circling every island.
  const birds = [];
  for (const isl of islands) {
    for (let k = 0; k < 2; k++) {
      birds.push({
        id: birds.length,
        island: isl.id,
        orbitR: isl.radius * (1.05 + rng() * 0.55),
        orbitY: isl.height + 130 + rng() * 150,
        phase: rng() * Math.PI * 2,
        speed: (0.14 + rng() * 0.12) * (k ? -1 : 1),
        flap: rng() * Math.PI * 2,
        tint: rng(),
      });
    }
  }
  // 36 paper boats: one sailing a slow ring around every island,
  // lantern lit, sail up — the harbour traffic of the paper sea.
  const boats = islands.map((isl) => ({
    id: isl.id,
    island: isl.id,
    orbitR: isl.radius * (1.35 + rng() * 0.4),
    phase: rng() * Math.PI * 2,
    speed: (0.02 + rng() * 0.02) * (rng() < 0.5 ? -1 : 1),
    sail: rng(),
  }));
  // 432 sky lanterns: twelve released over every island at dusk,
  // drifting in two slow rings. Flying through one relights the
  // post: +1 second of light and a little score, then it is gone
  // for that route. They are the evening festival of the archipelago
  // and the largest honest number in the world.
  const lanterns = [];
  for (const isl of islands) {
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2 + isl.twist * 1.7;
      const ring = k % 2;
      const r = isl.radius * (ring ? 1.85 : 1.15) + rng() * 90;
      lanterns.push({
        id: lanterns.length,
        island: isl.id,
        x: isl.x + Math.cos(a) * r,
        z: isl.z + Math.sin(a) * r,
        y: isl.height + 150 + ring * 130 + rng() * 110,
        phase: rng() * Math.PI * 2,
        tint: rng(),
        taken: false,
      });
    }
  }
  return { islands, letters, clouds, birds, boats, lanterns, seed };
}

// 12 routes of the evening post. Each route is a chain of island
// deliveries with a golden wind gate midway on every leg, then a
// landing strip on the final island. Wind and darkness grow.
export function buildRoutes(archipelago) {
  const rng = makeRng(987654321);
  const { islands } = archipelago;
  const routes = [];
  const names = [
    'First Post', 'Harbour Round', 'Lantern Run', 'Crosswind Letters',
    'The Long Shore', 'Stamp Collector', 'Squall Edge', 'Moonrise Mail',
    'The Far Islands', 'Postmark Chase', 'Storm Lanterns', 'Last Light',
  ];
  for (let r = 0; r < 12; r++) {
    const stops = 3 + Math.min(2, Math.floor(r / 4)); // 3, then 4, then 5
    let current = islands[14]; // always start at the post office
    const chain = [current.id];
    const used = new Set(chain);
    for (let s = 0; s < stops; s++) {
      // Prefer a satisfying hop: not the nearest, not across the map.
      const sorted = islands
        .filter((i) => !used.has(i.id))
        .map((i) => ({ i, d: Math.hypot(i.x - current.x, i.z - current.z) }))
        .sort((a, b) => a.d - b.d);
      const pick = sorted[Math.min(sorted.length - 1, 2 + Math.floor(rng() * 6))].i;
      chain.push(pick.id);
      used.add(pick.id);
      current = pick;
    }
    let distance = 0;
    const gates = [];
    for (let s = 1; s < chain.length; s++) {
      const a = islands[chain[s - 1]];
      const b = islands[chain[s]];
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      distance += d;
      gates.push({
        x: (a.x + b.x) / 2,
        z: (a.z + b.z) / 2,
        y: Math.max(a.height, b.height) + 150 + rng() * 60,
        radius: 64 - Math.min(18, r * 1.6),
        heading: Math.atan2(b.x - a.x, b.z - a.z),
        leg: s,
        passed: false,
      });
    }
    routes.push({
      index: r,
      name: names[r],
      chain,               // island ids, chain[0] is the post office
      gates,
      distance: Math.round(distance),
      // Par light per route, calibrated by full autopilot
      // playthroughs (efficient line, gates threaded): the old
      // distance formula left 37-101 s spare, loose on some
      // routes and tight on others. These pars leave an
      // efficient pilot roughly 58 s spare on route 1 easing to
      // 36 s on route 12 — gates and lantern chains buy more
      // back, and a casual line a fifth slower still lands.
      timeLimit: [161, 130, 135, 142, 220, 163, 198, 169, 244, 220, 261, 187][r],
      windSpeed: 2 + r * 1.15,                    // m/s of sideways push
      windHeading: rng() * Math.PI * 2,
      dusk: r / 11,                               // 0 = sunset, 1 = night
      letters: stops,                             // one parcel per stop
    });
  }
  return routes;
}

// Palette keyframes: sunset -> violet dusk -> paper night.
// One material, one palette, title screen to final stamp.
const PALETTE_KEYS = [
  { t: 0.0, skyTop: '#7fb2d9', skyMid: '#f2b879', skyLow: '#ff8c69', sun: '#ff5a4e', seaA: '#35a3b8', seaB: '#2b8aa6', isleA: '#e8b06a', isleB: '#c97e4a', isleTop: '#7fae5a', paper: '#fff6e8', ink: '#3a2b4f' },
  { t: 0.45, skyTop: '#4a4a8a', skyMid: '#c96f8e', skyLow: '#ff9e6b', sun: '#ff6b57', seaA: '#2f6d96', seaB: '#26597f', isleA: '#c98a5e', isleB: '#9c6242', isleTop: '#5d8a52', paper: '#fff1dc', ink: '#2e2342' },
  { t: 1.0, skyTop: '#141433', skyMid: '#33336b', skyLow: '#7a4a7e', sun: '#ffb37a', seaA: '#1d3a66', seaB: '#17304f', isleA: '#8a6a58', isleB: '#654a3e', isleTop: '#3f6647', paper: '#f7ead2', ink: '#1d1836' },
];

function hexRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
function mixHex(a, b, t) {
  const ca = hexRgb(a), cb = hexRgb(b);
  const c = ca.map((v, i) => Math.round(v + (cb[i] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

export function paletteAt(dusk) {
  const t = Math.max(0, Math.min(1, dusk));
  let lo = PALETTE_KEYS[0], hi = PALETTE_KEYS[PALETTE_KEYS.length - 1];
  for (let i = 0; i < PALETTE_KEYS.length - 1; i++) {
    if (t >= PALETTE_KEYS[i].t && t <= PALETTE_KEYS[i + 1].t) {
      lo = PALETTE_KEYS[i]; hi = PALETTE_KEYS[i + 1]; break;
    }
  }
  const span = Math.max(0.0001, hi.t - lo.t);
  const k = (t - lo.t) / span;
  const out = { dusk: t };
  for (const key of Object.keys(lo)) {
    if (key !== 't') out[key] = mixHex(lo[key], hi[key], k);
  }
  return out;
}

// Twelve postmasters, one per route: the human voice of the post.
export const SENDERS = [
  ['Bu Lastri · Postmaster', 'First round is short, love. Mind the gate over Daun.'],
  ['Pak Haji Umar · Harbour Post', 'The harbour letters hate getting wet. Fly high.'],
  ['Nenek Sari · Lantern Keeper', 'Lanterns lit, dear. Thread the rings, come home.'],
  ['Bang Dedi · Crosswind Desk', 'Wind is sideways today. Kite fold earns its keep.'],
  ['Bu Ratna · Long Shore Post', 'Long shore, longer stories. Do not rush the landing.'],
  ['Pak Bimo · Stamp Room', 'Every gate is a stamp. Collect them all, please.'],
  ['Mbak Wulan · Squall Watch', 'Squall edge is rough. Dart through, then breathe.'],
  ['Pak Slamet · Moonrise Post', 'Moonrise mail waits for no one. Neither do I.'],
  ['Bu Ani · Far Islands Desk', 'Far islands, near hearts. The letters know the way.'],
  ['Bang Yudi · Postmark Chase', 'Chase the postmark, not the clock. Well, both.'],
  ['Nenek Painem · Storm Lanterns', 'Storm lanterns burn low, child. Keep your wings dry.'],
  ['Pak Wirya · Last Light Post', 'Last light, last letters. Bring everyone home.'],
];

// Postmarks: the campaign's twelve feats, stamped into the logbook.
export const POSTMARKS = [
  { id: 'first-delivery', name: 'First Delivery', hint: 'Deliver your first parcel' },
  { id: 'gate-thread', name: 'Gate Threader', hint: 'Thread 5 wind gates in all' },
  { id: 'letters-25', name: 'Loose Letters I', hint: 'Gather 25 loose letters' },
  { id: 'letters-75', name: 'Loose Letters II', hint: 'Gather 75 loose letters' },
  { id: 'letters-144', name: 'Every Letter Home', hint: 'Gather all 144 loose letters' },
  { id: 'dart-delivery', name: 'Dart Delivery', hint: 'Deliver a parcel folded as a Dart' },
  { id: 'kite-landing', name: 'Kite Landing', hint: 'Land folded as a Kite' },
  { id: 'no-refold', name: 'One Fold Wonder', hint: 'Finish a route without refolding' },
  { id: 'perfect-route', name: 'Perfect Route', hint: 'Thread every gate on a route' },
  { id: 'half-campaign', name: 'Half the Sky', hint: 'Finish route 6' },
  { id: 'night-post', name: 'Night Post', hint: 'Finish the Last Light route' },
  { id: 'full-campaign', name: 'Folded Sky', hint: 'Finish all 12 routes' },
];

// Paper upgrades offered between routes: pick one, it stays folded in.
export const UPGRADES = [
  { id: 'waxed', name: 'Waxed Wings', text: '+12% lift in every fold', apply: (m) => { m.lift *= 1.12; } },
  { id: 'ribbon', name: 'Tail Ribbon', text: '+18% turn rate', apply: (m) => { m.turn *= 1.18; } },
  { id: 'seal', name: 'Stamp Seal', text: '+10 s on every route clock', apply: (m) => { m.timeBonus += 10; } },
  { id: 'crease', name: 'Sharp Crease', text: '+10% top speed', apply: (m) => { m.speed *= 1.10; } },
  { id: 'pocket', name: 'Letter Pocket', text: 'Loose letters worth double', apply: (m) => { m.letterValue *= 2; } },
  { id: 'lantern', name: 'Paper Lantern', text: 'Gates give +4 s more', apply: (m) => { m.gateTime += 4; } },
  { id: 'feather', name: 'Feather Edge', text: 'Stall speed 15% lower', apply: (m) => { m.stall *= 0.85; } },
  { id: 'compass', name: 'Brass Compass', text: 'Wind push halved', apply: (m) => { m.windResist *= 0.5; } },
  { id: 'doublefold', name: 'Double Fold', text: 'Refolding is twice as fast', apply: (m) => { m.refoldSpeed *= 2; } },
];

export function freshModifiers() {
  return {
    lift: 1, turn: 1, speed: 1, stall: 1, windResist: 1,
    letterValue: 1, timeBonus: 0, gateTime: 0, refoldSpeed: 1,
  };
}
