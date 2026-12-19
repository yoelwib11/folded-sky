// FOLDED SKY renderer: a small painter's-algorithm 3D engine drawn
// entirely in flat paper facets. One material everywhere — folded
// card — so sea, islands, clouds and the plane share a single world.

import { makeRng } from './world.js';

export function makeCamera(x, y, z, heading, pitch) {
  return { x, y, z, heading, pitch, fov: 1.12 };
}

// Project a world point. Returns {x, y, scale, depth} or null behind.
export function project(cam, w, h, px, py, pz) {
  const dx = px - cam.x, dy = py - cam.y, dz = pz - cam.z;
  // Heading 0 faces north (+z), growing clockwise seen from above.
  // Forward = (sin h, cos h); right = (cos h, -sin h).
  const sinH = Math.sin(cam.heading), cosH = Math.cos(cam.heading);
  const rx = dx * cosH - dz * sinH;
  const rz = dx * sinH + dz * cosH;
  const sinP = Math.sin(-cam.pitch), cosP = Math.cos(-cam.pitch);
  const ry = dy * cosP - rz * sinP;
  const depth = dy * sinP + rz * cosP;
  if (depth < 4) return null;
  const f = (h * 0.5) / Math.tan(cam.fov / 2);
  return { x: w / 2 + (rx / depth) * f, y: h / 2 - (ry / depth) * f, scale: f / depth, depth };
}

function shade(rgb, k) {
  const m = rgb.match(/\d+/g).map(Number);
  const c = m.map((v) => Math.max(0, Math.min(255, Math.round(v * k))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

function poly(ctx, pts, fill) {
  if (pts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

export function drawSky(ctx, w, h, pal, cam, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, pal.skyTop);
  grad.addColorStop(0.52, pal.skyMid);
  grad.addColorStop(0.74, pal.skyLow);
  grad.addColorStop(1, pal.seaB);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Stars fade in as dusk deepens; fixed pattern, slight twinkle.
  if (pal.dusk > 0.25) {
    const rng = makeRng(4242);
    ctx.fillStyle = '#fff6e0';
    for (let i = 0; i < 150; i++) {
      const sx = rng() * w, sy = rng() * h * 0.55, r = 0.6 + rng() * 1.5;
      const tw = 0.55 + 0.45 * Math.sin(time * 2 + i * 1.7);
      ctx.globalAlpha = Math.min(1, (pal.dusk - 0.25) * 1.8) * tw;
      ctx.fillRect(sx, sy, r, r);
    }
    ctx.globalAlpha = 1;
  }

  // The coral paper sun: a flat disc with a torn-paper halo ring,
  // sinking as the campaign darkens. West is -x.
  const sunDir = { x: -0.72, z: 0.42 };
  const sunAlt = 0.30 - pal.dusk * 0.34;
  const sp = project(cam, w, h,
    cam.x + sunDir.x * 9000, cam.y + sunAlt * 9000, cam.z + sunDir.z * 9000);
  if (sp) {
    const r = h * 0.115;
    ctx.beginPath(); ctx.arc(sp.x, sp.y, r * 1.45, 0, Math.PI * 2);
    ctx.fillStyle = pal.sun; ctx.globalAlpha = 0.22; ctx.fill(); ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
    ctx.fillStyle = pal.sun; ctx.fill();
    ctx.beginPath(); ctx.arc(sp.x, sp.y, r * 0.82, 0, Math.PI * 2);
    ctx.fillStyle = shade(pal.sun.startsWith('#') ? hexToRgb(pal.sun) : pal.sun, 1.18); ctx.fill();
  }
  // Paper moon rises opposite once night falls.
  if (pal.dusk > 0.55) {
    const mp = project(cam, w, h, cam.x + 0.62 * 9000, cam.y + (pal.dusk - 0.3) * 5200, cam.z - 0.5 * 9000);
    if (mp) {
      ctx.beginPath(); ctx.arc(mp.x, mp.y, h * 0.045, 0, Math.PI * 2);
      ctx.fillStyle = '#f7ead2'; ctx.globalAlpha = Math.min(1, (pal.dusk - 0.55) * 2.4); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255})`;
}

// Faceted paper sea: a grid of folded triangles around the camera.
export function drawSea(ctx, w, h, pal, cam, time) {
  const cell = 260, range = 13;
  const cx = Math.round(cam.x / cell), cz = Math.round(cam.z / cell);
  const quads = [];
  for (let gz = cz - range; gz < cz + range; gz++) {
    for (let gx = cx - range; gx < cx + range; gx++) {
      const x0 = gx * cell, z0 = gz * cell;
      const wave = Math.sin(gx * 1.7 + gz * 2.3 + time * 0.7) * 3.2;
      const corners = [
        project(cam, w, h, x0, wave, z0),
        project(cam, w, h, x0 + cell, -wave, z0),
        project(cam, w, h, x0 + cell, wave, z0 + cell),
        project(cam, w, h, x0, -wave, z0 + cell),
      ];
      if (corners.some((c) => !c)) continue;
      const depth = Math.max(...corners.map((c) => c.depth));
      if (depth > 5200) continue;
      const fold = ((gx + gz) & 1) === 0;
      quads.push({ corners, depth, fold, gx, gz });
    }
  }
  quads.sort((a, b) => b.depth - a.depth);
  for (const q of quads) {
    const fog = Math.min(0.62, q.depth / 6200);
    const base = q.fold ? pal.seaA : pal.seaB;
    // Two triangles per cell, one catching the light: the fold line.
    poly(ctx, [q.corners[0], q.corners[1], q.corners[2]], shade(mixFog(base, pal.skyMid, fog), 1.06));
    poly(ctx, [q.corners[0], q.corners[2], q.corners[3]], shade(mixFog(base, pal.skyMid, fog), 0.9));
  }
}

function mixFog(rgb, fogRgb, t) {
  const a = rgb.match(/\d+/g).map(Number);
  const b = (fogRgb.startsWith('#') ? hexToRgb(fogRgb) : fogRgb).match(/\d+/g).map(Number);
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

// One origami island: stacked faceted rings, paper houses, cone trees,
// a striped lighthouse. The target island carries a beacon of light.
export function drawIsland(ctx, w, h, pal, cam, isl, opts = {}) {
  const dist = Math.hypot(isl.x - cam.x, isl.z - cam.z);
  if (dist > 5600) return;
  const rng = makeRng(isl.seed);
  const rings = [
    { r: isl.radius * 1.18, y: -14 },
    { r: isl.radius, y: isl.height * 0.34 },
    { r: isl.radius * 0.62, y: isl.height * 0.68 },
    { r: isl.radius * 0.30, y: isl.height },
  ];
  const ringPts = rings.map((ring, ri) => {
    const pts = [];
    for (let i = 0; i < isl.facets; i++) {
      const a = (i / isl.facets) * Math.PI * 2 + isl.twist + ri * 0.16;
      const rr = ring.r * (0.86 + 0.28 * Math.abs(Math.sin(i * 2.39 + isl.seed % 7)));
      pts.push({
        world: [isl.x + Math.cos(a) * rr, ring.y, isl.z + Math.sin(a) * rr],
        angle: a,
      });
    }
    return pts;
  });
  const faces = [];
  for (let ri = 0; ri < rings.length - 1; ri++) {
    for (let i = 0; i < isl.facets; i++) {
      const j = (i + 1) % isl.facets;
      const quad = [ringPts[ri][i], ringPts[ri][j], ringPts[ri + 1][j], ringPts[ri + 1][i]];
      const proj = quad.map((p) => project(cam, w, h, ...p.world));
      if (proj.some((p) => !p)) continue;
      const depth = proj.reduce((s, p) => s + p.depth, 0) / 4;
      const light = 0.72 + 0.5 * Math.max(0, Math.cos(quad[0].angle + 2.2));
      const base = ri === rings.length - 2 ? pal.isleTop : (i % 2 ? pal.isleA : pal.isleB);
      faces.push({ proj, depth, fill: shade(mixFog(base, pal.skyLow, Math.min(0.8, dist / 5600)), light) });
    }
  }
  faces.sort((a, b) => b.depth - a.depth);
  for (const f of faces) poly(ctx, f.proj, f.fill);

  // Summit cap.
  const cap = ringPts[rings.length - 1].map((p) => project(cam, w, h, ...p.world));
  if (cap.every(Boolean)) poly(ctx, cap, shade(mixFog(pal.isleTop, pal.skyLow, Math.min(0.8, dist / 5600)), 1.12));

  if (dist < 2600) drawIslandDetails(ctx, w, h, pal, cam, isl, rng, dist);
  if (opts.beacon) drawBeacon(ctx, w, h, cam, isl, opts.time || 0);
  if (opts.runway) drawRunway(ctx, w, h, pal, cam, isl);
}

function drawIslandDetails(ctx, w, h, pal, cam, isl, rng, dist) {
  const fog = Math.min(0.7, dist / 3000);
  // Paper houses: cream boxes with coral roofs on the lower slopes.
  for (let i = 0; i < isl.houses; i++) {
    const a = rng() * Math.PI * 2;
    const r = isl.radius * (0.45 + rng() * 0.4);
    const hx = isl.x + Math.cos(a) * r, hz = isl.z + Math.sin(a) * r;
    const hy = isl.height * (0.42 + rng() * 0.3);
    const s = 15 + rng() * 10;
    const base = project(cam, w, h, hx, hy, hz);
    const top = project(cam, w, h, hx, hy + s, hz);
    if (!base || !top) continue;
    const bw = s * base.scale * 0.9;
    ctx.fillStyle = shade(mixFog(pal.paper, pal.skyLow, fog), 0.96);
    ctx.fillRect(base.x - bw / 2, top.y, bw, base.y - top.y);
    ctx.beginPath();
    ctx.moveTo(base.x - bw * 0.62, top.y);
    ctx.lineTo(base.x, top.y - bw * 0.55);
    ctx.lineTo(base.x + bw * 0.62, top.y);
    ctx.closePath();
    ctx.fillStyle = shade(mixFog('#d94f43', pal.skyLow, fog), 1);
    ctx.fill();
    // Lit window once dusk falls.
    if (pal.dusk > 0.3) {
      ctx.fillStyle = `rgba(255,196,96,${0.55 + pal.dusk * 0.45})`;
      ctx.fillRect(base.x - bw * 0.14, top.y + (base.y - top.y) * 0.35, bw * 0.28, (base.y - top.y) * 0.3);
    }
  }
  // Folded cone trees.
  for (let i = 0; i < isl.trees; i++) {
    const a = rng() * Math.PI * 2;
    const r = isl.radius * (0.3 + rng() * 0.55);
    const tx = isl.x + Math.cos(a) * r, tz = isl.z + Math.sin(a) * r;
    const ty = isl.height * (0.4 + rng() * 0.45);
    const th = 26 + rng() * 30;
    const base = project(cam, w, h, tx, ty, tz);
    const top = project(cam, w, h, tx, ty + th, tz);
    if (!base || !top) continue;
    const tw = th * 0.42 * base.scale;
    ctx.beginPath();
    ctx.moveTo(base.x - tw / 2, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.lineTo(base.x + tw / 2, base.y);
    ctx.closePath();
    ctx.fillStyle = shade(mixFog(pal.isleTop, pal.skyLow, fog), 0.78);
    ctx.fill();
  }
  // Striped lighthouse on the summit shoulder.
  const lx = isl.x + isl.radius * 0.22, lz = isl.z - isl.radius * 0.1;
  const ly = isl.height * 0.92;
  const lb = project(cam, w, h, lx, ly, lz);
  const lt = project(cam, w, h, lx, ly + 74, lz);
  if (lb && lt) {
    const lw = 13 * lb.scale;
    for (let s = 0; s < 4; s++) {
      const y0 = lb.y - (lb.y - lt.y) * (s / 4);
      const y1 = lb.y - (lb.y - lt.y) * ((s + 1) / 4);
      ctx.fillStyle = s % 2 ? shade(mixFog('#d94f43', pal.skyLow, fog), 1) : shade(mixFog(pal.paper, pal.skyLow, fog), 1);
      ctx.fillRect(lb.x - lw / 2, y1, lw, y0 - y1);
    }
    ctx.beginPath(); ctx.arc(lt.x, lt.y - lw * 0.4, Math.max(2, lw * 0.42), 0, Math.PI * 2);
    ctx.fillStyle = pal.dusk > 0.25 ? '#ffd98a' : '#fff3d6'; ctx.fill();
  }
}

function drawBeacon(ctx, w, h, cam, isl, time) {
  const top = project(cam, w, h, isl.x, isl.height + 620, isl.z);
  const base = project(cam, w, h, isl.x, isl.height, isl.z);
  if (!top || !base) return;
  const pulse = 0.16 + 0.07 * Math.sin(time * 3.2);
  const bw = Math.max(6, 26 * base.scale);
  const grad = ctx.createLinearGradient(0, top.y, 0, base.y);
  grad.addColorStop(0, 'rgba(255,214,120,0)');
  grad.addColorStop(1, `rgba(255,214,120,${pulse + 0.14})`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(base.x - bw, base.y); ctx.lineTo(top.x - bw * 0.3, top.y);
  ctx.lineTo(top.x + bw * 0.3, top.y); ctx.lineTo(base.x + bw, base.y);
  ctx.closePath(); ctx.fill();
  // Expanding paper rings over the summit mark the delivery point.
  for (let i = 0; i < 2; i++) {
    const phase = (time * 0.55 + i * 0.5) % 1;
    const rp = project(cam, w, h, isl.x, isl.height + 60 + phase * 130, isl.z);
    if (!rp) continue;
    ctx.beginPath();
    ctx.ellipse(rp.x, rp.y, (30 + phase * 90) * rp.scale, (11 + phase * 34) * rp.scale, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255,214,120,${0.75 * (1 - phase)})`;
    ctx.lineWidth = Math.max(1.5, 4 * rp.scale);
    ctx.stroke();
  }
}

function drawRunway(ctx, w, h, pal, cam, isl) {
  // A cream paper landing strip across the summit plateau.
  const y = isl.height + 4;
  const len = isl.radius * 0.95, wid = 34;
  const corners = [
    project(cam, w, h, isl.x - wid, y, isl.z - len),
    project(cam, w, h, isl.x + wid, y, isl.z - len),
    project(cam, w, h, isl.x + wid, y, isl.z + len),
    project(cam, w, h, isl.x - wid, y, isl.z + len),
  ];
  if (corners.some((c) => !c)) return;
  poly(ctx, corners, shade(mixFog(pal.paper, pal.skyLow, 0.12), 0.98));
  ctx.strokeStyle = 'rgba(217,79,67,0.9)';
  ctx.lineWidth = Math.max(1.5, 5 * corners[0].scale);
  ctx.setLineDash([14, 12]);
  ctx.beginPath();
  const midA = project(cam, w, h, isl.x, y, isl.z - len);
  const midB = project(cam, w, h, isl.x, y, isl.z + len);
  if (midA && midB) { ctx.moveTo(midA.x, midA.y); ctx.lineTo(midB.x, midB.y); ctx.stroke(); }
  ctx.setLineDash([]);
}

// Golden wind gate: a ring of folded segments with ribbon tails.
export function drawGate(ctx, w, h, cam, gate, time, active) {
  const sinH = Math.sin(gate.heading), cosH = Math.cos(gate.heading);
  const pts = [];
  const segs = 26;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const ox = Math.cos(a) * gate.radius, oy = Math.sin(a) * gate.radius;
    // Ring plane faces along the leg heading.
    const px = gate.x + ox * cosH;
    const pz = gate.z - ox * sinH;
    pts.push(project(cam, w, h, px, gate.y + oy, pz));
  }
  if (pts.some((p) => !p)) return;
  const scale = pts[0].scale;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  if (active && !gate.passed) { ctx.strokeStyle='rgba(255,201,77,0.30)'; ctx.lineWidth=Math.max(6,18*scale); ctx.stroke(); }
  ctx.strokeStyle = gate.passed ? 'rgba(140,220,170,0.85)' : (active ? '#ffc94d' : 'rgba(255,201,77,0.45)');
  ctx.lineWidth = Math.max(2.5, 9 * scale);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,246,220,0.9)';
  ctx.lineWidth = Math.max(1, 2.4 * scale);
  ctx.stroke();
  if (active && !gate.passed) {
    // Ribbon tails fluttering from the ring's sides.
    for (const side of [-1, 1]) {
      const bx = gate.x + side * gate.radius * cosH;
      const bz = gate.z - side * gate.radius * sinH;
      ctx.beginPath();
      for (let i = 0; i <= 6; i++) {
        const p = project(cam, w, h,
          bx - sinH * i * 16, gate.y - i * 9 + Math.sin(time * 6 + i + side) * 6, bz - cosH * i * 16);
        if (!p) break;
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = '#d94f43';
      ctx.lineWidth = Math.max(1.5, 5 * scale);
      ctx.stroke();
    }
  }
}

// A loose letter: small cream envelope, red stamp, slow spin.
export function drawLetter(ctx, w, h, cam, letter, time) {
  if (letter.taken) return;
  const bob = Math.sin(time * 1.6 + letter.spin) * 7;
  const p = project(cam, w, h, letter.x, letter.y + bob, letter.z);
  if (!p || p.depth > 2400) return;
  const s = Math.max(3, 17 * p.scale);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.sin(time * 1.2 + letter.spin) * 0.35);
  ctx.fillStyle = '#fff6e8';
  ctx.fillRect(-s, -s * 0.66, s * 2, s * 1.32);
  ctx.strokeStyle = 'rgba(58,43,79,0.55)';
  ctx.lineWidth = Math.max(1, s * 0.09);
  ctx.strokeRect(-s, -s * 0.66, s * 2, s * 1.32);
  ctx.beginPath();
  ctx.moveTo(-s, -s * 0.66); ctx.lineTo(0, s * 0.1); ctx.lineTo(s, -s * 0.66);
  ctx.stroke();
  ctx.fillStyle = '#d94f43';
  ctx.fillRect(s * 0.55, -s * 0.55, s * 0.34, s * 0.4);
  ctx.restore();
}

// Flat folded cloud cluster.
export function drawCloud(ctx, w, h, pal, cam, cloud) {
  const p = project(cam, w, h, cloud.x, cloud.y, cloud.z);
  if (!p || p.depth > 4600 || p.depth < 260) return;
  const rng = makeRng(cloud.seed);
  const fog = Math.min(0.75, p.depth / 4600);
  ctx.globalAlpha = 0.88;
  ctx.fillStyle = shade(mixFog(pal.paper, pal.skyMid, fog), 0.99);
  for (let i = 0; i < 5; i++) {
    const ox = (rng() - 0.5) * cloud.scale * 1.5;
    const oy = (rng() - 0.5) * cloud.scale * 0.22;
    const r = cloud.scale * (0.32 + rng() * 0.3) * p.scale;
    ctx.beginPath();
    ctx.ellipse(p.x + ox * p.scale, p.y + oy * p.scale, r, r * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// The hero: a big paper plane, seen from behind-above, refolding
// between Glider / Dart / Kite shapes. Vertices morph with foldBlend.
const FOLD_SHAPES = [
  // glider: broad swept wings
  { wingSpan: 0.98, wingSweep: 0.55, dihedral: 0.16, nose: 1.0, keel: 0.34 },
  // dart: narrow, long nose
  { wingSpan: 0.42, wingSweep: 0.95, dihedral: 0.05, nose: 1.45, keel: 0.5 },
  // kite: upright V wings
  { wingSpan: 0.72, wingSweep: 0.4, dihedral: 0.62, nose: 0.92, keel: 0.3 },
];

export function drawPaperPlane(ctx, w, h, pal, plane, time, scaleMul = 1) {
  const from = FOLD_SHAPES[plane.foldFrom];
  const to = FOLD_SHAPES[plane.foldTarget];
  const t = plane.foldBlend;
  const shape = {};
  for (const k of Object.keys(to)) shape[k] = from[k] + (to[k] - from[k]) * t;

  const cx = w / 2;
  const cy = h * 0.74 + Math.sin(plane.flutter * 0.9) * 5;
  const S = Math.min(w, h) * 0.215 * scaleMul;
  const roll = plane.roll;
  const pitchTilt = -plane.pitch * 0.4;
  const flutter = Math.sin(plane.flutter * 2.2) * 0.03 * (1 + plane.speed / 60);

  // Chase view from behind and above: the nose points away into the
  // screen (small, centred), wings trail wide toward the viewer,
  // the keel fold hangs below the spine.
  const nose = [0, -0.36 * shape.nose + pitchTilt, 0];
  const spine = [0, 0.15, 0.10];
  const keel = [0, 0.50 + shape.keel * 0.24, 0.16];
  const wingL = [-shape.wingSpan, 0.10 + shape.wingSweep * 0.14 - shape.dihedral * 1.6 + flutter, 0.05];
  const wingR = [shape.wingSpan, 0.10 + shape.wingSweep * 0.14 - shape.dihedral * 1.6 - flutter, 0.05];
  const foldL = [-shape.wingSpan * 0.36, -0.03 - shape.dihedral * 0.35, -0.06];
  const foldR = [shape.wingSpan * 0.36, -0.03 - shape.dihedral * 0.35, -0.06];

  const place = ([x, y]) => {
    const rx = x * Math.cos(roll) - y * Math.sin(roll);
    const ry = x * Math.sin(roll) + y * Math.cos(roll);
    return { x: cx + rx * S, y: cy + ry * S * 0.82 };
  };
  const P = { nose: place(nose), spine: place(spine), keel: place(keel),
    wingL: place(wingL), wingR: place(wingR), foldL: place(foldL), foldR: place(foldR) };

  // Soft shadow ellipse far below is skipped; speed lines sell motion.
  // Wings first, then keel, then the lit spine fold.
  poly(ctx, [P.nose, P.wingL, P.spine], shade(pal.paper, 0.9));
  poly(ctx, [P.nose, P.spine, P.wingR], shade(pal.paper, 1.04));
  poly(ctx, [P.nose, P.foldL, P.spine], shade(pal.paper, 0.8));
  poly(ctx, [P.nose, P.spine, P.foldR], shade(pal.paper, 0.94));
  poly(ctx, [P.spine, P.wingL, P.keel], shade(pal.paper, 0.72));
  poly(ctx, [P.spine, P.keel, P.wingR], shade(pal.paper, 0.82));

  // Crease lines.
  ctx.strokeStyle = 'rgba(58,43,79,0.4)';
  ctx.lineWidth = Math.max(1.2, S * 0.008);
  for (const [a, b] of [[P.nose, P.spine], [P.nose, P.foldL], [P.nose, P.foldR], [P.spine, P.keel]]) {
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  // Red post stripe + stamp near the tail: this plane carries mail.
  const stripeA = place([-0.08, 0.14, 0]);
  const stripeB = place([0.08, 0.14, 0]);
  const stripeC = place([0.045, 0.27, 0]);
  const stripeD = place([-0.045, 0.27, 0]);
  poly(ctx, [stripeA, stripeB, stripeC, stripeD], '#d94f43');
  // Parcel bundle strapped under the spine.
  const parcel = place([0, 0.30, 0]);
  ctx.save();
  ctx.translate(parcel.x, parcel.y);
  ctx.rotate(roll);
  const pw = S * 0.13, ph = S * 0.09;
  ctx.fillStyle = '#c98a5e';
  ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
  ctx.strokeStyle = 'rgba(58,43,79,0.6)';
  ctx.lineWidth = Math.max(1, S * 0.006);
  ctx.strokeRect(-pw / 2, -ph / 2, pw, ph);
  ctx.beginPath();
  ctx.moveTo(-pw / 2, 0); ctx.lineTo(pw / 2, 0);
  ctx.moveTo(0, -ph / 2); ctx.lineTo(0, ph / 2);
  ctx.stroke();
  ctx.restore();
}
