# scripts/v4 — Shared V4 helpers

This folder is the **only** shared helper location for V4 (`forge-mesh-v4`) asset generation.
It is kept separate from temporary and per-theme scripts.

- `kit.ts` — `V4Kit` geometry helpers and colour utilities.
- `contract.ts` — `CONTRACT_TARGET_M`, `measureV4Bounds`, `fitAndGround`, `v4IsFloating`.

Rules:

1. Read `VOXEL_ASSET_CONTRACT.md` (§13 and Dual-Format section). You do not need `src/`.
2. Import helpers from here only. Do not copy them into theme or scratch scripts.
3. Per-theme builders live in `scripts/<theme>-v4/` and extend `V4Kit`.
   Example: `scripts/steampunk-v4/kit.ts` + `scripts/gen-kerajaan-steampunk-v4.ts`.
4. Do not copy `gen-halo-marine-v4.ts` or `gen-kerajaan-gorila-v4.ts` (legacy, hardcoded).

Run validation:

```bash
npx tsx scripts/gen-<theme>-v4.ts --theme <id> --name "<Name>" --out data/voxel-themes/<id>.json
npx tsx scripts/audit-v4.ts data/voxel-themes/<id>.json --svg /tmp/<id>_audit.svg
npm run balance:parity
node scripts/render-v4-sheet.mjs data/voxel-themes/<id>.json --out /tmp/<id>_sheet.png --yaw 35 --cols 6 --cell 220 --ss 2
```
