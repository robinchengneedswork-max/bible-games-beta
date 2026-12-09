// tutorial.js — the tutorial (user 2026-12-08: "also a tutorial?"). Pure, vm-tested.
//
// One fixed course that brings in each thing once, in order, with a coach line as you run into it (main.js COACH,
// on each piece's checkpoint) and the full help text on (G.tutorial):
//   leg 1  walk, jump a gap, duck a bar, mantle a ledge, slide a gap   -> bay 1: pick up the pistol, make ready, shoot
//   leg 2  steps, a wall-run, a drop, a security gate, stepping stones -> bay 2: reload, an order question
//   leg 3  a hall (pick the door), a mech fight                        -> bay 3
// Easy questions only (server/content.js buildTutorial). No board: its best is kept in this browser like a free run.
const TUT_COURSE = { seed: 6100, bays: 3, opts: { segs: [["gap", "bar", "climb", "slidegap"], ["steps", "wallrun", "drop", "gate", "stones"], ["steps", "hall", "gap", "arena"]], turns: [0, 1], firstSide: 1 } };
const TUT_RULES = { scope: "all", reloads: "books", chapters: false, order: true, mode: "course" };
// What the coach says at the start of each kind of piece (the first time only).
const COACH = {
  gap: "A gap. Sprint (Shift) and jump (Space) at the line.",
  bar: "A low bar. Crouch (Ctrl or C) under it. At a sprint, crouching is a slide.",
  climb: "A ledge. Jump at it and keep holding W: you pull yourself up.",
  slidegap: "Sprint, slide (Ctrl) and jump out of the slide: it carries further than a plain jump.",
  steps: "Hop up. Hold W into anything about chest high and you climb it.",
  wallrun: "Too wide to jump. Jump at the wall beside it, hold W to run along it, Space to kick off the end.",
  drop: "A drop. Falls are fine: you only go back if you miss the roof.",
  gate: "A security gate. Shoot the breaker with the true answer (the tags float over them). A wrong one locks it for 5 s.",
  stones: "Stepping stones. Keep your speed: jump from one to the next.",
  hall: "Inside. Read the question, then run through the door with the right answer. A wrong one slams shut: try another.",
  arena: "A mech. Hold right mouse to slow time and aim. Shoot the armour with the right answer; when it kneels, walk up and press E.",
  wall: "A low wall. Jump it, or hold W into it to vault.",
};
