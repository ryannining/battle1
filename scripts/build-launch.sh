#!/usr/bin/env bash
# Static "launch" release of Battle2: launcher + local skirmish only.
# - No editor (VoxelGenerator/BalanceLab/SandboxView chunks stripped), no Express server.
# - Bundles MULTIPLE war themes + their pre-baked atlases as static files under
#   launch/voxel-themes/; the app falls back to them when /api is unreachable
#   (see src/lib/voxelThemes.ts + src/engine/spriteAtlas.ts). The theme picker
#   in the menu stays usable in launch mode.
# - Bundles public/audio (~3.2MB) for realistic SFX samples alongside WebAudio synth,
#   while excluding standalone/editor pages and their sample assets.
#
# Usage:
#   bash scripts/build-launch.sh                 # default war themes
#   bash scripts/build-launch.sh <id> [<id> ...] # explicit theme ids
#   LAUNCH_THEMES="id1 id2" bash scripts/build-launch.sh
#   LAUNCH_THEME=<id> bash scripts/build-launch.sh
#
# Default war themes: perang_majapahit romance_3_kingdom moon_cyberwar default
# (default.json is "Perang Prasejarah" — a real war theme, so it is bundled).
# Re-run after re-baking a theme atlas in the editor ("Bake Semua ke Server").
set -euo pipefail
cd "$(dirname "$0")/.."

DEFAULT_THEMES=(kerajaan_nobunaga)
ACTIVE_THEME_DEFAULT="${LAUNCH_ACTIVE_THEME:-kerajaan_nobunaga}"
INCLUDE_MUSIC="${LAUNCH_INCLUDE_MUSIC:-1}"
MAKE_ZIP="${LAUNCH_ZIP:-1}"
ZIP_NAME="${LAUNCH_ZIP_NAME:-battle2-launch.zip}"

if [ "$#" -gt 0 ]; then
  THEMES=("$@")
elif [ -n "${LAUNCH_THEMES:-}" ]; then
  read -r -a THEMES <<< "${LAUNCH_THEMES}"
elif [ -n "${LAUNCH_THEME:-}" ]; then
  THEMES=("${LAUNCH_THEME}")
else
  THEMES=("${DEFAULT_THEMES[@]}")
fi

if [ "${#THEMES[@]}" -eq 0 ]; then
  echo "ERROR: no themes selected" >&2
  exit 1
fi

echo "== Themes to bundle: ${THEMES[*]} =="

# Seed cache media dari launch/ sebelumnya (sebelum vite build menghapus launch/).
# Jadi build berikutnya tinggal copy kalau file cache di data/ belum ada / basi.
seed_cache() { # $1=src asli, $2=cache data, $3=file launch lama
  [ -f "$1" ] || return 0
  if [ -f "$2" ] && [ ! "$1" -nt "$2" ]; then return 0; fi
  if [ -f "$3" ] && [ ! "$1" -nt "$3" ]; then
    cp "$3" "$2"
    echo "  cache <- launch: $(basename "$2")"
  fi
}
for t in "${THEMES[@]}"; do
  for slot in menu battle victory defeat; do
    seed_cache "data/voxel-themes/${t}.music.${slot}.wav" "data/voxel-themes/${t}.music.${slot}.ogg" "launch/voxel-themes/${t}.music.${slot}.ogg"
  done
done

# 1) Required files must exist: baked atlas WebP + JSON only (no PNG, no master theme JSON).
for t in "${THEMES[@]}"; do
  for f in "${t}.atlas.json" "${t}.atlas.webp"; do
    if [ ! -f "data/voxel-themes/$f" ]; then
      echo "ERROR: missing data/voxel-themes/$f" >&2
      exit 1
    fi
  done
done

# 2) Atlas tree-key consistency per theme (reports, never aborts the build).
ATLAS_TREE_BLOCKERS=()
echo "== Checking atlas tree consistency =="
for t in "${THEMES[@]}"; do
  if node scripts/check-atlas.cjs "data/voxel-themes/${t}.atlas.json"; then
    echo "  ${t}: tree atlas check OK"
  else
    echo "  ${t}: WARNING (BLOCKER): atlas tree check failed — building with files on disk anyway."
    ATLAS_TREE_BLOCKERS+=("$t")
  fi
done

# 3) Stamp comparison (entriesHash / assetsUpdatedAt / themeUpdatedAt vs updatedAt)
#    per theme -> writes the status used by the manifest below.
STATUS_FILE="$(mktemp "${TMPDIR:-/tmp}/battle2-atlas-status.XXXXXX.json")"
trap 'rm -f "$STATUS_FILE"' EXIT
echo "== Checking atlas stamps vs theme =="
python3 - "$STATUS_FILE" "${THEMES[@]}" << 'PYEOF'
import json, os, sys

status_path = sys.argv[1]
ids = sys.argv[2:]
out = {}
for tid in ids:
    theme_path = f"data/voxel-themes/{tid}.json"
    has_theme = os.path.isfile(theme_path)
    t = json.load(open(theme_path)) if has_theme else {}
    atlas_path = f"data/voxel-themes/{tid}.atlas.json"
    has_atlas = os.path.isfile(atlas_path)
    a = json.load(open(atlas_path)) if has_atlas else {}
    rt = a.get("runtime") if isinstance(a.get("runtime"), dict) else {}
    runtime_ok = bool(rt.get("name") or rt.get("entries"))
    if has_theme:
        # Same rule as server inspectAtlas: entriesHash decides visual freshness
        # when both sides have it; otherwise fall back to asset/theme stamps.
        if t.get("entriesHash") and a.get("entriesHash"):
            stamps_ok = has_atlas and runtime_ok and a.get("entriesHash") == t.get("entriesHash")
        else:
            stamps_ok = has_atlas and runtime_ok and (
                a.get("assetsUpdatedAt") == t.get("assetsUpdatedAt")
                and a.get("themeUpdatedAt") == t.get("updatedAt")
            )
        name = t.get("name", tid)
        updated_at = t.get("updatedAt", 0)
        entry_count = len(t.get("entries", []))
    else:
        # Tanpa JSON tema master: baca metadata runtime hasil bake di atlas.json.
        stamps_ok = has_atlas and runtime_ok
        name = rt.get("name", tid)
        updated_at = a.get("themeUpdatedAt", rt.get("updatedAt", 0))
        entry_count = len(rt.get("entries", [])) if isinstance(rt.get("entries"), list) else len(a.get("registryIds", []))
    out[tid] = {
        "id": tid,
        "name": name,
        "updatedAt": updated_at,
        "entryCount": entry_count,
        "hasBakedAtlas": has_atlas,
        "atlasUpToDate": bool(stamps_ok),
    }
    if stamps_ok:
        print(f"  {tid}: stamps OK")
    else:
        print(f"  {tid}: MISMATCH (BLOCKER: re-bake in editor)")
        print(f"      atlas runtime={'OK' if runtime_ok else 'MISSING'}")
        if has_theme:
            print(f"      theme: updatedAt={t.get('updatedAt')} assetsUpdatedAt={t.get('assetsUpdatedAt')} entriesHash={t.get('entriesHash')}")
        print(f"      atlas: themeUpdatedAt={a.get('themeUpdatedAt')} assetsUpdatedAt={a.get('assetsUpdatedAt')} entriesHash={a.get('entriesHash')}")
json.dump(out, open(status_path, "w"))
PYEOF

# 4) Build once (vite wipes outDir, so everything else is written after this).
echo "== Building launch/ (themes: ${THEMES[*]}) =="
VITE_LAUNCH_MODE=1 npx vite build --base ./ --outDir launch

# 5) Bundle the full file set for every theme.
echo "== Bundling theme files =="
mkdir -p launch/voxel-themes
for t in "${THEMES[@]}"; do
  # Only the baked atlas JSON + WebP are bundled — the JSON carries runtime
  # metadata, unit measurements, and portrait entries (no master theme JSON).
  cp "data/voxel-themes/${t}.atlas.json" "launch/voxel-themes/${t}.atlas.json"
  cp "data/voxel-themes/${t}.atlas.webp" "launch/voxel-themes/${t}.atlas.webp"
  echo "  ${t}: atlas.json + atlas.webp"
  # Atlas bayangan terpisah (opsional; tema lama tanpa shadow.webp tetap jalan).
  if [ -f "data/voxel-themes/${t}.shadow.webp" ]; then
    cp "data/voxel-themes/${t}.shadow.webp" "launch/voxel-themes/${t}.shadow.webp"
    echo "  ${t}: + shadow.webp"
  fi
  if [ "$INCLUDE_MUSIC" = "1" ]; then
    for slot in menu battle victory defeat; do
      cogg="data/voxel-themes/${t}.music.${slot}.ogg"
      wf="data/voxel-themes/${t}.music.${slot}.wav"
      # Bake musik sekarang langsung .ogg; fallback konversi untuk file .wav lama.
      if [ ! -f "$cogg" ] && [ -f "$wf" ]; then
        if command -v ffmpeg >/dev/null 2>&1 && ffmpeg -hide_banner -loglevel error -y -i "$wf" -c:a libvorbis -q:a 5 "$cogg"; then
          :
        else
          rm -f "$cogg"
          echo "  ${t}: music.${slot} dilewati (ffmpeg tidak tersedia)"
          continue
        fi
      fi
      if [ -f "$cogg" ]; then
        cp "$cogg" "launch/voxel-themes/${t}.music.${slot}.ogg"
        echo "  ${t}: + music.${slot}.ogg"
      fi
    done
  else
    echo "  ${t}: musik dilewati"
  fi
done

# 6) Manifest listing every bundled theme (activeThemeId stays perang_majapahit).
python3 - "$STATUS_FILE" "$ACTIVE_THEME_DEFAULT" << 'PYEOF'
import json, sys

status = json.load(open(sys.argv[1]))
active_default = sys.argv[2]
themes = list(status.values())
active = active_default if active_default in status else (themes[0]["id"] if themes else active_default)
manifest = {"activeThemeId": active, "themes": themes}
with open("launch/voxel-themes/index.json", "w") as fh:
    json.dump(manifest, fh, indent=2)
    fh.write("\n")
print(f"index.json: activeThemeId={active}, {len(themes)} theme(s)")
for t in themes:
    print(f"  - {t['id']}: {t['name']} ({t['entryCount']} entries, atlasUpToDate={t['atlasUpToDate']})")
PYEOF

echo "== Stripping editor chunk(s) (never loaded in launch mode) =="
# NOTE: match on the CHUNK FILE NAME only. The main bundle also contains the
# string "VoxelGeneratorView" (lazy-import mapping) and must NOT be deleted.
for f in launch/assets/VoxelGeneratorView-*.js launch/assets/BalanceLabView-*.js launch/assets/SandboxView-*.js; do
  [ -e "$f" ] || continue
  echo "  removing editor chunk: $f"
  rm -f "$f"
done

echo "== Excluding unused assets =="
rm -rf launch/music launch/assets/aistudio
rm -f launch/assets/command_citadel.json
rm -f launch/forgev4.json launch/forgev4_ref.voxel.json
rm -f launch/hulk_trial.voxel.json
# Keep only in-game HTML pages (index.html + panduan.html); strip standalone tools
# such as battleforge.html, terrainv3.html, v4tree.html, voxeltree.html, etc.
for f in launch/*.html; do
  [ -e "$f" ] || continue
  case "$(basename "$f")" in
    index.html|panduan.html) ;;
    *)
      echo "  removing standalone page: $f"
      rm -f "$f"
      ;;
  esac
done

echo "== Sanity checks =="
[ -f launch/index.html ] || { echo "ERROR: launch/index.html missing" >&2; exit 1; }
[ -f launch/voxel-themes/index.json ] || { echo "ERROR: theme manifest missing" >&2; exit 1; }
for t in "${THEMES[@]}"; do
  for f in "${t}.atlas.json"; do
    [ -f "launch/voxel-themes/$f" ] || { echo "ERROR: launch/voxel-themes/$f missing" >&2; exit 1; }
  done
  if [ ! -f "launch/voxel-themes/${t}.atlas.webp" ]; then
    echo "ERROR: launch/voxel-themes/${t}.atlas.webp missing" >&2
    exit 1
  fi
done
python3 - "${THEMES[@]}" << 'PYEOF'
import json, sys
ids = sys.argv[1:]
man = json.load(open("launch/voxel-themes/index.json"))
have = [t["id"] for t in man.get("themes", [])]
missing = [i for i in ids if i not in have]
if missing:
    print(f"ERROR: manifest missing themes: {missing}", file=sys.stderr)
    sys.exit(1)
for tid in ids:
    a = json.load(open(f"launch/voxel-themes/{tid}.atlas.json"))
    if not isinstance(a.get("runtime"), dict):
        print(f"  WARNING: {tid}.atlas.json has no baked runtime metadata (re-bake in editor)")
    if not (a.get("measurements") or {}).get("unitFootprints"):
        print(f"  WARNING: {tid}.atlas.json has no baked unit measurements (re-bake in editor)")
print(f"  manifest lists {len(have)} theme(s): {', '.join(have)}")
PYEOF
if find launch -name 'VoxelGeneratorView-*.js' -o -name 'BalanceLabView-*.js' -o -name 'SandboxView-*.js' | grep -q .; then
  echo "ERROR: editor chunk still present" >&2
  exit 1
fi
if grep -q 'src="\./assets/\|href="\./assets/' launch/index.html; then
  echo "  base ./: OK"
else
  echo "  WARNING: launch/index.html does not look like a relative-base build"
fi

if [ "$MAKE_ZIP" = "1" ]; then
  echo "== Creating itch.io ZIP (${ZIP_NAME}) =="
  python3 - "$ZIP_NAME" << 'PYEOF'
import os, sys, zipfile
out = sys.argv[1]
root = 'launch'
count = 0
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
    for base, dirs, files in os.walk(root):
        dirs.sort()
        for name in sorted(files):
            full = os.path.join(base, name)
            zf.write(full, os.path.relpath(full, root))
            count += 1
print(f"  {out}: {count} files, {os.path.getsize(out) / 1048576:.1f} MB — siap upload ke itch.io")
PYEOF
fi

echo "== launch/ size =="
du -sh launch
echo "== Bundled atlas sizes =="
for t in "${THEMES[@]}"; do
  for ext in atlas.json atlas.webp atlas.png shadow.webp; do
    f="launch/voxel-themes/${t}.${ext}"
    if [ -f "$f" ]; then
      printf "  %-48s %s\n" "$f" "$(du -h "$f" | cut -f1)"
    fi
  done
done
echo "== largest files =="
find launch -type f -printf "%s %p\n" | sort -rn | head -12 | awk '{printf "  %.1f MB  %s\n", $1/1048576, $2}'

if [ "${#ATLAS_TREE_BLOCKERS[@]}" -gt 0 ]; then
  echo "== BLOCKER: atlas tree check failed for: ${ATLAS_TREE_BLOCKERS[*]} (re-bake in editor) =="
fi
echo "== Done. Preview: python3 -m http.server 8321 --directory launch =="
