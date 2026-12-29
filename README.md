# STRIKE 3D — competitive realistic FPS (R&D build)

A Counter-Strike-style first-person shooter on the pinned stack (three 0.187 + rapier3d-compat +
recast-navigation + vite). Every stage ships with automated headless-Chrome tests and a live preview.

- **Play (GitHub Pages):** https://samskatim-dev.github.io/strike-3d/ — pick a map on the select screen
- **Test report:** `test_report.json` · shots in `tests_shots/` · map previews in `public/previews/`
- **Progress / resume notes:** `PROGRESS.md` · technical status: `docs/STATUS.md` · Arabic plan: `docs/PLAN-AR.md`

## Maps (map registry)

| id | Map | Mode | Notes |
|---|---|---|---|
| `arena` | ساحة الاختبار / Test Arena | training (1 + 3 dummies) | default for `?auto=1` |
| `depot` | المستودع / Depot | 1 vs 4 bots | warehouse yard, containers |
| `beirut` | بيروت / Beirut (لبنان) | 1 vs 4 bots, lanes A/B/C | sandstone blocks, triple-arch gate, tile roofs, balconies, Corniche + sea |

`?map=<id>` boots a map directly · no `?map=` shows the **map-select screen** (real preview card per map,
city/country, mode, description, Play) · `?q=low|med|high` sets the graphics quality (default `med`:
GTAO on).

Adding a map: metadata in `src/maps/registry.js`, builder in `src/maps/<id>.js` (same interface as
`arena.js`: `shootables, targets, colliders, resetTargets, ground, navBoxes, spawn, botSpawns, waypoints,
previews`), one line in `src/maps/index.js`. `tools/map_previews.mjs` then generates its preview shots.

## Stack (pinned)

| Need | Library | Version |
|---|---|---|
| Renderer | three | 0.187.0 |
| Physics | @dimforge/rapier3d-compat (KinematicCharacterController) | 0.21.0 |
| Navigation | recast-navigation (NavMesh) + grid A* fallback | 0.44.0 |
| glTF + animation | GLTFLoader + AnimationMixer + MeshoptDecoder (three/addons) | r187 |
| Bundler | vite | 8.4.6 |
| Tests / previews | puppeteer-core (devDependency, CI only) | 23.x |

## Graphics (src/gfx.js)

- procedural PBR materials (canvas → albedo + normal + roughness + AO): concrete, sandstone,
  limestone, wood, metal, painted metal, terracotta tile, asphalt + plain glass / foliage / lamp / sea;
- equirect sky texture + PMREM `scene.environment` reflections, per-map lighting presets
  (dusk / depot / beirut) with sun, hemisphere, fog, exposure and shadow frustum;
- GTAO ambient occlusion post pass (EffectComposer → GTAOPass → OutputPass) behind `?q=`;
- metric box UVs, merged geometry per material, InstancedMesh (windows, shutters, rails, lamps),
  THREE.LOD (palms).

## Gameplay (unchanged from v0.1)

Rapier kinematic capsule (run 4.6, sprint 6.3, crouch 1.7, jump 6.6 m/s), 70-clip AnimationMixer state
machine with crossfades, hitscan rifle (spread, recoil, 30/90, reload 2.6 s, ADS FOV 75→50, headshot
x2.6), impact decals/sparks, WebAudio, GLB viewmodel, bots with NavMesh pathing, player health + respawn,
top/third-person camera (V).

## Tests (`tools/run_tests.mjs`)

T1 boot · T2 walk · T3 sprint · T4 jump · T5 crouch · T6 ramp · T7 stairs · T8 collision · T9 idle anim ·
T10 shoot body · T11 headshot · T12 recoil+spread · T13 reload · T14 ADS · T15 death anim · T16 3rd person ·
T17 perf · T20 gfx (materials + env + AO pass) · mobile 844×390 · T21 map-select UI · T19 depot smoke ·
T18 bots move / kill / respawn · T22 beirut (loads, nav, 4 bots move, wall collision, shots).

## Controls

WASD / arrows · Shift sprint · Space jump · C crouch · R reload · RMB aim · LMB fire · V camera · Esc unlock.
Touch: left joystick, drag right side to look, buttons FIRE / AIM / JUMP / RELOAD / CROUCH / SPRINT.
