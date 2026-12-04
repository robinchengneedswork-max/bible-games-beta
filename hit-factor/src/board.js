// board.js — the online board for daily / weekly stages, page side (server/scores.js is the other half).
// serve.js answers at /scores; the website at /api/hit-factor-scores (a Vercel function; build-static.js
// sets window.StaticAPI.scoresUrl). Opened as a file, or offline, every call fails quietly and the game is
// as it was: personal bests and your own ghost in this browser.
//
// No accounts: a random id in localStorage (hitfactor.pid, never shown) and the name you type once.
// A run is posted when it's quicker than what this browser last posted on that stage (hitfactor.posted).

const BoardNet = (() => {
  const url = () => (window.StaticAPI && window.StaticAPI.scoresUrl) || "/scores";
  const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
  function pid() {
    let p = ls("hitfactor.pid");
    if (!/^[a-z0-9]{12,32}$/.test(p || "")) { p = ""; while (p.length < 20) p += Math.random().toString(36).slice(2); p = p.slice(0, 20); ls("hitfactor.pid", p); }
    return p;
  }
  const name = v => v === undefined ? (ls("hitfactor.name") || "") : ls("hitfactor.name", v);
  const posted = () => { try { return JSON.parse(ls("hitfactor.posted") || "{}"); } catch (e) { return {}; } };
  const needsPost = (stage, total) => !(posted()[stage] <= total);
  async function call(q, body) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
    try {
      const r = await fetch(url() + (q ? "?" + new URLSearchParams(q) : ""), body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal } : { signal: ctl.signal });
      const j = await r.json();
      return j;
    } finally { clearTimeout(timer); }
  }
  async function post(stage, run, ghost) {
    const res = await call(null, { stage, pid: pid(), name: name(), total: run.total, t: run.t, pen: run.pen, ghost });
    if (res && res.ok) { const p = posted(); p[stage] = Math.min(p[stage] ?? Infinity, run.total); ls("hitfactor.posted", JSON.stringify(p)); }
    return res;
  }
  const top = stage => call({ stage, pid: pid() });
  const leaderGhost = stage => call({ stage, ghost: 1 });
  // The menu's "leader 41.23 s · Name", cached a minute per stage.
  const cache = {};
  async function leader(stage) {
    const c = cache[stage];
    if (c && Date.now() - c.at < 60e3) return c.v;
    const v = await top(stage).then(r => r && r.ok ? r : null, () => null);
    cache[stage] = { at: Date.now(), v };
    return v;
  }
  return { pid, name, needsPost, post, top, leaderGhost, leader, forget: stage => { delete cache[stage]; } };
})();

const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
