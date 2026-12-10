// enemies.js — the things that shoot back (user 2026-12-05: "indoors, closer spaces ... to hit or run from enemies";
// "big mechas where you have to shoot the right parts in order - maybe even moving more towards QTE finishes just
// for more question chances"; "right click for bullet time as a recharging resource but you basically need it to
// do the precise reading and aiming to kill mechas"). Pure, vm-tested; stage.js's ray and shot see them, main.js
// ticks them with the player, render.js draws them.
//
// Sentries: turrets on a hall's ceiling. They see you (in range, nothing in between), put a laser on you for
// SENTRY_CHARGE s - the tell - and fire a bolt you can see coming. Pipes, crates and shelves are cover; a bolt that
// reaches you zaps you like a drone (speed halved, static). Two hits down one. No time either way.
//
// Mechs: a walker pacing in front of its arena's door. Four armour plates (arms, legs) carry a question's answers:
// a pick round (the right plate staggers it), then an order round (shoot the parts off first to last). A wrong
// plate locks its armour MECH_HP_LOCK s and it opens fire at once. Then it kneels: walk up, E, and the finisher is
// a quick-time run of questions on keys 1-4 in deep slow motion (QTE_N right ones; a wrong one throws you off and
// you go again). It moves and its plates are small at range: that's what focus is for.
//
// Focus: hold the right mouse button and the world (and the clock) runs at FOCUS_SCALE while the meter lasts; it
// fills back slowly once you let go, and kills top it up.

// Its four limbs are the targets (user 2026-12-07: "now that we have the overlay can we just make the appendage the target? dont
// need the target plate anymore"; "big arms and legs (good targets) and smaller body, and rig it to move"). sx: which side (+1 =
// its right = YOUR left as it faces you); arm 1 carries the gun.
const MECH_PARTS = [
  { name: "left arm", limb: "arm", sx: 1 },
  { name: "right arm", limb: "arm", sx: -1 },
  { name: "left leg", limb: "leg", sx: 1 },
  { name: "right leg", limb: "leg", sx: -1 },
];
// The rig's sizes (m) and hit radii (upper bone, lower bone). Arms hang off a small torso; the lower bones are the big ones.
const MECH_RIG = { hipX: 1.05, thigh: 1.8, shin: 1.8, shX: 1.75, shUp: 1.65, upper: 1.45, fore: 1.75,
  legR: [0.62, 0.56], armR: [0.5, 0.64], chestW: 0.78, chestUp: 2.0, headUp: 2.45 };

const near3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
// Boxes whose AABB comes within r of point p (a short list to test against, refreshed now and then).
function nearBoxes(boxes, p, r) {
  return boxes.filter(b => p.x > b.min[0] - r && p.x < b.max[0] + r && p.y > b.min[1] - r && p.y < b.max[1] + r && p.z > b.min[2] - r && p.z < b.max[2] + r);
}
const inAABB = (p, b, r = 0) => p.x > b.min[0] - r && p.x < b.max[0] + r && p.y > b.min[1] - r && p.y < b.max[1] + r && p.z > b.min[2] - r && p.z < b.max[2] + r;
const headPt = pl => ({ x: pl.pos.x, y: pl.pos.y + pl.h - 0.25, z: pl.pos.z });
// Where to shoot from `from` so a bolt meets you, if you keep going as you are (user 2026-12-06: "too easy to dodge":
// the sentry fired at its trailing laser, so anyone running was never there). Aimed at your chest, horizontal lead only
// (a jump still throws it off); change direction, slide, jump or get behind something.
// extra = time before it fires (the lock): it leads you over that too, so the spot is where you'd be if you kept going.
function leadAt(from, pl, extra = 0, speed = CFG.BOLT_SPEED) {
  const c = { x: pl.pos.x, y: pl.pos.y + pl.h * 0.6, z: pl.pos.z };
  let t = Math.hypot(c.x - from.x, c.y - from.y, c.z - from.z) / speed;
  for (let k = 0; k < 2; k++) { const p = { x: c.x + pl.vel.x * (t + extra), z: c.z + pl.vel.z * (t + extra) }; t = Math.hypot(p.x - from.x, c.y - from.y, p.z - from.z) / speed; }
  return { x: c.x + pl.vel.x * (t + extra), y: c.y + (pl.line ? pl.vel.y * (t + extra) : 0), z: c.z + pl.vel.z * (t + extra) };   // on a cable / pipe: down it too
}

function createEnemies(st) {
  const c = st.course;
  st.sentries = (c.sentries || []).map(s => ({ s, hp: CFG.SENTRY_HP, alive: true, charge: 0, cool: 0, lockAt: 0, lockPt: null, aim: null, sees: false, los: 0,
    near: nearBoxes(c.boxes, s, CFG.SENTRY_RANGE + 2) }));
  st.bolts = [];
  st.mechs = (c.mechs || []).map(m => ({ m, phase: "idle", pos: { x: m.home.x, z: m.home.z }, y: m.ceilY != null ? m.ceilY : m.y, ceilK: m.ceilY != null ? 1 : 0, yaw: yawOf(m.face), walk: 0, kneel: 0,
    rounds: null, finish: null, round: 0, q: null, seq: 0, dead: [false, false, false, false], parts: [true, true, true, true], hits: [0, 0, 0, 0], rackTaken: false,
    lockUntil: -1, next: 0, tell: -1, volley: 0, volleyAt: 0, done: 0, stagger: -1, los: 0, sees: false,
    near: nearBoxes(c.boxes, { x: m.home.x, y: m.y + 3, z: m.home.z }, 45).filter(b => b.kind !== "mechdoor"),
    // What it walks round on the warehouse floor (crate stacks, the gantry steps): boxes inside its zone at its height.
    lava: m.zone ? c.boxes.filter(b => b.kind === "lava" && b.max[0] > m.zone.min[0] && b.min[0] < m.zone.max[0] && b.max[2] > m.zone.min[2] && b.min[2] < m.zone.max[2]) : [],
    solid: m.zone ? c.boxes.filter(b => (b.kind === "crate" || b.kind === "shelf" || b.mechBlock) && b.max[0] > m.zone.min[0] && b.min[0] < m.zone.max[0] && b.max[2] > m.zone.min[2] && b.min[2] < m.zone.max[2]) : [] }));
  st.qte = null;
  st.mq = 0;
  st.trail = []; st.safeUntil = -1; st.shots = 0; st.cp = -1;   // the last checkpoint run through (index into course.checkpoints)
  st.choices = (c.choices || []).map(() => ({ q: null, done: false, slammed: [false, false, false, false] }));
  st.dq = 0;
  st.focus = CFG.FOCUS_MAX; st.focusOn = false; st.focusIdle = 0;
  createFoes(st);                                                  // foes.js (sprint "vocab")
}

// ------------------------------------------------------------------------------------------ focus
function stageFocus(st, want, realDt) {
  if (st.focus == null) return;
  const can = st.running && !st.done && !st.qte;
  if (want && can && (st.focusOn ? st.focus > 0 : st.focus >= CFG.FOCUS_MIN)) {
    if (!st.focusOn) { st.focusOn = true; st.events.push({ kind: "focusOn" }); }
    st.focus = Math.max(0, st.focus - realDt); st.focusIdle = 0;
    if (st.focus === 0) { st.focusOn = false; st.events.push({ kind: "focusOff", empty: true }); }
    return;
  }
  if (st.focusOn) { st.focusOn = false; st.events.push({ kind: "focusOff" }); }
  st.focusIdle += realDt;
  if (st.focusIdle >= CFG.FOCUS_DELAY) st.focus = Math.min(CFG.FOCUS_MAX, st.focus + CFG.FOCUS_REGEN * realDt);
}
function focusGain(st, what) { if (st.focus != null) st.focus = Math.min(CFG.FOCUS_MAX, st.focus + (CFG.FOCUS_KILL[what] || 0)); }

// A zap (a drone that reaches you, a bolt): your speed halves and the screen fills with static.
function zapPlayer(st, pl, at) {
  pl.vel.x *= 0.5; pl.vel.z *= 0.5;
  if (pl.line) pl.line.s = Math.sign(pl.line.s || 1) * Math.max(4, Math.abs(pl.line.s) * 0.6);   // on a cable / pipe: the ride slows
  st.zapUntil = st.t + CFG.DRONE_ZAP;
  st.events.push({ kind: "zap", x: at.x, y: at.y, z: at.z });
}

// Shot (user 2026-12-06: "if i get hit i respawn like falling off"): back where you were HIT_BACK s ago on your own path
// (a hall or an arena is one big floor, so "the last platform" would be its entrance), everything in the air cleared,
// HIT_SAFE s before anything can hit you again. The trail: where you stood, every 0.25 s.
function trailTick(st, pl) {
  if (!pl.onGround || pl.ladder || (st.trail.length && st.t - st.trail[st.trail.length - 1].t < 0.25)) return;
  st.trail.push({ t: st.t, x: pl.pos.x, y: pl.pos.y, z: pl.pos.z, plat: pl.lastPlat });
  while (st.trail.length > 2 && st.t - st.trail[1].t > CFG.HIT_BACK + 1) st.trail.shift();
}
// Checkpoints (user 2026-12-06: "visible checkpoints we can ... run through to activate"): run through its frame (its plane,
// within its width, on its level) and it's yours. Only by running through: shooting one ahead would let a deliberate hit skip a
// section.
function checkpointsTick(st, pl) {
  const ks = st.course.checkpoints || [];
  for (let i = ks.length - 1; i > st.cp; i--) {
    const k = ks[i], dx = pl.pos.x - k.x, dz = pl.pos.z - k.z, along = dx * k.d.x + dz * k.d.z, lat = Math.abs(dx * k.d.z - dz * k.d.x);
    if (along >= 0 && along < 4 && lat < k.w / 2 + 1 && Math.abs(pl.pos.y - k.y) < 3.5) {
      st.cp = i;
      st.events.push({ kind: "checkpoint", i, x: k.x, y: k.y, z: k.z });
      break;
    }
  }
}
// The floor under a point (so the fall rule measures from it).
const floorAt = (boxes, x, y, z) => boxes.find(b => (b.plat || b.kind === "range") && Math.abs(b.max[1] - y) < 0.05 && x > b.min[0] && x < b.max[0] && z > b.min[2] && z < b.max[2]) || null;
function shotDown(st, pl, at) {
  st.events.push({ kind: "shotDown", x: at.x, y: at.y, z: at.z, who: at.who || null, vx: at.vx || 0, vy: at.vy || 0, vz: at.vz || 0,
    px: pl.pos.x, py: pl.pos.y, pz: pl.pos.z, yaw: pl.yaw, pitch: pl.pitch, h: pl.h });   // where you went down (the page plays it there)
  st.shots = (st.shots || 0) + 1;
  st.safeUntil = st.t + CFG.HIT_SAFE;
  st.bolts.forEach(b => { b.alive = false; });
  const k = st.cp >= 0 && st.course.checkpoints[st.cp];
  if (k) {                       // back at the last checkpoint, facing on
    pl.lastPlat = null;
    respawn(pl, { x: k.x + k.d.x * 1.5, y: k.y, z: k.z + k.d.z * 1.5 });
    pl.lastPlat = floorAt(st.course.boxes, k.x + k.d.x * 1.5, k.y, k.z + k.d.z * 1.5);
    pl.yaw = yawOf(k.d); pl.pitch = 0;
    st.trail = [];
    return;
  }
  const back = st.trail.filter(p => p.t <= st.t - CFG.HIT_BACK).pop() || st.trail[0];   // none yet: back along your path
  if (!back) return;
  pl.lastPlat = null;
  respawn(pl, { x: back.x, y: back.y, z: back.z });
  pl.lastPlat = back.plat;
  st.trail = st.trail.filter(p => p.t <= back.t);
}

// ------------------------------------------------------------------------------------------ bolts
function fireBolt(st, from, to, who) {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, l = Math.hypot(dx, dy, dz) || 1, v = CFG.BOLT_SPEED;
  const b = { x: from.x, y: from.y, z: from.z, vx: dx / l * v, vy: dy / l * v, vz: dz / l * v, born: st.t, alive: true, who };
  // The boxes along its path (2.5 s of flight), once.
  const e = { x: from.x + b.vx * 2.5, y: from.y + b.vy * 2.5, z: from.z + b.vz * 2.5 };
  const lo = [Math.min(from.x, e.x) - 0.5, Math.min(from.y, e.y) - 0.5, Math.min(from.z, e.z) - 0.5], hi = [Math.max(from.x, e.x) + 0.5, Math.max(from.y, e.y) + 0.5, Math.max(from.z, e.z) + 0.5];
  b.near = st.course.boxes.filter(x => x.max[0] > lo[0] && x.min[0] < hi[0] && x.max[1] > lo[1] && x.min[1] < hi[1] && x.max[2] > lo[2] && x.min[2] < hi[2]);
  st.bolts.push(b);
  st.events.push({ kind: "bolt", who, x: from.x, y: from.y, z: from.z });
  return b;
}
function boltsTick(st, pl, dt) {
  for (const b of st.bolts) {
    if (!b.alive) continue;
    const a = { x: b.x, y: b.y, z: b.z }, n = { x: b.x + b.vx * dt, y: b.y + b.vy * dt, z: b.z + b.vz * dt };
    if (segBlocked(a, n, b.near)) { b.alive = false; st.events.push({ kind: "boltHit", x: n.x, y: n.y, z: n.z }); continue; }
    b.x = n.x; b.y = n.y; b.z = n.z;
    const cy = Math.max(pl.pos.y + 0.3, Math.min(pl.pos.y + pl.h - 0.2, b.y));
    if (Math.hypot(b.x - pl.pos.x, b.y - cy, b.z - pl.pos.z) < CFG.BOLT_R && !(st.t < st.safeUntil)) {
      b.alive = false;
      if (b.who === "escort") { zapPlayer(st, pl, b); st.safeUntil = st.t + 0.8; } else shotDown(st, pl, b);   // zipline drones only zap
      continue;
    }
    if (st.t - b.born > 3) b.alive = false;
  }
  st.bolts = st.bolts.filter(b => b.alive);
}

// ---------------------------------------------------------------------------------------- sentries
function sentriesTick(st, pl, dt) {
  const head = headPt(pl);
  for (const S of st.sentries) {
    if (!S.alive) continue;
    const s = S.s, d = near3(s, head);
    if (d > CFG.SENTRY_RANGE) { S.sees = false; if (!(S.lockAt > 0)) { S.charge = 0; S.aim = null; continue; } }
    if ((S.los -= dt) <= 0) { S.los = 0.05; S.sees = !segBlocked(s, head, S.near); }
    if (!S.sees) { if (!(S.lockAt > 0)) { S.charge = Math.max(0, S.charge - dt * 2); if (!S.charge) S.aim = null; continue; } }
    // The laser follows you with a lag: run across it and it trails you; stand still and it's on you.
    if (!S.aim) S.aim = { ...head };
    const k = Math.min(1, dt * 5);
    S.aim.x += (head.x - S.aim.x) * k; S.aim.y += (head.y - S.aim.y) * k; S.aim.z += (head.z - S.aim.z) * k;
    const muzzle = { x: s.x, y: s.y - 0.35, z: s.z };
    if (S.lockAt > 0) {                                   // locked: the laser holds still on the spot; then it fires there
      if (st.t >= S.lockAt) { fireBolt(st, muzzle, S.lockPt, "sentry"); S.lockAt = 0; S.lockPt = null; S.cool = st.t + CFG.SENTRY_COOL; }
      continue;
    }
    if (st.t < S.cool) continue;
    if (S.charge === 0) st.events.push({ kind: "sentryTell", x: s.x, y: s.y, z: s.z });
    S.charge += dt;
    if (S.charge >= CFG.SENTRY_CHARGE) {
      S.charge = 0; S.lockAt = st.t + CFG.LOCK_TIME; S.lockPt = leadAt(muzzle, pl, CFG.LOCK_TIME);
      st.events.push({ kind: "lock", x: s.x, y: s.y, z: s.z });
    }
  }
}

// ------------------------------------------------------------------------------------------- mechs
const mechFwd = ms => ({ x: -Math.sin(ms.yaw), z: -Math.cos(ms.yaw) });
const mechRight = ms => ({ x: Math.cos(ms.yaw), z: -Math.sin(ms.yaw) });
// The rig, in its own frame ({ x: along its right, y: up from its floor, z: along its front }), from its state: the walk cycle
// (ms.walk, ms.moveK), kneeling (ms.kneel), a stagger (ms.staggerK) and its gun arm on its aim (ms.aimAt, ms.aimK). Pure: the
// hit test, its eyes, its muzzle and the drawing (render.js) all read this, so what you see is what you hit.
function mechRigLocal(ms) {
  if (ms.m && ms.m.variant === "spider") return spiderRig(ms);   // foes.js
  const K = MECH_RIG, ph = (ms.walk || 0) * 2.4, mv = ms.moveK || 0, kn = Math.min(1, ms.kneel || 0), sg = ms.staggerK || 0;
  const dir = (p, side) => { const v = { x: side, y: -Math.cos(p), z: Math.sin(p) }, n = Math.hypot(v.x, v.y, v.z); return { x: v.x / n, y: v.y / n, z: v.z / n }; };
  const add = (a, d, l) => ({ x: a.x + d.x * l, y: a.y + d.y * l, z: a.z + d.z * l });
  // Legs: thigh swings with the stride, the knee folds on the way through; kneeling, one knee up and one down.
  const legA = [0, 1].map(j => {
    const c = ph + j * Math.PI;
    let th = Math.sin(c) * 0.5 * mv + 0.12, shp = th - (0.22 + Math.max(0, -Math.cos(c)) * 0.8 * mv);
    const kth = j === 0 ? 1.35 : -0.05, ksh = j === 0 ? 0.05 : -1.45;
    th += (kth - th) * kn; shp += (ksh - shp) * kn;
    return { th: th - sg * 0.2, shp: shp - sg * 0.2, sx: MECH_PARTS[2 + j].sx };
  });
  const rel = legA.map(L => { const a = dir(L.th, L.sx * 0.06), b = dir(L.shp, L.sx * 0.02); const k = add({ x: 0, y: 0, z: 0 }, a, K.thigh); return { a, b, k, f: add(k, b, K.shin) }; });
  const hipY = Math.max(-rel[0].f.y, -rel[1].f.y) + 0.22;              // the lower foot on the floor
  const legs = rel.map((R, j) => {
    const hip = { x: legA[j].sx * K.hipX, y: hipY, z: 0 };
    return { hip, knee: add(hip, R.a, K.thigh), foot: add(add(hip, R.a, K.thigh), R.b, K.shin) };
  });
  const lean = -sg * 0.45;                                              // a stagger rocks it back
  const chest = { x: 0, y: hipY + K.chestUp * 0.5, z: lean * 0.5 }, head = { x: 0, y: hipY + K.headUp, z: lean };
  // Arms: swing against the legs, elbows bent forward, held out wide of the body; the gun arm comes up on its aim.
  const arms = [0, 1].map(j => {
    const sx = MECH_PARTS[j].sx, sw = -Math.sin(ph + j * Math.PI) * 0.35 * mv;
    const sh = { x: sx * K.shX, y: hipY + K.shUp, z: lean };
    let up = dir(0.15 + sw + kn * 0.25, sx * (0.32 + sg * 0.9)), fo = dir(0.85 + sw + kn * 0.5, sx * (0.12 + sg * 0.5));
    const ak = (ms.aimK || 0) * (1 - kn), t = ms.aimAt;
    if (ak > 0 && t) {
      const f = mechFwd(ms), r = mechRight(ms), dx = t.x - ms.pos.x, dz = t.z - ms.pos.z;
      const tl = { x: dx * r.x + dz * r.z, y: t.y - ms.y, z: dx * f.x + dz * f.z };
      const toT = p => { const v = { x: tl.x - p.x, y: tl.y - p.y, z: tl.z - p.z }, n = Math.hypot(v.x, v.y, v.z) || 1; return { x: v.x / n, y: v.y / n, z: v.z / n }; };
      const mix = (a, b, k) => { const v = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k }, n = Math.hypot(v.x, v.y, v.z) || 1; return { x: v.x / n, y: v.y / n, z: v.z / n }; };
      if (j === 1) { up = mix(up, mix(toT(sh), dir(1.2, sx * 0.4), 0.45), ak); fo = mix(fo, toT(add(sh, up, K.upper)), ak); }
      else up = mix(up, dir(0.6, sx * 0.5), ak * 0.5);                   // the other arm braces out
    }
    const elbow = add(sh, up, K.upper);
    return { sh, elbow, hand: add(elbow, fo, K.fore), fo };
  });
  return { hipY, legs, arms, chest, head };
}
// Its frame to the world. On a wall (the Spider, wallK 0..1) the frame pitches back about its right axis: at 1 its up is the
// wall's normal and its front points up the wall.
// On the ceiling (the Spider, ceilK 0..1): first a roll about its front axis - at 1 it hangs upside down, its feet up.
const mechToWorld = (ms, p) => {
  if (ms.ceilK > 0) { const q = ms.ceilK * Math.PI, cq = Math.cos(q), sq = Math.sin(q); p = { x: p.x * cq - p.y * sq, y: p.x * sq + p.y * cq, z: p.z }; }
  const f = mechFwd(ms), r = mechRight(ms), a = (ms.wallK || 0) * Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
  return { x: ms.pos.x + r.x * p.x - f.x * s * p.y + f.x * c * p.z, y: ms.y + c * p.y + s * p.z, z: ms.pos.z + r.z * p.x - f.z * s * p.y + f.z * c * p.z };
};
// Its four limbs where they are now: { x, y, z (where its tag pins, on the lower bone), nx, nz (its front), w, h,
// part, live, segs: [[a, b, r], [b, c, r]] (the two bones as capsules, for the hit test) }.
function mechPlates(st, i) {
  const ms = st.mechs[i], f = mechFwd(ms), L = mechRigLocal(ms), W = p => mechToWorld(ms, p);
  return MECH_PARTS.map((P, part) => {
    const arm = P.limb === "arm", J = arm ? L.arms[part] : L.legs[part - 2];
    const a = W(arm ? J.sh : J.hip), b = W(arm ? J.elbow : J.knee), c = W(arm ? J.hand : J.foot), R = arm ? MECH_RIG.armR : MECH_RIG.legR;
    // Where its tag pins: the fist for an arm, low on the shin for a leg - spread like the limbs, so four tags don't stack.
    const at = arm ? { x: b.x + (c.x - b.x) * 0.85, y: b.y + (c.y - b.y) * 0.85, z: b.z + (c.z - b.z) * 0.85 } : { x: c.x + (b.x - c.x) * 0.3, y: c.y + (b.y - c.y) * 0.3, z: c.z + (b.z - c.z) * 0.3 };
    return { x: at.x, y: at.y, z: at.z, nx: f.x, nz: f.z, w: 1.2, h: 0.4, part, live: ms.parts[part], segs: [[a, b, R[0]], [b, c, R[1]]] };
  });
}
const mechDrop = ms => Math.max(0, 3.78 - mechRigLocal(ms).hipY);
const mechHead = ms => mechToWorld(ms, mechRigLocal(ms).head);
// The gun rides along its right forearm (arm 1) and fires from just past the fist.
const mechMuzzle = ms => { if (ms.m && ms.m.variant === "spider") { const h = mechRigLocal(ms).head; return mechToWorld(ms, { x: h.x, y: h.y - 0.1, z: h.z + 0.7 }); } const A = mechRigLocal(ms).arms[1]; return mechToWorld(ms, { x: A.hand.x + A.fo.x * 0.9, y: A.hand.y + A.fo.y * 0.9 - 0.15, z: A.hand.z + A.fo.z * 0.9 }); };
// Ray (unit d from o) against a capsule a-b of radius r: the distance along the ray where it enters, or -1.
function rayCapsule(o, d, a, b, r) {
  const v = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }, w = { x: o.x - a.x, y: o.y - a.y, z: o.z - a.z };
  const B = d.x * v.x + d.y * v.y + d.z * v.z, C = v.x * v.x + v.y * v.y + v.z * v.z, D = d.x * w.x + d.y * w.y + d.z * w.z, E = v.x * w.x + v.y * w.y + v.z * w.z;
  const den = C - B * B;
  let tc = den > 1e-9 ? (E - B * D) / den : 0;   // along the bone (0..1 after the clamp)
  tc = Math.max(0, Math.min(1, C > 1e-9 ? tc : 0));
  const sc = B * tc - D;                         // along the ray, nearest that point of the bone
  if (sc < 0) return -1;
  const px = w.x + d.x * sc - v.x * tc, py = w.y + d.y * sc - v.y * tc, pz = w.z + d.z * sc - v.z * tc, q = px * px + py * py + pz * pz;
  return q <= r * r ? Math.max(0, sc - Math.sqrt(r * r - q)) : -1;
}

// Its questions: a pick round, then an order round (or a second pick if the stage has no order lists), then the
// finisher's. From content.mech if the stage has it, else the gate pool from the back (campaigns).
function mechQuestions(st, i) {
  const M = st.content.mech || {};
  const picks = M.picks && M.picks.length ? M.picks : (st.content.gates || []).slice().reverse();
  const orders = M.orders || [];
  const pick = () => (picks.length ? picks[st.mq++ % picks.length] : null);
  const v = st.mechs[i] && st.mechs[i].m.variant;
  const rounds = v === "spider" && orders.length ? [orders[i % orders.length], orders[(i + 1) % orders.length] !== orders[i % orders.length] ? orders[(i + 1) % orders.length] : pick()].filter(Boolean)   // the Spider: shoot its legs in order
    : [pick(), orders.length ? orders[i % orders.length] : pick()].filter(Boolean);
  const finish = Array.from({ length: 8 }, pick).filter(Boolean);
  // A wrong finisher answer: it gets up with an easy one (content.mech.easy; campaigns: more of the pool).
  const easy = M.easy && M.easy.length ? M.easy.slice() : Array.from({ length: 4 }, pick).filter(Boolean);
  return { rounds, finish, easy };
}
function mechLogEntry(st, q, i) {
  let e = st.log.find(x => x.id === q.id);
  if (!e) st.log.push(e = { id: q.id, prompt: q.prompt, sub: q.sub, answer: q.answer, ref: q.ref, note: q.note, wrong: [], mech: i });
  return e;
}
function mechNextRound(st, i) {
  const ms = st.mechs[i];
  ms.q = ms.rounds[ms.round] || null; ms.seq = 0; ms.dead = [false, false, false, false];
  // An order round shoots every part off; a round after it found nothing to shoot and the fight stalled for good (the Spider, all
  // order rounds, never dropped - user 2026-12-10). A new round with no armour left puts it all back on.
  if (ms.q && ms.parts.every(p => !p)) { ms.parts = [true, true, true, true]; ms.hits = [0, 0, 0, 0]; st.events.push({ kind: "mechRearm", mech: i }); }
  if (!ms.q) {   // armour done: it kneels (any parts still on blow off)
    ms.phase = "down"; ms.parts = [false, false, false, false]; ms.tell = -1; ms.volley = 0;
    st.events.push({ kind: "mechKneel", mech: i });
  }
}

function mechsTick(st, pl, dt) {
  const head = headPt(pl);
  st.mechs.forEach((ms, i) => {
    const m = ms.m;
    if (ms.phase !== "fight" && ms.wallK > 0) spiderOff(ms, dt);           // off the wall to kneel / die
    if (ms.phase === "down" && (ms.ceilK > 0 || ms.falling)) { spiderDrop(st, ms, i, dt); return; }   // armour done: off the ceiling, down to the floor
    if (ms.phase === "dead") { ms.kneel = Math.min(1.25, ms.kneel + dt); return; }
    if (ms.shieldOff > 0 && (ms.shieldOff -= dt) <= 0) { ms.shieldOff = 0; st.events.push({ kind: "shieldBack", mech: i }); }
    if (ms.phase === "idle") {
      const inside = m.zone ? inAABB(pl.pos, m.zone) : Math.hypot(pl.pos.x - m.home.x, pl.pos.z - m.home.z) < CFG.MECH_WAKE && Math.abs(pl.pos.y - m.y) < 5;
      if (inside) {
        if (m.entry && !st.bot) { mechEntry(m, true); st.events.push({ kind: "mechShut", mech: i }); }   // the door comes down behind you
        const Q = mechQuestions(st, i);
        ms.rounds = Q.rounds; ms.finish = Q.finish; ms.easy = Q.easy; ms.phase = "fight"; ms.next = st.t + 2.2; ms.wokeAt = st.t;
        st.events.push({ kind: "mechWake", mech: i });
        mechNextRound(st, i);
      }
      return;
    }
    if (ms.phase === "down" || ms.phase === "finish") { ms.kneel = Math.min(1, ms.kneel + dt * 1.4); return; }
    ms.kneel = Math.max(0, ms.kneel - dt * 1.1);          // getting back up (a wrong finisher answer)
    const w0 = ms.walk;
    // Fight (a warehouse): it fights at range with its gun rather than walking at you (user 2026-12-07: "should still try
    // to use its guns so its not just walk straight up to you"), and a plate off sends it behind a crate stack for a moment
    // ("when its plate breaks it can maybe take cover"). No zone: it paces its line. Either way it turns to face you and
    // fires when it can see you; it stands still only for the lock and the volley (the dodge stays fair).
    const climbing = !!(m.walls && spiderClimb(st, ms, pl, dt));
    if (ms.coverAsk && !climbing) { ms.coverAsk = false; mechTakeCover(st, ms, pl); }
    if (climbing) { /* spiderClimb moved it */ }
    else if (m.zone) { mechMove(st, ms, pl, dt); ms.y = ms.ceilK > 0 ? m.ceilY : mechGround(m, ms.pos.x, ms.pos.z); }
    else {
      ms.walk += dt * (st.t < ms.stagger ? 0 : 1);
      const k = Math.sin(ms.walk * 0.42);
      ms.pos.x = m.home.x + m.along.x * m.span * k; ms.pos.z = m.home.z + m.along.z * m.span * k;
    }
    const want = Math.atan2(-(pl.pos.x - ms.pos.x), -(pl.pos.z - ms.pos.z));
    let dy = want - ms.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
    const turn = m.variant === "bulwark" ? CFG.BULWARK_TURN : 1.1;     // the Bulwark turns slowly behind its shield: flank it
    if (!climbing) ms.yaw += Math.max(-turn * dt, Math.min(turn * dt, dy));
    if ((ms.los -= dt) <= 0) { ms.los = 0.06; ms.sees = !segBlocked(mechHead(ms), head, ms.near); }
    if (ms.volley > 0) {
      if (!ms.lockPt) ms.volley = 0;                                       // (never a shot at nothing)
      else if (st.t >= ms.volleyAt) {
        const r = () => (st.drng ? st.drng() : Math.random()) * 2 - 1, P = ms.lockPt, S = CFG.MECH_SPREAD;
        const to = ms.volley === CFG.MECH_VOLLEY ? P : { x: P.x + r() * S, y: P.y + r() * S * 0.6, z: P.z + r() * S };   // the first dead on, the rest spread
        fireBolt(st, mechMuzzle(ms), to, "mech"); ms.volley--; ms.volleyAt = st.t + CFG.MECH_VOLLEY_GAP;
      }
      if (!ms.volley) { ms.next = st.t + CFG.MECH_FIRE_EVERY; ms.lockPt = null; }
    } else if (ms.lockAt > 0) {
      if (st.t >= ms.lockAt) { ms.lockAt = 0; ms.volley = CFG.MECH_VOLLEY; ms.volleyAt = st.t; }
    } else if (ms.tell > 0) {
      if (st.t >= ms.tell) { ms.tell = -1; ms.lockAt = st.t + CFG.LOCK_TIME; ms.lockPt = leadAt(mechMuzzle(ms), pl, CFG.LOCK_TIME); st.events.push({ kind: "lock", mech: i }); }
    } else if (st.t >= ms.next && ms.sees && !(st.t < ms.coverUntil)) { ms.tell = st.t + CFG.MECH_TELL; st.events.push({ kind: "mechTell", mech: i }); }
    // For the rig: walking or not, the gun arm on its aim (the tracking laser, then the locked spot), a stagger.
    ms.moveK = (ms.moveK || 0) + ((ms.walk !== w0 ? 1 : 0) - (ms.moveK || 0)) * Math.min(1, dt * 6);
    const aim = (ms.lockAt > 0 || ms.volley > 0) && ms.lockPt ? ms.lockPt : ms.tell > 0 ? head : null;
    if (aim) ms.aimAt = { x: aim.x, y: aim.y, z: aim.z };
    ms.aimK = (ms.aimK || 0) + ((aim ? 1 : 0) - (ms.aimK || 0)) * Math.min(1, dt * 7);
    ms.staggerK = st.t < ms.stagger ? Math.min(1, (ms.stagger - st.t) / 0.6) : Math.max(0, (ms.staggerK || 0) - dt * 4);
  });
}

// The Spider's wall climb (sprint "tour"): every SPIDER_CLIMB_EVERY s (and when it would take cover) it walks to the nearer of
// its warehouse's wall spots, faces the wall, climbs SPIDER_WALL_H m up it (wallK 0 -> 1: its frame pitches back, legs on the
// wall), fires from there SPIDER_HOLD s, and climbs down. True while it's busy with it (mechsTick then doesn't walk or turn it).
const SPIDER_WALL_H = 5.5, SPIDER_HOLD = 6, SPIDER_CLIMB_EVERY = 12;
function spiderClimb(st, ms, pl, dt) {
  const m = ms.m;
  if (ms.ceilK > 0) return false;                                       // on the ceiling: it stays up there till its armour's off
  let C = ms.climb;
  if (!C) {
    if (ms.nextClimb == null) ms.nextClimb = st.t + 5;
    if (st.bot || !(st.t >= ms.nextClimb || ms.coverAsk) || ms.y > m.y + 0.05 || ms.volley > 0) return false;
    ms.coverAsk = false;
    const w = m.walls.reduce((a, b) => Math.hypot(a.x - ms.pos.x, a.z - ms.pos.z) <= Math.hypot(b.x - ms.pos.x, b.z - ms.pos.z) ? a : b);
    C = ms.climb = { w, st: "go", t: 0, k: 0, foot: { x: w.x + w.n.x * 4.4, z: w.z + w.n.z * 4.4 } };
    // Behind the gantry warehouse's block: round it first (m.via, back to front), the way the bot goes.
    const along = p => (p.x - w.x) * w.n.x + (p.z - w.z) * w.n.z;
    C.path = (m.via && along(ms.pos) > along(m.via[1]) + 1 ? m.via.filter(v => along(v) < along(ms.pos) - 0.5) : []).concat([C.foot]);
    ms.tell = -1; ms.lockAt = 0; if (!(ms.volley > 0)) ms.lockPt = null;
  }
  const w = C.w, place = () => { ms.wallK = C.k; ms.pos.x = C.foot.x + (w.x - C.foot.x) * C.k; ms.pos.z = C.foot.z + (w.z - C.foot.z) * C.k; ms.y = m.y + C.k * SPIDER_WALL_H; };
  if (C.st === "go") {
    const tg = C.path[0];
    if (C.path.length > 1 && Math.hypot(tg.x - ms.pos.x, tg.z - ms.pos.z) < 0.8) C.path.shift();
    const dx = C.path[0].x - ms.pos.x, dz = C.path[0].z - ms.pos.z, d = Math.hypot(dx, dz);
    C.t += dt;
    if (C.t > 14) { ms.climb = null; ms.nextClimb = st.t + 6; return false; }   // couldn't get there: try again later
    if (d > 0.3) {
      // Straight for it; blocked (a crate stack, the gantry warehouse's block), veer round it - keep veering the way that worked.
      const step = Math.min(d, CFG.MECH_SPEED * 1.6 * dt), sg = C.sg || 1;
      let moved = false;
      for (const a of [0, 0.6 * sg, 1.2 * sg, 1.57 * sg, -0.6 * sg, -1.2 * sg, -1.57 * sg]) {
        const c = Math.cos(a), sn = Math.sin(a), vx = dx * c - dz * sn, vz = dx * sn + dz * c, x0 = ms.pos.x, z0 = ms.pos.z;
        if (mechFree(ms, x0 + vx / d * step, z0 + vz / d * step)) { ms.pos.x += vx / d * step; ms.pos.z += vz / d * step; if (a) C.sg = Math.sign(a); moved = true; break; }
      }
      if (!moved) { ms.climb = null; ms.nextClimb = st.t + 6; return false; }
      ms.walk += dt * 1.6; return true;
    }
    const want = Math.atan2(w.n.x, w.n.z);                             // facing the wall
    let dy = want - ms.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
    ms.yaw += Math.max(-3 * dt, Math.min(3 * dt, dy)); ms.walk += dt;
    if (Math.abs(dy) < 0.05) { ms.yaw = want; C.st = "up"; }
    return true;
  }
  if (C.st === "up") {
    C.k = Math.min(1, C.k + dt / 0.9); place(); ms.walk += dt * 2;
    if (C.k >= 1) { C.st = "hold"; C.until = st.t + SPIDER_HOLD; st.events.push({ kind: "spiderUp", x: ms.pos.x, y: ms.y, z: ms.pos.z }); }
    return true;
  }
  if (C.st === "hold") { if (st.t >= C.until && !(ms.volley > 0) && !(ms.lockAt > 0)) C.st = "down"; return true; }
  C.k = Math.max(0, C.k - dt / 0.7); place(); ms.walk += dt * 2;
  if (C.k <= 0) { ms.climb = null; ms.wallK = 0; ms.nextClimb = st.t + SPIDER_CLIMB_EVERY; return false; }
  return true;
}
// Off the ceiling (its armour's done): it lets go, falls (turning over as it goes) and lands on its feet with a crash - then
// it kneels for the finisher (mechFinishNear waits for it to land).
function spiderDrop(st, ms, i, dt) {
  const g = mechGround(ms.m, ms.pos.x, ms.pos.z);
  ms.falling = true;
  ms.fallV = (ms.fallV || 0) + 22 * dt;
  ms.y = Math.max(g, ms.y - ms.fallV * dt);
  const H = ms.m.ceilY - g;
  ms.ceilK = Math.max(0, Math.min(1, (ms.y - g) / H * 1.25 - 0.25));        // upright a little before it hits
  if (ms.y <= g) { ms.y = g; ms.ceilK = 0; ms.fallV = 0; ms.falling = false; st.events.push({ kind: "spiderLand", mech: i, x: ms.pos.x, y: g, z: ms.pos.z }); }
}
// Off the wall at once (it's kneeling or dead): drops to the floor at its foot.
function spiderOff(ms, dt) {
  const C = ms.climb;
  ms.wallK = Math.max(0, ms.wallK - dt * 2.5);
  if (C) { ms.pos.x = C.foot.x + (C.w.x - C.foot.x) * ms.wallK; ms.pos.z = C.foot.z + (C.w.z - C.foot.z) * ms.wallK; }
  ms.y = ms.m.y + ms.wallK * SPIDER_WALL_H;
  if (!ms.wallK) ms.climb = null;
}

// The ground under the mech at (x, z): the warehouse floor, its mezzanine (2F), or the stairs up to it (a ramp for its feet).
function mechGround(m, x, z) {
  const S = m.stairs, M = m.mezz;
  if (S && x > S.x0 && x < S.x1 && z > S.z0 && z < S.z1) {
    const u = S.up, k = u.z ? (u.z > 0 ? (z - S.z0) : (S.z1 - z)) / (S.z1 - S.z0) : (u.x > 0 ? (x - S.x0) : (S.x1 - x)) / (S.x1 - S.x0);
    return S.y0 + (S.y1 - S.y0) * k;
  }
  if (M && x > M.x0 && x < M.x1 && z > M.z0 && z < M.z1) return M.y;
  return m.y;
}
// Where the mech can stand: inside its warehouse, clear of the crate stacks at its level, on ground level with where it is
// (no walking off the mezzanine or under it; the stairs are the only way between, all its feet on them).
function mechFree(ms, x, z) {
  const r = 1.5, Z = ms.m.zone, h = ms.y == null ? ms.m.y : ms.y, q = 1.2;
  if (!(x > Z.min[0] + r && x < Z.max[0] - r && z > Z.min[2] + r && z < Z.max[2] - r)) return false;
  if (ms.lava && h < ms.m.y + 1 && ms.lava.some(b => x > b.min[0] - r && x < b.max[0] + r && z > b.min[2] - r && z < b.max[2] + r)) return false;   // (the foundry: it keeps to the island)
  if (ms.m.mezz) for (const [ox, oz] of [[0, 0], [q, 0], [-q, 0], [0, q], [0, -q]]) if (Math.abs(mechGround(ms.m, x + ox, z + oz) - h) > 0.9) return false;
  return !ms.solid.some(b => (b.mechBlock || (b.max[1] > h + 0.3 && b.min[1] < h + 3)) && x > b.min[0] - r && x < b.max[0] + r && z > b.min[2] - r && z < b.max[2] + r);
}
// You're up on the 2F and it isn't (or the other way round) for a moment: it takes the stairs (user 2026-12-07: "stairs to 2f so
// robot can come up"). The way to walk, or null when it's on your level.
function mechClimbDir(st, ms, pl, dt) {
  const m = ms.m, S = m.stairs, M = m.mezz;
  if (!S) return null;
  const plUp = pl.pos.y > M.y - 0.4, up = ms.y > M.y - 0.05;
  const onS = !up && ms.y > m.y + 0.05;
  ms.away = plUp !== up ? (ms.away || 0) + dt : 0;
  if (!onS && ms.away < CFG.MECH_CLIMB_WAIT) return null;
  // In the stairs' own terms: a = along the climb (0 at the foot), b = across from the middle.
  const u = S.up, c = { x: (S.x0 + S.x1) / 2, z: (S.z0 + S.z1) / 2 }, L = u.z ? S.z1 - S.z0 : S.x1 - S.x0;
  const a = (ms.pos.x - c.x) * u.x + (ms.pos.z - c.z) * u.z + L / 2, b = (ms.pos.x - c.x) * -u.z + (ms.pos.z - c.z) * u.x;
  const goUp = plUp;                                                   // on the stairs: whichever way you are
  const lined = Math.abs(b) < 0.5;
  const toA = onS ? (goUp ? L + 2.2 : -1.9) : goUp ? (lined && a > -2.5 ? L + 2.2 : -1.9) : (lined && a < L + 2.8 ? -1.9 : L + 2.2);
  const across = onS || lined ? -b * 4 : -b;                             // on the stairs: square up to the middle first
  const da = toA - a;
  return { x: u.x * da + -u.z * across, z: u.z * da + u.x * across };
}
// One step along (vx, vz) (any length), sliding round a crate stack; false if it couldn't move at all.
function mechStep(ms, vx, vz, step) {
  const n = Math.hypot(vx, vz);
  if (n < 1e-6) return false;
  const nx = vx / n * step, nz = vz / n * step;
  if (mechFree(ms, ms.pos.x + nx, ms.pos.z + nz)) { ms.pos.x += nx; ms.pos.z += nz; return true; }
  if (Math.abs(nx) > 1e-4 && mechFree(ms, ms.pos.x + nx, ms.pos.z)) { ms.pos.x += nx; return true; }
  if (Math.abs(nz) > 1e-4 && mechFree(ms, ms.pos.x, ms.pos.z + nz)) { ms.pos.z += nz; return true; }
  return false;
}
// Cover: the side of the crate stack nearest to it that's away from you (a free spot within reach), else straight back.
function mechCoverPt(ms, pl) {
  let best = null, bd = Infinity;
  for (const b of ms.solid) {
    const cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2;
    const ax = cx - pl.pos.x, az = cz - pl.pos.z, a = Math.hypot(ax, az) || 1;
    const reach = Math.hypot(b.max[0] - b.min[0], b.max[2] - b.min[2]) / 2 + 2.2;
    const p = { x: cx + ax / a * reach, z: cz + az / a * reach };
    if (!mechFree(ms, p.x, p.z)) continue;
    const d = Math.hypot(p.x - ms.pos.x, p.z - ms.pos.z);
    if (d < bd && d < CFG.MECH_COVER_R) { bd = d; best = p; }
  }
  return best;
}
// A free spot 11-15 m from you with a clear line from its head to yours, nearest to it (sixteen bearings x two ranges).
function mechShotSpot(ms, pl) {
  const head = headPt(pl), y = ms.y + 5.7;
  let best = null, bd = Infinity;
  for (const R of [12, 15]) for (let k = 0; k < 16; k++) {
    const a = k / 16 * Math.PI * 2, p = { x: pl.pos.x + Math.sin(a) * R, z: pl.pos.z + Math.cos(a) * R };
    const d = Math.hypot(p.x - ms.pos.x, p.z - ms.pos.z);
    if (d >= bd || !mechFree(ms, p.x, p.z) || segBlocked({ x: p.x, y, z: p.z }, head, ms.near)) continue;
    bd = d; best = p;
  }
  return best;
}
function mechMove(st, ms, pl, dt) {
  const dx = pl.pos.x - ms.pos.x, dz = pl.pos.z - ms.pos.z, d = Math.hypot(dx, dz) || 1;
  if (st.t < ms.stagger || ms.lockAt > 0 || ms.volley > 0) return;     // it plants its feet to shoot (and while staggered)
  let vx = 0, vz = 0, speed = CFG.MECH_SPEED, cl;
  if (st.t < ms.coverUntil) {                                         // into cover, quick
    const c = ms.coverPt;
    if (c && Math.hypot(c.x - ms.pos.x, c.z - ms.pos.z) > 0.4) { vx = c.x - ms.pos.x; vz = c.z - ms.pos.z; speed *= CFG.MECH_COVER_RUN; }
    else if (!c) { vx = -dx; vz = -dz; speed *= CFG.MECH_COVER_RUN; }
  } else if ((cl = mechClimbDir(st, ms, pl, dt))) {
    if (mechStep(ms, cl.x, cl.z, speed * 1.1 * dt)) ms.walk += dt * 1.8;
    return;
  } else {
    // Hold a firing range: closer than MECH_NEAR it backs off, further than MECH_FAR (or out of sight a while) it comes on;
    // in between it strafes, flipping its way now and then or when it's walled in.
    ms.blind = ms.sees ? 0 : (ms.blind || 0) + dt;
    // Lost sight of you (a crate stack between): it goes to the nearest spot at its range it can shoot you from.
    if (ms.blind > 0.5) {
      if (!(ms.peekAt > st.t)) { ms.peek = mechShotSpot(ms, pl); ms.peekAt = st.t + 0.6; }
      if (ms.peek && Math.hypot(ms.peek.x - ms.pos.x, ms.peek.z - ms.pos.z) > 0.4) {
        if (mechStep(ms, ms.peek.x - ms.pos.x, ms.peek.z - ms.pos.z, speed * 1.25 * dt)) { ms.walk += dt * 2; return; }
        ms.peek = null;                                                // blocked: strafe a while instead
      }
    } else ms.peek = null;
    if (!(ms.strafeAt > st.t)) { ms.side = -(ms.side || 1); ms.strafeAt = st.t + CFG.MECH_STRAFE_T * (0.7 + 0.6 * ((ms.walk * 7.3) % 1)); }
    const sx = -dz / d * ms.side, sz = dx / d * ms.side;
    const radial = d < CFG.MECH_NEAR ? -1 : d > CFG.MECH_FAR || ms.blind > 1.5 ? 1 : 0;
    vx = sx * (radial ? 0.45 : 1) + dx / d * radial; vz = sz * (radial ? 0.45 : 1) + dz / d * radial;
  }
  if (mechStep(ms, vx, vz, speed * dt)) ms.walk += dt * 1.6 * speed / CFG.MECH_SPEED;
  else if (!(st.t < ms.coverUntil)) ms.strafeAt = 0;                 // walled in: the other way
}
// A plate came off (or the right plate staggered it): it ducks behind a crate stack for a moment.
function mechTakeCover(st, ms, pl) {
  if (!ms.m.zone) return;
  ms.coverPt = pl ? mechCoverPt(ms, pl) : null;
  ms.coverUntil = st.t + CFG.MECH_COVER;
  // It breaks off a shot to get there; a volley already going finishes - so it keeps its locked spot. (The long-standing freeze,
  // fixed 2026-12-10: armour shot off mid-volley sent it to cover with lockPt null; every tick fireBolt threw on it, forever.)
  ms.tell = -1; ms.lockAt = 0; if (!(ms.volley > 0)) ms.lockPt = null;
  ms.next = Math.max(ms.next, ms.coverUntil + 0.4);
}

// A shot on a mech's plate.
function mechShot(st, r, out) {
  const i = r.mech, ms = st.mechs[i], q = ms.q, part = r.part;
  out.mech = i; out.part = part;
  if (ms.phase !== "fight" || !q) { out.hit = "armour"; return out; }
  if (st.t < ms.lockUntil) { out.hit = "locked"; return out; }
  if (ms.dead[part] || !ms.parts[part]) { out.hit = "dead"; return out; }
  const e = mechLogEntry(st, q, i), opt = q.options[part];
  const wrong = () => {
    e.wrong.push(opt.text);
    ms.lockUntil = st.t + CFG.MECH_HP_LOCK;
    if (q.kind !== "order") ms.dead[part] = true;
    if (ms.volley <= 0) ms.tell = st.t + 0.35;           // and it opens fire
    st.events.push({ kind: "mechWrong", mech: i, part });
    out.hit = "mechWrong";
    return out;
  };
  // The right one takes a couple of hits (user 2026-12-07: "armor plates can take a couple hits"): what your gun needs on bay
  // steel (pistol 3, rifle 2, shotgun 1); a knife slash is MELEE_HITS. A wrong one still locks it on the first.
  if (q.kind === "order" ? opt.order !== ms.seq : !opt.ok) return wrong();
  ms.hits[part] = (ms.hits[part] || 0) + (r.melee ? (r.meleeHits || CFG.MELEE_HITS) : 1);
  const need = mechHitsNeeded(st);
  if (ms.hits[part] < need) {
    st.events.push({ kind: "mechHit", mech: i, part, n: ms.hits[part], need });
    out.hit = "mechHit"; out.n = ms.hits[part]; out.need = need;
    return out;
  }
  ms.hits = [0, 0, 0, 0];
  if (q.kind === "order") {
    ms.parts[part] = false; ms.seq++; ms.coverAsk = true;
    focusGain(st, "part");
    st.events.push({ kind: "partOff", mech: i, part, n: ms.seq });
    out.hit = "partOff"; out.n = ms.seq;
    if (ms.seq < q.options.length) return out;
  } else {
    ms.stagger = st.t + 1.2; ms.coverAsk = true;
    st.events.push({ kind: "mechCrit", mech: i, part });
    out.hit = "mechCrit";
  }
  e.ok = true; e.at = st.t;
  ms.round++;
  mechNextRound(st, i);
  return out;
}

const mechHitsNeeded = st => { const g = activeGun(st); return (g && g.spec && g.spec.hits) || CFG.HITS_RIGHT; };

// The rifle on the warehouse gantry (world.js m.rack): one mag, no reloads. E within reach takes it (your pistol goes on your
// back); spent, or the mech down, it's dropped and the pistol's back in your hand's place (holstered).
// Sprint "tour": a warehouse can have several (m.racks, each a rifle or a shotgun); ms.taken[k]; one in hand at a time (taking
// another drops the one you have).
const mechRacks = m => m.racks || (m.rack ? [m.rack] : []);
function rackNear(st, pl) {
  for (let i = 0; i < (st.mechs || []).length; i++) {
    const ms = st.mechs[i];
    if (ms.phase === "dead") continue;
    const k = mechRacks(ms.m).findIndex((r, j) => !(ms.taken || [])[j] && Math.hypot(pl.pos.x - r.x, pl.pos.z - r.z) < CFG.PICKUP_RANGE && Math.abs(pl.pos.y - r.y) < 1.5);
    if (k >= 0) return { i, k, r: mechRacks(ms.m)[k] };
  }
  return null;
}
function stageRackPickup(st, pl) {
  if (!st.running || st.done || st.gun) return false;
  const n = rackNear(st, pl);
  if (!n) return false;
  const ms = st.mechs[n.i], kind = n.r.kind || "rifle";
  (ms.taken = ms.taken || [])[n.k] = true;
  if (n.k === 0) ms.rackTaken = true;
  if (!st.sideSaved) st.sideSaved = st.side;
  st.side = Object.assign(createGun(kind), { mag: CFG.GUNS[kind].mag - 1, chamber: true, out: true, oneMag: true, from: n.i });
  st.events.push({ kind: "rackPickup", mech: n.i, gun: kind }, { kind: "draw" });
  return true;
}
function rackDrop(st, why) {
  if (!st.side || !st.side.oneMag) return;
  st.side = st.sideSaved || st.side; st.sideSaved = null;
  if (st.side) st.side.out = false;
  st.events.push({ kind: "rackDrop", why });
}

// E near a kneeling mech: the finisher.
function mechFinishNear(st, pl) {
  return st.mechs.findIndex(ms => ms.phase === "down" && !(ms.ceilK > 0) && !ms.falling && Math.hypot(pl.pos.x - ms.pos.x, pl.pos.z - ms.pos.z) < CFG.MECH_FINISH_R && Math.abs(pl.pos.y - ms.y) < 3);
}
function stageFinish(st, pl) {
  if (!st.running || st.done || st.qte) return false;
  const i = mechFinishNear(st, pl);
  if (i < 0) return false;
  const ms = st.mechs[i];
  const q = ms.finish.length ? ms.finish[ms.done % ms.finish.length] : null;
  if (!q) { ms.phase = "dead"; st.events.push({ kind: "mechDown", mech: i }); return true; }
  ms.phase = "finish";
  st.qte = { mech: i, q, left: CFG.QTE_TIME, n: ms.done };
  st.events.push({ kind: "qteStart", mech: i });
  return true;
}
// A key 1-4 in the finisher (the option at that slot).
function stageQteKey(st, slot) {
  const Q = st.qte;
  if (!Q || slot < 0 || slot >= Q.q.options.length) return "ignored";
  const i = Q.mech, ms = st.mechs[i], q = Q.q, e = mechLogEntry(st, q, i);
  if (q.options[slot].ok) {
    e.ok = e.ok !== false && !e.wrong.length; e.at = st.t;
    ms.done++;
    st.events.push({ kind: "qteRight", mech: i, n: ms.done });
    if (ms.done >= CFG.QTE_N) {
      st.qte = null; ms.phase = "dead";
      focusGain(st, "mech");
      st.events.push({ kind: "mechDown", mech: i });
      return "down";
    }
    Q.q = ms.finish[ms.done % ms.finish.length]; Q.left = CFG.QTE_TIME;
    return "right";
  }
  e.wrong.push(q.options[slot].text);
  qteFail(st);
  return "wrong";
}
// Wrong (or too slow) in the finisher (user 2026-12-07: "wrong answer on finisher and you get slammed away and it gets up
// with an easy question"): it throws you off (mechThrow, applied by the page on qteWrong) and stands back up with its armour
// on and ONE easy pick (content.mech.easy) as its round; shoot that and it kneels again. Finisher rights so far are kept,
// the missed question goes to the back. With no easy question left it just stays down.
function qteFail(st, timeout = false) {
  const i = st.qte.mech, ms = st.mechs[i];
  st.qte = null; ms.phase = "down";
  ms.done = Math.max(0, ms.done);
  ms.finish.push(ms.finish.splice(ms.done % ms.finish.length, 1)[0]);
  const easy = ms.easy && ms.easy.length ? ms.easy.shift() : null;
  if (easy) {
    ms.rounds.splice(ms.round, 0, easy);
    ms.phase = "fight"; ms.parts = [true, true, true, true]; ms.hits = [0, 0, 0, 0];
    ms.lockUntil = 0; ms.stagger = st.t + 1.0; ms.next = st.t + 2.2; ms.tell = -1; ms.lockAt = 0; ms.volley = 0;
    mechNextRound(st, i);
    st.events.push({ kind: "mechUp", mech: i });
  }
  st.events.push({ kind: "qteWrong", mech: i, timeout, up: !!easy });
}
// The throw: you go flying back from it, and up.
function mechThrow(st, pl, i) {
  const ms = st.mechs[i];
  if (!ms) return;
  const dx = pl.pos.x - ms.pos.x, dz = pl.pos.z - ms.pos.z, d = Math.hypot(dx, dz) || 1;
  pl.vel.x = dx / d * CFG.QTE_SLAM; pl.vel.z = dz / d * CFG.QTE_SLAM; pl.vel.y = 5;
  pl.onGround = false; pl.sliding = false;
}
// The finisher's clock is real time.
function qteTick(st, realDt) {
  if (!st.qte) return;
  st.qte.left -= realDt;
  if (st.qte.left <= 0) { const e = mechLogEntry(st, st.qte.q, st.qte.mech); e.wrong.push("(too slow)"); qteFail(st, true); }
}

// ------------------------------------------------------------------------------- pick the door
// A hall's cross-room (world.js): four labelled doorways, two on the floor, two up on the mezzanine. The right one
// lets you through; a wrong one slams its shutter as you reach it - you double back (user 2026-12-06 picked "pick
// the door": no time penalty, just the running). Its question: content.doors, else the gate pool (campaigns).
function choiceQuestion(st, i) {
  const cs = st.choices && st.choices[i];
  if (!cs) return null;
  if (!cs.q) {
    if (st.content.doors && st.content.doors.length) cs.q = st.content.doors[st.dq++ % st.content.doors.length];
    else {   // campaigns: the gate pool from the back, on the counter the mechs use (gates take it from the front): no repeats
      const back = (st.content.gates || []).filter(q => q.options && q.options.length === 4).reverse();
      if (back.length) cs.q = back[st.mq++ % back.length];
    }
  }
  return cs.q;
}
function choicesTick(st, pl) {
  (st.course.choices || []).forEach((ch, ci) => {
    const cs = st.choices[ci], q = choiceQuestion(st, ci);
    if (!cs || cs.done || !q) return;
    ch.doors.forEach((d, i) => {
      if (cs.slammed[i] || cs.done) return;
      // d.n points out of the wall at you: how far in front of its face you are, how far off its middle, on its level?
      const dx = pl.pos.x - d.c.x, dz = pl.pos.z - d.c.z, ahead = dx * d.n.x + dz * d.n.z, lat = Math.abs(dx * d.n.z - dz * d.n.x);
      if (lat > d.w / 2 + 0.25 || pl.pos.y < d.y0 - 0.6 || pl.pos.y > d.y0 + 1.4) return;
      let e = st.log.find(x => x.id === q.id);
      const entry = () => e || (st.log.push(e = { id: q.id, prompt: q.prompt, sub: q.sub, answer: q.answer, ref: q.ref, note: q.note, wrong: [], door: ci }), e);
      if (q.options[i] && q.options[i].ok) {
        if (ahead < -0.2 && ahead > -1.5) {   // through it
          cs.done = true; entry().ok = !entry().wrong.length; e.at = st.t;
          st.events.push({ kind: "doorRight", choice: ci, door: i });
        }
        return;
      }
      if (ahead < 0.25 || ahead > 2.4) return;   // a wrong one slams before you reach its face (never on top of you)
      cs.slammed[i] = true;
      doorShut(ch, i, true);
      entry().wrong.push(q.options[i].text);
      st.events.push({ kind: "doorSlam", choice: ci, door: i, x: d.c.x, y: d.c.y, z: d.c.z });
    });
  });
}

// --------------------------------------------------------------------------------------- the knife
// The laser knife (user 2026-12-06: "a knife that we can use while running? then its just right click to draw and bullet time
// and left click is melee"): what's in your hand when no gun is out. A slash reaches MELEE_R in a MELEE_ARC cone and takes the
// nearest thing there: a drone, a sentry (from the gantry you can reach some), the mech's armour (as good as a shot: the right
// part answers, the wrong one locks it). Not bay steel (the box rule) and not breakers. MELEE_COOL between slashes.
// o: { reach, arc, hits, cool } for the stab / the charged stab (CFG.STAB_* / HEAVY_*); a slash by default.
function stageMelee(st, eye, f, o = {}) {
  if (!st.running || st.done || st.qte || activeGun(st) || st.t < (st.meleeAt || 0)) return { swung: false };
  st.meleeAt = st.t + (o.cool || CFG.MELEE_COOL);
  st.events.push({ kind: "slash" });
  const R = o.reach || CFG.MELEE_R, cosA = Math.cos(o.arc || CFG.MELEE_ARC);
  const reach = p => {
    const dx = p.x - eye.x, dy = p.y - eye.y, dz = p.z - eye.z, d = Math.hypot(dx, dy, dz);
    return d < R && d > 1e-6 && (dx * f.x + dy * f.y + dz * f.z) / d > cosA ? d : -1;
  };
  let best = null;
  const take = (d, what, extra) => { if (d >= 0 && (!best || d < best.d)) best = { d, what, ...extra }; };
  (st.drones || []).forEach((dr, i) => { if (dr.alive) take(reach(dr), "drone", { i }); });
  (st.sentries || []).forEach((S, i) => { if (S.alive) take(reach(S.s), "sentry", { i }); });
  (st.foes || []).forEach((F, i) => { if (F.alive && F.kind !== "grid" && !(F.kind === "shield" && F.shield)) take(reach(foeAt(F)), "foe", { i }); });
  (st.mechs || []).forEach((ms, i) => { if (ms.phase === "fight") mechPlates(st, i).forEach(p => { if (p.live) take(reach(p), "mech", { mech: i, part: p.part, p }); }); });
  if (!best) return { swung: true, hit: null };
  const out = { swung: true, hit: best.what };
  if (best.what === "drone") {
    const dr = st.drones[best.i]; dr.alive = false; focusGain(st, "drone");
    st.events.push({ kind: "droneDown", x: dr.x, y: dr.y, z: dr.z, what: dr.kind }); out.point = { x: dr.x, y: dr.y, z: dr.z };
  } else if (best.what === "foe") {
    const r = foeShot(st, { foe: best.i, part: -1 }, {}); out.point = r.point; out.foeHit = r.hit;
  } else if (best.what === "sentry") {
    const S = st.sentries[best.i]; S.alive = false; S.hp = 0; focusGain(st, "sentry");
    st.events.push({ kind: "sentryDown", sentry: best.i, x: S.s.x, y: S.s.y, z: S.s.z }); out.point = { ...S.s };
  } else {
    const r = mechShot(st, { mech: best.mech, part: best.part, melee: true, meleeHits: o.hits }, {});
    out.mechHit = r.hit; out.point = { x: best.p.x, y: best.p.y, z: best.p.z };
  }
  st.events.push({ kind: "slashHit", what: best.what });
  return out;
}

// The sword lunge's lock-on (user 2026-12-10: "player momentum lunge with the knife stab a la halo energy sword"): the nearest live
// target within R of the eye and arc of the look, as a getter (drones and foes move; null once it's down). No side effects.
function meleeTarget(st, eye, f, R, arc) {
  const cosA = Math.cos(arc); let best = null;
  const take = (get, what) => {
    const p = get(); if (!p) return;
    const dx = p.x - eye.x, dy = p.y - eye.y, dz = p.z - eye.z, d = Math.hypot(dx, dy, dz);
    if (d < R && d > 1e-6 && (dx * f.x + dy * f.y + dz * f.z) / d > cosA && (!best || d < best.d)) best = { d, get, what };
  };
  (st.drones || []).forEach(dr => take(() => dr.alive ? dr : null, "drone"));
  (st.sentries || []).forEach(S => take(() => S.alive ? S.s : null, "sentry"));
  (st.foes || []).forEach(F => { if (F.kind !== "grid") take(() => F.alive && !(F.kind === "shield" && F.shield) ? foeAt(F) : null, "foe"); });
  (st.mechs || []).forEach((ms, i) => { if (ms.phase === "fight") mechPlates(st, i).forEach(p => { if (p.live) take(() => { const q = ms.phase === "fight" && mechPlates(st, i).find(x => x.part === p.part); return q && q.live ? q : null; }, "mech"); }); });
  return best;
}

// Everything that moves and shoots, one tick.
function enemiesTick(st, pl, dt) {
  if (!st.sentries || !st.running || st.done || st.mode === "range") return;
  if (!st.bot) choicesTick(st, pl);
  if (st.side && st.side.oneMag) {   // the gantry rifle: dropped when it's spent or its mech is down
    const g = st.side, ms = st.mechs[g.from];
    if (!g.chamber && !g.mag) rackDrop(st, "empty");
    else if (ms && ms.phase === "dead") rackDrop(st, "down");
  }
  trailTick(st, pl);
  checkpointsTick(st, pl);
  sentriesTick(st, pl, dt);
  mechsTick(st, pl, dt);
  foesTick(st, pl, dt);
  boltsTick(st, pl, dt);
}

// The ray test for stageRay: a sentry (a ball), a mech's live plate, or its body (stops the bullet).
function enemyRay(st, o, d, tMax) {
  let best = null;
  (st.sentries || []).forEach((S, i) => {
    if (!S.alive) return;
    const v = { x: S.s.x - o.x, y: S.s.y - o.y, z: S.s.z - o.z }, tc = v.x * d.x + v.y * d.y + v.z * d.z;
    if (tc <= 0 || tc >= (best ? best.t : tMax)) return;
    if (v.x * v.x + v.y * v.y + v.z * v.z - tc * tc < 0.45 * 0.45) best = { t: tc, what: "sentry", sentry: i };
  });
  (st.mechs || []).forEach((ms, i) => {
    if (ms.phase === "dead") return;
    const sh = bulwarkShieldT(ms, o, d);                                 // foes.js: the Bulwark's shield stops what hits it
    if (sh >= 0 && sh < (best ? best.t : tMax)) best = { t: sh, what: "mechBody", mech: i, shield: true };
    const ct = bulwarkCoreT(ms, o, d);                                   // its core, in the shield's middle: drops it a while
    if (ct >= 0 && ct < (best ? best.t + 0.6 : tMax)) best = { t: ct, what: "mechCore", mech: i };
    // Its limbs (two capsules each): armour on = a hit on that part; armour off, the bare frame just stops the bullet.
    for (const p of mechPlates(st, i)) for (const [a, b, r] of p.segs) {
      const t = rayCapsule(o, d, a, b, p.live ? r : r * 0.6);
      if (t < 0 || t >= (best ? best.t : tMax)) continue;
      best = p.live ? { t, what: "mech", mech: i, part: p.part } : { t, what: "mechBody", mech: i };
    }
    // Its body: a box round the (small) torso and head.
    const L = mechRigLocal(ms), cw = mechToWorld(ms, L.chest), hw = MECH_RIG.chestW;
    for (const [y1, y2, h] of [[cw.y - MECH_RIG.chestUp * 0.5, cw.y + MECH_RIG.chestUp * 0.5 + 0.8, hw]]) {
      const b = { min: [cw.x - h, y1, cw.z - h], max: [cw.x + h, y2, cw.z + h] };
      let t0 = 0, t1 = best ? best.t : tMax, ok = true;
      for (let a = 0; a < 3 && ok; a++) {
        const oa = [o.x, o.y, o.z][a], da = [d.x, d.y, d.z][a];
        if (Math.abs(da) < 1e-9) { if (oa < b.min[a] || oa > b.max[a]) ok = false; continue; }
        let ta = (b.min[a] - oa) / da, tb = (b.max[a] - oa) / da;
        if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
        if (t0 > t1) ok = false;
      }
      if (ok) best = { t: t0, what: "mechBody", mech: i };
    }
  });
  return best;
}
function sentryShot(st, r, out) {
  const S = st.sentries[r.sentry];
  out.sentry = r.sentry;
  if (--S.hp > 0) { out.hit = "sentryHit"; st.events.push({ kind: "sentryHit", sentry: r.sentry }); return out; }
  S.alive = false;
  focusGain(st, "sentry");
  st.events.push({ kind: "sentryDown", sentry: r.sentry, x: S.s.x, y: S.s.y, z: S.s.z });
  out.hit = "sentryDown";
  return out;
}
