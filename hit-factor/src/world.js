// world.js — the stage course, generated from a seed. Pure data, no THREE: the renderer builds meshes
// from it, the physics collides with its boxes, and the test bot runs it from its waypoints.
//
// The course runs along +z: a start pad, then for each shooting bay three obstacle segments (a gap to
// jump, a wall to vault, a bar to slide under, a block to climb) and the bay itself - a wide platform
// with a shooting box, a table with the pistol on it, and a range off to one side: four steel plates
// in front of a berm, the question on a sign above them. Bays alternate sides.
//
// Box: { min: [x,y,z], max: [x,y,z], kind, plat? } - plat boxes are respawn points.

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
  const bail = (x0, x1, z0, z1, floor, face) => {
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
      bail(cx - wid / 2 + 0.2, cx + wid / 2 - 0.2, z + 10, zr, Math.min(y, yc - 2.6) - 2.1, { x: cx, w: wid, z: zr, top: y });
      wp(cx, zr + 2);
      wp(cx, zr + 5);
      z = zr + 10;
      return;
    }
    wp(wx + side * 0.6, zL + 1.5);            // steer into the wall: holding W along it
    y -= drop;
    plat(cx, y, zL, 10, wid);
    bail(cx - wid / 2 + 0.2, cx + wid / 2 - 0.2, z + 10, zL, y - 3.4, { x: cx, w: wid, z: zL, top: y });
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
    bail(cx - gap / 2, cx + gap / 2, Z, zl, y, { x: cx, w: gap, z: zl, top: y + H });   // kick up it, or climb the long ladder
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
    bail(cx - lw / 2, cx + lw / 2, Z, zl, y - 3.4, { x: cx, w: 6, z: zl, top: y });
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
            : land(A.x + (rng() < 0.5 ? -1 : 1) * range(0.5, 1.1), A.top + range(-0.5, 0.2), A.z1 + range(3, 3.5), false);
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
  const arena = function (rr = rng) {
    const R = (a, b) => a + rr() * (b - a);
    const hw = 13, T = 0.5, H = 13.5, GY = 4.2, GW = 2.6, len = 54, z0 = z, zB = z0 + len, id = mechs.length;
    // 2F at the back (user 2026-12-07: "need some cover on the 2f and stairs to 2f so robot can come up"): a mezzanine MD deep
    // across the back wall at the gantry's height, crates on it for cover, and wide stairs up to it that the mech climbs too.
    const MD = 9, zM = zB - MD, SL = 7.2, SW = 5, ss = rr() < 0.5 ? -1 : 1, sxc = cx + ss * R(4.5, 6.5);
    const dw = 3.6, dh = 3.6, xw = 3.4, xh = 3.4;
    plat(cx, y, z0, len + 0.8 + 4, 2 * hw + 2 * T).indoor = true;            // its floor, and 4 m out the back
    box(cx - hw - T, y, z0, cx - hw, y + H, zB + 0.8, "hallwall");
    box(cx + hw, y, z0, cx + hw + T, y + H, zB + 0.8, "hallwall");
    box(cx - hw - T, y + H, z0, cx + hw + T, y + H + 0.6, zB + 0.8, "ceiling");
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
    for (let k = 0; k < NS; k++) box(sxc - SW / 2, y, zM - SL + k * SL / NS, sxc + SW / 2, y + GY * (k + 1) / NS, zM - SL + (k + 1) * SL / NS, "stairs");
    // Cover up there: low crates near its front edge, a taller stack further back, none at the top of the stairs.
    for (const [fx, fz, w, d, h] of [[-0.75, 2.2, 2.2, 1.4, 1.2], [-0.25, 2.6, 1.6, 1.6, 1.2], [0.2, 2.2, 2.2, 1.4, 1.2], [0.7, 2.4, 1.8, 1.4, 1.2], [-0.45, 6.2, 2.4, 2.4, 2.6], [0.45, 6.4, 1.6, 1.6, 2.2]]) {
      const x = cx + fx * (hw - GW - 1.6), zc = zM + fz;
      if (Math.abs(x - sxc) < SW / 2 + 2.4 && fz < 4.5) continue;
      box(x - w / 2, y + GY, zc - d / 2, x + w / 2, y + GY + h, zc + d / 2, "crate");
    }
    for (const sd of [-1, 1]) {
      const x0 = cx + sd * (hw - GW), x1 = cx + sd * (hw - GW - 2.2), zs = z0 + 7;
      box(Math.min(x0, x1), y, zs, Math.max(x0, x1), y + 1.4, zs + 2.2, "crate");
      box(Math.min(x0, x1), y, zs + 2.2, Math.max(x0, x1), y + 2.8, zs + 4.4, "crate");
      mark({ x: (x0 + x1) / 2, y: y + 0.7, z: zs }, [0, 0, -1], UP, 1.4, 2.2, 1, 3);
    }
    // Cover: crate stacks off the centre aisle (|x - cx| > 3.4), not under the gantry steps.
    const crate = (x, zc, w, d, h) => box(x - w / 2, y, zc - d / 2, x + w / 2, y + h, zc + d / 2, "crate");
    for (const [zc, side] of [[z0 + 15, 1], [z0 + 19, -1], [z0 + 25, 1], [z0 + 29, -1], [z0 + 35, 1], [z0 + 38, -1]]) {
      const x = cx + side * R(4.6, 8.4), big = rr() < 0.55;
      if (zc > zM - SL - 4 && Math.abs(x - sxc) < SW / 2 + 3.5) continue;                       // the stairs' foot stays clear
      crate(x, zc + R(-1, 1), big ? 2.4 : 1.6, big ? 2.4 : 1.6, big ? 2.4 : 1.2);
      if (big && rr() < 0.5) crate(x + side * 0.2, zc, 1.4, 1.4, 3.6);           // a taller stack on it
    }
    checkpoints.push({ x: cx, y, z: z0 + T + 2.2, w: dw, d: { x: 0, z: 1 } });      // just inside: a hit never leaves you outside a shut door
    // A rifle up on the gantry, one mag in it (user 2026-12-07: "warehouse can have a gun that we can parkour to that has like one
    // mag in it"): partway along one side, against the wall - up the crate steps, along the gantry, E.
    const rs = rr() < 0.5 ? -1 : 1, rack = { x: cx + rs * (hw - 0.45), y: y + GY, z: z0 + R(20, 30), out: { x: -rs, z: 0 } };
    mechs.push({ id, door, entry, rack, y, home: { x: cx, z: z0 + 33 }, along: { x: 1, z: 0 }, face: { x: 0, z: -1 }, span: 5, wake: { x: cx, z: z0 + 4 },
      zone: { min: [cx - hw + 0.6, y - 1, z0 + T + 2.6], max: [cx + hw - 0.6, y + H, zB - 0.6] },
      // Where it can stand off the floor (enemies.js mechGround): the mezzanine, and its stairs as a ramp.
      mezz: { x0: cx - hw + GW, x1: cx + hw - GW, z0: zM, z1: zB, y: y + GY },
      stairs: { x0: sxc - SW / 2, x1: sxc + SW / 2, z0: zM - SL, z1: zM, y0: y, y1: y + GY, up: { x: 0, z: 1 } } });   // up: the way they climb
    shells.push({ x0: cx - hw - T, x1: cx + hw + T, z0, z1: zB + 0.8, y, top: y + H + 0.6, front: [cx - dw / 2, cx + dw / 2, dh], back: [cx - xw / 2, cx + xw / 2, xh] });
    wp(cx, z0 - 1);
    wp(cx, z0 + 4);
    wp(cx, z0 + 22);
    wp(cx, zB - 3, "mech", { mech: id });
    wp(cx, zB + 2.5);
    wp(cx, zB + 0.8 + 3.4);
    z = zB + 0.8 + 4;
  };
  Object.defineProperty(SEGMENTS, "arena", { value: arena, enumerable: false });
  const kinds = Object.keys(SEGMENTS);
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
  const snap = () => ({ b: boxes.length, w: waypoints.length, m: marks.length, r: rigs.length, l: ladders.length, p: positions.length, g: gates.length, t: bridges.length, s: sentries.length, x: mechs.length, h: halls.length, c: choices.length, k: checkpoints.length, sh: shells.length, n: nests.length, br: barriers.length });
  let start = { b: 0, w: 0, m: 0, r: 0, l: 0, p: 0, g: 0, t: 0, s: 0, x: 0, h: 0, c: 0, k: 0, sh: 0, n: 0, br: 0 }, q = 0, O = { x: 0, z: 0 };
  const tfrng = mulberry(seed ^ 0x2f6b4a1d);   // true/false bridges: their own stream too
  // Gates on a generated course: their own stream (like kick walls and turns), so the rest is as it was.
  const grng = mulberry(seed ^ 0x3c6ef372);   // leg 0 takes the start pad too
  // Halls and the mech (user 2026-12-05): their own streams too. A hall on HALL_P of legs (after the first piece),
  // one mech arena on MECH_P of courses, on a seeded leg, just before its bay.
  const hrng = mulberry(seed ^ 0x1f83d9ab), mrng = mulberry(seed ^ 0x5be0cd19);
  const gen = !opts.segs && opts.gates !== false;
  const mechLeg = gen && opts.mech !== false && (opts.mech || mrng() < CFG.MECH_P) ? Math.floor(mrng() * bays) : -1;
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
    for (let k = 0; k < (script ? script.length : 5); k++) {
      const pick = kinds.filter(x => x !== last);
      last = script ? script[k] : pick[Math.floor(rng() * pick.length)];
      if (!SEGMENTS[last]) throw new Error("generateCourse: no segment " + last);
      seg = last;
      const b0 = boxes.length, zA = z, w0 = waypoints.length;
      cp();
      SEGMENTS[last](["gate", "tfgap", "hall", "arena"].includes(last) ? mulberry(seed * 31 + p * 7 + k) : undefined);
      kickwall(last, b0, zA, z);
      nest(last, b0, w0);
      if (gateAt.includes(k)) { seg = "gate"; cp(); SEGMENTS.gate(grng); }
      if (k === tfAt) { seg = "tfgap"; cp(); SEGMENTS.tfgap(tfrng); }
      if (k === hallAt) { seg = "hall"; SEGMENTS.hall(hrng); }   // the hall puts its own (in its corridor, not on its centre line)
    }
    if (p === mechLeg) { seg = "arena"; cp(); SEGMENTS.arena(mrng); }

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
  return placeLegs({ seed, boxes, waypoints, positions, marks, fields, rigs, ladders, gates, bridges, sentries, mechs, halls, choices, checkpoints, shells, nests, barriers, spawn, legs, under: opts.under });
}

// Dress each leg as city in its own frame (one street level for the whole course), then turn and move it into
// place, then drop any dressing that one leg put on top of another.
const SNAP = { boxes: "b", waypoints: "w", marks: "m", rigs: "r", ladders: "l", positions: "p", gates: "g", bridges: "t", sentries: "s", mechs: "x", halls: "h", choices: "c", checkpoints: "k", shells: "sh", nests: "n", barriers: "br" };
function placeLegs(C) {
  const ground = C.boxes.filter(b => b.kind === "plat" || b.kind === "range");
  const street = Math.min(...ground.map(b => b.max[1])) - 40;
  const out = { boxes: [], waypoints: [], positions: [], marks: [], rigs: [], ladders: [], gates: [], bridges: [], deco: [], sentries: [], mechs: [], halls: [], choices: [], checkpoints: [], nests: [], barriers: [] };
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
    for (const l of sl("ladders")) { const p = xfPt(l.x, l.z, X); l.x = p.x; l.z = p.z; l.d = heading; out.ladders.push(l); }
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
      if (m.rack) { mv(m.rack); m.rack.out = xfVec(m.rack.out.x, m.rack.out.z, X); }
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
  out.boxes.ladders = out.ladders;   // physics reads them from here (stepPlayer gets the boxes)
  const last = C.legs[C.legs.length - 1];
  return { seed: C.seed, boxes: out.boxes, waypoints: out.waypoints, positions: out.positions, marks: out.marks, fields: C.fields, rigs: out.rigs, gates: out.gates, bridges: out.bridges, sentries: out.sentries, mechs: out.mechs, halls: out.halls, choices: out.choices, nests: out.nests, barriers: out.barriers,
    checkpoints: out.checkpoints.filter(k => out.boxes.some(b => (b.plat || b.kind === "range") && Math.abs(b.max[1] - k.y) < 0.05 && k.x > b.min[0] && k.x < b.max[0] && k.z > b.min[2] && k.z < b.max[2])),   // only over a floor
    ladders: out.ladders, spawn: C.spawn, deco: out.deco, street, under: C.under, legs: C.legs.map(L => ({ q: L.q, O: L.O, turn: L.turn })),
    length: C.legs.reduce((a, L) => a + L.len, 0) };
}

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
