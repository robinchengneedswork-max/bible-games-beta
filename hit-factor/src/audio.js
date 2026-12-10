// audio.js — recorded samples (sounds/, all CC0, see sounds/CREDITS.md) over a small procedural layer.
// Lazy AudioContext (created on the first click). Any sample that fails to load or decode (old Safari
// and OGG) falls back to its synthesised version, so the game never goes silent.
//
// Buses: dry -> master, and a send into an "outdoor range" echo (a generated impulse response: a slap
// off the berm plus a short diffuse tail). Plate hits are positioned in 3D (PannerNode; the listener
// follows the camera). Wind is a looping noise bed whose level and brightness follow your speed.

let AC = null, MASTER = null, ECHO = null, SLOWF = null;
// A zip straight to the speakers (not through the slow-motion filter): a noise sweep and a pitch glide between f0 and f1.
function zip(f0, f1, dur) {
  if (!AC) return;
  const t = AC.currentTime, n = AC.createBufferSource(), bp = AC.createBiquadFilter(), g = AC.createGain(), o = AC.createOscillator(), og = AC.createGain();
  n.buffer = noiseBuf(); bp.type = "bandpass"; bp.Q.value = 2.5;
  bp.frequency.setValueAtTime(f0 * 4, t); bp.frequency.exponentialRampToValueAtTime(f1 * 4, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.32, t + dur * 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.type = "sawtooth"; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  og.gain.setValueAtTime(0.06, t); og.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(bp).connect(g).connect(AC.destination); o.connect(og).connect(AC.destination);
  n.start(t); n.stop(t + dur + 0.05); o.start(t); o.stop(t + dur + 0.05);
}
// Sword bits, also straight to the speakers: a band-passed noise sweep (f0 -> f1), a struck-blade ring (inharmonic partials),
// a low body thump.
function swoosh(dur, gain, f0, f1, at = 0) {
  if (!AC) return;
  const t = AC.currentTime + at, n = AC.createBufferSource(), bp = AC.createBiquadFilter(), g = AC.createGain();
  n.buffer = noiseBuf(); bp.type = "bandpass"; bp.Q.value = 1.6;
  bp.frequency.setValueAtTime(f0, t); bp.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + dur * 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(bp).connect(g).connect(AC.destination);
  n.start(t, Math.random()); n.stop(t + dur + 0.05);
}
function bladeRing(freqs, dur, gain, at = 0) {
  if (!AC) return;
  const t = AC.currentTime + at;
  freqs.forEach((f, i) => {
    const o = AC.createOscillator(), g = AC.createGain(), d = dur * (1 - i * 0.18);
    o.type = "sine"; o.frequency.setValueAtTime(f * (1 + (Math.random() - 0.5) * 0.01), t);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain / (1 + i * 0.5), t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(AC.destination); o.start(t); o.stop(t + d + 0.05);
  });
}
function thunk(at, gain) {
  if (!AC) return;
  const t = AC.currentTime + at, o = AC.createOscillator(), g = AC.createGain();
  o.type = "sine"; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
  g.gain.setValueAtTime(gain * 0.5, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t + 0.35);
}
const BUF = {};
const SAMPLES = {
  shot: ["shot-ppq.wav", "shot-1911.wav"], shotFar: ["shot-ppq-far.wav"],
  click: ["metalClick.ogg"], latch: ["metalLatch.ogg"], pot: ["metalPot1.ogg", "metalPot2.ogg", "metalPot3.ogg"],
  belt: ["beltHandle1.ogg", "beltHandle2.ogg"], cloth: ["cloth1.ogg", "cloth2.ogg", "cloth3.ogg"], thud: ["dropLeather.ogg"],
};

function audioInit() {
  if (!AC) {
    try {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      MASTER = AC.createGain(); MASTER.gain.value = 0.7;
      // Bullet time muffles the world (user 2026-12-06: "cf super hot fast vs slow audio and the zipping noise between the two"):
      // everything goes through one low-pass that SFX.slow() closes down.
      SLOWF = AC.createBiquadFilter(); SLOWF.type = "lowpass"; SLOWF.frequency.value = 20000; SLOWF.Q.value = 0.9;
      MASTER.connect(SLOWF).connect(AC.destination);
      ECHO = AC.createConvolver(); ECHO.buffer = rangeImpulse();
      const wet = AC.createGain(); wet.gain.value = 0.35;
      ECHO.connect(wet).connect(MASTER);
      startWind();
      loadSamples();
    } catch (e) { AC = null; }
  }
  if (AC && AC.state === "suspended") AC.resume();
}

function loadSamples() {
  for (const [k, files] of Object.entries(SAMPLES)) {
    BUF[k] = [];
    for (const f of files) fetch("sounds/" + f).then(r => (r.ok ? r.arrayBuffer() : Promise.reject()))
      .then(a => new Promise((res, rej) => AC.decodeAudioData(a, res, rej))).then(b => BUF[k].push(b)).catch(() => {});
  }
}
const has = k => BUF[k] && BUF[k].length > 0;

// An outdoor range: nothing for 20 ms, a slap off the berm ~110 ms later, then a short diffuse tail.
function rangeImpulse() {
  const len = Math.floor(AC.sampleRate * 1.4), ir = AC.createBuffer(2, len, AC.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = Math.floor(AC.sampleRate * 0.02); i < len; i++) {
      const t = i / AC.sampleRate;
      d[i] = (Math.random() * 2 - 1) * 0.35 * Math.exp(-t * 4.5);
    }
    const slap = Math.floor(AC.sampleRate * (0.11 + c * 0.012));
    for (let i = 0; i < 300; i++) d[slap + i] += (Math.random() * 2 - 1) * 0.9 * (1 - i / 300);
  }
  return ir;
}

// Play a sample (random pick of its variants). opts: gain, rate, jitter (rate +/-), echo (send), at {x,y,z},
// lp (a low-pass cutoff in Hz: takes the clatter off).
function play(k, opts = {}) {
  if (!AC || !has(k)) return false;
  const src = AC.createBufferSource(), g = AC.createGain();
  src.buffer = BUF[k][Math.floor(Math.random() * BUF[k].length)];
  src.playbackRate.value = (opts.rate || 1) * (1 + (Math.random() - 0.5) * 2 * (opts.jitter || 0));
  g.gain.value = opts.gain ?? 1;
  let out = src.connect(g);
  if (opts.lp) { const f = AC.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = opts.lp; f.Q.value = 0.5; out = out.connect(f); }
  if (opts.at) {
    const p = AC.createPanner();
    Object.assign(p, { panningModel: "HRTF", distanceModel: "inverse", refDistance: 3, rolloffFactor: 0.8 });
    setParam(p, "positionX", opts.at.x); setParam(p, "positionY", opts.at.y); setParam(p, "positionZ", opts.at.z);
    out = out.connect(p);
  }
  out.connect(MASTER);
  if (opts.echo) { const s = AC.createGain(); s.gain.value = opts.echo; out.connect(s).connect(ECHO); }
  src.start(AC.currentTime + (opts.delay || 0));
  return true;
}
function setParam(node, name, v) { if (node[name]) node[name].value = v; }

// The listener rides the camera.
function audioListener(cam) {
  if (!AC) return;
  const L = AC.listener, f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), u = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
  if (L.positionX) {
    L.positionX.value = cam.position.x; L.positionY.value = cam.position.y; L.positionZ.value = cam.position.z;
    L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = f.z; L.upX.value = u.x; L.upY.value = u.y; L.upZ.value = u.z;
  } else if (L.setPosition) { L.setPosition(cam.position.x, cam.position.y, cam.position.z); L.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); }
}

// ------------------------------------------------------------------------------ procedural bits
function noise(dur, gain, freq, type = "lowpass", at = 0, echo = 0) {
  if (!AC) return;
  const n = Math.max(1, Math.floor(AC.sampleRate * dur)), buf = AC.createBuffer(1, n, AC.sampleRate), ch = buf.getChannelData(0);
  for (let i = 0; i < n; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.5);
  const src = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  src.buffer = buf; f.type = type; f.frequency.value = freq; g.gain.value = gain;
  src.connect(f).connect(g).connect(MASTER);
  if (echo) { const s = AC.createGain(); s.gain.value = echo; g.connect(s).connect(ECHO); }
  src.start(AC.currentTime + at);
}
function tone(freq, dur, gain, type = "sine", at = 0, slide = 0) {
  if (!AC) return;
  const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime + at;
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(MASTER); o.start(t); o.stop(t + dur + 0.02);
}

// Footsteps (user 2026-12-04: the Kenney RPG steps "sound like Unturned" - leather boots on wood). Now
// synthesised trainers on a roof: a soft heel thump (low noise + a 70-95 Hz body), then 25-45 ms later a
// short gritty toe scuff (band-passed noise, brighter at speed). Feet alternate a little left/right. The
// surface you're on adds its own voice: a container booms hollow, an I-beam rings tight and metallic.
// One shared noise buffer, read from a random offset: no allocation per step.
let NOISE = null, FOOT = 1;
function noiseBuf() {
  if (!NOISE) { const n = AC.sampleRate * 2; NOISE = AC.createBuffer(1, n, AC.sampleRate); const d = NOISE.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; }
  return NOISE;
}
function burst(bus, t, dur, gain, type, freq, q = 0.7) {
  const src = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  src.buffer = noiseBuf(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(bus);
  src.start(t, Math.random() * 1.5, dur + 0.02);
}
function partial(bus, t, freq, dur, gain, slide = 1) {
  const o = AC.createOscillator(), g = AC.createGain();
  o.frequency.setValueAtTime(freq, t); if (slide !== 1) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.03);
}
// k: 0..1 how hard (speed or a landing); surface: "roof" | "container" | "metal".
function footstep(k, surface = "roof", heavy = false) {
  if (!AC) return;
  const t = AC.currentTime, bus = AC.createGain(), pan = AC.createStereoPanner ? AC.createStereoPanner() : null;
  FOOT = -FOOT;
  bus.gain.value = (heavy ? 0.55 : 0.16 + 0.2 * k) * (0.9 + Math.random() * 0.2);
  if (pan) { pan.pan.value = FOOT * 0.12; bus.connect(pan).connect(MASTER); } else bus.connect(MASTER);
  const j = () => 1 + (Math.random() - 0.5) * 0.16;
  // heel
  burst(bus, t, heavy ? 0.09 : 0.045, 0.9, "lowpass", (heavy ? 260 : 340) * j());
  partial(bus, t, (heavy ? 70 : 88) * j(), heavy ? 0.14 : 0.07, heavy ? 0.9 : 0.5, 0.7);
  // toe scuff: grit on the roof's concrete
  const dt = heavy ? 0.03 : 0.045 - 0.02 * k;
  burst(bus, t + dt, 0.03 + 0.02 * k, 0.22 + 0.25 * k, "bandpass", (2200 + 1600 * k) * j(), 1.1);
  if (k > 0.5 || heavy) burst(bus, t + dt + 0.012, 0.025, 0.12, "highpass", 5000 * j(), 0.5);   // a fleck of grit at a run
  if (surface === "container") {     // hollow corrugated box under you
    partial(bus, t, 62 * j(), heavy ? 0.35 : 0.22, heavy ? 0.8 : 0.45, 0.85);
    burst(bus, t, 0.12, 0.35, "bandpass", 180 * j(), 3);
    partial(bus, t + 0.002, 410 * j(), 0.08, 0.06);
  } else if (surface === "metal") {  // an I-beam: tight, ringing
    for (const [f, g, d] of [[520, 0.12, 0.16], [1270, 0.07, 0.12], [2310, 0.04, 0.08]]) partial(bus, t, f * j(), (heavy ? 1.6 : 1) * d, g);
  }
}
// What's underfoot: the last platform you stood on.
function surfaceOf(pl) {
  const b = pl && pl.lastPlat;
  return !b ? "roof" : b.kind === "container" ? "container" : b.kind === "beam" ? "metal" : "roof";
}

// Struck steel: a handful of inharmonic partials (a flat plate's modes), each ringing down, the low ones
// longest. Placed at the plate (HRTF), with the range echo. This is the "ding".
const PLATE_MODES = [[1, 1, 1], [2.32, 0.45, 0.6], [4.25, 0.22, 0.35], [6.63, 0.1, 0.22]];   // ratio, level, decay share
// (user 2026-12-03: "less dingy"): a bullet's smack (a short noise burst) leads, the modes ring under a low-pass
// so it reads as a heavy steel plate down range, not a bell. dull 0..1 deadens it further (a no-shoot).
function ring(at, f0, gain, dur, dull = 0) {
  if (!AC) return;
  const t = AC.currentTime, bus = AC.createGain(), lp = AC.createBiquadFilter();
  bus.gain.value = gain;
  lp.type = "lowpass"; lp.frequency.value = f0 * (3.2 - dull * 1.8); lp.Q.value = 0.4;
  bus.connect(lp);
  let out = lp;
  if (at) {
    const p = AC.createPanner();
    Object.assign(p, { panningModel: "HRTF", distanceModel: "inverse", refDistance: 8, rolloffFactor: 0.6 });
    setParam(p, "positionX", at.x); setParam(p, "positionY", at.y); setParam(p, "positionZ", at.z);
    out = lp.connect(p);
  }
  out.connect(MASTER);
  const e = AC.createGain(); e.gain.value = 0.35; out.connect(e).connect(ECHO);
  const n = Math.floor(AC.sampleRate * 0.05), nb = AC.createBuffer(1, n, AC.sampleRate), nd = nb.getChannelData(0);
  for (let i = 0; i < n; i++) nd[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
  const ns = AC.createBufferSource(), nf = AC.createBiquadFilter(), ng = AC.createGain();
  ns.buffer = nb; nf.type = "bandpass"; nf.frequency.value = f0 * 1.5; nf.Q.value = 0.7; ng.gain.value = 1.6;
  ns.connect(nf).connect(ng).connect(bus); ns.start(t);
  dur *= 1 - dull * 0.5;
  for (const [r, lvl, dec] of PLATE_MODES) {
    const o = AC.createOscillator(), g = AC.createGain(), d = dur * dec;
    o.type = "sine"; o.frequency.value = f0 * r * (1 + (Math.random() - 0.5) * 0.01);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(lvl * 0.7, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(bus); o.start(t); o.stop(t + d + 0.05);
  }
}

// Wind (user 2026-12-03: the old one was "staticky ... and kind of loud that blocks everything out"; wanted
// "whooshy like wind"). Now: soft rumbly noise through two resonant band-passes, one each side, whose
// pitch and level wander in slow gusts; speed raises the pitch and opens it up. No hiss on top (a low-pass
// at 1.4 kHz) and quiet: it sits under the footsteps and the steel, never over them.
let WIND = null;
function startWind() {
  const n = AC.sampleRate * 4, buf = AC.createBuffer(1, n, AC.sampleRate), d = buf.getChannelData(0);
  let b0 = 0, b1 = 0;
  for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b0 = 0.995 * b0 + w * 0.06; b1 = 0.9 * b1 + w * 0.2; d[i] = b0 * 0.8 + b1 * 0.25; }
  // fade the loop seam
  for (let i = 0; i < 2000; i++) { const k = i / 2000; d[i] *= k; d[n - 1 - i] *= k; }
  const lp = AC.createBiquadFilter(), g = AC.createGain();
  lp.type = "lowpass"; lp.frequency.value = 1400; lp.Q.value = 0.3; g.gain.value = 0;
  lp.connect(g).connect(MASTER);
  const sides = [-1, 1].map((pan, i) => {
    const src = AC.createBufferSource(), f = AC.createBiquadFilter(), sg = AC.createGain();
    src.buffer = buf; src.loop = true; src.playbackRate.value = i ? 1.07 : 0.93;
    f.type = "bandpass"; f.Q.value = 2.2; f.frequency.value = 300; sg.gain.value = 0.5;
    let node = src.connect(f).connect(sg);
    if (AC.createStereoPanner) { const p = AC.createStereoPanner(); p.pan.value = pan * 0.6; node = node.connect(p); }
    node.connect(lp); src.start(0, i * 1.7);
    return { f, sg, gust: Math.random(), v: 0 };
  });
  WIND = { g, sides };
}
// speed m/s; airborne adds a little rush. Called every frame.
function audioWind(speed, air) {
  if (!WIND) return;
  const k = Math.max(0, Math.min(1, (speed - 4.5) / 9)), t = AC.currentTime;
  WIND.g.gain.setTargetAtTime(k * k * 0.16 + (air && k > 0 ? 0.02 : 0), t, 0.25);
  for (const sd of WIND.sides) {
    // a gust: a slow random walk 0..1 (each side its own)
    sd.v += (Math.random() - 0.5) * 0.04 - (sd.gust - 0.5) * 0.002; sd.v *= 0.97;
    sd.gust = Math.max(0, Math.min(1, sd.gust + sd.v * 0.05));
    sd.f.frequency.setTargetAtTime(220 + k * 520 + sd.gust * 260, t, 0.3);
    sd.sg.gain.setTargetAtTime(0.3 + sd.gust * 0.7, t, 0.3);
  }
}

const SFX = {
  // Layers: the recorded crack, a sub thump you feel more than hear, the slide cycling a beat later.
  shot() {
    if (!play("shot", { gain: 0.9, jitter: 0.04, echo: 0.5 })) { noise(0.25, 1.0, 2600, "lowpass", 0, 0.4); noise(0.08, 0.6, 7000, "highpass"); }
    tone(72, 0.14, 0.55, "sine", 0, 0.45);
    play("click", { gain: 0.35, rate: 1.9, delay: 0.035 });
  },
  // Hit markers: the right plate gets a bright two-note ding (the "crit"), a wrong one a dull tick.
  hitmark(kind) {
    // (user 2026-12-03: "still kind of arcadey ... less dingy"): no musical ding any more - a short dry tick
    // in your head that says "that counted", the steel itself does the rest.
    if (kind === "crit") { noise(0.025, 0.22, 3200, "bandpass"); tone(180, 0.05, 0.12, "sine", 0, 0.6); }
    else noise(0.02, 0.1, 900, "bandpass");
  },
  // Bullet time: a falling whoosh in, a rising one out.
  btStart() { tone(900, 0.45, 0.16, "triangle", 0, 0.13); tone(55, 0.6, 0.25, "sine"); },
  btEnd() { tone(140, 0.25, 0.12, "triangle", 0, 7.8); },
  brass() { if (!play("click", { gain: 0.18, rate: 3.2, delay: 0.38 + Math.random() * 0.1 })) tone(6200, 0.03, 0.05, "sine", 0.4); },
  click() { if (!play("click", { gain: 0.7, rate: 1.4 })) tone(2400, 0.02, 0.25, "square"); },
  // The right plate: steel ring at the plate, plus the shatter.
  right(at) { play("pot", { at, gain: 0.5, rate: 1.1, jitter: 0.05, lp: 3000 }); ring(at, 520 * (1 + (Math.random() - 0.5) * 0.06), 0.55, 0.9); },
  // An order question's plate in its turn: the steel rings a step higher each time (1, 2, 3 ... then the
  // full ring on the last).
  seqHit(at, n) { ring(at, 440 * Math.pow(1.12, n - 1), 0.45, 0.6); },
  // A no-shoot: a dull clank at the plate and a low warning.
  wrong(at) { ring(at, 300, 0.5, 0.35, 1); play("pot", { at, gain: 0.8, rate: 0.55, lp: 1500 }); tone(110, 0.3, 0.14, "triangle", 0.06, 0.8); },
  impact(at) { if (!play("thud", { at, gain: 0.5, rate: 1.6, jitter: 0.1 })) noise(0.06, 0.25, 1200); },
  magIn() { if (!play("click", { gain: 0.9, rate: 0.9 })) { tone(1400, 0.03, 0.3, "square"); noise(0.04, 0.3, 2500); } },
  seat() { if (!play("latch", { gain: 0.9, rate: 1.2 })) { tone(220, 0.06, 0.4, "triangle"); noise(0.03, 0.4, 1500); } },
  rack() { if (!play("latch", { gain: 1, rate: 0.95 })) { noise(0.05, 0.5, 3500); noise(0.05, 0.6, 2200, "lowpass", 0.11); } else play("click", { gain: 0.8, rate: 1.1, delay: 0.1 }); },
  drop() { if (!play("thud", { gain: 0.6, rate: 1.4 })) noise(0.05, 0.3, 2000); },
  fumble() { play("click", { gain: 0.6, rate: 0.8 }); if (!play("thud", { gain: 0.8, rate: 1.2, delay: 0.25 })) noise(0.08, 0.5, 1200, "lowpass", 0.25); },
  pickup() { if (!play("belt", { gain: 0.8 })) noise(0.06, 0.3, 1800); },
  beep() { tone(2100, 0.45, 0.35, "square"); },
  tick() { tone(1000, 0.06, 0.15, "square"); },
  step(speed, surface) { footstep(Math.max(0, Math.min(1, (speed - 3) / 9)), surface); },
  jump() { if (!play("cloth", { gain: 0.6, rate: 1.2, jitter: 0.1 })) noise(0.12, 0.12, 600); },
  land(surface) { footstep(1, surface, true); play("cloth", { gain: 0.25, rate: 0.9, jitter: 0.1, lp: 2500 }); },
  slide() { play("cloth", { gain: 0.8, rate: 0.7 }); noise(0.5, 0.16, 1100, "bandpass"); },
  vault() { if (!play("cloth", { gain: 0.7, rate: 1.0 })) noise(0.1, 0.15, 900); },
  wallrun() { play("cloth", { gain: 0.7, rate: 0.8 }); noise(0.6, 0.1, 700, "bandpass"); },
  // Gates: a breaker pops (sparks, a fizz), the shutter rolls up, the lockout alarm, the searchlight's klaxon.
  breaker() { noise(0.18, 0.5, 4200, "highpass"); tone(1800, 0.08, 0.2, "square", 0, 0.4); tone(90, 0.25, 0.25, "sawtooth", 0.02, 0.6); },
  shutter() { noise(1.1, 0.22, 900, "bandpass"); for (let k = 0; k < 9; k++) tone(160 + k * 6, 0.04, 0.12, "square", k * 0.11); },
  lockout() { for (let k = 0; k < 5; k++) { tone(880, 0.22, 0.22, "square", k * 0.5); tone(660, 0.22, 0.22, "square", k * 0.5 + 0.25); } },
  spotted() { tone(520, 0.5, 0.25, "sawtooth", 0, 1.6); tone(520, 0.5, 0.2, "sawtooth", 0.55, 1.6); },
  glass() { noise(0.35, 0.5, 5000, "highpass"); tone(3200, 0.05, 0.12, "sine", 0.02); },
  draw() { if (!play("belt", { gain: 0.7, rate: 1.3 })) noise(0.05, 0.3, 2000); play("click", { gain: 0.5, rate: 1.2, delay: 0.12 }); },
  // Drones: a rising whine as one arrives, the zap, the pop when you shoot one down.
  droneIn() { tone(240, 0.6, 0.08, "sawtooth", 0, 1.8); },
  zap() { noise(0.4, 0.6, 3000, "bandpass"); tone(60, 0.35, 0.35, "square", 0, 3); tone(1200, 0.25, 0.12, "sawtooth", 0.02, 0.3); },
  // Enemies (enemies.js): a charging whine is the tell (get behind something), the bolt a short electric spit.
  charge(dur = 0.85) { tone(320, dur, 0.07, "sawtooth", 0, 3.2); tone(640, dur, 0.04, "sine", 0, 3.2); },
  // Into / out of slow motion: the world muffles (or opens back up) and a zip down (or up) between the two.
  slow(on) {
    if (!AC || !SLOWF || SFX._slow === on) return;
    SFX._slow = on;
    SLOWF.frequency.cancelScheduledValues(AC.currentTime);
    SLOWF.frequency.setTargetAtTime(on ? 520 : 20000, AC.currentTime, on ? 0.06 : 0.12);
    if (on) zip(1400, 90, 0.42); else zip(110, 1500, 0.3);
  },
  fieldDown() { tone(220, 0.9, 0.3, "sawtooth", 0, 0.25); noise(0.8, 0.35, 1800, "bandpass"); tone(1400, 0.4, 0.1, "square", 0, 0.2); },   // a containment field collapsing
  fieldHum(level) {
    if (!AC) return;
    if (!SFX._fh) { const o = AC.createOscillator(), g = AC.createGain(), f = AC.createBiquadFilter(); o.type = "sawtooth"; o.frequency.value = 60; f.type = "lowpass"; f.frequency.value = 320; g.gain.value = 0; o.connect(f).connect(g).connect(MASTER); o.start(); SFX._fh = g; }
    SFX._fh.gain.setTargetAtTime(Math.min(0.07, level * 0.07), AC.currentTime, 0.15);
  },
  // Riding a line (sprint "vocab"): a rail = a metal scrape with a low rumble; a zipline = a trolley whine that climbs with speed.
  // One running voice, faded by level (0 = off), like fieldHum.
  ride(kind, speed) {
    if (!AC) return;
    if (!SFX._ride) {
      const src = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(), o = AC.createOscillator(), og = AC.createGain();
      src.buffer = noiseBuf(); src.loop = true; f.type = "bandpass"; f.Q.value = 3; g.gain.value = 0;
      o.type = "sawtooth"; o.frequency.value = 70; og.gain.value = 0;
      src.connect(f).connect(g).connect(MASTER); o.connect(og).connect(MASTER); src.start(); o.start();
      SFX._ride = { f, g, o, og };
    }
    const R = SFX._ride, t = AC.currentTime, on = kind ? Math.min(1, 0.4 + speed / 20) : 0;
    R.f.frequency.setTargetAtTime(kind === "zip" ? 1800 + speed * 120 : 2600 + speed * 40, t, 0.05);
    R.o.frequency.setTargetAtTime(kind === "zip" ? 300 + speed * 18 : 55 + speed * 2, t, 0.05);
    R.g.gain.setTargetAtTime(on * (kind === "zip" ? 0.05 : 0.11), t, 0.04);
    R.og.gain.setTargetAtTime(on * (kind === "zip" ? 0.012 : 0.03), t, 0.04);
  },
  glass() { for (let i = 0; i < 7; i++) tone(2600 + Math.random() * 3800, 0.25 + Math.random() * 0.3, 0.05, "sine", i * 0.025, 0.2); noise(0.5, 0.6, 5200, "highpass"); thunk(0, 0.5); },   // a pane giving way
  glint() { tone(3400, 0.5, 0.05, "sine", 0, 0.3); tone(5100, 0.35, 0.03, "sine", 0.05, 0.3); },                   // a scope catching the light, far off
  rusher() { tone(520, 0.12, 0.08, "square", 0, 1.6); tone(780, 0.1, 0.06, "square", 0.1, 1.4); },                  // a little bot waking up
  railOn() { tone(1900, 0.25, 0.12, "triangle", 0, 0.6); tone(2850, 0.18, 0.06, "sine", 0, 0.5); noise(0.1, 0.4, 3000, "bandpass"); },   // a clang onto the pipe
  zipOn() { tone(880, 0.16, 0.08, "square", 0, 0.4); noise(0.12, 0.3, 2400, "bandpass"); },
  pad() { noise(0.6, 0.5, 700, "lowpass"); tone(140, 0.4, 0.2, "sawtooth", 0, 0.4); zip(200, 900, 0.35); },                              // the fan's gust
  checkpoint() { tone(1320, 0.12, 0.08, "sine"); tone(1760, 0.18, 0.07, "sine", 0.07); },
  lock() { tone(2600, 0.07, 0.16, "square"); tone(2600, 0.07, 0.16, "square", 0.11); tone(3100, 0.12, 0.14, "square", 0.22); },   // locked: move NOW
  shotDown() { noise(0.35, 0.6, 2400, "bandpass"); tone(90, 0.5, 0.4, "sawtooth", 0, 0.4); tone(1400, 0.3, 0.15, "square", 0.02, 0.3); },
  slash() { noise(0.16, 0.4, 2600, "bandpass"); tone(180, 0.18, 0.1, "sawtooth", 0, 1.8); tone(900, 0.12, 0.05, "sine", 0, 0.5); },   // the laser knife: a whoosh with a hum in it
  katana() { noise(0.3, 0.55, 3200, "bandpass"); tone(120, 0.45, 0.18, "sawtooth", 0, 2.6); tone(2400, 0.25, 0.08, "sine", 0.02, 0.6); },   // cranked up: a bigger, ringing cut
  // The finisher's sword (user 2026-12-07: "need some sword noises in the finisher"). Straight to the speakers, past the slow-motion
  // muffle (the finisher is slow motion): a bright "shing" as the blade runs out, a whoosh + bite + ring on each right answer,
  // a dull clash on a wrong one, a flurry for the kill.
  // Shot down (user 2026-12-07: "more dramatic if we die to robot"): straight to the speakers, past the slow-motion muffle the
  // world drops into - a hard hit, a low boom, ringing ears, two heartbeats; the mech adds a grinding roar.
  death(mech) {
    if (!AC) return;
    thunk(0, 1.4); swoosh(0.35, 0.6, 3000, 400); thunk(0.05, 1);
    const t = AC.currentTime;
    const o = AC.createOscillator(), g = AC.createGain();                 // the ringing in your ears
    o.type = "sine"; o.frequency.value = 3700;
    g.gain.setValueAtTime(0.0001, t + 0.15); g.gain.exponentialRampToValueAtTime(0.05, t + 0.4); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.9);
    o.connect(g).connect(AC.destination); o.start(t + 0.15); o.stop(t + 2);
    const b = AC.createOscillator(), bg = AC.createGain();                // the boom under it
    b.type = "sine"; b.frequency.setValueAtTime(70, t); b.frequency.exponentialRampToValueAtTime(28, t + 1.4);
    bg.gain.setValueAtTime(0.5, t); bg.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
    b.connect(bg).connect(AC.destination); b.start(t); b.stop(t + 1.6);
    thunk(0.75, 0.7); thunk(0.95, 0.5); thunk(1.45, 0.45); thunk(1.65, 0.32);   // heartbeats
    if (mech) {
      const r = AC.createOscillator(), rf = AC.createBiquadFilter(), rg = AC.createGain();
      r.type = "sawtooth"; r.frequency.setValueAtTime(95, t + 0.25); r.frequency.exponentialRampToValueAtTime(38, t + 1.5);
      rf.type = "lowpass"; rf.frequency.value = 700; rf.Q.value = 6;
      rg.gain.setValueAtTime(0.0001, t + 0.25); rg.gain.exponentialRampToValueAtTime(0.22, t + 0.45); rg.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
      r.connect(rf).connect(rg).connect(AC.destination); r.start(t + 0.25); r.stop(t + 1.7);
      swoosh(0.9, 0.18, 300, 120, 0.3);
    }
  },
  // The mech going up: a crack, a deep boom with a long tail, debris rattling down after.
  explode() {
    if (!AC) return;
    const t = AC.currentTime;
    swoosh(0.08, 0.9, 6000, 1500); thunk(0, 1.6); thunk(0.03, 1.2);
    const n = AC.createBufferSource(), lp = AC.createBiquadFilter(), g = AC.createGain();
    n.buffer = noiseBuf(); lp.type = "lowpass"; lp.frequency.setValueAtTime(2400, t); lp.frequency.exponentialRampToValueAtTime(120, t + 2.2);
    g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
    n.connect(lp).connect(g).connect(AC.destination); n.start(t, Math.random()); n.stop(t + 2.5);
    const b = AC.createOscillator(), bg = AC.createGain();
    b.type = "sine"; b.frequency.setValueAtTime(60, t); b.frequency.exponentialRampToValueAtTime(24, t + 1.8);
    bg.gain.setValueAtTime(0.8, t); bg.gain.exponentialRampToValueAtTime(0.0001, t + 1.9);
    b.connect(bg).connect(AC.destination); b.start(t); b.stop(t + 2);
    for (let k = 0; k < 7; k++) bladeRing([300 + Math.random() * 500, 900 + Math.random() * 900], 0.25, 0.05, 0.6 + Math.random() * 1.1);   // bits landing
  },
  swordDraw() { swoosh(0.5, 0.3, 1800, 7000); bladeRing([2350, 3540, 5120, 7020], 1.4, 0.08, 0.06); },
  swordCut(k = 0) {
    swoosh(0.22, 0.42, 900 + k * 120, 4200);
    swoosh(0.08, 0.35, 5000, 2200, 0.13);                                 // the bite through the armour
    bladeRing([1650 + k * 90, 2480 + k * 130, 3910, 5600], 0.9, 0.07, 0.15);
    thunk(0.15, 0.5);
  },
  swordClash() { bladeRing([820, 1270, 1960, 3100], 0.6, 0.12, 0); swoosh(0.12, 0.35, 2600, 900); thunk(0, 0.7); },
  swordFlurry() { for (let k = 0; k < 6; k++) { swoosh(0.14, 0.3, 1200 + k * 300, 5200, k * 0.07); } bladeRing([1900, 2870, 4300, 6100], 1.6, 0.09, 0.45); thunk(0.42, 0.9); },
  dronePopUp() { tone(180, 0.35, 0.12, "sawtooth", 0, 3.2); noise(0.25, 0.25, 1800, "bandpass"); tone(1600, 0.08, 0.1, "square", 0.18); },   // up over the wall
  hornet() { for (let i = 0; i < 3; i++) tone(620 + i * 40, 0.9, 0.06, "sawtooth", i * 0.03, 1.9); noise(0.8, 0.18, 3800, "bandpass"); },   // an angry, rising whine: you know it's a hornet
  knocked() { thunk(0, 0.9); noise(0.3, 0.5, 600, "lowpass"); tone(70, 0.4, 0.3, "sine", 0, -0.5); },                    // the knock off a pipe / wall
  spiderUp() { for (let i = 0; i < 4; i++) tone(240 + i * 30, 0.08, 0.12, "square", i * 0.09, -0.3); },                 // legs clattering up the wall
  shieldUp() { tone(160, 0.5, 0.12, "sawtooth", 0, 2.4); tone(900, 0.3, 0.05, "sine", 0.1, 0.8); },                       // the field humming back on
  droneBy() { tone(260, 0.7, 0.07, "sawtooth", 0, 0.55); noise(0.6, 0.12, 900, "bandpass"); },   // a drone passing close: once, not a hum
  bolt() { noise(0.12, 0.35, 2600, "bandpass"); tone(1500, 0.16, 0.12, "square", 0, 0.35); },
  mechWake() { tone(55, 1.4, 0.4, "sawtooth", 0, 1.25); tone(82, 1.2, 0.25, "square", 0.1, 0.9); noise(0.9, 0.2, 300, "lowpass"); },
  mechStomp() { tone(48, 0.25, 0.3, "sine", 0, 0.6); noise(0.12, 0.18, 400, "lowpass"); },
  mechDown() { tone(70, 1.6, 0.45, "sawtooth", 0, 0.4); noise(1.4, 0.4, 600, "lowpass"); tone(900, 0.6, 0.12, "square", 0.2, 0.3); },
  dronePop() { noise(0.25, 0.55, 2500); tone(700, 0.18, 0.18, "square", 0, 0.25); },
  // The rotor hum of the nearest drone: one oscillator pair kept running, its level set each frame (0..1).
  hum(level) {
    if (!AC) return;
    if (!SFX._hum) {
      const o1 = AC.createOscillator(), o2 = AC.createOscillator(), f = AC.createBiquadFilter(), g = AC.createGain();
      o1.type = "sawtooth"; o1.frequency.value = 180; o2.type = "sawtooth"; o2.frequency.value = 186;
      f.type = "bandpass"; f.frequency.value = 900; f.Q.value = 1.2; g.gain.value = 0;
      o1.connect(f); o2.connect(f); f.connect(g).connect(MASTER); o1.start(); o2.start();
      SFX._hum = g;
    }
    SFX._hum.gain.setTargetAtTime(Math.min(0.12, level * 0.12), AC.currentTime, 0.08);
  },
  bay() { tone(196, 0.5, 0.18, "sine", 0, 0.7); noise(0.3, 0.08, 500, "lowpass"); },   // a low "done" thump, not a chime
  done() { [0, 0.18, 0.36].forEach(t => tone(2100, 0.14, 0.3, "square", t)); },
};
