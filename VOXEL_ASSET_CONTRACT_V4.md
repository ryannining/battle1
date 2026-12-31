# Battle2 Asset Contract — Format V4 Mesh (45 Aset)

Kontrak resmi untuk membuat tema aset **Battle2** dengan **format V4 mesh** (`forge-mesh-v4` / tema `battle2-theme-v4`, 45 aset generik registry). Kontrak terpisah untuk **data format Voxel** ada di [`VOXEL_ASSET_CONTRACT_VOXEL.md`](./VOXEL_ASSET_CONTRACT_VOXEL.md).

Kontrak khusus **6 aset pohon flora** (`prop.flora.*`) beserta tool resminya (`scripts/tree-v4.mjs`) ada di [`TREE_ASSET_CONTRACT_V4.md`](./TREE_ASSET_CONTRACT_V4.md). Semua agen **WAJIB** memakai tool itu untuk membuat `prop.flora.*` (lihat §3.5).

- Pilih **satu** format sesuai permintaan user; jangan mencampur data voxel dan V4 dalam satu tema. Jika user tidak menyebut format, pilih **V4**.
- Kontrak ini hanya mengikat **format data, satuan meter, ukuran, orientasi, bone/rig, clip animasi, grounding, dan validasi**. Bentuk, siluet, proporsi bagian, detail, palet warna, tingkat kemiringan, dan gaya era **sepenuhnya ditentukan oleh agen berdasarkan prompt user/tema**.

---

## 0. Aturan Clean-Room (WAJIB)

> [!CAUTION]
> Tema harus punya gaya modeling orisinal sesuai prompt user, bukan turunan karya agen/tema lain.

**DILARANG membuka, membaca, meng-grep/glob, meng-inspect, menyalin, atau menjadikan referensi:**
- File tema lain di `data/voxel-themes/` (`*.json`, `*.atlas.*`, `*.wav`, preview/contact-sheet tema lain). Pengecualian tunggal: `_meta.json` untuk update `activeThemeId`.
- Script/helper hasil kerja agen lain: semua `scripts/gen-*.ts` lain, semua folder tema di `scripts/` selain `scripts/v4/`, atau file scratch/tmp agen lain.
- Riwayat git untuk mengintip tema/script lain (`git log`, `git show`, `git diff`, `git checkout`).
- Fungsi sampel/preset bawaan engine lain di luar helper bersama yang diizinkan.
- `src/` tidak perlu dibaca; kontrak ini sudah cukup.

**Diizinkan:**
- Menulis generator baru dari nol berdasarkan kontrak ini + prompt user.
- Mengimpor **hanya**:
  - `VOXEL_ASSET_REGISTRY`, `themeKindToGeneratorKind` dari `src/data/voxelAssetRegistry.ts`
  - Helper bersama V4: `scripts/v4/kit.ts` (`V4Kit`, `shade`, `mixHex`, `rng`, `material`, `steamPuffs`, `limbY`, dll.) dan `scripts/v4/contract.ts` (`CONTRACT_TARGET_M`, `measureV4Bounds`, `fitAndGround`, `v4IsFloating`).
  - Tool resmi pohon: `scripts/tree-v4.mjs` (CLI atau import `generateV4Tree`, `TREE_PRESETS`, `makeEntry`, `fitAssetToTarget`) sesuai [`TREE_ASSET_CONTRACT_V4.md`](./TREE_ASSET_CONTRACT_V4.md).
- Membuat helper khas tema di `scripts/<tema>-v4/` (boleh extend `V4Kit`), dan script generator di `scripts/gen-<tema>-v4.ts`.
- Membaca `data/voxel-themes/_meta.json` dan file output tema Anda sendiri (atau file tema target jika user **secara eksplisit** meminta revisi).
- Menjalankan tool engine (audit/render/parity/bake) tanpa membaca source code-nya.

---

## 1. Sistem Koordinat, Skala & Orientasi (V4)

- **Satuan V4**: `1.0 unit = 1 meter` (`1.0 m = 10 voxel`). Koordinat right-handed, **Y-up**:
  - `+X` = kiri karakter / arah memanjang `wall.perimeter_h`, `structure.main_gate`, `structure.bridge`, `wall.barricade`
  - `-X` = kanan karakter
  - `+Y` = atas (`y = 0` permukaan tanah)
  - `+Z` = depan (wajah karakter, pintu bangunan, laras/ujung lontar senjata, arah hadap unit)
- **`voxelScale`** opsional di root aset (default `1`).
- **Arah serangan vs massa (WAJIB)**:
  1. `+Z` = arah tembak/keluarnya proyektil; semua elemen menyerang menembak ke `+Z`.
  2. **Trebuchet / ketapel lengan ayun** (menembak ke `+Z`): **pemberat (counterweight) WAJIB di depan (`+Z`)** pada lengan pendek, sedangkan lengan lontar panjang + sling menjulur ke belakang (`-Z`) saat siap (`rest`/`cocked`) dan mengayun ke atas-depan (`+Z`) saat melempar (`attack`). **Jangan** taruh pemberat di `-Z`!
  3. **Mortar / meriam / ballista** (menembak ke `+Z`): moncong/laras/busur ke depan (`+Z`); pangkal/breech/bak amunisi/penyeimbang di belakang (`-Z`).
  4. Uji siluet samping (`yaw 90°`): arah tembak harus langsung terbaca (trebuchet: pemberat di sisi `+Z`, lengan panjang mengarah ke `-Z` saat siap).
  5. `siege.heavy_artillery`: trebuchet (pemberat di `+Z`, lengan ke `-Z` → ayun ke `+Z`) atau mortar/howitzer elevasi tinggi ke `+Z`. `siege.direct_artillery`: laras/panah lurus `+Z`.
- **Orientasi modul peta/tembok**:
  - `wall.perimeter_h`, `wall.barricade`, `structure.main_gate`, `structure.bridge`: memanjang di **sumbu X**, muka menghadap `+Z`.
  - `wall.perimeter_v`: memanjang di **sumbu Z**, muka menghadap `+X`.
  - `wall.corner_bastion`: **L-junction** menyambung ke **+X** dan **+Z**.
- **Skala meter ringkas** (tabel lengkap di §2.6):
  - Karakter `char.*` normal: tinggi `2.0 m` (`20 vox`); kavaleri/mount `<= 2.4 m`; special/hero `<= 2.8 m`.
  - `support.field_medic`: humanoid `~2.0 m` (`maxH` `2.4 m`).

---

## 2. Format Data V4 Mesh (`forge-mesh-v4`)

### 2.1 Struktur Aset & Primitif

```json
{
  "format": "forge-mesh-v4",
  "id": "<asset_id_unik>",
  "registryId": "char.melee",
  "name": "<Nama Aset>",
  "category": "character | siege | building | prop | weapon | fx",
  "rigKind": "biped | mech | quadruped | bird_flying | bird_ground | reptile | serpent | insect_hexapod | vehicle_wheeled | vehicle_hover | vegetation | prop_static",
  "combatKind": "sword | spear | bow | pistol | rifle | unarmed",
  "partParents": {},
  "bones": {},
  "animations": [],
  "customAnimations": [],
  "voxelScale": 1,
  "parts": [
    { "part": "torso", "kind": "lathe", "pos": [0, 0, 0], "rings": [{ "y": 1.0, "rx": 0.2, "rz": 0.14 }], "color": "#3d527d", "topColor": "#5770a3", "botColor": "#263452" }
  ]
}
```

- `category`: `character` untuk `char.*` & `support.field_medic`; `siege` untuk `siege.*`; `building` untuk `wall.*` & `structure.*`; `prop` untuk flora/fauna/scatter; `weapon`; `fx` untuk `fx.*`.
- **Cara membangun geometri**: Gunakan helper `V4Kit` (`scripts/v4/kit.ts`, panduan di `scripts/v4/README.md`) — `polyExtrude`, `polySweep`, `polyLathe`, `loftHull`, `slopedRoofX`, `pagodaRoofX`, `vaultRoofX` — lalu `k.finish(...)` untuk menghasilkan JSON `forge-mesh-v4` di atas (jangan menulis JSON primitif kotak-kotak mentah secara manual).
- **Primitif yang didukung**: `box`, `beveledBox`, `taperedBox`, `ellipsoid`, `cylinder`, `cone`, `tube` (radius ujung wajib `>= 0.035 m`), `torus`, `lathe`, `extrude`, `blade`, `ribbon`, `frond`, `svgExtrude`, `svgSweep`, `svgRevolve`, `mirror`, `copy`, `array`.
- **Opacity dither**: `opacity` (0..1; alias `density`/`dither`) untuk dither voxel deterministik.
- **Kanopi pohon (`prop.flora.canopy` DAN semua part kanopi/daun pohon)**: WAJIB set `"opacity": 0.4` pada part kanopi/daun. Tanpa ini daun jadi padat dan pohon terlihat seperti lolipop (bola hijau mulus).

### 2.2 Hierarki Bone Standar & `partParents`

Gunakan nama `part` standar dan deklarasikan rantai `partParents` (`Record<part, parent | null>`, tanpa siklus) **secara lengkap** bila memakai nama kustom/non-kanonik:

- **Humanoid / Mech**:
  - `pelvis` → `torso` → `head`, `backpack`, `wingL`, `wingR`
  - `torso` → `armL` → `forearmL` → `shieldL`
  - `torso` → `armR` → `forearmR` → `weaponR`
  - `pelvis` → `legL` → `shinL`
  - `pelvis` → `legR` → `shinR`
- **Kavaleri / Penunggang (`char.fast_assault`, `char.mobile_skirmisher`)**:
  - `horseBody` (root `null`) → `horseNeck` → `horseHead`
  - `horseBody` → `horseTail`, `mountLegFL`, `mountLegFR`, `mountLegBL`, `mountLegBR`
  - `horseBody` → `pelvis` (penunggang, lalu lanjut rantai humanoid di atas)
- **Rig non-humanoid**:
  - `quadruped`/`reptile`/`insect_hexapod`: `body`, `legFL/FR/BL/BR`, `tail`
  - `bird_flying`/`bird_ground`: `body`, `wingL`, `wingR`, `tail`
- **Aturan senjata**: `weaponR`/`shieldL` wajib berupa part terpisah dan menjadi anak rantai tangan (`forearmR`/`rightHand` atau `forearmL`/`leftHand`). Senjata yang tidak terhubung ke tangan = **TIDAK SAH**.

### 2.3 Standar Penamaan Klip & Peran `rigKind`

> **Standar Nama Klip (Wajib Seragam):**
> - **Unit (`char.*`, `support.field_medic`), `siege.*`, dan `fauna.*`**: gunakan **`rest`**, **`move`**, **`attack`**, **`death`** (fauna minimal `rest` + `move`). *Alias lama `idle`/`walk` hanya dibaca untuk kompatibilitas mundur—aset baru dilarang memakainya.*
> - **Flora, prop statis, & FX (`prop.*`, `structure.*`, `wall.*`, `fx.*`)**: gunakan **`idle`** (opsional jika statis penuh).

| `rigKind` | Peran Default (Fallback Engine) |
| --- | --- |
| `biped`, `mech` | Preset humanoid (`rest`, `move`, `attack` sesuai `combatKind`, `death`) |
| `quadruped`, `reptile`, `insect_hexapod` | Preset quadruped (`rest`, `move`) |
| `bird_flying`, `bird_ground` | Preset bird (`rest`, `fly`) |
| `vehicle_wheeled`, `vehicle_hover`, `vegetation`, `prop_static`, `serpent` | Hanya sway `idle` untuk 1 part pertama yang cocok `/canopy|leaf|leaves|foliage|banner|flag|smoke|flame|cape/i` |

### 2.4 Animasi Eksplisit & Pivot (`customAnimations` & `bones`) — WAJIB

> [!CAUTION]
> **DILARANG mengosongkan `customAnimations` atau hanya mengandalkan preset `rigKind` untuk aset bergerak.**
> Setiap aset **`character`, `fauna`, `vehicle`, dan `siege`** **WAJIB** menyertakan klip animasi eksplisit di `customAnimations` (dengan semua nama part di track yang benar-benar ada di `parts[]`). Validator menolak keras aset bergerak tanpa `customAnimations`.

#### Aturan Keyframe & Looping (`customAnimations`)
1. Gunakan **4 keyframe** (`"frames": 4`, `t = 0.0, 0.33, 0.67, 1.0`) untuk klip `rest`, `move`, dan `attack` (`death` boleh 3 keyframe: `t = 0.0, 0.5, 1.0`).
2. **`loop: true`** wajib untuk `rest` dan `move`.
   - Pada `move`, pose frame 1 (`t = 0.0`) harus **berlawanan** dengan frame 3 (`t = 0.67`) — misalnya kaki kiri maju ↔ kaki kanan maju (atau `FL+BR` ↔ `FR+BL` untuk kavaleri/quadruped).
3. **`loop: false`** wajib untuk `attack` dan `death`.
   - Pada `attack`, frame 1 (`t = 0.0`) **tidak boleh sama** dengan frame 4 (`t = 1.0`); frame 4 adalah pose akhir ayunan/tebasan.
4. Satuan rotasi part dalam **radian**, `rootPos` dalam **meter**.
5. **Konvensi tanda `rotX` (right-handed, menghadap `+Z`)**:
   - `armL`/`armR`/`legL`/`legR`: `rotX < 0` mengayun ke **depan/atas** (`+Z`/`+Y`), `rotX > 0` mengayun ke **belakang/bawah** (`-Z`).
   - `forearmL`/`forearmR`: `rotX < 0` menekuk siku ke depan/atas.
   - `shinL`/`shinR`: `rotX > 0` menekuk lutut ke belakang.
   - `pelvis` saat `death`: `rotX < 0` (`0 → -0.75 → -1.52`) merebahkan unit ke **belakang** (`-Z`).

Contoh valid `customAnimations` (4 keyframe, libatkan `torso`, `forearmR`, `armL`, dan `legL/R` agar tidak kaku):
```json
"customAnimations": [
  {
    "id": "attack",
    "duration": 0.72,
    "loop": false,
    "frames": 4,
    "keyframes": [
      { "t": 0.0,  "rootPos": [0, 0, -0.04], "parts": { "torso": [-0.08, -0.25, 0], "armR": [-1.4, 0.15, -0.15], "forearmR": [-0.5, 0, 0], "weaponR": [-0.25, 0, 0], "armL": [-0.3, 0.1, 0.2], "legL": [-0.15, 0, 0], "legR": [0.15, 0, 0] } },
      { "t": 0.33, "rootPos": [0, 0.03, 0.02], "parts": { "torso": [0.05, 0.1, 0], "armR": [-0.35, 0, 0], "forearmR": [-0.2, 0, 0], "weaponR": [0.1, 0, 0], "armL": [0.1, 0, 0.15], "legL": [-0.25, 0, 0], "legR": [0.22, 0, 0] } },
      { "t": 0.67, "rootPos": [0, 0, 0.10], "parts": { "torso": [0.28, 0.35, 0], "armR": [0.65, -0.15, 0.1], "forearmR": [-0.05, 0, 0], "weaponR": [0.45, 0, 0], "armL": [0.35, -0.1, 0.2], "legL": [-0.35, 0, 0], "legR": [0.3, 0, 0] } },
      { "t": 1.0,  "rootPos": [0, -0.02, 0.08], "parts": { "torso": [0.38, 0.42, 0], "armR": [0.95, -0.15, 0.1], "forearmR": [0.05, 0, 0], "weaponR": [0.60, 0, 0], "armL": [0.45, -0.15, 0.18], "legL": [-0.38, 0, 0], "legR": [0.32, 0, 0] } }
    ]
  }
]
```

*(Opsional)* `animations` berbasis gelombang sinus hanya diizinkan untuk gerak ambient/idle flora/fx sederhana:
```json
[{ "name": "idle", "tracks": [{ "part": "canopy", "axis": "rotZ", "amp": 0.04, "freq": 0.8 }] }]
```

#### `bones` — Pivot Eksplisit (Opsional, Meng-override Auto-Rigger)
Bila ingin menentukan titik putar sendi secara presisi (disarankan untuk kavaleri & rig kustom), deklarasikan `bones` dalam satuan meter pada *rest pose*:
- Bahu (`armL/R`) & pinggul (`legL/R`, `mountLeg*`) = **ujung atas**.
- Siku (`forearm*`) & lutut (`shin*`) = **titik tekuk**.
- `weaponR`/`shieldL` = **titik genggaman tangan**.
- `parent` wajib membentuk pohon tanpa siklus dan cocok dengan `partParents`.

### 2.5 Aturan Teknis & Anti-Bug V4

1. **Orientasi senjata (`weaponR`/`shieldL`)**:
   - **Senjata tembak/laras (`pistol`/`rifle`)**: wajib mengarah dominan ke depan **`+Z`** (`dz >= dy` bila panjang `>= 0.4 m`).
   - **Pedang/kapak/palu**: bilah tipis di `X` (lebar/tinggi di `Y-Z`, agar tebasan `rotX` mengenai mata bilah, bukan sisi datar) dan mengarah ke depan (`+Z` / diagonal `+Y+Z`, tidak ke `-Z`).
   - **Tongkat medic (`support.field_medic`), tombak/halberd (`spear`), & panji**: boleh dipegang tegak atau condong ke depan (`+Y/+Z`, `dz >= 0`) — **jangan** dipaksa horizontal seperti tongsis.
   - **Busur (`combatKind: "bow"`)**: dipasang tegak vertikal di `shieldL`.
2. **Unit penunggang/kavaleri**:
   - 4 kaki tunggangan wajib dipisah sebagai `mountLegFL`, `mountLegFR`, `mountLegBL`, `mountLegBR` (anak `horseBody`), bukan digabung ke `pelvis`.
3. **Grounding (`minY ≈ 0`) & Proporsi**:
   - Semua `prop.flora.*`, `prop.scatter.*`, `prop.grass.*`, `structure.*`, `wall.*`, dan unit/fauna darat wajib punya `minY` dalam ±0.05 m.
   - Wajib gunakan `measureV4Bounds()` dan `fitAndGround()` dari `scripts/v4/contract.ts`.
   - **Khusus flora (`prop.flora.*`), fauna (`fauna.*`), dan `siege.*` ber-rig**: panggil `fitAndGround(asset)` **tanpa** argumen `target` agar tidak ter-stretch non-uniform (bentuk pohon/hewan tetap proporsional dan pivot `bones` tidak bergeser). `CONTRACT_TARGET_M` untuk flora/siege hanyalah **acuan skala** (~±45%), bukan kotak stretch paksa.
   - Fauna terbang (`fauna.aerial_scout`, `fauna.bird_small`) memakai `rigKind: "bird_flying"` dan dikecualikan dari grounding via `v4IsFloating()`.
4. **Kebijakan grounding flora engine (`v4GroundPolicy`)**:
   - Engine menanam flora turun `0.2 m` dan membuang `bakeSettings.floraCropVox` lapisan bawah (default 2). Flora dengan `minY = 0` di JSON yang tampak sedikit tertanam saat voxelisasi adalah **normal**.
5. **Primitif `tube`**: radius ujung `r >= 0.035 m` (mencegah segitiga degenerat/normal `NaN`).
6. **Opacity kanopi pohon (anti-lolipop)**: semua part kanopi/daun pada pohon (minimal `prop.flora.canopy`) WAJIB set `"opacity": 0.4` (0.4, bukan 1.0). Opacity < 1 menyalakan dither sel deterministik di renderer V4 (`canopyNoise`) sehingga daun berlubang dan bercak, bukan bola hijau mulus berbentuk lolipop.

### 2.6 Tabel Target Meter (`CONTRACT_TARGET_M`)

```json
{
  "siege.heavy_artillery": [4.0, 5.2, 5.6],
  "siege.direct_artillery": [4.0, 2.4, 5.0],
  "wall.perimeter_h": [16.4, 7.4, 3.2],
  "wall.perimeter_v": [3.2, 7.4, 16.4],
  "wall.corner_bastion": [10.4, 7.8, 10.4],
  "wall.barricade": [12.8, 5.4, 2.2],
  "structure.main_gate": [27.6, 16.8, 7.0],
  "structure.defense_tower": [10.0, 16.0, 10.0],
  "structure.bridge": [20.0, 3.4, 9.6],
  "structure.resource_field": [17.2, 1.2, 17.2],
  "structure.command_hq": [18.4, 17.8, 14.4],
  "structure.quarters": [9.2, 7.6, 8.4],
  "structure.barracks": [12.6, 9.6, 8.8],
  "structure.supply_depot": [9.6, 10.2, 9.6],
  "structure.workshop": [10.8, 11.2, 9.0],
  "structure.trade_post": [10.4, 7.4, 8.2],
  "structure.forward_post": [11.2, 9.4, 9.4],
  "prop.flora.tall": [5.6, 6.8, 5.6],
  "prop.flora.bloom": [5.6, 6.8, 5.6],
  "prop.flora.canopy": [5.6, 6.8, 5.6],
  "prop.flora.dry": [5.6, 6.0, 5.6],
  "prop.flora.spreading": [5.6, 6.8, 5.6],
  "prop.flora.stalks": [4.8, 6.4, 4.8]
}
```

---

## 3. Daftar 45 Aset Wajib (V4)

### 3.1 Pasukan & Unit Bergerak (`category: character`)

| `registryId` | `gameSlot` | Tinggi target | Klip wajib (`customAnimations`) | Peran generik |
| --- | --- | :---: | --- | --- |
| `char.melee` | `unit:spearman` | `2.0 m` | `rest, move, attack, death` | Penyerang jarak dekat |
| `char.guard` | `unit:shieldman` | `2.0 m` | `rest, move, attack, death` | Garda depan defensif/perisai |
| `char.heavy_melee` | `unit:halberdier` | `2.0 m` | `rest, move, attack, death` | Penyerbu berat anti-zirah |
| `char.ranged` | `unit:archer` | `2.0 m` | `rest, move, attack, death` | Penyerang jarak jauh standar |
| `char.precision_ranged` | `unit:crossbowman` | `2.0 m` | `rest, move, attack, death` | Penembak jitu penembus zirah |
| `char.explosive_ranged` | `unit:fire_archer` | `2.0 m` | `rest, move, attack, death` | Spesialis ledak/api |
| `char.special_ranged` | `unit:special_unit` | `<= 2.8 m` (normal `2.0 m`) | `rest, move, attack, death` | Unit spesial/bos/jendral/champion |
| `char.fast_assault` | `unit:heavy_cavalry` | `<= 2.4 m` | `rest, move, attack, death` | Kavaleri/serbu cepat (`mountLegFL/FR/BL/BR`) |
| `char.mobile_skirmisher` | `unit:horse_archer` | `<= 2.4 m` | `rest, move, attack, death` | Skirmisher cepat (`mountLegFL/FR/BL/BR`) |

### 3.2 Artileri & Unit Medis

| `registryId` | `gameSlot` | `category` / `rigKind` | Ukuran target | Klip wajib (`customAnimations`) | Syarat fungsional |
| --- | --- | --- | --- | --- | --- |
| `siege.heavy_artillery` | `siege:heavy_artillery` | `siege` / `vehicle_wheeled` atau `vehicle_hover` | `4.0 × 5.2 × 5.6 m` | `rest, move, attack` | **Trebuchet**: pemberat di `+Z` (depan), lengan lontar ke `-Z` saat siap lalu mengayun ke `+Z` saat `attack`. **Mortar/howitzer**: moncong elevasi tinggi ke `+Z`, pangkal/amunisi di `-Z`, recoil saat `attack`. |
| `siege.direct_artillery` | `siege:direct_artillery` | `siege` / `vehicle_wheeled` atau `vehicle_hover` | `4.0 × 2.4 × 5.0 m` | `rest, move, attack` | Laras lurus `+Z`; massa di `-Z`; recoil saat `attack`. |
| `support.field_medic` | `siege:field_medic` | `character` / `biped` | `~2.0 m` (`<= 2.4 m`) | `rest, move, attack, death` | **Wajib humanoid**; `attack` = heal. |

### 3.3 Tembok & Gerbang Benteng (`category: building`, `rigKind: prop_static`)

| `registryId` | `gameSlot` | Ukuran target (m) | Orientasi & syarat fungsional |
| --- | --- | --- | --- |
| `wall.perimeter_h` | `structure:wall_h` | `16.4 × 7.4 × 3.2` | Memanjang **X**, muka `+Z`. |
| `wall.perimeter_v` | `structure:wall_v` | `3.2 × 7.4 × 16.4` | Memanjang **Z**, muka `+X`. |
| `wall.corner_bastion` | `structure:wall_corner` | `10.4 × 7.8 × 10.4` | **L-junction (+X & +Z)**. |
| `wall.barricade` | `structure:palisade` | `12.8 × 5.4 × 2.2` | Memanjang **X**. |

### 3.4 Bangunan & Infrastruktur (`category: building`, `rigKind: prop_static`)

| `registryId` | `gameSlot` | Ukuran target (m) | Peran fungsional |
| --- | --- | --- | --- |
| `structure.defense_tower` | `structure:watchtower` | `10.0 × 16.0 × 10.0` | Menara pengawas/pertahanan. |
| `structure.bridge` | `structure:bridge` | `20.0 × 3.4 × 9.6` | Jembatan memanjang **20 m di X**. |
| `structure.resource_field` | `structure:rice_paddy` | `17.2 × 1.2 × 17.2` | Area produksi *Goods* profil rendah. |
| `structure.command_hq` | `structure:palace` | `18.4 × 17.8 × 14.4` | Markas komando. |
| `structure.quarters` | `structure:house` | `9.2 × 7.6 × 8.4` | Hunian sipil. |
| `structure.barracks` | `structure:barracks` | `12.6 × 9.6 × 8.8` | Barak pasukan. |
| `structure.supply_depot` | `structure:granary` | `9.6 × 10.2 × 9.6` | Gudang logistik. |
| `structure.workshop` | `structure:forge` | `10.8 × 11.2 × 9.0` | Bengkel senjata. |
| `structure.trade_post` | `structure:market` | `10.4 × 7.4 × 8.2` | Pos perdagangan. |
| `structure.forward_post` | `structure:camp` | `11.2 × 9.4 × 9.4` | Pos terdepan. |
| `structure.main_gate` | `structure:gatehouse` | `27.6 × 16.8 × 7.0` | Bukaan bersih `>= 10 m` hingga `±y=5 m`; pintu terbuka/direses; lantai jalur kosong. |

### 3.5 Flora, Alam, Fauna & FX

| `registryId` | `gameSlot` | `category` / `rigKind` | Ukuran target (m) | Klip wajib | Catatan |
| --- | --- | --- | --- | --- | --- |
| `prop.flora.tall` | `tree:0` | `prop` / `vegetation` | `5.6 × 6.8 × 5.6` | `idle` | `minY ≈ 0`. |
| `prop.flora.bloom` | `tree:1` | `prop` / `vegetation` | `5.6 × 6.8 × 5.6` | `idle` | `minY ≈ 0`. |
| `prop.flora.canopy` | `tree:2` | `prop` / `vegetation` | `5.6 × 6.8 × 5.6` | `idle` | `minY ≈ 0`. Semua part kanopi/daun WAJIB `"opacity": 0.4` (anti-lolipop). |
| `prop.flora.dry` | `tree:3` | `prop` / `vegetation` | `5.6 × 6.0 × 5.6` | `idle` | `minY ≈ 0`. |
| `prop.flora.spreading` | `tree:4` | `prop` / `vegetation` | `5.6 × 6.8 × 5.6` | `idle` | `minY ≈ 0`. |
| `prop.flora.stalks` | `tree:5` | `prop` / `vegetation` | `4.8 × 6.4 × 4.8` | `idle` | `minY ≈ 0`. |
| `prop.grass.tuft` | `scatter:grass_tuft` | `prop` / `vegetation` | `~0.8 × 0.7 × 0.8` | `idle` | `minY ≈ 0`. |
| `prop.grass.tall` | `scatter:grass_tall` | `prop` / `vegetation` | `~0.8 × 1.0 × 0.8` | `idle` | `minY ≈ 0`. |
| `prop.rock.small` | `scatter:rock_small` | `prop` / `prop_static` | `~0.8 × 0.6 × 0.8` | `idle` statis | `minY ≈ 0`. |
| `prop.rock.cluster` | `scatter:rock_cluster` | `prop` / `prop_static` | `~1.2 × 1.0 × 1.2` | `idle` statis | `minY ≈ 0`. |
| `prop.rock.boulder` | `scatter:rock_boulder` | `prop` / `prop_static` | `~1.8 × 1.6 × 1.8` | `idle` statis | `minY ≈ 0`. |
| `fauna.ambient_ground` | `scatter:fauna_crawler` | `prop` / `quadruped`/`reptile`/`insect_hexapod` | `~1.0 × 1.0 × 1.4` | `rest, move` | Rig bergerak wajib. |
| `fauna.aerial_scout` | `scatter:fauna_drone` | `prop` / `bird_flying` | `~1.0 × 1.6 × 1.4` | `rest, move` | `v4IsFloating` true. |
| `fauna.critter_small` | `scatter:fauna_lizard` | `prop` / `reptile`/`quadruped` | `~1.0 × 0.6 × 1.4` | `rest, move` | Rig bergerak wajib. |
| `fauna.herbivore_med` | `scatter:fauna_deer` | `prop` / `quadruped` | `~1.0 × 1.6 × 1.4` | `rest, move` | Rig bergerak wajib. |
| `fauna.bird_small` | `scatter:fauna_junglefowl` | `prop` / `bird_ground`/`bird_flying` | `~1.0 × 1.0 × 1.4` | `rest, move` | `v4IsFloating` true. |
| `prop.rock.slab` | `scatter:rock_slab` | `prop` / `prop_static` | `~1.0 × 0.5 × 1.0` | `idle` statis | `minY ≈ 0` (batu pipih/datar). |
| `prop.rock.spire` | `scatter:rock_spire` | `prop` / `prop_static` | `~0.9 × 1.5 × 0.9` | `idle` statis | `minY ≈ 0` (batu tegak/monolit). |

---

## 4. Lokasi File, Penamaan & Struktur Tema V4

- **Root project**: `/home/ryan/git/game/battle2`
- **Aturan `theme_id`**: regex `^[a-z0-9][a-z0-9_-]{0,47}$` (bukan `_meta`).
- **File wajib**:
  - `data/voxel-themes/<theme_id>.json` (`format: "battle2-theme-v4"`, `assetsV4[45]`, `entries[45]`, `bakeSettings`, `projectiles`, `textConfig`, `factions`, `unitStats`, `music`, `sfx`).
  - `data/voxel-themes/_meta.json` (update `activeThemeId`).
  - `scripts/gen-<tema>-v4.ts` + helper tema di `scripts/<tema>-v4/`.
- **Jangan** membuat `.atlas.png` / `.atlas.json` manual.

---

## 5. Kontrak Audio (`music` & `sfx`)

- **`music`**: 4 slot wajib (`menu`, `battle`, `victory`, `defeat`), maksimal 8 channel/lagu.
  - 13 instrumen valid: `brass`, `strings`, `lead`, `arp`, `pad`, `bass`, `plucked`, `flute`, `synth_lead`, `kick`, `snare`, `hat`, `taiko`.
  - **Skema JSON wajib (`SnesMidiSong`):**
    - `bpm` (number, `40..240`), `totalSteps` (integer dalam 16th note, `16..1024`, mis. `64` = 4 bar atau `128` = 8 bar; **bukan** `bars`), `loop` (`true` untuk `menu`/`battle`, `false` untuk `victory`/`defeat`), `echoWet` (`0..0.8`).
    - `channels`: array objek `{ instrument, pan (-1..1), gain (0.02..0.6), notes }`.
    - `notes`: **array tuple 4 angka `[step16th, midiNote, dur16th, velocity0_127]`** (mis. `[0, 62, 4, 96]`). **Jangan** memakai object `{ t, dur, midi, vel }` atau string `'C4 E4'`, karena akan ditolak parser dan fallback ke lagu default!
- **`sfx`**: 8 slot wajib (`ranged`, `melee`, `heavyArtillery`, `directArtillery`, `horn`, `drum`, `collapse`, `click`). Setiap slot boleh memakai **sample MP3 dari `public/audio/`** dan/atau **synth `layers` Web Audio** (maksimal 6 layer):
  - **Pakai sample `public/audio/` (disarankan untuk suara realistis):** set `"sample": "<nama>.mp3"` (file tersedia di `public/audio/`, mis. `explosion.mp3`, `arrow_shot.mp3`, `sword_clash.mp3`, `war_horn.mp3`, `war_drum.mp3`, `collapse.mp3`, `ui_click.mp3`, `arrow_hit.mp3`, `sword_swing.mp3`, `horn_charge.mp3`, `build_hammer.mp3`, `select_unit.mp3`).
  - **Pakai synth `layers` (atau sebagai fallback saat sample masih loading):** setiap layer **wajib** memakai field:
    - `kind`: `'tone' | 'noise'` (**bukan** `type`!)
    - `fStart`: frekuensi awal dalam Hz (`20..16000`, **bukan** `freq`/`f0`/`cutoff`!)
    - `fEnd`: frekuensi akhir dalam Hz (opsional, default = `fStart`)
    - `dur`: durasi detik (`0.02..1.2`), `delay` (`0..0.6`), `gain` (`0.005..0.45`)
    - Untuk `kind: 'tone'`: `wave` (`'sine' | 'square' | 'sawtooth' | 'triangle'`), opsional `filter` & `q`.
    - Untuk `kind: 'noise'`: `filter` (`'lowpass' | 'highpass' | 'bandpass'`), `q` (`0.4..12`).

---

## 6. Kontrak Stat Combat Tema (Paritas Semua Tema)

### 6.1 `unitStats` (deep-equal 13 unit)
```json
{
  "spearman": { "hp": 104, "attack": 18, "defense": 3, "speed": 25, "range": 8 },
  "shieldman": { "hp": 260, "attack": 13, "defense": 17, "speed": 20, "range": 8, "siegeDamage": 6 },
  "halberdier": { "hp": 134, "attack": 31, "defense": 5, "speed": 23, "range": 9 },
  "archer": { "hp": 68, "attack": 16, "speed": 24, "range": 180 },
  "crossbowman": { "hp": 72, "attack": 26, "speed": 21, "range": 150 },
  "fire_archer": { "hp": 64, "attack": 22, "speed": 23, "range": 130, "siegeDamage": 46 },
  "special_unit": { "hp": 100, "attack": 34, "defense": 8, "speed": 22, "range": 100, "siegeDamage": 6, "soldiersPerSquad": 80, "ammo": 10, "massKg": 78 },
  "heavy_cavalry": { "hp": 310, "attack": 36, "defense": 7, "speed": 38, "range": 10, "siegeDamage": 21 },
  "horse_archer": { "hp": 96, "attack": 17, "speed": 34, "range": 130 },
  "heavy_artillery": { "hp": 165, "attack": 200, "range": 200, "siegeDamage": 52, "speed": 16, "turnRadius": 10, "defense": 20, "attackRate": 0.1, "scatter": 24 },
  "direct_artillery": { "hp": 140, "attack": 48, "range": 125, "siegeDamage": 78, "speed": 16 },
  "field_medic": { "hp": 75, "speed": 4, "range": 8, "ammo": 25, "defense": 17, "attack": 17, "retreatChancePct": 25 },
  "laser_rifle": { "hp": 70, "attack": 30, "speed": 22, "range": 170 }
}
```

### 6.2 `projectiles` (key combat wajib sama)
`speed` dihitung langsung dalam **meter/detik (m/s)** oleh engine balistik (`g = 9.81 m/s²`):
- Referensi kecepatan realistis: panah busur `~45–60 m/s`, panah berkuda `~65–80 m/s`, crossbow/balista `~90–120 m/s`, batu ketapel/trebuchet `~35–45 m/s`, meriam/artileri langsung `~70–140 m/s`, senapan api/laser `~400–920 m/s` (panah tidak boleh supersonik > 343 m/s).

```json
{
  "archer":           { "speed": 50,  "weight": 0.1,   "areaRadius": 0,  "blendMode": "normal" },
  "crossbowman":      { "speed": 105, "weight": 0.025, "areaRadius": 0,  "blendMode": "normal" },
  "fire_archer":      { "speed": 50,  "weight": 0.3,   "areaRadius": 4,  "blendMode": "additive" },
  "special_unit":     { "speed": 920, "weight": 0.35,  "areaRadius": 0,  "blendMode": "normal" },
  "horse_archer":     { "speed": 75,  "weight": 0.015, "areaRadius": 0,  "blendMode": "normal" },
  "direct_artillery": { "speed": 70,  "weight": 6.5,   "areaRadius": 6,  "blendMode": "normal" },
  "heavy_artillery":  { "speed": 40,  "weight": 30,    "areaRadius": 14, "blendMode": "normal" },
  "laser_rifle":      { "speed": 920, "weight": 0.35,  "areaRadius": 0,  "blendMode": "normal" }
}
```

### 6.3 `textConfig` (nilai kombat & counts wajib)
```json
{
  "retreatChancePct": 0,
  "formationDensity": 0.5,
  "structureHpMult": 4.2,
  "units": {
    "spearman": { "count": 24 },
    "shieldman": { "count": 20 },
    "halberdier": { "count": 16 },
    "archer": { "count": 20 },
    "crossbowman": { "count": 16 },
    "fire_archer": { "count": 12 },
    "special_unit": { "count": 10 },
    "heavy_cavalry": { "count": 8 },
    "horse_archer": { "count": 8 },
    "heavy_artillery": { "count": 4 },
    "direct_artillery": { "count": 6 },
    "field_medic": { "count": 6 },
    "laser_rifle": { "count": 10 }
  }
}
```

### 6.4 `bakeSettings` & `ptBakeSettings` (Standar Lighting & Bake Tema Baru)
Semua tema baru **wajib** memakai setting lighting & path-tracer bake standar berikut (diambil dari `kerajaan_wei.json`; jangan mengarang nilai lighting sendiri):

```json
"bakeSettings": {
  "sunIntensity": 1.12,
  "ambientIntensity": 0.92,
  "aoRays": 6,
  "shareSkyVis": true,
  "maxSupersample": 2,
  "sharpen": true,
  "gamma": 1.12,
  "sunAzimuth": 320,
  "sunElevation": 40,
  "ruinHeightRatio": 0.38,
  "wallRuinHeightRatio": 0.5,
  "ruinSpread": 0.07,
  "ruinScorch": 0,
  "floraCropVox": 0,
  "ruinVoxelPpv": 0.5,
  "ppvBuilding": 1,
  "ppvFlora": 1,
  "ppvCharacter": 1.5,
  "ppvShadow": 0.5,
  "framesUnit": 4,
  "framesStructure": 1,
  "framesFlora": 2,
  "phaseOffset": 0
},
"ptBakeSettings": {
  "aoMode": "ray",
  "shadowMode": "dome",
  "maxDomeDist": 19,
  "softShadows": true,
  "sunSoftness": 0.015,
  "giBounces": 2,
  "giStrength": 1.65,
  "shadowDarkness": 1.55,
  "emissiveGI": true,
  "specularStrength": 0.35,
  "groundBounceStrength": 55,
  "denoise": false,
  "toneMap": "aces",
  "aaFilter": "lanczos",
  "renderer": "webgl2",
  "voxelScale": 1,
  "v4UsePT": true,
  "v4RenderMode": "v4_pt",
  "v4GreedyMesh": true,
  "ptBvhEnabled": true,
  "ptBvhSplit": "sah",
  "ptBvhLeafSize": 2,
  "ptPack3Texels": true,
  "ptProgressive": true,
  "ptSppPerPass": 4,
  "ptQmcR2": true,
  "ptRussianRoulette": true,
  "ptAtrous": true,
  "ptShadowAnyHit": true,
  "ptMeshQuality": "balanced",
  "gshadowPT": true
}
```

---

## 7. Validasi & Review Wajib

```bash
npx tsx scripts/gen-<tema>-v4.ts --theme <id> --name "<Nama>" --out data/voxel-themes/<id>.json
npx tsx scripts/audit-v4.ts data/voxel-themes/<id>.json                              # wajib 0 error (review visual pakai render-v4-sheet.mjs di bawah)
# Baseline unitStats/projectiles/textConfig cukup salin dari §6 (atau jalankan `node scripts/check-theme-balance-parity.mjs --fix` bila perlu; jangan tuning manual).
node scripts/render-v4-sheet.mjs data/voxel-themes/<id>.json --out /tmp/<id>_sheet.png --yaw 0 --cols 6 --cell 220 --ss 2
node scripts/render-v4-sheet.mjs data/voxel-themes/<id>.json --out /tmp/<id>_se.png --yaw 90 --filter char. --cols 5 --cell 220 --ss 2
# Gunakan yaw kanonik game (`0` = SW, `90` = SE, `-90` = NW, `180` = NE); JANGAN pakai sudut sembarang seperti `--yaw 35`.
```

---

## 8. Checklist Akhir (V4)

- [ ] `assetsV4.length === 45`, `entries.length === 45`, `registryId` & `gameSlot` persis registry.
- [ ] Clean-room §0 dipatuhi; `src/` & `server.ts` tidak diubah.
- [ ] `unitStats`/`projectiles`/`textConfig` sesuai baseline §6 (`balance:parity` OK); `bakeSettings` & `ptBakeSettings` sesuai §6.4.
- [ ] Ukuran meter sesuai `CONTRACT_TARGET_M` (§2.6).
- [ ] `structure.main_gate` bukaan bersih `>= 10 m`, lantai kosong.
- [ ] Orientasi: `+Z` depan/serangan; semua bilah `weaponR` dominan `+Z` (`dz >= dy`); `shieldL` busur tegak.
- [ ] Hierarki & animasi:
  - [ ] `char.*`, `support.field_medic`: `customAnimations` 4 frame (`rest, move, attack, death`).
  - [ ] `siege.*`: `customAnimations` 4 frame (`rest, move, attack`).
  - [ ] `fauna.*`: rig bergerak + `customAnimations` (`rest, move`).
  - [ ] `flora/grass/fx`: `idle`.
  - [ ] Kavaleri memisahkan `mountLegFL/FR/BL/BR` (anak `horseBody`).
  - [ ] `move` frame 1 berlawanan frame 3 (`loop: true`); `attack` frame 1 ≠ frame 4 (`loop: false`).
- [ ] Grounding: `minY ≈ 0` (±0.05 m) untuk semua aset darat; `v4IsFloating` untuk fauna terbang.
- [ ] `tube` radius ujung `>= 0.035 m`.
- [ ] `audit-v4.ts` **0 error**; contact sheet PNG direview; audio 4+8 slot valid.
- [ ] `_meta.json` diupdate dengan `activeThemeId` baru; ingatkan user klik **Bake Semua ke Server** & **Bake Musik (.wav)**.