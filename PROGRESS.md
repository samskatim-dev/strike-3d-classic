# STRIKE 3D — PROGRESS (resume file)

Read this first on every resume. Repo: `samskatim-dev/strike-3d` (main).
Live: https://samskatim-dev.github.io/strike-3d/ — tests: `test_report.json`, `tests_shots/`.

## Local working copy
- `tmp/strike-3d/` in the sandbox (no internet, no git here): edit files, then push with
  `GITHUB_COMMIT_MULTIPLE_FILES` to `samskatim-dev/strike-3d`; CI does npm install + build +
  headless-Chrome tests + commit report + Pages deploy.

## Assets (fetched in CI from vinish.dev, CC BY 4.0 — see CREDITS.md)
- `public/models/character.glb` — Sci-Fi Soldier (65-bone, 68k tris) plays all 143 library clips.
- `public/models/anims/a1-locomotion.glb`, `a2-idles.glb`, `a4-jumps-climbing.glb`,
  `a8-weapon-combat.glb`, `a11-action-death.glb` — clip groups (same skeleton, bone names match).
- `public/models/weapon.glb` — vinish assault rifle, auto-oriented longest axis → -Z, then yaw +180°.

## Stage status
- [x] v0.1 — stage 1 (controller + anim state machine), stage 2 (hitscan shooting, recoil, spread,
      reload, headshots, impacts, viewmodel), stage 3 (arena + automated tests + CI + Pages).
- [x] v0.1 verified 2026-12-29 19:14 UTC — all 17 tests PASS, report ok:true, Pages live.
      Fixes landed: tests wait on simulation time (state.time), weapon timers on sim clock,
      realDt for fps/frameCount, favicon data: (no 404), tests_shots committed, spread tuning
      (0.55°/shot, recover 4.0°/s), CI report commit is rebase-resilient + continue-on-error.
- [x] stage 4 wired behind `?map=depot` (+ `?bots=1` enables bots on arena; default arena unchanged):
      buildDepot, buildNav (recast-navigation 0.44 + grid fallback), BotManager (4 bots), weapon
      onBotHit, player health HUD + respawn, top camera mode, tests T18 (bots move / kill / respawn)
      + T19 (depot smoke + shots depot_1p.jpg / depot_bots.jpg).
- [x] stage 4 verified in CI (run 14 green, 2026-12-29 19:34 UTC): report ok:true — recast NavMesh
      built (recast:true), 4 bots moved 13.7–22.2 m in 6 s, kill -> respawn OK, 0 console errors;
      T7 stairs wait shortened 2.4 -> 1.9 s (was running off the platform's far edge). Pages live.
- [ ] visual quality pass (PBR materials factory, sky+PMREM env reflections, GTAO/AO, LOD, instancing)
- [ ] map registry + map-select UI with real in-game preview screenshots (tools/map_previews.mjs)
- [ ] Arabic identity maps: Beirut first (full), then Damascus, Amman, Riyadh, Cairo, Casablanca
- [ ] optimisation (gltf-transform simplify + webp textures, draw-call batching), multiplayer/lobby
- Full status report: docs/STATUS.md — plan: docs/PLAN-AR.md — backup branch: backup/v0.1-verified.

## Known design choices / limits in v0.1
- Crouch is visual + speed + clip only: the capsule is NOT resized (no crouch-under-gap yet).
- First person hides the player body (no FP arms rig); the GLB rifle is the viewmodel.
- Animation clips are full-body, no upper/lower body split (walking shows swing arms, rifle held
  only in idle/aim/shoot states) — a mask/blend pass is a later stage.

## Test harness notes
- `window.__game.state` — live snapshot; `window.__game.debug` — move/sprint/crouch/ads/fire/jump/
  reload/look/aimAtTarget/teleport/setAmmo/resetTargets/reset/setMode/kill/snapshot/targetPos.
- `index.html?auto=1` hides the overlay over pointer-lock (used by tests).
- CI: `.github/workflows/ci.yml` (same pattern as rnd-sandbox, report commit uses `[skip ci]`).
