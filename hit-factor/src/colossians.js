// colossians.js — The Letter Road, the Colossians campaign (user 2026-12-04: "15 levels themed as you are
// Tychicus ... focus is less on making everything thematic and still more on us learning"). Pure, vm-tested.
//
// You carry Paul's letter from Rome to Colossae (4:7-9), the road of the Letter Road game next door
// (../field-strip-colossians): stage N = passage N of the letter, from one stop to the next. The questions are
// that game's bank (server/content.js buildColossians); here is the course: a fixed seed per stage, generated
// like any other (kick walls, turns, gates), with the bays kept near - Colossians answers run long, so no
// far steel. Every stage is open from the start and its board never closes.

const COL_N = 15;
// The passages (The Letter Road's sections.js), for labels; the menu gets the same from the server.
const COL_TITLES = ["Greeting", "Thanksgiving for the Colossians", "Paul's prayer for them", "The hymn: Christ preeminent", "You he has now reconciled",
  "Paul's sufferings and stewardship", "Paul's struggle for them", "Alive in Christ", "Let no one disqualify you", "Seek the things above",
  "Put off the old self", "Put on the new self", "Christian households", "Prayer, and speech to outsiders", "Final greetings"];
const colKey = n => "colossians:" + String(n).padStart(2, "0");
const colCourse = n => ({ seed: 9100 + n, bays: 0, opts: { close: true } });   // bays 0 = as many as the stage's questions need
