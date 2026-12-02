// city.js — dresses a generated course as a rooftop city. Pure data, no THREE (render.js draws it).
//
// The course itself (decks, gaps, obstacles, bays) is untouched: every platform becomes the raised
// roof deck of a building that runs down to a street ~40 m below. Two kinds of output:
//
//   Collision, appended to course.boxes (physics + bot see them):
//     "roof"  - the building's main roof beside the deck, 1.2 m lower and 2-4.5 m wide: fall off the
//               side and you land on it (mantle/jump back up) instead of dying.
//     "prop"  - things on those roofs: AC units, vents, water tanks, masts; and "post" - the legs of
//               the duck-bar gantries. All placed clear of the route the bot runs (the waypoint
//               polyline, padded), so nothing the course promises changes - and the bot test checks.
//   Visual only, in course.deco (render-only, nothing to collide with):
//     "body"   - a building under a deck / roof / range, down to the street; windows on the sides.
//     "tower"  - skyline: low roofs close by (below you), mid and far towers; some carry a red neon
//                band (neon), a mast (mast: height), or a billboard facing the course (bill: text).
//     "street" - the ground far below.
//   And wall-run walls get b.vis: drawn as the face of a tall tower (the collision box is unchanged).

const CITY_BILLS = [
  ["A city set on a hill", "cannot be hidden", "MATTHEW 5:14"],
  ["Unless the LORD", "builds the house", "PSALM 127:1"],
  ["Seek the welfare", "of the city", "JEREMIAH 29:7"],
  ["The holy city,", "new Jerusalem", "REVELATION 21:2"],
  ["Here we have no", "lasting city", "HEBREWS 13:14"],
];

function dressCity(course) {
  const rng = mulberry((course.seed * 2654435761) ^ 0x5eed);
  const R = (a, b) => a + rng() * (b - a);
  const boxes = course.boxes, deco = [];
  const decks = boxes.filter(b => b.kind === "plat");
  const ground = boxes.filter(b => b.kind === "plat" || b.kind === "range");
  const STREET = Math.min(...ground.map(b => b.max[1])) - 40;
  const PAD = CFG.HALF + 0.45;

  // The route: spawn then every waypoint, sampled every 25 cm.
  const route = [];
  const pts = [{ x: course.spawn.x, z: course.spawn.z }, ...course.waypoints];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25));
    for (let k = 0; k <= n; k++) route.push({ x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n });
  }
  const onRoute = (x0, z0, x1, z1, m = PAD) => route.some(p => p.x > x0 - m && p.x < x1 + m && p.z > z0 - m && p.z < z1 + m);
  const fps = [];                                   // every footprint so far (xz), to keep things apart
  const hitsFp = (x0, z0, x1, z1, gap = 0) => fps.some(f => x0 < f[2] + gap && x1 > f[0] - gap && z0 < f[3] + gap && z1 > f[1] - gap);
  const hitsBox = (x0, z0, x1, z1, skip) => boxes.some(b => b !== skip && x0 < b.max[0] - 0.01 && x1 > b.min[0] + 0.01 && z0 < b.max[2] - 0.01 && z1 > b.min[2] + 0.01);
  for (const b of boxes) fps.push([b.min[0], b.min[2], b.max[0], b.max[2]]);
  for (const r of course.rigs || []) for (const x of [r.x0, r.x1]) fps.push([x - 0.4, r.z0, x + 0.4, r.z1]);   // crane legs + runways

  // ---------------------------------------------------------------------- decks -> buildings
  for (const d of decks) {
    const roofY = d.min[1];
    let x0 = d.min[0], x1 = d.max[0];
    for (const s of d.field ? [] : [-1, 1]) {
      const ext = R(2, 4.5);
      const rx0 = s > 0 ? d.max[0] : d.min[0] - ext, rx1 = s > 0 ? d.max[0] + ext : d.min[0];
      if (hitsBox(rx0, d.min[2], rx1, d.max[2], d) || onRoute(rx0, d.min[2], rx1, d.max[2])) continue;
      boxes.push({ min: [rx0, roofY - 0.3, d.min[2]], max: [rx1, roofY, d.max[2]], kind: "roof" });
      fps.push([rx0, d.min[2], rx1, d.max[2]]);
      if (s > 0) x1 = rx1; else x0 = rx0;
      // Props along the roof, kept off the deck's edge by 0.3 and off each other.
      const taken = [];
      for (let z = d.min[2] + R(0.5, 2); z < d.max[2] - 1.2; z += R(1.6, 3.2)) {
        const kind = ["ac", "ac", "vent", "tank", "mast", "none"][Math.floor(rng() * 6)];
        if (kind === "none") continue;
        const size = { ac: [R(1.1, 1.6), R(0.8, 1.1), R(1.2, 1.8)], vent: [0.5, R(1.2, 1.8), 0.5], tank: [R(1.6, 2.2), R(2, 2.8), 0], mast: [0.14, R(4, 7), 0.14] }[kind];
        if (kind === "tank") size[2] = size[0];
        const w = size[0], h = size[1], dz = size[2];
        if (w > ext - 0.6) continue;
        const px0 = s > 0 ? rx0 + 0.3 + rng() * (ext - 0.6 - w) : rx1 - 0.3 - w - rng() * (ext - 0.6 - w);
        const pz0 = z, pz1 = z + dz;
        if (pz1 > d.max[2] - 0.2 || taken.some(t => pz0 < t[1] + 0.4 && pz1 > t[0] - 0.4)) continue;
        if (onRoute(px0, pz0, px0 + w, pz1)) continue;
        taken.push([pz0, pz1]);
        boxes.push({ min: [px0, roofY, pz0], max: [px0 + w, roofY + h, pz1], kind: "prop", style: kind });
      }
    }
    // The body comes right up to the deck; the roof slabs (collision) sit inside its top.
    deco.push({ type: "body", min: [x0, STREET, d.min[2]], max: [x1, roofY, d.max[2]] });
    fps.push([x0, d.min[2], x1, d.max[2]]);
  }
  // The bays' range floors stand on buildings too.
  for (const r of boxes.filter(b => b.kind === "range")) deco.push({ type: "body", min: [r.min[0], STREET, r.min[2]], max: [r.max[0], r.min[1], r.max[2]] });

  // ---------------------------------------------------------------------- obstacles dressed
  for (const b of boxes.filter(b => b.kind === "bar")) {
    // A gantry: legs off each side of the deck, down to the roof (or the building face).
    const deck = decks.find(d => b.min[2] >= d.min[2] && b.max[2] <= d.max[2]);
    const foot = deck ? deck.min[1] : b.min[1] - 2.4, zc = (b.min[2] + b.max[2]) / 2;
    for (const [lx0, lx1] of [[b.min[0] - 0.4, b.min[0] - 0.05], [b.max[0] + 0.05, b.max[0] + 0.4]]) {
      if (onRoute(lx0, zc - 0.18, lx1, zc + 0.18)) continue;
      boxes.push({ min: [lx0, foot, zc - 0.18], max: [lx1, b.max[1] + 0.25, zc + 0.18], kind: "post" });
    }
  }
  for (const b of boxes.filter(b => b.kind === "runwall")) {
    // The wall is the face of a tower: same inner face, 9 m deep away from the route, street to sky.
    const zc = (b.min[2] + b.max[2]) / 2, near = route.reduce((m, p) => (Math.abs(p.z - zc) < Math.abs(m.z - zc) ? p : m), route[0]);
    const out = b.out || ((b.min[0] + b.max[0]) / 2 > near.x ? 1 : -1);
    const x0 = out > 0 ? b.min[0] : b.max[0] - 9, x1 = out > 0 ? b.min[0] + 9 : b.max[0];
    b.vis = { min: [x0, STREET, b.min[2]], max: [x1, b.max[1] + R(14, 34), b.max[2]], neon: rng() < 0.5 };
    fps.push([x0, b.min[2], x1, b.max[2]]);
  }

  // ---------------------------------------------------------------------- skyline
  // Course height and centre along z, from the decks (nearest deck before z).
  const sorted = decks.slice().sort((a, b) => a.min[2] - b.min[2]);
  const at = z => { let d = sorted[0]; for (const s of sorted) if (s.min[2] <= z) d = s; return { y: d.max[1], x: (d.min[0] + d.max[0]) / 2 }; };
  // Keep the bays' ranges open: no tall towers in front of the steel.
  const bays = course.positions.map(p => ({ z0: p.platform.z0 - 6, z1: p.platform.z1 + 6, side: p.side }));
  const rangeSide = z => { const b = bays.find(b => z > b.z0 && z < b.z1); return b ? b.side : 0; };
  let bills = 0;
  const rows = [
    { off: [9, 18], w: [7, 13], d: [8, 15], top: [-22, -7], step: [9, 15], tall: false },     // low roofs beside you
    { off: [22, 40], w: [9, 16], d: [9, 16], top: [-4, 40], step: [11, 19], tall: true },     // mid towers
    { off: [46, 95], w: [12, 24], d: [12, 24], top: [12, 85], step: [14, 26], tall: true },   // far towers
  ];
  for (const side of [-1, 1]) for (const row of rows) {
    for (let z = -70; z < course.length + 140; z += R(row.step[0], row.step[1])) {
      const c = at(z), w = R(row.w[0], row.w[1]), dz = R(row.d[0], row.d[1]);
      const xn = c.x + side * R(row.off[0], row.off[1]);
      const x0 = side > 0 ? xn : xn - w, x1 = side > 0 ? xn + w : xn;
      if (hitsFp(x0, z, x1, z + dz, 1.5)) continue;
      const top = c.y + R(row.top[0], row.top[1]);
      if (row.tall && top > c.y - 2 && rangeSide(z) === side && Math.abs(xn - c.x) < 45) continue;
      const t = { type: "tower", min: [x0, STREET, z], max: [x1, top, z + dz] };
      if (row.tall && rng() < 0.3) t.neon = true;
      if (rng() < 0.22) t.mast = R(4, 12);
      // Billboards on mid towers you can see: facing the course, well above the street.
      if (row === rows[1] && top > c.y + 12 && bills < 6 && rng() < 0.45) {
        t.bill = { lines: CITY_BILLS[(course.seed + bills) % CITY_BILLS.length], y: c.y + R(5, 9), face: side > 0 ? x0 : x1, nx: -side };
        bills++;
      }
      deco.push(t);
      fps.push([x0, z, x1, z + dz]);
    }
  }
  deco.push({ type: "street", y: STREET, z0: -200, z1: course.length + 300 });
  course.deco = deco;
  course.street = STREET;
  return course;
}
