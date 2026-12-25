#!/usr/bin/env bash
# Static "launch" release of Battle2: launcher + local skirmish only.
# - No editor (VoxelGenerator/BalanceLab/SandboxView chunks stripped), no Express server.
# - Bundles MULTIPLE war themes + their pre-baked atlases as static files under
#   launch/voxel-themes/; the app falls back to them when /api is unreachable
#   (see src/lib/voxelThemes.ts + src/engine/spriteAtlas.ts). The theme picker
#   in the menu stays usable in launch mode.
# - Excludes public/audio (27MB, unused: engine is WebAudio synth), the
#   standalone/editor pages and their sample assets.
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

DEFAULT_THEMES=(perang_majapahit romance_3_kingdom moon_cyberwar default)
ACTIVE_THEME_DEFAULT="${LAUNCH_ACTIVE_THEME:-perang_majapahit}"
INCLUDE_MUSIC="${LAUNCH_INCLUDE_MUSIC:-1}"
INCLUDE_DEPTH="${LAUNCH_INCLUDE_DEPTH:-1}"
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
  seed_cache "data/voxel-themes/${t}.atlas.png" "data/voxel-themes/${t}.atlas.webp" "launch/voxel-themes/${t}.atlas.webp"
  seed_cache "data/voxel-themes/${t}.atlas.depth.png" "data/voxel-themes/${t}.atlas.depth.webp" "launch/voxel-themes/${t}.atlas.depth.webp"
  for slot in menu battle victory defeat; do
    seed_cache "data/voxel-themes/${t}.music.${slot}.wav" "data/voxel-themes/${t}.music.${slot}.ogg" "launch/voxel-themes/${t}.music.${slot}.ogg"
  done
done

# 1) Required files must exist (depth atlas is optional).
for t in "${THEMES[@]}"; do
  for f in "${t}.json" "${t}.atlas.json" "${t}.atlas.png"; do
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
    t = json.load(open(f"data/voxel-themes/{tid}.json"))
    atlas_path = f"data/voxel-themes/{tid}.atlas.json"
    has_atlas = os.path.isfile(atlas_path)
    a = json.load(open(atlas_path)) if has_atlas else {}
    stamps_ok = has_atlas and (
        a.get("entriesHash") == t.get("entriesHash")
        and a.get("assetsUpdatedAt") == t.get("assetsUpdatedAt")
        and a.get("themeUpdatedAt") == t.get("updatedAt")
    )
    out[tid] = {
        "id": tid,
        "name": t.get("name", tid),
        "updatedAt": t.get("updatedAt", 0),
        "entryCount": len(t.get("entries", [])),
        "hasBakedAtlas": has_atlas,
        "atlasUpToDate": bool(stamps_ok),
    }
    print(f"  {tid}: stamps {'OK' if stamps_ok else 'MISMATCH (BLOCKER: re-bake in editor)'}")
    if not stamps_ok:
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
convert_to_webp() { # $1=src png, $2=dst webp, $3=lossless 0/1
  python3 - "$1" "$2" "$3" << 'PYEOF'
import sys
from PIL import Image
src, dst, lossless = sys.argv[1], sys.argv[2], sys.argv[3] == '1'
im = Image.open(src)
if lossless:
    im.save(dst, 'WEBP', lossless=True, quality=100, method=4)
else:
    im.save(dst, 'WEBP', quality=90, method=4)
PYEOF
}
for t in "${THEMES[@]}"; do
  # Strip payload character dari entry yang sudah dibake ke atlas (structure/tree).
  # Metadata entry + character unit/siege tetap ada untuk unit spacing & portrait.
  python3 - "$t" << 'PYEOF'
import json, sys
tid = sys.argv[1]
src = f'data/voxel-themes/{tid}.json'
dst = f'launch/voxel-themes/{tid}.json'
with open(src, 'r', encoding='utf-8') as fh:
    data = json.load(fh)
for e in data.get('entries', []) or []:
    gs = e.get('gameSlot') if isinstance(e, dict) else None
    kind = gs.get('kind') if isinstance(gs, dict) else None
    if kind in ('structure', 'tree') and isinstance(e, dict):
        e.pop('character', None)
# Tema format V4: buang mesh build structure/wall/prop (sudah dibake ke atlas);
# sisakan char/unit/siege/support untuk portrait & unit spacing.
if isinstance(data.get('assetsV4'), list):
    data['assetsV4'] = [
        a for a in data['assetsV4']
        if not (isinstance(a, dict) and isinstance(a.get('registryId'), str)
                and a['registryId'].startswith(('structure.', 'wall.', 'prop.')))
    ]
with open(dst, 'w', encoding='utf-8') as fh:
    json.dump(data, fh, separators=(',', ':'))
PYEOF
  cp "data/voxel-themes/${t}.atlas.json" "launch/voxel-themes/${t}.atlas.json"
  # Cache WebP di data/voxel-themes: pakai ulang selama PNG sumber tidak lebih baru.
  # Rebake atlas (PUT /api/voxel-themes/:id/atlas) menghapus file cache ini.
  cwebp="data/voxel-themes/${t}.atlas.webp"
  srcp="data/voxel-themes/${t}.atlas.png"
  if [ ! -f "$cwebp" ] || [ "$srcp" -nt "$cwebp" ]; then
    convert_to_webp "$srcp" "$cwebp" 0
  fi
  cp "$cwebp" "launch/voxel-themes/${t}.atlas.webp"
  if [ "$INCLUDE_DEPTH" = "1" ] && [ -f "data/voxel-themes/${t}.atlas.depth.png" ]; then
    cdep="data/voxel-themes/${t}.atlas.depth.webp"
    srcd="data/voxel-themes/${t}.atlas.depth.png"
    if [ ! -f "$cdep" ] || [ "$srcd" -nt "$cdep" ]; then
      convert_to_webp "$srcd" "$cdep" 1
    fi
    cp "$cdep" "launch/voxel-themes/${t}.atlas.depth.webp"
    echo "  ${t}: json(strip) + atlas.json + atlas.webp + atlas.depth.webp"
  elif [ -f "data/voxel-themes/${t}.atlas.depth.png" ]; then
    echo "  ${t}: json(strip) + atlas.json + atlas.webp (depth atlas dilewati)"
  else
    echo "  ${t}: json(strip) + atlas.json + atlas.webp (no depth atlas)"
  fi
  if [ "$INCLUDE_MUSIC" = "1" ]; then
    for slot in menu battle victory defeat; do
      wf="data/voxel-themes/${t}.music.${slot}.wav"
      if [ -f "$wf" ]; then
        # Cache OGG juga di data/voxel-themes; dihapus saat rebake WAV.
        cogg="data/voxel-themes/${t}.music.${slot}.ogg"
        if [ ! -f "$cogg" ] || [ "$wf" -nt "$cogg" ]; then
          if command -v ffmpeg >/dev/null 2>&1 && ffmpeg -hide_banner -loglevel error -y -i "$wf" -c:a libvorbis -q:a 5 "$cogg"; then
            :
          else
            rm -f "$cogg"
            cp "$wf" "launch/voxel-themes/${t}.music.${slot}.wav"
            echo "  ${t}: + music.${slot}.wav (ffmpeg tidak tersedia, fallback)"
            continue
          fi
        fi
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
rm -rf launch/audio launch/assets/aistudio
rm -f launch/assets/command_citadel.json
rm -f launch/voxelgenerator.html launch/voxelgenerator4.html launch/atlas-inspector.html
rm -f launch/forgev4.json launch/forgev4_ref.voxel.json
rm -f launch/hulk_trial.voxel.json launch/hulk_trial_copy.html

echo "== Sanity checks =="
[ -f launch/index.html ] || { echo "ERROR: launch/index.html missing" >&2; exit 1; }
[ -f launch/voxel-themes/index.json ] || { echo "ERROR: theme manifest missing" >&2; exit 1; }
for t in "${THEMES[@]}"; do
  for f in "${t}.json" "${t}.atlas.json"; do
    [ -f "launch/voxel-themes/$f" ] || { echo "ERROR: launch/voxel-themes/$f missing" >&2; exit 1; }
  done
  if [ ! -f "launch/voxel-themes/${t}.atlas.webp" ] && [ ! -f "launch/voxel-themes/${t}.atlas.png" ]; then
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
  for ext in atlas.json atlas.webp atlas.depth.webp atlas.png atlas.depth.png; do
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
