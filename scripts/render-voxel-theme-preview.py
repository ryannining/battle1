#!/usr/bin/env python3
"""Render quick PNG previews of compiled voxel-theme assets (battle2).

The game stores each asset as Y-up layer strings (layers[y] = sx*sz chars,
index z*sx + x, palette key '0' = empty).  This tool reads a compiled theme
JSON (data/voxel-themes/<id>.json) and renders an isometric, front, or side
projection so you can inspect roofs, openings, and silhouettes before baking.

Ported from battle1/scripts/render-voxel-theme-preview.py (same CLI, same
output) so battle2 themes use the engine tool instead of a one-off script.
Reference entries (registryId/assetId only, no character data — e.g. Gorila)
are skipped gracefully.

Examples (run from ~/git/game/battle2):
  python3 scripts/render-voxel-theme-preview.py data/voxel-themes/kerajaan_mario.json \
      structure.main_gate structure.command_hq --view all --scale 3
  python3 scripts/render-voxel-theme-preview.py --theme kerajaan_mario \
      wall.perimeter_h --view front
  python3 scripts/render-voxel-theme-preview.py --theme halo_space_marine_v4 \
      char.melee --view iso

Output: /tmp/voxel-previews/<view>_<registry.id with dots replaced>.png
Requires: Pillow (`python3 -m pip install pillow`).
"""
import argparse
import json
import os
import re
import sys

try:
    from PIL import Image, ImageDraw
except ImportError:
    sys.exit("Pillow is required: python3 -m pip install pillow")


def hex_rgb(value: str):
    value = value.lstrip("#")
    return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))


def load_voxels(entry):
    """Return {(x,y,z): (r,g,b)} from a compiled VoxelCharacter entry.

    Reference entries (no character/parts, e.g. Gorila registry references)
    return an empty dict and are skipped by main().
    """
    char = entry.get("character") or {}
    palette = {k: hex_rgb(v) for k, v in (char.get("palette") or {}).items()}
    voxels = {}
    for part in (char.get("parts") or {}).values():
        ox, oy, oz = part["offset"]
        sx, sy, sz = part["size"]
        for y, row in enumerate(part.get("layers", [])):
            if not isinstance(row, str):
                continue
            if len(row) < sx * sz:
                continue  # stub lapisan AABB tema V4, bukan voxel penuh
            for z in range(sz):
                base = z * sx
                for x in range(sx):
                    key = row[base + x]
                    if key != "0" and key in palette:
                        voxels[(ox + x, oy + y, oz + z)] = palette[key]
    return voxels


def bounds(voxels):
    xs = [p[0] for p in voxels]
    ys = [p[1] for p in voxels]
    zs = [p[2] for p in voxels]
    return min(xs), max(xs), min(ys), max(ys), min(zs), max(zs)


def render_iso(voxels, scale):
    x0, x1, y0, y1, z0, z1 = bounds(voxels)
    # screen: x axis down-right, z axis down-left, y axis up
    min_px = (x0 - z1) * scale
    max_px = (x1 - z0) * scale
    min_py = ((x0 + z0) * scale) // 2 - y1 * scale
    max_py = ((x1 + z1) * scale) // 2 - y0 * scale
    pad = 10
    width = max_px - min_px + pad * 2 + 2 * scale
    height = max_py - min_py + pad * 2 + 2 * scale
    img = Image.new("RGB", (width, height), (35, 45, 52))
    draw = ImageDraw.Draw(img)

    def p(x, z, y):
        return (
            (x - z) * scale - min_px + pad,
            ((x + z) * scale) // 2 - y * scale - min_py + pad,
        )

    # painter's order: farther (smaller x+z, then lower y) first
    for x, y, z in sorted(voxels, key=lambda t: (t[0] + t[2], t[1])):
        r, g, b = voxels[(x, y, z)]
        top = [p(x, z, y + 1), p(x + 1, z, y + 1), p(x + 1, z + 1, y + 1), p(x, z + 1, y + 1)]
        right = [p(x + 1, z, y + 1), p(x + 1, z + 1, y + 1), p(x + 1, z + 1, y), p(x + 1, z, y)]
        left = [p(x, z + 1, y + 1), p(x + 1, z + 1, y + 1), p(x + 1, z + 1, y), p(x, z + 1, y)]
        draw.polygon(top, fill=(min(255, int(r * 1.05)), min(255, int(g * 1.05)), min(255, int(b * 1.05))))
        draw.polygon(right, fill=(int(r * 0.72), int(g * 0.72), int(b * 0.72)))
        draw.polygon(left, fill=(int(r * 0.52), int(g * 0.52), int(b * 0.52)))
    return img


def render_flat(voxels, scale, axis):
    """Orthographic front (axis='z') or side (axis='x') with depth shading."""
    x0, x1, y0, y1, z0, z1 = bounds(voxels)
    if axis == "z":
        a0, a1, depth0, depth1 = x0, x1, z0, z1
    else:
        a0, a1, depth0, depth1 = z0, z1, x0, x1
    width = (a1 - a0 + 1) * scale
    height = (y1 - y0 + 1) * scale
    img = Image.new("RGB", (width, height), (35, 45, 52))
    draw = ImageDraw.Draw(img)
    nearest = {}
    for x, y, z in voxels:
        a = x if axis == "z" else z
        d = z if axis == "z" else x
        k = (a, y)
        if k not in nearest or d > nearest[k][0]:
            nearest[k] = (d, voxels[(x, y, z)])
    span = max(1, depth1 - depth0 + 1)
    for (a, y), (d, color) in nearest.items():
        shade = 0.6 + 0.4 * ((d - depth0 + 1) / span)
        c = tuple(min(255, int(v * shade)) for v in color)
        px = (a - a0) * scale
        py = (y1 - y) * scale
        draw.rectangle([px, py, px + scale - 1, py + scale - 1], fill=c)
    return img


def main():
    parser = argparse.ArgumentParser(description="Render compiled voxel theme assets to PNG.")
    parser.add_argument("items", nargs="*", help="theme JSON path followed by registry IDs")
    parser.add_argument("--theme", help="theme id (loads data/voxel-themes/<id>.json)")
    parser.add_argument("--view", choices=["iso", "front", "side", "all"], default="iso")
    parser.add_argument("--scale", type=int, default=3)
    parser.add_argument("--out-dir", default="/tmp/voxel-previews")
    args = parser.parse_args()

    items = list(args.items)
    path = None
    if items and (items[0].endswith(".json") or os.path.isfile(items[0])):
        path = items.pop(0)
    if not path and args.theme:
        path = os.path.join("data", "voxel-themes", args.theme + ".json")
    if not path or not os.path.isfile(path):
        parser.error("provide an existing theme JSON path or --theme <id>")
    with open(path, encoding="utf-8") as fh:
        theme = json.load(fh)
    entries = {e["registryId"]: e for e in theme.get("entries", [])}
    ids = items or [k for k in entries if k.startswith("structure.") or k.startswith("wall.")]
    missing = [i for i in ids if i not in entries]
    if missing:
        sys.exit("Unknown registry IDs: " + ", ".join(missing))

    os.makedirs(args.out_dir, exist_ok=True)
    for rid in ids:
        char = entries[rid].get("character") or {}
        if char.get("__v4"):
            print(f"skip {rid}: tema V4 — preview pakai audit-v4.ts (SVG) atau render-v4-sheet.mjs (PNG)")
            continue
        voxels = load_voxels(entries[rid])
        if not voxels:
            print(f"skip {rid}: no voxels (reference entry or empty)")
            continue
        safe = re.sub(r"[^a-zA-Z0-9_.-]", "_", rid)
        views = ["iso", "front", "side"] if args.view == "all" else [args.view]
        for view in views:
            img = render_iso(voxels, args.scale) if view == "iso" else render_flat(voxels, args.scale, "z" if view == "front" else "x")
            out = os.path.join(args.out_dir, f"{view}_{safe}.png")
            img.save(out)
            print(out)


if __name__ == "__main__":
    main()
