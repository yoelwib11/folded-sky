// FOLDED SKY interface drawing: lit paper instruments, the fold
// diagram, compass tape, postcard panels and stamp marks.
// Typography is part of the world: a serif display face for titles,
// a clean grotesque for instruments, both from the system stack so
// the game loads nothing over the network.

import { FOLDS, headingDegrees, compassPoint } from './flight.js';

export const FONT_DISPLAY = 'Georgia, "Times New Roman", serif';
export const FONT_UI = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';
export const INK = '#3a2b4f';
export const CREAM = '#fff6e8';
export const CORAL = '#d94f43';
export const GOLD = '#ffc94d';

export function panel(ctx, x, y, w, h, fill = 'rgba(38,28,58,0.72)', stroke = 'rgba(255,246,232,0.35)') {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

export function text(ctx, str, x, y, size, color, align = 'left', font = FONT_UI, weight = 700) {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

export function keyCap(ctx, label, x, y) {
  ctx.font = `700 13px ${FONT_UI}`;
  const w = ctx.measureText(label).width + 16;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - 12, w, 24, 6);
  ctx.fillStyle = CREAM;
  ctx.fill();
  ctx.strokeStyle = 'rgba(58,43,79,0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();
  text(ctx, label, x, y + 1, 13, INK, 'center');
  return w;
}

// Compass tape across the top: heading always readable at a glance.
export function drawCompass(ctx, w, plane) {
  const deg = headingDegrees(plane);
  const tapeW = Math.min(460, w * 0.42);
  const x0 = w / 2 - tapeW / 2;
  panel(ctx, x0, 14, tapeW, 44);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x0, 14, tapeW, 44, 14); ctx.clip();
  for (let d = -60; d <= 60; d += 15) {
    const heading = ((Math.round(deg / 15) * 15 + d) % 360 + 360) % 360;
    const rel = ((heading - deg + 540) % 360) - 180;
    const x = w / 2 + rel * (tapeW / 120);
    const major = heading % 45 === 0;
    ctx.strokeStyle = major ? GOLD : 'rgba(255,246,232,0.6)';
    ctx.lineWidth = major ? 2.4 : 1.2;
    ctx.beginPath(); ctx.moveTo(x, 44); ctx.lineTo(x, major ? 30 : 37); ctx.stroke();
    if (major && x > x0 + 16 && x < x0 + tapeW - 16) text(ctx, compassPoint(heading), x, 25, 14, heading === 0 ? CORAL : CREAM, 'center');
  }
  ctx.restore();
  // Centre needle + numeric heading.
  ctx.beginPath();
  ctx.moveTo(w / 2 - 7, 58); ctx.lineTo(w / 2 + 7, 58); ctx.lineTo(w / 2, 48);
  ctx.closePath(); ctx.fillStyle = CORAL; ctx.fill();
  text(ctx, `${String(Math.round(deg)).padStart(3, '0')}° ${compassPoint(deg)}`, w / 2, 76, 17, CREAM, 'center');
}

// Round paper dial for altitude / speed.
function dial(ctx, cx, cy, r, value, max, label, unit, danger) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(38,28,58,0.78)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,246,232,0.4)'; ctx.lineWidth = 2; ctx.stroke();
  const start = Math.PI * 0.75, sweep = Math.PI * 1.5;
  for (let i = 0; i <= 10; i++) {
    const a = start + (i / 10) * sweep;
    const inner = i % 5 === 0 ? r * 0.78 : r * 0.86;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * r * 0.94, cy + Math.sin(a) * r * 0.94);
    ctx.strokeStyle = 'rgba(255,246,232,0.65)';
    ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2;
    ctx.stroke();
  }
  const frac = Math.max(0, Math.min(1, value / max));
  const na = start + frac * sweep;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(na) * r * 0.8, cy + Math.sin(na) * r * 0.8);
  ctx.strokeStyle = danger ? CORAL : GOLD;
  ctx.lineWidth = 3.4; ctx.lineCap = 'round'; ctx.stroke(); ctx.lineCap = 'butt';
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.11, 0, Math.PI * 2);
  ctx.fillStyle = CREAM; ctx.fill();
  text(ctx, `${Math.round(value)}`, cx, cy + r * 0.26, r * 0.38, danger ? '#ff9d8a' : CREAM, 'center');
  text(ctx, label, cx, cy + r * 0.55, 10, 'rgba(255,246,232,0.9)', 'center');
  text(ctx, unit, cx, cy + r * 0.72, 9, 'rgba(255,246,232,0.65)', 'center');
}

export function drawInstruments(ctx, w, h, plane, verticalSpeed) {
  const r = Math.min(64, h * 0.095);
  dial(ctx, r + 24, h - r - 24, r, Math.max(0, plane.y), 800, 'ALTITUDE', 'metres', plane.y < 70);
  dial(ctx, r * 3 + 92, h - r - 24, r, plane.speed * 3.6, 320, 'SPEED', 'km/h', plane.stalled);
  if (plane.stalled) {
    const blink = Math.floor(performance.now() / 280) % 2 === 0;
    if (blink) text(ctx, 'STALL — DIVE OR REFOLD', r * 2 + 58, h - r * 2 - 48, 17, '#ff9d8a', 'center');
  }
  // Vertical speed ribbon beside the altimeter.
  const vx = r * 2 + 58, vy = h - r - 24;
  panel(ctx, vx - 17, vy - r, 34, r * 2);
  const frac = Math.max(-1, Math.min(1, verticalSpeed / 18));
  ctx.fillStyle = frac >= 0 ? '#8adcAA' : '#ff9d8a';
  const midY = vy;
  ctx.fillRect(vx - 8, frac >= 0 ? midY - frac * (r - 12) : midY, 16, Math.abs(frac) * (r - 12));
  text(ctx, 'V/S', vx, vy + r - 12, 11, CREAM, 'center');
}

// The fold diagram: three silhouettes, the active fold lit gold.
// This is the mechanic made visible, not a footnote.
export function drawFoldDiagram(ctx, w, h, plane) {
  const boxW = 252, boxH = 118;
  const x0 = w - boxW - 22, y0 = h - boxH - 22;
  panel(ctx, x0, y0, boxW, boxH);
  text(ctx, 'FOLD', x0 + 16, y0 + 20, 13, 'rgba(255,246,232,0.75)');
  const shapes = [
    { span: 35, sweep: 16, dih: 2, nose: 24 },   // glider: broad, swept back
    { span: 16, sweep: 24, dih: 0, nose: 30 },   // dart: narrow, long nose
    { span: 26, sweep: 4, dih: 20, nose: 22 },   // kite: wings raised in a V
  ];
  FOLDS.forEach((fold, i) => {
    const cx = x0 + 46 + i * 80;
    const cy = y0 + 58;
    const active = plane.foldTarget === i;
    if (active) {
      ctx.beginPath(); ctx.roundRect(cx - 37, y0 + 30, 74, 62, 10);
      ctx.fillStyle = 'rgba(255,201,77,0.22)'; ctx.fill();
      ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.stroke();
    }
    const s = shapes[i];
    ctx.beginPath();
    ctx.moveTo(cx, cy - s.nose);
    ctx.lineTo(cx - s.span, cy + s.sweep - s.dih);
    ctx.lineTo(cx - s.span * 0.34, cy + 8);
    ctx.lineTo(cx, cy + 18);
    ctx.lineTo(cx + s.span * 0.34, cy + 8);
    ctx.lineTo(cx + s.span, cy + s.sweep - s.dih);
    ctx.closePath();
    ctx.fillStyle = active ? GOLD : 'rgba(255,246,232,0.55)';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx, cy - s.nose); ctx.lineTo(cx, cy + 18);
    ctx.strokeStyle = 'rgba(58,43,79,0.55)'; ctx.lineWidth = 1.4; ctx.stroke();
    text(ctx, fold.name, cx, y0 + boxH - 14, 13, active ? GOLD : 'rgba(255,246,232,0.8)', 'center');
    keyCap(ctx, fold.key, cx + 26, y0 + 42);
  });
}

// Wind readout: arrow + strength, so crosswind is a decision.
export function drawWind(ctx, w, wind, plane) {
  const x = w - 78, y = 52;
  panel(ctx, x - 52, 14, 104, 76);
  text(ctx, 'WIND', x, 30, 12, 'rgba(255,246,232,0.75)', 'center');
  const rel = wind.heading - plane.heading;
  ctx.save();
  ctx.translate(x, y + 6);
  ctx.rotate(rel);
  ctx.beginPath();
  ctx.moveTo(0, -17); ctx.lineTo(7, 8); ctx.lineTo(0, 3); ctx.lineTo(-7, 8);
  ctx.closePath(); ctx.fillStyle = GOLD; ctx.fill();
  ctx.restore();
  text(ctx, `${Math.round(wind.speed * 3.6)} km/h`, x, 80, 13, CREAM, 'center');
}

// Postmark stamp: rotated ring + island name + date, inked on paper.
export function drawPostmark(ctx, cx, cy, r, label, sub, color = CORAL) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.14);
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.88;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2); ctx.stroke();
  text(ctx, label, 0, -r * 0.16, r * 0.3, color, 'center', FONT_DISPLAY, 700);
  text(ctx, sub, 0, r * 0.24, r * 0.22, color, 'center', FONT_UI, 700);
  ctx.restore();
  ctx.globalAlpha = 1;
}

// Menu button with key cap; returns its rect for mouse hit-testing.
export function menuButton(ctx, x, y, w, label, key, primary = false) {
  const h = 52;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12);
  ctx.fillStyle = primary ? CORAL : 'rgba(38,28,58,0.82)';
  ctx.fill();
  ctx.strokeStyle = primary ? GOLD : 'rgba(255,246,232,0.45)';
  ctx.lineWidth = 2; ctx.stroke();
  text(ctx, label, x + 18, y + h / 2 + 1, Math.min(20, w / 8.6), CREAM);
  if (key) keyCap(ctx, key, x + w - 26, y + h / 2);
  return { x, y, w, h, label };
}

export function statChip(ctx, x, y, value, label) {
  const w = 118, h = 66;
  panel(ctx, x, y, w, h, 'rgba(38,28,58,0.85)', 'rgba(255,201,77,0.55)');
  text(ctx, String(value), x + w / 2, y + 24, 27, GOLD, 'center', FONT_DISPLAY, 700);
  text(ctx, label, x + w / 2, y + 50, 12, CREAM, 'center');
  return w;
}

// Twelve postmasters, one flat-paper portrait style: a bust in a
// stamp frame, each keeper distinct — hijab, peci, bun, glasses,
// moustache — so the briefing has a human face, not just a name.
const PORTRAITS = [
  { skin: '#c98a5e', hair: '#4a3428', style: 'bun', shirt: '#d94f43', glasses: true, bg: '#f2b879' },        // Bu Lastri
  { skin: '#a86a42', hair: '#e8e2d4', style: 'peci', shirt: '#2f7d8c', beard: true, bg: '#a8c8d8' },        // Pak Haji Umar
  { skin: '#d9a06a', hair: '#d8d2c4', style: 'bun', shirt: '#7a4a7e', glasses: true, bg: '#f2d8c9' },        // Nenek Sari
  { skin: '#b87a4e', hair: '#2e2118', style: 'short', shirt: '#e08a3c', bg: '#cfe0b8' },                     // Bang Dedi
  { skin: '#e0aa72', hair: '#3a2b4f', style: 'hijab', shirt: '#4a7a9e', bg: '#f7ead2', hijab: '#7fae9e' },   // Bu Ratna
  { skin: '#c98a5e', hair: '#2e2118', style: 'short', shirt: '#5d8a52', glasses: true, bg: '#f2b879' },     // Pak Bimo
  { skin: '#e8b47e', hair: '#241a30', style: 'long', shirt: '#d94f43', bg: '#a8c8d8' },                      // Mbak Wulan
  { skin: '#a86a42', hair: '#6b5a4a', style: 'short', shirt: '#8a5a3a', moustache: true, bg: '#f2d8c9' },     // Pak Slamet
  { skin: '#d9a06a', hair: '#3a2b4f', style: 'hijab', shirt: '#c96f8e', bg: '#cfe0b8', hijab: '#e8b4c4' },   // Bu Ani
  { skin: '#b87a4e', hair: '#2e2118', style: 'cap', shirt: '#2f7d8c', bg: '#f7ead2' },                       // Bang Yudi
  { skin: '#c98a5e', hair: '#e8e2d4', style: 'bun', shirt: '#7a4a7e', glasses: true, bg: '#f2b879' },        // Nenek Painem
  { skin: '#b87a4e', hair: '#d8d2c4', style: 'cap', shirt: '#3a2b4f', moustache: true, glasses: true, bg: '#e8c8a8' }, // Pak Wirya
];

export function drawPostmasterPortrait(ctx, cx, cy, r, index) {
  const spec = PORTRAITS[index % PORTRAITS.length];
  ctx.save();
  // Stamp frame: dashed perforation ring over a tinted ground.
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = spec.bg; ctx.fill();
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = CORAL; ctx.lineWidth = 2; ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath(); ctx.arc(cx, cy, r - 3, 0, Math.PI * 2); ctx.clip();

  // Shoulders and shirt with a paper collar.
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.95, cy + r);
  ctx.quadraticCurveTo(cx - r * 0.9, cy + r * 0.42, cx - r * 0.34, cy + r * 0.36);
  ctx.lineTo(cx + r * 0.34, cy + r * 0.36);
  ctx.quadraticCurveTo(cx + r * 0.9, cy + r * 0.42, cx + r * 0.95, cy + r);
  ctx.closePath(); ctx.fillStyle = spec.shirt; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.2, cy + r * 0.36); ctx.lineTo(cx, cy + r * 0.62); ctx.lineTo(cx + r * 0.2, cy + r * 0.36);
  ctx.closePath(); ctx.fillStyle = CREAM; ctx.fill();
  // A tiny envelope badge on the chest: the post, worn proudly.
  ctx.fillStyle = CREAM;
  ctx.fillRect(cx + r * 0.3, cy + r * 0.66, r * 0.3, r * 0.2);
  ctx.strokeStyle = 'rgba(58,43,79,0.6)'; ctx.lineWidth = 1;
  ctx.strokeRect(cx + r * 0.3, cy + r * 0.66, r * 0.3, r * 0.2);
  ctx.fillStyle = CORAL;
  ctx.fillRect(cx + r * 0.5, cy + r * 0.69, r * 0.07, r * 0.08);

  // Neck and face.
  ctx.fillStyle = spec.skin;
  ctx.fillRect(cx - r * 0.13, cy + r * 0.18, r * 0.26, r * 0.24);
  ctx.beginPath(); ctx.ellipse(cx, cy - r * 0.14, r * 0.42, r * 0.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = spec.skin; ctx.fill();
  // Ears.
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.arc(cx + side * r * 0.42, cy - r * 0.1, r * 0.1, 0, Math.PI * 2);
    ctx.fillStyle = spec.skin; ctx.fill();
  }
  // Hair / head covering, one folded shape per keeper.
  ctx.fillStyle = spec.style === 'hijab' ? spec.hijab : spec.hair;
  if (spec.style === 'hijab') {
    ctx.beginPath();
    ctx.ellipse(cx, cy - r * 0.16, r * 0.56, r * 0.66, 0, Math.PI, Math.PI * 2);
    ctx.quadraticCurveTo(cx + r * 0.58, cy + r * 0.5, cx + r * 0.34, cy + r * 0.52);
    ctx.lineTo(cx - r * 0.34, cy + r * 0.52);
    ctx.quadraticCurveTo(cx - r * 0.58, cy + r * 0.5, cx - r * 0.56, cy - r * 0.16);
    ctx.closePath(); ctx.fill();
    // Face window cut back in.
    ctx.beginPath(); ctx.ellipse(cx, cy - r * 0.12, r * 0.38, r * 0.46, 0, 0, Math.PI * 2);
    ctx.fillStyle = spec.skin; ctx.fill();
  } else if (spec.style === 'peci') {
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.4, cy - r * 0.42);
    ctx.lineTo(cx - r * 0.34, cy - r * 0.78);
    ctx.quadraticCurveTo(cx, cy - r * 0.92, cx + r * 0.34, cy - r * 0.78);
    ctx.lineTo(cx + r * 0.4, cy - r * 0.42);
    ctx.closePath(); ctx.fillStyle = INK; ctx.fill();
  } else if (spec.style === 'cap') {
    ctx.beginPath(); ctx.ellipse(cx, cy - r * 0.44, r * 0.44, r * 0.3, 0, Math.PI, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + r * 0.3, cy - r * 0.42, r * 0.34, r * 0.09, 0.15, 0, Math.PI * 2);
    ctx.fillStyle = CORAL; ctx.fill();
  } else if (spec.style === 'long') {
    ctx.beginPath();
    ctx.ellipse(cx, cy - r * 0.2, r * 0.52, r * 0.62, 0, Math.PI * 0.95, Math.PI * 2.05);
    ctx.lineTo(cx + r * 0.5, cy + r * 0.55); ctx.lineTo(cx + r * 0.3, cy + r * 0.55);
    ctx.lineTo(cx + r * 0.34, cy - r * 0.1);
    ctx.lineTo(cx - r * 0.34, cy - r * 0.1);
    ctx.lineTo(cx - r * 0.3, cy + r * 0.55); ctx.lineTo(cx - r * 0.5, cy + r * 0.55);
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx, cy - r * 0.1, r * 0.38, r * 0.46, 0, 0, Math.PI * 2);
    ctx.fillStyle = spec.skin; ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx, cy - r * 0.42, r * 0.4, r * 0.24, 0, Math.PI, Math.PI * 2);
    ctx.fillStyle = spec.hair; ctx.fill();
  } else {
    // Bun or short crop: a folded cap of hair over the crown.
    ctx.beginPath(); ctx.ellipse(cx, cy - r * 0.34, r * 0.44, r * 0.36, 0, Math.PI, Math.PI * 2); ctx.fill();
    if (spec.style === 'bun') {
      ctx.beginPath(); ctx.arc(cx, cy - r * 0.72, r * 0.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + r * 0.14, cy - r * 0.8, r * 0.07, 0, Math.PI * 2);
      ctx.fillStyle = GOLD; ctx.fill();
    }
  }
  // Face: brows, eyes, nose, a keeper's smile, blush.
  ctx.strokeStyle = 'rgba(58,43,79,0.85)';
  ctx.lineWidth = Math.max(1.2, r * 0.035);
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + side * r * 0.24 - r * 0.09, cy - r * 0.26);
    ctx.quadraticCurveTo(cx + side * r * 0.24, cy - r * 0.31, cx + side * r * 0.24 + r * 0.09, cy - r * 0.26);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(cx + side * r * 0.2, cy - r * 0.14, r * 0.045, 0, Math.PI * 2);
    ctx.fillStyle = INK; ctx.fill();
    ctx.beginPath(); ctx.arc(cx + side * r * 0.32, cy + r * 0.04, r * 0.09, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(217,79,67,0.28)'; ctx.fill();
  }
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 0.1);
  ctx.quadraticCurveTo(cx + r * 0.06, cy + r * 0.02, cx, cy + r * 0.06);
  ctx.strokeStyle = 'rgba(58,43,79,0.55)'; ctx.stroke();
  if (spec.beard) {
    ctx.beginPath(); ctx.ellipse(cx, cy + r * 0.24, r * 0.34, r * 0.3, 0, 0, Math.PI); ctx.fillStyle = spec.hair; ctx.fill();
  }
  if (spec.moustache) {
    ctx.beginPath(); ctx.ellipse(cx, cy + r * 0.12, r * 0.2, r * 0.07, 0, 0, Math.PI * 2);
    ctx.fillStyle = spec.hair; ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(cx, cy + r * 0.08, r * 0.17, Math.PI * 0.15, Math.PI * 0.85);
  ctx.strokeStyle = 'rgba(58,43,79,0.9)';
  ctx.lineWidth = Math.max(1.4, r * 0.04); ctx.stroke();
  if (spec.glasses) {
    ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.2, r * 0.032);
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.arc(cx + side * r * 0.2, cy - r * 0.14, r * 0.15, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.05, cy - r * 0.16); ctx.lineTo(cx + r * 0.05, cy - r * 0.16);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  ctx.restore();
}
