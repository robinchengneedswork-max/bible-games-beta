// gun.js — the pistol as a state machine. Pure; `now` is the stage clock.
//
// A pistol picked up off the table is empty. Making it ready is three manipulations (READY_STEPS);
// a reload, once the slide locks back on an empty magazine, is three more (RELOAD_STEPS). Every
// manipulation needs the next item of the drill list: a list on the three number keys, picked in
// order. A slip is a fumble - the magazine hits the floor, a short lockout, and the drill starts over
// with the same layout (the muscle memory is the point, as in Field Strip).

function createGun(kind = "pistol") {
  return { kind, spec: CFG.GUNS[kind], mag: null, chamber: false, slideBack: false, drill: null, lockUntil: 0, anim: null, shots: 0 };
}
const gunCap = g => (g.spec || CFG.GUNS.pistol).mag;

const gunRounds = g => (g.chamber ? 1 : 0) + (g.mag || 0);

function startDrill(g, kind, list, rng, now) {
  const order = list.items.map((text, idx) => ({ text, idx }));
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  g.drill = { kind, list, layout: order, pos: 0, steps: (g.spec && g.spec.steps && g.spec.steps[kind]) || (kind === "ready" ? READY_STEPS : RELOAD_STEPS), fumbles: 0, started: now };
}

// Key 1-3 during a drill. Returns "step" | "done" | "fumble" | "ignored".
function gunPick(g, slot, now) {
  const d = g.drill;
  // Only a fumble locks you out. A manipulation's animation never eats the next key (user 2026-12-02: "if i
  // reload too fast it doesnt work" - keys inside the old 0.13 s step lock were silently dropped).
  if (!d || now < g.lockUntil) return "ignored";
  const o = d.layout[slot];
  if (!o) return "ignored";
  if (o.idx !== d.pos) {
    d.pos = 0;
    d.fumbles++;
    g.lockUntil = now + CFG.FUMBLE_TIME;
    if (d.kind === "ready") { g.mag = null; g.chamber = false; }
    else { g.mag = null; }           // the fresh magazine went on the floor; the slide stays locked back
    g.anim = { kind: "fumble", t: now };
    return "fumble";
  }
  // The manipulation this step is.
  const step = d.pos;
  if (d.kind === "ready") {
    if (step === 0) g.mag = gunCap(g);                                    // magazine in
    if (step === 2) { g.chamber = true; g.mag--; }                        // rack: a round chambered
  } else {
    if (step === 0) g.mag = null;                                         // drop the empty
    if (step === 1) g.mag = gunCap(g);                                    // fresh magazine
    if (step === 2 && !g.chamber) { g.chamber = true; g.mag--; g.slideBack = false; }   // slide release (a reload with one up the pipe keeps it)
    if (step === 2 && g.kind === "revolver") g.slideBack = false;          // (a revolver: no slide; the cylinder closes)
  }
  g.anim = { kind: d.steps[step], t: now };
  d.pos++;
  if (d.pos < d.list.items.length) return "step";
  g.drill = null;
  return "done";
}

// The trigger. Returns "fired" | "click" (nothing chambered) | "busy".
function gunFire(g, now) {
  if (g.drill || now < g.lockUntil) return "busy";
  if (!g.chamber) { g.anim = { kind: "click", t: now }; return "click"; }
  g.shots++;
  g.chamber = false;
  if (g.mag > 0) { g.mag--; g.chamber = true; }
  else g.slideBack = true;           // last round: the slide locks back
  g.anim = { kind: "shot", t: now };
  return "fired";
}

// R: start the reload drill - any time the magazine isn't full (a reload with a round still chambered
// keeps it), not mid-drill or mid-fumble.
function gunStartReload(g, list, rng, now) {
  if (g.drill || now < g.lockUntil || g.mag === gunCap(g)) return false;
  startDrill(g, "reload", list, rng, now);
  return true;
}
