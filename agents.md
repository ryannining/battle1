# agents.md — Aturan kerja agen koding di proyek ini

Battle2. Baca file ini SEBELUM mulai mengerjakan tugas apa pun. Aturan ini ditulis dari kesalahan nyata yang sudah membuang waktu Ryan berjam-jam — jangan diulangi.

## 1. Kalau disuruh porting: LANGSUNG PORTING (26 Des 2026)

- "Port X dari Y", "samakan dengan X", "salin render/animasi/shadernya" = ambil kode/shadernya dari Y dan pasang di X. Langsung. Tidak ada langkah lain.
- JANGAN analisis dulu. JANGAN baca-baca lama untuk paham dulu. JANGAN diff-diff dulu. JANGAN membandingkan hasil target vs referensi. JANGAN cari jalur lain. JANGAN mengoptimasi. JANGAN tulis harness. JANGAN uji performa.
- Kalau referensi sudah Ryan setujui secara visual, referensi itu SUDAH BENAR. Tinggal port. Jangan menilai ulang, jangan memperbaiki yang tidak diminta.
- Setelah port: cukup cek ringan (`npx tsc --noEmit`, `node --check`, cek kurung seimbang bila shader). Selesai. Langsung lapor.
- Contoh kegagalan 1 (26 Des 2026): Ryan bilang samakan voxelizer game dengan `public/voxelgenerator4.html` sejak awal, tapi agen malah mengoptimasi iterasi kotak dan mencoba jalur lain. Port langsung `voxelizeMesh` dari v4.html selesai dalam 10 detik.
- Contoh kegagalan 2 (26 Des 2026): Ryan bilang port render sungai dari `public/terrainv3.html`. Agen malah analisa, diff, dan baca banyak file sampai Ryan menegur "ga perlu analisa rumit2" dan "kenapa masih analisa terus". Yang diminta cuma salin blok shader sungai + prep yang kurang, lalu cek `tsc`. Selesai.

## 2. Jangan sok tahu — jangan ganti instruksi Ryan dengan penilaian sendiri

- Instruksi Ryan yang jelas = kerjakan itu. Jangan berasumsi kamu tahu yang lebih baik.
- Kalau ragu, TANYA Ryan. Jangan diam-diam mengganti pendekatan.
- Kalau Ryan bilang "jangan koding, bahas dulu", bahas dulu. Jangan mulai koding sebelum dia setuju arahnya.

## 3. Jangan sok teliti: tidak ada analisa, perbandingan, atau uji performa tanpa diminta

- Jangan analisa berlapis-lapis. Jangan membandingkan hasil (output, harness, sebelum-sesudah, referensi vs target) kecuali Ryan minta.
- Jangan menjalankan atau menulis testing performa (waktu, FPS, jumlah voxel, benchmark, angka pengukuran) kecuali Ryan minta angka.
- Jangan suruh Ryan membuktikan dengan screenshot / alert / pengukuran.
- Pengecualian SATU-SATUNYA: Ryan secara eksplisit minta cepat/lambat diukur atau minta bandingkan. Baru tulis harness dan laporkan angkanya.
- Live test / visual / gameplay tetap tugas Ryan, bukan agen.

## 4. "Samakan X dengan Y"

- Bila ditugaskan menyamakan dua jalur: salin bagian yang beda dari Y (referensi) ke X (target), lalu selesai. Jangan riset penyebab, jangan berhenti di teori pertama, jangan menambah perbaikan yang tidak diminta.
- Jangan verifikasi hanya lewat harness yang tidak lewat jalur aslinya.

## 5. v4 adalah referensi untuk voxelisasi / bake

- `public/voxelgenerator4.html` (voxelgenerator v4) dan `public/terrainv3.html` adalah referensi yang harus diikuti untuk voxelisasi / bake / render terrain. Setiap penyimpangan dari v4 WAJIB dilaporkan ke Ryan dengan alasannya SEBELUM lanjut.
- Mode v4 PT: JANGAN PERNAH voxelisasi kecuali untuk keruntuhan (collapse). Mesh V4 dirender langsung via V4 PT.
- Hasil runtuh harus secrisp v4.html, bukan cuma cepat. Voxelisasi runtuh harus pada resolusi penuh (seperti v4.html), bukan resolusi kasar lalu upsample.

## 6. Batasan yang tidak boleh dilanggar

- JANGAN sentuh file kontrak `VOXEL_ASSET_CONTRACT_V4.md` / `VOXEL_ASSET_CONTRACT_VOXEL.md` (read-only).
- JANGAN commit / push tanpa Ryan bilang.
- JANGAN jalankan headless Chrome / Playwright / SwiftShader di PC Ryan (panas dan lambat saat dia edit job laser). Yang boleh: cek ringan tanpa render (`npx tsc --noEmit`, harness node/tsx hanya bila diminta, `node --check`, `curl`).
- Visual / gameplay testing adalah tugas Ryan, bukan agen.
- Laporan agen WAJIB menyebut provider + model yang dipakai (mis. Muse/Spark).
- Setiap agen didaftarkan di Ruang Agen Koding saat mulai, status di-update saat selesai / gagal.

## 7. Kalau sudah selesai

- Laporkan singkat: file yang diubah, apa yang di-port, hasil cek ringan (`npx tsc --noEmit`), dan hal yang belum selesai / caveat.
- Untuk tugas porting TIDAK perlu angka pengukuran, perbandingan hasil, atau klaim cepat/lambat (kecuali Ryan minta).
- Ryan's visual check adalah gate final. Jangan klaim "selesai" sebelum Ryan melihat dan menyetujui.
