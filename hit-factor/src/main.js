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

const TUT_Q = new URLSearchParams(location.search).has("tutorial");   // ?tutorial: the full help text on any run
const G = {
  menu: null, scope: "all", reloads: "mat", seed: newSeed(), mode: "course", chapters: false, order: true, kind: "daily", ghostPick: "mine", door: 1, colN: 1, page: "home", xmasPref: "music",
  course: null, content: null, st: null, pl: null, bot: null,
  playing: false, paused: false, acc: 0, last: 0, now: 0,
  camK: 1, keys: new Set(), jumpEdge: false, fireEdge: false, useEdge: false, ads: false, adsK: 0, kick: 0, roll: 0, flags: {},
  rec: { p: 0, pv: 0, y: 0, yv: 0 },                         // recoil: a spring on the aim
  vk: { z: 0, zv: 0, rx: 0, rxv: 0, rz: 0, rzv: 0 },          // the gun's kick in the hands
  bloom: 0, leanK: 0, hitmark: null,
  tutorial: TUT_Q,   // the full help text (a tutorial level would set this)
};
document.body.classList.toggle("tutorial", G.tutorial);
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
// (user 2026-12-08: buttons, not a wall of dials) Home = Daily / Weekly / Free / Campaigns; Free holds the
// dials; Campaigns = Colossians (a climb of 15 levels, darkness to light) and the Advent calendar (a wall of doors).
// Christmas looks only come with the advent doors (xmasPref: lights, or lights + music).
async function loadMenu() {
  G.menu = await api.get("/menu");
  try { const saved = JSON.parse(localStorage.getItem("hitfactor.picks") || "{}"); Object.assign(G, { scope: saved.scope || G.scope, reloads: saved.reloads || G.reloads, mode: saved.mode || G.mode, chapters: !!saved.chapters, order: saved.order !== false, kind: saved.kind || "daily", seed: saved.seed || G.seed, ghostPick: saved.ghostPick === "leader" ? "leader" : "mine", door: saved.door || 0, colN: Math.max(1, Math.min(COL_OPEN, saved.colN || 1)) });
  // Advent: the saved door if it's open, else the newest one open today.
  if (!(G.door >= 1 && G.door <= ADVENT_N + 1 && adventOpen(G.door, new Date()))) G.door = adventToday(new Date()); } catch (e) { /* none */ }
  try { const k = parseFloat(localStorage.getItem("hitfactor.camk")); if (k >= 0 && k <= 2) G.camK = k; } catch (e) { /* none */ }
  try { const x = localStorage.getItem("hitfactor.xmas"); if (x === "lights" || x === "music") G.xmasPref = x; } catch (e) { /* none */ }
  SEASON.mode = "off";
  G.page = "home";
  { const h = /page=([a-z]+)/.exec(location.hash); if (h) { goPage(h[1]); return showCamK(); } }   // #page=advent opens a menu page (screenshots)
  { const c = /col=(\d+)/.exec(location.hash); if (c) { G.kind = "colossians"; G.colN = +c[1]; showCamK(); return start(true); } }   // #col=1 (with ?bot): straight into a Colossians level (screenshots)
  { const d = /dev=([a-z0-9]+)/.exec(location.hash); if (d && LOCAL) { G.kind = "dev"; G.devJump = d[1] === "start" ? null : d[1]; const gq = /gun=([a-z]+)/.exec(location.hash); G.devGun = gq && CFG.GUNS[gq[1]] ? gq[1] : null; showCamK(); return start(true); } }   // #dev=rail: the Dev tour at that piece
  showCamK();
  drawMenu();
}
const KINDS = ["daily", "weekly", "advent", "colossians", "free"];
const PAGE_KIND = { ranked: null, free: "free", colossians: "colossians", advent: "advent", dev: "dev" };
const LOCAL = typeof location !== "undefined" && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);   // the Dev tour: never on the website
const curStage = () => stageFor(G.kind, new Date(), G.seed, G.kind === "colossians" ? G.colN : G.door);
const rulesNow = () => curStage().rules || { scope: G.scope, reloads: G.reloads, chapters: G.chapters, order: G.order, mode: G.mode };
const keyOf = (stg, r) => stg.key || "free:" + rulesKey(stg.seed, r);
const fmtLeft = ms => (ms > 864e5 ? Math.floor(ms / 864e5) + " d " : "") + Math.floor((ms % 864e5) / 36e5) + " h";
const bestTxt = key => { const b = bestFor(localStorage, key); return b ? b.total.toFixed(2) + " s" : ""; };
// Advent doors hang scrambled, like a real calendar (fixed, so a door is always in the same place).
const DOOR_ORDER = [7, 18, 3, 22, 12, 1, 15, 9, 24, 5, 20, 11, 2, 17, 13, 23, 6, 10, 19, 4, 14, 21, 8, 16];
function goPage(p) {
  if (p === "tutorial") { G.kind = "tutorial"; G.page = "home"; start(true); return; }   // no page: straight in
  if (p === "daily" || p === "weekly") { G.kind = p; p = "ranked"; }
  else if (PAGE_KIND[p]) G.kind = PAGE_KIND[p];
  G.page = p;
  drawMenu();
}
for (const b of document.querySelectorAll("[data-go]")) b.onclick = () => goPage(b.dataset.go);
function drawMenu() {
  const now = new Date(), page = G.page || "home";
  for (const el of document.querySelectorAll("#menu .mpage")) el.classList.toggle("on", el.dataset.page === page);
  const starts = page in PAGE_KIND;
  $("#go").classList.toggle("hidden", !starts);
  { const sc = G.menu.scopes.find(s => s.key === G.scope) || G.menu.scopes[0], rl = G.menu.reloadSets.find(s => s.key === G.reloads) || G.menu.reloadSets[0]; G.scope = sc.key; G.reloads = rl.key; }
  const R0 = rulesNow(), stg = curStage();
  const sc = G.menu.scopes.find(s => s.key === R0.scope) || G.menu.scopes[0], rl = G.menu.reloadSets.find(s => s.key === R0.reloads) || G.menu.reloadSets[0];
  $("#go").disabled = !!stg.locked;
  $("#go").textContent = !stg.locked ? "Start" : G.kind === "colossians" ? "Coming soon" : "Opens " + stg.door + " Dec";

  { const t = $("#t-devtile"); if (t) t.classList.toggle("hidden", !LOCAL); }   // (the website build has no Dev tour at all)
  if (page === "dev") {
    $("#dev-list").innerHTML = DEV_ITEMS.map(i => `<button class="tile" data-dev="${i.id}"><b>${esc(i.name)}</b><small>${esc(i.what.replace(/^NEW · [^.]*\. /, ""))}</small></button>`).join("");
    for (const el of document.querySelectorAll("[data-dev]")) el.onclick = () => { G.kind = "dev"; G.devJump = el.dataset.dev; start(true); };
  }
  if (page === "home") for (const k of ["daily", "weekly"]) {
    const s = stageFor(k, now, 0), b = bestTxt(s.key);
    $("#t-" + k).textContent = "same course for everyone · new in " + fmtLeft(resetsIn(k, now)) + (b ? " · your best " + b : "");
  }
  if (page === "campaigns") {
    let cd = 0; for (let n = 1; n <= COL_OPEN; n++) if (bestTxt(colKey(n))) cd++;
    let ad = 0; for (let d = 1; d <= ADVENT_N + 1; d++) if (bestTxt(adventKey(d, now))) ad++;
    $("#t-col").textContent = cd + " / " + COL_OPEN + " levels run · chapters 1-2 open, 3-4 coming";
    $("#t-adv").textContent = ad + " / " + (ADVENT_N + 1) + " doors run · " + Math.min(ADVENT_N + 1, adventToday(now)) + " open";
  }
  if (page === "ranked") {
    const b = bestTxt(stg.key);
    $("#rk-title").textContent = stg.label;
    $("#rk-sub").textContent = "The same course for everyone, set rules. A new one in " + fmtLeft(resetsIn(G.kind, now)) + "." + (b ? " Your best " + b + "." : "");
    $("#rk-lead").textContent = "";
    $("#rk-rules").innerHTML = `<small>${esc(sc.name)} · ${R0.mode === "range" ? "range" : "course"} · ${esc(rl.name)} · order Qs ${R0.order ? "on" : "off"} · chapter Qs ${R0.chapters ? "on" : "off"} · course #${stg.seed}</small>`;
    $("#ghost-row").classList.toggle("hidden", R0.mode !== "course");
    $("#ghost-name").innerHTML = G.ghostPick === "leader" ? "The leader <small>race whoever is top of the board</small>" : "Yours <small>your own best run on this stage</small>";
    BoardNet.leader(stg.key).then(bd => {
      if (!bd || !bd.top.length || G.page !== "ranked" || curStage().key !== stg.key) return;
      const L = bd.top[0];
      $("#rk-lead").textContent = `Leader ${L.total.toFixed(2)} s ${L.name}${bd.you ? " · you're " + ordinal(bd.you.rank) + " of " + bd.n : " · " + bd.n + (bd.n === 1 ? " runner" : " runners")}`;
    });
  }
  if (page === "free") {
    $("#scope-name").innerHTML = `${esc(sc.name)} <small>${R0.chapters ? sc.n : (sc.nNoChapter ?? sc.n)} questions</small>`;
    $("#mode-name").innerHTML = R0.mode === "range" ? "Range <small>questions only: read the bay, spawn in the box, shoot</small>" : "Course <small>run the rooftops, shoot at each bay</small>";
    $("#order-name").innerHTML = R0.order ? "On <small>one per bay: shoot all four plates in order</small>" : "Off <small>pick-one questions only</small>";
    $("#chapters-name").innerHTML = R0.chapters ? "On <small>\"which chapter?\" questions included</small>" : "Off <small>no \"which chapter?\" guesses</small>";
    $("#reload-name").textContent = rl.name;
    $("#seed-name").textContent = "#" + stg.seed;
  }
  if (page === "colossians") drawClimb();
  if (page === "advent") {
    drawDoors(now);
    $("#xmas-name").innerHTML = G.xmasPref === "lights" ? "Lights <small>snow, lights, trees, bells</small>" : "Lights + music <small>and a music box playing carols (M mutes)</small>";
  }
  try { localStorage.setItem("hitfactor.picks", JSON.stringify({ scope: G.scope, reloads: G.reloads, mode: G.mode, chapters: G.chapters, order: G.order, kind: G.kind, seed: G.seed, ghostPick: G.ghostPick, door: G.door, colN: G.colN })); } catch (e) { /* private window */ }
}
// Colossians: the climb. Level 1 at the bottom (the underlevels), 15 at the top (the light); three a floor, the path
// zigzagging up. The backdrop runs dark to light; levels not out yet are dashed.
function drawClimb() {
  const W = 1000, H = 560, rows = 5, rowH = H / rows;
  const P = n => { const r = Math.floor((n - 1) / 3), c = (n - 1) % 3, cc = r % 2 ? 2 - c : c; return { x: 60 + cc * 310, y: H - (r + 0.5) * rowH }; };
  let path = "", g = "";
  for (let n = 1; n <= COL_N; n++) { const p = P(n); path += (n === 1 ? "M " : " L ") + (p.x + 125) + " " + p.y; }
  for (let n = 1; n <= COL_N; n++) {
    const p = P(n), info = (G.menu.col || [])[n - 1] || { title: COL_TITLES[n - 1], ref: "" }, done = !!bestTxt(colKey(n)), locked = n > COL_OPEN;
    const t = info.title.length > 24 ? info.title.slice(0, 23) + "…" : info.title;
    g += `<g class="lv${done ? " done" : ""}${n === G.colN ? " sel" : ""}${locked ? " locked" : ""}" data-n="${n}"><title>${esc(info.title)} · ${esc(info.ref)}</title>
      <rect x="${p.x}" y="${p.y - 32}" width="250" height="64" rx="4"/><text class="n" x="${p.x + 14}" y="${p.y + 8}">${n}</text>
      <text x="${p.x + 52}" y="${p.y - 5}">${esc(t)}</text><text x="${p.x + 52}" y="${p.y + 16}" style="fill:#999">${locked ? "coming soon" : esc(info.ref.replace("Colossians ", ""))}</text></g>`;
  }
  $("#climb").innerHTML = `<svg viewBox="0 0 ${W} ${H}"><defs><linearGradient id="dl" x1="0" y1="1" x2="0" y2="0">
    <stop offset="0" stop-color="#0c0e12"/><stop offset=".55" stop-color="#2e3238"/><stop offset=".85" stop-color="#8a8f96"/><stop offset="1" stop-color="#f4f1e8"/></linearGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#dl)"/><path class="path" d="${path}"/>
    <text class="zone" x="${W - 14}" y="${H - 12}" text-anchor="end" fill="#666">THE UNDERLEVELS</text><text class="zone" x="${W - 14}" y="24" text-anchor="end" fill="#555">THE LIGHT</text>${g}</svg>`;
  for (const s of document.querySelectorAll("#climb .lv")) s.onclick = () => { G.colN = +s.dataset.n; drawMenu(); };
  const info = (G.menu.col || [])[G.colN - 1] || { title: COL_TITLES[G.colN - 1], ref: "", n: 0 }, b = bestTxt(colKey(G.colN));
  $("#col-sel").innerHTML = `<b>Level ${G.colN} · ${esc(info.title)}</b><small>${esc(info.ref)}${G.colN > COL_OPEN ? " · coming soon" : info.n ? " · " + info.n + " questions" : ""}${b ? " · your best " + b : ""}</small>`;
}
function drawDoors(now) {
  const today = adventToday(now);
  const door = d => {
    const open = adventOpen(d, now), b = bestTxt(adventKey(d, now)), xm = d > ADVENT_N;
    return `<button class="door${open ? " open" : ""}${b ? " done" : ""}${d === G.door ? " sel" : ""}${d === today && open ? " today" : ""}${xm ? " xmas" : ""}" data-d="${d}">
      <b>${xm ? "25 · Christmas Day" : d}</b><small>${!open ? "opens " + d + " Dec" : b ? b : xm ? "the whole story" : ""}</small></button>`;
  };
  $("#doors").innerHTML = DOOR_ORDER.map(door).join("") + door(ADVENT_N + 1);
  for (const el of document.querySelectorAll("#doors .door")) el.onclick = () => { G.door = +el.dataset.d; drawMenu(); };
  const info = (G.menu.advent || [])[G.door - 1] || { title: "", n: 0 }, b = bestTxt(adventKey(G.door, now)), open = adventOpen(G.door, now);
  $("#adv-sel").innerHTML = `<b>${G.door > ADVENT_N ? "Christmas Day" : "Door " + G.door}${open && info.title ? " · " + esc(info.title) : ""}</b><small>${open ? info.n + " questions" + (b ? " · your best " + b : "") : "opens " + G.door + " December"}</small>`;
}
for (const b of document.querySelectorAll("[data-ghost]")) b.onclick = () => { G.ghostPick = G.ghostPick === "leader" ? "mine" : "leader"; drawMenu(); };
function toFree() { if (G.kind === "free") return; const s = curStage(); Object.assign(G, s.rules, { seed: s.seed, kind: "free" }); }
// Christmas (xmas.js): looks and sounds only, on the advent doors.
for (const b of document.querySelectorAll("[data-xmas]")) b.onclick = () => {
  G.xmasPref = G.xmasPref === "lights" ? "music" : "lights";
  try { localStorage.setItem("hitfactor.xmas", G.xmasPref); } catch (e) { /* private window */ }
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
$("#go").onclick = () => { if ((G.page || "home") in PAGE_KIND && !curStage().locked) start(true); };
$("#again").onclick = () => start(false);
$("#next").onclick = () => {
  if (G.kind === "tutorial") { stop(); show("#menu"); goPage("daily"); return; }
  if (G.kind === "dev") { stop(); show("#menu"); goPage("dev"); return; }
  if (G.kind === "colossians") { if (G.colN >= COL_OPEN) { stop(); show("#menu"); drawMenu(); return; } G.colN++; start(true); return; }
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
  SEASON.mode = RUN.stage.kind === "advent" ? G.xmasPref : "off";
  G.tutorial = TUT_Q || RUN.stage.kind === "tutorial"; document.body.classList.toggle("tutorial", G.tutorial);
  G.coach = RUN.stage.kind === "tutorial" ? { w: 0, seen: new Set(), notes: COACH } : RUN.stage.kind === "dev" ? { w: 0, seen: new Set(), notes: DEV_NOTES } : null;   // Christmas comes with the advent doors only
  if (!G.content || G.contentKey !== RUN.key) {
    const AC = RUN.stage.course;   // an advent door: its own questions and its scripted course
    const plain = `/stage?seed=${RUN.seed}&scope=${RR.scope}&reloads=${RR.reloads}&chapters=${RR.chapters ? 1 : 0}&order=${RR.order ? 1 : 0}`;
    G.content = RUN.stage.kind === "dev" ? await api.get(plain) : RUN.stage.kind === "tutorial" ? await api.get("/stage?tutorial=1") : RUN.stage.kind === "colossians" ? await api.get(`/stage?col=${RUN.stage.door}`) : AC ? await api.get(`/stage?advent=${RUN.stage.door}`) : await api.get(`/stage?seed=${RUN.seed}&scope=${RR.scope}&reloads=${RR.reloads}&chapters=${RR.chapters ? 1 : 0}&order=${RR.order ? 1 : 0}`);
    G.contentKey = RUN.key;
    G.course = AC ? generateCourse(AC.seed, AC.bays || G.content.bays.length, AC.opts) : generateCourse(RUN.seed);
    assignBayGuns(G.course, RUN.seed);   // createStage does the same; the tables need it first
    if (!R.ready) initRenderer($("#view"));
    R.rangeMode = RR.mode === "range"; buildScene(G.course);
  } else {
    R.rangeMode = RR.mode === "range"; buildScene(G.course);   // fresh steel and no holes
  }
  G.st = createStage(G.course, G.content, RUN.seed, { mode: RR.mode });
  (G.course.gates || []).forEach((g, i) => gateDoor(G.course, i, !!BOT || !(G.content.gates || []).length));
  (G.course.bridges || []).forEach((t, i) => bridgeSet(G.course, i, !!BOT || !(G.content.tf || []).length));   // earned with a right answer
  (G.course.mechs || []).forEach((m, i) => { mechDoor(G.course, i, !!BOT || RR.mode === "range"); mechEntry(m, false); });   // opens when its mech is down (the bot doesn't shoot)
  (G.course.choices || []).forEach(ch => ch.doors.forEach((d, i) => doorShut(ch, i, false)));
  glassReset(G.course);                                                                           // skylights whole again    // pick-the-door: all open until a wrong one is tried
  G.st.bot = !!BOT;
  (G.course.barriers || []).forEach(b => barrierSet(b, !!BOT || RR.mode === "range" || RUN.stage.kind === "dev"));   // (the Dev tour: walk past anything)   // the containment fields: up for a run                                                                                // (the bot never slams a door: it doesn't read)
  // Your best run on this stage runs beside you; this run is recorded in case it beats it.
  G.ghostRec = createGhostRec();
  G.ghost = RR.mode === "course" ? ghostFor(localStorage, RUN.key) : null;
  if (G.ghostPick === "leader" && RUN.stage.key && RUN.key === RUN.stage.key && RR.mode === "course" && !BOT) {
    const st0 = G.st;   // the leader's run arrives while you stand at the start; yours stays if there's none
    BoardNet.leaderGhost(RUN.key).then(g => { if (G.st === st0 && g && g.ok && Array.isArray(g.s) && g.s.length) G.ghost = g.s; }, () => {});
  }
  G.pl = createPlayer(G.course.spawn);
  if (RUN.stage.kind === "dev" && G.devJump) {   // the dev page's "go": stand at that piece's first checkpoint, facing on
    const i = G.course.checkpoints.findIndex(k => k.seg === G.devJump), k = G.course.checkpoints[i];
    if (k) { G.pl = createPlayer({ x: k.x + k.d.x * 0.6, y: k.y + 0.02, z: k.z + k.d.z * 0.6, yaw: yawOf(k.d) }); G.st.cp = i; }   // just past it (behind can be a bay's field)
    if (k) G.pl.lastPlat = G.course.boxes.find(b => b.kind === "plat" && Math.abs(b.max[1] - k.y) < 0.3 && G.pl.pos.x > b.min[0] && G.pl.pos.x < b.max[0] && G.pl.pos.z > b.min[2] && G.pl.pos.z < b.max[2]) || null;   // (the fall check is from the last deck: far down the course, none = "fell" at once)
    G.devJump = null;
  }
  if (RUN.stage.kind === "dev" && G.devGun) {   // #dev=x&gun=smg (screenshots): that gun as the sidearm, loaded, out
    G.st.side = Object.assign(createGun(G.devGun), { mag: CFG.GUNS[G.devGun].mag - 1, chamber: true, out: true });
    G.devGun = null;
  }
  G.bot = BOT && RR.mode !== "range" ? createBot(G.course) : null;
  if (G.st.briefing) spawnInBay();
  G.cam = createCamFeel(); G.cam.k = G.camK; G.lastInp = null;
  G.sprint = false; G.dying = null; document.body.classList.remove("dead", "deadmech", "revive");
  G.playing = true; G.paused = false; G.acc = 0; G.pacc = 0; G.lastCount = 4; G.runStart = G.now; G.prevPos = null;
  show(null);
  drawBays();
  if (G.coach && RUN.stage.kind === "tutorial") hint("Tutorial. WASD to move, mouse to look, follow the red arrows. Shift sprints.", 6);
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
  SFX.hum(0); SFX.ride(null, 0); G.playing = false; audioWind(0, false); if (document.pointerLockElement) document.exitPointerLock(); }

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
  if (!G.playing || G.paused || G.dying || document.pointerLockElement !== $("#view")) return;
  const s = CFG.SENS * (1 - G.adsK * 0.45);
  G.pl.yaw -= e.movementX * s;
  G.pl.pitch = Math.max(-1.5, Math.min(1.5, G.pl.pitch - e.movementY * s));
});
addEventListener("mousedown", e => {
  if (!G.playing || G.paused) return;
  if (G.dying && document.pointerLockElement === $("#view")) return;
  if (document.pointerLockElement !== $("#view")) { lock(); return; }
  if (e.button === 0) {
    if (G.st.briefing) { rangeGo(); return; }
    if (atLadder()) { G.useEdge = true; return; }           // click grabs a ladder (user 2026-12-03: "a ladder ... you can click to grab")
    if (!activeGun(G.st) && G.st.running && !G.st.done) { G.meleeDown = G.now; return; }   // the knife: what it does depends on how long you hold
    G.fireEdge = true; G.trigger = true;
  }
  if (e.button === 2) { if (!activeGun(G.st)) stageDraw(G.st); G.ads = true; }   // right click draws the sidearm straight to the sights (user 2026-12-06)
});
addEventListener("mouseup", e => {
  if (e.button === 2) G.ads = false;
  if (e.button === 0) { G.trigger = false; if (G.meleeDown != null) { const held = G.now - G.meleeDown; G.meleeDown = null; if (!activeGun(G.st)) melee(held >= CFG.MELEE_HOLD ? Math.min(1, held / CFG.MELEE_CHARGE) : 0); } }
});
addEventListener("contextmenu", e => e.preventDefault());
addEventListener("keydown", e => {
  if (e.target.tagName === "INPUT") return;
  if (["Space", "Backspace", "Tab"].includes(e.code) || (G.playing && (e.ctrlKey || e.metaKey))) e.preventDefault();
  if (e.code === "Escape" && G.playing && document.pointerLockElement) { document.exitPointerLock(); return; }
  if (!G.playing) { if (e.code === "Enter" && !$("#menu").classList.contains("hidden") && G.page in PAGE_KIND && !curStage().locked) start(true); return; }
  if (e.repeat) return;
  G.keys.add(e.code);
  if (e.code === "ShiftLeft" || e.code === "ShiftRight") {   // sprint is a toggle (user 2026-12-01)
    G.sprint = !G.sprint;
    if (G.sprint) { if (!stageDropGun(G.st)) stageHolster(G.st); }   // sprinting drops the bay gun (2026-12-07) / holsters the sidearm (2026-12-04)
  }
  if (e.code === "Space") { G.jumpEdge = true; if (G.st && G.st.briefing && !G.paused) { rangeGo(); G.jumpEdge = false; } }
  if (e.code === "Backspace") { start(false); return; }
  if (e.code === "Tab") { G.briefOff = !G.briefOff; $("#brief").dataset.key = ""; }
  if (G.paused) return;
  if (e.code === "KeyE" && stageFinish(G.st, G.pl)) { /* E by a kneeling mech: the finisher (enemies.js) */ }
  else if (e.code === "KeyE" && stageRackPickup(G.st, G.pl)) { /* the gantry rifle */ }
  else if (e.code === "KeyE" && atLadder()) G.useEdge = true;       // E grabs a ladder...
  else if (e.code === "KeyE" && !G.st.gun) stagePickup(G.st, G.pl);      // ...picks up; with the gun in hand it leans
  if (e.code === "KeyR") stageReload(G.st);
  if (e.code === "KeyH") stageHolster(G.st);
  if (e.code === "KeyM" && SEASON.mode === "music") { SEASON.muted = !SEASON.muted; hint(SEASON.muted ? "Music off (M)" : "Music on (M)", 1.2); }
  const d = ["Digit1", "Digit2", "Digit3", "Digit4"].indexOf(e.code);
  if (d >= 0) { if (G.st.qte) stageQteKey(G.st, d); else stageDrillKey(G.st, d); }   // the finisher takes 1-4 while it's up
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
// Left click with no gun out: the laser knife (enemies.js stageMelee). charge 0 = a light move (the next of slash, backslash, stab);
// charge > 0 = the charged stab: a lunge along your look, longer reach, more on armour.
// Timing (user 2026-12-10: "timing to sell impact ... the holds as follow through ... no break between the animations in the combo"):
// a move is wind-up -> snap -> hold on the follow-through -> home (render.js KNIFE_SLASH / KNIFE_STAB carry the lengths). The hit
// lands at the snap, not on the click, with a hit-stop (world + knife freeze KNIFE_STOP s) when it connects. A click during a move
// is buffered and starts the next one as soon as this one's snap is through, from wherever the hand is - the combo never resets.
const KNIFE_STOP = { slash: 0.06, back: 0.06, stab: 0.075, heavy: 0.12 };
const knifeTable = mv => mv === "heavy" ? KNIFE_STAB.heavy : mv === "stab" ? KNIFE_STAB.light : KNIFE_SLASH;
const knifeKt = () => G.now - (G.slashT || -9) - (G.knifeLag || 0);
function melee(charge = 0) {
  if (!G.st.running || G.st.done || G.st.qte || activeGun(G.st)) return;
  const T = G.knifeMove && knifeTable(G.knifeMove), kt = knifeKt();
  if (charge > 0) { G.meleeQueue = null; meleeStart(charge); return; }   // a charged stab goes at once, whatever was playing
  if (G.meleeHit || (T && kt >= 0 && kt < T.wind + T.cut + 0.03)) { G.meleeQueue = { charge }; return; }   // mid-move: next up
  meleeStart(charge);
}
function meleeStart(charge) {
  const chainOn = knifeKt() < CFG.MELEE_CHAIN;
  const move = charge > 0 ? "heavy" : ["slash", "back", "stab"][chainOn ? ((G.knifeStep || 0) + 1) % 3 : 0];
  G.knifeStep = move === "heavy" ? 2 : ["slash", "back", "stab"].indexOf(move);   // (a charged stab ends the chain: next click = a slash)
  G.knifeMove = move; G.slashT = G.now; G.knifeLag = 0; G.slashDir = move === "back" ? -1 : 1;
  const T = knifeTable(move);
  G.meleeHit = { at: T.wind + T.cut * 0.6, move, charge };
  G.lunge = null;
  const cam = R.camera, look = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
  const LR = move === "heavy" ? CFG.LUNGE_R_HEAVY : move === "stab" ? CFG.LUNGE_R : 0;
  const tg = LR ? meleeTarget(G.st, cam.position, look, LR, CFG.LUNGE_ARC) : null;
  if (tg) { G.lunge = { get: tg.get, until: G.now + CFG.LUNGE_MAXT }; camEvent(G.cam, "lunge"); }   // locked on: knifeTick flies you there
  else if (move === "heavy") {   // the lunge: straight along your look, up and down too (user: "a lunge towards whatever direction you stab")
    const d = look, v = CFG.LUNGE_V * (0.6 + 0.4 * charge);
    G.pl.vel.x += d.x * v; G.pl.vel.z += d.z * v; G.pl.vel.y = Math.max(G.pl.vel.y, 0) + d.y * v;
    if (d.y > 0.15) G.pl.onGround = false;
    camEvent(G.cam, "lunge");
  }
}
// Every frame (real dt): the hit-stop, the hit at the snap, the buffered next move.
function knifeTick(dt) {
  if (G.now < (G.hitstopUntil || 0)) G.knifeLag = (G.knifeLag || 0) + dt;
  if (G.meleeDown != null && G.now - G.meleeDown >= CFG.MELEE_HOLD) G.meleeQueue = null;   // holding = charging: no queued click
  if (!G.knifeMove) return;
  if (G.lunge) {   // the lock-on lunge: fly at the target, the knife held cocked till you're there
    const p = G.lunge.get(), c = R.camera.position, T0 = knifeTable(G.knifeMove);
    if (!p || G.now > G.lunge.until || G.st.qte || G.dying) G.lunge = null;
    else {
      const dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z, d = Math.hypot(dx, dy, dz);
      if (!Number.isFinite(d)) G.lunge = null;
      else if (d <= CFG.LUNGE_STOP) { G.lunge = null; G.pl.vel.x = dx / d * 4; G.pl.vel.z = dz / d * 4; G.pl.vel.y = Math.min(G.pl.vel.y, 2); }
      else {
        const v = CFG.LUNGE_SPEED; G.pl.vel.x = dx / d * v; G.pl.vel.z = dz / d * v; G.pl.vel.y = dy / d * v;
        if (dy / d > 0.1) G.pl.onGround = false;
        if (knifeKt() >= T0.wind - 0.01) G.knifeLag = (G.knifeLag || 0) + dt;
      }
    }
  }
  const kt = knifeKt(), T = knifeTable(G.knifeMove);
  if (G.meleeHit && kt >= G.meleeHit.at) { const h = G.meleeHit; G.meleeHit = null; meleeStrike(h); }
  if (G.meleeQueue && !G.meleeHit && kt >= T.wind + T.cut + 0.03) { const q = G.meleeQueue; G.meleeQueue = null; if (!activeGun(G.st)) meleeStart(q.charge); }
}
function meleeStrike(h) {
  const cam = R.camera, d = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), move = h.move;
  const o = move === "heavy" ? { reach: CFG.HEAVY_R, arc: CFG.HEAVY_ARC, hits: CFG.HEAVY_HITS, cool: 0.05 } : move === "stab" ? { reach: CFG.STAB_R, arc: CFG.STAB_ARC, cool: 0.05 } : { cool: 0.05 };
  const r = stageMelee(G.st, { x: cam.position.x, y: cam.position.y, z: cam.position.z }, { x: d.x, y: d.y, z: d.z }, o);
  if (!r.swung) return;
  if (move === "heavy") SFX.katana();
  else { SFX.slash(); camEvent(G.cam, move === "stab" ? "lunge" : "slash", G.slashDir); }
  if (!r.hit) return;
  G.hitstopUntil = G.now + KNIFE_STOP[move];
  const wrong = r.hit === "mech" && r.mechHit === "mechWrong";
  hitmark(wrong ? "no" : "crit");
  if (r.point) { shatter(r.point, { x: d.x, z: d.z }, r.hit === "mech" ? COL.red : 0x1b1b1b, 14); if (!wrong) { slashMark(r.point, G.slashDir); SFX.swordCut(0); } }
}
function fire() {
  if (!activeGun(G.st)) { if (G.st.running && !G.st.done) melee(); return; }   // no gun out: the knife
  const pl = G.pl, cam = R.camera;
  const spread = spreadNow(), ang = Math.random() * Math.PI * 2, rad = Math.sqrt(Math.random()) * spread;
  const d = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(pl.pitch + G.rec.p + Math.sin(ang) * rad, pl.yaw + G.rec.y + Math.cos(ang) * rad, 0, "YXZ"));
  const o = cam.position;
  const r = stageShot(G.st, { x: o.x, y: o.y, z: o.z }, { x: d.x, y: d.y, z: d.z }, { inBox: inBox(), magnet: (activeGun(G.st) && activeGun(G.st).spec || CFG.GUNS.pistol).magnet });
  if (!r.fired) { if (r.result === "click") say("Empty · R", "Click. Empty: R to reload", 1.2); return; }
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
  if (r.foe != null) {   // foes.js: claim plates / shields, bodies
    const p = r.point || G.pl.pos;
    if (r.hit === "gridDown" || r.hit === "shieldDown") { shatter(p, { x: 0, z: 1 }, 0x3fbf5a, 18); hitmark("crit"); }
    else if (r.hit === "foeWrong") { puff(p, 0x333333); hitmark("no"); }
    else if (r.hit === "foeLocked") { puff(p, 0x333333); hitmark("no"); }
    else { shatter(p, { x: 0, z: 1 }, 0x1b1b1b, r.hit === "foeDown" ? 6 : 10); hitmark("crit"); }
    return;
  }
  if (r.point && (r.sentry != null || r.mech != null)) {   // enemies first: their "dead"/"locked" aren't a bay plate's
    if (r.hit === "sentryDown" || r.hit === "sentryHit") { shatter(r.point, { x: 0, z: 1 }, 0x1b1b1b, r.hit === "sentryDown" ? 4 : 8); hitmark("crit"); }
    else if (r.hit === "mechHit") { shatter(r.point, { x: 0, z: 1 }, COL.red, 6); hitmark("crit"); }   // the right one, not off yet
    else if (r.hit === "mechCrit" || r.hit === "partOff") { shatter(r.point, { x: 0, z: 1 }, COL.red, r.hit === "partOff" ? 26 : 12); hitmark("crit"); }
    else if (r.hit === "mechWrong") { puff(r.point, 0x333333); hitmark("no"); }
    else if (r.hit === "locked") { puff(r.point, 0x333333); hitmark("no"); tip("Armour locked. Keep moving, it's shooting.", 1.2); }
    else if (r.hit === "coreHit") { shatter(r.point, { x: d.x, z: d.z }, 0xff6a50, 24); hitmark("crit"); }
    else { puff(r.point, 0x555555); SFX.impact(r.point); }   // plain armour, a part already off, its body
    return;
  }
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
      puff(r.point, 0x333333); hitmark("no");
    } else if (r.hit === "drone") {
      hitmark("crit");
    } else if (r.hit === "lamp") {
      shatter(r.point, { x: 0, z: 1 }, 0xfff2b0, 18); hitmark("crit");
    } else if (r.hit === "sidearm") {
      puff(r.point, 0x333333); say("Bay gun only", "Bay steel takes the bay's pistol: E at the table", 1.6);
    } else if (r.hit === "outside") {
      bay.plates[r.plate].swv += 5; hitmark("no"); say("Feet in the box", "Doesn't count: feet in the box", 1.4);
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
// The mech you're fighting (awake, armour still on, within 50 m on its level): its question goes on the HUD.
function nearMech() {
  const st = G.st, pl = G.pl;
  let best = null;
  (st.mechs || []).forEach((ms, i) => {
    if (ms.phase !== "fight") return;
    const d = Math.hypot(ms.pos.x - pl.pos.x, ms.pos.z - pl.pos.z);
    if (d < 50 && Math.abs(ms.y - pl.pos.y) < 8 && (!best || d < best.d)) best = { i, d };
  });
  return best;
}
// The hall's pick-the-door you're in front of (its question goes on the HUD): from the corridor to its doors.
function nearChoice() {
  const st = G.st, pl = G.pl;
  let best = null;
  (G.course.choices || []).forEach((ch, i) => {
    const cs = st.choices && st.choices[i];
    if (!cs || cs.done) return;
    const d0 = ch.doors[0], dx = pl.pos.x - d0.c.x, dz = pl.pos.z - d0.c.z, ahead = dx * d0.n.x + dz * d0.n.z;
    const d = Math.hypot(ch.sign.x - pl.pos.x, ch.sign.z - pl.pos.z);
    if (ahead > -0.3 && ahead < 26 && Math.abs(pl.pos.y - ch.y) < 4.5 && d < 30 && (!best || d < best.d)) best = { i, d };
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
// Help text has two voices (user 2026-12-07: "we can generally reduce help text" - then "dont delete - maybe we will want
// tutorial level eventually"): the short one everyone gets, the full one for a tutorial (G.tutorial: ?tutorial for now; a
// tutorial level would turn it on). tip() = tutorial only; say() = short, or the full one in a tutorial; T() for contextual hints.
const T = (short, full) => (G.tutorial ? full : short);
function say(short, full, secs) { hint(T(short, full), secs); }
function tip(full, secs) { if (G.tutorial) hint(full, secs); }
function hint(text, secs) { $("#hint").textContent = text; hintUntil = G.now + secs; }
// A katana stroke across the screen (the finisher): a white streak with a red edge, sweeping one way or the other.
function slashFx(dir) {
  const el = document.createElement("div");
  el.className = "slashfx";
  el.style.setProperty("--a", (dir * (18 + Math.random() * 22)).toFixed(1) + "deg");
  el.style.setProperty("--y", (35 + Math.random() * 30).toFixed(0) + "%");
  el.style.setProperty("--from", dir > 0 ? "-60%" : "60%");
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 520);
  document.body.classList.remove("slashflash"); void document.body.offsetWidth; document.body.classList.add("slashflash");
}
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
  const nm = nearMech(), nc = !nm && nearChoice(), ng = !nm && !nc && nearGate(), nb = !nm && !nc && !ng && nearBridge();
  if (nc) {
    const q = choiceQuestion(st, nc.i), cs = st.choices[nc.i], tried = cs.slammed.filter(Boolean).length;
    $("#question").innerHTML = `<small>${T(q && q.sub ? esc(q.sub) : "Pick the door", "Pick the door · two down, two up on the mezzanine" + (q && q.sub ? " · " + esc(q.sub) : ""))}${tried ? " · " + tried + " wrong" : ""}</small>${esc(q ? q.prompt : "")}`;
  } else if (nm) {
    const ms = st.mechs[nm.i], q = ms.q, lock = st.t < ms.lockUntil;
    const how = !q ? "" : q.kind === "order" ? T("in order", "shoot its parts off, first to last") : T("", "shoot the plate with the answer");
    $("#question").innerHTML = `<small>${Math.min(ms.round + 1, ms.rounds.length)}/${ms.rounds.length}${lock ? " · LOCKED " + (ms.lockUntil - st.t).toFixed(1) : how ? " · " + how : ""}${q && q.sub ? " · " + esc(q.sub) : ""}</small>${esc(q ? q.prompt : "")}`;
  } else if (nb) {
    const q = st.tfs[nb.b].q;
    $("#question").innerHTML = `<small>${T("True or false", "True or false · shoot TRUE or FALSE for the bridge")}</small>${esc(q.prompt)} <b>${esc(q.claim)}</b>`;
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
    if (st.running && !st.qte && mechFinishNear(st, pl) >= 0) h = "E: finish it";
    else if (st.running && !st.qte && (st.mechs || []).some(ms => ms.phase === "down" && Math.hypot(pl.pos.x - ms.pos.x, pl.pos.z - ms.pos.z) < 22)) h = T("Finish it: get close", "It's down: walk up to it, E: finish it");   // ahead of R: reload
    else if (st.running && !st.gun && rackNear(st, pl)) { const g = rackNear(st, pl).r.kind || "rifle"; h = T("E: " + g, "E: take the " + g + " (one mag, no reloads)"); }
    else if (st.running && bay && !st.gun && Math.hypot(pl.pos.x - bay.table.x, pl.pos.z - bay.table.z) < CFG.PICKUP_RANGE) h = T("E: ", "E: pick up the ") + bayGun(st, st.bay);
    else if ((ng || nb) && !g) h = T("Right click: pistol", "Right click: pistol (left click: knife)");
    else if (g && g.slideBack && !g.drill) h = T("R: reload", "Slide locked back. R: reload");
    else if (g && g.drill && st.t < g.lockUntil && g.anim && g.anim.kind === "fumble") h = T("Fumbled", "Fumbled it. From the top.");
    else if (g && g.drill && G.tutorial) h = "Pick the next one in order: " + dr.steps[dr.pos].toLowerCase();
    if (!BOT && !G.paused && document.pointerLockElement !== $("#view")) h = "Click to take the mouse";
    $("#hint").textContent = h;
  }
  const hs = Math.hypot(pl.vel.x, pl.vel.z);
  $("#speed").textContent = (G.sprint ? "SPRINT · " : "") + hs.toFixed(1) + " m/s · " + Math.round(G.fps || 0) + " fps" + (R.scale < 1 ? " · " + Math.round(R.scale * 100) + "% res" : "");
  document.body.classList.toggle("zapped", st.t < st.zapUntil);
  // In the box or not (user 2026-12-06: "an indicator for if we are in the box or not"): at the bay you're heading for.
  {
    const bx = currentBay(st), el = $("#boxind"), near = (CFG.BOX_RULE || st.mode === "range") && bx && st.running && !st.done && (st.gun || Math.hypot(pl.pos.x - bx.box.x, pl.pos.z - bx.box.z) < 14);
    el.classList.toggle("hidden", !near);
    if (near) { const ib = inBox(); el.textContent = ib ? "IN THE BOX" : "OUT OF THE BOX"; el.classList.toggle("in", ib); }
  }
  // Focus meter.
  const fm = $("#focus");
  fm.classList.toggle("hidden", !st.running || st.done || !!st.qte);
  {
    fm.querySelector("u").style.width = (st.focus / CFG.FOCUS_MAX * 100).toFixed(1) + "%";
    fm.classList.toggle("on", !!st.focusOn);
    fm.classList.toggle("low", !st.focusOn && st.focus < CFG.FOCUS_MIN);
  }
  document.body.classList.toggle("focus", !!st.focusOn || !!st.qte);
  // The finisher: the question, its four answers on 1-4, the real-time clock, rights so far.
  const qe = $("#qte"), Q = st.qte;
  qe.classList.toggle("hidden", !Q);
  if (Q) {
    const ms = st.mechs[Q.mech], key = Q.q.id + "|" + ms.done;
    if (qe.dataset.key !== key) {
      qe.dataset.key = key;
      qe.innerHTML = `<small>FINISH IT${Q.q.sub ? " · " + esc(Q.q.sub) : ""}</small><h2>${esc(Q.q.prompt)}</h2><div class="opts">` +
        Q.q.options.map((o, i) => `<div><kbd>${i + 1}</kbd>${esc(o.text)}</div>`).join("") +
        `</div><div class="time"></div><div class="pips">${"●".repeat(ms.done)}${"○".repeat(Math.max(0, CFG.QTE_N - ms.done))}</div>`;
    }
    qe.querySelector(".time").style.transform = "scaleX(" + Math.max(0, Q.left / CFG.QTE_TIME).toFixed(3) + ")";
  } else qe.dataset.key = "";
  // The nearest containment field that's up hums (louder as you near it).
  { let nf = 99; for (const b of G.course.barriers || []) if (!b.open) nf = Math.min(nf, Math.hypot((b.a.x + b.b.x) / 2 - pl.pos.x, (b.a.z + b.b.z) / 2 - pl.pos.z)); SFX.fieldHum(G.paused || !st.running ? 0 : Math.max(0, 1 - nf / 30)); }
  // Drones: no constant hum (user 2026-12-06: "constantly going on ... annoying"), a whoosh once as one comes close.
  { const h = G.pl.pos; for (const d of st.drones || []) if (d.alive && !d.buzzed && Math.hypot(d.x - h.x, d.y - h.y, d.z - h.z) < 9) { d.buzzed = true; SFX.droneBy(); } }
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
  SFX.ride(G.pl.line && G.pl.line.L.kind, G.pl.line ? Math.abs(G.pl.line.s) : 0);   // the grind / trolley voice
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
    if (e === "respawn") tip("Fell. Back on the last platform.", 1.5);
    if (e === "ladder") { SFX.pickup(); say("W climb · Space off", "W to climb · Space lets go", 1.6); }
    if (e === "rung") SFX.step(3, "metal");
    if (e === "railOn") SFX.railOn();
    if (e === "zipOn") SFX.zipOn();
    if (e === "pad") SFX.pad();
    if (e === "glass") SFX.glass();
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
    if (e.kind === "bridgeLost") { SFX.lockout(); popup(T("WRONG", "WRONG: the long way"), "no"); }
    if (e.kind === "draw") G.sprint = false;   // drawing drops you to a walk (physics only reads sprint on the ground: air speed is kept)
    if (e.kind === "draw" || e.kind === "holster") SFX.draw();
    if (e.kind === "gateOpen") { SFX.breaker(); SFX.shutter(); gateDoor(G.course, e.gate, true); R.gates && R.gates[e.gate] && (R.gates[e.gate].rise = 0.001); popup("OPEN", "ok"); }
    if (e.kind === "gateNext") { SFX.breaker(); popup(e.locks + " more", "ok"); }
    if (e.kind === "lockout") { SFX.lockout(); popup("LOCKED " + CFG.GATE_LOCK + " s", "no"); }
    if (e.kind === "spotted") { SFX.spotted(); say("Spotted: +1 lock", "Spotted! The gate takes another lock (shoot the lamp)", 2); }
    if (e.kind === "lightOut") SFX.glass();
    if (e.kind === "drone") SFX.droneIn();
    if (e.kind === "dronePop") { SFX.dronePopUp(); if (e.what === "hornet") { SFX.hornet(); tip("A hornet: red, faster than you can run. Shoot it or slash it", 1.6); } }
    if (e.kind === "droneDown") { SFX.dronePop(); shatter(e, { x: 0, z: 1 }, e.what === "security" ? 0x1b1b1b : e.what === "hornet" ? 0xc81e16 : 0x9a9a9a, 16); }
    if (e.kind === "zap") { SFX.zap(); camEvent(G.cam, "land", e.what ? 14 : 9); if (e.knocked) { SFX.knocked(); document.body.classList.remove("thrown"); void document.body.offsetWidth; document.body.classList.add("thrown"); tip("Knocked off! Drones knock you off pipes, cables and walls", 1.6); } tip(G.lastBolt && G.now - G.lastBolt < 4 ? "Hit! Watch for the laser, then get behind something" : "Zapped! Shoot the drones before they reach you", 1.4); }
    // Enemies (enemies.js).
    const plateAt = (i, part) => { const p = mechPlates(G.st, i)[part]; return p && { x: p.x, y: p.y, z: p.z }; };
    if (e.kind === "sentryTell") SFX.charge(CFG.SENTRY_CHARGE);
    if (e.kind === "lock") SFX.lock();
    if (e.kind === "checkpoint") { SFX.checkpoint(); tip("Checkpoint", 0.9); }
    if (e.kind === "shotDown") { deathStart(e); tip("Shot: back to your last checkpoint. When the laser locks (the beeps), change direction.", 2.2); }
    if (e.kind === "mechTell") SFX.charge(CFG.MECH_TELL);
    if (e.kind === "bolt") { SFX.bolt(); G.lastBolt = G.now; }
    if (e.kind === "boltHit") puff(e, 0xff3b2a);
    if (e.kind === "sentryHit") SFX.impact(e);
    if (e.kind === "foeDown") { SFX.dronePop(); shatter(e, { x: 0, z: 1 }, e.what === "rusher" ? 0x2a2a2a : 0x1b1b1b, 18); }
    if (e.kind === "gridDown") { SFX.fieldDown(); popup("GRID DOWN", "ok"); }
    if (e.kind === "shieldDown") { SFX.fieldDown(); }
    // (user 2026-12-10: "not as much explainer text ... use audio or visual cues ... leave that for tutorial": sounds; words in the tutorial only)
    if (e.kind === "brood") { SFX.rusher(); if (G.tutorial) popup("RUSHER OUT"); }
    if (e.kind === "droneIn") { SFX.dronePopUp(); if (G.tutorial) popup("DRONES IN"); }
    if (e.kind === "spiderLand") { SFX.mechDown(); camEvent(G.cam, "land", 12); shatter({ x: e.x, y: e.y + 0.2, z: e.z }, { x: 0, z: 1 }, 0x555555, 24); }
    if (e.kind === "spiderUp") { SFX.spiderUp(); if (G.tutorial) popup("ON THE WALL"); }
    if (e.kind === "shieldDrop") { SFX.fieldDown(); if (G.tutorial) popup(e.shotgun ? "SHIELD BLOWN" : "SHIELD DOWN", "ok"); }
    if (e.kind === "shieldBack") { SFX.shieldUp(); if (G.tutorial) popup("SHIELD UP"); }
    if (e.kind === "foeWrong") SFX.lock();
    if (e.kind === "glint") SFX.glint();
    if (e.kind === "rusherWake") SFX.rusher();
    if (e.kind === "gridHit") { /* shotDown plays it */ }
    if (e.kind === "sentryDown") { SFX.dronePop(); shatter(e, { x: 0, z: 1 }, 0x1b1b1b, 20); }
    if (e.kind === "mechWake") { SFX.mechWake(); tip("A mech. Shoot the plate with the answer. Hold right mouse to focus.", 3.5); }
    if (e.kind === "mechCrit") { SFX.right(plateAt(e.mech, e.part)); popup("STAGGERED", "ok"); }
    if (e.kind === "partOff") SFX.seqHit(plateAt(e.mech, e.part), e.n);
    if (e.kind === "mechWrong") { SFX.wrong(plateAt(e.mech, e.part)); popup("ARMOUR LOCKED", "no"); }
    if (e.kind === "mechKneel") { SFX.mechStomp(); tip("It's down. Walk up to it, E: finish it", 3); }

    // Each right answer is a cut you see (user 2026-12-07: "right answers generate some cuts so each keystroke seems cool"): the
    // katana swings (alternate ways), a slash streaks across the screen, cuts open on the mech with sparks, a flash and a jolt.
    if (e.kind === "qteStart") SFX.swordDraw();
    if (e.kind === "qteRight") {
      SFX.katana(); SFX.swordCut(e.n); G.slashT = G.now; G.slashDir = -(G.slashDir || 1);
      mechCut(e.mech, 2 + e.n, G.slashDir); mechSparks(e.mech);
      slashFx(G.slashDir); camEvent(G.cam, "land", 7);
    }
    // Wrong / too slow: it throws you across the floor and gets back up with an easy one on its armour.
    if (e.kind === "qteWrong") {
      mechThrow(G.st, G.pl, e.mech); if (!e.timeout) SFX.swordClash(); SFX.mechStomp(); SFX.shotDown(); SFX.wrong(); camEvent(G.cam, "land", 16);
      document.body.classList.remove("thrown"); void document.body.offsetWidth; document.body.classList.add("thrown");
      popup(e.timeout ? "TOO SLOW" : "THROWN", "no");
      if (e.up) say("It's back up", "It's back up. One easy one on its armour, then it goes down again.", 2.4); else hint("E: again", 2);
    }
    if (e.kind === "mechUp") SFX.mechWake();
    if (e.kind === "dropGun") { SFX.drop(); tip("Dropped the bay gun (it's where it lay)", 1.4); }
    if (e.kind === "rackPickup") { SFX.pickup(); if (G.tutorial) popup((e.gun || "rifle").toUpperCase() + " · 1 MAG", "ok"); }
    if (e.kind === "rackDrop") { SFX.drop(); tip(e.why === "empty" ? "Dry. Dropped it." : "Done with it.", 1.6); }
    if (e.kind === "oneMag") say("No reloads", "One mag. No reloads: make it count.", 1.4);
    if (e.kind === "mechHit") SFX.seqHit(mechPlates(G.st, e.mech)[e.part], e.n);
    if (e.kind === "mechShut") { SFX.shutter(); camEvent(G.cam, "land", 6); tip("The door's down behind you. Take it apart.", 2.4); }
    if (e.kind === "mechDown") { G.kataT = G.now; G.slashT = G.now; SFX.katana(); SFX.swordFlurry(); mechApart(e.mech); SFX.mechDown(); SFX.shutter(); mechDoor(G.course, e.mech, true); mechEntry(G.course.mechs[e.mech], false); R.mechs && R.mechs[e.mech] && (R.mechs[e.mech].rise = 0.001); popup("DOWN", "ok"); }
    if (e.kind === "doorSlam") { SFX.shutter(); SFX.wrong(e); camEvent(G.cam, "land", 5); popup("WRONG DOOR", "no"); R.choices && R.choices[e.choice] && (R.choices[e.choice].doors[e.door].slam = 0.001); }
    if (e.kind === "doorRight") { SFX.breaker(); popup("RIGHT", "ok"); }

    if (e.kind === "bay") { const fb = (G.course.barriers || []).find(b => b.bay === e.bay); if (fb && !fb.open) { barrierSet(fb, true); SFX.fieldDown(); popup(T("FIELD DOWN", "FIELD DOWN · GO"), "ok"); } SFX.bay(); xmasEvent("bay"); drawBays(); if (!G.st.done) tip("Bay cleared. Move!", 1.6); }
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
    if (G.fireEdge) { G.fireEdge = false; fire(); G.autoAt = performance.now(); }
    else if (G.trigger) {                                                   // a gun with spec.auto fires while the button is held
      const ag = activeGun(G.st), rate = ag && ag.spec && ag.spec.auto;
      if (rate && ag.chamber && !ag.drill && performance.now() - (G.autoAt || 0) >= 1000 / rate) { G.autoAt = performance.now(); fire(); }
    }
    G.btOn = G.st.bt > 0;
    stageFocus(G.st, !BOT && G.ads && !!activeGun(G.st), dt);   // right mouse, anywhere - bays and range too (user 2026-12-06: "people can actually slow down and read")
    qteTick(G.st, dt);                                                                 // the finisher's clock is real time
    knifeTick(dt);
    if (G.dying && G.now - G.dying.t >= CFG.DEATH_T) deathEnd();
    // Charging the knife's stab is free bullet time (user 2026-12-10: "charging it gives you free bullet time"), no focus spent.
    const charging = G.meleeDown != null && G.now - G.meleeDown >= CFG.MELEE_HOLD && !activeGun(G.st) && G.st.running && !G.st.done;
    const scale = G.dying ? CFG.DEATH_SCALE : Math.min(stageTimeScale(G.st), charging ? CFG.CHARGE_SCALE : 1);
    // Slow motion, any kind, made obvious (user 2026-12-06: "it still visually doesnt look distinct enough"): the world drains
    // of colour and closes in (CSS on body.slowmo), the sound muffles with a zip in and out (SFX.slow), the view narrows.
    const slow = scale < 1 && G.st.running && !G.st.done;
    if (slow !== G.slow) { G.slow = slow; document.body.classList.toggle("slowmo", slow); SFX.slow(slow); }
    G.slowK = (G.slowK || 0) + ((slow ? 1 : 0) - (G.slowK || 0)) * Math.min(1, dt * 8);
    stageBulletTime(G.st, dt);
    // You move faster than the world in bullet time (user 2026-12-06: shooting turrets for more bullet time and chaining it
    // through the warehouse is "naturally ... rewarded if people actually move slightly faster in bullet time"): the world and the
    // clock run at `scale`, you at BT_PLAYER x that (capped at real time). Two clocks, each its own fixed 120 Hz ticks.
    // A knife hit's hit-stop freezes everything for a few frames (not counted as slow motion: no zip, no grey).
    const stop = G.now < (G.hitstopUntil || 0) ? 0.03 : 1;
    const pscale = (scale >= 1 ? 1 : Math.min(1, scale * CFG.BT_PLAYER)) * stop;
    G.acc += dt * scale * stop;
    G.pacc = (G.pacc || 0) + dt * pscale;
    while (G.pacc >= CFG.TICK) {
      G.pacc -= CFG.TICK;
      G.prevPos = { ...G.pl.pos };
      // The finisher holds you where you are, in the air too (user 2026-12-07: "disable player movement (ok to hang in mid air)");
      // going down after a hit, you're out of it.
      if (G.st.qte || G.dying) continue;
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
      if (!g0 && G.pl.onGround) G.landV = -vy0;          // how hard we hit, for the camera dip
      G.lastInp = inp;
      if (G.pl.pos.y < CFG.FALL_Y + (G.pl.lastPlat ? G.pl.lastPlat.max[1] : 0)) { if (G.st.mode === "range") spawnInBay(); else respawn(G.pl, G.course.spawn); G.st.falls++; }
    }
    while (G.acc >= CFG.TICK) {                          // the world: searchlights, drones, sentries + mechs + bolts, the clock
      G.acc -= CFG.TICK;
      const frozen = (!G.st.running && !G.st.done) || G.st.briefing;
      if (!frozen) { stageWatch(G.st, G.pl, CFG.TICK); dronesTick(G.st, G.pl, CFG.TICK); enemiesTick(G.st, G.pl, CFG.TICK); coachTick(); }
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
    if (lp && lp.pit && G.pitHint !== lp && G.pl.onGround) { G.pitHint = lp; tip("Missed it. Ladder at the far end: slower, but you're through.", 2.4); }
    if (lp && !lp.pit) G.pitHint = null;
    if (atLadder()) say("E: ladder", "E / click: grab the ladder", 0.15);
  }
  const hs = Math.hypot(G.pl.vel.x, G.pl.vel.z);
  const footfall = !G.paused && camUpdate(G.cam, G.pl, G.lastInp, dt, !!G.bot);
  if (!G.cam.out) camUpdate(G.cam, G.pl, G.lastInp, 0, !!G.bot);
  const lr = { x: Math.cos(G.pl.yaw), z: -Math.sin(G.pl.yaw) };
  const lean = { x: lr.x * CFG.LEAN * G.leanK, z: lr.z * CFG.LEAN * G.leanK, roll: -CFG.LEAN_ROLL * G.leanK };
  // Draw the body between the last two physics ticks (120 Hz physics on a 60 / 144 Hz screen judders
  // otherwise - it reads as lag).
  const a = G.paused ? 1 : Math.min(1, G.pacc / CFG.TICK), pp = G.prevPos || G.pl.pos;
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
  const camOut = G.dying ? deathCam(drawn, dt) : G.cam.out;
  renderFrame(drawn, G.st, { dead: !!G.dying, ads: G.adsK, slow: G.slowK || 0, slashT: G.slashT, slashDir: G.slashDir, knifeMove: G.knifeMove, knifeHeld: G.meleeDown != null ? G.now - G.meleeDown : -1, knifeLag: G.knifeLag || 0, kataT: G.kataT, kick: G.kick, cam: camOut, now: G.now, speed: hs, rec: G.rec, vk: G.vk, lean, sprint: G.sprint, ghost: G.ghost && G.ghost.length ? ghostAt(G.ghost, Math.max(G.ghost[0], Math.min(G.st.t, G.ghost[G.ghost.length - GS]))) : null }, dt);
  // Footsteps every stride on the ground; wind with speed; the ears ride the camera.
  if (!G.paused) {
    if (footfall) { SFX.step(hs, surfaceOf(G.pl)); xmasStep(hs); }
    audioWind(G.paused ? 0 : hs, !G.pl.onGround);
  } else audioWind(0, false);
  audioListener(R.camera);
  arUpdate(G.st, G.pl);   // the answers, pinned over their targets (ar.js)
  hud();
}
requestAnimationFrame(frame);

// The mech blows up (render.js mechBoom calls this): the bang, a hard shake, a flash on the screen.
function onMechBoom(at) {
  SFX.explode();
  camEvent(G.cam, "land", 22);
  document.body.classList.remove("boomflash"); void document.body.offsetWidth; document.body.classList.add("boomflash");
}

// ------------------------------------------------------------------------------------ shot down
// (user 2026-12-07: "make it more dramatic if we die to robot"). The logic has already put you back at the checkpoint; the page
// plays the death where you were for DEATH_T: the hit knocks you along the bolt, you drop to the floor and roll over, the view
// turns to whoever shot you (the mech: up at its visor), the world near-stops and drains (body.dead), KILLED, then black and
// back in at the checkpoint.
function deathStart(e) {
  const mech = e.who === "mech", pos = { x: e.px, y: e.py, z: e.pz };
  let look = null;
  if (mech) {
    let best = null;
    (G.st.mechs || []).forEach(ms => { const d = Math.hypot(ms.pos.x - pos.x, ms.pos.z - pos.z); if (ms.phase !== "dead" && (!best || d < best.d)) best = { d, ms }; });
    if (best) { const h = mechHead(best.ms); look = { x: h.x, y: h.y, z: h.z }; }
  }
  if (!look) { const n = Math.hypot(e.vx, e.vy, e.vz) || 1; look = { x: pos.x - e.vx / n * 20, y: pos.y + 1.6 - e.vy / n * 20, z: pos.z - e.vz / n * 20 }; }
  const n = Math.hypot(e.vx, e.vz) || 1;
  G.dying = { t: G.now, mech, pos, yaw0: e.yaw, pitch0: e.pitch, eye: e.h - CFG.EYE_DROP, look, kb: { x: e.vx / n, z: e.vz / n }, side: Math.random() < 0.5 ? -1 : 1 };
  G.ads = false;
  SFX.death(mech);
  camEvent(G.cam, "land", 16);
  const el = $("#death");
  el.querySelector("b").textContent = mech ? "KILLED" : "SHOT";
  el.querySelector("small").textContent = mech ? "the mech got you" : e.who === "sentry" ? "a sentry got you" : ({ lava: "into the molten metal", grid: "the laser grid", marksman: "the marksman got you", escort: "a zipline drone got you", shield: "a shield drone got you" })[e.who] || "";
  document.body.classList.remove("revive", "dead"); void document.body.offsetWidth;
  document.body.classList.add("dead");
  if (mech) document.body.classList.add("deadmech");
}
// The tutorial's coach (tutorial.js COACH): as you reach the first route point of a new kind of piece, its line.
function coachTick() {
  const C = G.coach, W = G.course.waypoints, p = G.pl.pos;
  if (!C) return;
  for (let i = C.w + 1; i < Math.min(W.length, C.w + 14); i++) {
    if (Math.hypot(W[i].x - p.x, W[i].z - p.z) > 7) continue;
    C.w = i;
    const k = W[i].seg, line = C.notes[k];
    if (line && !C.seen.has(k)) { C.seen.add(k); hint(line, 6); }
    break;
  }
}
function deathEnd() {
  G.dying = null;
  document.body.classList.remove("dead", "deadmech"); void document.body.offsetWidth;
  document.body.classList.add("revive");
  G.prevPos = { ...G.pl.pos };
}
// The camera while you go down: from the spot you were hit, knocked back, falling to the floor, rolled over, turning to the shooter.
function deathCam(drawn, dt) {
  const D = G.dying, k = (G.now - D.t) / CFG.DEATH_T;
  const ease = x => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
  const kb = ease(k / 0.18) * 1.3, fall = ease((k - 0.05) / 0.32), bounce = Math.sin(Math.min(1, Math.max(0, (k - 0.37) / 0.12)) * Math.PI) * 0.12;
  drawn.pos = { x: D.pos.x + D.kb.x * kb, y: D.pos.y, z: D.pos.z + D.kb.z * kb };
  const eyeY = D.pos.y + 0.32 + (D.eye - 0.32) * (1 - fall) + bounce;
  const dx = D.look.x - drawn.pos.x, dz = D.look.z - drawn.pos.z, dy = D.look.y - eyeY;
  const yawT = Math.atan2(-dx, -dz), pitchT = Math.atan2(dy, Math.hypot(dx, dz));
  let dyaw = yawT - D.yaw0; while (dyaw > Math.PI) dyaw -= 2 * Math.PI; while (dyaw < -Math.PI) dyaw += 2 * Math.PI;
  const turn = ease((k - 0.1) / 0.45);
  drawn.pitch = D.pitch0 + (pitchT - D.pitch0) * turn;
  const shake = Math.max(0, 1 - k / 0.25) * 0.05;
  return { yaw: D.yaw0 + dyaw * turn + (Math.random() - 0.5) * shake, roll: D.side * 1.05 * fall + (Math.random() - 0.5) * shake,
    x: 0, y: eyeY - (D.pos.y + eyeHeight(G.pl)), z: 0, sway: { x: 0, y: 0 }, dip: 0, phase: 0, move: 0, fov: -8 * fall, airVy: 0 };
}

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
  $("#next").textContent = G.kind === "tutorial" ? "Try the daily" : G.kind === "dev" ? "Dev page" : G.kind === "colossians" ? (G.colN >= COL_OPEN ? "Menu" : "Next level") : G.kind === "advent" ? (G.door > ADVENT_N ? "Menu" : stageFor("advent", new Date(), 0, G.door + 1).locked ? "Next door opens " + (G.door + 1) + " Dec" : "Next door") : "New course";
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
