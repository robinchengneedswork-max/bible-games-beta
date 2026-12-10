// camfeel.js — what makes the camera feel like a body instead of a dolly. Pure (no THREE, no DOM).
//
//   - Head bob locked to the stride: down on each footfall, side to side every other step, a touch of
//     roll. camUpdate returns true on the footfall so the footstep sound lands on the same beat.
//   - A damped spring for vertical "dip": landing kicks it down by fall speed, a jump lifts it, slides
//     and vaults nudge it. Spring, not a lerp, so it overshoots a little and settles: weight.
//   - Lean: into a strafe, a little into a slide, away from the wall on a wall-run.
//   - On a wall-run the eye sits a little off the wall (the box hugs it; the head shouldn't).
//   - Gun sway: the viewmodel lags behind the look and bobs with the stride.
//   - FOV punch on slide / wall-run starts, decaying.
//   - Bot mode only: the camera's yaw is smoothed (the bot's input yaw snaps between waypoints) and on a
//     wall-run it looks along the run, not into the wall. Physics never reads any of this.
//   - c.k scales all of it (the "Camera motion" slider, 0-200 %); 0 = a steady camera, for anyone it
//     makes queasy. The eye-off-the-wall offset is framing, not motion, so it isn't scaled.

function createCamFeel() {
  return { k: 1, phase: 0, move: 0, dip: 0, dipV: 0, roll: 0, fovPunch: 0, sway: { x: 0, y: 0 },
    viewYaw: null, lastYaw: null, lastPitch: 0, wall: { x: 0, z: 0 }, out: null };
}

const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));

// Physics events -> impulses. power = landing speed (m/s, positive down) for "land".
function camEvent(c, e, power = 0) {
  if (e === "land") c.dipV -= 0.7 + 3.6 * Math.max(0, Math.min(1, (power - 2) / 12));
  if (e === "jump" || e === "walljump" || e === "climbkick") c.dipV += 0.9;
  if (e === "slide") { c.dipV -= 0.7; c.fovPunch = 8; }
  if (e === "dropslide") { c.dipV -= 1.2; c.fovPunch = 11; }   // a drop turned into speed: hits harder
  if (e === "wallrun") c.fovPunch = 6;
  if (e === "vault" || e === "mantle") c.dipV -= 1.2;
  if (e === "slash") { c.roll += 0.035 * power; c.fovPunch += 2.5; c.dipV -= 0.25; }   // the knife: the head leans into the cut (power = its way)
  if (e === "lunge") { c.fovPunch += 6; c.dipV -= 0.4; }
  if (e === "shot") { c.dipV -= 0.18; c.fovPunch -= 1.2; }        // the head takes the shot
}

// One render frame. inp = the last input (for strafe lean). Returns true on a footfall.
function camUpdate(c, pl, inp, dt, bot) {
  const hs = Math.hypot(pl.vel.x, pl.vel.z);
  const walking = pl.onGround && !pl.sliding && hs > 1.5;
  let step = false;
  if (walking) {
    const before = Math.floor(c.phase / Math.PI);
    c.phase += (hs * dt / CFG.STEP_LEN) * Math.PI;
    step = Math.floor(c.phase / Math.PI) !== before;
  }
  c.move += ((walking ? Math.min(1, hs / CFG.RUN) : 0) - c.move) * Math.min(1, dt * 10);

  // The dip spring (omega ~13, a little under-damped).
  const h = Math.min(dt, 1 / 30);
  c.dipV += (-170 * c.dip - 17 * c.dipV) * h;
  c.dip = Math.max(-0.4, Math.min(0.2, c.dip + c.dipV * h));

  // Camera yaw.
  const target = bot && pl.wall ? Math.atan2(-pl.vel.x, -pl.vel.z) : pl.yaw;
  if (c.viewYaw === null || !bot) c.viewYaw = target;
  else c.viewYaw += wrapAngle(target - c.viewYaw) * Math.min(1, dt * 8);

  // Gun sway: lags opposite the look, springs back.
  if (c.lastYaw === null) c.lastYaw = c.viewYaw;
  const dYaw = wrapAngle(c.viewYaw - c.lastYaw), dPitch = pl.pitch - c.lastPitch;
  c.lastYaw = c.viewYaw; c.lastPitch = pl.pitch;
  const lim = v => Math.max(-0.07, Math.min(0.07, v));
  c.sway.x = lim(c.sway.x + dYaw * 0.45) * Math.exp(-dt * 9);
  c.sway.y = lim(c.sway.y - dPitch * 0.45) * Math.exp(-dt * 9);

  // Lean. side > 0 = the wall is on your left (its normal points to your right).
  const side = pl.wall ? pl.wall.n.x * Math.cos(c.viewYaw) - pl.wall.n.z * Math.sin(c.viewYaw) : 0;
  const lean = pl.wall ? -0.16 * side : pl.sliding ? 0.07 : -0.035 * ((inp && inp.right) || 0);
  c.roll += (lean - c.roll) * Math.min(1, dt * 7);

  // Eye off the wall.
  const wx = pl.wall ? pl.wall.n.x * 0.2 : 0, wz = pl.wall ? pl.wall.n.z * 0.2 : 0;
  c.wall.x += (wx - c.wall.x) * Math.min(1, dt * 10);
  c.wall.z += (wz - c.wall.z) * Math.min(1, dt * 10);

  c.fovPunch *= Math.exp(-dt * 5);

  // Bob: lowest on the footfall, sideways sway over two steps; slide judder.
  const k = c.k;
  const bobY = (Math.abs(Math.sin(c.phase)) - 0.6) * 0.08 * c.move * k;
  const bobX = Math.sin(c.phase) * 0.04 * c.move * k;
  const jud = pl.sliding ? 0.008 * Math.min(1, hs / 10) * k : 0;
  const rx = Math.cos(c.viewYaw), rz = -Math.sin(c.viewYaw);       // camera right
  c.out = {
    yaw: c.viewYaw, roll: (c.roll + Math.sin(c.phase) * 0.014 * c.move) * k,
    x: rx * bobX + c.wall.x + (Math.random() - 0.5) * jud, y: bobY + c.dip * k + (Math.random() - 0.5) * jud, z: rz * bobX + c.wall.z,
    sway: { x: c.sway.x * k, y: c.sway.y * k }, dip: c.dip * k, phase: c.phase, move: c.move * k, fov: c.fovPunch * k,
    airVy: pl.onGround ? 0 : pl.vel.y * k,
  };
  return step;
}
