// STRIKE 3D — real in-game map preview screenshots.
// For every map in the registry: open ?auto=1&map=<id>&q=low, hide the HUD, move the free camera
// through the map's preview poses and save public/previews/<id>.jpg (+ _b, _c), then copy the
// images into dist/previews so the Pages deploy ships them with the map-select screen.
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { MAPS } from '../src/maps/registry.js';

const ROOT = process.env.RND_ROOT || process.cwd();
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8123/';
const PUB = path.join(ROOT, 'public', 'previews');
const DIST = path.join(ROOT, 'dist', 'previews');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function chromePath() {
  for (const p of ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium-browser', '/usr/bin/chromium', '/opt/google/chrome/chrome']) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome not found');
}

fs.mkdirSync(PUB, { recursive: true });
fs.mkdirSync(DIST, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: chromePath(),
  headless: 'new',
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--use-gl=angle',
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl',
    '--autoplay-policy=no-user-gesture-required'],
});

let made = 0;
let failed = false;
for (const m of MAPS) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1024, height: 576, deviceScaleFactor: 1 });
  try {
    await page.goto(`${BASE}index.html?auto=1&map=${m.id}&q=low`, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction('window.__game && window.__game.state.ready === true && !!window.__game.debug', { timeout: 180000 });
    await sleep(600);
    await page.evaluate(() => {
      for (const sel of ['#hud', '#crosshair', '#ammo', '#health', '#hint', '#hitmarker']) {
        document.querySelectorAll(sel).forEach((el) => { el.style.display = 'none'; });
      }
    });
    const poses = await page.evaluate(() => window.__game.debug.previewPoses());
    if (!poses || !poses.length) throw new Error('no preview poses');
    for (let i = 0; i < poses.length; i++) {
      const pose = poses[i];
      await page.evaluate((p) => window.__game.debug.setFreeCam(p.x, p.y, p.z, p.yaw, p.pitch), pose);
      await sleep(800);
      const suffix = i === 0 ? '' : `_${'bcd'[i - 1] || i}`;
      const file = `${m.id}${suffix}.jpg`;
      await page.screenshot({ path: path.join(PUB, file), type: 'jpeg', quality: 86 });
      console.log('preview', file);
      made++;
    }
  } catch (e) {
    failed = true;
    console.log('PREVIEW FAIL', m.id, String((e && e.message) || e));
  }
  await page.close();
}

for (const f of fs.readdirSync(PUB)) {
  const src = path.join(PUB, f);
  if (fs.statSync(src).isFile()) fs.copyFileSync(src, path.join(DIST, f));
}

await browser.close();
console.log('PREVIEWS generated:', made);
if (failed && made === 0) process.exit(1);
