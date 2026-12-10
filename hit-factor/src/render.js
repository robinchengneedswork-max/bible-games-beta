// render.js — three.js. A white low-poly world with grey edges, red steel, a black pistol. Reads the
// course, the stage and the player; owns no rules.

const R = { ready: false };
const COL = { bg: 0xe9e9e9, white: 0xf6f6f6, grey: 0xd9d9d9, edge: 0xb4b4b4, dark: 0x1b1b1b, red: 0xd9221a, deadPlate: 0x3a3a3a };

function initRenderer(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  // Pixel ratio 1, not the screen's 2: at 1920x945 that's a 3840x1890 render, which ran at 21 fps
  // (2026-12-01). autoRes in main.js lowers R.scale further if the frame rate drops.
  R.scale = 1;
  r.setPixelRatio(Math.min(devicePixelRatio, 1));
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFShadowMap;
  r.autoClear = false;
  R.renderer = r;
  R.camera = new THREE.PerspectiveCamera(CFG.FOV, 1, 0.05, 500);
  R.camera.rotation.order = "YXZ";
  R.vmCamera = new THREE.PerspectiveCamera(58, 1, 0.01, 10);
  R.vmScene = new THREE.Scene();
  R.vmScene.add(new THREE.HemisphereLight(0xffffff, 0x888888, 0.9));
  const key = new THREE.DirectionalLight(0xffffff, 0.7);
  key.position.set(1, 2, 1.5);
  R.vmScene.add(key);
  const rim = new THREE.DirectionalLight(0xffffff, 0.75);   // from behind the gun: its edges catch light against the white world
  rim.position.set(-1.6, 1.2, -2.4);
  R.vmScene.add(rim);
  const fill = new THREE.DirectionalLight(0xfff2ee, 0.25); fill.position.set(1.5, -0.6, -1); R.vmScene.add(fill);
  R.vms = { pistol: mergeGun(makePistol(true)), rifle: mergeGun(makeLongGun("rifle", true)), shotgun: mergeGun(makeLongGun("shotgun", true)),
    revolver: mergeGun(makeLongGun("revolver", true)), marksman: mergeGun(makeLongGun("marksman", true)), smg: mergeGun(makeLongGun("smg", true)) };
  for (const v of Object.values(R.vms)) { v.root.scale.setScalar(0.85); v.root.visible = false; R.vmScene.add(v.root); }
  R.vm = R.vms.pistol;
  R.knife = makeKnife(); R.vmScene.add(R.knife.root);
  R.flash = new THREE.Group();
  const fm = new THREE.MeshBasicMaterial({ color: 0xfff1b0, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide });
  const f1 = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.09), fm);
  const f2 = new THREE.Mesh(new THREE.PlaneGeometry(0.035, 0.12), fm); f2.rotation.y = Math.PI / 2; f2.position.z = -0.04;
  const f3 = f2.clone(); f3.rotation.set(Math.PI / 2, Math.PI / 2, 0);
  R.flash.add(f1, f2, f3);
  R.flash.visible = false;
  R.vm.gun.add(R.flash);
  R.flash.position.copy(R.vm.muzzle);
  resize();
  addEventListener("resize", resize);
  R.ready = true;
}

function setRenderScale(k) {
  R.scale = Math.max(0.5, Math.min(1, Math.round(k * 10) / 10));
  R.renderer.setPixelRatio(Math.min(devicePixelRatio, 1) * R.scale);
  resize();
}
function resize() {
  if (!R.renderer) return;
  const w = innerWidth, h = innerHeight;
  R.renderer.setSize(w, h, false);
  R.camera.aspect = R.vmCamera.aspect = w / h;
  R.camera.updateProjectionMatrix();
  R.vmCamera.updateProjectionMatrix();
}

// ------------------------------------------------------------------------------- the pistol
// -z is the muzzle, +y up. Black slide over a dark frame, an angled grip, a magazine that moves.
// Gun materials (user 2026-12-06: "polish up the guns"): they were flat matte Lambert, so a black gun read as a black shape. Now
// by what the part is: metal (the slide, barrel, sights, dark steel) takes a sharp sheen, polymer (frame, grip, mag) a satin
// one, gloves and sleeves stay matte, the red accents glow a little. One material per colour, shared across all three guns.
const GUN_MATS = {};
const GUN_METAL = new Set([0x141414, 0x0a0a0a, 0x050505, 0x5a5a5a, 0x7a7a7a, 0x3a3a3a, 0x0c0c0c, 0x2e2e2e]);
const GUN_CLOTH = new Set([0x3b3d40, 0x24262a, 0x4a4d52]);
const GUN_FINISH = { cloth: { shininess: 4, specular: 0x0e0e0e }, metal: { shininess: 90, specular: 0x6a6a6a }, red: { shininess: 30, specular: 0x552222, emissive: 0x2a0503 }, poly: { shininess: 18, specular: 0x2a2a2a } };
const gunCls = c => GUN_CLOTH.has(c) ? "cloth" : GUN_METAL.has(c) ? "metal" : (c === 0xd9221a || c === 0xff5a3a) ? "red" : "poly";
function gunMat(c) {
  if (GUN_MATS[c]) return GUN_MATS[c];
  const cls = gunCls(c), m = new THREE.MeshPhongMaterial({ color: c, flatShading: true, ...GUN_FINISH[cls] });
  m.userData.cls = cls;
  return (GUN_MATS[c] = m);
}
// The merged meshes: one material per finish, the part's own colour carried per vertex.
const GUN_CLS_MATS = {};
const gunClsMat = cls => GUN_CLS_MATS[cls] || (GUN_CLS_MATS[cls] = new THREE.MeshPhongMaterial({ color: 0xffffff, vertexColors: true, flatShading: true, ...GUN_FINISH[cls] }));
// Merge a gun's boxes (user 2026-12-07: "gun polish was to merge the meshes"): a gun is dozens of little boxes, each its own draw
// call. Within each group, the plain child meshes (no children of their own, not hidden, not something the animation holds by
// name) that share a material are folded into ONE mesh in that group - so the slide, trigger, mag, hands still move as groups.
function mergeGun(out) {
  const keep = new Set(Object.values(out).filter(v => v && v.isObject3D));
  const groups = [];
  out.root.traverse(o => { if (o.children && o.children.length) groups.push(o); });
  let before = 0, after = 0;
  for (const g of groups) {
    const buckets = new Map();
    for (const c of g.children) {
      if (!c.isMesh || c.children.length || keep.has(c) || c.visible === false) continue;
      const key = (c.material.userData && c.material.userData.cls) || c.material.uuid;   // by finish (metal / polymer / cloth / red)
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(c);
    }
    for (const [key, list] of buckets) {
      before += list.length;
      if (list.length < 2) { after += list.length; continue; }
      const pos = [], nor = [], col = [];
      for (const c of list) {
        c.updateMatrix();
        const geo = (c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone()).applyMatrix4(c.matrix), k = c.material.color;
        pos.push(...geo.attributes.position.array); nor.push(...geo.attributes.normal.array);
        for (let i = 0; i < geo.attributes.position.count; i++) col.push(k.r, k.g, k.b);
        geo.dispose(); g.remove(c); c.geometry.dispose();
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
      geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      const m = new THREE.Mesh(geo, GUN_FINISH[key] ? gunClsMat(key) : list[0].material); m.castShadow = list[0].castShadow;
      g.add(m); after++;
    }
  }
  out.merged = { before, after };
  return out;
}
function makePistol(withHands) {
  const mats = {};
  const mat = c => mats[c] || (mats[c] = gunMat(c));
  const m = (w, h, d, c, x = 0, y = 0, z = 0, parent) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c)); o.position.set(x, y, z); if (parent) parent.add(o); return o; };
  const BLK = 0x141414, FRM = 0x1e1e1e, LIT = 0x2e2e2e, RED = 0xd9221a;
  const root = new THREE.Group(), gun = new THREE.Group();
  root.add(gun);
  // Slide: body, chamfered top, serrations front and rear, the ejection port with the barrel hood in it.
  const slide = m(0.028, 0.03, 0.195, BLK, 0, 0.03, -0.03);
  m(0.021, 0.006, 0.195, BLK, 0, 0.018, 0, slide);
  for (let i = 0; i < 6; i++) m(0.0295, 0.02, 0.0028, LIT, 0, -0.002, 0.058 + i * 0.0065, slide);
  for (let i = 0; i < 4; i++) m(0.0295, 0.018, 0.0028, LIT, 0, -0.002, -0.07 + i * 0.0065, slide);
  m(0.013, 0.0035, 0.032, 0x050505, 0.004, 0.0205, -0.008, slide);
  m(0.011, 0.002, 0.028, 0x7a7a7a, 0.004, 0.0195, -0.008, slide);
  // Sights: a post with a red dot up front, a notched rear with a white bar under the notch.
  m(0.006, 0.009, 0.008, 0x0a0a0a, 0, 0.025, -0.088, slide);
  m(0.0042, 0.0042, 0.002, 0xff5a3a, 0, 0.0265, -0.0835, slide);   // on the face toward your eye
  m(0.008, 0.009, 0.01, 0x0a0a0a, -0.0075, 0.025, 0.085, slide);
  m(0.008, 0.009, 0.01, 0x0a0a0a, 0.0075, 0.025, 0.085, slide);
  m(0.012, 0.004, 0.009, 0xeeeeee, 0, 0.022, 0.0855, slide);
  const barrel = m(0.014, 0.014, 0.05, 0x5a5a5a, 0, 0.034, -0.11);
  m(0.008, 0.008, 0.002, 0x050505, 0, 0, -0.0255, barrel);
  // Frame: dust cover + rail, the trigger guard, the trigger, slide stop (red), mag release, beavertail.
  const frame = m(0.026, 0.024, 0.17, FRM, 0, 0.004, -0.02);
  for (let i = 0; i < 3; i++) m(0.027, 0.003, 0.006, 0x0c0c0c, 0, -0.012, -0.095 + i * 0.012, frame);
  const guardF = m(0.007, 0.032, 0.007, FRM, 0, -0.024, -0.061);
  const guardB = m(0.007, 0.007, 0.06, FRM, 0, -0.04, -0.034);
  const trigger = new THREE.Group(); trigger.position.set(0, -0.008, -0.026);
  m(0.005, 0.022, 0.006, 0x3a3a3a, 0, -0.011, 0, trigger);
  const stop = m(0.0032, 0.005, 0.012, RED, -0.0145, 0.012, -0.03);
  const rel = m(0.003, 0.006, 0.01, 0x3a3a3a, 0.0142, 0.002, 0.03);
  const tail = m(0.024, 0.008, 0.018, FRM, 0, 0.004, 0.072);
  const grip = new THREE.Group(); grip.position.set(0, -0.01, 0.045); grip.rotation.x = -0.28;
  m(0.03, 0.11, 0.045, 0x1f1f1f, 0, -0.055, 0, grip);
  for (let i = 0; i < 5; i++) m(0.031, 0.006, 0.04, 0x2a2a2a, 0, -0.03 - i * 0.016, -0.002, grip);
  // Magazine (red base pad).
  const mag = new THREE.Group();
  m(0.024, 0.1, 0.034, 0x2c2c2c, 0, -0.05, 0, mag);
  m(0.03, 0.012, 0.042, RED, 0, -0.112, 0, mag);
  grip.add(mag);
  gun.add(slide, barrel, frame, grip, trigger, guardF, guardB, stop, rel, tail);
  const out = { root, gun, slide, mag, grip, trigger, sightY: 0.0588, slideZ0: -0.03, muzzle: new THREE.Vector3(0, 0.034, -0.14) };
  if (withHands) {
    const GLV = 0x3b3d40, SLV = 0x24262a, KNK = 0x4a4d52;
    // Shooting hand: palm wrapped round the grip, three fingers, the index along the frame (onto the
    // trigger when the shot breaks), the thumb forward; the sleeve running back off screen.
    const Rh = new THREE.Group(); grip.add(Rh);
    m(0.012, 0.09, 0.06, GLV, 0.021, -0.058, 0.004, Rh);
    m(0.05, 0.085, 0.022, GLV, 0.004, -0.06, 0.03, Rh);
    for (let i = 0; i < 3; i++) m(0.044, 0.016, 0.014, KNK, -0.002, -0.05 - i * 0.02, -0.03, Rh);
    const index = m(0.012, 0.012, 0.045, GLV, 0.02, -0.008, -0.055); gun.add(index);
    m(0.012, 0.012, 0.05, GLV, 0.017, 0.0, -0.035, gun);
    m(0.06, 0.065, 0.2, SLV, 0.02, -0.17, 0.1, Rh).rotation.x = 1.15;   // forearms drop steeply away, off the bottom of the screen
    m(0.062, 0.03, 0.012, RED, 0.02, -0.1, 0.035, Rh).rotation.x = 1.15;
    // Support hand: cupped under and round the left of the grip, thumb forward along the frame.
    const S = new THREE.Group(); grip.add(S);
    m(0.012, 0.085, 0.07, GLV, -0.024, -0.06, 0.0, S);
    for (let i = 0; i < 4; i++) m(0.05, 0.014, 0.013, KNK, -0.004, -0.04 - i * 0.017, -0.033, S);
    const sThumb = m(0.012, 0.012, 0.055, GLV, -0.02, 0.004, -0.055); gun.add(sThumb);
    m(0.06, 0.065, 0.2, SLV, -0.06, -0.17, 0.09, S).rotation.set(1.15, -0.45, 0);
    // The free left hand, for the drill (racks, mags).
    const left = new THREE.Group();
    m(0.07, 0.03, 0.09, GLV, 0, 0, 0, left);
    for (let i = 0; i < 4; i++) m(0.014, 0.012, 0.04, KNK, -0.025 + i * 0.017, -0.008, -0.06, left);
    m(0.06, 0.065, 0.2, SLV, -0.02, -0.09, 0.09, left).rotation.x = 1.15;
    root.add(left);
    Object.assign(out, { left, index, support: S, sThumb });
  }
  return out;
}

// Smoke: a grey puff from the muzzle on each shot that rises, spreads and fades (a lingering haze
// after a fast string). Lives in the viewmodel scene, in its world space, so it drifts off the gun.
const SMOKE = [];
function puffSmoke(n = 1) {
  if (!R.vmScene) return;
  for (let k = 0; k < n; k++) {
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.05), new THREE.MeshBasicMaterial({ color: 0x8c8c8c, transparent: true, opacity: 0.35, depthWrite: false }));
    const p = new THREE.Vector3(0, 0.034, -0.15 - Math.random() * 0.03);
    R.vm.gun.localToWorld(p);
    sm.position.copy(p);
    R.vmScene.add(sm);
    SMOKE.push({ m: sm, v: new THREE.Vector3((Math.random() - 0.5) * 0.08, 0.06 + Math.random() * 0.05, -0.05 - Math.random() * 0.1), life: 0.7, max: 0.7, spin: Math.random() * 3 });
  }
  while (SMOKE.length > 24) { const o = SMOKE.shift(); R.vmScene.remove(o.m); o.m.geometry.dispose(); o.m.material.dispose(); }
}
function tickSmoke(dt) {
  for (let i = SMOKE.length - 1; i >= 0; i--) {
    const o = SMOKE[i], k = 1 - o.life / o.max;
    o.life -= dt;
    o.m.position.addScaledVector(o.v, dt);
    o.m.scale.setScalar(1 + k * 3);
    o.m.material.opacity = 0.35 * (1 - k) * Math.min(1, k * 8 + 0.3);
    o.spin += dt * 0.8;
    o.m.quaternion.copy(R.vmCamera.quaternion);
    o.m.rotateZ(o.spin);
    if (o.life <= 0) { R.vmScene.remove(o.m); o.m.geometry.dispose(); o.m.material.dispose(); SMOKE.splice(i, 1); }
  }
}

// The shot's light on the world, for a frame or two.
function muzzleFlash() { if (R.muzzle) R.muzzle.intensity = 2.4; }
// Brass: out of the ejection port, up and right, tumbling, gone in half a second (with a tink).
const BRASS = [];
function ejectBrass() {
  if (!R.vmScene) return;
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.019, 6), new THREE.MeshLambertMaterial({ color: 0xc8a046 }));
  const p = new THREE.Vector3(0.012, 0.045, -0.04);
  R.vm.gun.localToWorld(p);
  m.position.copy(p);
  R.vmScene.add(m);
  BRASS.push({ m, v: new THREE.Vector3(0.7 + Math.random() * 0.4, 0.9 + Math.random() * 0.4, 0.15), w: new THREE.Vector3(Math.random() * 30, Math.random() * 30, 20), life: 0.55 });
  SFX.brass();
}
function tickBrass(dt) {
  for (let i = BRASS.length - 1; i >= 0; i--) {
    const b = BRASS[i];
    b.life -= dt; b.v.y -= 5 * dt;
    b.m.position.addScaledVector(b.v, dt);
    b.m.rotation.x += b.w.x * dt; b.m.rotation.y += b.w.y * dt; b.m.rotation.z += b.w.z * dt;
    if (b.life <= 0) { R.vmScene.remove(b.m); b.m.geometry.dispose(); BRASS.splice(i, 1); }
  }
}

// Every static, untextured mesh hung straight off the scene (roof props, masts, the course) is merged:
// one mesh per material (x casts-a-shadow) and one line set per edge material. Hundreds of draw calls
// become a few dozen. Groups (plates, signs, the table pistol) and textured meshes are left alone.
function mergeStatic(s) {
  const meshes = new Map(), lines = new Map(), drop = [];
  const take = (map, key, mat, cast, geo, m) => {
    if (!map.has(key)) map.set(key, { mat, cast, pos: [], nor: [] });
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(m), e = map.get(key);
    e.pos.push(...g.attributes.position.array);
    if (g.attributes.normal) e.nor.push(...g.attributes.normal.array);
  };
  for (const o of s.children) {
    if (!o.isMesh || Array.isArray(o.material) || o.material.map || o.material.transparent || o === R.muzzle) continue;
    if (o.children.some(c => !c.isLineSegments)) continue;
    o.updateMatrixWorld(true);
    take(meshes, o.material.uuid + o.castShadow, o.material, o.castShadow, o.geometry, o.matrixWorld);
    for (const c of o.children) take(lines, c.material.uuid, c.material, false, c.geometry, c.matrixWorld);
    drop.push(o);
  }
  for (const o of drop) s.remove(o);
  for (const e of meshes.values()) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(e.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(e.nor, 3));
    const m = new THREE.Mesh(g, e.mat); m.castShadow = e.cast; m.receiveShadow = true; s.add(m);
  }
  for (const e of lines.values()) {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(e.pos, 3));
    s.add(new THREE.LineSegments(g, e.mat));
  }
}

// --------------------------------------------------------------------------------- the ghost
// Your best run, a see-through red figure with joints (user 2026-12-03: "a couple of basic poses for the
// ghost? sprint, slide, crouch, wall run"): hips, torso + head, two-part arms and legs, posed from the
// sample's GHOST_POSE and animated by its speed. It faces -z, like the camera.
function makeGhost() {
  const m = new THREE.MeshBasicMaterial({ color: COL.red, transparent: true, opacity: 0.34, depthWrite: false });
  const seg = (parent, w, h, d, x, y, z = 0) => {       // a pivot at (x,y,z) with a box hanging below it (h < 0) or standing on it
    const piv = new THREE.Group(); piv.position.set(x, y, z); parent.add(piv);
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, Math.abs(h), d), m); b.position.y = h / 2; piv.add(b);
    return piv;
  };
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  body.position.y = 0.94;
  const torso = seg(body, 0.44, 0.66, 0.26, 0, 0);
  const head = seg(torso, 0.25, 0.27, 0.27, 0, 0.74);    // head
  if (xmasOn()) santaHat(head, m);
  const limb = (parent, x, y, w1, l1, w2, l2) => { const a = seg(parent, w1, -l1, w1, x, y); return [a, seg(a, w2, -l2, w2, 0, -l1)]; };
  const armL = limb(torso, -0.3, 0.62, 0.13, 0.32, 0.11, 0.32), armR = limb(torso, 0.3, 0.62, 0.13, 0.32, 0.11, 0.32);
  const legL = limb(body, -0.12, 0, 0.17, 0.46, 0.15, 0.46), legR = limb(body, 0.12, 0, 0.17, 0.46, 0.15, 0.46);
  root.visible = false;
  return { root, body, torso, armL, armR, legL, legR, ph: 0, cur: null };
}
// Target joint angles for a pose. x rotation: + swings a hanging limb forward (-z); a knee bends with -,
// an elbow with +; torso lean forward is -. roll (body z): + tips the top to the left.
function ghostTarget(gh, g) {
  const P = GHOST_POSE, amp = Math.min(1, g.speed / 9), ph = gh.ph, sn = Math.sin(ph), cs = Math.cos(ph);
  // Bounding at speed (user 2026-12-06: "more like bounding sprints ... it looks kinda funny how fast all the legs are pumping"):
  // past a jog the stride lengthens (poseGhost), the knee drive and arm swing grow, the body floats at mid-stride, leans in.
  const b = Math.max(0, Math.min(1, (g.speed - 6.5) / 6));
  const run = () => ({
    hip: 0.94 - 0.05 * amp * Math.abs(cs) + 0.1 * b * Math.abs(sn), lean: -0.32 * amp - 0.18 * b, roll: 0,
    lt: sn * (0.95 + 0.45 * b) * amp + 0.15 * b, lk: -0.12 - amp * (0.25 + (1.0 + 0.5 * b) * Math.max(0, cs)), rt: -sn * (0.95 + 0.45 * b) * amp + 0.15 * b, rk: -0.12 - amp * (0.25 + (1.0 + 0.5 * b) * Math.max(0, -cs)),
    ls: -sn * (0.85 + 0.35 * b) * amp, le: 0.25 + 0.95 * amp, lo: 0.08, rs: sn * (0.85 + 0.35 * b) * amp, re: 0.25 + 0.95 * amp, ro: 0.08,
  });
  switch (g.pose) {
    case P.slide: return { hip: 0.42, lean: 0.62, roll: 0, lt: 1.35, lk: -0.08, rt: 0.55, rk: -1.7, ls: -0.5, le: 0.3, lo: 0.6, rs: 0.9, re: 0.5, ro: 0.15 };
    case P.crouch: return { hip: 0.56 - 0.03 * amp * Math.abs(cs), lean: -0.35, roll: 0, lt: 1.25 + sn * 0.3 * amp, lk: -1.95, rt: 1.25 - sn * 0.3 * amp, rk: -1.95, ls: 1.2, le: 0.5, lo: 0.1, rs: 1.3, re: 0.3, ro: 0.05 };
    case P.naruto: return { hip: 0.9, lean: -1.05, roll: 0,   // bunny-hopping: torso pitched right forward, arms swept straight back, legs pedalling slow
      lt: 0.55 + sn * 0.5, lk: -1.2 - Math.max(0, cs) * 0.6, rt: 0.55 - sn * 0.5, rk: -1.2 - Math.max(0, -cs) * 0.6,
      ls: -1.25, le: 0.05, lo: 0.35, rs: -1.25, re: 0.05, ro: 0.35 };
    case P.air: return { hip: 0.94, lean: -0.15, roll: 0, lt: 0.95, lk: -1.4, rt: 0.15, rk: -0.7, ls: 0.4, le: 0.5, lo: 0.7, rs: 0.6, re: 0.4, ro: 0.6 };
    case P.wallL: case P.wallR: {
      const r = run(), L = g.pose === P.wallL;
      return { ...r, roll: L ? -0.42 : 0.42, lo: L ? 0.08 : 1.1, ro: L ? 1.1 : 0.08 };   // feet to the wall, the outer arm out for balance
    }
    case P.ladder: return { hip: 0.94, lean: 0.05, roll: 0, lt: 0.65 + sn * 0.5, lk: -1.1 - sn * 0.4, rt: 0.65 - sn * 0.5, rk: -1.1 + sn * 0.4,
      ls: 2.6 - sn * 0.35, le: 0.5, lo: 0.05, rs: 2.6 + sn * 0.35, re: 0.5, ro: 0.05 };
    case P.mantle: return { hip: 0.75, lean: -0.55, roll: 0, lt: 1.3, lk: -1.7, rt: 0.6, rk: -1.0, ls: 1.1, le: 0.15, lo: 0.2, rs: 1.1, re: 0.15, ro: 0.2 };
    default: {
      if (g.speed < 1.2) return { ...run(), ls: 1.45, le: 0.15, lo: -0.25, rs: 1.5, re: 0.05, ro: -0.12 };   // standing: on target
      return run();
    }
  }
}
function poseGhost(gh, g, dt) {
  // The cycle runs with distance (a stride ~1.2 m) - or with height on a ladder.
  const stride = g.pose === GHOST_POSE.naruto ? 4.5 : 1.2 + Math.max(0, g.speed - 5) * 0.32;   // bounding: longer strides at speed, not faster legs
  gh.ph += (g.pose === GHOST_POSE.ladder ? Math.abs(g.vy) * Math.PI / 0.6 : g.speed * Math.PI / stride) * dt;
  const t = ghostTarget(gh, g), k = Math.min(1, dt * 16);
  if (!gh.cur) gh.cur = { ...t };
  for (const key in t) gh.cur[key] += (t[key] - gh.cur[key]) * k;
  const c = gh.cur;
  gh.body.position.y = c.hip; gh.body.rotation.z = c.roll; gh.torso.rotation.x = c.lean;
  gh.legL[0].rotation.x = c.lt; gh.legL[1].rotation.x = c.lk; gh.legR[0].rotation.x = c.rt; gh.legR[1].rotation.x = c.rk;
  gh.armL[0].rotation.set(c.ls, 0, -c.lo); gh.armL[1].rotation.x = c.le; gh.armR[0].rotation.set(c.rs, 0, c.ro); gh.armR[1].rotation.x = c.re;
}

// --------------------------------------------------------------------------------- the world
function buildScene(course) {
  const s = new THREE.Scene();
  s.background = new THREE.Color(COL.bg);
  s.fog = new THREE.Fog(COL.bg, 40, 260);
  R.under = null;
  if (typeof document !== "undefined") document.body.classList.toggle("under", course.under != null && course.under < 0.75);
  s.add(new THREE.HemisphereLight(0xffffff, 0xbdbdbd, 0.85));
  const sun = new THREE.DirectionalLight(0xffffff, 0.55);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 140 });
  s.add(sun, sun.target);
  R.sun = sun;

  const edgeMat = new THREE.LineBasicMaterial({ color: COL.edge });
  const colours = { plat: COL.white, range: 0xeeeeee, wall: 0xffffff, bar: 0xffffff, block: 0xffffff, berm: COL.grey, table: COL.dark, runwall: 0xdcdcdc, post: 0x4a4a4a, container: 0x9a9a9a, beam: 0x3a3a3a, pit: 0xe4e4e4, ladder: 0x2e2e2e, rig: 0x4a4a4a, gatewall: 0x8c8c8c, cable: 0x2a2a2a, barricade: 0xcdcdcd, divider: 0xdcdcdc,
    railplate: 0x4a4a4a, hallwall: 0xd4d4d4, ceiling: 0xbcbcbc, pipe: 0x5e5e5e, crate: 0xb4b4b4, duct: 0x9c9c9c, shelf: 0x464646, lowwall: 0xdcdcdc, catwalk: 0x5a5a5a, stairs: 0x6a6a6a, parapet: 0xcfcfcf, lava: 0x2a1208 };   // indoors + the mech arena (2026-12-05)
  if (course.under != null) underMood(s, course, colours, edgeMat);   // Colossians: the underlevels (dark, grimy, lit by lamps)
  buildCity(s, course, edgeMat);
  // The course's boxes, merged: one mesh per colour (x casts-a-shadow), all their edges in one line set.
  const groups = new Map(), edges = [];
  // Cranes over the yards (course.rigs): just the cables (user 2026-12-04: the gantry "looks like a platform, but
  // you can run into it ... remove the platform looking part and make it just as like a chain"), running up out
  // of sight, and the spreader frames. Nothing collides; drawn with the course boxes.
  const extra = [];
  // Each rig is built in its leg's own frame (it runs along local z) and turned into place with r.xf.
  for (const r of course.rigs || []) {
    const top = r.top, foot = (course.street != null ? course.street : top - 40), n0 = extra.length;
    void foot;
    for (const c of r.cables) extra.push({ min: [c.x - 0.035, c.y0, c.z - 0.035], max: [c.x + 0.035, c.y1 === top ? top + 70 : c.y1, c.z + 0.035], kind: "cable" });
    for (const sp of r.spreaders) extra.push({ min: sp.min, max: sp.max, kind: "rig" });
    if (r.xf) for (let i = n0; i < extra.length; i++) { const a = xfAABB(extra[i].min, extra[i].max, r.xf); extra[i] = { ...extra[i], min: a.min, max: a.max }; }
  }
  // Ladders (the way up out of a pit): two rails off the face, rungs every 0.3 m, hoops over the top.
  // Built facing +z about the ladder's foot, then turned to face L.d.
  for (const L of course.ladders || []) {
    const d = L.d || { x: 0, z: 1 }, X = { q: d.z > 0.5 ? 0 : d.x > 0.5 ? 1 : d.z < -0.5 ? 2 : 3, ox: L.x, oz: L.z }, n0 = extra.length;
    const z0 = -0.14, z1 = -0.02, hw = L.w / 2;
    for (const x of [-hw, hw]) {
      extra.push({ min: [x - 0.035, L.y0, z0], max: [x + 0.035, L.y1 + 1.1, z1], kind: "ladder" });
      extra.push({ min: [x - 0.035, L.y1 + 1.05, z1], max: [x + 0.035, L.y1 + 1.12, 0.5], kind: "ladder" });   // grab rails over the top
    }
    for (let y = L.y0 + 0.3; y < L.y1 + 0.05; y += 0.3) extra.push({ min: [-hw, y - 0.02, z0 + 0.03], max: [hw, y + 0.02, z1 - 0.02], kind: "ladder" });
    for (let i = n0; i < extra.length; i++) { const a = xfAABB(extra[i].min, extra[i].max, X); extra[i] = { ...extra[i], min: a.min, max: a.max }; }
  }
  for (const b of course.boxes.concat(extra)) {
    if (b.kind === "roof" || b.kind === "prop" || b.kind === "face" || b.vis) continue;   // drawn by buildCity (a face is the building under the roof)
    if (b.kind === "shutter" || b.kind === "bridge" || b.kind === "mechdoor" || b.kind === "doorshut" || b.kind === "mechentry" || b.kind === "barrier" || b.kind === "booth" || b.kind === "generator" || b.kind === "glass") continue;   // (booth, generator: buildInstallation)   // moves: buildGates / buildBridges / buildEnemies
    const sx = b.max[0] - b.min[0], sy = b.max[1] - b.min[1], sz = b.max[2] - b.min[2];
    const g = new THREE.BoxGeometry(sx, sy, sz).toNonIndexed();
    g.translate((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2);
    const col = colours[b.kind] || COL.white, cast = b.kind !== "plat" && b.kind !== "range", key = col + ":" + cast;
    if (!groups.has(key)) groups.set(key, { col, cast, pos: [], nor: [] });
    const gr = groups.get(key);
    gr.pos.push(...g.attributes.position.array); gr.nor.push(...g.attributes.normal.array);
    if (b.kind !== "table" && b.kind !== "cable" && b.kind !== "ladder") edges.push(...new THREE.EdgesGeometry(g).attributes.position.array);
    if (b.kind === "container") {
      // Corrugated sides: vertical ribs every 0.3 m, and the door end.
      for (let zz = b.min[2] + 0.3; zz < b.max[2] - 0.1; zz += 0.3) for (const x of [b.min[0] - 0.005, b.max[0] + 0.005]) edges.push(x, b.min[1] + 0.1, zz, x, b.max[1] - 0.1, zz);
      for (let xx = b.min[0] + 0.3; xx < b.max[0] - 0.1; xx += 0.3) edges.push(xx, b.min[1] + 0.1, b.min[2] - 0.005, xx, b.max[1] - 0.1, b.min[2] - 0.005);
    }
  }
  for (const gr of groups.values()) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(gr.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(gr.nor, 3));
    const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: gr.col }));
    mesh.castShadow = gr.cast; mesh.receiveShadow = true;
    s.add(mesh);
  }
  { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(edges, 3)); s.add(new THREE.LineSegments(g, edgeMat)); }

  for (const m of course.marks || []) s.add(markMesh(m));
  R.muzzle = new THREE.PointLight(0xffd59a, 0, 14, 2);
  s.add(R.muzzle);

  // The bays: shooting box, the pistol on its table, the steel, the sign.
  R.bays = course.positions.map(p => {
    const lines = new THREE.Group();
    const strip = (w, d, x, z) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color: COL.dark })); q.rotation.x = -Math.PI / 2; q.position.set(x, p.box.y + 0.01, z); lines.add(q); };
    const hb = p.box.half;
    strip(hb * 2, 0.08, p.box.x, p.box.z - hb); strip(hb * 2, 0.08, p.box.x, p.box.z + hb);
    strip(0.08, hb * 2, p.box.x - hb, p.box.z); strip(0.08, hb * 2, p.box.x + hb, p.box.z);
    s.add(lines);   // the box: a rule in range mode, a good spot to shoot from on a course

    const tablePistol = (p.gun && p.gun !== "pistol") ? makeLongGun(p.gun, false) : makePistol(false);
    tablePistol.mag.visible = false;   // (hidden before the merge, so it stays out of it)
    mergeGun(tablePistol);
    tablePistol.root.scale.setScalar(p.gun && p.gun !== "pistol" ? 1.6 : 2.2);
    tablePistol.root.rotation.set(-Math.PI / 2, 0, 0.6);
    tablePistol.root.rotation.order = "XYZ";
    tablePistol.root.position.set(p.table.x, p.table.y + 0.03, p.table.z);
    tablePistol.mag.visible = false;
    s.add(tablePistol.root);

    const rotY = Math.atan2(p.plates[0].nx, p.plates[0].nz || 0);   // the steel faces back at the box
    // The security system (user 2026-12-07: "less target practice, more break the security system in the right order, breaker
    // boxes, screens, power supplies, computers barrels etc that power some sort of containment field"): each answer's target is
    // a component on a crate, its front face where the steel's was (the hit test is the same rectangle); the answer is its AR tag.
    const plates = p.plates.map((pl, i) => {
      const grp = new THREE.Group();
      grp.position.set(pl.x, pl.y, pl.z);
      grp.rotation.y = rotY;
      if (R.rangeMode) {   // range mode keeps the steel (user 2026-12-07: "can keep bays for range mode")
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, pl.y - p.box.y, 0.08), PROP_MAT(0x555555));
        post.position.set(0, -(pl.y - p.box.y) / 2, -0.08); post.castShadow = true;
        const face = new THREE.Group(), steelMat = new THREE.MeshLambertMaterial({ color: COL.red, flatShading: true });
        const steel = new THREE.Mesh(new THREE.BoxGeometry(pl.w, pl.h, 0.06), steelMat); steel.castShadow = true;
        const canvas = document.createElement("canvas"); canvas.width = 512; canvas.height = Math.round(512 * pl.h / pl.w);
        const tex = new THREE.CanvasTexture(canvas);
        const label = new THREE.Mesh(new THREE.PlaneGeometry(pl.w, pl.h), new THREE.MeshBasicMaterial({ map: tex, transparent: true })); label.position.z = 0.031;
        face.add(steel, label); grp.add(post, face); s.add(grp);
        return { grp, face, steelMat, canvas, tex, text: null, state: null, pop: 0, sw: 0, swv: 0 };
      }
      const lift = pl.y - pl.h / 2 - p.box.y;                        // a crate / pedestal up to its underside
      const stand = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.5, pl.w * 0.85), Math.max(0.05, lift), 0.6), PROP_MAT(0x8f8f8f));
      stand.position.set(0, -pl.h / 2 - lift / 2, -0.3); stand.castShadow = true;
      const face = new THREE.Group();
      const kind = PROP_KINDS[(p.index * 3 + i * 2 + (course.seed % 5)) % PROP_KINDS.length];
      const prop = makeProp(kind, pl.w, pl.h);
      face.add(prop.group);
      grp.add(stand, face);
      s.add(grp);
      return { grp, face, prop, kind, state: null, pop: 0, sw: 0, swv: 0 };
    });

    const sg = p.sign;
    const canvas = document.createElement("canvas");
    canvas.width = 1536; canvas.height = Math.round(1536 * sg.h / sg.w);
    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 8;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(sg.w, sg.h), new THREE.MeshBasicMaterial({ map: tex }));
    sign.position.set(sg.x, sg.y, sg.z);
    sign.rotation.y = Math.atan2(sg.nx, sg.nz || 0);
    const back = new THREE.Mesh(new THREE.BoxGeometry(sg.w + 0.2, sg.h + 0.2, 0.1), new THREE.MeshLambertMaterial({ color: COL.dark }));
    back.position.z = -0.06;
    sign.add(back);
    s.add(sign);
    return { plates, sign: { canvas, tex, text: null }, signMesh: sign, tablePistol };
  });

  R.gates = buildGates(s, course);
  R.bridges = buildBridges(s, course);
  hallLights(s, course);
  R.fields = buildFields(s, course);   // (textured + see-through: mergeStatic leaves them alone)
  R.vocab = buildVocab(s, course);
  R.foeMeshes = buildFoes(s, course);
  R.halls2 = buildHalls2(s, course);  // foes.js enemies (they move: kept out of the merge by living in groups)     // rails, ziplines, roof fans (their fan blades spin: after the merge)
  mergeStatic(s);
  R.xmas = null;
  if (xmasOn()) addXmas(s, course);   // xmas.js: lights, trees, wreaths, snow (after the merge: they twinkle and fall)
  // The ghost: your best run on this stage, a see-through red runner (added after mergeStatic: it moves).
  R.ghost = makeGhost();
  s.add(R.ghost.root);
  buildEnemies(s, course);   // sentries, mechs + their doors, the bolt pool (they move: after the merge)
  R.scene = s;
  R.fx = [];
  R.holes = [];
  return s;
}

// A painted course mark: big red chevrons pointing along u, a hazard stripe, or a solid line.
// The plane's x axis is u, its z axis the face normal, so the texture's "right" points along u.
const MARK_TEX = {};
function markTexture(m) {
  const key = [m.style, m.nu, m.nv, Math.round(m.w * 10), Math.round(m.h * 10)].join(":");
  if (MARK_TEX[key]) return MARK_TEX[key];
  const PX = 96, c = document.createElement("canvas");
  c.width = Math.max(16, Math.round(m.w * PX)); c.height = Math.max(16, Math.round(m.h * PX));
  const ctx = c.getContext("2d");
  ctx.fillStyle = ctx.strokeStyle = "#d9221a";
  if (m.style === "line") ctx.fillRect(0, 0, c.width, c.height);
  else if (m.style === "stripe") {
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); ctx.fillStyle = "#d9221a";
    for (let x = -c.height; x < c.width; x += c.height * 1.6) { ctx.beginPath(); ctx.moveTo(x, c.height); ctx.lineTo(x + c.height * 0.8, c.height); ctx.lineTo(x + c.height * 1.6, 0); ctx.lineTo(x + c.height * 0.8, 0); ctx.fill(); }
  } else {
    const cw = c.width / m.nu, ch = c.height / m.nv;
    ctx.lineWidth = Math.min(cw, ch) * 0.2; ctx.lineJoin = "miter"; ctx.lineCap = "butt";
    for (let i = 0; i < m.nu; i++) for (let j = 0; j < m.nv; j++) {
      const x0 = i * cw, y0 = j * ch, s = Math.min(cw, ch) * 0.34;
      ctx.beginPath();
      ctx.moveTo(x0 + cw / 2 - s * 0.6, y0 + ch / 2 - s);
      ctx.lineTo(x0 + cw / 2 + s * 0.6, y0 + ch / 2);
      ctx.lineTo(x0 + cw / 2 - s * 0.6, y0 + ch / 2 + s);
      ctx.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return (MARK_TEX[key] = t);
}
// ------------------------------------------------------------------------------------- the city
// Window grid on a canvas, tiled by UVs scaled to each face's size (one cell = 3.2 x 3.6 m), so every
// building shares one texture and one material.
function windowTexture() {
  if (R.winTex) return R.winTex;
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const x = c.getContext("2d");
  x.fillStyle = "#f1f1f1"; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    x.fillStyle = (i + j) % 2 ? "#d2d2d2" : "#d9d9d9";
    x.fillRect(i * 64 + 9, j * 64 + 12, 46, 36);
    x.fillStyle = "#e6e6e6"; x.fillRect(i * 64 + 9, j * 64 + 46, 46, 3);    // sill
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return (R.winTex = t);
}
function windowBox(sx, sy, sz) {
  const g = new THREE.BoxGeometry(sx, sy, sz), uv = g.attributes.uv;
  // Faces in order px, nx, py, ny, pz, nz - 4 vertices each: [face width, face height].
  const dims = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]];
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const i = f * 4 + v; uv.setXY(i, uv.getX(i) * dims[f][0] / 6.4, uv.getY(i) * dims[f][1] / 7.2); }
  return g;
}
// ---------------------------------------------------------------------- the underlevels
// Colossians (user 2026-12-08): "climbing from darkness to light ... from dark underlevels of the city up to the top ...
// dimly lit places with lots of tall buildings all around and also grungy". course.under: 0 = the bottom, 1 = the top.
// Dark fog close in, a dim cold sky light, a weak shaft from straight above, grimy course colours; lamps (addLamps) and
// lit windows do the rest. The steel, the marks and the red stay as they are: the game has to read.
const lerpHex = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
function underMood(s, course, colours, edgeMat) {
  const k = course.under, e = Math.pow(k, 1.4);
  const sky = lerpHex(0x0c0e12, COL.bg, e);
  s.background = new THREE.Color(sky);
  s.fog = new THREE.Fog(sky, 6 + 34 * k, 70 + 190 * e);
  for (const L of s.children) {
    if (L.isHemisphereLight) { L.color.set(lerpHex(0x6d7a8a, 0xffffff, e)); L.groundColor.set(lerpHex(0x2a2620, 0xbdbdbd, e)); L.intensity = 0.42 + 0.43 * e; }
    if (L.isDirectionalLight) { L.color.set(lerpHex(0xbfd0e0, 0xffffff, e)); L.intensity = 0.25 + 0.3 * e; }
  }
  const grime = 0.5 * (1 - k);
  for (const key in colours) colours[key] = lerpHex(colours[key], 0x5d5951, grime);
  edgeMat.color.set(lerpHex(0x1e1e1e, COL.edge, e));
  R.under = k;
}
// Facades down there: dark, stained, a few windows lit warm (the emissive map lights only those).
function grimTexture(glow) {
  // 8 x 8 window tiles (16 x 16 windows) in one 1024 canvas, repeat 1/8: the same scale as windowTexture, but a
  // building no longer repeats one 2 x 2 pattern. Same seed for both maps, so the glow lines up with the lit panes.
  const key = glow ? "grimGlow" : "grimTex";
  if (R[key]) return R[key];
  const N = 16, P = 64, c = document.createElement("canvas"); c.width = c.height = N * P;
  const x = c.getContext("2d"), rnd = mulberry(77);
  x.fillStyle = glow ? "#000" : "#3b3d40"; x.fillRect(0, 0, N * P, N * P);
  const streaks = [];
  for (let i = 0; i < 26 * 64; i++) streaks.push([rnd() * N * P, rnd() * N * P, 3 + rnd() * 10, 40 + rnd() * 88, 0.15 + rnd() * 0.25]);
  if (!glow) for (const [sx, sy, w, h, a] of streaks) { x.fillStyle = "rgba(20,18,14," + a + ")"; x.fillRect(sx, sy, w, h); }   // streaks
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const lit = rnd() < 0.16, col = ["#e0952f", "#c98a45", "#b9a77a", "#d07a2a"][Math.floor(rnd() * 4)], dark = 22 + Math.floor(rnd() * 14);   // sodium, tungsten, a tired fluorescent
    x.fillStyle = glow ? (lit ? col : "#000") : (lit ? col : "rgb(" + dark + "," + (dark + 2) + "," + (dark + 5) + ")");
    x.fillRect(i * P + 9, j * P + 12, 46, 36);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.repeat.set(2 / N, 2 / N);
  return (R[key] = t);
}
// Sodium lamps on the decks: a post, a glowing head, a soft halo; real lights on a few (spread along the course).
function addLamps(s, lamps) {
  const post = new THREE.MeshLambertMaterial({ color: 0x222222 }), head = new THREE.MeshBasicMaterial({ color: 0xffc070 });
  const halo = new THREE.SpriteMaterial({ map: haloTexture(), color: 0xffa040, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 });
  const gp = new THREE.BoxGeometry(0.12, 1, 0.12), gh = new THREE.BoxGeometry(0.5, 0.14, 0.5);
  const every = Math.max(1, Math.ceil(lamps.length / 8));
  lamps.forEach((d, i) => {
    const x = (d.min[0] + d.max[0]) / 2, z = (d.min[2] + d.max[2]) / 2, y0 = d.min[1], y1 = d.max[1];
    const p = new THREE.Mesh(gp, post); p.scale.y = y1 - y0; p.position.set(x, (y0 + y1) / 2, z); s.add(p);
    const h = new THREE.Mesh(gh, head); h.position.set(x, y1, z); s.add(h);
    const sp = new THREE.Sprite(halo); sp.scale.set(3.2, 3.2, 1); sp.position.set(x, y1 - 0.1, z); s.add(sp);
    if (i % every === 0) { const L = new THREE.PointLight(0xffa64d, 1.2, 22, 1.6); L.position.set(x, y1 - 0.3, z); s.add(L); }
  });
}
function haloTexture() {
  if (R.haloTex) return R.haloTex;
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.3, "rgba(255,255,255,.35)"); g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return (R.haloTex = new THREE.CanvasTexture(c));
}
function buildCity(s, course, edgeMat) {
  const U = course.under != null, k = U ? course.under : 1;
  const win = new THREE.MeshLambertMaterial({ map: U ? grimTexture() : windowTexture(), emissive: U ? 0xffffff : 0x000000, emissiveMap: U ? grimTexture(true) : null, emissiveIntensity: U ? 0.9 - 0.5 * k : 0 }), roofM = new THREE.MeshLambertMaterial({ color: U ? 0x3a3936 : 0xececec });
  const red = new THREE.MeshBasicMaterial({ color: COL.red }), farEdge = new THREE.LineBasicMaterial({ color: U ? 0x2b2b2b : 0xc8c8c8 });
  // Every building goes into ONE merged mesh (sides with windows, roofs plain) and two line sets, so
  // the whole skyline is a handful of draw calls instead of hundreds.
  const acc = { pos: [], nor: [], uv: [], side: [], cap: [], lines: [], near: [] }, lamps = [];
  const block = (min, max, opts = {}) => {
    const sx = max[0] - min[0], sy = max[1] - min[1], sz = max[2] - min[2];
    const g = windowBox(sx, sy, sz), m = { position: { x: (min[0] + max[0]) / 2, y: (min[1] + max[1]) / 2, z: (min[2] + max[2]) / 2 } };
    g.translate(m.position.x, m.position.y, m.position.z);
    const base = acc.pos.length / 3;
    acc.pos.push(...g.attributes.position.array); acc.nor.push(...g.attributes.normal.array); acc.uv.push(...g.attributes.uv.array);
    for (const gr of g.groups) for (let i = gr.start; i < gr.start + gr.count; i++) (gr.materialIndex === 2 || gr.materialIndex === 3 ? acc.cap : acc.side).push(g.index.array[i] + base);
    (opts.edge ? acc.near : acc.lines).push(...new THREE.EdgesGeometry(g).attributes.position.array);
    if (opts.neon) {   // a red band just under the roofline
      const band = new THREE.Mesh(new THREE.BoxGeometry(sx + 0.12, 0.45, sz + 0.12), red);
      band.position.set(m.position.x, max[1] - 1.1, m.position.z); s.add(band);
    }
    if (opts.mast) {   // a mast with a red light
      const h = opts.mast, mm = new THREE.Mesh(new THREE.BoxGeometry(0.25, h, 0.25), new THREE.MeshLambertMaterial({ color: 0x9a9a9a }));
      mm.position.set(m.position.x + sx * 0.2, max[1] + h / 2, m.position.z - sz * 0.15); s.add(mm);
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), red); l.position.set(mm.position.x, max[1] + h + 0.2, mm.position.z); s.add(l);
    }
    return m;
  };
  for (const d of course.deco || []) {
    if (d.type === "body") block(d.min, d.max, { edge: edgeMat });
    if (d.type === "span") block(d.min, d.max);
    if (d.type === "lamp") lamps.push(d);
    if (d.type === "tower") {
      block(d.min, d.max, d);
      if (d.bill) s.add(billboard(xmasBill(d.bill)));
    }
    if (d.type === "street") {
      const g = new THREE.Mesh(new THREE.PlaneGeometry(d.max[0] - d.min[0], d.max[2] - d.min[2]), new THREE.MeshLambertMaterial({ color: 0xdedede }));
      g.rotation.x = -Math.PI / 2; g.position.set((d.min[0] + d.max[0]) / 2, d.y, (d.min[2] + d.max[2]) / 2); s.add(g);
      if (U) g.material.color.set(0x141416);
    }
  }
  if (lamps.length) addLamps(s, lamps);
  // Wall-run walls: the near face of a tall tower.
  for (const b of course.boxes) if (b.vis) { block(b.vis.min, b.vis.max, { edge: edgeMat, neon: b.vis.neon }); if (b.vis.tag) s.add(wallTag(b.vis.tag)); }
  {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(acc.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(acc.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(acc.uv, 2));
    g.setIndex(acc.side.concat(acc.cap));
    g.addGroup(0, acc.side.length, 0); g.addGroup(acc.side.length, acc.cap.length, 1);
    const city = new THREE.Mesh(g, [win, roofM]);
    city.receiveShadow = true;
    s.add(city);
    for (const [arr, mat] of [[acc.lines, farEdge], [acc.near, edgeMat]]) {
      const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
      s.add(new THREE.LineSegments(lg, mat));
    }
  }
  // Roof props.
  const white = new THREE.MeshLambertMaterial({ color: 0xf4f4f4 }), grey = new THREE.MeshLambertMaterial({ color: 0xbdbdbd }), dark = new THREE.MeshLambertMaterial({ color: 0x3a3a3a });
  for (const b of course.boxes) {
    if (b.kind !== "prop") continue;
    const sx = b.max[0] - b.min[0], sy = b.max[1] - b.min[1], sz = b.max[2] - b.min[2];
    const cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2, cz = (b.min[2] + b.max[2]) / 2;
    const add = (geo, mat, x, y, z, edges = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; if (edges) m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat)); s.add(m); return m; };
    if (b.style === "ac") {
      add(new THREE.BoxGeometry(sx, sy, sz), white, cx, cy, cz);
      const fan = add(new THREE.CylinderGeometry(Math.min(sx, sz) * 0.32, Math.min(sx, sz) * 0.32, 0.04, 16), dark, cx, b.max[1] + 0.02, cz, false);
      fan.castShadow = false;
    } else if (b.style === "vent") {
      add(new THREE.CylinderGeometry(sx * 0.42, sx * 0.42, sy, 10), grey, cx, cy, cz);
      add(new THREE.CylinderGeometry(sx * 0.62, sx * 0.5, 0.18, 10), grey, cx, b.max[1], cz);
    } else if (b.style === "tank") {
      const r = sx / 2, legs = 0.5;
      add(new THREE.CylinderGeometry(r, r, sy - legs, 14), white, cx, b.min[1] + legs + (sy - legs) / 2, cz);
      add(new THREE.ConeGeometry(r * 1.02, 0.5, 14), white, cx, b.max[1] + 0.25, cz);
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(new THREE.BoxGeometry(0.1, legs, 0.1), dark, cx + dx * r * 0.6, b.min[1] + legs / 2, cz + dz * r * 0.6, false);
    } else if (b.style === "mast") {
      add(new THREE.BoxGeometry(sx, sy, sz), grey, cx, cy, cz, false);
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), red); l.position.set(cx, b.max[1] + 0.1, cz); s.add(l);
    }
  }
}
// A billboard on a tower's face toward the course: a corporate ad for the world (two lines and the brand),
// with a verse sprayed across it that answers it (city.js CITY_BILLS; user 2026-12-03).
// b: { lines, tag, y, c (the face's centre), n (its outward normal), len (how wide the tower is) }.
function billboard(b) {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 512;
  const x = c.getContext("2d");
  const g = x.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, "#26262b"); g.addColorStop(1, "#0d0d10");
  x.fillStyle = g; x.fillRect(0, 0, 1024, 512);
  x.fillStyle = "#d9221a"; x.fillRect(0, 436, 1024, 76);                         // the brand bar
  x.fillStyle = "#fff"; x.textAlign = "left"; x.font = "900 92px Arial Black, Arial, sans-serif";
  x.fillText(b.lines[0].toUpperCase(), 44, 108, 940); x.fillText(b.lines[1].toUpperCase(), 44, 212, 940);
  x.font = "bold 44px Arial, sans-serif"; x.fillText(b.lines[2] + "™", 44, 490);
  // the answer, sprayed under the slogan (the slogan stays readable: the joke needs both)
  if (b.tag) sprayTag(x, b.tag[0], b.tag[1], 1024, 512, { ink: "#f4f4f0", outline: "#111", ref: "#ff3b30", seed: b.tag[0].length, over: true });
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8;
  const w = Math.min(14, b.len - 1), m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.5), new THREE.MeshBasicMaterial({ map: t }));
  m.position.set(b.c.x + b.n.x * 0.05, b.y, b.c.z + b.n.z * 0.05);
  m.rotation.y = Math.atan2(b.n.x, b.n.z);
  return m;
}

// Spray paint: a hand-ish slanted scrawl (each letter a little off, a soft overspray, drips) and the reference.
// opts.over: across an ad (tilted, over its lower half).
function sprayTag(x, text, ref, W, H, opts) {
  let sd = opts.seed * 9301 + 49297;
  const rnd = () => ((sd = (sd * 9301 + 49297) % 233280) / 233280);
  x.save();
  x.translate(W * 0.5, H * (opts.over ? 0.66 : 0.45));
  x.rotate(-0.06 - rnd() * 0.05);
  const words = text.toUpperCase().split(" "), lines = [];
  let line = "";
  x.font = "italic 900 80px Impact, 'Arial Black', sans-serif";
  for (const w of words) { const t = line ? line + " " + w : w; if (x.measureText(t).width > W * 0.84 && line) { lines.push(line); line = w; } else line = t; }
  lines.push(line);
  const size = Math.min(opts.over ? 64 : 80, (H * (opts.over ? 0.32 : 0.7)) / lines.length / 1.05);
  x.font = `italic 900 ${size}px Impact, 'Arial Black', sans-serif`;
  x.textAlign = "center"; x.textBaseline = "middle"; x.lineJoin = "round";
  lines.forEach((l, i) => {
    const y = (i - (lines.length - 1) / 2) * size * 1.05;
    const w = x.measureText(l).width, sc = Math.min(1, W * 0.86 / w);
    x.save(); x.translate(0, y); x.scale(sc, 1);
    x.shadowColor = opts.ink; x.shadowBlur = size * 0.18;               // overspray
    if (opts.outline) { x.strokeStyle = opts.outline; x.lineWidth = size * 0.14; x.strokeText(l, 0, 0); }
    x.fillStyle = opts.ink; x.fillText(l, 0, 0);
    x.shadowBlur = 0;
    for (let k = 0; k < 3; k++) {                                       // drips
      const dx = (rnd() - 0.5) * w * 0.9, len = size * (0.25 + rnd() * 0.7);
      x.fillRect(dx, size * 0.32, Math.max(2, size * 0.05), len);
      x.beginPath(); x.arc(dx + size * 0.025, size * 0.32 + len, size * 0.04, 0, 7); x.fill();
    }
    x.restore();
  });
  x.font = `900 ${Math.round(size * 0.55)}px Impact, 'Arial Black', sans-serif`;
  x.fillStyle = opts.ref; x.textAlign = "right";
  if (opts.outline) { x.strokeStyle = opts.outline; x.lineWidth = size * 0.08; x.strokeText(ref, W * 0.44, (lines.length / 2) * size * 1.05 + size * 0.3); }
  x.fillText(ref, W * 0.44, (lines.length / 2) * size * 1.05 + size * 0.3);
  x.restore();
}

// A verse sprayed on a wall-run tower's face (city.js b.vis.tag), above the run.
function wallTag(t) {
  const w = Math.min(16, t.len - 1), h = w * 0.34;
  const c = document.createElement("canvas"); c.width = 1024; c.height = Math.round(1024 * h / w);
  sprayTag(c.getContext("2d"), t.text[0], t.text[1], c.width, c.height, { ink: "#141414", ref: "#d9221a", seed: t.text[0].length + 7 });
  const tex = new THREE.CanvasTexture(c); tex.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }));
  m.position.set(t.c.x + t.n.x * 0.03, t.y + h / 2, t.c.z + t.n.z * 0.03);
  m.rotation.y = Math.atan2(t.n.x, t.n.z);
  return m;
}

function markMesh(m) {
  const mat = new THREE.MeshBasicMaterial({ map: markTexture(m), transparent: true, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(m.w, m.h), mat);
  const n = new THREE.Vector3(...m.n), u = new THREE.Vector3(...m.u), v = new THREE.Vector3().crossVectors(n, u);
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, v, n));
  mesh.position.set(m.c.x + n.x * 0.015, m.c.y + n.y * 0.015, m.c.z + n.z * 0.015);
  return mesh;
}

// Text on a canvas, word-wrapped and shrunk until it fits.
function fitText(ctx, text, w, h, maxSize, font) {
  for (let size = maxSize; size >= 12; size -= 2) {
    ctx.font = `${font.replace("SIZE", size)}`;
    const words = String(text).split(/\s+/), lines = [];
    let line = "";
    for (const word of words) {
      const t = line ? line + " " + word : word;
      if (ctx.measureText(t).width > w && line) { lines.push(line); line = word; } else line = t;
    }
    if (line) lines.push(line);
    const lh = size * 1.15;
    if (lines.length * lh <= h && lines.every(l => ctx.measureText(l).width <= w)) return { lines, lh, size };
  }
  return { lines: [String(text)], lh: 14, size: 12 };
}

function drawPlate(p, text, state) {
  if (p.text === text && p.state === state) return;
  p.text = text; p.state = state;
  const c = p.canvas, ctx = c.getContext("2d");
  ctx.clearRect(0, 0, c.width, c.height);
  p.steelMat.color.setHex(state === "dead" || /^done/.test(state) ? COL.deadPlate : COL.red);
  if (/^done/.test(state)) {
    // An order question's plate, shot in its turn: its number, big, and the text small underneath.
    ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = "900 170px 'Arial Black', 'Segoe UI', sans-serif";
    ctx.fillText(state.slice(5), c.width / 2, c.height * 0.4);
    ctx.fillStyle = "#9a9a9a";
    const f = fitText(ctx, text || "", c.width - 60, c.height * 0.22, 40, "700 SIZEpx 'Segoe UI', sans-serif");
    f.lines.forEach((l, i) => ctx.fillText(l, c.width / 2, c.height * 0.8 + (i - (f.lines.length - 1) / 2) * f.lh));
  } else if (text) {
    const pad = 34, f = fitText(ctx, text, c.width - pad * 2, c.height - pad * 2, 96, "900 SIZEpx 'Arial Black', 'Segoe UI', sans-serif");
    ctx.fillStyle = state === "dead" ? "#777" : "#fff";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const top = c.height / 2 - (f.lines.length - 1) * f.lh / 2;
    f.lines.forEach((l, i) => ctx.fillText(l, c.width / 2, top + i * f.lh));
    if (/^live:/.test(state)) {
      // Hits so far on the right plate: filled pips, the ones still needed hollow.
      const [, n0, N0] = state.split(":"), n = +n0, N = +N0 || CFG.HITS_RIGHT, r = 16, gap = 50, y = c.height - 30;
      for (let k = 0; k < N; k++) {
        ctx.beginPath(); ctx.arc(c.width / 2 + (k - (N - 1) / 2) * gap, y, r, 0, Math.PI * 2);
        ctx.lineWidth = 6; ctx.strokeStyle = "#fff"; ctx.stroke();
        if (k < n) { ctx.fillStyle = "#fff"; ctx.fill(); }
      }
    }
  }
  p.tex.needsUpdate = true;
}

function drawSign(sg, title, sub) {
  const key = title + "|" + sub;
  if (sg.text === key) return;
  sg.text = key;
  const c = sg.canvas, ctx = c.getContext("2d");
  ctx.fillStyle = "#fbfbfb"; ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = "#d9221a"; ctx.fillRect(0, 0, c.width, 14);
  ctx.fillStyle = "#1b1b1b"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.font = "700 34px 'Segoe UI', sans-serif";
  ctx.fillStyle = "#d9221a";
  ctx.fillText(String(sub || "").toUpperCase(), c.width / 2, 48);
  ctx.fillStyle = "#1b1b1b";
  const f = fitText(ctx, title, c.width - 80, c.height - 100, 70, "700 SIZEpx 'Segoe UI', sans-serif");
  const top = 70 + (c.height - 70) / 2 - (f.lines.length - 1) * f.lh / 2;
  f.lines.forEach((l, i) => ctx.fillText(l, c.width / 2, top + i * f.lh));
  sg.tex.needsUpdate = true;
}

// ------------------------------------------------------------------------------------ effects
// n: the plate's facing { x, z }; the bits fly off its back, spread along its face.
function shatter(at, n, colour, count = 26) {
  for (let i = 0; i < count; i++) {
    const g = new THREE.TetrahedronGeometry(0.06 + Math.random() * 0.12);
    const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: colour, flatShading: true, transparent: true }));
    const lat = (Math.random() - 0.5) * 1.4, sp = (Math.random() - 0.5) * 5, back = 1 + Math.random() * 4, jit = Math.random() - 0.5;
    mesh.position.set(at.x - n.z * lat, at.y + (Math.random() - 0.5) * 0.9, at.z + n.x * lat);
    R.scene.add(mesh);
    R.fx.push({ mesh, life: 1.6, age: 0, v: new THREE.Vector3(-n.x * back - n.z * sp + jit * n.x, 1 + Math.random() * 4, -n.z * back + n.x * sp + jit * n.z),
      spin: new THREE.Vector3(Math.random() * 9, Math.random() * 9, Math.random() * 9) });
  }
}
function puff(at, colour = 0x9a9a9a) {
  for (let i = 0; i < 6; i++) {
    const mesh = new THREE.Mesh(new THREE.TetrahedronGeometry(0.025 + Math.random() * 0.03), new THREE.MeshBasicMaterial({ color: colour, transparent: true }));
    mesh.position.set(at.x, at.y, at.z);
    R.scene.add(mesh);
    R.fx.push({ mesh, life: 0.5, age: 0, v: new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 3, (Math.random() - 0.5) * 3), spin: new THREE.Vector3(5, 5, 5) });
  }
}
function hole(at, from) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(0.03, 6), new THREE.MeshBasicMaterial({ color: 0x111111 }));
  m.position.set(at.x, at.y, at.z);
  m.lookAt(from.x, from.y, from.z);
  m.translateZ(0.01);
  R.scene.add(m);
  R.holes.push(m);
  if (R.holes.length > 80) R.scene.remove(R.holes.shift());
}
function tickFx(dt) {
  R.fx = R.fx.filter(f => {
    f.age += dt;
    if (f.hold && R.qteHold && f.age > f.life * 0.2) f.age = f.life * 0.2;   // the finisher's cuts hang there till it's over (user 2026-12-07)
    if (f.age < 0) { f.mesh.visible = false; return true; }
    f.mesh.visible = true;
    if (!f.noFall) f.v.y -= (f.g == null ? 14 : f.g) * dt;
    if (f.grow) { if (f.s0 == null) f.s0 = f.mesh.scale.x; f.mesh.scale.setScalar(f.s0 * (1 + f.grow * f.age)); }   // linear: s0 x (1 + grow x age)
    if (f.drag) f.v.multiplyScalar(Math.exp(-f.drag * dt));
    f.mesh.position.addScaledVector(f.v, dt);
    f.mesh.rotation.x += f.spin.x * dt; f.mesh.rotation.y += f.spin.y * dt;
    f.mesh.material.opacity = Math.max(0, 1 - f.age / f.life) * (f.op == null ? 1 : f.op);
    if (f.age < f.life) return true;
    R.scene.remove(f.mesh);
    f.mesh.geometry.dispose();
    return false;
  });
}

// --------------------------------------------------------------------------------- per frame
// view: { ads (0..1), recoil, kick, bob, now (s), speed }
function renderFrame(pl, st, view, dt) {
  const cam = R.camera;
  R.qteHold = !!st.qte;
  const c = view.cam, ln = view.lean || { x: 0, z: 0, roll: 0 }, rec = view.rec || { p: 0, y: 0 };
  cam.position.set(pl.pos.x + c.x + ln.x, pl.pos.y + eyeHeight(pl) + c.y, pl.pos.z + c.z + ln.z);
  cam.rotation.set(pl.pitch + view.kick + rec.p, c.yaw + rec.y, c.roll + ln.roll);
  updateXmas(cam, dt);
  if (R.ghost) {
    const g = view.ghost;
    R.ghost.root.visible = !!g && Math.hypot(g.x - cam.position.x, g.z - cam.position.z) > 1.2;   // never in your face
    if (g) { R.ghost.root.position.set(g.x, g.y, g.z); R.ghost.root.rotation.y = g.yaw; poseGhost(R.ghost, g, dt); }
  }
  if (R.muzzle) { R.muzzle.position.copy(cam.position); R.muzzle.intensity = Math.max(0, R.muzzle.intensity - dt * 60); }
  tickBrass(dt);
  const adsFov = (activeGun(st) && activeGun(st).spec || CFG.GUNS.pistol).ads;
  const fov = CFG.FOV + (adsFov - CFG.FOV) * view.ads + (Math.min(14, Math.max(0, view.speed - CFG.RUN) * 2.1) + c.fov) * (1 - view.ads) - 6 * (view.slow || 0);   // slow motion closes in
  if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
  R.sun.position.set(pl.pos.x + 25, pl.pos.y + 55, pl.pos.z + 15);
  R.sun.target.position.set(pl.pos.x, pl.pos.y, pl.pos.z + 10);

  // Steel and signs.
  st.course.positions.forEach((p, b) => {
    const rb = R.bays[b], q = bayQuestion(st, b);
    rb.plates.forEach((pp, i) => {
      if (pp.prop) propState(pp, !q ? (b < st.bay || st.done ? "off" : "live") : !st.dead[b][i] ? "live" : q.kind === "order" ? "done" : "dead", st.t);
      else if (q) drawPlate(pp, "", !st.dead[b][i] ? (q.options[i].ok && st.hits ? "live:" + st.hits + ":" + hitsNeeded(st, b) : "live") : q.kind === "order" ? "done:" + (q.options[i].order + 1) : "dead");
      else drawPlate(pp, null, "live");
      pp.pop = Math.max(0, pp.pop - dt);
      // Steel that's hit and stays up rocks back on its hinge (a spring about the top edge).
      pp.swv += (-140 * pp.sw - 5 * pp.swv) * Math.min(dt, 1 / 30); pp.sw = Math.max(-0.15, pp.sw + pp.swv * Math.min(dt, 1 / 30));
      pp.face.rotation.x = pp.sw;
      const k = pp.pop > 0.25 ? 0 : 1 - pp.pop / 0.25;   // hidden, then rises back up
      pp.face.scale.y = Math.max(0.001, k);
      pp.face.position.y = -(1 - k) * 0.6 + (pl => pl.h / 2 - pl.h / 2 * Math.cos(pp.sw))(st.course.positions[b].plates[i]);
      pp.face.position.z = -st.course.positions[b].plates[i].h / 2 * Math.sin(pp.sw);
    });
    rb.signMesh && (rb.signMesh.visible = !!R.rangeMode);   // course bays: no sign (the question's on the HUD), range mode keeps it
    if (q) drawSign(rb.sign, q.prompt, (q.sub ? q.sub + "  ·  " : "") + (st.qi[b] + 1) + " of " + st.content.bays[b].questions.length);
    else drawSign(rb.sign, b < st.bay || st.done ? "Bay " + (b + 1) + " cleared" : "Bay " + (b + 1), b < st.bay || st.done ? "" : "clear the bay before to go hot");
    rb.tablePistol.root.visible = !(b === st.bay && st.gun && !st.done);
  });
  updateGates(st, dt);
  updateVocab(dt);
  updateBridges(st, dt);
  updateDrones(st, dt);
  updateEnemies(st, pl, dt);
  updateFoes(st, dt);
  updateFields(st.course, dt, view.now || 0);
  tickFx(dt);

  updateViewmodel(st, view, pl, dt);
  const knife = view.dead ? (R.knife && (R.knife.root.visible = false), false) : updateKnife(st, view, dt, pl);
  tickSmoke(dt);
  R.renderer.clear();
  R.renderer.render(R.scene, cam);
  if ((activeGun(st) && !st.done && !view.dead) || knife || BRASS.length || SMOKE.length) {
    const scoped = !!(R.vm.scope && view.ads > 0.85);                     // the marksman rifle: through the scope, no gun drawn
    if (typeof document !== "undefined") document.body.classList.toggle("scoped", scoped && !!activeGun(st) && activeGun(st).kind === "marksman");
    R.vm.root.visible = !!(activeGun(st) && !st.done && !view.dead) && !(scoped && activeGun(st).kind === "marksman");
    R.renderer.clearDepth();
    R.renderer.render(R.vmScene, R.vmCamera);
  }
}

// The pistol in your hands: hip or sights, bob, recoil, and the manipulations of the drill.
function updateViewmodel(st, view, pl, dt = 0) {
  const g = activeGun(st);
  if (!g) { R.hadGun = null; return; }
  const want = R.vms[g.kind] || R.vms.pistol;
  if (want !== R.vm) {
    R.vm.root.visible = false;
    R.vm = want;
    R.vm.gun.add(R.flash); R.flash.position.copy(R.vm.muzzle);
  }
  const vm = R.vm;
  const now = st.t, a = g.anim, since = a ? now - a.t : 99;
  // Poses ease in and out: sprinting on the ground (muzzle down, canted in), wall-running (tilted off
  // the wall), sliding (low), and the draw when the pistol is first in your hand.
  const ease = (v, to, rate) => v + (to - v) * Math.min(1, dt * rate);
  if (R.hadGun !== g) { R.hadGun = g; R.drawT = view.now || 0; }   // a gun new to your hands: the draw
  const sprinting = !!view.sprint && pl && pl.onGround && !pl.sliding && (view.speed || 0) > 6 && view.ads < 0.2 && !g.drill;
  R.sprintK = ease(R.sprintK || 0, sprinting ? 1 : 0, sprinting ? 7 : 14);
  R.wallK = ease(R.wallK || 0, pl && pl.wall ? pl.wall.n.x : 0, 10);
  R.slideK = ease(R.slideK || 0, pl && pl.sliding ? 1 : 0, 10);
  const drawS = Math.min(1, ((view.now || 0) - (R.drawT || 0)) / 0.38), drawK = (1 - drawS) * (1 - drawS);
  const hip = { x: 0.15, y: -0.155, z: vm.hipZ || -0.4 }, ads = { x: 0, y: -vm.sightY, z: vm.adsZ || -0.3 };
  const k = view.ads;
  let x = hip.x + (ads.x - hip.x) * k, y = hip.y + (ads.y - hip.y) * k, z = hip.z + (ads.z - hip.z) * k;
  let rx = 0, ry = 0.04 * (1 - k), rz = 0;
  const sk = R.sprintK, c0 = view.cam;
  x += 0.03 * sk; y -= 0.05 * sk; z += 0.06 * sk;
  rx -= 0.55 * sk; ry += 0.35 * sk; rz += 0.3 * sk;
  y += Math.abs(Math.sin(c0.phase)) * 0.018 * sk; x += Math.sin(c0.phase) * 0.012 * sk;   // the run cycle, bigger
  rz += R.wallK * 0.22; x += R.wallK * 0.02;
  y -= 0.025 * R.slideK; rz += 0.18 * R.slideK;
  y -= 0.16 * drawK; rx -= 0.7 * drawK; rz += 0.4 * drawK;
  const br = (view.now || 0), still = 1 - Math.min(1, c0.move) ;
  y += Math.sin(br * 1.7) * 0.0022 * still * (1 - k * 0.7);
  x += Math.sin(br * 0.85) * 0.0015 * still * (1 - k * 0.7);
  // Sway (lags the look), stride bob (a figure-eight), the landing dip, and drift with vertical speed.
  const c = view.cam, loose = 1 - k * 0.8;
  x += (c.sway.x + Math.sin(c.phase) * 0.012 * c.move) * loose;
  y += (c.sway.y - Math.abs(Math.sin(c.phase)) * 0.01 * c.move + c.dip * 0.35 - Math.max(-0.025, Math.min(0.025, c.airVy * 0.004))) * loose;
  ry += c.sway.x * 1.2 * loose; rx += c.sway.y * 1.2 * loose; rz += -c.sway.x * 0.8 * loose;

  // Manipulation pose: canted in toward the middle while the drill is on.
  const drilling = !!(g.drill || (a && since < CFG.STEP_TIME && a.kind !== "shot" && a.kind !== "click"));   // a real boolean: three.js only hides visible === false
  if (drilling) { x -= 0.06; y += 0.02; rz += 0.55; rx += 0.25; }

  // Recoil: springs driven by main.js (snap back, a little overshoot, a random twist).
  if (view.vk) { z += view.vk.z * 0.06; rx += view.vk.rx * 0.03; rz += view.vk.rz * 0.02; y += view.vk.rx * 0.004; }

  // The slide: back for a moment on each shot, locked back on empty, racked by hand.
  let slideBack = g.slideBack ? 0.045 : 0;
  // The cycle: slams back in 25 ms, rides forward again over 60 ms.
  if (a && a.kind === "shot" && since < 0.085) slideBack = Math.max(slideBack, since < 0.025 ? 0.05 * since / 0.025 : 0.05 * (1 - (since - 0.025) / 0.06) ** 2);
  // Trigger: pressed as the shot breaks, reset after.
  vm.trigger.rotation.x = a && a.kind === "shot" && since < 0.09 ? 0.45 : a && a.kind === "click" && since < 0.12 ? 0.45 : 0;
  if (vm.index) {
    if (!vm.index0) vm.index0 = vm.index.position.clone();
    vm.index.position.z = vm.index0.z + (vm.trigger.rotation.x ? 0.007 : 0);
    vm.index.position.y = vm.index0.y - (vm.trigger.rotation.x ? 0.008 : 0);
  }
  if (a && /Rack|Release/.test(a.kind) && since < CFG.STEP_TIME) slideBack = 0.055 * Math.sin(Math.PI * Math.min(1, since / CFG.STEP_TIME));
  vm.slide.position.z = vm.slideZ0 + slideBack * (vm.slideK || 1);

  // The magazine: gone, sliding in, or falling out.
  let magY = g.mag === null ? -0.25 : 0;
  if (a && /Insert/.test(a.kind) && since < CFG.STEP_TIME) magY = -0.12 * (1 - since / CFG.STEP_TIME);
  if (a && a.kind === "Seat it" && since < CFG.STEP_TIME) magY = 0.008 * Math.sin(Math.PI * since / CFG.STEP_TIME);
  if (a && (a.kind === "Drop the empty" || a.kind === "fumble") && since < 0.4) magY = -0.4 * (since / 0.4) ** 2;
  vm.mag.position.y = magY;
  vm.mag.visible = magY > -0.24;
  if (a && a.kind === "fumble" && since < 0.3) { rz += Math.sin(since * 60) * 0.08 * (1 - since / 0.3); }

  // The left hand: off screen, or doing the step.
  const L = vm.left;
  L.visible = drilling;
  vm.support.visible = vm.sThumb.visible = !drilling;   // two hands on the gun, except mid-drill
  if (drilling) {
    const s = a ? Math.min(1, since / CFG.STEP_TIME) : 1;
    if (a && /Rack|Release/.test(a.kind)) L.position.set(x + 0.02, y + 0.05, z + 0.1 - 0.05 * Math.sin(Math.PI * s));
    else if (a && /Insert|Seat/.test(a.kind)) L.position.set(x - 0.02, y - 0.13 + 0.03 * s, z + 0.07);
    else L.position.set(x - 0.11, y - 0.06, z + 0.03);
  }

  vm.gun.position.set(x, y, z);
  vm.gun.rotation.set(rx, ry, rz);
  R.flash.visible = !!(a && a.kind === "shot" && since < 0.04);
  if (R.flash.visible) { R.flash.rotation.z = Math.random() * 3; R.flash.scale.setScalar(0.8 + Math.random() * 0.5); }
  if (a && a.kind === "shot" && a.t !== R.lastShotT) { R.lastShotT = a.t; puffSmoke(2); }
}

// --------------------------------------------------------------------------------- security gates
// The shutter (slatted, it rolls up when the gate opens), four breaker boxes with their answers, the
// gate's display, and the searchlight: a lamp on its pole, a beam down to a pool of light on the deck.
// A roller shutter's slats, every 0.22 m up its height, as ONE mesh (they were a mesh each: ~25 draw calls a shutter).
const SLAT_MAT = {};
function slatsMesh(sx, sz, h) {
  const pos = [];
  for (let y = -h / 2 + 0.2; y < h / 2; y += 0.22) {
    const g = new THREE.BoxGeometry(sx, 0.04, sz).toNonIndexed();
    g.translate(0, y, 0);
    const p = g.attributes.position.array;
    for (let i = 0; i < p.length; i++) pos.push(p[i]);
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  return new THREE.Mesh(g, SLAT_MAT.m || (SLAT_MAT.m = new THREE.MeshBasicMaterial({ color: 0x2a2a2a })));
}
// Sprint "vocab" (2026-12-09): grind rails (a red pipe - red = "use this", like the marks - hung off crane cables), ziplines
// (a black cable between two gantries) and roof fans (a big extractor: housing, guard ring, blades that spin, red ring).
function buildVocab(s, course) {
  const out = { fans: [] }, up = new THREE.Vector3(0, 1, 0);
  const rod = (a, b, r, mat) => {
    const A = new THREE.Vector3(a.x, a.y, a.z), B = new THREE.Vector3(b.x, b.y, b.z), d = B.clone().sub(A), len = d.length();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), mat);
    m.position.copy(A).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(up, d.normalize());
    s.add(m); return m;
  };
  const railM = new THREE.MeshLambertMaterial({ color: COL.red }), metal = new THREE.MeshLambertMaterial({ color: 0x2c2c2c });
  // The floor under a point: the highest course box top below it (pit, roof, face) - else the street.
  const floorUnder = p => {
    let top = course.streetY != null ? course.streetY : p.y - 40;
    for (const B of course.boxes) if (p.x > B.min[0] && p.x < B.max[0] && p.z > B.min[2] && p.z < B.max[2] && B.max[1] < p.y - 0.3 && B.max[1] > top) top = B.max[1];
    return top;
  };
  const stanchion = p => {
    const f = floorUnder(p);
    rod({ x: p.x, y: f, z: p.z }, { x: p.x, y: p.y - 0.12, z: p.z }, 0.07, metal);
    const cr = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.34), metal); cr.position.set(p.x, p.y - 0.12, p.z); s.add(cr);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.5), metal); base.position.set(p.x, f + 0.03, p.z); s.add(base);
  };
  for (const L of course.lines || []) {
    if (L.kind === "rail") {
      // A pipe on stanchions (sprint "tour", user: "doesn't need ropes hanging to the sky"): a post down to whatever is under
      // it every ~4.5 m along the run (pit floor, roof, street), a cradle under the pipe, a flange at each join.
      rod(L.a, L.b, 0.09, railM);
      if (!L.prev) for (const sx of [-0.35, 0.35]) rod({ x: L.a.x + sx, y: L.a.y - 0.72, z: L.a.z }, { x: L.a.x, y: L.a.y, z: L.a.z }, 0.04, metal);   // its foot on the roof: an A-frame
      else if (((L.b.x - L.a.x) * (L.prev.b.x - L.prev.a.x) + (L.b.z - L.a.z) * (L.prev.b.z - L.prev.a.z)) / (Math.hypot(L.b.x - L.a.x, L.b.z - L.a.z) * Math.hypot(L.prev.b.x - L.prev.a.x, L.prev.b.z - L.prev.a.z)) < 0.95) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), railM);   // an elbow
        f.position.set(L.a.x, L.a.y, L.a.z); s.add(f); }
      const len = Math.hypot(L.b.x - L.a.x, L.b.y - L.a.y, L.b.z - L.a.z);
      let from = L.prev ? (L.prev.postAt || 0) - Math.hypot(L.prev.b.x - L.prev.a.x, L.prev.b.y - L.prev.a.y, L.prev.b.z - L.prev.a.z) : -2.5;   // carry the spacing over the join
      for (let t = from + 4.5; t <= len + (L.next ? 0 : 0.01); t += 4.5) {
        if (t < 0) continue;
        const k = Math.min(1, t / len), p = { x: L.a.x + (L.b.x - L.a.x) * k, y: L.a.y + (L.b.y - L.a.y) * k, z: L.a.z + (L.b.z - L.a.z) * k };
        stanchion(p); from = t;
      }
      L.postAt = from;
      if (!L.next) stanchion(L.b);
    } else {
      rod(L.a, L.b, 0.03, metal);
      for (const e of [L.a, L.b]) {           // the gantry's crossbar the cable hangs from
        const bar = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.18, 0.18), metal);
        const d = { x: L.b.x - L.a.x, z: L.b.z - L.a.z };
        bar.position.set(e.x, e.y + (e === L.a ? 0.5 : 0.55), e.z); bar.rotation.y = Math.atan2(d.x, d.z); s.add(bar);
        rod({ x: e.x, y: e.y, z: e.z }, { x: e.x, y: bar.position.y, z: e.z }, 0.03, metal);
      }
    }
  }
  // Skylights: a pale see-through pane with a frame of mullions; gone (and a burst of shards) once it breaks.
  out.glass = [];
  const pane = new THREE.MeshLambertMaterial({ color: 0xbfe4f0, transparent: true, opacity: 0.45, depthWrite: false }), frame = new THREE.MeshLambertMaterial({ color: 0x2a2a2a });
  for (const g of course.glass || []) {
    const c = g.closed, sx = c.max[0] - c.min[0], sz = c.max[2] - c.min[2], grp = new THREE.Group();
    grp.position.set((c.min[0] + c.max[0]) / 2, c.max[1] - 0.04, (c.min[2] + c.max[2]) / 2); s.add(grp);
    grp.add(new THREE.Mesh(new THREE.BoxGeometry(sx, 0.05, sz), pane));
    for (let i = 0; i <= 4; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.08, 0.08), frame); m.position.z = -sz / 2 + sz * i / 4; grp.add(m); }
    for (const x of [-sx / 2, 0, sx / 2]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, sz), frame); m.position.x = x; grp.add(m); }
    out.glass.push({ g, grp, pane: grp.children[0] });
  }
  const housing = new THREE.MeshLambertMaterial({ color: 0x3e3e3e }), grill = new THREE.MeshLambertMaterial({ color: 0x1c1c1c });
  for (const P of course.pads || []) {
    const g = new THREE.Group(); g.position.set(P.x, P.y, P.z); s.add(g);
    const h = new THREE.Mesh(new THREE.CylinderGeometry(P.r + 0.25, P.r + 0.35, 0.45, 24, 1, true), housing); h.position.y = 0.22; g.add(h);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(P.r + 0.3, 0.07, 6, 32), railM); ring.rotation.x = Math.PI / 2; ring.position.y = 0.45; g.add(ring);
    const blades = new THREE.Group(); blades.position.y = 0.28; g.add(blades);
    for (let i = 0; i < 5; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(P.r * 0.95, 0.03, 0.38), grill); b.position.x = P.r * 0.47; b.rotation.x = 0.35; const arm = new THREE.Group(); arm.rotation.y = i * Math.PI * 2 / 5; arm.add(b); blades.add(arm); }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.12, 12), railM); hub.position.y = 0.3; g.add(hub);
    for (let i = 0; i < 6; i++) { const bar = new THREE.Mesh(new THREE.BoxGeometry((P.r + 0.3) * 2, 0.03, 0.04), grill); bar.position.y = 0.44; bar.rotation.y = i * Math.PI / 6; g.add(bar); }
    out.fans.push(blades);
  }
  return out;
}
function updateVocab(dt) {
  for (const b of (R.vocab && R.vocab.fans) || []) b.rotation.y += dt * 14;
  for (const G of (R.vocab && R.vocab.glass) || []) G.pane.visible = !G.g.broken;
}
function buildGates(s, course) {
  return (course.gates || []).map(G => {
    const c = G.closed, w = c.max[0] - c.min[0], h = c.max[1] - c.min[1], d = c.max[2] - c.min[2];
    const shutter = new THREE.Group();
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: 0x4a4a4a }));
    slab.castShadow = true;
    shutter.add(slab);
    const across = w > d;   // which way the slats run: along the door's long side
    shutter.add(slatsMesh(across ? w : d + 0.04, across ? d + 0.04 : w, h));   // one mesh for all its slats (perf 2026-12-07)
    shutter.position.set((c.min[0] + c.max[0]) / 2, (c.min[1] + c.max[1]) / 2, (c.min[2] + c.max[2]) / 2);
    s.add(shutter);
    const panel = p => {
      const grp = new THREE.Group();
      grp.position.set(p.x, p.y, p.z); grp.rotation.y = Math.atan2(p.nx, p.nz);
      const boxM = new THREE.MeshLambertMaterial({ color: 0x262626 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.16, p.h + 0.16, 0.32), boxM);
      body.position.z = -0.12; body.castShadow = true;
      const canvas = document.createElement("canvas");
      canvas.width = 512; canvas.height = Math.round(512 * p.h / p.w);
      const tex = new THREE.CanvasTexture(canvas); tex.anisotropy = 8;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.h), new THREE.MeshBasicMaterial({ map: tex }));
      face.position.z = 0.045;
      grp.add(body, face);
      s.add(grp);
      return { grp, canvas, tex, key: null };
    };
    const panels = G.panels.map(panel);
    const screen = panel(G.sign);
    // The searchlight: a lamp head, a see-through beam (a cone from the lamp to the pool), the pool.
    const L = G.light;
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.3, 0.7, 12), new THREE.MeshLambertMaterial({ color: 0x2b2b2b }));
    head.position.set(L.lamp.x, L.lamp.y, L.lamp.z);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.38, 16), new THREE.MeshBasicMaterial({ color: 0xfff6c8 }));
    lens.position.y = -0.36; lens.rotation.x = Math.PI / 2; head.add(lens);
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(L.r, 0.3, 1, 20, 1, true), beamMat);
    const poolMat = new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.55, depthWrite: false });
    const pool = new THREE.Mesh(new THREE.CircleGeometry(L.r, 28), poolMat);
    pool.rotation.x = -Math.PI / 2;
    head.visible = L.on !== false;   // a gate with no searchlight: no lamp (its pole isn't built either)
    s.add(head, beam, pool);
    return { shutter, h, panels, screen, head, lens, beam, beamMat, pool, poolMat, rise: 0 };
  });
}

function drawPanel(pp, key, draw) {
  if (pp.key === key) return;
  pp.key = key;
  const c = pp.canvas, ctx = c.getContext("2d");
  draw(ctx, c.width, c.height);
  pp.tex.needsUpdate = true;
}
// A breaker: dark box, hazard edge, the answer in amber; locked = red with the count; broken = dark.
function breakerFace(ctx, W, H, text, state, left) {
  ctx.fillStyle = state === "live" ? "#141414" : state === "lock" ? "#3a0b09" : "#0b0b0b";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = state === "lock" ? "#d9221a" : state === "live" ? "#f2b705" : "#333";
  for (let x = -H; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 20, 0); ctx.lineTo(x + 20 + 14, 14); ctx.lineTo(x + 14, 14); ctx.fill(); }   // hazard stripe along the top
  ctx.beginPath(); ctx.arc(W - 26, H - 24, 10, 0, Math.PI * 2); ctx.fill();                                                  // status LED
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  if (state === "lock") { ctx.fillStyle = "#ff5a4a"; ctx.font = "900 64px 'Arial Black', sans-serif"; ctx.fillText("LOCKED " + left, W / 2, H / 2 + 6); return; }
  if (!text) return;
  ctx.fillStyle = state === "live" ? "#ffd24a" : "#555";
  const f = fitText(ctx, text, W - 60, H - 70, 88, "900 SIZEpx 'Arial Black', 'Segoe UI', sans-serif");
  const top = H / 2 + 8 - (f.lines.length - 1) * f.lh / 2;
  f.lines.forEach((l, i) => ctx.fillText(l, W / 2, top + i * f.lh));
}

function updateGates(st, dt) {
  if (!R.gates) return;
  st.course.gates.forEach((G, g) => {
    const rg = R.gates[g], gs = st.gates[g], q = gateQuestion(st, g), lock = gateLocked(st, g);
    // Shutter: shut, or rolling up into the lintel (and gone).
    if (!gs.open) rg.rise = 0; else if (rg.rise < 1) rg.rise = Math.min(1, Math.max(rg.rise, 0.001) + dt * 1.4);
    const k = rg.rise;
    rg.shutter.visible = k < 1;
    rg.shutter.scale.y = Math.max(0.02, 1 - k);
    rg.shutter.position.y = (G.closed.min[1] + G.closed.max[1]) / 2 + rg.h * k / 2;
    const left = lock ? Math.ceil(gs.lockUntil - st.t) : 0;
    rg.panels.forEach((pp, i) => {
      const state = gs.open ? "off" : lock ? "lock" : gs.dead[i] ? "dead" : "live", text = q ? q.options[i].text : "";
      drawPanel(pp, state + "|" + text + "|" + left, (ctx, W, H) => breakerFace(ctx, W, H, "", state, left));   // answers: AR tags (ar.js)
    });
    const head = gs.open ? "GATE OPEN" : lock ? "LOCKOUT · " + (gs.lockUntil - st.t).toFixed(0) + " S" : "SECURITY GATE" + (gs.locks > 1 ? " · " + gs.locks + " LOCKS" : "") + (q && q.sub ? " · " + q.sub.toUpperCase() : "");
    const body = gs.open ? "" : q ? q.prompt : "";
    drawPanel(rg.screen, head + "|" + body, (ctx, W, H) => {
      ctx.fillStyle = "#101010"; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = gs.open ? "#3fbf5a" : lock ? "#d9221a" : "#f2b705"; ctx.fillRect(0, 0, W, 10);
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.font = "700 22px 'Consolas', monospace"; ctx.fillText(head, W / 2, 30);
      ctx.fillStyle = "#f4f4f4";
      const f = fitText(ctx, body, W - 40, H - 60, 44, "700 SIZEpx 'Segoe UI', sans-serif");
      const top = 46 + (H - 46) / 2 - (f.lines.length - 1) * f.lh / 2;
      f.lines.forEach((l, i) => ctx.fillText(l, W / 2, top + i * f.lh));
    });
    // Searchlight.
    const on = !gs.open && !gs.lightOut && st.running;
    rg.beam.visible = rg.pool.visible = on;
    rg.lens.material.color.setHex(gs.lightOut ? 0x222222 : 0xfff6c8);
    if (!on) return;
    const a = lightAim(st, g), L = G.light, hot = st.t < gs.cool;
    const col = hot ? 0xff3b2a : gs.seen > 0 ? 0xffd27a : 0xfff2b0;
    rg.beamMat.color.setHex(col); rg.poolMat.color.setHex(col);
    rg.pool.position.set(a.x, a.y + 0.03, a.z);
    const from = new THREE.Vector3(L.lamp.x, L.lamp.y - 0.3, L.lamp.z), to = new THREE.Vector3(a.x, a.y, a.z), len = from.distanceTo(to);
    rg.beam.position.copy(from).add(to).multiplyScalar(0.5);
    rg.beam.scale.set(1, len, 1);
    rg.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), to.clone().sub(from).normalize());
    rg.head.quaternion.copy(rg.beam.quaternion);
  });
}

// ------------------------------------------------------------------------------------ drones
// A quadcopter: body, four arms and spinning rotors, an eye. Nuisance drones carry a little ad screen
// (the megacorp, again); security drones are black with a red eye. Meshes are pooled per kind.
const DRONE_ADS = ["BUY NOW", "TRUST US", "CONSUME", "OBEY", "UPGRADE", "LOOK UP"];
function makeDrone(kind) {
  const root = new THREE.Group(), hor = kind === "hornet", sec = kind === "security" || hor;   // a hornet: red all over, no ad, a long sting
  const mat = new THREE.MeshLambertMaterial({ color: hor ? 0xc81e16 : sec ? 0x161616 : 0x8d8d8d });
  root.add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.42), mat));
  const rotors = [];
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.04, 0.05), mat);
    arm.position.set(x * 0.2, 0.03, z * 0.2); arm.rotation.y = Math.atan2(z, x) * -1; root.add(arm);
    const rotor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.01, 0.04), new THREE.MeshBasicMaterial({ color: 0x222222 }));
    rotor.position.set(x * 0.32, 0.09, z * 0.32); root.add(rotor); rotors.push(rotor);
  }
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: COL.red }));
  eye.position.set(0, -0.04, -0.22); root.add(eye);
  if (hor) {
    eye.material = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const sting = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.34, 6), new THREE.MeshBasicMaterial({ color: 0x1a1a1a }));
    sting.rotation.x = -Math.PI / 2; sting.position.set(0, -0.03, -0.38); root.add(sting);
  }
  if (!sec) {
    const c = document.createElement("canvas"); c.width = 128; c.height = 64;
    const ctx = c.getContext("2d"); ctx.fillStyle = "#d9221a"; ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = "#fff"; ctx.font = "900 26px 'Arial Black', sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(DRONE_ADS[Math.floor(Math.random() * DRONE_ADS.length)], 64, 33);
    const ad = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.25), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), side: THREE.DoubleSide }));
    ad.position.set(0, -0.26, 0); root.add(ad);
    const wire = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.12, 0.01), mat); wire.position.y = -0.1; root.add(wire);
  }
  R.scene.add(root);
  return { root, rotors, kind };
}
function updateDrones(st, dt) {
  if (R.droneScene !== R.scene) { R.droneOf = new Map(); R.droneFree = []; R.droneScene = R.scene; }   // a new scene: a fresh pool
  const live = new Set((st.drones || []).filter(d => d.alive));
  for (const [d, m] of R.droneOf) if (!live.has(d)) { m.root.visible = false; R.droneFree.push(m); R.droneOf.delete(d); }
  for (const d of live) {
    let m = R.droneOf.get(d);
    if (!m) {
      const i = R.droneFree.findIndex(x => x.kind === d.kind);
      m = i >= 0 ? R.droneFree.splice(i, 1)[0] : makeDrone(d.kind);
      R.droneOf.set(d, m);
    }
    m.root.visible = true;
    m.root.position.set(d.x, d.y + Math.sin(st.t * 6 + d.ph) * 0.05, d.z);
    m.root.rotation.y = Math.atan2(-d.vx, -d.vz);
    m.root.rotation.x = Math.max(-0.4, Math.min(0.4, -Math.hypot(d.vx, d.vz) * 0.04));
    for (const r of m.rotors) r.rotation.y += dt * 60;
    if (!m.laser) m.laser = laserMesh(R.scene);
    m.laser.visible = d.lockAt > 0 && !!d.lockPt;
    if (m.laser.visible) { beamBetween(m.laser, d, d.lockPt); m.laser.scale.x = m.laser.scale.z = 2.2; }
  }
  for (const m of R.droneFree) if (m.laser) m.laser.visible = false;
}

// --------------------------------------------------------------------------------- long guns
// The rifle (a carbine with a red dot) and the shotgun (box-fed, pump): the same parts updateViewmodel drives
// on the pistol - slide (the rifle's charging handle / the shotgun's pump), mag, trigger, grip, the hands - so
// the drill animations carry over. sightY = the height of the sight line (the dot / the bead), which ADS puts
// at the centre of the screen.
function makeLongGun(kind, withHands) {
  const mats = {};
  const mat = c => mats[c] || (mats[c] = gunMat(c));
  const m = (w, h, d, c, x = 0, y = 0, z = 0, parent) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c)); o.position.set(x, y, z); if (parent) parent.add(o); return o; };
  const BLK = 0x141414, FRM = 0x1e1e1e, LIT = 0x2e2e2e, RED = 0xd9221a;
  // Sprint "vocab" block 4: the marksman rifle and the SMG are built on the rifle; the revolver on its own short frame.
  const rifle = kind === "rifle" || kind === "marksman" || kind === "smg", rev = kind === "revolver", smg = kind === "smg", dmr = kind === "marksman";
  const root = new THREE.Group(), gun = new THREE.Group();
  root.add(gun);
  // Receiver, stock, grip.
  if (rev) m(0.026, 0.04, 0.09, FRM, 0, 0.014, 0.0, gun);                       // a revolver's short frame (the cylinder sits in front of it)
  else {
    m(0.032, 0.042, 0.2, FRM, 0, 0.012, -0.01, gun);
    m(0.03, 0.006, 0.2, LIT, 0, 0.036, -0.01, gun);                                // top rail
  }
  if (!rev) {
    m(0.026, 0.05, smg ? 0.1 : 0.16, rifle ? FRM : 0x2a2a2a, 0, 0.0, smg ? 0.14 : 0.17, gun);        // stock
    m(0.03, 0.06, 0.02, RED, 0, -0.002, smg ? 0.195 : 0.255, gun);                                  // butt pad
  }
  const grip = new THREE.Group(); grip.position.set(0, -0.012, 0.045); grip.rotation.x = -0.3; gun.add(grip);
  m(0.028, 0.09, 0.038, 0x1f1f1f, 0, -0.045, 0, grip);
  const trigger = new THREE.Group(); trigger.position.set(0, -0.012, 0.012); gun.add(trigger);
  m(0.005, 0.02, 0.006, 0x3a3a3a, 0, -0.01, 0, trigger);
  m(0.007, 0.007, 0.05, FRM, 0, -0.03, 0.01, gun);                                 // trigger guard
  // Magazine (red base pad): the rifle's long and canted, the shotgun's a short box.
  const mag = new THREE.Group();
  const magP = new THREE.Group(); magP.position.set(0, -0.01, -0.06); if (rifle) magP.rotation.x = 0.18; gun.add(magP);
  if (rev) {                                                                       // the cylinder is the "magazine": it swings out on a reload
    magP.position.set(0, 0.018, -0.045);
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.045, 6), mat(0x2c2c2c)); cyl.rotation.x = Math.PI / 2; mag.add(cyl);
    m(0.01, 0.01, 0.046, RED, 0, 0.02, 0, mag);
  } else {
    const L = dmr ? 0.07 : smg ? 0.15 : rifle ? 0.11 : 0.075;
    m(0.024, L, rifle ? 0.04 : 0.05, 0x2c2c2c, 0, -L / 2, 0, mag);
    m(0.03, 0.012, rifle ? 0.046 : 0.056, RED, 0, -L - 0.005, 0, mag);
  }
  magP.add(mag);
  let slide, sightY, muzzle, slideZ0, slideK;
  if (rev) {
    m(0.016, 0.016, 0.13, 0x2a2a2a, 0, 0.02, -0.14, gun);                          // barrel
    m(0.02, 0.008, 0.13, FRM, 0, 0.032, -0.14, gun);                               // top strap / rib
    m(0.004, 0.012, 0.006, 0xff5a3a, 0, 0.042, -0.2, gun);                         // front post
    m(0.005, 0.01, 0.008, BLK, -0.007, 0.04, 0.0, gun); m(0.005, 0.01, 0.008, BLK, 0.007, 0.04, 0.0, gun);   // rear notch
    slide = m(0.01, 0.018, 0.012, LIT, 0, 0.038, 0.02, gun);                       // the hammer (cocks back on a shot)
    sightY = 0.042; muzzle = new THREE.Vector3(0, 0.02, -0.21); slideZ0 = 0.02; slideK = 0.4;
  } else if (dmr || smg) {
    m(0.036, 0.04, dmr ? 0.26 : 0.12, BLK, 0, 0.014, dmr ? -0.24 : -0.17, gun);   // handguard
    m(dmr ? 0.015 : 0.03, dmr ? 0.015 : 0.03, dmr ? 0.24 : 0.12, 0x2a2a2a, 0, 0.016, dmr ? -0.48 : -0.29, gun);   // barrel / the SMG's can
    let sy;
    if (dmr) {                                                                     // a scope: a tube with a lens each end
      sy = 0.07;
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.16, 12), mat(BLK)); tube.rotation.x = Math.PI / 2; tube.position.set(0, sy, -0.04); gun.add(tube);
      for (const z of [-0.12, 0.04]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.03, 12), mat(BLK)); b.rotation.x = Math.PI / 2; b.position.set(0, sy, z); gun.add(b); }
      m(0.012, 0.02, 0.012, BLK, 0, sy - 0.024, -0.08, gun); m(0.012, 0.02, 0.012, BLK, 0, sy - 0.024, 0.0, gun);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.017, 12), new THREE.MeshBasicMaterial({ color: 0x5a1010, transparent: true, opacity: 0.35, depthWrite: false })); lens.position.set(0, sy, 0.056); gun.add(lens);
    } else {                                                                       // the SMG: a low red dot
      sy = 0.06;
      for (const [w, h, x, y] of [[0.03, 0.004, 0, sy + 0.015], [0.03, 0.004, 0, sy - 0.015], [0.004, 0.03, 0.013, sy], [0.004, 0.03, -0.013, sy]]) m(w, h, 0.03, BLK, x, y, -0.03, gun);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0028, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2a1a })); dot.position.set(0, sy, -0.045); gun.add(dot);
    }
    slide = m(0.01, 0.01, 0.025, LIT, 0.022, 0.022, 0.03, gun);
    sightY = sy; muzzle = new THREE.Vector3(0, 0.016, dmr ? -0.61 : -0.36); slideZ0 = 0.03; slideK = 1;
  } else if (rifle) {
    m(0.036, 0.04, 0.2, BLK, 0, 0.014, -0.21, gun);                                // handguard
    for (let i = 0; i < 5; i++) m(0.037, 0.008, 0.016, LIT, 0, 0.014, -0.28 + i * 0.035, gun);
    m(0.013, 0.013, 0.15, 0x2a2a2a, 0, 0.016, -0.38, gun);                         // barrel
    m(0.02, 0.02, 0.04, BLK, 0, 0.016, -0.47, gun);                                // flash hider
    // The red dot: a short tube on the rail, open both ends, the dot floating in it.
    const sy = 0.068;
    for (const [w, h, x, y] of [[0.034, 0.005, 0, sy + 0.017], [0.034, 0.005, 0, sy - 0.017], [0.005, 0.034, 0.0145, sy], [0.005, 0.034, -0.0145, sy]]) m(w, h, 0.05, BLK, x, y, -0.03, gun);
    m(0.02, 0.012, 0.04, BLK, 0, sy - 0.024, -0.03, gun);                           // mount
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.003, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2a1a }));
    dot.position.set(0, sy, -0.05); gun.add(dot);
    m(0.03, 0.03, 0.002, 0x3a1010, 0, sy, -0.054, gun).material = new THREE.MeshBasicMaterial({ color: 0xff8070, transparent: true, opacity: 0.12, depthWrite: false });   // the glass, tinted
    slide = m(0.01, 0.01, 0.025, LIT, 0.022, 0.022, 0.03, gun);                    // charging handle, right side
    sightY = sy; muzzle = new THREE.Vector3(0, 0.016, -0.5); slideZ0 = 0.03; slideK = 1;
  } else {
    m(0.022, 0.022, 0.36, 0x2a2a2a, 0, 0.028, -0.28, gun);                         // barrel
    m(0.018, 0.018, 0.26, 0x1a1a1a, 0, 0.004, -0.24, gun);                         // tube under it
    slide = m(0.04, 0.036, 0.12, BLK, 0, 0.006, -0.2, gun);                        // the pump
    for (let i = 0; i < 5; i++) m(0.041, 0.004, 0.006, LIT, 0, 0.006, -0.245 + i * 0.022, slide === null ? gun : gun);
    m(0.006, 0.006, 0.006, 0xff5a3a, 0, 0.042, -0.455, gun);                       // front bead
    m(0.005, 0.012, 0.01, BLK, -0.009, 0.044, 0.03, gun); m(0.005, 0.012, 0.01, BLK, 0.009, 0.044, 0.03, gun);   // rear ghost ring: two ears, open between
    m(0.023, 0.003, 0.01, BLK, 0, 0.037, 0.03, gun);
    sightY = 0.045; muzzle = new THREE.Vector3(0, 0.028, -0.47); slideZ0 = -0.2; slideK = 1.6;
  }
  const out = { root, gun, slide, mag, grip, trigger, sightY, slideZ0, slideK, muzzle, hipZ: rev ? -0.36 : -0.42, adsZ: rev ? -0.22 : -0.24, kind, scope: dmr };
  if (withHands) {
    const GLV = 0x3b3d40, SLV = 0x24262a, KNK = 0x4a4d52;
    const Rh = new THREE.Group(); grip.add(Rh);                                     // shooting hand round the grip
    m(0.012, 0.08, 0.05, GLV, 0.02, -0.05, 0.004, Rh);
    m(0.046, 0.075, 0.02, GLV, 0.004, -0.052, 0.026, Rh);
    for (let i = 0; i < 3; i++) m(0.04, 0.015, 0.013, KNK, -0.002, -0.045 - i * 0.018, -0.026, Rh);
    m(0.06, 0.065, 0.2, SLV, 0.03, -0.16, 0.1, Rh).rotation.x = 1.15;
    m(0.062, 0.03, 0.012, RED, 0.03, -0.095, 0.035, Rh).rotation.x = 1.15;
    const index = m(0.011, 0.011, 0.04, GLV, 0.019, -0.006, -0.008, gun);
    // Support hand under the handguard / on the pump (it rides the pump), the forearm off down-left.
    const S = new THREE.Group(); S.position.set(0, rev ? -0.07 : 0, rifle ? -0.22 : rev ? 0.05 : 0); (rifle || rev ? gun : slide).add(S);   // (a revolver: the support hand cups the grip)
    m(0.05, 0.022, 0.08, GLV, 0, -0.03, 0, S);
    m(0.012, 0.045, 0.07, GLV, -0.024, -0.008, 0, S);
    for (let i = 0; i < 4; i++) m(0.012, 0.04, 0.014, KNK, 0.024, -0.005, -0.025 + i * 0.017, S);
    m(0.06, 0.065, 0.22, SLV, -0.05, -0.12, 0.1, S).rotation.set(1.0, -0.4, 0);
    const sThumb = m(0.011, 0.011, 0.045, GLV, -0.02, 0.03, rifle ? -0.17 : -0.17, gun);
    const left = new THREE.Group();
    m(0.07, 0.03, 0.09, GLV, 0, 0, 0, left);
    for (let i = 0; i < 4; i++) m(0.014, 0.012, 0.04, KNK, -0.025 + i * 0.017, -0.008, -0.06, left);
    m(0.06, 0.065, 0.2, SLV, -0.02, -0.09, 0.09, left).rotation.x = 1.15;
    root.add(left);
    Object.assign(out, { left, index, support: S, sThumb });
  }
  return out;
}

// --------------------------------------------------------------------------------- true/false bridges
// The bridge (a steel deck with red edges that slides out across the gap when earned), the TRUE / FALSE
// plates and the claim's sign hung over the far side on a frame.
function buildBridges(s, course) {
  return (course.bridges || []).map(T => {
    const c = T.closed, w = c.max[0] - c.min[0], h = c.max[1] - c.min[1], d = c.max[2] - c.min[2];
    const deck = new THREE.Group();
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: 0x3a3a3a }));
    slab.castShadow = true; slab.receiveShadow = true; deck.add(slab);
    const along = d > w;
    for (const sgn of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(along ? 0.08 : w, 0.06, along ? d : 0.08), new THREE.MeshBasicMaterial({ color: COL.red }));
      e.position.set(along ? sgn * (w / 2 - 0.04) : 0, h / 2 + 0.03, along ? 0 : sgn * (d / 2 - 0.04)); deck.add(e);
    }
    const mid = { x: (c.min[0] + c.max[0]) / 2, y: (c.min[1] + c.max[1]) / 2, z: (c.min[2] + c.max[2]) / 2 };
    deck.position.set(mid.x, mid.y, mid.z);
    s.add(deck);
    const panel = p => {
      const grp = new THREE.Group();
      grp.position.set(p.x, p.y, p.z); grp.rotation.y = Math.atan2(p.nx, p.nz);
      const body = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.14, p.h + 0.14, 0.2), new THREE.MeshLambertMaterial({ color: 0x262626 }));
      body.position.z = -0.08; body.castShadow = true;
      const canvas = document.createElement("canvas");
      canvas.width = 512; canvas.height = Math.round(512 * p.h / p.w);
      const tex = new THREE.CanvasTexture(canvas); tex.anisotropy = 8;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.h), new THREE.MeshBasicMaterial({ map: tex }));
      face.position.z = 0.025;
      grp.add(body, face);
      s.add(grp);
      return { grp, canvas, tex, key: null };
    };
    const panels = T.panels.map(panel), sign = panel(T.sign);
    // The frame they hang from: two posts beside the landing, a beam across the top (visual only, off the route).
    const P = T.sign, side = { x: -P.nz, z: P.nx }, fm = new THREE.MeshLambertMaterial({ color: 0x2a2a2a });
    for (const sg of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, P.y + 1.3 - T.y, 0.18), fm);
      post.position.set(P.x + side.x * sg * 3.35, (P.y + 1.3 + T.y) / 2, P.z + side.z * sg * 3.35); s.add(post);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(side.x) > 0.5 ? 6.9 : 0.2, 0.2, Math.abs(side.z) > 0.5 ? 6.9 : 0.2), fm);
    beam.position.set(P.x, P.y + 1.3, P.z); s.add(beam);
    return { deck, slab, d, along, panels, sign, out: 0 };
  });
}
function updateBridges(st, dt) {
  if (!R.bridges) return;
  (st.course.bridges || []).forEach((T, b) => {
    const rb = R.bridges[b], ts = st.tfs && st.tfs[b], q = ts && ts.q;
    // The deck: hidden, or sliding out from the near edge.
    if (!T.open) rb.out = 0; else if (rb.out < 1) rb.out = rb.out > 0 ? Math.min(1, rb.out + dt * 2.2) : 1;   // built open (no claims / bot): just there
    rb.deck.visible = rb.out > 0;
    if (rb.out > 0) {
      const k = Math.max(0.02, rb.out), c = T.closed, dir = T.dir || { x: 0, z: 1 };
      rb.deck.scale.set(rb.along ? 1 : k, 1, rb.along ? k : 1);
      const full = { x: (c.min[0] + c.max[0]) / 2, z: (c.min[2] + c.max[2]) / 2 }, L = rb.along ? c.max[2] - c.min[2] : c.max[0] - c.min[0];
      rb.deck.position.x = full.x - dir.x * L * (1 - k) / 2; rb.deck.position.z = full.z - dir.z * L * (1 - k) / 2;
    }
    if (!q) { rb.panels.forEach(p => p.grp.visible = false); rb.sign.grp.visible = false; return; }
    const state = !ts.done ? "live" : ts.ok ? "right" : "wrong";
    ["TRUE", "FALSE"].forEach((word, i) => {
      const right = (i === 0) === q.ok;
      drawPanel(rb.panels[i], state + word, (ctx, W, H) => {
        ctx.fillStyle = state === "live" ? "#1a1a1a" : right ? "#1f5c2c" : "#0b0b0b"; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = state === "live" ? "#f4f4f4" : right ? "#bff5c9" : "#444";
        ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = "900 120px 'Arial Black', sans-serif";
        ctx.fillText(word, W / 2, H / 2 + 6);
      });
    });
    drawPanel(rb.sign, state + "|" + q.prompt, (ctx, W, H) => {
      ctx.fillStyle = "#101010"; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = state === "live" ? "#f2b705" : ts.ok ? "#3fbf5a" : "#d9221a"; ctx.fillRect(0, 0, W, 8);
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.font = "700 18px 'Consolas', monospace";
      ctx.fillText(state === "live" ? "TRUE OR FALSE · FOR THE BRIDGE" : ts.ok ? "RIGHT · BRIDGE OUT" : "WRONG · " + (q.ok ? "TRUE" : "FALSE") + " · " + q.ref.toUpperCase(), W / 2, 24);
      ctx.fillStyle = "#f4f4f4";
      const f = fitText(ctx, q.prompt, W - 40, H - 96, 34, "600 SIZEpx 'Segoe UI', sans-serif");
      const top = 40 + (H - 96) / 2 - (f.lines.length - 1) * f.lh / 2 + 8;
      f.lines.forEach((l, i) => ctx.fillText(l, W / 2, top + i * f.lh));
      ctx.fillStyle = "#ffd24a"; ctx.font = "900 36px 'Arial Black', sans-serif"; ctx.fillText(q.claim, W / 2, H - 30);
    });
  });
}

// ------------------------------------------------------------------------- indoors + enemies
// (user 2026-12-05: halls with ceiling sentries; a mech whose armour plates carry the answers.) enemies.js runs
// them; this draws them. Hall lights are static (merged); everything else is added after the merge: it moves.
// ------------------------------------------------------------------- the security system (bays)
const PROP_KINDS = ["breaker", "screen", "psu", "computer", "barrel"];
const PROP_MATS = {};
const PROP_MAT = c => PROP_MATS[c] || (PROP_MATS[c] = new THREE.MeshLambertMaterial({ color: c, flatShading: true }));
// A component w wide, h tall, its front face at z = 0 (it runs back into -z). `lights`: its status material (one per prop).
function makeProp(kind, w, h) {
  const g = new THREE.Group(), lights = new THREE.MeshBasicMaterial({ color: 0xff3b2a });
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  const B = (bw, bh, bd, c, x, y, z) => add(new THREE.BoxGeometry(bw, bh, bd), typeof c === "number" ? PROP_MAT(c) : c, x, y, z);
  if (kind === "breaker") {          // a grey breaker box: a door, a hazard stripe, two status lights, a handle
    B(w, h, 0.3, 0x6f7377, 0, 0, -0.15);
    B(w * 0.86, h * 0.78, 0.02, 0x868a8e, 0, -h * 0.05, 0.005);
    B(w, 0.08, 0.02, 0xf2b705, 0, h / 2 - 0.06, 0.012);
    for (let k = 0; k < 6; k++) B(w / 14, 0.081, 0.022, 0x1b1b1b, -w / 2 + w / 12 + k * w / 6, h / 2 - 0.06, 0.013);
    B(0.06, 0.06, 0.03, lights, w * 0.32, h * 0.22, 0.02); B(0.06, 0.06, 0.03, lights, w * 0.2, h * 0.22, 0.02);
    B(0.04, h * 0.25, 0.04, 0x2a2a2a, -w * 0.33, -h * 0.05, 0.03);
  } else if (kind === "screen") {    // a monitor on a stand: the screen itself is the status light
    B(w, h, 0.08, 0x1e1e1e, 0, 0, -0.04);
    add(new THREE.PlaneGeometry(w * 0.88, h * 0.8), lights, 0, 0, 0.002);
    for (let k = 1; k < 4; k++) B(w * 0.88, 0.012, 0.004, 0x400806, 0, -h * 0.4 + k * h * 0.2, 0.004);   // scan lines
  } else if (kind === "psu") {       // a power supply cabinet: vents, a status strip, a warning plate
    B(w, h, 0.55, 0x4f5357, 0, 0, -0.275);
    for (let k = 0; k < 4; k++) B(w * 0.7, 0.03, 0.02, 0x222222, 0, -h * 0.3 + k * h * 0.13, 0.008);
    B(w * 0.7, 0.05, 0.02, lights, 0, h * 0.36, 0.008);
    B(w * 0.18, w * 0.18, 0.02, 0xf2b705, w * 0.3, h * 0.2, 0.01);
  } else if (kind === "computer") {  // a server: drive bays, a status bar, vents
    B(w, h, 0.45, 0x2b2e32, 0, 0, -0.225);
    for (let k = 0; k < 3; k++) B(w * 0.8, h * 0.12, 0.02, 0x3c4045, 0, h * 0.25 - k * h * 0.17, 0.008);
    B(w * 0.6, 0.04, 0.02, lights, 0, h * 0.42, 0.01);
    for (let k = 0; k < 5; k++) B(0.03, 0.03, 0.02, lights, -w * 0.3 + k * w * 0.15, -h * 0.38, 0.01);
  } else {                           // an explosive barrel: red, black bands, a glowing hazard band
    const r = w / 2, body = new THREE.CylinderGeometry(r, r, h, 14);
    add(body, PROP_MAT(0xb3261e), 0, 0, -r);
    for (const y of [-h * 0.3, h * 0.3]) add(new THREE.CylinderGeometry(r * 1.02, r * 1.02, 0.05, 14), PROP_MAT(0x1b1b1b), 0, y, -r);
    add(new THREE.CylinderGeometry(r * 1.03, r * 1.03, 0.06, 14), lights, 0, 0, -r);
  }
  return { group: g, lights };
}
// Its state: live (red lights), dead (it tripped the alarm: dark), done (an order part, shot in turn: green), off (bay cleared).
function propState(pp, state, t) {
  const L = pp.prop.lights;
  const c = state === "live" ? (0.75 + 0.25 * Math.sin(t * 6 + pp.grp.position.x)) : 0;
  if (state === "live") L.color.setRGB(c, c * 0.2, c * 0.14);
  else if (state !== pp.state) L.color.setHex(state === "done" ? 0x3fbf5a : state === "off" ? 0x333333 : 0x1a1a1a);
  pp.state = state;
}
// The containment field across a bay's way out: a shimmering red wall between two emitter posts, cables from the bay's components
// to it. Up while the bay's live, it collapses when the bay's cleared (main.js opens its box).
function fieldTexture() {
  const c = document.createElement("canvas"); c.width = 64; c.height = 128;
  const x = c.getContext("2d"); x.fillStyle = "rgba(255,60,40,0.18)"; x.fillRect(0, 0, 64, 128);
  for (let y = 0; y < 128; y += 8) { x.fillStyle = y % 32 ? "rgba(255,80,60,0.35)" : "rgba(255,200,190,0.8)"; x.fillRect(0, y, 64, y % 32 ? 1 : 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function buildFields(s, course) {
  const tex = fieldTexture();
  // The installation's solid pieces (world.js): generators and guard booths.
  for (const bx of course.boxes.filter(b => b.kind === "generator" || b.kind === "booth")) buildInstallation(s, bx, course);
  return (course.barriers || []).map(b => {
    const H = b.h + 1.3;                                    // the wall of light stands taller than its collision
    const len = Math.hypot(b.b.x - b.a.x, b.b.z - b.a.z), mid = { x: (b.a.x + b.b.x) / 2, z: (b.a.z + b.b.z) / 2 };
    const t = tex.clone(); t.needsUpdate = true; t.repeat.set(len / 2, H / 2);
    const mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(len, H), mat);
    wall.position.set(mid.x, b.y + H / 2, mid.z);
    wall.rotation.y = Math.atan2(-(b.b.z - b.a.z), b.b.x - b.a.x);
    s.add(wall);
    // Pylons (Dishonored's wall of light): a dark column, a red core, coil rings that glow, a lamp head up top.
    const glow = new THREE.MeshBasicMaterial({ color: 0xff3b2a });
    const pylon = e => {
      const g = new THREE.Group(); g.position.set(e.x, b.y, e.z);
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.5, H + 0.8, 0.5), PROP_MAT(0x262626)); col.position.y = (H + 0.8) / 2; col.castShadow = true; g.add(col);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.35, 0.9), PROP_MAT(0x3a3a3a)); base.position.y = 0.17; g.add(base);
      const core = new THREE.Mesh(new THREE.BoxGeometry(0.52, H * 0.8, 0.1), glow); core.position.set(0, H * 0.48, 0); g.add(core);
      for (let k = 0; k < 4; k++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.05, 6, 16), glow); r.rotation.x = Math.PI / 2; r.position.y = 1 + k * (H - 1.2) / 3; g.add(r); }
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.42, 0.45, 10), PROP_MAT(0x1e1e1e)); head.position.y = H + 0.9; g.add(head);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), glow); lamp.position.y = H + 1.2; g.add(lamp);
      s.add(g); return g;
    };
    pylon(b.a); pylon(b.b);
    // The wings: the field runs on past the pylons, fainter (so it never reads as an invisible wall), out to its boxes' ends.
    for (const [p0, p1] of b.wings || []) {
      const wl = Math.hypot(p1.x - p0.x, p1.z - p0.z); if (wl < 0.3) continue;
      const wt = tex.clone(); wt.needsUpdate = true; wt.repeat.set(wl / 2, H / 2);
      const wm = new THREE.MeshBasicMaterial({ map: wt, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
      const wing = new THREE.Mesh(new THREE.PlaneGeometry(wl, H), wm);
      // A child of the wall (it collapses with it): its centre and turn in the wall's own frame.
      const local = new THREE.Vector3((p0.x + p1.x) / 2 - wall.position.x, 0, (p0.z + p1.z) / 2 - wall.position.z).applyAxisAngle(new THREE.Vector3(0, 1, 0), -wall.rotation.y);
      wing.position.copy(local); wing.rotation.y = Math.atan2(-(p1.z - p0.z), p1.x - p0.x) - wall.rotation.y;
      wall.add(wing);
    }
    // Arcs between the pylons' tops: a jagged line redrawn a few times a second.
    const arcGeo = new THREE.BufferGeometry(); arcGeo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(3 * 24), 3));
    const arc = new THREE.Line(arcGeo, new THREE.LineBasicMaterial({ color: 0xffd0c8 })); s.add(arc);
    // Conduits: armoured cable runs from each of the bay's components, along the floor, to the nearer pylon.
    const bay = course.positions[b.bay], cmat = PROP_MAT(0x2c2c2c), runs = [];
    for (const pl of bay ? bay.plates : []) {
      const e = Math.hypot(pl.x - b.a.x, pl.z - b.a.z) < Math.hypot(pl.x - b.b.x, pl.z - b.b.z) ? b.a : b.b, y = b.y + 0.06;
      for (const [p0, p1] of [[{ x: pl.x, z: pl.z }, { x: pl.x, z: e.z }], [{ x: pl.x, z: e.z }, { x: e.x, z: e.z }]]) {
        const L = Math.hypot(p1.x - p0.x, p1.z - p0.z); if (L < 0.05) continue;
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, L), cmat);
        m.position.set((p0.x + p1.x) / 2, y, (p0.z + p1.z) / 2); m.rotation.y = Math.atan2(p1.x - p0.x, p1.z - p0.z); s.add(m); runs.push(m);
      }
    }
    return { wall, mat, tex: t, glow, arc, a: b.a, b: b.b, top: b.y + H + 0.2, k: 1, arcT: 0 };
  });
}
// A generator (ribbed housing, glowing coils, a vent) or a guard booth (window, door, alarm lamp, a RESTRICTED board).
function buildInstallation(s, bx, course) {
  const c = { x: (bx.min[0] + bx.max[0]) / 2, z: (bx.min[2] + bx.max[2]) / 2 }, y0 = bx.min[1], w = bx.max[0] - bx.min[0], d = bx.max[2] - bx.min[2], h = bx.max[1] - bx.min[1];
  const g = new THREE.Group(); g.position.set(c.x, y0, c.z); s.add(g);
  const B = (bw, bh, bd, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), typeof mat === "number" ? PROP_MAT(mat) : mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  const glow = new THREE.MeshBasicMaterial({ color: 0xff3b2a });
  if (bx.kind === "generator") {
    B(w, h, d, 0x3d4044, 0, h / 2, 0);
    for (let k = 0; k < 5; k++) B(w + 0.06, 0.06, d + 0.06, 0x24272a, 0, 0.2 + k * (h - 0.35) / 4, 0);   // ribs
    for (const sx of [-1, 1]) { const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, h * 0.7, 10), glow); coil.position.set(sx * w * 0.28, h * 0.45 + 0.05, 0); g.add(coil); }
    B(w * 0.6, 0.1, d * 0.6, 0x1b1b1b, 0, h + 0.05, 0);
    B(0.25, 0.4, 0.25, 0x2a2a2a, w * 0.25, h + 0.25, -d * 0.2);                                          // an exhaust stack
  } else {
    // Which way it looks: toward the bay's box (the nearest one).
    const pos = course.positions.reduce((a, p) => (!a || Math.hypot(p.box.x - c.x, p.box.z - c.z) < Math.hypot(a.box.x - c.x, a.box.z - c.z) ? p : a), null);
    g.rotation.y = pos ? Math.atan2(pos.box.x - c.x, pos.box.z - c.z) : 0;
    const W = Math.min(w, d);
    B(W, h, W, 0x6e7276, 0, h / 2, 0);
    B(W + 0.3, 0.18, W + 0.3, 0x2a2a2a, 0, h + 0.09, 0);                                                  // roof
    B(W * 0.8, 0.55, 0.04, new THREE.MeshBasicMaterial({ color: 0x9fd6ff, transparent: true, opacity: 0.5 }), 0, h * 0.62, W / 2 + 0.01);   // window
    B(0.7, 1.9, 0.04, 0x3a3d40, W * 0.28, 0.95, -W / 2 - 0.01);                                         // door (round the back)
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), glow); lamp.position.set(0, h + 0.3, 0); g.add(lamp);
    B(W * 0.7, 0.32, 0.03, 0xf2b705, 0, h * 0.25, W / 2 + 0.02);                                           // RESTRICTED board
    B(W * 0.62, 0.08, 0.035, 0x1b1b1b, 0, h * 0.25, W / 2 + 0.03);
  }
}
function updateFields(course, dt, now) {
  (R.fields || []).forEach((F, i) => {
    const b = course.barriers[i], up = !b.open;
    F.k = up ? Math.min(1, F.k + dt * 4) : Math.max(0, F.k - dt * 2.5);
    F.wall.visible = F.k > 0.01;
    F.wall.scale.y = F.k; F.wall.position.y = b.y + (b.h + 1.3) * F.k / 2;
    F.mat.opacity = (0.7 + 0.2 * Math.sin(now * 9 + i)) * F.k;
    F.tex.offset.y = (now * 0.6) % 1;
    F.glow.color.setHex(up ? (Math.sin(now * 14 + i) > 0.6 ? 0xffb0a0 : 0xff3b2a) : 0x333333);
    F.arc.visible = up;
    if (up && now - F.arcT > 0.07) {   // a fresh jagged arc between the pylon tops
      F.arcT = now;
      const p = F.arc.geometry.attributes.position.array, n = p.length / 3;
      for (let k = 0; k < n; k++) {
        const u = k / (n - 1), j = k === 0 || k === n - 1 ? 0 : 0.35;
        p[k * 3] = F.a.x + (F.b.x - F.a.x) * u + (Math.random() - 0.5) * j;
        p[k * 3 + 1] = F.top + Math.sin(u * Math.PI) * 0.4 + (Math.random() - 0.5) * j;
        p[k * 3 + 2] = F.a.z + (F.b.z - F.a.z) * u + (Math.random() - 0.5) * j;
      }
      F.arc.geometry.attributes.position.needsUpdate = true;
    }
  });
}
function hallLights(s, course) {   // strip lights under every ceiling (halls, the warehouse)
  const mat = new THREE.MeshBasicMaterial({ color: 0xfbfbf2 });
  for (const h of course.boxes.filter(b => b.kind === "ceiling" && !b.dim)) {
    const lx = h.max[0] - h.min[0], lz = h.max[2] - h.min[2], alongX = lx > lz, len = Math.max(lx, lz), cx = (h.min[0] + h.max[0]) / 2, cz = (h.min[2] + h.max[2]) / 2;
    const wide = Math.min(lx, lz), rows = wide > 20 ? [-7, 0, 7] : [-1.8, 1.8];
    for (let t = -len / 2 + 3; t < len / 2 - 2; t += 5.5) for (const off of rows) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(alongX ? 2.4 : 0.3, 0.06, alongX ? 0.3 : 2.4), mat);
      m.position.set(alongX ? cx + t : cx + off, h.min[1] - 0.04, alongX ? cz + off : cz + t);
      s.add(m);
    }
  }
}

// ---- foes.js (sprint "vocab" block 2). Painted words for TRUE / FALSE plates and shields.
function wordTex(text, bg, fg) {
  const c = document.createElement("canvas"); c.width = 256; c.height = 128;
  const x = c.getContext("2d"); x.fillStyle = bg; x.fillRect(0, 0, 256, 128);
  x.fillStyle = fg; x.font = "900 58px 'Arial Black', sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(text, 128, 68);
  return new THREE.CanvasTexture(c);
}
// Sprint "vocab" block 3: the warehouses' own dressing. Server hall: a dim ceiling, blinking LED strips on the racks, red
// emergency strips. Foundry: the molten metal (a glowing surface + light) and its heat haze glow.
function buildHalls2(s, course) {
  const out = { leds: [] };
  const ledMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  for (const b of course.boxes.filter(b => b.kind === "shelf" && b.rack)) {
    const lx = b.max[0] - b.min[0], lz = b.max[2] - b.min[2], alongX = lx > lz, n = Math.floor(Math.max(lx, lz) / 0.35);
    const g = new THREE.BufferGeometry(), pos = [], col = [];
    for (const face of [-1, 1]) for (let row = 0; row < 5; row++) for (let k = 0; k < n; k++) {
      if (Math.random() < 0.45) continue;
      const t = (k + 0.5) / n, yy = b.min[1] + 0.35 + row * 0.42, c = Math.random() < 0.2 ? [1, 0.15, 0.1] : Math.random() < 0.5 ? [0.2, 1, 0.4] : [0.3, 0.6, 1];
      const x = alongX ? b.min[0] + lx * t : face < 0 ? b.min[0] - 0.01 : b.max[0] + 0.01, z = alongX ? (face < 0 ? b.min[2] - 0.01 : b.max[2] + 0.01) : b.min[2] + lz * t;
      const w = 0.05, quad = alongX ? [[x - w, yy - w, z], [x + w, yy - w, z], [x + w, yy + w, z], [x - w, yy + w, z]] : [[x, yy - w, z - w], [x, yy - w, z + w], [x, yy + w, z + w], [x, yy + w, z - w]];
      for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...quad[i]); col.push(...c); }
    }
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    const m = new THREE.Mesh(g, ledMat.clone()); m.material.side = THREE.DoubleSide;
    const grp = new THREE.Group(); grp.add(m); s.add(grp); out.leds.push(m);   // (in a group: mergeStatic would drop the vertex colours)
  }
  const red = new THREE.MeshBasicMaterial({ color: 0xff2a1a });
  for (const h of course.boxes.filter(b => b.kind === "ceiling" && b.dim)) {
    const lx = h.max[0] - h.min[0], lz = h.max[2] - h.min[2], alongX = lx > lz;
    for (const off of [-0.42, 0.42]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(alongX ? lx * 0.9 : 0.12, 0.05, alongX ? 0.12 : lz * 0.9), red);
      m.position.set(alongX ? (h.min[0] + h.max[0]) / 2 : h.min[0] + lx * (0.5 + off), h.min[1] - 0.04, alongX ? h.min[2] + lz * (0.5 + off) : (h.min[2] + h.max[2]) / 2); s.add(m);
    }
  }
  const lavaMat = new THREE.MeshBasicMaterial({ color: 0xff6a1a });
  for (const b of course.boxes.filter(b => b.kind === "lava")) {
    const lx = b.max[0] - b.min[0], lz = b.max[2] - b.min[2];
    const m = new THREE.Mesh(new THREE.PlaneGeometry(lx, lz), lavaMat); m.rotation.x = -Math.PI / 2; m.position.set((b.min[0] + b.max[0]) / 2, b.max[1] + 0.02, (b.min[2] + b.max[2]) / 2); s.add(m);
    const L = new THREE.PointLight(0xff5a1a, 1.6, 22, 1.6); L.position.set((b.min[0] + b.max[0]) / 2, b.max[1] + 1.5, (b.min[2] + b.max[2]) / 2); s.add(L);
  }
  return out;
}
function buildFoes(s, course) {
  const dark = new THREE.MeshLambertMaterial({ color: 0x1c1c1c, flatShading: true }), grey = new THREE.MeshLambertMaterial({ color: 0x6a6a6a });
  const beamM = () => new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
  const words = ["TRUE", "FALSE"].map(w => ({ live: new THREE.MeshBasicMaterial({ map: wordTex(w, "#d9221a", "#ffffff") }), dead: new THREE.MeshBasicMaterial({ map: wordTex(w, "#2a2a2a", "#555555") }) }));
  return (course.foes || []).map(f => {
    const root = new THREE.Group(); s.add(root);
    const o = { root, kind: f.kind };
    if (f.kind === "grid") {
      const ax = Math.abs(f.d.x) > 0.5, mk = (y0, y1) => {
        const g = new THREE.Group();
        // Visible from a run (user 2026-12-09: "the lasers are not visible enough"): five thick beams, each with a soft glow round
        // it, and a red haze filling the band between them, so the band reads as a wall.
        for (let k = 0; k < 5; k++) {
          const yy = f.y + y0 + (y1 - y0) * k / 4;
          const b = new THREE.Mesh(new THREE.BoxGeometry(ax ? 0.07 : f.w, 0.07, ax ? f.w : 0.07), beamM()); b.position.set(f.x, yy, f.z); g.add(b);
          const gl = new THREE.Mesh(new THREE.BoxGeometry(ax ? 0.22 : f.w, 0.22, ax ? f.w : 0.22), new THREE.MeshBasicMaterial({ color: 0xff3a1a, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }));
          gl.position.copy(b.position); g.add(gl);
        }
        const haze = new THREE.Mesh(new THREE.PlaneGeometry(f.w, y1 - y0), new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide }));
        haze.position.set(f.x, f.y + (y0 + y1) / 2, f.z); if (ax) haze.rotation.y = Math.PI / 2; g.add(haze);
        root.add(g); return g;
      };
      o.low = mk(0.15, 0.85); o.high = mk(1.1, 2.7);
      o.plates = f.panels.map((p, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.h), words[k].live); m.position.set(p.x, p.y, p.z); m.rotation.y = Math.atan2(p.nx, p.nz); root.add(m); return m; });
      o.words = words;
    } else if (f.kind === "shield") {
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 8), dark); root.add(body);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.05, 6, 20), grey); ring.rotation.x = Math.PI / 2; root.add(ring);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: COL.red })); eye.position.set(0, 0, -0.36); root.add(eye);
      o.halves = [1, -1].map((sx, k) => {                                          // local +x = your left as you face it: TRUE there
        const m = new THREE.Mesh(new THREE.CircleGeometry(0.5, 6), words[k].live.clone()); m.material.transparent = true; m.material.opacity = 0.9;
        m.position.set(sx * 0.42, 0, -0.55); m.rotation.y = Math.PI; root.add(m); return m;   // its face to -z (to you), not mirrored
      });
      o.words = words; o.laser = laserMesh(s);
    } else if (f.kind === "rusher") {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.9), dark); body.position.y = 0.6; root.add(body);
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 0.05), new THREE.MeshBasicMaterial({ color: COL.red })); eye.position.set(0, 0.68, -0.46); root.add(eye);
      o.legs = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => { const l = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.08), grey); l.position.set(x * 0.3, 0.25, z * 0.35); root.add(l); return l; });
    } else {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.35, 0.9), dark); root.add(body);
      const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.6), grey); barrel.position.set(0, -0.2, -0.8); root.add(barrel);
      for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.03, 12), grey); r.position.set(x * 0.6, 0.15, z * 0.6); root.add(r); }
      o.glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture(), color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
      o.glint.position.set(0, -0.2, -1.65); o.glint.scale.set(3, 3, 1); root.add(o.glint);
      // Seen from the roof (user 2026-12-09: "I can't see it. You just shoot the line"): twice the size, red running lights, a
      // red eye on its front that always glows.
      root.scale.setScalar(f.kind === "escort" ? 1.25 : 2.1);
      const red = new THREE.MeshBasicMaterial({ color: COL.red });
      for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), red); l.position.set(x * 0.6, 0.22, z * 0.6); root.add(l); }
      const eyeM = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.04), red); eyeM.position.set(0, 0.02, -0.47); root.add(eyeM);
      const beacon = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture(), color: 0xff3a2a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 }));
      beacon.position.set(0, 0.1, 0); beacon.scale.set(2.4, 2.4, 1); root.add(beacon);
      o.laser = laserMesh(s);
    }
    return o;
  });
}
function updateFoes(st, dt) {
  if (!R.foeMeshes || !st.foes) return;
  st.foes.forEach((F, i) => {
    const o = R.foeMeshes[i];
    if (!o) return;
    if (F.kind === "grid") {
      const band = F.on ? gridBand(st.t) : null;
      o.low.visible = band === "low"; o.high.visible = band === "high";
      const lock = st.t < F.lockUntil;
      o.plates.forEach((m, k) => { m.material = F.on && !F.dead[k] && !lock ? o.words[k].live : o.words[k].dead; });
      return;
    }
    o.root.visible = F.alive;
    if (o.laser) o.laser.visible = false;
    if (!F.alive) return;
    const at = foeAt(F);
    o.root.position.set(at.x, F.kind === "rusher" ? F.y + Math.abs(Math.sin(F.step * 3)) * 0.06 : at.y, at.z);
    if (F.kind === "rusher") {
      if (Math.hypot(F.vx, F.vz) > 0.3) o.root.rotation.y = Math.atan2(-F.vx, -F.vz);
      o.legs.forEach((l, k) => { l.rotation.x = Math.sin(F.step * 3 + (k % 2) * Math.PI) * 0.6; });
      return;
    }
    if (F.kind === "shield") {
      o.root.rotation.y = Math.atan2(-F.face.x, -F.face.z);   // its front (local -z, the shield) turned to you (foes.js)
      o.halves.forEach((m, k) => { m.visible = F.shield; m.material.map = (F.dead[k] ? o.words[k].dead : o.words[k].live).map; });
    } else if (G.pl) {
      o.root.lookAt(G.pl.pos.x, at.y, G.pl.pos.z); o.root.rotateY(Math.PI);
      o.glint.material.opacity = F.charge > 0 || F.lockAt > 0 ? 0.5 + 0.5 * Math.sin(st.t * 30) : 0;
    }
    const locked = F.lockAt > 0 && F.lockPt;
    if (locked || (F.sees && F.aim && F.charge > 0)) {
      o.laser.visible = true;
      o.laser.material.opacity = locked ? 1 : 0.25;
      const to = locked ? F.lockPt : F.aim;
      beamBetween(o.laser, at, locked ? { x: at.x + (to.x - at.x) * 1.3, y: at.y + (to.y - at.y) * 1.3, z: at.z + (to.z - at.z) * 1.3 } : to);
      o.laser.scale.x = o.laser.scale.z = locked ? 2.6 : 1;
    }
  });
}
function beamBetween(mesh, a, b) {
  const from = new THREE.Vector3(a.x, a.y, a.z), to = new THREE.Vector3(b.x, b.y, b.z), len = from.distanceTo(to);
  if (len < 0.01) { mesh.visible = false; return; }
  mesh.position.copy(from).add(to).multiplyScalar(0.5);
  mesh.scale.set(1, len, 1);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize());
}
function laserMesh(s) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 6, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0.6, depthWrite: false }));
  m.visible = false; s.add(m);
  return m;
}

// A ceiling sentry: a mount, a dark ball, a barrel + red eye on a turret that turns to its aim.
function makeSentry(s, S) {
  const root = new THREE.Group();
  root.position.set(S.x, S.y, S.z);
  const dark = new THREE.MeshLambertMaterial({ color: 0x1e1e1e, flatShading: true });
  const mount = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.5, 8), dark); mount.position.y = 0.3;
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.06, 12), dark); plate.position.y = 0.5;
  const turret = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 8), dark); ball.castShadow = true;
  const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.6), new THREE.MeshLambertMaterial({ color: 0x3a3a3a })); barrel.position.set(0, -0.08, 0.5);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x5a0d08 });
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), eyeMat); eye.position.set(0, 0.08, 0.34);
  turret.add(ball, barrel, eye);
  root.add(mount, plate, turret);
  s.add(root);
  return { root, turret, eyeMat, laser: laserMesh(s), sweep: Math.random() * 6 };
}

// The mech (rebuilt 2026-12-07: "big arms and legs (good targets) and smaller body, and rig it to move"): a small dark torso
// and head with a red visor, and four big limbs, each two bones (upper + lower) of dark frame inside red ARMOUR shells - the
// armour is the target (its answer is an AR tag); shot off, the shells go and the bare frame stays. Posed every frame from
// enemies.js mechRigLocal, so the drawing and the hit test agree. Root: its floor point, turned to its yaw; children are in its
// frame with three's -z as its front.
function makeMech(s) {
  const root = new THREE.Group();
  const dark = new THREE.MeshLambertMaterial({ color: 0x202020, flatShading: true });
  const mid = new THREE.MeshLambertMaterial({ color: 0x383838, flatShading: true });
  const box = (w, h, d, mat, y = 0, z = 0, x = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); const m = new THREE.Mesh(g, mat); m.castShadow = true; return m; };
  const body = new THREE.Group(); root.add(body);
  body.add(box(1.5, 1.25, 1.15, dark, 0.15));                 // chest (small)
  body.add(box(1.1, 0.55, 0.95, mid, -0.85));                 // waist
  body.add(box(1.0, 0.35, 0.9, mid, 0.85, 0.05));             // collar
  for (const sx of [1, -1]) body.add(box(0.7, 0.7, 0.9, mid, 0.55, 0, sx * 1.05));   // shoulder joints
  const head = new THREE.Group(); root.add(head);
  head.add(box(0.75, 0.55, 0.8, mid));
  const visorMat = new THREE.MeshBasicMaterial({ color: COL.red });
  head.add(box(0.62, 0.13, 0.04, visorMat, 0.04, -0.41));
  const pelvis = box(1.7, 0.45, 0.9, mid); root.add(pelvis);
  // A bone: a group whose +y runs from its joint to the next (scaled to length in pose); frame inside, armour shell round it.
  const bone = (len, frameW, shellW, shellD, armourMat, extra) => {
    const g = new THREE.Group(); root.add(g);
    g.add(box(frameW, len, frameW, dark, len / 2));
    const shell = box(shellW, len * 0.82, shellD, armourMat, len / 2); g.add(shell);
    if (extra) extra(g, len);
    return { g, shell, len };
  };
  const K = MECH_RIG;
  const limbs = MECH_PARTS.map((P, part) => {
    const armour = new THREE.MeshLambertMaterial({ color: COL.red, flatShading: true });
    let upper, lower, end = null;
    if (P.limb === "arm") {
      upper = bone(K.upper, 0.4, K.armR[0] * 2, K.armR[0] * 1.9, armour);
      lower = bone(K.fore, 0.45, K.armR[1] * 2, K.armR[1] * 2.05, armour, (g, len) => {
        g.add(box(0.95, 0.5, 0.95, dark, len + 0.18));        // the fist
        if (part === 1) { const gun = new THREE.Group(); gun.add(box(0.28, 1.6, 0.28, mid, len + 0.4, 0.45)); gun.add(box(0.42, 0.5, 0.42, mid, len - 0.3, 0.45)); g.add(gun); g.userData.gun = gun; }   // the gun along the forearm
      });
    } else {
      upper = bone(K.thigh, 0.5, K.legR[0] * 2, K.legR[0] * 2, armour);
      lower = bone(K.shin, 0.45, K.legR[1] * 2, K.legR[1] * 2.1, armour);
      end = box(0.95, 0.32, 1.7, dark, 0.16, -0.25); root.add(end);   // the foot
    }
    const joint = box(0.62, 0.62, 0.62, mid); root.add(joint);     // elbow / knee
    return { upper, lower, end, joint, armour, part };
  });
  // Sprint "vocab" block 3 variants: the Bulwark's slab shield (its frame: in front, three's -z), hidden unless it has one.
  const shield = new THREE.Group(), S = BULWARK_SHIELD;
  // An energy pane (sprint "tour": see the answers through it), a bright frame, and its core in the middle (shoot it).
  const paneM = new THREE.MeshBasicMaterial({ color: 0xff3a2a, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(2 * S.x, S.y1 - S.y0), paneM); pane.position.set(0, (S.y0 + S.y1) / 2, -(S.z0 + S.z1) / 2); shield.add(pane);
  const edgeM = new THREE.MeshBasicMaterial({ color: 0xff5a40 }), zc = -(S.z0 + S.z1) / 2;
  for (const y of [S.y0, S.y1]) shield.add(box(2 * S.x, 0.08, 0.08, edgeM, y, zc));
  for (const x of [-S.x, S.x]) { const e = box(0.08, S.y1 - S.y0, 0.08, edgeM, (S.y0 + S.y1) / 2, zc); e.position.x = x; shield.add(e); }
  for (let k = 1; k < 4; k++) shield.add(box(2 * S.x, 0.025, 0.02, paneM, S.y0 + (S.y1 - S.y0) * k / 4, zc));   // scan lines
  const core = new THREE.Mesh(new THREE.SphereGeometry(BULWARK_CORE.r * 0.8, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffe0d0 }));
  core.position.set(0, BULWARK_CORE.y, -S.z1); shield.add(core);
  const coreGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture(), color: 0xff4a30, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9 }));
  coreGlow.position.copy(core.position); coreGlow.scale.set(2.2, 2.2, 1); shield.add(coreGlow);
  shield.userData = { paneM, core, coreGlow };
  shield.visible = false; root.add(shield);
  s.add(root);
  return { root, body, head, pelvis, limbs, visorMat, shield, laser: laserMesh(s), plates: [] };
}
const _up3 = new THREE.Vector3(0, 1, 0), _v3a = new THREE.Vector3(), _v3b = new THREE.Vector3();
// Its frame (x right, y up, z front) -> three's local (x, y, -z).
function poseBone(b, from, to) {
  _v3a.set(from.x, from.y, -from.z); _v3b.set(to.x - from.x, to.y - from.y, -(to.z - from.z));
  const l = _v3b.length() || 1;
  b.g.position.copy(_v3a);
  b.g.scale.y = l / b.len;                                   // (the Spider's limbs stretch; a mech's bones keep their length)
  b.g.quaternion.setFromUnitVectors(_up3, _v3b.multiplyScalar(1 / l));
}
function poseMech(M, ms) {
  const L = mechRigLocal(ms), v = ms.m.variant;
  if (M.variant !== v) {                                     // once: dress it for its variant
    M.variant = v;
    if (v === "spider") { M.body.scale.set(1.5, 0.55, 2.2); M.pelvis.visible = false; M.head.scale.set(1.3, 0.9, 1.3); }
    const gun = M.limbs[1].lower.g.userData.gun; if (gun) gun.visible = v !== "spider";
  }
  M.shield.visible = bulwarkShieldUp(ms);
  if (M.shield.visible) { const u = M.shield.userData, t = performance.now() / 1000; u.paneM.opacity = 0.13 + 0.05 * Math.sin(t * 7); u.coreGlow.scale.setScalar(1.9 + 0.5 * Math.sin(t * 9)); }
  M.body.position.set(L.chest.x, L.chest.y, -L.chest.z);
  M.body.rotation.x = (ms.staggerK || 0) * 0.35 - (ms.moveK || 0) * 0.08;
  M.head.position.set(L.head.x, L.head.y, -L.head.z);
  M.pelvis.position.set(0, L.hipY, 0);
  M.limbs.forEach((lb, part) => {
    const arm = MECH_PARTS[part].limb === "arm", J = arm ? L.arms[part] : L.legs[part - 2];
    const a = arm ? J.sh : J.hip, k = arm ? J.elbow : J.knee, e = arm ? J.hand : J.foot;
    poseBone(lb.upper, a, k); poseBone(lb.lower, k, e);
    lb.joint.position.set(k.x, k.y, -k.z);
    if (lb.end) lb.end.position.set(e.x, Math.max(0, e.y - 0.2), -e.z);
  });
}
function buildEnemies(s, course) {
  R.sentries = (course.sentries || []).map(S => makeSentry(s, S));
  R.mechs = (course.mechs || []).map(m => {
    const M = makeMech(s);
    M.root.position.set(m.home.x, m.y, m.home.z);
    const c = m.closed || m.door, w = c.max[0] - c.min[0], h = c.max[1] - c.min[1], d = c.max[2] - c.min[2];
    const door = new THREE.Group();
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: 0x2e2e2e })); slab.castShadow = true;
    door.add(slab);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(w > d ? w + 0.02 : d + 0.02, 0.18, (w > d ? d : w) + 0.02), new THREE.MeshBasicMaterial({ color: COL.red }));
    if (w <= d) stripe.rotation.y = Math.PI / 2;
    door.add(stripe);
    door.position.set((c.min[0] + c.max[0]) / 2, (c.min[1] + c.max[1]) / 2, (c.min[2] + c.max[2]) / 2);
    s.add(door);
    let entry = null;
    if (m.entryClosed) {   // the way in: a shutter that drops when it wakes
      const e = m.entryClosed, ew = Math.max(e.max[0] - e.min[0], e.max[2] - e.min[2]), eh = e.max[1] - e.min[1], ed = Math.min(e.max[0] - e.min[0], e.max[2] - e.min[2]);
      entry = new THREE.Group();
      entry.add(new THREE.Mesh(new THREE.BoxGeometry(ew, eh, ed), new THREE.MeshLambertMaterial({ color: 0x3a3a3a })));
      entry.add(slatsMesh(ew, ed + 0.04, eh));
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(ew + 0.02, 0.18, ed + 0.02), new THREE.MeshBasicMaterial({ color: COL.red })); entry.add(stripe);
      entry.rotation.y = (e.max[0] - e.min[0]) > (e.max[2] - e.min[2]) ? 0 : Math.PI / 2;
      entry.position.set((e.min[0] + e.max[0]) / 2, (e.min[1] + e.max[1]) / 2, (e.min[2] + e.max[2]) / 2);
      entry.visible = false; s.add(entry);
    }
    // The one-mag guns up on the gantry (and the block), leaning on the wall / lying ready.
    const racks = mechRacks(m).map(k => {
      const g = mergeGun(makeLongGun(k.kind || "rifle", false));
      if (g.mag) g.mag.visible = true;
      g.root.scale.setScalar(1.6);
      g.root.position.set(k.x, k.y + 0.45, k.z);
      g.root.rotation.set(0, Math.atan2(k.out.z, -k.out.x), -1.2);
      s.add(g.root);
      return g;
    });
    const rack = racks[0] || null;
    return Object.assign(M, { rack, racks, door, h, rise: m.open ? 1 : 0, entry, eh: m.entryClosed ? m.entryClosed.max[1] - m.entryClosed.min[1] : 0, drop: 0 });
  });
  R.bolts = []; R.boltFree = [];
  R.foeScene = s;
  // Checkpoints: hologram frames (two posts and a lintel), all in one mesh; a frame's vertices recoloured when it's taken.
  {
    const ks = course.checkpoints || [], pos = [], idx = [];
    ks.forEach((k, i) => {
      const u = { x: k.d.z, z: -k.d.x }, hw = Math.min(k.w, 9) / 2, H = 3.1, t = 0.07;
      const bar = (a0, b0, y0, y1) => {   // a thin box from lateral a0..b0, height y0..y1, in the frame's plane
        const g = new THREE.BoxGeometry(b0 - a0, y1 - y0, t).toNonIndexed();
        g.rotateY(Math.atan2(k.d.x, k.d.z));
        const m = (a0 + b0) / 2;
        g.translate(k.x + u.x * m, k.y + (y0 + y1) / 2, k.z + u.z * m);
        const p = g.attributes.position.array;
        for (let j = 0; j < p.length; j++) pos.push(p[j]);
        for (let j = 0; j < p.length / 3; j++) idx.push(i);
      };
      bar(-hw, -hw + t, 0, H); bar(hw - t, hw, 0, H); bar(-hw, hw, H - t, H);
      bar(-hw, hw, 0.02, 0.06);   // a line on the floor
    });
    if (pos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      const col = new Float32Array(pos.length);
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.6, depthWrite: false }));
      s.add(m);
      R.cps = { mesh: m, col, idx, shown: null };
    } else R.cps = null;
  }
  // Pick-the-door (a hall's cross-room): a label over each doorway, a shutter that drops when a wrong one slams,
  // and the question hung from the ceiling as you come out of the corridor.
  const panelAt = (p, s2, depth = 0.12) => {
    const grp = new THREE.Group();
    grp.position.set(p.x, p.y, p.z); grp.rotation.y = Math.atan2(p.nx != null ? p.nx : p.n.x, p.nz != null ? p.nz : p.n.z);
    const back = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.12, p.h + 0.12, depth), new THREE.MeshLambertMaterial({ color: 0x1b1b1b }));
    back.position.z = -depth / 2;
    const canvas = document.createElement("canvas"); canvas.width = 512; canvas.height = Math.round(512 * p.h / p.w);
    const tex = new THREE.CanvasTexture(canvas); tex.anisotropy = 8;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.h), new THREE.MeshBasicMaterial({ map: tex }));
    face.position.z = 0.01;
    grp.add(back, face); s2.add(grp);
    return { grp, canvas, tex, key: null };
  };
  R.choices = (course.choices || []).map(ch => ({
    doors: ch.doors.map(d => {
      const c = d.closed, w = Math.max(c.max[0] - c.min[0], c.max[2] - c.min[2]), h = c.max[1] - c.min[1], dp = Math.min(c.max[0] - c.min[0], c.max[2] - c.min[2]);
      const shut = new THREE.Group();
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w, h, dp), new THREE.MeshLambertMaterial({ color: 0x4a4a4a })); shut.add(slab);
      shut.add(slatsMesh(w, dp + 0.04, h));
      shut.position.set((c.min[0] + c.max[0]) / 2, (c.min[1] + c.max[1]) / 2, (c.min[2] + c.max[2]) / 2);
      shut.rotation.y = Math.atan2(d.n.x, d.n.z);
      shut.visible = false; s.add(shut);
      return { shut, h, cy: (c.min[1] + c.max[1]) / 2, slam: 0, label: panelAt(d.label, s) };
    }),
    sign: panelAt(ch.sign, s, 0.18),
  }));
}

function updateEnemies(st, pl, dt) {
  if (!R.sentries || R.foeScene !== R.scene) return;
  // Sentries: turn to the aim (or sweep), eye and laser brighten as the shot charges.
  (st.sentries || []).forEach((S, i) => {
    const rs = R.sentries[i];
    if (!rs) return;
    rs.root.visible = S.alive;
    rs.laser.visible = false;
    if (!S.alive) return;
    if (S.aim) rs.turret.lookAt(S.aim.x, S.aim.y, S.aim.z);
    else { rs.sweep += dt * 0.6; rs.turret.rotation.set(0.5, Math.sin(rs.sweep) * 1.2, 0); }
    const k = S.charge / CFG.SENTRY_CHARGE;
    rs.eyeMat.color.setHex(S.sees ? (k > 0 ? 0xff2a1a : 0xc0201a) : 0x5a0d08);
    // Tracking: a thin, dim laser that trails you. Locked: it holds still on the spot it will hit, bright and thick.
    const locked = S.lockAt > 0 && S.lockPt;
    if (locked || (S.sees && S.aim && S.charge > 0)) {
      rs.laser.visible = true;
      rs.laser.material.opacity = locked ? 1 : 0.2 + 0.4 * Math.min(1, k);
      const from = { x: S.s.x, y: S.s.y - 0.1, z: S.s.z }, to = locked ? S.lockPt : S.aim;
      beamBetween(rs.laser, from, locked ? { x: from.x + (to.x - from.x) * 1.6, y: from.y + (to.y - from.y) * 1.6, z: from.z + (to.z - from.z) * 1.6 } : to);
      rs.laser.scale.x = rs.laser.scale.z = locked ? 2.6 : 1;
      if (locked) rs.eyeMat.color.setHex(0xffffff);
    }
  });
  // Mechs: walk, face you, kneel; the plates show the round's answers.
  (st.mechs || []).forEach((ms, i) => {
    const M = R.mechs[i], m = ms.m;
    if (!M) return;
    if (M.apart) M.laser.visible = false;
    M.root.position.set(ms.pos.x, ms.y == null ? m.y : ms.y, ms.pos.z);
    M.root.rotation.order = "YXZ";                       // pitch in its own frame (the Spider on a wall: wallK)
    M.root.rotation.set((ms.phase === "dead" ? Math.min(0.35, (ms.kneel - 1) * 1.4) : 0) + (ms.wallK || 0) * Math.PI / 2, ms.yaw, (ms.ceilK || 0) * Math.PI);   // (ceilK: hung upside down, enemies.js mechToWorld)
    if (!M.apart) poseMech(M, ms);
    if (ms.phase === "fight" && Math.sign(Math.sin(ms.walk * 2.4)) !== M.lastStep) { M.lastStep = Math.sign(Math.sin(ms.walk * 2.4)); if (Math.hypot(pl.pos.x - ms.pos.x, pl.pos.z - ms.pos.z) < 45) SFX.mechStomp(); }
    M.visorMat.color.setHex(ms.phase === "dead" ? 0x1a1a1a : st.t < ms.stagger ? 0xffffff : COL.red);
    const q = ms.phase === "fight" ? ms.q : null, locked = st.t < ms.lockUntil;
    // Its armour: red while it's a live answer, dark red while locked, grey on a wrong one; shot off (or kneeling), gone to the frame.
    M.limbs.forEach((lb, part) => {
      const on = ms.parts[part] && ms.phase === "fight";
      lb.upper.shell.visible = lb.lower.shell.visible = on || ms.phase === "idle";
      lb.armour.color.setHex(ms.dead[part] ? COL.deadPlate : locked ? 0x5c1410 : COL.red);
    });
    const mLocked = ms.phase === "fight" && (ms.lockAt > 0 || ms.volley > 0) && ms.lockPt;
    M.laser.visible = ms.phase === "fight" && (ms.tell > 0 || !!mLocked);
    if (M.laser.visible) {
      const mz = mechMuzzle(ms);
      if (mLocked) { const t = ms.lockPt; M.laser.material.opacity = 1; beamBetween(M.laser, mz, { x: mz.x + (t.x - mz.x) * 1.6, y: mz.y + (t.y - mz.y) * 1.6, z: mz.z + (t.z - mz.z) * 1.6 }); M.laser.scale.x = M.laser.scale.z = 2.6; }
      else { M.laser.material.opacity = 0.2 + 0.4 * Math.min(1, 1 - (ms.tell - st.t) / CFG.MECH_TELL); beamBetween(M.laser, mz, { x: pl.pos.x, y: pl.pos.y + pl.h - 0.25, z: pl.pos.z }); M.laser.scale.x = M.laser.scale.z = 1; }
    }
    (M.racks || []).forEach((g, j) => { g.root.visible = !(ms.taken || [])[j] && ms.phase !== "dead"; });
    // Its way in: drops fast when it wakes, rolls back up when it's down.
    if (M.entry) {
      M.drop = m.entryShut ? Math.min(1, M.drop + dt * 6) : Math.max(0, M.drop - dt * 1.2);
      M.entry.visible = M.drop > 0;
      const c = m.entryClosed; M.entry.position.y = (c.min[1] + c.max[1]) / 2 + M.eh * (1 - M.drop);
    }
    // Its door: shut, or sliding down into the roof once it's down.
    if (m.open && M.rise < 1) M.rise = Math.min(1, Math.max(M.rise, 0.001) + dt * 0.9);
    if (!m.open) M.rise = 0;
    M.door.visible = M.rise < 1;
    const c = m.closed;
    M.door.position.y = (c.min[1] + c.max[1]) / 2 - M.h * M.rise;
  });
  // Pick-the-door: labels show the answers (a slammed one goes dark), shutters drop, the hung sign asks.
  (st.course.choices || []).forEach((ch, ci) => {
    const rc = R.choices && R.choices[ci], cs = st.choices && st.choices[ci];
    if (!rc || !cs) return;
    const q = choiceQuestion(st, ci);
    ch.doors.forEach((d, i) => {
      const rd = rc.doors[i], text = "", state = cs.slammed[i] ? "shut" : cs.done ? (q && q.options[i].ok ? "ok" : "off") : "live";
      drawPanel(rd.label, state + "|" + text, (ctx, W, H) => {
        ctx.fillStyle = state === "shut" ? "#2a2a2a" : state === "ok" ? "#1f6b33" : state === "off" ? "#3a3a3a" : "#f6f6f6"; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = "#d9221a"; if (state === "live") ctx.fillRect(0, 0, W, 8);
        ctx.fillStyle = state === "live" ? "#1b1b1b" : state === "ok" ? "#fff" : "#888";
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        const f = fitText(ctx, text, W - 30, H - 20, 70, "900 SIZEpx 'Arial Black', 'Segoe UI', sans-serif");
        const top = H / 2 + 4 - (f.lines.length - 1) * f.lh / 2;
        f.lines.forEach((l, k) => ctx.fillText(l, W / 2, top + k * f.lh));
      });
      if (d.shut && rd.slam < 1) rd.slam = Math.min(1, Math.max(rd.slam, 0.001) + dt * 7);
      if (!d.shut) rd.slam = 0;
      rd.shut.visible = rd.slam > 0;
      rd.shut.position.y = rd.cy + rd.h * (1 - rd.slam);
    });
    const head = cs.done ? "THROUGH" : "PICK THE DOOR" + (q && q.sub ? " · " + q.sub.toUpperCase() : ""), body = cs.done ? "" : q ? q.prompt : "";
    drawPanel(rc.sign, head + "|" + body, (ctx, W, H) => {
      ctx.fillStyle = "#101010"; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = cs.done ? "#3fbf5a" : "#d9221a"; ctx.fillRect(0, 0, W, 8);
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.font = "700 18px 'Consolas', monospace"; ctx.fillText(head, W / 2, 24);
      ctx.fillStyle = "#f4f4f4";
      const f = fitText(ctx, body, W - 30, H - 46, 34, "700 SIZEpx 'Segoe UI', sans-serif");
      const top = 40 + (H - 40) / 2 - (f.lines.length - 1) * f.lh / 2;
      f.lines.forEach((l, k) => ctx.fillText(l, W / 2, top + k * f.lh));
    });
  });
  // Checkpoints: red ahead of you, the one you hold white, the rest behind faint grey.
  if (R.cps && R.cps.shown !== st.cp) {
    R.cps.shown = st.cp;
    const { col, idx } = R.cps;
    for (let j = 0; j < idx.length; j++) {
      const i = idx[j], c = i === st.cp ? [1, 1, 1] : i < st.cp ? [0.55, 0.55, 0.55] : [0.95, 0.16, 0.1];
      col[j * 3] = c[0]; col[j * 3 + 1] = c[1]; col[j * 3 + 2] = c[2];
    }
    R.cps.mesh.geometry.attributes.color.needsUpdate = true;
  }
  // Bolts: pooled red streaks along their flight.
  const live = st.bolts || [];
  while (R.bolts.length < live.length) {
    const b = R.boltFree.pop() || (() => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff4a2a }));
      m.scale.z = 3.5; R.scene.add(m); return m;
    })();
    R.bolts.push(b);
  }
  while (R.bolts.length > live.length) { const b = R.bolts.pop(); b.visible = false; R.boltFree.push(b); }
  live.forEach((b, i) => {
    const m = R.bolts[i];
    m.visible = true;
    m.position.set(b.x, b.y, b.z);
    m.lookAt(b.x + b.vx, b.y + b.vy, b.z + b.vz);
  });
}

// ------------------------------------------------------------------------------ the laser knife
// (user 2026-12-06: "a knife that we can use while running ... what if its a laser knife, and when we are doing the finisher, we
// crank it up into a laser katana"; 2026-12-07: "knife held ice pick grip and closer to center with the blade going out to the
// left, higher opacity and less bleed zone, more knife less laser" + "a good time to add hands"). In the viewmodel scene whenever
// no gun is out: a gloved fist in an ice-pick (reverse) grip, nearer the middle, the blade out to the LEFT - a real steel blade
// with a bright laser only along its cutting edge and a tight glow. Your other hand is in view too: both arms pump with your
// stride when you run, and both reach up and grab when you mantle. A slash punches it across right to left with a short trail.
// In the finisher the edge runs out to katana length, raised; each right answer is a cut across the mech, the last a flurry.
function makeKnife() {
  const root = new THREE.Group();
  const GLV = 0x3b3d40, KNK = 0x4a4d52, SLV = 0x24262a;
  const m = (w, h, d, c, x, y, z, parent) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), gunMat(c)); o.position.set(x, y, z); parent.add(o); return o; };
  // The knife hand: a fist round a hilt that runs left-right through it (+x = the pommel, the thumb's side).
  const hand = new THREE.Group(); root.add(hand);
  // The knife itself (hilt, pommel, guard, blade) in its own group in the fist: it turns in the hand - twirled into the stab's
  // ice-pick grip (blade down out of the fist, thumb on the pommel), back out for the slashes.
  const knife = new THREE.Group(); hand.add(knife);
  m(0.13, 0.028, 0.026, 0x141414, 0.005, 0, 0, knife);                // hilt
  m(0.016, 0.036, 0.03, 0x5a5a5a, 0.077, 0, 0, knife);                // pommel
  m(0.012, 0.052, 0.036, 0x5a5a5a, -0.063, 0, 0, knife);              // guard
  m(0.088, 0.07, 0.078, GLV, 0.0, -0.006, 0.012, hand);               // the fist
  for (let i = 0; i < 4; i++) m(0.019, 0.022, 0.016, KNK, -0.031 + i * 0.021, 0.012, -0.03, hand);   // knuckles, forward
  for (let i = 0; i < 4; i++) m(0.019, 0.018, 0.014, KNK, -0.031 + i * 0.021, -0.03, -0.024, hand);  // fingertips curled under
  const thumb = m(0.03, 0.02, 0.024, GLV, 0.058, 0.03, 0.0, hand);    // thumb: capping the pommel (ice-pick), over the fingers (slashes)
  // The forearm and its red cuff (user 2026-12-10: "the arm position doesnt connect back to my shoulder anymore"): not fixed to the
  // fist any more - each frame updateKnife runs it from the wrist back to KNIFE_SHOULDER, whatever way the fist is turned.
  const arm = m(0.075, 0.075, 1, SLV, 0, 0, 0, root), cuff = m(0.085, 0.085, 0.03, 0xd9221a, 0, 0, 0, root), upper = m(0.085, 0.085, 1, SLV, 0, 0, 0, root);   // (upper: elbow -> shoulder)
  // The blade, out to the left of the guard: steel, a spine, the laser edge along the bottom, a tight glow round the edge only.
  const blade = new THREE.Group(); blade.position.x = -0.07; knife.add(blade);
  const steel = m(1, 0.03, 0.005, 0x7a7a7a, 0, 0, 0, blade);
  const spine = m(1, 0.006, 0.008, 0x3a3a3a, 0, 0.015, 0, blade);
  const tip = m(0.03, 0.03, 0.005, 0x7a7a7a, 0, -0.004, 0, blade); tip.rotation.z = 0.6;
  const edgeMat = new THREE.MeshBasicMaterial({ color: 0xff3a24, transparent: true, opacity: 0.97 });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending });
  const edge = new THREE.Mesh(new THREE.BoxGeometry(1, 0.006, 0.007), edgeMat); edge.position.y = -0.016; blade.add(edge);
  const glow = new THREE.Mesh(new THREE.BoxGeometry(1, 0.014, 0.012), glowMat); glow.position.y = -0.016; blade.add(glow);
  // The other hand: an open-ish fist and its forearm, for running and mantling.
  const off = new THREE.Group(); root.add(off);
  m(0.08, 0.07, 0.085, GLV, 0, 0, 0, off);
  for (let i = 0; i < 4; i++) m(0.018, 0.02, 0.016, KNK, -0.028 + i * 0.019, 0.012, -0.04, off);
  m(0.075, 0.075, 0.26, SLV, -0.01, -0.03, 0.15, off).rotation.set(0.4, 0.2, 0);
  m(0.078, 0.028, 0.012, 0xd9221a, -0.006, -0.015, 0.03, off).rotation.set(0.4, 0.2, 0);
  // The slash trail (user 2026-12-10: "a red slash flat on the screen ... like a minecraft swing"): a ribbon swept by the blade
  // itself - each frame of a swing records where the blade's inner third and its tip are, and the ribbon runs through the last
  // TRAIL_N of those, hottest at the blade, fading behind. It's in the viewmodel scene in 3D, so it curves away into depth.
  const TN = 28, tPos = new Float32Array(TN * 2 * 3), tCol = new Float32Array(TN * 2 * 4), tIdx = [];
  for (let i = 0; i < TN - 1; i++) { const a = i * 2; tIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const tGeo = new THREE.BufferGeometry();
  tGeo.setAttribute("position", new THREE.BufferAttribute(tPos, 3)); tGeo.setAttribute("color", new THREE.BufferAttribute(tCol, 4)); tGeo.setIndex(tIdx);
  // (normal blending, RGBA vertex colours: additive red vanishes against the white city)
  const trail = new THREE.Mesh(tGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, depthWrite: false }));
  trail.frustumCulled = false; trail.renderOrder = 3;
  R.vmScene.add(trail);
  root.visible = false;
  root.scale.setScalar(0.56);
  const K = { root, hand, knife, off, blade, arm, cuff, upper, thumb, steel, spine, tip, edge, glow, edgeMat, glowMat, trail, len: 0.2, samples: [], TN,
    pose: { x: 0.13, y: -0.17, z: -0.56, rx: -0.1, ry: 0.35, rz: 0.1 } };
  K.setLen = len => {   // the blade runs from the guard out to the left (-x)
    for (const o of [steel, spine, edge, glow]) { o.scale.x = len; o.position.x = -len / 2; }
    tip.position.x = -len - 0.006;
  };
  K.setLen(0.2);
  return K;
}

// The knife's slash, in the viewmodel's units (its root is scaled): wind-up s, cut s, total s; the three poses of the arc.
// (2026-12-10: the blade points forward through the cut - pointing left, a sideways sweep ran along its length, the flat leading;
// it whips from pointing forward-right to forward-left, so the tip outruns the hand; updateKnife rolls the edge into the motion.)
// (user 2026-12-10 again: "swings are led by fist with the point trailing": the point is angled the way the swing goes from the
// start, and turns further that way through the cut, so it whips out ahead of the fist.) a -> m -> b, one set each way.
// From the user's second clip (2026-12-10): the fist LEADS and the point TRAILS - a drawing cut. Forehand (right to left): cocked on
// the right rolled palm up, the blade pointing back right; it sweeps left and a little down, the blade dragging behind, and ends low
// left with the blade standing up to the right. Backhand: from out on the left, palm down, blade pointing left; sweeps right, ends
// on the right with the blade up to the left. Rotations computed from those blade / palm directions (hand -x = blade, -y = palm).
const KNIFE_SLASH = { wind: 0.13, cut: 0.06, hold: 0.12, total: 0.5,
  fore: { a: { x: 0.46, y: -0.14, z: -0.62, rx: 0.0, ry: -0.1, rz: -2.99 }, m: { x: 0.0, y: -0.16, z: -0.86, rx: 0.08, ry: -0.27, rz: -2.51 }, b: { x: -0.34, y: -0.28, z: -0.6, rx: 0.11, ry: 0.0, rz: -2.03 } },
  back: { a: { x: -0.46, y: -0.2, z: -0.64, rx: 0.0, ry: -0.2, rz: -0.05 }, m: { x: 0.02, y: -0.16, z: -0.86, rx: -0.13, ry: 0.4, rz: -0.56 }, b: { x: 0.36, y: -0.24, z: -0.6, rx: 0.11, ry: 0.0, rz: -1.11 } } };   // up right, point well out to the right
// Where the knife arm's shoulder is (the knife root's units): low, right, a little behind the eye.
const KNIFE_SHOULDER = { x: 0.5, y: -0.75, z: 0.15 };
const KNIFE_TIP = 0.38;   // how far the slashes / rest turn the blade towards straight ahead (rad)
const KNIFE_ELBOW = { x: 0.12, y: -0.25, z: -0.6 };   // (the charge cock's knuckles are aimed away from it: re-aim KNIFE_STAB.drawn / heavy.back if it moves)   // where the elbow goes cocking the charged stab (in front, right of the fist)
// The stabs: the 3rd click of the chain, and the charged one (held: drawn back, shaking; let go: a long punch out, the laser out).
// The blade flips forward out of the front of the fist for these (a punch dagger: in the ice-pick grip, pointing it forward
// would turn the whole forearm across the view), so the arm stays behind the punch.
// (2026-12-10, user: "flip the stab around to icepick and do some commando pro kinda stuff"): the knife twirls in the fingers
// (KNIFE_TWIRL s, a spin and a quarter) into the ice-pick grip, the fist comes up high, then a hammer stab - driven forward and
// down, the fist pitching over so the point goes in toward the crosshair. Charged: the twirl as you start holding, cocked high.
const KNIFE_TWIRL = 0.12;
// From the user's clip (2026-12-10): the stab is an overhand hammer - fist up high on the right, down on a diagonal through the
// middle (m: the point driving in at the crosshair) and on to a low commando guard (out: forearm across the bottom, fist on the
// left, palm up, the blade standing up out of it). Charged: cocked in that guard, then a straight punch out to full reach.
// The stab (same clip): the knife flips into the ice-pick grip, the fist pulls in to a chamber low in the middle, blade straight up,
// then punches straight out at the crosshair, the point turning forward into the target. Charged: held in the chamber, a longer punch.
// (Chamber and punch differ by one pitch - rx - so the punch is one clean turn.)
// Cocking it, the arm crosses the body right to left (user 2026-12-10): the chamber is on the left, fist low, blade up; the punch
// comes back across and out to the crosshair.
const KNIFE_STAB = {
  drawn: { x: -0.2, y: -0.19, z: -0.52, rx: 1.12, ry: 1.03, rz: 2.55 },   // the charge: fist across the body, the blade on a line through (0,0,-0.9) - points at the reticle on screen, not end-on
  // light.back = the charge cock (user 2026-12-10: "apply the stab animation to the combo end too")
  light: { wind: 0.17, cut: 0.06, hold: 0.13, total: 0.56, back: { x: -0.2, y: -0.19, z: -0.52, rx: 1.12, ry: 1.03, rz: 2.55 }, out: { x: 0.02, y: -0.07, z: -0.95, rx: 1.82, ry: 0.9, rz: 1.57 } },
  heavy: { wind: 0.04, cut: 0.07, hold: 0.2, total: 0.62, back: { x: -0.2, y: -0.19, z: -0.52, rx: 1.12, ry: 1.03, rz: 2.55 }, out: { x: 0.02, y: -0.06, z: -1.08, rx: 1.77, ry: 0.84, rz: 1.57 } } };
// Record where the blade is (inner third + tip, in the viewmodel scene) while it cuts; draw the ribbon through the last ones.
function knifeTrail(K, now, rec) {
  const S = K.samples, life = 0.13;
  if (rec) {
    K.root.updateMatrixWorld(true);
    const L = K.len, a = K.blade.localToWorld(new THREE.Vector3(-L * 0.62, -0.016, 0)), b = K.blade.localToWorld(new THREE.Vector3(-L * 1.15, -0.016, 0));
    const last = S[S.length - 1];
    if (last && now - last.t < 1 / 240) { last.a = a; last.b = b; }
    else {
      // between frames the blade moves a long way: fill in on the arc's chord so the ribbon is a curve, not a fan of planks
      const n = last ? Math.min(4, Math.floor(last.b.distanceTo(b) / 0.04)) : 0;
      for (let k = 1; k <= n; k++) { const u = k / (n + 1); S.push({ a: last.a.clone().lerp(a, u), b: last.b.clone().lerp(b, u), t: last.t + (now - last.t) * u }); }
      S.push({ a, b, t: now });
    }
  }
  while (S.length && now - S[0].t > life) S.shift();
  while (S.length > K.TN) S.shift();
  const T = K.trail, pos = T.geometry.attributes.position, col = T.geometry.attributes.color;
  T.visible = S.length >= 2;
  if (!T.visible) return;
  for (let i = 0; i < K.TN; i++) {
    const s = S[Math.min(i, S.length - 1)], j = i * 2;
    const f = Math.max(0, 1 - (now - s.t) / life), u = Math.min(i, S.length - 1) / Math.max(1, S.length - 1), k = f * f * (0.35 + 0.65 * u);
    pos.setXYZ(j, s.a.x, s.a.y, s.a.z); pos.setXYZ(j + 1, s.b.x, s.b.y, s.b.z);
    col.setXYZW(j, 0.9, 0.08, 0.05, 0.12 * k);                                    // inner edge: barely there
    col.setXYZW(j + 1, 1.0, 0.16 + 0.5 * u * u, 0.1 + 0.45 * u * u, 0.95 * k);     // the tip's edge: solid red, hot white at the blade
  }
  pos.needsUpdate = true; col.needsUpdate = true;
}
// Where a knife slash lands in the world: a short bright cut across the thing it hit, slanted the way the blade went.
function slashMark(p, dir) {
  if (!p || !R.camera) return;
  const c = R.camera, toCam = Math.atan2(c.position.x - p.x, c.position.z - p.z);
  for (const [w, h, col, l] of [[1.5, 0.32, 0xff3020, 0.28], [1.3, 0.05, 0xffffff, 0.34]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: col, transparent: true, side: THREE.DoubleSide, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
    m.position.set(p.x, p.y, p.z); m.rotation.set(0, toCam, -(dir || 1) * 0.6); m.translateZ(0.15);
    m.renderOrder = 5; R.scene.add(m);
    R.fx.push({ mesh: m, life: l, age: 0, v: new THREE.Vector3(), spin: new THREE.Vector3(), noFall: true, grow: 1.2 });
  }
}

function updateKnife(st, view, dt, pl) {
  const K = R.knife;
  if (!K) return false;
  const now = view.now || 0, kat = !!st.qte || now - (view.kataT || -9) < 1.1;
  const on = (st.running && !st.done && !activeGun(st)) || kat;
  K.root.visible = on;
  if (!on) { K.trail.visible = false; K.samples.length = 0; return false; }
  if (view.slashT !== K.lastSlashT) { K.samples.length = 0; K.lastSlashT = view.slashT; K.from = "x" in K.pose ? { x: K.pose.x, y: K.pose.y, z: K.pose.z, rx: K.pose.rx, ry: K.pose.ry, rz: K.pose.rz } : null; }   // (the next move in a combo starts from here)   // a new slash: a new ribbon
  // A knife move (not the katana's): KNIFE_SLASH / KNIFE_STAB, below. sw = 0..1 through it, -1 when not moving.
  const mv = view.knifeMove || "slash", stab = mv === "stab" || mv === "heavy", MV = mv === "heavy" ? KNIFE_STAB.heavy : mv === "stab" ? KNIFE_STAB.light : KNIFE_SLASH;
  const kt = now - (view.slashT || -9) - (kat ? 0 : view.knifeLag || 0), sw = !kat && kt >= 0 && kt < MV.total ? kt / MV.total : -1;
  const hot = sw >= 0 ? Math.max(0, 1 - Math.abs(kt - MV.wind - MV.cut * 0.5) / (MV.cut * 1.2)) : 0;   // the edge flares through the cut
  const held = !kat && view.knifeHeld > CFG.MELEE_HOLD * 0.5 ? Math.min(1, view.knifeHeld / CFG.MELEE_CHARGE) : 0;      // charging the stab
  const reachLen = mv === "heavy" && sw >= 0 ? 0.55 * Math.max(hot, kt < MV.wind + MV.cut + 0.08 ? 1 : 0) : 0;   // the laser shoots out for the charged stab's reach
  K.len += ((kat ? 1.0 : 0.2 + 0.09 * hot + reachLen + 0.06 * held) - K.len) * Math.min(1, dt * (hot > 0 || held ? 40 : 9));
  K.setLen(K.len);
  K.edgeMat.opacity = 0.9 + Math.sin(now * 30) * 0.07;              // a live hum, but solid
  K.glowMat.opacity = (kat ? 0.42 : 0.26 + 0.5 * Math.max(hot, held * (0.6 + 0.4 * Math.sin(now * 40)))) + Math.sin(now * 23) * 0.04;
  const c = view.cam, run = Math.min(1, c.move) * (pl && pl.onGround && !pl.sliding ? 1 : 0.25), sp = Math.min(1, (view.speed || 0) / 11);
  const ease = (v, to, rate) => v + (to - v) * Math.min(1, dt * rate);
  R.mantleK = ease(R.mantleK || 0, pl && (pl.mantle || pl.ladder || (pl.line && pl.line.L.kind === "zip")) ? 1 : 0, 14);   // hands up on a zipline too
  const mk = R.mantleK, ph = c.phase, pump = Math.sin(ph) * run * (0.4 + 0.6 * sp);
  // Knife hand: ice-pick grip, near the middle, blade out to the left, edge forward. Katana: raised, the blade up and across.
  let x = kat ? 0.2 : 0.13, y = kat ? -0.12 : -0.17, z = kat ? -0.62 : -0.56, rx = kat ? 0.1 : -0.1, ry = kat ? 0.15 : 0.35, rz = kat ? -0.9 : 0.1;   // (root scaled 0.62: these are in its units)
  // The katana's stroke (the finisher): a punch across, alternating.
  const ts = (now - (view.slashT || -9)) / 0.18, sl = ts >= 0 && ts < 1 ? 1 - (1 - ts) * (1 - ts) : ts >= 1 ? 1 : 0;
  if (kat && ts >= 0 && ts < 1.7) {
    const back = ts < 1 ? 0 : Math.min(1, (ts - 1) / 0.7), s = sl * (1 - back), w = view.slashDir || 1;
    x -= 0.2 * s * w; z -= 0.08 * s; ry -= 0.7 * s * w; rz += 1.6 * s * w; y += 0.02 * s;
  }
  // The knife's slash: cocked back, then a fast arc out through the arm's reach and across (forehand: high right -> low left;
  // the next click comes back the other way, a backhand), then home. The arc bows out into depth, so it reads as a cut, not a wave.
  // Poses blend position linearly and turn the SHORT way round (quaternion slerp): a straight lerp of Euler angles flails when two
  // poses sit on different sides of an angle wrap (the stab's chamber -> punch did).
  const qOf = p => new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rx, p.ry, p.rz, "XYZ"));
  const lerpP = (P, Q, u) => {
    const q = qOf(P).slerp(qOf(Q), u), e = new THREE.Euler().setFromQuaternion(q, "XYZ");
    return { x: P.x + (Q.x - P.x) * u, y: P.y + (Q.y - P.y) * u, z: P.z + (Q.z - P.z) * u, rx: e.x, ry: e.y, rz: e.z };
  };
  // Every move (user 2026-12-10: "timing to sell impact and the holds as follow through"): from wherever the hand is (a combo never
  // goes home in between) an eased wind-up to the cock A; a snap A -> B (through M for a slash) in `cut`; a hold on the follow-through
  // - B, drifting on a touch past it and settling back; then home.
  if (sw >= 0) {
    const S = MV, rest = { x, y, z, rx, ry, rz }, from = K.from || (mv === "heavy" ? KNIFE_STAB.drawn : rest);
    const P3 = stab ? null : (view.slashDir || 1) > 0 ? S.fore : S.back, A = stab ? S.back : P3.a, B = stab ? S.out : P3.b, M = stab ? null : P3.m;
    const t1 = S.wind, t2 = t1 + S.cut, t3 = t2 + S.hold;
    let p;
    if (kt < t1) { const u = kt / t1; p = lerpP(from, A, u * u * (3 - 2 * u)); }
    else if (kt < t2) {
      const u = (kt - t1) / S.cut, e = 1 - (1 - u) ** 3;                                         // the snap: fast out, no ease in
      if (M) { p = {}; for (const k in A) { const c = 2 * M[k] - (A[k] + B[k]) / 2; p[k] = (1 - e) * (1 - e) * A[k] + 2 * (1 - e) * e * c + e * e * B[k]; } }
      else p = lerpP(A, B, e);
    } else if (kt < t3) { const h = (kt - t2) / S.hold, o = 0.06 * Math.sin(Math.PI * Math.min(1, h * 1.6)) * (1 - h); p = lerpP(B, A, -o); }   // follow-through
    else { const u = Math.min(1, (kt - t3) / (S.total - t3)); p = lerpP(B, rest, u * u * (3 - 2 * u)); }   // home
    ({ x, y, z, rx, ry, rz } = p);
  }
  if (held > 0) {                                                                             // charging: wins over a move in progress                                                                  // charging: drawn back, point forward, shaking
    const p = lerpP({ x, y, z, rx, ry, rz }, KNIFE_STAB.drawn, Math.min(1, (view.knifeHeld - CFG.MELEE_HOLD * 0.5) / 0.12));
    const j = held * held * 0.006; ({ x, y, z, rx, ry, rz } = p); x += (Math.random() - 0.5) * j; y += (Math.random() - 0.5) * j;
  }
  // Tip the blade forwards (user 2026-12-10: "in general tip the blade more forwards in all the animations"): the slashes and the
  // rest pose turn the blade KNIFE_TIP towards straight ahead (stabs and the charge already point that way).
  if (!kat && !(held > 0) && !(sw >= 0 && (mv === "stab" || mv === "heavy"))) {
    const q = qOf({ rx, ry, rz }), d = new THREE.Vector3(-1, 0, 0).applyQuaternion(q), f = new THREE.Vector3(0, 0, -1), ax = d.clone().cross(f);
    if (ax.lengthSq() > 1e-6) {
      q.premultiply(new THREE.Quaternion().setFromAxisAngle(ax.normalize(), Math.min(KNIFE_TIP, d.angleTo(f))));
      const e = new THREE.Euler().setFromQuaternion(q, "XYZ"); rx = e.x; ry = e.y; rz = e.z;
    }
  }
  // Smooth it out (no snap when a new slash starts mid-recovery), but quick enough to keep the cut sharp.
  { const P = K.pose, a = Math.min(1, dt * (sw >= 0 ? (kt >= MV.wind - 0.01 && kt < MV.wind + MV.cut + 0.02 ? 90 : 40) : 22)); if (!P.q) P.q = qOf({ rx, ry, rz });
    for (const [k, v] of Object.entries({ x, y, z })) P[k] = P[k] == null ? v : P[k] + (v - P[k]) * a;
    P.q.slerp(qOf({ rx, ry, rz }), a); const e = new THREE.Euler().setFromQuaternion(P.q, "XYZ"); P.rx = e.x; P.ry = e.y; P.rz = e.z;
    ({ x, y, z, rx, ry, rz } = P); }
  // Running: the arms pump against each other (bigger at a sprint); mantling: both up and forward to the ledge.
  y += pump * 0.07 - Math.abs(Math.sin(ph)) * 0.018 * run; z += -pump * 0.07; rx += pump * 0.35;
  x += c.sway.x * 1.6; y += (c.sway.y + c.dip * 0.35) * 1.6;
  y += mk * 0.2; z -= mk * 0.18; rx += mk * 0.9;
  K.hand.position.set(x, y, z);
  K.hand.rotation.set(rx, ry, rz);
  // The forearm: from the wrist (just behind the fist) to the shoulder, off screen low right.
  {
    K.root.updateMatrixWorld(true);
    const w = K.root.worldToLocal(K.hand.localToWorld(new THREE.Vector3(0.02, -0.03, 0.05))), S = new THREE.Vector3(KNIFE_SHOULDER.x, KNIFE_SHOULDER.y + mk * 0.25, KNIFE_SHOULDER.z);
    const v = S.clone().sub(w), L = v.length(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), v.clone().normalize());
    // The elbow: on the straight line wrist -> shoulder (the arm looks as it always did), except cocking the charged stab, when it
    // comes forward and right of the fist - the arm folded across the body, elbow first at the target (user 2026-12-10).
    K.elbowK = ease(K.elbowK || 0, held > 0 || ((mv === "heavy" || mv === "stab") && sw >= 0 && kt < MV.wind) ? 1 : 0, held > 0 ? 12 : 18);
    const E = w.clone().addScaledVector(v, 0.45).lerp(new THREE.Vector3(KNIFE_ELBOW.x, KNIFE_ELBOW.y, KNIFE_ELBOW.z), K.elbowK);
    const fa = E.clone().sub(w), fl = fa.length(), fq = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), fa.clone().normalize());
    const ua = S.clone().sub(E), ul = ua.length(), uq = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), ua.clone().normalize());
    K.arm.position.copy(w).addScaledVector(fa, 0.5); K.arm.quaternion.copy(fq); K.arm.scale.set(1, 1, fl + 0.05);
    K.upper.position.copy(E).addScaledVector(ua, 0.5); K.upper.quaternion.copy(uq); K.upper.scale.set(1, 1, ul + 0.05);
    K.cuff.position.copy(w).addScaledVector(fa, 0.03 / fl); K.cuff.quaternion.copy(fq);
  }
  // The edge leads (user 2026-12-10: "swung along the flat edge instead of the cutty bit"): roll the blade about its own length so
  // its edge faces the way the tip is actually moving (measured frame to frame); back to edge-forward at rest / in a stab.
  {
    K.root.updateMatrixWorld(true);
    const tip = K.blade.localToWorld(new THREE.Vector3(-K.len, 0, 0)), prev = K.prevTip;
    let want = 0;
    if (prev && sw >= 0 && !stab && !kat) {
      const v = tip.clone().sub(prev), q = new THREE.Quaternion(); K.knife.getWorldQuaternion(q); v.applyQuaternion(q.invert());
      if (Math.hypot(v.y, v.z) > 0.002) want = Math.atan2(-v.z, -v.y);                     // edge (0,-1,0) turned by want about x -> along (v.y, v.z)
      else want = K.blade.rotation.x;
    }
    // stabs / the charge: the blade swung forward out of the fist (YXZ: the roll stays about the blade's own length)
    K.blade.rotation.order = "YXZ";
    K.stabK = (K.stabK || 0) + ((!kat && ((sw >= 0 && stab) || held > 0) ? 1 : 0) - (K.stabK || 0)) * Math.min(1, dt * 30);
    // the twirl: a light stab's wind-up, or the first moments of a charge (KNIFE_TWIRL s, eased out)
    const tw = !kat && sw >= 0 && mv === "stab" && kt < KNIFE_TWIRL ? kt / KNIFE_TWIRL : held > 0 && view.knifeHeld < CFG.MELEE_HOLD * 0.5 + KNIFE_TWIRL ? (view.knifeHeld - CFG.MELEE_HOLD * 0.5) / KNIFE_TWIRL : 1;
    K.knife.rotation.z = (tw < 1 ? -2 * Math.PI * (1 - (1 - Math.max(0, tw)) ** 2) + 2 * Math.PI : 0);   // (+ a full turn, unwinding as it lands)
    // the thumb: over the fingers by the guard for the slashes, capping the pommel in the ice-pick grip
    K.thumb.position.set(-0.034 + 0.092 * K.stabK, -0.008 + 0.038 * K.stabK, -0.046 * (1 - K.stabK));   // slashes: across the front of the curled fingers at the blade end
    let d = want - K.blade.rotation.x; d = Math.atan2(Math.sin(d), Math.cos(d));
    K.blade.rotation.x += d * Math.min(1, dt * (sw >= 0 ? 45 : 12));
    K.prevTip = tip;
  }
  // The other hand: out of view at rest (low left), up with the stride when running, both hands up for a mantle.
  const show = Math.max(run * (0.5 + 0.5 * sp), mk);
  let ox = -0.3 + 0.06 * mk, oy = -0.5 + 0.24 * show - pump * 0.09 + 0.18 * mk, oz = -0.56 + pump * 0.09 - 0.15 * mk;
  K.off.position.set(ox + c.sway.x * 1.6, oy + (c.sway.y + c.dip * 0.35) * 1.6, oz);
  K.off.rotation.set(-0.2 - pump * 0.4 + mk * 1.0, -0.3, 0.25);
  K.off.visible = !kat && show > 0.02;
  knifeTrail(K, now, sw >= 0 && kt > MV.wind * 0.6 && kt < MV.wind + MV.cut + 0.03);
  return true;
}

// The finisher on the mech: bright cuts across it (each right answer: a few, slanted the way the katana went, one after
// another, each with a red glow), a flurry and it comes apart (down). Drawn on the side facing you.
function mechCut(i, n = 1, dir = 0) {
  const M = R.mechs && R.mechs[i];
  if (!M) return;
  const toCam = Math.atan2(R.camera.position.x - M.root.position.x, R.camera.position.z - M.root.position.z);
  for (let k = 0; k < n; k++) {
    const tilt = dir ? dir * (0.35 + Math.random() * 0.5) : (Math.random() - 0.5) * 2.4;
    const y = 1.4 + Math.random() * 3.6, life = 0.9 + k * 0.08, age = -k * 0.06;
    const core = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 0.1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, side: THREE.DoubleSide, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(7, 0.55), new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 1, side: THREE.DoubleSide, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
    for (const [m, l] of [[glow, life * 0.8], [core, life]]) {
      m.position.copy(M.root.position); m.position.y += y;
      m.rotation.set(0, toCam, tilt);
      m.translateZ(1.6);
      m.renderOrder = 5;
      R.scene.add(m);
      R.fx.push({ mesh: m, life: l, age, v: new THREE.Vector3(), spin: new THREE.Vector3(), noFall: true, hold: true });
    }
  }
}
// Sparks off the cut: hot little shards thrown out towards you.
function mechSparks(i) {
  const M = R.mechs && R.mechs[i];
  if (!M) return;
  const c = R.camera.position, o = M.root.position;
  const out = new THREE.Vector3(c.x - o.x, 0, c.z - o.z).normalize();
  for (let k = 0; k < 18; k++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.22), new THREE.MeshBasicMaterial({ color: k % 3 ? 0xffd2a0 : 0xff3b2a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.position.set(o.x + out.x * 1.4, o.y + 2 + Math.random() * 3, o.z + out.z * 1.4);
    R.scene.add(m);
    const side = new THREE.Vector3(-out.z, 0, out.x).multiplyScalar((Math.random() - 0.5) * 9);
    R.fx.push({ mesh: m, life: 0.5 + Math.random() * 0.4, age: 0, v: out.clone().multiplyScalar(3 + Math.random() * 5).add(side).setY(1 + Math.random() * 5),
      spin: new THREE.Vector3(Math.random() * 20, Math.random() * 20, 0) });
  }
}
function mechApart(i) {
  const M = R.mechs && R.mechs[i];
  if (!M || M.apart) return;
  M.apart = true;
  mechCut(i, 7);
  const parts = [];
  M.root.traverse(o => { if (o.isMesh && o !== M.root) parts.push(o); });
  for (const p of parts) {
    R.scene.attach(p);
    p.material = p.material.clone(); p.material.transparent = true;
    const out = p.position.clone().sub(M.root.position).setY(0).normalize();
    R.fx.push({ mesh: p, life: 3, age: 0, v: new THREE.Vector3(out.x * (4 + Math.random() * 7), 4 + Math.random() * 8, out.z * (4 + Math.random() * 7)),
      spin: new THREE.Vector3(Math.random() * 4, Math.random() * 4, Math.random() * 4) });
  }
  M.root.visible = false;
  const at = M.root.position.clone(); at.y += 4.2;
  setTimeout(() => mechBoom(at), 300);   // the cuts land, a beat, then it goes up
}
// It explodes (user 2026-12-07: "can the mech explode when it dies"): a flash that lights the warehouse, a fireball (three layers,
// growing and fading), a shockwave ring along the floor, embers thrown out, black smoke rolling up after.
function mechBoom(at) {
  const add = (geo, color, f, blend = THREE.AdditiveBlending) => {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: blend }));
    m.position.copy(at); R.scene.add(m);
    R.fx.push(Object.assign({ mesh: m, age: 0, v: new THREE.Vector3(), spin: new THREE.Vector3(), noFall: true }, f));
    return m;
  };
  const ball = new THREE.IcosahedronGeometry(1, 1);
  // On a white world an additive fireball washes out: the fire is drawn solid (normal blending), hot core over cooler shells.
  const fire = (c, f, s, ro) => { const m = add(ball, c, f, THREE.NormalBlending); m.scale.setScalar(s); m.renderOrder = ro; return m; };
  fire(0xff3a10, { life: 1.0, grow: 2.6, op: 0.95 }, 1.6, 7);
  fire(0xff9a20, { life: 0.7, grow: 3.4, op: 0.95 }, 1.3, 8);
  fire(0xfff2b0, { life: 0.35, grow: 5, op: 1 }, 1.1, 9);
  const ring = add(new THREE.RingGeometry(0.8, 1.3, 40), 0xffa060, { life: 0.55, grow: 22, op: 0.8 });
  ring.material.side = THREE.DoubleSide; ring.rotation.x = -Math.PI / 2; ring.position.y = at.y - 3.9;
  for (let k = 0; k < 40; k++) {
    const a = Math.random() * Math.PI * 2, up = Math.random() * 0.9 + 0.1, sp = 8 + Math.random() * 16;
    const e = add(new THREE.BoxGeometry(0.12, 0.12, 0.12), k % 3 ? 0xffb060 : 0xff3b2a, { life: 0.8 + Math.random() * 1.2, g: 12, noFall: false, drag: 1.2,
      v: new THREE.Vector3(Math.cos(a) * sp * (1 - up * 0.5), up * sp, Math.sin(a) * sp * (1 - up * 0.5)), spin: new THREE.Vector3(9, 9, 0) });
    e.position.y += (Math.random() - 0.5) * 2;
  }
  for (let k = 0; k < 12; k++) {
    const s = add(ball, k % 2 ? 0x161616 : 0x262626, { life: 2.6 + Math.random(), age: -0.45 - k * 0.05, grow: 0.9, op: 0.7, g: -1.2, noFall: false, drag: 1.5,
      v: new THREE.Vector3((Math.random() - 0.5) * 6, 1 + Math.random() * 3, (Math.random() - 0.5) * 6) }, THREE.NormalBlending);
    s.scale.setScalar(0.7 + Math.random() * 0.8); s.renderOrder = 4; s.position.x += (Math.random() - 0.5) * 2; s.position.z += (Math.random() - 0.5) * 2;
  }
  const L = new THREE.PointLight(0xffa050, 0, 60, 1.6); L.position.copy(at); R.scene.add(L);
  const t0 = performance.now();
  const fade = () => { const k = (performance.now() - t0) / 900; if (k >= 1) { R.scene.remove(L); return; } L.intensity = 9 * (1 - k) * (1 - k); requestAnimationFrame(fade); };
  fade();
  if (typeof onMechBoom === "function") onMechBoom(at);
}
