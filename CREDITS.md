# STRIKE 3D — Credits

All third-party assets are fetched at CI time from the URLs in `.github/workflows/ci.yml` and are
not stored in this repository (`public/models/` is gitignored).

| Asset | File | Source | Author | Licence |
|---|---|---|---|---|
| Player character (65-bone rigged, helmet + armour) | `public/models/character.glb` | https://vinish.dev/free-3d-models/premium-faceless-characters ("Sci-Fi Soldier") | vinish.dev | CC BY 4.0 |
| Animation Library — A1 Locomotion (15 clips) | `public/models/anims/a1-locomotion.glb` | https://vinish.dev/free-3d-models/animation-library | vinish.dev | CC BY 4.0 |
| Animation Library — A2 Idles (10 clips) | `public/models/anims/a2-idles.glb` | https://vinish.dev/free-3d-models/animation-library | vinish.dev | CC BY 4.0 |
| Animation Library — A4 Jumps and Climbing (10 clips) | `public/models/anims/a4-jumps-climbing.glb` | https://vinish.dev/free-3d-models/animation-library | vinish.dev | CC BY 4.0 |
| Animation Library — A8 Weapon Combat (14 clips) | `public/models/anims/a8-weapon-combat.glb` | https://vinish.dev/free-3d-models/animation-library | vinish.dev | CC BY 4.0 |
| Animation Library — A11 Action and Death (20 clips) | `public/models/anims/a11-action-death.glb` | https://vinish.dev/free-3d-models/animation-library | vinish.dev | CC BY 4.0 |
| Assault rifle (viewmodel) | `public/models/weapon.glb` | https://vinish.dev/free-3d-models/weapons ("Assault Rifle") | vinish.dev | CC BY 4.0 |

All textures / materials (concrete, sandstone, limestone, wood, metal, painted metal, terracotta
tile, asphalt, glass, foliage, lamp, sea) and the sky are generated procedurally in-engine
(`src/gfx.js`) — no external texture assets. Map geometry (arena, depot, Beirut) is built in code.

Credit line (CC BY 4.0):

- "Sci-Fi Soldier", "Animation Library" and "Assault Rifle" by vinish.dev (https://vinish.dev/free-3d-models/), CC BY 4.0. Modified: clip names remapped and combined in-engine, weapon re-oriented for first-person view.

Engines / libraries (MIT / Apache-2.0):

- three.js 0.187.0 (MIT)
- @dimforge/rapier3d-compat 0.21.0 (Apache-2.0)
- recast-navigation 0.44.0 (MIT)
- vite 8.4.6 (MIT)
- puppeteer-core 23 (Apache-2.0, devDependency — CI tests + map previews only)
