# scripts/v4 — Shared V4 Helpers & Polyline CAD Guide

This folder is the **only** shared helper location for V4 (`forge-mesh-v4`) asset generation.
It is kept separate from temporary and per-theme scripts.

- `kit.ts` — `V4Kit` geometry helpers, **Polyline CAD** (`polyExtrude`, `polySweep`, `polyLathe`), 2D profile generators (`poly*`), and colour utilities.
- `contract.ts` — `CONTRACT_TARGET_M`, `measureV4Bounds`, `fitAndGround`, `v4IsFloating`.

## Rules

1. Read `VOXEL_ASSET_CONTRACT_V4.md` (and `TREE_ASSET_CONTRACT_V4.md` for `prop.flora.*`) before writing any generator. You do not need `src/`.
2. Import helpers from here only (`../v4/kit.ts`, `../v4/contract.ts`). Do not copy them into theme or scratch scripts.
3. Per-theme builders live in `scripts/<theme>-v4/` and extend `V4Kit`.
   Example: `scripts/nobunaga-v4/kit.ts` + `scripts/nobunaga-v4/structures.ts`.
4. Do not copy `gen-halo-marine-v4.ts` or `gen-kerajaan-gorila-v4.ts` (legacy, hardcoded).
5. Call `fitAndGround(asset, CONTRACT_TARGET_M[registryId])` only for static `wall.*` / `structure.*` when fitting a blueprint; for **flora (`prop.flora.*`), ground fauna (`fauna.*`), and rigged `siege.*`**, call `fitAndGround(asset)` **without** `target` so natural proportions and `bones` pivots are never distorted (do not call `fitAndGround` on flying fauna `v4IsFloating`).

---

## Why Assets Look Similar (and How to Fix It)

If you only use `k.box()`, `k.taper()`, `k.cyl()`, and `k.gableRoofX()` (which stacks stepped boxes), **every house, vehicle, and unit will look like the same blocky medieval kit**.

Use **Polyline CAD** in `V4Kit` to get genuinely distinct silhouettes with zero extra engine code:

| Need | Avoid (looks generic) | Use instead (`V4Kit`) |
|---|---|---|
| Pitched / curved / tent roofs | `gableRoofX` (stepped boxes) | `slopedRoofX`, `pagodaRoofX`, `vaultRoofX`, or `polyExtrude` |
| Non-boxy floorplans, arches, cutouts | Stacking `box` slabs | `polyExtrude(part, contour, depth, color, { axis: 'y', holes })` |
| Vehicle hulls, ships, aircraft, tails | Stacked `box` + `taper` | `loftHull(...)` or `polySweep(profile, path, ...)` |
| Twisted horns, spires, ribbons, capes | Straight `cyl` | `polySweep(profile, path, color, { smooth: true, twistTotal: 180 })` |
| Tank/crawler treads | Wheels only | `trackPod(...)` |
| Domes, turrets, organic heads, vases | Plain `ell` / `cyl` | `polyLathe(part, x, z, [[r, y], ...], color)` |
| Symmetric left/right wings, thrusters, legs | Duplicating code by hand | Build left side, then `k.mirrorLast(nParts, 'x')` |

---

## Polyline CAD Recipes (Copy-Pasteable)

### 1. Extruded 2D Polygon & Cutouts (`polyExtrude`)

`axis: 'z'` maps `[u, v]` -> `[x, y]` extruded along `Z`.
`axis: 'y'` maps `[u, v]` -> `[x, z]` extruded along `Y` (great for L-shaped, octagonal, or star-shaped building footprints).
`axis: 'x'` maps `[u, v]` -> `[y, z]` extruded along `X` (great for roofs & arches spanning X).

```ts
import { V4Kit, polyRect, polyArch, polyPolygon, polyStar, polyAirfoil, polyStadium } from '../v4/kit.ts';

const k = new V4Kit();

// Octagonal tower base (extruded along Y, centred at y=1.5)
k.polyExtrude('base', polyPolygon(3.2, 8), 3.0, '#7c807a', { axis: 'y', pos: [0, 1.5, 0] });

// Arched gate wall with a cutout hole (extruded along Z)
const outerArch = polyArch(8.0, 6.0, 10);
const innerHole = polyArch(3.4, 4.2, 8);
k.polyExtrude('gate', outerArch, 1.8, '#d9cdb8', { axis: 'z', pos: [0, 0, 0], holes: [innerHole] });
```

### 2. Multi-Point Sweep with Per-Point Scale & Twist (`polySweep`)

`polySweep` sweeps any 2D polygon `profile` along a 3D `path`, smoothly interpolating **non-uniform scale (`sx`, `sy`)** and **rotation (`twist` in degrees)** at every point.

```ts
// Twisted spire or organic horn (square/star profile that tapers & twists 270°)
k.polySweep('spire', polyStar(0.5, 0.25, 4), [
  { x: 0, y: 0.0, z: 0, sx: 1.2, sy: 1.2, twist: 0 },
  { x: 0, y: 1.6, z: 0.1, sx: 0.75, sy: 0.75, twist: 90 },
  { x: 0, y: 3.2, z: -0.1, sx: 0.35, sy: 0.35, twist: 180 },
  { x: 0, y: 4.5, z: 0.0, sx: 0.08, sy: 0.08, twist: 270 },
], '#d7a43a', { smooth: true, subdivisions: 18, metalness: 0.55 });

// Swept aerodynamic wing (airfoil profile from root to tip, mirrored to right side)
k.polySweep('wingL', polyAirfoil(1.0, 0.16), [
  { x: -0.3, y: 1.2, z: 0.1, sx: 1.1, sy: 1.0, twist: 0 },
  { x: -1.4, y: 1.35, z: -0.25, sx: 0.65, sy: 0.7, twist: -8 },
  { x: -2.3, y: 1.55, z: -0.6, sx: 0.22, sy: 0.35, twist: -15 },
], '#4e6b8f', { smooth: true, subdivisions: 10 });
k.mirrorLast(1, 'x'); // automatically creates 'wingR'!
```

### 3. Diverse Building Roofs & Vehicle Hulls

```ts
// Smooth sloped roof (no stepped boxes)
k.slopedRoofX('roof', 0, 4.0, 0, 8.0, 6.0, 2.2, '#8b3a2b');

// Concave pagoda roof
k.pagodaRoofX('roof', 0, 4.0, 0, 8.0, 6.0, 2.4, '#2f3c48', { curve: 0.28 });

// Barrel vault / Quonset / tent roof
k.vaultRoofX('roof', 0, 3.2, 0, 9.0, 6.0, 2.0, '#6b7862');

// Lofted vehicle / ship / mech hull along Z (+Z = front)
k.loftHull('chassis', [
  { z: -2.4, y: 0.8, w: 1.8, h: 0.9 },
  { z: -0.8, y: 0.9, w: 2.4, h: 1.2 },
  { z: 1.2, y: 0.85, w: 2.1, h: 1.05 },
  { z: 2.5, y: 0.7, w: 0.9, h: 0.55 },
], '#46525c', { cornerRadius: 0.2, roughness: 0.55, metalness: 0.45 });

// Tank / crawler track pods
k.trackPod('wheelL', -1.35, 0.55, 0, 4.2, 1.1, 0.65, '#2b2e33', { wheels: 5 });
k.mirrorLast(6, 'x'); // mirrors track + 5 road wheels to 'wheelR'
```

### 4. Polyline Lathe (`polyLathe`)

Revolve `[radius, height]` points around Y — ideal for onion domes, bells, turbines, jars, and helmets:

```ts
k.polyLathe('dome', 0, 0, [
  [1.4, 0.0],
  [1.65, 0.5],
  [1.3, 1.2],
  [0.5, 1.9],
  [0.08, 2.5],
], '#2f7a78', { y0: 6.0, radialSegments: 14, metalness: 0.35 });
```

### 5. Trees & Flora (`scripts/tree-v4.mjs` / `v4tree`)

Do **not** build trees manually with `V4Kit` boxes/cylinders. All 6 flora slots (`prop.flora.tall`, `bloom`, `canopy`, `dry`, `spreading`, `stalks`) **MUST** use the official `scripts/tree-v4.mjs` generator (see `TREE_ASSET_CONTRACT_V4.md`; previewable in `public/v4tree.html`).

```bash
# List all 24 built-in tree presets
node scripts/tree-v4.mjs --list-presets

# Generate a raw forge-mesh-v4 tree asset
node scripts/tree-v4.mjs --preset "English Oak" --out tree.json

# Generate a theme entry ready for entries[] with custom theme colors
node scripts/tree-v4.mjs --preset "Japanese Black Pine" --slot "prop.flora.tall|0" --theme my_theme --entry --params '{"bark":"#4a382c","leaf":"#2a5c4a","tips":"#7cc49e"}' --out pine_entry.json
```

Or import directly inside a theme generator script (`scripts/<theme>-v4/nature.ts`) with the shared helper `scripts/v4/tree.ts` (recommended — it runs `generateV4Tree` → `expandDustforgeToForgeV4` → `fitAndGround` → `makeEntry` in one call):

```ts
import { buildV4TreeEntry } from '../v4/tree.ts';

const { asset, entry } = buildV4TreeEntry({
  themeId: 'my_theme', registryId: 'prop.flora.canopy', preset: 'English Oak', name: 'Oak Canopy',
  params: { bark: '#5e4b3c', leaf: '#2d6a4f', tips: '#74c69d' }, // optional overrides
});
```

> Note: `fitAssetToTarget` inside `tree-v4.mjs` (`--fit`) only handles raw `tube`/`ellipsoid` parts and crashes on the generated `svgSweep` parts. Always expand with `expandDustforgeToForgeV4` first (done by `scripts/v4/tree.ts`), then `fitAndGround`.

## Siege orientation (trebuchet)

- `+Z` is the firing/advance direction for every unit and engine.
- A trebuchet (`siege.heavy_artillery`) rests in the **cocked** pose: the raised counterweight hangs at the **front (`+Z`)**, the long throwing arm with sling+stone folds down to the **rear (`-Z`)**. `attack` swings the arm up/forward and drops the counterweight. Do not put the counterweight at `-Z`.
- Ballista/crossbow engines keep the bolt/barrel pointing `+Z` with the ammo chest/rear mass at `-Z`.

### 6. Muzzle Flash & Per-Keyframe Part Visibility (`hiddenParts` / `partsVisible`)

The engine (`voxelSources.ts` + `V4MeshRenderer`) supports hiding/showing parts per keyframe in `customAnimations` via `hiddenParts: string[]`, `partsHidden: Record<string, boolean>`, or `partsVisible: Record<string, boolean>`, plus `emissive: true` + `emissiveIntensity` on parts.

To make a **muzzle flash** (an emissive sphere/burst in front of a barrel) appear **only during the firing frame** and stay hidden everywhere else:

1. Create a separate `muzzleFlash` part (parented to `weaponR` or the barrel in `partParents`) with `"emissive": true, "emissiveIntensity": 2.0`.
2. Hide it in **all** keyframes of `rest`, `move`, `death`, and non-firing frames of `attack` using `"hiddenParts": ["muzzleFlash"]` (or `"partsVisible": { "muzzleFlash": false }`), and omit it (or set `"partsVisible": { "muzzleFlash": true }`) only on the firing frame(s) of `attack`:

```ts
// Example: muzzle flash visible only at t = 0.33 of 'attack'
{
  id: 'attack',
  duration: 0.7,
  loop: false,
  frames: 4,
  keyframes: [
    { t: 0.0,  parts: { armR: [-0.2, 0, 0] }, hiddenParts: ['muzzleFlash'] },
    { t: 0.33, parts: { armR: [-0.35, 0, 0] }, partsVisible: { muzzleFlash: true } }, // fire!
    { t: 0.67, parts: { armR: [-0.25, 0, 0] }, hiddenParts: ['muzzleFlash'] },
    { t: 1.0,  parts: { armR: [-0.2, 0, 0] }, hiddenParts: ['muzzleFlash'] },
  ],
}
```
> Note: Include `hiddenParts: ['muzzleFlash']` in `rest`, `move`, and `death` keyframes as well so the flash never stays visible outside `attack`.

### 7. Distinct `attack` Animations & Weapon Orientation (No Flat-Side Slaps)

- **Never reuse one `attack` animation across all units.** Each weapon/role MUST have its own distinct `attack` clip (see `example/` for working reference clips: `stickman.json` for sword, `stickmanspear.json` for spear thrust, `stickmanarcher.json` for bow draw, `stickmanrifle.json` for firearm recoil, `stickmanhorse.json` for cavalry, `stickman_altilery.json` for siege recoil):
  - **Sword / Axe / Hammer:** wind-up (`armR` back + `torso` twist), then chop/swing forward (`armR`, `torso`, `weaponR` follow-through).
  - **Spear / Halberd:** pull back, then **thrust forward** along `+Z` (extend arm + `partsPos: { weaponR: [0, 0, +0.35] }` / `rootPos` lunge `+Z`).
  - **Bow:** twist `torso`, raise `shieldL` (vertical bow), pull `armR`/`forearmR` back to draw, then release.
  - **Pistol / Rifle:** aim forward, **recoil kick** (`armR`/`weaponR`/`torso` pitch up `-X`, `rootPos` `-Z`), plus optional `muzzleFlash` on the firing frame.
  - **Field Medic (`support.field_medic`):** raise staff/orb upward to channel heal — never a sword slash.
  - **Death (`death`, 3 keyframes, `loop: false`):** units MUST be **thrown backward onto their back** (like `example/stickman.json` / `stickmanarcher.json`): `rootPos` drops & moves `-Z` (`[0, 0, 0] → [0, -0.35, -0.2] → [0, -0.82, -0.45]`) and `pelvis` pitches backward (`rotX: 0 → -0.75 → -1.52` rad) with arms splaying out (for cavalry, `horseBody` collapses sideways/backward). Read `example/*.json` directly for exact animation references!
- **Fix the 90° Blade / Hammer Rotation (Do Not Hit With the Flat Side):**
  - Overhead/vertical swings rotate `armR` around **X** (`rotX`). If a sword/axe blade is wide in `X` and thin in `Y`, or a hammer head cylinder runs sideways along `X`, the swing will slap with the **flat side** instead of the edge/striking face!
  - **Sword / Axe blades:** orient the blade in the **Y-Z plane** (thin in `X`, tall/wide in `Y`, extending along `+Z` — rotated **90° around Z** relative to a flat X-Z slab).
  - **Hammers:** orient the hammer head vertically along **Y** (striking faces at `+Y`/`-Y`), not sideways along `X`, so the striking face lands squarely during a vertical swing.

### 8. Per-Part Procedural Textures (`texture` — Triplanar Bump Mapping)

Every `V4Kit` primitive (`box`, `beveledBox`, `taper`, `polyExtrude`, `loftHull`, `slopedRoofX`, `pagodaRoofX`, `vaultRoofX`, `cyl`, `ell`, etc.) supports an optional `texture` field for seamless triplanar surface detail (albedo modulation + height bump + roughness variation). It is **100% backward-compatible**: omitting `texture` leaves parts flat as before (`texId = 0`).

Because the tile is tintable, you can reuse the same texture with any part `color`.

```ts
// Shorthand string
k.box('wall', 0, 2, 0, 10, 4, 1, '#a8523d', { texture: 'brick' });
k.slopedRoofX('roof', 0, 4, 0, 10, 8, 2.5, '#8c3b2b', { texture: 'roof_tile' });
k.vaultRoofX('tent', 0, 3.5, 0, 11, 7, 3.0, '#7b805c', { texture: 'fabric' });

// Full control object (scale = metres per tile repeat, strength = 0..1, bump = 0..1)
k.box('bunker', 0, 2, 0, 8, 4, 8, '#9fa299', {
  texture: { kind: 'concrete', scale: 3.2, strength: 0.65, bump: 0.72 },
});
```

Available texture kinds (implemented in `src/standalone/v4ProceduralTex.ts`):

| `kind` | Aliases | Best for |
| --- | --- | --- |
| `brick` | `bricks`, `bata` | Brick walls, chimneys, ovens |
| `stone` | `ashlar`, `batu` | Castles, ruins, fort bastions, temples |
| `cobble` | `cobblestone` | Roads, courtyards, bridges |
| `roof_tile` | `roof`, `tile`, `genteng`, `kawara` | Pitched/pagoda roofs, terracotta/slate tiles |
| `concrete` | `beton` | Bunkers, blast walls, modern/sci-fi bases |
| `plaster` | `stucco`, `plester` | Houses, plastered walls |
| `wood_plank` | `wood`, `plank`, `kayu` | Cabins, barracks, decks, docks, crates |
| `metal_panel` | `metal`, `panel`, `armor` | Sci-fi hulls, tanks, habitat pods, workshops |
| `corrugated` | `container`, `ribbed` | ISO shipping containers, sheet-metal roofs |
| `fabric` | `canvas`, `sandbag`, `tenda` | Military tents, awnings, sandbags |
| `thatch` | `straw`, `jerami` | Straw/palm thatched roofs |

> Note: Triplanar sampling uses **part-local coordinates** (`srcPos`/`srcNorm`), so patterns stick cleanly to moving or rotating parts without swimming.

---

## Contract Checklist (Must Pass `audit-v4.ts`)

- **Orientation**: `+Y` = up, `+Z` = front (doors, muzzles, unit faces, `weaponR` blades/barrels).
- **Weapon direction**: Firearms (`pistol`/`rifle`) MUST point dominantly `+Z` (`dz >= dy`); melee weapons point `+Z`/diagonal `+Y+Z`; staves (`support.field_medic`) and polearms/spears may be held upright or angled forward (`dz >= 0`). Never point `weaponR` backward (`-Z`).
- **Grounding**: Static structures/walls/flora MUST have `minY ≈ 0.00 m` (use `fitAndGround(asset, CONTRACT_TARGET_M[reg])`).
- **Tube radius**: Keep `tube` / `polySweep` end radius `>= 0.035 m` where possible so 10 cm voxelization never drops thin tips.
- **Deterministic**: Use `rng(seed)` from `kit.ts`, never `Math.random()`.

## Validation Commands

```bash
npx tsx scripts/gen-<theme>-v4.ts --theme <id> --name "<Name>" --out data/voxel-themes/<id>.json
npx tsx scripts/audit-v4.ts data/voxel-themes/<id>.json
node scripts/render-v4-sheet.mjs data/voxel-themes/<id>.json --out /tmp/<id>_sheet.png --yaw 0 --cols 6 --cell 220 --ss 2
```
> Note: Do not spend time tuning or validating `balance:parity` manually; copy the baseline `unitStats`/`projectiles`/`textConfig` from §6 (or run `node scripts/check-theme-balance-parity.mjs --fix` if needed).

### Visual Inspection Tips (`render-v4-sheet.mjs`)

- **Do not write your own renderer.** `scripts/render-v4-sheet.mjs` already uses the game's `V4MeshRenderer` with normal V4 PCF shadow mapping (`usePT: false`, `softShadows: true`), front-lit studio lighting (`sunAzimuth: 55°`, `sunElevation: 38°`, `sunIntensity: 1.08`, `ambientIntensity: 1.0`), and a neutral gray background so shadows fall cleanly behind each asset and grounding/facing errors are easy to spot.
- **Use canonical game yaw angles** (`0` = SW, `90` = SE, `-90` = NW, `180` = NE). Avoid arbitrary angles like `35°`.
- **Render focused sheets for large or detailed assets** using `--filter` and `--cell 260` so gate openings, roofs, and tree canopies are clearly readable:

```bash
# Units, medic & siege from SE (verify +Z facing, trebuchet counterweight at +Z, & weapon direction)
node scripts/render-v4-sheet.mjs data/voxel-themes/<id>.json --out /tmp/<id>_units_se.png --yaw 90 --filter "char.|siege.|support." --cols 4 --cell 220 --ss 2

# Buildings, walls & gates (verify main_gate opening & roof silhouettes)
node scripts/render-v4-sheet.mjs data/voxel-themes/<id>.json --out /tmp/<id>_structures.png --yaw 0 --filter structure. --cols 4 --cell 260 --ss 2

# Trees & flora (verify canopy opacity 0.4 & grounding)
node scripts/render-v4-sheet.mjs data/voxel-themes/<id>.json --out /tmp/<id>_flora.png --yaw 0 --filter prop.flora. --cols 3 --cell 260 --ss 2
```
