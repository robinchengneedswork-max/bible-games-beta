// drones.js — nuisance drones and gate security drones (user 2026-12-04: "nuisance drones to shoot could be
// fun"; "if you don't hit it right, then you have to survive 5 extra seconds"). Pure, vm-tested; stage.js's
// ray and shot see them, main.js ticks them with the player, render.js draws them.
//
// Nuisance: no timer any more (user 2026-12-06: standing still reading "i dont have to keep fending them off"; "hide behind
// the low ridge every so often and pop up to surprise me"). Each one waits in a nest (world.js: crouched behind a parapet at a
// deck's edge) and pops up over it when you come within NEST_R on its level; then it comes for
// your head. It's slower than a sprint and turns wide, so once you're past it you leave it behind; let it reach you and it zaps you -
// your speed halves and the screen fills with static for a moment. Shoot it (any gun) and it's gone. Never near
// a bay you're shooting, never in range mode, and no time either way: drones are trouble, not score.
// Security: a wrong breaker launches two from the top of the gate for the lockout - the five seconds you have
// to get through. They dive harder.

function createDrones(st, seed) {
  st.drones = [];
  st.drng = mulberry((seed >>> 0) ^ 0x51ed270b);
  st.nests = (st.course.nests || []).map(() => ({ used: false }));
}

function spawnDrone(st, at, kind, vel = { x: 0, y: 0, z: 0 }) {
  // Never inside something: up to 8 m higher until it's in the clear, else no drone.
  const boxes = st.course.boxes, R = CFG.DRONE_R;
  let k = 0;
  while (boxes.some(b => droneIn(at, b, R)) && k < 16) { at = { ...at, y: at.y + 0.5 }; k++; }
  if (k >= 16) return;
  st.drones.push({ x: at.x, y: at.y, z: at.z, vx: vel.x, vy: vel.y, vz: vel.z, kind, alive: true, born: st.t, ph: st.drng() * 6.28 });
  st.events.push({ kind: "drone", what: kind });
}

// The player's head and which way they're heading (velocity, or their facing when still).
function headOf(pl) {
  const hs = Math.hypot(pl.vel.x, pl.vel.z);
  const f = hs > 1 ? { x: pl.vel.x / hs, z: pl.vel.z / hs } : { x: -Math.sin(pl.yaw), z: -Math.cos(pl.yaw) };
  return { x: pl.pos.x, y: pl.pos.y + 1.6, z: pl.pos.z, f };
}

function dronesTick(st, pl, dt) {
  if (!st.drones || !st.running || st.done || st.mode === "range") return;
  const h = headOf(pl);
  // A new nuisance drone, ahead of you - unless you're at a bay with its steel up.
  const bay = currentBay(st), atBay = bay && Math.hypot(pl.pos.x - bay.box.x, pl.pos.z - bay.box.z) < 30;
  (st.course.nests || []).forEach((n, i) => {
    const ns = st.nests[i];
    if (ns.used || atBay || st.gun || Math.abs(pl.pos.y - n.y) > 5 || Math.hypot(pl.pos.x - n.x, pl.pos.z - n.z) > CFG.NEST_R) return;
    ns.used = true;
    const before = st.drones.length;
    const kind = n.kind || (st.drng() < 1 / CFG.HORNET_EVERY ? "hornet" : "nuisance");   // a mixed section's nest says (mixRecipe "hornets")
    spawnDrone(st, { x: n.x, y: n.y, z: n.z }, kind, { x: -n.out.x * 1.5, y: 7, z: -n.out.z * 1.5 });   // up over the parapet
    const d = st.drones[before];
    if (d) { d.climb = st.t + 0.4; d.nest = i; st.events.push({ kind: "dronePop", x: n.x, y: n.y, z: n.z, what: d.kind }); }
  });
  for (const d of st.drones) {
    if (!d.alive) continue;
    const age = st.t - d.born, sec = d.kind === "security", hor = d.kind === "hornet";
    // Seek a point just in front of your face, with a wobble; capped speed, a little inertia.
    const climbing = st.t < (d.climb || 0);
    const tx = h.x + h.f.x * 1.2 + Math.sin(st.t * 3.1 + d.ph) * 0.8, ty = h.y + Math.sin(st.t * 2.3 + d.ph) * 0.4, tz = h.z + h.f.z * 1.2 + Math.cos(st.t * 2.7 + d.ph) * 0.8;
    const dx = tx - d.x, dy = (climbing ? Math.max(ty, d.y + 3) : ty) - d.y, dz = tz - d.z, l = Math.hypot(dx, dy, dz) || 1;
    const top = hor ? CFG.HORNET_SPEED : sec ? CFG.DRONE_SPEED * 1.35 : CFG.DRONE_SPEED, acc = hor ? 26 : sec ? 22 : 12;
    d.vx += (dx / l * top - d.vx) * Math.min(1, acc * dt / top);
    d.vy += (dy / l * top - d.vy) * Math.min(1, acc * dt / top);
    d.vz += (dz / l * top - d.vz) * Math.min(1, acc * dt / top);
    // Walls (user 2026-12-05: drones "don't have collision"): it moves one axis at a time against the boxes near it;
    // blocked sideways, it climbs for a while to get over what's in the way.
    if ((d.look = (d.look || 0) - dt) <= 0) { d.look = CFG.DRONE_LOOK; d.near = st.course.boxes.filter(b => droneIn(d, b, 4)); }
    for (const ax of ["x", "z", "y"]) {
      const v = "v" + ax, was = d[ax];
      d[ax] += d[v] * dt;
      if (!d.near.some(b => droneIn(d, b, CFG.DRONE_R))) continue;
      d[ax] = was; d[v] = -d[v] * 0.2;
      if (ax !== "y") { d.climb = st.t + 0.7; d.vy = Math.max(d.vy, top * 0.6); }
    }
    const near = Math.hypot(d.x - h.x, d.y - h.y, d.z - h.z);
    // It shoots (user 2026-12-10: "drones are still too nice"): in range and in sight, every DRONE_FIRE_EVERY s a LOCK (laser holds,
    // beeps, LOCK_TIME) then one bolt at where you'd be - move on the beeps. A hit = shot down, as a sentry's.
    if (st.bolts && !st.bot && d.kind !== "escort") {
      if (d.lockAt > 0) { if (st.t >= d.lockAt) { fireBolt(st, d, d.lockPt, "drone"); d.lockAt = 0; d.lockPt = null; d.shotAt = st.t + CFG.DRONE_FIRE_EVERY; } }
      else if (near < CFG.DRONE_FIRE_R && near > CFG.DRONE_FIRE_MIN && st.t >= (d.shotAt || (d.shotAt = st.t + CFG.DRONE_FIRE_FIRST)) && !segBlocked(d, h, d.near || [])) {
        d.lockAt = st.t + CFG.LOCK_TIME; d.lockPt = leadAt(d, pl, CFG.LOCK_TIME);
        st.events.push({ kind: "lock", x: d.x, y: d.y, z: d.z });
      }
    }
    if (near < CFG.DRONE_ZAP_R) {
      d.alive = false;
      droneZap(st, pl, d);
    } else if (age > (sec ? 10 : hor ? 9 : 14) || near > 70) d.alive = false;   // gives up / left behind
  }
  st.drones = st.drones.filter(d => d.alive || st.t - d.born < 0.1);
}

// The zap (user 2026-12-10: "make the consequences worse"): your run is halved AND it knocks you - away from it and a little
// up, off whatever you were riding or running along (a pipe, a zip, a wall, a ladder, a ledge you were pulling up onto). On a
// deck that's a stumble; at an edge or over a gap it's a fall. Static on the screen for DRONE_ZAP s.
function droneZap(st, pl, d) {
  const dx = pl.pos.x - d.x, dz = pl.pos.z - d.z, l = Math.hypot(dx, dz) || 1, k = d.kind === "hornet" ? 1.3 : 1;
  pl.vel.x = pl.vel.x * 0.5 + dx / l * CFG.DRONE_SHOVE * k; pl.vel.z = pl.vel.z * 0.5 + dz / l * CFG.DRONE_SHOVE * k;
  pl.vel.y = Math.max(pl.vel.y, 2.2);
  const off = !!(pl.line || pl.wall || pl.ladder || pl.mantle);
  pl.line = null; pl.wall = null; pl.ladder = null; pl.mantle = null; pl.onGround = false;
  st.zapUntil = st.t + CFG.DRONE_ZAP;
  st.events.push({ kind: "zap", x: d.x, y: d.y, z: d.z, knocked: off, what: d.kind });
}

// A wrong breaker: two security drones off the top of the gate.
function launchSecurity(st, g) {
  const G = st.course.gates[g];
  if (!G || !st.drones) return;
  for (const s of [-1, 1]) {
    const p = G.sign;
    spawnDrone(st, { x: p.x + p.nx * 0.8 - p.nz * s * 2.5, y: p.y + 1.6, z: p.z + p.nz * 0.8 + p.nx * s * 2.5 }, "security", { x: p.nx * 6, y: 2, z: p.nz * 6 });
  }
}

// The ray test for stageRay: the nearest live drone (a ball of DRONE_R) closer than tMax.
function droneRay(st, o, d, tMax) {
  let best = null;
  for (const [i, dr] of (st.drones || []).entries()) {
    if (!dr.alive) continue;
    const v = { x: dr.x - o.x, y: dr.y - o.y, z: dr.z - o.z }, tc = v.x * d.x + v.y * d.y + v.z * d.z;
    if (tc <= 0 || tc >= (best ? best.t : tMax)) continue;
    if (v.x * v.x + v.y * v.y + v.z * v.z - tc * tc < CFG.DRONE_R * CFG.DRONE_R) best = { t: tc, what: "drone", drone: i };
  }
  return best;
}

// Is a point within r of a box (its AABB grown by r)?
function droneIn(p, b, r) {
  return p.x > b.min[0] - r && p.x < b.max[0] + r && p.y > b.min[1] - r && p.y < b.max[1] + r && p.z > b.min[2] - r && p.z < b.max[2] + r;
}
