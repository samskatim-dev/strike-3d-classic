// STRIKE 3D — player character: Rapier kinematic character controller + rigged GLB
// (65-bone vinish humanoid) with a real AnimationMixer state machine and crossfades.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { CFG } from './config.js';

// logical state -> candidate clip names (first one found is used)
export const CLIP_CANDIDATES = {
  idle: ['Rifle Idle', 'Idle'],
  aim: ['Rifle Aim', 'Rifle Idle', 'Idle'],
  walk: ['Walk'],
  jog: ['Jog', 'Walk'],
  run: ['Run', 'Jog'],
  sprint: ['Sprint', 'Run'],
  crouchWalk: ['Crouch Walk', 'Walk'],
  jump: ['Jump In Place', 'Running Jump'],
  fall: ['Fall Loop', 'Jump In Place'],
  land: ['Land', 'Idle'],
  shoot: ['Rifle Shoot', 'Rifle Idle'],
  reload: ['Rifle Reload', 'Rifle Idle'],
  death: ['Death Collapse', 'Death Backward', 'Death Forward'],
};

export class Player {
  constructor({ scene, world, RAPIER, camera, baseUrl }) {
    this.scene = scene;
    this.world = world;
    this.RAPIER = RAPIER;
    this.camera = camera;
    this.baseUrl = baseUrl;

    this.radius = CFG.capsule.radius;
    this.halfHeight = CFG.capsule.halfHeight;
    this.centerOffset = this.radius + this.halfHeight; // feet -> capsule center

    this.root = new THREE.Group();
    scene.add(this.root);

    this.model = null;
    this.mixer = null;
    this.actions = {};
    this.current = null;
    this.currentName = null;
    this.clipsFound = [];
    this.missing = [];

    // physics state
    this.vx = 0; this.vz = 0; this.vy = 0;
    this.grounded = true;
    this.crouching = false;
    this.dead = false;
    this.reloading = false;
    this.shooting = false;
    this.aiming = false;
    this.yaw = 0;
    this.speed = 0;
    this.moveSpeed = 0;
    this.landTimer = 0;
    this.airTime = 0;
  }

  async load() {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const base = this.baseUrl || document.baseURI;
    const url = (p) => new URL(p, base).href;

    const [charGltf, a1, a2, a4, a8, a11] = await Promise.all([
      loader.loadAsync(url('models/character.glb')),
      loader.loadAsync(url('models/anims/a1-locomotion.glb')),
      loader.loadAsync(url('models/anims/a2-idles.glb')),
      loader.loadAsync(url('models/anims/a4-jumps-climbing.glb')),
      loader.loadAsync(url('models/anims/a8-weapon-combat.glb')),
      loader.loadAsync(url('models/anims/a11-action-death.glb')),
    ]);

    // ---- model ----
    const model = charGltf.scene;
    model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
        if (o.material) o.material.side = THREE.FrontSide;
      }
    });
    this.root.add(model);
    this.model = model;

    // normalize: feet on y=0, facing +Z, height ~1.82 m (the asset already is, keep as is)
    const box = new THREE.Box3().setFromObject(model);
    const h = box.max.y - box.min.y;
    this.height = h || 1.8;

    // ---- clips ----
    const clips = [];
    for (const g of [a1, a2, a4, a8, a11]) {
      for (const c of g.animations) clips.push(c);
    }
    // character file's own starter clips are fallbacks only
    for (const c of charGltf.animations) clips.push(c);

    const byName = new Map();
    for (const c of clips) if (!byName.has(c.name)) byName.set(c.name, c);
    this.clipsByName = byName;
    this.clipsFound = [...byName.keys()];

    this.mixer = new THREE.AnimationMixer(model);

    for (const [state, candidates] of Object.entries(CLIP_CANDIDATES)) {
      let clip = null;
      for (const name of candidates) {
        if (byName.has(name)) { clip = byName.get(name); break; }
      }
      if (!clip) { this.missing.push(state); continue; }
      const action = this.mixer.clipAction(clip);
      action.enabled = true;
      this.actions[state] = action;
    }

    // one-shot states
    for (const s of ['reload', 'land', 'death']) {
      if (this.actions[s]) {
        this.actions[s].setLoop(THREE.LoopOnce, 1);
        this.actions[s].clampWhenFinished = true;
      }
    }

    // ---- physics body ----
    const spawn = new THREE.Vector3(0, 0, 9);
    const body = this.world.createRigidBody(
      this.RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(spawn.x, spawn.y + this.centerOffset, spawn.z)
    );
    this.body = body;
    this.collider = this.world.createCollider(
      this.RAPIER.ColliderDesc.capsule(this.halfHeight, this.radius), body
    );

    const ctrl = this.world.createCharacterController(0.02);
    ctrl.enableAutostep(0.42, 0.2, true);
    ctrl.enableSnapToGround(0.4);
    ctrl.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    ctrl.setMinSlopeSlideAngle((38 * Math.PI) / 180);
    ctrl.setApplyImpulsesToDynamicBodies(true);
    ctrl.setCharacterMass(80);
    this.controller = ctrl;

    this.play('idle', 0);
    return this;
  }

  teleport(x, z, y = 0) {
    this.body.setTranslation({ x, y: y + this.centerOffset, z }, true);
    this.vx = 0; this.vz = 0; this.vy = 0;
    this.root.position.set(x, y, z);
  }

  play(state, fade = CFG.animFade) {
    const next = this.actions[state];
    if (!next) return;
    if (next === this.current) return;
    next.reset();
    next.enabled = true;
    next.setEffectiveTimeScale(1);
    next.setEffectiveWeight(1);
    if (this.current) {
      next.fadeIn(fade).play();
      this.current.fadeOut(fade);
    } else {
      next.play();
    }
    this.current = next;
    this.currentName = state;
  }

  update(dt, cmd) {
    // cmd: { moveX, moveY, sprint, crouch, jump, ads, yaw }
    const W = CFG.weapon;
    this.crouching = !!cmd.crouch;
    this.aiming = !!cmd.ads;
    this.yaw = cmd.yaw;

    // wish direction in world space from yaw
    const sin = Math.sin(cmd.yaw), cos = Math.cos(cmd.yaw);
    const fwdX = -sin, fwdZ = -cos;
    const rightX = cos, rightZ = -sin;
    let wx = fwdX * cmd.moveY + rightX * cmd.moveX;
    let wz = fwdZ * cmd.moveY + rightZ * cmd.moveX;
    const wl = Math.hypot(wx, wz);
    if (wl > 1e-4) { wx /= wl; wz /= wl; }
    const moving = wl > 0.05;

    // speed cap
    let cap = CFG.speeds.run;
    if (this.crouching) cap = CFG.speeds.crouch;
    else if (this.aiming) cap = CFG.speeds.ads;
    else if (cmd.sprint && cmd.moveY > 0.35) cap = CFG.speeds.sprint;
    if (this.reloading) cap = Math.min(cap, CFG.speeds.run * 0.85);

    const targetVx = moving ? wx * cap : 0;
    const targetVz = moving ? wz * cap : 0;
    const accel = this.grounded ? CFG.accel : CFG.accel * CFG.airControl;
    const k = Math.min(1, accel * dt);
    this.vx += (targetVx - this.vx) * k;
    this.vz += (targetVz - this.vz) * k;

    // vertical
    if (cmd.jump && this.grounded && !this.crouching) {
      this.vy = CFG.jumpSpeed;
      this.grounded = false;
      this.airTime = 0;
    }
    if (!this.grounded) {
      this.vy += CFG.gravity * dt;
      this.airTime += dt;
    } else {
      this.vy = -1.5; // keep pressed into the ground (snap-to-ground)
    }

    const desired = { x: this.vx * dt, y: this.vy * dt, z: this.vz * dt };
    this.controller.computeColliderMovement(this.collider, desired);
    const mv = this.controller.computedMovement();
    const p = this.body.translation();
    this.body.setNextKinematicTranslation({ x: p.x + mv.x, y: p.y + mv.y, z: p.z + mv.z });

    const wasGrounded = this.grounded;
    const groundedNow = this.controller.computedGrounded();
    this.grounded = groundedNow;

    if (groundedNow) {
      if (this.vy < 0) this.vy = 0;
      if (!wasGrounded && this.airTime > 0.12) {
        this.landTimer = 0.22;
      }
      this.airTime = 0;
    }
    if (this.landTimer > 0) this.landTimer = Math.max(0, this.landTimer - dt);

    // horizontal speed (actual)
    const hs = Math.hypot(this.vx, this.vz);
    this.speed = hs;
    this.moveSpeed = moving ? hs : 0;
  }

  postStep() {
    const p = this.body.translation();
    const feetY = p.y - this.centerOffset;
    this.root.position.set(p.x, feetY, p.z);
    // body always faces the camera yaw
    this.root.rotation.y = this.yaw;
    // hide the whole body in first person
    if (this.model) this.model.visible = !this.firstPersonHidden;
  }

  updateAnimation(dt) {
    if (!this.mixer) return;
    let state;
    if (this.dead) state = 'death';
    else if (this.reloading) state = 'reload';
    else if (!this.grounded) state = this.vy > 0.6 ? 'jump' : 'fall';
    else if (this.landTimer > 0) state = 'land';
    else if (this.moveSpeed > 0.25) {
      if (this.crouching) state = 'crouchWalk';
      else if (this.moveSpeed > CFG.speeds.sprint * 0.88) state = 'sprint';
      else if (this.moveSpeed > 3.7) state = 'run';
      else if (this.moveSpeed > 2.2) state = 'walk';
      else state = 'walk';
    } else if (this.shooting) state = 'shoot';
    else if (this.aiming) state = 'aim';
    else state = 'idle';

    this.play(state);

    // gait sync: scale locomotion clips to actual speed so the feet do not slide
    const ref = { walk: 2.6, jog: 4.2, run: 4.6, sprint: 6.3, crouchWalk: 1.7 }[state];
    if (ref && this.current) {
      const ts = THREE.MathUtils.clamp(this.moveSpeed / ref, 0.55, 1.6);
      this.current.setEffectiveTimeScale(ts);
    } else if (this.current) {
      this.current.setEffectiveTimeScale(1);
    }

    this.mixer.update(dt);
  }
}
