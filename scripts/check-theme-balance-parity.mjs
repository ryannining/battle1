#!/usr/bin/env node
/**
 * check-theme-balance-parity.mjs — Kontrak stat combat tema (VOXEL_ASSET_CONTRACT.md §12).
 *
 * SEMUA tema aset (`data/voxel-themes/*.json`) WAJIB memakai stat combat yang sama
 * dengan `kerajaan_majapahit.json` — multi-tema hanya boleh beda gambar/audio.
 *
 * Yang diperiksa (combat):
 *   - unitStats          : deep-equal penuh (13 unit, incl. laser_rifle)
 *   - projectiles        : key combat `speed`, `weight`, `areaRadius`, `blendMode`
 *                          (visual: shape/length/color/size/trail bebas per tema)
 *   - textConfig.retreatChancePct, formationDensity & structureHpMult
 *   - textConfig.units[].count (jumlah skuad per unit)
 *
 * Yang TIDAK diperiksa (identitas tema): warna/shape proyektil, impactFx (efek
 * visual/audio), label/nama, buffs text, palet, musik, sfx, entries voxel.
 *
 * Pemakaian:
 *   node scripts/check-theme-balance-parity.mjs          # cek saja — exit 1 kalau beda
 *   node scripts/check-theme-balance-parity.mjs --fix    # samakan otomatis ke majapahit
 *
 * Referensi: `balancing.md` §2, `scripts/gen-*.ts` (generator tema baru).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(__dirname, '..', 'data', 'voxel-themes');
const SOURCE = 'kerajaan_majapahit';
const PROJ_COMBAT = ['speed', 'weight', 'areaRadius', 'blendMode'];

const fix = process.argv.includes('--fix');
const src = JSON.parse(fs.readFileSync(path.join(dir, `${SOURCE}.json`), 'utf8'));
const themes = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith('.json') && !f.includes('.atlas') && f !== '_meta.json' && !f.startsWith(`${SOURCE}.`))
  .map((f) => f.replace(/\.json$/, ''));

let failures = 0;
for (const name of themes) {
  const p = path.join(dir, `${name}.json`);
  const t = JSON.parse(fs.readFileSync(p, 'utf8'));
  const diffs = [];

  // 1. unitStats deep-equal
  if (JSON.stringify(t.unitStats ?? {}) !== JSON.stringify(src.unitStats)) {
    diffs.push(`unitStats berbeda (${Object.keys(t.unitStats ?? {}).length} vs ${Object.keys(src.unitStats).length} unit)`);
  }

  // 2. projectiles combat keys
  for (const [unit, rSpec] of Object.entries(src.projectiles ?? {})) {
    const tSpec = t.projectiles?.[unit];
    if (!tSpec) {
      diffs.push(`projectiles.${unit} hilang`);
      continue;
    }
    for (const k of PROJ_COMBAT) {
      if (JSON.stringify(tSpec[k]) !== JSON.stringify(rSpec[k])) {
        diffs.push(`projectiles.${unit}.${k}: ${JSON.stringify(tSpec[k])} ≠ ${JSON.stringify(rSpec[k])}`);
      }
    }
  }

  // 3. textConfig retreat/formation + counts
  if ((t.textConfig?.retreatChancePct ?? undefined) !== (src.textConfig?.retreatChancePct ?? undefined)) {
    diffs.push(`textConfig.retreatChancePct: ${t.textConfig?.retreatChancePct} ≠ ${src.textConfig?.retreatChancePct}`);
  }
  if ((t.textConfig?.formationDensity ?? undefined) !== (src.textConfig?.formationDensity ?? undefined)) {
    diffs.push(`textConfig.formationDensity: ${t.textConfig?.formationDensity} ≠ ${src.textConfig?.formationDensity}`);
  }
  if ((t.textConfig?.structureHpMult ?? undefined) !== (src.textConfig?.structureHpMult ?? undefined)) {
    diffs.push(`textConfig.structureHpMult: ${t.textConfig?.structureHpMult} ≠ ${src.textConfig?.structureHpMult}`);
  }
  for (const [unit, rU] of Object.entries(src.textConfig?.units ?? {})) {
    if (rU.count === undefined) continue;
    const c = t.textConfig?.units?.[unit]?.count;
    if (c !== rU.count) diffs.push(`textConfig.units.${unit}.count: ${c} ≠ ${rU.count}`);
  }

  if (diffs.length === 0) {
    console.log(`✓ ${name} — paritas ${SOURCE} OK`);
    continue;
  }

  failures++;
  console.log(`✗ ${name} — ${diffs.length} selisih:`);
  for (const d of diffs) console.log(`    - ${d}`);

  if (fix) {
    const syncProjCombat = (dstProj) => {
      for (const [unit, rSpec] of Object.entries(src.projectiles ?? {})) {
        const cur = dstProj[unit];
        if (!cur) dstProj[unit] = JSON.parse(JSON.stringify(rSpec));
        else for (const k of PROJ_COMBAT) if (rSpec[k] !== undefined) cur[k] = JSON.parse(JSON.stringify(rSpec[k]));
      }
    };
    const applyCombatToTheme = (obj) => {
      obj.unitStats = JSON.parse(JSON.stringify(src.unitStats));
      obj.projectiles = obj.projectiles ?? {};
      syncProjCombat(obj.projectiles);
      obj.textConfig = obj.textConfig ?? {};
      obj.textConfig.retreatChancePct = src.textConfig.retreatChancePct;
      obj.textConfig.formationDensity = src.textConfig.formationDensity;
      obj.textConfig.structureHpMult = src.textConfig.structureHpMult;
      obj.textConfig.units = obj.textConfig.units ?? {};
      for (const [unit, rU] of Object.entries(src.textConfig.units ?? {})) {
        if (rU.count !== undefined) obj.textConfig.units[unit] = { ...(obj.textConfig.units[unit] ?? {}), count: rU.count };
      }
      if (obj.textConfig.projectiles) syncProjCombat(obj.textConfig.projectiles);
    };
    applyCombatToTheme(t);
    t.updatedAt = Date.now();
    fs.writeFileSync(p, JSON.stringify(t, null, 2) + '\n');

    const atlasPath = path.join(dir, `${name}.atlas.json`);
    if (fs.existsSync(atlasPath)) {
      const a = JSON.parse(fs.readFileSync(atlasPath, 'utf8'));
      if (a.runtime && typeof a.runtime === 'object') {
        applyCombatToTheme(a.runtime);
        a.runtime.updatedAt = t.updatedAt;
      }
      a.themeUpdatedAt = t.updatedAt;
      fs.writeFileSync(atlasPath, JSON.stringify(a));
    }
    console.log(`    → DIPERBAIKI (updatedAt bump + atlas runtime sync)`);
  }
}

if (failures > 0) {
  console.log(`\n${failures} tema tidak sinkron dengan ${SOURCE}.`);
  if (!fix) console.log('Jalankan ulang dengan --fix untuk menyamakan otomatis, atau lihat VOXEL_ASSET_CONTRACT.md §12.');
  process.exit(1);
}
console.log(`\nSemua tema paritas dengan ${SOURCE} ✓ (multi-tema = cuma beda gambar)`);
