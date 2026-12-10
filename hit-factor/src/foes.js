// foes.js — sprint "vocab" block 2, enemies (user 2026-12-09; audit: every fight stays a question, cover and routing matter).
// Pure, vm-tested. world.js lays them (course.foes, from the Dev tour's set pieces: "lasers", "shields", "rushers", "marksman");
// enemies.js ticks them with the rest (foesTick), stage.js's ray and shot see them (foeRay / foeShot), render.js draws them.
//
//   grid      a laser fence across the roof, flicking between a LOW band (jump it) and a HIGH band (slide under it), with a
//             short gap between. Touch it = shot down. Its emitter carries a claim, TRUE / FALSE plates: the right one kills
//             the fence for good; the wrong one, it locks out GRID_LOCK s (keep timing it).
//   shield    a hovering gun drone behind a two-part shield, TRUE on your left / FALSE on your right (as the bridges), turning to you. While shielded it
//             tracks you and fires like a sentry. The right half drops the shield; then any hit downs it. Wrong half: it fires
//             at once and that half goes dark.
//   rusher    a small ground bot asleep at the far end of a yard; within RUSH_WAKE it runs at you (faster than a walk, slower
//             than a sprint) and stuns on contact (the drone zap: speed halved, static). One shot or the knife.
//   marksman  a corp marksman drone hanging far off the side of a long roof: a glint, a long tracking laser (MARK_CHARGE), the
//             lock, then one fast bolt. Low walls on the roof: get behind one and it loses you. Two hits down it.
//   escort    (sprint "tour", user 2026-12-09: "you should be able to shoot on it ... maybe drones shoot you on zip lines") a
//             drone hovering beside a zipline. Wakes as you come up to the cable; tracks, locks, fires. On a cable you can't
//             dodge: shoot it first. A hit only ZAPS (static, the ride slows) - the zipline is a breather. One hit downs it.
const FOE = {
  GRID_LOW: 1.4, GRID_HIGH: 1.4, GRID_GAP: 0.35, GRID_LOCK: 4,
  SHIELD_RANGE: 22, SHIELD_CHARGE: 0.8, SHIELD_COOL: 1.8, SHIELD_TURN: 2.2,
  RUSH_WAKE: 22, RUSH_WAKE_AT: 6, RUSH_SPEED: 7.2, RUSH_ACC: 18, RUSH_R: 0.8,
  ESC_WAKE: 16, ESC_RANGE: 40, ESC_CHARGE: 0.9, ESC_COOL: 1.6,
  MARK_RANGE: 90, MARK_CHARGE: 1.4, MARK_LOCK: 0.45, MARK_COOL: 2.2, MARK_BOLT: 150, MARK_HP: 2,
};

function createFoes(st) {
  const c = st.course, tf = (st.content && st.content.tf) || [];
  let k = (c.bridges || []).length;                         // claims after the true/false bridges' own
  const claim = () => (tf.length ? tf[k++ % tf.length] : null);
  st.foes = (c.foes || []).map(f => {
    if (f.kind === "grid") return { f, kind: "grid", on: true, q: claim(), done: false, lockUntil: -1, dead: [false, false] };
    if (f.kind === "shield") return { f, kind: "shield", alive: true, shield: true, q: claim(), dead: [false, false], charge: 0, cool: 0, lockAt: 0, lockPt: null, aim: null, sees: false, los: 0,
      near: nearBoxes(c.boxes, f, FOE.SHIELD_RANGE + 2), ph: (f.x * 7.1 + f.z) % 6.28, face: { x: f.n.x, z: f.n.z } };
    if (f.kind === "escort") return { f, kind: "escort", alive: true, awake: false, charge: 0, cool: 0, lockAt: 0, lockPt: null, aim: null, sees: false, los: 0, ph: (f.x * 3.3 + f.z) % 6.28,
      near: nearBoxes(c.boxes, f, FOE.ESC_RANGE) };
    if (f.kind === "rusher") return { f, kind: "rusher", alive: true, awake: false, x: f.x, y: f.y, z: f.z, vx: 0, vz: 0, step: 0 };
    return { f, kind: "marksman", alive: true, hp: FOE.MARK_HP, charge: 0, cool: 0, lockAt: 0, lockPt: null, aim: null, sees: false, los: 0, glint: false,
      near: nearBoxes(c.boxes, f, FOE.MARK_RANGE) };
  });
  for (const F of st.foes) if (F.f.mech) { F.held = true; F.alive = false; }   // a mech's: in once it wakes (foesTick)
}

// Where the grid's band is right now: "low" | "high" | null (the gap), from the stage clock.
function gridBand(t) {
  const T = FOE.GRID_LOW + FOE.GRID_HIGH + 2 * FOE.GRID_GAP, p = ((t % T) + T) % T;
  if (p < FOE.GRID_LOW) return "low";
  if (p < FOE.GRID_LOW + FOE.GRID_GAP) return null;
  if (p < FOE.GRID_LOW + FOE.GRID_GAP + FOE.GRID_HIGH) return "high";
  return null;
}
// The band's box (world), or null.
function gridBox(G, band) {
  const f = G.f, lo = band === "low" ? [0.15, 0.85] : [1.1, 2.7], hw = f.w / 2, t = 0.06;
  const ax = Math.abs(f.d.x) > 0.5;   // the fence runs across the heading
  return ax ? { min: [f.x - t, f.y + lo[0], f.z - hw], max: [f.x + t, f.y + lo[1], f.z + hw] }
    : { min: [f.x - hw, f.y + lo[0], f.z - t], max: [f.x + hw, f.y + lo[1], f.z + t] };
}

// A sentry-style gun: track (with a lag), charge, lock where you're going, fire. Shared by the shield drone and the marksman.
function foeGun(st, S, from, pl, dt, range, charge, lock, cool, speed) {
  const head = headPt(pl), d = near3(from, head);
  if (d > range) { S.sees = false; if (!(S.lockAt > 0)) { S.charge = 0; S.aim = null; return; } }
  if ((S.los -= dt) <= 0) { S.los = 0.05; S.sees = !segBlocked(from, head, S.near); }
  if (!S.sees && !(S.lockAt > 0)) { S.charge = Math.max(0, S.charge - dt * 2); if (!S.charge) S.aim = null; return; }
  if (!S.aim) S.aim = { ...head };
  const k = Math.min(1, dt * 5);
  S.aim.x += (head.x - S.aim.x) * k; S.aim.y += (head.y - S.aim.y) * k; S.aim.z += (head.z - S.aim.z) * k;
  if (S.lockAt > 0) {
    if (st.t >= S.lockAt) { const b = fireBolt(st, from, S.lockPt, S.kind); if (speed) { const l = Math.hypot(b.vx, b.vy, b.vz); b.vx *= speed / l; b.vy *= speed / l; b.vz *= speed / l; } S.lockAt = 0; S.lockPt = null; S.cool = st.t + cool; }
    return;
  }
  if (st.t < S.cool) return;
  if (S.charge === 0) st.events.push({ kind: S.kind === "marksman" ? "glint" : "sentryTell", x: from.x, y: from.y, z: from.z });
  S.charge += dt;
  if (S.charge >= charge) {
    S.charge = 0; S.lockAt = st.t + lock; S.lockPt = leadAt(from, pl, lock, speed || CFG.BOLT_SPEED);   // (the flight time was counted twice: it led you too far)
    st.events.push({ kind: "lock", x: from.x, y: from.y, z: from.z });
  }
}
const foeAt = F => F.kind === "rusher" ? { x: F.x, y: F.y + 0.6, z: F.z } : F.kind === "shield" || F.kind === "escort" ? { x: F.f.x, y: F.f.y + Math.sin(F.ph) * 0.25, z: F.f.z } : { x: F.f.x, y: F.f.y, z: F.f.z };

function foesTick(st, pl, dt) {
  // The foundry's molten metal: in it = shot down (back to the checkpoint).
  if (!st.lava) st.lava = st.course.boxes.filter(b => b.kind === "lava");
  if (!st.bot && !(st.t < st.safeUntil)) for (const b of st.lava) {
    if (pl.pos.x > b.min[0] && pl.pos.x < b.max[0] && pl.pos.z > b.min[2] && pl.pos.z < b.max[2] && pl.pos.y < b.max[1] + 0.3) {
      st.events.push({ kind: "lava" });
      shotDown(st, pl, { x: pl.pos.x, y: pl.pos.y, z: pl.pos.z, who: "lava" });
      break;
    }
  }
  if (!st.foes) return;
  for (const F of st.foes) {
    if (F.held) {                       // a mech's brood / its drones: in once it's woken (+ after s); never for the bot
      const ms = (st.mechs || []).find(x => x.m === F.f.mech);
      if (st.bot || !ms || ms.phase !== "fight" || st.t < (ms.wokeAt || 0) + F.f.after) continue;
      F.held = false; F.alive = true;
      if (F.kind === "rusher") { F.x = ms.pos.x; F.z = ms.pos.z; F.y = F.f.y; F.awake = true; }
      st.events.push({ kind: F.kind === "rusher" ? "brood" : "droneIn", ...foeAt(F) });
      continue;
    }
    if (F.kind === "grid") {
      if (!F.on || st.bot) continue;
      const band = gridBand(st.t);
      if (!band || st.t < st.safeUntil) continue;
      const b = gridBox(F, band), H = CFG.HALF;
      if (pl.pos.x + H > b.min[0] && pl.pos.x - H < b.max[0] && pl.pos.z + H > b.min[2] && pl.pos.z - H < b.max[2] && pl.pos.y + pl.h > b.min[1] && pl.pos.y < b.max[1]) {
        st.events.push({ kind: "gridHit", foe: st.foes.indexOf(F) });
        shotDown(st, pl, { x: pl.pos.x, y: pl.pos.y + 1, z: pl.pos.z, who: "grid" });
      }
      continue;
    }
    if (!F.alive) continue;
    if (F.kind === "shield") {
      F.ph += dt * 1.7;
      // It turns its shield to you (user 2026-12-09: "it's not rendered facing the player"), at SHIELD_TURN rad/s: circle it fast
      // enough and you get round the shield.
      if (!st.bot) { const at = foeAt(F), dx = pl.pos.x - at.x, dz = pl.pos.z - at.z, d = Math.hypot(dx, dz);
        if (d > 0.5 && d < FOE.SHIELD_RANGE + 8) {
          const want = Math.atan2(dx / d, dz / d), cur = Math.atan2(F.face.x, F.face.z);
          let da = want - cur; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
          const a = cur + Math.max(-FOE.SHIELD_TURN * dt, Math.min(FOE.SHIELD_TURN * dt, da));
          F.face.x = Math.sin(a); F.face.z = Math.cos(a);
        } }
      if (!st.bot) foeGun(st, F, foeAt(F), pl, dt, FOE.SHIELD_RANGE, FOE.SHIELD_CHARGE, CFG.LOCK_TIME, FOE.SHIELD_COOL);
    } else if (F.kind === "escort") {
      F.ph += dt * 2.1;
      if (st.bot) continue;
      if (!F.awake) { const w = F.f.wake; if (Math.hypot(pl.pos.x - w.x, pl.pos.z - w.z) < FOE.ESC_WAKE && Math.abs(pl.pos.y - w.y) < 4) { F.awake = true; F.cool = st.t + 0.4; st.events.push({ kind: "rusherWake", ...foeAt(F) }); } continue; }
      foeGun(st, F, foeAt(F), pl, dt, FOE.ESC_RANGE, FOE.ESC_CHARGE, CFG.LOCK_TIME, FOE.ESC_COOL);
    } else if (F.kind === "marksman") {
      if (!st.bot) foeGun(st, F, foeAt(F), pl, dt, FOE.MARK_RANGE, FOE.MARK_CHARGE, FOE.MARK_LOCK, FOE.MARK_COOL, FOE.MARK_BOLT);
    } else {                                                                        // rusher
      const dx = pl.pos.x - F.x, dz = pl.pos.z - F.z, d = Math.hypot(dx, dz);
      const w = F.f.wake;   // a wake point (the skylight room's: once you're over the vault), else: within RUSH_WAKE
      if (!F.awake) { if ((w ? Math.hypot(pl.pos.x - w.x, pl.pos.z - w.z) < FOE.RUSH_WAKE_AT && Math.abs(pl.pos.y - w.y) < 4 : d < FOE.RUSH_WAKE && Math.abs(pl.pos.y - F.y) < 3) && !st.bot) { F.awake = true; st.events.push({ kind: "rusherWake", x: F.x, y: F.y, z: F.z }); } continue; }
      const tx = d > 0.01 ? dx / d * FOE.RUSH_SPEED : 0, tz = d > 0.01 ? dz / d * FOE.RUSH_SPEED : 0, a = Math.min(1, FOE.RUSH_ACC * dt / FOE.RUSH_SPEED);
      F.vx += (tx - F.vx) * a; F.vz += (tz - F.vz) * a;
      const b = F.f.deck;                                                           // stays on its roof
      F.x = Math.max(b.min[0] + 0.4, Math.min(b.max[0] - 0.4, F.x + F.vx * dt));
      F.z = Math.max(b.min[2] + 0.4, Math.min(b.max[2] - 0.4, F.z + F.vz * dt));
      F.step += Math.hypot(F.vx, F.vz) * dt;
      if (d < FOE.RUSH_R && Math.abs(pl.pos.y - F.y) < 1.5) {
        F.alive = false;
        zapPlayer(st, pl, { x: F.x, y: F.y + 0.6, z: F.z });
        st.events.push({ kind: "rusherHit", x: F.x, y: F.y, z: F.z });
      }
    }
  }
}

// What a ray hits first: a grid's emitter plate, a shield half, a drone / rusher body.
function foeRay(st, o, d, tMax) {
  let best = null;
  const ball = (p, r, extra) => {
    const v = { x: p.x - o.x, y: p.y - o.y, z: p.z - o.z }, tc = v.x * d.x + v.y * d.y + v.z * d.z;
    if (tc <= 0 || tc >= (best ? best.t : tMax)) return;
    if (v.x * v.x + v.y * v.y + v.z * v.z - tc * tc < r * r) best = { t: tc, what: "foe", ...extra };
  };
  (st.foes || []).forEach((F, i) => {
    if (F.kind === "grid") {
      if (!F.on || !F.q) return;
      F.f.panels.forEach((p, k) => {
        const c = plateCross(p, o, d);
        if (c && c.t > 0 && c.t < (best ? best.t : tMax) && Math.abs(c.y - p.y) <= p.h / 2 && Math.abs(c.lat) <= p.w / 2) best = { t: c.t, what: "foe", foe: i, part: k };
      });
      return;
    }
    if (!F.alive) return;
    const at = foeAt(F);
    if (F.kind === "shield" && F.shield) {                                        // the two halves stand a little in front of it
      const fx = F.face.x, fz = F.face.z, sx = -fz, sz = fx;                        // (sx, sz): your left as you face it - TRUE there,
      [1, -1].forEach((s, k) => ball({ x: at.x + fx * 0.55 + sx * s * 0.42, y: at.y, z: at.z + fz * 0.55 + sz * s * 0.42 }, 0.5, { foe: i, part: k }));
      return;
    }
    ball(at, F.kind === "rusher" ? 0.6 : F.kind === "marksman" ? 1.3 : F.kind === "escort" ? 0.8 : 0.55, { foe: i, part: -1 });
  });
  return best;
}
function foeShot(st, r, out) {
  const F = st.foes[r.foe];
  out.foe = r.foe;
  out.point = r.point || foeAt(F);
  if (F.kind === "grid" || (F.kind === "shield" && F.shield && r.part >= 0)) {
    const q = F.q;
    if (!q || (F.kind === "grid" && st.t < F.lockUntil) || F.dead[r.part]) { out.hit = "foeLocked"; return out; }
    const said = r.part === 0, ok = said === q.ok;
    if (!st.log.some(e => e.id === q.id && e.foe === r.foe)) st.log.push({ id: q.id, prompt: q.prompt + " — " + q.claim, sub: "True or false", answer: q.ok ? "True" : "False", ref: q.ref, note: q.note || "", wrong: [], ok: null, at: st.t, foe: r.foe });
    const entry = st.log.find(e => e.id === q.id && e.foe === r.foe);
    if (!ok) {
      F.dead[r.part] = true; entry.wrong.push(said ? "True" : "False"); entry.ok = false;
      if (F.kind === "grid") F.lockUntil = st.t + FOE.GRID_LOCK; else { F.charge = FOE.SHIELD_CHARGE; F.cool = 0; }   // it opens fire at once
      st.events.push({ kind: "foeWrong", foe: r.foe });
      out.hit = "foeWrong"; return out;
    }
    if (entry.ok === null) entry.ok = true;
    if (F.kind === "grid") { F.on = false; st.events.push({ kind: "gridDown", foe: r.foe }); out.hit = "gridDown"; }
    else { F.shield = false; st.events.push({ kind: "shieldDown", foe: r.foe }); out.hit = "shieldDown"; }
    return out;
  }
  if (F.kind === "marksman" && --F.hp > 0) { st.events.push({ kind: "foeHit", foe: r.foe }); out.hit = "foeHit"; return out; }
  F.alive = false;
  focusGain(st, F.kind === "rusher" ? "drone" : "sentry");
  st.events.push({ kind: "foeDown", foe: r.foe, what: F.kind, ...foeAt(F) });
  out.hit = "foeDown";
  return out;
}
// The bot never shoots: for its runs (and tests) the grids are off.
function foesOff(st) { for (const F of st.foes || []) if (F.kind === "grid") F.on = false; }

// ---- Block 3, mechs (variants of the warehouse mech: same fight, rounds, finisher; m.variant from world.js).
//   spider   low and wide on four legs, no arms. Its rounds are order lists: shoot the legs off in order. Fires from its head.
//   bulwark  the mech with a slab shield carried in front (on its left arm): from the front, shots stop on it. It turns slowly
//            (BULWARK_TURN): get round it, or above it on the gantry. Its left arm off = the shield drops.
//            Sprint "tour" (user 2026-12-09: "make the shield energy-based so you can see the answers through it, with a weak spot
//            in the middle that drops the shield temporarily"): the shield is a see-through energy pane; its CORE glows in the
//            middle of it - hit the core and the shield is down BULWARK_DROP s (then it comes back).
const SPIDER = { root: [0.95, 0.85], foot: [2.5, 2.2], knee: 1.5, hip: 1.45, low: 0.7 };
function spiderRig(ms) {
  const ph = (ms.walk || 0) * 3.2, mv = ms.moveK || 0, kn = Math.min(1, ms.kneel || 0), sg = ms.staggerK || 0;
  const hipY = SPIDER.hip + (SPIDER.low - SPIDER.hip) * kn - sg * 0.3;
  const limb = (sx, sz, off) => {
    const c = ph + off, lift = Math.max(0, Math.sin(c)) * 0.55 * mv, sw = Math.cos(c) * 0.45 * mv;
    const root = { x: sx * SPIDER.root[0], y: hipY, z: sz * SPIDER.root[1] };
    const foot = { x: sx * SPIDER.foot[0] * (1 + kn * 0.15), y: lift, z: sz * SPIDER.foot[1] + sw };
    const knee = { x: root.x + (foot.x - root.x) * 0.45, y: hipY + SPIDER.knee - kn * 0.6, z: root.z + (foot.z - root.z) * 0.45 };
    const v = { x: foot.x - knee.x, y: foot.y - knee.y, z: foot.z - knee.z }, n = Math.hypot(v.x, v.y, v.z) || 1;
    return { root, knee, foot, fo: { x: v.x / n, y: v.y / n, z: v.z / n } };
  };
  // Parts 0/1 (MECH_PARTS "arms") = its front legs, 2/3 its back legs; diagonal pairs step together.
  const A = [limb(MECH_PARTS[0].sx, 1, 0), limb(MECH_PARTS[1].sx, 1, Math.PI)], B = [limb(MECH_PARTS[2].sx, -1, Math.PI), limb(MECH_PARTS[3].sx, -1, 0)];
  return { hipY, spider: true,
    arms: A.map(l => ({ sh: l.root, elbow: l.knee, hand: l.foot, fo: l.fo })),
    legs: B.map(l => ({ hip: l.root, knee: l.knee, foot: l.foot })),
    chest: { x: 0, y: hipY + 0.25, z: -sg * 0.2 }, head: { x: 0, y: hipY + 0.55, z: 1.05 - sg * 0.3 } };
}
// The Bulwark's shield, in its frame (x right, y up, z front): a slab in front of it, while its left arm's armour is on.
const BULWARK_SHIELD = { x: 2.9, y0: 0.25, y1: 4.9, z0: 2.0, z1: 2.35 };   // (its gun arm, raised to fire, pokes out past it: a window)
const BULWARK_CORE = { y: 2.6, r: 0.5 }, BULWARK_DROP = 4.5;
const bulwarkShieldUp = ms => ms.m.variant === "bulwark" && ms.parts[0] && (ms.phase === "fight" || ms.phase === "idle") && !(ms.shieldOff > 0);
// The core: a ball on the shield's front face, in the middle. Where along the ray it's hit, or -1.
function bulwarkCoreAt(ms) { const f = mechFwd(ms); return { x: ms.pos.x + f.x * BULWARK_SHIELD.z1, y: ms.y + BULWARK_CORE.y, z: ms.pos.z + f.z * BULWARK_SHIELD.z1 }; }
function bulwarkCoreT(ms, o, d) {
  if (!ms.m || !bulwarkShieldUp(ms)) return -1;
  const c = bulwarkCoreAt(ms), v = { x: c.x - o.x, y: c.y - o.y, z: c.z - o.z }, tc = v.x * d.x + v.y * d.y + v.z * d.z;
  return tc > 0 && v.x * v.x + v.y * v.y + v.z * v.z - tc * tc < BULWARK_CORE.r * BULWARK_CORE.r ? tc : -1;
}
function bulwarkCoreShot(st, r, out) {
  const ms = st.mechs[r.mech];
  ms.shieldOff = BULWARK_DROP;
  st.events.push({ kind: "shieldDrop", mech: r.mech, shotgun: !!out.shotgun });
  out.mech = r.mech; out.hit = "coreHit";
  return out;
}
// Where along the ray (unit d from o) it meets the shield, or -1.
function bulwarkShieldT(ms, o, d) {
  if (!ms.m || !bulwarkShieldUp(ms)) return -1;
  const f = mechFwd(ms), r = mechRight(ms), S = BULWARK_SHIELD;
  const w = { x: o.x - ms.pos.x, z: o.z - ms.pos.z };
  const lo = [w.x * r.x + w.z * r.z, o.y - ms.y, w.x * f.x + w.z * f.z], ld = [d.x * r.x + d.z * r.z, d.y, d.x * f.x + d.z * f.z];
  const mn = [-S.x, S.y0, S.z0], mx = [S.x, S.y1, S.z1];
  let t0 = 0, t1 = 1e9;
  for (let a = 0; a < 3; a++) {
    if (Math.abs(ld[a]) < 1e-9) { if (lo[a] < mn[a] || lo[a] > mx[a]) return -1; continue; }
    let ta = (mn[a] - lo[a]) / ld[a], tb = (mx[a] - lo[a]) / ld[a];
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if (t0 > t1) return -1;
  }
  return t0;
}
