// STRIKE 3D — "BEIRUT" map (first Arabic identity map): downtown Beirut on the Corniche.
// Sandstone buildings with ashlar blocks, a triple-arch gate (قناطر ثلاثية) over the main
// street, red-tile roofs, iron balconies, the Corniche with palms and lamp posts, and the sea.
// Three lanes: A = الحيّ (west street), B = الوسط (main street under the arches), C = الكورنيش (east).
// Team spawns at both ends (T on the Corniche, CT in the north yard), 4 bot spawns, waypoints, nav.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boxUV, scaleUV } from '../gfx.js';

const hash2 = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

export function buildBeirut(scene, world, RAPIER, gfx) {
  const shootables = [];
  const targets = [];
  const colliders = [];
  const navBoxes = [];

  // ---------------------------------------------------------------- materials (shared PBR factory)
  const sand = gfx.material('sandstone');
  const sandWarm = gfx.material('sandstone', 0xf6e6c8);
  const trim = gfx.material('stone');
  const roof = gfx.material('tile');
  const wood = gfx.material('wood');
  const metal = gfx.material('metal');
  const glass = gfx.material('glass');
  const asphalt = gfx.material('asphalt');
  const concrete = gfx.material('concrete', 0xf0ece2);
  const seaMat = gfx.material('seafoam');
  const foliage = gfx.material('foliage');
  const lampMat = gfx.material('lamp');
  const trunkMat = gfx.material('wood', 0xd8b88c);

  // ---------------------------------------------------------------- batching helpers
  const batch = new Map(); // material key -> { mat, geoms[] } (merged into one mesh per material)
  const inst = new Map();  // material key -> { mat, geo, items[] } (one InstancedMesh per material)

  function addCollider(x, y, z, w, h, d, nav = true) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    colliders.push(world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z), body));
    if (nav) navBoxes.push({ x, y, z, w, h, d, rx: 0 });
  }

  function pushGeo(mat, geo) {
    const key = mat.name || mat.uuid;
    if (!batch.has(key)) batch.set(key, { mat, geoms: [] });
    batch.get(key).geoms.push(geo);
  }

  // visual box merged into its material batch; adds a Rapier cuboid (+ nav box) unless collider:false
  function box(mat, x, y, z, w, h, d, opts = {}) {
    const geo = boxUV(w, h, d, mat.userData.tile || 2.5);
    geo.translate(x, y, z);
    pushGeo(mat, geo);
    if (opts.collider !== false) addCollider(x, y, z, w, h, d, opts.nav !== false);
  }

  function instBox(mat, x, y, z, w, h, d) {
    const key = mat.name || mat.uuid;
    if (!inst.has(key)) inst.set(key, { mat, geo: new THREE.BoxGeometry(1, 1, 1), items: [] });
    inst.get(key).items.push({ x, y, z, w, h, d });
  }

  // ---------------------------------------------------------------- ground + sea
  // ground: x -30..30, z -27..24 (asphalt street)
  const ground = new THREE.Mesh(
    scaleUV(new THREE.PlaneGeometry(60, 51), 60 / (asphalt.userData.tile || 5), 51 / (asphalt.userData.tile || 5)),
    asphalt
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, 0, -1.5);
  ground.receiveShadow = true;
  ground.name = 'ground';
  scene.add(ground);
  shootables.push(ground);
  addCollider(0, -0.5, -1.5, 60, 1, 51, true);

  // Corniche paving strip (z 18..24)
  const paving = new THREE.Mesh(scaleUV(new THREE.PlaneGeometry(59, 6), 59 / 3, 6 / 3), trim);
  paving.rotation.x = -Math.PI / 2;
  paving.position.set(0, 0.02, 21);
  paving.receiveShadow = true;
  paving.name = 'corniche_paving';
  scene.add(paving);
  shootables.push(paving);

  // the sea beyond the parapet
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(400, 220), seaMat);
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, -1.1, 24 + 110);
  sea.name = 'sea';
  scene.add(sea);

  // ---------------------------------------------------------------- perimeter
  box(sand, 0, 3.2, -27.3, 60, 6.4, 0.6);        // north back wall
  box(sand, -29.8, 3.2, -1.5, 0.6, 6.4, 51.4);    // west wall
  box(sand, 29.8, 3.2, -1.5, 0.6, 6.4, 51.4);     // east wall
  // sea parapet along z = 24.1 (balustrade look)
  box(trim, 0, 0.6, 24.1, 59.2, 1.2, 0.6);
  for (let x = -28; x <= 28; x += 7) box(trim, x, 0.85, 24.1, 0.7, 1.7, 0.9, { collider: false });

  // ---------------------------------------------------------------- building blocks
  // four columns of blocks separated by three lanes; four z-segments separated by 3 cross alleys
  const COLS = [['WO', -29, -22], ['WI', -14, -4.5], ['EI', 4.5, 14], ['EO', 22, 29]];
  const SEG = [[-18, -10.5], [-7.5, 0], [3, 10.5], [13, 18]];
  const HEIGHTS = {
    WO: [11, 9.5, 10.5, 8.5],
    WI: [8.5, 9, 8, 7.5],
    EI: [9, 8, 8.5, 7],
    EO: [10, 11, 9, 8.5],
  };
  // exterior faces that look onto a lane (plane x = at, outward sign)
  const FACES = {
    WO: [[-22, 1]],
    WI: [[-14, -1], [-4.5, 1]],
    EI: [[4.5, -1], [14, 1]],
    EO: [[22, -1]],
  };

  for (const [cname, x0, x1] of COLS) {
    const cx = (x0 + x1) / 2, w = x1 - x0;
    for (let si = 0; si < SEG.length; si++) {
      const [z0, z1] = SEG[si];
      const cz = (z0 + z1) / 2, d = z1 - z0;
      const h = HEIGHTS[cname][si];
      const mat = si % 2 === 0 ? sand : sandWarm;
      box(mat, cx, h / 2, cz, w, h, d);                                         // body (+collider +nav)
      box(trim, cx, h - 0.1, cz, w + 0.36, 0.32, d + 0.36, { collider: false }); // cornice band
      box(roof, cx, h + 0.2, cz, w + 0.5, 0.4, d + 0.5, { collider: false });    // red tile roof
    }
  }

  // ---------------------------------------------------------------- windows / shutters / sills
  function addWindows(axis, at, from, to, h, out) {
    const len = to - from;
    const cols = Math.max(1, Math.round(len / 2.6));
    for (let fy = 3.0; fy < h - 1.6; fy += 2.8) {
      for (let i = 0; i < cols; i++) {
        const c = from + (len * (i + 0.5)) / cols;
        const hv = hash2(Math.round(c * 3), Math.round(fy * 2) + Math.round(at * 5));
        if (axis === 'x') {
          instBox(glass, at, fy + 0.75, c, 0.14, 1.5, 1.05);
          if (hv < 0.4) {
            instBox(wood, at + out * 0.05, fy + 0.75, c - 0.75, 0.08, 1.5, 0.45);
            instBox(wood, at + out * 0.05, fy + 0.75, c + 0.75, 0.08, 1.5, 0.45);
          }
          box(trim, at + out * 0.08, fy - 0.05, c, 0.2, 0.1, 1.3, { collider: false });
        } else {
          instBox(glass, c, fy + 0.75, at, 1.05, 1.5, 0.14);
          if (hv < 0.4) {
            instBox(wood, c - 0.75, fy + 0.75, at + out * 0.05, 0.45, 1.5, 0.08);
            instBox(wood, c + 0.75, fy + 0.75, at + out * 0.05, 0.45, 1.5, 0.08);
          }
          box(trim, c, fy - 0.05, at + out * 0.08, 1.3, 0.1, 0.2, { collider: false });
        }
      }
    }
  }

  for (const [cname, x0, x1] of COLS) {
    for (let si = 0; si < SEG.length; si++) {
      const [z0, z1] = SEG[si];
      const h = HEIGHTS[cname][si];
      for (const [at, out] of FACES[cname]) addWindows('x', at, z0 + 1.0, z1 - 1.0, h, out);
      if (si === 0) addWindows('z', z0, x0 + 1.0, x1 - 1.0, h, -1);
      if (si === SEG.length - 1) addWindows('z', z1, x0 + 1.0, x1 - 1.0, h, 1);
    }
  }

  // ---------------------------------------------------------------- balconies (main street faces)
  function addBalcony(x, y, z, dir) {
    const depth = 0.95, width = 2.2;
    const cx = x + (dir * depth) / 2;
    box(trim, cx, y, z, depth, 0.16, width, { collider: false });                        // slab
    box(trim, cx - dir * depth * 0.3, y - 0.3, z - width * 0.35, 0.12, 0.6, 0.12, { collider: false }); // brackets
    box(trim, cx - dir * depth * 0.3, y - 0.3, z + width * 0.35, 0.12, 0.6, 0.12, { collider: false });
    const railX = x + dir * (depth - 0.06);
    instBox(metal, railX, y + 0.95, z, 0.05, 0.05, width);
    instBox(metal, railX, y + 0.14, z, 0.05, 0.05, width);
    instBox(metal, x + dir * 0.05, y + 0.95, z - width / 2 + 0.05, depth, 0.05, 0.05);
    instBox(metal, x + dir * 0.05, y + 0.95, z + width / 2 - 0.05, depth, 0.05, 0.05);
    const bars = 11;
    for (let i = 0; i < bars; i++) {
      const bz = z - width / 2 + 0.1 + ((width - 0.2) * i) / (bars - 1);
      instBox(metal, railX, y + 0.55, bz, 0.04, 0.82, 0.04);
    }
    for (const side of [-1, 1]) {
      for (const t of [0.35, 0.7]) instBox(metal, x + dir * depth * t, y + 0.55, z + side * (width / 2 - 0.05), 0.04, 0.82, 0.04);
    }
  }

  for (let si = 0; si < SEG.length; si++) {
    const [z0, z1] = SEG[si];
    const cz = (z0 + z1) / 2, d = z1 - z0;
    for (const [cname, fx, dir] of [['WI', -4.5, 1], ['EI', 4.5, -1]]) {
      const h = HEIGHTS[cname][si];
      for (const fy of [3.0, 5.8]) {
        if (fy + 2.0 > h) continue;
        addBalcony(fx, fy, cz - d * 0.24, dir);
        addBalcony(fx, fy, cz + d * 0.24, dir);
      }
    }
  }

  // ---------------------------------------------------------------- triple-arch gate (قناطر ثلاثية)
  {
    const shape = new THREE.Shape();
    shape.moveTo(-4.5, 0); shape.lineTo(4.5, 0); shape.lineTo(4.5, 5.2); shape.lineTo(-4.5, 5.2);
    shape.closePath();
    for (const cx of [-2.8, 0, 2.8]) {
      const r = 1.1, spring = 2.6;
      const hole = new THREE.Path();
      hole.moveTo(cx - r, 0);
      hole.lineTo(cx - r, spring);
      hole.absarc(cx, spring, r, Math.PI, 0, true);
      hole.lineTo(cx + r, 0);
      hole.closePath();
      shape.holes.push(hole);
    }
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 1.4, bevelEnabled: false, curveSegments: 14 });
    scaleUV(geo, 1 / (sand.userData.tile || 4), 1 / (sand.userData.tile || 4));
    geo.translate(0, 0, 0.8); // z 0.8 .. 2.2 -> centred on z = 1.5
    const arch = new THREE.Mesh(geo, sand);
    arch.castShadow = true;
    arch.receiveShadow = true;
    arch.name = 'beirut_arches';
    scene.add(arch);
    shootables.push(arch);

    // colliders: 4 piers (nav boxes) + lintel above the openings (no nav box so lanes stay walkable)
    for (const px of [-4.2, -1.4, 1.4, 4.2]) addCollider(px, 1.3, 1.5, 0.6, 2.6, 1.4, true);
    addCollider(0, 3.9, 1.5, 9, 2.6, 1.4, false);
    // building above the gate
    box(sandWarm, 0, 7.2, 1.5, 9, 4, 2.8, { nav: false });
    box(trim, 0, 9.05, 1.5, 9.4, 0.3, 3.2, { collider: false });
    box(roof, 0, 9.4, 1.5, 9.6, 0.4, 3.4, { collider: false });
    for (const dx of [-2.6, 0, 2.6]) {
      instBox(glass, dx, 7.4, 0.08, 1.2, 1.5, 0.14);
      instBox(glass, dx, 7.4, 2.92, 1.2, 1.5, 0.14);
    }
  }

  // ---------------------------------------------------------------- corniche props: lamps + palms
  for (const lx of [-24, -12, 0, 12, 24]) {
    instBox(metal, lx, 2.1, 23, 0.14, 4.2, 0.14);
    instBox(metal, lx, 4.25, 22.7, 0.1, 0.1, 0.7);
    instBox(lampMat, lx, 4.1, 22.45, 0.34, 0.3, 0.34);
    addCollider(lx, 2.1, 23, 0.24, 4.2, 0.24, false);
  }

  function addPalm(x, z) {
    const lod = new THREE.LOD();
    const hi = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 4.2, 7), trunkMat);
    trunk.position.y = 2.1;
    trunk.castShadow = true;
    hi.add(trunk);
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), foliage);
    crown.position.y = 4.3;
    crown.castShadow = true;
    hi.add(crown);
    for (let i = 0; i < 7; i++) {
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 0.55), foliage);
      const a = (i / 7) * Math.PI * 2;
      leaf.position.set(Math.cos(a) * 1.0, 4.18 - 0.12 * (i % 2), Math.sin(a) * 1.0);
      leaf.rotation.set(0, -a, -0.42);
      leaf.castShadow = true;
      hi.add(leaf);
    }
    const lo = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 4.2, 4), trunkMat);
    lo.position.y = 2.1;
    lod.addLevel(hi, 0);
    lod.addLevel(lo, 34);
    lod.position.set(x, 0, z);
    scene.add(lod);
    addCollider(x, 2.1, z, 0.5, 4.2, 0.5, false);
  }
  for (const [px, pz] of [[-18, 22], [-6, 22], [6, 22], [18, 22]]) addPalm(px, pz);

  // ---------------------------------------------------------------- cover: concrete barriers + crates
  const barriers = [
    [0, 8, 2.4, 0.6], [0, -4, 2.4, 0.6],
    [-18.5, 16, 0.6, 2.4], [-18.5, 5, 2.4, 0.6], [-18.5, -5, 0.6, 2.4], [-18.5, -16, 2.4, 0.6],
    [18.5, 16, 0.6, 2.4], [18.5, 5, 2.4, 0.6], [18.5, -5, 0.6, 2.4], [18.5, -16, 2.4, 0.6],
    [9, -9, 0.6, 2.4], [-9, 11.7, 0.6, 2.4],
    [-6, -22.5, 2.4, 0.6], [6, -22.5, 2.4, 0.6],
  ];
  for (const [x, z, w, d] of barriers) box(concrete, x, 0.55, z, w, 1.1, d);

  const crates = [
    [3, 12, 1.2, 1.2], [-3, -2, 1.2, 1.2], [18.5, 10, 1.2, 1.2], [-18.5, 12, 1.2, 1.2],
    [10, -21, 1.4, 1.4], [-12, 8, 1.3, 1.3], [16, 20.5, 1.2, 1.2], [-16, 20.5, 1.2, 1.2],
  ];
  for (const [x, z, w, d] of crates) box(wood, x, 0.6, z, w, 1.2, d);
  box(wood, 3, 1.55, 12, 1.0, 0.7, 1.0);
  box(wood, -3, 1.55, -2, 1.0, 0.7, 1.0);

  // ---------------------------------------------------------------- target dummies
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x8a3a2e, roughness: 0.85 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.75 });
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

    const fb = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    colliders.push(world.createCollider(RAPIER.ColliderDesc.capsule(0.4, 0.27).setTranslation(x, 0.85, z), fb));

    scene.add(group);
    targets.push(target);
    return target;
  }
  addTarget(0, 0, 14);
  addTarget(1, -18.5, 9);
  addTarget(2, 18.5, 7.5);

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

  // ---------------------------------------------------------------- build merged + instanced meshes
  for (const { mat, geoms } of batch.values()) {
    const merged = mergeGeometries(geoms, false);
    for (const g of geoms) g.dispose();
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = 'beirut_' + (mat.name || 'mat');
    scene.add(mesh);
    shootables.push(mesh);
  }

  {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    for (const { mat, geo, items } of inst.values()) {
      const mesh = new THREE.InstancedMesh(geo, mat, items.length);
      items.forEach((it, i) => {
        p.set(it.x, it.y, it.z);
        s.set(it.w, it.h, it.d);
        m.compose(p, q, s);
        mesh.setMatrixAt(i, m);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      if (typeof mesh.computeBoundingSphere === 'function') mesh.computeBoundingSphere();
      mesh.name = 'beirut_inst_' + (mat.name || 'mat');
      scene.add(mesh);
      shootables.push(mesh);
    }
  }

  // ---------------------------------------------------------------- gameplay data
  const waypoints = [
    // lane A (west, الحيّ) x = -18.5
    [-18.5, 0, 20], [-18.5, 0, 14], [-18.5, 0, 3], [-18.5, 0, -4], [-18.5, 0, -9], [-18.5, 0, -15], [-18.5, 0, -21],
    // lane B (centre, الوسط) x = 0 — through the arches
    [0, 0, 20], [0, 0, 14], [0, 0, 6], [0, 0, -3], [0, 0, -9], [0, 0, -14], [0, 0, -21],
    // lane C (east, الكورنيش) x = 18.5
    [18.5, 0, 20], [18.5, 0, 14], [18.5, 0, 3], [18.5, 0, -4], [18.5, 0, -9], [18.5, 0, -15], [18.5, 0, -21],
    // cross alleys (z = -9, 1.5, 11.7)
    [-9, 0, -9], [9, 0, -9],
    [-9, 0, 1.5], [9, 0, 1.5],
    [-18.5, 0, 11.7], [-9, 0, 11.7], [9, 0, 11.7], [18.5, 0, 11.7],
    // spawn yards + corniche
    [0, 0, -22], [-10, 0, -22], [10, 0, -22], [-10, 0, 21], [10, 0, 21],
  ];

  return {
    name: 'beirut', shootables, targets, colliders, resetTargets, ground, navBoxes,
    spawn: new THREE.Vector3(0, 0, 21),
    teamSpawns: {
      T: [[0, 21], [-8, 21], [8, 21], [-16, 21], [16, 21]],
      CT: [[0, -22], [-12, -22], [12, -22], [-6, -20.5], [6, -20.5]],
    },
    lanes: { A: { x: -18.5 }, B: { x: 0 }, C: { x: 18.5 } },
    botSpawns: [[0, -22], [-12, -22], [12, -22], [-6, -20]],
    waypoints,
    previews: [
      { x: 0, y: 1.75, z: 20.5, yaw: 0, pitch: -0.02 },
      { x: 0, y: 30, z: 36, yaw: 0, pitch: -0.62 },
      { x: -18.5, y: 1.75, z: 16, yaw: 0, pitch: -0.01 },
    ],
  };
}
