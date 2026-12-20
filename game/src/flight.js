// FOLDED SKY flight model. The one mechanic is the fold itself:
// refolding the paper plane mid-air changes lift, speed and turning.
//   GLIDER - broad wings, strong lift, slow, wide turns. Climb and cruise.
//   DART   - narrow and fast, weak lift, dives to gain speed. Chase the clock.
//   KITE   - upright wings, sharp turns, shrugs off crosswind. Thread and land.

export const FOLDS = [
  {
    id: 'glider', name: 'GLIDER', key: '1',
    cruise: 34, top: 46, lift: 1.55, sink: 2.1, turn: 0.62, climb: 0.85,
    windGrip: 0.55, stall: 15, blurb: 'Broad wings · strong lift · wide turns',
  },
  {
    id: 'dart', name: 'DART', key: '2',
    cruise: 58, top: 86, lift: 0.72, sink: 5.2, turn: 0.78, climb: 0.55,
    windGrip: 0.8, stall: 30, blurb: 'Narrow · very fast · dives for speed',
  },
  {
    id: 'kite', name: 'KITE', key: '3',
    cruise: 30, top: 42, lift: 1.25, sink: 2.8, turn: 1.25, climb: 0.7,
    windGrip: 0.18, stall: 13, blurb: 'Upright wings · sharp turns · holds in wind',
  },
];

export function freshPlane(island) {
  return {
    x: island.x, z: island.z - island.radius - 260,
    y: island.height + 190,
    heading: 0,            // radians, 0 = north (+z)
    pitch: 0,              // radians, + climbs
    roll: 0,               // visual bank
    speed: 36,             // m/s
    fold: 0,               // index into FOLDS
    foldBlend: 0,          // 0..1 morph toward foldTarget
    foldFrom: 0,
    foldTarget: 0,
    refolds: 0,
    stalled: false,
    flutter: 0,
  };
}

export function refold(plane, index) {
  if (index === plane.foldTarget) return false;
  plane.foldFrom = plane.foldTarget;
  plane.foldTarget = index;
  plane.foldBlend = 0;
  plane.refolds += 1;
  return true;
}

// One physics step. input: {turn:-1..1, pitch:-1..1, brake:boolean}
// wind: {speed, heading}. mods: campaign modifiers from world.js.
export function stepFlight(plane, input, wind, mods, dt) {
  // The flight model morphs with the paper: while the wings are
  // refolding, lift/speed/turn blend from the old fold to the new.
  const from = FOLDS[plane.foldFrom], to = FOLDS[plane.foldTarget];
  const blend = plane.foldBlend;
  const fold = {};
  for (const k of ['cruise','top','lift','sink','turn','climb','windGrip','stall'])
    fold[k] = from[k] + (to[k] - from[k]) * blend;
  // Morph takes a beat; the paper visibly refolds.
  if (plane.foldBlend < 1) {
    plane.foldBlend = Math.min(1, plane.foldBlend + dt * 2.4 * mods.refoldSpeed);
    if (plane.foldBlend >= 1) plane.fold = plane.foldTarget;
  }

  // Turning banks the plane; pitch is pilot-held with gentle centring.
  const turnRate = fold.turn * mods.turn;
  plane.heading += input.turn * turnRate * dt * Math.min(1, plane.speed / 30);
  plane.roll += ((input.turn * 0.85) - plane.roll) * Math.min(1, dt * 6);
  plane.pitch += input.pitch * fold.climb * dt;
  if (input.pitch === 0) plane.pitch += (0 - plane.pitch) * Math.min(1, dt * 1.6);
  plane.pitch = Math.max(-0.62, Math.min(0.5, plane.pitch));

  // Speed chases the fold's cruise, gravity trades height for speed.
  const cruise = fold.cruise * mods.speed;
  const top = fold.top * mods.speed;
  plane.speed += (cruise - plane.speed) * Math.min(1, dt * 0.55);
  plane.speed += -Math.sin(plane.pitch) * 34 * dt;          // dive gains, climb bleeds
  if (input.brake) plane.speed -= 30 * dt;                  // paper air-brake
  plane.speed = Math.max(6, Math.min(top + 26, plane.speed));

  // Lift against sink; below stall speed the nose drops on its own.
  const stallSpeed = fold.stall * mods.stall;
  plane.stalled = plane.speed < stallSpeed;
  if (plane.stalled) plane.pitch = Math.max(-0.55, plane.pitch - dt * 1.4);
  const lift = fold.lift * mods.lift * Math.min(1.5, plane.speed / cruise);
  let vertical = Math.sin(plane.pitch) * plane.speed + (lift - 1) * 7 - fold.sink;
  if (plane.stalled) vertical -= 7; // a stalled sheet mushes downward

  // Wind pushes sideways; the Kite's upright wings grip the air.
  const windPush = wind.speed * fold.windGrip * mods.windResist;
  const wx = Math.sin(wind.heading) * windPush;
  const wz = Math.cos(wind.heading) * windPush;

  plane.x += (Math.sin(plane.heading) * Math.cos(plane.pitch) * plane.speed + wx) * dt;
  plane.z += (Math.cos(plane.heading) * Math.cos(plane.pitch) * plane.speed + wz) * dt;
  plane.y += vertical * dt;
  plane.flutter += dt * (4 + plane.speed * 0.12);
  return plane;
}

export function headingDegrees(plane) {
  const deg = ((plane.heading * 180) / Math.PI) % 360;
  return (deg + 360) % 360;
}

export function compassPoint(deg) {
  const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return points[Math.round(deg / 45) % 8];
}

// Signed smallest angle from a to b, radians.
export function angleDelta(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
