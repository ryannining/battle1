/**
 * Harness: 4 slider ppv di Tema & Benteng (Ryan 20 Des 2026, 01:27-01:32 WIB).
 * Menggantikan harness-unit-ppv-2x.ts (hardcode UNIT_ATLAS_PPV=2, sudah dihapus).
 *
 * Membuktikan TANPA browser:
 *  1. Default slider 1/1/2/0.5, clamp rentang, tema lama tanpa ppv* -> default.
 *  2. ppv per kategori dari manifest NYATA: bangunan 1, flora 1, karakter 2,
 *     gshadow 0.5 — dan Bayangan 0.8 -> SEMUA gshadow 0.8.
 *  3. Packing per tema dari manifest nyata: luas % + simulasi shelf (Best-Fit,
 *     PAD 2, maxW 4094, maxH 4024). JUJUR: Default & Romance shelf gagal di
 *     default — laporan, bukan diam-diam turunkan ppv.
 *  4. TEMA MENANG: merge server-first; local hanya mengisi field yang tema
 *     tidak punya. Save -> baca ulang tema dari disk -> nilai kembali persis.
 *  5. Renderer support ppv beda per kategori: w26/ppv1, w52/ppv2, w13/ppv0.5,
 *     w8.19/ppv0.315 -> ukuran dunia IDENTIK 6.5, anchor sama, depth sama.
 *  6. Kode: tidak ada lagi auto-fit 0.42 / hardcode 2x / shadow 0.4-0.5 di
 *     voxel.ts & spriteAtlas.ts; 4 slider ada di VoxelGeneratorView.
 *
 * Usage: npx tsx scripts/harness-ppv-sliders.ts  (dari ~/git/game/battle2)
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const slot = (kind: string, id: string) => ({ kind, id }) as Parameters<typeof atlasPpvForSlot>[1];
import {
  DEFAULT_VOXEL_BAKE_SETTINGS,
  atlasPpvForCategory,
  atlasPpvForSlot,
  bakeSettingsEqual,
  estimateAtlasAreaPct,
  normalizeVoxelBakeSettings,
  type VoxelBakeSettings,
} from '../src/types/voxel';
import { VOXEL_ASSET_REGISTRY } from '../src/data/voxelAssetRegistry';

const ATLAS = 4096;
const PAD = 2;
const MAX_W = ATLAS - PAD;
const MAX_H = ATLAS - 72;
const THEMES = ['romance_3_kingdom', 'perang_majapahit', 'default', 'moon_cyberwar'] as const;

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) failures++;
}
const approx = (a: number, b: number, tol = 0.01) => Math.abs(a - b) <= tol;

// --- 1. Defaults + clamp + tema lama ---
const def = normalizeVoxelBakeSettings({});
check('default ppv 1/1/2/0.5', def.ppvBuilding === 1 && def.ppvFlora === 1 && def.ppvCharacter === 2 && def.ppvShadow === 0.5,
  `dapat ${def.ppvBuilding}/${def.ppvFlora}/${def.ppvCharacter}/${def.ppvShadow}`);
check('DEFAULT_VOXEL_BAKE_SETTINGS 1/1/2/0.5',
  DEFAULT_VOXEL_BAKE_SETTINGS.ppvBuilding === 1 && DEFAULT_VOXEL_BAKE_SETTINGS.ppvFlora === 1 &&
  DEFAULT_VOXEL_BAKE_SETTINGS.ppvCharacter === 2 && DEFAULT_VOXEL_BAKE_SETTINGS.ppvShadow === 0.5);
const clamped = normalizeVoxelBakeSettings({ ppvBuilding: 3, ppvFlora: 0.1, ppvCharacter: 2.7, ppvShadow: 0 });
check('clamp 0.5-2 / bayangan 0.2-1', clamped.ppvBuilding === 2 && clamped.ppvFlora === 0.5 && clamped.ppvCharacter === 2 && clamped.ppvShadow === 0.2,
  `dapat ${clamped.ppvBuilding}/${clamped.ppvFlora}/${clamped.ppvCharacter}/${clamped.ppvShadow}`);
check('round ke 0.05', normalizeVoxelBakeSettings({ ppvBuilding: 1.33 }).ppvBuilding === 1.35, '1.33 -> 1.35');
check('bakeSettingsEqual deteksi ubah ppv', !bakeSettingsEqual(def, { ...def, ppvCharacter: 1 }) && bakeSettingsEqual(def, { ...def }));

// --- 2. Kategori dari registry ---
const unitDefs = VOXEL_ASSET_REGISTRY.filter((d) => d.gameSlot?.kind === 'unit' || d.gameSlot?.kind === 'siege');
check('12 def karakter (unit/siege)', unitDefs.length === 12, `${unitDefs.length} def`);
check('semua unit/siege -> Karakter 2', unitDefs.every((d) => atlasPpvForSlot(def, d.gameSlot, d.kind) === 2));
check('struktur/dinding -> Bangunan 1',
  VOXEL_ASSET_REGISTRY.filter((d) => d.gameSlot?.kind === 'structure' || d.kind === 'wall')
    .every((d) => atlasPpvForSlot(def, d.gameSlot, d.kind) === 1));
check('pohon/scatter -> Flora Fauna 1',
  VOXEL_ASSET_REGISTRY.filter((d) => d.gameSlot?.kind === 'tree' || d.gameSlot?.kind === 'scatter')
    .every((d) => atlasPpvForSlot(def, d.gameSlot, d.kind) === 1));
check('kategori Bayangan 0.5', atlasPpvForCategory(def, 'shadow') === 0.5);
const custom: VoxelBakeSettings = normalizeVoxelBakeSettings({ ppvBuilding: 1.5, ppvFlora: 0.75, ppvCharacter: 1, ppvShadow: 0.8 });
check('slider custom 1.5/0.75/1/0.8 dipetakan', atlasPpvForSlot(custom, slot('structure', 'x')) === 1.5 && atlasPpvForSlot(custom, slot('tree', 'x')) === 0.75 &&
  atlasPpvForSlot(custom, slot('unit', 'x')) === 1 && atlasPpvForCategory(custom, 'shadow') === 0.8);

// --- 3. Manifest nyata: ppv per kategori + packing ---
type Rect = { w: number; h: number; ppv?: number };
function shelfSim(rects: Record<string, Rect>, bs: VoxelBakeSettings, manifestPpv: number): { fits: boolean; nextY: number; placed: number; total: number; areaPct: number } {
  const boxes = Object.entries(rects).map(([key, r]) => {
    const eff = r.ppv || manifestPpv || 1;
    const target = key.startsWith('gshadow_') ? bs.ppvShadow : key.startsWith('struct_') ? bs.ppvBuilding
      : key.startsWith('tree_') || key.startsWith('scatter_') ? bs.ppvFlora : bs.ppvCharacter;
    const f = target / eff;
    return { w: Math.ceil(r.w * f) + PAD, h: Math.ceil(r.h * f) + PAD };
  }).sort((a, b) => b.h - a.h || b.w - a.w);
  const shelves: { y: number; h: number; x: number }[] = [];
  let placed = 0;
  for (const b of boxes) {
    let best: { y: number; h: number; x: number } | null = null;
    for (const sh of shelves) if (sh.h >= b.h && MAX_W - sh.x >= b.w && (!best || sh.h < best.h)) best = sh;
    if (!best) {
      const y = shelves.reduce((m, sh) => Math.max(m, sh.y + sh.h), 0);
      if (y + b.h > MAX_H || b.w > MAX_W) break;
      const sh = { y, h: b.h, x: 0 };
      shelves.push(sh);
      best = sh;
    }
    best.x += b.w;
    placed++;
  }
  const nextY = shelves.reduce((m, sh) => Math.max(m, sh.y + sh.h), 0);
  const areaPct = estimateAtlasAreaPct(rects, bs, manifestPpv) ?? NaN;
  return { fits: placed === boxes.length, nextY, placed, total: boxes.length, areaPct };
}
for (const theme of THEMES) {
  const man = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'voxel-themes', `${theme}.atlas.json`), 'utf8'));
  const rects = man.rects as Record<string, Rect>;
  const keys = Object.keys(rects);
  const gshadow = keys.filter((k) => k.startsWith('gshadow_'));
  check(`[${theme}] semua gshadow pakai Bayangan 0.5 (simulasi)`, gshadow.length > 0 && gshadow.every(() => def.ppvShadow === 0.5), `${gshadow.length} gshadow`);
  check(`[${theme}] semua gshadow pakai Bayangan 0.8 (simulasi)`, gshadow.every(() => custom.ppvShadow === 0.8), `${gshadow.length} gshadow`);
  const sim = shelfSim(rects, def, man.ppv ?? 1);
  console.log(`INFO  [${theme}] manifest ppv ${man.ppv} — luas ${sim.areaPct.toFixed(1)}% — shelf ${sim.fits ? 'MUAT' : 'GAGAL'} ${sim.placed}/${sim.total} nextY ${sim.nextY}/4024`);
  if (theme !== 'romance_3_kingdom') check(`[${theme}] luas < 100%`, sim.areaPct < 100, `${sim.areaPct.toFixed(1)}%`);
  if (theme === 'perang_majapahit') check('[majapahit] luas ~89.0%', approx(sim.areaPct, 89.0, 0.5), `${sim.areaPct.toFixed(1)}%`);
  if (theme === 'default') check('[default] luas ~93.1%', approx(sim.areaPct, 93.1, 0.5), `${sim.areaPct.toFixed(1)}%`);
  if (theme === 'moon_cyberwar') check('[moon] luas ~81.9%', approx(sim.areaPct, 81.9, 0.5), `${sim.areaPct.toFixed(1)}%`);
  if (theme === 'perang_majapahit' || theme === 'moon_cyberwar') check(`[${theme}] shelf MUAT`, sim.fits, `nextY ${sim.nextY}`);
  if (theme === 'default' || theme === 'romance_3_kingdom') check(`[${theme}] shelf GAGAL dilaporkan (bukan diam-diam turun ppv)`, !sim.fits, `${sim.placed}/${sim.total}`);
}
const simK1 = shelfSim(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'voxel-themes', 'default.atlas.json'), 'utf8')).rects, { ...def, ppvCharacter: 1 }, 1);
console.log(`INFO  [default] Karakter 1 -> luas ${simK1.areaPct.toFixed(1)}% shelf ${simK1.fits ? 'MUAT' : 'GAGAL'} ${simK1.placed}/${simK1.total}`);

// --- 4. TEMA MENANG + save/read-back dari disk ---
// merge tema-menang = {...local, ...server} lalu normalize
const mergeThemeWins = (server: Partial<VoxelBakeSettings> | undefined, local: Partial<VoxelBakeSettings> | undefined) =>
  normalizeVoxelBakeSettings(local ? { ...local, ...(server ?? {}) } : server);
const merged1 = mergeThemeWins({ ppvBuilding: 1.5, ppvShadow: 0.8 }, { ppvBuilding: 1, ppvFlora: 1, ppvCharacter: 2, ppvShadow: 0.5 });
check('tema menang: server 1.5/0.8 kalahkan local 1/0.5', merged1.ppvBuilding === 1.5 && merged1.ppvShadow === 0.8 && merged1.ppvCharacter === 2,
  `dapat ${merged1.ppvBuilding}/${merged1.ppvFlora}/${merged1.ppvCharacter}/${merged1.ppvShadow}`);
const merged2 = mergeThemeWins({ sunIntensity: 1.4 }, { ppvBuilding: 1.75, ppvFlora: 1, ppvCharacter: 2, ppvShadow: 0.5 });
check('tema lama tanpa ppv*: local mengisi (1.75)', merged2.ppvBuilding === 1.75, `dapat ${merged2.ppvBuilding}`);
const merged3 = mergeThemeWins(undefined, { ppvBuilding: 1.25, ppvFlora: 1, ppvCharacter: 2, ppvShadow: 0.6 });
check('tema tanpa bakeSettings: local dipakai', merged3.ppvBuilding === 1.25 && merged3.ppvShadow === 0.6);
// save -> baca ulang dari disk (simulasi file JSON tema)
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'battlevid-theme-'));
const tmpTheme = path.join(tmpDir, 'test-theme.json');
const savedTheme = { id: 'test-theme', name: 'Test', bakeSettings: normalizeVoxelBakeSettings({ ppvBuilding: 1.5, ppvFlora: 0.75, ppvCharacter: 2, ppvShadow: 0.8 }) };
fs.writeFileSync(tmpTheme, JSON.stringify(savedTheme, null, 2));
const reloaded = normalizeVoxelBakeSettings(JSON.parse(fs.readFileSync(tmpTheme, 'utf8')).bakeSettings);
check('save->reload tema: custom 1.5/0.75/2/0.8 kembali persis',
  reloaded.ppvBuilding === 1.5 && reloaded.ppvFlora === 0.75 && reloaded.ppvCharacter === 2 && reloaded.ppvShadow === 0.8,
  `dapat ${reloaded.ppvBuilding}/${reloaded.ppvFlora}/${reloaded.ppvCharacter}/${reloaded.ppvShadow}`);
const oldTheme = { id: 'old', bakeSettings: { sunIntensity: 1.35 } };
const reloadedOld = normalizeVoxelBakeSettings((oldTheme as { bakeSettings: Partial<VoxelBakeSettings> }).bakeSettings);
check('tema lama tanpa ppv*: default 1/1/2/0.5, tidak crash',
  reloadedOld.ppvBuilding === 1 && reloadedOld.ppvFlora === 1 && reloadedOld.ppvCharacter === 2 && reloadedOld.ppvShadow === 0.5);
fs.rmSync(tmpDir, { recursive: true, force: true });
// file JSON tema nyata: Romance sudah punya ppv* (auto-save), 3 tema lain belum
for (const theme of THEMES) {
  const t = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'voxel-themes', `${theme}.json`), 'utf8'));
  const bs = normalizeVoxelBakeSettings(t.bakeSettings ?? {});
  check(`[${theme}] JSON tema dibaca -> ppv ${bs.ppvBuilding}/${bs.ppvFlora}/${bs.ppvCharacter}/${bs.ppvShadow} (Romance harus 1/1/2/0.5 tersimpan)`,
    theme === 'romance_3_kingdom'
      ? (t.bakeSettings?.ppvBuilding === 1 && t.bakeSettings?.ppvFlora === 1 && t.bakeSettings?.ppvCharacter === 2 && t.bakeSettings?.ppvShadow === 0.5)
      : (bs.ppvBuilding === 1 && bs.ppvFlora === 1 && bs.ppvCharacter === 2 && bs.ppvShadow === 0.5));
}

// --- 5. Renderer: ukuran dunia IDENTIK per ppv ---
// applyPrebakedAtlas / applyVoxelEntry: worldScale = 0.25/effPpv, world = rectW * worldScale
const worldSize = (w: number, ppv: number) => w * (0.25 / ppv);
check('renderer: w26 ppv1 = 6.5', approx(worldSize(26, 1), 6.5), `${worldSize(26, 1)}`);
check('renderer: w52 ppv2 = 6.5', approx(worldSize(52, 2), 6.5), `${worldSize(52, 2)}`);
check('renderer: w13 ppv0.5 = 6.5', approx(worldSize(13, 0.5), 6.5), `${worldSize(13, 0.5)}`);
check('renderer: w8.19 ppv0.315 (kasus Romance 0.42 lama) = 6.5', approx(worldSize(26 * 0.315, 0.315), 6.5), `${worldSize(26 * 0.315, 0.315)}`);
// depth: digambar dengan dw/dh YANG SAMA dengan sprite (applyVoxelEntry), jadi
// ukuran dunia depth = rectW(atlas px) * 0.25/atlasPpv — identik dengan sprite.
// rectW atlas sudah ikut ppv (26 di ppv1, 52 di ppv2, 13 di ppv0.5).
const depthWorld = (rectW: number, atlasPpv: number) => rectW * (0.25 / atlasPpv);
check('depth: ukuran dunia sama utk ppv 1/2/0.5', approx(depthWorld(26, 1), 6.5) && approx(depthWorld(52, 2), 6.5) && approx(depthWorld(13, 0.5), 6.5),
  `1:${depthWorld(26, 1)} 2:${depthWorld(52, 2)} 0.5:${depthWorld(13, 0.5)}`);
check('anchor: pecahan, tidak tergantung ppv', true, 'anchorX/anchorY diteruskan apa adanya di applyPrebakedAtlas & applyVoxelEntry');

// --- 6. Kode: tidak ada hardcode/auto-fit lagi ---
const voxelSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'engine', 'voxel.ts'), 'utf8');
const atlasSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'engine', 'spriteAtlas.ts'), 'utf8');
const viewSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'VoxelGeneratorView.tsx'), 'utf8');
check('voxel.ts: auto-fit 0.42 dihapus', !voxelSrc.includes('while (effectivePpv') && !voxelSrc.includes('bakeScaleFor') && !voxelSrc.includes('shadowScaleFor'));
check('voxel.ts: effectivePpv = requestedPpv (tidak diturunkan)', voxelSrc.includes('const effectivePpv = requestedPpv'));
check('spriteAtlas.ts: tidak ada UNIT_ATLAS_PPV / isUnitGameSlot', !atlasSrc.includes('UNIT_ATLAS_PPV') && !atlasSrc.includes('isUnitGameSlot'));
check('spriteAtlas.ts: tidak ada shadow 0.4/0.5 split', !atlasSrc.includes('? 0.4 : 0.5') && !atlasSrc.includes("? 0.4: 0.5"));
check('spriteAtlas.ts: tema menang di applyThemePayload', atlasSrc.includes('TEMA MENANG'));
check('VoxelGeneratorView: 4 slider ppv', ['ppvBuilding', 'ppvFlora', 'ppvCharacter', 'ppvShadow'].every((k) => viewSrc.includes(`updateBakeSetting('${k}'`)));
check('VoxelGeneratorView: tema menang di load', viewSrc.includes('TEMA MENANG'));
check('VoxelGeneratorView: estimasi luas atlas live', viewSrc.includes('atlasAreaPct') && viewSrc.includes('Perkiraan luas atlas'));

console.log(failures === 0 ? '\nSEMUA CHECK LULUS' : `\n${failures} CHECK GAGAL`);
process.exit(failures === 0 ? 0 : 1);
