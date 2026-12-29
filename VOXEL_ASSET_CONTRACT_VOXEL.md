# Battle2 Asset Contract — Format Voxel (45 Aset)

Kontrak resmi untuk membuat tema aset **Battle2** dengan **data format Voxel JSON** (45 aset generik registry). Kontrak terpisah untuk format **V4 mesh** ada di [`VOXEL_ASSET_CONTRACT_V4.md`](./VOXEL_ASSET_CONTRACT_V4.md). File asli `VOXEL_ASSET_CONTRACT.md` tidak diubah.

- Pilih **satu** format sesuai permintaan user; jangan mencampur data voxel dan V4 dalam satu tema. Jika user tidak menyebut format, ikuti preferensi repo: pilih kontrak V4.
- Kontrak ini hanya mengikat **format data, ukuran, orientasi, clip animasi, grounding, dan validasi**. Bentuk, siluet, proporsi bagian, detail, palet warna, dan gaya era **sepenuhnya ditentukan oleh agen berdasarkan prompt user/tema**. Tidak ada resep bentuk wajib di sini.

---

## 0. Aturan Clean-Room (WAJIB — Dilarang Mencontek Agen Lain)

> [!CAUTION]
> Tujuan aturan ini: tema harus punya gaya modeling orisinal sesuai prompt user, bukan turunan karya agen/tema lain.

**DILARANG membuka, membaca, meng-grep/glob, meng-inspect, menyalin, atau menjadikan referensi:**
- File tema lain di `data/voxel-themes/` (`*.json`, `*.atlas.json`, `*.atlas.png`, `*.atlas.depth.png`, `*.wav`, preview/contact-sheet tema lain). Satu-satunya pengecualian di folder itu: `_meta.json` untuk update `activeThemeId`.
- Script/helper hasil kerja agen lain: semua `scripts/gen-*.ts` lain, semua folder tema di `scripts/` (folder `*-v4/` selain `scripts/v4/`), atau file scratch/tmp agen lain. Jangan memakai script tema lain sebagai contoh struktur.
- Riwayat git untuk mengintip tema/script lain (`git log`, `git show`, `git diff`, `git checkout` file tema/script lain).
- Fungsi sampel/preset/builder bawaan engine (`buildAssetById`, `buildPropSample`, `buildSampleCharacter`, `buildCavalrySample`, `buildStructureSample`, dan sejenisnya) — **jangan dipanggil atau disalin**.
- `src/` tidak perlu dibaca; kontrak ini sudah cukup. Impor hanya API yang diizinkan di bawah.

**Yang diizinkan:**
- Menulis generator baru dari nol berdasarkan kontrak ini + prompt user.
- Mengimpor **hanya**:
  - `VOXEL_ASSET_REGISTRY`, `themeKindToGeneratorKind` dari `src/data/voxelAssetRegistry.ts`
  - `repairCharacter`, `validateCharacter` dari `src/engine/voxel.ts`
- Membaca `data/voxel-themes/_meta.json` (untuk update `activeThemeId` sambil mempertahankan field lain) dan file output tema Anda sendiri.
- Jika user **secara eksplisit** meminta revisi sebuah tema yang sudah ada, Anda boleh membaca **hanya** file tema target itu; tetap dilarang membaca generator/tema lain.
- Menjalankan tool engine (preview/audit/render/parity/bake) tanpa membaca source code-nya.
- Semua keputusan bentuk/warna/detail harus berasal dari prompt user, bukan dari file agen lain.

---

## 1. Sistem Koordinat, Skala & Orientasi

- **Skala fisik**: `1 voxel = 0.1 meter (10 cm)` untuk semua kategori.
- **Tinggi target**: `def.maxHeight` adalah target normal, bukan hard limit. Karakter normal `<= 20` voxel; kavaleri/mount `<= 24`; slot special/hero `<= 28`; raksasa/titan/bos/mount besar **boleh melebihi** target (susun bertingkat lewat beberapa part). Batas keras hanya ukuran per part (`<= 28` karakter, `<= 200` prop) dan `offset`/`pivot` dalam rentang clamp (lihat §2.5).
- **Koordinat**: right-handed, **Y-up**:
  - `+X` = kiri karakter / arah memanjang `wall_h`, `structure.main_gate`, `structure.bridge`, `wall.barricade`
  - `-X` = kanan karakter
  - `+Y` = atas (`y = 0` permukaan tanah)
  - `+Z` = depan (wajah karakter, pintu bangunan, laras/ujung lontar senjata, arah hadap unit)
- **Aturan arah serangan vs massa (WAJIB)**:
  1. `+Z` adalah arah moncong/ujung lontar/keluarnya proyektil; semua elemen menyerang menghadap `+Z`.
  2. `-Z` adalah arah massa berat (pemberat, bak amunisi, penyeimbang). Massa terbesar model tidak boleh berada di depan.
  3. **Uji siluet**: dari samping (`yaw 90°`), arah tembak model harus langsung terbaca. Jika massa terbesar justru di depan tanpa pemberat di belakang, orientasi model salah — perbaiki sebelum bake.
  4. Mesin lengan (ketapel/manjanik/trebuchet): lengan panjang + proyektil mengarah `+Z`; ekor/pemberat di `-Z`. Animasi `attack` mengayunkan ujung `+Z` ke atas-belakang saat rilis.
- **Atribut opsional `flipFacing180?: boolean`** pada VoxelCharacter: membalik arah hadap 180° saat render tanpa mengubah data voxel. Semua jalur render (bake Canvas2D, path tracer, preview editor) mematuhi flag ini. Pakai hanya bila arah tampil terbalik; jika sudah benar, hilangkan field-nya.
- **Aturan orientasi baking**:
  - `wall.perimeter_h` (`wall_h`), `wall.barricade`, `structure.main_gate`, `structure.bridge`: **wajib memanjang di sumbu X** (`sx > sz`), muka menghadap `+Z`.
  - `wall.perimeter_v` (`wall_v`): **wajib memanjang di sumbu Z** (`sz > sx`), muka menghadap `+X`. Jangan membuat `wall_v` memanjang di X.
  - `wall.corner_bastion` (`wall_corner`): **L-junction** yang menyambung ke **+X** dan **+Z** sekaligus, menyatu di menara sudut. Bentuk sambungan harus rapat ke modul dinding di kedua arah; detail di luar kebutuhan sambungan bebas sesuai prompt.

---

## 2. Format Data Voxel

### 2.1 Primitif `ops` (token-efisien; dievaluasi berurutan)

Gunakan format `ops` (primitif 3D lokal `[0..sx-1, 0..sy-1, 0..sz-1]`) + `animPreset`; **jangan menulis array `layers` string mentah**.

- `["box", x0, y0, z0, x1, y1, z1, "k"]` — balok solid inklusif
- `["ellip", cx, cy, cz, rx, ry, rz, "k"]` — elipsoid
- `["cyl", cx, y0, cz, rBot, rTop, y1, "k"]` — silinder/kerucut sepanjang Y
- `["line", x0, y0, z0, x1, y1, z1, "k", r?, shape?]` — tabung lurus; `shape`: `"circle"` (default) atau `"box"`/`"square"`/`"cube"`/`"kotak"`/`"b"`
- `["polyline", "circle"|"box", [[x,y,z,r,"k"], ...]]` atau `["polyline", n, x0,y0,z0,r0,"k0", ..., shape?]` — garis bersambung multi-titik, radius terinterpolasi, warna per segmen
- `["pt", x, y, z, "k"]` — 1 voxel detail

`"k"` adalah **1 huruf key palet** di `palette`; `"0"` selalu berarti kosong/melubangi. Op belakangan menimpa voxel sebelumnya.

### 2.2 Clip Animasi Wajib & Pemetaan Engine

Engine **tidak** memiliki clip bernama `"run"`. Nama clip yang dibaca baker/validator:

| Kategori (`kind`) | Clip wajib | Pemetaan ke atlas game | Catatan |
| --- | --- | --- | --- |
| `character` (9 unit) | `rest`, `move`, `attack`, `death` | `move` → game `move` (berbaris), `rest` → `rest` (diam), `attack` → `attack`, `death` → `death` | `move` wajib benar-benar menggerakkan kaki/tangan/part gerak; game merender 8 arah. Nama lama `idle`(diam)/`walk`(jalan) masih diterima sebagai alias. |
| `siege` | `idle`, `attack` | `idle` → `idle`, `attack` → `attack` | `siege.heavy_artillery` = artileri tidak langsung; `siege.direct_artillery` = artileri tembak lurus. |
| `support.field_medic` | `rest`, `move`, `attack`, `death` | `attack` = aksi heal | **Wajib humanoid** (bukan kendaraan/bangunan); target tinggi ~20 voxel. `move` wajib ada meski validator prop hanya mengecek `idle`. |
| `tree` (6 rumpun) | `idle` | 8 frame dari `idle` → `tree_<v>_0..7` | Track `idle` wajib non-kosong dan menggerakkan bagian flora (ayunan angin). |
| `grass` (2 rumput) | `idle` | Frame `idle` → `scatter_grass_*` | Track non-kosong; gerakan ringan. |
| `structure` (11 bangunan) | `idle` | Frame 0 `idle` × 4 arah | Boleh statis; part yang harus bergerak (banner/smoke/waterwheel/fire) diberi track. |
| `wall` (4), `rock` (3) | `idle` (statis boleh) | Frame 0 `idle` | Sertakan `idle` default agar aman di validator. |
| `fauna` (5 fauna) | `rest` + `move` | 6 frame × 8 arah; baker memutar `move` (fallback `rest`) | `move` wajib menggerakkan langkah/hop/kepak (bukan ayunan diam). Nama lama `idle`/`walk` diterima sebagai alias. |
| `prop.rock.*` (5 batu) | `idle` statis | `scatter_rock_*` | Batu statis (kecil, gugusan, besar, pipih, tegak). |

Catatan engine:
- Semua aset `assetKind: "prop"` (termasuk `wall`/`rock`) wajib memiliki `animations.idle` dengan minimal satu track (statis 2-frame `[[0,[0,0,0]],[1,[0,0,0]]]` boleh).
- Unit ranged dihitung jarak efektifnya oleh engine; `stats.range` hanya plafon. `stats.turnRadius`/`footprint` bukan bagian data aset (diatur engine/stat tema).
- Resolusi atlas: bangunan & tembok dibake 0.5× ppv; unit/siege/fauna/flora resolusi penuh. Rect manifest menyimpan `ppv` sumber.

### 2.3 Hirarki Bone, `parent`, `rig`, dan `animPreset`

- **FK parent-child**: part dapat punya `"parent": "namaPartParent"` (`""` / `"none"` = root). Secara default part kanonik karakter punya relasi bawaan:
  - `pelvis` → `torso` → `head`, `armL`, `armR`, `backpack`, `cape`, `sashimono`, `flag`
  - `armR` → `weaponR`, `armL` → `shieldL`, `pelvis` → `legL`, `legR`
  - Kavaleri/mount: `horseBody` → `horseNeck` → `horseHead`, dan `horseBody` → `pelvis`, `horseTail`/`tail`, `horseLegFL/FR/BL/BR` (atau `legFL/FR/BL/BR`)
- Part prop/kendaraan/kustom boleh memakai `"parent"` sendiri (mis. `turret` → `gunBarrel`, `counterweight`, `arm`, `sling`).
- Tulis `"rig": "fk"` **dan** `"parent"` eksplisit pada tiap part untuk aset beranimasi (`character`, `siege`, `fauna`) yang animasinya ditulis manual. Jika keduanya tidak ada, engine memakai mode *legacy flat* (track anak tidak mewarisi rotasi parent dengan benar). Nama part humanoid wajib kanonik (`pelvis, torso, head, armL, armR, legL, legR`; boleh ditambah `weaponR`, `shieldL`, `backpack`, `cape`, `flag`, dll.). Nama custom hanya untuk prop/siege.
- `"parent"` dan `"pivot"`:
  - `pivot` adalah **koordinat dunia (world voxel coords)**, bukan lokal terhadap `offset`. Untuk part yang berayun/berengsel (banner, smoke, canopy, lengan artileri), taruh `pivot` di titik engsel part. Jika `pivot` `[0,0,0]`, rotasi mengayun di origin dunia dan bagian bisa bergeser jauh.
  - `offset` part adalah posisi absolut di ruang root/world meski punya `parent`; `parent` hanya untuk pewarisan animasi FK. Bbox total dihitung dari `min(offset)` dan `max(offset + size)`.
- **`animPreset` yang dikenali**:
  - `"humanoid_melee"`, `"humanoid_caster"` (alias `*mage*`) → membangkitkan 4 klip FK wajib (`rest`, `move` 5-keyframe, `attack`, `death`). Untuk pasukan berkuda/kendaraan dengan part tambahan, pastikan part gerak tambahan punya track pada clip terkait (boleh override `animations`).
  - `"prop_sway"` / `"sway"` → membangkitkan `idle` ayunan 5-keyframe pada part yang namanya cocok `/canopy|leaf|leaves|foliage|banner|flag|smoke|flame/i`; jika tidak ada yang cocok, memakai part terakhir. Untuk flora/part kustom, tulis `animations.idle` eksplisit atau beri nama part yang cocok.
  - `animations` eksplisit **menimpa** klip preset dengan nama sama; klip preset lain tetap ada.
  - `rig` hanya otomatis `"fk"` bila `animPreset` ada, `animations` tidak ditulis, dan `assetKind === "character"`. Jika menulis `animations` eksplisit, tulis `"rig": "fk"` sendiri.

### 2.4 `lights` (opsional, untuk api/lentera/efek bercahaya)

```json
"lights": { "j": { "glow": 1.5, "blink": [3, 1] } }
```

- Key `lights` adalah **1 huruf key palet**. Nilai `{ "glow"?: number, "blink"?: [onFrames, offFrames] }`.
- **Jebakan repair**: `repairCharacter()` hanya mempertahankan `name`, `rig`, `palette`, `parts`, `animations`; field `lights` **dibuang**. Setelah `repairCharacter`, builder wajib menempelkan ulang `if (raw.lights) character.lights = raw.lights;` sebelum `validateCharacter` dan sebelum ditulis ke JSON tema.

### 2.5 Semantik `ops`, Batas Ukuran, Repair & Validator (Lengkap — Tidak Perlu Baca Engine)

**1. Batas ukuran & koordinat part (`repairCharacter`)**
- `size: [sx,sy,sz]` dibulatkan & di-clamp: `1..200` untuk `assetKind: "prop"` (semua selain `character`), `1..28` untuk `assetKind: "character"`.
- `pivot` dan `offset`: clamp `-200..200` (prop) / `-48..48` (character).
- Koordinat `ops` di luar `[0..sx-1, 0..sy-1, 0..sz-1]` dipotong diam-diam (tidak error). Pastikan ops di dalam bounding part.
- `sy` wajib sama dengan jumlah layer; `ops` dikompilasi ulang menjadi layer bottom-up (`layers[0]` = `y=0`).
- Key palet yang tidak ada di `palette` diganti otomatis ke key fallback (`"1"` atau key pertama). `"0"` selalu kosong dan **tidak boleh** ada di `palette`.
- `repairCharacter` membuat part humanoid wajib yang hilang dan klip wajib yang hilang (kosong) — aset tetap "valid" tapi jelek. Kontrak tetap mewajibkan part & animasi lengkap.

**2. Evaluasi `ops` (berurutan; op belakangan menimpa voxel sebelumnya; `"0"` = melubangi)**
- `box`: balok inklusif; koordinat boleh terbalik (`x0 > x1` ditukar otomatis).
- `ellip`: voxel masuk bila `((x-cx)/rx)² + ((y-cy)/ry)² + ((z-cz)/rz)² <= 1.05`; radius minimum 0.5.
- `cyl`: sepanjang Y; radius interpolasi linear `rBot` di `y0` ke `rTop` di `y1`; memakai `x²+z² <= r²+0.25`.
- `line`: tabung lurus antar 2 titik; `r` default `0` (1 voxel); `shape` default circle, opsi box.
- `polyline`: dua bentuk didukung (objek bernama shape + array `[x,y,z,r,"k"]`/`[x,y,z,"k"]`, atau format datar berawalan jumlah titik); segmen memakai interpolasi radius, warna segmen = warna titik awal (`t<0.5` pakai `k0`, sisanya `k1`); 1 titik digambar sebagai 1 titik bertabung.
- `pt`: 1 voxel.
- Op tidak dikenal/format salah diabaikan diam-diam — cek panjang argumen.

**3. Sanitasi animasi eksplisit**
- Keyframe `[timeRatio, [rx,ry,rz]]` atau `[timeRatio, [rx,ry,rz], [dx,dy,dz]]`.
- `timeRatio` di-clamp `0..1`; rotasi **derajat** di-clamp `-360..360`; posisi `-48..48`; keyframe diurutkan berdasarkan waktu.
- `duration` di-clamp `0.05..30`; `loop` default `true` kecuali nama klip `attack`/`death` (default `false`).
- Track untuk nama part yang tidak ada tidak error tetapi tidak berguna.

**4. Validasi (`validateCharacter(character, assetKind)`)**
- `assetKind = themeKindToGeneratorKind(def.kind)` → `"character"` hanya untuk `kind === "character"`; lainnya → `"prop"`.
- Error yang menggagalkan aset:
  - palette kosong / nilai bukan `#RRGGBB` (6 digit hex);
  - `parts` hilang/kosong (prop minimal 1 part; character wajib punya `pelvis, torso, head, armL, armR, legL, legR`);
  - `size` bukan 3 integer positif;
  - `layers.length !== sy` atau panjang string layer `!== sx*sz`;
  - ada karakter layer yang tidak ada di palette dan bukan `"0"`;
  - `animations.rest/move/attack/death` hilang untuk `assetKind: "character"` (alias lama `walk`→`move`, `idle`→`rest` dihitung), atau `animations.idle` hilang untuk `assetKind: "prop"`.
- Warning (tidak menggagalkan): klip ada tetapi `tracks` kosong, palet `"0"` ada, `armL`/`armR` beda ukuran.
- Tinggi total dihitung script builder: `height = max(offset[1] + size[1])` atas semua part. Jika `height > def.maxHeight`, cetak **warning** (bukan gagal; titan/raksasa/mount besar diizinkan).
- `validateCharacter` mengembalikan `{ errors, warnings, height }`.

**5. Batas praktis per kategori**
- `character`: tiap part `<= 28` voxel, `offset/pivot` dalam `±48`, tinggi normal `<= 20` (kavaleri/medic `<= 24`, special `<= 28`); boleh lebih untuk titan/raksasa/mount besar lewat beberapa part bertingkat.
- `prop`: satu part `<= 200` voxel per sumbu. Aset besar (`structure.main_gate` lebar 276) **wajib dipecah menjadi beberapa part** yang saling menempel; total bentang dihitung dari `offset + size` tiap part. Pastikan seluruh bentang berada dalam clamp `offset` `-200..200`.

### 2.6 Format Animasi Eksplisit (`VoxelAnimClip`)

Setiap klip pada `character.animations`:

```json
{
  "rest":   { "duration": 1.8, "loop": true,  "tracks": { "armR": [[0,[0,0,0]],[0.5,[2,0,0]],[1,[0,0,0]]] } },
  "move":   { "duration": 0.8, "loop": true,  "tracks": { "legL": [[0,[24,0,0]],[0.5,[-24,0,0]],[1,[24,0,0]]], "legR": [[0,[-24,0,0]],[0.5,[24,0,0]],[1,[-24,0,0]]] } },
  "attack": { "duration": 0.9, "loop": false, "tracks": { "armR": [[0,[0,0,0]],[0.25,[-20,0,0]],[0.55,[55,0,0]],[1,[0,0,0]]] } }
}
```

`timeRatio`: `0..1`; rotasi `[rx,ry,rz]` dalam **derajat**; `posOffset` `[dx,dy,dz]` opsional dalam satuan voxel.

### 2.7 Format Batch Output (Single-Call / Multi-Asset JSON)

Jika AI menghasilkan banyak aset sekaligus, kembalikan **RAW JSON** tema berikut (setiap entry otomatis dikompilasi `repairCharacter`):

```json
{
  "id": "nama_tema_snake_case",
  "name": "Nama Tema Tampilan",
  "sharedPalette": {
    "1": "#808080", "2": "#606060", "3": "#A0A0A0"
  },
  "entries": [
    {
      "registryId": "wall.perimeter_h",
      "character": {
        "name": "wall.perimeter_h",
        "animPreset": "prop_sway",
        "parts": {
          "wall": {
            "size": [164, 74, 32],
            "pivot": [0, 0, 0],
            "offset": [-82, 0, -16],
            "ops": [["box", 0, 0, 0, 163, 57, 31, "1"]]
          }
        }
      }
    }
  ]
}
```

- Jika `character.palette` tidak ditulis per entry, script import menyuntikkan `sharedPalette` ke setiap entry.
- `music` dan `sfx` ada di level tema (field sejajar `entries`), bukan per entry — lihat §5.

---

## 3. Daftar 45 Aset Wajib (`VOXEL_ASSET_REGISTRY`)

> Bentuk, proporsi, detail, perlengkapan, dan gaya visual mengikuti prompt user/tema. Kolom di bawah hanya spesifikasi registry, ukuran/orientasi, dan clip animasi.

### 3.1 Pasukan & Unit Bergerak (`kind: "character"`) — Clip: `rest, move, attack, death`

> **Kontrak animasi (Des 2026):** nama klip karakter adalah `rest` (berdiri diam), `move` (jalan/berbaris), `attack`, `death`. Nama lama `idle`(=diam) dan `walk`(=jalan) MASIH DITERIMA loader/baker sebagai alias, tapi penulis aset baru wajib memakai `rest`/`move`. (Prop, tree, grass, structure, wall, rock tetap memakai klip `idle` — kontrak prop tidak berubah.)

Part humanoid kanonik wajib: `pelvis, torso, head, armL, armR, legL, legR` (tambahan `weaponR`/`shieldL`/`backpack`/`cape`/`flag` sesuai desain). Peralatan mengikuti era dari prompt. Rig bersenjata: senjata adalah part sendiri (`weaponR`/`shieldL`) agar animasi dapat bergerak.

| `registryId` | `gameSlot` | `maxH` normal | Peran generik (bebas gaya sesuai prompt) |
| --- | --- | :---: | --- |
| `char.melee` | `unit:spearman` | 20 | Penyerang jarak dekat |
| `char.guard` | `unit:shieldman` | 20 | Garda depan defensif/perisai |
| `char.heavy_melee` | `unit:halberdier` | 20 | Penyerbu berat anti-zirah |
| `char.ranged` | `unit:archer` | 20 | Penyerang jarak jauh standar |
| `char.precision_ranged` | `unit:crossbowman` | 20 | Penembak jitu penembus zirah |
| `char.explosive_ranged` | `unit:fire_archer` | 20 | Spesialis ledak/api |
| `char.special_ranged` | `unit:special_unit` | 28 | Unit spesial/bos/jendral/raja/champion |
| `char.fast_assault` | `unit:heavy_cavalry` | 24 | Unit serbu cepat (hewan tunggangan/kendaraan/mech) |
| `char.mobile_skirmisher` | `unit:horse_archer` | 24 | Skirmisher bergerak cepat (tunggangan/kendaraan) |

Catatan animasi wajib (§2.4): aset bergerak (`character`, `fauna`, `siege`, `vehicle`) WAJIB punya `customAnimations`/`animations` eksplisit — nama part di track HARUS ada di `parts[]` model. Validator battleforge menolak keras aset tanpa klip lengkap; dilarang mengandalkan preset `rigKind`.

Catatan hirarki senjata: `weaponR` wajib menjadi anak rantai tangan (`weaponR` → part tangan → lengan → torso) via `partParents`. Bila memakai nama part non-kanonik (mis. `rightForearm`, `rightHand`), deklarasikan SELURUH rantai — senjata yang tidak terhubung tidak akan ikut ayunan tangan.

Catatan mounted/vehicle: jika memakai hewan tunggangan, gunakan nama part kanonik `horseBody`, `horseNeck`, `horseHead`, `horseTail`/`tail`, `horseLegFL/FR/BL/BR` (atau `legFL/FR/BL/BR`) dan pastikan kaki hewan bergerak di `move`/`death`. Jika memakai kendaraan/mech, nama part bebas untuk prop/siege; pastikan semua part gerak punya track.

### 3.2 Artileri & Unit Medis (`kind: "siege"`)

| `registryId` | `gameSlot` | Ukuran referensi `[sx,sy,sz]` | `maxH` | Clip wajib | Spesifikasi fungsional |
| --- | --- | --- | :---: | --- | --- |
| `siege.heavy_artillery` | `siege:heavy_artillery` | `~[40, 40..65, 56]` | 96 | `idle`, `attack` | Artileri tidak langsung; moncong/lengan berorientasi ke atas-depan (`+Z`, elevasi tinggi) karena lintasan parabolik; massa/pemberat berat di `-Z`; animasi `attack` mengayun melepas ke `+Z`. |
| `siege.direct_artillery` | `siege:direct_artillery` | `~[40, 24, 50]` | 40 | `idle`, `attack` | Artileri tembak lurus; laras/panah mengarah lurus `+Z`; massa/bak amunisi di `-Z`; animasi `attack` recoil/tembak. |
| `support.field_medic` | `siege:field_medic` | `~[10, 20, 10]` | 24 | `rest`, `move`, `attack`, `death` | **Wajib humanoid** (bukan kendaraan/bangunan), tinggi ~20 voxel; `attack` = aksi heal; perlengkapan medis sesuai prompt (boleh memakai `lights`). |

### 3.3 Tembok & Gerbang Benteng (ukuran & orientasi wajib)

| `registryId` | `gameSlot` | Ukuran **wajib** `[sx,sy,sz]` | `offset` **wajib** | Sumbu panjang / syarat | `maxH` | Clip |
| --- | --- | --- | --- | --- | :---: | --- |
| `wall.perimeter_h` | `structure:wall_h` | `[164, 74, 32]` | `[-82, 0, -16]` | **X**, muka `+Z`, menyambung ke modul tetangga | 88 | `idle` (statis boleh) |
| `wall.perimeter_v` | `structure:wall_v` | `[32, 74, 164]` | `[-16, 0, -82]` | **Z**, muka `+X`, padanan rotasi `wall.perimeter_h` | 88 | `idle` (statis boleh) |
| `wall.corner_bastion` | `structure:wall_corner` | `[104, 78, 104]` | `[-24, 0, -24]` | **L (+X & +Z)**: menara sudut `[0..47, 0..77, 0..47]`; sayap `+X` `(x=24..103, z=8..39)`; sayap `+Z` `(x=8..39, z=24..103)` — agar rapat ke modul dinding | 88 | `idle` (statis boleh) |
| `wall.barricade` | `structure:palisade` | `[128, 54, 22]` | `[-64, 0, -11]` | **X**, barikade pertahanan sesuai tema | 64 | `idle` (statis boleh) |

### 3.4 Bangunan & Infrastruktur (`kind: "structure"`) — Clip: `idle`

| `registryId` | `gameSlot` | Ukuran target `[sx,sy,sz]` | `offset` target | `maxH` | Peran fungsional (gaya/bentuk bebas sesuai prompt) |
| --- | --- | --- | --- | :---: | --- |
| `structure.defense_tower` | `structure:watchtower` | `[100, 160, 100]` | `[-50, 0, -50]` | 175 | Menara pengawas/pertahanan; lebih tinggi dari tembok (`74`) |
| `structure.bridge` | `structure:bridge` | **`[200, 34, 96]`** | `[-100, 0, -48]` | 72 | Jembatan melintasi parit; **wajib memanjang 200 voxel di sumbu X** |
| `structure.resource_field` | `structure:rice_paddy` | **`~[172, 12, 172]`** | `[-86, 0, -86]` | 24 | Area produksi *Goods*; **profil rendah/datar mengikuti terrain** (tidak bertingkat tinggi); bentuk & isi bebas sesuai prompt |
| `structure.command_hq` | `structure:palace` | `[184, 178, 144]` | `[-92, 0, -72]` | 195 | Markas komando / bangunan utama |
| `structure.quarters` | `structure:house` | `[92, 76, 84]` | `[-46, 0, -42]` | 100 | Permukiman/hunian sipil |
| `structure.barracks` | `structure:barracks` | `[126, 96, 88]` | `[-63, 0, -44]` | 120 | Barak/pelatihan pasukan |
| `structure.supply_depot` | `structure:granary` | `[96, 102, 96]` | `[-48, 0, -48]` | 118 | Gudang logistik *Goods* |
| `structure.workshop` | `structure:forge` | `[108, 112, 90]` | `[-54, 0, -45]` | 125 | Bengkel senjata / pabrik alat |
| `structure.trade_post` | `structure:market` | `[104, 74, 82]` | `[-52, 0, -41]` | 88 | Pos perdagangan / pasar |
| `structure.forward_post` | `structure:camp` | `[112, 94, 94]` | `[-56, 0, -47]` | 110 | Pos terdepan / kamp lapangan |
| `structure.main_gate` | `structure:gatehouse` | **`[276, 168, 70]`** | **`[-138, 0, -35]`** | 185 | Gerbang utama benteng; lihat syarat khusus di bawah |

**Syarat fungsional `structure.main_gate` (WAJIB):**
- Total bentang X `276` (`-138..+138`), bbox total `[276,168,70]`. Karena `maxPartSize` prop = 200, pecah menjadi beberapa part yang saling menempel (jangan satu part `[276,...]`).
- **Bukaan jalan bersih ≥ `100` voxel** dari lantai hingga ±`y=50`; badan gerbang/wing/bastion tidak boleh menyempitkan bukaan. Bastion/part samping ditempatkan di luar jalur bukaan.
- **Pintu selalu terbuka** dan masuk relung dinding; jangan menutup jalur.
- **Lantai jalur dibiarkan terbuka/kosong** (tanpa slab/paving/daun pintu di tengah bukaan) agar terrain game terlihat alami.
- Dinding gerbang mengunci rapat ke modul tembok 164-voxel di kiri/kanan.
- Bentuk arsitektur, ornamen, dan bagian atas bebas sesuai prompt.

### 3.5 Flora, Alam, Fauna & FX

| `registryId` | `kind` | `gameSlot` | Ukuran target | `maxH` | Clip wajib | Catatan fungsional |
| --- | --- | --- | --- | :---: | --- | --- |
| `prop.flora.tall` | `tree` | `tree:0` | `~[56, 68, 56]` | 96 | `idle` | Rumpun flora tinggi; bentuk sesuai prompt |
| `prop.flora.bloom` | `tree` | `tree:1` | `~[56, 68, 56]` | 96 | `idle` | Rumpun flora berbunga/oasis; bentuk sesuai prompt |
| `prop.flora.canopy` | `tree` | `tree:2` | `~[56, 68, 56]` | 96 | `idle` | Rumpun flora berkanopi lebar; bentuk sesuai prompt |
| `prop.flora.dry` | `tree` | `tree:3` | `~[56, 60, 56]` | 96 | `idle` | Rumpun flora kering/meranggas; bentuk sesuai prompt |
| `prop.flora.spreading` | `tree` | `tree:4` | `~[56, 68, 56]` | 96 | `idle` | Rumpun flora menyebar/sulur; bentuk sesuai prompt |
| `prop.flora.stalks` | `tree` | `tree:5` | `~[48, 64, 48]` | 96 | `idle` | Rumpun batang tinggi beruas; bentuk sesuai prompt |
| `prop.grass.tuft` | `grass` | `scatter:grass_tuft` | `~[8, 7, 8]` | 8 | `idle` | Penutup tanah kecil |
| `prop.grass.tall` | `grass` | `scatter:grass_tall` | `~[8, 10, 8]` | 10 | `idle` | Semak/rumput tinggi |
| `prop.rock.small` | `rock` | `scatter:rock_small` | `~[8, 6, 8]` | 8 | `idle` | Batu kecil |
| `prop.rock.cluster` | `rock` | `scatter:rock_cluster` | `~[12, 10, 12]` | 12 | `idle` | Gugusan batu |
| `prop.rock.boulder` | `rock` | `scatter:rock_boulder` | `~[18, 16, 18]` | 18 | `idle` | Batu besar |
| `fauna.ambient_ground` | `rock` | `scatter:fauna_crawler` | `~[10, 10, 14]` | 12 | `rest`, `move` | Makhluk darat kecil sesuai era |
| `fauna.aerial_scout` | `rock` | `scatter:fauna_drone` | `~[10, 16, 14]` | 16 | `rest`, `move` | Pengintai udara/terbang sesuai era |
| `fauna.critter_small` | `rock` | `scatter:fauna_lizard` | `~[10, 6, 14]` | 8 | `rest`, `move` | Reptil/makhluk kecil |
| `fauna.herbivore_med` | `rock` | `scatter:fauna_deer` | `~[10, 16, 14]` | 16 | `rest`, `move` | Fauna darat sedang sesuai era |
| `fauna.bird_small` | `rock` | `scatter:fauna_junglefowl` | `~[10, 10, 14]` | 10 | `rest`, `move` | Burung/unggas sesuai era |
| `prop.rock.slab` | `rock` | `scatter:rock_slab` | `~[10, 5, 10]` | 8 | `idle` statis | Batu pipih/datar |
| `prop.rock.spire` | `rock` | `scatter:rock_spire` | `~[9, 15, 9]` | 16 | `idle` statis | Batu tegak/monolit |

Catatan fauna: `walk` wajib menggerakkan part/body (langkah kaki bergantian untuk multi-part, atau hop/bob/gerak badan/kepak untuk satu part) — bukan track kosong/ayunan diam. Nama part fauna bebas (prop), tidak diwajibkan rig humanoid.

---

## 4. Lokasi File, Penamaan & Struktur Tema Voxel

### 4.1 Penamaan & File

- **Root project**: `/home/ryan/git/game/battle2` (tema di `data/voxel-themes/`).
- **Aturan `theme_id`**: regex `^[a-z0-9][a-z0-9_-]{0,47}$` (huruf kecil/angka/`-`/`_`, panjang 1..48, bukan `_meta`).
- **ID registry kanonik wajib**: pakai `registryId` persis dari `VOXEL_ASSET_REGISTRY` (§3); jangan memakai alias legacy (`char.spearman`, `fauna.deer`, `structure.gate.stone`, dll.).

| File | Wajib / Opsional | Keterangan |
| --- | --- | --- |
| `data/voxel-themes/<theme_id>.json` | **WAJIB dibuat** | File tema utama: `{ id, name, updatedAt, projectiles?, textConfig?, bakeSettings?, factions?, terrainPalette?, uiTheme?, unitStats?, music?, sfx?, entries[45] }`. |
| `data/voxel-themes/_meta.json` | **WAJIB diupdate** | Set `activeThemeId = "<theme_id>"` sambil mempertahankan field lain (`defaultBakeSettings`, `defaultUpdatedAt`, dst.). |
| `data/voxel-themes/<theme_id>.atlas.png` & `.atlas.json` | **JANGAN dibuat manual** | Digenerate UI game saat user klik **Bake Semua ke Server** / endpoint `PUT /api/voxel-themes/:id/atlas`. |
| Generator | Boleh scratch `/tmp/` atau `scripts/gen-<tema>.ts` | Hapus scratch di `/tmp` setelah selesai. Jangan ubah `src/` atau `server.ts`. Jangan menyentuh file tema lain. |

### 4.2 Struktur Entry Tema

```json
{
  "id": "<theme_id>",
  "name": "<Nama Tema>",
  "updatedAt": 1797439000000,
  "entries": [
    {
      "id": "<theme_id>_<def.id dengan . jadi _>",
      "name": "<def.label.en> (<Nama Tema>)",
      "at": 1797439000000,
      "character": { "...hasil kompilasi repairCharacter..." },
      "assetKind": "character | prop",
      "themeId": "<theme_id>",
      "registryId": "char.melee",
      "gameSlot": { "kind": "unit", "id": "spearman" }
    }
  ]
}
```

- `entries.length` wajib `45`; semua `registryId` unik dan persis dari registry.
- `assetKind = themeKindToGeneratorKind(def.kind)` (`character` hanya untuk `char.*`; lainnya `prop`).
- `gameSlot` diambil persis dari `VOXEL_ASSET_REGISTRY`.

### 4.3 Field Metadata Tema

#### `bakeSettings` (opsional, direkomendasikan)
Dipakai saat bake sprite/bayangan dan render matahari terrain. Field & rentang:
- `sunIntensity` `0..2.0` (default 1.0), `ambientIntensity` `0..2.0` (default 1.0)
- `sunAzimuth` `0..360°` (default 151), `sunElevation` `15..85°` (default 58)
- `aoRays` `0..16` (default 5)
- `maxSupersample` `1..4` (default 3; `1` tercepat), `sharpen` boolean (default false), `gamma` `0.5..2.2` (default 1.0)
- `ruinHeightRatio` `0.12..0.75` (default 0.34), `wallRuinHeightRatio` `0.08..0.60` (default 0.22), `ruinSpread` `0.05..0.40` (default 0.16), `ruinScorch` `0..1` (default 0.35)
- `floraCropVox` `0..8` (default 2) — jumlah lapisan voxel terbawah flora besar yang dibuang saat voxelisasi V4; `0` = tidak crop.

#### `projectiles` (disarankan)
Key unit: `archer, crossbowman, fire_archer, special_unit, horse_archer, direct_artillery, heavy_artillery, laser_rifle` (ikuti key `UnitTypeId` yang berlaku).
- **Key combat wajib sama dengan §6.2**: `speed`, `weight`, `areaRadius`, `blendMode`.
- **Key visual bebas per tema**: `shape` (`"line" | "ball" | "box"`, juga `"garis"|"bola"|"kotak"`), `length`, `color` `[r,g,b,a]` (0..1 atau 0..255), `size`, `trail`, `impactFx` (opsional).
- `blendMode`: `"additive"` (menyala) atau `"normal"`.
- `speed` m/s: engine menghitung sudut luncur; `>= 180 m/s` (senapan/laser/railgun) otomatis lurus mendatar tanpa melengkung.
- `weight` kg (`0` untuk energi tanpa massa); `areaRadius` `0` = single target, `>0` = splash AoE.

#### `textConfig` (disarankan)
Field label/teks bebas mengikuti tema: `commanderName`, `commanderSubtitle`, `playerFactionTag`, `enemyFactionTag`, `camBase`, `camMid`, `camEnemy`, `repairTitle`, `recruitTitle`, `moneyLabel`, `goodsLabel`, `buffs.fire/speed/defense` (`name`, `effect`), `units.<unitId>` (`shortLabel`, `label`, `count`).
- **Nilai kombat wajib** (lihat §6.3): `retreatChancePct`, `formationDensity`, `structureHpMult`, dan `units.<unitId>.count` untuk semua 13 unit.
- Key unit: `spearman, shieldman, halberdier, archer, crossbowman, fire_archer, special_unit, heavy_cavalry, horse_archer, heavy_artillery, direct_artillery, field_medic, laser_rifle`.

#### `factions` (disarankan — 3 faksi)
Array 3 aktor pemimpin untuk menu/HUD/potret voxel. Field tiap item:
- `id`, `name`, `tag`, `actorName`, `actorTitle`, `color` (`#RRGGBB`)
- `voxelSlot` (opsional): ID slot karakter tema, mis. `"char.fast_assault"`, `"char.heavy_melee"`, `"char.melee"`
- `voxelCharacter` (opsional): objek `VoxelCharacter` lengkap untuk figur komandan khusus di luar 45 aset.

#### `uiTheme` (opsional)
Warna CSS UI tema. Semua field opsional `#RRGGBB`; yang kosong memakai default/turunan `terrainPalette`:
`background, panel, panelDeep, inset, border, accent, accentText, text, textDim`.

#### `terrainPalette` (opsional, disarankan)
Warna medan, jalan, benteng, tebing, air, haze. Semua field opsional `#RRGGBB`:
`soilDry, soilRich, grassPrimary, grassSecondary, roadDirt, stonePaver, cliffStone, waterShallow, waterDeep, hazeDay`.

---

## 5. Kontrak Audio Tema (`music` & `sfx`)

Setiap tema baru menyertakan **4 slot `music`** + **8 slot `sfx`** di JSON tema (slot kosong fallback ke bawaan game). Gaya musik/SFX mengikuti prompt user/era — tidak ada genre wajib di kontrak.

### 5.1 Musik (`music: ThemeMusicPack`) — SNES 8-Channel Step Sequencer

4 slot: `menu` (loop true, disarankan 64–128 step, BPM 82–112), `battle` (loop true, 64–192 step, BPM 116–154), `victory` (loop false, 32–64 step), `defeat` (loop false, 32–64 step).

Struktur lagu (`ThemeMusicSongInput`):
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
- `bpm` 40..240; `totalSteps` 16..1024 (kelipatan 16 disarankan); `loop` boolean default `true` (default per slot: true untuk menu/battle, false untuk victory/defeat); `echoWet` 0..0.8.
- `channels` maksimal **8 channel** per lagu; `pan` -1..1; `gain` 0.02..0.6.
- `notes`: tuple `[step16th, midiNote, dur16th, velocity]`: `step16th` 0..totalSteps-1; `midiNote` 12..120 (perkusi kick/snare/hat/taiko boleh 36..60); `dur16th` 1..64; `velocity` 10..127.
- `id` opsional (default `<theme_id>_<slot>`).
- Channel tanpa `notes` valid dibuang; lagu tanpa channel valid diabaikan (fallback).
- **13 instrumen**: `brass`, `strings`, `lead`, `arp`, `pad`, `bass`, `plucked`, `flute`, `synth_lead`, `kick`, `snare`, `hat`, `taiko`.

### 5.2 Efek Suara (`sfx: ThemeSfxPack`) — Web Audio Multi-Layer

8 slot wajib: `ranged`, `melee`, `heavyArtillery`, `directArtillery`, `horn`, `drum`, `collapse`, `click`.

Struktur patch:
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
- Field layer: `kind`: `'tone' | 'noise'` (wajib); `wave`: `'sine'|'square'|'sawtooth'|'triangle'` (untuk tone); `filter`: `'lowpass'|'bandpass'|'highpass'` (opsional, disarankan untuk noise); `fStart` 20..16000 Hz (wajib); `fEnd` 20..16000 Hz (opsional); `q` 0.4..12; `dur` 0.02..1.2 dtk (wajib); `delay` 0..0.6 dtk; `gain` 0.005..0.45.

### 5.3 Validasi Audio
```bash
bun -e 'const j=await Bun.file(process.argv[1]).json(); for (const s of ["menu","battle","victory","defeat"]) if(!j.music?.[s]) throw new Error("music."+s+" kosong"); for (const s of ["ranged","melee","heavyArtillery","directArtillery","horn","drum","collapse","click"]) if(!j.sfx?.[s]) throw new Error("sfx."+s+" kosong"); console.log("audio ok")' data/voxel-themes/<theme_id>.json
```
Setelah tema selesai, ingatkan user menekan **Bake Musik (.wav)** di **Tema & Benteng**.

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

- Yang tetap bebas per tema: entries/aset, warna/shape/trail/size proyektil, `impactFx`, label/nama unit, buffs text, `terrainPalette`, `uiTheme`, `music`, `sfx`.
- Verifikasi wajib: `npm run balance:parity` harus lolos untuk tema Anda. (Jangan mengandalkan `--fix`; script itu dapat menulis tema lain.)

---

## 7. Script Kompilasi, Validasi & Tools (Voxel)

### 7.1 Script builder & kompilasi

Script builder mengimpor **hanya**:
```ts
import { VOXEL_ASSET_REGISTRY, themeKindToGeneratorKind } from '../src/data/voxelAssetRegistry.ts'; // sesuaikan path relatif
import { repairCharacter, validateCharacter } from '../src/engine/voxel.ts';
```

Alur:
1. Buat `rawAssets: Record<registryId, rawCharacter>` dengan format `ops`/`animPreset`/`animations`/`rig`/`parent`/`parts`/`lights`.
2. Untuk tiap `def` di `VOXEL_ASSET_REGISTRY`:
   - suntikkan `sharedPalette` bila raw belum punya `palette`;
   - `const { character, fixes } = repairCharacter(raw, assetKind);`
   - `if (raw.lights) character.lights = raw.lights;` ← wajib;
   - `const val = validateCharacter(character, assetKind);`
   - gagalkan bila `val.errors.length > 0`; jika `val.height > def.maxHeight`, cetak warning (diizinkan untuk titan/raksasa/mount besar);
   - tulis entry dengan `id = "<theme_id>_" + def.id.replace(/\./g, "_")`, `name = "<def.label.en> (<Nama Tema>)"`, `at`, `character`, `assetKind`, `themeId`, `registryId: def.id`, `gameSlot: def.gameSlot`.
3. Tulis `data/voxel-themes/<theme_id>.json`; update `_meta.json` mempertahankan field lama:
   ```ts
   const prev = await Bun.file('data/voxel-themes/_meta.json').json().catch(() => ({}));
   await Bun.write('data/voxel-themes/_meta.json', JSON.stringify({ ...prev, activeThemeId: THEME_ID }, null, 2) + '\n');
   ```
4. Jalankan dari root repo: `npx tsx scripts/<script>.ts` (atau `bun /tmp/<scratch>.ts`). Hapus scratch `/tmp` setelah selesai.

### 7.2 Tools preview/validasi (wajib pakai tool engine, jangan menulis tool sendiri)

- `python3 scripts/render-voxel-theme-preview.py --theme <slug> <registryId...> --view iso|front|side|all --scale 3` — preview PNG jalur voxel. Tanpa daftar id = semua `structure.*` + `wall.*`. Struktur raksasa sebaiknya pakai `front`/`side` (iso gerbang besar lambat).
- Setelah bake, opsional cek `public/atlas-inspector.html` (server `127.0.0.1:3000`) untuk memastikan klip/arah aset (mis. fauna `walk`) benar.
- Jangan menulis renderer/previewer/auditor sendiri; minta tool jika belum ada.

---

## 8. Checklist Akhir (Voxel)

- [ ] `entries.length === 45`; semua `registryId` persis `VOXEL_ASSET_REGISTRY` (tanpa alias); semua lolos `validateCharacter` dengan `errors.length === 0`.
- [ ] Tidak membaca/menyalin file tema, generator, helper, atau script agen lain (Clean-Room §0); `src/` dan `server.ts` tidak diubah; file tema lain tidak disentuh.
- [ ] `wall.perimeter_h` `[164,74,32]` (X), `wall.perimeter_v` `[32,74,164]` (Z), `wall.corner_bastion` `[104,78,104]` (L +X/+Z), `wall.barricade` `[128,54,22]` (X).
- [ ] `structure.main_gate` bentang X `276`, bbox `[276,168,70]`, dipecah multi-part (tiap part `<=200`), bukan satu part 276; bukaan jalan bersih `>=100` hingga ±`y=50`; pintu terbuka/direses; lantai jalur kosong; rapat ke tembok 164.
- [ ] `structure.bridge` panjang `200` di X; `structure.resource_field` luas `~172×172` profil rendah/datar; `structure.defense_tower` `~100×160×100`.
- [ ] Clip wajib: semua character + `support.field_medic` punya `rest, move, attack, death` (`move` menggerakkan part; alias lama `idle`/`walk` diterima); semua siege punya `rest, move, attack`; semua tree/grass/structure punya `idle` non-kosong; fauna punya `rest` + `move`; semua prop termasuk wall/rock punya `animations.idle` minimal 1 track.
- [ ] Aset beranimasi menulis `"rig": "fk"` dan `"parent"` eksplisit pada tiap part; nama part humanoid kanonik; `pivot` world coords untuk part berengsel.
- [ ] Setelah `repairCharacter`, `character.lights = raw.lights` ditempel ulang.
- [ ] Ukuran part `<=200` (prop) / `<=28` (character); `offset/pivot` dalam rentang clamp; palette valid `#RRGGBB`, tanpa key `"0"`.
- [ ] Arah serangan `+Z` dan massa berat `-Z`; heavy artillery elevasi ke atas, direct artillery lurus `+Z`; orientasi wall/bridge/gate benar.
- [ ] `factions` berisi 3 faksi; audio 4 slot `music` + 8 slot `sfx` valid; `unitStats`/`projectiles`/`textConfig` paritas lolos `npm run balance:parity`.
- [ ] `_meta.json` diupdate dengan `activeThemeId` baru tanpa menghapus field lama; scratch `/tmp` dihapus.
- [ ] Minta user klik **Bake ke Server (Inkremental)** / **Full Bake** di **Tema Viewer** dan **Bake Musik (.wav)** di **Tema & Benteng**, lalu uji di game.
