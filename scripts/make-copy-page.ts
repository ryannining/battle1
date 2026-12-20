/**
 * Membuat halaman copy sekali jalan untuk trial Mars V4 -> voxel.
 *
 * Membaca public/hulk_trial.voxel.json dan menulis public/hulk_trial_copy.html:
 * satu file HTML statis (tanpa dependensi, tanpa fetch) yang menanam JSON
 * PERSIS sama dengan isi file, plus tombol "Copy JSON".
 *
 * Dipakai Ryan: buka file ini di Chrome (double-click di file manager, atau
 * http://localhost:3000/hulk_trial_copy.html saat dev server jalan) -> klik
 * "Copy JSON" -> paste di game (Tema & Template Studio -> tombol "Paste json").
 *
 * Cara pakai (dari ~/git/game/battle2):
 *   ./node_modules/.bin/tsx scripts/make-copy-page.ts [input.voxel.json] [output.html]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

function main() {
  const jsonPath = resolve(process.argv[2] ?? "public/hulk_trial.voxel.json");
  const outPath = resolve(process.argv[3] ?? "public/hulk_trial_copy.html");
  const json = readFileSync(jsonPath, "utf8").trimEnd();
  // Bukti keutuhan: halaman ini hanya berguna bila isinya JSON valid yang sama.
  const parsed = JSON.parse(json);
  if (!parsed?.parts || !parsed?.palette) throw new Error("JSON bukan aset voxel (tanpa parts/palette)");
  if (json.includes("</script")) throw new Error("JSON mengandung </script — tidak bisa ditanam mentah");

  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const html = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Hulk Trial — Copy JSON</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 720px; margin: 24px auto; padding: 0 16px; color: #222; }
  button { font-size: 18px; padding: 12px 24px; cursor: pointer; }
  #status { font-weight: bold; margin-left: 12px; }
  pre { background: #f4f4f4; border: 1px solid #ccc; padding: 12px; overflow: auto; max-height: 320px; font-size: 12px; }
  ol li { margin: 4px 0; }
</style>
</head>
<body>
<h1>Hulk Trial — Copy JSON</h1>
<p>JSON di bawah ini <b>persis sama</b> dengan isi file <code>hulk_trial.voxel.json</code>
(${json.length} karakter, ${Object.keys(parsed.parts).length} parts, tinggi ${Math.max(...Object.values(parsed.parts as Record<string, { offset: number[]; size: number[] }>).map((p) => p.offset[1] + p.size[1]))} voxel, animasi: idle saja).</p>
<p><button id="copyBtn" type="button">Copy JSON</button><span id="status"></span></p>
<ol>
  <li>Klik <b>Copy JSON</b> di atas (kalau gagal, blok semua teks di kotak bawah lalu <b>Ctrl+C</b>).</li>
  <li>Buka game battle2 &rarr; menu <b>Tema &amp; Template Studio</b> (Voxel Generator, tab Assets).</li>
  <li>Di bawah preview, klik tombol <b>Paste json</b> (ikon clipboard).</li>
  <li>Yang harus terlihat: notifikasi <b>&ldquo;JSON ditempel: hulk_trial &middot; 3 perbaikan otomatis&rdquo;</b>,
    preview menampilkan Hulk hijau, dan baris status <b>&ldquo;Tinggi 19 voxel &middot; 7 parts &middot; 530 voxels &middot; 17 warna&rdquo;</b>.
    (3 perbaikan otomatis itu walk/attack/death yang dibuatkan klip kosong oleh game — trial ini hanya punya idle.)</li>
  <li>Kalau mau kembali ke aset sebelumnya: tombol <b>Histori</b> di sebelahnya.</li>
</ol>
<pre id="preview">${esc(json)}</pre>
<script type="application/json" id="voxelJson">${json}</script>
<script>
  var btn = document.getElementById("copyBtn");
  var status = document.getElementById("status");
  function setStatus(msg) { status.textContent = msg; }
  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }
  btn.addEventListener("click", function () {
    var text = document.getElementById("voxelJson").textContent;
    function done(n) { setStatus("Tersalin: " + n + " karakter. Sekarang paste di game (Paste json)."); }
    function fail() { setStatus("Copy otomatis gagal — blok teks di kotak bawah lalu Ctrl+C."); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(text.length); }, function () {
        if (fallbackCopy(text)) done(text.length); else fail();
      });
    } else if (fallbackCopy(text)) {
      done(text.length);
    } else {
      fail();
    }
  });
</script>
</body>
</html>
`;
  writeFileSync(outPath, html, "utf8");
  console.log(`copy page: ${outPath} (${html.length} byte, JSON tertanam ${json.length} karakter)`);
}

main();
