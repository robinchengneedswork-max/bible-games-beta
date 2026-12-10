// runs.js — daily / weekly stages, personal bests and ghosts. Pure (storage is passed in), vm-tested.
//
// Daily and weekly (user 2026-12-02: "pick a seed per day and per week ... so by default we can have some
// sort of competition"): the seed comes from the UTC calendar, so everyone everywhere gets the same course
// on the same day / ISO week, and the rules are fixed (RANKED) so the questions match too. "Free" is the
// old menu: any seed, any settings.
//
// Ghost: your best run on a stage, sampled at GHOST_HZ (stage clock, x y z yaw pose), replayed as a
// figure running beside you. pose (user 2026-12-03: "a couple of basic poses for the ghost"): GHOST_POSE. Kept per stage key in localStorage, the newest MAX_GHOSTS stages only.

const RANKED = { scope: "all", reloads: "mixed", chapters: false, order: true, mode: "course" };
const GHOST_HZ = 20, MAX_GHOSTS = 12, GS = 6;   // GS: numbers per sample
const GHOST_POSE = { run: 0, slide: 1, crouch: 2, wallL: 3, wallR: 4, air: 5, ladder: 6, mantle: 7, naruto: 8 };
// The pose of a player body right now (physics.js fields).
function poseOf(pl) {
  if (pl.ladder || pl.climb || (pl.line && pl.line.L.kind === "zip")) return GHOST_POSE.ladder;   // hanging off a zipline: arms up
  if (pl.line) return GHOST_POSE.slide;                                                                // grinding a rail
  if (pl.mantle) return GHOST_POSE.mantle;
  if (pl.wall) return pl.wall.n.x * Math.cos(pl.yaw) - pl.wall.n.z * Math.sin(pl.yaw) > 0 ? GHOST_POSE.wallL : GHOST_POSE.wallR;   // the wall's normal points to your right: the wall is on your left
  if (pl.sliding) return GHOST_POSE.slide;
  if (!pl.onGround) return pl.hops >= 1 && Math.hypot(pl.vel.x, pl.vel.z) > 7 ? GHOST_POSE.naruto : GHOST_POSE.air;   // bunny-hopping: the Naruto run (user 2026-12-06)
  return pl.crouched ? GHOST_POSE.crouch : GHOST_POSE.run;
}

function fnv(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
const seedOf = key => 1 + (fnv("hit-factor:" + key) % 99999);

// "2026-12-02" (UTC) and its stage.
function dayKey(date) { return date.toISOString().slice(0, 10); }
// ISO week: the week with the year's first Thursday is week 1; weeks start Monday. "2026-W49".
function weekKey(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dow = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dow);                       // the Thursday of this week
  const y = d.getUTCFullYear(), w = Math.ceil(((d - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7);
  return y + "-W" + String(w).padStart(2, "0");
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// The stage for a kind on a date: { kind, key, seed, label, rules } - rules null = the player's own.
// Advent (advent.js): door N of the calendar - a fixed scripted course and the advent questions; locked
// until its day. rules.scope "advent" tells main.js to fetch the door's questions, not a seeded draw.
const COL_RULES = { scope: "colossians", reloads: "col", chapters: false, order: true, mode: "course" };
const ADVENT_RULES = { scope: "advent", reloads: "line", chapters: false, order: true, mode: "course" };
function stageFor(kind, date, freeSeed, door = 1) {
  if (kind === "advent") {
    const A = adventCourse(door);
    return { kind, key: adventKey(door, date), door, seed: A.seed, course: A, label: door > ADVENT_N ? "Advent · Christmas Day" : "Advent · Door " + door, rules: ADVENT_RULES, locked: !adventOpen(door, date) };
  }
  if (kind === "colossians") {
    const n = Math.max(1, Math.min(COL_N, door | 0 || 1)), A = colCourse(n);
    return { kind, key: colKey(n), door: n, seed: A.seed, course: A, label: "Colossians " + n + ": " + (typeof COL_TITLES !== "undefined" && COL_TITLES[n - 1] || "passage " + n), rules: COL_RULES, locked: n > COL_OPEN };
  }
  if (kind === "dev") return { kind, key: null, seed: DEV_COURSE.seed, course: DEV_COURSE, label: "Dev tour", rules: DEV_RULES, locked: false };   // local only (devtour.js)
  if (kind === "tutorial") return { kind, key: null, seed: TUT_COURSE.seed, course: TUT_COURSE, label: "Tutorial", rules: TUT_RULES, locked: false };
  if (kind === "daily") {
    const k = dayKey(date);
    return { kind, key: "daily:" + k, seed: seedOf("daily:" + k), label: "Daily · " + (+k.slice(8)) + " " + MONTHS[+k.slice(5, 7) - 1], rules: RANKED };
  }
  if (kind === "weekly") {
    const k = weekKey(date);
    return { kind, key: "weekly:" + k, seed: seedOf("weekly:" + k), label: "Weekly · week " + (+k.slice(6)), rules: RANKED };
  }
  return { kind: "free", key: null, seed: freeSeed, label: "Free · #" + freeSeed, rules: null };
}
// Time left on a daily / weekly stage, for the menu ("resets in 5 h").
function resetsIn(kind, date) {
  const t = date.getTime(), day = 864e5;
  if (kind === "daily") return day - (t % day);
  if (kind === "weekly") { const dow = (date.getUTCDay() + 6) % 7; return (7 - dow) * day - (t % day); }
  return 0;
}
// Every key the settings make a different stage (so a best on "Whole Bible" isn't compared with "Genesis").
const rulesKey = (seed, r) => [seed, r.scope, r.reloads, r.chapters ? 1 : 0, r.order ? 1 : 0, r.mode].join("|");

// ---------------------------------------------------------------- ghosts
function createGhostRec() { return { s: [], next: 0 }; }
// Called each physics tick while the clock runs; keeps one sample per 1/GHOST_HZ s of stage clock.
function ghostRecord(rec, t, pos, yaw, pose = 0) {
  if (t < rec.next) return;
  rec.next = Math.max(rec.next + 1 / GHOST_HZ, t - 0.5 / GHOST_HZ);   // on the beat (t + step drifts a tick late every time)
  rec.s.push(+t.toFixed(3), +pos.x.toFixed(2), +pos.y.toFixed(2), +pos.z.toFixed(2), +yaw.toFixed(2), pose);
}
// Where the ghost is at stage time t (interpolated), or null before its first / after its last sample.
// Also its pose (the earlier sample's) and its speed over the ground and up (for the run / climb cycle).
function ghostAt(s, t) {
  const n = s.length / GS;
  if (n < 2 || t < s[0] || t > s[(n - 1) * GS]) return null;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m * GS] <= t) lo = m; else hi = m; }
  const a = lo * GS, b = hi * GS, k = (t - s[a]) / Math.max(1e-6, s[b] - s[a]);
  const L = (i) => s[a + i] + (s[b + i] - s[a + i]) * k;
  let dy = s[b + 4] - s[a + 4];
  if (dy > Math.PI) dy -= 2 * Math.PI; else if (dy < -Math.PI) dy += 2 * Math.PI;
  const jump = Math.hypot(s[b + 1] - s[a + 1], s[b + 2] - s[a + 2], s[b + 3] - s[a + 3]) > 6;   // a respawn: no sliding through the air
  const dt = Math.max(1e-3, s[b] - s[a]), pose = s[a + 5];
  if (jump) return { x: s[a + 1], y: s[a + 2], z: s[a + 3], yaw: s[a + 4], pose, speed: 0, vy: 0 };
  return { x: L(1), y: L(2), z: L(3), yaw: s[a + 4] + dy * k, pose, speed: Math.hypot(s[b + 1] - s[a + 1], s[b + 3] - s[a + 3]) / dt, vy: (s[b + 2] - s[a + 2]) / dt };
}

// ---------------------------------------------------------------- bests (storage: getItem / setItem)
// v2 (2026-12-03): the course generator changed (chains, ladders) and ghosts gained a pose, so older
// bests and ghosts are for courses that no longer exist: new keys, a fresh start.
const BEST_KEY = "hitfactor.bests4", GHOST_KEY = "hitfactor.ghosts4";   // (4: 2026-12-10, generated courses changed - variety, ladders)
function readJson(storage, k, d) { try { return JSON.parse(storage.getItem(k) || "null") || d; } catch (e) { return d; } }
function bestFor(storage, key) { return readJson(storage, BEST_KEY, {})[key] || null; }
function ghostFor(storage, key) { const g = readJson(storage, GHOST_KEY, {})[key]; return g ? g.s : null; }
// A finished run: saves it (and its ghost) if it's the best on that key. Returns { best, prev }.
function recordRun(storage, key, run, ghostSamples, now = Date.now()) {
  const bests = readJson(storage, BEST_KEY, {}), prev = bests[key] || null;
  if (prev && prev.total <= run.total) return { best: false, prev };
  bests[key] = { ...run, at: now };
  try { storage.setItem(BEST_KEY, JSON.stringify(bests)); } catch (e) { /* full / private */ }
  if (ghostSamples && ghostSamples.length) {
    const ghosts = readJson(storage, GHOST_KEY, {});
    ghosts[key] = { s: ghostSamples, at: now };
    const keep = Object.keys(ghosts).sort((a, b) => ghosts[b].at - ghosts[a].at).slice(0, MAX_GHOSTS);
    const out = {}; for (const k of keep) out[k] = ghosts[k];
    try { storage.setItem(GHOST_KEY, JSON.stringify(out)); } catch (e) { /* full / private */ }
  }
  return { best: true, prev };
}
