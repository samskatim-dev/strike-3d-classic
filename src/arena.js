// STRIKE 3D — empty test arena: ground, walls, ramp, stairs, platforms, cover,
// and static target dummies (head + body hit zones) used by the automated tests.
import * as THREE from 'three';

function concreteTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#3d4249';
  g.fillRect(0, 0, 256, 256);
  // subtle noise
  for (let i = 0; i < 2600; i++) {
    const v = 48 + Math.floor(Math.random() * 26);
    g.fillStyle = `rgb(${v},${v + 3},${v + 7})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  // tile seams every 64 px
  g.strokeStyle = 'rgba(20,22,26,0.55)';
  g.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function buildArena(scene, world, RAPIER) {
  const shootables = [];
  const targets = [];
  const colliders = [];

  const floorTex = concreteTexture();
  floorTex.repeat.set(40, 40);

  const matFloor = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.96, metalness: 0.02 });
  const matWall = new THREE.MeshStandardMaterial({ color: 0x5b616a, roughness: 0.9, metalness: 0.05 });
  const matBlock = new THREE.MeshStandardMaterial({ color: 0x6e6a5f, roughness: 0.85, metalness: 0.05 });
  const matRamp = new THREE.MeshStandardMaterial({ color: 0x4e5a66, roughness: 0.8, metalness: 0.1 });

  function addBox(x, y, z, w, h, d, mat, opts = {}) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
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
    }
    return mesh;
  }

  // ---- ground ----
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), matFloor);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.name = 'ground';
  scene.add(ground);
  shootables.push(ground);
  {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    colliders.push(world.createCollider(RAPIER.ColliderDesc.cuboid(40, 0.5, 40).setTranslation(0, -0.5, 0), body));
  }

  // ---- outer walls (4 m tall) ----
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
    addBox(8, h / 2, -0.2 - 0.4 * i, 3, h, 0.4, matBlock, { name: `step_${i}` });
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
    addBox(x, h / 2, z, w, h, d, matBlock);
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

  return { shootables, targets, colliders, resetTargets, ground, spawn: new THREE.Vector3(0, 0, 9) };
}
