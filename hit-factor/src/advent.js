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
  /* 11 */ { legs: ["gap switchback steps bar girders", "wallrun climb fork chimney gap"], turns: [1] },
  /* 12 */ { legs: ["chain gap wall stones wallrun", "steps yard drop switchback bar"], turns: [1] },
  /* 13 */ { legs: ["wallrun girders slidegap chimney gap", "fork steps chain bar drop"], turns: [0] },
  /* 14 */ { legs: ["steps switchback gap yard bar", "chimney stones wallrun girders climb"], turns: [1] },
  /* 15 */ { legs: ["chain drop wallrun fork gap", "switchback bar steps yard slidegap"], turns: [1] },
  /* 16 */ { legs: ["girders chimney gap steps wallrun", "chain bar stones switchback drop"], turns: [0] },
  /* 17 */ { legs: ["yard wallrun steps chain gap", "fork chimney slidegap girders bar"], turns: [1] },
  /* 18 */ { legs: ["switchback gap girders bar chimney", "wallrun steps yard chain drop"], turns: [1] },
  /* 19 */ { legs: ["chain steps chimney wallrun yard", "switchback girders gap fork bar"], turns: [0] },
  /* 20 */ { legs: ["wallrun chain girders switchback steps", "yard chimney slidegap chain drop"], turns: [1] },
  /* 21 */ { legs: ["chimney yard chain gap switchback", "girders wallrun fork chain steps"], turns: [1] },
  /* 22 */ { legs: ["chain switchback girders yard wallrun", "chimney chain stones switchback bar"], turns: [1] },
  /* 23 */ { legs: ["switchback chain chimney girders yard", "wallrun chain switchback steps chimney"], turns: [0] },
  /* 24 */ { legs: ["chain chimney switchback yard chain", "girders switchback chain chimney wallrun"], turns: [1] },
  /* 25: Christmas Day, the whole story - one leg per part */
  { legs: ["gap wallrun steps bar climb", "girders fork yard stones wallrun", "chimney chain slidegap switchback gap", "yard chain girders steps chimney", "switchback chain wallrun chimney chain"], turns: [1, 0, 1, 1] },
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
  return { seed: 7000 + door, bays: C.legs.length, opts: { segs, turns: C.turns.map(Boolean), firstSide: door % 2 ? 1 : -1 } };
}
