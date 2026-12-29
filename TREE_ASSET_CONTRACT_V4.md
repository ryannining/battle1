# Battle2 Asset Contract — Pohon V4 (`prop.flora.*`)

Kontrak resmi pembuatan **6 aset pohon flora** (`registryId: prop.flora.*`, `gameSlot: tree:0..5`) untuk tema **format V4 mesh** (`forge-mesh-v4`). Ini turunan §3.5 dari [`VOXEL_ASSET_CONTRACT_V4.md`](./VOXEL_ASSET_CONTRACT_V4.md); semua aturan umum V4 (koordinat, satuan meter, clean-room, audit, paritas) tetap berlaku.

- Semua pohon **WAJIB** dibuat memakai tool resmi **`scripts/tree-v4.mjs`** (standalone, tanpa dependensi). Tool ini menggantikan generator pohon manual.
- Tool menjalankan validasi kontrak pohon otomatis setiap kali dipanggil (exit code `1` bila ada pelanggaran).
- Bentuk, warna, dan detail tetap bisa disesuaikan dengan prompt tema lewat parameter.

---

## 1. Aturan Wajib Pohon V4

| Aturan | Nilai |
| --- | --- |
| `format` | `"forge-mesh-v4"` |
| `category` / `rigKind` | `"prop"` / `"vegetation"` |
| `registryId` | salah satu dari `prop.flora.tall`, `prop.flora.bloom`, `prop.flora.canopy`, `prop.flora.dry`, `prop.flora.spreading`, `prop.flora.stalks` |
| `partParents` | `{ "trunk": null, "canopy": "trunk" }` (tambahkan `canopy` hanya jika ada daun) |
| Primitif | `tube` untuk batang/cabang (part `trunk`), `ellipsoid` untuk klaster daun (part `canopy`) |
| Radius `tube` | semua titik `r >= 0.035 m` |
| Opacity kanopi | semua part kanopi/daun WAJIB `"opacity": 0.4` (anti-lolipop) |
| Grounding | `minY` dalam `±0.05 m` (tool otomatis menggeser geometri ke `minY = 0`) |
| Animasi | `animations: [{ name: "idle", tracks: [...] }]` (format sine V4, lihat §2.4 kontrak V4) |
| `customAnimations` | `[]` (flora memakai `idle`) |

### Slot & target ukuran (`CONTRACT_TARGET_M`)

| `registryId` | `gameSlot` | Target W × H × D (m) |
| --- | --- | --- |
| `prop.flora.tall` | `tree:0` | `5.6 × 6.8 × 5.6` |
| `prop.flora.bloom` | `tree:1` | `5.6 × 6.8 × 5.6` |
| `prop.flora.canopy` | `tree:2` | `5.6 × 6.8 × 5.6` |
| `prop.flora.dry` | `tree:3` | `5.6 × 6.0 × 5.6` |
| `prop.flora.spreading` | `tree:4` | `5.6 × 6.8 × 5.6` |
| `prop.flora.stalks` | `tree:5` | `4.8 × 6.4 × 4.8` |

Target ukuran adalah acuan proporsi; tambahkan `--fit` bila ingin ukuran maksimum tepat memenuhi target (skala seragam, `minY` tetap 0). Audit V4 tidak menolak flora di luar target, tetapi proporsi di luar ±45% sebaiknya dihindari.

---

## 2. Tool Resmi: `scripts/tree-v4.mjs`

Standalone (Node ESM, tanpa dependensi). Bisa dipakai sebagai **CLI** atau di-**import** sebagai modul.

### 2.1 CLI

```bash
node scripts/tree-v4.mjs --preset "English Oak" --out tree.json
node scripts/tree-v4.mjs --list-presets
node scripts/tree-v4.mjs --help
```

| Opsi | Fungsi |
| --- | --- |
| `--preset <nama>` | Preset pohon (lihat §4). Default: `"English Oak"`. |
| `--slot <reg\|var>` | Ganti slot kontrak, mis. `prop.flora.tall|0`. `registryId` aset ikut berubah. |
| `--fit` | Skala seragam agar muat target ukuran slot (§1), lalu grounding ulang. |
| `--entry` | Output **entry tema** siap tempel ke `theme.entries[]` (`entry.v4 = aset`), bukan aset mentah. |
| `--theme <id>` | Untuk `--entry`: `id` entry jadi `<theme>_<registryId>`, menambah `themeId`. |
| `--id <id>` / `--name <nama>` | Override `asset.id` / `asset.name`. Default `proc_tree_<seed>`. |
| `--params <json\|file>` | Objek parameter JSON (string atau path file) untuk override preset. |
| `--out <file>` | Tulis JSON ke file. Tanpa `--out`, JSON dikirim ke stdout (stderr tetap ringkasan). |
| `--quiet` | Sembunyikan ringkasan/validasi di stderr. |
| `--list-presets` | Daftar 24 preset (nama, slot, shape, tinggi, seed). |
| `--help` | Bantuan. |

Catatan output:
- **Asset mentah** (default): JSON `forge-mesh-v4` utuh, siap ditaruh di `assetsV4[]` atau di-paste ke preview `v4tree.html`.
- **Entry** (`--entry`): `{ id, name, at, registryId, gameSlot, assetKind, themeId?, v4 }`. Hydrator engine (`hydrateV4ThemeData`) membaca aset dari `entry.v4`, jadi entry ini mandiri.
- Ringkasan stderr: ukuran, `minY`, jumlah part, dan status validasi kontrak (`Kontrak pohon V4: OK`). Jika ada error, exit code `1`.

### 2.2 Modul (untuk script `scripts/gen-<tema>-v4.ts`)

```ts
// @ts-ignore — tool resmi tanpa deklarasi tipe
import { generateV4Tree, TREE_PRESETS, makeEntry, fitAssetToTarget, CONTRACT_TREE_TARGET_M } from './tree-v4.mjs';

const tp = { ...TREE_PRESETS['English Oak'], slot: 'prop.flora.canopy|2', seed: 7001 };
const { asset } = generateV4Tree(tp);
fitAssetToTarget(asset, CONTRACT_TREE_TARGET_M['prop.flora.canopy']); // opsional
const entry = makeEntry(asset, tp, 'English Oak', undefined, 'nama_tema');
// assetsV4.push(asset); entries.push(entry);
```

Ekspor modul: `TREE_PRESETS`, `generateV4Tree`, `fitAssetToTarget`, `validateAsset`, `makeEntry`, `V4_MIN_TUBE_R`, `CONTRACT_TREE_TARGET_M`, `SHAPES`.

`generateV4Tree(tp)` mengembalikan `{ asset, animTable, bounds, stats, genMs }` — bentuknya sama dengan generator di `public/v4tree.html`, sehingga hasilnya identik.

---

## 3. Parameter Pohon

Semua parameter bisa di-override lewat flag CLI (kebab-case) atau `--params` / objek `tp`.

| Parameter | Flag CLI | Rentang wajar | Efek |
| --- | --- | --- | --- |
| `shape` | `--shape` | `oak`, `conical`, `pine`, `oval`, `umbrella`, `willow`, `palm`, `bamboo`, `shrub`, `columnar` | Bentuk tajuk / arsitektur pohon. |
| `seed` | `--seed` | int | Variasi acak batang/cabang/daun. Satu seed = satu bentuk deterministik. |
| `height` | `--height` | `2.5 – 11.0` m | Tinggi pohon. |
| `radius` | `--radius` | `0.10 – 0.75` m | Radius pangkal batang. |
| `flare` | `--flare` | `0 – 1.5` | Besar akar/banir dan jumlah akar. |
| `bend` | `--bend` | `0 – 1.5` | Lengkung/kelok batang. |
| `lean` | `--lean` | `-0.45 – 0.45` | Condong batang ke samping. |
| `branches` | `--branches` | `4 – 48` | Jumlah cabang utama (L1). Bamboo: jumlah rumpun = `round(branches/3)`. |
| `start` | `--start` | `0.06 – 0.80` | Posisi awal cabang pada batang (0 = pangkal, 1 = pucuk). |
| `spread` | `--spread` | `0.10 – 1.00` | Sebaran horizontal cabang/tajuk. |
| `lift` | `--lift` | `0.05 – 1.00` | Sudut angkat cabang ke atas. |
| `twist` | `--twist` | `0 – 1.40` | Lilitan/kelok cabang. |
| `forks` | `--forks` | `1 – 12` | Cabang sekunder (L2) per cabang utama. |
| `shoots` | `--shoots` | `0 – 8` | Ranting terminal (L3) per fork; `0` = daun langsung di ujung fork. |
| `twigRad` | `--twig-rad` | `0.20 – 1.50` | Pengali tebal cabang/ranting. |
| `twigLen` | `--twig-len` | `0.20 – 1.50` | Pengali panjang fork/ranting. |
| `droop` | `--droop` | `0 – 1.20` | Juntai ke bawah (willow/palm/spruce). |
| `density` | `--density` | `0 – 1` | Kepadatan daun (`0` = pohon gundul tanpa ellipsoid). |
| `leafSize` | `--leaf-size` | `0.08 – 0.55` m | Ukuran klaster daun (ellipsoid). |
| `jagged` | `--jagged` | `0 – 1` | Disimpan di parameter; saat ini belum mengubah geometri generator. |
| `bark` | `--bark` | `#rrggbb` | Warna kulit kayu (varian terang/gelap otomatis). |
| `leaf` | `--leaf` | `#rrggbb` | Warna daun utama. |
| `tips` | `--tips` | `#rrggbb` | Warna pucuk/bunga (campur ke daun bagian atas). |
| `grove` | `--grove` / `--no-grove` | bool | Rumpun 3 pohon (1 besar + 2 lebih kecil) dengan skala & offset berbeda. |
| `slot` | `--slot` | `prop.flora.<...>\|0..5` | Slot kontrak; menentukan `registryId` dan `gameSlot`. |

Catatan: `voxCm` hanya untuk render di `v4tree.html`, bukan bagian JSON; flag `--vox-cm` tidak ada.

---

## 4. 24 Preset Bawaan per Slot

| Slot (`registryId`) | Preset |
| --- | --- |
| `prop.flora.tall` (`tree:0`) | Blue Spruce, Siberian Fir, Scots Pine, Japanese Black Pine, Silver Birch, Lombardy Poplar, Cypress Swamp |
| `prop.flora.bloom` (`tree:1`) | Cherry Bloom, Jacaranda, Golden Cassia, Japanese Maple, Ginkgo Autumn, Coconut Palm, Desert Date Palm |
| `prop.flora.canopy` (`tree:2`) | English Oak, Flat-top Acacia, African Baobab |
| `prop.flora.spreading` (`tree:4`) | Ancient Banyan, Weeping Willow, Flowering Shrub |
| `prop.flora.dry` (`tree:3`) | Dead / Dry Snag, Charred Burned Tree |
| `prop.flora.stalks` (`tree:5`) | Bamboo Grove, Desert Saguaro |

Detail tiap preset (shape, tinggi, seed) dapat dilihat dengan `node scripts/tree-v4.mjs --list-presets`.

---

## 5. Contoh Generate Pohon Tertentu

Semua contoh menulis aset mentah V4 ke file. Tambahkan `--entry --theme <theme_id>` untuk langsung mendapat entry tema.

**Pohon tinggi runcing (spruce / fir) untuk `prop.flora.tall`:**

```bash
node scripts/tree-v4.mjs --preset "Blue Spruce" --seed 755 --slot prop.flora.tall|0 --out tall_spruce.json
node scripts/tree-v4.mjs --preset "Siberian Fir" --seed 1201 --fit --out tall_fir.json
```

**Pohon rimba rimbun (oak) untuk `prop.flora.canopy`:**

```bash
node scripts/tree-v4.mjs --preset "English Oak" --seed 334 --slot prop.flora.canopy|2 --out canopy_oak.json
node scripts/tree-v4.mjs --preset "African Baobab" --seed 901 --fit --out canopy_baobab.json
```

**Pohon berbunga (blossom) untuk `prop.flora.bloom`:**

```bash
node scripts/tree-v4.mjs --preset "Cherry Bloom" --seed 42 --out bloom_cherry.json
node scripts/tree-v4.mjs --preset "Jacaranda" --seed 122 --leaf "#5f7fe0" --tips "#c7b5ff" --out bloom_jacaranda_biru.json
```

**Pohon rindang menjuntai untuk `prop.flora.spreading`:**

```bash
node scripts/tree-v4.mjs --preset "Weeping Willow" --seed 137 --out spread_willow.json
node scripts/tree-v4.mjs --preset "Ancient Banyan" --seed 842 --grove --fit --out spread_banyan_grove.json
```

**Pohon kering / gundul untuk `prop.flora.dry`:**

```bash
node scripts/tree-v4.mjs --preset "Dead / Dry Snag" --seed 519 --out dry_snag.json
node scripts/tree-v4.mjs --preset "Charred Burned Tree" --seed 993 --bark "#1f1c1a" --out dry_charred.json
```

**Bambu / kaktus untuk `prop.flora.stalks`:**

```bash
node scripts/tree-v4.mjs --preset "Bamboo Grove" --seed 711 --slot prop.flora.stalks|5 --out stalks_bamboo.json
node scripts/tree-v4.mjs --preset "Desert Saguaro" --seed 229 --out stalks_saguaro.json
```

**Variasi tema (warna & bentuk khas) tanpa preset yang cocok:**

```bash
# Pohon kristal tema sci-fi: pakai kerangka pine/umbrella, warna ungu-biru
node scripts/tree-v4.mjs --preset "Flat-top Acacia" --seed 5501 \
  --leaf "#3a4f8c" --tips "#9fd8ff" --bark "#4b3f63" --density 0.75 --out theme_crystal_tree.json

# Salah satu preset dengan parameter bentuk diubah
node scripts/tree-v4.mjs --preset "English Oak" --params '{"height":7.0,"spread":0.75,"leafSize":0.26,"forks":9}' --out oak_besar.json

# Entry tema langsung untuk ditempel ke theme.entries[]
node scripts/tree-v4.mjs --preset "Scots Pine" --seed 98 --theme tema_saya --slot prop.flora.tall|0 \
  --entry --out entry_tall.json
```

**Semua 6 slot sekaligus (contoh loop Bash):**

```bash
mkdir -p /tmp/pohon
node scripts/tree-v4.mjs --preset "Blue Spruce"  --seed 755  --slot prop.flora.tall|0      --entry --theme tema_saya --quiet --out /tmp/pohon/tree0.json
node scripts/tree-v4.mjs --preset "Cherry Bloom" --seed 984  --slot prop.flora.bloom|1     --entry --theme tema_saya --quiet --out /tmp/pohon/tree1.json
node scripts/tree-v4.mjs --preset "English Oak"  --seed 334  --slot prop.flora.canopy|2    --entry --theme tema_saya --quiet --out /tmp/pohon/tree2.json
node scripts/tree-v4.mjs --preset "Dead / Dry Snag" --seed 519 --slot prop.flora.dry|3     --entry --theme tema_saya --quiet --out /tmp/pohon/tree3.json
node scripts/tree-v4.mjs --preset "Weeping Willow" --seed 137 --slot prop.flora.spreading|4 --entry --theme tema_saya --quiet --out /tmp/pohon/tree4.json
node scripts/tree-v4.mjs --preset "Bamboo Grove" --seed 711  --slot prop.flora.stalks|5    --entry --theme tema_saya --quiet --out /tmp/pohon/tree5.json
```

Lalu di `scripts/gen-<tema>-v4.ts` gabungkan entry dari `/tmp/pohon/tree*.json` ke `entries[]` (isi `entries` harus total 45, 6 di antaranya pohon dengan `registryId` unik di atas).

---

## 6. Validasi & Checklist

```bash
# Validasi kontrak pohon otomatis (dijalankan oleh tool; exit 1 bila error)
node scripts/tree-v4.mjs --preset "English Oak" --out /tmp/tree.json

# Audit V4 penuh untuk satu aset (opsional, 0 error)
npx tsx scripts/audit-v4.ts /tmp/tree.json

# Setelah tema dirakit: wajib 0 error
npx tsx scripts/audit-v4.ts data/voxel-themes/<id>.json --svg /tmp/<id>_audit.svg
```

Checklist pohon:
- [ ] Dibuat dengan `scripts/tree-v4.mjs` dan validasi tool = `Kontrak pohon V4: OK`.
- [ ] `registryId` + `gameSlot` cocok (6 slot, `tree:0..5`), masing-masing muncul sekali di tema.
- [ ] `format: "forge-mesh-v4"`, `category: "prop"`, `rigKind: "vegetation"`.
- [ ] Part `trunk` (`tube`, `r >= 0.035`) dan `canopy` (`ellipsoid`, `opacity: 0.4`).
- [ ] `partParents` lengkap & tanpa siklus (`trunk: null`, `canopy: "trunk"`).
- [ ] `minY` dalam `±0.05 m`.
- [ ] `animations` berisi `idle`; `customAnimations: []`.
- [ ] Warna/preset sesuai prompt tema; jika tema butuh pohon khas, override `--leaf`/`--tips`/`--bark` dan parameter bentuk.
- [ ] `audit-v4.ts` 0 error; review visual contact sheet oleh user.

---

## 7. Aturan Clean-Room untuk Pohon

- **Wajib** memakai tool resmi ini; dilarang menulis generator pohon tandingan, menyalin script agen lain, atau membaca tema lain (lihat §0 `VOXEL_ASSET_CONTRACT_V4.md`).
- Boleh override parameter dan warna untuk menyesuaikan prompt tema.
- Tool ini adalah pengecualian helper bersama yang diizinkan (resmi dari engine): `scripts/tree-v4.mjs`.
