// STRIKE 3D — "DEPOT" map: a walled freight yard with a warehouse shell (loading dock, ramp,
// racks), shipping containers, concrete barriers and crates. Same interface as arena.js so the
// game, bots and tests can run on either map. Also exposes `navBoxes` for the NavMesh builder.
import * as THREE from 'three';

function concreteTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#4a4f55';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    const v = 56 + Math.floor(Math.random() * 28);
    g.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  g.strokeStyle = 'rgba(20,22,26,0.5)';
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

function corrugatedTexture(base, ridge) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, 64, 64);
  for (let x = 0; x < 64; x += 8) {
    g.fillStyle = ridge;
    g.fillRect(x, 0, 3, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildDepot(scene, world, RAPIER) {
  const shootables = [];
  const targets = [];
  const colliders = [];
  const navBoxes = [];

  const floorTex = concreteTexture();
  floorTex.repeat.set(30, 30);

  const matFloor = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.95, metalness: 0.03 });
  const matWall = new THREE.MeshStandardMaterial({ color: 0x666c73, roughness: 0.9, metalness: 0.05 });
  const matWare = new THREE.MeshStandardMaterial({ map: corrugatedTexture('#5c646d', '#6f7883'), roughness: 0.75, metalness: 0.25 });
  const matRack = new THREE.MeshStandardMaterial({ color: 0x3f4c58, roughness: 0.6, metalness: 0.4 });
  const matCrate = new THREE.MeshStandardMaterial({ color: 0x7a623f, roughness: 0.85, metalness: 0.02 });
  const matBarrier = new THREE.MeshStandardMaterial({ color: 0x8b8a80, roughness: 0.92 });
  const containerMats = {
    blue: new THREE.MeshStandardMaterial({ map: corrugatedTexture('#2f4f6e', '#3d6285'), roughness: 0.7, metalness: 0.25 }),
    red: new THREE.MeshStandardMaterial({ map: corrugatedTexture('#7f3129', '#973c33'), roughness: 0.7, metalness: 0.25 }),
    rust: new THREE.MeshStandardMaterial({ map: corrugatedTexture('#7a5836', '#8d6742'), roughness: 0.8, metalness: 0.2 }),
  };

  function addBox(x, y, z, w, h, d, mat, opts = {}) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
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
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), matFloor);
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
  };
}
