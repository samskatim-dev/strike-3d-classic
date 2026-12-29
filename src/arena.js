// STRIKE 3D — empty test arena: ground, walls, ramp, stairs, platforms, cover,
// and static target dummies (head + body hit zones) used by the automated tests.
// Materials come from the shared PBR factory (gfx.js): albedo + normal + roughness maps.
import * as THREE from 'three';
import { boxUV, scaleUV } from './gfx.js';

export function buildArena(scene, world, RAPIER, gfx) {
  const shootables = [];
  const targets = [];
  const colliders = [];
  const navBoxes = [];

  const matFloor = gfx.material('concrete');
  const matWall = gfx.material('concrete', 0xe6eef6);
  const matBlock = gfx.material('concrete', 0xf0e2c6);
  const matRamp = gfx.material('metal', 0xb9c8d8);
  const matCrate = gfx.material('wood');

  function addBox(x, y, z, w, h, d, mat, opts = {}) {
    const mesh = new THREE.Mesh(boxUV(w, h, d, mat.userData.tile || 2.5), mat);
    mesh.position.set(x, y, z);
    if (opts.rx) mesh.rotation.x = opts.rx;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (opts.name) mesh.name = opts.name;
    scene.add(mesh);
    shootables.push(mesh);

    if (opts.collider !== false) {
      const desc = RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z);
      if (opts.rx) {
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(opts.rx, 0, 0));
        desc.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
      }
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
      colliders.push(world.createCollider(desc, body));
      navBoxes.push({ x, y, z, w, h, d, rx: opts.rx || 0 });
    }
    return mesh;
  }

  // ---- ground ----
  const ground = new THREE.Mesh(
    scaleUV(new THREE.PlaneGeometry(80, 80), 80 / (matFloor.userData.tile || 4), 80 / (matFloor.userData.tile || 4)),
    matFloor
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.name = 'ground';
  scene.add(ground);
  shootables.push(ground);
  {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    colliders.push(world.createCollider(RAPIER.ColliderDesc.cuboid(40, 0.5, 40).setTranslation(0, -0.5, 0), body));
    navBoxes.push({ x: 0, y: -0.5, z: 0, w: 80, h: 1, d: 80, rx: 0 });
  }

  // ---- outer walls (4 m tall, 0.5 m half thickness) ----
  addBox(0, 2, -30, 61, 4, 1, matWall, { name: 'wall_n' });
  addBox(0, 2, 30, 61, 4, 1, matWall, { name: 'wall_s' });
  addBox(-30, 2, 0, 1, 4, 61, matWall, { name: 'wall_w' });
  addBox(30, 2, 0, 1, 4, 61, matWall, { name: 'wall_e' });

  // ---- ramp (x = -8, climbs toward -Z from z=-1 to z=-9, top ~1.6 m) ----
  const rampAngle = Math.atan2(1.6, 8);
  addBox(-8, 0.78, -5, 4, 0.3, 8.2, matRamp, { rx: rampAngle, name: 'ramp' });

  // ---- platform behind the ramp (top at y = 1.6) ----
  addBox(-8, 0.8, -12.5, 7, 1.6, 7, matBlock, { name: 'platform_ramp' });

  // ---- stairs (x = +8, 8 steps of 0.2 m rising toward -Z, from z=0 to z=-3.2) ----
  for (let i = 0; i < 8; i++) {
    const h = 0.2 * (i + 1);
    addBox(8, h / 2, -0.2 - 0.4 * i, 3, 0.4 >= 0.2 ? h : h, 0.4, matBlock, { name: `step_${i}` });
  }
  // ---- platform behind the stairs (top at y = 1.6) ----
  addBox(8, 0.8, -6.2, 6, 1.6, 6, matBlock, { name: 'platform_stairs' });

  // ---- cover boxes ----
  const crates = [
    [3.5, 0, 3, 1.2, 1.0, 1.2],
    [-3.5, 0, 3, 1.2, 1.0, 1.2],
    [6, 0, 8, 1.6, 1.3, 1.0],
    [-6, 0, 8, 1.6, 1.3, 1.0],
    [0, 0, -8, 2.4, 1.1, 0.8],
    [4.5, 0, -3, 0.8, 2.4, 0.8],
    [-4.5, 0, -3, 0.8, 2.4, 0.8],
  ];
  for (const [x, _, z, w, h, d] of crates) {
    addBox(x, h / 2, z, w, h, d, matCrate);
  }

  // ---- pillars ----
  for (const [x, z] of [[-14, 10], [14, 10], [-14, -6], [14, -6]]) {
    addBox(x, 2, z, 0.9, 4, 0.9, matWall);
  }

  // ---- target dummies (body + head hit zones) ----
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x7f2f26, roughness: 0.8 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.7 });
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.9 });

  function addTarget(id, x, z) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 0.25, 16), baseMat);
    base.position.y = 0.125;
    base.castShadow = true; base.receiveShadow = true;
    group.add(base);
    shootables.push(base);

    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.27, 0.78, 6, 14), bodyMat);
    body.position.y = 0.85;
    body.castShadow = true; body.receiveShadow = true;
    group.add(body);
    shootables.push(body);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.155, 16, 12), headMat);
    head.position.y = 1.5;
    head.castShadow = true;
    group.add(head);
    shootables.push(head);

    const target = {
      id, group, body, head, health: 100, maxHealth: 100, hits: 0, headshots: 0,
      alive: true, home: new THREE.Vector3(x, 0, z),
    };
    body.userData = { targetId: id, part: 'body' };
    head.userData = { targetId: id, part: 'head' };
    base.userData = { targetId: id, part: 'body' };

    // physics blockers so the player cannot walk through the dummy
    {
      const fb = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
      colliders.push(world.createCollider(RAPIER.ColliderDesc.capsule(0.4, 0.27).setTranslation(x, 0.85, z), fb));
    }

    scene.add(group);
    targets.push(target);
    return target;
  }

  addTarget(0, 0, -5);
  addTarget(1, 5, -12);
  addTarget(2, -5, -12);

  function resetTargets() {
    for (const t of targets) {
      t.health = t.maxHealth;
      t.hits = 0;
      t.headshots = 0;
      t.alive = true;
      t.group.rotation.set(0, 0, 0);
      t.group.position.copy(t.home);
    }
  }

  return {
    name: 'arena', shootables, targets, colliders, resetTargets, ground, navBoxes,
    spawn: new THREE.Vector3(0, 0, 9),
    botSpawns: [[0, -8], [10, -8], [-10, -8]],
    waypoints: [[0, 0, 9], [0, 0, -8], [10, 0, 0], [-10, 0, 0], [6, 0, 8], [-6, 0, 8], [-8, 0, -12], [8, 0, -12], [-8, 0, -12.5]],
    previews: [
      { x: 0, y: 1.75, z: 12, yaw: 0, pitch: -0.03 },
      { x: 0, y: 26, z: 30, yaw: 0, pitch: -0.72 },
      { x: 12, y: 2.0, z: 6, yaw: 0.9, pitch: -0.06 },
    ],
  };
}
