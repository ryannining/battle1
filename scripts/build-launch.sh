#!/usr/bin/env bash
# Static "launch" release of Battle1: launcher + local skirmish only.
# - No editor (VoxelGenerator/FortressEditor chunk stripped), no Express server.
# - Bundles ONE theme (default: perang_majapahit) + its pre-baked atlas as
#   static files under launch/voxel-themes/; the app falls back to them when
#   /api is unreachable (see src/lib/voxelThemes.ts + src/engine/spriteAtlas.ts).
# - Excludes public/audio (27MB, unused: engine is WebAudio synth) and
#   public/assets/aistudio (8.9MB, unreferenced PNGs).
# Usage: bash scripts/build-launch.sh [theme-id]   (default: perang_majapahit)
# Re-run after re-baking the theme atlas in the editor ("Bake Semua ke Server").
set -euo pipefail
cd "$(dirname "$0")/.."
THEME="${1:-${LAUNCH_THEME:-perang_majapahit}}"

echo "== Building launch/ (theme: $THEME) =="
VITE_LAUNCH_MODE=1 npx vite build --base ./ --outDir launch

echo "== Bundling theme files =="
mkdir -p launch/voxel-themes
cp "data/voxel-themes/${THEME}.json" "launch/voxel-themes/${THEME}.json"
cp "data/voxel-themes/${THEME}.atlas.json" "launch/voxel-themes/${THEME}.atlas.json"
cp "data/voxel-themes/${THEME}.atlas.png" "launch/voxel-themes/${THEME}.atlas.png"
if [ -f "data/voxel-themes/${THEME}.atlas.depth.png" ]; then
  cp "data/voxel-themes/${THEME}.atlas.depth.png" "launch/voxel-themes/${THEME}.atlas.depth.png"
  echo "  bundled depth atlas: ${THEME}.atlas.depth.png"
fi
python3 - "$THEME" << 'PYEOF'
import json, sys
theme_id = sys.argv[1]
t = json.load(open(f"data/voxel-themes/{theme_id}.json"))
manifest = {
    "activeThemeId": theme_id,
    "themes": [{
        "id": theme_id,
        "name": t.get("name", theme_id),
        "updatedAt": t.get("updatedAt", 0),
        "entryCount": len(t.get("entries", [])),
        "hasBakedAtlas": True,
        "atlasUpToDate": True,
    }],
}
json.dump(manifest, open("launch/voxel-themes/index.json", "w"))
print(f"index.json: {manifest['themes'][0]['name']} ({manifest['themes'][0]['entryCount']} entries)")
PYEOF

echo "== Stripping editor chunk(s) (never loaded in launch mode) =="
# NOTE: match on the CHUNK FILE NAME only. The main bundle also contains the
# string "VoxelGeneratorView" (lazy-import mapping) and must NOT be deleted.
for f in launch/assets/VoxelGeneratorView-*.js launch/assets/FortressEditorView-*.js; do
  [ -e "$f" ] || continue
  echo "  removing editor chunk: $f"
  rm -f "$f"
done

echo "== Excluding unused assets =="
rm -rf launch/audio launch/assets/aistudio

echo "== launch/ size =="
du -sh launch
echo "== largest files =="
find launch -type f -printf "%s %p\n" | sort -rn | head -12 | awk '{printf "  %.1f MB  %s\n", $1/1048576, $2}'
echo "== Done. Preview: python3 -m http.server 8321 --directory launch =="
