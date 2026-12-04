// xmas.js — Christmas (user 2026-12-03: "jingle bells or whatever other ambient christmas stuff we can do").
// Cosmetic only: the course, the questions and the physics are untouched, so dailies stay fair.
//
//   Look  (addXmas, at scene build): a cold dusk sky, snow falling round the camera, strings of coloured
//         lights along every deck edge, crane girder and nearby tower top (two sets twinkling against each
//         other), Christmas trees with stars, lights and presents on the roofs and at each bay, wreaths on the
//         wall-run towers, the billboards carry Christmas verses, the ghost wears a Santa hat.
//   Sound (xmasTick, every frame): a music box playing Jingle Bells and Deck the Halls (both public domain,
//         1857 / traditional, synthesised note by note here) with sleigh bells and a soft bass; a distant
//         church peal now and then; sleigh bells on your sprint stride; bells on a cleared bay, a full peal
//         at the end of the stage. M mutes the music in a run.
//
// SEASON.mode: "off" | "lights" (look + bells, no music) | "music" (all of it). Saved as hitfactor.xmas;
// the default is "music" from 1 December to Epiphany (6 January), "off" otherwise.

const SEASON = { mode: "off", muted: false };
const XMAS_MODES = ["off", "lights", "music"];
function seasonDefault(d = new Date()) { const m = d.getMonth(); return m === 11 || (m === 0 && d.getDate() <= 6) ? "music" : "off"; }
const xmasOn = () => SEASON.mode !== "off";

// ESV, short enough for a billboard.
const XMAS_BILLS = [
  ["Unto you is born", "a Savior", "LUKE 2:11"],
  ["Good news", "of great joy", "LUKE 2:10"],
  ["Glory to God", "in the highest", "LUKE 2:14"],
  ["For to us", "a child is born", "ISAIAH 9:6"],
  ["His name", "Immanuel", "MATTHEW 1:23"],
];
let xmasBillN = 0;
// At Christmas the city sells Christmas; the graffiti over it is the Christmas verse.
const XMAS_ADS = [["Buy more,", "feel more", "MAMMON & CO."], ["Christmas is", "for sale", "LUXE//"], ["Joy, now", "50% off", "ZENITH HOLDINGS"],
                  ["The perfect gift:", "more stuff", "AURUM"], ["Peace on earth*", "*terms apply", "NOVA LIFE"]];
const xmasBill = b => {
  if (!xmasOn()) return b;
  const n = xmasBillN++, v = XMAS_BILLS[n % XMAS_BILLS.length];
  return { ...b, lines: XMAS_ADS[n % XMAS_ADS.length], tag: [v[0] + " " + v[1], v[2]] };
};

// =============================================================================== look
const XC = { sky: 0xaeb8c6, red: 0xff3b30, green: 0x2fd15a, gold: 0xffc23d, warm: 0xfff0c2, blue: 0x5cc8ff, pine: 0x1d5b38, pineDark: 0x15462b, trunk: 0x5a3a22 };
function addXmas(s, course) {
  xmasBillN = 0;
  s.background = new THREE.Color(XC.sky);
  s.fog.color.set(XC.sky);
  const bulbs = [[], []];               // [x, y, z, colour, size] in two twinkle sets
  const COLS = [XC.red, XC.green, XC.gold, XC.warm, XC.blue];
  let ci = 0;
  const string = (a, b, step, size = 0.07, sag = 0) => {   // a light string from a to b (sagging between ends)
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.round(L / step));
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      bulbs[i % 2].push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k - sag * 4 * k * (1 - k), a[2] + (b[2] - a[2]) * k, COLS[ci++ % COLS.length], size]);
    }
  };
  // Deck edges: both sides along the way the course runs there (b.dir; the course turns at bays), just over the lip.
  for (const b of course.boxes) {
    if (!(b.kind === "plat" || b.kind === "container") || b.field) continue;
    const y = b.max[1] + 0.05, alongX = b.dir && Math.abs(b.dir.x) > 0.5;
    if (alongX) for (const z of [b.min[2] - 0.04, b.max[2] + 0.04]) string([b.min[0] + 0.2, y, z], [b.max[0] - 0.2, y, z], 0.5, 0.1);
    else for (const x of [b.min[0] - 0.04, b.max[0] + 0.04]) string([x, y, b.min[2] + 0.2], [x, y, b.max[2] - 0.2], 0.5, 0.1);
  }
  // Cranes: along the runway girders, sagging between the legs (rigs are in their leg's frame: r.xf).
  for (const r of course.rigs || []) for (const x of [r.x0, r.x1]) {
    const W = (x, z) => { if (!r.xf) return [x, r.top - 0.1, z]; const q = xfPt(x, z, r.xf); return [q.x, r.top - 0.1, q.z]; };
    for (let z = r.z0; z < r.z1 - 0.5; z += 6) string(W(x, z), W(x, Math.min(r.z1, z + 6)), 0.6, 0.13, 0.7);
  }
  // Nearby towers and the wall-run faces: a line round the roof.
  let towers = 0;
  for (const d of course.deco || []) {
    if (d.type !== "tower" || towers > 70) continue;
    towers++;
    const y = d.max[1] + 0.1, [x0, , z0] = d.min, [x1, , z1] = d.max;
    for (const [a, b] of [[[x0, y, z0], [x1, y, z0]], [[x1, y, z0], [x1, y, z1]], [[x1, y, z1], [x0, y, z1]], [[x0, y, z1], [x0, y, z0]]]) string(a, b, 1.4, 0.32);
  }
  // Trees: one on every few roof slabs, and one at each bay, off the route.
  const trees = [];
  const props = course.boxes.filter(b => b.kind === "prop");
  const clear = (x, z, r) => !props.some(p => x + r > p.min[0] && x - r < p.max[0] && z + r > p.min[2] && z - r < p.max[2]);
  course.boxes.filter(b => b.kind === "roof").forEach((b, i) => {
    if (i % 3) return;
    const alongX = b.dir && Math.abs(b.dir.x) > 0.5;      // a roof slab runs along its leg: its width is across
    const w = alongX ? b.max[2] - b.min[2] : b.max[0] - b.min[0], mid = alongX ? (b.min[2] + b.max[2]) / 2 : (b.min[0] + b.max[0]) / 2;
    if (w < 1.8) return;
    const a0 = alongX ? b.min[0] : b.min[2], a1 = alongX ? b.max[0] : b.max[2];
    for (let a = a0 + 1.2; a < a1 - 1.2; a += 0.8) {
      const x = alongX ? a : mid, z = alongX ? mid : a;
      if (clear(x, z, 0.9)) { trees.push({ x, y: b.max[1], z, h: Math.min(3.2, 1.8 + w * 0.3) }); break; }
    }
  });
  for (const p of course.positions) trees.push({ x: p.tree.x, y: p.platform.y, z: p.tree.z, h: 3.4, presents: true });
  const pine = new THREE.MeshLambertMaterial({ color: XC.pine }), pineD = new THREE.MeshLambertMaterial({ color: XC.pineDark }), trunk = new THREE.MeshLambertMaterial({ color: XC.trunk });
  const star = new THREE.MeshBasicMaterial({ color: XC.gold });
  const box = (sx, sy, sz, col) => new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshLambertMaterial({ color: col }));
  for (const t of trees) {
    const g = new THREE.Group(), h = t.h, r = h * 0.36;
    g.position.set(t.x, t.y, t.z);
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, h * 0.16, 6), trunk); tr.position.y = h * 0.08; g.add(tr);
    for (let k = 0; k < 3; k++) {
      const cr = r * (1 - k * 0.27), ch = h * 0.42, cy = h * 0.16 + k * h * 0.22 + ch / 2;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(cr, ch, 9), k % 2 ? pineD : pine); cone.position.y = cy; cone.castShadow = true; g.add(cone);
      // A ring of lights round the bottom of each tier.
      for (let a = 0; a < 7 + 2 * (2 - k); a++) {
        const ang = a / (7 + 2 * (2 - k)) * Math.PI * 2 + k;
        bulbs[a % 2].push([t.x + Math.cos(ang) * cr * 0.92, t.y + cy - ch * 0.42, t.z + Math.sin(ang) * cr * 0.92, COLS[ci++ % COLS.length], 0.06]);
      }
    }
    const st = new THREE.Mesh(new THREE.OctahedronGeometry(h * 0.07), star); st.position.y = h * 0.16 + 2 * h * 0.22 + h * 0.42 + 0.05; st.scale.y = 1.3; g.add(st);
    if (t.presents) for (const [dx, dz, w, hh, col] of [[0.55, 0.2, 0.45, 0.35, XC.red], [-0.35, 0.55, 0.38, 0.3, XC.green], [0.1, -0.6, 0.5, 0.26, 0xf4f4f4], [-0.6, -0.25, 0.32, 0.42, XC.gold]]) {
      const pr = box(w, hh, w, col); pr.position.set(dx, hh / 2, dz); pr.rotation.y = dx * 2; pr.castShadow = true; g.add(pr);
      const rib = box(w + 0.01, hh + 0.01, 0.07, col === XC.red || col === XC.green ? 0xf4f4f4 : XC.red); rib.position.copy(pr.position); rib.rotation.y = pr.rotation.y; g.add(rib);
    }
    s.add(g);
  }
  // Wreaths on the wall-run towers, every ~9 m, above the run line.
  const wreathM = new THREE.MeshLambertMaterial({ color: XC.pine }), bowM = new THREE.MeshLambertMaterial({ color: XC.red });
  for (const b of course.boxes) {
    if (b.kind !== "runwall") continue;
    // Which way the tower face points (outV, set by world.js), and which axis the wall runs along.
    const o = b.outV || { x: b.out || ((b.vis && b.vis.min[0] < b.min[0] - 1) ? -1 : 1), z: 0 }, ax = o.x ? 0 : 2, al = 2 - ax;   // ax: across the wall, al: along it
    const face = (o.x || o.z) > 0 ? b.min[ax] : b.max[ax], out = o.x || o.z, len = b.max[al] - b.min[al];
    const run = course.boxes.filter(p => p.plat && p.max[al] > b.min[al] && p.min[al] < b.max[al] && Math.abs((p.min[ax] + p.max[ax]) / 2 - face) < 12).reduce((m, p) => Math.max(m, p.max[1]), -1e9);
    const y = (run > -1e8 ? run : (b.min[1] + b.max[1]) / 2) + 3.6;
    const P = (across, along, yy) => ax === 0 ? [across, yy, along] : [along, yy, across];   // (across, along) -> x, y, z
    for (let k = 0; k < Math.max(1, Math.floor(len / 9)); k++) {
      const a = b.min[al] + (k + 0.5) * len / Math.max(1, Math.floor(len / 9));
      const w = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.2, 7, 18), wreathM);
      w.position.set(...P(face - out * 0.16, a, y)); w.rotation.y = ax === 0 ? Math.PI / 2 : 0; s.add(w);
      for (const sgn of [-1, 1]) {
        const bow = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.32), bowM); bow.position.set(...P(face - out * 0.3, a + sgn * 0.17, y - 0.6));
        if (ax === 0) bow.rotation.x = sgn * 0.5; else { bow.rotation.y = Math.PI / 2; bow.rotation.z = -sgn * 0.5; }
        s.add(bow);
      }
      for (let k2 = 0; k2 < 8; k2++) bulbs[k2 % 2].push([...P(face - out * 0.32, a + Math.cos(k2 / 8 * Math.PI * 2) * 0.62, y + Math.sin(k2 / 8 * Math.PI * 2) * 0.62), k2 % 2 ? XC.red : XC.gold, 0.06]);
    }
  }
  // The bulbs: two instanced meshes, one draw call each.
  const geo = new THREE.SphereGeometry(1, 6, 4), mats = [], m4 = new THREE.Matrix4(), col = new THREE.Color();
  for (const set of bulbs) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff }), im = new THREE.InstancedMesh(geo, mat, Math.max(1, set.length));
    set.forEach((p, i) => { m4.makeScale(p[4], p[4], p[4]).setPosition(p[0], p[1], p[2]); im.setMatrixAt(i, m4); im.setColorAt(i, col.set(p[3])); });
    im.count = set.length; im.frustumCulled = false;
    s.add(im); mats.push(mat);
  }
  // Snow: flakes drift down a box that follows the camera (wrapped, so it never runs out).
  const N = 4000, W = 56, H = 30, pos = new Float32Array(N * 3), flakes = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) { flakes[i * 4] = Math.random() * W; flakes[i * 4 + 1] = Math.random() * H; flakes[i * 4 + 2] = Math.random() * W; flakes[i * 4 + 3] = 0.6 + Math.random() * 0.8; }
  const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const snow = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.14, map: flakeTexture(), transparent: true, depthWrite: false, opacity: 0.95 }));
  snow.frustumCulled = false;
  s.add(snow);
  R.xmas = { mats, snow, flakes, pos, N, W, H, t: 0 };
}
function flakeTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 32;
  const x = c.getContext("2d"), g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.45, "rgba(255,255,255,0.9)"); g.addColorStop(0.7, "rgba(150,165,185,0.5)"); g.addColorStop(1, "rgba(150,165,185,0)");
  x.fillStyle = g; x.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}
// Each frame: twinkle (the two sets breathe against each other) and the snow.
function updateXmas(cam, dt) {
  const X = R.xmas;
  if (!X) return;
  X.t += dt;
  const a = 0.8 + 0.2 * Math.sin(X.t * 2.1), b = 0.8 + 0.2 * Math.sin(X.t * 2.1 + Math.PI);
  X.mats[0].color.setScalar(a); X.mats[1].color.setScalar(b);
  const { flakes: f, pos, N, W, H } = X, cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
  const wrap = (v, c, size) => c + ((((v - c + size / 2) % size) + size) % size) - size / 2;
  for (let i = 0; i < N; i++) {
    const k = i * 4;
    f[k + 1] -= f[k + 3] * dt;                                    // fall 0.6-1.4 m/s
    f[k] += Math.sin(X.t * 0.7 + i) * 0.35 * dt;                  // drift
    f[k + 2] += Math.cos(X.t * 0.5 + i * 1.7) * 0.25 * dt;
    pos[i * 3] = wrap(f[k], cx, W); pos[i * 3 + 1] = wrap(f[k + 1], cy + 4, H); pos[i * 3 + 2] = wrap(f[k + 2], cz, W);
  }
  X.snow.geometry.attributes.position.needsUpdate = true;
}
// The ghost's Santa hat (on its head pivot).
function santaHat(head, mat) {
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.34, 8), mat); cone.position.set(0, 0.42, 0.04); cone.rotation.x = 0.45; head.add(cone);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.07, 10), white); brim.position.y = 0.28; head.add(brim);
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), white); pom.position.set(0, 0.55, 0.2); head.add(pom);
}

// =============================================================================== sound
// A tiny bell: three inharmonic partials, struck, ringing down. dest = a gain node.
function xBell(f, t, gain, dur, dest) {
  for (const [r, l] of [[1, 1], [2.76, 0.45], [5.4, 0.2]]) {
    const o = AC.createOscillator(), g = AC.createGain();
    o.frequency.value = f * r; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain * l, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur * (r === 1 ? 1 : 0.5));
    o.connect(g).connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
}
// Sleigh bells: one shake = a handful of little bells and a hiss, all within ~0.1 s.
function xJingle(gain, t = AC.currentTime, dest = MASTER) {
  for (let i = 0; i < 6; i++) xBell(2600 + Math.random() * 2600, t + Math.random() * 0.09, gain * (0.5 + Math.random() * 0.5), 0.09 + Math.random() * 0.12, dest);
  const n = Math.floor(AC.sampleRate * 0.12), buf = AC.createBuffer(1, n, AC.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
  const src = AC.createBufferSource(), hp = AC.createBiquadFilter(), g = AC.createGain();
  src.buffer = buf; hp.type = "highpass"; hp.frequency.value = 7000; g.gain.value = gain * 0.5;
  src.connect(hp).connect(g).connect(dest); src.start(t);
}
// A church bell far off: hum, prime, minor-third tierce, quint, nominal; long, darkened, in the echo.
function xChurch(f, t, gain) {
  const bus = AC.createGain(), lp = AC.createBiquadFilter();
  bus.gain.value = gain; lp.type = "lowpass"; lp.frequency.value = 2200;
  bus.connect(lp).connect(MASTER);
  const e = AC.createGain(); e.gain.value = 0.6; lp.connect(e).connect(ECHO);
  for (const [r, l, d] of [[0.5, 0.5, 5], [1, 0.8, 3.5], [1.2, 0.45, 2.6], [1.5, 0.3, 2], [2, 0.5, 1.8], [2.5, 0.15, 1.2], [3, 0.12, 0.9]]) {
    const o = AC.createOscillator(), g = AC.createGain();
    o.frequency.value = f * r; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(l, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(bus); o.start(t); o.stop(t + d + 0.1);
  }
}
const PEAL = [523.25, 493.88, 440, 392, 349.23, 329.63];   // six bells, rung in rounds from the treble down
function xPeal(t, rounds, gain, k = 0.5) { for (let r = 0; r < rounds; r++) PEAL.forEach((f, i) => xChurch(f * k, t + (r * 6 + i) * 0.42 + (r ? 0.42 : 0), gain)); }

// The music: [note, beats] per bar, chord root per bar. Note names -> Hz.
const NOTE = n => { const m = /^([A-G])(#?)(\d)$/.exec(n); return 440 * Math.pow(2, ({ C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 }[m[1]] + (m[2] ? 1 : 0) + (m[3] - 4) * 12) / 12); };
const JINGLE = [
  [["E4", 1], ["E4", 1], ["E4", 2]], [["E4", 1], ["E4", 1], ["E4", 2]], [["E4", 1], ["G4", 1], ["C4", 1.5], ["D4", 0.5]], [["E4", 4]],
  [["F4", 1], ["F4", 1], ["F4", 1.5], ["F4", 0.5]], [["F4", 1], ["E4", 1], ["E4", 1], ["E4", 0.5], ["E4", 0.5]], [["E4", 1], ["D4", 1], ["D4", 1], ["E4", 1]], [["D4", 2], ["G4", 2]],
  [["E4", 1], ["E4", 1], ["E4", 2]], [["E4", 1], ["E4", 1], ["E4", 2]], [["E4", 1], ["G4", 1], ["C4", 1.5], ["D4", 0.5]], [["E4", 4]],
  [["F4", 1], ["F4", 1], ["F4", 1.5], ["F4", 0.5]], [["F4", 1], ["E4", 1], ["E4", 1], ["E4", 0.5], ["E4", 0.5]], [["G4", 1], ["G4", 1], ["F4", 1], ["D4", 1]], [["C4", 4]],
];
const JINGLE_ROOTS = ["C", "C", "C", "C", "F", "C", "D", "G", "C", "C", "C", "C", "F", "C", "G", "C"];
const DECK_A = [[["G4", 1.5], ["F4", 0.5], ["E4", 1], ["D4", 1]], [["C4", 1], ["D4", 1], ["E4", 1], ["C4", 1]], [["D4", 0.5], ["E4", 0.5], ["F4", 0.5], ["D4", 0.5], ["E4", 1.5], ["D4", 0.5]], [["C4", 1], ["B3", 1], ["C4", 2]]];
const DECK = [...DECK_A, ...DECK_A,
  [["D4", 1.5], ["E4", 0.5], ["F4", 1], ["D4", 1]], [["E4", 1.5], ["F4", 0.5], ["G4", 1], ["D4", 1]], [["E4", 0.5], ["F#4", 0.5], ["G4", 1], ["A4", 0.5], ["B4", 0.5], ["C5", 1]], [["B4", 1], ["A4", 1], ["G4", 2]],
  [["G4", 1.5], ["F4", 0.5], ["E4", 1], ["D4", 1]], [["C4", 1], ["D4", 1], ["E4", 1], ["C4", 1]], [["A4", 0.5], ["A4", 0.5], ["A4", 0.5], ["A4", 0.5], ["G4", 1.5], ["F4", 0.5]], [["E4", 1], ["D4", 1], ["C4", 2]]];
const DECK_ROOTS = ["C", "C", "G", "C", "C", "C", "G", "C", "G", "C", "D", "G", "C", "C", "F", "C"];
const SONGS = [{ bars: JINGLE, roots: JINGLE_ROOTS, bpm: 138, bells: true }, { bars: DECK, roots: DECK_ROOTS, bpm: 112, bells: false }];
const ROOT_HZ = { C: 65.41, D: 73.42, F: 87.31, G: 98 };

const XM = { bus: null, song: 0, bar: 0, next: 0, nextPeal: 0, rest: 0 };
// A music-box note: a sine with a little octave and twelfth, a quick strike, ~1 s ring.
function xBox(f, t, gain, dest) {
  for (const [r, l, d] of [[1, 1, 1.1], [2, 0.28, 0.5], [3, 0.1, 0.25]]) {
    const o = AC.createOscillator(), g = AC.createGain();
    o.frequency.value = f * r; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain * l, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(dest); o.start(t); o.stop(t + d + 0.05);
  }
}
function xBass(f, t, gain, dest) {
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = "triangle"; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
  o.connect(g).connect(dest); o.start(t); o.stop(t + 0.6);
}
// Called every frame (main.js): schedules the next bar a little ahead, and the odd far-off peal.
function xmasTick() {
  if (!AC || !xmasOn()) { if (XM.bus) XM.bus.gain.setTargetAtTime(0, AC.currentTime, 0.2); return; }
  const now = AC.currentTime;
  if (!XM.bus) {
    XM.bus = AC.createGain(); XM.bus.gain.value = 0;
    const lp = AC.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 5200;
    XM.bus.connect(lp).connect(MASTER);
    const e = AC.createGain(); e.gain.value = 0.25; lp.connect(e).connect(ECHO);
    XM.next = now + 0.3; XM.nextPeal = now + 20 + Math.random() * 20;
  }
  const want = SEASON.mode === "music" && !SEASON.muted ? 0.2 : 0;
  XM.bus.gain.setTargetAtTime(want, now, 0.4);
  if (now > XM.nextPeal) { xPeal(now + 0.1, 2, 0.05); XM.nextPeal = now + 45 + Math.random() * 40; }
  if (!want) { XM.next = Math.max(XM.next, now + 0.2); return; }
  while (XM.next < now + 0.4) {
    if (XM.rest > 0) { XM.next += XM.rest; XM.rest = 0; continue; }
    const S = SONGS[XM.song], beat = 60 / S.bpm, bar = S.bars[XM.bar], t0 = XM.next;
    let t = t0;
    for (const [n, b] of bar) { xBox(NOTE(n) * 2, t, 0.32, XM.bus); t += b * beat; }
    const root = ROOT_HZ[S.roots[XM.bar]];
    xBass(root, t0, 0.35, XM.bus); xBass(root * 1.5, t0 + 2 * beat, 0.25, XM.bus);
    if (S.bells) for (let q = 0; q < 4; q++) xJingle(q % 2 ? 0.05 : 0.025, t0 + q * beat, XM.bus);
    XM.next = t0 + 4 * beat;
    if (++XM.bar >= S.bars.length) { XM.bar = 0; XM.song = (XM.song + 1) % SONGS.length; XM.rest = 4 * beat; }
  }
}
// Game moments.
function xmasStep(speed) { if (AC && xmasOn() && speed > 7) xJingle(0.04); }          // bells on your vest at a sprint
function xmasEvent(kind) {
  if (!AC || !xmasOn()) return;
  const t = AC.currentTime;
  if (kind === "bay") [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => xBell(f * 2, t + 0.25 + i * 0.12, 0.12, 1.2, MASTER));
  if (kind === "done") xPeal(t + 0.6, 2, 0.12, 1);
}
