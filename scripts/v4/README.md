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
5. Always call `fitAndGround(asset, CONTRACT_TARGET_M[registryId])` for static buildings/walls/siege/flora (pass `{ ground: false }` only for flying units).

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

Or import directly inside a theme generator script (`scripts/<theme>-v4/nature.ts`) and expand + ground via `contract.ts`:

```ts
import { TREE_PRESETS, generateV4Tree } from '../tree-v4.mjs';
import { CONTRACT_TARGET_M, fitAndGround } from '../v4/contract.ts';
import { expandDustforgeToForgeV4 } from '../../src/standalone/svgCadExpand.ts';

const preset = { ...TREE_PRESETS['English Oak'], slot: 'prop.flora.canopy|2', bark: '#5e4b3c', leaf: '#2d6a4f', tips: '#74c69d' };
const { asset } = generateV4Tree(preset);
const treeAsset = expandDustforgeToForgeV4(asset);
treeAsset.id = 'my_theme_prop_flora_canopy';
treeAsset.name = 'Oak Canopy';
fitAndGround(treeAsset, CONTRACT_TARGET_M['prop.flora.canopy']);
```

---

## Contract Checklist (Must Pass `audit-v4.ts`)

- **Orientation**: `+Y` = up, `+Z` = front (doors, muzzles, unit faces, `weaponR` blades/barrels).
- **Weapon direction**: Any `weaponR` part with length `>= 0.4 m` MUST point dominantly `+Z` (`dz >= dy`) at rest pose.
- **Grounding**: Static structures/walls/flora MUST have `minY ≈ 0.00 m` (use `fitAndGround(asset, CONTRACT_TARGET_M[reg])`).
- **Tube radius**: Keep `tube` / `polySweep` end radius `>= 0.035 m` where possible so 10 cm voxelization never drops thin tips.
- **Deterministic**: Use `rng(seed)` from `kit.ts`, never `Math.random()`.

## Validation Commands

```bash
npx tsx scripts/gen-<theme>-v4.ts --theme <id> --name "<Name>" --out data/voxel-themes/<id>.json
npx tsx scripts/audit-v4.ts data/voxel-themes/<id>.json --svg /tmp/<id>_audit.svg
npm run balance:parity
node scripts/render-v4-sheet.mjs data/voxel-themes/<id>.json --out /tmp/<id>_sheet.png --yaw 35 --cols 6 --cell 220 --ss 2
```
