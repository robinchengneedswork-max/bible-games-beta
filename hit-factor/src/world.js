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

function generateCourse(seed, bays = CFG.BAYS) {
  const rng = mulberry(seed);
  const range = (a, b) => a + rng() * (b - a);
  const boxes = [], waypoints = [], positions = [], marks = [], fields = [], rigs = [];
  // A painted mark on a face: centre, face normal n, the direction its chevrons point (u), size along
  // u (w) and across (h), chevrons along/across (nu, nv). style: "chev" | "stripe" | "line".
  const mark = (c, n, u, w, h, nu, nv, style = "chev") => marks.push({ c, n, u, w, h, nu, nv, style });
  const FWD = [0, 0, 1], UP = [0, 1, 0];
  const box = (x0, y0, z0, x1, y1, z1, kind, extra = {}) => {
    const b = { min: [x0, y0, z0], max: [x1, y1, z1], kind, ...extra };
    boxes.push(b);
    return b;
  };
  // A platform: top at y, from z to z+len, centred on cx.
  const plat = (cx, y, z, len, wid) => box(cx - wid / 2, y - 1.2, z, cx + wid / 2, y, z + len, "plat", { plat: true });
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
      box(cx - wid / 2, y + 1.2, z + 6, cx + wid / 2, y + 4.5, z + 6.7, "bar");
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
    wp(wx + side * 0.6, z + 10 + g + 1.5);            // steer into the wall: holding W along it
    y -= drop;
    plat(cx, y, z + 10 + g, 10, wid);
    wp(cx, z + 10 + g + 5);
    z += 10 + g + 10;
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
    box(cx - gap / 2, y + H - 3, zl, cx + gap / 2, y + H, zl + 10, "plat", { plat: true });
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
    wp(cx, pz + gE + 2);
    wp(cx, pz + gE + 5);
    r.z1 = pz + 2;
    z = pz + gE + 9;
  };
  // Stepping stones: three short pads with gaps between, each a little off line. Rhythm jumps.
  SEGMENTS.stones = function () {
    const wid = range(5, 7);
    plat(cx, y, z, 6, wid);
    z += 6;
    for (let i = 0; i < 3; i++) {
      // A sprint jump carries ~6.2 m: gap + pad must be more than that, or you sail over the pad.
      const last = i === 2, g = range(2.6, 3.6), len = last ? range(5, 6.5) : Math.max(range(2.6, 3.4), 6.5 - g), dx = range(-1.2, 1.2), w = last ? range(4, 5) : range(2.4, 3.2);   // the last one is a real landing: the next obstacle needs a run-up
      wp(cx, z - 0.25, "jump");
      mark({ x: cx, y, z: z - 0.35 }, UP, FWD, 0.5, Math.min(w, 3), 1, 1, "line");
      cx += dx;
      plat(cx, y, z + g, len, w);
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
    box(cx - wid / 2, y + 1.2, z + R + 5, cx + wid / 2, y + 4.5, z + R + 5.7, "bar");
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
    for (const row of lay.rows) for (const p of row) box(p.x0, p.top - 1.2, p.z0, p.x1, p.top, p.z1, "plat", { plat: true, field: true });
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
  Object.defineProperty(SEGMENTS, "tower", { value: tower, enumerable: false });   // picked through steps only
  const kinds = Object.keys(SEGMENTS);

  for (let p = 0; p < bays; p++) {
    // Five obstacles before each bay, never the same one twice running.
    let last = null;
    for (let k = 0; k < 5; k++) {
      const pick = kinds.filter(x => x !== last);
      last = pick[Math.floor(rng() * pick.length)];
      seg = last;
      SEGMENTS[last]();
    }

    const s = p % 2 ? -1 : 1;                   // which side the range is on (+x or -x)
    const len = 16, wid = 14, z0 = z;
    plat(cx, y, z0, len, wid);
    const bx = cx + s * 4, bz = z0 + 8;
    const shootBox = { x: bx, y, z: bz, half: 1.5 };
    const table = { x: bx, y: y + 0.9, z: bz - 2.1 };
    box(table.x - 0.6, y, table.z - 0.4, table.x + 0.6, y + 0.9, table.z + 0.4, "table");
    // The range (bay.js): plates at near / mid / far, and cover - a barricade to lean round, a port to
    // crouch for - checked for sight lines from the box. Then the range floor out to the far steel, and
    // a berm behind it.
    const lay = layBay(rng, p, { y, s, box: shootBox, boxes: boxes.slice() });
    for (const c of lay.covers) boxes.push(c);
    const edge = cx + s * wid / 2;
    const far = bx + s * (lay.far + 3);
    box(Math.min(edge, far), y - 1.2, z0 - 1, Math.max(edge, far), y, z0 + len + 1, "range");
    box(Math.min(far, far + s * 2), y, z0 - 2, Math.max(far, far + s * 2), y + 6.5, z0 + len + 2, "berm");
    const plates = lay.plates;
    const sign = { x: far - s * 0.2, y: y + 4.4, z: bz, w: 12, h: 2.1, nx: -s };
    positions.push({ index: p, side: s, layout: lay.kind, box: shootBox, table, plates, sign, platform: { z0, z1: z0 + len, cx, y } });
    wp(cx, z0 + 4);
    wp(bx, bz, "box", { bay: p });
    wp(cx, z0 + len - 1);
    z += len;
  }
  return dressCity({ seed, boxes, waypoints, positions, marks, fields, rigs, spawn, length: z });   // city.js: buildings, roofs, skyline
}
