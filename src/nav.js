// STRIKE 3D — navigation: builds a Recast NavMesh (recast-navigation 0.44) from the map's solid
// boxes and answers findPath / closestPoint / randomPoint queries. If the WASM NavMesh fails to
// build for any reason, a grid A* over the same boxes takes over so bots always have navigation.
import * as THREE from 'three';

function boxesToMesh(boxes) {
  const posArr = [];
  const idxArr = [];
  let base = 0;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const one = new THREE.Vector3(1, 1, 1);
  const v = new THREE.Vector3();
  for (const b of boxes) {
    const g = new THREE.BoxGeometry(b.w, b.h, b.d).toNonIndexed();
    e.set(b.rx || 0, b.ry || 0, 0);
    q.setFromEuler(e);
    m.compose(new THREE.Vector3(b.x, b.y, b.z), q, one);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      posArr.push(v.x, v.y, v.z);
      idxArr.push(base + i);
    }
    base += p.count;
    g.dispose();
  }
  return { positions: new Float32Array(posArr), indices: new Uint32Array(idxArr) };
}

// ------------------------------------------------------------------ grid fallback
class GridNav {
  constructor(boxes, cell = 0.5) {
    this.cell = cell;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const b of boxes) {
      const ex = b.w / 2 + Math.abs(Math.sin(b.rx || 0)) * (b.d / 2) + Math.abs(Math.sin(b.rx || 0)) * (b.h / 2);
      minX = Math.min(minX, b.x - ex); maxX = Math.max(maxX, b.x + ex);
      minZ = Math.min(minZ, b.z - b.d / 2 - b.h / 2); maxZ = Math.max(maxZ, b.z + b.d / 2 + b.h / 2);
    }
    this.minX = minX; this.minZ = minZ;
    this.nx = Math.ceil((maxX - minX) / cell);
    this.nz = Math.ceil((maxZ - minZ) / cell);
    const N = this.nx * this.nz;
    this.h = new Float32Array(N).fill(-999);
    for (let iz = 0; iz < this.nz; iz++) {
      for (let ix = 0; ix < this.nx; ix++) {
        const x = minX + (ix + 0.5) * cell;
        const z = minZ + (iz + 0.5) * cell;
        let top = -999;
        for (const b of boxes) {
          if (Math.abs(x - b.x) > b.w / 2) continue;
          let y;
          if (!b.rx) {
            if (Math.abs(z - b.z) > b.d / 2) continue;
            y = b.y + b.h / 2;
          } else {
            const c = Math.cos(b.rx), s = Math.sin(b.rx);
            y = b.y + (b.h / 2) / c - (z - b.z) * (s / c);
            const lz = -(y - b.y) * s + (z - b.z) * c;
            if (Math.abs(lz) > b.d / 2) continue;
          }
          if (y > top) top = y;
        }
        this.h[iz * this.nx + ix] = top;
      }
    }
  }

  at(ix, iz) {
    if (ix < 0 || iz < 0 || ix >= this.nx || iz >= this.nz) return -999;
    return this.h[iz * this.nx + ix];
  }

  cellOf(x, z) {
    return [Math.floor((x - this.minX) / this.cell), Math.floor((z - this.minZ) / this.cell)];
  }

  walkable(ix, iz) { return this.at(ix, iz) > -900; }

  nearestWalkable(x, z) {
    const [cx, cz] = this.cellOf(x, z);
    for (let r = 0; r < 14; r++) {
      let best = null, bestD = Infinity;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const ix = cx + dx, iz = cz + dz;
          if (!this.walkable(ix, iz)) continue;
          const px = this.minX + (ix + 0.5) * this.cell, pz = this.minZ + (iz + 0.5) * this.cell;
          const d = (px - x) ** 2 + (pz - z) ** 2;
          if (d < bestD) { bestD = d; best = { x: px, y: this.at(ix, iz), z: pz, ix, iz }; }
        }
      }
      if (best) return best;
    }
    return null;
  }

  closestPoint(p) {
    const n = this.nearestWalkable(p.x, p.z);
    if (!n) return { x: p.x, y: 0, z: p.z };
    return { x: n.x, y: n.y, z: n.z };
  }

  randomPoint(rng = Math.random) {
    for (let i = 0; i < 400; i++) {
      const ix = Math.floor(rng() * this.nx), iz = Math.floor(rng() * this.nz);
      if (!this.walkable(ix, iz)) continue;
      return { x: this.minX + (ix + 0.5) * this.cell, y: this.at(ix, iz), z: this.minZ + (iz + 0.5) * this.cell };
    }
    return { x: 0, y: 0, z: 0 };
  }

  lineOk(ax, az, bx, bz) {
    const dist = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(dist / 0.25));
    let prev = this.at(...this.cellOf(ax, az));
    if (prev < -900) return false;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      const [ix, iz] = this.cellOf(x, z);
      const h = this.at(ix, iz);
      if (h < -900 || Math.abs(h - prev) > 0.55) return false;
      prev = h;
    }
    return true;
  }

  findPath(from, to) {
    const a = this.nearestWalkable(from.x, from.z);
    const b = this.nearestWalkable(to.x, to.z);
    if (!a || !b) return [];
    const W = this.nx, H = this.nz;
    const start = a.iz * W + a.ix, goal = b.iz * W + b.ix;
    if (start === goal) return [{ x: b.x, y: b.y, z: b.z }];
    const gScore = new Float32Array(W * H).fill(Infinity);
    const fScore = new Float32Array(W * H).fill(Infinity);
    const came = new Int32Array(W * H).fill(-1);
    const closed = new Uint8Array(W * H);
    const open = [start];
    gScore[start] = 0;
    fScore[start] = Math.hypot(a.ix - b.ix, a.iz - b.iz);
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    while (open.length) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (fScore[open[i]] < fScore[open[bi]]) bi = i;
      const cur = open.splice(bi, 1)[0];
      if (cur === goal) break;
      if (closed[cur]) continue;
      closed[cur] = 1;
      const cx = cur % W, cz = (cur - cx) / W;
      const ch = this.h[cur];
      for (const [dx, dz] of dirs) {
        const nx2 = cx + dx, nz2 = cz + dz;
        if (nx2 < 0 || nz2 < 0 || nx2 >= W || nz2 >= H) continue;
        const ni = nz2 * W + nx2;
        const nh = this.h[ni];
        if (nh < -900) continue;
        if (Math.abs(nh - ch) > 0.55) continue;
        if (dx && dz) {
          // no corner cutting
          if (this.at(cx + dx, cz) < -900 || this.at(cx, cz + dz) < -900) continue;
          if (Math.abs(this.at(cx + dx, cz) - ch) > 0.55 || Math.abs(this.at(cx, cz + dz) - ch) > 0.55) continue;
        }
        const step = (dx && dz ? Math.SQRT2 : 1) * this.cell;
        const tg = gScore[cur] + step;
        if (tg < gScore[ni]) {
          came[ni] = cur;
          gScore[ni] = tg;
          fScore[ni] = tg + Math.hypot(nx2 - b.ix, nz2 - b.iz) * this.cell;
          if (!closed[ni]) open.push(ni);
        }
      }
    }
    if (came[goal] === -1 && start !== goal) return [];
    const pts = [];
    for (let c = goal; c !== -1; c = came[c]) {
      const ix = c % W, iz = (c - ix) / W;
      pts.push({ x: this.minX + (ix + 0.5) * this.cell, y: this.h[c], z: this.minZ + (iz + 0.5) * this.cell });
      if (c === start) break;
    }
    pts.reverse();
    // string-pull: keep only turning points where the straight line is not clear
    const out = [];
    let i = 0;
    while (i < pts.length - 1) {
      let j = pts.length - 1;
      while (j > i + 1 && !this.lineOk(pts[i].x, pts[i].z, pts[j].x, pts[j].z)) j--;
      out.push(pts[j]);
      i = j;
    }
    return out;
  }
}

// ------------------------------------------------------------------ builder
export async function buildNav(navBoxes) {
  const nav = {
    ready: false, recast: false, polys: 0, error: null,
    query: null, grid: new GridNav(navBoxes),
    closestPoint(p) { return nav._cp(p); },
    findPath(a, b) { return nav._fp(a, b); },
    randomPoint: () => nav.grid.randomPoint(),
  };
  nav._cp = (p) => nav.grid.closestPoint(p);
  nav._fp = (a, b) => nav.grid.findPath(a, b);
  nav.ready = true;

  try {
    const core = await import('recast-navigation');
    const generators = await import('recast-navigation/generators');
    await core.init();
    const { positions, indices } = boxesToMesh(navBoxes);
    const res = generators.generateSoloNavMesh(positions, indices, {
      cs: 0.3, ch: 0.2, walkableSlopeAngle: 50, walkableHeight: 1.7, walkableClimb: 0.45,
      walkableRadius: 0.4, maxEdgeLen: 12, maxSimplificationError: 1.3, minRegionArea: 2,
      mergeRegionArea: 20, maxVertsPerPoly: 6, detailSampleDist: 6, detailSampleMaxError: 1,
    });
    if (!res || !res.success || !res.navMesh) {
      nav.error = (res && res.error) || 'navmesh build failed';
      return nav;
    }
    const query = new core.NavMeshQuery(res.navMesh);
    const polyCount = res.navMesh.getMaxTiles ? 1 : 1;
    nav.query = query;
    nav.navMesh = res.navMesh;
    nav.recast = true;
    nav.polys = polyCount;
    nav._cp = (p) => {
      try {
        const r = query.findClosestPoint(p, { halfExtents: { x: 2, y: 4, z: 2 } });
        if (r && r.success && r.point) return { x: r.point.x, y: r.point.y, z: r.point.z };
      } catch (e) { nav.error = String((e && e.message) || e); }
      return nav.grid.closestPoint(p);
    };
    nav._fp = (a, b) => {
      try {
        const sa = nav._cp(a), sb = nav._cp(b);
        const r = query.computePath(sa, sb);
        if (r && r.success && r.path && r.path.length) {
          return r.path.map((p) => ({ x: p.x, y: p.y, z: p.z }));
        }
      } catch (e) { nav.error = String(e && e.message || e); }
      return nav.grid.findPath(a, b);
    };
  } catch (e) {
    nav.error = String((e && e.message) || e);
  }
  return nav;
}
