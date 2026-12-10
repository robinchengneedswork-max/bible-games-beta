// advent.js — the advent calendar (user 2026-12-04: "advent campaign" - hand-tuned fixed levels, not
// regenerated, so every door is the same for everyone and its board means something; every advent question
// gets played). Pure, vm-tested.
//
// 24 doors, one opening each day Dec 1-24 (UTC, like the daily), and Christmas Day's finale. The questions
// are the advent set in story order (server/content.js buildAdvent: promise, prophets, the line, the birth,
// the Word made flesh); here are the courses: each door's pieces leg by leg (world.js SEGMENTS) and whether
// it turns at the bay. Easy pieces first; wall-runs from door 3, girders and crane yards from 5, chimneys
// and switchbacks from 10, chains from 12; the last week mixes all of them. Kick walls come as on any course.
//
// A season runs from Dec 1 to the next Dec 1: a door's board opens with the door and stays open all year.

const ADVENT_N = 24;
const ADVENT_NEW = 11;   // the first door with the sprint's new pieces + guns (doors before it are as they were built)
const ADVENT_GUNS = ["pistol", "smg", "revolver", "rifle", "marksman", "shotgun"];
const S = str => str.split(" ");
const ADVENT_COURSES = [
  /* 1 */  { legs: ["gap wall steps bar climb", "stones gap drop wall steps"], turns: [0] },
  /* 2 */  { legs: ["wall gap bar steps drop", "climb stones gap slidegap wall"], turns: [1] },
  /* 3 */  { legs: ["steps gap wall slidegap climb", "bar drop stones gap wallrun"], turns: [1] },
  /* 4 */  { legs: ["gap climb bar stones wallrun", "steps drop gap wall slidegap"], turns: [0] },
  /* 5 */  { legs: ["wallrun gap steps fork bar", "climb girders gap drop stones"], turns: [1] },
  /* 6 */  { legs: ["gap wallrun bar steps yard", "slidegap stones wallrun climb drop"], turns: [1] },
  /* 7 */  { legs: ["steps girders gap wall wallrun", "fork drop bar yard gap"], turns: [0] },
  /* 8 */  { legs: ["climb wallrun stones gap fork", "girders steps slidegap wallrun bar"], turns: [1] },
  /* 9 */  { legs: ["yard gap bar wallrun steps", "drop girders climb fork gap"], turns: [1] },
  /* 10 */ { legs: ["wallrun steps chimney gap bar", "stones yard slidegap wallrun drop"], turns: [0] },
  // Doors 11-25 (user 2026-12-10: "keep [the levels] already made same but for the following advent ... levels add these"):
  // the sprint's new pieces graduate here - pipes, fans, the zip, skylights, shafts, then laser grids, rushers, shield and marksman
  // drones, the mixed sections, and the new warehouses (Spider, Bulwark, server hall, foundry, gantries). Doors 1-10 are as built.
  /* 11 */ { legs: ["gap vent steps bar pipebend", "wallrun climb zip chimney gap"], turns: [1] },
  /* 12 */ { legs: ["chain gap fanpipe stones wallrun", "steps sky drop switchback bar"], turns: [1] },
  /* 13 */ { legs: ["wallrun girders pipepair chimney gap", "fork steps chain shaft drop"], turns: [0] },
  /* 14 */ { legs: ["steps wallpipe gap yard lasers", "chimney stones wallrun rushers climb"], turns: [1] },
  /* 15 */ { legs: ["chain drop zip fork gap", "switchback shields steps yard slidegap"], turns: [1] },
  /* 16 */ { legs: ["girders chimney marksman steps wallrun", "chain bar sky switchback lasers"], turns: [0] },
  /* 17 */ { legs: ["yard wallzip steps chain gap", "fork chimney pipegun girders bar"], turns: [1] },
  /* 18 */ { legs: ["switchback gap zipgrid bar chimney", "wallrun steps chain drop spider"], turns: [1] },
  /* 19 */ { legs: ["chain fanshield chimney wallrun yard", "switchback pipemark gap fork server"], turns: [0] },
  /* 20 */ { legs: ["wallrun chain skyrush switchback steps", "yard chimney chain drop bulwark"], turns: [1] },
  /* 21 */ { legs: ["chimney wallsentry chain gap switchback", "girders fanrush fork chain gantries"], turns: [1] },
  /* 22 */ { legs: ["chain switchback shaftzip yard wallrun", "chimney lasers stones bar foundry"], turns: [1] },
  /* 23 */ { legs: ["switchback pipegun chimney girders yard", "wallrun zipgrid switchback rushers spider"], turns: [0] },
  /* 24 */ { legs: ["chain fanshield switchback yard chain", "girders pipemark chain wallrun bulwark"], turns: [1] },
  /* 25: Christmas Day, the whole story - one leg per part */
  { legs: ["gap wallrun pipebend bar climb", "girders zip yard stones wallrun", "chimney chain lasers switchback gap", "yard wallzip girders steps server", "switchback chain shaftzip chimney spider"], turns: [1, 0, 1, 1] },
];

// The season a date belongs to: December's year, or last year's before December.
const adventSeason = date => date.getUTCMonth() === 11 ? date.getUTCFullYear() : date.getUTCFullYear() - 1;
const adventOpensAt = (door, season) => Date.UTC(season, 11, door);
// The highest door open on a date (1-25): all 25 once Christmas has come, and all year after it.
function adventToday(date) {
  const season = adventSeason(date);
  for (let d = ADVENT_N + 1; d >= 1; d--) if (date.getTime() >= adventOpensAt(d, season)) return d;
  return 1;
}
const adventOpen = (door, date) => date.getTime() >= adventOpensAt(door, adventSeason(date));
const adventKey = (door, date) => "advent:" + adventSeason(date) + "-" + String(door).padStart(2, "0");
// The course for a door: a fixed seed and its script (generateCourse opts).
// Security gates (world.js "gate"): one from door 3 (mid-way through the second leg), two from door 10 (one a
// leg), three on Christmas Day.
function adventCourse(door) {
  const C = ADVENT_COURSES[door - 1], segs = C.legs.map(S);
  const put = (leg, at) => segs[leg].splice(at, 0, "gate");
  if (door > ADVENT_N) { put(1, 2); put(2, 3); put(3, 2); }
  else { if (door >= 3) put(1, 2); if (door >= 10) put(0, 3); }
  const opts = { segs, turns: C.turns.map(Boolean), firstSide: door % 2 ? 1 : -1 };
  if (door >= ADVENT_NEW) opts.guns = C.legs.map((_, b) => ADVENT_GUNS[(door + b) % ADVENT_GUNS.length]);   // the new guns too (from door 11)
  return { seed: 7000 + door, bays: C.legs.length, opts };
}
