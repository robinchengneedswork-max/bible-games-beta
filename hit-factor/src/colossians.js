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
const colCourse = n => ({ seed: 9100 + n, bays: 0, opts: { close: true, under: (n - 1) / (COL_N - 1) } });   // bays 0 = as many as the stage's questions need
