#!/usr/bin/env node
/**
 * Atlas tree-key consistency check.
 *
 * Usage:
 *   node scripts/check-atlas.cjs [data/voxel-themes/<id>.atlas.json]
 *   (defaults to the romance_3_kingdom atlas)
 *
 * What it checks:
 * 1. STALE  — tree families outside the game-readable 0..15 grid. The battle
 *             renderer draws variants 0..3 only (families 0..15 = variant,
 *             +4 flip/dir2, +8 scale 1.15x, +12 flip+1.15x). Keys 16+ are
 *             leftovers from an older bake (e.g. flora assets with
 *             gameSlot.variant >= 4) and are never read.
 * 2. FOREIGN — frames whose rect size deviates from the family mode beyond
 *             wind-sway tolerance (>3px). Same-asset frames keep nearly equal
 *             sizes; a big deviation means that key holds a different tree
 *             asset (mid-animation shape change in game).
 *
 * Exit code 0 = consistent, 1 = problems found.
 */
const fs = require('fs');

const file = process.argv[2] || 'data/voxel-themes/romance_3_kingdom.atlas.json';
const m = JSON.parse(fs.readFileSync(file, 'utf8'));
const rects = m.rects || {};

const fams = new Map();
for (const [k, r] of Object.entries(rects)) {
  const mm = k.match(/^tree_(\d+)(?:_(\d+))?$/);
  if (!mm) continue;
  const idx = Number(mm[1]);
  if (!fams.has(idx)) fams.set(idx, []);
  fams.get(idx).push({ key: k, f: mm[2] === undefined ? 'static' : Number(mm[2]), w: r.w, h: r.h });
}

let problems = 0;
const idxs = [...fams.keys()].sort((a, b) => a - b);
console.log(`checking ${file} — tree families: ${idxs.join(',')}`);

for (const idx of idxs) {
  const fam = fams.get(idx);
  if (idx > 15) {
    console.log(`STALE  tree_${idx}: ${fam.length} keys — game never reads variants >= 4 (leftover bake)`);
    problems++;
    continue;
  }
  // Family mode size = the size most frames share.
  const count = {};
  for (const e of fam) count[`${e.w}x${e.h}`] = (count[`${e.w}x${e.h}`] || 0) + 1;
  let mode = null;
  let n = 0;
  for (const [s, c] of Object.entries(count)) if (c > n) { n = c; mode = s; }
  const [mw, mh] = mode.split('x').map(Number);
  for (const e of fam) {
    if (Math.abs(e.w - mw) > 3 || Math.abs(e.h - mh) > 3) {
      console.log(`FOREIGN tree_${idx} ${e.key}: ${e.w}x${e.h} vs family mode ${mode} — different asset content`);
      problems++;
    }
  }
}

console.log(problems === 0 ? 'OK: tree atlas consistent' : `${problems} problem(s) found — run a Full Bake to rebuild the atlas cleanly`);
process.exit(problems === 0 ? 0 : 1);
