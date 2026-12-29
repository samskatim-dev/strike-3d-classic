# STRIKE 3D — technical status (2026-12-29, after the visual + maps stage)

## Summary
Build is tested and live: GitHub Pages https://samskatim-dev.github.io/strike-3d/.
Maps: `arena` (test, default for `?auto=1`), `depot` (bots), `beirut` (first Arabic identity map).
Play flow: open the page → map-select screen (real preview cards) → pick → `?map=<id>` → click to lock mouse.
Automated: headless-Chrome suite (`tools/run_tests.mjs`, sim-clock waits) + map preview generator
(`tools/map_previews.mjs`); report in `test_report.json`, shots in `tests_shots/`, previews in `public/previews/`.

## What works
- **Player / weapon / animation** — unchanged from v0.1 (Rapier character controller, 70 GLB clips,
  hitscan, recoil/spread, reload, ADS, headshots, death).
- **Bots** — NavMesh (recast-navigation 0.44, grid A* fallback), 4 bots on depot and beirut.
- **Graphics layer (`src/gfx.js`)**
  - procedural PBR materials: 8 textured (concrete, sandstone, limestone, wood, metal, painted metal,
    terracotta tile, asphalt) + 4 plain (glass, foliage, lamp, sea); 256² albedo/normal/roughness/AO per
    textured material;
  - sky: equirect gradient canvas + sun glow + optional clouds → `scene.background`, and PMREM
    (`PMREMGenerator.fromEquirectangular`) → `scene.environment` (reflections on glass/metal/sea);
  - presets: `dusk` (arena), `depot`, `beirut` (bright coast day): sun/hemi colour+intensity, fog, exposure,
    shadow frustum half-size (26 / 30 / 38 m), sun direction used for shadow follow;
  - GTAO ambient occlusion via EffectComposer (RenderPass → GTAOPass → OutputPass), `?q=low|med|high`
    (low = no post, med = 8 samples, high = 16); fallback to direct render if the pass fails
    (`state.gfx.post` / `state.gfx.error`);
  - geometry: metric `boxUV` (same texel density on every box), `scaleUV` for planes,
    merged geometry per material (beirut), InstancedMesh (windows, shutters, rails, lamp parts),
    THREE.LOD palms (hi detail 0–34 m, low beyond).
- **Map registry** — `src/maps/registry.js` (id, city/cityEn, country/countryEn, flag, mode, players,
  description, palette, preview path, env preset, lanes) + `src/maps/index.js` (builder wiring).
  Add a map: metadata entry + `src/maps/<id>.js` + one line in BUILDERS.
- **Map-select UI** — `#map-select` grid: preview image (real in-game shot; falls back to palette
  gradient if missing), flag, city + English name, country + mode, description, Play button.
- **Symbolic Beirut map** — 60×51 m playable area: 3 lanes (A west alley / B main street under the
  triple arches / C east street) + 3 cross alleys; T spawn on the Corniche (z=21), CT spawn in the
  north yard (z=-22); 16 building blocks + gate building; ~230 instanced windows, ~40% with wooden
  shutters, 24 balconies with iron railings; 5 lamp posts, 4 palms, 14 barriers, 10 crates, 3 dummies.

## Known gaps (honest)
1. **No texture compression/simplification yet** — three + rapier wasm JS ≈ same as before; textures
   are generated at runtime (no download), geometry is merged/instanced but building blocks are boxes.
2. **GTAO cost** — the AO pass drops headless SwiftShader from ~9.5 to ~1.5–2 wall fps; on a phone GPU
   it should be far cheaper. `?q=low` disables it. No real-phone measurement yet.
3. **Beirut is single-level** — no interiors, no roof access, balconies decorative (no colliders).
4. **Crouch capsule** still not resized; **first person has no arms rig**; single weapon.
5. **Bots** are the same simple patrol/chase AI as stage 4 (no team logic, 1v4 only).
6. **No multiplayer/lobby**, no economy/arsenal.
7. `aoMap` textures are generated but not bound (needs uv1); scene AO comes from the GTAO pass.
8. Preview images: 1024×576 JPEG q86, 3 poses per map (primary + `_b` + `_c`); the card uses the primary.

## Files added/changed in this stage
- new: `src/gfx.js`, `src/mapselect.js`, `src/maps/registry.js`, `src/maps/index.js`,
  `src/maps/beirut.js`, `tools/map_previews.mjs`
- changed: `src/main.js`, `src/arena.js`, `src/depot.js`, `index.html`, `tools/run_tests.mjs`,
  `package.json` (puppeteer-core devDependency), `.github/workflows/ci.yml`

## Backup
- `main` history; branch `backup/v0.1-verified` (pre-visual/pre-maps state).
