// STRIKE 3D — automated browser test run (headless Chrome + SwiftShader on CI).
// Drives the game through window.__game.debug and writes test_report.json + tests_shots/*.jpg
// All gameplay waits are measured in SIMULATION seconds (state.time), so results do not depend
// on how fast the software renderer is; wall-clock fps is reported separately.
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const ROOT = process.env.RND_ROOT || process.cwd();
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8123/';
const SHOTS = path.join(ROOT, 'tests_shots');
const REPORT = path.join(ROOT, 'test_report.json');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function chromePath() {
  for (const p of ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium-browser', '/usr/bin/chromium', '/opt/google/chrome/chrome']) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome not found');
}

const browser = await puppeteer.launch({
  executablePath: chromePath(),
  headless: 'new',
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--use-gl=angle',
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl',
    '--autoplay-policy=no-user-gesture-required'],
});

const report = { when: new Date().toISOString(), browser: await browser.version(), gpu: null, ok: true, tests: {}, shots: [] };
fs.mkdirSync(SHOTS, { recursive: true });

async function openPage(url, vw, vh) {
  const page = await browser.newPage();
  await page.setViewport({ width: vw, height: vh, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('requestfailed', (r) => errors.push('requestfailed: ' + r.url() + ' ' + ((r.failure() && r.failure().errorText) || '')));
  await page.goto(url, { waitUntil: 'load', timeout: 120000 });
  return { page, errors };
}

// ---------- main desktop session ----------
const { page, errors } = await openPage(`${BASE}index.html?auto=1`, 1024, 576);

const results = {};
function check(name, ok, detail) {
  results[name] = { ok: !!ok, ...detail };
  if (!ok) report.ok = false;
  console.log(`TEST ${name}: ${ok ? 'PASS' : 'FAIL'} ${JSON.stringify(detail).slice(0, 500)}`);
}

try {
  await page.waitForFunction('window.__game && window.__game.state.ready === true && !!window.__game.debug', { timeout: 180000 });
  await sleep(1000);

  const ev = (fn, ...args) => page.evaluate(fn, ...args);
  const snap = () => ev(() => window.__game.debug.snapshot());
  // wait until the game's simulated clock advances by `sec` seconds
  const simWait = async (sec) => {
    const t0 = await ev(() => window.__game.state.time);
    await page.waitForFunction((t) => window.__game.state.time >= t, { timeout: 240000, polling: 30 }, t0 + sec);
  };
  const shot = async (name) => {
    const p = path.join(SHOTS, `${name}.jpg`);
    await page.screenshot({ path: p, type: 'jpeg', quality: 88 });
    report.shots.push(name + '.jpg');
  };

  // ---- T1 boot ----
  const boot = await snap();
  const pageErrors = [...(boot.errors || []), ...errors].filter((e) => !/favicon/i.test(e));
  const wantClips = ['Rifle Idle', 'Rifle Shoot', 'Rifle Reload', 'Rifle Aim', 'Run', 'Sprint', 'Walk', 'Jog', 'Crouch Walk', 'Jump In Place', 'Fall Loop', 'Land', 'Death Collapse', 'Idle'];
  const missingWanted = wantClips.filter((c) => !(boot.clipsFound || []).includes(c));
  check('boot', boot.ready === true && pageErrors.length === 0 && (boot.missingClips || []).length === 0, {
    pageErrors, missingClips: boot.missingClips, missingWanted, clips: boot.clipsFound.length,
    calls: boot.calls, tris: boot.tris, anim: boot.anim,
  });

  await ev(() => window.__game.debug.enable());
  await ev(() => window.__game.debug.reset());
  await simWait(0.4);
  await shot('arena_1p');

  // ---- T2 walk / run ----
  await ev(() => window.__game.debug.move(0, 1));
  await simWait(1.2);
  const walk = await snap();
  const dist = Math.hypot(walk.pos.x - 0, walk.pos.z - 9);
  check('walk', dist > 1.5 && walk.speed > 2.2 && ['run', 'jog', 'walk'].includes(walk.anim), {
    dist: +dist.toFixed(2), speed: walk.speed, anim: walk.anim,
  });
  const walkSpeed = walk.speed;

  // ---- T3 sprint ----
  await ev(() => window.__game.debug.sprint(true));
  await simWait(1.2);
  const sprint = await snap();
  check('sprint', sprint.speed > walkSpeed + 0.8 && sprint.anim === 'sprint', {
    speed: sprint.speed, walkSpeed, anim: sprint.anim,
  });
  await ev(() => { window.__game.debug.sprint(false); window.__game.debug.move(0, 0); });
  await simWait(0.6);

  // ---- T4 jump ----
  const j0 = await snap();
  await ev(() => window.__game.debug.jump());
  await simWait(0.3);
  const j1 = await snap();
  await simWait(1.4);
  const j2 = await snap();
  check('jump', j1.pos.y > j0.pos.y + 0.25 && ['jump', 'fall'].includes(j1.anim) && j2.grounded === true && Math.abs(j2.pos.y - j0.pos.y) < 0.15, {
    y0: j0.pos.y, yMid: j1.pos.y, animMid: j1.anim, yEnd: j2.pos.y, groundedEnd: j2.grounded,
  });

  // ---- T5 crouch ----
  await ev(() => window.__game.debug.crouch(true));
  await simWait(0.6);
  const c1 = await snap();
  await ev(() => window.__game.debug.move(0, 1));
  await simWait(0.9);
  const c2 = await snap();
  check('crouch', c1.crouching === true && c1.eyeY < 1.25 && c2.speed < 2.5 && c2.anim === 'crouchWalk', {
    eyeY: c1.eyeY, speed: c2.speed, anim: c2.anim,
  });
  await ev(() => { window.__game.debug.crouch(false); window.__game.debug.move(0, 0); });
  await simWait(0.6);

  // ---- T6 ramp ----
  await ev(() => { window.__game.debug.teleport(-8, 0.5, 0); window.__game.debug.look(0, 0); });
  await simWait(0.2);
  await ev(() => window.__game.debug.move(0, 1));
  await simWait(2.4);
  const ramp = await snap();
  await ev(() => window.__game.debug.move(0, 0));
  await simWait(0.2);
  check('ramp', ramp.pos.y > 0.9, { pos: ramp.pos, anim: ramp.anim });

  // ---- T7 stairs ----
  await ev(() => { window.__game.debug.teleport(8, 0.6, 0); window.__game.debug.look(0, 0); });
  await simWait(0.2);
  await ev(() => window.__game.debug.move(0, 1));
  // 1.9 s: ~8.5 m from z=0.6 -> ~z=-7 (middle of the 6 m platform, top y=1.6); 2.4 s ran off the far edge
  await simWait(1.9);
  const stairs = await snap();
  await ev(() => window.__game.debug.move(0, 0));
  await simWait(0.2);
  check('stairs', stairs.pos.y > 1.3, { pos: stairs.pos, anim: stairs.anim });

  // ---- T8 collision (east wall: centre x=30, half-thickness 0.5 -> inner face at 29.5; capsule r=0.35) ----
  await ev(() => { window.__game.debug.teleport(27.5, 5, 0); window.__game.debug.look(-Math.PI / 2, 0); });
  await simWait(0.2);
  await ev(() => window.__game.debug.move(0, 1));
  await simWait(1.5);
  const wall = await snap();
  await ev(() => window.__game.debug.move(0, 0));
  await simWait(0.2);
  check('collision', wall.pos.x > 28.4 && wall.pos.x < 29.35, { pos: wall.pos });

  // ---- T9 idle animation after stopping ----
  await simWait(0.7);
  const idle = await snap();
  check('idleAnim', idle.anim === 'idle', { anim: idle.anim, speed: idle.speed });

  // ---- T10 shoot body ----
  await ev(() => { window.__game.debug.resetTargets(); window.__game.debug.teleport(0, 0, 0); window.__game.debug.look(0, 0); });
  await simWait(0.25);
  await ev(() => window.__game.debug.aimAtTarget(0, 'body'));
  await simWait(0.2);
  await ev(() => window.__game.debug.fire(true));
  await simWait(0.45);
  await ev(() => window.__game.debug.fire(false));
  await simWait(0.3);
  const hitBody = await snap();
  check('shootBody', hitBody.shots >= 1 && hitBody.hits >= 1 && hitBody.targets[0].health < 100 && hitBody.targets[0].hits >= 1, {
    shots: hitBody.shots, hits: hitBody.hits, target0: hitBody.targets[0],
  });
  await shot('target_hit');

  // ---- T11 headshot ----
  await ev(() => { window.__game.debug.resetTargets(); window.__game.debug.teleport(0, -3.2, 0); window.__game.debug.look(0, 0); });
  await simWait(0.3);
  await ev(() => window.__game.debug.aimAtTarget(0, 'head'));
  await simWait(0.2);
  await ev(() => window.__game.debug.fire(true));
  await simWait(0.2);
  await ev(() => window.__game.debug.fire(false));
  await simWait(0.3);
  const head = await snap();
  check('headshot', head.headshots >= 1 && head.targets[0].health < 100, {
    headshots: head.headshots, hits: head.hits, target0: head.targets[0],
  });

  // ---- T12 recoil + spread ----
  await ev(() => { window.__game.debug.resetTargets(); window.__game.debug.teleport(0, 2, 0); window.__game.debug.look(0, 0); });
  await simWait(0.4);
  const r0 = await snap();
  await ev(() => window.__game.debug.fire(true));
  await simWait(0.8);
  const r1 = await snap();
  await ev(() => window.__game.debug.fire(false));
  await simWait(1.3);
  const r2 = await snap();
  check('recoilSpread', r1.spread > 1.0 && r1.pitch > r0.pitch + 0.003 && r2.spread < r1.spread, {
    pitch0: r0.pitch, pitch1: r1.pitch, spread0: r0.spread, spread1: r1.spread, spread2: r2.spread, shots: r1.shots,
  });

  // ---- T13 reload ----
  await ev(() => { window.__game.debug.setAmmo(1, 90); });
  await simWait(0.2);
  await ev(() => window.__game.debug.fire(true));
  await simWait(0.25);
  await ev(() => window.__game.debug.fire(false));
  await simWait(0.2);
  const emptyMag = await snap();
  await ev(() => window.__game.debug.reload());
  await simWait(0.4);
  const reloading = await snap();
  await simWait(2.8);
  const reloaded = await snap();
  check('reload', emptyMag.ammo.mag === 0 && reloading.ammo.reloading === true && reloading.anim === 'reload' && reloaded.ammo.mag === 30 && reloaded.ammo.reloading === false, {
    magEmpty: emptyMag.ammo, reloading: reloading.ammo, anim: reloading.anim, reloaded: reloaded.ammo,
  });

  // ---- T14 ADS ----
  await ev(() => window.__game.debug.ads(true));
  await simWait(0.7);
  const ads = await snap();
  await shot('ads');
  await ev(() => window.__game.debug.ads(false));
  check('ads', ads.adsValue > 0.8 && ads.fov < 62, { adsValue: ads.adsValue, fov: ads.fov });
  await simWait(0.4);

  // ---- T15 death animation ----
  await ev(() => window.__game.debug.kill());
  await simWait(0.4);
  const dead = await snap();
  check('deathAnim', dead.anim === 'death', { anim: dead.anim });
  await ev(() => window.__game.debug.reset());
  await simWait(0.3);

  // ---- T16 third-person character view ----
  await ev(() => { window.__game.debug.teleport(0, 4, 0); window.__game.debug.look(0, -0.05); window.__game.debug.setMode('3p'); });
  await simWait(0.5);
  await ev(() => window.__game.debug.move(0, 1));
  await simWait(0.7);
  await shot('char_3p_walk');
  await ev(() => window.__game.debug.move(0, 0));
  await simWait(0.4);
  await ev(() => window.__game.debug.setMode('1p'));
  await simWait(0.4);

  // ---- T17 perf (wall-clock, SwiftShader = relative only) ----
  const p0 = await ev(() => ({ t: performance.now(), frames: window.__game.state.frameCount || 0 }));
  await sleep(2000);
  const perf = await snap();
  const p1 = await ev(() => ({ t: performance.now(), frames: window.__game.state.frameCount || 0 }));
  const wallFps = p1.frames > p0.frames ? (p1.frames - p0.frames) / ((p1.t - p0.t) / 1000) : perf.fps;
  check('perf', perf.calls > 0 && perf.tris > 0 && wallFps > 0, {
    wallFps: +wallFps.toFixed(1), simTime: perf.time, calls: perf.calls, tris: perf.tris,
    note: 'SwiftShader (software) - relative only, not a phone GPU measurement',
  });

  // ---- T20 gfx layer: procedural PBR materials, sky + PMREM environment, GTAO post pass ----
  const gfxInfo = await ev(() => window.__game.state.gfx);
  check('gfx', !!gfxInfo && gfxInfo.env === true && gfxInfo.materials >= 6 && gfxInfo.post === true && gfxInfo.quality === 'med', {
    gfx: gfxInfo,
  });

  const finalState = await snap();
  report.final = {
    clips: finalState.clipsFound.length, missing: finalState.missingClips,
    perf: { wallFps: +wallFps.toFixed(1), calls: finalState.calls, tris: finalState.tris },
    errors: finalState.errors,
  };
  report.tests = results;
} catch (e) {
  report.ok = false;
  report.fatal = String((e && e.stack) || e);
  console.log('FATAL', report.fatal);
  try { await page.screenshot({ path: path.join(SHOTS, 'fatal.jpg'), type: 'jpeg', quality: 80 }); } catch (_) {}
  report.tests = results;
}

// ---------- mobile viewport smoke page ----------
try {
  const { page: mp, errors: mErrors } = await openPage(`${BASE}index.html?auto=1`, 844, 390);
  await mp.waitForFunction('window.__game && window.__game.state.ready === true && !!window.__game.debug', { timeout: 180000 });
  await sleep(1500);
  const ms = await mp.evaluate(() => window.__game.debug.snapshot());
  await mp.screenshot({ path: path.join(SHOTS, 'mobile_844x390.jpg'), type: 'jpeg', quality: 86 });
  report.shots.push('mobile_844x390.jpg');
  const ok = ms.ready === true && (ms.errors || []).length === 0 && mErrors.length === 0;
  report.mobile = { ok, calls: ms.calls, tris: ms.tris, errors: [...(ms.errors || []), ...mErrors] };
  if (!ok) report.ok = false;
  console.log('MOBILE:', ok ? 'PASS' : 'FAIL', JSON.stringify(report.mobile).slice(0, 300));
  await mp.close();
} catch (e) {
  report.mobile = { ok: false, error: String((e && e.stack) || e) };
  report.ok = false;
  console.log('MOBILE FAIL', e.message);
}


// ---------- map select UI (T21) ----------
try {
  const { page: sp, errors: sErrors } = await openPage(`${BASE}index.html`, 1024, 576);
  await sp.waitForFunction('document.querySelectorAll("#map-select .map-card").length >= 3', { timeout: 60000 });
  const cards = await sp.evaluate(() => Array.from(document.querySelectorAll('#map-select .map-card')).map((c) => {
    const img = c.querySelector('img');
    return {
      id: c.dataset.map,
      title: (c.querySelector('h2') || {}).textContent || '',
      sub: (c.querySelector('.map-sub') || {}).textContent || '',
      desc: (c.querySelector('p') || {}).textContent || '',
      img: !!img && img.naturalWidth > 0,
      imgSrc: img ? img.getAttribute('src') : '',
      button: !!c.querySelector('button.map-play'),
    };
  }));
  const ids = cards.map((c) => c.id);
  const need = ['arena', 'depot', 'beirut'];
  const beirutCard = cards.find((c) => c.id === 'beirut');
  const uiOk = need.every((id) => ids.includes(id))
    && cards.every((c) => c.button && c.title.length > 1 && c.sub.length > 1 && c.desc.length > 10 && c.img)
    && !!beirutCard && /بيروت/.test(beirutCard.title) && /Beirut/.test(beirutCard.title) && /لبنان/.test(beirutCard.sub);
  await sp.click('#map-select .map-card[data-map="beirut"] button.map-play');
  await sp.waitForFunction('window.__game && window.__game.state.ready === true && window.__game.state.map === "beirut"', { timeout: 180000 });
  const selState = await sp.evaluate(() => ({ map: window.__game.state.map, ready: window.__game.state.ready, errors: window.__game.state.errors || [] }));
  const sErrs = [...sErrors, ...(selState.errors || [])].filter((e) => !/favicon/i.test(e));
  check('mapSelect', uiOk && selState.map === 'beirut' && sErrs.length === 0, {
    ids, uiOk, clickedMap: selState.map, cards, errors: sErrs,
  });
  await sp.close();
} catch (e) {
  check('mapSelect', false, { error: String((e && e.stack) || e) });
}

// ---------- depot map + bots (T18 bots / T19 depot smoke) ----------
try {
  const { page: dp, errors: dErrors } = await openPage(`${BASE}index.html?auto=1&map=depot`, 1024, 576);
  const dev = (fn, ...args) => dp.evaluate(fn, ...args);
  const dsnap = () => dev(() => window.__game.debug.snapshot());
  const dsimWait = async (sec) => {
    const t0 = await dev(() => window.__game.state.time);
    await dp.waitForFunction((t) => window.__game.state.time >= t, { timeout: 240000, polling: 30 }, t0 + sec);
  };
  await dp.waitForFunction('window.__game && window.__game.state.ready === true && !!window.__game.debug', { timeout: 180000 });
  await sleep(800);
  await dev(() => window.__game.debug.enable());
  await dev(() => window.__game.debug.reset());
  await dsimWait(0.4);

  // ---- T19: depot smoke — map loads, nav + 4 bots present, 2 screenshots ----
  const meta = await dev(() => {
    const s = window.__game.debug.snapshot();
    return { map: s.map, nav: s.nav, bots: s.bots, targets: s.targets.length, health: s.health, errors: s.errors || [] };
  });

  await dev(() => {
    window.__game.debug.teleport(0, 22, 0);
    window.__game.debug.look(0, -0.02);
    window.__game.debug.botTeleport(0, 5, 12);
  });
  await dsimWait(0.15);
  await dp.screenshot({ path: path.join(SHOTS, 'depot_1p.jpg'), type: 'jpeg', quality: 88 });
  report.shots.push('depot_1p.jpg');

  await dev(() => { window.__game.debug.teleport(0, 0, 0); window.__game.debug.setMode('top'); });
  await dsimWait(0.35);
  await dp.screenshot({ path: path.join(SHOTS, 'depot_bots.jpg'), type: 'jpeg', quality: 88 });
  report.shots.push('depot_bots.jpg');
  await dev(() => window.__game.debug.setMode('1p'));

  const dErrs = [...(meta.errors || []), ...dErrors].filter((e) => !/favicon/i.test(e));
  const shotsOk = fs.existsSync(path.join(SHOTS, 'depot_1p.jpg')) && fs.existsSync(path.join(SHOTS, 'depot_bots.jpg'));
  check('depot', meta.map === 'depot' && dErrs.length === 0 && (meta.bots || []).length === 4 && !!meta.nav && meta.nav.ready === true && shotsOk && meta.targets === 3, {
    map: meta.map, nav: meta.nav, bots: (meta.bots || []).length, targets: meta.targets,
    health: meta.health, shots: shotsOk, errors: dErrs,
  });

  // ---- T18a: every bot moves >= 5 m in 6 sim seconds (navmesh/grid path following) ----
  await dev(() => { window.__game.debug.reset(); window.__game.debug.teleport(26, 26, 0); });
  await dsimWait(0.3);
  const m0 = await dsnap();
  await dsimWait(6.0);
  const m1 = await dsnap();
  const moves = (m1.bots || []).map((b) => {
    const a = (m0.bots || []).find((x) => x.id === b.id) || { dist: 0 };
    return { id: b.id, moved: +(b.dist - a.dist).toFixed(1), state: b.state, pathErrors: b.pathErrors };
  });
  const minMove = moves.length ? Math.min(...moves.map((m) => m.moved)) : 0;
  check('botsMove', moves.length === 4 && minMove >= 5, { moves, minMove });

  // ---- T18b: player shoots a bot until it dies, then the bot respawns ----
  await dev(() => {
    window.__game.debug.reset();
    window.__game.debug.teleport(0, 22, 0);
    window.__game.debug.look(0, 0);
    window.__game.debug.botTeleport(0, 5, 14);
  });
  await dsimWait(0.15);
  let killSnap = null;
  for (let i = 0; i < 40; i++) {
    await dev(() => window.__game.debug.aimAtBot(0, 'body'));
    await dev(() => window.__game.debug.fire(true));
    await dsimWait(0.09);
    const s = await dsnap();
    const b0 = (s.bots || []).find((b) => b.id === 0);
    if (b0 && b0.alive === false) { killSnap = { i, b0, hits: s.hits, shots: s.shots, health: s.health }; break; }
  }
  await dev(() => window.__game.debug.fire(false));
  const deadOk = !!killSnap && killSnap.b0.health === 0 && killSnap.b0.alive === false && killSnap.hits >= 1;
  let respawned = null;
  if (deadOk) {
    await dsimWait(4.6);
    const s2 = await dsnap();
    const b0 = (s2.bots || []).find((b) => b.id === 0);
    respawned = b0 ? { alive: b0.alive, health: b0.health } : null;
  }
  check('botKillRespawn', deadOk && !!respawned && respawned.alive === true && respawned.health === 100, {
    kill: killSnap ? { iterations: killSnap.i, health: killSnap.b0.health, alive: killSnap.b0.alive, hits: killSnap.hits, shots: killSnap.shots } : null,
    respawned,
  });

  report.depot = { nav: meta.nav, bots: (meta.bots || []).length, moves, errors: dErrs };
  await dp.close();
} catch (e) {
  check('depot', false, { error: String((e && e.stack) || e) });
  report.depot = { error: String((e && e.stack) || e) };
}

// ---------- beirut map (T22): first Arabic identity map — loads, bots, collision, shots ----------
try {
  const { page: bp, errors: bErrors } = await openPage(`${BASE}index.html?auto=1&map=beirut`, 1024, 576);
  const bdev = (fn, ...args) => bp.evaluate(fn, ...args);
  const bsnap = () => bdev(() => window.__game.debug.snapshot());
  const bwait = async (sec) => {
    const t0 = await bdev(() => window.__game.state.time);
    await bp.waitForFunction((t) => window.__game.state.time >= t, { timeout: 240000, polling: 30 }, t0 + sec);
  };
  await bp.waitForFunction('window.__game && window.__game.state.ready === true && !!window.__game.debug', { timeout: 180000 });
  await sleep(800);
  await bdev(() => window.__game.debug.enable());
  await bdev(() => window.__game.debug.reset());
  await bwait(0.4);

  const bmeta = await bdev(() => {
    const s = window.__game.debug.snapshot();
    return { map: s.map, nav: s.nav, bots: s.bots, targets: s.targets.length, health: s.health, gfx: s.gfx, errors: s.errors || [] };
  });

  // shot 1: first-person view down the main street from the T spawn (Corniche)
  await bdev(() => {
    window.__game.debug.teleport(0, 21, 0);
    window.__game.debug.look(0, -0.02);
    window.__game.debug.botTeleport(0, 0, 9);
  });
  await bwait(0.2);
  await bp.screenshot({ path: path.join(SHOTS, 'beirut_1p.jpg'), type: 'jpeg', quality: 88 });
  report.shots.push('beirut_1p.jpg');

  // shot 2: aerial overview from the sea side
  await bdev(() => { window.__game.debug.setFreeCam(0, 30, 36, 0, -0.62); });
  await bwait(0.2);
  await bp.screenshot({ path: path.join(SHOTS, 'beirut_aerial.jpg'), type: 'jpeg', quality: 88 });
  report.shots.push('beirut_aerial.jpg');
  await bdev(() => { window.__game.debug.clearFreeCam(); });

  // collision: walk east into the inner block face at x = 4.5 (building spans z 13..18)
  await bdev(() => { window.__game.debug.teleport(2.0, 15, 0); window.__game.debug.look(-Math.PI / 2, 0); window.__game.debug.move(0, 1); });
  await bwait(1.3);
  const wall = await bsnap();
  await bdev(() => window.__game.debug.move(0, 0));
  await bwait(0.2);
  const wallOk = wall.pos.x > 3.4 && wall.pos.x < 4.45;

  // bots move through the lanes (3 sim seconds)
  await bdev(() => { window.__game.debug.reset(); window.__game.debug.teleport(-27, 21, 0); });
  await bwait(0.3);
  const m0 = await bsnap();
  await bwait(3.0);
  const m1 = await bsnap();
  const moves = (m1.bots || []).map((b) => {
    const a = (m0.bots || []).find((x) => x.id === b.id) || { dist: 0 };
    return { id: b.id, moved: +(b.dist - a.dist).toFixed(1), state: b.state, pathErrors: b.pathErrors };
  });
  const minMove = moves.length ? Math.min(...moves.map((m) => m.moved)) : 0;

  const bErrs = [...(bmeta.errors || []), ...bErrors].filter((e) => !/favicon/i.test(e));
  const shotsOk = fs.existsSync(path.join(SHOTS, 'beirut_1p.jpg')) && fs.existsSync(path.join(SHOTS, 'beirut_aerial.jpg'));
  check('beirut', bmeta.map === 'beirut' && bErrs.length === 0 && (bmeta.bots || []).length === 4 && !!bmeta.nav && bmeta.nav.ready === true
    && shotsOk && bmeta.targets === 3 && wallOk && moves.length === 4 && minMove >= 2.0 && !!bmeta.gfx && bmeta.gfx.env === true, {
    map: bmeta.map, nav: bmeta.nav, bots: (bmeta.bots || []).length, targets: bmeta.targets,
    wall: { x: wall.pos.x, z: wall.pos.z, ok: wallOk }, moves, minMove, gfx: bmeta.gfx, shots: shotsOk, errors: bErrs,
  });
  report.beirut = { nav: bmeta.nav, bots: (bmeta.bots || []).length, targets: bmeta.targets, moves, wall: wall.pos, gfx: bmeta.gfx };
  await bp.close();
} catch (e) {
  check('beirut', false, { error: String((e && e.stack) || e) });
  report.beirut = { error: String((e && e.stack) || e) };
}

fs.writeFileSync(REPORT, JSON.stringify(report, null, 2));
await browser.close();
console.log('REPORT ok=' + report.ok);
