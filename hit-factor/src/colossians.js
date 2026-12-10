// colossians.js — the Colossians campaign (user 2026-12-04: "focus is less on making everything thematic and still
// more on us learning"). Pure, vm-tested.
//
// From darkness to light (user 2026-12-08; Col 1:13): stage 1 starts in the dark underlevels of the city - dim,
// grungy, tall buildings all round, overpasses overhead - and each stage climbs, lighter and more open, to the top.
// colCourse's opts.under = how deep (0 = the bottom, 1 = the top): city.js dresses it, render.js lights it.
// Stage N = passage N of the letter (the questions: server/content.js buildColossians, the Letter Road bank next
// door); a fixed seed per stage, generated like any other (kick walls, turns, gates), bays kept near - Colossians
// answers run long, so no far steel. Released up to COL_OPEN (chapters 1-2 for now, user 2026-12-08); boards never close.

const COL_N = 15;
const COL_OPEN = 9;   // through 2:23 (stage 10 starts chapter 3)
// The passages (The Letter Road's sections.js), for labels; the menu gets the same from the server.
const COL_TITLES = ["Greeting", "Thanksgiving for the Colossians", "Paul's prayer for them", "The hymn: Christ preeminent", "You he has now reconciled",
  "Paul's sufferings and stewardship", "Paul's struggle for them", "Alive in Christ", "Let no one disqualify you", "Seek the things above",
  "Put off the old self", "Put on the new self", "Christian households", "Prayer, and speech to outsiders", "Final greetings"];
const colKey = n => "colossians:" + String(n).padStart(2, "0");
// Stages 10-15 (user 2026-12-10: "keep colossians levels already made same but for the following ... colossians levels add these"):
// the sprint's new pieces go into their generated legs (opts.extra, one list a leg; legs past the stage's bays unused), each
// stage's warehouse is one of the new mechs, and its bays hand out the new guns. Stages 1-9 are exactly as built.
const COL_NEW = {
  10: { extra: [["vent"], ["fanpipe"], ["pipebend", "rushers"], ["zip"], ["vent"]], mech: "spider" },
  11: { extra: [["sky"], ["lasers"], ["wallpipe"], ["rushers"], ["sky"]], mech: "server" },
  12: { extra: [["pipepair"], ["shields"], ["zip"], ["lasers"], ["fanpipe"]], mech: "bulwark" },
  13: { extra: [["shaft"], ["marksman"], ["wallzip"], ["skyrush"], ["pipebend"]], mech: "gantries" },
  14: { extra: [["zipgrid"], ["fanshield"], ["pipemark"], ["skyrush"], ["wallsentry"]], mech: "foundry" },
  15: { extra: [["wallsentry"], ["fanrush"], ["shaftzip"], ["pipegun"], ["zipgrid"]], mech: "spider" },
};
const COL_GUNS = ["pistol", "smg", "revolver", "marksman", "shotgun"];
const colCourse = n => {
  const o = { close: true, under: (n - 1) / (COL_N - 1), vary: false };   // vary false: the levels stay as built (world.js variety is for generated runs)
  const X = COL_NEW[n];
  if (X) Object.assign(o, { extra: X.extra, mech: true, mechVariant: X.mech, guns: COL_GUNS.map((_, b) => COL_GUNS[(n + b) % COL_GUNS.length]) });
  return { seed: 9100 + n, bays: 0, opts: o };   // bays 0 = as many as the stage's questions need
};   // vary false: the levels stay as built (world.js variety is for generated runs). bays 0 = as many as the stage's questions need
