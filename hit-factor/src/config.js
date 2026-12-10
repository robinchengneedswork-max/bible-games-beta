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
  NEST_P: 0.5,            // chance a plain piece has a drone nest: a parapet, a drone behind it (world.js; no timer any more)
  NEST_R: 16,             // m: come this near (on its level) and it pops up
  DRONE_SPEED: 7.5,       // m/s: a sprint (9) leaves one behind
  DRONE_R: 0.5,           // m: hit ball
  DRONE_ZAP_R: 0.9,       // m from your head: it zaps you
  DRONE_ZAP: 1.6,         // s of static on the screen (2026-12-10: 1.1 -> 1.6, "make the consequences worse")
  DRONE_SHOVE: 4.5,       // m/s: a drone's zap knocks you away from it (and up a little) - off a pipe, a zip, a wall run, maybe off the edge
  HORNET_EVERY: 3,        // about one nest in this many holds a hornet (2026-12-10 "buff some of the buzz drones"): red, faster than a sprint
  HORNET_SPEED: 10.5,     // m/s (a sprint is 9: you can't outrun it - shoot it or slash it)
  DRONE_LOOK: 0.25,       // s between a drone's look round for walls near it (it flies round them, never through)

  // Indoors + enemies (user 2026-12-05: "indoors, closer spaces ... to hit or run from enemies"; big mechs where you
  // "shoot the right parts in order", QTE finishes, right-click bullet time as a recharging resource).
  HALL_P: 0.45,           // chance a leg of a generated course has a hall (world.js), after its first piece
  MECH_P: 0.75,           // chance a generated course has a mech arena (one, on a seeded leg)
  SENTRY_RANGE: 24,       // m: a ceiling sentry sees you this far (and with nothing in between)
  SENTRY_CHARGE: 0.6,     // s its laser tracks you before it locks (get behind something)
  SENTRY_COOL: 1.4,       // s between shots
  LOCK_TIME: 0.32,        // s the laser holds still, bright, on the spot it will hit (user 2026-12-06: "it locks on and has a split
                          // second for me to dodge right before they shoot"): keep going as you were and you're there
  HIT_BACK: 2,            // a hit sets you back this many s along your own path (user: "if i get hit i respawn like falling off")
  HIT_SAFE: 1.2,          // s after a hit nothing can hit you again
  SENTRY_HP: 2,
  BOLT_SPEED: 45,         // m/s: a sentry's / mech's bolt (was 19: running in a line outran it); the lock is the dodge window
  BOLT_R: 0.42,           // m from your body: it zaps you (as a drone does)
  MECH_HP_LOCK: 3,        // s its armour locks after a wrong plate (and it opens fire)
  MECH_FIRE_EVERY: 1.7,   // s between volleys (was 2.2: it fights with its gun now, 2026-12-07)
  MECH_TELL: 0.7,         // s of laser tracking you, then LOCK_TIME locked, then the volley at the locked spot
  MECH_VOLLEY: 6,         // bolts a volley (user 2026-12-10: "a slight spread but also shoot a bunch of bullets at once like burst of 6")
  MECH_VOLLEY_GAP: 0.05,  // s between them
  MECH_SPREAD: 0.75,      // m: each bolt aims within this of the locked spot
  DRONE_FIRE_R: 18, DRONE_FIRE_MIN: 3, DRONE_FIRE_EVERY: 2.4, DRONE_FIRE_FIRST: 1.2,   // drones shoot (user 2026-12-10: "drones are still too nice")
  MECH_SPEED: 2.4,        // m/s: it walks after you round the warehouse floor
  MECH_NEAR: 10,          // m: closer than this it backs off (user 2026-12-07: not "just walk straight up to you")
  MECH_FAR: 17,           // m: further than this it comes on; in between it strafes
  MECH_STRAFE_T: 2.6,     // s (about) before it changes strafe direction
  MECH_COVER: 2.4,        // s behind a crate stack after a plate comes off
  MECH_COVER_R: 14,       // m: the furthest cover it runs for
  MECH_COVER_RUN: 1.7,    // its speed into cover, x MECH_SPEED
  DEATH_T: 1.9,           // real s: shot down, you see it (fall, roll, the world near-stopped, look at who did it), then the checkpoint
  DEATH_SCALE: 0.12,      // the world while you go down
  MECH_CLIMB_WAIT: 1.6,   // s you have to be up on the 2F (or down off it) before it takes the stairs after you
  QTE_SLAM: 13,           // m/s: a wrong finisher answer throws you back (and up 5 m/s); it gets up with an easy question
  MECH_WAKE: 34,          // m: it wakes when you're this near
  MECH_FINISH_R: 7,       // m: walk this close to the kneeling mech, E = the finisher
  QTE_N: 3,               // right answers to finish it
  QTE_TIME: 6,            // real s per QTE question
  QTE_SCALE: 0.06,        // the world during the finisher
  // Focus (right mouse): bullet time you spend and earn back.
  FOCUS_MAX: 6,           // real s of it, full (user 2026-12-06: more of it, anywhere - "people can actually slow down and read")
  BOX_RULE: false,        // hits only count with your feet in the shooting box (user 2026-12-07 dropped it: "less target practice")
  MELEE_R: 2.6,           // m: the laser knife's reach (enemies.js stageMelee)
  MELEE_ARC: 0.75,        // rad either side of where you look
  MELEE_COOL: 0.32,       // s between slashes
  // The knife's moves (user 2026-12-10: "swing, swing, stab (a la dagger and sword from vermintide) held down its a charged stab with
  // some lunge and more range (useful for mech)"): a click = the next light move of the
  // chain (slash, backslash, stab; it starts over after MELEE_CHAIN s idle); hold past MELEE_HOLD s and let go = the charged stab
  // (full at MELEE_CHARGE s): a lunge of LUNGE_V m/s, HEAVY_R reach, HEAVY_HITS on armour. (No cancel: nothing to cancel with - RMB draws the gun.)
  MELEE_HOLD: 0.26, MELEE_CHARGE: 0.55, MELEE_CHAIN: 0.9,
  STAB_R: 3.0, STAB_ARC: 0.35,
  HEAVY_R: 4.6, HEAVY_ARC: 0.3, HEAVY_HITS: 4, HEAVY_COOL: 0.55, LUNGE_V: 8,
  // The lock-on lunge (Halo energy sword): a stab with a target near the crosshair inside LUNGE_R (charged: LUNGE_R_HEAVY) dashes
  // at it at LUNGE_SPEED, the knife held cocked till you are LUNGE_STOP away, then the strike. LUNGE_MAXT gives up.
  LUNGE_R: 5.5, LUNGE_R_HEAVY: 9, LUNGE_ARC: 0.3, LUNGE_SPEED: 15, LUNGE_STOP: 1.6, LUNGE_MAXT: 0.7,
  CHARGE_SCALE: 0.3,      // holding the charge: the world at this (free bullet time, no focus spent)
  MELEE_HITS: 2,          // a slash on the mech's armour counts as this many shots
  BT_PLAYER: 2,           // in any bullet time you move this many times faster than the world (0.3 -> 0.6), never past real time
  FOCUS_SCALE: 0.3,       // the world (and the clock) while you hold it
  FOCUS_REGEN: 0.45,      // real s back per real s, once you've let go for FOCUS_DELAY
  FOCUS_DELAY: 0.6,
  FOCUS_MIN: 0.4,         // need this much to start it
  FOCUS_KILL: { drone: 0.7, sentry: 1, part: 0.8, mech: 4 },   // focus back for a kill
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
  // rails, ziplines, roof fans (sprint "vocab", 2026-12-09)
  RAIL_MIN: 8,            // a grind starts at least this fast (along the rail)
  RAIL_CATCH: 0.55,       // feet within this of a rail (across it) to land on it
  ZIP_HANG: 2.05,         // feet this far under a zipline while you hang
  ZIP_CATCH: 0.5,         // hands within this of the cable (up/down) to catch it, airborne
  LINE_MAX: 17,           // top speed on either
  PAD_V: 15,              // a roof fan throws you up at this (apex ~5 m)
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
    // Sprint "vocab" block 4 (Dev tour only until graduated): a revolver (its own drill: the cylinder), a scoped marksman rifle, an SMG (hold to fire).
    revolver: { name: "revolver", mag: 6,  hits: 2, spread: 0.7, kick: 1.9,  ads: 46, magnet: 0.012,
      steps: { ready: ["Swing out the cylinder", "Speed-loader in", "Close the cylinder"], reload: ["Swing out + eject", "Speed-loader in", "Close the cylinder"] } },
    marksman: { name: "marksman", mag: 8,  hits: 1, spread: 0.25, kick: 1.5, ads: 13, magnet: 0.004, scope: true },
    smg:      { name: "smg",      mag: 30, hits: 5, spread: 1.3, kick: 0.35, ads: 50, magnet: 0.013, auto: 13 },
  },
  SHOTGUN_CONE: 0.07,    // rad: the shotgun's pellet ring (stage.js shotgunSpread) - enemies inside it within SHOTGUN_REACH m are hit
  SHOTGUN_REACH: 24,
  BULWARK_TURN: 0.45,    // rad/s: the Bulwark's turn (a mech's is 1.1) - slow enough to get round it (sprint "vocab")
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
