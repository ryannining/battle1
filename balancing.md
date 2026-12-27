# Balancing Playbook — battle2

> Catatan kerja hasil sesi 20–22 Des 2026 (patch stat 3 Kingdom, fisika terpental mayat,
> kite archer, fix trebuchet, arena 2×880 battle). Tujuan: iterasi balancing berikutnya
> bisa jalan **tanpa riset ulang** dari nol.

---

## 1. Peta file "kebenaran" (di mana stat hidup)

| File | Isi | Catatan |
|---|---|---|
| `src/data/campaigns.ts` | `UNIT_DEFINITIONS` (12 unit) | Sumber stat statis: hp, attack, massKg, dll. |
| `data/voxel-themes/romance_3_kingdom.json` | `unitStats` + `projectiles` + `sfx` | **Override runtime** — nilai tema MENANGKAN campaigns.ts saat battle jalan |
| `src/types/game.ts` | `UnitDefinition.stats` interface | Tambah field stat baru di sini dulu (mis. `massKg?: number`) |
| `src/engine/siegeEngine.ts` | Semua fisika/AI/balance | Satu file raksasa; anchor penting lihat §6 |
| `data/balance/` | `arena-results.json`, `balance-report.md`, `report.json` | Output arena + laporan |

**Alur override tema**: tema → `sim.sideUnitStats` (`Record<string, number|undefined>`) →
`getUnitStatsForSide(sim, side, unitType)`. Jadi **setiap patch stat wajib masuk ke DUA tempat**
(campaigns.ts + tema JSON), kalau tidak hasilnya beda antara headless probe dan battle UI.

12 unit id: `spearman, shieldman, halberdier, archer, crossbowman, fire_archer, special_unit,
heavy_cavalry, horse_archer, heavy_artillery, field_medic, direct_artillery`.

⚠️ Selalu bump `updatedAt` tema kalau mengubah `unitStats`/`projectiles`/model — atlas
membandingkannya dengan waktu bake (peringatan "using existing atlas" muncul di
`SiegeBattleView.tsx:1115`, `BalanceLabView.tsx:577`).

---

## 2. Angka referensi saat ini (22 Des 2026)

> **Kebijakan multi-tema (22 Des)**: SEMUA tema aset (`data/voxel-themes/*.json`) memakai
> stat combat yang SAMA dengan `romance_3_kingdom` — unitStats penuh (13 unit), projectile
> combat keys (`speed/weight/areaRadius/blendMode`), `retreatChancePct`, `formationDensity`,
> `structureHpMult`, dan `textConfig.units[].count`. Tema lain = **cuma beda gambar/audio**. Yang tetap
> per-tema: warna/shape/trail proyektil, `impactFx` (efek visual/audio), label/nama, buffs
> text, palet, musik. Sinkron/cek via `npm run balance:parity` (`--fix` = samakan otomatis;
> skrip: `scripts/check-theme-balance-parity.mjs`) — kontrak lengkap di `VOXEL_ASSET_CONTRACT.md`
> §12. Jalankan ulang setiap kali stat romance berubah. `computeThemeBalance` (scaling tamu) kini hasilnya ≈1
> karena stat identik. `campaigns.ts` TIDAK disinkron (base fallback + ekonomi kampanye +
> massKg fisika tetap independen); stat battle selalu dimenangkan oleh override tema.
>
> **HP benteng (22 Des)**: `textConfig.structureHpMult: 4.2` → tembok 950×4.2 = 3.990 HP
> (≈20× serangan trebuchet atk 200). Engine: `applyThemeStructureHp` rescale semua struktur
> dari `baseMaxHp` saat tema dimuat/berubah; damage artileri (kategori siege) ikut ×mult →
> pace artileri tetap ±125 dtk/gatehouse, sementara kavaleri/infanteri 4,2× lebih lambat
> membongkar benteng. Slider "HP Benteng / Tembok" di Balance Lab (100–1000%).
> **Perbaikan**: cap **30% × voli teoretis 1 regu HA sisi pemilik** (siegeDamage ×
> attackRate × count tema) × mult — default ≈26 hp/dtk < 1 trebuchet efektif (±34 hp/dtk
> pada count 4), emas perbaikan ikut ×mult. Probe kavaleri: 3 regu heavy_cavalry
> tidak merobek satu pun struktur dalam 240 dtk ✓ (probe pakai fallback campaigns
> 90/regu — di game asli 8/regu, makin lemah lagi terhadap benteng)
>
> **Prioritas & anti-freeze balista/trebuchet (22 Des)**: dulu mesin ballistic bisa
> FREEZE menatap tembok — struktur terdekat < min range fisik (HA 95u, direct 28u)
> memicu anim attack tanpa menembak/cooldown/fallback. Kini target struktur difilter
> di jendela [minRange..maxRange] via `findEnemyStructureTargetInRange`, dan serangan
> bangunan pakai **range penuh tema** (bukan effectiveRangeFor yang di-cap 88u):
> HA menembak tembok dari 95–212u, balista 28–137u. Prioritas: bangunan > prajurit;
> tanpa bangunan di jendela → fallback duel prajurit normal. Pengaman anti-freeze
> 0,5 dtk di jalur min-range.
>
> **HA tidak masuk benteng (22 Des)**: `pickAutonomousAttackTarget` kategori siege —
> heavy_artillery hold di standoff **110u** dari struktur musuh utuh terdekat (zona
> hold [100..215]); titik approach selalu di sisi regu → tidak pernah pathfind lewat
> gerbang; begitu tembok luar jebol, HA bergeser ke cincin berikutnya DARI LUAR.
> Dulu: standoff 84u (effectiveRangeFor ter-ciput 88) + kondisi hold kosong (95..79)
> → HA menempel tembok & merangsek masuk lewat gerbang jebolan. Probe: minDist 101u,
> 0 pelanggaran <95u, menembak dari t=46 dtk, struktur rusak dari luar t=51 dtk ✓

### Stat standar pasukan (27 Des 2026)

**Stat standar** = `unitStats` dari `data/voxel-themes/kerajaan_doraemon.json` (json utama).
Semua tema `kerajaan_*.json` dan `runtime.unitStats` di semua `kerajaan_*.atlas.json` sudah
disamakan ke angka ini (27 Des). Ubah di sini dulu kalau mau patch stat standar.

| unit | hp | attack | defense | speed | range | lain |
|---|---|---|---|---|---|---|
| spearman | 104 | 18 | 3 | 25 | 8 | — |
| shieldman | 260 | 13 | 17 | 20 | 8 | siegeDamage 6 |
| halberdier | 134 | 31 | 5 | 23 | 9 | — |
| archer | 68 | 16 | — | 24 | 180 | — |
| crossbowman | 72 | 26 | — | 21 | 150 | — |
| fire_archer | 64 | 22 | — | 23 | 130 | siegeDamage 46 |
| special_unit | 100 | 34 | 8 | 22 | 100 | siegeDamage 6, soldiersPerSquad 80, ammo 10, massKg 78 |
| heavy_cavalry | 310 | 36 | 7 | 38 | 10 | siegeDamage 21 |
| horse_archer | 96 | 17 | — | 34 | 130 | — |
| heavy_artillery | 330 | 200 | 41 | 16 | 200 | siegeDamage 52, turnRadius 10, attackRate 0.1, scatter 24 |
| direct_artillery | 290 | 48 | 36 | 16 | 125 | siegeDamage 78 |
| field_medic | 75 | 17 | 17 | 18 | 8 | ammo 25, retreatChancePct 25 |
| laser_rifle | 70 | 30 | — | 22 | 170 | — |

### massKg (kg) — di campaigns.ts & tema

| unit | massKg | justifikasi |
|---|---|---|
| spearman | 85 | zirah kulit + lembing |
| shieldman | 105 | perisai besar ~10 kg + lamelar |
| halberdier | 115 | infanteri terberat |
| archer | 70 | tanpa zirah tebal |
| crossbowman | 90 | arbalest ~6 kg + zirah sebagian |
| fire_archer | 75 | pemanah + pot api |
| special_unit | 78 | skirmisher lembing ringan |
| heavy_cavalry | 560 | penunggang ~120 + kuda berlapis ~440 |
| horse_archer | 440 | penunggang ~85 + kuda steppe ~355 |
| heavy_artillery | 3600 | rangka bbox 40×8×56 voxel, ~30% isi × 450 kg/m³ + lengan |
| field_medic | 68 | tanpa zirah berat |
| direct_artillery | 1100 | gerobak torsion ~2 m³ kayu + besi |

### Proyektil tema + momentum (p = weight × speed)

| unit | speed (m/s) | weight (kg) | impulse (kg·m/s) |
|---|---|---|---|
| archer | 46 | 0.25 | 11.5 |
| horse_archer | 44 | 0.22 | 9.7 |
| crossbowman | 760 | 0.025 | 19 |
| fire_archer | 40 | 0.3 | 12 |
| special_unit (javelin) | 90 | 0.4 | 36 |
| direct_artillery (bolt) | 135 | 2.5 | 337.5 |
| heavy_artillery (stone) | 34 | 28 | 952 |

**Terpental mayat yang diharapkan** (u = world unit, 1u = 0.3 m): panah→inf 1.6u,
panah→HA 0.64u (roboh di tempat), bolt→inf 2.05u, javelin→inf 2.8u, ballista→inf ~9.9u,
batu→inf cap 12u, batu→HA 6.4u, melee inf 4.4u, charge kavaleri cap 12u.

**Hasil terukur probe (seed 777, fisika baru)**: panah→HA mayat 2.2u (sesudah 23u!),
panah→inf 0.25u, ballista→inf 2.3u, charge→inf 3.4u, mesin siege ~0u.

### Konstanta combat lain

- `WORLD_UNIT_METERS = 0.30` (siegeEngine.ts:702) — 100u = 30 m.
- Counter: spear/halberd vs cav **1.65**, cav vs ranged/siege **1.35**.
- Damping mayat `Math.pow(0.06, dt)` → jarak tempuh mayat ≈ **v₀ × 0.344u**.

---

## 3. Workflow arena & laporan

```bash
# Run penuh (880 battle = 12 unit × 66 matchup × 10 seed + mirror), ~48–70 menit:
npm run balance:arena -- --parallel 4

# Run cepat subset (min 2 unit):
npm run balance:arena -- --only spearman,archer --seeds 10 --out data/balance/arena-coba.json

# Laporan (dari arena-results.json):
npm run balance:report
```

**Gotchas yang sudah kita alami:**

1. **Background shell + timeout eksplisit = mati di batas itu** (max 600 dtk → SIGTERM di
   menit 10). Run arena di background **tanpa parameter timeout** sama sekali.
2. **Shard yang sedang jalan memegang kode engine LAMA di memori** — edit source saat run
   aman, tapi hasil run = campuran. Arsipkan baseline dulu sebelum re-run:
   `cp data/balance/arena-results.json data/balance/arena-results.<label>.json` (+ report).
3. Run penuh menulis `arena-results.shard-N.json` + merge ke `arena-results.json` **di akhir**.
   Kalau dibunuh di tengah, file lama masih utuh (belum ada shard tertulis di <35 menit).
4. Arena headless tetap memanggil `soundFX` — probe sendiri harus stub dulu (§5).

**Metrik laporan**: matchup sehat (win 35–65%), mirror ~50/50, durasi duel, battle STUCK
(kedua kubu diam — masalah AI arena, bukan stat), red flag: DOMINAN / DIDOMINASI /
TANPA COUNTER / TANPA NICHE / MIRROR BIAS / STOMP (<25 dtk) / STALEMATE (timeout) /
EFISIENSI TINGGI-RENDAH (valueKilled/valueLost vs median role).

**Baseline tersimpan**: `data/balance/*.stats-only.*` = hasil patch stat dengan engine lama
(referensi pembanding). Run terbaru (engine baru: kite + knockback) terbukti **netral
balance** — deltas hanya noise RNG (±0.2 dtk, flag bergeser karena aliran `Math.random`
berubah setelah random dihapus dari fisika mayat).

---

## 4. Isu balance yang tersisa (kandidat iterasi berikutnya)

| Prioritas | Isu | Arah |
|---|---|---|
| tinggi | `crossbowman` dominan: menang ≥70% vs SEMUA lawan (terburuk 1.00) + tanpa counter | **Di-patch 22 Des**: reload 1,05→2,0 dtk. Re-run arena subset untuk konfirmasi |
| tinggi | `heavy_artillery` tidak pernah menang >30%, tanpa niche | **Di-patch 22 Des**: ATK 26→75 + stat `scatter` 20 (slider Balance Lab). HA vs archer menang 3/3; re-run arena penuh untuk konfirmasi |
| sedang | MIRROR BIAS kiri: crossbowman 90%, fire_archer 100% dari mirror | Diduga spawn asimetris kiri/kanan di harness arena — cek `Balance Lab`, bukan stat |
| sedang | STUCK `direct_artillery vs field_medic` 3/10 (kedua kubu diam ~37 dtk) | Masalah AI/pathing arena: `pickAutonomousAttackTarget` & gerak squad sandbox |
| sedang | Banyak STOMP <25 dtk (mayoritas matchup crossbowman) | Naikkan HP target / turunkan DPS bila mau duel lebih panjang |

---

## 5. Probe deterministik (pola siap pakai)

Semua probe behavior/fisika headless memakai pola yang sama — stub audio + seed RNG +
Balance Lab API. Script asli di `/tmp/opencode/` (**ephemeral, bisa hilang**) — salin pola ini:

```ts
import {
  createBalanceLabSimulation, spawnBalanceLabSquad,
  orderBalanceLabAttack, stepSiegeSimulation,
} from '<repo>/src/engine/siegeEngine';
import { soundFX } from '<repo>/src/lib/audio';

// 1. Stub SEMUA method audio (probe headless tidak punya WebAudio)
for (const key of Object.getOwnPropertyNames(Object.getPrototypeOf(soundFX))) {
  (soundFX as unknown as Record<string, unknown>)[key] = () => undefined;
}

// 2. RNG deterministik — timpa Math.random global SEBELUM create sim
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 ^ a >>> 15);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 3. Jalankan battle sandbox
Math.random = mulberry32(777);
const sim = createBalanceLabSimulation();
spawnBalanceLabSquad(sim, 'attacker', 'horse_archer' as never);
spawnBalanceLabSquad(sim, 'defender', 'spearman' as never);
orderBalanceLabAttack(sim);
for (let i = 0; i < 60 * 45; i++) stepSiegeSimulation(sim, 1 / 60);
```

- `fling-probe.ts`: lacak `(deathVx, deathVy)` per prajurit mati → displacement
  `hypot(rest - died)` saat `deathV*==0 && deathZ<=0.01`. Bandingkan fisika lama vs baru
  pada seed yang sama.
- `kite-probe.ts`: set `s.hp = s.maxHp * 0.4` manual → pantau `s.kiting`, jarak antar
  squad tiap 2 dtk, dan hitung panah yang ditembakkan dari panjang `sim.projectiles`.
- Jalankan dengan `npx tsx <probe>.ts`. Probe menghormati override tema (unitStats/proyektil).

**Verifikasi TypeScript**: jalankan `npx tsc --noEmit; echo "TSC_EXIT=$?"` — cek exit code
langsung, jangan percaya rantai `&& echo CLEAN`.

**Patch source pattern**: script node `patchExact(path, [[oldStr, newStr, tag]])` —
`indexOf` pertama + cek kemunculan kedua (throw kalau AMBIGUOUS/NOT FOUND). Contoh:
`/tmp/opencode/patch-fling.js`, `patch-kite-fix.js`, `patch-stats.js`, `patch-theme.js`,
`patch-sfx.js` (semua ephemeral; polanya yang penting).

---

## 6. Anchor siegeEngine.ts (per 22 Des 2026, nomor baris akan bergeser)

| Anchor | Lokasi | Isi |
|---|---|---|
| `WORLD_UNIT_METERS` | 702 | 1u = 0.3 m |
| `calcBallisticProjectile` | 785 | lintasan proyektil |
| `resolveUnitProjectileSpec` | 845 | spesifikasi proyektil per unit (tema) |
| `killSoldierWithImpact` | 2917 | fisika terpental mayat + hitShake |
| `impactOpts.impulseKgMs` | — | impulse proyektil (kg·m/s) dioper dari caller ranged |
| FOV gate `archerFovOk` | ~7976 | pemanah hanya menembak target dalam ±45° hadapan |
| Kite latch/exit | ~7924–7953 | lihat §7 |
| `isHeavyImpact` | ~8536 | `p.weight >= 8 || p.areaRadius >= 10` |
| Caller ranged (impulse + shake) | ~8544–8610 | hoist `muzzleMps`, kirim `impulseKgMs` single & AoE |

### Rumus terpental mayat (fisika baru, Ryan 21 Des + tuning 22 Des)

```
impulse = impactOpts.impulseKgMs                      // proyektil: weight × muzzle m/s tema
        | massa_penyerang × kontak + senjata          // melee: cav charge 3.2 / cav 1.8 / inf 0.8 m/s, +45 heavyImpact / +22
Δv      = impulse / massKg_korban (fallback 85)
flingU  = flingMul · sqrt(Δv/3) × kbMult × radialFalloff  (×1.15 heavyImpact, cap 22 u/s)
flingMul: proyektil 9, melee 7.5                       // 22 Des: ledakan harus terasa melempar
kbMult ≤ 0.01 → jatuh di tempat; deathVz = min(18, 1.2 + fling·1.3); tanpa Math.random
siege korban: ×0.35 cap 2.5u, vz ≤ 5
hitShake: hImp = clamp(log10(1 + Δv·10), 0.3..2.2)
```

**Gerak mayat (22 Des)**: drag udara `0.22^dt` (dulu `0.06^dt` — setengah tiap 0,25 dtk,
mematikan impuls), saat mendarat mayat TIDAK langsung berhenti — lanjut geser dengan
gesek tanah `0.10^dt`, berhenti bersih di bawah 0,35 u/s. Hasil empiris (seed 7,
HA vs guard): rerata geser 8,6 u (dulu 3,4 u); panah 0,8 u (tetap kecil); melee inf 2,1 u.

### Retreat per-unit (22 Des)

- Prioritas: `unitStats[unitId].retreatChancePct` (slider per-unit Balance Lab, override
  tema) > `textConfig.retreatChancePct` global tema > 20. Engine: `retreatChancePctFor(sim, side, unitType)`
  dipanggil per-skuad di blok psy (break threshold + odds gate + rally snap).
- Balance Lab tidak pernah ngeper otomatis (`!sim.sandboxMode` gate) — arena tak terpengaruh.
- ⚠️ Latent bug ikut ditemukan: `applyThemeUnitStats` dulu reset pakai `Object.assign(base)`
  yang TIDAK menghapus key non-base → stat tema lama bocor ke tema berikutnya. Kini key
  non-base dihapus dulu sebelum reset.

### ⚠️ Jebakan yang sudah ditemukan

- **`p.speed` runtime = fraksi penerbangan per detik (1/flightSec), BUKAN m/s!** Impulse
  WAJIB dihitung di titik panggil dari tema: `resolveUnitProjectileSpec(...).speed`.
- `Math.random` dihilangkan dari fisika mayat → mengubah aliran RNG → hasil battle mikro
  bergeser walau distribusi tetap. Jangan kaget kalau flag arena "berpindah tempat".

---

## 7. Kite archer (behavior baru, netral balance)

Hanya `archer` (bukan `horse_archer` — alasan: parthian shot, skirmisher memang kuda).

- **Latch**: `hp < 50% maxHp && dist < 0.7 × attackReach && arrowsLeft > 0 && stance ≠ retreat && !marching`.
- **Exit**: `dist ≥ 0.85 × range` ATAU `hp ≥ 50%` (sinergi medic) ATAU panah habis ATAU musuh hilang.
- **Saat kiting**: tidak menembak — dijaga gerbang FOV literal ±45° (`archerFovOk` vs
  `s.heading`; badan menghadap arah lari → musuh di belakang = mustahil menembak busur kaki),
  target gerak = vektor menjauh ×40, sprint ×1.25.
- Field unit: `s.kiting` (interface soldier, siegeEngine.ts:544).
- Verifikasi probe: kontrol HP100% 0/20 kite (dist akhir 10u); HP40% 20/20 kite
  (dist akhir ~49u, 0 panah saat mundur).

---

## 8. Pipeline aset voxel (pelajaran trebuchet)

- **Runtime model = tema `entries[].character`** (override), BUKAN builder prosedural
  `buildStructureSample()` di voxel.ts — atlas di-bake dari karakter tema.
  Karena itu: **fix model = fix tema + fix builder, lalu cek paritas keduanya.**
- **Paritas builder↔tema**: bandingkan `size/pivot/offset/layers` per part + track animasi
  (pola: `/tmp/opencode/treb-parity.ts`, pakai `validateCharacter` yang diekspor voxel.ts).
- **Preview headless**: replicasi FK engine (rotasi XYZ derajat, pivot di ruang parent,
  voxel world = `offset+0.5+local` lalu `R·(p−pivot)+pivot+pos`), z-buffer ortho → PPM →
  `magick` montage. Pola lengkap: `/tmp/opencode/treb-gen.mjs`.
- **Sign rotasi**: rotX positif = ujung +Z menunduk (Y-up right-handed). Serang/lontar =
  ujung +Z mengayun ke atas-belakang = rotX **negatif**.
- **Bake atlas hanya bisa di browser** (halaman Voxel Generator); tidak ada jalur headless.
  Tema `updatedAt` > waktu bake atlas = atlas stale (warning saat battle, model lama
  tetap tampil sampai di-re-bake + refresh).
- Kontrak orientasi kini eksplisit di `VOXEL_ASSET_CONTRACT.md` §1 "Aturan Arah Serangan
  vs Massa": moncong = +Z, massa berat = −Z, uji siluet 1 detik dari samping.
- **Atribut `flipFacing180` (22 Des)**: user melihat trebuchet tetap terbalik in-game walau
  data sudah konvensi. Solusi final: field opsional `VoxelCharacter.flipFacing180` di JSON
  tema (`entries[].character`) — semua jalur render (bake Canvas2D `resolveWorldPartTransforms`,
  path tracer `webglPathTracer` + `voxelPT`) menambahkan yaw +180° saat flag aktif. Reversible
  tanpa sentuh voxel: hapus field = balik lagi. Detail: `VOXEL_ASSET_CONTRACT.md` §1 poin 6.

## 9. SFX

- `sfx` juga hidup di tema JSON (`data/voxel-themes/romance_3_kingdom.json` → `sfx`).
- `playDirectArtillery` sudah dibenerin (noise click + triangle twang 210→95 + sine thunk
  120→46 + whoosh; tanpa sweep "laser"). Backup tema sebelum patch: `/tmp/opencode/
  romance_3_kingdom.sfx-backup.json` (ephemeral). Efek baru butuh refresh halaman.
- Patch pattern: `/tmp/opencode/patch-sfx.js`.

---

## 10. Checklist iterasi balancing berikutnya

1. Arsipkan baseline: `cp arena-results.json arena-results.<label>.json` (+ report).
2. Tulis patch stat dengan `patchExact` — **dua tempat** (campaigns.ts + tema) + bump `updatedAt`.
3. `npx tsc --noEmit; echo TSC_EXIT=$?` — cek exit code langsung.
4. Probe behavior/fisika terdampak (pola §5, seed tetap) sebelum run penuh.
5. Run arena penuh **background tanpa timeout**, tunggu notifikasi (~50–70 menit).
6. `npm run balance:report`, lalu diff dengan baseline: fokus pada pergeseran win-rate
   matchup yang ditembak, abaikan noise ±0.2 dtk / flag pindah tempat.
7. Kalau menyentuh model/tema aset: cek paritas builder↔tema + minta user re-bake atlas.
8. Satu stat digulirkan dulu per iterasi (isolasi efek) — jangan batch nerf sekaligus.
