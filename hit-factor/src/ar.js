// ar.js — the AR layer (user 2026-12-06: "the words and questions and answers layer as an in game HUD AR that is overlaid
// to the in game world - that way the robot doesnt need target plates and we can read things easily always ... also that way
// we can free up the physical shape of the target from the actual size of answers"). Every answer is a screen-space tag
// pinned over its target: bay steel, gate breakers, the mech's armour, a hall's doors. Same size at any range, always
// upright, hidden when its target is behind you, behind its own face, out of range or behind a wall. The steel itself
// carries no text any more (render.js), so its shape is free.
//
// Per frame, after renderFrame (the camera is where this frame drew it): arBegin(), arTag(...) for each, arEnd().
// Tags are pooled DOM nodes moved with a transform; their text only changes when the key's text changes.

const AR = { el: null, tags: new Map(), seen: new Set(), frame: 0, boxes: null, course: null, v: null };
const AR_MAX = 60;   // m: past this a tag isn't shown

function arBegin(course) {
  AR.frame++;
  AR.seen.clear();
  if (!AR.el) AR.el = document.getElementById("ar");
  if (AR.course !== course) {   // a new course: fresh tags
    AR.course = course;
    for (const t of AR.tags.values()) t.d.remove();
    AR.tags.clear();
  }
  AR.boxes = course.boxes;      // (open shutters are parked 10 km down: no sight line ever crosses them, so no per-frame filter)
  if (!AR.v && typeof THREE !== "undefined") AR.v = new THREE.Vector3();
}

// key: stable id; at: the anchor {x, y, z} (the tag sits above it); n: the target's facing {x, z} (or null); html; cls.
function arTag(key, at, n, html, cls) {
  AR.seen.add(key);
  let t = AR.tags.get(key);
  if (!t) {
    const d = document.createElement("div");
    d.className = "ar-tag";
    AR.el.appendChild(d);
    t = { d, html: null, cls: null, occ: false, at: -99, shown: true };
    AR.tags.set(key, t);
  }
  const cam = R.camera, cp = cam.position;
  const dist = Math.hypot(at.x - cp.x, at.y - cp.y, at.z - cp.z);
  let show = dist < AR_MAX && !(n && (cp.x - at.x) * n.x + (cp.z - at.z) * n.z < 0);
  let sx = 0, sy = 0;
  if (show) {
    const v = AR.v.set(at.x, at.y, at.z).project(cam);
    if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) show = false;
    sx = (v.x + 1) / 2 * innerWidth; sy = (1 - v.y) / 2 * innerHeight;
  }
  // Behind a wall? Checked every few frames (staggered by key so they don't all land on one frame).
  if (show && AR.frame - t.at >= 6) {
    t.at = AR.frame;
    const p = n ? { x: at.x + n.x * 0.25, y: at.y, z: at.z + n.z * 0.25 } : at;
    t.occ = segBlocked({ x: cp.x, y: cp.y, z: cp.z }, p, AR.boxes);
  }
  if (t.occ) show = false;
  if (show !== t.shown) { t.d.style.display = show ? "" : "none"; t.shown = show; }
  if (!show) return;
  let resize = false;
  if (html !== t.html) { t.d.innerHTML = html; t.html = html; resize = true; }
  if (cls !== t.cls) { t.d.className = "ar-tag " + cls; t.cls = cls; resize = true; t.below = false; }
  if (resize || !t.w) { t.w = t.d.offsetWidth; t.h = t.d.offsetHeight; }   // measured only when its text changes
  t.k = Math.max(0.9, Math.min(1.12, 1.2 - dist / 70));                    // a touch smaller far off, never unreadable
  t.sx = sx; t.sy = sy; t.dist = dist;
}

// Lay out what's shown: tags that would overlap stack upward (nearest target lowest), each keeping a leader line down
// to its own target, so far plates close together on screen stay readable.
function arEnd() {
  for (const [key, t] of AR.tags) if (!AR.seen.has(key) && t.shown) { t.d.style.display = "none"; t.shown = false; }
  const live = [...AR.tags.values()].filter(t => t.shown).sort((a, b) => a.dist - b.dist), placed = [];
  // Never up under the question at the top of the screen (2026-12-07): a tag that would stack into it goes below its target.
  const qe = document.getElementById("question"), qr = qe && !qe.classList.contains("hidden") && qe.offsetHeight ? qe.getBoundingClientRect() : null;
  const roof = qr ? qr.bottom + 6 : 6;
  const clash = (x0, x1, top, bottom) => placed.find(p => x0 < p.x1 + 4 && x1 > p.x0 - 4 && bottom > p.top - 3 && top < p.bottom + 3);
  for (const t of live) {
    const w = t.w * t.k, h = t.h * t.k, x0 = t.sx - w / 2, x1 = t.sx + w / 2;
    let bottom = t.sy - 9, below = false;                       // just above its leader
    for (let tries = 0; tries < 12; tries++) { const hit = clash(x0, x1, bottom - h, bottom); if (!hit) break; bottom = hit.top - 3; }
    if (bottom - h < roof) {                                     // no room above: hang it under its target, stacking down
      let top = t.sy + 9;
      for (let tries = 0; tries < 12; tries++) { const hit = clash(x0, x1, top, top + h); if (!hit) break; top = hit.bottom + 3; }
      bottom = top + h; below = true;
    }
    placed.push({ x0, x1, top: bottom - h, bottom });
    if (below !== t.below) { t.d.classList.toggle("below", below); t.below = below; }
    const lead = below ? bottom - h - t.sy : t.sy - bottom;      // the leader runs from the tag to the target
    t.d.style.setProperty("--lead", (lead / t.k).toFixed(1) + "px");
    t.d.style.transform = below
      ? `translate(${t.sx.toFixed(1)}px, ${(bottom - h).toFixed(1)}px) translate(-50%, 0) scale(${t.k.toFixed(3)})`
      : `translate(${t.sx.toFixed(1)}px, ${bottom.toFixed(1)}px) translate(-50%, -100%) scale(${t.k.toFixed(3)})`;
  }
}

const arEsc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// Everything with an answer on it, this frame.
function arUpdate(st, pl) {
  const course = st.course;
  arBegin(course);
  if (st.done || st.briefing) { arEnd(); return; }
  // Bay steel: the bay you're heading for.
  const b = st.bay, bay = course.positions[b], q = bayQuestion(st, b);
  if (bay && q && Math.hypot(pl.pos.x - bay.box.x, pl.pos.z - bay.box.z) < 55) {
    bay.plates.forEach((p, i) => {
      const o = q.options[i], dead = st.dead[b][i], n = { x: p.nx, z: p.nz || 0 };
      let cls = "live", html = arEsc(o.text);
      if (dead && q.kind === "order") { cls = "done"; html = `<b>${o.order + 1}</b> ` + html; }
      else if (dead) cls = "dead";
      else if (o.ok && st.hits) html += ` <small>${st.hits}/${hitsNeeded(st, b)}</small>`;
      arTag("p" + b + ":" + i, { x: p.x, y: p.y + p.h / 2 + 0.06, z: p.z }, n, html, cls);
    });
  }
  // Gate breakers.
  (course.gates || []).forEach((G, g) => {
    const gs = st.gates[g];
    if (!gs || gs.open || Math.hypot(pl.pos.x - G.sign.x, pl.pos.z - G.sign.z) > 45) return;
    const gq = gateQuestion(st, g), lock = gateLocked(st, g);
    if (!gq) return;
    G.panels.forEach((p, i) => {
      const cls = lock ? "lock" : gs.dead[i] ? "dead" : "live";
      arTag("g" + g + ":" + i, { x: p.x, y: p.y + p.h / 2 + 0.05, z: p.z }, { x: p.nx, z: p.nz }, lock ? "LOCKED " + Math.ceil(gs.lockUntil - st.t) : arEsc(gq.options[i].text), cls);
    });
  });
  // The mech's armour.
  (st.mechs || []).forEach((ms, i) => {
    if (ms.phase !== "fight" || !ms.q) return;
    const locked = st.t < ms.lockUntil;
    mechPlates(st, i).forEach((p, part) => {
      if (!p.live) return;
      const cls = ms.dead[part] ? "dead" : locked ? "lock" : "live";
      const hit = ms.hits && ms.hits[part] ? ` <small>${ms.hits[part]}/${mechHitsNeeded(st)}</small>` : "";
      arTag("m" + i + ":" + part, { x: p.x, y: p.y + p.h / 2 + 0.05, z: p.z }, null, arEsc(ms.q.options[part].text) + hit, cls);
    });
  });
  // The gantry rifle, till it's taken.
  (st.mechs || []).forEach((ms, i) => {
    mechRacks(ms.m).forEach((k, j) => {
      const name = (k.kind || "rifle").toUpperCase();
      if (!(ms.taken || [])[j] && ms.phase !== "dead") arTag("r" + i + "_" + j, { x: k.x, y: k.y + 0.55, z: k.z }, null, typeof G !== "undefined" && G.tutorial ? name + " <small>1 MAG</small>" : name, "live");
    });
  });
  // foes.js: a grid's claim plates and a shield drone's halves (TRUE / FALSE), the claim over them.
  (st.foes || []).forEach((F, i) => {
    if (!F.q || (F.kind === "grid" ? !F.on : !F.alive || !F.shield)) return;
    const at = F.kind === "grid" ? F.f.sign : foeAt(F);
    if (Math.hypot(pl.pos.x - at.x, pl.pos.z - at.z) > 40) return;
    const lock = F.kind === "grid" && st.t < F.lockUntil;
    arTag("f" + i, { x: at.x, y: at.y + (F.kind === "grid" ? 0.2 : 0.9), z: at.z }, null, lock ? "LOCKED " + Math.ceil(F.lockUntil - st.t) : "<i class=\"claim\">" + arEsc(F.q.prompt) + "</i>" + arEsc(F.q.claim) + " <small>true or false?</small>", lock ? "lock claimtag" : "live claimtag");   // the verse + the claim (user 2026-12-09: "the claim doesn't exist")
  });
  // A hall's doors.
  (course.choices || []).forEach((ch, ci) => {
    const cs = st.choices && st.choices[ci];
    if (!cs || cs.done) return;
    const cq = choiceQuestion(st, ci);
    if (!cq) return;
    ch.doors.forEach((d, i) => {
      const l = d.label;
      arTag("d" + ci + ":" + i, { x: l.x, y: l.y - l.h / 2 + 0.1, z: l.z }, { x: l.nx, z: l.nz }, arEsc(cq.options[i].text) + (d.high ? " <small>UP</small>" : ""), cs.slammed[i] ? "dead" : "live");
    });
  });
  arEnd();
}
