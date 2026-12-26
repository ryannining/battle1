# Battle2 Asset Contract — Format V4 Mesh (45 Aset)

Kontrak resmi untuk membuat tema aset **Battle2** dengan **format V4 mesh** (`forge-mesh-v4` / tema `battle2-theme-v4`, 45 aset generik registry). Kontrak terpisah untuk **data format Voxel** ada di [`VOXEL_ASSET_CONTRACT_VOXEL.md`](./VOXEL_ASSET_CONTRACT_VOXEL.md). File asli `VOXEL_ASSET_CONTRACT.md` tidak diubah.

- Pilih **satu** format sesuai permintaan user; jangan mencampur data voxel dan V4 dalam satu tema. Jika user tidak menyebut format, ikuti preferensi repo: pilih V4.
- Kontrak ini hanya mengikat **format data, satuan meter, ukuran, orientasi, bone/rig, clip animasi, grounding, dan validasi**. Bentuk, siluet, proporsi bagian, detail, palet warna, tingkat kemiringan, dan gaya era **sepenuhnya ditentukan oleh agen berdasarkan prompt user/tema**. Tidak ada resep bentuk wajib di sini.

---

## 0. Aturan Clean-Room (WAJIB — Dilarang Mencontek Agen Lain)

> [!CAUTION]
> Tujuan aturan ini: tema harus punya gaya modeling orisinal sesuai prompt user, bukan turunan karya agen/tema lain.

**DILARANG membuka, membaca, meng-grep/glob, meng-inspect, menyalin, atau menjadikan referensi:**
- File tema lain di `data/voxel-themes/` (`*.json`, `*.atlas.json`, `*.atlas.png`, `*.atlas.depth.png`, `*.wav`, preview/contact-sheet tema lain). Satu-satunya pengecualian di folder itu: `_meta.json` untuk update `activeThemeId`.
- Script/helper hasil kerja agen lain: semua `scripts/gen-*.ts` lain, semua folder tema di `scripts/` (folder `*-v4/` selain `scripts/v4/`), atau file scratch/tmp agen lain. Jangan memakai script tema lain sebagai contoh struktur; jangan menyalin isi `scripts/v4/kit.ts` ke script tema.
- Riwayat git untuk mengintip tema/script lain (`git log`, `git show`, `git diff`, `git checkout` file tema/script lain).
- Fungsi sampel/preset/model-builder bawaan engine lain di luar helper bersama yang diizinkan — jangan dipanggil atau disalin.
- `src/` tidak perlu dibaca; kontrak ini sudah cukup. Impor hanya API yang diizinkan di bawah.

**Yang diizinkan:**
- Menulis generator baru dari nol berdasarkan kontrak ini + prompt user.
- Mengimpor **hanya**:
  - `VOXEL_ASSET_REGISTRY`, `themeKindToGeneratorKind` dari `src/data/voxelAssetRegistry.ts`
  - helper bersama V4: `scripts/v4/kit.ts` (`V4Kit`, `shade`, `mixHex`, `rng`, `material`, `steamPuffs`, `limbY`, dll.) dan `scripts/v4/contract.ts` (`CONTRACT_TARGET_M`, `measureV4Bounds`, `fitAndGround`, `v4IsFloating`). Import boleh; tidak perlu membaca/menyalin isinya.
- Membuat helper khas tema di `scripts/<tema>-v4/` (boleh extend `V4Kit`), dan script generator di `scripts/gen-<tema>-v4.ts`.
- Membaca `data/voxel-themes/_meta.json` (untuk update `activeThemeId` sambil mempertahankan field lain) dan file output tema Anda sendiri.
- Jika user **secara eksplisit** meminta revisi sebuah tema yang sudah ada, Anda boleh membaca **hanya** file tema target itu; tetap dilarang membaca generator/tema lain.
- Menjalankan tool engine (audit/render/parity/bake) tanpa membaca source code-nya.
- Semua keputusan bentuk/warna/detail harus berasal dari prompt user, bukan dari file agen lain.

---

## 1. Sistem Koordinat, Skala & Orientasi (V4)

- **Satuan V4**: `1.0 unit = 1 meter` (`1.0 m = 10 voxel`). Koordinat right-handed, **Y-up**:
  - `+X` = kiri karakter / arah memanjang `wall_h`, `structure.main_gate`, `structure.bridge`, `wall.barricade`
  - `-X` = kanan karakter
  - `+Y` = atas (`y = 0` permukaan tanah)
  - `+Z` = depan (wajah karakter, pintu bangunan, laras/ujung lontar senjata, arah hadap unit)
- **`voxelScale` opsional** di root aset (default `1`; `2` = aset 2× lebih besar — dipakai voxelizer, AABB proxy & renderer V4). Umumnya cukup `1`.
- **Aturan arah serangan vs massa (WAJIB)**:
  1. `+Z` = arah moncong/ujung lontar/keluarnya proyektil; semua elemen menyerang menghadap `+Z`.
  2. `-Z` = arah massa berat (pemberat, bak amunisi, penyeimbang). Massa terbesar model tidak boleh di depan.
  3. **Uji siluet**: dari samping (`yaw 90°`), arah tembak harus langsung terbaca.
  4. `siege.heavy_artillery` = artileri tidak langsung: moncong/lengan mengarah ke atas-depan (`+Z`, elevasi tinggi). `siege.direct_artillery` = tembak lurus: laras/panah lurus `+Z`.
- **Orientasi aset yang mengunci peta/tembok**:
  - `wall.perimeter_h`, `wall.barricade`, `structure.main_gate`, `structure.bridge`: memanjang di **sumbu X** (`lebar X > kedalaman Z`), muka menghadap `+Z`.
  - `wall.perimeter_v`: memanjang di **sumbu Z**, muka menghadap `+X`.
  - `wall.corner_bastion`: **L-junction** yang menyambung ke **+X** dan **+Z** di menara sudut, rapat ke modul dinding di kedua arah.
- **Skala meter wajib** (jangan membuat bangunan/tembok/pohon seukuran manusia):
  - Karakter `char.*` normal tinggi `2.0 m` (`20 vox`); kavaleri/mount `<= 2.4 m`; special/hero `<= 2.8 m`; raksasa/titan/bos boleh lebih tinggi.
  - `support.field_medic`: humanoid `~2.0 m` (`20 vox`, `maxH` 2.4 m).
  - `siege.heavy_artillery`: `4.0 × 5.2 × 5.6 m`; `siege.direct_artillery`: `4.0 × 2.4 × 5.0 m`.
  - `wall.perimeter_h`: `16.4 × 7.4 × 3.2 m`; `wall.perimeter_v`: `3.2 × 7.4 × 16.4 m`; `wall.corner_bastion`: `10.4 × 7.8 × 10.4 m`; `wall.barricade`: `12.8 × 5.4 × 2.2 m`.
  - `structure.main_gate`: `27.6 × 16.8 × 7.0 m`; `structure.defense_tower`: `10.0 × 16.0 × 10.0 m`; `structure.bridge`: `20.0 × 3.4 × 9.6 m`; `structure.resource_field`: `17.2 × 1.2 × 17.2 m`; `structure.command_hq`: `18.4 × 17.8 × 14.4 m`; `structure.quarters`: `9.2 × 7.6 × 8.4 m`; `structure.barracks`: `12.6 × 9.6 × 8.8 m`; `structure.supply_depot`: `9.6 × 10.2 × 9.6 m`; `structure.workshop`: `10.8 × 11.2 × 9.0 m`; `structure.trade_post`: `10.4 × 7.4 × 8.2 m`; `structure.forward_post`: `11.2 × 9.4 × 9.4 m`.
  - Flora `prop.flora.*`: `~5.6 × 6.8 × 5.6 m` (`stalks`: `4.8 × 6.4 × 4.8 m`; `dry`: `5.6 × 6.0 × 5.6 m`).
  - Tabel target lengkap ada di §2.6 dan §3.

---

## 2. Format Data V4 Mesh (`forge-mesh-v4`)

### 2.1 Struktur Aset & Primitif

Aset V4 (`assetsV4[]`):
```json
{
  "format": "forge-mesh-v4",
  "id": "<asset_id_unik>",
  "registryId": "char.melee",
  "name": "<Nama Aset>",
  "category": "character | siege | building | prop | weapon | fx",
  "rigKind": "biped | mech | quadruped | bird_flying | bird_ground | reptile | serpent | insect_hexapod | vehicle_wheeled | vehicle_hover | vegetation | prop_static",
  "combatKind": "sword | spear | bow | pistol | rifle | unarmed",
  "partParents": { "weaponR": "forearmR" },
  "animations": [],
  "customAnimations": [],
  "voxelScale": 1,
  "parts": [
    { "part": "torso", "kind": "lathe", "pos": [0, 0, 0], "rings": [{ "y": 1.0, "rx": 0.2, "rz": 0.14 }], "color": "#3d527d", "topColor": "#5770a3", "botColor": "#263452" }
  ]
}
```
- Helper `kit.finish(...)` menulis metadata standar (`format`, `shadingMode: 'pbr'`, `surfaceStyle: 'faceted'`, `handedness: 'right'`, `voxelScale: 1`, `parts`).
- `category`: `character` untuk `char.*` & `support.field_medic`; `siege` untuk `siege.*`; `building` untuk `wall.*` & `structure.*`; `prop` untuk flora/fauna/scatter; `weapon`; `fx` untuk `fx.*`.
- Setiap part: `part` (nama bone), `kind`, koordinat/ukuran sesuai primitif, material (`color`, `topColor`, `botColor`, `shading: 'flat'|'smooth'`, `roughness`, `metalness`, `emissive`, `emissiveIntensity`, `glass`, `opacity`, `bevel`, `radialSegments`/`radialSegs`, `heightSegs`, `rot`, `scale`).
- **Primitif yang didukung**:
  - `box` / `beveledBox`: pusat `cx,cy,cz`, ukuran `sx,sy,sz`, `bevel` opsional.
  - `taperedBox`: pusat `cx,cy,cz`, `wBot,dBot,wTop,dTop,h` (`kit.taper` menaruh `cy = y0 + h/2`).
  - `ellipsoid`: `cx,cy,cz,rx,ry,rz`, `radialSegs`, `heightSegs`.
  - `cylinder` / `cone`: ujung `x0,y0,z0,x1,y1,z1`, `rBot`,`rTop` (atau `r`), `radialSegments`.
  - `tube`: `points: [{x,y,z,r}, ...]`, `radialSegments`; **radius ujung minimum `r >= 0.035 m`** (jangan 0 — mencegah segitiga degenerat/normal NaN).
  - `torus`: `pos: [x,y,z]`, `radius`, `tubeRadius`.
  - `lathe`: `pos: [x,0,z]`, `rings: [{ y, rx, rz?, color? }, ...]`; sumbu putar Y; `y` absolut.
  - Primitif lain yang dikenal V4: `extrude` (+ `holes`), `blade`, `ribbon`, `frond`, `svgExtrude`, `svgSweep`, `svgRevolve`, `mirror` (`groupId`), `copy`, `array`; alternatif data: `sketches[] + primitives[]`.
- **Helper bersama (`scripts/v4/kit.ts`)** — gunakan untuk geometri umum, jangan menyalin class ke script tema: `material`, `box`, `pbox`, `taper`, `ell`, `cyl`, `cylBetween`, `tube`, `torus`, `lathe`, `ring`, `wheel`, `rivetsZ`, `rivetsX`, `bandZ`, `merlonsX`, `merlonsZ`, `gableRoofX`, `gableRoofZ`, `dome`, `windowZ`, `windowX`, `flag`, `finish`, `steamPuffs`, `limbY`, `hexToRgb`, `shade`, `mixHex`, `rng`.
- **Opacity dither**: part boleh menyertakan `opacity` (0..1) untuk voxel ter-dither deterministik (hash 3D); `density`/`dither` alias `opacity`; `1`/tanpa field = solid. Nilai yang cocok untuk bagian berongga seperti daun/asap/kaca ditentukan agen sesuai prompt.

### 2.2 Hierarki Bone Standar (Berantai FK, Siku & Lutut)

Gunakan nama `part` standar agar stok animasi engine bekerja otomatis:

- **Humanoid / Mech**:
  - `pelvis` → `torso` (alias `spine`) → `head` (alias `neck`), `backpack`, `wingL`, `wingR`
  - `torso` → `armL` (`leftUpperArm`) → `forearmL` (`leftForearm`, `leftHand`) → `shieldL`
  - `torso` → `armR` (`rightUpperArm`) → `forearmR` (`rightForearm`, `rightHand`) → `weaponR`
  - `pelvis` → `legL` (`leftThigh`) → `shinL` (`leftShin`, `leftFoot`)
  - `pelvis` → `legR` (`rightThigh`) → `shinR` (`rightShin`, `rightFoot`)
- **Rig non-humanoid**: `quadruped`, `bird_flying`, `bird_ground`, `reptile`, `serpent`, `insect_hexapod`, `vehicle_wheeled`, `vehicle_hover`, `vegetation`, `prop_static`. Nama part standar yang dikenali antara lain `body`/`horseBody`, `horseNeck`, `horseHead`, `legFL/FR/BL/BR`, `wingL`/`wingR`, `tail`.
- **`partParents`** (`Record<part, parent | null>`, tanpa siklus): hierarki FK V4 disusun otomatis dari nama part kanonik dan `rigKind`. **WAJIB mendeklarasikan SELURUH rantai di `partParents` bila memakai nama part non-kanonik** — bukan satu link saja. Contoh rig dengan nama kustom (gaya `kerajaan_namek`):
  ```json
  "partParents": {
    "head": "torso",
    "rightUpperArm": "torso", "rightForearm": "rightUpperArm", "rightHand": "rightForearm",
    "leftUpperArm": "torso",  "leftForearm": "leftUpperArm",  "leftHand": "leftForearm",
    "rightThigh": "pelvis", "rightShin": "rightThigh", "rightFoot": "rightShin",
    "leftThigh": "pelvis",  "leftShin": "leftThigh",  "leftFoot": "leftShin",
    "weaponR": "rightHand"
  }
  ```
  **Senjata yang tidak terhubung ke rantai tangan = aset TIDAK sah** (senjata akan melayang / tidak ikut ayunan tangan saat animasi berjalan & menyerang).
- Senjata tetap part sendiri (`weaponR`/`shieldL`), tidak pernah menyatu (merge) dengan part tangan — tapi HARUS jadi anak rantai tangan via `partParents` (induk langsung = part tangan yang memegang, mis. `rightHand`; bila tidak ada part tangan, pakai `rightForearm`/`armR`).

### 2.3 `rigKind` & `combatKind` (Stok Animasi Engine — `animations` Opsional)

| Field | Nilai yang didukung | Keterangan |
| --- | --- | --- |
| `rigKind` | `biped`, `mech`, `quadruped`, `bird_flying`, `bird_ground`, `reptile`, `serpent`, `insect_hexapod`, `vehicle_wheeled`, `vehicle_hover`, `vegetation`, `prop_static` | Menentukan stok klip `rest` (diam), `move` (jalan), `attack`, `death`, `fly` (kurva prosedural + sendi siku/lutut/sayap). |
| `combatKind` | `sword`, `spear`, `bow`, `pistol`, `rifle`, `unarmed` | Menentukan animasi `attack` bawaan humanoid (`sword` slash, `spear` tusuk `+Z`, `bow` angkat kiri & tarik kanan, `pistol` bidik 1 tangan + muzzle flip, `rifle` bidik 2 tangan + recoil). |

**Klip yang dihasilkan stok per `rigKind`:**

| `rigKind` | Preset | Klip |
| --- | --- | --- |
| `biped`, `mech` | humanoid | `rest`, `move`, `attack` (sesuai `combatKind`), `death` |
| `quadruped`, `reptile`, `insect_hexapod` | quadruped | `rest` (`body`/`horseBody`), `move` (`legFL/FR/BL/BR` + `body`) |
| `bird_flying`, `bird_ground` | bird | `rest`, `fly` (`wingL`/`wingR`; `rest` = kepak kecil) |
| `vehicle_wheeled`, `vehicle_hover`, `vegetation`, `prop_static`, `serpent` | prop | hanya `idle` ayun untuk **satu part pertama** yang namanya cocok `/canopy|leaf|leaves|foliage|banner|flag|smoke|flame|cape/i`; tanpa part itu **tidak ada klip** |

Konsekuensi fungsional:
- **Artileri `siege.*`**: rig `vehicle_*` tidak mendapat `attack` maupun `walk` dari preset. Kontrak tetap mewajibkan `rest` + `move` + `attack`; tulis `customAnimations`/`animations` sendiri (mis. recoil `gunBarrel` + `turret`/`carriage` untuk `attack`; goyangan roda/body `chassis`/`carriage` untuk `move`). Tanpa klip `move`, game memakai `rest` saat artileri bergerak.
- Satu prop hanya bisa menggerakkan **satu** part lewat preset. Bangunan dengan beberapa part bergerak (smoke + flag, dll.) perlu `animations`/`customAnimations` sendiri untuk part lainnya.
- **Fauna (`fauna.*`) wajib rig bergerak** (`quadruped`, `reptile`, `insect_hexapod`, `bird_flying`, atau `bird_ground`) — jangan `prop_static`/`vegetation`. Slot fauna memutar klip `move`; pastikan `move` ada (preset quadruped/bird sudah menghasilkan; bila gait kurang pas, timpa dengan `customAnimations` ber-id `move`).
- Part bernama `rotor`, `tuft`, `smoke` pada rig non-prop tidak beranimasi otomatis; tambahkan `customAnimations`/`animations` bila ingin bergerak.
- Kategori statis (`category: building`/`prop`/`weapon` atau `rigKind: prop_static`) tidak mendapat `idle` napas otomatis; satu-satunya gerakan preset adalah sway prop di atas. Jika game membutuhkan `idle` untuk aset tersebut, tulis `customAnimations`/`animations` eksplisit.

**Target klip yang diharapkan game:**
- `char.*` & `support.field_medic`: `rest`, `move`, `attack`, `death` (support `attack` = heal).
- `siege.*`: `rest`, `move`, `attack` (medic: `rest`, `move`, `attack`, `death`).
- `tree` & `grass`: `idle` (track gerak bagian flora; kontrak prop tetap `idle`; gunakan nama part yang cocok atau `customAnimations`).
- `fauna.*`: `rest` + `move`.

> **Alias nama lama (Des 2026):** pada aset karakter/vehicle/fauna, nama klip lama `idle`(=diam) dan `walk`(=jalan) masih diterima loader/baker dan otomatis dipetakan ke `rest`/`move`. Aset baru wajib memakai `rest`/`move`.
- `structure.*`: `idle`/statis (boleh tambah gerakan part tertentu); `wall.*`/`rock`: `idle` statis/opsional.
- `fx.*`: `idle` (mis. `fx.smoke` naik `+Y`, `fx.fire` berkedip; gunakan `customAnimations`/nama part yang cocok atau `emissive`).

### 2.4 Animasi Custom (Override Per-Klip) — Format V4

Klip custom menimpa preset engine per-klip. Format V4 **bukan** objek FK voxel (`{ duration, loop, tracks }`) — objek seperti itu diabaikan diam-diam di jalur V4. Ada dua format:

1. **`animations` — array gelombang sinus**:
```json
[{ "name": "attack",
   "tracks": [ { "part": "gunBarrel", "axis": "rotX", "amp": 0.14, "freq": 1.5, "phase": 0, "offset": 0 } ] }]
```
`axis`: `rotX|rotY|rotZ` (radian) atau `posY|posZ` (meter). Nama klip dipetakan ke `rest/move/attack/death` lewat regex (`run/jog/sprint/walk/move` → `move`, `attack/hit/swing/slash` → `attack`, `death/die/dead` → `death`, `idle/rest/breath` → `rest`). Durasi = satu siklus sinus (`2π / max(freq)`).

Opsional **`"frames": 1..8`** di tiap objek klip (format `animations` maupun `customAnimations`) menentukan jumlah frame bake khusus klip itu — mengalahkan default unit/artileri dan `bakeSettings.framesUnit` / `framesStructure` / `framesFlora`. **Default per klip di kode**: unit biasa (`char.*`, `support.field_medic`) `rest: 2, move: 4, attack: 4, death: 3`; artileri (`siege.heavy_artillery`, `siege.direct_artillery`) `rest: 1, move: 4, attack: 4`. Kunci lama `idle`/`walk` di `clipFrames` masih dibaca sebagai alias. Klip lain mengikuti setting kategori tema. Override tema (tersimpan di `bakeSettings.clipFrames`, kunci `"<registryId>:<anim>"`, mis. `"siege.heavy_artillery:move": 2`) menang atas `frames` aset dan bisa diatur dari panel **Preview Bake → Override frame per klip** di battle2.

2. **`customAnimations` — array keyframe**:
```json
[{ "id": "attack", "duration": 0.8, "loop": false,
   "keyframes": [ { "t": 0, "rootPos": [0,0,0], "parts": { "gunBarrel": [0,0,0] } },
                  { "t": 0.4, "parts": { "gunBarrel": [-0.24,0,0] } } ] }]
```
Rotasi part dalam **radian**, `rootPos` dalam **meter** (`t` = 0..1). Nama klip memetakan ke `rest/move/attack/death` (alias lama `idle`/`walk` diterima).

### 2.5 Aturan Teknis & Anti-Bug V4

1. **Orientasi senjata `weaponR`/`shieldL`**:
   - `weaponR` adalah anak `forearmR`; mulai pangkal/pegangan di area tangan lalu julurkan ujung/mata senjata ke arah depan **`+Z`** (bukan vertikal `+Y` dominan).
   - `audit-v4.ts` memeriksa part `weaponR` berjenis `cylinder`/`cone`: bila panjang `>= 0.4 m` dan `dz < dy` (lebih vertikal/ke belakang daripada ke depan), dianggap error orientasi. Pastikan ujung senjata mengarah `+Z`.
   - Jika karakter digeser satu blok (mis. penunggang naik `yOff`), koordinat `weaponR` ikut digeser agar menempel di tangan.
   - Untuk **busur (`combatKind: "bow"`)**, pasang di `shieldL` dalam orientasi tegak vertikal di tangan kiri; engine melakukan counter-rotation saat animasi menembak.
2. **Unit penunggang/kavaleri (`char.fast_assault`, `char.mobile_skirmisher`)**:
   - Pisahkan 4 kaki hewan tunggangan menjadi part standar `mountLegFL` (depan kiri, `+X,+Z`), `mountLegFR` (depan kanan, `-X,+Z`), `mountLegBL` (belakang kiri, `+X,-Z`), `mountLegBR` (belakang kanan, `-X,-Z`); jangan menyatukannya ke `pelvis`.
   - Engine otomatis memberi pivot di ujung atas dan pola **diagonal trot** (`FL+BR` vs `FR+BL`) + pantulan `pelvis`, sementara kaki penunggang duduk diam. Audit memberi warning bila `mountLeg*` belum lengkap.
3. **Bangunan/tembok/prop statis**:
   - Isi `category` dan/atau `rigKind` dengan benar (`building`, `prop`, `prop_static`, dst.). Aset statis tidak mendapat idle goyang otomatis; tambahkan `customAnimations`/`animations` bila perlu gerakan.
4. **Reruntuhan & bayangan**:
   - Preview `Versi Hancur` dan bake atlas untuk tema V4 memakai `getOrVoxelizeV4(v4Src)` → `collapseVoxelCharacter(...)`; slider `ruin*`, `.atlas.depth.png`, dan `uShadowDataV2` sudah diurus engine. Tidak perlu menulis flag internal/encoding bayangan di data aset.
5. **Skala meter (`CONTRACT_TARGET_M`)**:
   - Gunakan tabel §2.6/§3; jangan membuat bangunan/tembok/pohon seukuran manusia. Jika memakai unit lokal kecil saat mendesain, wajib jalankan penskalaan/grounding lewat `fitAndGround(...)` sebelum menulis JSON.
6. **Grounding wajib (`minY ≈ 0`)**:
   - Semua `prop.flora.*`, `prop.scatter.*`, `structure.*`, `wall.*` wajib punya `minY` dalam ±0.05 m. Batang/tiang/fondasi melayang = **ERROR** di `audit-v4.ts`.
   - Jangan menulis fungsi ukur sendiri; gunakan `measureV4Bounds()` dari `scripts/v4/contract.ts` (sudah menangani `cylinder`/`cone` tutup datar, `taperedBox`, `lathe`, `tube`, dll.) dan `fitAndGround(asset, CONTRACT_TARGET_M[registryId], { ground: !v4IsFloating(registryId) })`.
   - `fitAndGround` men-skala per sumbu ke target meter, memusatkan XZ, dan menanam `minY = 0` (kecuali `ground: false`/fauna terbang). Jangan menggeser aset ke atas manual setelah grounding.
7. **Kebijakan grounding engine V4 (`v4GroundPolicy`)**:
   - Engine menanam flora (`prop.flora.*`, `prop.grass.*`) turun `0.2 m` (`sinkM: 0.2`) dan membuang `bakeSettings.floraCropVox` lapisan voxel terbawah (default 2). Flora dengan `minY = 0` di JSON akan tampak sedikit tertanam saat voxelisasi — **normal, bukan bug**; jangan "memperbaiki" dengan menaikkannya.
   - Dikecualikan dari grounding: `fauna.aerial_scout`, `fauna.bird_small`, `rigKind` berawalan `bird`, teks `drone|burung|bird|terbang|flying|aerial`, `flying: true`, `grounded: false`, fx, dan weapon. Untuk fauna terbang set `rigKind: "bird_flying"` (atau `flying: true`); jangan hanya mengandalkan nama slot.
8. **Primitif `tube` & performa**:
   - Radius ujung `r >= 0.035 m` (jangan 0) untuk menghindari segitiga degenerat/normal `NaN`.
   - Untuk ornamen berulang berjumlah banyak, `radialSegments` rendah (`5–6`) aman untuk path tracer.
9. **Opacity dither**:
   - `opacity`/`density`/`dither` 0..1 diterapkan deterministik setelah grounding/crop, jadi kanopi/dedaunan yang di-dither tetap menapak tanah.

### 2.6 Tabel Target Meter (`CONTRACT_TARGET_M`)

Gunakan persis nilai ini untuk aset berukuran (skala & grounding lewat `fitAndGround`):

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

`v4IsFloating(registryId)` mengembalikan `true` untuk `fauna.aerial_scout` dan `fauna.bird_small` (tidak di-ground). Untuk aset di luar tabel target (karakter, fauna, scatter, fx), atur dimensi meter manual mengikuti §3.

---

## 3. Daftar 45 Aset Wajib (V4)

> Bentuk, proporsi, detail, perlengkapan, dan gaya visual mengikuti prompt user/tema. Kolom di bawah hanya registry, target ukuran, rig/animation, dan syarat fungsional.

## 2.4 Animasi & Hierarki Pivot Eksplisit (WAJIB)

> [!CAUTION]
> **DILARANG mengosongkan `customAnimations` atau hanya mengandalkan preset `rigKind`.** Setiap aset yang dapat bergerak (`character`, `fauna`, `vehicle`, `siege`) **WAJIB** menyertakan klip animasi eksplisit di `customAnimations` (rest/move/attack/death untuk character & vehicle; rest/move untuk fauna — nama part di track HARUS ada di `parts[]` model) dan rantai `partParents` lengkap untuk semua part non-kanonik. Validator battleforge **menolak keras** aset yang melanggar; bake battle2 menandainya error.

### `bones` — pivot eksplisit (opsional, meng-override auto-rigger)
Engine battleforge/battle2 sudah menyusun pivot sendi otomatis (bahu & pinggul di **ujung atas**, siku & lutut di **titik tekuk**, `weaponR` parent `forearmR` dengan pivot di genggaman). Bila ingin mengoverride, deklarasikan `bones` — dipakai apa adanya oleh engine:

```json
"bones": {
  "pelvis":   { "parent": null,       "pivot": [0, 0.90, 0] },
  "torso":    { "parent": "pelvis",   "pivot": [0, 0.98, 0] },
  "head":     { "parent": "torso",    "pivot": [0, 1.44, 0.08] },
  "armL":     { "parent": "torso",    "pivot": [0.23, 1.38, 0.06] },
  "forearmL": { "parent": "armL",     "pivot": [0.27, 1.24, 0.26] },
  "shieldL":  { "parent": "forearmL", "pivot": [0.26, 1.15, 0.50] },
  "armR":     { "parent": "torso",    "pivot": [-0.23, 1.38, 0.06] },
  "forearmR": { "parent": "armR",     "pivot": [-0.27, 1.24, 0.26] },
  "weaponR":  { "parent": "forearmR", "pivot": [-0.25, 1.06, 0.46] },
  "legL":     { "parent": "pelvis",   "pivot": [0.10, 0.86, 0] },
  "shinL":    { "parent": "legL",     "pivot": [0.12, 0.46, 0.05] },
  "legR":     { "parent": "pelvis",   "pivot": [-0.10, 0.86, 0] },
  "shinR":    { "parent": "legR",     "pivot": [-0.11, 0.46, -0.02] }
}
```

Aturan pivot: bahu (`armL/R`) & pinggul (`legL/R`) = **ujung atas**; siku (`forearm*`) & lutut (`shin*`) = **titik tekuk**; `weaponR`/`shieldL` = **posisi genggaman tangan**. Satuan meter, koordinat dunia aset pada rest pose. `parent` wajib membentuk pohon tanpa siklus, dan nama part di `bones`/`partParents`/track animasi harus ada di `parts[]`.

### 3.1 Pasukan & Unit Bergerak

`category: character`; `rigKind` `biped`/`mech` (atau rig tepat sesuai prompt; jika rig non-humanoid, pastikan klip `rest/move/attack/death` tersedia via `customAnimations`). `combatKind` mengikuti era prompt. Nama part humanoid kanonik (§2.2).

| `registryId` | `gameSlot` | Tinggi target | Klip wajib | Peran generik |
| --- | --- | :---: | --- | --- |
| `char.melee` | `unit:spearman` | `2.0 m` | `rest, move, attack, death` | Penyerang jarak dekat |
| `char.guard` | `unit:shieldman` | `2.0 m` | `rest, move, attack, death` | Garda depan defensif/perisai |
| `char.heavy_melee` | `unit:halberdier` | `2.0 m` | `rest, move, attack, death` | Penyerbu berat anti-zirah |
| `char.ranged` | `unit:archer` | `2.0 m` | `rest, move, attack, death` | Penyerang jarak jauh standar |
| `char.precision_ranged` | `unit:crossbowman` | `2.0 m` | `rest, move, attack, death` | Penembak jitu penembus zirah |
| `char.explosive_ranged` | `unit:fire_archer` | `2.0 m` | `rest, move, attack, death` | Spesialis ledak/api |
| `char.special_ranged` | `unit:special_unit` | `<= 2.8 m` (normal `2.0 m`) | `rest, move, attack, death` | Unit spesial/bos/jendral/raja/champion |
| `char.fast_assault` | `unit:heavy_cavalry` | `<= 2.4 m` | `rest, move, attack, death` | Unit serbu cepat (tunggangan/kendaraan/mech); pisahkan `mountLegFL/FR/BL/BR` bila berkaki |
| `char.mobile_skirmisher` | `unit:horse_archer` | `<= 2.4 m` | `rest, move, attack, death` | Skirmisher cepat; pisahkan `mountLegFL/FR/BL/BR` bila berkaki |

Catatan senjata: `weaponR` mengarah dominan `+Z` (lihat §2.5 no. 1); busur di `shieldL`.

### 3.2 Artileri & Unit Medis

| `registryId` | `gameSlot` | `category` / `rigKind` | Ukuran target | Klip wajib | Syarat fungsional |
| --- | --- | --- | --- | --- | --- |
| `siege.heavy_artillery` | `siege:heavy_artillery` | `siege` / `vehicle_wheeled`/`vehicle_hover` (atau sesuai prompt) | `4.0 × 5.2 × 5.6 m` | `rest`, `move`, `attack` (custom) | Artileri tidak langsung; moncong/lengan ke atas-depan (`+Z`, elevasi tinggi); massa berat di `-Z`; recoil/ayun saat `attack`; `move` = roda menggelinding / body berguncang. |
| `siege.direct_artillery` | `siege:direct_artillery` | `siege` / `vehicle_wheeled`/`vehicle_hover` | `4.0 × 2.4 × 5.0 m` | `rest`, `move`, `attack` (custom) | Tembak lurus; laras/panah `+Z`; massa/amunisi di `-Z`; recoil saat `attack`; `move` = roda menggelinding / body berguncang. |
| `support.field_medic` | `siege:field_medic` | `character` / `biped` | humanoid `~2.0 m` (`<= 2.4 m`) | `rest, move, attack, death` | **Wajib humanoid**, bukan kendaraan/bangunan; `attack` = heal; perlengkapan medis sesuai prompt. |

### 3.3 Tembok & Gerbang Benteng

`category: building`, `rigKind: prop_static` (atau rig statis sesuai prompt). Ukuran target meter persis §2.6.

| `registryId` | `gameSlot` | Ukuran target (m) | Orientasi & syarat fungsional |
| --- | --- | --- | --- |
| `wall.perimeter_h` | `structure:wall_h` | `16.4 × 7.4 × 3.2` | Memanjang **X**, muka `+Z`, menyambung rapat ke modul tetangga. |
| `wall.perimeter_v` | `structure:wall_v` | `3.2 × 7.4 × 16.4` | Memanjang **Z**, muka `+X`, padanan rotasi `wall.perimeter_h`. |
| `wall.corner_bastion` | `structure:wall_corner` | `10.4 × 7.8 × 10.4` | **L-junction (+X & +Z)**: menara sudut + sayap ke kedua arah agar rapat ke modul dinding; proporsi internal bebas sesuai prompt dalam bbox meter. |
| `wall.barricade` | `structure:palisade` | `12.8 × 5.4 × 2.2` | Memanjang **X**. |

### 3.4 Bangunan & Infrastruktur

`category: building`, `rigKind: prop_static` (detail & gaya bebas sesuai prompt; tambahkan `customAnimations` untuk part bergerak bila ada). Ukuran target meter persis §2.6.

| `registryId` | `gameSlot` | Ukuran target (m) | Peran fungsional |
| --- | --- | --- | --- |
| `structure.defense_tower` | `structure:watchtower` | `10.0 × 16.0 × 10.0` | Menara pengawas/pertahanan; lebih tinggi dari tembok (`7.4 m`). |
| `structure.bridge` | `structure:bridge` | `20.0 × 3.4 × 9.6` | Jembatan melintasi parit; memanjang **20 m di X**. |
| `structure.resource_field` | `structure:rice_paddy` | `17.2 × 1.2 × 17.2` | Area produksi *Goods* profil rendah/datar mengikuti terrain; bentuk & isi bebas sesuai prompt. |
| `structure.command_hq` | `structure:palace` | `18.4 × 17.8 × 14.4` | Markas komando / bangunan utama. |
| `structure.quarters` | `structure:house` | `9.2 × 7.6 × 8.4` | Permukiman/hunian sipil. |
| `structure.barracks` | `structure:barracks` | `12.6 × 9.6 × 8.8` | Barak/pelatihan pasukan. |
| `structure.supply_depot` | `structure:granary` | `9.6 × 10.2 × 9.6` | Gudang logistik *Goods*. |
| `structure.workshop` | `structure:forge` | `10.8 × 11.2 × 9.0` | Bengkel senjata / pabrik alat. |
| `structure.trade_post` | `structure:market` | `10.4 × 7.4 × 8.2` | Pos perdagangan / pasar. |
| `structure.forward_post` | `structure:camp` | `11.2 × 9.4 × 9.4` | Pos terdepan / kamp lapangan. |
| `structure.main_gate` | `structure:gatehouse` | `27.6 × 16.8 × 7.0` | Gerbang utama; lihat syarat khusus di bawah. |

**Syarat fungsional `structure.main_gate` (V4):**
- Total bentang X `27.6 m`, bbox `27.6 × 16.8 × 7.0 m`, mengunci rapat ke tembok `16.4 m` di kiri/kanan.
- **Bukaan jalan bersih ≥ `10 m`** (setara ≥100 voxel) dari lantai hingga ±`y=5 m`; bastion/part samping tidak menyempitkan bukaan.
- **Pintu selalu terbuka** dan masuk relung dinding; jangan menutup jalur.
- **Lantai jalur dibiarkan terbuka/kosong** (tanpa slab/paving/daun pintu di tengah bukaan) agar terrain game terlihat alami.
- Detail arsitektur/ornamen/bagian atas bebas sesuai prompt.

### 3.5 Flora, Alam, Fauna & FX

| `registryId` | `gameSlot` | `category` / `rigKind` | Ukuran target (m) | Klip | Catatan fungsional |
| --- | --- | --- | --- | --- | --- |
| `prop.flora.tall` | `tree:0` | `prop` / `vegetation` | `5.6 × 6.8 × 5.6` | `idle` | Rumpun flora tinggi; bentuk sesuai prompt; `minY≈0`. |
| `prop.flora.bloom` | `tree:1` | `prop` / `vegetation` | `5.6 × 6.8 × 5.6` | `idle` | Rumpun flora berbunga/oasis; bentuk sesuai prompt. |
| `prop.flora.canopy` | `tree:2` | `prop` / `vegetation` | `5.6 × 6.8 × 5.6` | `idle` | Rumpun flora berkanopi lebar; bentuk sesuai prompt. |
| `prop.flora.dry` | `tree:3` | `prop` / `vegetation` | `5.6 × 6.0 × 5.6` | `idle` | Rumpun flora kering; bentuk sesuai prompt. |
| `prop.flora.spreading` | `tree:4` | `prop` / `vegetation` | `5.6 × 6.8 × 5.6` | `idle` | Rumpun flora menyebar; bentuk sesuai prompt. |
| `prop.flora.stalks` | `tree:5` | `prop` / `vegetation` | `4.8 × 6.4 × 4.8` | `idle` | Rumpun batang tinggi beruas; bentuk sesuai prompt. |
| `prop.grass.tuft` | `scatter:grass_tuft` | `prop` / `vegetation` | `~0.8 × 0.7 × 0.8` | `idle` | Penutup tanah kecil. |
| `prop.grass.tall` | `scatter:grass_tall` | `prop` / `vegetation` | `~0.8 × 1.0 × 0.8` | `idle` | Semak/rumput tinggi. |
| `prop.rock.small` | `scatter:rock_small` | `prop` / `prop_static` | `~0.8 × 0.6 × 0.8` | `idle` statis | Batu kecil. |
| `prop.rock.cluster` | `scatter:rock_cluster` | `prop` / `prop_static` | `~1.2 × 1.0 × 1.2` | `idle` statis | Gugusan batu. |
| `prop.rock.boulder` | `scatter:rock_boulder` | `prop` / `prop_static` | `~1.8 × 1.6 × 1.8` | `idle` statis | Batu besar. |
| `fauna.ambient_ground` | `scatter:fauna_crawler` | `prop` / `quadruped`/`reptile`/`insect_hexapod` | `~1.0 × 1.0 × 1.4` | `rest`, `move` | Makhluk darat kecil; rig bergerak wajib. |
| `fauna.aerial_scout` | `scatter:fauna_drone` | `prop` / `bird_flying` (atau terbang) | `~1.0 × 1.6 × 1.4` | `rest`, `move` (atau `fly`) | Pengintai udara; `v4IsFloating` true. |
| `fauna.critter_small` | `scatter:fauna_lizard` | `prop` / `reptile`/`quadruped` | `~1.0 × 0.6 × 1.4` | `rest`, `move` | Reptil/makhluk kecil; rig bergerak wajib. |
| `fauna.herbivore_med` | `scatter:fauna_deer` | `prop` / `quadruped` | `~1.0 × 1.6 × 1.4` | `rest`, `move` | Fauna darat sedang; rig bergerak wajib. |
| `fauna.bird_small` | `scatter:fauna_junglefowl` | `prop` / `bird_ground`/`bird_flying` | `~1.0 × 1.0 × 1.4` | `rest`, `move`/`fly` | Burung/unggas; `v4IsFloating` true. |
| `fx.fire` | `scatter:fx_fire` | `fx` / `prop_static` | `~0.8 × 1.2 × 0.8` | `idle` | Efek api; dukung `emissive`; berkedip via custom anim bila perlu. |
| `fx.smoke` | `scatter:fx_smoke` | `fx` / `prop_static` | `~0.8 × 1.0 × 0.8` | `idle` | Efek asap; animasi naik `+Y`. |

Catatan flora/fauna/fx:
- Untuk flora/rumput/fx dengan rig `vegetation`/`prop_static`, preset hanya menghasilkan `idle` bila ada part bernama cocok (`canopy|leaf|leaves|foliage|banner|flag|smoke|flame|cape`); jika tidak, tulis `animations`/`customAnimations` ber-id `idle` agar klip tersedia.
- Fauna wajib rig bergerak dan klip `walk`; jangan `prop_static`/`vegetation`. Slot fauna memutar klip `walk` — jika preset bird hanya menghasilkan `fly`, tambahkan/override `customAnimations` ber-id `walk`.
- Flora/rumput/rock/scatter wajib menapak tanah (`minY ≈ 0`); fauna terbang dikecualikan (`v4IsFloating`).

---

## 4. Lokasi File, Penamaan & Struktur Tema V4

### 4.1 Penamaan & File

- **Root project**: `/home/ryan/git/game/battle2` (tema di `data/voxel-themes/`).
- **Aturan `theme_id`**: regex `^[a-z0-9][a-z0-9_-]{0,47}$` (huruf kecil/angka/`-`/`_`, panjang 1..48, bukan `_meta`).
- **ID registry kanonik wajib**: pakai `registryId` persis dari `VOXEL_ASSET_REGISTRY` (§3); jangan memakai alias legacy.

| File | Wajib / Opsional | Keterangan |
| --- | --- | --- |
| `data/voxel-themes/<theme_id>.json` | **WAJIB dibuat** | Tema V4: `{ format: "battle2-theme-v4", id, name, updatedAt, assetsUpdatedAt, bakeSettings, projectiles, textConfig, factions, unitStats, music, sfx, terrainPalette?, uiTheme?, assetsV4[45], entries[45] }`. |
| `data/voxel-themes/_meta.json` | **WAJIB diupdate** | Set `activeThemeId = "<theme_id>"` sambil mempertahankan field lain. |
| `data/voxel-themes/<theme_id>.atlas.png` & `.atlas.json` | **JANGAN dibuat manual** | Digenerate UI game saat **Bake Semua ke Server** / endpoint `PUT /api/voxel-themes/:id/atlas`. |
| Generator reusable | **WAJIB untuk V4** | `scripts/gen-<tema>-v4.ts` + helper tema di `scripts/<tema>-v4/` (boleh kosong); helper generik hanya di `scripts/v4/`. Terima parameter `--theme`, `--name`, `--out`, `--source-stats`/`--no-meta`. Jangan ubah `src/` atau `server.ts`; jangan menyentuh file tema lain. |

### 4.2 Bentuk Data Tema V4

```json
{
  "format": "battle2-theme-v4",
  "id": "<theme_id>",
  "name": "<Nama Tema>",
  "updatedAt": 1797439000000,
  "assetsUpdatedAt": 1797439000000,
  "assetsV4": [
    {
      "format": "forge-mesh-v4",
      "id": "<theme_id>_char_melee",
      "registryId": "char.melee",
      "name": "<def.label.en> (<Nama Tema>)",
      "category": "character",
      "rigKind": "biped",
      "combatKind": "spear",
      "parts": []
    }
  ],
  "entries": [
    {
      "id": "<theme_id>_char_melee",
      "name": "<def.label.en> (<Nama Tema>)",
      "at": 1797439000000,
      "themeId": "<theme_id>",
      "registryId": "char.melee",
      "assetId": "<theme_id>_char_melee",
      "assetKind": "character",
      "gameSlot": { "kind": "unit", "id": "spearman" }
    }
  ]
}
```
- `assetsV4.length === 45`, `entries.length === 45`; setiap entry punya `registryId` persis registry, `assetId` yang cocok dengan `assetsV4[].id`, dan `assetKind = themeKindToGeneratorKind(def.kind)`.
- `gameSlot` diambil persis dari `VOXEL_ASSET_REGISTRY`.
- `category` mengikuti §2.1; `rigKind`/`combatKind` mengikuti §2.3.

### 4.3 Field Metadata Tema (Sama dengan Kontrak Voxel)

#### `bakeSettings` (wajib/direkomendasikan)
- `sunIntensity` `0..2.0` (default 1.0), `ambientIntensity` `0..2.0` (default 1.0)
- `sunAzimuth` `0..360°` (default 151), `sunElevation` `15..85°` (default 58)
- `aoRays` `0..16` (default 5)
- `maxSupersample` `1..4` (default 3), `sharpen` boolean (default false), `gamma` `0.5..2.2` (default 1.0)
- `ruinHeightRatio` `0.12..0.75` (default 0.34), `wallRuinHeightRatio` `0.08..0.60` (default 0.22), `ruinSpread` `0.05..0.40` (default 0.16), `ruinScorch` `0..1` (default 0.35)
- `floraCropVox` `0..8` (default 2) — lapisan voxel terbawah flora besar yang dibuang saat voxelisasi V4; `0` = tidak crop.
- Di **Tema & Benteng**, user memilih `v4RenderMode`: `v4_fast` (GPU shadow map cepat), `v4_pt` (path tracer software/GPU Möller–Trumbore), `v4_voxel` (V4 → voxelized pipeline).

#### `projectiles` (wajib/direkomendasikan)
Key unit: `archer, crossbowman, fire_archer, special_unit, horse_archer, direct_artillery, heavy_artillery, laser_rifle`.
- **Key combat wajib sama dengan §6.2**: `speed`, `weight`, `areaRadius`, `blendMode`.
- **Key visual bebas per tema**: `shape` (`"line" | "ball" | "box"`, juga `"garis"|"bola"|"kotak"`), `length`, `color` `[r,g,b,a]` (0..1 atau 0..255), `size`, `trail`, `impactFx`.
- `blendMode`: `"additive"` atau `"normal"`; `speed >= 180 m/s` otomatis lurus mendatar; `weight` kg; `areaRadius` `0` = single target, `>0` = splash.

#### `textConfig` (wajib/direkomendasikan)
Label/teks bebas sesuai tema: `commanderName`, `commanderSubtitle`, `playerFactionTag`, `enemyFactionTag`, `camBase`, `camMid`, `camEnemy`, `repairTitle`, `recruitTitle`, `moneyLabel`, `goodsLabel`, `buffs.fire/speed/defense` (`name`, `effect`), `units.<unitId>` (`shortLabel`, `label`, `count`).
- **Nilai kombat wajib** (§6.3): `retreatChancePct`, `formationDensity`, `structureHpMult`, `units.<unitId>.count` untuk 13 unit.
- Key unit: `spearman, shieldman, halberdier, archer, crossbowman, fire_archer, special_unit, heavy_cavalry, horse_archer, heavy_artillery, direct_artillery, field_medic, laser_rifle`.

#### `factions` (wajib/direkomendasikan — 3 faksi)
Array 3 aktor pemimpin untuk menu/HUD/potret:
- `id`, `name`, `tag`, `actorName`, `actorTitle`, `color` (`#RRGGBB`)
- `voxelSlot` (opsional): ID slot karakter tema
- `voxelCharacter` (opsional): objek `VoxelCharacter` lengkap untuk figur komandan khusus.

#### `uiTheme` (opsional)
Semua field opsional `#RRGGBB`: `background, panel, panelDeep, inset, border, accent, accentText, text, textDim`.

#### `terrainPalette` (opsional, disarankan)
Semua field opsional `#RRGGBB`: `soilDry, soilRich, grassPrimary, grassSecondary, roadDirt, stonePaver, cliffStone, waterShallow, waterDeep, hazeDay`.

---

## 5. Kontrak Audio Tema (`music` & `sfx`)

Setiap tema baru menyertakan **4 slot `music`** + **8 slot `sfx`** di JSON tema (slot kosong fallback ke bawaan game). Gaya musik/SFX mengikuti prompt user/era.

### 5.1 Musik (`music: ThemeMusicPack`) — SNES 8-Channel Step Sequencer

4 slot: `menu` (loop true, disarankan 64–128 step, BPM 82–112), `battle` (loop true, 64–192 step, BPM 116–154), `victory` (loop false, 32–64 step), `defeat` (loop false, 32–64 step).

```json
{
  "bpm": 120,
  "totalSteps": 64,
  "loop": true,
  "echoWet": 0.25,
  "channels": [
    { "instrument": "flute", "pan": -0.15, "gain": 0.22, "notes": [[0, 69, 4, 96], [4, 72, 4, 92]] }
  ]
}
```
- `bpm` 40..240; `totalSteps` 16..1024 (kelipatan 16 disarankan); `loop` boolean default per slot; `echoWet` 0..0.8.
- `channels` maksimal **8 channel** per lagu; `pan` -1..1; `gain` 0.02..0.6.
- `notes`: tuple `[step16th, midiNote, dur16th, velocity]`: `step16th` 0..totalSteps-1; `midiNote` 12..120 (perkusi kick/snare/hat/taiko boleh 36..60); `dur16th` 1..64; `velocity` 10..127.
- `id` opsional (default `<theme_id>_<slot>`).
- **13 instrumen**: `brass`, `strings`, `lead`, `arp`, `pad`, `bass`, `plucked`, `flute`, `synth_lead`, `kick`, `snare`, `hat`, `taiko`.

### 5.2 Efek Suara (`sfx: ThemeSfxPack`) — Web Audio Multi-Layer

8 slot wajib: `ranged`, `melee`, `heavyArtillery`, `directArtillery`, `horn`, `drum`, `collapse`, `click`.

```json
{
  "ranged": {
    "label": "Nama efek",
    "layers": [
      { "kind": "tone", "wave": "sawtooth", "fStart": 1400, "fEnd": 240, "dur": 0.14, "gain": 0.11 },
      { "kind": "noise", "filter": "bandpass", "fStart": 3200, "fEnd": 900, "q": 3.0, "dur": 0.08, "gain": 0.07 }
    ]
  }
}
```
- Maksimal **6 layer** per patch.
- Field layer: `kind`: `'tone' | 'noise'` (wajib); `wave`: `'sine'|'square'|'sawtooth'|'triangle'` (tone); `filter`: `'lowpass'|'bandpass'|'highpass'`; `fStart` 20..16000 Hz (wajib); `fEnd` 20..16000 Hz; `q` 0.4..12; `dur` 0.02..1.2 dtk (wajib); `delay` 0..0.6 dtk; `gain` 0.005..0.45.

### 5.3 Validasi Audio
```bash
bun -e 'const j=await Bun.file(process.argv[1]).json(); for (const s of ["menu","battle","victory","defeat"]) if(!j.music?.[s]) throw new Error("music."+s+" kosong"); for (const s of ["ranged","melee","heavyArtillery","directArtillery","horn","drum","collapse","click"]) if(!j.sfx?.[s]) throw new Error("sfx."+s+" kosong"); console.log("audio ok")' data/voxel-themes/<theme_id>.json
```
Ingatkan user menekan **Bake Musik (.wav)** di **Tema & Benteng**.

---

## 6. Kontrak Stat Combat Tema (Paritas Semua Tema)

Semua tema wajib memakai stat combat identik (multi-tema hanya boleh beda gambar/audio/label/efek visual). Tulis nilai di bawah langsung — **tidak perlu membaca file tema lain**.

### 6.1 `unitStats` — salin deep-equal (13 unit)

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

### 6.2 `projectiles` — key combat wajib sama; key visual bebas

```json
{
  "archer":           { "speed": 50,  "weight": 0.1,   "areaRadius": 0,  "blendMode": "normal" },
  "crossbowman":      { "speed": 760, "weight": 0.025, "areaRadius": 0,  "blendMode": "normal" },
  "fire_archer":      { "speed": 50,  "weight": 0.3,   "areaRadius": 4,  "blendMode": "additive" },
  "special_unit":     { "speed": 920, "weight": 0.35,  "areaRadius": 0,  "blendMode": "normal" },
  "horse_archer":     { "speed": 520, "weight": 0.015, "areaRadius": 0,  "blendMode": "normal" },
  "direct_artillery": { "speed": 70,  "weight": 6.5,   "areaRadius": 6,  "blendMode": "normal" },
  "heavy_artillery":  { "speed": 40,  "weight": 30,    "areaRadius": 14, "blendMode": "normal" },
  "laser_rifle":      { "speed": 920, "weight": 0.35,  "areaRadius": 0,  "blendMode": "normal" }
}
```

### 6.3 `textConfig` — nilai kombat & jumlah skuad wajib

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

- Bebas per tema: aset V4/warna, warna/shape/trail/size proyektil, `impactFx`, label/nama unit, buffs text, `terrainPalette`, `uiTheme`, `music`, `sfx`.
- Verifikasi wajib: `npm run balance:parity` harus lolos untuk tema Anda. (Jangan mengandalkan `--fix`; script itu dapat menulis tema lain.)

---

## 7. Helper Bersama V4, Generator, Audit & Render

### 7.1 Lokasi Helper Bersama

```
scripts/v4/
├── kit.ts        ← V4Kit: material, box, pbox, taper, ell, cyl, cylBetween, tube,
│                   torus, lathe, ring, wheel, rivetsZ/X, bandZ, merlonsX/Z,
│                   gableRoofX/Z, dome, windowZ/X, flag, finish, steamPuffs, limbY,
│                   hexToRgb, shade, mixHex, rng
└── contract.ts   ← CONTRACT_TARGET_M, measureV4Bounds, fitAndGround, v4IsFloating
```

- Impor **hanya** dari sini: `import { V4Kit, shade, ... } from './v4/kit';` dan `import { CONTRACT_TARGET_M, fitAndGround, v4IsFloating, measureV4Bounds } from './v4/contract';` (sesuaikan path relatif).
- Folder tema (`scripts/<tema>-v4/`) hanya berisi builder aset + palet + helper khas era (boleh extend `V4Kit`). Jangan menaruh helper generik di folder tema atau root `scripts/`.
- Jangan membaca atau menyalin generator/helper tema lain (lihat §0).

### 7.2 Pola Generator Minimal

```ts
import { VOXEL_ASSET_REGISTRY, themeKindToGeneratorKind } from '../src/data/voxelAssetRegistry';
import { V4Kit } from './v4/kit';
import { CONTRACT_TARGET_M, fitAndGround, v4IsFloating } from './v4/contract';

const builders: Record<string, () => any> = { /* registryId -> builder */ };
const assetsV4 = VOXEL_ASSET_REGISTRY.map((def) => {
  const asset = builders[def.id]();
  fitAndGround(asset, CONTRACT_TARGET_M[def.id], { ground: !v4IsFloating(def.id) });
  return asset;
});
// susun entries[45] + metadata tema, tulis JSON, update _meta.json (jika perlu)
```

- Terima parameter `--theme`, `--name`, `--out`, `--source-stats`/`--no-meta`.
- `fitAndGround(asset, target?, { ground? })`: skala per-sumbu ke target meter, pusatkan XZ, tanam `minY = 0` (kecuali `ground: false`/fauna terbang). Memakai `measureV4Bounds` yang sama dengan audit & renderer. Jangan menyalin `measureAsset`/`measureV4Bounds` ke generator.
- Tulis `entries` dengan `id`, `name`, `at`, `themeId`, `registryId`, `assetId`, `assetKind`, `gameSlot`; `assetKind = themeKindToGeneratorKind(def.kind)`.
- Jangan menyentuh `src/` atau `server.ts`; jangan menimpa tema lain.

### 7.3 Validasi & Review Wajib (Urut, Sebelum Melapor Selesai)

```bash
npx tsx scripts/gen-<tema>-v4.ts --theme <id> --name "<Nama>" --out data/voxel-themes/<id>.json
npx tsx scripts/audit-v4.ts data/voxel-themes/<id>.json --svg /tmp/<id>_audit.svg   # wajib 0 error
npm run balance:parity                                                               # wajib OK
node scripts/render-v4-sheet.mjs data/voxel-themes/<id>.json --out /tmp/<id>_sheet.png --yaw 35 --cols 6 --cell 220 --ss 2
```

- `scripts/audit-v4.ts` memeriksa: `assetsV4` & entries, proxy bounds, `minY ≈ 0` untuk aset darat, ukuran `wall.*`/`structure.*` vs `CONTRACT_TARGET_M`, arah `weaponR` (`+Z`), pemisahan `mountLegFL/FR/BL/BR` penunggang, kesehatan `buildV4BoundsProxy`, dan menghasilkan contact sheet SVG. **Wajib 0 error**.
- `scripts/render-v4-sheet.mjs` merender contact sheet PNG memakai shader WebGL2 & shadow map `V4MeshRenderer` (Chromium lokal; tanpa `npm install` baru). Flag berguna: `--filter <substr>`, `--ids a,b`, `--bg dark|light`, `--anim idle|walk|attack`, `--time <detik>`, `--game-res`.
- **Prosedur review visual wajib**:
  1. Buka file `.png` hasil render dengan tool pembaca gambar (vision).
  2. Bandingkan dengan prompt user / concept art bila ada.
  3. Periksa tiap kartu: tidak ada aset terpotong (crop) — terutama `structure.bridge`, `structure.resource_field`, `fauna.aerial_scout`; tidak ada part melayang/terputus; grounding menyentuh bayangan; siluet & detail utama terbaca; gaya sesuai prompt user (bukan aturan gaya hardcoded).
  4. Revisi → render ulang → buka lagi sampai masalah nyata beres; laporkan revisi secara jujur.
  5. Verifikasi audio wajib (§5): 4 slot `music` + 8 slot `sfx` terisi valid.
- Di akhir laporan, ingatkan user membuka **Tema & Benteng** untuk **Bake Semua ke Server** (rekomendasi `V4 → Voxelized (PT Voxel)`) dan **Bake Musik (.wav)**.
- Tool engine yang disediakan wajib dipakai; jangan menulis renderer/auditor/previewer sendiri. Headless Chromium hanya boleh untuk render 1 frame sekali jalan, bukan testing game terus-menerus.

---

## 8. Checklist Akhir (V4)

- [ ] `assetsV4.length === 45`, `entries.length === 45`; semua `registryId` persis `VOXEL_ASSET_REGISTRY`; `assetId` cocok; `assetKind = themeKindToGeneratorKind(def.kind)`; `gameSlot` persis registry.
- [ ] Tidak membaca/menyalin file tema, generator, helper, atau script agen lain (Clean-Room §0); hanya mengimpor helper bersama `scripts/v4/`; `src/` dan `server.ts` tidak diubah; file tema lain tidak disentuh.
- [ ] Format tema `battle2-theme-v4` lengkap: `id, name, updatedAt, assetsUpdatedAt, bakeSettings, projectiles, textConfig, factions, unitStats, music, sfx, assetsV4[], entries[]`.
- [ ] `npm run balance:parity` OK; `unitStats`, key combat `projectiles`, `textConfig` kombat & counts persis §6.
- [ ] Ukuran meter aset ber-target sesuai `CONTRACT_TARGET_M` (§2.6): `wall.*`, `structure.*`, `siege.*`, `prop.flora.*`; karakter normal `2.0 m` (kavaleri `<=2.4 m`, special `<=2.8 m`).
- [ ] `structure.main_gate` `27.6 × 16.8 × 7.0 m`, bukaan bersih `>=10 m` hingga ±`y=5 m`, pintu terbuka/direses, lantai jalur kosong; `structure.bridge` panjang X `20 m`; `structure.resource_field` `17.2 × 1.2 × 17.2 m` profil rendah.
- [ ] Orientasi: `+Z` depan/serangan, massa berat `-Z`; `weaponR` dominan `+Z`; `shieldL` busur tegak; wall/bridge/gate arah benar; `siege.heavy_artillery` elevasi ke atas, `direct_artillery` lurus `+Z`.
- [ ] Rig & animasi: `char.*`/`support.field_medic` punya `idle, walk, attack, death`; `siege.*` punya `idle` + `walk` + `attack` via `customAnimations`/`animations`; fauna `rigKind` bergerak + `walk`; flora/rumput/fx punya `idle` (nama part cocok atau custom); penunggang memisahkan `mountLegFL/FR/BL/BR`; part kanonik humanoid dipakai; `partParents` bila nama kustom.
- [ ] Grounding: `minY ≈ 0` (±0.05 m) untuk `prop.flora.*`, `prop.scatter.*`, `prop.grass.*`, `structure.*`, `wall.*`; fauna terbang memakai `rigKind` bird_flying/`flying: true` dan dikecualikan (`v4IsFloating`); semua memakai `measureV4Bounds`/`fitAndGround` (bukan hitungan sendiri).
- [ ] `tube` radius ujung `>= 0.035 m`; `opacity`/`dither` valid; `voxelScale` reasonable; `vec3` meter konsisten.
- [ ] `npx tsx scripts/audit-v4.ts ... --svg /tmp/...` hasil **0 error**; contact sheet PNG dirender dan diperiksa (tidak crop/melayang, sesuai prompt); audio 4+8 slot valid.
- [ ] `_meta.json` diupdate dengan `activeThemeId` baru tanpa menghapus field lama; scratch `/tmp` dibersihkan; generator reusable disimpan di `scripts/`.
- [ ] Minta user klik **Bake Semua ke Server** (`V4 → Voxelized`) dan **Bake Musik (.wav)** di **Tema & Benteng**.
