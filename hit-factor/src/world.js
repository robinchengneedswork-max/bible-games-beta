// world.js — the stage course, generated from a seed. Pure data, no THREE: the renderer builds meshes
// from it, the physics collides with its boxes, and the test bot runs it from its waypoints.
//
// The course runs along +z: a start pad, then for each shooting bay three obstacle segments (a gap to
// jump, a wall to vault, a bar to slide under, a block to climb) and the bay itself - a wide platform
// with a shooting box, a table with the pistol on it, and a range off to one side: four steel plates
// in front of a berm, the question on a sign above them. Bays alternate sides.
//
// Box: { min: [x,y,z], max: [x,y,z], kind, plat? } - plat boxes are respawn points.

// Generated mixed sections (user 2026-12-10: "somewhere in the 20s to 30s, or a way to more procedurally generate them"): recipe n
// = 2-3 movement pieces run into each other + 1-2 fights laid over them (or tacked on the end). Seeded by n alone, so "mix7" is
// always the same section; the course generator lays it as SEGMENTS["mix" + n]. mixList(k): the first k distinct recipes.
const MIX_MOVES = ["pipebend", "pipepair", "wallpipe", "fanpipe", "zip", "vent", "shaft", "sky"];
const MIX_FIGHTS = ["escorts", "marksman", "sentry", "shields", "hornets", "rushers", "lasers"];
const MIX_NAMES = { pipebend: "pipe bend", pipepair: "pipe pair", wallpipe: "wall to pipe", fanpipe: "fan to pipe", zip: "zipline", vent: "roof fan", shaft: "shaft", sky: "skylight",
  escorts: "drones on the ride", marksman: "a marksman", sentry: "a post sentry", shields: "shield drones", hornets: "a hornet nest", rushers: "rushers", lasers: "a laser grid" };
function mixRecipe(n) {
  const r = mulberry(0x6d1a5 + n * 7919);
  const pick = (a, not = []) => { const b = a.filter(x => !not.includes(x)); return b[Math.floor(r() * b.length)]; };
  const m1 = pick(MIX_MOVES), m2 = pick(MIX_MOVES, [m1]), moves = r() < 0.3 ? [m1, m2, pick(MIX_MOVES, [m1, m2])] : [m1, m2];
  const f1 = pick(MIX_FIGHTS), fights = r() < 0.35 ? [f1, pick(MIX_FIGHTS, [f1])] : [f1];
  return { n, moves, fights, name: moves.map(m => MIX_NAMES[m]).join(" → ") + " · " + fights.map(f => MIX_NAMES[f]).join(" + ") };
}
const MIX_MAX = 60;
function mixList(k) {
  const out = [], seen = new Set();
  for (let n = 1; n <= MIX_MAX && out.length < k; n++) { const R = mixRecipe(n), key = R.moves.join() + "|" + R.fights.slice().sort().join(); if (!seen.has(key)) { seen.add(key); out.push(R); } }
  return out;
}

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Turns (user 2026-12-04: "turn the course ... wanting to mess with direction in the campaigns"): the course
// is built in LEGS - five obstacles and a bay - each generated straight along +z in its own local frame
// exactly as before, dressed as a city in that frame (city.js is unchanged), then turned a quarter-turn
// multiple and moved into place. At a bay the course runs straight on, or turns 90 deg AWAY from the range
// (the range has that side): the bay is the corner. Headings never point back (-z), so legs can't cross.
//   opts.turns: [bool per bay] (campaigns); default: seeded, CFG.TURN_P per bay but the last.
// Everything that faces somewhere carries a world vector after the transform: plates/sign n (nx, nz),
// bay.face (box -> range), ladder d, wall out (outV), wp d (the leg's heading, for the bot), plat dir.
const QC = [[1, 0], [0, 1], [-1, 0], [0, -1]];   // [cos, sin] of q quarter turns
const qcs = q => QC[((q % 4) + 4) % 4];
function xfVec(x, z, X) { const [c, s] = qcs(X.q); return { x: x * c + z * s, z: -x * s + z * c }; }
function xfPt(x, z, X) { const v = xfVec(x, z, X); return { x: v.x + X.ox, z: v.z + X.oz }; }
function xfAABB(min, max, X) {
  const a = xfPt(min[0], min[2], X), b = xfPt(max[0], max[2], X);
  return { min: [Math.min(a.x, b.x), min[1], Math.min(a.z, b.z)], max: [Math.max(a.x, b.x), max[1], Math.max(a.z, b.z)] };
}
const yawOf = d => Math.atan2(-d.x, -d.z);         // the yaw that looks along a horizontal direction

function generateCourse(seed, bays = CFG.BAYS, opts = {}) {
  const rng = mulberry(seed);
  const range = (a, b) => a + rng() * (b - a);
  const boxes = [], waypoints = [], positions = [], marks = [], fields = [], rigs = [], ladders = [], gates = [], bridges = [], sentries = [], mechs = [], halls = [], choices = [], checkpoints = [], shells = [], nests = [], barriers = [];
  const lines = [], pads = [], glass = [], foes = [];   // sprint "vocab" (2026-12-09): grind rails + ziplines (lines), roof fans (pads)
  // Checkpoints (user 2026-12-06: "visible checkpoints we can ... run through to activate"): a hologram frame at the start of
  // every piece (and past a hall's doors); a shot puts you back at the last one you ran through (enemies.js shotDown).
  const cp = (w = 7) => checkpoints.push({ x: cx, y, z: z + 1.2, w, d: { x: 0, z: 1 }, seg });   // seg: the piece it starts (the tutorial coach)
  // A painted mark on a face: centre, face normal n, the direction its chevrons point (u), size along
  // u (w) and across (h), chevrons along/across (nu, nv). style: "chev" | "stripe" | "line".
  const mark = (c, n, u, w, h, nu, nv, style = "chev") => marks.push({ c, n, u, w, h, nu, nv, style });
  const FWD = [0, 0, 1], UP = [0, 1, 0];
  // A duck bar across the deck - or (40 %) an I-beam hung from a crane in the same place.
  const duckBar = (x0, x1, by, z0, dz) => {
    if (rng() < 0.4) {
      const r = rig(z0 - 6, z0 + 6, by + range(8, 10));
      box(x0, by, z0, x1, by + 0.55, z0 + 0.45, "beam");
      for (const x of [x0 + 0.15, x1 - 0.15]) r.cables.push({ x, y0: by + 0.55, y1: r.top, z: z0 + 0.22 });
      return;
    }
    box(x0, by, z0, x1, by + 3.3, z0 + dz, "bar");
  };
  const box = (x0, y0, z0, x1, y1, z1, kind, extra = {}) => {
    const b = { min: [x0, y0, z0], max: [x1, y1, z1], kind, ...extra };
    boxes.push(b);
    return b;
  };
  // A platform: top at y, from z to z+len, centred on cx.
  const plat = (cx, y, z, len, wid) => box(cx - wid / 2, y - 1.2, z, cx + wid / 2, y, z + len, "plat", { plat: true });
  // The bail-out (user 2026-12-03: "a secondary and less good pass condition ... you get rewarded for
  // running well by going faster but you don't get hard gated"): under a section you can fail, a pit
  // floor (kind "pit", a respawn point, so a fall lands you there and not back at the start), and on
  // the far roof's face a ladder up out of it. Walk over, E / click, climb: slow, but through.
  //   x0..x1, z0..z1: the pit; floor: its top; face: the far roof { x, w, z, top }.
  // Ladders sparingly (user 2026-12-10: "too many ... not for bridge or pipes or containers, but basically just for the wall jumps or
  // even elevator bc those are too hard for some people"): only the wall pieces (ladder: true) keep the pit and the ladder; anywhere
  // else a miss is a fall, back on the last platform.
  const bail = (x0, x1, z0, z1, floor, face, ladder = false) => {
    if (!ladder) return;
    box(x0, floor - 1.2, z0, x1, floor, z1, "pit", { plat: true, pit: true });
    if (face.top - 1.2 > floor) box(face.x - face.w / 2, floor, face.z, face.x + face.w / 2, face.top - 1.2, face.z + 1, "face");
    const lx = Math.max(x0 + 0.6, Math.min(x1 - 0.6, face.x));
    ladders.push({ x: lx, z: face.z, y0: floor, y1: face.top, w: 0.7 });
    mark({ x: lx, y: floor, z: face.z - 1.6 }, UP, FWD, 2.4, 0.9, 2, 1);            // floor chevrons to the ladder's foot
  };
  let seg = "start";
  const wp = (x, z, act = null, extra = {}) => waypoints.push({ x, z, act, seg, ...extra });

  let cx = 0, y = 0, z = 0;
  plat(cx, y, z, 12, 8);
  const spawn = { x: 0, y: 0, z: 2, yaw: Math.PI };
  z += 12;

  const V = opts.vary !== undefined ? !!opts.vary : !opts.segs;
  const SEGMENTS = {
    gap() {
      const g = range(3, 4.8), dy = [0, 0.6, -1, -1.8, -2.6][Math.floor(rng() * 5)];
      const dx = range(-1.8, 1.8), len = range(6, 9), wid = range(3.5, 5.5);
      wp(cx, z - 0.25, "jump");
      mark({ x: cx, y, z: z - 0.35 }, UP, FWD, 0.5, 4, 1, 1, "line");     // the jump line at the edge
      cx += dx; y += dy;
      plat(cx, y, z + g, len, wid);
      wp(cx, z + g + 2);
      z += g + len;
    },
    wall() {
      const wid = range(5, 7);
      plat(cx, y, z, 12, wid);
      const wh = range(0.8, 1.05);
      box(cx - wid / 2, y, z + 6, cx + wid / 2, y + wh, z + 6.4, "wall");
      mark({ x: cx, y: y + wh / 2, z: z + 6 }, [0, 0, -1], UP, wh * 0.8, wid * 0.8, 1, 4);
      wp(cx, z + 4.6, "jump");
      wp(cx, z + 9);
      z += 12;
    },
    bar() {
      const wid = range(5, 7);
      plat(cx, y, z, 13, wid);
      duckBar(cx - wid / 2, cx + wid / 2, y + 1.2, z + 6, 0.7);
      mark({ x: cx, y: y + 2.15, z: z + 6 }, [0, 0, -1], [0, -1, 0], 1.3, wid * 0.85, 1, 5);      // duck: down arrows
      mark({ x: cx, y: y + 1.32, z: z + 6 }, [0, 0, -1], [1, 0, 0], wid, 0.24, 1, 1, "stripe");  // hazard edge
      mark({ x: cx, y, z: z + 3.6 }, UP, FWD, 2.2, 1.8, 3, 1);                                     // floor run-in
      wp(cx, z + 3.2, "slide");
      wp(cx, z + 8.2, "stand");
      wp(cx, z + 11);
      z += 13;
    },
    climb() {
      const wid = range(5, 7), h = range(1.3, 1.7);
      plat(cx, y, z, 14, wid);
      box(cx - wid / 2, y, z + 5, cx + wid / 2, y + h, z + 9, "block");
      mark({ x: cx, y: y + h / 2, z: z + 5 }, [0, 0, -1], UP, h * 0.8, wid * 0.8, 1, 4);
      wp(cx, z + 3.9, "jump");
      wp(cx, z + 12);
      z += 14;
    },
  };
  // Too wide to jump (a running jump is ~6 m, a slide-jump ~8): run the wall along one side.
  SEGMENTS.wallrun = function () {
    const g = range(10, 12.5), side = rng() < 0.5 ? -1 : 1, wid = 6, drop = range(0.7, 1.2);   // a wall-run only sinks: land a little lower
    // The run-up platform, the wall beside the gap (and a little beyond it), the landing.
    plat(cx, y, z, 10, wid);
    const wx = cx + side * (wid / 2 - 0.2);
    box(Math.min(wx, wx + side * 0.8), y - 4, z + 7, Math.max(wx, wx + side * 0.8), y + 6, z + 10 + g + 2, "runwall");
    // Chevrons along the wall just under the run line (seen from above, not smeared edge-on past the
    // eye), and a floor lane leading into it.
    mark({ x: wx, y: y + 0.45, z: z + 9 + (g + 3) / 2 }, [-side, 0, 0], FWD, g + 3, 0.9, Math.round((g + 3) / 1.2), 1);
    mark({ x: wx - side * (CFG.HALF + 0.15), y, z: z + 6.5 }, UP, FWD, 5, 1.1, 4, 1);
    const lane = wx - side * (CFG.HALF + 0.15);
    wp(lane, z + 6);
    wp(lane, z + 9.75, "jump");
    const Y = y, zL = z + 10 + g;
    if (rng() < 0.3) {
      // Crane variant: the wall-run comes down onto a hung container under the end of the wall, then a
      // hop onto the roof.
      const xc = wx - side * 1.27, yc = y - drop, zc = zL - 2.2, lc = range(6.5, 7.2), gr = range(2.5, 3);
      const r = rig(z + 8, zc + lc + 2, Y + range(10, 12));
      container(r, xc, yc, zc, lc);
      mark({ x: xc, y: yc, z: zc + lc - 0.35 }, UP, FWD, 0.5, 2, 1, 1, "line");
      wp(wx + side * 0.6, zc + 0.2);
      wp(xc, zc + 1.6);
      wp(xc, zc + lc - 1.2);
      wp(xc, zc + lc - 0.35, "jump");
      y = yc + range(-0.4, 0.2);
      const zr = zc + lc + gr;
      plat(cx, y, zr, 10, wid);
      bail(cx - wid / 2 + 0.2, cx + wid / 2 - 0.2, z + 10, zr, Math.min(y, yc - 2.6) - 2.1, { x: cx, w: wid, z: zr, top: y }, true);
      wp(cx, zr + 2);
      wp(cx, zr + 5);
      z = zr + 10;
      return;
    }
    wp(wx + side * 0.6, zL + 1.5);            // steer into the wall: holding W along it
    y -= drop;
    plat(cx, y, zL, 10, wid);
    bail(cx - wid / 2 + 0.2, cx + wid / 2 - 0.2, z + 10, zL, y - 3.4, { x: cx, w: wid, z: zL, top: y }, true);
    wp(cx, zL + 5);
    z = zL + 10;
  };
  // Chimney (user 2026-12-01: "go back and forth ... jumping and wall running to jump up"): two tower
  // faces either side of a pit, and a ledge high up at the far end (6.2-7.4 m). Holding W and Space gets
  // you nowhere: each wall-jump across is ~1.1 m of height for ~5 m forward, and the ledge needs at
  // least four of them (test/headless.js checks three fall short). Up-chevrons mark the kicks.
  SEGMENTS.chimney = function () {
    const gap = range(3.4, 3.8), H = range(6.2, 7.4), hop = 5, s0 = rng() < 0.5 ? -1 : 1, N = 5;
    plat(cx, y, z, 12, gap);
    const Z = z + 12, zl = Z + 2 + hop * N + 1;
    for (const s of [-1, 1]) {
      const xf = cx + s * gap / 2;
      box(Math.min(xf, xf + s * 0.8), y - 6, z + 6, Math.max(xf, xf + s * 0.8), y + H + 6, zl + 4, "runwall", { out: s });
    }
    box(cx - gap / 2, y - 1.2, zl, cx + gap / 2, y + H, zl + 10, "plat", { plat: true });
    bail(cx - gap / 2, cx + gap / 2, Z, zl, y, { x: cx, w: gap, z: zl, top: y + H }, true);   // kick up it, or climb the long ladder
    mark({ x: cx, y: y + H - 1.5, z: zl - 0.02 }, [0, 0, -1], UP, 2.2, gap * 0.8, 2, 1);
    wp(cx + s0 * (gap / 2 - 0.5), Z - 1.2);
    wp(cx + s0 * (gap / 2 - 0.5), Z - 0.3, "jump");
    for (let i = 0; i < N; i++) {
      const s = i % 2 ? -s0 : s0, kz = Z + 2 + hop * 0.6 + i * hop;
      mark({ x: cx + s * (gap / 2 - 0.02), y: y + 1.4 + i * 1.1, z: kz }, [-s, 0, 0], UP, 1.4, 1.4, 2, 1);
      wp(cx + s * (gap / 2 + 0.3), Z + 2 + hop * 0.35 + i * hop);
      wp(cx + s * (gap / 2 + 0.3), kz, "jump");
    }
    wp(cx, zl + 2);
    wp(cx, zl + 7);
    y += H;
    z = zl + 10;
  };
  // Switchback: a long pit with short tower faces on alternating sides. No one wall-run reaches the
  // far roof: run a wall, kick across to the next, run that, kick again. The roof is a little lower.
  SEGMENTS.switchback = function () {
    const lw = range(4, 4.6), s0 = rng() < 0.5 ? -1 : 1, L = range(10, 11.5), n = 3, drop = range(0.6, 1.2);
    plat(cx, y, z, 12, lw);
    const Z = z + 12;
    for (let k = 0; k < n; k++) {
      const s = k % 2 ? -s0 : s0, xf = cx + s * lw / 2, z0 = k ? Z + k * L - 3 : z + 6, z1 = Z + (k + 1) * L;
      box(Math.min(xf, xf + s * 0.8), y - 6, z0, Math.max(xf, xf + s * 0.8), y + 7, z1, "runwall", { out: s });
      mark({ x: xf - s * 0.02, y: y + 0.45, z: (Math.max(z0, Z) + z1) / 2 }, [-s, 0, 0], FWD, z1 - Math.max(z0, Z), 0.9, Math.round((z1 - Math.max(z0, Z)) / 1.4), 1);
    }
    wp(cx + s0 * (lw / 2 - 0.5), Z - 1.2);
    wp(cx + s0 * (lw / 2 - 0.5), Z - 0.3, "jump");
    for (let k = 0; k < n; k++) {
      const s = k % 2 ? -s0 : s0;
      wp(cx + s * (lw / 2 + 0.3), Z + k * L + 1.5);
      if (k < n - 1) wp(cx + s * (lw / 2 + 0.3), Z + (k + 1) * L - 2.2, "jump");
    }
    const zl = Z + n * L + 1.5;
    y -= drop;
    plat(cx, y, zl, 10, 6);
    bail(cx - lw / 2, cx + lw / 2, Z, zl, y - 3.4, { x: cx, w: 6, z: zl, top: y }, true);
    wp(cx, zl + 2.5);
    wp(cx, zl + 6);
    z = zl + 10;
  };
  // A gantry crane over a pit (drawn by render.js from course.rigs; nothing on it collides): runway
  // girders along both sides high up, a bridge across at each hanging thing, cables down to it.
  const rig = (z0, z1, top) => { const r = { z0, z1, top, x0: cx - 14, x1: cx + 14, cables: [], spreaders: [] }; rigs.push(r); return r; };
  // A shipping container on a crane: 2.44 m wide, a landing you have to hit. A spreader frame above it
  // (out of reach), twist-lock rods at the corners, one cable up to the bridge.
  const container = (r, xc, top, z0, len) => {
    box(xc - 1.22, top - 2.6, z0, xc + 1.22, top, z0 + len, "container", { plat: true });
    const sy = top + 3.6;
    r.spreaders.push({ min: [xc - 1.3, sy, z0 + 0.2], max: [xc + 1.3, sy + 0.25, z0 + len - 0.2] });
    for (const [dx, zz] of [[-1.15, z0 + 0.3], [1.15, z0 + 0.3], [-1.15, z0 + len - 0.3], [1.15, z0 + len - 0.3]]) r.cables.push({ x: xc + dx, y0: top, y1: sy, z: zz });
    r.cables.push({ x: xc, y0: sy + 0.25, y1: r.top, z: z0 + len / 2 });
  };
  // A hung I-beam across the way (slide under it): cables from its ends, outside the container.
  const beamAcross = (r, x0, x1, bot, z0) => {
    box(x0, bot, z0, x1, bot + 0.55, z0 + 0.45, "beam");
    for (const x of [x0 + 0.15, x1 - 0.15]) r.cables.push({ x, y0: bot + 0.55, y1: r.top, z: z0 + 0.22 });
    mark({ x: (x0 + x1) / 2, y: bot + 0.12, z: z0 - 0.01 }, [0, 0, -1], [1, 0, 0], x1 - x0, 0.24, 1, 1, "stripe");
  };
  // Crane yard (user 2026-12-02: "chained with other tight movement ... landing on precise platforms and
  // sliding under stuff ... cranes holding containers and beams"): one line, no let-up -
  //   wall-run a tower face over the pit -> come off it onto a hung container (2.44 m wide) ->
  //   slide under a beam hung across it -> slide-jump to a second container, offset -> wall-run the
  //   tower face on the other side -> the roof.
  SEGMENTS.yard = function () {
    const side = rng() < 0.5 ? -1 : 1, wid = 5.5, Y = y;
    plat(cx, y, z, 10, wid);
    const wx = cx + side * (wid / 2 - 0.2), lane = wx - side * (CFG.HALF + 0.15);
    const g = range(10.5, 11.5), Z = z + 10;   // ~8.5-9.5 m of open air to A: too far to jump
    // Container A tucked under the end of the wall: a wall-run comes down onto it.
    const xA = wx - side * 1.27, yA = y - range(0.8, 1.05), zA = Z + g - 2.2, LA = 7.4;
    box(Math.min(wx, wx + side * 0.8), y - 6, z + 7, Math.max(wx, wx + side * 0.8), y + 7, zA + 2, "runwall", { out: side });
    mark({ x: wx - side * 0.02, y: y + 0.45, z: (Z + zA) / 2 }, [-side, 0, 0], FWD, zA - Z, 0.9, Math.round((zA - Z) / 1.2), 1);
    mark({ x: lane, y, z: z + 6.5 }, UP, FWD, 5, 1.1, 4, 1);
    // Container B: a slide-jump on, shifted toward the far wall.
    const gB = range(3, 3.5), xB = xA - side * range(1.1, 1.6), yB = yA + range(-0.5, 0.2), zB = zA + LA + gB, LB = 6.5;
    // Wall C on the other side, alongside B and the pit after it; then the roof, a little lower.
    const wc = xB - side * 1.32, lane2 = wc + side * (CFG.HALF + 0.15), gC = range(7.5, 8.5), zR = zB + LB + gC;
    const r = rig(z + 8, zR + 2, Y + range(11, 13));
    container(r, xA, yA, zA, LA);
    container(r, xB, yB, zB, LB);
    beamAcross(r, xA - 2.2, xA + 2.2, yA + 1.2, zA + 3.6);
    mark({ x: xA, y: yA, z: zA + 2.4 }, UP, FWD, 1.6, 1.4, 2, 1);
    mark({ x: xA, y: yA, z: zA + LA - 0.35 }, UP, FWD, 0.5, 2, 1, 1, "line");
    box(Math.min(wc, wc - side * 0.8), yB - 7, zB + 1, Math.max(wc, wc - side * 0.8), yB + 7, zR + 2, "runwall", { out: -side });
    mark({ x: wc + side * 0.02, y: yB + 0.45, z: (zB + LB + zR) / 2 }, [side, 0, 0], FWD, zR - zB - LB, 0.9, Math.round((zR - zB - LB) / 1.2), 1);
    // The line: run-up into the wall, along it, off onto A, slide the beam, jump to B, onto wall C.
    wp(lane, z + 6);
    wp(lane, z + 9.75, "jump");
    wp(wx + side * 0.6, zA + 0.2);                    // into the wall till A is underfoot
    wp(xA, zA + 1.6);
    wp(xA, zA + 2.1, "slide");
    wp(xA, zA + LA - 0.3, "jump");
    wp(xB, zB + 0.2, "stand");
    wp(lane2, zB + 2.2);
    wp(lane2, zB + LB - 0.3, "jump");
    wp(wc - side * 0.6, zR - 0.5);
    y = Math.min(yB, Y) - range(0.5, 0.8);
    cx = wc + side * 3.2;
    plat(cx, y, zR, 10, 6.5);
    bail(Math.min(wx, wc), Math.max(wx, wc), Z, zR, Math.min(yA, yB) - 2.6 - 2.1, { x: cx, w: 6.5, z: zR, top: y });
    wp(cx, zR + 2.5);
    wp(cx, zR + 6);
    z = zR + 10;
  };
  // Girders: three I-beams hung end-on over a pit, 0.9 m wide, staggered left and right and up and
  // down. Precise hops, no run-up between them.
  SEGMENTS.girders = function () {
    const wid = range(5, 6);
    plat(cx, y, z, 8, wid);
    let zz = z + 8, x = cx, top = y, s = rng() < 0.5 ? -1 : 1;
    const r = rig(z + 6, zz + 30, y + range(10, 12));
    wp(cx, z + 2);
    const beams = [];
    for (let i = 0; i < 3; i++) {
      const g = range(2.2, 2.8), len = range(3.6, 4.4), nx = cx + s * range(0.9, 1.4), nt = top + range(-0.4, 0.35);
      beams.push({ x: nx, top: nt, z0: zz + g, z1: zz + g + len, g, from: x, fromZ: zz });
      x = nx; top = nt; zz += g + len; s = -s;
    }
    const gE = range(2.4, 3);
    let px = cx, pz = z + 8;
    for (const b of beams) {
      box(b.x - 0.45, b.top - 0.5, b.z0, b.x + 0.45, b.top, b.z1, "beam", { plat: true });
      box(b.x - 0.08, b.top - 1.1, b.z0, b.x + 0.08, b.top - 0.5, b.z1, "beam");          // the web
      box(b.x - 0.45, b.top - 1.25, b.z0, b.x + 0.45, b.top - 1.1, b.z1, "beam");          // bottom flange
      for (const zc of [b.z0 + 0.3, b.z1 - 0.3]) for (const dx of [-0.42, 0.42]) r.cables.push({ x: b.x + dx, y0: b.top, y1: r.top, z: zc });   // slings at the flange edges, clear of your path
      mark({ x: px, y: b === beams[0] ? y : beams[beams.indexOf(b) - 1].top, z: pz - 0.3 }, UP, FWD, 0.4, 0.9, 1, 1, "line");
      wp(px, pz - 1.2);
      wp(px, pz - 0.35, "jump");
      wp(b.x, b.z0 + 1.1);
      px = b.x; pz = b.z1;
    }
    wp(px, pz - 1.4);
    wp(px, pz - 0.35, "jump");
    y = top + range(-0.4, 0.2);
    plat(cx, y, pz + gE, 9, wid);
    bail(cx - wid / 2, cx + wid / 2, z + 8, pz + gE, Math.min(y, ...beams.map(b => b.top)) - 1.25 - 2.1, { x: cx, w: wid, z: pz + gE, top: y });
    wp(cx, pz + gE + 2);
    wp(cx, pz + gE + 5);
    r.z1 = pz + 2;
    z = pz + gE + 9;
  };
  // Stepping stones: three short pads with gaps between, each a little off line. Rhythm jumps.
  SEGMENTS.stones = function () {
    const wid = range(5, 7);
    plat(cx, y, z, 6, wid);
    const hung = rng() < 0.35 && rig(z + 4, z + 40, y + range(10, 12));   // crane variant: the first two pads are hung containers
    z += 6;
    for (let i = 0; i < 3; i++) {
      // A sprint jump carries ~6.2 m: gap + pad must be more than that, or you sail over the pad.
      const last = i === 2, g = range(2.6, 3.6), len = last ? range(5, 6.5) : Math.max(range(2.6, 3.4), 6.5 - g), dx = range(-1.2, 1.2), w = last ? range(4, 5) : range(2.4, 3.2);   // the last one is a real landing: the next obstacle needs a run-up
      wp(cx, z - 0.25, "jump");
      mark({ x: cx, y, z: z - 0.35 }, UP, FWD, 0.5, Math.min(w, 3), 1, 1, "line");
      cx += dx;
      if (hung && !last) container(hung, cx, y, z + g, len); else plat(cx, y, z + g, len, w);
      if (hung && last) hung.z1 = z;
      wp(cx, z + g + Math.min(1.2, len / 2));
      z += g + len;
    }
  };
  // Steps up: two tall blocks one after the other, mantle onto each. The course stays up there.
  SEGMENTS.steps = function () {
    if (rng() < 0.4) return SEGMENTS.tower();
    const wid = range(5, 7), h1 = range(1.25, 1.55), h2 = range(1.25, 1.55);
    plat(cx, y, z, 7, wid);
    const step = (z0, len, top) => box(cx - wid / 2, y - 1.2, z0, cx + wid / 2, top, z0 + len, "plat", { plat: true });
    step(z + 7, 4, y + h1);
    mark({ x: cx, y: y + h1 / 2, z: z + 7 }, [0, 0, -1], UP, h1 * 0.8, wid * 0.8, 1, 4);
    step(z + 11, 8, y + h1 + h2);
    mark({ x: cx, y: y + h1 + h2 / 2, z: z + 11 }, [0, 0, -1], UP, h2 * 0.8, wid * 0.8, 1, 4);
    wp(cx, z + 5.9, "jump");
    wp(cx, z + 8.4);
    wp(cx, z + 9.9, "jump");
    wp(cx, z + 15);
    y += h1 + h2;
    z += 19;
  };
  // Slide under a bar and jump out of the slide over a gap: the slide-jump keeps the speed.
  SEGMENTS.slidegap = function () {
    // Slides bleed speed fast (11.5 -> 4 m/s in a second), so the edge comes soon after the bar. A
    // slide doesn't steer: a 3 m run-up first to line up on it.
    const wid = range(5, 7), g = range(3.6, 4.6), R = 3, L = R + 8.4;
    plat(cx, y, z, L, wid);
    duckBar(cx - wid / 2, cx + wid / 2, y + 1.2, z + R + 5, 0.7);
    mark({ x: cx, y: y + 2.15, z: z + R + 5 }, [0, 0, -1], [0, -1, 0], 1.3, wid * 0.85, 1, 5);
    mark({ x: cx, y: y + 1.32, z: z + R + 5 }, [0, 0, -1], [1, 0, 0], wid, 0.24, 1, 1, "stripe");
    mark({ x: cx, y, z: z + R + 3.6 }, UP, FWD, 2.2, 1.8, 3, 1);
    mark({ x: cx, y, z: z + L - 0.35 }, UP, FWD, 0.5, 4, 1, 1, "line");
    wp(cx, z + 1.2);
    wp(cx, z + R + 1.2);
    wp(cx, z + R + 3.4, "slide");
    wp(cx, z + L - 0.3, "jump");
    wp(cx, z + L + 0.2, "stand");
    plat(cx, y, z + L + g, 9, wid);
    wp(cx, z + L + g + 3);
    z += L + g + 9;
  };
  // Tower: three mantles up, ~4 m. (Picked through steps, so it doesn't crowd the mix.)
  const tower = function () {
    const wid = range(5, 7), hs = [range(1.25, 1.5), range(1.25, 1.5), range(1.25, 1.5)];
    plat(cx, y, z, 7, wid);
    let top = y, zz = z + 7;
    wp(cx, z + 5.9, "jump");
    hs.forEach((h, i) => {
      const len = i < 2 ? 4 : 8;
      box(cx - wid / 2, y - 1.2, zz, cx + wid / 2, top + h, zz + len, "plat", { plat: true });
      mark({ x: cx, y: top + h / 2, z: zz }, [0, 0, -1], UP, h * 0.8, wid * 0.8, 1, 4);
      top += h;
      if (i < 2) { wp(cx, zz + 1.4); wp(cx, zz + 2.9, "jump"); } else wp(cx, zz + 4);
      zz += len;
    });
    y = top;
    z = zz;
  };
  // Drop: run off a roof onto one 3-4.5 m below.
  SEGMENTS.drop = function () {
    const wid = range(5, 7), g = range(1.2, 2.2), d = range(3, 4.5);
    plat(cx, y, z, 7, wid);
    mark({ x: cx, y, z: z + 5 }, UP, FWD, 2.2, 1.8, 3, 1);
    mark({ x: cx, y, z: z + 6.65 }, UP, FWD, 0.5, 4, 1, 1, "line");
    wp(cx, z + 6.7, "jump");
    y -= d;
    plat(cx, y, z + 7 + g, 9, wid);
    wp(cx, z + 7 + g + 4);
    z += 7 + g + 9;
  };
  // Fork: the roof splits into two separate rooftops with a 2.8 m gap between them - no wall down the
  // middle to run (user: "too easy") - the high road (mantle onto a walkway, jump its gap, drop off) and
  // the low road (slide a bar, jump out of the slide). Same landing. Good players can hop across.
  SEGMENTS.fork = function () {
    const Wd = 12, side = rng() < 0.5 ? -1 : 1, hiX = cx + side * 3.4, loX = cx - side * 3.4, lw = 4, R = 8;
    plat(cx, y, z, R, Wd);
    wp(cx, z + 1.5);
    const Z = z + R, E = Z + 15, h = range(1.3, 1.5), g1 = range(3.2, 4), g2 = range(3.2, 4);
    const lane = (x, z0, z1, top) => box(x - lw / 2, y - 1.2, z0, x + lw / 2, top, z1, "plat", { plat: true });
    // High road.
    lane(hiX, Z, Z + 3, y);
    lane(hiX, Z + 3, Z + 8, y + h);
    mark({ x: hiX, y: y + h / 2, z: Z + 3 }, [0, 0, -1], UP, h * 0.8, lw * 0.8, 1, 3);
    lane(hiX, Z + 8 + g2, E, y + h);
    mark({ x: hiX, y: y + h, z: Z + 7.65 }, UP, FWD, 0.5, lw * 0.8, 1, 1, "line");
    wp(hiX, Z - 2.6, null, { route: "high" });
    wp(hiX, Z + 1.9, "jump", { route: "high" });
    wp(hiX, Z + 6, null, { route: "high" });
    wp(hiX, Z + 7.75, "jump", { route: "high" });
    wp(hiX, Z + 8 + g2 + 1.5, null, { route: "high" });
    wp(hiX, E - 0.3, null, { route: "high" });
    // Low road.
    lane(loX, Z, Z + 6.8, y);
    box(loX - lw / 2, y + 1.2, Z + 3, loX + lw / 2, y + 4, Z + 3.7, "bar");
    mark({ x: loX, y: y + 2.1, z: Z + 3 }, [0, 0, -1], [0, -1, 0], 1.3, lw * 0.85, 1, 3);
    mark({ x: loX, y: y + 1.32, z: Z + 3 }, [0, 0, -1], [1, 0, 0], lw, 0.24, 1, 1, "stripe");
    lane(loX, Z + 6.8 + g1, E, y);
    mark({ x: loX, y, z: Z + 6.45 }, UP, FWD, 0.5, lw * 0.8, 1, 1, "line");
    wp(loX, Z - 2.6, null, { route: "low" });
    wp(loX, Z + 0.4, null, { route: "low" });
    wp(loX, Z + 1.6, "slide", { route: "low" });
    wp(loX, Z + 6.5, "jump", { route: "low" });
    wp(loX, Z + 7.0, "stand", { route: "low" });
    wp(loX, Z + 6.8 + g1 + 2, null, { route: "low" });
    // Everyone comes down on one roof.
    plat(cx, y, E, 8, Wd);
    wp(cx, E + 4);
    z = E + 8;
  };
  // Field: eight rooftops in four rows of two, scattered and at different heights - pick your own way
  // across. The jumps between them are a graph; a layout is only used if there are at least two ways
  // through, and the bot takes a random one.
  SEGMENTS.field = function () {
    const Wd = 14, J = 3.2;
    plat(cx, y, z, 8, Wd);
    const z0 = z + 8;
    // A hop the bot (and a sure-footed player) makes straight: the pads overlap across by >= 1.2 m,
    // 1-3.2 m apart, at most 0.6 m up. Players can go diagonally too; that's their call.
    const ovl = (a, b) => [Math.max(a.x0, b.x0) + 0.5, Math.min(a.x1, b.x1) - 0.5];
    const reach = (a, b) => { const o = ovl(a, b), gz = b.z0 - a.z1; return o[1] - o[0] >= 0.2 && gz >= 1 && gz <= J && b.top - a.top <= 0.6; };
    let lay = null;
    for (let tries = 0; tries < 200 && !lay; tries++) {
      let base = y;   // row heights walk up and down: a field rises and falls, not random steps
      const rows = [], start = { x0: cx - Wd / 2, x1: cx + Wd / 2, z0: z, z1: z0, top: y };
      let zz = z0;
      for (let r = 0; r < 4; r++) {
        zz += range(1.6, 2.4);
        base += range(-0.55, 0.45);
        // A sprint jump carries ~6 m: roofs long enough to land on.
        const len = range(3.6, 4.4), slots = [-4.2, 0, 4.2].sort(() => rng() - 0.5).slice(0, 2).sort((p, q) => p - q);
        rows.push(slots.map(sx => {
          const w = range(2.8, 3.6), px = cx + sx + range(-1, 1), dz = range(-0.4, 0.4);
          return { x0: px - w / 2, x1: px + w / 2, z0: zz + dz, z1: zz + dz + len, top: base + range(-0.3, 0.3), cx: px };
        }));
        if (rows[r][0].x1 > rows[r][1].x0 - 0.8) { rows.length = 0; break; }
        zz += len + 0.4;
      }
      if (rows.length < 4) continue;
      const end = { x0: cx - Wd / 2, x1: cx + Wd / 2, z0: zz + range(1.6, 2.4), top: base + range(-0.6, 0.2) };
      end.z1 = end.z0 + 9;
      let paths = [[start]];
      for (const row of rows) paths = paths.flatMap(p => row.filter(n => reach(p[p.length - 1], n)).map(n => p.concat(n)));
      paths = paths.filter(p => reach(p[p.length - 1], end));
      // At least two ways through, and they must differ somewhere (not just one pad apart at the end).
      if (new Set(paths.map(p => p.slice(1, 3).map(n => n.cx.toFixed(1)).join())).size >= 2) lay = { rows, end, paths };   // at least two ways that differ early
    }
    if (!lay) return SEGMENTS.stones();
    fields.push({ pads: 8, ways: lay.paths.length, z0, z1: lay.end.z0 });
    for (const row of lay.rows) for (const p of row) box(p.x0, p.top - 1.2, p.z0, p.x1, p.top, p.z1, "plat", { plat: true, field: fields.length });   // field id (1-based)
    const path = lay.paths[Math.floor(rng() * lay.paths.length)].concat(lay.end);
    let curX = cx;
    for (let i = 1; i < path.length; i++) {
      const A = path[i - 1], B = path[i], o = ovl(A, B);
      const jx = Math.max(o[0], Math.min(o[1], curX));
      wp(jx, i === 1 ? A.z0 + 1.5 : A.z1 - Math.min(2.6, (A.z1 - A.z0) * 0.75));   // line up first (off the start roof: early)
      wp(jx, A.z1 - 1.2, "jump");
      mark({ x: jx, y: A.top, z: A.z1 - 0.3 }, UP, FWD, 0.4, 1.6, 1, 1, "line");
      wp(jx, B.z0 + Math.min(1.2, (B.z1 - B.z0) / 2));
      curX = jx;
    }
    y = lay.end.top;
    plat(cx, y, lay.end.z0, 9, Wd);
    wp(cx, lay.end.z0 + 4);
    z = lay.end.z1;
  };
  // Chain (user 2026-12-03: "implemented organically ... like wall run to girder to box slide to wall
  // run"): the crane pieces as links, three or four in a random order, never the same twice running -
  //   wall:    run a tower face over the pit, come down onto a hung container (or the roof, last)
  //   girders: two or three hung I-beams, staggered, then a container (or the roof)
  //   slide:   hop onto a container with a beam hung across it, slide under, slide-jump to the next
  // Every link ends on a container (2.44 m wide, 6.5-7.4 long: room to line up the next) or, last, the
  // roof. One pit under the lot with a ladder up the roof's face (bail). A plan that would put the pit
  // floor more than 7 m under the start roof is thrown away and drawn again.
  SEGMENTS.chain = function () {
    const save = { b: boxes.length, w: waypoints.length, m: marks.length, r: rigs.length, l: ladders.length, cx, y, z };
    for (let tries = 0; tries < 20; tries++) {
      if (tries) { boxes.length = save.b; waypoints.length = save.w; marks.length = save.m; rigs.length = save.r; ladders.length = save.l; ({ cx, y, z } = save); }
      const n = rng() < 0.5 ? 3 : 4, seq = [];
      for (let i = 0; i < n; i++) { const pick = ["wall", "girders", "slide"].filter(k => k !== seq[i - 1]); seq.push(pick[Math.floor(rng() * pick.length)]); }
      const Y = y, wid = 5.5;
      plat(cx, y, z, 10, wid);
      wp(cx, z + 2);
      const r = rig(z + 8, 0, 0);
      let cur = { x: cx, top: y, z0: z, z1: z + 10, roof: true, w: wid }, side = rng() < 0.5 ? -1 : 1;
      const lows = [], xs = [cx], tops = [y];
      const land = (x, top, z0, final, w = 6) => {     // the next surface: a container or the roof
        const len = final ? 10 : range(6.5, 7.4);
        if (final) plat(x, top, z0, len, w); else container(r, x, top, z0, len);
        lows.push(final ? top : top - 2.6); xs.push(x); tops.push(top);
        return { x, top, z0, z1: z0 + len, roof: final, w: final ? w : 2.44 };
      };
      const hopFrom = c => { wp(c.x, c.z1 - 1.3); wp(c.x, c.z1 - 0.35, "jump"); mark({ x: c.x, y: c.top, z: c.z1 - 0.35 }, UP, FWD, 0.5, Math.min(c.w, 2), 1, 1, "line"); };
      const arrive = (t, act = null) => { if (t.roof) { wp(t.x, t.z0 + 2.5, act); wp(t.x, t.z0 + 6); } else wp(t.x, t.z0 + 1, act); };
      const LINK = {
        wall(final) {
          const s = side; side = -side;
          const wallX = cur.roof ? cur.x + s * (cur.w / 2 - 0.2) : cur.x + s * 1.32, lane = wallX - s * (CFG.HALF + 0.15);
          const air = cur.roof ? range(8.5, 9.5) : range(7.5, 8.5), z0 = cur.z1 + air;
          const t = final ? land(wallX - s * 3.2, cur.top - range(0.5, 0.8), z0, true, 6.5) : land(wallX - s * 1.27, cur.top - range(0.8, 1.05), z0, false);
          box(Math.min(wallX, wallX + s * 0.8), Math.min(cur.top, t.top) - 7, cur.roof ? cur.z1 - 3 : cur.z0 + 1, Math.max(wallX, wallX + s * 0.8), cur.top + 7, t.z0 + 2, "runwall", { out: s });
          mark({ x: wallX - s * 0.02, y: cur.top + 0.45, z: (cur.z1 + t.z0) / 2 }, [-s, 0, 0], FWD, t.z0 - cur.z1, 0.9, Math.round((t.z0 - cur.z1) / 1.2), 1);
          xs.push(wallX);
          if (cur.roof) { mark({ x: lane, y: cur.top, z: cur.z1 - 3.5 }, UP, FWD, 5, 1.1, 4, 1); wp(lane, cur.z1 - 4); wp(lane, cur.z1 - 0.25, "jump"); }
          else { wp(lane, cur.z0 + 2.6); wp(lane, cur.z1 - 0.3, "jump"); }
          wp(wallX + s * 0.6, final ? t.z0 - 0.5 : t.z0 + 0.2);   // into the wall till the landing's underfoot
          arrive(t);
          cur = t;
        },
        girders(final) {
          const N = rng() < 0.5 ? 2 : 3;
          let s = rng() < 0.5 ? -1 : 1, top = cur.top, zz = cur.z1, px = cur.x;
          wp(cur.x, cur.z1 - 1.3);
          for (let i = 0; i < N; i++) {
            const g = range(2.2, 2.8), len = range(3.6, 4.4), bx = cur.x + s * range(0.9, 1.4), bt = top + range(-0.4, 0.35);
            mark({ x: px, y: top, z: zz - 0.3 }, UP, FWD, 0.4, 0.9, 1, 1, "line");
            wp(px, zz - 0.35, "jump");
            box(bx - 0.45, bt - 0.5, zz + g, bx + 0.45, bt, zz + g + len, "beam", { plat: true });
            box(bx - 0.08, bt - 1.1, zz + g, bx + 0.08, bt - 0.5, zz + g + len, "beam");
            box(bx - 0.45, bt - 1.25, zz + g, bx + 0.45, bt - 1.1, zz + g + len, "beam");
            for (const zc of [zz + g + 0.3, zz + g + len - 0.3]) for (const dx of [-0.42, 0.42]) r.cables.push({ x: bx + dx, y0: bt, y1: 0, z: zc });
            wp(bx, zz + g + 1.1);
            wp(bx, zz + g + len - 1.4);
            lows.push(bt - 1.25); xs.push(bx); tops.push(bt);
            px = bx; top = bt; zz += g + len; s = -s;
          }
          mark({ x: px, y: top, z: zz - 0.3 }, UP, FWD, 0.4, 0.9, 1, 1, "line");
          wp(px, zz - 0.35, "jump");
          const t = land(cur.x + range(-0.4, 0.4), top + range(-0.4, 0.2), zz + range(2.4, 3), final);
          arrive(t);
          cur = t;
        },
        slide(final) {
          hopFrom(cur);
          const A = land(cur.x + range(-0.4, 0.4), cur.top + range(-0.5, 0.3), cur.z1 + range(2.6, 3.2), false);
          beamAcross(r, A.x - 2.2, A.x + 2.2, A.top + 1.2, A.z0 + 3.6);
          mark({ x: A.x, y: A.top, z: A.z0 + 2.4 }, UP, FWD, 1.6, 1.4, 2, 1);
          mark({ x: A.x, y: A.top, z: A.z1 - 0.35 }, UP, FWD, 0.5, 2, 1, 1, "line");
          wp(A.x, A.z0 + 1.6);
          wp(A.x, A.z0 + 2.1, "slide");
          wp(A.x, A.z1 - 0.3, "jump");
          const t = final ? land(A.x, A.top + range(-0.6, 0.1), A.z1 + range(3, 3.5), true)
            : land(A.x + (rng() < 0.5 ? -1 : 1) * range(0.5, 1.1), A.top + (V ? range(-0.5, 0) : range(-0.5, 0.2)), A.z1 + range(3, 3.5), false);   // (varied courses: never up out of a slide-jump; it fell short 1 in ~100)
          arrive(t, "stand");
          cur = t;
        },
      };
      seq.forEach((k, i) => LINK[k](i === n - 1));
      const floor = Math.min(...lows) - 2.1;
      if (Y - floor > 7) continue;
      // The crane over it all; cables hung from the bridge height.
      r.top = Math.max(...tops) + range(10, 12); r.z1 = cur.z0 + 2;
      r.x0 = Math.min(...xs) - 12; r.x1 = Math.max(...xs) + 12;
      for (const c of r.cables) if (!c.y1) c.y1 = r.top;
      bail(Math.min(...xs) - 1.5, Math.max(...xs) + 1.5, save.z + 10, cur.z0, floor, { x: cur.x, w: cur.w, z: cur.z0, top: cur.top });
      cx = cur.x; y = cur.top; z = cur.z1;
      return;
    }
    ({ cx, y, z } = save);
    boxes.length = save.b; waypoints.length = save.w; marks.length = save.m; rigs.length = save.r; ladders.length = save.l;
    SEGMENTS.girders();
  };
  Object.defineProperty(SEGMENTS, "tower", { value: tower, enumerable: false });   // picked through steps only

  // A security gate (user 2026-12-04: "each rooftop is a low-key firefight across to another side ... electronic
  // breaking thingies that you have to break in order to open the security thing"): a wall across the roof you
  // can't climb or go round, a roller shutter in it, four breaker panels over the shutter with a question's
  // answers, its display above. Break the right one and the shutter goes up (stage.js); the wrong one locks
  // all four for GATE_LOCK s. A searchlight on a pole sweeps the approach: caught in it, the gate takes one
  // more lock (another question). Shoot the lamp and it's out. Not in the random pick: a course gets its gates
  // from its own stream (below), a set piece by naming "gate".
  //   rr: the random stream to build it from.
  const gate = function (rr = rng) {
    const R = (a, b) => a + rr() * (b - a);
    const wid = R(6.5, 8), hw = wid / 2, len = 26, z0 = z, gz = z0 + 18, H = 8, dh = 3.4, dw = 3.4, id = gates.length;
    plat(cx, y, z0, len, wid);
    box(cx - hw - 2.5, y - 7, gz, cx - dw / 2, y + H, gz + 0.8, "gatewall");
    box(cx + dw / 2, y - 7, gz, cx + hw + 2.5, y + H, gz + 0.8, "gatewall");
    box(cx - dw / 2, y + dh, gz, cx + dw / 2, y + H, gz + 0.8, "gatewall");
    const door = box(cx - dw / 2, y, gz + 0.25, cx + dw / 2, y + dh, gz + 0.55, "shutter", { gate: id });
    const n = { x: 0, z: -1 };
    const panels = [-2.85, -0.95, 0.95, 2.85].map(dx => ({ x: cx + dx, y: y + 5.05, z: gz - 0.04, w: 1.6, h: 1.05, n: { ...n } }));
    const sign = { x: cx, y: y + 6.75, z: gz - 0.04, w: 7.4, h: 1.5, n: { ...n } };
    const side = rr() < 0.5 ? -1 : 1, lz = z0 + R(4, 7), on = rr() < CFG.GATE_LIGHT;
    if (on) box(cx + side * (hw + 1.1) - 0.15, y - 7, lz - 0.15, cx + side * (hw + 1.1) + 0.15, y + 7.6, lz + 0.15, "post");
    const light = { lamp: { x: cx + side * (hw + 1.1) - side * 0.5, y: y + 7.9, z: lz }, c: { x: cx, z: z0 + (gz - z0) / 2 + 1 },
      a: { x: hw - 0.9, z: 0 }, b: { x: 0, z: (gz - z0) / 2 - 3 }, y, on, r: 2.1, ph: R(0, 6.28), wa: R(0.7, 0.9), wb: R(0.31, 0.43) };
    mark({ x: cx, y, z: gz - 1.6 }, UP, [1, 0, 0], wid, 0.3, 1, 1, "stripe");     // the hazard line in front of the shutter
    gates.push({ id, door, panels, sign, light, y, len: gz - z0 });
    wp(cx, z0 + 2.5);
    wp(cx, gz - 4.5, "gate", { gate: id });
    wp(cx, gz + 2.5);
    wp(cx, z0 + len - 1);
    z += len;
  };
  Object.defineProperty(SEGMENTS, "gate", { value: gate, enumerable: false });

  // A true/false bridge (user 2026-12-04: "true, false, is this verse in this book, and then hitting it will add
  // like a bridge or like some goodie that will make your running faster"): a gap too wide to jump; over the far
  // side a sign with a verse and a claim ("In Colossians?") and two plates, TRUE and FALSE. Shoot the right one
  // and a bridge slides out across the gap; the wrong one (or none) and it's the pit and the ladder (bail). One
  // shot decides. The bridge box is in place as built (the bot runs it); main.js pulls it until it's earned.
  const tfgap = function (rr = rng) {
    const R = (a, b) => a + rr() * (b - a);
    const wid = 6, g = R(11, 12.5), z0 = z, zA = z0 + 12, zB = zA + g, id = bridges.length;
    plat(cx, y, z0, 12, wid);
    plat(cx, y, zB, 9, wid);
    const deck = box(cx - 0.95, y - 0.3, zA, cx + 0.95, y, zB, "bridge", { bridge: id });
    const n = { x: 0, z: -1 }, py = y + 3.6, pz = zB + 4;
    const panels = [1.25, -1.25].map(dx => ({ x: cx + dx, y: py, z: pz, w: 2.1, h: 1.1, n: { ...n } }));   // TRUE on your left as you run at it (+z: your left is +x)
    const sign = { x: cx, y: py + 1.75, z: pz, w: 6.2, h: 2.1, n: { ...n } };
    bail(cx - wid / 2, cx + wid / 2, zA, zB, y - R(5, 6), { x: cx, w: wid, z: zB, top: y });
    mark({ x: cx, y, z: zA - 0.4 }, UP, [1, 0, 0], wid, 0.3, 1, 1, "stripe");
    bridges.push({ id, deck, panels, sign, y, zA, zB });
    wp(cx, z0 + 2);
    wp(cx, zA - 1, "tf", { bridge: id });
    wp(cx, zA + g / 2);
    wp(cx, zB + 2);
    wp(cx, zB + 8);
    z = zB + 9;
  };
  Object.defineProperty(SEGMENTS, "tfgap", { value: tfgap, enumerable: false });

  // Indoors (user 2026-12-05: "indoors, closer spaces where the mantling and crouching under pipes and boxes is for
  // quick routing to hit or run from enemies"; 2026-12-06 after playing it: "the hallway i can just go around",
  // "still very press w", "we want to use it to add more recall"; picked: pick-the-door + breaker doorways, two levels,
  // change directions). Walls, a full ceiling, no roof beside it (city.js). The route through:
  //   1. a corridor down one side (side s) with a piece in it (slide / vault / mantle);
  //   2. a cross-room the full width: its far wall has FOUR labelled doorways - two on the floor across on the other
  //      side, two up on a mezzanine on this side (a crate step, then mantle). The question hangs over the room; the
  //      right door lets you through, a wrong one slams its shutter as you reach it (course.choices, enemies.js);
  //   3. a room beyond: the high doors open onto a catwalk (drop off its end), the low ones onto the floor; a pipe run
  //      to slide under, then the way out is a breaker doorway (a security gate, course.gates, as outdoors).
  // Ceiling sentries in each part. Not in the random pick: courses get halls from their own stream.
  const hall = function (rr = rng) {
    const R = (a, b) => a + rr() * (b - a);
    const hw = 8, T = 0.5, H = 7.5, MH = 2.8, z0 = z, id = halls.length, s = rr() < 0.5 ? -1 : 1;
    // The corridor lines up with the run in (user 2026-12-06: "the entrance to the indoor sections doesnt always line up with
    // platform"): the hall sits off to one side so its corridor's centre line is where you're running; the next piece
    // carries on from its exit (cx is left at the hall's centre).
    const lx = cx;
    cx = cx - s * hw / 2;
    const zL = z0 + T + 14, zC = zL + 7.5, zW = zC + T, zG = zW + 22, L = zG + 0.8 + 3 - z0;
    plat(cx, y, z0, L, 2 * hw + 2 * T).indoor = true;                // city.js puts no roof slab beside it
    box(cx - hw - T, y, z0, cx - hw, y + H, zG + 0.8, "hallwall");
    box(cx + hw, y, z0, cx + hw + T, y + H, zG + 0.8, "hallwall");
    box(cx - hw - T, y + H, z0, cx + hw + T, y + H + 0.6, zG + 0.8, "ceiling");
    // A wall across from x0 to x1 at zz with holes [xa, xb, ya, yb] (relative heights).
    const wallX = (zz, d, holes, x0 = cx - hw, x1 = cx + hw) => {
      const hs = holes.slice().sort((a, b) => a[0] - b[0]);
      let x = x0;
      for (const [a, b, ya, yb] of hs) {
        if (a > x) box(x, y, zz, a, y + H, zz + d, "hallwall");
        if (ya > 0) box(a, y, zz, b, y + ya, zz + d, "hallwall");
        box(a, y + yb, zz, b, y + H, zz + d, "hallwall");
        x = b;
      }
      if (x < x1) box(x, y, zz, x1, y + H, zz + d, "hallwall");
    };
    wallX(z0, T, [[lx - 1.6, lx + 1.6, 0, 3.3]]);                    // in, at the corridor
    box(Math.min(cx, cx - s * hw), y, z0 + T, Math.max(cx, cx - s * hw), y + H, zL, "hallwall");   // the other half is solid: a corridor
    wp(lx, z0 + T + 0.8);
    checkpoints.push({ x: lx, y, z: z0 + T + 1, w: hw - 0.6, d: { x: 0, z: 1 } });   // in the corridor (the other half is solid)
    // 1. The corridor's piece.
    const piece = (k, zz, px, phw) => {
      seg = "hall:" + k;
      if (k === "pipes") {               // a pipe run at waist height: slide under it
        box(px - phw, y + 1.2, zz + 3, px + phw, y + 1.6, zz + 3.5, "pipe");
        box(px - phw, y + 3.75, zz + 2.6, px + phw, y + 4, zz + 2.85, "pipe");
        mark({ x: px, y: y + 1.4, z: zz + 3 }, [0, 0, -1], [0, -1, 0], 0.4, phw * 1.6, 1, 6);
        wp(px, zz + 0.4, "slide"); wp(px, zz + 5.6, "stand"); wp(px, zz + 6.3);
      } else if (k === "crates") {       // a vault line, and a stack at one side to hide behind
        const t = rr() < 0.5 ? -1 : 1;
        box(px - phw, y, zz + 3, px + phw, y + 0.95, zz + 4.2, "crate");
        box(Math.min(px + t * phw, px + t * (phw - 2.4)), y + 0.95, zz + 3, Math.max(px + t * phw, px + t * (phw - 2.4)), y + 2.2, zz + 4.2, "crate");
        mark({ x: px, y: y + 0.475, z: zz + 3 }, [0, 0, -1], UP, 0.7, phw, 1, 3);
        wp(px, zz + 1.6, "jump"); wp(px, zz + 6.3);
      } else if (k === "duct") {         // a duct hung to waist height, wall to wall: slide
        box(px - phw, y + 1.25, zz + 2.5, px + phw, y + H, zz + 4.8, "duct");
        mark({ x: px, y: y + 1.55, z: zz + 2.5 }, [0, 0, -1], [0, -1, 0], 0.5, phw * 1.6, 1, 6);
        wp(px, zz + 0.4, "slide"); wp(px, zz + 6.1, "stand"); wp(px, zz + 6.4);
      } else {                           // a crate stack to mantle, with a crawl-hole at one side
        const t = rr() < 0.5 ? -1 : 1, hole = 1.7, he = px + t * (phw - hole);
        box(t > 0 ? px - phw : he, y, zz + 2.4, t > 0 ? he : px + phw, y + 1.5, zz + 5, "crate");
        box(t > 0 ? he : px - phw, y + 1.1, zz + 2.4, t > 0 ? px + phw : he, y + 1.5, zz + 5, "crate");
        mark({ x: px - t * 1, y: y + 0.75, z: zz + 2.4 }, [0, 0, -1], UP, 1.2, phw * 0.8, 1, 3);
        wp(px - t * 1, zz + 1.3, "jump"); wp(px - t * 1, zz + 6.3);
      }
    };
    const kinds = ["pipes", "crates", "duct", "stack"];
    piece(kinds[Math.floor(rr() * kinds.length)], z0 + T + 3, lx, hw / 2);
    seg = "hall";
    wp(lx, zL + 1.4);
    // 2. The cross-room and its four doors. High (mezzanine) on side s, low across on side -s.
    const mz0 = zC - 2.4;
    box(Math.min(cx + s * 0.5, cx + s * hw), y, mz0, Math.max(cx + s * 0.5, cx + s * hw), y + MH, zC, "crate");   // the mezzanine
    const stepX = cx + s * 4.2;
    box(stepX - 1.1, y, mz0 - 1.7, stepX + 1.1, y + 1.3, mz0, "crate");                                               // the step up
    mark({ x: stepX, y: y + 0.65, z: mz0 - 1.7 }, [0, 0, -1], UP, 1.3, 2.2, 1, 3);
    mark({ x: stepX, y: y + 1.3 + (MH - 1.3) / 2, z: mz0 }, [0, 0, -1], UP, MH - 1.3, 2.2, 1, 3);
    const dw = 2.6, lowH = 3.3, highH = 3.0;
    const doorXs = [cx - s * 2.4, cx - s * 6.0, cx + s * 2.4, cx + s * 6.0];   // low, low, high, high
    const doors = doorXs.map((x, i) => {
      const high = i >= 2, y0 = high ? MH : 0, h = high ? highH : lowH;
      return { x, high, y0: y + y0, h, w: dw, hole: [x - dw / 2, x + dw / 2, y0, y0 + h] };
    });
    wallX(zC, T, doors.map(d => d.hole));
    const cid = choices.length, n = { x: 0, z: -1 };
    choices.push({ id: cid, hall: id, y,
      doors: doors.map((d, i) => ({ i, high: d.high, c: { x: d.x, y: d.y0 + d.h / 2, z: zC }, n: { ...n }, w: d.w, h: d.h, y0: d.y0,
        box: box(d.x - d.w / 2, d.y0, zC + 0.1, d.x + d.w / 2, d.y0 + d.h, zC + T - 0.1, "doorshut", { choice: cid, door: i }),
        label: { x: d.x, y: d.y0 + d.h + 0.42, z: zC - 0.04, w: 2.9, h: 0.7, n: { ...n } } })),
      sign: { x: cx, y: y + H - 0.95, z: zL + 2.2, w: 6.4, h: 1.3, n: { ...n } } });
    // The bot's way: one of the four (seeded). Shutters stand open as built (main.js / enemies.js slam the wrong ones).
    const pick = Math.floor(rr() * 4), pd = doors[pick];
    if (!pd.high) {
      wp(pd.x, zL + 3.2, null, { dl: { x: Math.sign(pd.x - lx), z: 0 } });
      wp(pd.x, zW + 1.2);
    } else {
      wp(stepX, mz0 - 3.4);
      wp(stepX, mz0 - 2.2, "jump");                 // onto the step
      wp(stepX, mz0 - 0.6, "jump");                 // and up onto the mezzanine
      wp(stepX, zC - 1.2);
      if (Math.abs(pd.x - stepX) > 0.5) wp(pd.x, zC - 1.2, null, { dl: { x: Math.sign(pd.x - stepX), z: 0 } });
      wp(pd.x, zW + 1.2);
    }
    // 3. Beyond: the catwalk behind the high doors (drop off its end), the floor behind the low ones.
    const cw = box(Math.min(cx + s * 0.5, cx + s * hw), y + MH - 0.3, zW, Math.max(cx + s * 0.5, cx + s * hw), y + MH, zW + 7, "catwalk");
    void cw;
    if (pd.high) { wp(pd.x, zW + 6.2); wp(pd.x, zW + 8.6); }
    else wp(pd.x, zW + 4);
    checkpoints.push({ x: cx, y, z: zW + 3, w: 2 * hw, d: { x: 0, z: 1 } });   // past the doors: a shot in here doesn't cost you them again
    // A pipe run across the whole room to slide under, then the breaker doorway.
    piece("pipes", zW + 8.6, cx, hw);
    seg = "hall";
    const gid = gates.length, gdw = 3.4, gdh = 3.4;
    wallX(zG, 0.8, [[cx - gdw / 2, cx + gdw / 2, 0, gdh]]);
    const door = box(cx - gdw / 2, y, zG + 0.25, cx + gdw / 2, y + gdh, zG + 0.55, "shutter", { gate: gid });
    const gpanels = [-2.85, -0.95, 0.95, 2.85].map(dx => ({ x: cx + dx, y: y + 4.25, z: zG - 0.04, w: 1.6, h: 1.05, n: { ...n } }));
    const gsign = { x: cx, y: y + 5.75, z: zG - 0.04, w: 7.4, h: 1.5, n: { ...n } };
    const light = { lamp: { x: cx, y: y + H - 0.5, z: zG - 3 }, c: { x: cx, z: zG - 6 }, a: { x: 0, z: 0 }, b: { x: 0, z: 0 }, y, on: false, r: 2.1, ph: 0, wa: 0.8, wb: 0.4 };
    mark({ x: cx, y, z: zG - 1.6 }, UP, [1, 0, 0], 2 * hw, 0.3, 1, 1, "stripe");
    gates.push({ id: gid, door, panels: gpanels, sign: gsign, light, y, len: zG - zW, indoor: true });
    wp(cx, zG - 4.5, "gate", { gate: gid });
    wp(cx, zG + 2.5);
    // Sentries: the corridor's far end, over the cross-room (across from the step), over the pipe room.
    const sy = y + H - 0.45;
    sentries.push({ x: lx - s * 2.2, y: sy, z: zL - 1.2, hall: id });
    sentries.push({ x: cx - s * (hw - 1.3), y: sy, z: zL + 1.2, hall: id });
    sentries.push({ x: cx + (rr() < 0.5 ? -1 : 1) * (hw - 1.3), y: sy, z: zG - 2.2, hall: id });
    halls.push({ id, min: [cx - hw, y, z0], max: [cx + hw, y + H, zG + 0.8], y, H });
    // It's inside a building (user: "we want it to be actually inside the next building"): city.js draws this shell as the
    // tower's facade round it (the doorway in, the breaker doorway out) and floors above.
    shells.push({ x0: cx - hw - T, x1: cx + hw + T, z0, z1: zG + 0.8, y, top: y + H + 0.6, front: [lx - 1.6, lx + 1.6, 3.3], back: [cx - gdw / 2, cx + gdw / 2, gdh] });
    z = z0 + L;
  };
  Object.defineProperty(SEGMENTS, "hall", { value: hall, enumerable: false });

  // The mech's warehouse (user 2026-12-05: "kinda big mechas where you have to shoot the right parts in order ... QTE finishes";
  // 2026-12-06: "you go into a building and the door closes behind you, the bot actually chases you and the warehouse has boxes
  // and a gantry 2f around the edges"). Inside the next building (a shell, city.js): in through a doorway in line with the run;
  // when the mech wakes the shutter behind you comes down. Crate stacks for cover off a clear centre aisle, a gantry round three
  // walls 4.2 m up (crate steps at the front corners, then a mantle). The way out is the door in the back wall, open once it's
  // down. enemies.js runs the fight (it chases you round the floor, round the crates). The bot has both doors open.
  const arena = function (rr = rng, variant) {
    const R = (a, b) => a + rr() * (b - a);
    const hw = 13, T = 0.5, H = 13.5, GY = 4.2, GW = 2.6, len = 54, z0 = z, zB = z0 + len, id = mechs.length;
    // 2F at the back (user 2026-12-07: "need some cover on the 2f and stairs to 2f so robot can come up"): a mezzanine MD deep
    // across the back wall at the gantry's height, crates on it for cover, and wide stairs up to it that the mech climbs too.
    const MD = 9, zM = zB - MD, SL = 7.2, SW = 5, ss = rr() < 0.5 ? -1 : 1, sxc = cx + ss * R(4.5, 6.5);
    const dw = 3.6, dh = 3.6, xw = 3.4, xh = 3.4;
    // Sprint "vocab" block 3 layouts: "server" (dark, rack rows, ceiling sentries) and "foundry" (a floor island down the
    // middle between two trenches of molten metal: in = shot down, foes.js).
    const server = variant === "server", foundry = variant === "foundry", IW = 5;
    let floorB = null;
    // Sprint "tour" D (user 2026-12-09: "different layouts, not just along the edge; platforms that cross ... metal plates on the
    // gantry ... so you can duck the bot ... the rifle or the shotgun"): the Dev tour's warehouses (gantries / spider / bulwark)
    // get a container block in the middle, its top level with the gantry, a walkway out to it from one side (the mech can't
    // walk under either: mechBlock), steel plates along the gantry rails and the walkway to crouch behind (LOW_H 0.95 < 1.25),
    // and a gun on each level to go and get (m.racks: rifle / shotgun, one mag each).
    const alt = variant === "gantries" || variant === "spider" || variant === "bulwark";
    const zBlk = z0 + 24, BH = 2.6, ws = alt ? (rr() < 0.5 ? -1 : 1) : 1;   // (only the new layouts draw it: a plain warehouse stays as built)
    if (foundry) {
      plat(cx, y, z0, len + 0.8 + 4, 2 * IW).indoor = true;
      for (const sd of [-1, 1]) {
        box(Math.min(cx + sd * IW, cx + sd * (hw + T)), y - 2.6, z0, Math.max(cx + sd * IW, cx + sd * (hw + T)), y - 2.0, zB + 0.8, "lava", { plat: true, indoor: true });
        box(Math.min(cx + sd * hw, cx + sd * (hw + T)), y - 2.6, z0, Math.max(cx + sd * hw, cx + sd * (hw + T)), y, zB + 0.8, "hallwall");          // the trench's outer wall (no gap under the warehouse wall)
        for (const zz of [z0, zB + 0.3]) box(Math.min(cx + sd * IW, cx + sd * hw), y - 2.6, zz, Math.max(cx + sd * IW, cx + sd * hw), y, zz + 0.5, "hallwall");   // its ends
        box(Math.min(cx + sd * IW, cx + sd * (IW - 0.3)), y - 2.6, z0, Math.max(cx + sd * IW, cx + sd * (IW - 0.3)), y - 1.2, zB + 0.8, "hallwall");  // under the island's edge
      }
    } else (floorB = plat(cx, y, z0, len + 0.8 + 4, 2 * hw + 2 * T)).indoor = true;            // its floor, and 4 m out the back
    box(cx - hw - T, y, z0, cx - hw, y + H, zB + 0.8, "hallwall");
    box(cx + hw, y, z0, cx + hw + T, y + H, zB + 0.8, "hallwall");
    box(cx - hw - T, y + H, z0, cx + hw + T, y + H + 0.6, zB + 0.8, "ceiling", server ? { dim: true } : {});
    // In: a doorway in line with the run, and the shutter that comes down behind you (built open: enemies.js shuts it).
    box(cx - hw, y, z0, cx - dw / 2, y + H, z0 + T, "hallwall");
    box(cx + dw / 2, y, z0, cx + hw, y + H, z0 + T, "hallwall");
    box(cx - dw / 2, y + dh, z0, cx + dw / 2, y + H, z0 + T, "hallwall");
    const entry = box(cx - dw / 2, y, z0 + 0.1, cx + dw / 2, y + dh, z0 + T - 0.1, "mechentry", { mech: id });
    // Out: the back wall, its door shut till the mech is down.
    box(cx - hw, y, zB, cx - xw / 2, y + H, zB + 0.8, "gatewall");
    box(cx + xw / 2, y, zB, cx + hw, y + H, zB + 0.8, "gatewall");
    box(cx - xw / 2, y + xh, zB, cx + xw / 2, y + H, zB + 0.8, "gatewall");
    const door = box(cx - xw / 2, y, zB + 0.25, cx + xw / 2, y + xh, zB + 0.55, "mechdoor", { mech: id });
    mark({ x: cx, y, z: zB - 1.6 }, UP, [1, 0, 0], 2 * hw, 0.3, 1, 1, "stripe");
    // The gantry: both sides and the back, 4.2 m up; crate steps up to it at the two front corners.
    box(cx - hw, y + GY - 0.3, z0 + T, cx - hw + GW, y + GY, zB, "catwalk");
    box(cx + hw - GW, y + GY - 0.3, z0 + T, cx + hw, y + GY, zB, "catwalk");
    box(cx - hw + GW, y + GY - 0.3, zM, cx + hw - GW, y + GY, zB, "catwalk");                     // the mezzanine (2F)
    const NS = 12;                                                                                   // its stairs: 12 x 0.35 m
    const yb = foundry ? y - 2.6 : y;   // the foundry: over the trench, so stood on its floor (user 2026-12-09: "just floating over the middle")
    for (let k = 0; k < NS; k++) box(sxc - SW / 2, yb, zM - SL + k * SL / NS, sxc + SW / 2, y + GY * (k + 1) / NS, zM - SL + (k + 1) * SL / NS, "stairs");
    // Cover up there: low crates near its front edge, a taller stack further back, none at the top of the stairs.
    for (const [fx, fz, w, d, h] of [[-0.75, 2.2, 2.2, 1.4, 1.2], [-0.25, 2.6, 1.6, 1.6, 1.2], [0.2, 2.2, 2.2, 1.4, 1.2], [0.7, 2.4, 1.8, 1.4, 1.2], [-0.45, 6.2, 2.4, 2.4, 2.6], [0.45, 6.4, 1.6, 1.6, 2.2]]) {
      const x = cx + fx * (hw - GW - 1.6), zc = zM + fz;
      if (Math.abs(x - sxc) < SW / 2 + 2.4 && fz < 4.5) continue;
      box(x - w / 2, y + GY, zc - d / 2, x + w / 2, y + GY + h, zc + d / 2, "crate");
    }
    for (const sd of [-1, 1]) {
      const x0 = cx + sd * (hw - GW), x1 = cx + sd * (hw - GW - 2.2), zs = z0 + 7;
      box(Math.min(x0, x1), yb, zs, Math.max(x0, x1), y + 1.4, zs + 2.2, "crate");
      box(Math.min(x0, x1), yb, zs + 2.2, Math.max(x0, x1), y + 2.8, zs + 4.4, "crate");
      mark({ x: (x0 + x1) / 2, y: y + 0.7, z: zs }, [0, 0, -1], UP, 1.4, 2.2, 1, 3);
    }
    // Cover: crate stacks off the centre aisle (|x - cx| > 3.4), not under the gantry steps.
    const crate = (x, zc, w, d, h) => box(x - w / 2, y, zc - d / 2, x + w / 2, y + h, zc + d / 2, "crate");
    if (server) {                                                                                  // rack rows across, an aisle down the middle
      for (const zc of [z0 + 13, z0 + 20, z0 + 27, z0 + 34]) for (const sd of [-1, 1]) {
        const xa = cx + sd * 2.3, xb = cx + sd * (hw - GW - 0.8);
        if (zc > zM - SL - 4 && Math.abs((xa + xb) / 2 - sxc) < SW / 2 + 5) continue;
        box(Math.min(xa, xb), y, zc, Math.max(xa, xb), y + 2.5, zc + 1.1, "shelf", { rack: true });
      }
      const sy = y + H - 0.45;
      sentries.push({ x: cx - 7, y: sy, z: z0 + 17 }, { x: cx + 7, y: sy, z: z0 + 31 });
    }
    if (foundry) for (const [zc, sd] of [[z0 + 14, 1], [z0 + 22, -1], [z0 + 30, 1]]) crate(cx + sd * 3.4, zc, 1.4, 1.4, 1.3);   // low cover on the island
    for (const [zc, side] of (server || foundry ? [] : [[z0 + 15, 1], [z0 + 19, -1], [z0 + 25, 1], [z0 + 29, -1], [z0 + 35, 1], [z0 + 38, -1]])) {
      const x = cx + side * R(4.6, 8.4), big = rr() < 0.55;
      if (zc > zM - SL - 4 && Math.abs(x - sxc) < SW / 2 + 3.5) continue;                       // the stairs' foot stays clear
      if (alt && Math.abs(zc - zBlk) < 6.5) continue;                                             // room round the block
      crate(x, zc + R(-1, 1), big ? 2.4 : 1.6, big ? 2.4 : 1.6, big ? 2.4 : 1.2);
      if (big && rr() < 0.5) crate(x + side * 0.2, zc, 1.4, 1.4, 3.6);           // a taller stack on it
    }
    if (alt) {
      box(cx - BH, y, zBlk - BH, cx + BH, y + GY, zBlk + BH, "crate");                                  // the block (containers)
      const xg = cx + ws * (hw - GW), xb = cx + ws * BH;
      box(Math.min(xg, xb), y + GY - 0.3, zBlk - 1, Math.max(xg, xb), y + GY, zBlk + 1, "catwalk", { mechBlock: true });   // the walkway
      const plate = (x0, z0p, x1, z1p) => box(Math.min(x0, x1), y + GY, Math.min(z0p, z1p), Math.max(x0, x1), y + GY + 1.25, Math.max(z0p, z1p), "railplate");
      for (const sd of [-1, 1]) {                                                                       // the gantry rails, crenellated
        const xi = cx + sd * (hw - GW);
        for (let zz = z0 + 12.5; zz + 1.6 < zM - 0.4; zz += 3.4) if (!(sd === ws && Math.abs(zz + 0.8 - zBlk) < 2.2)) plate(xi - sd * 0.12, zz, xi, zz + 1.6);
      }
      for (const e of [-1, 1]) { const zz = zBlk + e * 1; for (let k = 0; k < 2; k++) { const xa = xb + ws * (1.2 + k * 3); plate(xa, zz, xa + ws * 1.6, zz - e * 0.12); } }   // the walkway's edges
      for (const [ex, ez] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const xa = cx + ex * BH, za = zBlk + ez * BH; plate(xa, za, xa - ex * 1.3, za - ez * 0.12); }   // the block's corners
    }
    checkpoints.push({ x: cx, y, z: z0 + T + 2.2, w: dw, d: { x: 0, z: 1 } });      // just inside: a hit never leaves you outside a shut door
    // A rifle up on the gantry, one mag in it (user 2026-12-07: "warehouse can have a gun that we can parkour to that has like one
    // mag in it"): partway along one side, against the wall - up the crate steps, along the gantry, E.
    const rs = rr() < 0.5 ? -1 : 1, rack = { x: cx + rs * (hw - 0.45), y: y + GY, z: z0 + R(20, 30), out: { x: -rs, z: 0 } };
    // The Spider hangs from the ceiling (user 2026-12-10: "have it default to starting there and it falls to ground when armor down"):
    // ceilY = the ceiling's underside, its feet there (enemies.js ceilK).
    mechs.push({ id, variant: variant || null, ceilY: variant === "spider" ? y + H : undefined, door, entry, rack, y, home: { x: cx, z: z0 + 33 }, along: { x: 1, z: 0 }, face: { x: 0, z: -1 }, span: 5, wake: { x: cx, z: z0 + 4 },
      zone: { min: [cx - hw + 0.6, y - 1, z0 + T + 2.6], max: [cx + hw - 0.6, y + H, zB - 0.6] },
      // Where it can stand off the floor (enemies.js mechGround): the mezzanine, and its stairs as a ramp.
      mezz: { x0: cx - hw + GW, x1: cx + hw - GW, z0: zM, z1: zB, y: y + GY },
      stairs: { x0: sxc - SW / 2, x1: sxc + SW / 2, z0: zM - SL, z1: zM, y0: y, y1: y + GY, up: { x: 0, z: 1 } } });   // up: the way they climb
    shells.push({ x0: cx - hw - T, x1: cx + hw + T, z0, z1: zB + 0.8, y, top: y + H + 0.6, front: [cx - dw / 2, cx + dw / 2, dh], back: [cx - xw / 2, cx + xw / 2, xh] });
    // Mixed fights (sprint "tour", user 2026-12-09: "rushers ... maybe different mechs spawn them"; the server hall's sentries
    // joining "consider that in other mech fights"): held foes (foes.js) that come in once the mech wakes - the Spider's brood
    // of rushers, one every few seconds from under it; the Bulwark's two shield drones. And the Spider climbs the front wall
    // either side of the door (user: "make it climb walls so you see all its legs"): M.walls, points on the wall's inner face.
    const M = mechs[mechs.length - 1];
    M.racks = [rack];
    if (alt) M.via = [{ x: cx - ws * (BH + 2.2), z: zBlk + BH + 2.5 }, { x: cx - ws * (BH + 2.2), z: zBlk - BH - 2.5 }];   // the way round the block (back to front)
    if (alt) {
      rack.kind = "rifle";
      M.racks.push({ x: cx - ws * 0.9, y: y + GY, z: zBlk + 0.9, out: { x: ws, z: 0 }, kind: "shotgun" });          // on the block
      M.racks.push({ x: cx - rs * (hw - 0.45), y: y + GY, z: zM - R(3, 6), out: { x: rs, z: 0 }, kind: rr() < 0.5 ? "rifle" : "shotgun" });   // the other side
    }
    if (variant === "spider") {
      M.walls = [-1, 1].map(sd => ({ x: cx + sd * 5, z: z0 + T, n: { x: 0, z: 1 } }));
      for (const after of [6, 13, 20]) foes.push({ kind: "rusher", x: cx, y, z: z0 + 33, deck: floorB, mech: M, after });
    }
    if (variant === "bulwark") for (const sd of [-1, 1]) foes.push({ kind: "shield", x: cx + sd * (hw - 4.5), y: y + 3.8, z: z0 + 36, n: { x: 0, z: -1 }, mech: M, after: sd < 0 ? 2 : 7 });
    wp(cx, z0 - 1);
    wp(cx, z0 + 4);
    if (alt) { wp(cx - ws * (BH + 1.9), zBlk - BH - 2); wp(cx - ws * (BH + 1.9), zBlk + BH + 2); wp(cx, zBlk + BH + 7); }   // round the block (the side without the walkway)
    else wp(cx, z0 + 22);
    wp(cx, zB - 3, "mech", { mech: id });
    wp(cx, zB + 2.5);
    wp(cx, zB + 0.8 + 3.4);
    z = zB + 0.8 + 4;
  };
  Object.defineProperty(SEGMENTS, "arena", { value: arena, enumerable: false });
  // Sprint "vocab" block 3: the same warehouse, a different mech (foes.js mechVariant). Dev tour only.
  Object.defineProperty(SEGMENTS, "spider", { value: rr => arena(rr, "spider"), enumerable: false });
  Object.defineProperty(SEGMENTS, "bulwark", { value: rr => arena(rr, "bulwark"), enumerable: false });
  Object.defineProperty(SEGMENTS, "server", { value: rr => arena(rr, "server"), enumerable: false });
  Object.defineProperty(SEGMENTS, "foundry", { value: rr => arena(rr, "foundry"), enumerable: false });
  Object.defineProperty(SEGMENTS, "gantries", { value: rr => arena(rr, "gantries"), enumerable: false });
  // ---- Sprint "vocab" (user 2026-12-09: "more level building blocks"). Not in the random pick (non-enumerable): set pieces
  // for the Dev Tour first (devtour.js); the user picks what graduates into generated courses.
  // A line: a grind rail (kind "rail": land on it from above, ride it on your feet) or a zipline (kind "zip": jump into it,
  // hang under it, ride it down). a -> b; physics.js lineCatch / rideLine.
  const line = (a, b, kind) => lines.push({ a, b, kind });
  // Grind rail (audit: "pure momentum"): a gap too wide to jump with a pipe rail across it, sloping down to the landing.
  // Jump onto it, ride it (speed kept, a little more downhill), off the end onto the roof. Space jumps off.
  const rail = function () {
    const wid = range(5, 6.5), g = range(13, 16), drop = range(1.4, 2.4), R = 0.7;
    plat(cx, y, z, 10, wid);
    const zL = z + 10 + g, yL = y - drop;
    line({ x: cx, y: y + R, z: z + 6.6 }, { x: cx, y: yL + R, z: zL + 1.6 }, "rail");
    mark({ x: cx, y, z: z + 3.6 }, UP, FWD, 2.2, 1.6, 3, 1);                     // run-in chevrons to the rail's foot
    wp(cx, z + 3); wp(cx, z + 5.4, "jump"); wp(cx, z + 9);
    plat(cx, yL, zL, 10, wid);
    bail(cx - wid / 2 + 0.2, cx + wid / 2 - 0.2, z + 10, zL, Math.min(y, yL) - 3.4, { x: cx, w: wid, z: zL, top: yL });
    wp(cx, zL + 4);
    y = yL; z = zL + 10;
  };
  Object.defineProperty(SEGMENTS, "rail", { value: rail, enumerable: false });
  // ---- Pipe runs (sprint "tour", user 2026-12-09: "doesn't need ropes hanging to the sky ... curves and corners ... a couple
  // pipes to jump between ... wall run into a pipe, into something else"). A run is lines joined end to end (next / prev,
  // not enumerable: no cycles for JSON); physics.js carries a rider on round the joins. pts: plan points { x, z }; the
  // height falls evenly with distance from y0 to y1. Stanchions stand on whatever is under it (render.js), no cables.
  const pipe = (pts, y0, y1, kind = "rail") => {
    const d = [0];
    for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    const at = i => ({ x: pts[i].x, y: y0 + (y1 - y0) * d[i] / d[pts.length - 1], z: pts[i].z });
    let prev = null;
    for (let i = 0; i + 1 < pts.length; i++) {
      const L = { a: at(i), b: at(i + 1), kind };
      if (prev) { Object.defineProperty(prev, "next", { value: L, writable: true }); Object.defineProperty(L, "prev", { value: prev, writable: true }); }
      lines.push(L); prev = L;
    }
  };
  // A bend: from p0 toward c, out to p2 (a quadratic curve), n pieces (p0 left out: the run's last point already).
  const bend = (p0, c, p2, n = 6) => Array.from({ length: n }, (_, i) => { const t = (i + 1) / n, k = 1 - t; return { x: k * k * p0.x + 2 * k * t * c.x + t * t * p2.x, z: k * k * p0.z + 2 * k * t * c.z + t * t * p2.z }; });
  // Pipe bend: a pipe out over a wide gap that bends (a smooth S, or two elbows) to a roof off to one side.
  const pipebend = function () {
    const wid = range(5, 6.5), side = rng() < 0.5 ? -1 : 1, off = side * range(4.5, 6), g = range(15, 18), drop = range(1.8, 2.8), R = 0.7;
    plat(cx, y, z, 10, wid);
    const zL = z + 10 + g, yL = y - drop, x2 = cx + off, z0 = z + 6.6, z1 = zL + 1.6;
    const zm = z + 10 + g * 0.45;
    const pts = rng() < 0.45
      ? [{ x: cx, z: z0 }, { x: cx, z: zm }, { x: x2, z: zm }, { x: x2, z: z1 }]                                     // two elbows (a dog-leg)
      : [{ x: cx, z: z0 }, { x: cx, z: zm - 5 }, ...bend({ x: cx, z: zm - 5 }, { x: cx, z: zm - 1 }, { x: (cx + x2) / 2, z: zm }),
        ...bend({ x: (cx + x2) / 2, z: zm }, { x: x2, z: zm + 1 }, { x: x2, z: zm + 5 }), { x: x2, z: z1 }];           // a smooth S
    pipe(pts, y + R, yL + R);
    mark({ x: cx, y, z: z + 3.6 }, UP, FWD, 2.2, 1.6, 3, 1);
    wp(cx, z + 3); wp(cx, z + 5.4, "jump"); wp(cx, z + 9.5);
    plat(x2, yL, zL, 10, wid);
    bail(Math.min(cx, x2) - wid / 2 + 0.2, Math.max(cx, x2) + wid / 2 - 0.2, z + 10, zL, yL - 3.4, { x: x2, w: wid, z: zL, top: yL });
    cx = x2;
    wp(cx, zL + 4);
    y = yL; z = zL + 10;
  };
  Object.defineProperty(SEGMENTS, "pipebend", { value: pipebend, enumerable: false });
  // Pipe pair: one pipe ends in the air, angled off to a side; the next starts on in its line, a little HIGHER - roll off the
  // end and you pass under it, jump off the end and you come down on it. It bends back straight onto the roof.
  const pipepair = function () {
    const wid = range(5, 6.5), side = rng() < 0.5 ? -1 : 1, a = side * range(0.12, 0.22), R = 0.7;
    const ux = Math.sin(a), uz = Math.cos(a), L1 = range(8, 10), gz = range(3.6, 4.4), rise = range(0.35, 0.55);
    plat(cx, y, z, 10, wid);
    const S1 = { x: cx, z: z + 6.6 }, E1 = { x: S1.x + ux * L1, z: S1.z + uz * L1 }, y1 = y + R - 0.9;
    pipe([S1, E1], y + R, y1);
    const S2 = { x: E1.x + ux * gz, z: E1.z + uz * gz }, P = { x: S2.x + ux * 6, z: S2.z + uz * 6 }, y2 = y1 + rise;
    const B = { x: P.x + ux * 3, z: P.z + 4 };
    const zL = B.z + 1.5, drop = range(1.4, 2.2), yL = y2 - R - drop + 0.6;
    pipe([S2, P, ...bend(P, { x: P.x + ux * 2, z: P.z + uz * 2 }, B, 4), { x: B.x, z: zL + 1.6 }], y2, yL + R);
    mark({ x: cx, y, z: z + 3.6 }, UP, FWD, 2.2, 1.6, 3, 1);
    wp(cx, z + 3); wp(cx, z + 5.4, "jump");
    wp(E1.x - ux * 0.6, E1.z - uz * 0.6, "jump");          // the jump off pipe one's end
    plat(B.x, yL, zL, 10, wid);
    bail(Math.min(cx, B.x) - wid / 2 + 0.2, Math.max(cx, B.x) + wid / 2 - 0.2, z + 10, zL, Math.min(yL, y1 - R) - 3.4, { x: B.x, w: wid, z: zL, top: yL });
    cx = B.x;
    wp(cx, zL + 4);
    y = yL; z = zL + 10;
  };
  Object.defineProperty(SEGMENTS, "pipepair", { value: pipepair, enumerable: false });
  // Wall to pipe: a wall-run whose wall ends over the gap; a pipe starts under its last stretch, in your line. Drop off the
  // wall onto it, ride it as it bends away from the wall to the roof.
  const wallpipe = function () {
    const side = rng() < 0.5 ? -1 : 1, wid = 6, gw = range(9, 10.5), R = 0.7;
    plat(cx, y, z, 10, wid);
    const wx = cx + side * (wid / 2 - 0.2), zW = z + 10 + gw;
    box(Math.min(wx, wx + side * 0.8), y - 4, z + 7, Math.max(wx, wx + side * 0.8), y + 6, zW, "runwall");
    mark({ x: wx, y: y + 0.45, z: z + 9 + (gw + 1) / 2 }, [-side, 0, 0], FWD, gw + 1, 0.9, Math.round((gw + 1) / 1.2), 1);
    mark({ x: wx - side * (CFG.HALF + 0.15), y, z: z + 6.5 }, UP, FWD, 5, 1.1, 4, 1);
    const lane = wx - side * (CFG.HALF + 0.15), px = wx - side * (CFG.HALF + 0.05);
    const zL = zW + range(8, 10), drop = range(1.6, 2.4), yL = y - drop;
    const Z0 = zW - 3.5, ZB = zW + 2;
    pipe([{ x: px, z: Z0 }, { x: px, z: ZB }, ...bend({ x: px, z: ZB }, { x: px, z: ZB + 3 }, { x: cx, z: ZB + 5.5 }, 5), { x: cx, z: zL + 1.6 }], y - 0.35, yL + R);
    wp(lane, z + 6);
    wp(lane, z + 9.75, "jump");
    wp(wx + side * 0.6, zW - 4);                   // into the wall: hold W along it
    plat(cx, yL, zL, 10, wid);
    bail(cx - wid / 2 + 0.2, cx + wid / 2 - 0.2, z + 10, zL, yL - 3.4, { x: cx, w: wid, z: zL, top: yL });
    wp(cx, zL + 4);
    y = yL; z = zL + 10;
  };
  Object.defineProperty(SEGMENTS, "wallpipe", { value: wallpipe, enumerable: false });
  // Fan to pipe (user 2026-12-09: the roof fan "as a piece in other things, not just a ledge to jump over"): a fan at the roof's
  // edge throws you up over a wide gap; a pipe starts high over it - come down on it and ride it down to a lower roof.
  const fanpipe = function () {
    const wid = range(5.5, 6.5), g = range(16, 20), side = rng() < 0.5 ? -1 : 1, off = rng() < 0.5 ? 0 : side * range(2.5, 3.5);
    plat(cx, y, z, 10, wid);
    pads.push({ x: cx, y, z: z + 7.4, r: 1.35, v: CFG.PAD_V });
    mark({ x: cx, y, z: z + 4.4 }, UP, FWD, 2.2, 1.6, 3, 1);
    const zL = z + 10 + g, yL = y - range(0.6, 1.6), x2 = cx + off, zs = z + 12.5, yTop = y + 4.2;
    const pts = off ? [{ x: cx, z: zs }, { x: cx, z: zs + 5 }, ...bend({ x: cx, z: zs + 5 }, { x: cx, z: zs + 8 }, { x: x2, z: zs + 10 }, 5), { x: x2, z: zL + 1.6 }]
      : [{ x: cx, z: zs }, { x: cx, z: zL + 1.6 }];
    pipe(pts, yTop, yL + 0.7);
    wp(cx, z + 3); wp(cx, z + 7.4); wp(cx, z + 13);
    plat(x2, yL, zL, 10, wid);
    bail(Math.min(cx, x2) - wid / 2 + 0.2, Math.max(cx, x2) + wid / 2 - 0.2, z + 10, zL, yL - 3.4, { x: x2, w: wid, z: zL, top: yL });
    cx = x2;
    wp(cx, zL + 4);
    y = yL; z = zL + 10;
  };
  Object.defineProperty(SEGMENTS, "fanpipe", { value: fanpipe, enumerable: false });
  // Zipline (crane cables already hang everywhere): a long gap and a lower roof; a cable from a mast at the edge down to it.
  // Jump into it (hands to the cable) and it carries you down, faster as it goes; Space lets go (keep the speed).
  // Sprint "tour" (user 2026-12-09: "a good level transition ... a break"): longer (26-32 m), and two escort drones hang beside
  // the cable (foes.js), waking as you come up to it: shoot them from the roof or off the cable.
  const zip = function () {
    const wid = range(5, 6.5), g = range(26, 32), drop = range(5, 6.5);
    plat(cx, y, z, 10, wid);
    const zL = z + 10 + g, yL = y - drop;
    // A gantry at the edge (two posts either side of the run, the cable hung between them), another on the far roof.
    for (const sx of [-1.7, 1.7]) box(cx + sx - 0.15, y, z + 9.0, cx + sx + 0.15, y + 3.7, z + 9.3, "post");
    line({ x: cx, y: y + 3.15, z: z + 9.15 }, { x: cx, y: yL + 2.5, z: zL + 4 }, "zip");
    { const es = rng() < 0.5 ? -1 : 1, at = k => ({ y: y + 3.15 + (yL + 2.5 - y - 3.15) * k, z: z + 9.15 + (zL + 4 - z - 9.15) * k }), wake = { x: cx, y, z: z + 6 };
      for (const [k, sd, dy] of [[0.4, es, 1.2], [0.75, -es, -0.6]]) { const a = at(k); foes.push({ kind: "escort", x: cx + sd * range(6.5, 8), y: a.y + dy, z: a.z, wake: { ...wake } }); } }
    mark({ x: cx, y, z: z + 8.1 }, UP, FWD, 0.5, 4, 1, 1, "line");
    wp(cx, z + 3); wp(cx, z + 8.1, "jump");
    plat(cx, yL, zL, 10, wid);
    for (const sx of [-1.7, 1.7]) box(cx + sx - 0.15, yL, zL + 4, cx + sx + 0.15, yL + 3.1, zL + 4.3, "post");
    bail(cx - wid / 2 + 0.2, cx + wid / 2 - 0.2, z + 10, zL, yL - 3.4, { x: cx, w: wid, z: zL, top: yL });
    wp(cx, zL + 6.5); wp(cx, zL + 8.5);
    y = yL; z = zL + 10;
  };
  Object.defineProperty(SEGMENTS, "zip", { value: zip, enumerable: false });
  // Roof fan (audit: "a launch you aim, not a lift you wait for"): a 5.5 m wall nothing else climbs (a wall climb tops out
  // at 4), a big extractor fan in front of it. Run over the fan at speed: it throws you up the face, hold W, mantle.
  // The course climbs (the Colossians campaign's whole idea).
  const vent = function () {
    const wid = range(5.5, 7), H = range(5.2, 5.8);
    plat(cx, y, z, 11, wid);
    pads.push({ x: cx, y, z: z + 7.4, r: 1.35, v: CFG.PAD_V });
    box(cx - wid / 2, y - 1.2, z + 9.6, cx + wid / 2, y + H, z + 19.6, "plat", { plat: true });
    mark({ x: cx, y, z: z + 4.4 }, UP, FWD, 2.2, 1.6, 3, 1);
    mark({ x: cx, y: y + H / 2, z: z + 9.6 }, [0, 0, -1], UP, 2.4, wid * 0.8, 2, 4);   // up arrows on the face
    wp(cx, z + 3); wp(cx, z + 7.4); wp(cx, z + 13);
    y += H; z += 19.6;
  };
  Object.defineProperty(SEGMENTS, "vent", { value: vent, enumerable: false });
  // Skylight (break into the corp from above): the roof ends at a rooftop plant wall; in it, a glass skylight. Step on the
  // glass and it gives (physics.js: kind "glass" breaks under you, event "glass"): you drop 5 m into a dark room, run it
  // (a vault, a duct to slide) and out the far end. course.glass lists them; glassReset puts them back for a run.
  const sky = function () {
    const wid = range(7, 8), hw = wid / 2, D = range(5, 5.8), L = 30, T = 0.4, z0 = z + 8, yF = y - D, gw = 1.6;
    plat(cx, y, z, 8, wid).indoor = true;                                                   // the approach (no roof slab beside: no way round)
    // The building's roof round the skylight. lid: it's the room's roof, so city.js puts no building under it (user 2026-12-09:
    // "the inside of the building ... seems to be rendering the outside of the building face": a body down to the street filled the room).
    box(cx - hw, y - 1.2, z0, cx + hw, y, z0 + 4, "plat", { plat: true, indoor: true, lid: true });
    box(cx - hw, y - 1.2, z0 + 4, cx - gw, y, z0 + 12, "plat", { plat: true, indoor: true, lid: true });
    box(cx + gw, y - 1.2, z0 + 4, cx + hw, y, z0 + 12, "plat", { plat: true, indoor: true, lid: true });
    box(cx - hw, y - 1.2, z0 + 12, cx + hw, y, z0 + L, "plat", { plat: true, indoor: true, lid: true });
    const g = box(cx - gw, y - 0.1, z0 + 4, cx + gw, y - 0.02, z0 + 12, "glass", { glass: true });
    g.closed = { min: g.min.slice(), max: g.max.slice() };
    box(cx - hw - 3, y, z0 + 13, cx + hw + 3, y + 9, z0 + 13.6, "gatewall");                 // the roof plant: no going on over the top
    mark({ x: cx, y, z: z0 + 2.2 }, UP, FWD, 2.2, 1.6, 3, 1);
    // The room: floor, walls, the way out at the far end (a doorway onto the next roof).
    plat(cx, yF, z0, L, wid).indoor = true;
    box(cx - hw - T, yF, z0, cx - hw, y - 1.2, z0 + L, "hallwall");
    box(cx + hw, yF, z0, cx + hw + T, y - 1.2, z0 + L, "hallwall");
    box(cx - hw, yF, z0 - T, cx + hw, y - 1.2, z0, "hallwall");
    box(cx - hw, yF, z0 + L, cx - 1.7, y - 1.2, z0 + L + T, "hallwall");
    box(cx + 1.7, yF, z0 + L, cx + hw, y - 1.2, z0 + L + T, "hallwall");
    box(cx - 1.7, yF + 3.3, z0 + L, cx + 1.7, y - 1.2, z0 + L + T, "hallwall");
    box(cx - hw, yF, z0 + 15, cx + hw, yF + 0.95, z0 + 16.2, "crate");                     // a vault line
    box(cx - hw, yF + 1.25, z0 + 21, cx + hw, y - 1.2, z0 + 23.3, "duct");                  // a duct to slide under
    mark({ x: cx, y: yF + 1.55, z: z0 + 21 }, [0, 0, -1], [0, -1, 0], 0.5, wid * 0.8, 1, 6);
    glass.push(g);
    wp(cx, z + 3); wp(cx, z0 + 5.6); wp(cx, z0 + 11);
    wp(cx, z0 + 13.6, "jump"); wp(cx, z0 + 18.5);
    wp(cx, z0 + 19.6, "slide"); wp(cx, z0 + 25, "stand"); wp(cx, z0 + L + 1.5);
    plat(cx, yF, z0 + L + T, 8, wid);
    // Outside, the room is the building's top storey: its facade round it (city.js), no floors over it (the roof is the lid).
    shells.push({ x0: cx - hw - T, x1: cx + hw + T, z0: z0 - T, z1: z0 + L + T, y: yF, top: y - 1.2, lid: true, front: [cx, cx, 0], back: [cx - 1.7, cx + 1.7, 3.3] });
    wp(cx, z0 + L + 6);
    y = yF; z = z0 + L + T + 8;
  };
  Object.defineProperty(SEGMENTS, "sky", { value: sky, enumerable: false });
  // Elevator shaft (climbing up out of the dark): a tall narrow room you zigzag up. Run at the right-hand ledge (3.6 m: only a
  // wall climb reaches it), turn, jump off its edge at the left-hand ledge 3.6 m higher (wall climb again), out of a doorway at
  // the top onto the roof. The course comes out 7.2 m higher.
  const shaft = function () {
    const W = 4.5, Dz = 4.5, T = 0.4, h = 3.6, z0 = z + 6, top = y + 2 * h + 4.6, sgn = rng() < 0.5 ? 1 : -1;   // sgn: which side the first ledge is
    plat(cx, y, z, 6, 6);                                                                   // the way in
    plat(cx, y, z0, Dz, 2 * W).indoor = true;                                               // the shaft floor
    const xs = (a, b) => [Math.min(cx + sgn * a, cx + sgn * b), Math.max(cx + sgn * a, cx + sgn * b)];
    { const [a, b] = xs(1.5, W); box(a, y - 1.2, z0, b, y + h, z0 + Dz, "plat", { plat: true }); }          // ledge 1
    { const [a, b] = xs(-W, -1.5); box(a, y + h + 0.01, z0, b, y + 2 * h, z0 + Dz, "plat", { plat: true, lid: true }); }   // ledge 2 (in the air over the floor's far side; lid: no building drawn under it - user 2026-12-09: "you can't see the empty spaces")
    { const [a, b] = xs(-W, -1.5); box(a, y + h + 0.01 - 0.6, z0, b, y + h + 0.01, z0 + Dz, "hallwall"); }       // its underside
    box(cx - W - T, y - 1.2, z0, cx - W, top, z0 + Dz, "hallwall");
    box(cx + W, y - 1.2, z0, cx + W + T, top, z0 + Dz, "hallwall");
    box(cx - W - T, y, z0 - T, cx - 1.7, top, z0, "hallwall");                               // the near wall, a doorway at the floor
    box(cx + 1.7, y, z0 - T, cx + W + T, top, z0, "hallwall");
    box(cx - 1.7, y + 3.3, z0 - T, cx + 1.7, top, z0, "hallwall");
    const ex = cx - sgn * 2.9, yT = y + 2 * h;                                              // the way out: over ledge 2, in the far wall
    box(cx - W - T, y - 1.2, z0 + Dz, Math.min(ex - 1.3, ex + 1.3), top, z0 + Dz + T, "hallwall");
    box(Math.max(ex - 1.3, ex + 1.3), y - 1.2, z0 + Dz, cx + W + T, top, z0 + Dz + T, "hallwall");
    box(ex - 1.3, y - 1.2, z0 + Dz, ex + 1.3, yT, z0 + Dz + T, "hallwall");
    box(ex - 1.3, yT + 3.3, z0 + Dz, ex + 1.3, top, z0 + Dz + T, "hallwall");
    box(cx - W - T, top, z0 - T, cx + W + T, top + 0.4, z0 + Dz + T, "ceiling");
    { const [a, b] = xs(1.5, 1.5); void b; mark({ x: a, y: y + h / 2, z: z0 + Dz / 2 }, [-sgn, 0, 0], UP, 2.4, Dz * 0.6, 2, 3); }
    { const [a] = xs(-1.5, -1.5); mark({ x: a, y: y + h * 1.5, z: z0 + Dz / 2 }, [sgn, 0, 0], UP, 2.4, Dz * 0.6, 2, 3); }
    const zc = z0 + Dz / 2;
    // A ladder from the shaft floor up the top ledge's face (user 2026-12-10: the elevator "too hard for some people"): slow, but up.
    ladders.push({ x: cx - sgn * 1.5, z: zc + 1.1, y0: y, y1: y + 2 * h, w: 0.7, dl: { x: -sgn, z: 0 } });
    const across = k => ({ dl: { x: k * sgn, z: 0 } });                                    // (the bot's "passed" test runs across here)
    wp(cx, z0 + 1); wp(cx - sgn * 3.6, zc, null, across(-1));
    wp(cx + sgn * 0.3, zc, "jump", across(1)); wp(cx + sgn * 3.1, zc, null, across(1)); wp(cx + sgn * 3.9, zc, null, across(1));
    wp(cx + sgn * 1.75, zc, "jump", across(-1)); wp(cx - sgn * 3.0, zc, null, across(-1));
    wp(ex, z0 + Dz - 0.6); wp(ex, z0 + Dz + T + 2.5);
    plat(ex, yT, z0 + Dz + T, 9, 6);
    // Outside it's a tower: the facade round the shaft (doorway in at the floor, the way out 2h up), floors over it.
    shells.push({ x0: cx - W - T, x1: cx + W + T, z0: z0 - T, z1: z0 + Dz + T, y, top: top + 0.4, front: [cx - 1.7, cx + 1.7, 3.3], back: [ex - 1.3, ex + 1.3, 3.3, 2 * h] });
    wp(ex, z0 + Dz + T + 6.5);
    cx = ex; y = yT; z = z0 + Dz + T + 9;
  };
  Object.defineProperty(SEGMENTS, "shaft", { value: shaft, enumerable: false });
  // ---- Block 2, enemies (foes.js). Each a roof laid out for its enemy; course.foes carries them (turned by placeLegs).
  // Laser grid: a fence across the roof flicking low (jump) / high (slide); its emitter post carries TRUE / FALSE plates.
  const lasers = function () {
    const wid = range(6, 7), hw = wid / 2, len = 26, zg = z + 15;
    plat(cx, y, z, len, wid);
    // The emitters (just off the deck): 1.1 m wide so the TRUE / FALSE plates on the left one read from the approach (user 2026-12-09).
    for (const sx of [-1, 1]) box(cx + sx * (hw + 0.05), y, zg - 0.3, cx + sx * (hw + 1.15), y + 3.2, zg + 0.3, "post");
    box(cx - hw - 4.5, y - 9, zg - 0.2, cx - hw - 1.2, y + 8, zg + 0.2, "gatewall");   // no going round its ends
    box(cx + hw + 1.2, y - 9, zg - 0.2, cx + hw + 4.5, y + 8, zg + 0.2, "gatewall");
    const px = cx - hw - 0.6, panels = [0, 1].map(k => ({ x: px, y: y + 2.05 - k * 1.05, z: zg - 0.32, w: 0.95, h: 0.85, n: { x: 0, z: -1 } }));
    foes.push({ kind: "grid", x: cx, y, z: zg, w: wid + 1.3, d: { x: 0, z: 1 }, panels, sign: { x: px, y: y + 3.4, z: zg - 0.32 } });
    mark({ x: cx, y, z: zg - 1.6 }, UP, [1, 0, 0], wid, 0.3, 1, 1, "stripe");
    wp(cx, z + 4); wp(cx, zg + 3); wp(cx, z + len - 1);
    z += len;
  };
  Object.defineProperty(SEGMENTS, "lasers", { value: lasers, enumerable: false });
  // Shield drones: a long roof with low walls for cover, two gun drones hanging over its far half behind TRUE / FALSE shields.
  const shields = function () {
    const wid = range(8, 9), hw = wid / 2, len = 34;
    plat(cx, y, z, len, wid);
    for (const [zc, sx] of [[z + 9, -1], [z + 16, 1], [z + 23, -1]]) box(cx + sx * hw * 0.55 - 1.4, y, zc, cx + sx * hw * 0.55 + 1.4, y + 1.25, zc + 0.6, "lowwall");
    for (const [sx, zz] of [[-1, z + 24], [1, z + 30]]) foes.push({ kind: "shield", x: cx + sx * (hw - 1.2), y: y + 3.6, z: zz, n: { x: 0, z: -1 } });
    wp(cx, z + 4); wp(cx, z + 18); wp(cx, z + len - 1);
    z += len;
  };
  Object.defineProperty(SEGMENTS, "shields", { value: shields, enumerable: false });
  // Rushers: a wide yard; three small bots asleep at its far end.
  const rushers = function () {
    const wid = 12, hw = wid / 2, len = 34;
    const deck = plat(cx, y, z, len, wid);
    box(cx - hw, y, z + 13, cx - hw + 3.5, y + 1.4, z + 15, "crate"); box(cx + hw - 3.5, y, z + 20, cx + hw, y + 1.4, z + 22, "crate");
    for (const sx of [-3.5, 0, 3.5]) foes.push({ kind: "rusher", x: cx + sx, y, z: z + len - 3, deck });
    wp(cx, z + 4); wp(cx, z + 17); wp(cx, z + len - 1);
    z += len;
  };
  Object.defineProperty(SEGMENTS, "rushers", { value: rushers, enumerable: false });
  // Marksman: a long open roof, low walls staggered down it; a corp marksman drone hangs far off one side, level with you.
  const marksman = function () {
    const wid = range(7, 8), hw = wid / 2, len = 46, side = rng() < 0.5 ? -1 : 1;
    plat(cx, y, z, len, wid);
    for (const [zc, sx] of [[z + 8, side], [z + 17, -side], [z + 26, side], [z + 35, -side]]) box(Math.min(cx + sx * 0.6, cx + sx * (hw - 0.6)), y, zc, Math.max(cx + sx * 0.6, cx + sx * (hw - 0.6)), y + 1.3, zc + 0.5, "lowwall");
    for (let k = 0; k < 4; k++) box(cx + side * (hw - 0.3), y, z + 6 + k * 9, cx + side * (hw + 0.1), y + 1.3, z + 9 + k * 9, "lowwall");   // a parapet on its side: crouch behind
    foes.push({ kind: "marksman", x: cx + side * 26, y: y + 5, z: z + len * 0.6 });   // (was 38 m out: too far to see, too easy to dodge - user 2026-12-09)
    wp(cx, z + 4); wp(cx, z + len / 2); wp(cx, z + len - 1);
    z += len;
  };
  Object.defineProperty(SEGMENTS, "marksman", { value: marksman, enumerable: false });
  // ---- Mixed sections (user 2026-12-10: "a bunch more mixed sections with the new pieces"): a movement piece with a fight on it,
  // or two movement pieces run straight into each other. Dev tour only (non-enumerable) until they graduate.
  const mixed = (id, fn) => Object.defineProperty(SEGMENTS, id, { value: fn, enumerable: false });
  const span = fn => { const A = { cx, y, z, b: boxes.length }; fn(); return { A, B: { cx, y, z } }; };
  // A sentry on a lamp-post arm (the hall's ceiling sentry, outdoors): a post off to the side, an arm over, the sentry under it.
  const postSentry = (x, yF, zz, side) => {
    const sy = yF + 3.3, px = x + side * 1.3;
    box(px - 0.15, yF - 6, zz - 0.15, px + 0.15, sy + 0.75, zz + 0.15, "post");          // (may stand off the deck's edge: from below)
    box(Math.min(x, px) - 0.15, sy + 0.55, zz - 0.12, Math.max(x, px) + 0.15, sy + 0.75, zz + 0.12, "post");
    sentries.push({ x, y: sy, z: zz });
  };
  // Pipe gun: the pipe bend, with two escort drones hanging out beside it that wake as you jump on - shoot from the pipe.
  mixed("pipegun", () => {
    const s = rng() < 0.5 ? -1 : 1, { A, B } = span(pipebend), wake = { x: A.cx, y: A.y, z: A.z + 4 };
    for (const [k, sd, dy] of [[0.4, s, 1.6], [0.68, -s, 0.6]]) foes.push({ kind: "escort", x: A.cx + (B.cx - A.cx) * k + sd * 7.5, y: A.y + (B.y - A.y) * k + dy, z: A.z + (B.z - A.z) * k, wake: { ...wake } });
  });
  // Pipe pair under the gun: a marksman drone off the side watches the jump between the two pipes.
  mixed("pipemark", () => {
    const s = rng() < 0.5 ? -1 : 1, { A, B } = span(pipepair);
    foes.push({ kind: "marksman", x: A.cx + s * 24, y: A.y + 4, z: (A.z + B.z) / 2 + 4 });
  });
  // Wall, pipe, sentry: the wall-run onto the pipe, and a sentry on a post on the landing roof, covering the whole ride.
  mixed("wallsentry", () => {
    const { B } = span(wallpipe), s = rng() < 0.5 ? -1 : 1;
    postSentry(B.cx + s * 2.2, B.y, B.z - 2.5, s);
  });
  // Skylight + rushers: drop through the glass into the dark room - two rushers wait at its far end and come for you once
  // you're over the vault.
  mixed("skyrush", () => {
    const { A } = span(sky), room = boxes.slice(A.b).find(b => b.kind === "plat" && b.indoor && b.max[2] - b.min[2] >= 29);
    if (!room) return;
    const mx = (room.min[0] + room.max[0]) / 2, z0 = room.min[2], wake = { x: mx, y: room.max[1], z: z0 + 17 };
    for (const sx of [-1.6, 1.6]) foes.push({ kind: "rusher", x: mx + sx, y: room.max[1], z: room.max[2] - 2.5, deck: room, wake: { ...wake } });
  });
  // Zip into the grid: the zipline (its escorts) lands you straight in front of a laser grid - read its claim off the cable.
  mixed("zipgrid", () => { zip(); lasers(); });
  // Fan into rushers: the roof fan throws you up the wall, and the yard at the top is already awake.
  mixed("fanrush", () => { vent(); rushers(); });
  // Shaft to zip: up out of the elevator shaft and straight off the top onto a zipline.
  mixed("shaftzip", () => { shaft(); zip(); });
  // Fan, pipe, shields: the fan throws you onto the high pipe; two shield drones float over the landing, shooting as you ride.
  mixed("fanshield", () => {
    const { B } = span(fanpipe);
    for (const sx of [-1, 1]) foes.push({ kind: "shield", x: B.cx + sx * 3.2, y: B.y + 3.6, z: B.z - 1.5 + (sx > 0 ? 2.5 : 0), n: { x: 0, z: -1 } });
    plat(B.cx, B.y, B.z, 12, 7);                                                              // room to fight them on
    box(B.cx - 1.6, B.y, B.z + 3, B.cx + 1.6, B.y + 1.25, B.z + 3.6, "lowwall");
    wp(B.cx + 2.6, B.z + 2); wp(B.cx, B.z + 11);
    z = B.z + 12;
  });
  // Wall, pipe, zip (user 2026-12-09: "wall run into a pipe, into something else"): the wall-run drops you on the pipe, the pipe
  // runs you onto a roof with a zipline mast at its far edge.
  mixed("wallzip", () => { wallpipe(); zip(); });
  // The generated ones: SEGMENTS.mix1 .. mix60 (mixRecipe).
  const MOVE = { pipebend, pipepair, wallpipe, fanpipe, zip, vent, shaft, sky };
  const runMix = R => {
    const { A, B } = span(() => R.moves.forEach(m => MOVE[m]())), s = rng() < 0.5 ? -1 : 1;
    for (const f of R.fights) {
      const E = { cx, y, z };                                                              // where the run's got to (a tacked-on fight moves it)
      if (f === "escorts") { const wake = { x: A.cx, y: A.y, z: A.z + 4 }; for (const [k, sd, dy] of [[0.35, s, 1.6], [0.7, -s, 0.6]]) foes.push({ kind: "escort", x: A.cx + (B.cx - A.cx) * k + sd * 7.5, y: A.y + (B.y - A.y) * k + dy, z: A.z + (B.z - A.z) * k, wake: { ...wake } }); }
      else if (f === "marksman") foes.push({ kind: "marksman", x: A.cx + s * 24, y: Math.max(A.y, B.y) + 4, z: (A.z + B.z) / 2 + 4 });
      else if (f === "sentry") postSentry(E.cx + s * 2.2, E.y, E.z - 2.5, s);
      else if (f === "shields") {
        for (const sx of [-1, 1]) foes.push({ kind: "shield", x: E.cx + sx * 3.2, y: E.y + 3.6, z: E.z - 1.5 + (sx > 0 ? 2.5 : 0), n: { x: 0, z: -1 } });
        plat(E.cx, E.y, E.z, 12, 7);
        box(E.cx - 1.6, E.y, E.z + 3, E.cx + 1.6, E.y + 1.25, E.z + 3.6, "lowwall");
        wp(E.cx + 2.6, E.z + 2); wp(E.cx, E.z + 11);
        z = E.z + 12;
      } else if (f === "hornets") {                                                          // a deck with a hornet's nest on its edge
        const wid = 7, d = plat(E.cx, E.y, E.z, 14, wid), x0 = s > 0 ? d.max[0] : d.min[0] - 0.4, zc = E.z + 8;
        box(x0, E.y - 1.2, zc - 1.5, x0 + 0.4, E.y + 1.05, zc + 1.5, "parapet");
        nests.push({ x: s > 0 ? x0 + 1.3 : x0 - 0.9, y: E.y + 0.35, z: zc, out: { x: s, z: 0 }, kind: "hornet" });
        wp(E.cx, E.z + 13);
        z = E.z + 14;
      } else if (f === "rushers") rushers();
      else if (f === "lasers") lasers();
    }
  };
  for (let n = 1; n <= MIX_MAX; n++) mixed("mix" + n, () => runMix(mixRecipe(n)));
  const kinds = Object.keys(SEGMENTS);

  // ---- Variety (user 2026-12-09: "slightly more variation in the existing props ... the I-beams, maybe there's only one of them,
  // maybe there's two of them, maybe there's three of them, maybe they're not all alternating"; "verticality ... going downhill";
  // "with the new tools like zip lines and fans ... throw a bunch of stuff in and let the player figure it out"). Generated courses
  // only: a campaign's script keeps its pieces exactly as they were (opts.vary overrides). Each leg has a grade - downhill, flat,
  // uphill - that the pieces lean into; the plain pieces come in different counts, orders and heights; some get a second way across
  // (a grind rail, a zipline, a roof fan) whose waypoints are the "low" route, so course.js's second bot run takes it.
  let grade = 0;
  const lean = (flat, down, up) => range(...(grade < 0 ? down : grade > 0 ? up : flat));
  const routeFrom = (w0, r) => { for (let i = w0; i < waypoints.length; i++) if (!waypoints[i].route) waypoints[i].route = r; };
  const VAR = {
    // One gap, or two with a short pad between; heights follow the grade.
    gap() {
      const hops = rng() < 0.3 ? 2 : 1, wid = range(3.5, 5.5);
      for (let h = 0; h < hops; h++) {
        const last = h === hops - 1, g = range(3, 4.6), dy = lean([-0.8, 0.6], [-2.4, -0.7], [0.2, 0.6]), dx = range(-1.8, 1.8);
        const len = last ? range(6, 9) : Math.max(range(3, 4), 6.6 - g);   // gap + pad past a sprint jump, or you sail over it
        wp(cx, z - 0.25, "jump");
        mark({ x: cx, y, z: z - 0.35 }, UP, FWD, 0.5, Math.min(wid, 4), 1, 1, "line");
        cx += dx; y += dy;
        plat(cx, y, z + g, len, last ? wid : range(3, 4));
        wp(cx, z + g + Math.min(2, len / 2));
        z += g + len;
      }
    },
    // One to three duck bars in a row (slide, stand, slide), sometimes a vault wall after them.
    bar() {
      const wid = range(5, 7), n = [1, 2, 2, 3][Math.floor(rng() * 4)], sp = range(5.4, 6.4), vault = rng() < 0.35;
      const zw = z + 6 + (n - 1) * sp + 5.5, L = (vault ? zw - z : 6 + (n - 1) * sp) + 7;
      plat(cx, y, z, L, wid);
      wp(cx, z + 1.2);                                                                 // line up first: a slide doesn't steer
      for (let i = 0; i < n; i++) {
        const zb = z + 6 + i * sp;
        duckBar(cx - wid / 2, cx + wid / 2, y + 1.2, zb, 0.7);
        mark({ x: cx, y: y + 2.15, z: zb }, [0, 0, -1], [0, -1, 0], 1.3, wid * 0.85, 1, 5);
        mark({ x: cx, y: y + 1.32, z: zb }, [0, 0, -1], [1, 0, 0], wid, 0.24, 1, 1, "stripe");
        if (!i) mark({ x: cx, y, z: zb - 2.4 }, UP, FWD, 2.2, 1.8, 3, 1);
        wp(cx, zb - 2.8, "slide");
        wp(cx, zb + 1.9, "stand");
      }
      if (vault) {
        const wh = range(0.8, 1.0);
        box(cx - wid / 2, y, zw, cx + wid / 2, y + wh, zw + 0.4, "wall");
        mark({ x: cx, y: y + wh / 2, z: zw }, [0, 0, -1], UP, wh * 0.8, wid * 0.8, 1, 4);
        wp(cx, zw - 1.4, "jump");
      }
      wp(cx, z + L - 2);
      z += L;
    },
    // One or two vault walls.
    wall() {
      const wid = range(5, 7), n = rng() < 0.4 ? 2 : 1, L = 12 + (n - 1) * 6;
      plat(cx, y, z, L, wid);
      for (let i = 0; i < n; i++) {
        const zw = z + 6 + i * 6, wh = range(0.8, 1.05);
        box(cx - wid / 2, y, zw, cx + wid / 2, y + wh, zw + 0.4, "wall");
        mark({ x: cx, y: y + wh / 2, z: zw }, [0, 0, -1], UP, wh * 0.8, wid * 0.8, 1, 4);
        wp(cx, zw - 1.4, "jump");
        wp(cx, zw + 2.4);
      }
      wp(cx, z + L - 3);
      z += L;
    },
    // Two to five stepping stones: straight, or a slalom; stepping down a downhill leg, up an uphill one.
    stones() {
      const wid = range(5, 7), n = 2 + Math.floor(rng() * 4), zig = rng() < 0.4;
      plat(cx, y, z, 6, wid);
      const hung = rng() < 0.35 && rig(z + 4, z + 70, y + range(10, 12));
      let s = rng() < 0.5 ? -1 : 1;
      z += 6;
      for (let i = 0; i < n; i++) {
        const last = i === n - 1, g = zig ? range(2.5, 2.9) : range(2.6, 3.4), w = last ? range(4, 5) : range(2.4, 3.2);   // a slalom turns you on each pad: shorter hops
        const dx = zig ? s * range(0.9, 1.35) : range(-1.2, 1.2), dy = last ? lean([-0.3, 0.3], [-0.9, -0.3], [0.1, 0.4]) : lean([-0.35, 0.35], [-1.0, -0.35], [0.15, 0.45]);
        const len = last ? range(5, 6.5) : Math.max(range(2.6, 3.4), 9.5 * (7.6 + Math.sqrt(57.76 + 44 * Math.max(0, -dy))) / 22 + 0.6 - g);   // past a sprint hop's carry (longer when it drops)
        s = -s;
        wp(cx, z - 0.25, "jump");
        mark({ x: cx, y, z: z - 0.35 }, UP, FWD, 0.5, Math.min(w, 3), 1, 1, "line");
        cx += dx; y += dy;
        if (hung && !last) container(hung, cx, y, z + g, len); else plat(cx, y, z + g, len, w);
        if (hung && last) { hung.z1 = z; hung.top = Math.max(hung.top, y + 10); }
        wp(cx, z + g + Math.min(1.2, len / 2));
        z += g + len;
      }
    },
    // Run off a roof: one drop, or (downhill) two roofs stepping down.
    drop() {
      const wid = range(5, 7), n = grade < 0 && rng() < 0.55 ? 2 : 1;
      plat(cx, y, z, 7, wid);
      mark({ x: cx, y, z: z + 5 }, UP, FWD, 2.2, 1.8, 3, 1);
      let zz = z + 7;
      for (let i = 0; i < n; i++) {
        const last = i === n - 1, g = range(1.2, 2.2), d = n > 1 ? range(2.2, 3.4) : range(3, 4.5), len = last ? 9 : range(6, 7.5), dx = n > 1 ? range(-1.4, 1.4) : 0;
        mark({ x: cx, y, z: zz - 0.35 }, UP, FWD, 0.5, 4, 1, 1, "line");
        wp(cx, zz - 0.3, "jump");
        y -= d; cx += dx;
        plat(cx, y, zz + g, len, wid);
        wp(cx, zz + g + Math.min(4, len - 3));
        zz += g + len;
      }
      z = zz;
    },
    // One to three mantles up (three = the old tower); sometimes a roof fan off to one side throws you straight to the top.
    steps() {
      const wid = range(5, 7), n = [1, 2, 2, 3][Math.floor(rng() * 4)], fan = n === 2 && rng() < 0.45, fs = rng() < 0.5 ? -1 : 1;
      const W = fan ? wid + 3.2 : wid, ox = fan ? -fs * 1.6 : 0;        // with a fan: the approach is wider on the fan's side
      plat(cx - ox, y, z, 7, W);
      const w0 = waypoints.length;
      let top = y, zz = z + 7;
      wp(cx, z + 5.9, "jump");
      for (let i = 0; i < n; i++) {
        const h = range(1.25, 1.5), len = i < n - 1 ? (fan ? 4 : range(4, 5.5)) : 8;
        box(cx - wid / 2, y - 1.2, zz, cx + wid / 2, top + h, zz + len, "plat", { plat: true });
        mark({ x: cx, y: top + h / 2, z: zz }, [0, 0, -1], UP, h * 0.8, wid * 0.8, 1, 4);
        top += h;
        if (i < n - 1) { wp(cx, zz + 1.4); wp(cx, zz + len - 1.1, "jump"); } else wp(cx, zz + 3);
        zz += len;
      }
      if (fan) {
        // The fan sits on the approach beside the steps' first face: run over it and it throws you up over the lot.
        routeFrom(w0, "high");
        const fx = cx + fs * (wid / 2 + 1.4);
        pads.push({ x: fx, y, z: z + 4.6, r: 1.2, v: CFG.PAD_V });
        mark({ x: fx, y, z: z + 1.8 }, UP, FWD, 2, 1.4, 2, 1);
        wp(fx, z + 2, null, { route: "low" }); wp(fx, z + 4.6, null, { route: "low" }); wp(cx + fs * (wid / 2 - 0.8), zz - 4, null, { route: "low" });
      }
      y = top;
      wp(cx, zz - 1.5);
      z = zz;
    },
    // Hung I-beams: one to four, any order of sides (never on the centre line), up or down with the grade, sometimes one long one
    // with a beam hung across it to slide under. Downhill, sometimes a zipline off to one side down to the lower roof.
    girders() {
      const wid = range(5, 6), N = [1, 2, 2, 3, 3, 3, 4, 4][Math.floor(rng() * 8)], longAt = N >= 2 && rng() < 0.3 ? Math.floor(rng() * N) : -1;
      const Y = y, Z = z;
      const beams = [];
      let zz = z + 8, top = y, s = rng() < 0.5 ? -1 : 1, off = 0;
      for (let i = 0; i < N; i++) {
        if (i && rng() < 0.7) s = -s;                                                  // mostly alternating, not always
        let o = s * range(0.9, 1.9);
        if (i && Math.abs(o - off) < 0.7) o = s * Math.min(2.2, Math.abs(off) + 0.8);  // the same side twice: step out further
        const long = i === longAt, g = range(2.1, 2.9), nt = top + (long ? lean([-0.3, 0], [-0.6, -0.2], [-0.2, 0]) : lean([-0.35, 0.35], [-0.8, -0.25], [0.15, 0.45]));   // the long one (a slide on a 0.9 m beam) never needs a mantle onto it
        const fly = 9.5 * (7.6 + Math.sqrt(57.76 + 44 * Math.max(0, top - nt))) / 22;   // a sprint hop's carry, more when it drops
        const cz = long ? Math.max(3.4, fly + 0.3 - g + 1.9) : 0;   // the cross beam: past where a hop onto the long beam comes down
        const len = long ? Math.max(range(7, 8.5), cz + 3.4) : Math.max(range(3.2, 4.8), fly + 0.8 - g);
        beams.push({ x: cx + o, top: nt, z0: zz + g, z1: zz + g + len, long, cz });
        off = o; top = nt; zz += g + len;
      }
      const zipAlt = grade < 0 && rng() < 0.5;
      const gE = range(2.4, 3), yE = zipAlt ? Math.min(top, Y) - range(2.6, 3.4) : top + lean([-0.4, 0.2], [-1.2, -0.4], [0, 0.4]);
      // A zipline down the side with fewer beams on it, clear of every beam and its slide-under cross beam.
      let zx = null;
      if (zipAlt) {
        const zs = beams.filter(b => b.x > cx).length <= beams.filter(b => b.x < cx).length ? 1 : -1;
        const reach = Math.max(1.6, ...beams.map(b => (b.x - cx) * zs + (b.long ? 2.4 : 0.6)));
        zx = cx + zs * (reach + 1.3);
        const fall = (Y + 3.15) - (yE + 2.5), run = zz + gE + 4 - (Z + 7.35);
        if (fall / run < 0.12) zx = null;
      }
      const sideW = zx === null ? 0 : Math.abs(zx - cx) + 2.2;
      plat(cx, y, z, 8, Math.max(wid, 2 * sideW));
      const w0 = waypoints.length;
      wp(cx, z + 2);
      const r = rig(z + 6, 0, 0);
      let px = cx, pz = z + 8, ptop = y;
      for (const b of beams) {
        box(b.x - 0.45, b.top - 0.5, b.z0, b.x + 0.45, b.top, b.z1, "beam", { plat: true });
        box(b.x - 0.08, b.top - 1.1, b.z0, b.x + 0.08, b.top - 0.5, b.z1, "beam");
        box(b.x - 0.45, b.top - 1.25, b.z0, b.x + 0.45, b.top - 1.1, b.z1, "beam");
        for (const zc of [b.z0 + 0.3, b.z1 - 0.3]) for (const dx of [-0.42, 0.42]) r.cables.push({ x: b.x + dx, y0: b.top, y1: 0, z: zc });
        mark({ x: px, y: ptop, z: pz - 0.3 }, UP, FWD, 0.4, 0.9, 1, 1, "line");
        wp(px, pz - 1.2);
        wp(px, pz - 0.35, "jump");
        wp(b.x, b.z0 + 1.1);
        if (b.long) {
          const zc = b.z0 + b.cz;
          beamAcross(r, b.x - 2.2, b.x + 2.2, b.top + 1.2, zc);
          wp(b.x, zc - 1.5, "slide");
          wp(b.x, zc + 1.6, "stand");
        }
        px = b.x; pz = b.z1; ptop = b.top;
      }
      wp(px, pz - 1.4);
      wp(px, pz - 0.35, "jump");
      y = yE;
      const zR = pz + gE;
      plat(cx, y, zR, 9, Math.max(wid, 2 * sideW));
      const tops = [Y, ...beams.map(b => b.top)];
      r.top = Math.max(...tops) + range(10, 12); r.z1 = pz + 2;
      r.x0 = cx - 14; r.x1 = cx + 14;
      for (const c of r.cables) if (!c.y1) c.y1 = r.top;
      const lo = Math.min(y - 3.4, Math.min(...beams.map(b => b.top - 1.25)) - 2.1);   // the ladder out is always a real climb
      const px0 = Math.min(cx - wid / 2, ...beams.map(b => b.x - (b.long ? 2.4 : 0.6)), zx === null ? Infinity : zx - 0.6);
      const px1 = Math.max(cx + wid / 2, ...beams.map(b => b.x + (b.long ? 2.4 : 0.6)), zx === null ? -Infinity : zx + 0.6);
      bail(px0, px1, Z + 8, zR, lo, { x: cx, w: Math.max(wid, 2 * sideW), z: zR, top: y });
      if (zx !== null) {
        routeFrom(w0 + 1, "high");
        for (const sx of [-1.4, 1.4]) box(zx + sx - 0.15, Y, Z + 7.2, zx + sx + 0.15, Y + 3.7, Z + 7.5, "post");
        for (const sx of [-1.4, 1.4]) box(zx + sx - 0.15, y, zR + 4, zx + sx + 0.15, y + 3.1, zR + 4.3, "post");
        line({ x: zx, y: Y + 3.15, z: Z + 7.35 }, { x: zx, y: y + 2.5, z: zR + 4 }, "zip");
        mark({ x: zx, y: Y, z: Z + 6.3 }, UP, FWD, 0.5, 2.4, 1, 1, "line");
        wp(zx, Z + 3.5, null, { route: "low" }); wp(zx, Z + 6.3, "jump", { route: "low" }); wp(zx, zR + 4.6, null, { route: "low" });
      }
      wp(cx, zR + 2.5, null, zx === null ? {} : { route: "high" });   // (the zipline's riders come in beside its end posts)
      wp(cx, zR + 7);
      z = zR + 9;
    },
  };
  // A wall-run with a grind rail down the far side of the gap: run the wall, or jump on the rail.
  VAR.wallrun = function () {
    const w0 = waypoints.length, z0 = z, y0 = y, b0 = boxes.length;
    SEGMENTS.wallrun();
    if (rng() > 0.35 || boxes.slice(b0).some(b => b.kind === "container")) return;   // not on the crane variant
    const deck = boxes[b0], wall = boxes[b0 + 1], side = wall.min[0] > deck.min[0] + 1 ? 1 : -1;
    const land = boxes.slice(b0).find(b => b.kind === "plat" && b.min[2] > z0 + 12);
    const rx = (deck.min[0] + deck.max[0]) / 2 - side * 1.6, yL = land.max[1];
    const keep = waypoints.splice(waypoints.length - 1, 1);                              // the shared last point goes after the rail's
    routeFrom(w0, "high");
    line({ x: rx, y: y0 + 0.7, z: z0 + 6.6 }, { x: rx, y: yL + 0.7, z: land.min[2] + 1.6 }, "rail");
    mark({ x: rx, y: y0, z: z0 + 3.4 }, UP, FWD, 1.8, 1.2, 3, 1);
    wp(rx, z0 + 3, null, { route: "low" }); wp(rx, z0 + 5.4, "jump", { route: "low" }); wp(rx, z0 + 9, null, { route: "low" });
    wp(rx, land.min[2] + 3, null, { route: "low" });
    waypoints.push(...keep);
  };
  // Pieces that lean into a leg's grade when picked: a downhill leg drops, an uphill one climbs.
  const gradePick = last => grade < 0 && last !== "drop" && rng() < 0.3 ? "drop" : grade > 0 && last !== "steps" && rng() < 0.3 ? "steps" : null;

  // Kick walls (user 2026-12-04: "a lot more random walls that we can wall run boost ... the three steps up
  // can have a wall somewhere"): optional tower faces along the outer edge of the plain sections. Never
  // needed - the route ignores them - but a wall-run beside a section keeps your speed past it, and a kick
  // off one is a second jump (steps: kick up onto the top step). Not beside bars (you'd run into the bar)
  // or the sections that already have walls and pits.
  const KICKABLE = ["gap", "climb", "steps", "stones", "drop", "fork", "field"];
  const krng = mulberry(seed ^ 0x6b1c4a11), kr = (a, b) => a + krng() * (b - a);   // own stream: the rest of the course is as before
  const kickwall = (kind, b0, zA, zB) => {
    if (!KICKABLE.includes(kind) || krng() > CFG.KICKWALL_P) return;
    const own = boxes.slice(b0).filter(b => b.kind === "plat");
    if (!own.length) return;
    const side = krng() < 0.5 ? -1 : 1;
    const edge = side > 0 ? Math.max(...own.map(b => b.max[0])) : Math.min(...own.map(b => b.min[0]));
    const z0 = zA + kr(1.5, 4), z1 = zB - kr(1.5, 3);   // clear of what comes next (a bay's range floor starts 1 m early)
    if (z1 - z0 < 6) return;
    const tops = own.map(b => b.max[1]), lo = Math.min(...tops), hi = Math.max(...tops);
    const x0 = side > 0 ? edge : edge - 0.8, x1 = side > 0 ? edge + 0.8 : edge;
    if (boxes.slice(legB).some(b => x0 < b.max[0] + 0.3 && x1 > b.min[0] - 0.3 && z0 < b.max[2] && z1 > b.min[2] && !own.includes(b))) return;
    box(x0, lo - 5, z0, x1, hi + kr(3.5, 5), z1, "runwall", { out: side, kick: true });
    // Chevrons along it at the height you'd catch it (from the first deck), smaller than a must-run wall's.
    const yr = boxes[b0].max[1] + 0.45, mz0 = Math.max(z0, boxes[b0].min[2]), mz1 = Math.min(z1, boxes[b0].max[2] + 4);
    if (mz1 - mz0 > 2) mark({ x: edge - side * 0.02, y: yr, z: (mz0 + mz1) / 2 }, [-side, 0, 0], FWD, mz1 - mz0, 0.6, Math.round((mz1 - mz0) / 1.6), 1);
  };

  // Drone nests (user 2026-12-06: "tie nuisance drone spawn to different parts of the level geometry instead of ... time ... id
  // rather they like hide behind the low ridge every so often and pop up to surprise me"): on NEST_P of plain pieces, a low parapet
  // along one edge of a wide deck, a drone crouched behind it, off the route. Own stream: the rest of the course is as before.
  const nrng = mulberry(seed ^ 0x2545f491);
  const nest = (kind, b0, w0) => {
    if (!KICKABLE.includes(kind) || nrng() > CFG.NEST_P) return;
    const decks = boxes.slice(b0).filter(b => b.kind === "plat" && b.max[0] - b.min[0] >= 3.5 && b.max[2] - b.min[2] >= 4);
    if (!decks.length) return;
    // Try its decks (from a seeded one) and both edges (from a seeded side) until one's clear: a kick wall often has one edge.
    const wps = waypoints.slice(w0), first = Math.floor(nrng() * decks.length), side0 = nrng() < 0.5 ? -1 : 1;
    for (let k = 0; k < decks.length * 2; k++) {
      const d = decks[(first + (k >> 1)) % decks.length], side = k % 2 ? -side0 : side0, yT = d.max[1];
      // The parapet stands just OUTSIDE the deck's edge (the deck is never narrowed): a low wall from the deck's underside up.
      const x0 = side > 0 ? d.max[0] : d.min[0] - 0.4, x1 = x0 + 0.4, zc = (d.min[2] + d.max[2]) / 2, z0 = zc - 1.5, z1 = zc + 1.5;
      if (wps.some(w => w.x > x0 - 0.8 && w.x < x1 + 0.8 && w.z > z0 - 2 && w.z < z1 + 2)) continue;     // never on the running line
      const ox0 = side > 0 ? x0 : x0 - 1.6, ox1 = side > 0 ? x1 + 1.6 : x1;                              // it and the air behind it
      if (boxes.slice(b0).some(b => b !== d && b.max[1] > yT - 1.2 && b.min[1] < yT + 1.1 && ox0 < b.max[0] + 0.3 && ox1 > b.min[0] - 0.3 && z0 < b.max[2] + 0.5 && z1 > b.min[2] - 0.5)) continue;
      box(x0, yT - 1.2, z0, x1, yT + 1.05, z1, "parapet");
      nests.push({ x: side > 0 ? x1 + 0.9 : x0 - 0.9, y: yT + 0.35, z: zc, out: { x: side, z: 0 } });   // behind it, just over the edge
      return;
    }
  };
  const trng = mulberry(seed ^ 0x7e2a9d03);           // turns: own stream, so each leg's layout is the same either way
  let legB = 0;
  const s0 = opts.firstSide || (trng() < 0.5 ? 1 : -1);   // which side bay 1's range is on (then they alternate): so the first turn goes either way
  const legs = [];
  const snap = () => ({ b: boxes.length, w: waypoints.length, m: marks.length, r: rigs.length, l: ladders.length, p: positions.length, g: gates.length, t: bridges.length, s: sentries.length, x: mechs.length, h: halls.length, c: choices.length, k: checkpoints.length, sh: shells.length, n: nests.length, br: barriers.length, ln: lines.length, pd: pads.length, gl: glass.length, fo: foes.length });
  let start = { b: 0, w: 0, m: 0, r: 0, l: 0, p: 0, g: 0, t: 0, s: 0, x: 0, h: 0, c: 0, k: 0, sh: 0, n: 0, br: 0, ln: 0, pd: 0, gl: 0, fo: 0 }, q = 0, O = { x: 0, z: 0 };
  const tfrng = mulberry(seed ^ 0x2f6b4a1d);   // true/false bridges: their own stream too
  // Gates on a generated course: their own stream (like kick walls and turns), so the rest is as it was.
  const grng = mulberry(seed ^ 0x3c6ef372);   // leg 0 takes the start pad too
  // Halls and the mech (user 2026-12-05): their own streams too. A hall on HALL_P of legs (after the first piece),
  // one mech arena on MECH_P of courses, on a seeded leg, just before its bay.
  const hrng = mulberry(seed ^ 0x1f83d9ab), mrng = mulberry(seed ^ 0x5be0cd19);
  const gen = !opts.segs && opts.gates !== false;
  const mechLeg = gen && opts.mech !== false && (opts.mech || mrng() < CFG.MECH_P) ? Math.floor(mrng() * bays) : -1;
  // A generated campaign level can name extra pieces per leg (opts.extra[p], SEGMENTS keys; user 2026-12-10: the new pieces in the
  // levels still to come) - each goes in after the 1st-3rd generated piece, placed by its own stream; opts.mechVariant names the
  // mech's warehouse (spider / bulwark / server / foundry / gantries). Without them a course is exactly as before.
  const xrng = mulberry(seed ^ 0x6d2b79f5);
  for (let p = 0; p < bays; p++) {
    if (p > 0) { start = snap(); cx = 0; z = 0; }      // a new leg: local origin at the entry edge, heading +z
    legB = start.b;
    // Five obstacles before each bay, never the same one twice running - or, for a set-piece level (the
    // advent calendar, advent.js), the pieces its script names (opts.segs[p], a list of SEGMENTS keys).
    let last = null;
    const script = opts.segs && opts.segs[p];
    // Gates (user 2026-12-04: "add more gates on the run"): one after the 1st or 2nd piece, sometimes a second after the 4th.
    const gateAt = script || opts.gates === false ? [] : [1 + Math.floor(grng() * 2), ...(grng() < CFG.GATE_P ? [4] : [])];
    const tfAt = script || opts.gates === false ? -1 : tfrng() < CFG.TF_P ? 2 + Math.floor(tfrng() * 2) : -1;
    const hallAt = gen && opts.halls !== false && (opts.halls || hrng() < CFG.HALL_P) ? 0 : -1;
    const extra = !script && opts.extra ? opts.extra[p] || null : null, extraAt = extra ? extra.map(() => 1 + Math.floor(xrng() * 3)) : [];
    if (V) { const g = rng(); grade = p === 0 ? (g < 0.6 ? 0 : -1) : g < 0.38 ? -1 : g < 0.72 ? 0 : 1; }   // leg 0 never climbs straight off the start
    for (let k = 0; k < (script ? script.length : 5); k++) {
      const pick = kinds.filter(x => x !== last);
      last = script ? script[k] : (V && gradePick(last)) || pick[Math.floor(rng() * pick.length)];
      if (!SEGMENTS[last]) throw new Error("generateCourse: no segment " + last);
      seg = last;
      const b0 = boxes.length, zA = z, w0 = waypoints.length;
      cp();
      if (V && VAR[last]) VAR[last]();
      else SEGMENTS[last](["gate", "tfgap", "hall", "arena"].includes(last) ? mulberry(seed * 31 + p * 7 + k) : undefined);
      kickwall(last, b0, zA, z);
      nest(last, b0, w0);
      if (gateAt.includes(k)) { seg = "gate"; cp(); SEGMENTS.gate(grng); }
      if (k === tfAt) { seg = "tfgap"; cp(); SEGMENTS.tfgap(tfrng); }
      if (k === hallAt) { seg = "hall"; SEGMENTS.hall(hrng); }   // the hall puts its own (in its corridor, not on its centre line)
      if (extra) extra.forEach((x, j) => {
        if (extraAt[j] !== k) return;
        if (!SEGMENTS[x]) throw new Error("generateCourse: no extra segment " + x);
        seg = x; cp(); SEGMENTS[x](mulberry(seed * 37 + p * 11 + j));
      });
    }
    if (p === mechLeg) { seg = "arena"; cp(); SEGMENTS.arena(mrng, opts.mechVariant); }

    const s = p % 2 ? -s0 : s0;                 // which side the range is on (local +x or -x)
    const len = 16, wid = 14, z0 = z;
    plat(cx, y, z0, len, wid);
    const bx = cx + s * 4, bz = z0 + 8;
    const shootBox = { x: bx, y, z: bz, half: 1.5 };
    // The bay's gun, a bonus (user 2026-12-07: "just somewhere in the scene we can grab on the way in instead of on a pedestal"):
    // on a low crate just inside the bay, off the running line, on the side away from the steel.
    const table = { x: cx - s * 2.4, y: y + 0.45, z: z0 + 2.6 };
    box(table.x - 0.55, y, table.z - 0.4, table.x + 0.55, y + 0.45, table.z + 0.4, "crate");
    // Out of the bay: straight on, or a turn away from the range (never one that would head back down the course). Decided
    // here (same stream, same order as before) so the security installation can go up before the range is laid.
    const want = opts.turns ? !!opts.turns[p] : p < bays - 1 && trng() < CFG.TURN_P;
    const turn = want && p < bays - 1 && qcs(q - s)[0] >= 0;
    // The security installation (user 2026-12-07: "add more stuff to make it look like an actual security installment? think
    // dishonored wall of light guard posts"): a generator at each end of the field, a guard booth in a corner - solid, in the
    // bay's corners off the running line, and down BEFORE the range is laid so no target ends up behind them.
    if (p < bays - 1) {
      const gen = (x, zc) => box(x - 0.6, y, zc - 0.6, x + 0.6, y + 1.35, zc + 0.6, "generator");
      if (turn) { gen(cx - s * (wid / 2 - 1.0), z0 + 1.4); gen(cx - s * (wid / 2 - 1.0), z0 + len - 1.4); }
      else { gen(cx - (wid / 2 - 1.0), z0 + len - 1.2); gen(cx + (wid / 2 - 1.0), z0 + len - 1.2); }
      const bxx = turn ? cx + s * (wid / 2 - 1.3) : cx - s * (wid / 2 - 1.3), bzz = turn ? z0 + len - 1.5 : z0 + len - 3.5;
      box(bxx - 1.1, y, bzz - 1.1, bxx + 1.1, y + 2.6, bzz + 1.1, "booth", { face: turn ? { x: -s, z: 0 } : { x: s, z: 0 } });
    }
    // The range (bay.js): plates at near / mid / far, and cover - a barricade to lean round, a port to
    // crouch for - checked for sight lines from the box. Then the range floor out to the far steel, and
    // a berm behind it.
    const lay = layBay(rng, p, { y, s, box: shootBox, boxes: boxes.slice(legB), close: !!opts.close });
    for (const c of lay.covers) boxes.push(c);
    const edge = cx + s * wid / 2;
    const far = bx + s * (lay.far + 3);
    const zEnd = p < bays - 1 && !turn ? z0 + len - 0.36 : z0 + len + 1;   // a bay with a field straight ahead: the range stops at it
    box(Math.min(edge, far), y - 1.2, z0 - 1, Math.max(edge, far), y, zEnd, "range");
    box(Math.min(far, far + s * 2), y, z0 - 2, Math.max(far, far + s * 2), y + 6.5, zEnd + 1, "berm");
    const plates = lay.plates;
    const sign = { x: far - s * 0.2, y: y + 4.4, z: bz, w: 12, h: 2.1, nx: -s };
    positions.push({ index: p, side: s, layout: lay.kind, box: shootBox, table, plates, sign, platform: { z0, z1: z0 + len, cx, y },
      tree: { x: cx - s * 6.1, z: turn && p < bays - 1 ? z0 + 4.4 : z0 + 1.3 } });   // (clear of a turned bay's generator)
    wp(cx, z0 + 4);
    wp(bx, bz, "box", { bay: p });
    // The containment field across the way out (user 2026-12-07: "break the security system ... that power some sort of
    // containment field that we need to destroy to move on"): solid till the bay's cleared. Built open (the bot, the tests); main.js
    // shuts it for a run, opens it on "bay". Not after the last bay.
    if (p < bays - 1) {
      // No way round it (user 2026-12-07: "make it so ambitious speed runners cant just get around the gate"): the solid box runs from
      // 9 m under the deck (the city's roof ledges beside it) to 30 m over it (no climbing it), at least 5 m past both deck edges, and
      // on a straight exit across the whole range out past the berm (no running out along the range floor and jumping round). The
      // pylons stand at the deck's edges (a, b); past them the wall's drawn fainter out to the box's ends (wa, wb).
      // A flat-out jump covers ~11 m (0.69 s in the air at the 15.5 m/s cap), more off a drop; under 8 m down is a fall. So: 16 m.
      const FH = 4.2, DN = 9, UP = 30, OUT = 16, T = 0.35, wall = (x0, z0_, x1, z1) => box(Math.min(x0, x1), y - DN, Math.min(z0_, z1), Math.max(x0, x1), y + UP, Math.max(z0_, z1), "barrier", { bay: p });
      let parts, a, b2, wings;
      if (turn) {
        // A U round the way out: the wall of light along the bay's side, and a cap at each end of the bay running OUT m away from
        // the course (so nothing on the way in is cut, and there's no going round either end).
        const xp = cx - s * wid / 2, xo = xp - s * OUT;
        parts = [wall(xp, z0, xp - s * T, z0 + len), wall(xp, z0 - T, xo, z0), wall(xp, z0 + len, xo, z0 + len + T)];
        a = { x: xp, z: z0 + 0.5 }; b2 = { x: xp, z: z0 + len - 0.5 };
        wings = [[{ x: xp, z: z0 - T / 2 }, { x: xo, z: z0 - T / 2 }], [{ x: xp, z: z0 + len + T / 2 }, { x: xo, z: z0 + len + T / 2 }]];
      } else {
        // Straight on: one wall across, OUT m past both deck edges, and on the range side out past the berm.
        const rangeOut = Math.abs(far - cx) + 4, xL = cx - (s < 0 ? Math.max(rangeOut, wid / 2 + OUT) : wid / 2 + OUT), xR = cx + (s > 0 ? Math.max(rangeOut, wid / 2 + OUT) : wid / 2 + OUT);
        parts = [wall(xL, z0 + len - T, xR, z0 + len)];
        a = { x: cx - wid / 2 + 0.3, z: z0 + len - 0.17 }; b2 = { x: cx + wid / 2 - 0.3, z: z0 + len - 0.17 };
        wings = [[{ x: xL, z: z0 + len - 0.17 }, { x: a.x, z: a.z }], [{ x: b2.x, z: b2.z }, { x: xR, z: z0 + len - 0.17 }]];
      }
      barriers.push({ bay: p, boxes: parts, a, b: b2, wings, y, h: FH });
    }
    const leg = { start, q, O, X: { q, ox: O.x, oz: O.z }, end: null, len: z0 + len, turn };
    if (turn) {
      wp(cx - s * (wid / 2 - 1.2), bz, null, { dl: { x: -s, z: 0 } });
      const e = xfPt(cx - s * wid / 2, bz, leg.X);
      q -= s; O = { x: e.x, z: e.z };
    } else {
      wp(cx, z0 + len - 1);
      const e = xfPt(cx, z0 + len, leg.X);
      O = { x: e.x, z: e.z };
    }
    leg.end = snap();
    legs.push(leg);
    z += len;
  }
  const course = placeLegs({ seed, boxes, waypoints, positions, marks, fields, rigs, ladders, gates, bridges, sentries, mechs, halls, choices, checkpoints, shells, nests, barriers, lines, pads, glass, foes, spawn, legs, under: opts.under });
  course.guns = opts.guns || null;   // a script's own bay guns (the Dev tour)
  return course;
}

// Dress each leg as city in its own frame (one street level for the whole course), then turn and move it into
// place, then drop any dressing that one leg put on top of another.
const SNAP = { boxes: "b", waypoints: "w", marks: "m", rigs: "r", ladders: "l", positions: "p", gates: "g", bridges: "t", sentries: "s", mechs: "x", halls: "h", choices: "c", checkpoints: "k", shells: "sh", nests: "n", barriers: "br", lines: "ln", pads: "pd", glass: "gl", foes: "fo" };
function placeLegs(C) {
  const ground = C.boxes.filter(b => b.kind === "plat" || b.kind === "range");
  const street = Math.min(...ground.map(b => b.max[1])) - 40;
  const out = { boxes: [], waypoints: [], positions: [], marks: [], rigs: [], ladders: [], gates: [], bridges: [], deco: [], sentries: [], mechs: [], halls: [], choices: [], checkpoints: [], nests: [], barriers: [], lines: [], pads: [], glass: [], foes: [] };
  const owner = new Map(), wpLeg = new Map();         // dressing / waypoint -> leg index (for the clean-up)
  C.legs.forEach((L, li) => {
    const sl = k => C[k].slice(L.start[SNAP[k]], L.end[SNAP[k]]);
    const sub = { seed: C.seed + li * 7919, boxes: sl("boxes"), waypoints: sl("waypoints"), positions: sl("positions"), rigs: sl("rigs"),
      spawn: li === 0 ? C.spawn : { x: 0, z: -4 }, length: L.len, streetY: street, shells: sl("shells"), under: C.under };
    const own = sub.boxes.length;
    dressCity(sub);
    const X = L.X, heading = xfVec(0, 1, X);
    sub.boxes.forEach((b, bi) => {
      const a = xfAABB(b.min, b.max, X); b.min = a.min; b.max = a.max;
      b.dir = heading;
      if (b.out) { b.outV = xfVec(b.out, 0, X); delete b.out; }
      if (b.vis) {
        const v = xfAABB(b.vis.min, b.vis.max, X); b.vis.min = v.min; b.vis.max = v.max;
        const t = b.vis.tag;
        if (t) b.vis.tag = { text: t.text, y: t.y, c: xfPt(t.face, (t.z0 + t.z1) / 2, X), n: xfVec(t.nx, 0, X), len: t.z1 - t.z0 };
      }
      out.boxes.push(b);
      if (bi >= own) owner.set(b, li);
      b.leg = li;
    });
    for (const d of sub.deco) {
      if (d.type === "street") continue;
      if (d.bill) d.bill = { ...d.bill, c: xfPt(d.bill.face, (d.min[2] + d.max[2]) / 2, X), n: xfVec(d.bill.nx, 0, X), len: d.max[2] - d.min[2] };
      const a = xfAABB(d.min, d.max, X); d.min = a.min; d.max = a.max;
      out.deco.push(d); owner.set(d, li);
    }
    for (const w of sub.waypoints) { const p = xfPt(w.x, w.z, X); w.x = p.x; w.z = p.z; w.d = w.dl ? xfVec(w.dl.x, w.dl.z, X) : heading; delete w.dl; wpLeg.set(w, li); out.waypoints.push(w); }
    for (const m of sl("marks")) {
      const c = xfPt(m.c.x, m.c.z, X), n = xfVec(m.n[0], m.n[2], X), u = xfVec(m.u[0], m.u[2], X);
      m.c = { x: c.x, y: m.c.y, z: c.z }; m.n = [n.x, m.n[1], n.z]; m.u = [u.x, m.u[1], u.z];
      out.marks.push(m);
    }
    for (const l of sl("ladders")) { const p = xfPt(l.x, l.z, X); l.x = p.x; l.z = p.z; l.d = l.dl ? xfVec(l.dl.x, l.dl.z, X) : heading; out.ladders.push(l); }
    for (const l of sl("lines")) { for (const e of [l.a, l.b]) { const q = xfPt(e.x, e.z, X); e.x = q.x; e.z = q.z; } l.leg = li; out.lines.push(l); }
    for (const g of sl("glass")) { g.closed = { min: g.min.slice(), max: g.max.slice() }; out.glass.push(g); }   // (moved with the boxes)
    for (const f of sl("foes")) {
      const mv = o => { const q = xfPt(o.x, o.z, X); o.x = q.x; o.z = q.z; };
      mv(f); if (f.n) f.n = xfVec(f.n.x, f.n.z, X); if (f.d) f.d = xfVec(f.d.x, f.d.z, X); if (f.sign) mv(f.sign); if (f.wake) mv(f.wake);
      for (const p of f.panels || []) { mv(p); p.n = xfVec(p.n.x, p.n.z, X); p.nx = p.n.x; p.nz = p.n.z; }
      f.leg = li; out.foes.push(f);                                       // (f.deck: a box, moved with the rest)
    }
    for (const p of sl("pads")) { const q = xfPt(p.x, p.z, X); p.x = q.x; p.z = q.z; p.leg = li; out.pads.push(p); }
    for (const r of sub.rigs) { r.xf = X; out.rigs.push(r); }   // drawn in their own frame (render.js / xmas.js apply r.xf)
    for (const g of sl("gates")) {   // its boxes moved with the rest; the points and facings here
      const mv = o => { const q = xfPt(o.x, o.z, X); o.x = q.x; o.z = q.z; if (o.n) o.n = xfVec(o.n.x, o.n.z, X); };
      g.panels.forEach(mv); mv(g.sign); mv(g.light.lamp); mv(g.light.c);
      g.light.a = xfVec(g.light.a.x, g.light.a.z, X); g.light.b = xfVec(g.light.b.x, g.light.b.z, X);
      for (const p of g.panels.concat(g.sign)) { p.nx = p.n.x; p.nz = p.n.z; }
      g.closed = { min: g.door.min.slice(), max: g.door.max.slice() };
      g.leg = li;
      out.gates.push(g);
    }
    for (const t of sl("bridges")) {
      const mv = o => { const q = xfPt(o.x, o.z, X); o.x = q.x; o.z = q.z; o.n = xfVec(o.n.x, o.n.z, X); o.nx = o.n.x; o.nz = o.n.z; };
      t.panels.forEach(mv); mv(t.sign);
      t.dir = heading;
      t.closed = { min: t.deck.min.slice(), max: t.deck.max.slice() };
      t.leg = li;
      out.bridges.push(t);
    }
    for (const se of sl("sentries")) { const q = xfPt(se.x, se.z, X); se.x = q.x; se.z = q.z; se.leg = li; out.sentries.push(se); }
    for (const b of sl("barriers")) {   // its boxes moved with the rest; its points here, then open it (main.js shuts it for a run)
      for (const e of [b.a, b.b, ...b.wings.flat()]) { const q = xfPt(e.x, e.z, X); e.x = q.x; e.z = q.z; }
      b.closed = b.boxes.map(x => ({ min: x.min.slice(), max: x.max.slice() })); b.leg = li; out.barriers.push(b); barrierSet(b, true);
    }
    for (const n of sl("nests")) { const q = xfPt(n.x, n.z, X); n.x = q.x; n.z = q.z; n.out = xfVec(n.out.x, n.out.z, X); n.leg = li; out.nests.push(n); }
    for (const k of sl("checkpoints")) { const q = xfPt(k.x, k.z, X); k.x = q.x; k.z = q.z; k.d = xfVec(k.d.x, k.d.z, X); k.leg = li; out.checkpoints.push(k); }
    for (const ch of sl("choices")) {   // pick-the-door: the shutters moved with the boxes; points and facings here, then open them
      const mv = o => { const q = xfPt(o.x, o.z, X); o.x = q.x; o.z = q.z; if (o.n) { o.n = xfVec(o.n.x, o.n.z, X); o.nx = o.n.x; o.nz = o.n.z; } };
      for (const d of ch.doors) { mv(d.c); d.n = xfVec(d.n.x, d.n.z, X); mv(d.label); d.closed = { min: d.box.min.slice(), max: d.box.max.slice() }; }
      mv(ch.sign);
      ch.leg = li; out.choices.push(ch);
      ch.doors.forEach((d, i) => doorShut(ch, i, false));
    }
    for (const h of sl("halls")) { const a = xfAABB(h.min, h.max, X); h.min = a.min; h.max = a.max; h.leg = li; out.halls.push(h); }
    for (const m of sl("mechs")) {   // the door moved with the boxes
      const mv = o => { const q = xfPt(o.x, o.z, X); o.x = q.x; o.z = q.z; };
      mv(m.home); mv(m.wake); m.along = xfVec(m.along.x, m.along.z, X); m.face = xfVec(m.face.x, m.face.z, X);
      for (const k of m.racks || (m.rack ? [m.rack] : [])) { mv(k); k.out = xfVec(k.out.x, k.out.z, X); }
      for (const w of m.walls || []) { mv(w); w.n = xfVec(w.n.x, w.n.z, X); }
      for (const v of m.via || []) mv(v);
      m.closed = { min: m.door.min.slice(), max: m.door.max.slice() };
      if (m.zone) { const a = xfAABB(m.zone.min, m.zone.max, X); m.zone = { min: a.min, max: a.max }; }
      const xr = r => { const a = xfAABB([r.x0, 0, r.z0], [r.x1, 0, r.z1], X); r.x0 = a.min[0]; r.z0 = a.min[2]; r.x1 = a.max[0]; r.z1 = a.max[2]; };
      if (m.mezz) xr(m.mezz);
      if (m.stairs) { xr(m.stairs); const u = xfVec(m.stairs.up.x, m.stairs.up.z, X); m.stairs.up = { x: Math.round(u.x), z: Math.round(u.z) }; }
      if (m.entry) { m.entryClosed = { min: m.entry.min.slice(), max: m.entry.max.slice() }; mechEntry(m, false); }   // built open
      m.leg = li; out.mechs.push(m);
    }
    for (const p of sub.positions) {
      const mv = o => { const q = xfPt(o.x, o.z, X); o.x = q.x; o.z = q.z; };
      mv(p.box); mv(p.table); mv(p.tree);
      for (const pl of p.plates) { mv(pl); const n = xfVec(pl.nx, 0, X); pl.nx = n.x; pl.nz = n.z; }
      mv(p.sign); { const n = xfVec(p.sign.nx, 0, X); p.sign.nx = n.x; p.sign.nz = n.z; }
      p.face = xfVec(p.side, 0, X);
      p.leg = li;
      out.positions.push(p);
    }
  });
  // Clean-up: dressing (skyline, roof slabs, props, posts) one leg put where another leg's course is.
  const course = out.boxes.filter(b => !owner.has(b));
  const legOf = new Map(); C.legs.forEach((L, li) => C.boxes.slice(L.start.b, L.end.b).forEach(b => legOf.set(b, li)));
  const hits = (o, li, m) => course.some(b => legOf.get(b) !== li && o.min[0] < b.max[0] + m && o.max[0] > b.min[0] - m && o.min[2] < b.max[2] + m && o.max[2] > b.min[2] - m)
    || out.waypoints.some(w => wpLeg.get(w) !== li && o.min[0] - m < w.x && o.max[0] + m > w.x && o.min[2] - m < w.z && o.max[2] + m > w.z);
  const dropped = out.boxes.filter(b => owner.has(b) && hits(b, owner.get(b), 1.5));
  // A wall-run tower that lost any of its solid body to that (e.g. a mech arena's end wall on the leg before) is drawn
  // as just its wall, and its other face boxes go too: never a building you can clip into (user 2026-12-04).
  const bare = new Set(dropped.filter(b => b.towerOf).map(b => b.towerOf));
  for (const w of bare) delete w.vis;
  out.boxes = out.boxes.filter(b => !dropped.includes(b) && !(b.towerOf && bare.has(b.towerOf)));
  out.deco = out.deco.filter(d => d.type === "body" || !hits(d, owner.get(d), 3));
  // One street under the lot.
  const xs = out.boxes.flatMap(b => [b.min[0], b.max[0]]), zs = out.boxes.flatMap(b => [b.min[2], b.max[2]]);
  out.deco.push({ type: "street", y: street, min: [Math.min(...xs) - 300, street, Math.min(...zs) - 300], max: [Math.max(...xs) + 300, street, Math.max(...zs) + 300] });
  out.boxes.lines = out.lines; out.boxes.pads = out.pads;
  out.boxes.ladders = out.ladders;   // physics reads them from here (stepPlayer gets the boxes)
  const last = C.legs[C.legs.length - 1];
  return { seed: C.seed, boxes: out.boxes, waypoints: out.waypoints, positions: out.positions, marks: out.marks, fields: C.fields, rigs: out.rigs, gates: out.gates, bridges: out.bridges, sentries: out.sentries, mechs: out.mechs, halls: out.halls, choices: out.choices, nests: out.nests, barriers: out.barriers, lines: out.lines, pads: out.pads, glass: out.glass, foes: out.foes,
    checkpoints: out.checkpoints.filter(k => out.boxes.some(b => (b.plat || b.kind === "range") && Math.abs(b.max[1] - k.y) < 0.05 && k.x > b.min[0] && k.x < b.max[0] && k.z > b.min[2] && k.z < b.max[2])),   // only over a floor
    ladders: out.ladders, spawn: C.spawn, deco: out.deco, street, under: C.under, legs: C.legs.map(L => ({ q: L.q, O: L.O, turn: L.turn })),
    length: C.legs.reduce((a, L) => a + L.len, 0) };
}

// Skylights back in place for a run (a broken one dropped out of the world, as gates do).
function glassReset(course) { for (const g of course.glass || []) { g.min = g.closed.min.slice(); g.max = g.closed.max.slice(); g.broken = false; } }

// Open or shut a gate's shutter: open, its box drops out of the world (physics and bullets go through);
// shut, it's back where the course built it. start() shuts them all; stage events open them.
// A true/false bridge: across the gap (open) or out of the world (not earned yet / missed).
function bridgeSet(course, i, open) {
  const t = course.bridges && course.bridges[i];
  if (!t) return;
  t.open = !!open;
  if (open) { t.deck.min = t.closed.min.slice(); t.deck.max = t.closed.max.slice(); }
  else { t.deck.min = [t.closed.min[0], -1e4, t.closed.min[2]]; t.deck.max = [t.closed.max[0], -1e4 + 0.01, t.closed.max[2]]; }
}
// A bay's containment field: down (out of the world) or up across the way out.
function barrierSet(b, open) {
  if (!b) return;
  b.open = !!open;
  b.boxes.forEach((x, i) => {
    const c = b.closed[i];
    if (open) { x.min = [c.min[0], -1e4, c.min[2]]; x.max = [c.max[0], -1e4 + 0.01, c.max[2]]; }
    else { x.min = c.min.slice(); x.max = c.max.slice(); }
  });
}
// A pick-the-door doorway (a hall's choice): open (out of the world) or slammed shut across the doorway.
function doorShut(choice, i, shut) {
  const d = choice && choice.doors[i];
  if (!d) return;
  d.shut = !!shut;
  if (shut) { d.box.min = d.closed.min.slice(); d.box.max = d.closed.max.slice(); }
  else { d.box.min = [d.closed.min[0], -1e4, d.closed.min[2]]; d.box.max = [d.closed.max[0], -1e4 + 0.01, d.closed.max[2]]; }
}
// A warehouse's way in: open, or shut behind you when its mech wakes (enemies.js).
function mechEntry(m, shut) {
  if (!m || !m.entry) return;
  m.entryShut = !!shut;
  const c = m.entryClosed;
  if (shut) { m.entry.min = c.min.slice(); m.entry.max = c.max.slice(); }
  else { m.entry.min = [c.min[0], -1e4, c.min[2]]; m.entry.max = [c.max[0], -1e4 + 0.01, c.max[2]]; }
}
// A mech arena's door: open once its mech is down (stage events), or for the bot.
function mechDoor(course, i, open) {
  const m = course.mechs && course.mechs[i];
  if (!m) return;
  m.open = !!open;
  if (open) { m.door.min = [m.closed.min[0], -1e4, m.closed.min[2]]; m.door.max = [m.closed.max[0], -1e4 + 0.01, m.closed.max[2]]; }
  else { m.door.min = m.closed.min.slice(); m.door.max = m.closed.max.slice(); }
}
function gateDoor(course, i, open) {
  const g = course.gates && course.gates[i];
  if (!g) return;
  g.open = !!open;
  if (open) { g.door.min = [g.closed.min[0], -1e4, g.closed.min[2]]; g.door.max = [g.closed.max[0], -1e4 + 0.01, g.closed.max[2]]; }
  else { g.door.min = g.closed.min.slice(); g.door.max = g.closed.max.slice(); }
}
// Where a gate's searchlight is pointing at time t (stage clock): a slow Lissajous over the approach deck.
function lightSpot(L, t) {
  const sa = Math.sin(t * L.wa + L.ph), sb = Math.sin(t * L.wb + L.ph * 1.7);
  return { x: L.c.x + L.a.x * sa + L.b.x * sb, y: L.y, z: L.c.z + L.a.z * sa + L.b.z * sb };
}
