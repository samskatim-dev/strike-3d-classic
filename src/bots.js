// STRIKE 3D — bots (stage 4 groundwork, not wired into main.js yet): cloned rigged character,
// NavMesh path following, line-of-sight combat. Each bot has invisible body/head hit proxies
// (raycast by the weapon) and a small state machine: patrol -> chase/shoot -> dead -> respawn.
import * as THREE from 'three';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { CLIP_CANDIDATES } from './character.js';

const BOT_COLORS = [0x9fb6ff, 0xffb0a0, 0xb8e0a0, 0xffd48a];
const EYE_H = 1.55;

export class BotManager {
  constructor({ scene, world, RAPIER, model, clips, nav, waypoints, onPlayerHit, onEvent }) {
    this.scene = scene;
    this.world = world;
    this.RAPIER = RAPIER;
    this.model = model;
    this.clips = clips;
    this.nav = nav;
    this.waypoints = waypoints || [];
    this.onPlayerHit = onPlayerHit || (() => {});
    this.onEvent = onEvent || (() => {});
    this.bots = [];
    this.proxyGeoBody = new THREE.CapsuleGeometry(0.28, 0.8, 4, 8);
    this.proxyGeoHead = new THREE.SphereGeometry(0.17, 8, 6);
    this.proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  }

  add(id, x, z) {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    this.scene.add(root);

    const model = skeletonClone(this.model);
    const tint = BOT_COLORS[id % BOT_COLORS.length];
    model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.frustumCulled = false;
        if (o.material) {
          o.material = o.material.clone();
          o.material.color = new THREE.Color(tint);
        }
      }
    });
    root.add(model);

    const mixer = new THREE.AnimationMixer(model);
    const actions = {};
    for (const state of ['idle', 'run', 'sprint', 'shoot', 'death']) {
      let clip = null;
      for (const name of CLIP_CANDIDATES[state]) {
        if (this.clips.has(name)) { clip = this.clips.get(name); break; }
      }
      if (!clip) continue;
      const a = mixer.clipAction(clip);
      if (state === 'death') { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      actions[state] = a;
    }

    const body = new THREE.Mesh(this.proxyGeoBody, this.proxyMat);
    body.position.set(x, 0.95, z);
    body.userData = { botId: id, part: 'body' };
    this.scene.add(body);
    const head = new THREE.Mesh(this.proxyGeoHead, this.proxyMat);
    head.position.set(x, 1.58, z);
    head.userData = { botId: id, part: 'head' };
    this.scene.add(head);

    const bot = {
      id, root, model, mixer, actions, cur: null, curName: null,
      body, head, health: 100, alive: true, state: 'patrol',
      pos: new THREE.Vector3(x, 0, z), yaw: 0,
      path: [], pathIdx: 0, repath: 0, target: null,
      fireTimer: 0.8 + Math.random() * 0.8, shootAnim: 0,
      respawn: 0, spawn: { x, z }, speed: 0, stepDist: 0, pathErrors: 0,
    };
    this.bots.push(bot);
    this.play(bot, 'idle', 0);
    return bot;
  }

  play(bot, state, fade = 0.15) {
    const next = bot.actions[state];
    if (!next || next === bot.cur) return;
    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1);
    if (bot.cur) { next.fadeIn(fade).play(); bot.cur.fadeOut(fade); }
    else next.play();
    bot.cur = next;
    bot.curName = state;
  }

  get(id) { return this.bots.find((b) => b.id === id); }

  damage(id, part, dmg) {
    const bot = this.get(id);
    if (!bot || !bot.alive) return null;
    bot.health = Math.max(0, bot.health - dmg);
    if (bot.health <= 0) {
      bot.alive = false;
      bot.state = 'dead';
      bot.respawn = 4.0;
      bot.cur = null;
      bot.body.position.set(0, -60, 0);
      bot.head.position.set(0, -60, 0);
      this.play(bot, 'death', 0.05);
      this.onEvent('botKill', { bot: id, headshot: part === 'head' });
    } else {
      bot.state = 'chase';
    }
    return { bot: id, health: bot.health, killed: !bot.alive };
  }

  spawnAt(bot) {
    const p = bot.spawn;
    bot.pos.set(p.x, 0, p.z);
    bot.health = 100;
    bot.alive = true;
    bot.state = 'patrol';
    bot.path = []; bot.pathIdx = 0; bot.repath = 0; bot.target = null;
    bot.respawn = 0;
    bot.stepDist = 0;
    bot.root.position.copy(bot.pos);
    bot.root.rotation.set(0, bot.yaw, 0);
    bot.body.position.set(bot.pos.x, 0.95, bot.pos.z);
    bot.head.position.set(bot.pos.x, 1.58, bot.pos.z);
    bot.cur = null;
    this.play(bot, 'idle', 0);
  }

  reset() {
    for (const b of this.bots) this.spawnAt(b);
  }

  repathBot(bot, target) {
    bot.target = target;
    const p = this.nav.findPath({ x: bot.pos.x, y: bot.pos.y, z: bot.pos.z }, target);
    bot.path = p || [];
    bot.pathIdx = 0;
    if (!bot.path.length) bot.pathErrors++;
  }

  update(dt, playerPos, playerCollider) {
    for (const bot of this.bots) {
      if (!bot.alive) {
        bot.respawn -= dt;
        bot.mixer.update(dt);
        if (bot.respawn <= 0) this.spawnAt(bot);
        continue;
      }

      // ---- perception ----
      const dx = playerPos.x - bot.pos.x, dz = playerPos.z - bot.pos.z;
      const dist = Math.hypot(dx, dz);
      const eye = { x: bot.pos.x, y: bot.pos.y + EYE_H, z: bot.pos.z };
      const pEye = { x: playerPos.x, y: playerPos.y + 1.5, z: playerPos.z };
      let los = false;
      if (dist > 0.5 && dist < 34) {
        try {
          const ray = new this.RAPIER.Ray(eye, {
            x: (pEye.x - eye.x) / dist, y: (pEye.y - eye.y) / dist, z: (pEye.z - eye.z) / dist,
          });
          const hit = this.world.castRay(ray, dist, true);
          los = !hit || (playerCollider && hit.collider.handle === playerCollider.handle) || hit.timeOfImpact >= dist - 0.3;
        } catch (e) { los = false; }
      }
      if (los) bot.state = 'chase';
      else if (bot.state === 'chase' && dist > 40) bot.state = 'patrol';

      // ---- decision / path ----
      bot.repath -= dt;
      if (bot.state === 'chase') {
        if (bot.repath <= 0 || !bot.path.length) {
          this.repathBot(bot, { x: playerPos.x, y: playerPos.y, z: playerPos.z });
          bot.repath = 0.9;
        }
      } else if (!bot.path.length || bot.pathIdx >= bot.path.length) {
        const wp = this.waypoints.length
          ? this.waypoints[Math.floor(Math.random() * this.waypoints.length)]
          : null;
        const tgt = wp ? { x: wp[0], y: wp[1], z: wp[2] } : this.nav.randomPoint();
        this.repathBot(bot, tgt);
        bot.repath = 1.5;
      }

      // ---- follow path ----
      let moved = 0;
      const speed = bot.state === 'chase' ? 3.9 : 2.3;
      if (bot.path.length && bot.pathIdx < bot.path.length) {
        const wp = bot.path[bot.pathIdx];
        let mx = wp.x - bot.pos.x, mz = wp.z - bot.pos.z;
        let d = Math.hypot(mx, mz);
        if (d < 0.3) {
          bot.pathIdx++;
          bot.pos.y = wp.y;
        } else {
          mx /= d; mz /= d;
          const step = Math.min(d, speed * dt);
          bot.pos.x += mx * step;
          bot.pos.z += mz * step;
          bot.pos.y += (wp.y - bot.pos.y) * Math.min(1, dt * 10);
          moved = step;
          bot.yaw = Math.atan2(mx, mz);
        }
      }
      bot.speed = dt > 0 ? moved / dt : 0;
      bot.stepDist += moved;

      // ---- combat ----
      bot.shootAnim -= dt;
      if (bot.state === 'chase' && los && dist < 28) {
        const facing = Math.atan2(dx, dz);
        bot.yaw += Math.atan2(Math.sin(facing - bot.yaw), Math.cos(facing - bot.yaw)) * Math.min(1, dt * 8);
        bot.fireTimer -= dt;
        if (bot.fireTimer <= 0) {
          bot.fireTimer = 0.85 + Math.random() * 0.5;
          bot.shootAnim = 0.16;
          const chance = Math.max(0.12, 0.62 - dist / 70);
          if (Math.random() < chance) this.onPlayerHit(7 + Math.floor(Math.random() * 5), bot.id);
          this.onEvent('botShot', { bot: bot.id });
        }
      } else if (bot.state === 'chase' && !los) {
        bot.fireTimer = Math.max(bot.fireTimer, 0.5);
      }

      // ---- animate + place ----
      bot.root.position.copy(bot.pos);
      bot.root.rotation.y = bot.yaw;
      let anim = 'idle';
      if (bot.shootAnim > 0 && bot.actions.shoot) anim = 'shoot';
      else if (bot.speed > 0.4) anim = bot.speed > 3.4 ? 'sprint' : 'run';
      this.play(bot, anim);
      bot.mixer.update(dt);

      bot.body.position.set(bot.pos.x, bot.pos.y + 0.95, bot.pos.z);
      bot.head.position.set(bot.pos.x, bot.pos.y + 1.58, bot.pos.z);
    }
  }

  snapshot() {
    return this.bots.map((b) => ({
      id: b.id, x: +b.pos.x.toFixed(2), y: +b.pos.y.toFixed(2), z: +b.pos.z.toFixed(2),
      health: b.health, alive: b.alive, state: b.state, anim: b.curName, dist: +b.stepDist.toFixed(1),
      pathErrors: b.pathErrors,
    }));
  }
}
