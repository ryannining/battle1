# Battle1 Voxel Asset Contract & Master Registry (45 Assets)

Dokumen ini adalah **kontrak resmi tunggal** bagi AI mana pun untuk men-generate seluruh tema aset voxel (`45` aset generik) untuk game **Battle1** dalam **satu proses / batch** (atau per grup kategori dalam satu respons JSON), tanpa salah ukuran, tanpa salah orientasi tembok, dan tanpa pemborosan token.

> [!CAUTION]
> **ATURAN CLEAN-ROOM (DILARANG MENCONTEK TEMA/PRESET LAIN!)**:
> - **DILARANG** membaca, meng-inspect, atau menyalin file tema lain di `data/voxel-themes/*.json`.
> - **DILARANG** memanggil atau menyalin fungsi preset bawaan (`buildAssetById`, `buildPropSample`, `buildSampleCharacter`, `buildCavalrySample`) dari `src/engine/voxel.ts`.
> - Setiap agen AI **WAJIB merancang seluruh 45 aset dari nol** memakai primitif `ops` dan palet khas tema yang diminta.
> - Import yang diizinkan dari repo **HANYA**: `VOXEL_ASSET_REGISTRY`, `themeKindToGeneratorKind` (`src/data/voxelAssetRegistry.ts`) dan `repairCharacter`, `validateCharacter` (`src/engine/voxel.ts`).

---

## 1. Sistem Koordinat, Skala & Aturan Baking

- **Skala Fisik Mutlak**: `1 voxel = 0.1 meter (10 cm)` untuk **semua** kategori (pasukan, mesin siege, pohon, bangunan, tembok).
- **Tinggi karakter bukan hard limit**: normal `<= 20` voxel (kavaleri `<= 24`), tetapi **boleh lebih** untuk raksasa/titan, unit menunggang hewan besar, mech, atau bos—mis. 32–70 voxel. `maxHeight` registry adalah target normal, bukan larangan; lewati jika konsep tema memang butuh.
- **Sistem Koordinat**: Right-handed **Y-up**:
  - `+X` = kiri karakter / arah memanjang `wall_h`, `gatehouse`, `palisade`, `bridge`
  - `-X` = kanan karakter
  - `+Y` = atas (`y = 0` adalah permukaan tanah)
  - `+Z` = arah depan (*front-facing*: wajah karakter, pintu bangunan, laras senjata/pelontar, arah hadap unit)
- **Aturan Orientasi Baking (`src/engine/voxel.ts` -> `mapFramesToGameKeys`)**:
  - `wall_h` (`wall.perimeter_h`), `wall.barricade`, `structure.main_gate`, `structure.bridge`: **WAJIB** memanjang di **sumbu X** (`sx > sz`), muka menghadap `+Z`.
  - `wall_v` (`wall.perimeter_v`): **WAJIB** memanjang di **sumbu Z** (`sz > sx`), muka menghadap `+X`! Jangan pernah membuat `wall_v` memanjang di X.
  - `wall_corner` (`wall.corner_bastion`): berbentuk **L-junction** yang memiliki sayap ke **+X** dan **+Z** sekaligus bertemu di menara sudut `[0..47, 0..78, 0..47]`.

---

## 2. Format Output Token-Efisien (`ops` + `animPreset`)

Untuk menghindari error panjang string dan menghemat **60–80% token**, **WAJIB** gunakan format `ops` (primitif 3D lokal `[0..sx-1, 0..sy-1, 0..sz-1]`) dan `animPreset` — **JANGAN** menulis array `layers` string mentah.

### A. Primitif `ops` (dievaluasi berurutan; `"k"` = 1 huruf key palet di `palette`, `"0"` melubangi/mengukir)
- `["box", x0, y0, z0, x1, y1, z1, "k"]` — balok solid inklusif
- `["ellip", cx, cy, cz, rx, ry, rz, "k"]` — elipsoid / kubah kanopi / batu bulat
- `["cyl", cx, y0, cz, rBot, rTop, y1, "k"]` — silinder / kerucut / menara oktagonal sepanjang Y
- `["line", x0, y0, z0, x1, y1, z1, "k", r, shape?]` — garis 3D / cabang / rangka A-frame diagonal dengan radius `r` dan bentuk penampang opsional `"circle"` *(default)* atau `"box"` (`"kotak"`)
- `["polyline", "circle"|"box", [[x0,y0,z0, r0, "k0"], [x1,y1,z1, r1, "k1"], ...]]` *(atau format datar berawalan jumlah titik: `["polyline", n, x0,y0,z0,r0,"k0", x1,y1,z1,r1,"k1", ..., shape?]`, dengan `shape` = `"circle"` / `"box"`)* — garis bersambung multi-titik dengan radius `r` terinterpolasi & pergantian warna `"k"` per segmen; sangat hemat token untuk batang pohon melengkung meruncing, akar, cabang, kerucut pinus, tanduk, asap, atau selang/kabel
- `["pt", x, y, z, "k"]` — 1 voxel detail (mata, gesper, lentera)

### B. Kontrak Animasi Wajib Game Engine (`REQUIRED_ANIMS` & `mapFramesToGameKeys`)

Di engine `battle1` ([src/engine/voxel.ts](file:///home/ryan/git/game/battle1/src/engine/voxel.ts#L5585-L5655) & [src/types/voxel.ts](file:///home/ryan/git/game/battle1/src/types/voxel.ts#L40)), **tidak ada** clip bernama `"run"`. Nama clip animasi yang dibaca oleh baker & validator adalah:

| Kategori (`kind`) | Klip Animasi **WAJIB** | Pemetaan ke Atlas Game (`mapFramesToGameKeys`) | Catatan Penting |
| --- | --- | --- | --- |
| `character` (9 unit) | **`idle`, `walk`, `attack`, `death`** | `walk` → game `idle` (berbaris), `idle` → game `rest` (diam), `attack` → `attack`, `death` → `death` | **Kritis**: `walk` wajib beranimasi kaki/tangan dengan 4 pose berbeda (baker mengekstrak **4 frame × 8 arah × 2 sisi** = 64 sel per klip!). Game merender 8 facing. |
| `siege` (3 slot) | **`idle`, `attack`** *(+`death` & `walk` untuk `support.field_medic`)* | `idle` → `idle`, `attack` → `attack` (4 frame × 8 arah) | **`siege.heavy_artillery`** = Artileri Berat tidak langsung; **`siege.direct_artillery`** = Artileri Tembak Lurus; **`support.field_medic`** = Unit Medis (humanoid `<= 20` voxel!). *(Slot lama `ram`/`ladder`/`siege_tower` sudah dihapus.)* |
| `tree` (6 rumpun) | **`idle`** | 8 frame dari `idle` → `tree_<v>_0..7` | Wajib punya track ayunan angin di `canopy`/`leaves` (rotX/rotZ ±2–4°). |
| `grass` (2 rumput) | **`idle`** | Frame `idle` → `scatter_grass_*` | Ayunan ringan helai rumput. |
| `structure` (11 bangunan) | **`idle`** | Frame 0 dari `idle` × 4 arah game (`struct_<id>_<a>_0`) | Bisa statis, atau beri gerakan pada `banner`/`smoke`/`waterwheel`/`fire`. |
| `wall` (4 tembok), `rock` (3 batu) | *(opsional `idle`)* | Frame 0 dari `idle` | Validator mengizinkan `requiredAnims: []`, tetap beri `idle` statis/default agar aman. |
| `fauna` (5 fauna) & `fx` (2 efek) | **`idle`** (direkomendasikan) | `fauna_*`: 4 frame × 8 arah (`scatter_fauna_*_<dir8>_<frame>`); `fx_*`: `scatter_fx_*` | `fx.fire`: berkedip/berputar ringan + `lights.blink`; `fx.smoke`: naik `+Y`. |

> **Radius belok (engine, bukan data aset)**: setiap unit mendefinisikan `stats.turnRadius` dalam meter — humanoid `0` (belok instan), kavaleri `4`, artileri langsung `5`, artileri berat `6`, unit serbu berat/tank `10`. Atlas kini memuat 8 arah; jangan berasumsi aset besar bisa berbalik 180° seketika.
> **Resolusi per-aset**: bangunan & tembok (`gameSlot.kind === 'structure'`, termasuk bridge/resource field) dibake **0.5× ppv** untuk menghemat atlas; unit, siege, fauna, flora tetap resolusi penuh. Setiap rect manifest menyimpan `ppv` sumbernya, jadi ukuran dunia tetap sama saat dirender. Dengan ini unit bisa tetap 1:1 tanpa mengorbankan bangunan.
> **Jarak tempur & kerapatan (engine)**: jarak serang unit ranged dihitung dari kecepatan + massa proyektil + aproksimasi hambatan udara, dibatasi maksimum 30 m (`effectiveProjectileRangeWorld`); `stats.range` hanya plafon atas. Jarak formasi/separasi unit diambil dari **bbox voxel horizontal × 1.2**, bukan angka tetap — aset besar otomatis lebih renggang.
> **Footprint (engine)**: selain `turnRadius`, tiap unit punya `stats.footprint` meter (infanteri ~0.45, kavaleri 1.3, artileri 1.8–2.4, tank 3.0) yang dipakai untuk jarak formasi, separasi, dan radius tabrakan — unit besar tidak lagi berdesakan seperti partikel.
> **Ground shadow tetap menempel di sheet aset** selama atlas muat; pemisahan shadow-pass belum diperlukan setelah bangunan di-half-res.

### C. Hirarki Bone / Parent-Child (`parent` & `rig: "fk"`) + `animPreset`
- **Forward Kinematics (FK)**: Engine voxel mendukung hirarki parent-child di setiap part (`"parent": "namaPartParent"`, atau `""` / `"none"` untuk lepas di root).
  - Secara default, part standar karakter sudah otomatis terhubung meski `"parent"` tidak ditulis:
    - `pelvis` → `torso` → `head`, `armL`, `armR`, `backpack`, `cape`, `sashimono`, `flag`
    - `armR` → `weaponR`, `armL` → `shieldL`, `pelvis` → `legL`, `legR`
    - Pasukan berkuda: `horseBody` → `horseNeck` → `horseHead`, dan `horseBody` → `pelvis`, `horseTail`/`tail`, `horseLegFL/FR/BL/BR` (atau `legFL/FR/BL/BR`)
  - Part prop/kendaraan (mis. `turret` → `gunBarrel`) juga bisa memakai `"parent": "turret"` agar laras meriam otomatis ikut berputar bersama kubahnya!
  - Set `"rig": "fk"` bila animasi ditulis murni secara lokal terhadap parent (`weaponR`/`shieldL` cukup track wrist kecil atau dikosongkan—otomatis ikut lengan dan badan!).
  - **WAJIB KONSISTEN**: untuk setiap aset yang punya animasi part (`character`, `siege`, `fauna` beranimasi), tulis `"rig": "fk"` **dan** `"parent"` eksplisit pada tiap part. Jika `rig` dan `parent` sama-sama tidak ada, engine memakai mode *legacy flat* (attachment tanpa track ikut parent 1:1, track anak hanya inherit translasi tanpa rotasi ganda). Hasilnya bisa berbeda dari yang diuji agen. Nama part wajib memakai kosakata kanonik di atas; nama part kustom (mis. `trunks`, `frame`, `ram`, `counterweight`) hanya boleh untuk prop/siege dan **tidak** dianggap rig humanoid.
- Jika menggunakan `"animPreset"`:
  - `"humanoid_melee"` / `"humanoid_caster"` → `repairCharacter` otomatis membangkitkan ke-4 klip FK wajib (`idle`, `walk` 5-keyframe, `attack`, `death`). **Untuk pasukan berkuda (`heavy_cavalry`, `horse_archer`), tambahkan override track `horseLegFL/FR/BL/BR` pada `walk` & `death` agar kaki kudanya ikut bergerak!**
  - `"prop_sway"` → otomatis membangkitkan klip `idle` ayunan 5-keyframe pada part `canopy`/`banner`/`smoke`/dll.
- Anda tetap dapat menulis objek `"animations": { ... }` secara eksplisit (terutama wajib untuk `siege`: `idle` & `attack`), atau menggabungkan `"animPreset"` + override di `"animations"`.

### D. `lights` (opsional, untuk api/lentera/efek bercahaya)
- `"lights": { "j": { "glow": 1.5, "blink": [3, 1] } }`
- Key `lights` adalah **1 karakter key palet** (mis. `"j"`, `"3"`). Nilai: `{ "glow"?: number }` (pengali self-illumination, mis. `1.4`–`2.0`) dan `"blink"?: [onFrames, offFrames]` (mis. `[2, 1]` = 2 frame nyala, 1 frame mati).
- **PENTING (jebakan repair)**: `repairCharacter()` hanya mempertahankan field `name`, `rig`, `palette`, `parts`, `animations`. Field `lights` (dan field top-level lain) **DIBUANG** oleh `repairCharacter`. Jadi setelah `repairCharacter`, script builder **WAJIB** menempelkan ulang:
  ```ts
  if (raw.lights) character.lights = raw.lights;
  ```
  sebelum `validateCharacter` dan sebelum entry ditulis ke JSON tema. Tanpa ini lampu kedip tidak akan tersimpan di file tema.

### E. Semantik Persis `ops`, Batas Ukuran & Aturan Repair/Validator (LENGKAPI — TIDAK PERLU BACA ENGINE)
Bagian ini adalah sumber kebenaran agar agen eksternal tidak perlu membuka file repo selain kontrak ini.

**1. Batas ukuran & koordinat part (`repairCharacter`)**
- `size: [sx,sy,sz]` dibulatkan & di-clamp: `1..200` untuk `assetKind: "prop"` (semua selain `character`), `1..28` untuk `assetKind: "character"`.
- `pivot` dan `offset`: clamp `-200..200` (prop) / `-48..48` (character).
- Semua koordinat `ops` di luar `[0..sx-1, 0..sy-1, 0..sz-1]` **dipotong diam-diam (tidak error)**. Jadi pastikan ops berada di dalam bounding part.
- `sy` wajib sama dengan jumlah layer; `ops` selalu dikompilasi ulang menjadi layer bottom-up (`layers[0]` = `y=0`).
- Karakter palet yang tidak ada di `palette` diganti otomatis ke key fallback (key `"1"` atau key pertama), `"0"` selalu berarti kosong dan **tidak boleh** ada di `palette`.
- `repairCharacter` akan membuat part humanoid wajib yang hilang (mirror/box minimal) dan klip wajib yang hilang (kosong) — aset tetap "valid" tapi jelek. Kontrak tetap mewajibkan part & animasi lengkap.

**2. Evaluasi `ops` (berurutan; op belakangan menimpa voxel sebelumnya; `"0"` = melubangi)**
- `["box", x0,y0,z0, x1,y1,z1, "k"]` — balok inklusif; koordinat boleh terbalik (`x0 > x1` ditukar otomatis).
- `["ellip", cx,cy,cz, rx,ry,rz, "k"]` — elipsoid; voxel masuk bila `((x-cx)/rx)² + ((y-cy)/ry)² + ((z-cz)/rz)² <= 1.05`; radius minimum 0.5.
- `["cyl", cx, y0, cz, rBot, rTop, y1, "k"]` — silinder sepanjang Y; radius interpolasi linear dari `rBot` di `y0` ke `rTop` di `y1`; menggunakan `x²+z² <= r²+0.25`.
- `["line", x0,y0,z0, x1,y1,z1, "k", r?, shape?]` — tabung lurus antar 2 titik; `r` default `0` (1 voxel); `shape` default `"circle"`, opsi kotak: `"box" | "square" | "cube" | "kotak" | "b"`.
- `["polyline", ...]` — dua bentuk didukung:
  - `["polyline", shape, [[x,y,z,r,"k"], ...]]` (item 4-field `[x,y,z,"k"]` juga diterima dengan `r=0`)
  - `["polyline", n, x0,y0,z0,r0,"k0", ..., shape?]` (datar) atau `["polyline", shape, n, ...]`
  - Segmen antar titik memakai interpolasi radius; warna segmen = warna titik awal (`t<0.5` pakai `k0`, selebihnya `k1`).
  - If `pts.length === 1`, digambar sebagai 1 titik bertabung.
- `["pt", x,y,z,"k"]` — 1 voxel.
- Op tidak dikenal / format salah diabaikan diam-diam (tidak error) — cek ulang panjang argumen.

**3. Perilaku `animations` & `animPreset`**
- `animPreset` yang dikenali: `"prop_sway"`/`"sway"`, `"humanoid_melee"`, `"humanoid_caster"` (alias `*mage*`). Preset humanoid selalu membangkitkan 4 klip: `idle`, `walk` (5 keyframe: `[32,0,0]→[0,0,0]→[-32,0,0]→[0,0,0]→[32,0,0]` pada `legL`, kebalikannya `legR`, plus ayunan `armL/armR`), `attack`, `death`.
- `prop_sway` hanya menganimasikan part yang namanya cocok regex `/canopy|leaf|leaves|foliage|banner|flag|smoke|flame/i`; jika tidak ada, ia mengambil **part terakhir** di `parts`. Untuk flora batu/kristal dengan nama part kustom, tulis `animations.idle` eksplisit (atau beri nama part `canopy...`).
- `animations` eksplisit **menimpa** klip preset dengan nama yang sama (`idle`, `walk`, `attack`, `death`). Klip preset yang tidak ditimpa tetap ada.
- `rig` hanya otomatis `"fk"` bila `animPreset` ada **dan** `animations` tidak ditulis **dan** `assetKind === "character"`. Bila Anda menulis `animations` eksplisit, **WAJIB** tulis `"rig": "fk"` sendiri.
- Sanitasi klip eksplisit: keyframe `[timeRatio, [rx,ry,rz]]` atau `[timeRatio, [rx,ry,rz], [dx,dy,dz]]`; `timeRatio` di-clamp `0..1`, rotasi `-360..360`, posisi `-48..48`, keyframe diurutkan berdasarkan waktu; `duration` di-clamp `0.05..30`; `loop` default `true` kecuali nama klip `attack`/`death` (default `false`). Track untuk nama part yang tidak ada tidak error tetapi tidak berguna.
- `parent` pada part disimpan apa adanya (string di-trim); `""` atau `"none"` = root.
- `pivot` adalah koordinat **dunia (world voxel coords)**, bukan lokal terhadap `offset`. Untuk part prop yang beranimasi (banner, holo, smoke, canopy), taruh `pivot` di titik engsel/pusat part tersebut (mis. `[cx, yAtas, cz]`); jika `pivot` `[0,0,0]`, rotasi akan mengayun di sekitar titik origin dunia dan bagian bisa bergeser jauh.

**4. Validasi (`validateCharacter(character, assetKind)`)**
- `assetKind = themeKindToGeneratorKind(def.kind)` → `"character"` hanya untuk `kind === "character"`; semua lainnya (`siege`, `tree`, `grass`, `rock`, `structure`, `wall`) → `"prop"`.
- Error yang membuat aset gagal:
  - palette kosong / nilai bukan `#RRGGBB` (6 digit hex);
  - `parts` hilang/kosong (prop minimal 1 part; character wajib punya `pelvis, torso, head, armL, armR, legL, legR`);
  - `size` bukan 3 integer positif;
  - `layers.length !== sy` atau panjang string layer `!== sx*sz`;
  - ada karakter layer yang tidak ada di palette dan bukan `"0"`;
  - `animations.walk/idle/attack/death` hilang untuk `assetKind: "character"`, atau `animations.idle` hilang untuk `assetKind: "prop"` (termasuk `wall`/`rock`/`siege`/`structure`/`tree`!).
- Warning (tidak menggagalkan): klip ada tetapi `tracks` kosong, palet `"0"` ada, `armL`/`armR` beda ukuran.
- **Cek tinggi dilakukan oleh script builder**, bukan validator: `height = max(offset[1] + size[1])` atas semua part. `def.maxHeight` adalah **target normal** (character 20, kavaleri 24, flora 96, wall 88, tower 175, main gate 185, command HQ 195). Jika lebih, **warning**, bukan gagal—khusus raksasa/titan/mount besar; pastikan kamera/path masih wajar.
- `validateCharacter` mengembalikan `{ errors, warnings, height }`.

**5. Kontrak pemanggilan script kompilasi**
- Script builder boleh berada di `/tmp/` dan mengimpor **hanya**:
  - `import { VOXEL_ASSET_REGISTRY, themeKindToGeneratorKind } from '<root>/src/data/voxelAssetRegistry.ts';`
  - `import { repairCharacter, validateCharacter } from '<root>/src/engine/voxel.ts';`
- Alurnya: buat `rawAssets: Record<registryId, rawCharacter>` (boleh memakai `ops`, `animPreset`, `animations`, `rig`, `parent`, `parts`, `lights`), lalu untuk tiap `def` di `VOXEL_ASSET_REGISTRY`:
  1. suntikkan `sharedPalette` bila raw belum punya `palette`;
  2. `const { character, fixes } = repairCharacter(raw, assetKind);`
  3. `if (raw.lights) character.lights = raw.lights;` ← wajib agar lights tersimpan;
  4. `const val = validateCharacter(character, assetKind);`
  5. gagalkan hanya bila `val.errors.length > 0`; jika `val.height > def.maxHeight` cetak warning (titan/raksasa diperbolehkan);
  6. tulis entry dengan `id = "<THEME_ID>_" + def.id.replace(/\./g, "_")`, `name = "<def.label.en> (<THEME_NAME>)"`, `at`, `character`, `assetKind`, `themeId`, `registryId: def.id`, `gameSlot: def.gameSlot`.
- Setelah JSON tema ditulis, update `data/voxel-themes/_meta.json` dengan mempertahankan field lama:
  ```ts
  const prev = await Bun.file('data/voxel-themes/_meta.json').json().catch(() => ({}));
  await Bun.write('data/voxel-themes/_meta.json', JSON.stringify({ ...prev, activeThemeId: THEME_ID }, null, 2) + '\n');
  ```
- Jalankan dari root repo: `bun /tmp/<script>.ts`. Hapus script sementara setelah selesai agar repo bersih.
- `entries.length` wajib `45` dan semua `registryId` harus persis salah satu dari `VOXEL_ASSET_REGISTRY` (tanpa alias).

**6. Batas praktis yang perlu diketahui perancang**
- Untuk `character`, semua part wajib berada di bounding `<= 28` voxel dan `offset/pivot` `<= 48`; tinggi total normal `<= 20` (atau `<= 24` untuk kavaleri/medic), **boleh > 20** untuk raksasa/titan/mount besar—susun bertingkat lewat beberapa part; batas keras hanyalah ukuran per part `<= 28` dan `offset/pivot` dalam `±48`.
- Untuk `prop`, satu part boleh besar sampai `200` voxel per sumbu (gate 276 lebar harus dipecah menjadi beberapa part atau beberapa part dengan bounding masing-masing `<= 200`! Contoh: `structure.main_gate` lebar 276 → pecah menjadi part `wingL`, `wingR`, `bastionL`, `bastionR`, `gate`, dsb., lalu posisikan lewat `offset` agar total bentang X = 276; bounding total dihitung dari `offset` + `size` tiap part).
- **Penting untuk aset > 200 voxel** (`structure.main_gate` 276×168×70): karena `maxPartSize = 200`, JANGAN membuat satu part berukuran `[276,168,70]` (akan ter-clamp ke 200 dan gagal/terpotong). Pecah menjadi beberapa part yang saling menempel; pastikan `min(offsetX)` dan `max(offsetX + sx)` mencakup bentang yang diminta kontrak.
- Karena `maxPartSize` prop 200 dan koordinat `offset` clamp `-200..200`, pastikan seluruh bentang aset (mis. offset `-138` + lebar 276) tetap berada dalam rentang yang bisa direpresentasikan oleh kombinasi part (mis. wing kiri `offset [-138,0,-35] size [92,74,70]`, wing kanan `offset [46,0,-35] size [92,74,70]`, dst.).

---

## 3. Format Batch Output Sekali Proses (Single-Call / Multi-Asset JSON)

Jika AI menghasilkan banyak aset sekaligus dalam 1 proses, kembalikan **RAW JSON** dengan struktur tema berikut (setiap entry otomatis dikompilasi oleh `repairCharacter`):

```json
{
  "id": "nama_tema_snake_case",
  "name": "Nama Tema Tampilan",
  "sharedPalette": {
    "1": "#A82820", "2": "#6B1712", "3": "#E8BD5E", "4": "#6E4424",
    "5": "#472A14", "6": "#1E5A50", "7": "#2E7D6F", "8": "#B8AE9A",
    "9": "#D8D0BE", "a": "#5D5446", "b": "#27612D", "c": "#428A3E",
    "d": "#72BA5C", "e": "#E484A4", "f": "#F8BDD0", "g": "#B05070",
    "h": "#2D7298", "i": "#F0E2C8", "j": "#FF8A2B", "k": "#FFE073"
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
            "ops": [["box", 0, 0, 0, 163, 57, 31, "8"]]
          }
        }
      }
    }
  ]
}
```
> **Catatan**: Jika `character.palette` tidak ditulis per entry, script import tinggal menyuntikkan `sharedPalette` ke setiap entry—menghemat **~1.500 token** lagi!
> **Audio ada di level tema, bukan per entry**: tambahkan `"music": { ... }` dan `"sfx": { ... }` sebagai field sejajar `entries` pada wrapper di atas (spek + template siap salin di §7). Entry hanya berisi voxel.

---

## 4. Pedoman Desain Natural (Anti-Kotak Polos)

1. **Jangan buat bangunan kotak seragam**: kombinasikan bentuk atap bertingkat, beranda kolom terbuka, sayap bentuk L/U, cerobong batu, silinder/oktagon (`cyl`), tangga depan (`+Z`), dan detail permukaan sesuai gaya arsitektur tema yang diminta user.
2. **Dinding batu & benteng jangan polos 1 warna**: selalu variasikan batu dasar (`8`), nat/bayangan (`a`), dan sorotan bata (`9`) secara berselang-seling.
3. **Pohon WAJIB berupa rumpun (3–5 pohon)** dengan akar melebar, batang berkelok/bercabang (`line`), tinggi bervariasi, dan **TIDAK BOLEH** memakai piringan tanah hijau solid di bawahnya (cukup titik rumput/kerikil tipis di sekitar pangkal akar).
   - **ANTI-BOLA TEMPEL (Kritis untuk kanopi!)**: JANGAN menaruh 2–3 bola `ellip` mulus di ujung batang seperti lolipop! Bentuk kanopi secara **organik bertingkat & tidak rata**:
     - Gunakan **6–12 sub-kluster kecil pipih** (`ry <= 0.5 * rx`) yang saling tumpang-tindih dengan ukuran & offset acak, lalu **ukir celah/lekukan (`k="0"`)** dan tambahkan rumbai daun kecil (`box`/`pt`) di tepi agar siluetnya bergerigi alami.
     - Lapisi warna dari bawah ke atas: daun bayangan gelap di bagian bawah, badan mid-tone berundak, dan pucuk daun terang tipis di puncak.
     - Untuk **Pinus/Konifer**: buat **rak jarum bertingkat meruncing** (berundak seperti payung/piramida bergerigi), bukan bola. Untuk **Palem/Kurma**: buat **pelepah melengkung menjari (`line`)** yang terkulai, bukan bola.
4. **Lahan penghasil barang / sumber daya (`structure.resource_field`) WAJIB rata tanah (`y=0..2` untuk batas rendah, TIDAK boleh bertingkat/terasering tinggi seperti kue balok!)**: terrain game datar, jadi buat **outline asimetris / organik agak acak** sesuai era tema (petak sawah/ladang, galian tambang/ekstraktor, ladang panel surya, atau kilang) agar menyatu alami ke tanah.
   - **JANGAN membuat beberapa basin/kolam `ellip` besar** (hasilnya terlihat seperti 4 bola/polkadot dan pernah ditolak user). Untuk sawah: susun **petak-petak rectilinear** dengan pematang/tanggul, saluran irigasi kecil, dan siluet tepi **bertangga/asimetris**; variasikan petak (genangan + bibit muda, hijau subur, menguning, tunggul/jerami) serta tambahkan saung, orang-orangan, dan tumpukan jerami.

---

## 5. Daftar Lengkap 45 Aset Wajib (`VOXEL_ASSET_REGISTRY`)

### A. Pasukan & Unit Bergerak (`kind: "character"`) — Animasi WAJIB: `idle`, `walk`, `attack`, `death`
Rig standar infanteri (`y = 0..20`, `offset[1] + size[1] <= 20`):
- `legL`: `size[2,8,2], pivot[1,8,0], offset[0,0,-1]`
- `legR`: `size[2,8,2], pivot[-1,8,0], offset[-2,0,-1]`
- `pelvis`: `size[6,2,2], pivot[0,9,0], offset[-3,8,-1]`
- `torso`: `size[6,6,3], pivot[0,10,0], offset[-3,10,-1]`
- `head`: `size[4,4,4], pivot[0,16,0], offset[-2,16,-2]` (wajah `+Z`)
- `armL`: `size[2,6,2], pivot[3,15,0], offset[3,10,-1]`
- `armR`: `size[2,6,2], pivot[-3,15,0], offset[-5,10,-1]`

| `registryId` | `gameSlot` | `maxH` | Animasi Wajib (`animPreset` / manual) | Panduan Bentuk & Perlengkapan (Sesuaikan Era Tema!) |
| --- | --- | :---: | --- | --- |
| `char.melee` | `unit:spearman` | 20 | `idle, walk, attack, death` (`humanoid_melee`) | **Melee Attacker** — penyerang jarak dekat (`weaponR`: pentungan/tombak batu, tombak/yari, bayonet, atau bilah energi) |
| `char.guard` | `unit:shieldman` | 20 | `idle, walk, attack, death` (`humanoid_melee`) | **Frontline Guard** — garda depan tahan banting + perisai (`shieldL`: kulit/kayu, perisai baja, perisai anti-huru-hara, atau *exo-shield*) |
| `char.heavy_melee` | `unit:halberdier` | 20 | `idle, walk, attack, death` (`humanoid_melee`) | **Heavy Melee** — penyerbu berat anti-zirah (`weaponR`: kapak batu besar, halberd/naginata, *shotgun*, atau *power glaive*) |
| `char.ranged` | `unit:archer` | 20 | `idle, walk, attack, death` (`humanoid_caster`) | **Ranged Attacker** — penyerang jarak jauh standar (`weaponR`: umban batu/busur primitif, busur, karabin/senapan, atau *pulse rifle*) |
| `char.precision_ranged` | `unit:crossbowman` | 20 | `idle, walk, attack, death` (`humanoid_caster`) | **Precision Ranged** — penembak jitu penembus zirah (`weaponR`: sumpit/busur berat, crossbow, senapan *sniper*, atau *rail carbine*) |
| `char.explosive_ranged` | `unit:fire_archer` | 20 | `idle, walk, attack, death` (`humanoid_caster`) | **Siege Ranged** — spesialis pembakar/ledak (`weaponR`: lempar obor/api, panah api, RPG/pelontar granat, atau *plasma pyro* dengan `lights`) |
| `char.special_ranged` | `unit:laser_rifle` | 20 | `idle, walk, attack, death` (`humanoid_caster`) | **Specialist Ranged** — penembak khusus jarak sangat jauh (tombak lempar *atlatl*, *matchlock*, LMG, atau senapan laser) |
| `char.fast_assault` | `unit:heavy_cavalry` | 24 | `idle, walk, attack, death` (`humanoid_melee` + track tunggangan/kendaraan!) | **Fast Assault** — unit serbu cepat sesuai era: penunggang hewan purba/mamut, kavaleri berkuda, mobil lapis baja/tank ringan, atau *hover/mech* (`y <= 24`) |
| `char.mobile_skirmisher` | `unit:horse_archer` | 24 | `idle, walk, attack, death` (`humanoid_caster` + track tunggangan/kendaraan!) | **Mobile Skirmisher** — skirmisher bergerak cepat sesuai era: penunggang pengintai, pemanah berkuda, motor/buggy tempur, atau *hover skirmisher* (`y <= 24`) |

### B. Artileri & Unit Medis (`kind: "siege"`, `defaultDir8: [0,2,4,6]`)
> [!NOTE]
> Game engine memakai **3 peran generik** berikut yang mencakup era **prasejarah hingga masa depan** (menggantikan slot lama `ram` / `ladder` / `siege_tower` / `trebuchet`):
> - `siege.heavy_artillery` = **Heavy Artillery** (`3/regu`) — hantaman melengkung jarak jauh (mis. ketapel kayu/batu purba, manjanik/trebuchet, *howitzer*/mortir, atau tank plasma).
> - `siege.direct_artillery` = **Direct Artillery** (`6/regu`) — tembakan lurus penembus zirah/dinding (mis. pelontar lembing/kayu datar, balista, meriam AT/lapangan, atau *railgun*).
> - `support.field_medic` = **Field Medic** (`16/regu`) — **WAJIB karakter humanoid tinggi `<= 20` voxel** (mis. dukun/tabib herbal, medis tempur modern, atau *medbot*).

| `registryId` | Peran Generik di Game (`gameSlot`) | Ukuran Referensi `[sx,sy,sz]` | `maxH` | `requiredAnims` | Panduan Bentuk (Sesuaikan Era Tema!) |
| --- | --- | --- | :---: | --- | --- |
| `siege.heavy_artillery` | **Artileri Berat** (`siege:heavy_artillery`) | `~[40, 40..65, 56]` | 96 | `idle`, `attack` | Senjata artileri tembakan tinggi beroda/berantai (katapel/manjanik, *howitzer*/artileri tarik, atau tank mortir), laras/lengan menghadap `+Z` |
| `siege.direct_artillery` | **Artileri Tembak Lurus** (`siege:direct_artillery`) | `~[40, 24, 50]` | 40 | `idle`, `attack` | Senjata tembak datar beroda/berantai (balista, meriam lapangan / meriam anti-tank, atau *rail cannon*) dengan laras/anak panah lurus mengarah `+Z` |
| `support.field_medic` | **Unit Medis** (`siege:field_medic`) | **`~[10, 20, 10]`** | **24** | `idle`, `attack`, `death` | **WAJIB humanoid tinggi ~20 voxel** (`idle`, `walk`, `attack`=heal, `death`), jubah/seragam medis, tas P3K, & tongkat/alat medis bercahaya `lights` |

### C. Tembok & Gerbang Benteng (UKURAN & ORIENTASI WAJIB PERSIS! — Animasi: `idle` untuk `structure.main_gate`, statis/`idle` untuk tembok)
| `registryId` | `gameSlot` | Ukuran **WAJIB** `[sx,sy,sz]` | `offset` **WAJIB** | Sumbu Panjang | Detail Konstruksi |
| --- | --- | --- | --- | :---: | --- |
| `wall.perimeter_h` | `structure:wall_h` | **`[164, 74, 32]`** | **`[-82, 0, -16]`** | **X** (`\`) | Tembok pertahanan 16,4m: dasar berundak `y=0..7`, badan dinding `y=8..55`, parapet `y=58..73` di tepi Z |
| `wall.perimeter_v` | `structure:wall_v` | **`[32, 74, 164]`** | **`[-16, 0, -82]`** | **Z** (`/`) | Identik 100% dengan `wall.perimeter_h` namun diputar memanjang di **sumbu Z** (parapet di tepi X) |
| `wall.corner_bastion` | `structure:wall_corner` | **`[104, 78, 104]`** | **`[-24, 0, -24]`** | **L (+X & +Z)** | Menara sudut `[0..47, 0..77, 0..47]` + sayap `+X` (`x=24..103, z=8..39`) + sayap `+Z` (`x=8..39, z=24..103`) |
| `wall.barricade` | `structure:palisade` | **`[128, 54, 22]`** | **`[-64, 0, -11]`** | **X** (`\`) | Barikade/pancang/karung pasir pertahanan sepanjang X |
| `structure.main_gate` | `structure:gatehouse` | **`[276, 168, 70]`** | **`[-138, 0, -35]`** | **X** | **Wajib 27,6m lebar** agar mengunci rapat ke tembok 164-voxel: sayap kiri/kanan, menara kembar + terowongan jalan (`y<=52`), pintu ganda, & pos komando atas sesuai tema. **Bukaan jalan bersih WAJIB ≥100 voxel** (2× lebar minimum lama 50) dari lantai sampai ±`y=50`; badan gerbang ≥`128` lebar (dinding ±14 kiri/kanan) dan **bastion digeser keluar** agar tidak menyempitkan bukaan; **pintu SELALU terbuka** dan masuk relung dinding, tidak boleh menutup jalur. **Pecah jadi beberapa part (`<=200` per sumbu)**: total bentang X `-138..+138` |

> **Catatan bukaan Gerbang Utama (WAJIB — hasil uji lapangan):** pasukan berbaris keluar benteng butuh jalur yang benar-benar lega. Bukaan 50 voxel masih terasa sempit; pakai **≥100 voxel bersih**. Contoh susunan yang sudah lolos validasi & bbox tetap `276×168×70`:
> - `gateBody` `[128, 62, 70]` offset `[-64, 0, -35]`; ukir bukaan lokal `x=14..113` (= world `-50..49`, **100 lebar**), lengkung bertangga sampai `y=49`.
> - `bastionL` `[-99, 0, -35]`, `bastionR` `[51, 0, -35]` (ukuran tetap `48×138×70`) supaya menara tidak masuk ke jalur.
> - `upperHQ` `[100, 108, 60]` offset `[-50, 60, -30]` tepat di atas bukaan; sayap `wingL/wingR` tetap di `±138`.
> - Pintu `[3, 44, 20]` offset `[-54, 0, 14]` & `[51, 0, 14]`, **direses ke relung dinding** (bukaan tetap 100), track `idle` pintu statis `[0,0,0]`.
> - Lantai jalan boleh di `y=0` (batu/paving) agar jalur terlihat jelas; jangan menaruh daun pintu di tengah bukaan.

### D. Bangunan & Infrastruktur (`kind: "structure"`, `defaultDir8: [0,2,4,6]`, Animasi WAJIB: `idle`)
| `registryId` | `gameSlot` | Ukuran Target `[sx,sy,sz]` | `offset` Target | `maxH` | Panduan Bentuk Non-Kotak (Sesuaikan Gaya dengan Tema!) |
| --- | --- | --- | --- | :---: | --- |
| `structure.defense_tower` | `structure:watchtower` | `[100, 160, 100]` | `[-50, 0, -50]` | 175 | Menara pengawas **lebih tinggi dari tembok (`74`)**: dasar kokoh + galeri pengawas + atap/suar sesuai tema |
| `structure.bridge` | `structure:bridge` | **`[200, 34, 96]`** | **`[-100, 0, -48]`** | 72 | **Wajib 20m (`200` voxel)** sepanjang **sumbu X** agar menyeberangi parit penuh; dek rata/melengkung + pagar + lentera |
| `structure.resource_field` | `structure:rice_paddy` | **`~[172, 12, 172]`** | **`[-86, 0, -86]`** | 24 | **Area luas ~17m × 17m RATA TANAH (`y=0..2`, penghasil *Goods*)**: bentuk organik asimetris/acak (sawah/ladang, tambang, panel surya, atau ekstraktor) menyatu ke tanah |
| `structure.command_hq` | `structure:palace` | `[184, 178, 144]` | `[-92, 0, -72]` | 195 | Bangunan utama / markas komando / benteng bertingkat di atas podium berundak sesuai tema |
| `structure.quarters` | `structure:house` | `[92, 76, 84]` | `[-46, 0, -42]` | 100 | Permukiman/hunian sipil non-kotak sesuai tema |
| `structure.barracks` | `structure:barracks` | `[126, 96, 88]` | `[-63, 0, -44]` | 120 | Barak / fasilitas pelatihan pasukan sesuai tema |
| `structure.supply_depot` | `structure:granary` | `[96, 102, 96]` | `[-48, 0, -48]` | 118 | Gudang logistik *Goods* (lumbung, depo kontainer, atau bunker suplai) sesuai tema |
| `structure.workshop` | `structure:forge` | `[108, 112, 90]` | `[-54, 0, -45]` | 125 | Bengkel senjata / pabrik alat berat dengan cerobong & bara (`lights`) |
| `structure.trade_post` | `structure:market` | `[104, 74, 82]` | `[-52, 0, -41]` | 88 | Pos perdagangan / pasar / pad kargo penghasil Uang sesuai tema |
| `structure.forward_post` | `structure:camp` | `[112, 94, 94]` | `[-56, 0, -47]` | 110 | Pos terdepan komandan + panji & peti perbekalan |

### E. Flora, Alam & Fauna (`kind: "tree" / "grass" / "rock"` — Animasi WAJIB: `idle` 8-frame ayunan angin untuk `tree`, `idle` untuk `grass` & `fauna`/`fx`)
| `registryId` | `gameSlot` | Ukuran Target | `maxH` | Panduan Bentuk Natural |
| --- | --- | --- | :---: | --- |
| `prop.flora.tall` | `tree:0` | `~[56, 68, 56]` | 96 | Rumpun 3–5 flora tinggi (konifer/pinus/menara kaktus/kristal): batang bercabang + rak dedaunan bertingkat, **BUKAN bola mulus** & **TANPA ground hijau solid** |
| `prop.flora.bloom` | `tree:1` | `~[56, 68, 56]` | 96 | Rumpun 3–5 flora berbunga / palem / oasis: batang meliuk + sub-kluster pipih bertingkat + ukiran celah (`"0"`) |
| `prop.flora.canopy` | `tree:2` | `~[56, 68, 56]` | 96 | Rumpun 3–5 pohon berkanopi lebar / rimba / beringin organik dengan tepi bergerigi |
| `prop.flora.dry` | `tree:3` | `~[56, 60, 56]` | 96 | Rumpun 3–5 flora kering / meranggas bercabang runcing tanpa daun |
| `prop.flora.spreading` | `tree:4` | `~[56, 68, 56]` | 96 | Rumpun 3–4 pohon rindang menjuntai / semak besar menyebar dengan sulur (`line`) |
| `prop.flora.stalks` | `tree:5` | `~[48, 64, 48]` | 96 | Rumpun 6–10 batang tinggi beruas lentur (bambu/alang-alang/kaktus kolom) |
| `prop.grass.tuft` | `scatter:grass_tuft` | `~[8, 7, 8]` | 8 | Helai penutup tanah kecil (`line`) |
| `prop.grass.tall` | `scatter:grass_tall` | `~[8, 10, 8]` | 10 | Semak / flora dasar tinggi |
| `prop.rock.small` | `scatter:rock_small` | `~[8, 6, 8]` | 8 | Batu faset alami (`ellip` + potongan sudut) |
| `prop.rock.cluster` | `scatter:rock_cluster` | `~[12, 10, 12]` | 12 | Gugusan 3 batu berbeda ukuran |
| `prop.rock.boulder` | `scatter:rock_boulder` | `~[18, 16, 18]` | 18 | Batu besar berlumut / batuan lanskap |
| `fauna.ambient_ground` | `scatter:fauna_crawler` | `~[10, 10, 14]` | 12 | Makhluk darat kecil sesuai era (kalajengking/trilobit purba, anjing perang, atau *crawler*) |
| `fauna.aerial_scout` | `scatter:fauna_drone` | `~[10, 16, 14]` | 16 | Pengintai udara sesuai era (pterosaurus/elang, lentera, UAV pengintai, atau *drone*) |
| `fauna.critter_small` | `scatter:fauna_lizard` | `~[10, 6, 14]` | 8 | Reptil / makhluk darat kecil |
| `fauna.herbivore_med` | `scatter:fauna_deer` | `~[10, 16, 14]` | 16 | Fauna darat sedang sesuai era (rusa purba, kijang, unta, atau *walker*) |
| `fauna.bird_small` | `scatter:fauna_junglefowl` | `~[10, 10, 14]` | 10 | Burung liar / unggas sesuai era |
| `fx.fire` | `scatter:fx_fire` | `~[8, 12, 8]` | 12 | Lidah api berlapis (`lights` glow + blink) |
| `fx.smoke` | `scatter:fx_smoke` | `~[8, 10, 8]` | 10 | Gumpalan asap naik |

---

## 6. Lokasi File, Aturan Penamaan & Panduan Eksekusi Agen AI (Sekali Baca Langsung Jalan)

### A. Lokasi File & Aturan Penamaan (`server.ts` -> `THEMES_DIR`)
> **ID kanonik wajib.** Tema baru hanya boleh memakai `registryId` persis dari tabel §5 (`char.melee`, `fauna.herbivore_med`, `wall.perimeter_h`, …). `VOXEL_REGISTRY_ALIASES` (`char.spearman`, `fauna.deer`, `structure.gate.stone`, …) hanya kompatibilitas file tema lama yang akan dihapus; jangan dipakai di deliverable baru.
- **Root Project**: `/home/ryan/git/game/battle1` (folder `data/voxel-themes/`).
- **Aturan `theme_id`**: huruf kecil `a-z`, angka `0-9`, `-`, atau `_`, panjang `1..48` karakter, diawali huruf/angka, bukan `_meta` (regex `^[a-z0-9][a-z0-9_-]{0,47}$`).

| File | Wajib / Opsional | Keterangan |
| --- | --- | --- |
| `data/voxel-themes/<theme_id>.json` | **WAJIB dibuat** | File JSON utama berisi `{ id, name, updatedAt, projectiles?, textConfig?, bakeSettings?, factions?, terrainPalette?, music?, sfx?, entries[45] }`. Langsung terbaca otomatis oleh dropdown tema di **Tema Viewer**. |
| `data/voxel-themes/_meta.json` | **WAJIB diupdate** | Perbarui `activeThemeId` menjadi `"<theme_id>"` (pertahankan field lain seperti `defaultBakeSettings` jika ada) untuk langsung mengaktifkan tema baru sebagai tema aktif game. |
| `data/voxel-themes/<theme_id>.atlas.png` & `.atlas.json` | **JANGAN dibuat manual** | Otomatis di-generate oleh UI game saat user mengklik **"Bake Semua ke Server (1 Atlas 4096²)"** (atau endpoint `PUT /api/voxel-themes/:id/atlas`). |
| Script builder sementara (jika perlu) | Opsional | Taruh di `/tmp/` (atau hapus setelah menghasilkan `<theme_id>.json`) agar tidak mengotori repo. **Jangan ubah** `src/` atau `server.ts` saat hanya membuat tema baru. |

### B. Format Animasi Eksplisit (`VoxelAnimClip`)
Setiap klip pada `character.animations` berbentuk:
```json
{
  "idle":   { "duration": 1.8, "loop": true,  "tracks": { "arm": [[0,[0,0,0]],[0.5,[2,0,0]],[1,[0,0,0]]] } },
  "attack": { "duration": 0.9, "loop": false, "tracks": { "arm": [[0,[0,0,0]],[0.25,[-20,0,0]],[0.55,[55,0,0]],[1,[0,0,0]]] } }
}
```
- `timeRatio`: `0.0 .. 1.0`, sudut rotasi `[rx, ry, rz]` dalam **derajat**, `posOffset` `[dx, dy, dz]` opsional (dalam satuan voxel).

### C. Struktur File Tema, Customisasi Teks UI, Proyektil, Global Lighting & Audio (`data/voxel-themes/<theme_id>.json`)
1. Simpan file tema ke `data/voxel-themes/<theme_id>.json` (menyertakan **`textConfig`**, **`projectiles`**, serta opsional **`bakeSettings`**, **`music`**, dan **`sfx`** agar UI battle, fisika proyektil, pencahayaan bake/terrain, musik SNES MIDI, dan efek suara otomatis serasi dengan era/suasana tema!):
   ```json
   {
     "id": "<theme_id>",
     "name": "<Nama Tema>",
     "updatedAt": 1797439000000,
     "bakeSettings": {
       "sunIntensity": 1.0,
       "ambientIntensity": 1.0,
       "aoRays": 5,
       "maxSupersample": 3,
       "sharpen": false,
       "gamma": 1.0,
       "sunAzimuth": 151,
       "sunElevation": 58
     },
     "projectiles": {
       "archer":           { "shape": "line", "speed": 700,  "length": 12, "weight": 0.01, "areaRadius": 0,  "color": [1.0, 0.86, 0.36, 0.88], "blendMode": "normal",   "size": 2 },
       "crossbowman":      { "shape": "line", "speed": 850,  "length": 14, "weight": 0.015,"areaRadius": 0,  "color": [1.0, 0.94, 0.65, 0.92], "blendMode": "normal",   "size": 2 },
       "fire_archer":      { "shape": "line", "speed": 120,  "length": 8,  "weight": 1.8,  "areaRadius": 9,  "color": [1.0, 0.45, 0.14, 0.95], "blendMode": "additive", "size": 3, "trail": true },
       "laser_rifle":      { "shape": "line", "speed": 2500, "length": 14, "weight": 0,    "areaRadius": 0,  "color": [0.25, 0.92, 1.0, 0.85], "blendMode": "additive", "size": 2 },
       "horse_archer":     { "shape": "line", "speed": 620,  "length": 11, "weight": 0.01, "areaRadius": 0,  "color": [1.0, 0.84, 0.36, 0.85], "blendMode": "normal",   "size": 2 },
       "direct_artillery": { "shape": "line", "speed": 420,  "length": 14, "weight": 6.5,  "areaRadius": 6,  "color": [1.0, 0.72, 0.25, 0.96], "blendMode": "normal",   "size": 3 },
       "heavy_artillery":  { "shape": "ball", "speed": 52,   "length": 0,  "weight": 30,   "areaRadius": 14, "color": [1.0, 0.58, 0.18, 1.0],  "blendMode": "normal",   "size": 5, "trail": true }
     },
     "textConfig": {
       "commanderName": "<Nama Komandan>",
       "commanderSubtitle": "Buff Taktis",
       "playerFactionTag": "<P1>",
       "enemyFactionTag": "<AI>",
       "camBase": "Markas",
       "camMid": "Tengah",
       "camEnemy": "Musuh",
       "repairTitle": "Perbaikan Markas",
       "recruitTitle": "Rekrut Unit",
       "moneyLabel": "Uang",
       "goodsLabel": "Goods",
       "buffs": {
         "fire": { "name": "<Buff Serangan>", "effect": "+45% Power (12s)" },
         "speed": { "name": "<Buff Kecepatan>", "effect": "+35% Speed (12s)" },
         "defense": { "name": "<Buff Pertahanan>", "effect": "-30% Damage (12s)" }
       },
       "units": {
         "archer": { "shortLabel": "Ranged", "label": "Ranged Attacker", "count": 24 },
         "heavy_cavalry": { "shortLabel": "Fast", "label": "Fast Assault", "count": 6 }
       }
     },
     "entries": [
       {
         "id": "<theme_id>_char_melee",
         "name": "Melee Attacker (<Nama Tema>)",
         "at": 1797439000000,
         "character": { "...hasil kompilasi repairCharacter..." },
         "assetKind": "character",
         "themeId": "<theme_id>",
         "registryId": "char.melee",
         "gameSlot": { "kind": "unit", "id": "spearman" }
       }
     ]
   }
   ```
   > **Aturan Balistik Proyektil (`projectiles`) & Jumlah Unit (`units.<id>.count`)**:
   > - `shape`: tipe render **`"line"`** (garis/peluru/laser), **`"ball"`** (bola/mortir bulat), atau **`"box"`** (kotak/blok/baut). *(Juga menerima `"garis"`/`"bola"`/`"kotak"`.)*
   > - `size`: ukuran diameter piksel untuk `"ball"` & `"box"`.
   > - `speed` (m/s): engine menghitung sudut luncur (`launchAngle`) terhadap jarak target (`1 world unit = 0.30m`). Jika cepat (`>= 180 m/s`, seperti senapan/laser/`railgun`), peluru **otomatis meluncur lurus mendatar (`arcHeight = 0`) tanpa melengkung ke atas dulu**.
   > - `length`: panjang garis streak (dipakai saat `shape: "line"`).
   > - `weight` (kg): `0` untuk laser/energi tanpa massa; `0.01` untuk peluru senapan; `0.05` untuk panah; `20–30` untuk mortir/howitzer.
   > - `areaRadius`: `0` = strictly single individu (`maxHits = 1`); `> 0` = radius splash AoE.
   > - `color`: `[r, g, b, a]` (skala `0..1` atau `0..255`).
   > - `blendMode`: `"additive"` (laser/plasma menyala) atau `"normal"` (peluru/panah/mortir biasa).
   > - `textConfig.units.<unitId>.count`: jumlah unit yang lahir dalam **1× rekrutmen** (mis. `5` tank untuk `heavy_cavalry`, `20` senapan untuk `archer`). `popCost` otomatis menyesuaikan proporsi awak bila `popCost` tidak ditulis manual.
   >
   > **Aturan Global Lighting & Bake (`bakeSettings`, opsional namun direkomendasikan)**:
   > Setting ini dipakai **serempak** saat bake sprite + bayangan tanah (`schemaVersion: 10`) **dan** saat merender matahari di terrain 2.5D (`sunAzimuth`, `sunElevation`, `sunIntensity`, `ambientIntensity`):
   > - `sunIntensity` (`0..2.0`, default `1.0`) & `ambientIntensity` (`0..2.0`, default `1.0`)
   > - `sunAzimuth` (`0..360°`, default `151`) & `sunElevation` (`15..85°`, default `58`) — arah & tinggi sinar matahari
   > - `aoRays` (`0..16`, default `5`) — jumlah ray hemisphere AO
   > - `maxSupersample` (`1..4`, default `3`; `1` = 1:1 resolusi game tercepat) & `sharpen` (`boolean`, default `false`)
   > - `gamma` (`0.5..2.2`, default `1.0`) — koreksi gamma warna voxel sekaligus kurva transparansi bayangan tanah
   > - `ruinHeightRatio` (`0.12..0.75`, default `0.34`), `wallRuinHeightRatio` (`0.08..0.60`, default `0.22`), `ruinSpread` (`0.05..0.40`, default `0.16`), `ruinScorch` (`0..1`, default `0.35`) — tuning reruntuhan bangunan/tembok/artileri saat hancur
2. Aktifkan tema di `data/voxel-themes/_meta.json`:
   ```json
   { "activeThemeId": "<theme_id>" }
   ```
   *(Pertahankan field `defaultBakeSettings`/`defaultUpdatedAt` bila sudah ada di `_meta.json`.)*
3. **JANGAN lupa**: `assetKind` (`"character"` untuk `def.kind === "character"`, `"prop"` untuk lainnya) dan `gameSlot` diambil persis dari `VOXEL_ASSET_REGISTRY` di [src/data/voxelAssetRegistry.ts](file:///home/ryan/git/game/battle1/src/data/voxelAssetRegistry.ts).

### D. Script Kompilasi & Validasi 1-Perintah (Bun)
Agen AI **tidak perlu membaca `src/engine/voxel.ts` maupun `data/voxel-themes/*.json`**; cukup tulis script di `/tmp/` yang membangun 45 objek `{ registryId, character }` memakai `ops`, `animPreset`, dan `sharedPalette` lalu kompilasi & validasi sekaligus dengan helper berikut:

```ts
import { VOXEL_ASSET_REGISTRY, themeKindToGeneratorKind } from './src/data/voxelAssetRegistry.ts';
import { repairCharacter, validateCharacter } from './src/engine/voxel.ts';

// rawAssets: Record<registryId, rawCharacterWithOpsAndAnimPreset>
const entries = VOXEL_ASSET_REGISTRY.map((def) => {
  const assetKind = themeKindToGeneratorKind(def.kind);
  const raw = rawAssets[def.id];
  if (!raw.palette && sharedPalette) raw.palette = sharedPalette;
  const { character, fixes } = repairCharacter(raw, assetKind);
  if (!character) throw new Error(`Unrepairable: ${def.id}`);
  if (raw.lights) character.lights = raw.lights; // repairCharacter membuang lights!
  const val = validateCharacter(character, assetKind);
  if (val.errors.length) {
    throw new Error(`${def.id} invalid: h=${val.height}/${def.maxHeight} err=${val.errors.join('; ')}`);
  }
  if (val.height > def.maxHeight) {
    console.warn(`${def.id} melebihi target normal (${val.height}/${def.maxHeight}) — OK untuk titan/raksasa/mount besar.`);
  }
  if (fixes.length) console.warn(`${def.id} fixes:`, fixes);
  return {
    id: `${THEME_ID}_${def.id.replace(/\./g, '_')}`,
    name: `${def.label.en} (${THEME_NAME})`,
    at: Date.now(),
    character,
    assetKind,
    themeId: THEME_ID,
    registryId: def.id,
    gameSlot: def.gameSlot,
  };
});

await Bun.write(
  `data/voxel-themes/${THEME_ID}.json`,
  JSON.stringify({
    id: THEME_ID,
    name: THEME_NAME,
    updatedAt: Date.now(),
    ...(bakeSettings ? { bakeSettings } : {}),
    ...(projectiles ? { projectiles } : {}),
    ...(textConfig ? { textConfig } : {}),
    ...(factions ? { factions } : {}),
    ...(terrainPalette ? { terrainPalette } : {}),
    ...(music ? { music } : {}),
    ...(sfx ? { sfx } : {}),
    entries,
  }),
);
const prevMeta = await Bun.file('data/voxel-themes/_meta.json').json().catch(() => ({}));
await Bun.write('data/voxel-themes/_meta.json', JSON.stringify({ ...prevMeta, activeThemeId: THEME_ID }, null, 2) + '\n');
```

---

## 7. Kontrak Audio Tema: Musik SNES MIDI (`music`) & Efek Suara (`sfx`)

Agar tema punya atmosfer musik & efek suara sesuai era (misal: seruling shakuhachi & taiko untuk Samurai, synth/laser untuk Sci-Fi, brass & snare untuk PD2/Modern, atau harpa/pad untuk Fantasi) **tanpa file `.mp3`/`.wav` eksternal**, agen dapat mengisi field opsional `music` dan `sfx` langsung di dalam `data/voxel-themes/<theme_id>.json`. Slot yang tidak diisi akan otomatis fallback ke audio bawaan game.

**Bila user meminta "tema lengkap"**: isi **keempat** slot `music` dan **kedelapan** slot `sfx`. Yang bisa di-theme hanya 8 slot SFX di bawah; suara lain (pilih unit, langkah baris, teriakan perang, erangan mati) tetap memakai sintesis bawaan. Tidak ada file audio yang dibaca server — semua di-sintesis saat runtime, jadi cukup JSON.

### A. Musik Tema (`music?: ThemeMusicPack`) — Format SNES 8-Channel Step Sequencer
Setiap lagu di-synthesize real-time oleh `SnesMidiEngine` ([src/lib/snesMidi.ts](file:///home/ryan/git/game/battle1/src/lib/snesMidi.ts)) memakai array notasi langkah 16th-note (1 ketuk = 4 step, 1 bar 4/4 = 16 step).

- **4 Slot Musik (`ThemeMusicSlot`)**:
  - `menu` — Musik lobi / layar judul (`loop: true`, disarankan 64–128 step, BPM 82–112).
  - `battle` — Musik pertempuran utama (`loop: true`, disarankan 64–192 step, BPM 116–154).
  - `victory` — Fanfare kemenangan (`loop: false`, disarankan 32–64 step).
  - `defeat` — Lagu kekalahan (`loop: false`, disarankan 32–64 step).

- **Struktur Objek Lagu (`ThemeMusicSongInput`)**:
  ```json
  {
    "bpm": 124,
    "totalSteps": 64,
    "loop": true,
    "echoWet": 0.25,
    "channels": [
      {
        "instrument": "flute",
        "pan": -0.15,
        "gain": 0.22,
        "notes": [
          [0, 69, 4, 96],
          [4, 72, 4, 92],
          [8, 74, 8, 100]
        ]
      }
    ]
  }
  ```
  - `bpm`: `40..240`
  - `totalSteps`: `16..1024` (kelipatan 16 sangat disarankan agar looping mulus per bar)
  - `loop`: `boolean` (default `true`; pakai `false` untuk `victory`/`defeat`)
  - `echoWet`: `0..0.8` (kadar gema/reverb gaya SNES)
  - `channels`: daftar channel instrumen (`pan`: `-1.0..1.0`, `gain`: `0.02..0.6`)
  - Tiap item di `notes` berbentuk tuple `[step16th, midiNote, dur16th, velocity]`:
    - `step16th`: `0 .. totalSteps - 1`
    - `midiNote`: `12..120` (contoh acuan: `C3=48`, `D3=50`, `E3=52`, `F3=53`, `G3=55`, `A3=57`, `C4=60`, `D4=62`, `E4=64`, `F4=65`, `G4=67`, `A4=69`, `B4=71`, `C5=72`, `D5=74`, `E5=76`; khusus perkusi `kick`/`snare`/`hat`/`taiko` pitch dipakai ringan/boleh `36..60`)
    - `dur16th`: `1..64` (durasi dalam kelipatan not 1/16)
    - `velocity`: `10..127`
  - `id`: opsional; default `<theme_id>_<slot>`.
  - `loop` default per slot: `true` untuk `menu`/`battle`, `false` untuk `victory`/`defeat`.
  - Channel tanpa `notes` valid dibuang; lagu tanpa channel valid **diabaikan** dan slot itu fallback ke track bawaan. Semua angka di-clamp ke rentang di atas (nilai di luar rentang tidak error, tapi jangan diandalkan). Gaya SNES = maksimal **8 channel** per lagu.

- **13 Instrumen Tersedia (`SnesInstrument`)**:
  - Melodi/Harmoni: `'brass'`, `'strings'`, `'lead'`, `'arp'`, `'pad'`, `'bass'`, `'plucked'` (petik: guzheng/koto/harpa/gitar), `'flute'` (tiup: dizi/shakuhachi/seruling), `'synth_lead'` (lead elektronik tajam/retro Sci-Fi)
  - Perkusi: `'kick'`, `'snare'`, `'hat'`, `'taiko'` (drum perang resonansi dalam)

### B. Efek Suara Tema (`sfx?: ThemeSfxPack`) — Resep Multi-Layer Web Audio
Setiap aksi game dapat diberi resep sintesis Web Audio sendiri via `sfx` ([src/lib/audio.ts](file:///home/ryan/git/game/battle1/src/lib/audio.ts)), sehingga tema Futuristik bisa memakai bunyi laser/ledakan plasma, sedangkan tema Samurai memakai desing panah/tebasan katana & terompet kerang/taiko.

- **8 Slot Efek Suara (`ThemeSfxSlot`)**:
  - `'ranged'` — Tembakan/lemparan pasukan jarak jauh (panah, peluru, laser rifle)
  - `'melee'` — Benturan/tebasan jarak dekat
  - `'heavyArtillery'` — Tembakan & hantaman artileri berat lengkung (trebuchet, mortir, howitzer)
  - `'directArtillery'` — Tembakan artileri tembak langsung (ballista, meriam, railgun)
  - `'horn'` — Terompet komando / sinyal serang
  - `'drum'` — Tabuhan genderang / perintah gerak
  - `'collapse'` — Suara benteng/tembok/menara runtuh
  - `'click'` — Klik UI (tombol rekrut, tab, panel)

- **Struktur Patch (`ThemeSfxPatch`) & Layer (`ThemeSfxLayer`)**:
  ```json
  {
    "sfx": {
      "ranged": {
        "label": "Laser Pulse",
        "layers": [
          { "kind": "tone", "wave": "sawtooth", "fStart": 1400, "fEnd": 240, "dur": 0.14, "gain": 0.11 },
          { "kind": "noise", "filter": "bandpass", "fStart": 3200, "fEnd": 900, "q": 3.0, "dur": 0.08, "gain": 0.07 }
        ]
      },
      "drum": {
        "label": "War Taiko",
        "layers": [
          { "kind": "tone", "wave": "sine", "fStart": 125, "fEnd": 42, "dur": 0.28, "gain": 0.28 },
          { "kind": "noise", "filter": "lowpass", "fStart": 650, "dur": 0.09, "gain": 0.12 }
        ]
      }
    }
  }
  ```
  - Maksimal **6 layer** per patch.
  - Field tiap `ThemeSfxLayer`:
    - `kind`: `'tone' | 'noise'` (wajib)
    - `wave`: `'sine' | 'square' | 'sawtooth' | 'triangle'` (untuk `kind: 'tone'`)
    - `filter`: `'lowpass' | 'bandpass' | 'highpass'` (opsional, direkomendasikan untuk `noise`)
    - `fStart`: `20..16000` Hz (wajib)
    - `fEnd`: `20..16000` Hz (opsional, sweep eksponensial dari `fStart` ke `fEnd`)
    - `q`: `0.4..12` (opsional, resonansi filter)
    - `dur`: `0.02..1.2` detik (wajib)
    - `delay`: `0..0.6` detik (opsional, jeda layer)
    - `gain`: `0.005..0.45` (opsional, volume layer)

---

### C. Template Cepat Audio (salin lalu ganti nada/instrumen)
Audio adalah **deliverable tema**, bukan pelengkap: bila user meminta "tema lengkap dengan musik", isi keempat slot `music` + kedelapan slot `sfx`. Referensi kerja nyata: [battle1-audio/samurai_sengoku.audio.json](file:///home/ryan/git/game/battle1/battle1-audio/samurai_sengoku.audio.json) (isinya identik dengan `music`/`sfx` di `samurai_sengoku.json`). File `.mp3` di `battle1-audio/` hanya untuk trailer/video — **engine tidak memutar file audio**, semua sintesis live.

```json
{
  "music": {
    "menu":    { "bpm": 96,  "totalSteps": 64,  "loop": true,  "echoWet": 0.3, "channels": [ { "instrument": "flute",  "pan": 0.1, "gain": 0.22, "notes": [[0,69,4,96],[4,72,4,92]] }, { "instrument": "pad", "pan": -0.2, "gain": 0.16, "notes": [[0,45,16,60]] } ] },
    "battle":  { "bpm": 132, "totalSteps": 128, "loop": true,  "echoWet": 0.2, "channels": [ { "instrument": "taiko", "pan": 0, "gain": 0.3, "notes": [[0,48,2,110]] }, { "instrument": "plucked", "pan": 0.3, "gain": 0.2, "notes": [[0,62,4,90]] } ] },
    "victory": { "bpm": 112, "totalSteps": 32,  "loop": false, "echoWet": 0.25, "channels": [ { "instrument": "brass", "pan": 0, "gain": 0.25, "notes": [[0,60,4,100],[4,64,4,100],[8,67,8,105]] } ] },
    "defeat":  { "bpm": 82,  "totalSteps": 32,  "loop": false, "echoWet": 0.35, "channels": [ { "instrument": "strings", "pan": 0, "gain": 0.22, "notes": [[0,57,8,80],[8,53,8,75]] } ] }
  },
  "sfx": {
    "ranged": { "label": "Arrow Volley", "layers": [ { "kind": "noise", "filter": "bandpass", "fStart": 2800, "fEnd": 700, "q": 2.5, "dur": 0.12, "gain": 0.09 } ] },
    "melee": { "label": "Katana Clash", "layers": [ { "kind": "tone", "wave": "square", "fStart": 1800, "fEnd": 400, "dur": 0.08, "gain": 0.08 }, { "kind": "noise", "filter": "highpass", "fStart": 3000, "dur": 0.06, "gain": 0.07 } ] },
    "heavyArtillery": { "label": "Siege Boom", "layers": [ { "kind": "tone", "wave": "sine", "fStart": 90, "fEnd": 30, "dur": 0.5, "gain": 0.3 }, { "kind": "noise", "filter": "lowpass", "fStart": 800, "dur": 0.3, "gain": 0.18 } ] },
    "directArtillery": { "label": "Ballista", "layers": [ { "kind": "tone", "wave": "sawtooth", "fStart": 300, "fEnd": 90, "dur": 0.15, "gain": 0.14 } ] },
    "horn": { "label": "War Horn", "layers": [ { "kind": "tone", "wave": "sawtooth", "fStart": 220, "fEnd": 330, "dur": 0.5, "gain": 0.16 } ] },
    "drum": { "label": "Taiko", "layers": [ { "kind": "tone", "wave": "sine", "fStart": 125, "fEnd": 42, "dur": 0.28, "gain": 0.28 }, { "kind": "noise", "filter": "lowpass", "fStart": 650, "dur": 0.09, "gain": 0.12 } ] },
    "collapse": { "label": "Rubble", "layers": [ { "kind": "noise", "filter": "lowpass", "fStart": 420, "dur": 0.9, "gain": 0.22 } ] },
    "click": { "label": "UI Click", "layers": [ { "kind": "tone", "wave": "square", "fStart": 900, "fEnd": 600, "dur": 0.03, "gain": 0.05 } ] }
  }
}
```
Validasi cepat: `bun -e 'const j=await Bun.file(process.argv[1]).json(); for (const s of ["menu","battle","victory","defeat"]) if(!j.music?.[s]) throw new Error("music."+s+" kosong"); for (const s of ["ranged","melee","heavyArtillery","directArtillery","horn","drum","collapse","click"]) if(!j.sfx?.[s]) throw new Error("sfx."+s+" kosong"); console.log("audio ok")' data/voxel-themes/<theme_id>.json`

---

### D. Faksi & Aktor Pemimpin (`factions?: ThemeFactionActor[]`) — Potret Voxel 3D di Menu & HUD
Supaya pilihan **"Benteng Anda (Kiri)"**, **"Benteng AI Musuh (Kanan)"**, tag benteng, nama komandan, dan foto/potret pemimpin menggunakan tokoh & figur voxel era tema (bukan Liu Bei / Cao Cao / Sun Quan bawaan), sertakan array `factions` berisi **3 faksi** khas tema:
```json
{
  "factions": [
    {
      "id": "oda",
      "name": "ODA CLAN",
      "tag": "織",
      "actorName": "Oda Nobunaga",
      "actorTitle": "Lord of Owari",
      "color": "#B83A2A",
      "voxelSlot": "char.fast_assault"
    },
    {
      "id": "takeda",
      "name": "TAKEDA CLAN",
      "tag": "武",
      "actorName": "Takeda Shingen",
      "actorTitle": "Tiger of Kai",
      "color": "#2B4C7E",
      "voxelSlot": "char.heavy_melee"
    },
    {
      "id": "uesugi",
      "name": "UESUGI CLAN",
      "tag": "上",
      "actorName": "Uesugi Kenshin",
      "actorTitle": "Dragon of Echigo",
      "color": "#2E6F40",
      "voxelSlot": "char.melee"
    }
  ]
}
```
- **Cara kerja potret voxel**: Game ([src/lib/voxelPortrait.ts](file:///home/ryan/git/game/battle1/src/lib/voxelPortrait.ts) & [src/components/HistoricalArt.tsx](file:///home/ryan/git/game/battle1/src/components/HistoricalArt.tsx)) merender otomatis model 3D voxel karakter ke kotak potret menu & dock komandan battle.
- `voxelSlot` (opsional): ID slot karakter di tema (mis. `"char.fast_assault"`, `"char.heavy_melee"`, `"char.melee"`, `"char.special_ranged"`).
- `voxelCharacter` (opsional): Jika agen ingin membuat figur voxel **komandan/aktor khusus** terpisah dari 45 unit tema, boleh menyisipkan objek `VoxelCharacter` lengkap langsung di `factions[i].voxelCharacter`.

### E. Warna UI Tema (`uiTheme?: ThemeUiTheme`)
Semua panel, tombol, border, teks, dan background UI game memakai warna tema (CSS variables `--ui-*`). Isi bila ingin chrome UI menyatu dengan era:
```json
{
  "uiTheme": {
    "background": "#17120c", "panel": "#3a2a1b", "panelDeep": "#241a11",
    "inset": "#150f0a", "border": "#8a6a3f", "accent": "#c08a36",
    "accentText": "#140f0a", "text": "#f0e2c8", "textDim": "#b7a486"
  }
}
```
Semua field opsional `#RRGGBB`; yang kosong memakai default bawaan. Jika `uiTheme` tidak ada/parsial, warna panel diturunkan dari `terrainPalette` (soil/road/grass/cliff), jadi tema tetap senada. Ikon rekrutmen unit diambil dari tipe slot (bukan data aset), jadi tema baru otomatis punya ikon.

### F. Balance Stat Per Tema (`unitStats?: ThemeUnitStats`)
Override stat unit untuk tema ini; tanpa field ini dipakai balance global:
```json
{
  "unitStats": {
    "archer": { "hp": 65, "attack": 15, "speed": 22, "range": 140 },
    "heavy_artillery": { "range": 120, "siegeDamage": 90 }
  }
}
```
Key = `UnitTypeId` (`spearman, shieldman, halberdier, archer, crossbowman, fire_archer, laser_rifle, heavy_cavalry, horse_archer, heavy_artillery, direct_artillery, field_medic`). Field yang boleh di-override: `hp, attack, defense, speed, range, siegeDamage, soldiersPerSquad, ammo, turnRadius, footprint`. `range` hanya plafon; jarak efektif ranged tetap dihitung engine (speed+massa+drag, kini ½ sebelumnya). Engine mengembalikan stat ke baseline sebelum menerapkan tema, jadi tema tidak saling bocor.

### G. Palet Peta & Medan Tempur (`terrainPalette?: ThemeTerrainPalette`)
Supaya tanah, jalan, batu benteng, tebing, sungai, pratinjau peta menu, minimap, dan **Editor Peta (Offline)** ikut menyesuaikan warna ekosistem tema (mis. pasir gurun, regolith abu-abu bulan, es arktik, atau padang hijau):
```json
{
  "terrainPalette": {
    "soilDry": "#C9A466",
    "soilRich": "#A88248",
    "grassPrimary": "#A38B52",
    "grassSecondary": "#B89E60",
    "roadDirt": "#B89358",
    "stonePaver": "#B8A88C",
    "cliffStone": "#997C56",
    "waterShallow": "#489AA8",
    "waterDeep": "#235E73",
    "hazeDay": "#E3CFA8"
  }
}
```
*(Semua field bersifat opsional `#RRGGBB`; jika dihilangkan, game memakai warna bawaan standar atau fallback otomatis untuk nama tema desert/moon.)*

---

## 8. Voxel from Image (Non-AI) & Animasi Dasar
Tab **Image** di **Tema & Template Studio** mengubah spritesheet 2×4 (depan/samping/belakang × 4 kolom pose) menjadi voxel lewat `reconstruct2x4ImageToVoxelCharacter` ([src/lib/imageToVoxel.ts](file:///home/ryan/git/game/battle1/src/lib/imageToVoxel.ts)) — murni algoritma, tanpa AI/LLM.

- **Mode `character`** (default): segmentasi humanoid ke 8 part kanonik `pelvis, torso, head, armL, armR, legL, legR, weaponR` (+ `shieldL` bila grip perisai), lalu otomatis membangkitkan 4 klip FK dasar: `idle`, `walk` (ekstrem di `t=0.0` & `0.5`), `attack`, `death`. Parameter UI: tinggi voxel, jumlah warna (median-cut), pose T/A, jenis senjata, grip, `Spin90`, serta `Use old anims` (menyalin `animations` dari aset yang sedang aktif — berguna saat menimpa slot yang sama).
  - Jadi untuk unit humanoid **tidak wajib AI**; hasil from-image sudah punya animasi gerak dasar dan langsung lolos `REQUIRED_ANIMS` setelah `repairCharacter`.
- **Mode `prop`**: seluruh voxel digabung jadi **satu part `body`** + satu klip `idle` (ayun ringan). Cocok untuk batu, pohon, bangunan, dan fauna ambient. Tidak ada part kaki terpisah, jadi tidak ada gait/attack.
- **Kijang / fauna (`fauna.herbivore_med` → slot `scatter:fauna_deer`)**: slot fauna membaca **4 frame `idle` × 8 arah** (baker mengulang frame yang ada) dari `idle`, bukan `walk`. Artinya hasil from-image mode `prop` **sudah cukup** untuk kijang diam/ayun ambient tanpa AI. Kalau ingin kijang benar-benar berjalan dengan kaki berartikulasi (part `legFL/FR/BL/BR`, `neck`, `head`) atau punya `attack`, itu **di luar** kemampuan segmentasi from-image — harus dioverride manual di `animations`/`parts` atau digenerate AI, lalu tetap validasi via `validateCharacter`.
- **Aturan apply**: pilih `imgKind` sesuai slot target (humanoid → `character`, fauna/prop/bangunan → `prop`), klik **Pakai Ini**, lalu **Apply ke Tema**. Hasil from-image memakai nama part kanonik sehingga `mapFramesToGameKeys` dan baker atlas langsung mengenalinya.
- **Keterbatasan from-image**: butuh sheet 2×4 (bukan foto tunggal); bagian yang tertutup di satu pandangan direkonstruksi dari pandangan lain; tidak ada inferensi skeletal quadruped; prop kustom non-humanoid tetap satu part. Jangan menulis `rig: "fk"` + `parent` palsu pada hasil prop satu-part.

---

## 9. Tips & Trik Produksi Cepat (untuk Agent Berikutnya)

1. **Satu builder TS + helper grid, bukan puluhan file.** Buat `/tmp/build_<tema>.ts` yang mengimpor hanya `VOXEL_ASSET_REGISTRY`, `themeKindToGeneratorKind`, `repairCharacter`, `validateCharacter`. Tulis helper `makeGrid(sx,sy,sz)` dengan `set/get/box/ellip/line`; layer disimpan sebagai `layers[y] = string` panjang `sx*sz` (indeks `z*sx + x`). Ini jauh lebih cepat dan deterministik daripada menyusun `ops` rumit, dan bisa langsung dipatch per part.
2. **Koordinat part = absolut di root.** `offset` part adalah posisi di ruang dunia/root meski punya `parent`; `parent` hanya untuk pewarisan animasi FK. Jadi bbox total cukup dihitung dari `min(offset)` dan `max(offset + size)`. Tulis target bbox sebagai assertion di akhir builder.
3. **Jangan percaya bentuk hanya dari angka.** Render pratinjau cepat sebelum menulis tema: proyeksi top-down (ambil `y` tertinggi per `(x,z)`) untuk lahan/sawah/atap, dan proyeksi depan (ambil `z` tertinggi per `(x,y)`) untuk gerbang/fasad. Skrip Python/PIL sementara di `/tmp` langsung memperlihatkan kolam bulat jelek, bukaan sempit, atau atap bocor sebelum bake.
4. **Sawah/lahan: petak rectilinear, bukan `ellip` raksasa.** Pakai 6–10 petak persegi panjang bertangga dengan pematang 1–2 voxel, saluran air cekung, baris tanaman (`z % 4`) dan gradasi warna antar petak. Bentuk tepi dibuat bertangga/asimetris (`insideField(x,z)` berbasis rentang x per pita z + lekuk kecil), bukan superellips/lingkaran.
5. **Gerbang: ukur bukaan dari voxel, bukan dari bbox.** Setelah `gateBody` dibangun, hitung run `'0'` terpanjang pada baris `y=1`, `y=25`, `y=45` di `z` tengah. Target **≥100 voxel** bersih; pastikan `bastionL/R` digeser keluar (`±51` ke luar) dan daun pintu masuk relung dinding atau minimal sejajar dinding, dengan track `idle` pintu statis. Jangan biarkan part lain (bastion, tiang, pintu) mencuri lebar bukaan.
6. **Detail cepat & hemat token:** pola bata (`y%6`, `(x+z+course)%13`), garis atap/ilalang bergaris (`(dx+dz+y)%5`), kanopi pohon dari 6–12 `ellip` pipih kecil (`ry <= 0.5*rx`) bertumpuk lalu dikurangi warna `'0'`, dan baris padi dari modulo. Gunakan hash sinus deterministik `sin(x*127.1+z*311.7)*43758.5453` sebagai pengganti `Math.random()` agar hasil stabil dan bisa diulang.
7. **Validasi bertahap, jangan menunggu 45 aset selesai.** Setelah tiap kelompok (unit, struktur, flora) langsung panggil `validateCharacter(character, 'character' | 'prop')`, cek `height <= maxHeight`, cek part `<=200`, dan cek `layers.length === sy`. Ingat: validator mode `prop` hanya mewajibkan `idle`, jadi **assert manual** animasi wajib lain (`siege`: `idle`+`attack`, `support.field_medic`: `idle,walk,attack,death`, pohon/fauna: `idle` bergerak).
8. **Jangan lupa `lights` setelah `repairCharacter`.** `repairCharacter` membuang `lights`; selalu tempel ulang `if (raw.lights) character.lights = raw.lights;` dan cek key warna lampu (`j`, `k`, `m`, dst.) ada di palette. Hindari memakai `'0'` di palette karena reserved untuk udara.
9. **Animasi non-character cukup `idle` + minimal 1 track non-kosong.** Part statis boleh memakai track 2-frame `[[0,[0,0,0]],[1,[0,0,0]]]`; part bergerak (bendera, dedaunan, pintu) pakai keyframe lokal. Untuk `rig: "fk"`, tulis `parent` eksplisit di tiap part (root `parent: ""`) dan pastikan nama part kanonik untuk karakter.
10. **Setelah JSON ditulis:** update `_meta.json` dengan mempertahankan field lama, cek `entries.length===45` dan semua `registryId` unik/persis registry, cek file JSON valid, lalu **hapus semua skrip/gambar sementara di `/tmp`**. Jangan menyentuh `src/` atau `server.ts`; repo sering sudah berisi perubahan user lain. Minta user klik **"Bake ke Server (Inkremental)"** / **"Full Bake"**, lalu uji unit berbaris melewati gerbang di game (bukan hanya melihat pratinjau).

---

## 10. Checklist Anti-Gagal Sebelum Menyatakan Selesai
- [ ] Total `entries.length === 45` dan **semua** lolos `validateCharacter` dengan `errors.length === 0`; `height` boleh melebihi `def.maxHeight` untuk titan/raksasa/mount besar.
- [ ] `wall.perimeter_h` ukuran **`[164, 74, 32]`** (sumbu X), `wall.perimeter_v` ukuran **`[32, 74, 164]`** (sumbu Z), `wall.corner_bastion` **`[104, 78, 104]`**, `wall.barricade` **`[128, 54, 22]`**.
- [ ] `structure.main_gate` lebar **`276`** (`[-138..+138]`) — **dipecah menjadi beberapa part karena `maxPartSize` prop = 200** (mis. 2 sayap + 2 bastion + badan gerbang; bentang total X 276). **Bukaan jalan bersih ≥`100` voxel**, bastion digeser keluar agar tidak menyempitkan jalur, dan **pintu selalu terbuka/direses ke dinding** (tidak menutup jalan). `structure.bridge` panjang **`200`** (sumbu X), `structure.resource_field` luas **`172×172`** (petak sawah rectilinear, bukan basin `ellip`), `structure.defense_tower` **`~100×160×100`**.
- [ ] Flora (`prop.flora.*`) berupa rumpun 3–5 tanaman/pohon bercabang **tanpa** piringan tanah hijau solid di bawahnya.
- [ ] Semua karakter (normal `y <= 20`; titan/raksasa boleh lebih) & kavaleri (`y <= 24`) punya **`idle`, `walk`, `attack`, `death`** (`walk` wajib menggerakkan kaki/tangan); semua `siege` punya **`idle`, `attack`**; semua `tree` punya **`idle`** bergerak.
- [ ] Sertakan `factions` (3 faksi + komandan + `voxelSlot`/`voxelCharacter`) agar pilihan faksi & potret aktor memakai voxel tema, bukan default Tiga Kerajaan.
- [ ] Setiap aset beranimasi menulis **`"rig": "fk"`** dan `"parent"` eksplisit pada tiap part (tanpa keduanya engine memakai legacy flat; hasil bisa beda). Nama part humanoid wajib kanonik.
- [ ] Setelah `repairCharacter`, **`character.lights = raw.lights`** ditempel ulang (repair membuang field `lights`). Semua aset non-character punya `animations.idle` dengan minimal satu track; semua aset `character` punya `idle, walk, attack, death` (preset atau eksplisit) dengan track yang menggerakkan part.
- [ ] Ukuran tiap part `<= 200` (prop) / `<= 28` (character) dan `pivot`/`offset` dalam `-200..200` / `-48..48`; `size` bukan bilangan bulat positif akan di-clamp/dibulatkan.
- [ ] Script builder mengimpor hanya `VOXEL_ASSET_REGISTRY`, `themeKindToGeneratorKind`, `repairCharacter`, `validateCharacter`; script sementara dihapus setelah JSON tema jadi.
- [ ] Jika tema menyertakan `music` / `sfx`, pastikan memakai slot & instrumen valid (`plucked`, `flute`, `taiko`, `synth_lead`, dll.), semua 4 slot `music` + 8 slot `sfx` terisi bila diminta, dan uji putar sebentar di panel **Musik & SFX Tema** pada **Tema Viewer**. Referensi: `battle1-audio/samurai_sengoku.audio.json`.
- [ ] Beri tahu user untuk klik **"Bake ke Server (Inkremental)"** di **Tema Viewer** (atau **"Full Bake"** setelah mengubah lighting/post) agar atlas sprite di game ter-update.

---

## 11. Tool Preview & Tips Artistik (dipakai pada tema Romance 3 Kingdom)

**Tool preview voxel:** [`scripts/render-voxel-theme-preview.py`](file:///home/ryan/git/game/battle1/scripts/render-voxel-theme-preview.py) membaca JSON tema hasil compile lalu merender PNG isometrik / depan / samping. Ini cara tercepat melihat atap bocor, bukaan gerbang tertutup, atau kanopi datar sebelum bake.

```bash
# semua struktur & wall, isometrik
python3 scripts/render-voxel-theme-preview.py --theme romance_3_kingdom --view iso --scale 3
# aset tertentu, tiga sudut
python3 scripts/render-voxel-theme-preview.py --theme romance_3_kingdom \
  structure.main_gate structure.command_hq --view all --scale 3
# pakai path JSON langsung
python3 scripts/render-voxel-theme-preview.py data/voxel-themes/romance_3_kingdom.json \
  wall.perimeter_h --view front --out-dir /tmp/voxel-previews
```

Butuh Pillow (`python3 -m pip install pillow`). Output default `/tmp/voxel-previews/<view>_<registry.id>.png`. Isometrik memakai urutan pelukis `(x+z, y)`; front memakai `z` terdekat; side memakai `x` terdekat.

**Tips atap Tionghoa yang jauh lebih hidup:**
1. **Atap melengkung cekung, bukan limas lurus.** Untuk tiap lapis `t=0..h-1`, hitung `u=t/(h-1)` dan inset `f=1-(1-u)^2`. Insets `ix=round(maxIx*f)`, `iz=round(maxIz*f)`. Hasilnya eave lebar dan landai di bawah, lalu menajam ke ridge di atas. Ridge hanya selebar 3 voxel; jangan biarkan puncak menjadi pelat datar lebar.
2. **Pertahankan overhang dan tekuk sudut.** Eave 6–10 voxel lebih lebar dari badan bangunan, lalu tambah “tanduk” diagonal di 4 sudut: `(x0±k, yBase+ceil(k*0.72), z0±k)` dengan warna `N`/`4`. Ini yang membuat atap langsung terasa istana Tiongkok.
3. **Pola genteng adalah garis turun, bukan garis horizontal.** Di sisi depan/belakang pakai modulo `x % 5` (`0=M` gelap, `1=n` highlight, sisanya `L`); di sisi kiri/kanan pakai `z % 5`. Ridge dan ujung tanduk pakai emas `N`/`3`, eave bawah pakai `M`.
4. **Atap bertingkat (double eave) butuh lubang tengah.** Untuk `roofSkirt`, interpolasi dari eave luar ke hole bangunan atas, isi hanya cincin di luar hole, lalu beri trim emas di bibir hole. Jangan isi penuh—nanti bangunan atas tertimbun atap.
5. **Kanopi/awning/tenda: isi bidang penuh, jangan hanya tepi.** Kesalahan umum: hanya mewarnai perimeter lalu frame kayu menimpa seluruh kain → terlihat seperti rangka kosong. Isi semua `(x,z)` dengan permukaan miring (`y = yBase - round(t*2)`), beri underside `M`, dan valance menggantung hanya di eave depan. Untuk tenda, warna utama krem `J`/`y`; garis merah `2` hanya sebagai rusuk radial dari puncak ke sudut, bukan cincin konsentris.
6. **Bbox kontrak bersifat eksklusif.** `offset + size` adalah batas atas eksklusif. Grid inklusif `[-50..50]` menghasilkan size 101 dan max 51—sering meleset +1. Selalu assert `max === target.max` setelah compile. Untuk aset dengan footprint nominal, tulis `clipAsset(raw, min, max)` yang memotong layer per part; ini menjaga bbox tetap rapi tanpa membongkar desain.
7. **Perbaiki bukaan dari voxel, lalu cek dari depan.** Render `--view front` untuk gerbang: pastikan area tengah benar-benar `'0'` dan tidak ada part lain di bawah `y=52` yang menutup jalur. Daun pintu boleh besar dan merah, tetapi harus berada di luar `x=-50..49` dan masuk relung `z`.
8. **Warna atap biru-keabuan lebih membaca “tile Tiongkok” daripada hijau.** Contoh palette yang dipakai: `L #34536B`, `M #1E3445`, `n #547B93`, ridge `N #D8A830`, plaster `J #E8DCC0`, kolom `1 #A81E1E`. Palet per aset boleh berbeda; jangan ubah palette global flora/unit jika tidak perlu.
9. **Selesaikan dengan bake.** Setelah JSON valid, minta user klik **"Bake ke Server (Inkremental)"** / **"Full Bake"**, lalu uji unit berbaris melewati gerbang dan melihat bangunan dari 4 arah di game.

