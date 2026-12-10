// stage.js — one run of the stage: the clock, the bays in order, the gun at each, the plates, the
// penalties and the review log. Pure; main.js feeds it the player and the shots.
//
// USPSA-ish: the clock starts at the beep and stops on the last right-answer hit. Each bay's pistol
// is picked up off its table (E) and made ready; its plates carry the four options of the bay's
// current question. The right plate shatters and the next question goes up on the same steel; a wrong
// plate is a no-shoot (+PENALTY_WRONG s) and goes dark. Three questions clear a bay; the pistol is
// left on the table (unloaded, shown clear) and you run on.

// opts.mode: "course" (run it) or "range" (user 2026-12-01: "just the questions, no running"): each bay
// starts with a briefing (clock stopped) - read the three questions and where the answers stand - then
// stageRangeGo spawns you in the box with a loaded pistol, a short countdown, and the clock runs until
// the bay is clear. The time is the sum of the bays.
// Which gun lies on each bay's table: bay 1 the pistol, then seeded from the run's seed (its own stream, so
// nothing else moves), never the same kind three bays running. Written onto course.positions[i].gun (render's
// table models read it; main.js calls this before building the scene).
function assignBayGuns(course, seed) {
  if (course.guns) { course.positions.forEach((p, i) => { p.gun = course.guns[i] || "pistol"; }); return course.guns; }   // a script's own (the Dev tour)
  const r = mulberry((seed >>> 0) ^ 0x7f4a7c15), kinds = ["rifle", "shotgun", "pistol"];
  course.positions.forEach((p, i) => {
    if (i === 0) { p.gun = "pistol"; return; }
    let k = kinds[Math.floor(r() * 3)];
    const a = course.positions[i - 1].gun, b = i > 1 && course.positions[i - 2].gun;
    if (k === a && k === b) k = kinds[(kinds.indexOf(k) + 1) % 3];
    p.gun = k;
  });
  return course.positions.map(p => p.gun);
}
const bayGun = (st, b) => (st.course.positions[b] && st.course.positions[b].gun) || "pistol";
// What the right one takes: the gun in your hand (the sidearm counts on a course), else the bay's.
const hitsNeeded = (st, b = st.bay) => { const g = activeGun(st); return (g && g.spec ? g.spec : CFG.GUNS[bayGun(st, b)]).hits; };

function createStage(course, content, seed = 1, opts = {}) {
  const range = opts.mode === "range";
  if (opts.guns === false) course.positions.forEach(p => { p.gun = "pistol"; });
  else assignBayGuns(course, seed);
  const st = {
    course, content, rng: mulberry(seed ^ 0x2545f491), mode: range ? "range" : "course", briefing: range,
    countdown: 3, t: 0, running: false, done: false,
    bay: 0, qi: content.bays.map(() => 0), dead: content.bays.map(() => [false, false, false, false]),
    gun: null, drillN: 0, seq: 0, hits: 0, penalties: 0, falls: 0, log: [], events: [],
    // The sidearm (user 2026-12-04: "the runner can whip out a pistol"): yours for the whole run, made ready,
    // holstered till you click. It breaks gate breakers and lamps; bay steel only counts with the bay's gun.
    side: range ? null : Object.assign(createGun(), { mag: CFG.MAG - 1, chamber: true, out: false }),
    gates: (course.gates || []).map(G => ({ open: false, locks: 1, extra: 0, q: null, lockUntil: -1, dead: [false, false, false, false], seen: 0, cool: -1, at: null, lightOut: G.light.on === false })),   // no searchlight = as if shot out
    gq: 0, zapUntil: -1,
    // True/false bridges: each takes the next of the stage's claims; one shot decides.
    tfs: (course.bridges || []).map((t, i) => ({ q: (content.tf || []).length ? content.tf[i % content.tf.length] : null, done: false, ok: null })),
  };
  if (!range) createDrones(st, seed);
  createEnemies(st);   // sentries, mechs, bolts, the focus meter (enemies.js)
  return st;
}
// The gun in your hands: the bay's, or your sidearm if it's out.
const activeGun = st => st.gun || (st.side && st.side.out ? st.side : null);
// H: the sidearm back in its holster (not mid-drill or mid-fumble).
// Sprint with the bay gun: you drop it (user 2026-12-07: "bay gun is a bonus to be grabbed too if desired, sprint to drop"); it's
// back where it lay, to grab again. Not mid-drill, not in range mode (there it's the only gun).
function stageDropGun(st) {
  if (!st.gun || st.mode === "range" || st.gun.drill || st.t < st.gun.lockUntil) return false;
  st.gun = null;
  st.events.push({ kind: "dropGun" });
  return true;
}
function stageHolster(st) {
  const g = st.side;
  if (st.gun || !g || !g.out || g.drill || st.t < g.lockUntil) return false;
  g.out = false;
  st.events.push({ kind: "holster" });
  return true;
}
// Click with nothing in hand: the sidearm comes out (this click draws, the next fires).
function stageDraw(st) {
  if (st.gun || !st.side || st.side.out || !st.running || st.done) return false;
  st.side.out = true;
  st.events.push({ kind: "draw" });
  return true;
}

// ----------------------------------------------------------------------------- security gates
// A gate's question now (null if it's open): drawn from content.gates as the gate needs one.
function gateQuestion(st, g) {
  const gs = st.gates[g];
  if (!gs || gs.open) return null;
  const pool = st.content.gates || [];
  if (!gs.q && pool.length) gs.q = pool[st.gq++ % pool.length];
  return gs.q;
}
const gateLocked = (st, g) => st.t < st.gates[g].lockUntil;
// Searchlights (pure; main.js calls it each tick with the player): the pool sweeps the approach; stand in
// it SPOT_TIME s and it has you - the gate takes another lock, the light holds on you a while.
function lightAim(st, g) {
  const gs = st.gates[g], L = st.course.gates[g].light;
  return gs.at && st.t < gs.cool ? { x: gs.at.x, y: L.y, z: gs.at.z } : lightSpot(L, st.t);
}
function stageWatch(st, pl, dt) {
  if (!st.running || st.done) return;
  st.course.gates.forEach((G, g) => {
    const gs = st.gates[g];
    if (gs.open || gs.lightOut) return;
    if (st.t < gs.cool) { gs.at = { x: pl.pos.x, z: pl.pos.z }; return; }   // it has you: it follows you
    const p = lightAim(st, g), L = G.light;
    const lit = Math.hypot(pl.pos.x - p.x, pl.pos.z - p.z) < L.r && Math.abs(pl.pos.y - L.y) < 2.6;
    gs.seen = lit ? gs.seen + dt : Math.max(0, gs.seen - dt);
    if (gs.seen < CFG.SPOT_TIME) return;
    gs.seen = 0; gs.cool = st.t + 2.5; gs.at = { x: pl.pos.x, z: pl.pos.z };
    if (gs.extra < CFG.SPOT_MAX) { gs.extra++; gs.locks++; }
    st.events.push({ kind: "spotted", gate: g, locks: gs.locks });
  });
}

const currentBay = st => st.course.positions[st.bay];
const nextDrill = st => st.content.drills[st.drillN++ % st.content.drills.length];

// A bay's plate indices left to right as seen from the shooting box (bay.face: box -> range; your right is
// (-face.z, face.x), e.g. facing +x your right is +z).
function platesLeftToRight(bay) {
  const f = bay.face || { x: bay.side, z: 0 }, r = { x: -f.z, z: f.x };
  return bay.plates.map((p, i) => i).sort((a, b) => (bay.plates[a].x - bay.plates[b].x) * r.x + (bay.plates[a].z - bay.plates[b].z) * r.z);
}
// Where a ray crosses a plate's plane: { t, y, lat (along the face, from its centre) }, or null if it runs along it.
function plateCross(p, o, d) {
  const nx = p.nx, nz = p.nz || 0, den = d.x * nx + d.z * nz;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((p.x - o.x) * nx + (p.z - o.z) * nz) / den;
  const hx = o.x + d.x * t, hz = o.z + d.z * t;
  return { t, y: o.y + d.y * t, lat: (hx - p.x) * -nz + (hz - p.z) * nx };
}

// The stage brief for a bay (user 2026-12-01: "see ahead of time the 3 questions, and where the answers
// are"): its questions in order, each with its options laid out as the plates stand.
function bayBrief(st, b) {
  const bay = st.course.positions[b], order = platesLeftToRight(bay);
  return st.content.bays[b].questions.map((q, qi) => ({
    prompt: q.prompt, sub: q.sub, kind: q.kind || "pick",
    state: b < st.bay || st.done || (b === st.bay && qi < st.qi[b]) ? "done" : b === st.bay && qi === st.qi[b] ? "now" : "next",
    slots: order.map(i => ({ text: q.options[i].text, band: bay.plates[i].band, need: bay.plates[i].need })),
  }));
}

// The question a bay's plates show right now (null once the bay is cleared or not reached yet).
function bayQuestion(st, b) {
  if (b !== st.bay || st.done) return null;
  return st.content.bays[b].questions[st.qi[b]] || null;
}

function stageTick(st, dt) {
  if (st.done || st.briefing) return;
  if (!st.running) {
    st.countdown -= dt;
    if (st.countdown <= 0) { st.running = true; st.events.push({ kind: "beep" }); }
    return;
  }
  st.t += dt;
}

// Range mode: off the briefing, into the box with a loaded pistol; the clock starts at the beep.
function stageRangeGo(st) {
  if (!st.briefing || st.done) return false;
  st.briefing = false;
  st.running = false;
  st.countdown = 1.2;
  st.gun = createGun(bayGun(st, st.bay));
  st.gun.mag = gunCap(st.gun) - 1; st.gun.chamber = true;   // made ready
  st.events.push({ kind: "spawn", bay: st.bay });
  return true;
}

// E near the current bay's table.
function stagePickup(st, pl) {
  if (!st.running || st.done || st.gun) return false;
  const tb = currentBay(st).table;
  if (Math.hypot(pl.pos.x - tb.x, pl.pos.z - tb.z) > CFG.PICKUP_RANGE || Math.abs(pl.pos.y - (tb.y - 0.9)) > 1.5) return false;
  if (st.side) st.side.out = false;               // holster: both hands for the bay's gun
  st.gun = createGun(bayGun(st, st.bay));
  startDrill(st.gun, "ready", nextDrill(st), st.rng, st.t);
  st.bt = CFG.BT_TIME;
  st.events.push({ kind: "pickup" });
  return true;
}

function stageDrillKey(st, slot) {
  const gun = activeGun(st);
  if (!gun) return "ignored";
  const r = gunPick(gun, slot, st.t);
  if (r !== "ignored" && st.bt > 0) { st.bt = 0; st.events.push({ kind: "btEnd" }); }   // the first key ends bullet time
  if (r !== "ignored") st.events.push({ kind: r === "fumble" ? "fumble" : "manip", step: gun.anim && gun.anim.kind, done: r === "done" });
  return r;
}

function stageReload(st) {
  const gun = activeGun(st);
  if (!gun) return false;
  if (gun.oneMag) { st.events.push({ kind: "oneMag" }); return false; }   // the gantry rifle: one mag, make it count
  const ok = gunStartReload(gun, nextDrill(st), st.rng, st.t);
  if (ok) st.bt = CFG.BT_TIME;      // every reload gets bullet time (user 2026-12-06: "giving more bullet time means that people can actually slow down and read")
  return ok;
}

// Bullet time: how fast the world (and the clock) runs now, and the real-time countdown.
// The slowest of: the drill's bullet time, focus (right mouse), the mech finisher.
const stageTimeScale = st => Math.min(st.bt > 0 ? CFG.BT_SCALE : 1, st.focusOn ? CFG.FOCUS_SCALE : 1, st.qte ? CFG.QTE_SCALE : 1);
function stageBulletTime(st, realDt) {
  if (!(st.bt > 0)) return;
  st.bt = Math.max(0, st.bt - realDt);
  if (st.bt === 0) st.events.push({ kind: "btEnd" });
}

// What a ray hits first: one of the current bay's live plates, or the course (a box), or nothing.
function stageRay(st, o, d) {
  let best = { t: Infinity, what: "none" };
  for (const b of st.course.boxes) {
    let t0 = 0, t1 = 400, ok = true;
    for (let a = 0; a < 3 && ok; a++) {
      const oa = [o.x, o.y, o.z][a], da = [d.x, d.y, d.z][a];
      if (Math.abs(da) < 1e-9) { if (oa < b.min[a] || oa > b.max[a]) ok = false; continue; }
      let ta = (b.min[a] - oa) / da, tb = (b.max[a] - oa) / da;
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      if (t0 > t1) ok = false;
    }
    if (ok && t0 < best.t) best = { t: t0, what: "box" };
  }
  const bay = st.course.positions[st.bay];
  if (bay && !st.done) bay.plates.forEach((p, i) => {
    const c = plateCross(p, o, d);
    if (!c || c.t <= 0 || c.t >= best.t) return;
    if (Math.abs(c.y - p.y) <= p.h / 2 && Math.abs(c.lat) <= p.w / 2) best = { t: c.t, what: "plate", plate: i };
  });
  (st.course.gates || []).forEach((G, g) => {
    const gs = st.gates[g];
    if (!gs || gs.open || st.done) return;
    G.panels.forEach((p, i) => {
      const c = plateCross(p, o, d);
      if (!c || c.t <= 0 || c.t >= best.t || c.t > CFG.GATE_RANGE) return;
      if (Math.abs(c.y - p.y) <= p.h / 2 && Math.abs(c.lat) <= p.w / 2) best = { t: c.t, what: "panel", gate: g, panel: i };
    });
    if (!gs.lightOut) {   // the lamp: a ball of 0.55 m
      const L = G.light.lamp, v = { x: L.x - o.x, y: L.y - o.y, z: L.z - o.z }, tc = v.x * d.x + v.y * d.y + v.z * d.z;
      if (tc > 0 && tc < best.t && v.x * v.x + v.y * v.y + v.z * v.z - tc * tc < 0.55 * 0.55) best = { t: tc, what: "lamp", gate: g };
    }
  });
  (st.course.bridges || []).forEach((T, b) => {
    const ts = st.tfs && st.tfs[b];
    if (!ts || ts.done || !ts.q || st.done) return;
    T.panels.forEach((p, i) => {
      const c = plateCross(p, o, d);
      if (!c || c.t <= 0 || c.t >= best.t || c.t > CFG.GATE_RANGE) return;
      if (Math.abs(c.y - p.y) <= p.h / 2 && Math.abs(c.lat) <= p.w / 2) best = { t: c.t, what: "tf", bridge: b, panel: i };
    });
  });
  const dr = droneRay(st, o, d, best.t);
  if (dr) best = dr;
  const er = enemyRay(st, o, d, best.t);
  if (er) best = er;
  const fr = foeRay(st, o, d, best.t);
  if (fr) best = fr;
  if (best.what !== "none") best.point = { x: o.x + d.x * best.t, y: o.y + d.y * best.t, z: o.z + d.z * best.t };
  return best;
}

// Bullet magnetism (Destiny's word): a shot that just misses a live plate - within `angle` of it - is
// bent onto the plate nearest the crosshair, if that plate is in clear sight. It helps the hand, never
// the head: it bends to the NEAREST plate, not the right one.
function magnetRay(st, o, d, angle) {
  const bay = st.course.positions[st.bay];
  if (!bay || st.done) return null;
  let best = null;
  bay.plates.forEach((p, i) => {
    if (st.dead[st.bay][i]) return;
    const c = plateCross(p, o, d);
    if (!c || c.t <= 0) return;
    // The point of the plate (inset a little) closest to where the ray crosses its plane.
    const y = Math.max(p.y - p.h * 0.47, Math.min(p.y + p.h * 0.47, c.y));
    const lat = Math.max(-p.w * 0.47, Math.min(p.w * 0.47, c.lat)), nz = p.nz || 0;
    const v = { x: p.x - nz * lat - o.x, y: y - o.y, z: p.z + p.nx * lat - o.z }, l = Math.hypot(v.x, v.y, v.z);
    const a = Math.acos(Math.min(1, (v.x * d.x + v.y * d.y + v.z * d.z) / l));
    if (a > angle || (best && a >= best.a)) return;
    const nd = { x: v.x / l, y: v.y / l, z: v.z / l }, r = stageRay(st, o, nd);
    if (r.what === "plate" && r.plate === i) best = { a, r: { ...r, magnet: true } };
  });
  return best && best.r;
}

// The shotgun's spread (user 2026-12-10: "it just blows up whatever it shoots ... you don't have to aim as hard"): if the
// middle of the pattern doesn't hit an enemy, the pellets round it can (two rings, SHOTGUN_CONE rad; inner ring first), out
// to SHOTGUN_REACH m. Only things that die to it: sentries, drones, the plain foes, the Bulwark's shield and core - never an
// answer (a mech's plate, a shield drone's True/False, bay steel), which you still have to pick.
const shotgunWants = r => r.what === "sentry" || r.what === "drone" || r.what === "mechCore" || (r.what === "mechBody" && r.shield) || (r.what === "foe" && !(r.part >= 0));
function shotgunSpread(st, o, d, r) {
  if (shotgunWants(r) || !(r.what === "none" || r.what === "box" || r.what === "mechBody")) return r;   // a hit on an answer stays put
  const up = Math.abs(d.y) < 0.95 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
  const cr = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
  const nz = v => { const l = Math.hypot(v.x, v.y, v.z); return { x: v.x / l, y: v.y / l, z: v.z / l }; };
  const u = nz(cr(d, up)), w = cr(u, d);
  for (const [ang, n] of [[CFG.SHOTGUN_CONE * 0.5, 6], [CFG.SHOTGUN_CONE, 10]]) {
    let best = null;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, c = Math.cos(a) * ang, s = Math.sin(a) * ang;
      const p = stageRay(st, o, nz({ x: d.x + u.x * c + w.x * s, y: d.y + u.y * c + w.y * s, z: d.z + u.z * c + w.z * s }));
      if (shotgunWants(p) && p.t <= CFG.SHOTGUN_REACH && (!best || p.t < best.t)) best = p;
    }
    if (best) return best;
  }
  return r;
}

// The trigger pulled with the ray the bullet flies along. opts.inBox: are the shooter's feet in the
// shooting box (hits only count from there); opts.magnet: the magnetism angle.
// Returns { fired, hit: "right" | "wrong" | "dead" | "outside" | "box" | "none", plate, point, magnet }.
function stageShot(st, o, d, opts = {}) {
  if (!st.running || st.done) return { fired: false };
  const gun = activeGun(st);
  if (!gun) return stageDraw(st) ? { fired: false, result: "draw" } : { fired: false };
  const f = gunFire(gun, st.t);
  st.events.push({ kind: f });
  if (f !== "fired") return { fired: false, result: f };
  let r = stageRay(st, o, d);
  const shotgun = !!(gun.spec && gun.spec.name === "shotgun");
  if (shotgun) r = shotgunSpread(st, o, d, r);
  if (r.what !== "plate" && r.what !== "panel" && r.what !== "tf" && r.what !== "lamp" && r.what !== "drone" && !/^(sentry|mech|foe)/.test(r.what) && opts.magnet && st.gun) r = magnetRay(st, o, d, opts.magnet) || r;
  const out = { fired: true, hit: r.what, plate: r.plate, point: r.point, bay: st.bay, magnet: !!r.magnet, gate: r.gate, panel: r.panel };
  if (r.what === "panel") return gateShot(st, r, out);
  if (r.what === "tf") return tfShot(st, r, out);
  if (shotgun && r.what === "sentry") st.sentries[r.sentry].hp = 1;                       // the shotgun: whatever it hits goes
  if (shotgun && r.what === "foe" && st.foes[r.foe].kind === "marksman") st.foes[r.foe].hp = 1;
  if (r.what === "sentry") return sentryShot(st, r, out);
  if (r.what === "foe") return foeShot(st, r, out);
  if (r.what === "mech") return mechShot(st, r, out);
  if (r.what === "mechBody" && shotgun && r.shield) { out.shotgun = true; return bulwarkCoreShot(st, r, out); }   // and it breaks the Bulwark's shield anywhere on it
  if (r.what === "mechBody") { out.mech = r.mech; return out; }
  if (r.what === "mechCore") return bulwarkCoreShot(st, r, out);
  if (r.what === "drone") { const dr = st.drones[r.drone]; dr.alive = false; focusGain(st, "drone"); st.events.push({ kind: "droneDown", x: dr.x, y: dr.y, z: dr.z, what: dr.kind }); return out; }
  if (r.what === "lamp") { st.gates[r.gate].lightOut = true; st.events.push({ kind: "lightOut", gate: r.gate }); return out; }
  if (r.what !== "plate") return out;
  if (gun !== st.gun && st.mode === "range") { out.hit = "sidearm"; return out; }   // range mode: the bay's gun (on a course any gun will do: the bay gun's a bonus, user 2026-12-07)
  if ((CFG.BOX_RULE || st.mode === "range") && opts.inBox === false) { out.hit = "outside"; return out; }   // the box rule: range mode only since the security bays (2026-12-07)
  const b = st.bay, q = bayQuestion(st, b);
  if (st.dead[b][r.plate]) { out.hit = "dead"; return out; }
  const opt = q.options[r.plate];
  let entry = st.log.find(e => e.id === q.id);
  if (!entry) st.log.push(entry = { id: q.id, prompt: q.prompt, sub: q.sub, answer: q.answer, ref: q.ref, note: q.note, wrong: [], bay: b });
  if (q.kind === "order") {
    // An order question: the plates go down first to last. The next one in order drops and shows its
    // number; one out of order is +PENALTY_WRONG s and stays up (you still need it).
    if (opt.order !== st.seq) {
      out.hit = "wrong";
      st.penalties += CFG.PENALTY_WRONG;
      entry.wrong.push(opt.text);
      st.events.push({ kind: "wrong", plate: r.plate });
      return out;
    }
    st.dead[b][r.plate] = true;
    st.seq++;
    if (st.seq < q.options.length) { out.hit = "step"; out.n = st.seq; st.events.push({ kind: "step", plate: r.plate, bay: b, n: st.seq }); return out; }
    st.seq = 0;
  } else if (!opt.ok) {
    out.hit = "wrong";
    st.dead[b][r.plate] = true;
    st.penalties += CFG.PENALTY_WRONG;
    entry.wrong.push(opt.text);
    st.events.push({ kind: "wrong", plate: r.plate });
    return out;
  } else if (++st.hits < hitsNeeded(st, b)) {
    // The right plate of a pick question takes the bay gun's hits (pistol 3, rifle 2, shotgun 1): it rings and stays up till the last.
    out.hit = "hit"; out.n = st.hits;
    st.events.push({ kind: "hit", plate: r.plate, bay: b, n: st.hits });
    return out;
  }
  st.hits = 0;
  out.hit = "right";
  entry.ok = true;
  entry.at = st.t;
  st.events.push({ kind: "right", plate: r.plate, bay: b });
  st.qi[b]++;
  st.dead[b] = [false, false, false, false];
  if (st.qi[b] >= st.content.bays[b].questions.length) {
    st.gun = null;                                  // unload, show clear, leave it on the table
    st.events.push({ kind: "bay", bay: b });
    if (b + 1 >= st.course.positions.length) { st.done = true; st.running = false; st.events.push({ kind: "done" }); }
    else {
      st.bay = b + 1;
      if (st.mode === "range") { st.running = false; st.briefing = true; }   // the next bay's briefing, clock stopped
    }
  }
  return out;
}

// A shot on a gate's breaker. Right: that lock breaks (the gate opens when its locks are gone, else the next
// question comes up). Wrong: all four lock for GATE_LOCK s and that breaker stays dead. No time penalty - the
// wait is the penalty (user 2026-12-04: "if you don't hit it right, then you have to survive 5 extra seconds").
// A true/false plate (panel 0 = TRUE, 1 = FALSE). Right: the bridge goes out. Wrong: it never comes - the pit
// and the ladder. Either way it's in the review log.
function tfShot(st, r, out) {
  const ts = st.tfs[r.bridge], q = ts.q, said = r.panel === 0;
  ts.done = true; ts.ok = said === q.ok;
  st.log.push({ id: q.id, prompt: q.prompt + " — " + q.claim, sub: "True or false", answer: q.ok ? "True" : "False", ref: q.ref, note: q.note || "", wrong: ts.ok ? [] : [said ? "True" : "False"], ok: ts.ok, at: st.t, tf: r.bridge });
  st.events.push({ kind: ts.ok ? "bridgeOpen" : "bridgeLost", bridge: r.bridge, panel: r.panel });
  out.bridge = r.bridge;
  out.hit = ts.ok ? "tfRight" : "tfWrong";
  return out;
}
function gateShot(st, r, out) {
  const g = r.gate, gs = st.gates[g], q = gateQuestion(st, g);
  if (!q) { out.hit = "none"; return out; }
  if (gateLocked(st, g)) { out.hit = "locked"; return out; }
  if (gs.dead[r.panel]) { out.hit = "dead"; return out; }
  let entry = st.log.find(e => e.id === q.id);
  if (!entry) st.log.push(entry = { id: q.id, prompt: q.prompt, sub: q.sub, answer: q.answer, ref: q.ref, note: q.note, wrong: [], gate: g });
  const opt = q.options[r.panel];
  if (!opt.ok) {
    gs.dead[r.panel] = true;
    gs.lockUntil = st.t + CFG.GATE_LOCK;
    entry.wrong.push(opt.text);
    st.events.push({ kind: "lockout", gate: g, panel: r.panel });
    launchSecurity(st, g);                       // and two security drones come for you
    out.hit = "lockout";
    return out;
  }
  entry.ok = true; entry.at = st.t;
  gs.locks--;
  gs.q = null; gs.dead = [false, false, false, false];
  if (gs.locks <= 0) { gs.open = true; st.events.push({ kind: "gateOpen", gate: g, panel: r.panel }); out.hit = "open"; }
  else { gateQuestion(st, g); st.events.push({ kind: "gateNext", gate: g, panel: r.panel, locks: gs.locks }); out.hit = "breaker"; }
  return out;
}
