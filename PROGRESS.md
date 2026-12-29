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
- `public/models/weapon.glb` — vinish assault rifle, auto-oriented longest axis -> -Z, then yaw +180°.

## Stage status
- [x] v0.1 — stage 1 (controller + anim state machine), stage 2 (hitscan shooting, recoil, spread,
      reload, headshots, impacts, viewmodel), stage 3 (arena + automated tests + CI + Pages).
- [ ] verify v0.1 CI run: check test_report.json + screenshots (viewmodel orientation in 1p,
      third-person character look, target hit, mobile 844x390).
- [ ] fixes from the first report (expect 1-3 rounds: weapon placement/orientation, anim clip
      names, physics tuning).
- [ ] stage 4: depot map, bots + NavMesh (recast-navigation 0.44), weapon variety, multiplayer,
      optimisation (gltf-transform simplify + webp textures, draw-call batching).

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
