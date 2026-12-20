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
    const halo = ctx.createRadialGradient(sp.x, sp.y, r * 0.4, sp.x, sp.y, r * 2.1);
    const sunRgb = (pal.sun.startsWith('#') ? hexToRgb(pal.sun) : pal.sun).match(/\d+/g).join(',');
    halo.addColorStop(0, `rgba(${sunRgb},0.5)`);
    halo.addColorStop(0.55, `rgba(${sunRgb},0.18)`);
    halo.addColorStop(1, `rgba(${sunRgb},0)`);
    ctx.beginPath(); ctx.arc(sp.x, sp.y, r * 2.1, 0, Math.PI * 2);
    ctx.fillStyle = halo; ctx.fill();
    const disc = ctx.createRadialGradient(sp.x - r * 0.3, sp.y - r * 0.3, r * 0.1, sp.x, sp.y, r);
    disc.addColorStop(0, shade(pal.sun.startsWith('#') ? hexToRgb(pal.sun) : pal.sun, 1.22));
    disc.addColorStop(1, pal.sun);
    ctx.beginPath(); ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
    ctx.fillStyle = disc; ctx.fill();
    // Torn-paper ring just outside the disc.
    ctx.beginPath(); ctx.arc(sp.x, sp.y, r * 1.14, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${sunRgb},0.35)`; ctx.lineWidth = 2; ctx.stroke();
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
    poly(ctx, [q.corners[0], q.corners[1], q.corners[2]], shade(mixFog(base, pal.skyMid, fog), 1.03));
    poly(ctx, [q.corners[0], q.corners[2], q.corners[3]], shade(mixFog(base, pal.skyMid, fog), 0.95));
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
  // Each kind folds differently: cliffs stand steep and narrow,
  // terraces step down in shelves, villages spread low and wide.
  const PROFILE = {
    lighthouse: [1.18, 0.96, 0.58, 0.27],
    village: [1.22, 1.04, 0.76, 0.46],
    pine: [1.18, 1.0, 0.66, 0.34],
    cliff: [1.1, 0.82, 0.5, 0.2],
    harbour: [1.24, 1.06, 0.78, 0.48],
    terraces: [1.2, 1.02, 0.72, 0.4],
  };
  const prof = PROFILE[isl.kind] || PROFILE.village;
  const rings = [
    { r: isl.radius * prof[0], y: -14 },
    { r: isl.radius * prof[1], y: isl.height * 0.34 },
    { r: isl.radius * prof[2], y: isl.height * 0.68 },
    { r: isl.radius * prof[3], y: isl.height },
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
      // Sandy paper shore at the waterline, green folded slopes
      // above, grey rock on the cliffs: no more brown mounds.
      let base;
      if (ri === 0) base = i % 2 ? '#eed9a4' : '#e2c78d';
      else if (isl.kind === 'cliff') base = i % 2 ? '#9a8a94' : '#7e7084';
      else if (ri === rings.length - 2) base = pal.isleTop;
      else base = i % 2 ? shade(pal.isleTop, 0.92) : pal.isleA;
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
  const F = (hex) => shade(mixFog(hex, pal.skyLow, fog), 1);
  const house = (hx, hy, hz, s, roof) => {
    const base = project(cam, w, h, hx, hy, hz);
    const top = project(cam, w, h, hx, hy + s, hz);
    if (!base || !top) return;
    const bw = s * base.scale * 0.95;
    ctx.fillStyle = F(pal.paper);
    ctx.fillRect(base.x - bw / 2, top.y, bw, base.y - top.y);
    ctx.beginPath();
    ctx.moveTo(base.x - bw * 0.64, top.y);
    ctx.lineTo(base.x, top.y - bw * 0.58);
    ctx.lineTo(base.x + bw * 0.64, top.y);
    ctx.closePath();
    ctx.fillStyle = F(roof);
    ctx.fill();
    if (pal.dusk > 0.25) {
      ctx.fillStyle = `rgba(255,196,96,${0.55 + pal.dusk * 0.45})`;
      ctx.fillRect(base.x - bw * 0.15, top.y + (base.y - top.y) * 0.32, bw * 0.3, (base.y - top.y) * 0.34);
    }
  };
  const tree = (tx, ty, tz, th) => {
    const base = project(cam, w, h, tx, ty, tz);
    const top = project(cam, w, h, tx, ty + th, tz);
    if (!base || !top) return;
    // Two folded tiers, like a paper pine cut from one sheet.
    for (const [fy, fw] of [[0, 0.46], [0.42, 0.32]]) {
      const by = base.y - (base.y - top.y) * fy;
      const ty2 = base.y - (base.y - top.y) * (fy + 0.62);
      const tw = th * fw * base.scale;
      ctx.beginPath();
      ctx.moveTo(base.x - tw / 2, by);
      ctx.lineTo(top.x, ty2);
      ctx.lineTo(base.x + tw / 2, by);
      ctx.closePath();
      ctx.fillStyle = shade(mixFog(pal.isleTop, pal.skyLow, fog), fy ? 0.95 : 0.74);
      ctx.fill();
    }
  };
  const lantern = (lx, ly, lz) => {
    const base = project(cam, w, h, lx, ly, lz);
    const top = project(cam, w, h, lx, ly + 20, lz);
    if (!base || !top) return;
    ctx.strokeStyle = F('#5a4632');
    ctx.lineWidth = Math.max(1, 2.4 * base.scale);
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
    const r = Math.max(1.6, 5.2 * base.scale);
    ctx.beginPath(); ctx.arc(top.x, top.y - r * 0.5, r, 0, Math.PI * 2);
    ctx.fillStyle = pal.dusk > 0.2 ? '#ffd98a' : '#fff0c8'; ctx.fill();
    if (pal.dusk > 0.2) {
      ctx.beginPath(); ctx.arc(top.x, top.y - r * 0.5, r * 2.6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,201,77,0.20)'; ctx.fill();
    }
  };
  // Ground height on the folded profile at a radius fraction, so
  // houses and trees sit ON the slope instead of floating over it.
  const groundAt = (f) => {
    const pts = [[0, 1], [0.46, 1], [0.76, 0.68], [1.04, 0.34], [1.24, 0.05]];
    for (let i = 1; i < pts.length; i++) {
      if (f <= pts[i][0]) {
        const [f0, y0] = pts[i - 1], [f1, y1] = pts[i];
        return isl.height * (y0 + (y1 - y0) * ((f - f0) / (f1 - f0)));
      }
    }
    return 0;
  };
  const scatter = (count, rMin, rMax, yMin, yMax, fn) => {
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const rf = rMin + rng() * (rMax - rMin);
      const r = isl.radius * rf;
      // Sink a touch into the paper so bases never hover.
      fn(isl.x + Math.cos(a) * r, groundAt(rf) - 3, isl.z + Math.sin(a) * r, rng);
    }
  };

  if (isl.kind === 'village' || isl.home) {
    // A real village: clustered houses, a lane of lanterns, and on
    // the home island the big red-roofed post office itself.
    scatter(isl.houses + 7, 0.3, 0.82, 0.36, 0.72,
      (x, y, z) => house(x, y, z, 17 + rng() * 13, rng() < 0.6 ? '#d94f43' : '#b8643c'));
    scatter(6, 0.35, 0.8, 0.34, 0.66, (x, y, z) => lantern(x, y, z));
    scatter(4, 0.3, 0.75, 0.4, 0.8, (x, y, z) => tree(x, y, z, 26 + rng() * 24));
    if (isl.home) {
      house(isl.x, isl.height * 0.94, isl.z, 46, '#d94f43');
      const sign = project(cam, w, h, isl.x, isl.height * 0.94 + 74, isl.z);
      if (sign) {
        ctx.beginPath(); ctx.arc(sign.x, sign.y, Math.max(3, 10 * sign.scale), 0, Math.PI * 2);
        ctx.fillStyle = '#ffc94d'; ctx.fill();
        ctx.strokeStyle = F('#d94f43'); ctx.lineWidth = Math.max(1.2, 3 * sign.scale); ctx.stroke();
      }
    }
  } else if (isl.kind === 'pine') {
    // A paper pine forest, dense enough to read as forest.
    scatter(isl.trees + 22, 0.18, 0.88, 0.3, 0.92,
      (x, y, z) => tree(x, y, z, 34 + rng() * 42));
    scatter(3, 0.4, 0.75, 0.36, 0.6,
      (x, y, z) => house(x, y, z, 15 + rng() * 8, '#8a5a3a'));
  } else if (isl.kind === 'cliff') {
    // Grey rock spires standing off the slopes, gulls' nests on top.
    for (let i = 0; i < 7; i++) {
      const a = rng() * Math.PI * 2;
      const r = isl.radius * (0.55 + rng() * 0.55);
      const sx = isl.x + Math.cos(a) * r, sz = isl.z + Math.sin(a) * r;
      const sh = isl.height * (0.5 + rng() * 0.75);
      const base = project(cam, w, h, sx, -6, sz);
      const top = project(cam, w, h, sx + (rng() - 0.5) * 26, sh, sz);
      if (!base || !top) continue;
      const bw = (20 + rng() * 16) * base.scale;
      ctx.beginPath();
      ctx.moveTo(base.x - bw / 2, base.y);
      ctx.lineTo(top.x - bw * 0.1, top.y);
      ctx.lineTo(base.x + bw * 0.18, base.y - (base.y - top.y) * 0.55);
      ctx.lineTo(base.x + bw / 2, base.y);
      ctx.closePath();
      ctx.fillStyle = F(i % 2 ? '#8d7d8c' : '#746478');
      ctx.fill();
      ctx.beginPath(); ctx.arc(top.x, top.y - 2, Math.max(1.4, 3.4 * base.scale), 0, Math.PI * 2);
      ctx.fillStyle = F(pal.paper); ctx.fill();
    }
    scatter(5, 0.25, 0.6, 0.55, 0.95, (x, y, z) => tree(x, y, z, 22 + rng() * 18));
  } else if (isl.kind === 'harbour') {
    // A plank pier reaching into the paper sea, crates and lanterns.
    const a = isl.twist;
    const dirX = Math.cos(a), dirZ = Math.sin(a);
    const pierPts = [];
    for (let i = 0; i <= 5; i++) {
      const px = isl.x + dirX * isl.radius * (0.72 + i * 0.14);
      const pz = isl.z + dirZ * isl.radius * (0.72 + i * 0.14);
      pierPts.push(project(cam, w, h, px, 7, pz));
      if (i % 2 === 0) lantern(px, 7, pz);
    }
    if (pierPts.every(Boolean)) {
      ctx.strokeStyle = F('#8a5a3a');
      ctx.lineWidth = Math.max(2, 11 * pierPts[0].scale);
      ctx.lineCap = 'round';
      ctx.beginPath();
      pierPts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.stroke(); ctx.lineCap = 'butt';
    }
    scatter(isl.houses + 3, 0.35, 0.8, 0.34, 0.66,
      (x, y, z) => house(x, y, z, 16 + rng() * 11, rng() < 0.5 ? '#2f7d8c' : '#d94f43'));
    scatter(8, 0.55, 0.9, 0.2, 0.34, (x, y, z) => {
      const p = project(cam, w, h, x, y, z);
      if (!p) return;
      const s = Math.max(2, 11 * p.scale);
      ctx.fillStyle = F('#c98a5e');
      ctx.fillRect(p.x - s / 2, p.y - s, s, s);
      ctx.strokeStyle = 'rgba(58,43,79,0.5)'; ctx.lineWidth = 1;
      ctx.strokeRect(p.x - s / 2, p.y - s, s, s);
    });
  } else if (isl.kind === 'terraces') {
    // Stepped paper terraces contouring the hill, lanterns on the
    // shelf edges, a few huts between the steps.
    for (let step = 0; step < 4; step++) {
      const rr = isl.radius * (0.92 - step * 0.19);
      const yy = isl.height * (0.3 + step * 0.18);
      const pts = [];
      for (let i = 0; i <= 22; i++) {
        const a = (i / 22) * Math.PI * 2 + isl.twist;
        pts.push(project(cam, w, h, isl.x + Math.cos(a) * rr, yy, isl.z + Math.sin(a) * rr));
      }
      if (pts.some((p) => !p)) continue;
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.strokeStyle = shade(mixFog(step % 2 ? '#a8c46a' : '#7fae5a', pal.skyLow, fog), 1.05);
      ctx.lineWidth = Math.max(2, 13 * pts[0].scale);
      ctx.stroke();
      for (let i = 0; i < 3; i++) {
        const a = rng() * Math.PI * 2;
        lantern(isl.x + Math.cos(a) * rr, yy, isl.z + Math.sin(a) * rr);
      }
    }
    scatter(4, 0.3, 0.65, 0.45, 0.8,
      (x, y, z) => house(x, y, z, 14 + rng() * 8, '#b8643c'));
  } else {
    // Lighthouse island: one tall striped tower, keeper's cottage,
    // and a rotating beam once dusk falls.
    const lx = isl.x + isl.radius * 0.16, lz = isl.z - isl.radius * 0.08;
    const ly = isl.height * 0.9;
    const lb = project(cam, w, h, lx, ly, lz);
    const lt = project(cam, w, h, lx, ly + 118, lz);
    if (lb && lt) {
      const lw = 17 * lb.scale;
      for (let s = 0; s < 5; s++) {
        const y0 = lb.y - (lb.y - lt.y) * (s / 5);
        const y1 = lb.y - (lb.y - lt.y) * ((s + 1) / 5);
        const taper = 1 - s * 0.09;
        ctx.fillStyle = s % 2 ? F('#d94f43') : F(pal.paper);
        ctx.beginPath();
        ctx.moveTo(lb.x - lw * taper / 2, y0);
        ctx.lineTo(lb.x + lw * taper / 2, y0);
        ctx.lineTo(lb.x + lw * (taper - 0.09) / 2, y1);
        ctx.lineTo(lb.x - lw * (taper - 0.09) / 2, y1);
        ctx.closePath(); ctx.fill();
      }
      ctx.beginPath();
      ctx.moveTo(lt.x - lw * 0.42, lt.y);
      ctx.lineTo(lt.x, lt.y - lw * 0.75);
      ctx.lineTo(lt.x + lw * 0.42, lt.y);
      ctx.closePath(); ctx.fillStyle = F('#3a2b4f'); ctx.fill();
      ctx.beginPath(); ctx.arc(lt.x, lt.y - lw * 0.16, Math.max(2.4, lw * 0.3), 0, Math.PI * 2);
      ctx.fillStyle = pal.dusk > 0.2 ? '#ffd98a' : '#fff3d6'; ctx.fill();
      if (pal.dusk > 0.2) {
        const beamA = performance.now() / 2400 + isl.seed % 6;
        ctx.beginPath();
        ctx.moveTo(lt.x, lt.y - lw * 0.16);
        ctx.lineTo(lt.x + Math.cos(beamA) * lw * 15, lt.y - lw * 0.16 + Math.sin(beamA) * lw * 2.4 - lw * 1.6);
        ctx.lineTo(lt.x + Math.cos(beamA) * lw * 15, lt.y - lw * 0.16 + Math.sin(beamA) * lw * 2.4 + lw * 1.6);
        ctx.closePath();
        ctx.fillStyle = 'rgba(255,217,138,0.20)'; ctx.fill();
      }
    }
    house(isl.x - isl.radius * 0.3, isl.height * 0.62, isl.z + isl.radius * 0.18, 26, '#d94f43');
    scatter(5, 0.3, 0.75, 0.36, 0.7, (x, y, z) => tree(x, y, z, 24 + rng() * 22));
    scatter(4, 0.5, 0.88, 0.24, 0.42, (x, y, z) => lantern(x, y, z));
  }
}

function drawBeacon(ctx, w, h, cam, isl, time) {
  const top = project(cam, w, h, isl.x, isl.height + 620, isl.z);
  const base = project(cam, w, h, isl.x, isl.height, isl.z);
  if (!top || !base) return;
  const pulse = 0.22 + 0.08 * Math.sin(time * 3.2);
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
          bx - sinH * i * 15 + cosH * side * Math.sin(time * 5 + i * 0.9) * i * 2.2,
          gate.y - i * i * 1.1 + Math.sin(time * 6 + i + side) * 5,
          bz - cosH * i * 15 - sinH * side * Math.sin(time * 5 + i * 0.9) * i * 2.2);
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

// Paper cloud: a cluster of faceted folded lobes, never one oval.
// Each lobe is an irregular polygon (a creased sheet of card), the
// lobes sit at uneven heights with gaps between their crowns, and
// crease lines run across the bank — so even a far night cloud
// keeps a broken origami silhouette instead of a soft grey slab.
export function drawCloud(ctx, w, h, pal, cam, cloud) {
  const p = project(cam, w, h, cloud.x, cloud.y, cloud.z);
  if (!p || p.depth > 4600 || p.depth < 430) return;
  const fog = Math.min(0.55, p.depth / 4600);
  const fade = Math.min(1, (4600 - p.depth) / 1400) * Math.min(1, (p.depth - 430) / 650);
  if (!cloud._lobes) {
  const rng = makeRng(cloud.seed);
  // 7-9 lobes along the bank, crowns at uneven heights, sizes
  // tapering at the ends; each carries its own facet jitter so no
  // two silhouettes repeat and none is a plain ellipse.
  const lobes = [];
  const count = 7 + Math.floor(rng() * 3);
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const taper = 0.55 + 0.65 * Math.sin(Math.PI * (0.12 + 0.76 * t));
    const jitter = [];
    for (let k = 0; k < 9; k++) jitter.push(0.78 + rng() * 0.42);
    lobes.push({
      ox: (t - 0.5) * cloud.scale * 2.5 + (rng() - 0.5) * cloud.scale * 0.3,
      oy: -(Math.sin(Math.PI * t) * 0.34 + rng() * 0.22) * cloud.scale,
      r: cloud.scale * 0.52 * taper * (0.85 + rng() * 0.4),
      squash: 0.5 + rng() * 0.22,
      jitter,
      seed: rng(),
    });
  }
  cloud._lobes = lobes;
  }
  const lobes = cloud._lobes;
  // Three sheets, mauve underside to lit crown. Contrast is kept
  // up at distance (fog capped) so the facets still read far away;
  // tints follow the hour, violet below and coral-rimmed at night.
  const dusk = pal.dusk;
  const sheets = [
    { dy: 0.26, k: 0.72, tint: mixFog(pal.skyMid, pal.skyTop, dusk * 0.8), alpha: 0.34 },
    { dy: 0.10, k: 0.92, tint: mixFog(pal.paper, pal.skyMid, dusk * 0.72), alpha: 0.34 },
    { dy: -0.06, k: 1.08, tint: mixFog(pal.paper, pal.skyLow, dusk * 0.45), alpha: 0.4 },
  ];
  for (const sheet of sheets) {
    const fill = shade(mixFog(sheet.tint, pal.skyMid, fog), sheet.k * (1 - dusk * 0.18));
    for (const lobe of lobes) {
      const cx = p.x + lobe.ox * p.scale;
      const cy = p.y + (lobe.oy + sheet.dy * cloud.scale) * p.scale;
      const rx = lobe.r * p.scale;
      const ry = rx * lobe.squash;
      if (rx < 2.5) continue;
      // Faceted lobe: 9-gon with per-vertex jitter, flatter base.
      ctx.beginPath();
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2;
        const jr = lobe.jitter[k];
        const vx = cx + Math.cos(a) * rx * jr;
        const vy = cy + Math.sin(a) * ry * jr + (Math.sin(a) > 0.6 ? ry * 0.18 : 0);
        if (k === 0) ctx.moveTo(vx, vy); else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.globalAlpha = sheet.alpha * fade;
      ctx.fillStyle = fill;
      ctx.fill();
    }
  }
  // Crease lines: two folded seams across the crowns, catching the
  // last light — the detail that keeps a distant bank paper, not fog.
  ctx.globalAlpha = 0.35 * fade;
  ctx.strokeStyle = shade(mixFog(pal.paper, pal.skyLow, dusk * 0.4), 1.05 - dusk * 0.25);
  ctx.lineWidth = Math.max(1, cloud.scale * p.scale * 0.035);
  for (const lobe of lobes) {
    if (lobe.seed < 0.35) continue;
    const cx = p.x + lobe.ox * p.scale;
    const cy = p.y + (lobe.oy - 0.06 * cloud.scale) * p.scale;
    const rx = lobe.r * p.scale, ry = rx * lobe.squash;
    if (rx < 6) continue;
    ctx.beginPath();
    ctx.moveTo(cx - rx * 0.75, cy + ry * 0.35);
    ctx.lineTo(cx - rx * 0.1, cy - ry * 0.75);
    ctx.lineTo(cx + rx * 0.55, cy + ry * 0.1);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// A sky lantern: a glowing paper globe with a coral rim, ribbed
// like folded card, flickering as it drifts. 432 of them rise over
// the archipelago. The globe keeps a readable minimum size, so a
// far lantern still reads as a lantern, not a point of light; one
// on the current leg's lantern chain wears a brighter coral ring.
export function drawLantern(ctx, w, h, pal, cam, lantern, time) {
  if (lantern.taken) return;
  const bob = Math.sin(time * 0.9 + lantern.phase) * 9;
  const sway = Math.cos(time * 0.6 + lantern.phase * 1.7) * 7;
  const p = project(cam, w, h, lantern.x + sway, lantern.y + bob, lantern.z);
  if (!p || p.depth > 3400 || p.depth < 90) return;
  const s = Math.min(24, Math.max(3.6, 15 * p.scale));
  const nearFade = Math.min(1, Math.max(0.25, (p.depth - 90) / 160));
  const flicker = (0.85 + 0.15 * Math.sin(time * 7 + lantern.phase * 5)) * nearFade;
  const warm = lantern.tint < 0.6 ? '255,201,102' : (lantern.tint < 0.85 ? '255,160,110' : '255,220,150');
  // Halo first, then the paper globe, then the bright core.
  ctx.beginPath(); ctx.arc(p.x, p.y, s * 2.3, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(${warm},${0.15 * flicker})`; ctx.fill();
  ctx.beginPath(); ctx.ellipse(p.x, p.y, s * 0.82, s, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(${warm},${0.94 * flicker})`; ctx.fill();
  // Folded ribs: two curved creases give the globe its paper shape
  // even when it is only a few pixels across.
  ctx.strokeStyle = `rgba(217,79,67,${0.55 * flicker})`;
  ctx.lineWidth = Math.max(0.8, s * 0.1);
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, s * 0.82 * (side < 0 ? 0.45 : 0.78), s * 0.96, 0, -Math.PI / 2, Math.PI / 2, side < 0);
    ctx.stroke();
  }
  ctx.beginPath(); ctx.ellipse(p.x, p.y + s * 0.12, s * 0.42, s * 0.55, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(255,246,214,${0.95 * flicker})`; ctx.fill();
  // Coral rim and a tiny tail ribbon.
  ctx.strokeStyle = `rgba(217,79,67,${0.8 * flicker})`;
  ctx.lineWidth = Math.max(1, s * 0.14);
  ctx.beginPath(); ctx.ellipse(p.x, p.y - s * 0.92, s * 0.4, s * 0.16, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(p.x, p.y + s);
  ctx.quadraticCurveTo(p.x + s * 0.3, p.y + s * 1.5, p.x - s * 0.1, p.y + s * 1.9);
  ctx.stroke();
  if (lantern.chainGuide) {
    // On the route's lantern chain: a pulsing coral ring marks the
    // next link to thread before the chain timer runs out.
    const pulse = 1 + 0.16 * Math.sin(time * 5 + lantern.phase);
    ctx.beginPath(); ctx.arc(p.x, p.y, s * 1.75 * pulse, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255,120,90,${0.75 * flicker})`;
    ctx.lineWidth = Math.max(1.4, s * 0.16);
    ctx.stroke();
  }
}

// An origami crane circling its island, wings folding as it flies.
export function drawBird(ctx, w, h, pal, cam, bird, island, time) {
  const a = bird.phase + time * bird.speed;
  const x = island.x + Math.cos(a) * bird.orbitR;
  const z = island.z + Math.sin(a) * bird.orbitR;
  const y = bird.orbitY + Math.sin(time * 0.9 + bird.flap) * 16;
  const p = project(cam, w, h, x, y, z);
  if (!p || p.depth > 3200 || p.depth < 60) return;
  const s = Math.max(2.6, 19 * p.scale);
  const flap = Math.sin(time * 7 + bird.flap) * 0.55;
  const dir = bird.speed > 0 ? 1 : -1;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(dir, 1);
  const body = bird.tint < 0.5 ? 'rgb(255,246,232)' : 'rgb(242,216,201)';
  // Two folded wings and a pointed tail: a crane in three facets.
  poly(ctx, [{ x: -s * 1.6, y: -s * (0.35 + flap) }, { x: -s * 0.55, y: -s * 0.12 }, { x: 0, y: s * 0.1 }, { x: -s * 0.2, y: s * 0.34 }], shade(body, 0.86));
  poly(ctx, [{ x: s * 1.6, y: -s * (0.35 + flap) }, { x: s * 0.55, y: -s * 0.12 }, { x: 0, y: s * 0.1 }, { x: s * 0.2, y: s * 0.34 }], shade(body, 1.02));
  poly(ctx, [{ x: -s * 0.2, y: s * 0.34 }, { x: 0, y: -s * 0.42 }, { x: s * 0.2, y: s * 0.34 }], shade(body, 0.94));
  ctx.fillStyle = '#d94f43';
  ctx.beginPath(); ctx.arc(0, -s * 0.42, Math.max(1, s * 0.13), 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// A paper boat sailing its slow ring: folded hull, triangular
// sail, a lantern at the stern that lights as dusk falls.
export function drawBoat(ctx, w, h, pal, cam, boat, island, time) {
  const a = boat.phase + time * boat.speed;
  const x = island.x + Math.cos(a) * boat.orbitR;
  const z = island.z + Math.sin(a) * boat.orbitR;
  const bob = Math.sin(time * 1.4 + boat.phase * 3) * 2.4;
  const p = project(cam, w, h, x, 4 + bob, z);
  if (!p || p.depth > 3800 || p.depth < 80) return;
  const s = Math.max(3, 30 * p.scale);
  const dir = boat.speed > 0 ? 1 : -1;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(dir, 1);
  ctx.rotate(Math.sin(time * 1.1 + boat.phase) * 0.05);
  // Hull: a folded paper boat silhouette.
  poly(ctx, [
    { x: -s, y: -s * 0.32 }, { x: s, y: -s * 0.32 },
    { x: s * 0.62, y: s * 0.22 }, { x: -s * 0.62, y: s * 0.22 },
  ], shade(mixFog('#b8643c', pal.skyLow, Math.min(0.7, p.depth / 3800)), 1));
  // Mast and two sails, cream with a coral stripe.
  ctx.strokeStyle = 'rgba(58,43,79,0.75)';
  ctx.lineWidth = Math.max(1, s * 0.06);
  ctx.beginPath(); ctx.moveTo(0, -s * 0.3); ctx.lineTo(0, -s * 1.85); ctx.stroke();
  poly(ctx, [{ x: s * 0.06, y: -s * 1.8 }, { x: s * 0.06, y: -s * 0.42 }, { x: s * 0.92, y: -s * 0.42 }],
    shade(mixFog(pal.paper, pal.skyLow, Math.min(0.7, p.depth / 3800)), 1.02));
  poly(ctx, [{ x: -s * 0.06, y: -s * 1.55 }, { x: -s * 0.06, y: -s * 0.42 }, { x: -s * 0.72, y: -s * 0.42 }],
    shade(mixFog(boat.sail < 0.5 ? '#f2b879' : '#a8c8d8', pal.skyLow, Math.min(0.7, p.depth / 3800)), 1));
  ctx.fillStyle = '#d94f43';
  ctx.fillRect(s * 0.06, -s * 0.72, s * 0.5, s * 0.14);
  // Stern lantern.
  ctx.beginPath(); ctx.arc(-s * 0.92, -s * 0.52, Math.max(1.4, s * 0.13), 0, Math.PI * 2);
  ctx.fillStyle = pal.dusk > 0.2 ? '#ffd98a' : '#fff0c8'; ctx.fill();
  ctx.restore();
}

// The hero: a big paper plane, seen from behind-above, refolding
// between Glider / Dart / Kite shapes. Vertices morph with foldBlend.
const FOLD_SHAPES = [
  // glider: broad wings swept back, gentle dihedral
  { wingSpan: 1.02, wingSweep: 0.42, dihedral: 0.10, nose: 1.0, keel: 0.30 },
  // dart: narrow, long nose, wings raked far back
  { wingSpan: 0.46, wingSweep: 0.72, dihedral: 0.02, nose: 1.5, keel: 0.46 },
  // kite: wings raised in an upright V, short nose
  { wingSpan: 0.78, wingSweep: 0.18, dihedral: 0.52, nose: 0.9, keel: 0.26 },
];

export function drawPaperPlane(ctx, w, h, pal, plane, time, scaleMul = 1) {
  const from = FOLD_SHAPES[plane.foldFrom];
  const to = FOLD_SHAPES[plane.foldTarget];
  const t = plane.foldBlend;
  const shape = {};
  for (const k of Object.keys(to)) shape[k] = from[k] + (to[k] - from[k]) * t;

  const cx = w / 2;
  const cy = h * 0.72 + Math.sin(plane.flutter * 0.9) * 5;
  const S = Math.min(w, h) * 0.23 * scaleMul;
  const roll = plane.roll;
  const pitchTilt = -plane.pitch * 0.35;
  const flutter = Math.sin(plane.flutter * 2.2) * 0.025 * (1 + plane.speed / 60);

  // Chase view from behind and above. The nose is a long point
  // reaching away into the screen (up), the wings sweep BACK
  // toward the viewer (down and out), and the keel fold hangs
  // below the spine — a paper plane, never a symmetric diamond.
  const nose = [0, -0.66 * shape.nose + pitchTilt, 0];
  const spine = [0, 0.10, 0.10];
  const keel = [0, 0.34 + shape.keel * 0.3, 0.16];
  const wingY = 0.16 + shape.wingSweep * 0.34 - shape.dihedral * 0.85;
  const wingL = [-shape.wingSpan, wingY + flutter, 0.05];
  const wingR = [shape.wingSpan, wingY - flutter, 0.05];
  const foldL = [-shape.wingSpan * 0.38, 0.02 - shape.dihedral * 0.3, -0.06];
  const foldR = [shape.wingSpan * 0.38, 0.02 - shape.dihedral * 0.3, -0.06];
  const tailL = [-shape.wingSpan * 0.30, 0.30 + shape.wingSweep * 0.1, 0.08];
  const tailR = [shape.wingSpan * 0.30, 0.30 + shape.wingSweep * 0.1, 0.08];

  const place = ([x, y]) => {
    const rx = x * Math.cos(roll) - y * Math.sin(roll);
    const ry = x * Math.sin(roll) + y * Math.cos(roll);
    return { x: cx + rx * S, y: cy + ry * S * 0.82 };
  };
  const P = { nose: place(nose), spine: place(spine), keel: place(keel),
    wingL: place(wingL), wingR: place(wingR), foldL: place(foldL), foldR: place(foldR),
    tailL: place(tailL), tailR: place(tailR) };

  // Soft contact shadow under the sheet, offset by bank.
  ctx.beginPath();
  ctx.ellipse(cx + roll * S * 0.3, cy + S * 0.52, S * shape.wingSpan * 0.72, S * 0.1, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(38,28,58,0.18)';
  ctx.fill();

  // Underside first (darker), then the lit top wings, then keel.
  poly(ctx, [P.spine, P.wingL, P.tailL], shade(pal.paper, 0.7));
  poly(ctx, [P.spine, P.tailR, P.wingR], shade(pal.paper, 0.78));
  poly(ctx, [P.nose, P.wingL, P.foldL], shade(pal.paper, 0.88));
  poly(ctx, [P.nose, P.foldR, P.wingR], shade(pal.paper, 1.05));
  poly(ctx, [P.nose, P.foldL, P.spine], shade(pal.paper, 0.8));
  poly(ctx, [P.nose, P.spine, P.foldR], shade(pal.paper, 0.96));
  poly(ctx, [P.spine, P.tailL, P.keel], shade(pal.paper, 0.66));
  poly(ctx, [P.spine, P.keel, P.tailR], shade(pal.paper, 0.74));
  // Coral wingtip stripes: the post livery, readable at a glance.
  const tipL = place([-shape.wingSpan * 0.86, wingY - 0.045, 0]);
  const tipL2 = place([-shape.wingSpan * 0.99, wingY + 0.01, 0]);
  const tipR = place([shape.wingSpan * 0.86, wingY - 0.045, 0]);
  const tipR2 = place([shape.wingSpan * 0.99, wingY + 0.01, 0]);
  poly(ctx, [tipL, tipL2, P.wingL], '#d94f43');
  poly(ctx, [tipR, P.wingR, tipR2], '#d94f43');

  // Crease lines.
  ctx.strokeStyle = 'rgba(58,43,79,0.4)';
  ctx.lineWidth = Math.max(1.2, S * 0.008);
  for (const [a, b] of [[P.nose, P.spine], [P.nose, P.foldL], [P.nose, P.foldR], [P.spine, P.keel]]) {
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  // Red post stripe + stamp near the tail: this plane carries mail.
  const stripeA = place([-0.07, 0.10, 0]);
  const stripeB = place([0.07, 0.10, 0]);
  const stripeC = place([0.04, 0.22, 0]);
  const stripeD = place([-0.04, 0.22, 0]);
  poly(ctx, [stripeA, stripeB, stripeC, stripeD], '#d94f43');
  // Parcel bundle strapped under the spine.
  const parcel = place([0, 0.26, 0]);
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
