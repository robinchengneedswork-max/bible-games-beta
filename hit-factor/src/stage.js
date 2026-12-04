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
function createStage(course, content, seed = 1, opts = {}) {
  const range = opts.mode === "range";
  return {
    course, content, rng: mulberry(seed ^ 0x2545f491), mode: range ? "range" : "course", briefing: range,
    countdown: 3, t: 0, running: false, done: false,
    bay: 0, qi: content.bays.map(() => 0), dead: content.bays.map(() => [false, false, false, false]),
    gun: null, drillN: 0, seq: 0, hits: 0, penalties: 0, falls: 0, log: [], events: [],
  };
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
  st.gun = createGun();
  st.gun.mag = CFG.MAG - 1; st.gun.chamber = true;          // made ready
  st.events.push({ kind: "spawn", bay: st.bay });
  return true;
}

// E near the current bay's table.
function stagePickup(st, pl) {
  if (!st.running || st.done || st.gun) return false;
  const tb = currentBay(st).table;
  if (Math.hypot(pl.pos.x - tb.x, pl.pos.z - tb.z) > CFG.PICKUP_RANGE || Math.abs(pl.pos.y - (tb.y - 0.9)) > 1.5) return false;
  st.gun = createGun();
  startDrill(st.gun, "ready", nextDrill(st), st.rng, st.t);
  st.bt = CFG.BT_TIME;
  st.events.push({ kind: "pickup" });
  return true;
}

function stageDrillKey(st, slot) {
  if (!st.gun) return "ignored";
  const r = gunPick(st.gun, slot, st.t);
  if (r !== "ignored" && st.bt > 0) { st.bt = 0; st.events.push({ kind: "btEnd" }); }   // the first key ends bullet time
  if (r !== "ignored") st.events.push({ kind: r === "fumble" ? "fumble" : "manip", step: st.gun.anim && st.gun.anim.kind, done: r === "done" });
  return r;
}

function stageReload(st) {
  if (!st.gun) return false;
  const empty = !st.gun.chamber;
  const ok = gunStartReload(st.gun, nextDrill(st), st.rng, st.t);
  if (ok && empty) st.bt = CFG.BT_TIME;      // a reload by choice gets no bullet time
  return ok;
}

// Bullet time: how fast the world (and the clock) runs now, and the real-time countdown.
const stageTimeScale = st => (st.bt > 0 ? CFG.BT_SCALE : 1);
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

// The trigger pulled with the ray the bullet flies along. opts.inBox: are the shooter's feet in the
// shooting box (hits only count from there); opts.magnet: the magnetism angle.
// Returns { fired, hit: "right" | "wrong" | "dead" | "outside" | "box" | "none", plate, point, magnet }.
function stageShot(st, o, d, opts = {}) {
  if (!st.gun || !st.running || st.done) return { fired: false };
  const f = gunFire(st.gun, st.t);
  st.events.push({ kind: f });
  if (f !== "fired") return { fired: false, result: f };
  let r = stageRay(st, o, d);
  if (r.what !== "plate" && opts.magnet) r = magnetRay(st, o, d, opts.magnet) || r;
  const out = { fired: true, hit: r.what, plate: r.plate, point: r.point, bay: st.bay, magnet: !!r.magnet };
  if (r.what !== "plate") return out;
  if (opts.inBox === false) { out.hit = "outside"; return out; }   // steel only counts from the box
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
  } else if (++st.hits < CFG.HITS_RIGHT) {
    // The right plate of a pick question takes HITS_RIGHT hits: it rings and stays up till the last.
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
