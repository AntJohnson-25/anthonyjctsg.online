// Read-aloud, a few tiny sounds, and music.
// speak(): Grandma Lou's recorded line for the key (granny.js), or a clip assets/audio/clips.json maps the key to.
// Never a device voice. Music: drop mp3s in assets/music/ and list them in assets/music/tracks.json:
//   { "title": "song-for-the-title.mp3", "play": ["song1.mp3", "song2.mp3"] }
// One <audio> element that swaps src (iPhone Safari ignores .volume, so no crossfading pairs).
import { settings, store } from "./save.js";
import { LINES } from "./granny.js";

let actx = null, clips = {}, currentClip = null;

let voiced = new Set(), lastPick = {};
export async function loadAudio() {
  try { const r = await fetch("assets/audio/clips.json"); if (r.ok) clips = await r.json(); } catch (e) { clips = {}; }
  try { const r = await fetch("assets/voice/voiced.json"); if (r.ok) voiced = new Set(await r.json()); } catch (e) { /* no Granny clips yet */ }
  try { const r = await fetch("assets/music/tracks.json"); if (r.ok) Music.list = await r.json(); } catch (e) { /* no music yet */ }
}
export function unlockAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!actx && AC) actx = new AC();
  if (actx && actx.state === "suspended") actx.resume();
  Music.kick();
}
export function stopSpeech() {
  if (currentClip) { currentClip.pause(); currentClip = null; Music.duck(false); }
}
// Grandma Lou is the only voice (granny.js): key = her moment, and one of her recorded takes plays (a different one from
// last time when she has several). No key, or no recording for it: silence. There is no device / text-to-speech voice
// at all (it used to fill in, and when a clip was cut off it read the same line again over her). `text` is unused,
// kept so callers read clearly.
export function speak(text, key) {
  if (!settings().readAloud) return;   // Grown-ups: "Grandma Lou talks"
  const id = pickTake(key);
  const file = id ? "assets/voice/" + id + ".mp3" : key && clips[key] ? "assets/audio/" + clips[key] : null;
  if (!file) return;
  stopSpeech();
  playClip(file);
}
export const hasLine = (key) => !!pickTake(key, true);
function pickTake(key, peek) {
  if (!key || !LINES[key]) return null;
  const takes = LINES[key].map((_, i) => key + "_" + i).filter((id) => voiced.has(id));
  if (!takes.length) return null;
  if (peek) return takes[0];
  let id = takes[Math.floor(Math.random() * takes.length)];
  if (takes.length > 1 && id === lastPick[key]) id = takes[(takes.indexOf(id) + 1) % takes.length];
  return (lastPick[key] = id);
}
function playClip(src) {
  const a = new Audio(src); currentClip = a;
  Music.duck(true);
  a.onended = a.onerror = () => { if (currentClip === a) { currentClip = null; Music.duck(false); } };
  // a clip cut off by the next one (or blocked before the first tap) just stays quiet
  a.play().catch(() => { if (currentClip === a) { currentClip = null; Music.duck(false); } });
}

function tone(freq, dur, { type = "sine", vol = 0.14, slide = 0, delay = 0 } = {}) {
  if (!actx) return;
  const t0 = actx.currentTime + delay, o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(actx.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}
// a musical note and a drum (the laptop's Music Maker, the drum kit)
export const note = (freq, o = {}) => tone(freq, o.dur || 0.5, { type: "triangle", vol: 0.16, ...o });
export function drum(kind, delay = 0, vol = 1) {
  if (!actx) return;
  const t0 = actx.currentTime + delay, out = actx.createGain(); out.connect(actx.destination);
  const o = (f0, f1, dur, v, type = "sine") => { const s = actx.createOscillator(), g = actx.createGain(); s.type = type; s.frequency.setValueAtTime(f0, t0); s.frequency.exponentialRampToValueAtTime(f1, t0 + dur); g.gain.setValueAtTime(v * vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur); s.connect(g).connect(out); s.start(t0); s.stop(t0 + dur + 0.02); };
  const n = (dur, v, hz, type = "highpass") => { if (!noiseBuf) { noiseBuf = actx.createBuffer(1, actx.sampleRate, actx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } const s = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain(); s.buffer = noiseBuf; f.type = type; f.frequency.value = hz; g.gain.setValueAtTime(v * vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur); s.connect(f).connect(g).connect(out); s.start(t0); s.stop(t0 + dur + 0.02); };
  if (kind === "kick") o(150, 42, 0.28, 0.6); else if (kind === "snare") { n(0.18, 0.3, 1500); o(210, 140, 0.1, 0.2, "triangle"); } else if (kind === "hat") n(0.05, 0.16, 7000); else if (kind === "crash") n(0.9, 0.22, 4500);
  else if (kind === "tom") o(220, 110, 0.26, 0.42); else if (kind === "tom2") o(150, 75, 0.32, 0.46); else if (kind === "clap") n(0.12, 0.3, 1100, "bandpass");
}
let noiseBuf = null;
export const audioNow = () => (actx ? actx.currentTime : performance.now() / 1000);
export const sfx = {
  tap: () => tone(660, 0.06, { type: "triangle", vol: 0.08 }),
  coin: () => { tone(988, 0.08, { type: "square", vol: 0.05 }); tone(1319, 0.18, { type: "square", vol: 0.05, delay: 0.07 }); },
  yay: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, { type: "triangle", delay: i * 0.08, vol: 0.1 })),
  boop: () => tone(260, 0.2, { type: "triangle", slide: -90, vol: 0.1 }),
  hit: () => tone(880, 0.09, { type: "triangle", vol: 0.1 }),
  miss: () => tone(200, 0.1, { type: "sine", vol: 0.06 })
};

// ---------------------------------------------------------------- music
const el = typeof Audio !== "undefined" ? new Audio() : null;
let want = null, cur = null, deck = [], ducked = false;
const level = () => (settings().musicOn ? settings().musicVol * (ducked ? 0.35 : 1) : 0);
function apply() { if (!el) return; el.volume = level(); el.muted = !settings().musicOn; }
function play(file, loop) {
  if (!el || !file) return;
  cur = file; el.loop = loop; el.src = "assets/music/" + file; apply();
  if (settings().musicOn) { const p = el.play(); if (p && p.catch) p.catch(() => {}); }
}
function nextSong() {
  const list = (Music.list && Music.list.play) || [];
  if (!list.length) return null;
  if (!deck.length) { deck = list.slice().sort(() => Math.random() - 0.5); if (deck[0] === cur && deck.length > 1) deck.push(deck.shift()); }
  return deck.shift();
}
if (el) {
  el.addEventListener("ended", () => { if (want === "play") play(nextSong(), false); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) el.pause(); else if (cur && settings().musicOn) el.play().catch(() => {}); });
}
export const Music = {
  list: null,
  scene(name) {
    if (name === want) return;
    want = name;
    if (!this.list) return;
    if (name === "title") play(this.list.title || nextSong(), !!this.list.title);
    else play(nextSong(), false);
  },
  kick() { if (el && cur && el.paused && settings().musicOn) el.play().catch(() => {}); else if (!cur && want && this.list) { const w = want; want = null; this.scene(w); } },
  duck(on) { ducked = on; apply(); },
  toggle() { settings().musicOn = !settings().musicOn; store(); apply(); if (settings().musicOn) this.kick(); else if (el) el.pause(); return settings().musicOn; },
  setVolume(v) { settings().musicVol = v; store(); apply(); },
  get has() { return !!(this.list && ((this.list.play && this.list.play.length) || this.list.title)); }
};
