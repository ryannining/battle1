# Analisa: test/cactus.json muncul gambar tapi tidak ada animasi — dan semua pohon tema juga diam di preview

Tanggal cek: 28 Des 2026, 18:20 WIB. File: `battle2/test/cactus.json` (89 KB, 18:19).
Halaman: Studio Tema & Benteng = `src/components/VoxelGeneratorView.tsx`.
Kesimpulan singkat: **bukan tombol play-nya yang mati — frame animasinya memang identik satu sama lain.**
Loop preview-nya jalan (`playing` default `true`, `VoxelGeneratorView.tsx:493`, loop `1275–1303` mengganti frame
berdasarkan waktu), tapi kalau semua frame hasil bake gambarnya sama, yang terlihat ya diam.

## 1. Cactus: animasi ADA, tapi gerakannya di bawah 1 voxel — tidak kelihatan

Isi `test/cactus.json` (dicek langsung di PC):

- `id: tree_prop_flora_stalks`, `name: Desert Saguaro`, `assetKind: prop`
- `registryId: prop.flora.stalks`, `gameSlot: {kind: "tree", variant: 5}` (Rumpun Bambu)
- `character.rig: "fk"`, `parts` cuma **1 part: `trunk`** ukuran `[30, 60, 50]`, pivot `[0,0,0]`
- `animations` cuma **1 klip: `rest`**, `duration: 2.4`, `loop: true`, track:
  `trunk: [[0, [0,0,0]], [0.5, [0.3, 0, 0.8]], [1, [0,0,0]]]`

Kenapa tidak kelihatan:

- Satuan rotasi di engine adalah **derajat**: `rotMatXYZ` di `src/engine/voxel.ts` mengubah
  `deg * PI / 180`, dan `samplePose` (`voxel.ts:3867`) mengisi `rot` dari elemen ke-2 keyframe.
  Jadi `[0.3, 0, 0.8]` = rotasi **0,3° (X) dan 0,8° (Z)**.
- Batang setinggi 60 voxel, ujungnya bergeser kira-kira `60 × sin(0,8°) ≈ 0,84 voxel` — di bawah 1 voxel,
  di ppv 1 hasil raster-nya sama persis dengan frame diam.
- Pembanding — gerakan sway normal di kode yang sama:
  - `buildAnimPreset` preset `prop_sway` / `sway` (`voxel.ts:404`): 5 keyframe,
    amplitudo `[2, 0, 3]` / `[-2, 0, -3]` derajat.
  - `buildPropSample` `windSway` (`voxel.ts:1363`): amplitudo **4–7,8°**, 5 keyframe.
  - V4 `customAnimations` idle pohon di tema: `amp 0,035–0,05 rad` = **2–3°**.
  - Cactus (0,3°/0,8°) = **3–10× lebih kecil** dari semua itu.
- Cuma ada 1 part, dan part itu adalah **seluruh tanaman**. Sway yang benar: batang diam,
  kanopi/daun/lengan yang bergoyang. Di sini yang digoyang malah batangnya — dan hampir tidak bergerak.
- Jumlah frame bake di tema Majapahit: `bakeSettings.framesFlora = 2` (default 4).
  `frameTimeRatio` (`voxel.ts:5892`) untuk klip loop 3-keyframe `[0, 0.5, 1]` dengan `cols=2`
  mengambil frame di `t=0` dan `t=0,5` — frame ke-2 memang di puncak goyangan, tapi puncaknya cuma 0,8°.

Catatan: nama klip `rest` itu **sudah benar** untuk pohon. Jalur atlas pohon hanya membaca klip `rest`
(`mapFramesToGameKeys`, `voxel.ts:9775` — `isRest = f.anim === 'rest'`, lalu di-resample ke 8 key game
`tree_5_0..7` / `tree_hi5_0..7`). Kalau diganti `idle`, jalur voxel ini justru tidak akan membacanya.

## 2. Semua pohon tema: di sisi voxel memang TIDAK PUNYA animasi sama sekali

Dicek di semua `data/voxel-themes/kerajaan_*.json` (doraemon, jamur, majapahit, namek, nobunaga, saiya, wei):

- Tiap tema punya 6 pohon (`prop.flora.tall/bloom/canopy/dry/spreading/stalks`, varian 0–5),
  dan **semuanya `animations: []` — kosong**.
- Saat bake, `voxel.ts:8557` mensintesis `rest` kalau tidak ada klip — tapi tanpa track, jadi 8 frame
  hasil resample (`pick8`) adalah 8 salinan gambar yang sama.
- Di preview studio, kalau slot pohon dipilih, `useAtlasPreview = true` (`VoxelGeneratorView.tsx:854`),
  jadi yang tampil adalah hasil bake atlas 1-aset itu, bukan render live. Frame-nya ada (2–4 frame),
  isinya sama semua → diam. Ini menjelaskan "semua pohon di tema game di preview tidak ada animasinya".

## 3. V4-nya pohon sebenarnya punya sway — tapi engine Battle2 tidak membacanya

- `assetsV4` tiap tema: pohon punya `customAnimations: [{name: "idle", tracks: [{part: "canopy", axis: "rotZ", amp: 0,035–0,05, freq: 0,75–1,05}]}]`
  (kecuali `dry`: `trunk`, amp 0,012).
- Tapi `grep customAnimations` di seluruh `battle2/src/` = **0 hasil**. Field itu hanya dibaca
  `public/battleforge.html`. Jadi preview studio (yang bekerja di `VoxelCharacter` + atlas) dan
  jalur bake voxel tidak pernah melihat sway V4 ini.
- Cactus juga tidak punya `canopy` — jadi kalaupun sway V4 dipakai, tidak ada part yang bisa digoyang.

## Perbaikan

1. **Cactus** — ubah track `rest` jadi format `prop_sway` (5 keyframe, amplitudo 2–3°), dan pisah
   part kanopi/lengan dari `trunk` supaya yang goyang itu kanopinya, bukan seluruh batang.
   Minimal: ubah `[0.3, 0, 0.8]` jadi sekitar `[3, 0, 5]` / `[-3, 0, -5]`. Nama klip tetap `rest`.
2. **Pohon tema** — tambah `animations.rest` (ala `prop_sway` / `windSway`) ke 6 varian pohon.
   Ini sumber datanya, bukan atlasnya — atlas lama tidak akan berubah sendiri.
3. **Naikkan `framesFlora` 2 → 4** di `bakeSettings` tema, lalu **Full Bake / Bake Semua ke Server** —
   atlas yang sudah ter-bake berisi 8 frame identik dan harus di-bake ulang setelah JSON diperbaiki.
4. Jangan andalkan `customAnimations` idle V4 untuk animasi pohon di preview/game voxel —
   sampai ada kode di `src/` yang membacanya, itu hanya dipakai Battleforge.

## 4. Tambahan (28 Des 18:30) — Ryan: "saat full bake ada animasinya, jadi preview tidak melakukan tugasnya dengan benar untuk pohon/bangunan"

Ya, benar — preview **bukan** full bake yang diperkecil. Ada perbedaan yang terbukti di kode:

1. **Preview bake cuma 1 arah + 1 animasi.** `VoxelGeneratorView.tsx:854, 888–904` memanggil
   `bakeDefaultThemeAtlas` dengan `previewOnly: {dir8, anim, cols}`; di `voxel.ts:8626–8633`
   itu memaksa `anims = [po.anim]`, `framesPerClip = po.cols`, `previewDirs = [po.dir8]`
   (default `dir8 = 0` = SE, `VoxelGeneratorView.tsx:492`). Full bake (`VoxelGeneratorView.tsx:2251`,
   tanpa `previewOnly`) membake **semua animasi dan semua `defaultDir8`**.
2. **Bangunan: key gamenya dibangun per sudut, dan preview tidak punya sudut itu.**
   `mapFramesToGameKeys` cabang `structure` (`voxel.ts:9900-an`) memakai `axisDir8` / `bridgeDir8`:
   `gatehouse`/`wall_h`/`palisade` butuh dir8 2/0/6/4 per sudut game, `bridge` butuh dir8 2/0/1/3,
   `wall_v` selalu butuh dir8 2. Frame `struct_<id>_<a>_<f>` (f ≥ 1) cuma di-emit kalau
   `find(axisDir8[a], 'rest', f)` ketemu. Preview cuma punya dir8 0, jadi untuk sudut yang ditampilkan
   (`gameAngle 0`, dir8 0) frame f ≥ 1 tidak ada — lalu `previewMainKeysFor`
   (`VoxelGeneratorView.tsx:330`) jatuh ke fallback `struct_<id>_<a>_0` untuk **semua** frame,
   sehingga loop preview memutar gambar yang sama terus. Full bake punya semua dir8, jadi
   `struct_<id>_<a>_1..` ada dan game mengayunkannya lewat `getStructureSprite`
   (`spriteAtlas.ts`, `frame % structN`).
3. **Pohon: preview cuma punya dir0, full bake punya dir0 + dir2.**
   `mapFramesToGameKeys` pohon mengambil `restA` dari dir0 dan `restB` dari dir2; di preview dir2
   tidak ada sehingga `restB = restA`. Ditambah lookup preview (`previewMainKeysFor`, pohon varian ≤ 3:
   `tree_<v>_<f>, tree_<v>, …`) selalu punya fallback ke key tanpa suffix (= frame 0), jadi kalau
   key `_<f>` hilang, frame itu diam-diam diganti frame 0 — tidak ada peringatan.
   Di game, `getTreeSprite` (`spriteAtlas.ts:495`) mengayun `treeFrame = tick % 8` dan mengambil
   `tree_hi<v>_<f8>` / `tree_<v>_<f8>` dari atlas hasil full bake.
4. **Preview tidak menulis atlas server.** Preview dibake ke `cacheScope: preview:<themeId>`
   yang terpisah, sedangkan full bake menulis `.atlas.json/.atlas.webp` ke server dan mengaktifkannya —
   jadi preview bisa berbeda dari atlas yang dipakai game, tanpa terlihat.

Catatan jujur: untuk pohon tema, butir 1–3 saja **tidak cukup** menjelaskan kenapa full bake bergerak —
data voxel pohon di tema memang `animations: []` (§2), jadi gerakan pohon di game setelah full bake
pasti datang dari jalur lain yang tidak dipakai preview (render V4 live / `customAnimations` idle),
bukan dari frame atlas. Untuk bangunan beranimasi (kedip lampu dsb.), butir 2 adalah penyebab
preview-diam vs full-bake-bergerak yang terbukti dari kode. Perbaikan preview yang benar:
bake juga dir8 yang dibutuhkan key game-nya (minimal dir8 0 **dan** 2 untuk pohon, semua 4 sudut game
untuk bangunan), dan jangan fallback diam-diam ke frame 0 — tampilkan peringatan kalau frame f
tidak ketemu di rects.

## Yang sudah diverifikasi (bukan tebakan)

- `test/cactus.json` ada, 89 KB, struktur di atas dibaca langsung dari file.
- `framesFlora` Majapahit = 2, default di `src/types/voxel.ts:196` = 4.
- `rotMatXYZ` pakai derajat; `samplePose` + `frameTimeRatio` + `mapFramesToGameKeys` + `previewMainKeysFor`
  (varian 5 → prefix `tree_hi5_`, sudah benar, bukan penyebab) semuanya dibaca dari kode.
- Pohon tema dicek per file: 7 tema × 6 varian, semua `animations: []`.
- Tidak ada pengecekan visual/headless — ini analisa kode + data, bukan tes render.
