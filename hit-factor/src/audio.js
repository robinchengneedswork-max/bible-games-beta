// audio.js — recorded samples (sounds/, all CC0, see sounds/CREDITS.md) over a small procedural layer.
// Lazy AudioContext (created on the first click). Any sample that fails to load or decode (old Safari
// and OGG) falls back to its synthesised version, so the game never goes silent.
//
// Buses: dry -> master, and a send into an "outdoor range" echo (a generated impulse response: a slap
// off the berm plus a short diffuse tail). Plate hits are positioned in 3D (PannerNode; the listener
// follows the camera). Wind is a looping noise bed whose level and brightness follow your speed.

let AC = null, MASTER = null, ECHO = null;
const BUF = {};
const SAMPLES = {
  shot: ["shot-ppq.wav", "shot-1911.wav"], shotFar: ["shot-ppq-far.wav"],
  step: ["footstep00.ogg", "footstep01.ogg", "footstep02.ogg", "footstep03.ogg", "footstep04.ogg", "footstep05.ogg", "footstep06.ogg", "footstep07.ogg", "footstep08.ogg", "footstep09.ogg"],
  click: ["metalClick.ogg"], latch: ["metalLatch.ogg"], pot: ["metalPot1.ogg", "metalPot2.ogg", "metalPot3.ogg"],
  belt: ["beltHandle1.ogg", "beltHandle2.ogg"], cloth: ["cloth1.ogg", "cloth2.ogg", "cloth3.ogg"], thud: ["dropLeather.ogg"],
};

function audioInit() {
  if (!AC) {
    try {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      MASTER = AC.createGain(); MASTER.gain.value = 0.7; MASTER.connect(AC.destination);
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

// Struck steel: a handful of inharmonic partials (a flat plate's modes), each ringing down, the low ones
// longest. Placed at the plate (HRTF), with the range echo. This is the "ding".
const PLATE_MODES = [[1, 1, 1], [2.32, 0.5, 0.7], [4.25, 0.3, 0.45], [6.63, 0.16, 0.3]];   // ratio, level, decay share
function ring(at, f0, gain, dur) {
  if (!AC) return;
  const t = AC.currentTime, bus = AC.createGain();
  bus.gain.value = gain;
  let out = bus;
  if (at) {
    const p = AC.createPanner();
    Object.assign(p, { panningModel: "HRTF", distanceModel: "inverse", refDistance: 8, rolloffFactor: 0.6 });
    setParam(p, "positionX", at.x); setParam(p, "positionY", at.y); setParam(p, "positionZ", at.z);
    out = bus.connect(p);
  }
  out.connect(MASTER);
  const s = AC.createGain(); s.gain.value = 0.35; out.connect(s).connect(ECHO);
  for (const [r, lvl, dec] of PLATE_MODES) {
    const o = AC.createOscillator(), g = AC.createGain(), d = dur * dec;
    o.type = "sine"; o.frequency.value = f0 * r * (1 + (Math.random() - 0.5) * 0.01);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(lvl, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(bus); o.start(t); o.stop(t + d + 0.05);
  }
}

// Wind: two seconds of noise on loop through a band-pass; speed opens it up and brings it in.
let WIND = null;
function startWind() {
  const n = AC.sampleRate * 2, buf = AC.createBuffer(1, n, AC.sampleRate), d = buf.getChannelData(0);
  let b = 0;
  for (let i = 0; i < n; i++) { b = 0.985 * b + (Math.random() * 2 - 1) * 0.12; d[i] = b; }
  const src = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  src.buffer = buf; src.loop = true; f.type = "bandpass"; f.Q.value = 0.6; f.frequency.value = 400; g.gain.value = 0;
  src.connect(f).connect(g).connect(MASTER); src.start();
  WIND = { f, g };
}
// speed m/s; airborne adds a little rush.
function audioWind(speed, air) {
  if (!WIND) return;
  const k = Math.max(0, Math.min(1, (speed - 3) / 10)), t = AC.currentTime;
  WIND.g.gain.setTargetAtTime(k * k * 0.5 + (air ? 0.05 : 0), t, 0.15);
  WIND.f.frequency.setTargetAtTime(300 + k * 1500, t, 0.2);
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
    if (kind === "crit") { tone(1568, 0.45, 0.2, "sine"); tone(3136, 0.2, 0.05, "sine"); }   // a clean G6 ding, in your head
    else tone(520, 0.06, 0.1, "triangle");
  },
  // Bullet time: a falling whoosh in, a rising one out.
  btStart() { tone(900, 0.45, 0.16, "triangle", 0, 0.13); tone(55, 0.6, 0.25, "sine"); },
  btEnd() { tone(140, 0.25, 0.12, "triangle", 0, 7.8); },
  brass() { if (!play("click", { gain: 0.18, rate: 3.2, delay: 0.38 + Math.random() * 0.1 })) tone(6200, 0.03, 0.05, "sine", 0.4); },
  click() { if (!play("click", { gain: 0.7, rate: 1.4 })) tone(2400, 0.02, 0.25, "square"); },
  // The right plate: steel ring at the plate, plus the shatter.
  right(at) { play("pot", { at, gain: 0.5, rate: 1.1, jitter: 0.05, lp: 3000 }); ring(at, 880 * (1 + (Math.random() - 0.5) * 0.04), 0.5, 1.3); },
  // An order question's plate in its turn: the steel rings a step higher each time (1, 2, 3 ... then the
  // full ring on the last).
  seqHit(at, n) { ring(at, 660 * Math.pow(1.26, n - 1), 0.45, 0.8); },
  // A no-shoot: a dull clank at the plate and a low warning.
  wrong(at) { ring(at, 330, 0.45, 0.35); play("pot", { at, gain: 0.8, rate: 0.55, lp: 1500 }); tone(140, 0.4, 0.2, "sawtooth", 0.08, 0.8); },
  impact(at) { if (!play("thud", { at, gain: 0.5, rate: 1.6, jitter: 0.1 })) noise(0.06, 0.25, 1200); },
  magIn() { if (!play("click", { gain: 0.9, rate: 0.9 })) { tone(1400, 0.03, 0.3, "square"); noise(0.04, 0.3, 2500); } },
  seat() { if (!play("latch", { gain: 0.9, rate: 1.2 })) { tone(220, 0.06, 0.4, "triangle"); noise(0.03, 0.4, 1500); } },
  rack() { if (!play("latch", { gain: 1, rate: 0.95 })) { noise(0.05, 0.5, 3500); noise(0.05, 0.6, 2200, "lowpass", 0.11); } else play("click", { gain: 0.8, rate: 1.1, delay: 0.1 }); },
  drop() { if (!play("thud", { gain: 0.6, rate: 1.4 })) noise(0.05, 0.3, 2000); },
  fumble() { play("click", { gain: 0.6, rate: 0.8 }); if (!play("thud", { gain: 0.8, rate: 1.2, delay: 0.25 })) noise(0.08, 0.5, 1200, "lowpass", 0.25); },
  pickup() { if (!play("belt", { gain: 0.8 })) noise(0.06, 0.3, 1800); },
  beep() { tone(2100, 0.45, 0.35, "square"); },
  tick() { tone(1000, 0.06, 0.15, "square"); },
  step(speed) { if (!play("step", { gain: 0.1 + Math.min(0.12, speed / 70), rate: 0.68, jitter: 0.05, lp: 850 })) noise(0.05, 0.08, 300); },
  jump() { if (!play("cloth", { gain: 0.6, rate: 1.2, jitter: 0.1 })) noise(0.12, 0.12, 600); },
  land() { play("step", { gain: 0.3, rate: 0.6, lp: 700 }); if (!play("thud", { gain: 0.4, rate: 0.8, lp: 900 })) noise(0.08, 0.2, 250); },
  slide() { play("cloth", { gain: 0.8, rate: 0.7 }); noise(0.5, 0.16, 1100, "bandpass"); },
  vault() { if (!play("cloth", { gain: 0.7, rate: 1.0 })) noise(0.1, 0.15, 900); },
  wallrun() { play("cloth", { gain: 0.7, rate: 0.8 }); noise(0.6, 0.1, 700, "bandpass"); },
  bay() { [1320, 1760].forEach((f, i) => tone(f, 0.35, 0.15, "sine", i * 0.1)); },
  done() { [0, 0.18, 0.36].forEach(t => tone(2100, 0.14, 0.3, "square", t)); },
};
