# STRIKE 3D — competitive realistic FPS (R&D build)

A Counter-Strike-style first-person shooter built on the pinned R&D stack, developed on top of the
`rnd-sandbox` starter. Every stage ships with automated headless-Chrome tests and a live preview.

- **Play (GitHub Pages):** https://samskatim-dev.github.io/strike-3d/
- **Last test report:** `test_report.json` (screenshots in `tests_shots/`)
- **Progress / resume notes:** `PROGRESS.md`

## Stack (pinned)

| Need | Library | Version |
|---|---|---|
| Renderer | three | 0.187.0 |
| Physics | @dimforge/rapier3d-compat (KinematicCharacterController) | 0.21.0 |
| glTF + animation | GLTFLoader + AnimationMixer + MeshoptDecoder (three/addons) | r187 |
| Bundler | vite | 8.4.6 |

## Stage 1 — character controller + animation (v0.1)

- Rapier kinematic capsule (r 0.35, h 1.7 m) with `KinematicCharacterController`: autostep 0.42 m,
  snap-to-ground, 50° max slope, dynamic-body impulses.
- Speeds: run 4.6 m/s, sprint 6.3 (Shift), ADS 2.4, crouch 1.7 (C / Ctrl toggle), jump 6.6 m/s
  with gravity -22.
- Rigged 65-bone humanoid GLB + AnimationMixer state machine with 0.14 s crossfades:
  `Rifle Idle / Rifle Aim / Walk / Jog / Run / Sprint / Crouch Walk / Jump / Fall / Land /
  Rifle Shoot / Rifle Reload / Death Collapse`, gait-synced `timeScale` so feet do not slide.
- Third-person camera (V) shows the animated body; first person hides it and shows the viewmodel.

## Stage 2 — shooting (v0.1)

- Hitscan raycast from the camera with a spread cone (base 0.35°, +0.45°/shot, moving penalty,
  recovery 7.5°/s, ADS x0.35), recoil pitch/yaw with spring recovery, FPS-style camera kick.
- 30-round magazine + 90 reserve, 620 rpm, reload 2.6 s (Rifle Reload clip), empty click.
- Headshot hit zones (x2.6 damage) on target dummies; impact decals + sparks; muzzle flash + light;
  synthesised WebAudio gunshot/reload/hit sounds; hit marker (gold on headshot).
- GLB assault-rifle viewmodel with bob, sway, ADS blend (FOV 75 -> 50), recoil kickback, reload dip.

## Stage 3 — test arena + automated tests (v0.1)

- Empty test arena: ground 80x80, 4 m walls, ramp + platform (1.6 m), stairs + platform (1.6 m),
  cover crates, pillars, 3 target dummies.
- `tools/run_tests.mjs` drives the game in headless Chrome (SwiftShader) through
  `window.__game.debug` and writes `test_report.json` + `tests_shots/*.jpg`:
  boot, walk, sprint, jump, crouch, ramp, stairs, collision, idle anim, shoot body, headshot,
  recoil+spread, reload, ADS, death anim, perf (fps/draw calls/triangles), mobile 844x390 smoke.
- GitHub Actions: fetch assets -> build -> test -> commit report -> deploy Pages.

## Next (stage 4)

Depot map, bots (NavMesh via recast-navigation), multiplayer/lobby, weapon variety, optimisation
(mesh simplify + texture compression, draw-call batching).

## Controls

WASD / arrows · Shift sprint · Space jump · C crouch · R reload · RMB aim · LMB fire · V camera · Esc unlock.
Touch: left joystick, drag right side to look, buttons FIRE / AIM / JUMP / RELOAD / CROUCH / SPRINT.
