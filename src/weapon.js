// STRIKE 3D — first-person weapon: GLB viewmodel (assault rifle), recoil, sway,
// spread, ADS, reload, hitscan raycast, headshots, impacts, muzzle flash, HUD events.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CFG } from './config.js';

const W = CFG.weapon;

export class Weapon {
  constructor({ camera, scene, shootables, targets, audio, onEvent, onBotHit }) {
    this.camera = camera;
    this.scene = scene;
    this.shootables = shootables;
    this.targets = targets;
    this.audio = audio;
    this.onEvent = onEvent || (() => {});
    this.onBotHit = onBotHit || null;

    this.mag = W.magSize;
    this.reserve = W.reserve;
    this.reloading = false;
    this.reloadStart = 0;
    this.reloadEnd = 0;
    this.lastShot = -1e9;
    this.spread = W.spreadBaseDeg;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.pendingRecoil = 0;
    this.pendingRecoilYaw = 0;
    this.ads = 0; // 0..1 smoothed
    this.adsTarget = 0;
    this.bobT = 0;
    this.swayX = 0;
    this.swayY = 0;
    this.kick = 0;      // viewmodel kickback (smoothed)
    this.kickVel = 0;
    this.loaded = false;
    this.stats = { shots: 0, hits: 0, headshots: 0, reloads: 0 };
    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = W.range;

    this.root = new THREE.Group();     // follows camera
    this.camera.add(this.root);
    this.root.position.set(0.17, -0.17, -0.36);

    // hip / ads poses (local to the camera)
    this.hipPos = new THREE.Vector3(0.17, -0.17, -0.36);
    this.adsPos = new THREE.Vector3(0.0, -0.115, -0.30);
    this.hipRot = new THREE.Euler(0, 0, 0);
    this.adsRot = new THREE.Euler(0, 0, 0);

    // muzzle flash
    this.flashLight = new THREE.PointLight(0xffb347, 0, 9, 2);
    this.flashLight.position.set(0.1, -0.08, -0.9);
    this.camera.add(this.flashLight);
    this.flashMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.22, 0.22),
      new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    this.flashMesh.position.set(0.17, -0.12, -0.86);
    this.flashMesh.visible = false;
    this.camera.add(this.flashMesh);
    this.flashUntil = 0;

    // impact decals + sparks pool
    this.decals = [];
    this.decalIdx = 0;
    const decalGeo = new THREE.CircleGeometry(0.045, 8);
    const decalMat = new THREE.MeshBasicMaterial({ color: 0x141414, transparent: true, opacity: 0.92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    for (let i = 0; i < 28; i++) {
      const d = new THREE.Mesh(decalGeo, decalMat);
      d.visible = false;
      scene.add(d);
      this.decals.push(d);
    }
    this.sparks = [];
    const sparkGeo = new THREE.SphereGeometry(0.035, 6, 4);
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffc46b, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending });
    for (let i = 0; i < 16; i++) {
      const s = new THREE.Mesh(sparkGeo, sparkMat.clone());
      s.visible = false;
      s.userData.life = 0;
      scene.add(s);
      this.sparks.push(s);
    }
    this.sparkIdx = 0;

    this.tmpDir = new THREE.Vector3();
    this.tmpRight = new THREE.Vector3();
    this.tmpUp = new THREE.Vector3();
    this.tmpOrigin = new THREE.Vector3();
    this.hitPoint = new THREE.Vector3();
    this.hitNormal = new THREE.Vector3();
  }

  async load(baseUrl) {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(new URL('models/weapon.glb', baseUrl || document.baseURI).href);
    const gun = gltf.scene;
    gun.traverse((o) => {
      if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; }
    });

    // orient: longest axis -> Z (barrel toward -Z, away from the camera)
    const box = new THREE.Box3().setFromObject(gun);
    const size = box.getSize(new THREE.Vector3());
    if (size.x > size.z * 1.2) gun.rotation.y = Math.PI / 2;
    if (size.y > Math.max(size.x, size.z) * 1.2) gun.rotation.x = Math.PI / 2;
    gun.rotation.y += Math.PI; // vinish weapons face +Z; flip so the muzzle is -Z

    // recenter so the grip area sits at the origin of the holder
    const holder = new THREE.Group();
    gun.updateMatrixWorld(true);
    const b2 = new THREE.Box3().setFromObject(gun);
    const c2 = b2.getCenter(new THREE.Vector3());
    gun.position.sub(c2);
    holder.add(gun);
    // scale so the rifle is realistic length on screen
    holder.scale.setScalar(1.0);
    this.root.add(holder);
    this.gun = holder;
    this.gunSize = size;
    this.loaded = true;
    return this;
  }

  startReload(now) {
    if (this.reloading || this.mag >= W.magSize || this.reserve <= 0) return false;
    this.reloading = true;
    this.reloadStart = now;
    this.reloadEnd = now + W.reloadTime * 1000;
    this.stats.reloads++;
    if (this.audio) this.audio.reload();
    this.onEvent('reloadStart');
    return true;
  }

  finishReload() {
    this.reloading = false;
    const need = W.magSize - this.mag;
    const take = Math.min(need, this.reserve);
    this.mag += take;
    this.reserve -= take;
    this.onEvent('reloadEnd');
  }

  tryFire(now) {
    if (this.reloading) return false;
    const interval = 60000 / W.rpm;
    if (now - this.lastShot < interval) return false;
    if (this.mag <= 0) {
      if (this.audio) this.audio.empty();
      this.lastShot = now - interval + 180;
      this.onEvent('empty');
      return false;
    }
    this.lastShot = now;
    this.mag--;
    this.stats.shots++;

    // --- direction with spread cone ---
    const spreadMul = 1 + this.ads * (W.adsSpreadMul - 1);
    const spreadRad = THREE.MathUtils.degToRad(this.spread * spreadMul);
    this.camera.getWorldDirection(this.tmpDir);
    this.tmpRight.crossVectors(this.tmpDir, this.camera.up).normalize();
    this.tmpUp.crossVectors(this.tmpRight, this.tmpDir).normalize();
    const ang = Math.random() * Math.PI * 2;
    const rad = Math.sqrt(Math.random()) * Math.tan(spreadRad);
    const dir = this.tmpDir.clone()
      .addScaledVector(this.tmpRight, Math.cos(ang) * rad)
      .addScaledVector(this.tmpUp, Math.sin(ang) * rad)
      .normalize();

    this.camera.getWorldPosition(this.tmpOrigin);
    this.raycaster.set(this.tmpOrigin, dir);
    this.raycaster.far = W.range;
    const hits = this.raycaster.intersectObjects(this.shootables, false);

    // --- apply recoil & spread growth ---
    const recMul = 1 + this.ads * (W.adsRecoilMul - 1);
    this.pendingRecoil += THREE.MathUtils.degToRad(W.recoilPitchDeg * recMul) * (0.85 + Math.random() * 0.3);
    this.pendingRecoilYaw += THREE.MathUtils.degToRad(W.recoilYawDeg * recMul) * (Math.random() * 2 - 1);
    this.spread = Math.min(W.spreadMaxDeg, this.spread + W.spreadPerShotDeg);
    this.kickVel = 3.2;
    this.flashUntil = now + 45;
    this.flashLight.intensity = 5.5;
    this.flashMesh.visible = true;
    this.flashMesh.rotation.z = Math.random() * Math.PI;
    if (this.audio) this.audio.shot();

    // --- resolve hit ---
    let result = { hit: false };
    if (hits.length) {
      const h = hits[0];
      this.hitPoint.copy(h.point);
      this.hitNormal.copy(h.face ? h.face.normal : new THREE.Vector3(0, 1, 0));
      this.hitNormal.transformDirection(h.object.matrixWorld);
      this.spawnImpact(h.point, this.hitNormal);

      const ud = h.object.userData || {};
      if (ud.targetId !== undefined) {
        const t = this.targets.find((x) => x.id === ud.targetId);
        if (t && t.alive) {
          const head = ud.part === 'head';
          const dmg = W.damage * (head ? W.headMult : 1);
          t.health = Math.max(0, t.health - dmg);
          t.hits++;
          if (head) t.headshots++;
          this.stats.hits++;
          if (head) this.stats.headshots++;
          if (t.health <= 0) {
            t.alive = false;
            t.group.rotation.x = -Math.PI / 2 * 0.92;
            t.group.position.y = 0.25;
            this.onEvent('kill', { target: t.id, headshot: head });
          }
          this.onEvent('hit', { target: t.id, headshot: head, damage: dmg, health: t.health, killed: !t.alive });
          result = { hit: true, target: t.id, headshot: head, killed: !t.alive, point: h.point.clone(), distance: h.distance };
        }
      } else if (ud.botId !== undefined) {
        const head = ud.part === 'head';
        const dmg = W.damage * (head ? W.headMult : 1);
        const r = this.onBotHit ? this.onBotHit(ud.botId, ud.part, dmg) : null;
        if (r) {
          this.stats.hits++;
          if (head) this.stats.headshots++;
          this.onEvent(r.killed ? 'kill' : 'hit', { bot: ud.botId, headshot: head, damage: dmg, health: r.health, killed: r.killed });
          result = { hit: true, bot: ud.botId, headshot: head, killed: r.killed, point: h.point.clone(), distance: h.distance };
        } else {
          this.onEvent('worldHit', { point: h.point.clone() });
          result = { hit: true, world: true, point: h.point.clone(), distance: h.distance };
        }
      } else {
        this.onEvent('worldHit', { point: h.point.clone() });
        result = { hit: true, world: true, point: h.point.clone(), distance: h.distance };
      }
    }
    return result;
  }

  spawnImpact(point, normal) {
    const d = this.decals[this.decalIdx % this.decals.length];
    this.decalIdx++;
    d.visible = true;
    d.position.copy(point).addScaledVector(normal, 0.012);
    d.lookAt(point.clone().add(normal));
    const s = this.sparks[this.sparkIdx % this.sparks.length];
    this.sparkIdx++;
    s.visible = true;
    s.position.copy(point);
    s.userData.life = 0.09;
    s.material.opacity = 1;
  }

  consumeRecoil() {
    const p = this.pendingRecoil;
    const y = this.pendingRecoilYaw;
    this.pendingRecoil = 0;
    this.pendingRecoilYaw = 0;
    return { pitch: p, yaw: y };
  }

  update(dt, cmd, now) {
    // cmd: { firing, reload, ads, speed, moving, lookDX, lookDY, reloadedDelta }
    this.adsTarget = cmd.ads && !this.reloading ? 1 : 0;
    this.ads += (this.adsTarget - this.ads) * Math.min(1, dt * 12);

    if (cmd.reload) this.startReload(now);
    if (this.reloading && now >= this.reloadEnd) this.finishReload();

    // spread recovery
    const movePenalty = cmd.moving ? W.spreadMoveDeg * Math.min(1, cmd.speed / CFG.speeds.run) : 0;
    const minSpread = W.spreadBaseDeg + movePenalty;
    if (this.spread > minSpread) this.spread = Math.max(minSpread, this.spread - W.spreadRecoverDeg * dt);
    else this.spread = minSpread;

    // viewmodel: bob + sway + recoil kick + ADS blend
    this.bobT += dt * (cmd.moving ? 6 + cmd.speed * 1.2 : 1.4);
    const bobAmp = (0.006 + Math.min(cmd.speed, 6) * 0.0022) * (1 - this.ads * 0.85);
    const bobX = Math.cos(this.bobT) * bobAmp;
    const bobY = Math.abs(Math.sin(this.bobT)) * bobAmp * 0.9;

    const swayTX = THREE.MathUtils.clamp(-cmd.lookDX * 0.0009, -0.05, 0.05);
    const swayTY = THREE.MathUtils.clamp(cmd.lookDY * 0.0009, -0.05, 0.05);
    this.swayX += (swayTX - this.swayX) * Math.min(1, dt * 10);
    this.swayY += (swayTY - this.swayY) * Math.min(1, dt * 10);

    // spring-damper kickback
    this.kickVel += (-this.kick * 120 - this.kickVel * 16) * dt;
    this.kick += this.kickVel * dt  * 0.35;
    if (this.kick > 0.09) this.kick = 0.09;

    const pos = this.hipPos.clone().lerp(this.adsPos, this.ads);
    pos.x += bobX + this.swayX * 0.6;
    pos.y += -bobY + this.swayY * 0.6 - this.kick * 0.25;
    pos.z += this.kick * 1.1;
    this.root.position.copy(pos);
    this.root.rotation.set(this.kick * 2.2, this.swayX * 1.6 + Math.PI * 0, this.swayX * 1.2 - this.kick * 0.6);

    // reload dip
    if (this.reloading) {
      const k = Math.sin(Math.min(1, (now - this.reloadStart) / (W.reloadTime * 1000)) * Math.PI);
      this.root.position.y -= k * 0.14;
      this.root.rotation.x -= k * 0.5;
    }

    // muzzle flash decay
    if (this.flashUntil < now) {
      this.flashMesh.visible = false;
      this.flashLight.intensity = 0;
    }

    // sparks life
    for (const s of this.sparks) {
      if (!s.visible) continue;
      s.userData.life -= dt;
      s.material.opacity = Math.max(0, s.userData.life / 0.09);
      s.scale.setScalar(1 + (0.09 - s.userData.life) * 8);
      if (s.userData.life <= 0) s.visible = false;
    }

    // continuous fire
    if (cmd.firing) return this.tryFire(now);
    return null;
  }

  reset() {
    this.mag = W.magSize;
    this.reserve = W.reserve;
    this.reloading = false;
    this.spread = W.spreadBaseDeg;
    this.stats = { shots: 0, hits: 0, headshots: 0, reloads: 0 };
  }
}
