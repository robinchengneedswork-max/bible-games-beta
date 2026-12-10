// physics.js — the player's body. Pure: stepPlayer(pl, input, boxes, dt) and nothing else touches it.
//
// An axis-aligned box (feet at pos, HALF wide, h tall) against the course's boxes, moved one axis at a
// time. Ground: Quake acceleration + friction. Air: Quake strafing plus a little steering toward the
// view. Crouch at speed = a slide with a one-off boost; jump out of it and you keep the speed. Hold
// forward into a ledge in the air (or a low wall at a run) and you mantle onto it.
//
// input: { fwd, right (-1..1), jump (held), jumpPressed, slide (held), use (pressed: grab a ladder), yaw }
//
// Ladders (boxes.ladders, from world.js) are the slow way round a hard section (user 2026-12-03: "a
// secondary and less good pass condition"): fall into the section's pit, walk to the ladder on the far
// face, E / click to grab, W to climb, over the top. Jump lets go.

function createPlayer(spawn) {
  return { pos: { x: spawn.x, y: spawn.y, z: spawn.z }, vel: { x: 0, y: 0, z: 0 }, yaw: spawn.yaw || 0, pitch: 0,
    h: CFG.STAND_H, onGround: false, sliding: false, crouched: false, slideCd: 0, coyote: 0, jumpBuf: 0, wall: null, lastWall: null, climb: null, bump: null, turnTo: null,
    mantle: null, ladder: null, line: null, rung: 0, lastPlat: null, landed: 0, events: [] };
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

  // On a ladder: up and down it, nothing else. Off the top = a mantle onto the roof.
  if (pl.ladder) { climbLadder(pl, input, dt); return; }
  // On a rail or a zipline: carried along it (rideLine). Catching one: lineCatch, falling onto a rail / jumping into a cable.
  if (pl.line) { rideLine(pl, dt); return; }
  if (!pl.onGround && lineCatch(pl, boxes.lines)) { rideLine(pl, dt); return; }
  if (input.use) {
    const L = ladderInReach(pl, boxes.ladders);
    if (L) {
      pl.ladder = L; pl.wall = null; pl.sliding = false; pl.onGround = false; pl.rung = 0;
      pl.vel = { x: 0, y: 0, z: 0 };
      pl.events.push("ladder");
      return;
    }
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

  // Wall climb (user 2026-12-04, from Mirror's Edge: "run up to a wall with enough momentum and kick up a
  // couple steps off of it"): in the air, holding W, you hit a wall face-on at speed - you run up it,
  // higher the faster you came in (WALLCLIMB_V for up to WALLCLIMB_TIME), then the mantle above takes any
  // ledge that comes into reach. Jump mid-climb = kick off it backwards and turn round (the switchback).
  // Only out of a jump off the ground (pl.climbOk): not mid-wall-run or after a kick, so the chimney
  // still needs its zigzag. Once per wall until you touch the ground, like a wall-run.
  if (pl.onGround) pl.climb = null;
  if (pl.wall) pl.climbOk = false;
  const bump = pl.bump; pl.bump = null;
  if (!pl.climb && pl.climbOk && !pl.wall && !pl.onGround && bump && input.fwd > 0 && bump.box !== pl.lastWall && pl.coyote <= 0 && bump.sp > CFG.WALLCLIMB_MIN && pl.vel.y > -CFG.WALLCLIMB_FALL) {   // falling fast = too late, you slide down it
    const facing = -(f.x * bump.n.x + f.z * bump.n.z), tall = bump.box.max[1] > pl.pos.y + CFG.STAND_H + 0.3;
    if (facing > CFG.WALLCLIMB_FACING && tall) {
      const k = Math.min(1, (bump.sp - CFG.WALLCLIMB_MIN) / (CFG.RUN - CFG.WALLCLIMB_MIN));
      pl.climb = { n: bump.n, box: bump.box, t: 0, dur: CFG.WALLCLIMB_TIME * (0.45 + 0.55 * k) };
      pl.wall = null; pl.sliding = false; pl.climbOk = false;
      pl.events.push("wallclimb");
    }
  }
  if (pl.climb) {
    const c = pl.climb, n = c.n;
    c.t += dt;
    if (pl.jumpBuf > 0) {                        // kick off backwards: away from the wall, a full jump up, turned round
      pl.vel = { x: n.x * CFG.CLIMBKICK_OUT, y: CFG.JUMP_V, z: n.z * CFG.CLIMBKICK_OUT };
      pl.jumpBuf = 0; pl.lastWall = c.box; pl.climb = null;
      pl.turnTo = Math.atan2(-n.x, -n.z);         // the yaw that looks along n (main.js turns you, quickly)
      pl.events.push("climbkick");
    } else if (c.t > c.dur || input.fwd <= 0 || !wallContact(pl, boxes)) {
      pl.lastWall = c.box; pl.climb = null;       // ran out (or let go): you drop, and can still mantle a ledge in reach
    } else {
      pl.vel.x = -n.x * 0.6; pl.vel.z = -n.z * 0.6;   // pressed into it
      pl.vel.y = Math.max(pl.vel.y, CFG.WALLCLIMB_V);
    }
  }

  // Wall-run: in the air, holding forward, moving fast along a wall you're touching. Lift, then a slow
  // sag; it ends after WALLRUN_TIME, off the end of the wall, or on letting go of W. Jump kicks you off.
  // The same wall takes you again in the air only if you come back into it hard (WALL_RECATCH): kick off,
  // swing out, slam back. Just hanging on after the run times out does nothing.
  if (pl.onGround) { pl.lastWall = null; pl.wall = null; }   // landing ends a wall-run (it used to stay on, pinning you along the wall)
  if (!pl.onGround) {
    const c = wallContact(pl, boxes);
    if (pl.wall) {
      pl.wall.t += dt;
      const same = c && c.n.x === pl.wall.n.x && c.n.z === pl.wall.n.z;
      if (!same || pl.wall.t > CFG.WALLRUN_TIME || input.fwd <= 0) { pl.lastWall = pl.wall.box; pl.wall = null; }
    } else if (c && !pl.climb && input.fwd > 0 && (c.box !== pl.lastWall || (bump && bump.box === c.box && bump.into >= CFG.WALL_RECATCH)) && pl.coyote <= 0) {   // properly airborne, not off a seam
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
      // a shove along the wall (momentum: the kick is where Titanfall's speed comes from)
      { const i0 = pl.vel.x * n.x + pl.vel.z * n.z, ax = pl.vel.x - n.x * i0, az = pl.vel.z - n.z * i0, al = Math.hypot(ax, az);
        if (al > 0.5) { const k = Math.min(al + CFG.WALLJUMP_ALONG, Math.max(al, CFG.SPEED_CAP - 1)) / al; pl.vel.x = ax * k + n.x * i0; pl.vel.z = az * k + n.z * i0; } }
      pl.vel.x += n.x * CFG.WALLJUMP_OUT; pl.vel.z += n.z * CFG.WALLJUMP_OUT;
      pl.vel.y = CFG.JUMP_V;
      pl.jumpBuf = 0;
      pl.lastWall = pl.wall.box;
      pl.wall = null;
      pl.climbOk = false;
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
    pl.hops = pl.onGround && (pl.groundT || 0) < 0.05 ? (pl.hops || 0) + 1 : 0;   // straight back up off a landing: a bunny-hop chain (the ghost's Naruto run)
    pl.vel.y = CFG.JUMP_V;
    pl.onGround = false;
    pl.coyote = 0;
    pl.jumpBuf = 0;
    pl.sliding = false;
    pl.h = input.slide ? CFG.LOW_H : CFG.STAND_H;
    pl.climbOk = true;
    pl.events.push("jump");
  }

  // A skylight gives under you (world.js sky): out of the world, and you drop.
  if (pl.onGround) for (const g of boxes) {
    if (!g.glass || g.broken || Math.abs(pl.pos.y - g.max[1]) > 0.03) continue;
    if (pl.pos.x + CFG.HALF > g.min[0] && pl.pos.x - CFG.HALF < g.max[0] && pl.pos.z + CFG.HALF > g.min[2] && pl.pos.z - CFG.HALF < g.max[2]) {
      g.broken = true; g.min = [g.min[0], -1e4, g.min[2]]; g.max = [g.max[0], -1e4 + 0.01, g.max[2]];
      pl.onGround = false; pl.events.push("glass");
    }
  }
  // A roof fan under you: thrown up (keeps your run).
  for (const P of boxes.pads || []) {
    if (pl.vel.y < P.v * 0.5 && pl.pos.y > P.y - 0.05 && pl.pos.y < P.y + 0.9 && Math.hypot(pl.pos.x - P.x, pl.pos.z - P.z) < P.r) {
      pl.vel.y = P.v; pl.onGround = false; pl.coyote = 0; pl.sliding = false; pl.climbOk = true; pl.events.push("pad");
    }
  }
  pl.groundT = pl.onGround ? (pl.groundT || 0) + dt : 0;
  if (pl.onGround && pl.groundT > 0.15) pl.hops = 0;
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

  if (!pl.climb) pl.vel.y -= (pl.wall && pl.vel.y <= 0 ? CFG.WALL_GRAVITY : CFG.GRAVITY) * dt;   // on a wall: rise as normal, sink slowly
  const wasGround = pl.onGround, fallV = pl.vel.y;
  move(pl, boxes, dt);
  // Landing in a slide (crouch held) off a drop: the fall turns into forward speed.
  if (!wasGround && pl.onGround && input.slide && fallV < -CFG.DROP_SLIDE_MIN) {
    const sp = Math.hypot(pl.vel.x, pl.vel.z);
    if (sp > CFG.SLIDE_MIN) {
      const k = Math.min(sp + (-fallV - CFG.DROP_SLIDE_MIN) * CFG.DROP_SLIDE_K, Math.max(sp, CFG.SPEED_CAP)) / sp;
      pl.vel.x *= k; pl.vel.z *= k;
      pl.sliding = true;
      pl.events.push("dropslide");
    }
  }
  { const sp = Math.hypot(pl.vel.x, pl.vel.z); if (sp > CFG.SPEED_CAP) { pl.vel.x *= CFG.SPEED_CAP / sp; pl.vel.z *= CFG.SPEED_CAP / sp; } }
  if (wasGround && !pl.onGround && pl.vel.y <= 0) pl.coyote = CFG.COYOTE;
  if (!wasGround && pl.onGround) pl.events.push("land");
}

// Ladders: L = { x, z (the face), y0 (foot), y1 (top), w, d (the way you face to climb it: the course's heading there) }.
const ladderDir = L => L.d || { x: 0, z: 1 };
function ladderInReach(pl, ladders) {
  for (const L of ladders || []) {
    const n = ladderDir(L), d = (L.x - pl.pos.x) * n.x + (L.z - pl.pos.z) * n.z, lat = (pl.pos.x - L.x) * n.z - (pl.pos.z - L.z) * n.x;
    if (Math.abs(lat) < L.w / 2 + 0.45 && d > 0 && d < CFG.HALF + CFG.LADDER_REACH && pl.pos.y > L.y0 - 0.5 && pl.pos.y < L.y1 - 1.2) return L;
  }
  return null;
}
function climbLadder(pl, input, dt) {
  const L = pl.ladder;
  pl.h = CFG.STAND_H; pl.crouched = false; pl.onGround = false;
  const n = ladderDir(L), lat = (pl.pos.x - L.x) * n.z - (pl.pos.z - L.z) * n.x, k = lat * (1 - Math.min(1, dt * 12));   // ease onto its middle
  pl.pos.x = L.x - n.x * (CFG.HALF + 0.02) + n.z * k;
  pl.pos.z = L.z - n.z * (CFG.HALF + 0.02) - n.x * k;
  if (pl.jumpBuf > 0) {                         // let go: a hop back off it
    pl.jumpBuf = 0; pl.ladder = null;
    pl.vel = { x: -n.x * 3, y: 4, z: -n.z * 3 };
    pl.events.push("jump");
    return;
  }
  const vy = input.fwd * CFG.CLIMB_SPEED;
  pl.vel = { x: 0, y: vy, z: 0 };
  const y0 = pl.pos.y;
  pl.pos.y = Math.max(L.y0, pl.pos.y + vy * dt);
  pl.rung += Math.abs(pl.pos.y - y0);
  if (pl.rung > 0.4) { pl.rung = 0; pl.events.push("rung"); }
  if (input.fwd < 0 && pl.pos.y <= L.y0 + 1e-3) { pl.ladder = null; pl.onGround = true; pl.vel.y = 0; return; }   // stepped off the bottom
  if (pl.pos.y >= L.y1 - 1.1) {                 // hands on the top: over it
    pl.ladder = null;
    pl.mantle = { from: { ...pl.pos }, to: { x: L.x + n.x * (CFG.HALF + 0.45), y: L.y1 + 0.001, z: L.z + n.z * (CFG.HALF + 0.45) }, t: 0, dur: 0.4, speed: 3 };
    pl.vel = { x: 0, y: 0, z: 0 };
    pl.events.push("mantle");
  }
}

// Rails and ziplines (sprint "vocab", 2026-12-09). A line runs a -> b; t = metres along it, s = speed along it (signed).
// A rail: you land on it from above (falling, feet just over it, across it within RAIL_CATCH) and ride it on your feet.
// A zipline: airborne with your hands (feet + ZIP_HANG) at the cable, you hang under it; it only runs downhill.
// Riding: gravity's pull along the slope, LINE_MAX at most; off either end you fly on with that speed; Space jumps off.
function lineFrame(L) {
  const dx = L.b.x - L.a.x, dy = L.b.y - L.a.y, dz = L.b.z - L.a.z, len = Math.hypot(dx, dy, dz);
  return { len, u: { x: dx / len, y: dy / len, z: dz / len } };
}
function lineCatch(pl, lines) {
  for (const L of lines || []) {
    const { len, u } = lineFrame(L), hz = Math.hypot(u.x, u.z);
    // the closest point in plan (horizontal) to the player
    const tt = ((pl.pos.x - L.a.x) * u.x + (pl.pos.z - L.a.z) * u.z) / (hz * hz);   // metres along the line under the player
    if (tt < (L.prev ? 0 : 0.3) || tt > len - (L.next ? 0 : 0.6)) continue;   // a joined run (pipe bends): catch it anywhere along
    const q = { x: L.a.x + u.x * tt, y: L.a.y + u.y * tt, z: L.a.z + u.z * tt };
    const across = Math.hypot(pl.pos.x - q.x, pl.pos.z - q.z);
    if (L.kind === "rail") {
      if (across > CFG.RAIL_CATCH || pl.vel.y > 0.5 || pl.pos.y < q.y - 0.12 || pl.pos.y > q.y + 0.5) continue;
    } else {
      if (across > 0.75 || Math.abs(pl.pos.y + CFG.ZIP_HANG - q.y) > CFG.ZIP_CATCH) continue;
    }
    let s = pl.vel.x * u.x + pl.vel.y * u.y + pl.vel.z * u.z;
    if (L.kind === "zip") s = Math.max(s, 4);                                  // a cable only runs downhill (a -> b)
    else if (Math.abs(s) < CFG.RAIL_MIN) s = (s < 0 ? -1 : 1) * CFG.RAIL_MIN;
    pl.line = { L, t: tt, s, len, u };
    pl.wall = null; pl.sliding = false; pl.mantle = null; pl.climb = null; pl.onGround = false;
    pl.h = CFG.STAND_H;
    pl.events.push(L.kind === "rail" ? "railOn" : "zipOn");
    return true;
  }
  return false;
}
function rideLine(pl, dt) {
  const R = pl.line;
  R.s += -CFG.GRAVITY * R.u.y * dt * (R.L.kind === "zip" ? 0.9 : 0.6);
  R.s = Math.max(-CFG.LINE_MAX, Math.min(CFG.LINE_MAX, R.s));
  if (R.L.kind === "zip") R.s = Math.max(R.s, 4);
  R.t += R.s * dt;
  // Pipes in runs (sprint "tour", user 2026-12-09: "curves and corners"): a line's next / prev carries you on round a bend;
  // a sharp elbow costs a little speed. The view does NOT turn with it (user 2026-12-10: "pipe needs to not turn you (aiming is
  // too hard)").
  for (let k = 0; k < 4; k++) {
    const N = R.t > R.len ? R.L.next : R.t < 0 ? R.L.prev : null;
    if (!N) break;
    const f = lineFrame(N), fwd = R.t > R.len, c = R.u.x * f.u.x + R.u.y * f.u.y + R.u.z * f.u.z;
    R.t = fwd ? R.t - R.len : R.t + f.len;
    if (c < 0.8) R.s *= 0.9;
    R.L = N; R.u = f.u; R.len = f.len;
  }
  const { L, u } = R;
  const off = R.t < 0 || R.t > R.len;
  const t = Math.max(0, Math.min(R.len, R.t));
  const hang = L.kind === "zip" ? -CFG.ZIP_HANG : 0.02;
  pl.pos = { x: L.a.x + u.x * t, y: L.a.y + u.y * t + hang, z: L.a.z + u.z * t };
  pl.vel = { x: u.x * R.s, y: u.y * R.s, z: u.z * R.s };
  pl.onGround = false;
  if (pl.jumpBuf > 0) {                          // jump off: the speed you had, plus a jump
    pl.jumpBuf = 0; pl.line = null;
    pl.vel.y = Math.max(pl.vel.y, 0) + CFG.JUMP_V * (L.kind === "zip" ? 0.6 : 1);
    pl.climbOk = false;
    pl.events.push("jump");
    return;
  }
  if (off) { pl.line = null; pl.events.push("lineOff"); }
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
  const hs0 = Math.hypot(pl.vel.x, pl.vel.z);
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
      const vin = pl.vel[ax];
      pl.vel[ax] = 0;
      pl.bump = { n: ax === "x" ? { x: -Math.sign(d), z: 0 } : { x: 0, z: -Math.sign(d) }, sp: hs0, into: Math.abs(vin), box: b };   // for a wall climb / re-catch next tick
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
  // 2 m in from the edge you came on by (the platform's dir is its leg's heading), across the middle.
  const d = b && (b.dir || { x: 0, z: 1 });
  const p = !b ? fallback : d.z ? { x: (b.min[0] + b.max[0]) / 2, y: b.max[1], z: d.z > 0 ? Math.min(b.max[2] - 1, b.min[2] + 2) : Math.max(b.min[2] + 1, b.max[2] - 2) }
    : { x: d.x > 0 ? Math.min(b.max[0] - 1, b.min[0] + 2) : Math.max(b.min[0] + 1, b.max[0] - 2), y: b.max[1], z: (b.min[2] + b.max[2]) / 2 };
  pl.pos = { x: p.x, y: p.y, z: p.z };
  pl.vel = { x: 0, y: 0, z: 0 };
  pl.sliding = false;
  pl.mantle = null;
  pl.wall = null;
  pl.ladder = null;
  pl.line = null;
  pl.events.push("respawn");
}

const eyeHeight = pl => pl.h - CFG.EYE_DROP;
