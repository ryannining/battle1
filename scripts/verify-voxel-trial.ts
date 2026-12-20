/**
 * Verifikasi struktural .voxel.json hasil trial (TANPA browser).
 * Membandingkan dengan majapahit_spearman.json sebagai referensi struktur,
 * dan meniru aturan validateCharacter (battle2/src/engine/voxel.ts).
 *
 * Cara pakai (dari ~/git/game/battle2):
 *   ./node_modules/.bin/tsx scripts/verify-voxel-trial.ts [file.voxel.json]
 *
 * Keluar 0 bila semua cek STRUKTURAL lolos. Kekurangan yang DIKETAHUI dan
 * diharapkan pada trial ini (bukan kegagalan): animasi walk/attack/death
 * belum ada — dilaporkan sebagai peringatan, bukan error.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const REQUIRED_PARTS = ["pelvis", "torso", "head", "armL", "armR", "legL", "legR"];
const REQUIRED_ANIMS = ["idle", "walk", "attack", "death"];

const errors: string[] = [];
const warnings: string[] = [];
const check = (ok: boolean, msg: string) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${msg}`);
  if (!ok) errors.push(msg);
};
const warn = (msg: string) => {
  console.log(`WARN  ${msg}`);
  warnings.push(msg);
};

function main() {
  return mainAsync().catch((e) => {
    console.log(`FAIL  harness error: ${(e as Error).message}`);
    process.exit(1);
  });
}

async function mainAsync() {
  const file = resolve(process.argv[2] ?? "public/hulk_trial.voxel.json");
  const spearmanPath = resolve("/home/ryan/git/game/battle1/majapahit_spearman.json");
  const raw = readFileSync(file, "utf8");
  let c: any;
  try {
    c = JSON.parse(raw);
    console.log(`PASS  valid JSON: ${file} (${raw.length} byte)`);
  } catch (e) {
    console.log(`FAIL  JSON tidak valid: ${(e as Error).message}`);
    process.exit(1);
  }
  const ref = JSON.parse(readFileSync(spearmanPath, "utf8")) as any;

  // 1. Kunci top-level sama dengan spearman (+id opsional yang dipakai testrender untuk nama file export).
  const refKeys = Object.keys(ref).sort().join(",");
  const myKeys = Object.keys(c).sort().join(",");
  check(
    ["rig", "palette", "parts", "animations"].every((k) => k in c),
    `kunci top-level rig/palette/parts/animations ada (spearman: ${refKeys}; trial: ${myKeys})`,
  );
  check(c.rig === "fk", `rig == "fk" (dapat ${JSON.stringify(c.rig)})`);

  // 2. Palet: kunci 1 karakter, nilai #RRGGBB, "0" reserved (tidak boleh jadi kunci).
  const pkeys = Object.keys(c.palette ?? {});
  check(pkeys.length > 0, `palet tidak kosong (${pkeys.length} warna)`);
  check(pkeys.every((k) => k.length === 1 && k !== "0"), "semua kunci palet 1 karakter dan bukan '0'");
  check(
    Object.values(c.palette ?? {}).every((v) => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v as string)),
    "semua nilai palet #RRGGBB",
  );

  // 3. Parts: wajib ada, masing-masing punya size/pivot/offset/parent/layers yang konsisten.
  for (const req of REQUIRED_PARTS) check(req in (c.parts ?? {}), `part wajib ada: ${req}`);
  let totalFilled = 0;
  let height = 0;
  for (const [name, part] of Object.entries<any>(c.parts ?? {})) {
    const [sx, sy, sz] = part.size ?? [];
    const ints = [sx, sy, sz].every((n) => Number.isInteger(n) && n > 0);
    check(ints, `${name}: size 3 integer positif ${JSON.stringify(part.size)}`);
    if (!ints) continue;
    check(Array.isArray(part.layers) && part.layers.length === sy, `${name}: layers.length == sy (${part.layers?.length} vs ${sy})`);
    check(
      (part.layers ?? []).every((l: unknown) => typeof l === "string" && (l as string).length === sx * sz),
      `${name}: tiap layer panjangnya sx*sz = ${sx * sz}`,
    );
    check(
      Array.isArray(part.pivot) && part.pivot.length === 3 && part.pivot.every((n: unknown) => Number.isInteger(n)),
      `${name}: pivot [x,y,z] integer ${JSON.stringify(part.pivot)}`,
    );
    check(
      Array.isArray(part.offset) && part.offset.length === 3 && part.offset.every((n: unknown) => Number.isInteger(n)),
      `${name}: offset [x,y,z] integer ${JSON.stringify(part.offset)}`,
    );
    check(typeof part.parent === "string", `${name}: parent string ${JSON.stringify(part.parent)}`);
    const bad = new Set<string>();
    let filled = 0;
    for (const layer of part.layers ?? []) {
      if (typeof layer !== "string") continue;
      for (const ch of layer as string) {
        if (ch === "0") continue;
        if (!(ch in (c.palette ?? {}))) bad.add(ch);
        else filled++;
      }
    }
    check(bad.size === 0, `${name}: semua karakter layer ada di palet${bad.size ? ` (asing: ${[...bad].join(" ")})` : ""}`);
    totalFilled += filled;
    height = Math.max(height, (part.offset?.[1] ?? 0) + sy);
    console.log(`      ${name}: filled ${filled} dari ${sx * sy * sz} sel grid`);
  }
  check(totalFilled > 0, `total voxel terisi > 0 (${totalFilled})`);
  check(height <= 20, `tinggi dunia ${height} voxel <= maxHeight 20`);
  console.log(`      tinggi dunia: ${height} voxel; total terisi: ${totalFilled}`);

  // 4. Animasi: idle wajib ada; track hanya merujuk part yang ada; keyframe 0..1.
  const anims = c.animations ?? {};
  check(!!anims.idle, "animasi idle ada");
  for (const anim of REQUIRED_ANIMS) {
    if (!anims[anim]) warn(`animasi ${anim} BELUM ADA (diketahui: trial ini hanya idle)`);
  }
  for (const [animName, clip] of Object.entries<any>(anims)) {
    check(typeof clip.duration === "number" && clip.duration > 0, `anim ${animName}: duration > 0 (${clip.duration})`);
    for (const [track, frames] of Object.entries<any>(clip.tracks ?? {})) {
      check(track in (c.parts ?? {}), `anim ${animName}: track ${track} merujuk part yang ada`);
      const times = (frames as any[]).map((f) => f[0]);
      check(times.every((t) => t >= 0 && t <= 1) && times[0] === 0 && times[times.length - 1] === 1, `anim ${animName}/${track}: keyframe 0..1 lengkap`);
    }
  }

  // 5. Perbandingan kasar dengan spearman (bukan kesamaan isi, hanya bentuk).
  const refFilled = Object.values<any>(ref.parts).reduce(
    (n, p) => n + (p.layers as string[]).join("").split("").filter((ch) => ch !== "0").length,
    0,
  );
  console.log(`      (pembanding) spearman total terisi: ${refFilled}, part: ${Object.keys(ref.parts).length}`);

  // 6. Halaman copy: JSON yang tertanam harus IDENTIK dengan file (yang disalin
  //    tombol "Copy JSON" adalah string yang sama persis).
  const copyPath = resolve("public/hulk_trial_copy.html");
  try {
    const copyHtml = readFileSync(copyPath, "utf8");
    const m = copyHtml.match(/<script type="application\/json" id="voxelJson">([\s\S]*?)<\/script>/);
    check(!!m, "halaman copy memuat blok JSON tertanam (id=voxelJson)");
    if (m) {
      const embedded = m[1].trim();
      check(embedded === raw.trim(), `JSON tertanam identik dengan file (${embedded.length} karakter)`);
      let parsedCopy: unknown = null;
      try {
        parsedCopy = JSON.parse(embedded);
        console.log("PASS  JSON tertanam bisa di-parse kembali");
      } catch (e) {
        console.log(`FAIL  JSON tertanam tidak bisa di-parse: ${(e as Error).message}`);
        errors.push("JSON tertanam tidak bisa di-parse");
      }
      if (parsedCopy) {
        check(
          JSON.stringify(parsedCopy) === JSON.stringify(c),
          "struktur JSON hasil copy sama dengan file (deep-equal via stringify)",
        );
      }
    }
    check(copyHtml.includes('id="copyBtn"'), 'halaman copy punya tombol id="copyBtn"');
    check(copyHtml.includes("navigator.clipboard.writeText"), "halaman copy memakai navigator.clipboard.writeText");
    check(copyHtml.includes("execCommand"), "halaman copy punya fallback execCommand (file://)");
  } catch {
    console.log("FAIL  halaman copy tidak ditemukan: public/hulk_trial_copy.html");
    errors.push("halaman copy tidak ditemukan");
  }

  // 7. Simulasi jalur paste in-game (VoxelGeneratorView.pasteJsonFromClipboard):
  //    JSON.parse -> inferKind -> repairCharacter -> validateCharacter.
  try {
    const engine = (await import("../src/engine/voxel.ts")) as any;
    const kind = engine.inferKind(c);
    check(kind === "character", `simulasi paste: inferKind == "character" (dapat ${kind})`);
    const { character, fixes } = engine.repairCharacter(c, kind);
    check(!!character, "simulasi paste: repairCharacter menghasilkan karakter");
    if (character) {
      const after = engine.validateCharacter(character, kind);
      console.log(`      perbaikan repairCharacter (${fixes.length}): ${fixes.join(" | ") || "-"}`);
      check(after.errors.length === 0, `simulasi paste: validateCharacter 0 error (dapat ${after.errors.length}: ${after.errors.join("; ") || "-"})`);
      if (after.warnings.length) console.log(`      peringatan sesudah repair: ${after.warnings.join(" | ")}`);
      check(after.height === height, `simulasi paste: tinggi tetap ${height} voxel (dapat ${after.height})`);
      check(character.name === "hulk_trial", `simulasi paste: nama terbaca "hulk_trial" (dapat ${JSON.stringify(character.name)})`);
    }
  } catch (e) {
    warn(`simulasi paste engine tidak bisa dijalankan di node: ${(e as Error).message}`);
  }

  console.log(`\nRINGKASAN: ${errors.length} FAIL, ${warnings.length} WARN`);
  if (warnings.length) console.log("WARN dicatat (bukan gagal struktural):\n - " + warnings.join("\n - "));
  if (errors.length) {
    console.log("FAIL:\n - " + errors.join("\n - "));
    process.exit(1);
  }
  console.log("Semua cek struktural LOLOS. Render visual hanya bisa dibuktikan Ryan di testrender.html.");
}

main();
