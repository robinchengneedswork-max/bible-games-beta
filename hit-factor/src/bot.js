// bot.js — runs a course from its waypoints, holding W, jumping/sliding where the course says to. The
// test runs it over many seeds: every generated stage must be finishable with the real physics. The
// page can run it too (?bot) to watch a course be run.

// route: which way through a fork ("high" | "low"); waypoints without a route are on both.
function createBot(course, route = "high") {
  return { wps: course.waypoints.filter(w => !w.route || w.route === route), route, i: 0, slide: false, reached: [], jumped: false };
}

function botInput(bot, pl) {
  const wp = bot.wps[bot.i];
  const inp = { fwd: 0, right: 0, jump: false, jumpPressed: false, slide: bot.slide, sprint: true, yaw: pl.yaw };
  if (!wp) return inp;
  // Aim at the waypoint after this one once this one is a trigger line behind us.
  const dx = wp.x - pl.pos.x, dz = wp.z - pl.pos.z;
  inp.yaw = Math.atan2(-dx, -dz);
  inp.fwd = 1;
  const d = wp.d || { x: 0, z: 1 };                       // the leg's heading (the course turns at bays)
  const passed = (pl.pos.x - wp.x) * d.x + (pl.pos.z - wp.z) * d.z >= -0.05;
  const near = Math.hypot(dx, dz) < (wp.act === "box" ? 0.6 : 0.9);
  if (passed || near) {
    if (wp.act === "jump") { inp.jumpPressed = true; inp.jump = true; }
    if (wp.act === "slide") bot.slide = true;
    if (wp.act === "stand") bot.slide = false;
    if (wp.act === "use") inp.use = true;                 // grab the ladder
    if (wp.act === "box") bot.reached.push(wp.bay);
    bot.i++;
    inp.slide = bot.slide;
    const next = bot.wps[bot.i];
    if (next) inp.yaw = Math.atan2(-(next.x - pl.pos.x), -(next.z - pl.pos.z));
  }
  return inp;
}
