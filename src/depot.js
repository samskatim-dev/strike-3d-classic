// STRIKE 3D — "DEPOT" map: a walled freight yard with a warehouse shell (loading dock, ramp,
// racks), shipping containers, concrete barriers and crates. Same interface as arena.js so the
// game, bots and tests can run on either map. Also exposes `navBoxes` for the NavMesh builder.
import * as THREE from 'three';
import { boxUV, scaleUV } from './gfx.js';

export function buildDepot(scene, world, RAPIER, gfx) {
  const shootables = [];
  const targets = [];
  const colliders = [];
  const navBoxes = [];

  const matFloor = gfx.material('concrete');
  const matWall = gfx.material('concrete', 0xe2e8f0);
  const matWare = gfx.material('paintedMetal', 0x9fb0c2);
  const matRack = gfx.material('metal');
  const matCrate = gfx.material('wood');
  const matBarrier = gfx.material('concrete', 0xf2eee4);
  const containerMats = {
    blue: gfx.material('paintedMetal', 0x4f7fae),
    red: gfx.material('paintedMetal', 0x9c4a40),
    rust: gfx.material('paintedMetal', 0xb07a4a),
  };

  function addBox(x, y, z, w, h, d, mat, opts = {}) {
    const mesh = new THREE.Mesh(boxUV(w, h, d, mat.userData.tile || 2.5), mat);
    mesh.position.set(x, y, z);
    if (opts.rx) mesh.rotation.x = opts.rx;
    if (opts.ry) mesh.rotation.y = opts.ry;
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

  // ---- ground + perimeter walls (60 x 60) ----
  const ground = new THREE.Mesh(
    scaleUV(new THREE.PlaneGeometry(60, 60), 60 / (matFloor.userData.tile || 4), 60 / (matFloor.userData.tile || 4)),
    matFloor
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.name = 'ground';
  scene.add(ground);
  shootables.push(ground);
  {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    colliders.push(world.createCollider(RAPIER.ColliderDesc.cuboid(30, 0.5, 30).setTranslation(0, -0.5, 0), body));
    navBoxes.push({ x: 0, y: -0.5, z: 0, w: 60, h: 1, d: 60, rx: 0 });
  }

  addBox(0, 3, -30, 60.6, 6, 0.6, matWall, { name: 'wall_n' });
  addBox(0, 3, 30, 60.6, 6, 0.6, matWall, { name: 'wall_s' });
  addBox(-30, 3, 0, 0.6, 6, 60.6, matWall, { name: 'wall_w' });
  addBox(30, 3, 0, 0.6, 6, 60.6, matWall, { name: 'wall_e' });

  // ---- warehouse shell: x -22..-4, z -28..-6, walls 6 m ----
  addBox(-13, 3, -28, 18.6, 6, 0.5, matWare, { name: 'ware_back' });
  addBox(-22, 3, -17, 0.5, 6, 22.6, matWare, { name: 'ware_w' });
  // front wall (z = -6) with a 4 m door gap at x -14..-10
  addBox(-18, 3, -6, 8, 6, 0.5, matWare, { name: 'ware_front_a' });
  addBox(-7, 3, -6, 6, 6, 0.5, matWare, { name: 'ware_front_b' });
  // east wall (x = -4) with a 4 m door gap at z -18..-14
  addBox(-4, 3, -23, 0.5, 6, 10, matWare, { name: 'ware_e_a' });
  addBox(-4, 3, -10, 0.5, 6, 8, matWare, { name: 'ware_e_b' });
  // door lintels (so the openings read as doorways, characters walk under them)
  addBox(-12, 5.2, -6, 4.5, 1.6, 0.5, matWare, { name: 'ware_lintel_front', collider: false });
  addBox(-4, 5.2, -16, 0.5, 1.6, 4.5, matWare, { name: 'ware_lintel_east', collider: false });

  // loading dock (top y = 1.2) + ramp
  addBox(-13, 0.6, -26, 18, 1.2, 4, matBarrier, { name: 'dock' });
  addBox(-8, 0.6, -22, 4, 0.3, 4.2, matRack, { rx: Math.atan2(1.2, 4), name: 'dock_ramp' });

  // shelving racks (two rows, aisle between them)
  for (const rx of [-18, -8]) {
    addBox(rx, 0.5, -18, 2.2, 1.0, 6, matCrate, { name: 'rack_low' });
    addBox(rx, 1.5, -18, 2.2, 1.0, 6, matRack, { name: 'rack_high' });
  }
  // crates inside
  addBox(-6.5, 0.5, -10, 1.2, 1.0, 1.2, matCrate);
  addBox(-6.4, 1.4, -10.1, 0.9, 0.8, 0.9, matCrate);
  addBox(-19, 0.5, -9, 1.4, 1.0, 1.4, matCrate);

  // ---- yard: shipping containers (2.44 x 2.6 x 6.0) ----
  const cont = [
    [12, 1.3, -16, 2.44, 2.6, 6.0, 'blue'],
    [12, 3.9, -16, 2.44, 2.6, 6.0, 'rust'],
    [20, 1.3, -6, 6.0, 2.6, 2.44, 'red'],
    [8, 1.3, 2, 2.44, 2.6, 6.0, 'rust'],
    [20, 1.3, 8, 2.44, 2.6, 6.0, 'blue'],
    [10, 1.3, 14, 6.0, 2.6, 2.44, 'red'],
    [22, 1.3, 18, 2.44, 2.6, 6.0, 'rust'],
  ];
  for (const [x, y, z, w, h, d, c] of cont) addBox(x, y, z, w, h, d, containerMats[c], { name: 'container' });

  // ---- concrete barriers + crate stacks ----
  const barriers = [[-2, 4], [3, -4], [16, 0], [0, 16], [16, -24], [-14, 10], [-20, 18], [6, -10], [24, 2], [-8, 20]];
  for (const [x, z] of barriers) addBox(x, 0.55, z, 2.5, 1.1, 0.5, matBarrier, { name: 'barrier' });

  const crates = [
    [4, 0.5, 10, 1.2, 1.0, 1.2], [4.1, 1.4, 10, 1.0, 0.8, 1.0],
    [6, 0.5, 6, 1.2, 1.0, 1.2],
    [14, 0.5, 20, 1.4, 1.0, 1.4],
    [-10, 0.5, 14, 1.2, 1.0, 1.2], [-9.9, 1.4, 14, 1.0, 0.8, 1.0],
    [24, 0.5, -20, 1.4, 1.0, 1.4],
    [2, 0.5, -24, 1.2, 1.0, 1.2],
    [18, 0.5, 14, 1.2, 1.0, 1.2],
  ];
  for (const [x, y, z, w, h, d] of crates) addBox(x, y, z, w, h, d, matCrate);

  // ---- target dummies ----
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

    {
      const fb = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
      colliders.push(world.createCollider(RAPIER.ColliderDesc.capsule(0.4, 0.27).setTranslation(x, 0.85, z), fb));
    }

    scene.add(group);
    targets.push(target);
    return target;
  }

  addTarget(0, 2, -20);
  addTarget(1, 18, 4);
  addTarget(2, -16, 6);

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
    name: 'depot', shootables, targets, colliders, resetTargets, ground,
    navBoxes,
    spawn: new THREE.Vector3(0, 0, 22),
    botSpawns: [[4, 16], [14, 16], [-8, 6], [-13, -12]],
    waypoints: [
      [0, 0, 22], [0, 0, 6], [14, 0, 6], [16, 0, -10], [2, 0, -22],
      [-12, 0, -4], [-12, 0, -8], [-13, 0, -12], [-13, 0, -22], [-18, 0, -10],
      [20, 0, -12], [24, 0, 0], [14, 0, 24], [-16, 0, 22],
    ],
    previews: [
      { x: 0, y: 1.75, z: 24, yaw: 0, pitch: -0.03 },
      { x: 0, y: 30, z: 34, yaw: 0, pitch: -0.75 },
      { x: -12, y: 1.75, z: -2, yaw: 0, pitch: -0.02 },
    ],
  };
}
