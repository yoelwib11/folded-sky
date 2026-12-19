// FOLDED SKY sound: synthesized paper, wind and post-office chimes.
// No audio files; everything is WebAudio, started on first input.

let ctx = null;
let master = null;
let windGain = null;
let muted = false;

export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  // Looping filtered noise = wind over paper wings.
  const len = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buffer; src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass'; filter.frequency.value = 640; filter.Q.value = 0.6;
  windGain = ctx.createGain(); windGain.gain.value = 0;
  src.connect(filter).connect(windGain).connect(master);
  src.start();
}

export function setWind(speed, flying) {
  if (!ctx || !windGain) return;
  const target = flying ? Math.min(0.32, 0.04 + speed / 320) : 0;
  windGain.gain.setTargetAtTime(target, ctx.currentTime, 0.25);
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export function isMuted() { return muted; }

function tone(freq, when, dur, type = 'sine', vol = 0.22) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type; osc.frequency.value = freq;
  gain.gain.setValueAtTime(0, ctx.currentTime + when);
  gain.gain.linearRampToValueAtTime(vol, ctx.currentTime + when + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + when + dur);
  osc.connect(gain).connect(master);
  osc.start(ctx.currentTime + when);
  osc.stop(ctx.currentTime + when + dur + 0.05);
}

function paperRustle(when = 0, dur = 0.18, vol = 0.16) {
  if (!ctx) return;
  const len = Math.floor(ctx.sampleRate * dur);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'highpass'; filter.frequency.value = 2400;
  const gain = ctx.createGain(); gain.gain.value = vol;
  src.connect(filter).connect(gain).connect(master);
  src.start(ctx.currentTime + when);
}

export const sfx = {
  refold() { paperRustle(0, 0.22, 0.2); paperRustle(0.09, 0.16, 0.13); },
  gate() { tone(880, 0, 0.35, 'triangle', 0.2); tone(1318, 0.09, 0.45, 'triangle', 0.18); },
  letter() { tone(1174, 0, 0.18, 'sine', 0.16); paperRustle(0.02, 0.1, 0.08); },
  deliver() { tone(659, 0, 0.3, 'triangle', 0.22); tone(880, 0.12, 0.3, 'triangle', 0.22); tone(1108, 0.24, 0.5, 'triangle', 0.2); },
  stamp() { paperRustle(0, 0.08, 0.1); tone(196, 0.02, 0.22, 'sine', 0.32); tone(98, 0.02, 0.3, 'sine', 0.24); },
  crash() { paperRustle(0, 0.5, 0.3); tone(147, 0, 0.6, 'triangle', 0.2); },
  win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.14, 0.55, 'triangle', 0.2)); },
  click() { tone(740, 0, 0.08, 'triangle', 0.12); },
};
