// STRIKE 3D — graphics layer:
//  - procedural PBR material factory: canvas -> albedo + normal + roughness + AO maps
//    (concrete, sandstone, limestone, wood, metal, painted metal, terracotta tile, asphalt, glass)
//  - sky dome (equirect canvas) + PMREM environment map for real reflections
//  - per-map lighting / fog / exposure preset (dusk for arena+depot, bright coast day for Beirut)
//  - GTAO ambient occlusion post-processing behind a quality switch (?q=low|med|high)
//  - geometry helpers: metric box UVs (consistent texel density) and UV scaling
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// ------------------------------------------------------------------ noise helpers
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tileNoise(seed, period) {
  const rng = mulberry32(seed);
  const p = period;
  const g = new Float32Array(p * p);
  for (let i = 0; i < g.length; i++) g[i] = rng();
  const at = (ix, iy) => g[(((iy % p) + p) % p) * p + (((ix % p) + p) % p)];
  return (u, v) => {
    const x = u * p, y = v * p;
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}

function fbm(seed, base = 4, oct = 4) {
  const fs = [];
  for (let o = 0; o < oct; o++) fs.push(tileNoise(seed + o * 977, base << o));
  return (u, v) => {
    let s = 0, a = 0.5, n = 0;
    for (let o = 0; o < oct; o++) { s += fs[o](u, v) * a; n += a; a *= 0.5; }
    return s / n;
  };
}

const frac = (x) => x - Math.floor(x);
const hash2 = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

// shared noise fields (pure functions of u,v — reused by every material)
const N_A = fbm(101, 4, 4);   // broad + fine
const N_B = fbm(233, 8, 3);   // medium
const N_C = fbm(577, 2, 3);   // large blotches
const N_D = fbm(911, 16, 2);  // fine speckle

// ------------------------------------------------------------------ material pixel functions
// each writes [r, g, b, height(0..1), roughness(0..1)] into out
function concretePixel(u, v, o) {
  const a = N_A(u, v), c = N_C(u, v), d = N_D(u, v);
  const su = Math.min(frac(u * 2), 1 - frac(u * 2));
  const sv = Math.min(frac(v * 2), 1 - frac(v * 2));
  const seam = su < 0.012 || sv < 0.012;
  const blotch = (c - 0.5) * 26;
  let r = 114 + a * 24 + d * 12 + blotch;
  let g = 118 + a * 24 + d * 12 + blotch;
  let b = 124 + a * 22 + d * 12 + blotch;
  let h = 0.55 + a * 0.25 + d * 0.12;
  let ro = 0.86 + d * 0.1;
  if (seam) { r -= 40; g -= 40; b -= 38; h = 0.12; ro = 0.97; }
  o[0] = r; o[1] = g; o[2] = b; o[3] = h; o[4] = ro;
}

function sandstonePixel(u, v, o) {
  const rows = 4, cols = 2;
  const ry = v * rows, row = Math.floor(ry), fy = ry - row;
  const cx = u * cols + (row % 2 ? 0.5 : 0), col = Math.floor(cx), fx = cx - col;
  const a = N_A(u, v), d = N_D(u, v);
  const tone = hash2(row, col);
  const mortar = fy < 0.05 || fx < 0.035;
  let r = 196 + (tone - 0.5) * 30 + (a - 0.5) * 24 + (d - 0.5) * 12;
  let g = 164 + (tone - 0.5) * 26 + (a - 0.5) * 20 + (d - 0.5) * 10;
  let b = 108 + (tone - 0.5) * 22 + (a - 0.5) * 16 + (d - 0.5) * 8;
  let h = 0.55 + a * 0.22 + tone * 0.12;
  let ro = 0.9;
  if (mortar) { r = 132; g = 108; b = 76; h = 0.1; ro = 0.97; }
  o[0] = r; o[1] = g; o[2] = b; o[3] = h; o[4] = ro;
}

function stonePixel(u, v, o) {
  const a = N_A(u, v), c = N_C(u, v), d = N_D(u, v);
  const su = Math.min(frac(u * 2), 1 - frac(u * 2));
  const sv = Math.min(frac(v * 2), 1 - frac(v * 2));
  const seam = su < 0.01 || sv < 0.01;
  const base = 196 + (c - 0.5) * 22 + (a - 0.5) * 14 + (d - 0.5) * 8;
  let r = base + 6, g = base + 2, b = base - 10;
  let h = 0.5 + a * 0.2 + d * 0.1;
  let ro = 0.84;
  if (seam) { r -= 34; g -= 32; b -= 28; h = 0.15; ro = 0.95; }
  o[0] = r; o[1] = g; o[2] = b; o[3] = h; o[4] = ro;
}

function woodPixel(u, v, o) {
  const planks = 4;
  const pv = v * planks, pl = Math.floor(pv), fv = pv - pl;
  const grain = N_B(u, (v * 5) % 1);
  const fine = N_D(u, (v * 9) % 1);
  const tone = hash2(pl, 7);
  let r = 112 + (tone - 0.5) * 26 + (grain - 0.5) * 26 + (fine - 0.5) * 10;
  let g = 78 + (tone - 0.5) * 20 + (grain - 0.5) * 20 + (fine - 0.5) * 8;
  let b = 48 + (tone - 0.5) * 14 + (grain - 0.5) * 12 + (fine - 0.5) * 6;
  let h = 0.5 + grain * 0.2;
  let ro = 0.82;
  if (fv < 0.06) { r *= 0.45; g *= 0.45; b *= 0.45; h = 0.1; ro = 0.95; }
  o[0] = r; o[1] = g; o[2] = b; o[3] = h; o[4] = ro;
}

function metalPixel(u, v, o) {
  const a = N_A(u, v), s = N_B(u, (v * 7) % 1), d = N_D(u, v);
  const val = 116 + (a - 0.5) * 26 + (s - 0.5) * 18 + (d - 0.5) * 14;
  o[0] = val; o[1] = val + 3; o[2] = val + 8;
  o[3] = 0.5 + s * 0.15;
  o[4] = 0.38 + d * 0.24;
}

function paintedMetalPixel(u, v, o) {
  const a = N_A(u, v), d = N_D(u, v), c = N_C(u, v);
  const val = 168 + (a - 0.5) * 16 + (d - 0.5) * 8 + (c - 0.5) * 14;
  o[0] = val; o[1] = val; o[2] = val;
  o[3] = 0.5 + d * 0.1;
  o[4] = 0.52 + d * 0.16;
}

function tilePixel(u, v, o) {
  const rows = 8, cols = 5;
  const ry = v * rows, row = Math.floor(ry), fy = ry - row;
  const cx = u * cols + (row % 2 ? 0.5 : 0), col = Math.floor(cx), fx = cx - col;
  const arch = Math.abs(fx - 0.5) * 2; // 0 centre .. 1 edge
  const curve = Math.cos((fx - 0.5) * Math.PI); // 1 centre .. 0 edge
  const tone = hash2(row, col + 13);
  const n = N_A(u, v), d = N_D(u, v);
  const shade = 0.62 + 0.38 * curve;
  let r = (172 + (tone - 0.5) * 30 + (n - 0.5) * 16 + (d - 0.5) * 10) * shade;
  let g = (84 + (tone - 0.5) * 20 + (n - 0.5) * 12) * shade;
  let b = (56 + (tone - 0.5) * 14) * shade;
  let h = 0.35 + 0.5 * curve;
  let ro = 0.78 + d * 0.15;
  if (fy < 0.07 || arch > 0.94) { r = 46; g = 28; b = 22; h = 0.05; ro = 0.95; }
  o[0] = r; o[1] = g; o[2] = b; o[3] = h; o[4] = ro;
}

function asphaltPixel(u, v, o) {
  const a = N_A(u, v), c = N_C(u, v), d = N_D(u, v);
  const val = 48 + (c - 0.5) * 14 + (d - 0.5) * 22 + (a - 0.5) * 8;
  o[0] = val; o[1] = val + 2; o[2] = val + 6;
  o[3] = 0.5 + d * 0.2;
  o[4] = 0.94;
}

// ------------------------------------------------------------------ material specs
export const SPECS = {
  concrete: { pixel: concretePixel, tile: 4.0, metalness: 0.04, normalScale: 1.15, envInt: 0.4 },
  sandstone: { pixel: sandstonePixel, tile: 4.0, metalness: 0.02, normalScale: 1.35, envInt: 0.5 },
  stone: { pixel: stonePixel, tile: 3.0, metalness: 0.02, normalScale: 1.0, envInt: 0.55 },
  wood: { pixel: woodPixel, tile: 1.4, metalness: 0.02, normalScale: 1.0, envInt: 0.3 },
  metal: { pixel: metalPixel, tile: 2.0, metalness: 0.85, normalScale: 0.9, envInt: 1.25 },
  paintedMetal: { pixel: paintedMetalPixel, tile: 2.0, metalness: 0.28, normalScale: 0.7, envInt: 0.9 },
  tile: { pixel: tilePixel, tile: 2.2, metalness: 0.02, normalScale: 1.5, envInt: 0.45 },
  asphalt: { pixel: asphaltPixel, tile: 5.0, metalness: 0.02, normalScale: 0.8, envInt: 0.25 },
  glass: { plain: { color: 0x0e1c26, roughness: 0.06, metalness: 0.15, envMapIntensity: 1.8 }, tile: 1.0 },
  foliage: { plain: { color: 0x3e6b2e, roughness: 0.86, metalness: 0.0, envMapIntensity: 0.35 }, tile: 1.0 },
  lamp: { plain: { color: 0xfff1c8, emissive: 0xffd27a, emissiveIntensity: 1.7, roughness: 0.4 }, tile: 1.0 },
  seafoam: { plain: { color: 0x2d6f95, roughness: 0.12, metalness: 0.05, envMapIntensity: 1.7 }, tile: 1.0 },
};

// ------------------------------------------------------------------ texture synthesis
function canvasFrom(data, size) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const g = c.getContext('2d');
  g.putImageData(new ImageData(data, size, size), 0, 0);
  return c;
}

function buildSurface(spec) {
  const size = 256;
  const albedo = new Uint8ClampedArray(size * size * 4);
  const height = new Float32Array(size * size);
  const roughData = new Uint8ClampedArray(size * size * 4);
  const aoData = new Uint8ClampedArray(size * size * 4);
  const o = [0, 0, 0, 0, 0];
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      spec.pixel(u, v, o);
      const i = (y * size + x) * 4;
      albedo[i] = o[0]; albedo[i + 1] = o[1]; albedo[i + 2] = o[2]; albedo[i + 3] = 255;
      height[y * size + x] = o[3];
      const ro = Math.max(0, Math.min(1, o[4])) * 255;
      roughData[i] = ro; roughData[i + 1] = ro; roughData[i + 2] = ro; roughData[i + 3] = 255;
    }
  }
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  const normalData = new Uint8ClampedArray(size * size * 4);
  const strength = spec.normalStrength === undefined ? 7 : spec.normalStrength;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const c = at(x, y);
      // ambient occlusion from the height cavity
      const avg = (at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1)) * 0.25;
      const ao = Math.max(0.35, Math.min(1, 0.74 + (c - avg) * 2.2 + c * 0.24));
      aoData[i] = ao * 255; aoData[i + 1] = ao * 255; aoData[i + 2] = ao * 255; aoData[i + 3] = 255;
      // normal from the height gradient
      let nx = -(at(x + 1, y) - at(x - 1, y)) * strength;
      let ny = (at(x, y + 1) - at(x, y - 1)) * strength;
      let nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nx /= l; ny /= l; nz /= l;
      normalData[i] = (nx * 0.5 + 0.5) * 255;
      normalData[i + 1] = (ny * 0.5 + 0.5) * 255;
      normalData[i + 2] = (nz * 0.5 + 0.5) * 255;
      normalData[i + 3] = 255;
    }
  }
  const mk = (data, srgb) => {
    const t = new THREE.CanvasTexture(canvasFrom(data, size));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  };
  return {
    map: mk(albedo, true),
    normalMap: mk(normalData, false),
    roughnessMap: mk(roughData, false),
    aoMap: mk(aoData, false),
  };
}

// ------------------------------------------------------------------ lighting presets (per map)
export const PRESETS = {
  dusk: {
    sky: ['#0a1018', '#233850', '#6f8294', '#1b2027'],
    sun: '#fff0d8', sunI: 2.5, hemi: '#d6e2ff', ground: '#2a2f26', hemiI: 0.55,
    fog: 0x10151c, fogNear: 40, fogFar: 115, exposure: 1.0,
    shadowHalf: 26, shadowNear: 1, shadowFar: 95, sunDir: [18, 28, 14], envInt: 0.75,
    clouds: 0, sunGlow: 'rgba(255,236,196,0.8)',
  },
  depot: {
    sky: ['#0b1220', '#27405c', '#7a8fa1', '#1c2229'],
    sun: '#f4ecdc', sunI: 2.4, hemi: '#ccdcff', ground: '#2b2f2c', hemiI: 0.5,
    fog: 0x131b24, fogNear: 55, fogFar: 175, exposure: 1.0,
    shadowHalf: 30, shadowNear: 1, shadowFar: 110, sunDir: [20, 30, 16], envInt: 0.7,
    clouds: 0, sunGlow: 'rgba(240,236,220,0.7)',
  },
  beirut: {
    sky: ['#2a6cb8', '#7fb6e4', '#cfe4f2', '#8b9aa4'],
    sun: '#fff4de', sunI: 3.0, hemi: '#c8e4ff', ground: '#b39a70', hemiI: 0.5,
    fog: 0xbcd7ea, fogNear: 75, fogFar: 250, exposure: 0.95,
    shadowHalf: 38, shadowNear: 1, shadowFar: 150, sunDir: [26, 40, 18], envInt: 0.9,
    clouds: 18, sunGlow: 'rgba(255,250,230,0.95)',
  },
};

// ------------------------------------------------------------------ geometry helpers
// metric box UVs: every face gets UVs measured in metres / tile, so a shared material keeps the
// same texel density on a 0.4 m railing bar and a 30 m wall.
export function boxUV(w, h, d, tile = 2.5) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    const su = faces[f][0] / tile, sv = faces[f][1] / tile;
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, uv.getX(k) * su, uv.getY(k) * sv);
    }
  }
  uv.needsUpdate = true;
  return g;
}

export function scaleUV(geom, su, sv) {
  const uv = geom.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  uv.needsUpdate = true;
  return geom;
}

// ------------------------------------------------------------------ Gfx
export class Gfx {
  constructor({ renderer, scene, camera }) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.mats = {};
    this.textures = {};
    this.textureCount = 0;
    this.quality = 'med';
    this.post = false;
    this.composer = null;
    this.gtao = null;
    this.error = null;
    this.skyTex = null;
    this.envRT = null;
    this.presetName = 'dusk';
    this.preset = PRESETS.dusk;
  }

  material(name, tint) {
    const key = tint ? `${name}:${tint}` : name;
    if (this.mats[key]) return this.mats[key];
    const spec = SPECS[name];
    if (!spec) throw new Error('gfx: unknown material ' + name);
    let mat;
    if (spec.plain) {
      mat = new THREE.MeshStandardMaterial({ ...spec.plain });
    } else {
      if (!this.textures[name]) {
        this.textures[name] = buildSurface(spec);
        this.textureCount += 4;
      }
      const t = this.textures[name];
      mat = new THREE.MeshStandardMaterial({
        map: t.map,
        normalMap: t.normalMap,
        roughnessMap: t.roughnessMap,
        roughness: 1.0,
        metalness: spec.metalness || 0,
        envMapIntensity: spec.envInt === undefined ? 0.5 : spec.envInt,
      });
      const ns = spec.normalScale || 1;
      mat.normalScale.set(ns, ns);
    }
    if (tint) mat.color.setHex(tint);
    mat.userData.tile = spec.tile || 2.5;
    mat.name = key;
    this.mats[key] = mat;
    return mat;
  }

  buildSky(p) {
    const renderer = this.renderer;
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 512;
    const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, 512);
    grd.addColorStop(0.0, p.sky[0]);
    grd.addColorStop(0.4, p.sky[1]);
    grd.addColorStop(0.5, p.sky[2]);
    grd.addColorStop(0.56, p.sky[3]);
    grd.addColorStop(1.0, p.sky[3]);
    g.fillStyle = grd;
    g.fillRect(0, 0, 1024, 512);

    // soft cloud streaks near the horizon
    if (p.clouds > 0) {
      const rng = mulberry32(4242);
      for (let i = 0; i < p.clouds; i++) {
        const cx = rng() * 1024;
        const cy = 60 + rng() * 170;
        const rx = 70 + rng() * 150;
        const ry = 10 + rng() * 22;
        const cg = g.createRadialGradient(cx, cy, 0, cx, cy, rx);
        cg.addColorStop(0, 'rgba(255,255,255,0.42)');
        cg.addColorStop(0.5, 'rgba(255,255,255,0.16)');
        cg.addColorStop(1, 'rgba(255,255,255,0)');
        g.save();
        g.translate(cx, cy);
        g.scale(1, ry / rx);
        g.translate(-cx, -cy);
        g.fillStyle = cg;
        g.fillRect(cx - rx, cy - rx, rx * 2, rx * 2);
        g.restore();
      }
    }

    // sun glow
    const [sx, sy, sz] = p.sunDir;
    const len = Math.hypot(sx, sy, sz);
    const elev = Math.asin(sy / len);
    const az = Math.atan2(sx, sz);
    const su = ((0.5 + az / (2 * Math.PI)) % 1 + 1) % 1;
    const sv = Math.max(0.02, Math.min(0.48, 0.5 - elev / Math.PI));
    const scx = su * 1024, scy = sv * 512;
    const sg = g.createRadialGradient(scx, scy, 0, scx, scy, 150);
    sg.addColorStop(0, p.sunGlow || 'rgba(255,245,220,0.9)');
    sg.addColorStop(0.22, 'rgba(255,240,210,0.32)');
    sg.addColorStop(1, 'rgba(255,240,210,0)');
    g.fillStyle = sg;
    g.fillRect(scx - 150, scy - 150, 300, 300);

    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const rt = pmrem.fromEquirectangular(tex);
    if (this.envRT) this.envRT.dispose();
    if (this.skyTex) this.skyTex.dispose();
    this.envRT = rt;
    this.skyTex = tex;
    pmrem.dispose();
    return { tex, env: rt.texture };
  }

  applyPreset(name, { scene = this.scene, sun, hemi, renderer = this.renderer } = {}) {
    const p = PRESETS[name] || PRESETS.dusk;
    this.presetName = PRESETS[name] ? name : 'dusk';
    this.preset = p;
    const sky = this.buildSky(p);
    scene.background = sky.tex;
    scene.environment = sky.env;
    if ('environmentIntensity' in scene) scene.environmentIntensity = p.envInt;
    scene.fog = new THREE.Fog(p.fog, p.fogNear, p.fogFar);
    if (sun) {
      sun.color.set(p.sun);
      sun.intensity = p.sunI;
      const sc = sun.shadow.camera;
      sc.left = -p.shadowHalf; sc.right = p.shadowHalf;
      sc.top = p.shadowHalf; sc.bottom = -p.shadowHalf;
      sc.near = p.shadowNear; sc.far = p.shadowFar;
      sc.updateProjectionMatrix();
    }
    if (hemi) {
      hemi.color.set(p.hemi);
      hemi.groundColor.set(p.ground);
      hemi.intensity = p.hemiI;
    }
    if (renderer) renderer.toneMappingExposure = p.exposure;
    return p;
  }

  setQuality(q) {
    if (q !== 'low' && q !== 'med' && q !== 'high') q = 'med';
    this.quality = q;
    if (q === 'low') {
      this.post = false; this.composer = null; this.gtao = null;
      return;
    }
    try {
      const renderer = this.renderer;
      const size = renderer.getSize(new THREE.Vector2());
      const dpr = renderer.getPixelRatio();
      const composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(this.scene, this.camera));
      const gtao = new GTAOPass(this.scene, this.camera, size.x * dpr, size.y * dpr);
      const samples = q === 'high' ? 16 : 8;
      if (typeof gtao.updateGtaoMaterial === 'function') {
        gtao.updateGtaoMaterial({
          radius: 0.28, distanceExponent: 1.2, thickness: 1.4, distanceFallOff: 1,
          scale: 1.1, samples, screenSpaceRadius: false,
        });
      }
      if (typeof gtao.updatePdMaterial === 'function') {
        gtao.updatePdMaterial({
          lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 4, radiusExponent: 1,
          rings: 2, samples: q === 'high' ? 16 : 8,
        });
      }
      if (GTAOPass.OUTPUT && GTAOPass.OUTPUT.Default !== undefined) gtao.output = GTAOPass.OUTPUT.Default;
      gtao.blendIntensity = 0.9;
      composer.addPass(gtao);
      composer.addPass(new OutputPass());
      composer.setSize(size.x, size.y);
      this.composer = composer;
      this.gtao = gtao;
      this.post = true;
      this.error = null;
    } catch (e) {
      this.error = String((e && e.message) || e);
      this.post = false;
      this.composer = null;
      this.gtao = null;
    }
  }

  setSize(w, h) {
    if (this.composer) this.composer.setSize(w, h);
  }

  render() {
    if (this.post && this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  info() {
    return {
      env: !!this.scene.environment,
      post: this.post,
      gtao: !!this.gtao,
      quality: this.quality,
      sky: this.presetName,
      materials: Object.keys(this.mats).length,
      textures: this.textureCount,
      error: this.error,
    };
  }
}
