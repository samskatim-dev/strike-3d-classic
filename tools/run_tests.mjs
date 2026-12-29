// STRIKE 3D — automated browser test run (headless Chrome + SwiftShader on CI).
// Drives the game through window.__game.debug and writes test_report.json + tests_shots/*.jpg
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
const { page, errors } = await openPage(`${BASE}index.html?auto=1`, 1280, 720);

const results = {};
let pass = true;
function check(name, ok, detail) {
  results[name] = { ok: !!ok, ...detail };
  if (!ok) { pass = false; report.ok = false; }
  console.log(`TEST ${name}: ${ok ? 'PASS' : 'FAIL'} ${JSON.stringify(detail).slice(0, 500)}`);
}

try {
  await page.waitForFunction('window.__game && window.__game.state.ready === true && !!window.__game.debug', { timeout: 180000 });
  await sleep(1500);

  const ev = (fn, ...args) => page.evaluate(fn, ...args);
  const snap = () => ev(() => window.__game.debug.snapshot());
  const shot = async (name) => {
    const p = path.join(SHOTS, `${name}.jpg`);
    await page.screenshot({ path: p, type: 'jpeg', quality: 88 });
    report.shots.push(name + '.jpg');
  };

  // ---- T1 boot ----
  const boot = await snap();
  const pageErrors = [...(boot.errors || []), ...errors];
  const wantClips = ['Rifle Idle', 'Rifle Shoot', 'Rifle Reload', 'Rifle Aim', 'Run', 'Sprint', 'Walk', 'Jog', 'Crouch Walk', 'Jump In Place', 'Fall Loop', 'Land', 'Death Collapse', 'Idle'];
  const missingWanted = wantClips.filter((c) => !(boot.clipsFound || []).includes(c));
  check('boot', boot.ready === true && pageErrors.length === 0 && (boot.missingClips || []).length === 0, {
    pageErrors, missingClips: boot.missingClips, missingWanted, clips: boot.clipsFound.length,
    calls: boot.calls, tris: boot.tris, anim: boot.anim,
  });

  await ev(() => window.__game.debug.enable());
  await ev(() => window.__game.debug.reset());
  await sleep(400);
  await shot('arena_1p');

  // ---- T2 walk / run ----
  await ev(() => window.__game.debug.move(0, 1));
  await sleep(1200);
  const walk = await snap();
  const dist = Math.hypot(walk.pos.x - 0, walk.pos.z - 9);
  check('walk', dist > 1.5 && walk.speed > 2.2 && ['run', 'jog', 'walk'].includes(walk.anim), {
    dist: +dist.toFixed(2), speed: walk.speed, anim: walk.anim,
  });
  const walkSpeed = walk.speed;

  // ---- T3 sprint ----
  await ev(() => window.__game.debug.sprint(true));
  await sleep(1200);
  const sprint = await snap();
  check('sprint', sprint.speed > walkSpeed + 0.8 && sprint.anim === 'sprint', {
    speed: sprint.speed, walkSpeed, anim: sprint.anim,
  });
  await ev(() => { window.__game.debug.sprint(false); window.__game.debug.move(0, 0); });
  await sleep(600);

  // ---- T4 jump ----
  const j0 = await snap();
  await ev(() => window.__game.debug.jump());
  await sleep(320);
  const j1 = await snap();
  await sleep(1600);
  const j2 = await snap();
  check('jump', j1.pos.y > j0.pos.y + 0.25 && ['jump', 'fall'].includes(j1.anim) && j2.grounded === true && Math.abs(j2.pos.y - j0.pos.y) < 0.15, {
    y0: j0.pos.y, yMid: j1.pos.y, animMid: j1.anim, yEnd: j2.pos.y, groundedEnd: j2.grounded,
  });

  // ---- T5 crouch ----
  await ev(() => window.__game.debug.crouch(true));
  await sleep(500);
  const c1 = await snap();
  await ev(() => window.__game.debug.move(0, 1));
  await sleep(900);
  const c2 = await snap();
  check('crouch', c1.crouching === true && c1.eyeY < 1.25 && c2.speed < 2.5 && c2.anim === 'crouchWalk', {
    eyeY: c1.eyeY, speed: c2.speed, anim: c2.anim,
  });
  await ev(() => { window.__game.debug.crouch(false); window.__game.debug.move(0, 0); });
  await sleep(500);

  // ---- T6 ramp ----
  await ev(() => { window.__game.debug.teleport(-8, 0.5, 0); window.__game.debug.look(0, 0); });
  await sleep(200);
  await ev(() => window.__game.debug.move(0, 1));
  await sleep(2600);
  const ramp = await snap();
  await ev(() => window.__game.debug.move(0, 0));
  check('ramp', ramp.pos.y > 0.9, { pos: ramp.pos, anim: ramp.anim });

  // ---- T7 stairs ----
  await ev(() => { window.__game.debug.teleport(8, 0.6, 0); window.__game.debug.look(0, 0); });
  await sleep(200);
  await ev(() => window.__game.debug.move(0, 1));
  await sleep(3000);
  const stairs = await snap();
  await ev(() => window.__game.debug.move(0, 0));
  check('stairs', stairs.pos.y > 1.3, { pos: stairs.pos, anim: stairs.anim });

  // ---- T8 collision (east wall at x=27.5, capsule radius 0.35) ----
  await ev(() => { window.__game.debug.teleport(25, 5, 0); window.__game.debug.look(-Math.PI / 2, 0); });
  await sleep(200);
  await ev(() => window.__game.debug.move(0, 1));
  await sleep(2500);
  const wall = await snap();
  await ev(() => window.__game.debug.move(0, 0));
  check('collision', wall.pos.x > 25.8 && wall.pos.x < 27.45, { pos: wall.pos });

  // ---- T9 idle animation after stopping ----
  await sleep(700);
  const idle = await snap();
  check('idleAnim', idle.anim === 'idle', { anim: idle.anim, speed: idle.speed });

  // ---- T10 shoot body ----
  await ev(() => { window.__game.debug.resetTargets(); window.__game.debug.teleport(0, 0, 0); window.__game.debug.look(0, 0); });
  await sleep(250);
  await ev(() => window.__game.debug.aimAtTarget(0, 'body'));
  await sleep(250);
  await ev(() => window.__game.debug.fire(true));
  await sleep(450);
  await ev(() => window.__game.debug.fire(false));
  await sleep(200);
  const hitBody = await snap();
  check('shootBody', hitBody.shots >= 1 && hitBody.hits >= 1 && hitBody.targets[0].health < 100 && hitBody.targets[0].hits >= 1, {
    shots: hitBody.shots, hits: hitBody.hits, target0: hitBody.targets[0],
  });
  await shot('target_hit');

  // ---- T11 headshot ----
  await ev(() => { window.__game.debug.resetTargets(); window.__game.debug.teleport(0, -3.2, 0); window.__game.debug.look(0, 0); });
  await sleep(300);
  await ev(() => window.__game.debug.aimAtTarget(0, 'head'));
  await sleep(250);
  await ev(() => window.__game.debug.fire(true));
  await sleep(200);
  await ev(() => window.__game.debug.fire(false));
  await sleep(250);
  const head = await snap();
  check('headshot', head.headshots >= 1 && head.targets[0].health < 100, {
    headshots: head.headshots, hits: head.hits, target0: head.targets[0],
  });

  // ---- T12 recoil + spread ----
  await ev(() => { window.__game.debug.resetTargets(); window.__game.debug.teleport(0, 2, 0); window.__game.debug.look(0, 0); });
  await sleep(400);
  const r0 = await snap();
  await ev(() => window.__game.debug.fire(true));
  await sleep(800);
  const r1 = await snap();
  await ev(() => window.__game.debug.fire(false));
  await sleep(1300);
  const r2 = await snap();
  check('recoilSpread', r1.spread > 1.0 && r1.pitch > r0.pitch + 0.003 && r2.spread < r1.spread, {
    pitch0: r0.pitch, pitch1: r1.pitch, spread0: r0.spread, spread1: r1.spread, spread2: r2.spread, shots: r1.shots,
  });

  // ---- T13 reload ----
  await ev(() => { window.__game.debug.setAmmo(1, 90); });
  await sleep(150);
  await ev(() => window.__game.debug.fire(true));
  await sleep(220);
  await ev(() => window.__game.debug.fire(false));
  await sleep(200);
  const emptyMag = await snap();
  await ev(() => window.__game.debug.reload());
  await sleep(400);
  const reloading = await snap();
  await sleep(2900);
  const reloaded = await snap();
  check('reload', emptyMag.ammo.mag === 0 && reloading.ammo.reloading === true && reloading.anim === 'reload' && reloaded.ammo.mag === 30 && reloaded.ammo.reloading === false, {
    magEmpty: emptyMag.ammo, reloading: reloading.ammo, anim: reloading.anim, reloaded: reloaded.ammo,
  });

  // ---- T14 ADS ----
  await ev(() => window.__game.debug.ads(true));
  await sleep(700);
  const ads = await snap();
  await shot('ads');
  await ev(() => window.__game.debug.ads(false));
  check('ads', ads.adsValue > 0.8 && ads.fov < 62, { adsValue: ads.adsValue, fov: ads.fov });
  await sleep(400);

  // ---- T15 death animation ----
  await ev(() => window.__game.debug.kill());
  await sleep(400);
  const dead = await snap();
  check('deathAnim', dead.anim === 'death', { anim: dead.anim });
  await ev(() => window.__game.debug.reset());
  await sleep(300);

  // ---- T16 third-person character view ----
  await ev(() => { window.__game.debug.teleport(0, 4, 0); window.__game.debug.look(0, -0.05); window.__game.debug.setMode('3p'); });
  await sleep(500);
  await ev(() => window.__game.debug.move(0, 1));
  await sleep(600);
  await shot('char_3p_walk');
  await ev(() => window.__game.debug.move(0, 0));
  await sleep(400);
  await ev(() => window.__game.debug.setMode('1p'));
  await sleep(400);

  // ---- T17 perf ----
  const perf = await snap();
  check('perf', perf.calls > 0 && perf.tris > 0 && perf.fps > 0, {
    fps: perf.fps, calls: perf.calls, tris: perf.tris, note: 'SwiftShader (no GPU) - relative only',
  });

  const finalState = await snap();
  report.final = {
    clips: finalState.clipsFound.length, missing: finalState.missingClips,
    perf: { fps: finalState.fps, calls: finalState.calls, tris: finalState.tris },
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
  await sleep(1200);
  const ms = await mp.evaluate(() => window.__game.debug.snapshot());
  await mp.screenshot({ path: path.join(SHOTS, 'mobile_844x390.jpg'), type: 'jpeg', quality: 86 });
  report.shots.push('mobile_844x390.jpg');
  const ok = ms.ready === true && (ms.errors || []).length === 0 && mErrors.length === 0;
  report.mobile = { ok, calls: ms.calls, tris: ms.tris, fps: ms.fps, errors: [...(ms.errors || []), ...mErrors] };
  if (!ok) report.ok = false;
  console.log('MOBILE:', ok ? 'PASS' : 'FAIL', JSON.stringify(report.mobile).slice(0, 300));
  await mp.close();
} catch (e) {
  report.mobile = { ok: false, error: String((e && e.stack) || e) };
  report.ok = false;
  console.log('MOBILE FAIL', e.message);
}

fs.writeFileSync(REPORT, JSON.stringify(report, null, 2));
await browser.close();
console.log('REPORT ok=' + report.ok);
