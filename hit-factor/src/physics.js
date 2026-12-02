// physics.js — the player's body. Pure: stepPlayer(pl, input, boxes, dt) and nothing else touches it.
//
// An axis-aligned box (feet at pos, HALF wide, h tall) against the course's boxes, moved one axis at a
// time. Ground: Quake acceleration + friction. Air: Quake strafing plus a little steering toward the
// view. Crouch at speed = a slide with a one-off boost; jump out of it and you keep the speed. Hold
// forward into a ledge in the air (or a low wall at a run) and you mantle onto it.
//
// input: { fwd, right (-1..1), jump (held), jumpPressed, slide (held), yaw }

function createPlayer(spawn) {
  return { pos: { x: spawn.x, y: spawn.y, z: spawn.z }, vel: { x: 0, y: 0, z: 0 }, yaw: spawn.yaw || 0, pitch: 0,
    h: CFG.STAND_H, onGround: false, sliding: false, crouched: false, slideCd: 0, coyote: 0, jumpBuf: 0, wall: null, lastWall: null,
    mantle: null, lastPlat: null, landed: 0, events: [] };
}

const forwardOf = yaw => ({ x: -Math.sin(yaw), z: -Math.cos(yaw) });
const rightOf = yaw => ({ x: Math.cos(yaw), z: -Math.sin(yaw) });

function overlaps(pl, b, h = pl.h, p = pl.pos, e = 1e-4) {
  return p.x + CFG.HALF > b.min[0] + e && p.x - CFG.HALF < b.max[0] - e &&
    p.y + h > b.min[1] + e && p.y < b.max[1] - e &&
    p.z + CFG.HALF > b.min[2] + e && p.z - CFG.HALF < b.max[2] - e;
}
const freeAt = (pl, boxes, p, h) => !boxes.some(b => overlaps(pl, b, h, p));

// The ledge in front of the player, if there is one to climb: a box whose top is between MANTLE_MIN and
// `max` above the feet, at reach distance ahead, with room to stand on it.
function findLedge(pl, boxes, max) {
  const f = forwardOf(pl.yaw);
  for (const reach of [CFG.HALF + 0.25, CFG.HALF + 0.55]) {
    const px = pl.pos.x + f.x * reach, pz = pl.pos.z + f.z * reach;
    for (const b of boxes) {
      if (px < b.min[0] || px > b.max[0] || pz < b.min[2] || pz > b.max[2]) continue;
      const rise = b.max[1] - pl.pos.y;
      if (rise < CFG.MANTLE_MIN || rise > max) continue;
      const end = { x: pl.pos.x + f.x * (reach + 0.35), y: b.max[1] + 0.001, z: pl.pos.z + f.z * (reach + 0.35) };
      if (freeAt(pl, boxes, end, CFG.LOW_H)) return { end, rise };
    }
  }
  return null;
}

function stepPlayer(pl, input, boxes, dt) {
  pl.yaw = input.yaw;
  pl.slideCd = Math.max(0, pl.slideCd - dt);
  pl.coyote = Math.max(0, pl.coyote - dt);
  pl.jumpBuf = input.jumpPressed ? CFG.JUMP_BUFFER : Math.max(0, pl.jumpBuf - dt);

  // Mid-mantle: carried up and over, then handed back the speed you came in with.
  if (pl.mantle) {
    const m = pl.mantle;
    m.t += dt;
    const k = Math.min(1, m.t / m.dur), up = Math.min(1, k * 1.6);
    pl.pos.x = m.from.x + (m.to.x - m.from.x) * k;
    pl.pos.z = m.from.z + (m.to.z - m.from.z) * k;
    pl.pos.y = m.from.y + (m.to.y - m.from.y) * up;
    if (k >= 1) {
      const f = forwardOf(pl.yaw);
      pl.vel = { x: f.x * m.speed, y: 0, z: f.z * m.speed };
      pl.mantle = null;
      pl.onGround = true;
      pl.h = CFG.LOW_H;     // stands up below, headroom permitting
    }
    return;
  }

  const f = forwardOf(pl.yaw), r = rightOf(pl.yaw);
  let wx = f.x * input.fwd + r.x * input.right, wz = f.z * input.fwd + r.z * input.right;
  const wl = Math.hypot(wx, wz);
  if (wl > 0) { wx /= wl; wz /= wl; }
  const hs = Math.hypot(pl.vel.x, pl.vel.z);

  // Slide / crouch / stand.
  if (input.slide && pl.onGround && !pl.sliding && hs > CFG.SLIDE_MIN) {
    pl.sliding = true;
    if (pl.slideCd === 0 && hs < CFG.SLIDE_BOOST_CAP) {
      pl.slideCd = CFG.SLIDE_COOLDOWN;
      const k = Math.min(hs + CFG.SLIDE_BOOST, CFG.SLIDE_BOOST_CAP) / hs;
      pl.vel.x *= k; pl.vel.z *= k;
    }
    pl.events.push("slide");
  }
  if (pl.sliding && (!input.slide || (pl.onGround && hs < CFG.SLIDE_END))) pl.sliding = false;
  const wantLow = input.slide || pl.sliding;
  if (wantLow) pl.h = CFG.LOW_H;
  else if (pl.h < CFG.STAND_H && freeAt(pl, boxes, pl.pos, CFG.STAND_H)) pl.h = CFG.STAND_H;
  pl.crouched = pl.h < CFG.STAND_H;

  // Mantle: in the air holding forward into a ledge, or a low wall at a run.
  if (input.fwd > 0) {
    const ledge = !pl.onGround ? findLedge(pl, boxes, CFG.MANTLE_MAX)
      : hs > 5 && !pl.sliding ? findLedge(pl, boxes, CFG.VAULT_MAX) : null;
    if (ledge) {
      pl.mantle = { from: { ...pl.pos }, to: ledge.end, t: 0, dur: CFG.MANTLE_TIME * (0.55 + 0.45 * ledge.rise / CFG.MANTLE_MAX),
        speed: Math.max(hs * 0.85, 5) };
      pl.vel = { x: 0, y: 0, z: 0 };
      pl.sliding = false;
      pl.events.push(ledge.rise <= CFG.VAULT_MAX ? "vault" : "mantle");
      return;
    }
  }

  // Wall-run: in the air, holding forward, moving fast along a wall you're touching. Lift, then a slow
  // sag; it ends after WALLRUN_TIME, off the end of the wall, or on letting go of W. Jump kicks you off.
  // The same wall can't be run twice without touching the ground.
  if (pl.onGround) { pl.lastWall = null; pl.wall = null; }   // landing ends a wall-run (it used to stay on, pinning you along the wall)
  if (!pl.onGround) {
    const c = wallContact(pl, boxes);
    if (pl.wall) {
      pl.wall.t += dt;
      const same = c && c.n.x === pl.wall.n.x && c.n.z === pl.wall.n.z;
      if (!same || pl.wall.t > CFG.WALLRUN_TIME || input.fwd <= 0) { pl.lastWall = pl.wall.box; pl.wall = null; }
    } else if (c && input.fwd > 0 && c.box !== pl.lastWall && pl.coyote <= 0) {   // properly airborne, not off a seam
      const into = pl.vel.x * c.n.x + pl.vel.z * c.n.z;
      const along = Math.hypot(pl.vel.x - c.n.x * into, pl.vel.z - c.n.z * into);
      if (along > CFG.WALLRUN_MIN) {
        pl.wall = { n: c.n, box: c.box, t: 0 };
        pl.vel.y = Math.max(-CFG.WALL_CATCH, pl.vel.y);   // catch: a fall softened, a rise kept (and spent below)
        pl.sliding = false;
        pl.events.push("wallrun");
      }
    }
  }
  if (pl.wall) {
    const n = pl.wall.n;
    if (pl.jumpBuf > 0) {
      pl.vel.x += n.x * CFG.WALLJUMP_OUT; pl.vel.z += n.z * CFG.WALLJUMP_OUT;
      pl.vel.y = CFG.JUMP_V;
      pl.jumpBuf = 0;
      pl.lastWall = pl.wall.box;
      pl.wall = null;
      pl.events.push("walljump");
    } else {
      // Along the wall only, pulled up toward wall-run speed, pressed lightly into it to keep contact.
      const into = pl.vel.x * n.x + pl.vel.z * n.z;
      let ax = pl.vel.x - n.x * into, az = pl.vel.z - n.z * into;
      const s = Math.hypot(ax, az) || 1;
      const tgt = s < CFG.WALLRUN_SPEED ? Math.min(CFG.WALLRUN_SPEED, s + CFG.WALL_ACCEL * dt) : s;
      ax *= tgt / s; az *= tgt / s;
      pl.vel.x = ax - n.x * 0.6; pl.vel.z = az - n.z * 0.6;
    }
  }

  // Jump (buffered, with coyote time). Out of a slide it keeps the slide's speed.
  if (pl.jumpBuf > 0 && (pl.onGround || pl.coyote > 0) && freeAt(pl, boxes, pl.pos, CFG.STAND_H)) {
    pl.vel.y = CFG.JUMP_V;
    pl.onGround = false;
    pl.coyote = 0;
    pl.jumpBuf = 0;
    pl.sliding = false;
    pl.h = input.slide ? CFG.LOW_H : CFG.STAND_H;
    pl.events.push("jump");
  }

  if (pl.onGround) {
    // Friction (very little in a slide), then accelerate toward the wish direction.
    // Let go of the keys and you plant your feet (STOP_FRICTION): small steps stay small, e.g. in a shooting box.
    const fr = pl.sliding ? CFG.SLIDE_FRICTION : wl > 0 ? CFG.FRICTION : CFG.STOP_FRICTION;
    const sp = Math.hypot(pl.vel.x, pl.vel.z);
    if (sp > 0) {
      const drop = Math.max(sp, pl.sliding ? 0 : CFG.STOP_SPEED) * fr * dt;
      const k = Math.max(0, sp - drop) / sp;
      pl.vel.x *= k; pl.vel.z *= k;
    }
    if (!pl.sliding && wl > 0) accelerate(pl, wx, wz, (pl.crouched ? CFG.CROUCH_RUN : input.sprint === false ? CFG.WALK : CFG.RUN) * (input.ads ? CFG.ADS_MOVE : 1), CFG.ACCEL, dt);
  } else if (wl > 0 && !pl.wall) {
    accelerate(pl, wx, wz, CFG.RUN, CFG.AIR_ACCEL, dt, CFG.AIR_CAP);
    // Holding W alone bends your flight toward where you look.
    if (input.fwd > 0 && !input.right) {
      const sp = Math.hypot(pl.vel.x, pl.vel.z);
      if (sp > 0.5) {
        const cur = Math.atan2(pl.vel.x, pl.vel.z), want = Math.atan2(f.x, f.z);
        let d = want - cur;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        const turn = Math.max(-CFG.AIR_CONTROL * dt, Math.min(CFG.AIR_CONTROL * dt, d)), a = cur + turn;
        pl.vel.x = Math.sin(a) * sp; pl.vel.z = Math.cos(a) * sp;
      }
    }
  }

  pl.vel.y -= (pl.wall && pl.vel.y <= 0 ? CFG.WALL_GRAVITY : CFG.GRAVITY) * dt;   // on a wall: rise as normal, sink slowly
  const wasGround = pl.onGround;
  move(pl, boxes, dt);
  if (wasGround && !pl.onGround && pl.vel.y <= 0) pl.coyote = CFG.COYOTE;
  if (!wasGround && pl.onGround) pl.events.push("land");
}

// Quake's PM_Accelerate: gain accel x wishSpeed per second along the wish direction, until the speed
// along it reaches cap (wishSpeed on the ground; AIR_CAP in the air, which is what makes strafing work).
function accelerate(pl, wx, wz, wishSpeed, accel, dt, cap = wishSpeed) {
  const cur = pl.vel.x * wx + pl.vel.z * wz, add = cap - cur;
  if (add <= 0) return;
  const a = Math.min(accel * dt * wishSpeed, add);
  pl.vel.x += a * wx; pl.vel.z += a * wz;
}

// One axis at a time. Sideways bumps into anything low enough are stepped up; the rest stop you.
function move(pl, boxes, dt) {
  for (const ax of ["x", "z"]) {
    const d = pl.vel[ax] * dt;
    if (!d) continue;
    pl.pos[ax] += d;
    for (const b of boxes) {
      if (!overlaps(pl, b)) continue;
      const rise = b.max[1] - pl.pos.y;
      if (pl.onGround && rise > 0 && rise <= CFG.STEP && freeAt(pl, boxes, { ...pl.pos, y: b.max[1] + 0.001 }, pl.h)) {
        pl.pos.y = b.max[1] + 0.001;
        continue;
      }
      const i = ax === "x" ? 0 : 2;
      pl.pos[ax] = d > 0 ? b.min[i] - CFG.HALF - 1e-3 : b.max[i] + CFG.HALF + 1e-3;
      pl.vel[ax] = 0;
    }
  }
  pl.onGround = false;
  pl.pos.y += pl.vel.y * dt;
  for (const b of boxes) {
    if (!overlaps(pl, b)) continue;
    if (pl.vel.y <= 0) {
      pl.pos.y = b.max[1];
      pl.vel.y = 0;
      pl.onGround = true;
      if (b.plat) pl.lastPlat = b;
    } else {
      pl.pos.y = b.min[1] - pl.h - 1e-3;
      pl.vel.y = 0;
    }
  }
}

// A wall face the player's side is touching (within a few cm), tall enough to run on: { n, box }.
// n is the face's outward normal, horizontal and axis-aligned.
function wallContact(pl, boxes) {
  const E = 0.08, p = pl.pos, H = CFG.HALF;
  for (const b of boxes) {
    if (b.max[1] < p.y + 1.2 || b.min[1] > p.y + 0.3) continue;   // not tall enough beside the body
    const inZ = p.z > b.min[2] && p.z < b.max[2], inX = p.x > b.min[0] && p.x < b.max[0];
    if (inZ && Math.abs(p.x + H - b.min[0]) < E) return { n: { x: -1, z: 0 }, box: b };
    if (inZ && Math.abs(p.x - H - b.max[0]) < E) return { n: { x: 1, z: 0 }, box: b };
    if (inX && Math.abs(p.z + H - b.min[2]) < E) return { n: { x: 0, z: -1 }, box: b };
    if (inX && Math.abs(p.z - H - b.max[2]) < E) return { n: { x: 0, z: 1 }, box: b };
  }
  return null;
}

// Lean (Q / E): how far the eye may move sideways, as a fraction -1..1 of CFG.LEAN, without the head
// going into anything. right = the camera's right (unit, horizontal); want = -1..1.
function leanAllowed(pl, right, want, boxes) {
  const ey = pl.pos.y + eyeHeight(pl), m = 0.12;
  const inside = (x, y, z) => boxes.some(b => x > b.min[0] - m && x < b.max[0] + m && y > b.min[1] - m && y < b.max[1] + m && z > b.min[2] - m && z < b.max[2] + m);
  for (let k = want; Math.abs(k) > 0.001; k -= Math.sign(want) * 0.1) {
    if (Math.abs(k) < 0.1) return 0;
    if (!inside(pl.pos.x + right.x * CFG.LEAN * k, ey, pl.pos.z + right.z * CFG.LEAN * k)) return k;
  }
  return 0;
}

// Back onto the last platform stood on, facing down the course.
function respawn(pl, fallback) {
  const b = pl.lastPlat;
  const p = b ? { x: (b.min[0] + b.max[0]) / 2, y: b.max[1], z: Math.min(b.max[2] - 1, b.min[2] + 2) } : fallback;
  pl.pos = { x: p.x, y: p.y, z: p.z };
  pl.vel = { x: 0, y: 0, z: 0 };
  pl.sliding = false;
  pl.mantle = null;
  pl.wall = null;
  pl.events.push("respawn");
}

const eyeHeight = pl => pl.h - CFG.EYE_DROP;
