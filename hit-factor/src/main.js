// main.js — menu, input, the loop, the HUD, results. Glue: the rules live in stage.js / gun.js /
// physics.js, the drawing in render.js.

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const BOT = new URLSearchParams(location.search).has("bot");

// "Camera motion" slider: scales bob, dip, lean, sway, FOV punch (camfeel.js). 1 = the default.
function showCamK() {
  for (const el of document.querySelectorAll(".camk")) {
    el.value = G.camK;
    el.nextElementSibling.textContent = G.camK === 0 ? "off" : Math.round(G.camK * 100) + "%";
  }
}
document.addEventListener("input", e => {
  if (!e.target.classList || !e.target.classList.contains("camk")) return;
  G.camK = Math.max(0, Math.min(2, parseFloat(e.target.value) || 0));
  if (G.cam) G.cam.k = G.camK;
  showCamK();
  try { localStorage.setItem("hitfactor.camk", String(G.camK)); } catch (e2) { /* private window */ }
});

const G = {
  menu: null, scope: "all", reloads: "mat", seed: newSeed(), mode: "course", chapters: false, order: true, kind: "daily", ghostPick: "mine", door: 1, colN: 1,
  course: null, content: null, st: null, pl: null, bot: null,
  playing: false, paused: false, acc: 0, last: 0, now: 0,
  camK: 1, keys: new Set(), jumpEdge: false, fireEdge: false, useEdge: false, ads: false, adsK: 0, kick: 0, roll: 0, flags: {},
  rec: { p: 0, pv: 0, y: 0, yv: 0 },                         // recoil: a spring on the aim
  vk: { z: 0, zv: 0, rx: 0, rxv: 0, rz: 0, rzv: 0 },          // the gun's kick in the hands
  bloom: 0, leanK: 0, hitmark: null,
};
// The Bible half: from serve.js (local, flags into bible-corpus/flags.json), or - on the static website build
// (tools/build-static.js) - from window.StaticAPI, which builds the same content in the page and keeps flags
// in this browser.
const api = window.StaticAPI || {
  get: async p => (await fetch(p)).json(),
  post: (p, body) => fetch(p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
};
if (api.exportFlags) {
  // The website: flags stay in this browser until downloaded and sent in.
  document.querySelector(".flag-help").firstChild.textContent = "Flag anything that was a good question, a weak one, or wrong. Flags are kept in this browser: download them and send them in. ";
  $("#flag-export").classList.remove("hidden");
  $("#flag-export").onclick = () => api.exportFlags();
}
function newSeed() { return 1 + Math.floor(Math.random() * 99999); }

// ------------------------------------------------------------------------------------- menu
async function loadMenu() {
  G.menu = await api.get("/menu");
  try { const saved = JSON.parse(localStorage.getItem("hitfactor.picks") || "{}"); Object.assign(G, { scope: saved.scope || G.scope, reloads: saved.reloads || G.reloads, mode: saved.mode || G.mode, chapters: !!saved.chapters, order: saved.order !== false, kind: saved.kind || "daily", seed: saved.seed || G.seed, ghostPick: saved.ghostPick === "leader" ? "leader" : "mine", door: saved.door || 0, colN: Math.max(1, Math.min(COL_N, saved.colN || 1)) });
  // Advent: the saved door if it's open, else the newest one open today.
  if (!(G.door >= 1 && G.door <= ADVENT_N + 1 && adventOpen(G.door, new Date()))) G.door = adventToday(new Date()); } catch (e) { /* none */ }
  try { const k = parseFloat(localStorage.getItem("hitfactor.camk")); if (k >= 0 && k <= 2) G.camK = k; } catch (e) { /* none */ }
  SEASON.mode = seasonDefault();
  try { const x = localStorage.getItem("hitfactor.xmas"); if (XMAS_MODES.includes(x)) SEASON.mode = x; } catch (e) { /* none */ }
  showCamK();
  drawMenu();
}
// The stage on the menu now: daily / weekly (fixed rules, everyone the same course) or free (your picks).
const KINDS = ["daily", "weekly", "advent", "colossians", "free"];
const curStage = () => stageFor(G.kind, new Date(), G.seed, G.kind === "colossians" ? G.colN : G.door);
const rulesNow = () => curStage().rules || { scope: G.scope, reloads: G.reloads, chapters: G.chapters, order: G.order, mode: G.mode };
const keyOf = (stg, r) => stg.key || "free:" + rulesKey(stg.seed, r);
const fmtLeft = ms => (ms > 864e5 ? Math.floor(ms / 864e5) + " d " : "") + Math.floor((ms % 864e5) / 36e5) + " h";
function drawMenu() {
  const ranked = G.kind !== "free", R0 = rulesNow();
  { const sc = G.menu.scopes.find(s => s.key === G.scope) || G.menu.scopes[0], rl = G.menu.reloadSets.find(s => s.key === G.reloads) || G.menu.reloadSets[0]; G.scope = sc.key; G.reloads = rl.key; }
  const sc = G.menu.scopes.find(s => s.key === R0.scope) || G.menu.scopes[0], rl = G.menu.reloadSets.find(s => s.key === R0.reloads) || G.menu.reloadSets[0];
  const stg = curStage(), best = bestFor(localStorage, keyOf(stg, R0));
  const advent = G.kind === "advent", col = G.kind === "colossians";
  $("#kind-name").innerHTML = col ? "Colossians<small>the letter passage by passage: every question once, its verses at the gates" + (best ? " · your best " + best.total.toFixed(2) + " s" : "") + "</small>" : esc(advent ? "Advent calendar" : stg.label) + "<small>" + (advent ? "a door a day to Christmas · the promise to the Word made flesh" : ranked ? "same course for everyone · set rules · new one in " + fmtLeft(resetsIn(G.kind, new Date())) : "your own settings, any course") + (best ? " · your best " + best.total.toFixed(2) + " s" : "") + "</small>";
  document.querySelector("#menu .card").classList.toggle("ranked", ranked);
  document.querySelector("#menu .card").classList.toggle("advent", advent || col);
  $("#door-label").textContent = col ? "Stage" : "Door";
  if (col) {
    const info = (G.menu.col || [])[G.colN - 1] || { title: "", ref: "", from: "", to: "", n: 0 };
    $("#door-name").innerHTML = G.colN + " · " + esc(info.title) + `<small>${esc(info.ref)} · ${info.n} questions</small>`;
    $("#go").disabled = false; $("#go").textContent = "Start";
  } else if (advent) {
    const info = (G.menu.advent || [])[G.door - 1] || { title: "" };
    const opens = new Date(Date.UTC(adventSeason(new Date()), 11, G.door));
    $("#door-name").innerHTML = (G.door > ADVENT_N ? "Christmas Day" : "Door " + G.door) + `<small>${stg.locked ? "opens " + G.door + " Dec" : esc(info.title) + " · " + info.n + " questions"}</small>`;
    $("#go").disabled = !!stg.locked;
    $("#go").textContent = stg.locked ? "Opens " + opens.getUTCDate() + " Dec" : "Start";
  } else { $("#go").disabled = false; $("#go").textContent = "Start"; }
  $("#scope-name").innerHTML = `${esc(sc.name)} <small>${R0.chapters ? sc.n : (sc.nNoChapter ?? sc.n)} questions</small>`;
  $("#mode-name").innerHTML = R0.mode === "range" ? "Range <small>questions only: read the bay, spawn in the box, shoot</small>" : "Course <small>run the rooftops, shoot at each bay</small>";
  $("#xmas-name").innerHTML = { off: "Off <small>the usual city: ads for the world, verses sprayed over them</small>", lights: "Lights <small>snow, lights, trees, bells</small>", music: "Lights + music <small>and a music box playing carols (M mutes)</small>" }[SEASON.mode];
  $("#order-name").innerHTML = R0.order ? "On <small>one per bay: shoot all four plates in order</small>" : "Off <small>pick-one questions only</small>";
  $("#chapters-name").innerHTML = R0.chapters ? "On <small>\"which chapter?\" questions included</small>" : "Off <small>no \"which chapter?\" guesses</small>";
  $("#reload-name").textContent = rl.name;
  $("#seed-name").textContent = "#" + stg.seed;
  // The online board (board.js): who leads this stage, and whose ghost you race.
  $("#ghost-row").classList.toggle("hidden", !ranked || R0.mode !== "course");
  $("#ghost-name").innerHTML = G.ghostPick === "leader" ? "The leader <small>race whoever is top of today's board</small>" : "Yours <small>your own best run on this stage</small>";
  if (ranked) BoardNet.leader(stg.key).then(b => {
    if (!b || !b.top.length || curStage().key !== stg.key || $("#kind-name small .lead")) return;
    const L = b.top[0], small = $("#kind-name small");
    if (small) small.insertAdjacentHTML("beforeend", `<span class="lead"> · leader ${L.total.toFixed(2)} s ${esc(L.name)}${b.you ? " · you're " + ordinal(b.you.rank) + " of " + b.n : ""}</span>`);
  });
  try { localStorage.setItem("hitfactor.picks", JSON.stringify({ scope: G.scope, reloads: G.reloads, mode: G.mode, chapters: G.chapters, order: G.order, kind: G.kind, seed: G.seed, ghostPick: G.ghostPick, door: G.door, colN: G.colN })); } catch (e) { /* private window */ }
}
for (const b of document.querySelectorAll("[data-door]")) b.onclick = () => { if (G.kind === "colossians") { G.colN = 1 + (G.colN - 1 + +b.dataset.door + COL_N) % COL_N; drawMenu(); return; } G.door = 1 + (G.door - 1 + +b.dataset.door + ADVENT_N + 1) % (ADVENT_N + 1); drawMenu(); };
for (const b of document.querySelectorAll("[data-ghost]")) b.onclick = () => { G.ghostPick = G.ghostPick === "leader" ? "mine" : "leader"; drawMenu(); };
function toFree() { if (G.kind === "free") return; const s = curStage(); Object.assign(G, s.rules, { seed: s.seed, kind: "free" }); }
for (const b of document.querySelectorAll("[data-kind]")) b.onclick = () => { G.kind = KINDS[(KINDS.indexOf(G.kind) + +b.dataset.kind + KINDS.length) % KINDS.length]; drawMenu(); };
// Christmas (xmas.js): looks and sounds only, so it never makes a run unranked.
for (const b of document.querySelectorAll("[data-xmas]")) b.onclick = () => {
  SEASON.mode = XMAS_MODES[(XMAS_MODES.indexOf(SEASON.mode) + +b.dataset.xmas + 3) % 3];
  try { localStorage.setItem("hitfactor.xmas", SEASON.mode); } catch (e) { /* private window */ }
  audioInit();
  drawMenu();
};
for (const b of document.querySelectorAll("[data-toggle]")) b.onclick = () => {
  toFree();
  if (b.dataset.toggle === "mode") G.mode = G.mode === "range" ? "course" : "range";
  else if (b.dataset.toggle === "order") G.order = !G.order;
  else G.chapters = !G.chapters;
  drawMenu();
};
for (const b of document.querySelectorAll("[data-pick]")) b.onclick = () => {
  toFree();
  const list = b.dataset.pick === "scope" ? G.menu.scopes : G.menu.reloadSets, cur = b.dataset.pick === "scope" ? G.scope : G.reloads;
  const i = list.findIndex(s => s.key === cur), n = list[(i + +b.dataset.dir + list.length) % list.length].key;
  if (b.dataset.pick === "scope") G.scope = n; else G.reloads = n;
  drawMenu();
};
$("#reroll").onclick = () => { toFree(); G.seed = newSeed(); drawMenu(); };
$("#go").onclick = () => { if (!curStage().locked) start(true); };
$("#again").onclick = () => start(false);
$("#next").onclick = () => {
  if (G.kind === "colossians") { if (G.colN >= COL_N) { stop(); show("#menu"); drawMenu(); return; } G.colN++; start(true); return; }
  if (G.kind === "advent") { G.door = Math.min(ADVENT_N + 1, G.door + 1); if (curStage().locked) { stop(); show("#menu"); drawMenu(); return; } start(true); return; }
  toFree(); G.seed = newSeed(); start(true);
};
$("#tomenu").onclick = $("#quit").onclick = () => { stop(); show("#menu"); drawMenu(); };
$("#resume").onclick = () => lock();
$("#restart").onclick = () => start(false);

function show(id) {
  for (const o of document.querySelectorAll(".overlay")) o.classList.toggle("hidden", "#" + o.id !== id);
  $("#hud").classList.toggle("hidden", id !== null);
}

async function start(fresh) {
  audioInit();
  if (fresh || !G.run) {
    const stg = curStage(), r = rulesNow();
    G.run = { stage: stg, rules: r, key: keyOf(stg, r), seed: stg.seed };
  }
  const RUN = G.run, RR = RUN.rules;
  if (!G.content || G.contentKey !== RUN.key) {
    const AC = RUN.stage.course;   // an advent door: its own questions and its scripted course
    G.content = RUN.stage.kind === "colossians" ? await api.get(`/stage?col=${RUN.stage.door}`) : AC ? await api.get(`/stage?advent=${RUN.stage.door}`) : await api.get(`/stage?seed=${RUN.seed}&scope=${RR.scope}&reloads=${RR.reloads}&chapters=${RR.chapters ? 1 : 0}&order=${RR.order ? 1 : 0}`);
    G.contentKey = RUN.key;
    G.course = AC ? generateCourse(AC.seed, AC.bays || G.content.bays.length, AC.opts) : generateCourse(RUN.seed);
    assignBayGuns(G.course, RUN.seed);   // createStage does the same; the tables need it first
    if (!R.ready) initRenderer($("#view"));
    buildScene(G.course);
  } else {
    buildScene(G.course);   // fresh steel and no holes
  }
  G.st = createStage(G.course, G.content, RUN.seed, { mode: RR.mode });
  (G.course.gates || []).forEach((g, i) => gateDoor(G.course, i, !!BOT || !(G.content.gates || []).length));
  (G.course.bridges || []).forEach((t, i) => bridgeSet(G.course, i, !!BOT || !(G.content.tf || []).length));   // earned with a right answer
  // Your best run on this stage runs beside you; this run is recorded in case it beats it.
  G.ghostRec = createGhostRec();
  G.ghost = RR.mode === "course" ? ghostFor(localStorage, RUN.key) : null;
  if (G.ghostPick === "leader" && RUN.stage.key && RUN.key === RUN.stage.key && RR.mode === "course" && !BOT) {
    const st0 = G.st;   // the leader's run arrives while you stand at the start; yours stays if there's none
    BoardNet.leaderGhost(RUN.key).then(g => { if (G.st === st0 && g && g.ok && Array.isArray(g.s) && g.s.length) G.ghost = g.s; }, () => {});
  }
  G.pl = createPlayer(G.course.spawn);
  G.bot = BOT && RR.mode !== "range" ? createBot(G.course) : null;
  if (G.st.briefing) spawnInBay();
  G.cam = createCamFeel(); G.cam.k = G.camK; G.lastInp = null;
  G.sprint = false;
  G.playing = true; G.paused = false; G.acc = 0; G.lastCount = 4; G.runStart = G.now; G.prevPos = null;
  show(null);
  drawBays();
  lock();
}
// Range mode: stand in the current bay's box facing the steel.
function spawnInBay() {
  const b = currentBay(G.st);
  G.pl = createPlayer({ x: b.box.x, y: b.box.y + 0.02, z: b.box.z, yaw: yawOf(b.face || { x: b.side, z: 0 }) });
  G.pl.pitch = -0.02;
  G.prevPos = null;
}
function rangeGo() {
  if (!G.st.briefing) return;
  spawnInBay();
  stageRangeGo(G.st);
  $("#brief").dataset.key = "";
}
function stop() {
  SFX.hum(0); G.playing = false; audioWind(0, false); if (document.pointerLockElement) document.exitPointerLock(); }

// ------------------------------------------------------------------------------------ input
function lockKeys() {
  if (BOT) return;
  const el = document.documentElement;
  const go = () => { if (navigator.keyboard && navigator.keyboard.lock) navigator.keyboard.lock().catch(() => {}); };
  if (!document.fullscreenElement && el.requestFullscreen) el.requestFullscreen({ navigationUI: "hide" }).then(go, () => {});
  else go();
}
addEventListener("beforeunload", e => { if (G.playing && !BOT && !G.st.done) { e.preventDefault(); e.returnValue = ""; } });
function lock() {
  lockKeys();
  G.paused = false;
  show(null);
  const c = $("#view");
  if (c.requestPointerLock) { const p = c.requestPointerLock(); if (p && p.catch) p.catch(() => {}); }
}
document.addEventListener("pointerlockchange", () => {
  if (!document.pointerLockElement && G.playing && !G.st.done && !BOT) { G.paused = true; show("#pause"); }
});
addEventListener("mousemove", e => {
  if (!G.playing || G.paused || document.pointerLockElement !== $("#view")) return;
  const s = CFG.SENS * (1 - G.adsK * 0.45);
  G.pl.yaw -= e.movementX * s;
  G.pl.pitch = Math.max(-1.5, Math.min(1.5, G.pl.pitch - e.movementY * s));
});
addEventListener("mousedown", e => {
  if (!G.playing || G.paused) return;
  if (document.pointerLockElement !== $("#view")) { lock(); return; }
  if (e.button === 0) {
    if (G.st.briefing) { rangeGo(); return; }
    if (atLadder()) { G.useEdge = true; return; }           // click grabs a ladder (user 2026-12-03: "a ladder ... you can click to grab")
    G.fireEdge = true;
  }
  if (e.button === 2) G.ads = true;
});
addEventListener("mouseup", e => { if (e.button === 2) G.ads = false; });
addEventListener("contextmenu", e => e.preventDefault());
addEventListener("keydown", e => {
  if (e.target.tagName === "INPUT") return;
  if (["Space", "Backspace", "Tab"].includes(e.code) || (G.playing && (e.ctrlKey || e.metaKey))) e.preventDefault();
  if (e.code === "Escape" && G.playing && document.pointerLockElement) { document.exitPointerLock(); return; }
  if (!G.playing) { if (e.code === "Enter" && !$("#menu").classList.contains("hidden")) start(true); return; }
  if (e.repeat) return;
  G.keys.add(e.code);
  if (e.code === "ShiftLeft" || e.code === "ShiftRight") {   // sprint is a toggle (user 2026-12-01)
    G.sprint = !G.sprint;
    if (G.sprint) stageHolster(G.st);                         // sprinting holsters the sidearm (user 2026-12-04)
  }
  if (e.code === "Space") { G.jumpEdge = true; if (G.st && G.st.briefing && !G.paused) { rangeGo(); G.jumpEdge = false; } }
  if (e.code === "Backspace") { start(false); return; }
  if (e.code === "Tab") { G.briefOff = !G.briefOff; $("#brief").dataset.key = ""; }
  if (G.paused) return;
  if (e.code === "KeyE" && atLadder()) G.useEdge = true;            // E grabs a ladder...
  else if (e.code === "KeyE" && !G.st.gun) stagePickup(G.st, G.pl);      // ...picks up; with the gun in hand it leans
  if (e.code === "KeyR") stageReload(G.st);
  if (e.code === "KeyH") stageHolster(G.st);
  if (e.code === "KeyM" && SEASON.mode === "music") { SEASON.muted = !SEASON.muted; hint(SEASON.muted ? "Music off (M)" : "Music on (M)", 1.2); }
  const d = ["Digit1", "Digit2", "Digit3", "Digit4"].indexOf(e.code);
  if (d >= 0) stageDrillKey(G.st, d);
});
addEventListener("keyup", e => G.keys.delete(e.code));
addEventListener("blur", () => G.keys.clear());

function playerInput() {
  const k = c => G.keys.has(c);
  if (!k("KeyW") && G.pl.onGround) G.sprint = false;   // stop pushing forward and you drop back to a walk (Titanfall's toggle)
  const inp = { fwd: (k("KeyW") ? 1 : 0) - (k("KeyS") ? 1 : 0), right: (k("KeyD") ? 1 : 0) - (k("KeyA") ? 1 : 0),
    jump: k("Space"), jumpPressed: G.jumpEdge, slide: k("ControlLeft") || k("ControlRight") || k("KeyC"),
    sprint: !!G.sprint, yaw: G.pl.yaw,
    ads: (G.ads || k("KeyF")) && !!activeGun(G.st), use: G.useEdge };
  G.jumpEdge = false; G.useEdge = false;
  return inp;
}

// ------------------------------------------------------------------------------------ shooting
// Spread right now (radians): from the hip it blooms with each shot; down the sights it's dead on unless
// you're moving or in the air.
function spreadNow() {
  const pl = G.pl, hs = Math.hypot(pl.vel.x, pl.vel.z);
  const move = pl.onGround ? (hs > 3 ? CFG.SPREAD_RUN : 0) : CFG.SPREAD_AIR;
  const g = activeGun(G.st), k = g && g.spec ? g.spec.spread : 1;
  return ((CFG.SPREAD_HIP + G.bloom) * (1 - G.adsK) + move * (1 - G.adsK * 0.6)) * k;
}
function inBox() {
  const b = currentBay(G.st);
  // Like USPSA: you're in while any of you is still over the box (a foot on the line counts).
  const m = b && b.box.half + CFG.HALF;
  return !!b && Math.abs(G.pl.pos.x - b.box.x) <= m && Math.abs(G.pl.pos.z - b.box.z) <= m;
}
function fire() {
  const pl = G.pl, cam = R.camera;
  const spread = spreadNow(), ang = Math.random() * Math.PI * 2, rad = Math.sqrt(Math.random()) * spread;
  const d = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(pl.pitch + G.rec.p + Math.sin(ang) * rad, pl.yaw + G.rec.y + Math.cos(ang) * rad, 0, "YXZ"));
  const o = cam.position;
  const r = stageShot(G.st, { x: o.x, y: o.y, z: o.z }, { x: d.x, y: d.y, z: d.z }, { inBox: inBox(), magnet: (activeGun(G.st) && activeGun(G.st).spec || CFG.GUNS.pistol).magnet });
  if (!r.fired) { if (r.result === "click") hint("Click. Empty: R to reload", 1.2); return; }
  // The kick: the aim springs up (most of it comes back), the gun snaps back in the hands, the head
  // takes it, brass flies, the muzzle lights the world for a frame.
  const kick = (activeGun(G.st) && activeGun(G.st).spec || CFG.GUNS.pistol).kick;
  G.rec.pv += CFG.RECOIL_KICK * kick * (1 - G.adsK * 0.25);
  G.rec.yv += (Math.random() - 0.5) * 2 * CFG.RECOIL_SIDE;
  pl.pitch += CFG.RECOIL_KICK * CFG.RECOIL_KEEP * 0.035;
  G.vk.zv += 1.3; G.vk.rxv += 16; G.vk.rzv += (Math.random() - 0.5) * 6;
  G.bloom = Math.min(0.03, G.bloom + CFG.BLOOM);
  camEvent(G.cam, "shot");
  ejectBrass(); muzzleFlash();
  if (r.point) {
    const bay = R.bays[r.bay];
    if (r.hit === "right") {
      const p = G.course.positions[r.bay].plates[r.plate];
      shatter(p, { x: p.nx, z: p.nz || 0 }, 0xd9221a);
      for (const pp of bay.plates) pp.pop = 0.6;
      hitmark("crit");
    } else if (r.hit === "wrong" || r.hit === "dead") {
      puff(r.point, 0x333333); bay.plates[r.plate].swv += 9; hitmark("no");
    } else if (r.hit === "hit") {
      // The right plate, not down yet: sparks, it rocks, a crit marker.
      const p = G.course.positions[r.bay].plates[r.plate];
      shatter(p, { x: p.nx, z: p.nz || 0 }, 0xd9221a, 6);
      bay.plates[r.plate].swv += 10; hitmark("crit");
    } else if (r.hit === "step") {
      // An order question: this one was next. It rocks back and shows its number.
      const p = G.course.positions[r.bay].plates[r.plate];
      shatter(p, { x: p.nx, z: p.nz || 0 }, 0xd9221a, 10);
      bay.plates[r.plate].swv += 12; hitmark("crit");
    } else if (r.hit === "breaker" || r.hit === "open") {
      const p = G.course.gates[r.gate].panels[r.panel];
      shatter(p, { x: p.nx, z: p.nz }, 0xffd21a, 22); hitmark("crit");
    } else if (r.hit === "tfRight" || r.hit === "tfWrong") {
      const p = G.course.bridges[r.bridge].panels[r.panel];
      shatter(p, { x: p.nx, z: p.nz }, r.hit === "tfRight" ? 0x3fbf5a : 0x333333, r.hit === "tfRight" ? 22 : 10); hitmark(r.hit === "tfRight" ? "crit" : "no");
    } else if (r.hit === "lockout") {
      const p = G.course.gates[r.gate].panels[r.panel];
      shatter(p, { x: p.nx, z: p.nz }, 0x333333, 10); hitmark("no");
    } else if (r.hit === "locked" || r.hit === "dead") {
      puff(r.point, 0x333333); hitmark("no"); if (r.hit === "locked") hint("Locked out. Wait for the breakers.", 1);
    } else if (r.hit === "drone") {
      hitmark("crit");
    } else if (r.hit === "lamp") {
      shatter(r.point, { x: 0, z: 1 }, 0xfff2b0, 18); hitmark("crit");
    } else if (r.hit === "sidearm") {
      puff(r.point, 0x333333); hint("Bay steel takes the bay's pistol: E at the table", 1.6);
    } else if (r.hit === "outside") {
      bay.plates[r.plate].swv += 5; hitmark("no"); hint("Doesn't count: feet in the box", 1.4);
    } else { hole(r.point, o); puff(r.point); SFX.impact(r.point); }
  }
}
function hitmark(kind) { G.hitmark = { kind, t: G.now }; SFX.hitmark(kind); }

// The closest closed gate ahead within 40 m (its breakers face you): its question goes on the HUD.
// The closest unanswered true/false bridge ahead within 45 m: its claim goes on the HUD.
function nearBridge() {
  const st = G.st, pl = G.pl;
  let best = null;
  (G.course.bridges || []).forEach((t, b) => {
    const ts = st.tfs && st.tfs[b];
    if (!ts || ts.done || !ts.q) return;
    const p = t.sign, dx = p.x - pl.pos.x, dz = p.z - pl.pos.z, d = Math.hypot(dx, dz);
    if (d < 45 && dx * -p.nx + dz * -p.nz > 0 && Math.abs(t.y - pl.pos.y) < 12 && (!best || d < best.d)) best = { b, d };
  });
  return best;
}
function nearGate() {
  const st = G.st, pl = G.pl;
  let best = null;
  (G.course.gates || []).forEach((gt, g) => {
    if (st.gates[g].open) return;
    const p = gt.sign, dx = p.x - pl.pos.x, dz = p.z - pl.pos.z, d = Math.hypot(dx, dz);
    if (d < 40 && dx * -p.nx + dz * -p.nz > 0 && Math.abs(p.y - pl.pos.y) < 12 && (!best || d < best.d)) best = { g, d };
  });
  return best;
}
const platePos = (b, i) => { const p = G.course.positions[b] && G.course.positions[b].plates[i]; return p ? { x: p.x, y: p.y, z: p.z } : undefined; };

// --------------------------------------------------------------------------------------- HUD
let hintUntil = 0;
// At the foot of a ladder (in reach, not on it yet).
const atLadder = () => !!(G.pl && !G.pl.ladder && G.course && ladderInReach(G.pl, G.course.ladders));
function hint(text, secs) { $("#hint").textContent = text; hintUntil = G.now + secs; }
function popup(text, cls) {
  const p = $("#popup");
  p.textContent = text; p.className = cls; void p.offsetWidth; p.classList.add("show");
}
function drawBays() {
  $("#bays").innerHTML = G.course.positions.map((_, i) => `<span class="bay${i < G.st.bay || G.st.done ? " done" : i === G.st.bay ? " on" : ""}">${i + 1}</span>`).join("");
}

// The brief: the bay you're heading for (or standing in), all three questions, answers where the plates
// stand. Tab hides it.
function drawBrief() {
  const st = G.st, el = $("#brief");
  if (st.done || G.briefOff || (st.running && (nearGate() || nearBridge()))) { el.innerHTML = ""; el.dataset.key = ""; return; }   // at a gate its question has the top of the screen
  el.classList.toggle("briefing", !!st.briefing);
  const b = st.bay, br = bayBrief(st, b), key = b + ":" + st.qi[b] + ":" + !!st.briefing;
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  const tag = s => (s.need === "lean" ? '<em title="lean">⟷</em>' : s.need === "crouch" ? '<em title="crouch">⤓</em>' : "") + `<u class="${s.band}">${s.band}</u>`;
  const go = st.briefing ? `<div class="brief-go">Plates left to right as you'll see them from the box. <b>Space</b> or <b>click</b>: into the box. The clock starts at the beep.</div>` : "";
  el.innerHTML = `<h4>Bay ${b + 1} of ${st.course.positions.length} <span>· ${esc(st.course.positions[b].layout)}</span></h4>` + go + br.map((q, i) =>
    `<div class="bq ${q.state}"><p><b>${i + 1}</b>${q.kind === "order" ? `<small class="ord">in order: all four</small> ` : q.sub ? `<small>${esc(q.sub)}</small> ` : ""}${esc(q.prompt)}</p><ol>${q.slots.map(s => `<li>${esc(s.text)}${tag(s)}</li>`).join("")}</ol></div>`).join("");
}

function hud() {
  const st = G.st, pl = G.pl;
  drawBrief();
  $("#timer").textContent = st.running || st.done ? st.t.toFixed(2) : "";
  $("#pen").textContent = st.penalties ? "+" + st.penalties + " s" : "";
  const c = $("#count");
  if (!st.running && !st.done && !st.briefing) { const n = Math.ceil(st.countdown); c.textContent = n > 0 ? n : ""; if (n !== G.lastCount) { G.lastCount = n; if (n > 0) SFX.tick(); } }
  else c.textContent = "";

  const bay = currentBay(st), q = bayQuestion(st, st.bay);
  const dist = bay ? Math.hypot(pl.pos.x - bay.box.x, pl.pos.z - bay.box.z) : 99;
  const ng = nearGate(), nb = !ng && nearBridge();
  if (nb) {
    const q = st.tfs[nb.b].q;
    $("#question").innerHTML = `<small>True or false · shoot TRUE or FALSE for the bridge</small>${esc(q.prompt)} <b>${esc(q.claim)}</b>`;
  } else if (ng) {
    const gq = gateQuestion(st, ng.g), gs = st.gates[ng.g], lock = gateLocked(st, ng.g);
    $("#question").innerHTML = `<small>Security gate · ${gs.locks > 1 ? gs.locks + " locks · " : ""}${lock ? "LOCKED " + (gs.lockUntil - st.t).toFixed(1) + " s" : esc(gq ? gq.sub : "")}</small>${esc(gq ? gq.prompt : "")}`;
  } else $("#question").innerHTML = q && dist < 26 && !st.briefing ? `<small>${esc(q.sub)}</small>${esc(q.prompt)}` : "";

  const g = activeGun(st);
  const ammo = $("#ammo");
  if (g) {
    const rounds = (g.chamber ? 1 : 0) + (g.mag || 0);
    ammo.innerHTML = `<span class="ch${g.chamber ? " on" : ""}"></span>` + Array.from({ length: gunCap(g) }, (_, i) => `<span class="rd${i < (g.mag || 0) ? " on" : ""}"></span>`).join("") +
      `<b>${rounds}</b>${g.mag === null ? "<i>no mag</i>" : ""}`;
  } else ammo.innerHTML = "";

  const dr = g && g.drill;
  $("#drill").classList.toggle("hidden", !dr);
  if (dr) {
    $("#drill-kind").textContent = dr.kind === "ready" ? "MAKE READY" : "RELOAD";
    $("#drill-title").textContent = dr.list.title;
    $("#drill-step").innerHTML = dr.steps.map((s, i) => `<span class="${i < dr.pos ? "did" : i === dr.pos ? "now" : ""}">${esc(s)}</span>`).join(" › ");
    const locked = st.t < g.lockUntil;
    $("#drill-cards").innerHTML = dr.layout.map((o, i) => `<div class="dcard${o.idx < dr.pos ? " used" : ""}${locked ? " locked" : ""}"><kbd>${i + 1}</kbd><span>${esc(o.text)}</span></div>`).join("");
  }

  if (G.now > hintUntil) {
    let h = "";
    if (st.running && bay && !st.gun && Math.hypot(pl.pos.x - bay.table.x, pl.pos.z - bay.table.z) < CFG.PICKUP_RANGE) h = "E: pick up the " + bayGun(st, st.bay);
    else if ((ng || nb) && !g) h = "Click: draw your sidearm";
    else if (g && g.slideBack && !g.drill) h = "Slide locked back. R: reload";
    else if (g && g.drill && st.t < g.lockUntil && g.anim && g.anim.kind === "fumble") h = "Fumbled it. From the top.";
    else if (g && g.drill) h = "Pick the next one in order: " + dr.steps[dr.pos].toLowerCase();
    if (!BOT && !G.paused && document.pointerLockElement !== $("#view")) h = "Click to take the mouse";
    $("#hint").textContent = h;
  }
  const hs = Math.hypot(pl.vel.x, pl.vel.z);
  $("#speed").textContent = (G.sprint ? "SPRINT · " : "") + hs.toFixed(1) + " m/s · " + Math.round(G.fps || 0) + " fps" + (R.scale < 1 ? " · " + Math.round(R.scale * 100) + "% res" : "");
  document.body.classList.toggle("zapped", st.t < st.zapUntil);
  { const h = G.pl.pos; let near = 99; for (const d of st.drones || []) if (d.alive) near = Math.min(near, Math.hypot(d.x - h.x, d.y - h.y, d.z - h.z)); SFX.hum(G.paused || !st.running ? 0 : Math.max(0, 1 - near / 25)); }
  const bt = G.st.bt > 0;
  document.body.classList.toggle("bullet", bt);
  if (bt) $("#bt i").style.width = (G.st.bt / CFG.BT_TIME * 100).toFixed(1) + "%";
  $("#cross").classList.toggle("ads", G.adsK > 0.5);
  // The reticle's four ticks sit at the spread (in pixels, at this FOV).
  const px = Math.tan(spreadNow()) / Math.tan((R.camera.fov * Math.PI / 180) / 2) * innerHeight / 2;
  $("#cross").style.setProperty("--gap", (4 + px).toFixed(1) + "px");
  const hm = $("#hitmark"), hmOn = G.hitmark && G.now - G.hitmark.t < (G.hitmark.kind === "crit" ? 0.35 : 0.2);
  hm.className = hmOn ? "on " + G.hitmark.kind : "";
}

// Stage events -> sounds, popups.
function drainEvents() {
  for (const e of G.pl.events.splice(0)) {
    camEvent(G.cam, e, e === "land" ? G.landV || 0 : 0);
    if (e === "jump") SFX.jump();
    if (e === "land") SFX.land(surfaceOf(G.pl));
    if (e === "slide") SFX.slide();
    if (e === "dropslide") { SFX.land(surfaceOf(G.pl)); SFX.slide(); }
    if (e === "vault" || e === "mantle") SFX.vault();
    if (e === "wallrun") SFX.wallrun();
    if (e === "walljump" || e === "climbkick") SFX.jump();
    if (e === "wallclimb") SFX.step(12, "roof");
    if (e === "respawn") hint("Fell. Back on the last platform.", 1.5);
    if (e === "ladder") { SFX.pickup(); hint("W to climb · Space lets go", 1.6); }
    if (e === "rung") SFX.step(3, "metal");
  }
  for (const e of G.st.events.splice(0)) {
    if (e.kind === "beep") SFX.beep();
    if (e.kind === "fired") SFX.shot();
    if (e.kind === "click") SFX.click();
    if (e.kind === "right") { SFX.right(platePos(e.bay, e.plate)); popup("✓", "ok"); }
    if (e.kind === "wrong") { SFX.wrong(platePos(G.st.bay, e.plate)); popup("+" + CFG.PENALTY_WRONG + " s", "no"); }
    if (e.kind === "pickup") SFX.pickup();
    if (e.kind === "hit") SFX.seqHit(platePos(e.bay, e.plate), e.n);
    if (e.kind === "step") { SFX.seqHit(platePos(e.bay, e.plate), e.n); popup(String(e.n), "ok"); }
    if (e.kind === "btEnd") SFX.btEnd();
    if (e.kind === "fumble") SFX.fumble();
    if (e.kind === "manip") {
      if (/Insert/.test(e.step)) SFX.magIn();
      else if (/Seat/.test(e.step)) SFX.seat();
      else if (/Rack|Release/.test(e.step)) SFX.rack();
      else SFX.drop();
    }
    if (e.kind === "bridgeOpen") { SFX.breaker(); SFX.shutter(); bridgeSet(G.course, e.bridge, true); R.bridges && R.bridges[e.bridge] && (R.bridges[e.bridge].out = 0.001); popup("BRIDGE", "ok"); }
    if (e.kind === "bridgeLost") { SFX.lockout(); popup("WRONG: the long way", "no"); }
    if (e.kind === "draw") G.sprint = false;   // drawing drops you to a walk (physics only reads sprint on the ground: air speed is kept)
    if (e.kind === "draw" || e.kind === "holster") SFX.draw();
    if (e.kind === "gateOpen") { SFX.breaker(); SFX.shutter(); gateDoor(G.course, e.gate, true); R.gates && R.gates[e.gate] && (R.gates[e.gate].rise = 0.001); popup("OPEN", "ok"); }
    if (e.kind === "gateNext") { SFX.breaker(); popup(e.locks + " more", "ok"); }
    if (e.kind === "lockout") { SFX.lockout(); popup("LOCKED " + CFG.GATE_LOCK + " s", "no"); }
    if (e.kind === "spotted") { SFX.spotted(); hint("Spotted! The gate takes another lock (shoot the lamp)", 2); }
    if (e.kind === "lightOut") SFX.glass();
    if (e.kind === "drone") SFX.droneIn();
    if (e.kind === "droneDown") { SFX.dronePop(); shatter(e, { x: 0, z: 1 }, e.what === "security" ? 0x1b1b1b : 0x9a9a9a, 16); }
    if (e.kind === "zap") { SFX.zap(); camEvent(G.cam, "land", 9); hint("Zapped! Shoot the drones before they reach you", 1.4); }
    if (e.kind === "bay") { SFX.bay(); xmasEvent("bay"); drawBays(); if (!G.st.done) hint("Bay cleared. Move!", 1.6); }
    if (e.kind === "done") { SFX.done(); xmasEvent("done"); setTimeout(results, 900); }
  }
}

// Resolution follows the frame rate: if it stays under ~50 fps the render scale steps down (to 60 %),
// and back up when there's room. Smoothness first.
function autoRes(dt) {
  G.fps = G.fps ? G.fps + (1 / Math.max(dt, 1e-3) - G.fps) * 0.05 : 60;
  G.resT = (G.resT || 0) + dt;
  if (G.resT < 1.5) return;
  G.resT = 0;
  if (G.now - (G.runStart || 0) < 4) return;                     // shaders compiling, textures uploading: not a real slowdown
  if (G.fps < 50 && R.scale > 0.6) { setRenderScale(R.scale - 0.1); G.headroom = 0; }
  else if (G.fps > 57 && R.scale < 1 && (G.headroom = (G.headroom || 0) + 1) > 3) { setRenderScale(R.scale + 0.1); G.headroom = 0; }
}

// ------------------------------------------------------------------------------------- loop
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (ts - (G.last || ts)) / 1000);
  G.last = ts;
  xmasTick();
  if (!G.playing || !R.ready) return;
  G.now += dt;
  if (!G.paused) {
    if (G.fireEdge) { G.fireEdge = false; fire(); }
    if (G.st.bt > 0 && !G.btOn) SFX.btStart();
    G.btOn = G.st.bt > 0;
    const scale = stageTimeScale(G.st);
    stageBulletTime(G.st, dt);
    G.acc += dt * scale;
    while (G.acc >= CFG.TICK) {
      G.acc -= CFG.TICK;
      G.prevPos = { ...G.pl.pos };
      const frozen = (!G.st.running && !G.st.done) || G.st.briefing;      // standing at the start until the beep
      let inp = G.bot ? botInput(G.bot, G.pl) : playerInput();
      if (G.bot) G.pl.yaw = inp.yaw;
      if (G.pl.turnTo != null && !G.bot) {        // a kick off a wall climb turns you round (~0.2 s)
        let d = G.pl.turnTo - G.pl.yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
        const st = Math.PI / 0.2 * CFG.TICK;
        if (Math.abs(d) <= st) { G.pl.yaw = G.pl.turnTo; G.pl.turnTo = null; } else { G.pl.yaw += Math.sign(d) * st; inp.yaw = G.pl.yaw; }
      } else G.pl.turnTo = null;
      if (frozen) inp = { fwd: 0, right: 0, jump: false, jumpPressed: false, slide: false, yaw: G.pl.yaw };
      const vy0 = G.pl.vel.y, g0 = G.pl.onGround;
      stepPlayer(G.pl, inp, G.course.boxes, CFG.TICK);
      if (!frozen) { stageWatch(G.st, G.pl, CFG.TICK); dronesTick(G.st, G.pl, CFG.TICK); }   // searchlights, drones
      if (!g0 && G.pl.onGround) G.landV = -vy0;          // how hard we hit, for the camera dip
      G.lastInp = inp;
      if (G.pl.pos.y < CFG.FALL_Y + (G.pl.lastPlat ? G.pl.lastPlat.max[1] : 0)) { if (G.st.mode === "range") spawnInBay(); else respawn(G.pl, G.course.spawn); G.st.falls++; }
      stageTick(G.st, CFG.TICK);
      if (G.st.running && G.st.mode === "course") ghostRecord(G.ghostRec, G.st.t, G.pl.pos, G.pl.yaw, poseOf(G.pl));
    }
    G.adsK += (((G.ads || G.keys.has("KeyF")) && activeGun(G.st) ? 1 : 0) - G.adsK) * Math.min(1, dt * 14);
    G.kick *= Math.exp(-dt * 12);
    // Recoil and gun-kick springs (a touch under-damped: they snap back with a little overshoot).
    const spring = (o, p, v, k, c) => { o[v] += (-k * o[p] - c * o[v]) * Math.min(dt, 1 / 30); o[p] += o[v] * Math.min(dt, 1 / 30); };
    spring(G.rec, "p", "pv", 260, 24); spring(G.rec, "y", "yv", 260, 24);
    spring(G.vk, "z", "zv", 420, 26); spring(G.vk, "rx", "rxv", 420, 24); spring(G.vk, "rz", "rzv", 300, 20);
    G.bloom *= Math.exp(-dt * CFG.BLOOM_DECAY);
    // Lean: Q / E (E only once the gun's in hand), smoothed, never through a wall.
    const want = (G.keys.has("KeyE") && activeGun(G.st) ? 1 : 0) - (G.keys.has("KeyQ") ? 1 : 0);
    const right = { x: Math.cos(G.pl.yaw), z: -Math.sin(G.pl.yaw) };
    const allow = want ? leanAllowed(G.pl, right, want, G.course.boxes) : 0;
    G.leanK += (allow - G.leanK) * Math.min(1, dt * 12);
    if (Math.abs(G.leanK) > Math.abs(allow) + 0.02 && Math.sign(allow) !== -Math.sign(G.leanK)) G.leanK = allow || G.leanK * 0.5;
    drainEvents();
    // The bail-out: in the pit, point at the ladder; at its foot, say how.
    const lp = G.pl.lastPlat;
    if (lp && lp.pit && G.pitHint !== lp && G.pl.onGround) { G.pitHint = lp; hint("Missed it. Ladder at the far end: slower, but you're through.", 2.4); }
    if (lp && !lp.pit) G.pitHint = null;
    if (atLadder()) hint("E / click: grab the ladder", 0.15);
  }
  const hs = Math.hypot(G.pl.vel.x, G.pl.vel.z);
  const footfall = !G.paused && camUpdate(G.cam, G.pl, G.lastInp, dt, !!G.bot);
  if (!G.cam.out) camUpdate(G.cam, G.pl, G.lastInp, 0, !!G.bot);
  const lr = { x: Math.cos(G.pl.yaw), z: -Math.sin(G.pl.yaw) };
  const lean = { x: lr.x * CFG.LEAN * G.leanK, z: lr.z * CFG.LEAN * G.leanK, roll: -CFG.LEAN_ROLL * G.leanK };
  // Draw the body between the last two physics ticks (120 Hz physics on a 60 / 144 Hz screen judders
  // otherwise - it reads as lag).
  const a = G.paused ? 1 : Math.min(1, G.acc / CFG.TICK), pp = G.prevPos || G.pl.pos;
  const drawn = Object.create(G.pl);
  drawn.pos = { x: pp.x + (G.pl.pos.x - pp.x) * a, y: pp.y + (G.pl.pos.y - pp.y) * a, z: pp.z + (G.pl.pos.z - pp.z) * a };
  if (Math.hypot(drawn.pos.x - G.pl.pos.x, drawn.pos.y - G.pl.pos.y, drawn.pos.z - G.pl.pos.z) > 2) drawn.pos = G.pl.pos;   // a respawn
  autoRes(dt);
  { // speed lines: in from a sprint-and-a-bit, full at the cap; they shimmer (a random turn, ~30 times a second).
    // Hidden outright (display none) when off, so the layer isn't composited at all.
    const el = G.speedEl || (G.speedEl = speedLinesInit()), k = Math.max(0, Math.min(1, (hs - 10) / (CFG.SPEED_CAP - 10)));
    const op = k * 0.9 * (1 - G.adsK) * (G.camK > 0 ? 1 : 0);
    if (el) {
      const on = op > 0.01;
      if (on !== G.speedOn) { el.style.display = on ? "block" : "none"; G.speedOn = on; }
      if (on) {
        el.style.opacity = op.toFixed(2);
        if ((G.speedTick = (G.speedTick || 0) + 1) % 2 === 0) el.style.transform = "rotate(" + (Math.random() * 6).toFixed(1) + "deg) scale(" + (1.05 - k * 0.05).toFixed(3) + ")";
      }
    }
  }
  renderFrame(drawn, G.st, { ads: G.adsK, kick: G.kick, cam: G.cam.out, now: G.now, speed: hs, rec: G.rec, vk: G.vk, lean, sprint: G.sprint, ghost: G.ghost && G.ghost.length ? ghostAt(G.ghost, Math.max(G.ghost[0], Math.min(G.st.t, G.ghost[G.ghost.length - GS]))) : null }, dt);
  // Footsteps every stride on the ground; wind with speed; the ears ride the camera.
  if (!G.paused) {
    if (footfall) { SFX.step(hs, surfaceOf(G.pl)); xmasStep(hs); }
    audioWind(G.paused ? 0 : hs, !G.pl.onGround);
  } else audioWind(0, false);
  audioListener(R.camera);
  hud();
}
requestAnimationFrame(frame);

// The speed-line image, drawn once: thin dark streaks out from the centre, clear in the middle.
function speedLinesInit() {
  const el = document.getElementById("speedlines");
  if (!el) return null;
  const N = 512, c = document.createElement("canvas"); c.width = c.height = N;
  const x = c.getContext("2d"), m = N / 2;
  const rng = mulberry(91);
  for (let a = 0; a < Math.PI * 2; a += Math.PI / 68) {
    const t = a + rng() * 0.03, w = 0.004 + rng() * 0.006, r0 = m * (0.42 + rng() * 0.2);
    const g = x.createRadialGradient(m, m, r0, m, m, m * 1.42);
    const al = 0.3 + rng() * 0.3;
    g.addColorStop(0, "rgba(30,30,34,0)"); g.addColorStop(0.35, "rgba(30,30,34," + al + ")"); g.addColorStop(1, "rgba(30,30,34," + al + ")");
    x.fillStyle = g;
    x.beginPath(); x.moveTo(m + Math.cos(t) * r0, m + Math.sin(t) * r0);
    x.lineTo(m + Math.cos(t - w) * m * 1.5, m + Math.sin(t - w) * m * 1.5); x.lineTo(m + Math.cos(t + w) * m * 1.5, m + Math.sin(t + w) * m * 1.5);
    x.closePath(); x.fill();
  }
  el.style.backgroundImage = "url(" + c.toDataURL() + ")";
  return el;
}

// ----------------------------------------------------------------------------------- results
async function results() {
  stop();
  const st = G.st;
  try { G.flags = await api.get("/flags"); } catch (e) { G.flags = {}; }
  const total = st.t + st.penalties, RUN = G.run;
  let pb = "";
  if (st.done && !BOT) {
    const r = recordRun(localStorage, RUN.key, { total, t: st.t, pen: st.penalties }, st.mode === "course" ? G.ghostRec.s : null);
    pb = r.best ? (r.prev ? ` · <b class="pb">New best</b> (was ${r.prev.total.toFixed(2)})` : ` · <b class="pb">First run on it</b>: your ghost races you next time`) : ` · best ${r.prev.total.toFixed(2)} (+${(total - r.prev.total).toFixed(2)})`;
  }
  $("#res-total").textContent = total.toFixed(2) + " s";
  $("#next").textContent = G.kind === "colossians" ? (G.colN >= COL_N ? "Menu" : "Next stage") : G.kind === "advent" ? (G.door > ADVENT_N ? "Menu" : stageFor("advent", new Date(), 0, G.door + 1).locked ? "Next door opens " + (G.door + 1) + " Dec" : "Next door") : "New course";
  $("#next").disabled = G.kind === "advent" && G.door <= ADVENT_N && stageFor("advent", new Date(), 0, G.door + 1).locked;
  boardAfterRun(st.done && !BOT && RUN.stage.key && RUN.key === RUN.stage.key && st.mode === "course" ? { total, t: st.t, pen: st.penalties, ghost: G.ghostRec.s.slice() } : null);
  $("#res-split").innerHTML = esc(RUN.stage.label) + " · " + (st.mode === "range" ? "Range · " : "") + `${st.t.toFixed(2)} s on the clock + ${st.penalties} s penalties · ${st.log.reduce((n, e) => n + e.wrong.length, 0)} no-shoots · ${st.falls} falls` + pb;
  drawLog();
  show("#results");
}
// The online board under your time: post this run if it's quicker than what you last posted here, then
// show the top of the board. No name yet: ask for one first (the run waits).
async function boardAfterRun(run) {
  const el = $("#board"), RUN = G.run, stage = RUN.stage.key;
  if (!stage) { el.classList.add("hidden"); return; }
  el.classList.remove("hidden");
  const head = RUN.stage.kind === "colossians" ? "Stage " + RUN.stage.door + " board" : RUN.stage.kind === "advent" ? (RUN.stage.door > ADVENT_N ? "Christmas Day" : "Door " + RUN.stage.door) + " board" : (RUN.stage.kind === "weekly" ? "This week's" : "Today's") + " board";
  const draw = (b, note = "") => {
    if (!b || !b.ok) { el.innerHTML = `<h3>${head}</h3><p class="dim">${note || "Can't reach the board (offline?). Your best is kept in this browser."}</p>`; return; }
    const rows = b.top.slice(0, 10);
    if (b.you && b.you.rank > 10) rows.push({ rank: b.you.rank, name: BoardNet.name(), total: b.you.total, me: true, gap: true });
    el.innerHTML = `<h3>${head} <small>${b.n} ${b.n === 1 ? "runner" : "runners"}${b.you ? " · you're " + ordinal(b.you.rank) : ""}</small></h3>${note ? `<p class="dim">${note}</p>` : ""}
      <table>${rows.map(r => `<tr class="${r.me ? "me" : ""}${r.gap ? " gap" : ""}"><td>${r.rank}</td><td>${esc(r.name)}</td><td>${r.total.toFixed(2)} s</td><td class="dim">${r.pen ? r.t.toFixed(2) + " + " + r.pen : ""}</td></tr>`).join("") || `<tr><td class="dim">No runs yet.</td></tr>`}</table>
      <p class="dim small"><a href="#" id="board-rename">Change my name</a> (shows from your next posted run).</p>`;
    const rn = $("#board-rename"); if (rn) rn.onclick = e => { e.preventDefault(); askName(null, BoardNet.name()); };
  };
  const send = async () => {
    let note = "";
    if (run && BoardNet.needsPost(stage, run.total)) {
      el.innerHTML = `<h3>${head}</h3><p class="dim">Posting your run…</p>`;
      const res = await BoardNet.post(stage, run, run.ghost).catch(() => null);
      if (res && !res.ok) note = "The board didn't take that run: " + esc(res.why || "?");
      else if (res && res.best) note = "Posted: " + ordinal(res.rank) + " of " + res.n + ".";
      BoardNet.forget(stage);
    }
    draw(await BoardNet.top(stage).catch(() => null), note);
  };
  const askName = (r, cur = "") => {
    el.innerHTML = `<h3>${head}</h3><p>Name for the board <input id="board-name" maxlength="16" placeholder="your name" value="${esc(cur)}"> <button id="board-go" class="go">${r ? "Post my time" : "Save"}</button> <span class="dim small">shown to everyone; no account</span></p>`;
    const inp = $("#board-name"), go = () => { const n = inp.value.replace(/[<>&"'`\\]/g, "").trim().slice(0, 16); if (!n) return inp.focus(); BoardNet.name(n); send(); };
    $("#board-go").onclick = go;
    inp.onkeydown = e => { e.stopPropagation(); if (e.key === "Enter") go(); };
    inp.focus();
  };
  if (run && !BoardNet.name()) askName(run); else send();
}
function drawLog() {
  $("#res-log").innerHTML = G.st.log.map(e => {
    const f = G.flags[e.id];
    return `<div class="row${e.wrong.length ? " no" : ""}" data-id="${esc(e.id)}">
      <div class="q">${esc(e.prompt)} <i>${esc(e.sub)}</i></div>
      <div class="a"><b>${esc(e.answer)}</b>${e.wrong.map(w => ` <s>${esc(w)}</s>`).join("")} <span class="ref">${esc(e.ref || "")}</span></div>
      ${e.note ? `<div class="note-text">${esc(e.note)}</div>` : ""}
      <div class="flags">${["good", "bad", "wrong"].map(k => `<button data-flag="${k}" class="${f && f.flag === k ? "on " + k : k}">${{ good: "Good one", bad: "Weak", wrong: "Wrong / check" }[k]}</button>`).join("")}
        <input class="note" placeholder="Note (what's wrong, the better answer…)" value="${esc(f ? f.note : "")}"></div>
    </div>`;
  }).join("");
  for (const row of document.querySelectorAll("#res-log .row")) {
    const id = row.dataset.id, note = row.querySelector(".note");
    for (const b of row.querySelectorAll("[data-flag]")) b.onclick = async () => {
      const cur = G.flags[id], flag = cur && cur.flag === b.dataset.flag && note.value === (cur.note || "") ? "clear" : b.dataset.flag;
      await api.post("/flag", ({ id, flag, note: note.value, by: "hit-factor", prompt: (G.st.log.find(e => e.id === id) || {}).prompt, answer: (G.st.log.find(e => e.id === id) || {}).answer }));
      if (flag === "clear") delete G.flags[id]; else G.flags[id] = { flag, note: note.value };
      const keep = note.value;
      drawLog();
      document.querySelector(`#res-log .row[data-id="${CSS.escape(id)}"] .note`).value = keep;
    };
  }
}

loadMenu();
