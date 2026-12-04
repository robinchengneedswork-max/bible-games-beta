// config.js — every tunable. Metres, seconds, radians.

const CFG = {
  TICK: 1 / 120,          // fixed physics step

  // movement
  GRAVITY: 22,
  JUMP_V: 7.6,            // ~1.3 m jump
  // Aiming at Titanfall 2 (see CLAUDE.md "Physics"): Quake/Source-style acceleration (accel 10 = top
  // speed in ~0.1 s), Counter-Strike-strength air strafing, a slide boost that doesn't stack, wall-runs.
  RUN: 9.0,               // sprint (Shift held; user 2026-12-01)
  WALK: 4.4,              // without Shift: under SLIDE_MIN, so crouching at a walk never slides
  CROUCH_RUN: 3.6,
  ACCEL: 10,              // Quake units: speed gained per second = ACCEL x wish speed
  FRICTION: 6,            // Quake III 6, CS:S 4, CS:GO 5.2
  STOP_FRICTION: 16,      // on the ground with no keys held: plant your feet
  STOP_SPEED: 2,
  AIR_ACCEL: 12,          // CS 12. Strafing in the air turns you and can gain a little speed...
  AIR_CAP: 0.76,          // ...because only this much can be added along the wish direction (Source's 30 u/s)
  AIR_CONTROL: 2.2,       // rad/s the velocity bends toward your view while holding W alone
  SLIDE_MIN: 5,           // speed needed to start a slide (also on landing: the slide-hop)
  SLIDE_BOOST: 2.6,       // once per cooldown, and only up to SLIDE_BOOST_CAP: chaining holds speed, doesn't stack it
  SLIDE_BOOST_CAP: 12.5,  // (was 11.5; user 2026-12-03: "you can just crouch slide and then that's your max speed")
  // Momentum (same note): speed you EARN past the slide - drop into a slide (the fall turns into speed), kick off a
  // wall-run (a shove along the wall). Up to SPEED_CAP; nothing else is capped, so it bleeds off by friction as before.
  DROP_SLIDE_K: 0.45,     // of the fall speed past DROP_SLIDE_MIN, added forward when you land in a slide
  DROP_SLIDE_MIN: 6,
  WALLJUMP_ALONG: 1.4,    // added along the wall when you kick off it
  SPEED_CAP: 15.5,
  KICKWALL_P: 0.85,
  TF_P: 0.5,              // a true/false bridge gap on a leg (user 2026-12-04: "true, false, is this verse in this book")
  GATE_P: 0.45,          // a second gate on a leg (every leg of a generated course has one)
  GATE_LIGHT: 0.3,        // a gate's searchlight (user 2026-12-04: "more gates ... maybe without all of the security lights")            // chance a leg of a generated course has a security gate (world.js)
  GATE_LOCK: 5,           // s the breakers stay locked after a wrong one (user 2026-12-04: "survive 5 extra seconds")
  GATE_RANGE: 45,         // m: breakers further than this don't take hits
  SPOT_TIME: 0.35,        // s in a searchlight's pool before it has you
  SPOT_MAX: 2,            // the most extra locks searchlights can put on one gate
  DRONE_FIRST: 7,         // s of clock before the first nuisance drone (drones.js)
  DRONE_EVERY: [9, 15],   // s between them (seeded)
  DRONE_SPEED: 7.5,       // m/s: a sprint (9) leaves one behind
  DRONE_R: 0.5,           // m: hit ball
  DRONE_ZAP_R: 0.9,       // m from your head: it zaps you
  DRONE_ZAP: 1.1,         // s of static on the screen
  TURN_P: 0.75,           // chance the course turns 90 deg at a bay (away from its range); campaigns pass opts.turns        // chance a plain section (gap/climb/steps/stones/drop/fork/field) gets an optional wall along one edge
  SLIDE_FRICTION: 0.9,
  SLIDE_END: 2.6,
  SLIDE_COOLDOWN: 1.0,
  WALLRUN_MIN: 5.5,       // speed along the wall needed to start
  WALLRUN_SPEED: 11,    // pulled up toward this along the wall
  WALL_ACCEL: 6,
  WALLRUN_TIME: 1.6,
  WALL_RECATCH: 3,        // m/s into the wall you just left needed to catch it again before landing
  WALL_CATCH: 1,          // catching the wall slows a fall to at most this (m/s); a rise you bring in is kept...
  WALL_GRAVITY: 3,        // ...but full gravity eats it (the wall never lifts you), then this slow sag
  WALLJUMP_OUT: 6,        // jump off the wall: this much away from it, plus a full jump up
  COYOTE: 0.1,
  JUMP_BUFFER: 0.12,

  // body
  HALF: 0.32,             // half width of the player's box
  STAND_H: 1.8,
  LOW_H: 0.95,
  EYE_DROP: 0.14,         // eyes below the top of the head
  STEP: 0.45,             // walk up anything this high
  MANTLE_MIN: 0.2,
  MANTLE_MAX: 1.85,       // ledge height above the feet that can be climbed
  VAULT_MAX: 1.15,        // ...and that's vaulted at a run without jumping
  MANTLE_TIME: 0.3,
  CLIMB_SPEED: 2.3,
  // Wall climb (Mirror's Edge): hit a wall face-on in the air at speed, holding W, and run up it.
  WALLCLIMB_MIN: 5,       // m/s into the wall needed (a sprint is 9)
  WALLCLIMB_FACING: 0.75, // how square on (cos of the angle between view and the wall's face)
  WALLCLIMB_FALL: 3,      // already falling faster than this when you hit it: no climb (jumping short of a gap and climbing out isn't a thing)
  WALLCLIMB_V: 5,         // m/s up while climbing...
  WALLCLIMB_TIME: 0.42,   // ...for up to this long (scaled 45-100 % by speed): ~2 steps, then gravity
  CLIMBKICK_OUT: 6.5,     // jump mid-climb: this much back off the wall, a full jump up, turned round       // ladders (the way round a hard section, user 2026-12-03): slow on purpose
  LADDER_REACH: 0.9,      // grab (E / click) within this of the ladder's face
  FALL_Y: -8,             // this far below the last platform stood on, you are back on it

  // bullet time (user 2026-12-01): when a drill starts (make ready, reload) the world - and the clock -
  // runs at BT_SCALE for up to BT_TIME real seconds, so reading the list isn't timed at full rate. The
  // first drill key ends it.
  BT_TIME: 5,
  BT_SCALE: 0.25,

  // body, at the shooting box
  LEAN: 0.45,             // Q / E: the eye moves this far sideways (bay.js checks sight lines with it)
  LEAN_ROLL: 0.1,

  // view
  FOV: 85,
  STEP_LEN: 2.2,          // metres per footstep at a run (head bob + footstep sounds; camfeel.js)
  ADS_FOV: 52,
  SENS: 0.0021,

  // the gun. Feel modelled on Destiny's (see CLAUDE.md "Gunplay"): a punchy kick that mostly comes
  // back, hip fire that blooms, aim-down-sights that's dead on, hit markers, a little bullet magnetism.
  // A gun per bay (user 2026-12-04: "at the platforms you get a rifle / other gun and drop it after"). Bay 1 is
  // always the pistol; the rest are seeded (stage.js assignBayGuns). hits = hits the right plate of a pick
  // question takes; spread/kick scale the pistol's; ads = FOV down the sights; magnet = near-miss bend (rad).
  GUNS: {
    pistol:  { name: "pistol",  mag: 15, hits: 3, spread: 1,   kick: 1,    ads: 52, magnet: 0.011 },
    rifle:   { name: "rifle",   mag: 20, hits: 2, spread: 0.5, kick: 0.6,  ads: 30, magnet: 0.007 },
    shotgun: { name: "shotgun", mag: 6,  hits: 1, spread: 2.2, kick: 2.3,  ads: 60, magnet: 0.05 },
  },
  MAG: 15,               // a real pistol magazine (user 2026-12-02: "larger more normally sized mags")
  HITS_RIGHT: 3,          // ...balanced by the right plate of a pick question taking this many hits (order plates: one each)
  SPREAD_HIP: 0.014,      // radians of random spread from the hip, standing (ADS removes it)
  BLOOM: 0.007,           // each shot adds this much spread...
  BLOOM_DECAY: 5,         // ...which fades at this rate (1/s)
  SPREAD_AIR: 0.03,       // radians, when shooting mid-air
  SPREAD_RUN: 0.008,
  MAGNET: 0.011,          // a near-miss within this angle (rad) bends onto the plate you were nearest
  RECOIL_KICK: 1.15,      // rad/s of upward kick per shot (a spring brings most of it back)...
  RECOIL_KEEP: 0.18,      // ...and this fraction stays (you pull it down a touch between shots)
  RECOIL_SIDE: 0.25,      // rad/s random sideways kick (mostly vertical, like a high recoil-direction gun)
  ADS_MOVE: 0.55,         // ground speed while aiming down the sights
  FUMBLE_TIME: 0.8,       // a slip in a drill: the mag hits the floor
  STEP_TIME: 0.22,        // one manipulation's animation
  PICKUP_RANGE: 2.4,

  // scoring
  PENALTY_WRONG: 5,       // a wrong-answer plate is a no-shoot
  BAYS: 3,
  PER_BAY: 3,
};

// The manipulations. Each needs the next item of the drill list.
const READY_STEPS = ["Insert the magazine", "Seat it", "Rack the slide"];
const RELOAD_STEPS = ["Drop the empty", "Insert a fresh magazine", "Release the slide"];
