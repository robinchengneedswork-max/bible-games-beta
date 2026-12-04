// bay.js — lays out one shooting bay's range: where the four plates stand, and the cover between you and
// them. Pure (no THREE, no DOM); world.js calls layBay for each bay.
//
// Practical shooting isn't only standing still: plates are at near / mid / far range (far ones are
// small - aim down the sights to read and hit them), some are hidden behind a barricade (lean round it,
// Q / E) and some only show through a low port (crouch, C). The layout is CHECKED, not hoped: every
// plate's line of sight is sampled from eye positions inside the shooting box (standing, leaning,
// crouched) and a layout is only used if every plate can be seen from somewhere in the box, and the
// cover actually does its job (a barricade bay has a plate that needs a lean, a port bay one that needs
// a crouch). plate.need records the least it takes: "open" | "lean" | "crouch".
//
// Bays progress: 1 = open (just ranges), 2 = a barricade, 3 = a low port (or both).

const BAY_SLOTS = [-5.2, -1.75, 1.75, 5.2];                  // plate z offsets from the box centre
const BAY_RANGES = { near: [7, 9], mid: [11, 13.5], far: [18, 22] };
const PLATE_W = 1.7, PLATE_H = 1.15;

// Does the segment a->b pass through any box? (slab test, ends excluded)
function segBlocked(a, b, boxes) {
  const d = [b.x - a.x, b.y - a.y, b.z - a.z], o = [a.x, a.y, a.z];
  for (const bx of boxes) {
    let t0 = 0.002, t1 = 0.998, ok = true;
    for (let k = 0; k < 3 && ok; k++) {
      if (Math.abs(d[k]) < 1e-9) { if (o[k] <= bx.min[k] || o[k] >= bx.max[k]) ok = false; continue; }
      let ta = (bx.min[k] - o[k]) / d[k], tb = (bx.max[k] - o[k]) / d[k];
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      if (t0 >= t1) ok = false;
    }
    if (ok) return true;
  }
  return false;
}

// Eye positions a shooter can have with their feet in the box: a 3x3 grid of feet, standing / leaning
// either way / crouched. Leaning moves the eye sideways (across the range, i.e. along z) by CFG.LEAN.
// face: box -> range (world.js turns bays with the course); leans go across it. Default: a range along x.
function bayEyes(box, face = { x: 1, z: 0 }) {
  const out = [], stand = CFG.STAND_H - CFG.EYE_DROP, low = CFG.LOW_H - CFG.EYE_DROP, f = box.half - 0.2, rx = -face.z, rz = face.x;
  for (const dx of [-f, 0, f]) for (const dz of [-f, 0, f]) {
    const x = box.x + dx, z = box.z + dz;
    out.push({ x, y: box.y + stand, z, mode: "open" });
    for (const l of [-CFG.LEAN, CFG.LEAN]) out.push({ x: x + rx * l, y: box.y + stand, z: z + rz * l, mode: "lean" });
    out.push({ x, y: box.y + low, z, mode: "crouch" });
    for (const l of [-CFG.LEAN, CFG.LEAN]) out.push({ x: x + rx * l, y: box.y + low, z: z + rz * l, mode: "crouch" });
  }
  return out;
}

// Points on a plate's face (inset), and the plate as a thin box (so plates can hide each other).
const platePoints = p => [-0.35, 0, 0.35].flatMap(u => [-0.32, 0, 0.32].map(v => ({ x: p.x, y: p.y + v * p.h, z: p.z + u * p.w })));
const plateBox = p => ({ min: [p.x - 0.03, p.y - p.h / 2, p.z - p.w / 2], max: [p.x + 0.03, p.y + p.h / 2, p.z + p.w / 2] });

// The least it takes to see plate i from the box: "open" < "lean" < "crouch", or null (can't be seen).
function plateNeed(box, plates, i, boxes) {
  const others = plates.filter((_, j) => j !== i).map(plateBox), all = boxes.concat(others);
  const pts = platePoints(plates[i]);
  let best = null;
  const rank = { open: 0, lean: 1, crouch: 2 };
  for (const e of bayEyes(box)) {
    if (best && rank[e.mode] >= rank[best]) continue;
    // Seen = at least 6 of the 9 face points in clear sight (a sliver isn't a target).
    let seen = 0;
    for (const p of pts) if (!segBlocked(e, p, all)) seen++;
    if (seen >= 6) best = e.mode;
  }
  return best;
}

// Steel never hides steel (user 2026-12-01: a far plate half behind a near one is just annoying): from
// where you'd naturally stand - the middle of the box and the middle of each edge, standing - every
// point of every plate is clear of every other plate. Cover hides plates; plates don't.
function platesClear(box, plates) {
  const ey = box.y + CFG.STAND_H - CFG.EYE_DROP, f = box.half - 0.2;
  const eyes = [[0, 0], [-f, 0], [f, 0], [0, -f], [0, f]].map(([dx, dz]) => ({ x: box.x + dx, y: ey, z: box.z + dz }));
  const pb = plates.map(plateBox);
  return plates.every((p, i) => {
    const others = pb.filter((_, j) => j !== i);
    return eyes.every(e => platePoints(p).every(q => !segBlocked(e, q, others)));
  });
}

// rng: the course's generator. at: { cx, y, z0, len, s, box } (box = the shooting box).
function layBay(rng, index, at) {
  const R = (a, b) => a + rng() * (b - a);
  const { y, s, box } = at;
  const kinds = index === 0 ? ["open"] : index === 1 ? ["barricade"] : [rng() < 0.6 ? "port" : "both"];
  const want = kinds[0];
  // Only what stands between the box and the range matters to the sight lines.
  const xa = Math.min(box.x - 3, box.x + s * 26), xb = Math.max(box.x - 3, box.x + s * 26);
  const near = at.boxes.filter(b => b.max[0] > xa && b.min[0] < xb && b.max[2] > box.z - 9 && b.min[2] < box.z + 9 && b.max[1] > y - 0.5);
  for (let tries = 0; tries < 120; tries++) {
    const kind = tries < 110 ? want : "open";            // after enough tries, fall back to an open bay
    const covers = [];
    const cover = (x0, y0, z0, x1, y1, z1, part) => covers.push({ min: [Math.min(x0, x1), y0, z0], max: [Math.max(x0, x1), y1, z1], kind: "barricade", part });
    // Distances: a mix, always at least one near and one far.
    let bands = ["near", "far", ...[0, 1].map(() => ["near", "mid", "far"][Math.floor(rng() * 3)])].sort(() => rng() - 0.5);
    if (at.close) bands = bands.map(b => b === "far" ? "mid" : b);   // long answers (Colossians): nothing past mid range
    let portSpan = null;
    if (kind === "barricade" || kind === "both") {
      // A tall panel just past the front of the box: lean round it.
      const bxw = box.x + s * R(2.0, 2.8), zc = box.z + (rng() < 0.5 ? -1 : 1) * R(0.8, 1.8), w = R(2.6, 3.6);
      cover(bxw, y, zc - w / 2, bxw + s * 0.3, y + 2.7, zc + w / 2, "panel");
    }
    if (kind === "port" || kind === "both") {
      // A wall with a slot at crouch height: a low wall, the slot, then the wall again above.
      const px = box.x + s * R(3.4, 4.4), side = rng() < 0.5 ? -1 : 1, z0 = box.z - side * R(1.8, 2.4), z1 = box.z + side * R(4.5, 6.5);   // across the whole box front, out past one side
      const lo = Math.min(z0, z1), hi = Math.max(z0, z1);
      cover(px, y, lo, px + s * 0.3, y + 0.45, hi, "port-low");
      cover(px, y + 1.05, lo, px + s * 0.3, y + 2.1, hi, "port-high");
      cover(px, y + 0.45, lo, px + s * 0.3, y + 1.05, lo + 0.25, "port-post");
      cover(px, y + 0.45, hi - 0.25, px + s * 0.3, y + 1.05, hi, "port-post");
      portSpan = [lo, hi];
    }
    const plates = BAY_SLOTS.map((dz, i) => {
      const band = bands[i], dist = R(...BAY_RANGES[band]), z = box.z + dz;
      // Behind a port's span, plates stand low; far ones stand a little higher (over the near steel).
      const low = portSpan && z > portSpan[0] - 1 && z < portSpan[1] + 1;
      return { x: box.x + s * dist, y: y + (low ? 0.72 : band === "far" ? 1.6 : 1.35), z, w: PLATE_W, h: PLATE_H, nx: -s, band };
    });
    // Check every plate's sight from the box.
    const solid = near.concat(covers);
    plates.forEach((p, i) => { p.need = plateNeed(box, plates, i, solid); });
    if (plates.some(p => !p.need) || !platesClear(box, plates)) continue;
    if ((kind === "barricade" || kind === "both") && !plates.some(p => p.need === "lean")) continue;
    if ((kind === "port" || kind === "both") && !plates.some(p => p.need === "crouch")) continue;
    return { kind, plates, covers, far: Math.max(...plates.map(p => Math.abs(p.x - box.x))) };
  }
  throw new Error("layBay: no layout");   // unreachable: the open fallback always has sight lines
}
