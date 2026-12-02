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
  menu: null, scope: "all", reloads: "mat", seed: newSeed(), mode: "course", chapters: false, order: true, kind: "daily",
  course: null, content: null, st: null, pl: null, bot: null,
  playing: false, paused: false, acc: 0, last: 0, now: 0,
  camK: 1, keys: new Set(), jumpEdge: false, fireEdge: false, ads: false, adsK: 0, kick: 0, roll: 0, flags: {},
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
  try { const saved = JSON.parse(localStorage.getItem("hitfactor.picks") || "{}"); Object.assign(G, { scope: saved.scope || G.scope, reloads: saved.reloads || G.reloads, mode: saved.mode || G.mode, chapters: !!saved.chapters, order: saved.order !== false, kind: saved.kind || "daily", seed: saved.seed || G.seed }); } catch (e) { /* none */ }
  try { const k = parseFloat(localStorage.getItem("hitfactor.camk")); if (k >= 0 && k <= 2) G.camK = k; } catch (e) { /* none */ }
  showCamK();
  drawMenu();
}
// The stage on the menu now: daily / weekly (fixed rules, everyone the same course) or free (your picks).
const KINDS = ["daily", "weekly", "free"];
const curStage = () => stageFor(G.kind, new Date(), G.seed);
const rulesNow = () => curStage().rules || { scope: G.scope, reloads: G.reloads, chapters: G.chapters, order: G.order, mode: G.mode };
const keyOf = (stg, r) => stg.key || "free:" + rulesKey(stg.seed, r);
const fmtLeft = ms => (ms > 864e5 ? Math.floor(ms / 864e5) + " d " : "") + Math.floor((ms % 864e5) / 36e5) + " h";
function drawMenu() {
  const ranked = G.kind !== "free", R0 = rulesNow();
  { const sc = G.menu.scopes.find(s => s.key === G.scope) || G.menu.scopes[0], rl = G.menu.reloadSets.find(s => s.key === G.reloads) || G.menu.reloadSets[0]; G.scope = sc.key; G.reloads = rl.key; }
  const sc = G.menu.scopes.find(s => s.key === R0.scope) || G.menu.scopes[0], rl = G.menu.reloadSets.find(s => s.key === R0.reloads) || G.menu.reloadSets[0];
  const stg = curStage(), best = bestFor(localStorage, keyOf(stg, R0));
  $("#kind-name").innerHTML = esc(stg.label) + "<small>" + (ranked ? "same course for everyone · set rules · new one in " + fmtLeft(resetsIn(G.kind, new Date())) : "your own settings, any course") + (best ? " · your best " + best.total.toFixed(2) + " s" : "") + "</small>";
  document.querySelector("#menu .card").classList.toggle("ranked", ranked);
  $("#scope-name").innerHTML = `${esc(sc.name)} <small>${R0.chapters ? sc.n : (sc.nNoChapter ?? sc.n)} questions</small>`;
  $("#mode-name").innerHTML = R0.mode === "range" ? "Range <small>questions only: read the bay, spawn in the box, shoot</small>" : "Course <small>run the rooftops, shoot at each bay</small>";
  $("#order-name").innerHTML = R0.order ? "On <small>one per bay: shoot all four plates in order</small>" : "Off <small>pick-one questions only</small>";
  $("#chapters-name").innerHTML = R0.chapters ? "On <small>\"which chapter?\" questions included</small>" : "Off <small>no \"which chapter?\" guesses</small>";
  $("#reload-name").textContent = rl.name;
  $("#seed-name").textContent = "#" + stg.seed;
  try { localStorage.setItem("hitfactor.picks", JSON.stringify({ scope: G.scope, reloads: G.reloads, mode: G.mode, chapters: G.chapters, order: G.order, kind: G.kind, seed: G.seed })); } catch (e) { /* private window */ }
}
function toFree() { if (G.kind === "free") return; const s = curStage(); Object.assign(G, s.rules, { seed: s.seed, kind: "free" }); }
for (const b of document.querySelectorAll("[data-kind]")) b.onclick = () => { G.kind = KINDS[(KINDS.indexOf(G.kind) + +b.dataset.kind + KINDS.length) % KINDS.length]; drawMenu(); };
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
$("#go").onclick = () => start(true);
$("#again").onclick = () => start(false);
$("#next").onclick = () => { toFree(); G.seed = newSeed(); start(true); };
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
    G.content = await api.get(`/stage?seed=${RUN.seed}&scope=${RR.scope}&reloads=${RR.reloads}&chapters=${RR.chapters ? 1 : 0}&order=${RR.order ? 1 : 0}`);
    G.contentKey = RUN.key;
    G.course = generateCourse(RUN.seed);
    if (!R.ready) initRenderer($("#view"));
    buildScene(G.course);
  } else {
    buildScene(G.course);   // fresh steel and no holes
  }
  G.st = createStage(G.course, G.content, RUN.seed, { mode: RR.mode });
  // Your best run on this stage runs beside you; this run is recorded in case it beats it.
  G.ghostRec = createGhostRec();
  G.ghost = RR.mode === "course" ? ghostFor(localStorage, RUN.key) : null;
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
  G.pl = createPlayer({ x: b.box.x, y: b.box.y + 0.02, z: b.box.z, yaw: b.side > 0 ? -Math.PI / 2 : Math.PI / 2 });
  G.pl.pitch = -0.02;
  G.prevPos = null;
}
function rangeGo() {
  if (!G.st.briefing) return;
  spawnInBay();
  stageRangeGo(G.st);
  $("#brief").dataset.key = "";
}
function stop() { G.playing = false; audioWind(0, false); if (document.pointerLockElement) document.exitPointerLock(); }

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
  if (e.button === 0) { if (G.st.briefing) { rangeGo(); return; } G.fireEdge = true; }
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
  if (e.code === "ShiftLeft" || e.code === "ShiftRight") G.sprint = !G.sprint;   // sprint is a toggle (user 2026-12-01)
  if (e.code === "Space") { G.jumpEdge = true; if (G.st && G.st.briefing && !G.paused) { rangeGo(); G.jumpEdge = false; } }
  if (e.code === "Backspace") { start(false); return; }
  if (e.code === "Tab") { G.briefOff = !G.briefOff; $("#brief").dataset.key = ""; }
  if (G.paused) return;
  if (e.code === "KeyE" && !G.st.gun) stagePickup(G.st, G.pl);      // E picks up; with the gun in hand it leans
  if (e.code === "KeyR") stageReload(G.st);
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
    ads: (G.ads || k("KeyF")) && !!G.st.gun };
  G.jumpEdge = false;
  return inp;
}

// ------------------------------------------------------------------------------------ shooting
// Spread right now (radians): from the hip it blooms with each shot; down the sights it's dead on unless
// you're moving or in the air.
function spreadNow() {
  const pl = G.pl, hs = Math.hypot(pl.vel.x, pl.vel.z);
  const move = pl.onGround ? (hs > 3 ? CFG.SPREAD_RUN : 0) : CFG.SPREAD_AIR;
  return (CFG.SPREAD_HIP + G.bloom) * (1 - G.adsK) + move * (1 - G.adsK * 0.6);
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
  const r = stageShot(G.st, { x: o.x, y: o.y, z: o.z }, { x: d.x, y: d.y, z: d.z }, { inBox: inBox(), magnet: CFG.MAGNET });
  if (!r.fired) { if (r.result === "click") hint("Click. Empty: R to reload", 1.2); return; }
  // The kick: the aim springs up (most of it comes back), the gun snaps back in the hands, the head
  // takes it, brass flies, the muzzle lights the world for a frame.
  G.rec.pv += CFG.RECOIL_KICK * (1 - G.adsK * 0.25);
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
      shatter(p, p.nx, 0xd9221a);
      for (const pp of bay.plates) pp.pop = 0.6;
      hitmark("crit");
    } else if (r.hit === "wrong" || r.hit === "dead") {
      puff(r.point, 0x333333); bay.plates[r.plate].swv += 9; hitmark("no");
    } else if (r.hit === "hit") {
      // The right plate, not down yet: sparks, it rocks, a crit marker.
      const p = G.course.positions[r.bay].plates[r.plate];
      shatter(p, p.nx, 0xd9221a, 6);
      bay.plates[r.plate].swv += 10; hitmark("crit");
    } else if (r.hit === "step") {
      // An order question: this one was next. It rocks back and shows its number.
      const p = G.course.positions[r.bay].plates[r.plate];
      shatter(p, p.nx, 0xd9221a, 10);
      bay.plates[r.plate].swv += 12; hitmark("crit");
    } else if (r.hit === "outside") {
      bay.plates[r.plate].swv += 5; hitmark("no"); hint("Doesn't count: feet in the box", 1.4);
    } else { hole(r.point, o); puff(r.point); SFX.impact(r.point); }
  }
}
function hitmark(kind) { G.hitmark = { kind, t: G.now }; SFX.hitmark(kind); }

const platePos = (b, i) => { const p = G.course.positions[b] && G.course.positions[b].plates[i]; return p ? { x: p.x, y: p.y, z: p.z } : undefined; };

// --------------------------------------------------------------------------------------- HUD
let hintUntil = 0;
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
  if (st.done || G.briefOff) { el.innerHTML = ""; return; }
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
  $("#question").innerHTML = q && dist < 26 && !st.briefing ? `<small>${esc(q.sub)}</small>${esc(q.prompt)}` : "";

  const g = st.gun;
  const ammo = $("#ammo");
  if (g) {
    const rounds = (g.chamber ? 1 : 0) + (g.mag || 0);
    ammo.innerHTML = `<span class="ch${g.chamber ? " on" : ""}"></span>` + Array.from({ length: CFG.MAG }, (_, i) => `<span class="rd${i < (g.mag || 0) ? " on" : ""}"></span>`).join("") +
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
    if (st.running && bay && !g && Math.hypot(pl.pos.x - bay.table.x, pl.pos.z - bay.table.z) < CFG.PICKUP_RANGE) h = "E: pick up the pistol";
    else if (g && g.slideBack && !g.drill) h = "Slide locked back. R: reload";
    else if (g && g.drill && st.t < g.lockUntil && g.anim && g.anim.kind === "fumble") h = "Fumbled it. From the top.";
    else if (g && g.drill) h = "Pick the next one in order: " + dr.steps[dr.pos].toLowerCase();
    if (!BOT && !G.paused && document.pointerLockElement !== $("#view")) h = "Click to take the mouse";
    $("#hint").textContent = h;
  }
  const hs = Math.hypot(pl.vel.x, pl.vel.z);
  $("#speed").textContent = (G.sprint ? "SPRINT · " : "") + hs.toFixed(1) + " m/s · " + Math.round(G.fps || 0) + " fps" + (R.scale < 1 ? " · " + Math.round(R.scale * 100) + "% res" : "");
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
    if (e === "land") SFX.land();
    if (e === "slide") SFX.slide();
    if (e === "vault" || e === "mantle") SFX.vault();
    if (e === "wallrun") SFX.wallrun();
    if (e === "walljump") SFX.jump();
    if (e === "respawn") hint("Fell. Back on the last platform.", 1.5);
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
    if (e.kind === "bay") { SFX.bay(); drawBays(); if (!G.st.done) hint("Bay cleared. Move!", 1.6); }
    if (e.kind === "done") { SFX.done(); setTimeout(results, 900); }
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
      if (frozen) inp = { fwd: 0, right: 0, jump: false, jumpPressed: false, slide: false, yaw: G.pl.yaw };
      const vy0 = G.pl.vel.y, g0 = G.pl.onGround;
      stepPlayer(G.pl, inp, G.course.boxes, CFG.TICK);
      if (!g0 && G.pl.onGround) G.landV = -vy0;          // how hard we hit, for the camera dip
      G.lastInp = inp;
      if (G.pl.pos.y < CFG.FALL_Y + (G.pl.lastPlat ? G.pl.lastPlat.max[1] : 0)) { if (G.st.mode === "range") spawnInBay(); else respawn(G.pl, G.course.spawn); G.st.falls++; }
      stageTick(G.st, CFG.TICK);
      if (G.st.running && G.st.mode === "course") ghostRecord(G.ghostRec, G.st.t, G.pl.pos, G.pl.yaw);
    }
    G.adsK += (((G.ads || G.keys.has("KeyF")) && G.st.gun ? 1 : 0) - G.adsK) * Math.min(1, dt * 14);
    G.kick *= Math.exp(-dt * 12);
    // Recoil and gun-kick springs (a touch under-damped: they snap back with a little overshoot).
    const spring = (o, p, v, k, c) => { o[v] += (-k * o[p] - c * o[v]) * Math.min(dt, 1 / 30); o[p] += o[v] * Math.min(dt, 1 / 30); };
    spring(G.rec, "p", "pv", 260, 24); spring(G.rec, "y", "yv", 260, 24);
    spring(G.vk, "z", "zv", 420, 26); spring(G.vk, "rx", "rxv", 420, 24); spring(G.vk, "rz", "rzv", 300, 20);
    G.bloom *= Math.exp(-dt * CFG.BLOOM_DECAY);
    // Lean: Q / E (E only once the gun's in hand), smoothed, never through a wall.
    const want = (G.keys.has("KeyE") && G.st.gun ? 1 : 0) - (G.keys.has("KeyQ") ? 1 : 0);
    const right = { x: Math.cos(G.pl.yaw), z: -Math.sin(G.pl.yaw) };
    const allow = want ? leanAllowed(G.pl, right, want, G.course.boxes) : 0;
    G.leanK += (allow - G.leanK) * Math.min(1, dt * 12);
    if (Math.abs(G.leanK) > Math.abs(allow) + 0.02 && Math.sign(allow) !== -Math.sign(G.leanK)) G.leanK = allow || G.leanK * 0.5;
    drainEvents();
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
  renderFrame(drawn, G.st, { ads: G.adsK, kick: G.kick, cam: G.cam.out, now: G.now, speed: hs, rec: G.rec, vk: G.vk, lean, sprint: G.sprint, ghost: G.ghost && G.ghost.length ? ghostAt(G.ghost, Math.max(G.ghost[0], Math.min(G.st.t, G.ghost[G.ghost.length - 5]))) : null }, dt);
  // Footsteps every stride on the ground; wind with speed; the ears ride the camera.
  if (!G.paused) {
    if (footfall) SFX.step(hs);
    audioWind(G.paused ? 0 : hs, !G.pl.onGround);
  } else audioWind(0, false);
  audioListener(R.camera);
  hud();
}
requestAnimationFrame(frame);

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
  $("#res-split").innerHTML = esc(RUN.stage.label) + " · " + (st.mode === "range" ? "Range · " : "") + `${st.t.toFixed(2)} s on the clock + ${st.penalties} s penalties · ${st.log.reduce((n, e) => n + e.wrong.length, 0)} no-shoots · ${st.falls} falls` + pb;
  drawLog();
  show("#results");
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
