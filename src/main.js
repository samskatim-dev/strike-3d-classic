// STRIKE 3D — entry point: renderer, arena, player, weapon, camera, HUD, and the
// window.__game bridge used by the automated browser tests (tools/run_tests.mjs).
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { CFG } from './config.js';
import { Player } from './character.js';
import { Weapon } from './weapon.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { Gfx } from './gfx.js';
import { getMapMeta, buildMap, hasMap } from './maps/index.js';
import { initMapSelect } from './mapselect.js';
import { buildNav } from './nav.js';
import { BotManager } from './bots.js';

const params = new URLSearchParams(location.search);
const AUTO = params.get('auto') === '1';
const MAP_PARAM = params.get('map');
const MAP = MAP_PARAM && hasMap(MAP_PARAM) ? MAP_PARAM : 'arena';
const MAP_META = getMapMeta(MAP);
const BOTS = MAP === 'depot' || MAP === 'beirut' || params.get('bots') === '1';
const QUALITY = params.get('q') || 'med';
const SHOW_MAP_SELECT = !AUTO && !MAP_PARAM;

const errors = [];
const errBox = document.getElementById('err');
function reportError(msg) {
  errors.push(String(msg));
  errBox.style.display = 'block';
  errBox.textContent = errors.slice(-5).join('\n');
}
window.addEventListener('error', (e) => reportError(e.message));
window.addEventListener('unhandledrejection', (e) => reportError((e.reason && e.reason.message) || e.reason));

const state = {
  ready: false, playing: false, error: null, mode: '1p', time: 0,
  pos: { x: 0, y: 0, z: 0 }, eyeY: CFG.eyeHeight, speed: 0, grounded: true, anim: '-',
  crouching: false, ads: false, adsValue: 0, fov: CFG.fov,
  ammo: { mag: CFG.weapon.magSize, reserve: CFG.weapon.reserve, reloading: false },
  spread: CFG.weapon.spreadBaseDeg, pitch: 0, yaw: 0,
  fps: 0, calls: 0, tris: 0, frameCount: 0, realTime: 0,
  shots: 0, hits: 0, headshots: 0, kills: 0,
  targets: [], clipsFound: [], missingClips: [], lastEvent: null,
  map: MAP, nav: null, bots: [], health: 100, maxHealth: 100, deaths: 0,
  gfx: null,
};
window.__game = { state, errors, debug: null };

// ---------- renderer ----------
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.info.autoReset = false; // manual reset so HUD/perf counts cover every composer pass
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(CFG.fov, window.innerWidth / window.innerHeight, 0.05, 260);
camera.rotation.order = 'YXZ';
scene.add(camera);

// graphics layer: procedural PBR materials, sky + PMREM reflections, GTAO post pass
const gfx = new Gfx({ renderer, scene, camera });
gfx.setQuality(QUALITY);

const hemi = new THREE.HemisphereLight(0xc4d6ff, 0x2a2f26, 1.0);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0d8, 2.6);
sun.position.set(18, 28, 14);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -26;
sun.shadow.camera.right = 26;
sun.shadow.camera.top = 26;
sun.shadow.camera.bottom = -26;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 90;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.03;
scene.add(sun);
scene.add(sun.target);
const preset = gfx.applyPreset(MAP_META.env || 'dusk', { scene, sun, hemi, renderer });

// ---------- boot ----------
const input = new Input(renderer.domElement);
const audio = new Audio();
let player = null;
let weapon = null;
let arena = null;
let world = null;
let nav = null;
let bots = null;

let yaw = 0;
let pitch = 0;
let recoilAccum = 0;
let eyeY = CFG.eyeHeight;
let mode = '1p';
let paused = false;
let freeCam = null;

const hud = document.getElementById('hud');
const ammoEl = document.getElementById('ammo');
const hitmarkerEl = document.getElementById('hitmarker');
const overlay = document.getElementById('overlay');
const chT = document.getElementById('ch-t'), chB = document.getElementById('ch-b');
const chL = document.getElementById('ch-l'), chR = document.getElementById('ch-r');
const healthEl = document.getElementById('health');

// ---- player health (damaged by bots) ----
const MAX_HEALTH = 100;
let health = MAX_HEALTH;
let deaths = 0;
let respawnAt = 0;

function damagePlayer(dmg, botId) {
  if (player.dead) return;
  health = Math.max(0, health - dmg);
  state.lastEvent = { type: 'playerHit', data: { bot: botId, damage: dmg, health }, t: state.time };
  if (health <= 0) {
    deaths++;
    player.dead = true;
    respawnAt = state.time + 2.0;
    state.lastEvent = { type: 'playerDown', data: { bot: botId }, t: state.time };
  }
}

function respawnPlayer() {
  const sp = (arena && arena.spawn) || { x: 0, y: 0, z: 9 };
  player.dead = false;
  health = MAX_HEALTH;
  respawnAt = 0;
  player.teleport(sp.x, sp.z, sp.y || 0);
  setLook(0, 0);
  state.lastEvent = { type: 'playerRespawn', data: null, t: state.time };
}

if (AUTO) overlay.classList.add('hidden');
if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
overlay.addEventListener('click', () => {
  overlay.classList.add('hidden');
  try { renderer.domElement.requestPointerLock(); } catch (e) {}
  state.playing = true;
});

let hitmarkerTimer = null;
function showHitmarker(head) {
  hitmarkerEl.classList.add('show');
  hitmarkerEl.classList.toggle('head', !!head);
  hitmarkerEl.style.opacity = '1';
  clearTimeout(hitmarkerTimer);
  hitmarkerTimer = setTimeout(() => { hitmarkerEl.style.opacity = '0'; }, 110);
}

async function boot() {
  await RAPIER.init();
  world = new RAPIER.World({ x: 0, y: CFG.gravity, z: 0 });
  arena = buildMap(MAP, scene, world, RAPIER, gfx);

  player = new Player({ scene, world, RAPIER, camera, baseUrl: document.baseURI });
  await player.load();
  player.firstPersonHidden = true;
  if (arena.spawn) player.teleport(arena.spawn.x, arena.spawn.z, arena.spawn.y || 0);
  state.clipsFound = player.clipsFound;
  state.missingClips = player.missing;

  weapon = new Weapon({
    camera, scene, shootables: arena.shootables, targets: arena.targets, audio,
    onBotHit: (id, part, dmg) => (bots ? bots.damage(id, part, dmg) : null),
    onEvent: (type, data) => {
      state.lastEvent = { type, data: data || null, t: state.time };
      if (type === 'hit') { showHitmarker(data.headshot); audio.hit(data.headshot); }
      if (type === 'kill') { audio.kill(); }
    },
  });
  await weapon.load(document.baseURI);

  if (BOTS) {
    nav = await buildNav(arena.navBoxes);
    state.nav = { ready: nav.ready, recast: nav.recast, error: nav.error };
    bots = new BotManager({
      scene, world, RAPIER, model: player.model, clips: player.clipsByName, nav,
      waypoints: arena.waypoints || [],
      onPlayerHit: (dmg, botId) => damagePlayer(dmg, botId),
      onEvent: (type, data) => {
        state.lastEvent = { type, data: data || null, t: state.time };
        if (type === 'botKill') audio.kill();
      },
    });
    const spawns = arena.botSpawns || [];
    for (let i = 0; i < spawns.length; i++) {
      const b = bots.add(i, spawns[i][0], spawns[i][1]);
      weapon.shootables.push(b.body, b.head);
    }
    window.__game.bots = bots;
  }

  state.targets = arena.targets.map((t) => ({ id: t.id, health: t.health, hits: t.hits, headshots: t.headshots, alive: t.alive }));
  state.gfx = gfx.info();
  state.ready = true;
  requestAnimationFrame(frame);
}

// ---------- debug API (used by automated tests) ----------
function setLook(newYaw, newPitch) {
  yaw = newYaw;
  pitch = THREE.MathUtils.clamp(newPitch, -1.45, 1.45);
  recoilAccum = 0;
}

function aimAtPoint(x, y, z) {
  const p = player.root.position;
  const eye = new THREE.Vector3(p.x, p.y + eyeY, p.z);
  const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z;
  const len = Math.hypot(dx, dy, dz) || 1;
  setLook(Math.atan2(-dx, -dz), Math.asin(dy / len));
}

function makeDebug() {
  const d = input.dbg;
  return {
    enable() { d.active = true; overlay.classList.add('hidden'); state.playing = true; },
    disable() { d.active = false; },
    move(x, y) { d.active = true; d.moveX = x; d.moveY = y; },
    sprint(b) { d.active = true; d.sprint = !!b; },
    crouch(b) { d.active = true; d.crouch = !!b; },
    ads(b) { d.active = true; d.ads = !!b; },
    fire(b) { d.active = true; d.fire = !!b; },
    jump() { d.active = true; d.jump = true; },
    reload() { d.active = true; d.reload = true; },
    look(newYaw, newPitch) { setLook(newYaw, newPitch); },
    aimAt(x, y, z) { aimAtPoint(x, y, z); },
    aimAtTarget(id, part = 'body', offset = 0) {
      const t = arena.targets.find((x) => x.id === id);
      if (!t) return false;
      const m = part === 'head' ? t.head : t.body;
      const wp = new THREE.Vector3().setFromMatrixPosition(m.matrixWorld);
      wp.y += offset;
      aimAtPoint(wp.x, wp.y, wp.z);
      return true;
    },
    teleport(x, z, y = 0) {
      player.teleport(x, z, y);
      eyeY = d.crouch ? CFG.crouchEyeHeight : CFG.eyeHeight;
    },
    setAmmo(mag, reserve) { weapon.mag = mag; weapon.reserve = reserve === undefined ? weapon.reserve : reserve; },
    resetTargets() {
      arena.resetTargets();
      for (const t of arena.targets) { t.group.updateMatrixWorld(true); }
      weapon.stats = { shots: 0, hits: 0, headshots: 0, reloads: 0 };
      weapon.reset();
    },
    reset() {
      this.resetTargets();
      const sp = (arena && arena.spawn) || { x: 0, y: 0, z: 9 };
      player.teleport(sp.x, sp.z, sp.y || 0);
      player.dead = false;
      health = MAX_HEALTH;
      respawnAt = 0;
      if (bots) bots.reset();
      setLook(0, 0);
      state.lastEvent = null;
    },
    setMode(m) { mode = m; },
    kill() { player.dead = true; },
    snapshot() { return JSON.parse(JSON.stringify(state)); },
    targetPos(id, part = 'body') {
      const t = arena.targets.find((x) => x.id === id);
      const m = part === 'head' ? t.head : t.body;
      const wp = new THREE.Vector3().setFromMatrixPosition(m.matrixWorld);
      return { x: wp.x, y: wp.y, z: wp.z };
    },
    bots() { return bots ? bots.snapshot() : []; },
    botPos(id, part = 'body') {
      if (!bots) return null;
      const b = bots.get(id);
      if (!b) return null;
      return { x: b.pos.x, y: b.pos.y + (part === 'head' ? 1.58 : 0.95), z: b.pos.z };
    },
    aimAtBot(id, part = 'body') {
      if (!bots) return false;
      const b = bots.get(id);
      if (!b) return false;
      aimAtPoint(b.pos.x, b.pos.y + (part === 'head' ? 1.58 : 0.95), b.pos.z);
      return true;
    },
    botTeleport(id, x, z) {
      if (!bots) return false;
      const b = bots.get(id);
      if (!b) return false;
      b.pos.set(x, 0, z);
      b.root.position.copy(b.pos);
      b.path = []; b.pathIdx = 0; b.repath = 0; b.stepDist = 0; b.speed = 0;
      b.body.position.set(x, 0.95, z);
      b.head.position.set(x, 1.58, z);
      return true;
    },
    navInfo() { return nav ? { ready: nav.ready, recast: nav.recast, error: nav.error } : null; },
    setFreeCam(x, y, z, cyaw, cpitch) { freeCam = { x, y, z, yaw: cyaw, pitch: cpitch }; overlay.classList.add('hidden'); },
    clearFreeCam() { freeCam = null; },
    previewPoses() { return arena.previews || []; },
    gfxInfo() { return gfx.info(); },
  };
}

// ---------- frame loop ----------
const clock = new THREE.Clock();
let fpsAcc = 0, fpsFrames = 0, fps = 0, hudT = 0;
const fwdV = new THREE.Vector3();
const tmpV = new THREE.Vector3();

function frame() {
  const realDt = clock.getDelta();
  const dt = Math.min(realDt, 0.05);
  state.time += dt;
  // simulation clock (ms) drives weapon cadence, reload and recoil timers, so behaviour
  // does not depend on the frame rate; real wall-clock time is only reported separately
  const now = state.time * 1000;
  state.realTime = +(performance.now() / 1000).toFixed(3);
  state.frameCount++;

  if (player && player.dead && respawnAt > 0 && state.time >= respawnAt) respawnPlayer();

  const cmd = input.sample();
  if (!AUTO && !paused) {
    yaw -= cmd.lookDX * CFG.sens;
    pitch = THREE.MathUtils.clamp(pitch - cmd.lookDY * CFG.sens, -1.45, 1.45);
  }

  if (player && weapon) {
    // --- player physics + animation ---
    player.update(dt, {
      moveX: cmd.moveX, moveY: cmd.moveY, sprint: cmd.sprint, crouch: cmd.crouch,
      jump: cmd.jump, ads: cmd.ads, yaw,
    });
    world.step();
    player.postStep();
    if (bots) bots.update(dt, player.root.position, player.collider);

    // --- weapon ---
    const shoot = weapon.update(dt, {
      firing: cmd.firing, reload: cmd.reload, ads: cmd.ads,
      speed: player.speed, moving: player.moveSpeed > 0.2,
      lookDX: cmd.lookDX, lookDY: cmd.lookDY,
    }, now);
    player.shooting = !!shoot;
    player.reloading = weapon.reloading;

    // recoil into the camera + smooth recovery
    const rc = weapon.consumeRecoil();
    if (rc.pitch || rc.yaw) {
      pitch = THREE.MathUtils.clamp(pitch + rc.pitch, -1.45, 1.45);
      yaw += rc.yaw;
      recoilAccum += rc.pitch;
    }
    if (recoilAccum > 1e-5 && !(cmd.firing && weapon.stats.shots > 0 && now - weapon.lastShot < 100)) {
      const step = recoilAccum * Math.min(1, 5 * dt);
      pitch -= step;
      recoilAccum -= step;
    }

    // --- eye height, FOV ---
    const targetEye = player.crouching ? CFG.crouchEyeHeight : CFG.eyeHeight;
    eyeY += (targetEye - eyeY) * Math.min(1, dt * 12);
    const targetFov = CFG.fov + (CFG.adsFov - CFG.fov) * weapon.ads;
    if (Math.abs(camera.fov - targetFov) > 0.01) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }

    // --- camera ---
    const pp = player.root.position;
    if (mode === '1p') {
      camera.position.set(pp.x, pp.y + eyeY, pp.z);
      camera.rotation.set(pitch, yaw, 0);
      player.firstPersonHidden = true;
      weapon.root.visible = true;
    } else if (mode === 'top') {
      camera.position.set(pp.x, 46, pp.z + 20);
      tmpV.set(pp.x, 0, pp.z);
      camera.lookAt(tmpV);
      player.firstPersonHidden = false;
      weapon.root.visible = false;
    } else {
      fwdV.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      camera.position.set(pp.x - fwdV.x * 3.4 + Math.cos(yaw) * 0.7, pp.y + 2.0, pp.z - fwdV.z * 3.4 - Math.sin(yaw) * 0.7);
      tmpV.set(pp.x, pp.y + 1.25, pp.z);
      camera.lookAt(tmpV);
      player.firstPersonHidden = false;
      weapon.root.visible = false;
    }

    // free camera (preview screenshots) overrides the player camera
    if (freeCam) {
      camera.position.set(freeCam.x, freeCam.y, freeCam.z);
      camera.rotation.set(freeCam.pitch, freeCam.yaw, 0);
      player.firstPersonHidden = true;
      weapon.root.visible = false;
    }

    // shadow follows the player (or the free camera)
    const focus = freeCam || pp;
    sun.position.set(focus.x + preset.sunDir[0], preset.sunDir[1], focus.z + preset.sunDir[2]);
    sun.target.position.set(focus.x, 0, focus.z);

    // --- animation (needs the updated state) ---
    player.updateAnimation(dt);

    // --- HUD ---
    ammoEl.innerHTML = `${weapon.mag} <small>/ ${weapon.reserve}</small>`;
    if (healthEl) healthEl.textContent = Math.max(0, Math.round(health));
    const gap = 4 + weapon.spread * 3.2;
    chT.style.top = (-gap - 8) + 'px';
    chB.style.top = gap + 'px';
    chL.style.left = (-gap - 8) + 'px';
    chR.style.left = gap + 'px';
  }

  renderer.info.reset();
  gfx.render();

  // --- state snapshot ---
  fpsAcc += realDt; fpsFrames++;
  if (fpsAcc >= 0.5) { fps = fpsFrames / fpsAcc; fpsAcc = 0; fpsFrames = 0; }

  if (player && weapon) {
    const p = player.root.position;
    state.pos = { x: +p.x.toFixed(3), y: +p.y.toFixed(3), z: +p.z.toFixed(3) };
    state.eyeY = +eyeY.toFixed(3);
    state.speed = +player.speed.toFixed(2);
    state.grounded = player.grounded;
    state.anim = player.currentName || '-';
    state.crouching = player.crouching;
    state.ads = weapon.adsTarget === 1;
    state.adsValue = +weapon.ads.toFixed(2);
    state.fov = +camera.fov.toFixed(1);
    state.ammo = { mag: weapon.mag, reserve: weapon.reserve, reloading: weapon.reloading };
    state.spread = +weapon.spread.toFixed(3);
    state.pitch = +pitch.toFixed(4);
    state.yaw = +yaw.toFixed(4);
    state.shots = weapon.stats.shots;
    state.hits = weapon.stats.hits;
    state.headshots = weapon.stats.headshots;
    state.kills = arena.targets.filter((t) => !t.alive).length;
    state.mode = mode;
    state.health = Math.round(health);
    state.maxHealth = MAX_HEALTH;
    state.deaths = deaths;
    state.bots = bots ? bots.snapshot() : [];
    for (let i = 0; i < arena.targets.length; i++) {
      const t = arena.targets[i];
      state.targets[i] = { id: t.id, health: t.health, hits: t.hits, headshots: t.headshots, alive: t.alive };
    }
  }
  state.fps = +fps.toFixed(1);
  state.calls = renderer.info.render.calls;
  state.tris = renderer.info.render.triangles;

  hudT += dt;
  if (hudT > 0.2) {
    hudT = 0;
    hud.textContent =
      `fps ${fps.toFixed(0)}  calls ${renderer.info.render.calls}  tris ${renderer.info.render.triangles}\n` +
      `pos ${state.pos.x.toFixed(1)}, ${state.pos.z.toFixed(1)}  spd ${state.speed.toFixed(1)}  ${state.anim}`;
  }

  requestAnimationFrame(frame);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  gfx.setSize(window.innerWidth, window.innerHeight);
});
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyV') mode = mode === '1p' ? '3p' : '1p';
  if (e.code === 'Escape' && AUTO) paused = true;
});

if (SHOW_MAP_SELECT) {
  initMapSelect();
} else {
  boot().then(() => {
    window.__game.debug = makeDebug();
    window.__game.state.booted = true;
  }).catch((e) => {
    state.error = String((e && e.stack) || e);
    reportError(state.error);
  });
}
