import {
  OPTIONAL_PARTS,
  REQUIRED_ANIMS,
  REQUIRED_PARTS,
  GAME_TO_DIR8,
  VOXEL_8_ANGLES,
  VOXEL_ANGLES,
  atlasPpvForSlot,
  defaultClipFrameFor,
  getSunVectorFromBake,
  isVoxelKeyframeVisible,
  normalizeVoxelBakeSettings,
  normalizeVoxelPTBakeSettings,
  resolveClipFrameCount,
  ruinVoxelCm,
  type VoxelAnimClip,
  type VoxelAngleId,
  type VoxelAssetKind,
  type VoxelBakeSettings,
  type VoxelPTBakeSettings,
  type VoxelCharacter,
  type VoxelChatMessage,
  type VoxelKeyframe,
  type VoxelGameSlot,
  type VoxelLibraryEntry,
  type VoxelPart,
  type VoxelValidation,
  type VoxelVec3,
} from '../types/voxel';
import { VOXEL_ASSET_REGISTRY, VOXEL_REGISTRY_BY_ID, resolveRegistryId } from '../data/voxelAssetRegistry';
import { applyVoxelRuinV4 } from './ruinV4';
import { voxelizeV4AssetFast } from './voxelV4Port';
import { bakeSheetKey, hashBakeSource, hasBakeSheet, loadBakeSheet, storeBakeSheet, type BakeSheetKeyInput } from '../lib/bakeSheetCache';
import type { ThemeTerrainPalette } from '../lib/voxelThemes';
import { V4MeshRenderer, setV4MeshTessBoost, getV4MeshTessBoost, tessellateV4Part, encodeGroundShadowRgbZ } from '../standalone/v4MeshRenderer';
import { expandDustforgeToForgeV4, isDustforgeAsset } from '../standalone/svgCadExpand';
import {
  forgeMeshV4ToVoxelAsset,
  forgeMeshV4ToVoxelAssetAsync,
  greedyMeshFromVoxelAsset,
  groundV4Source,
  marsV4ToVoxelAsset,
  marsV4ToVoxelAssetAsync,
  type GreedyMeshResult,
  type VoxelProgress,
} from '../standalone/voxelSources';
export type { VoxelProgress } from '../standalone/voxelSources';
import {
  createPTRenderer,
  measurePTBakeBounds,
  resolvePTGroundBounceColor,
  type PTFrame,
  type PTRenderSettings,
  type VoxelPTRenderer,
} from './voxelPT';

export const VOXEL_SYSTEM_PROMPT = `3D Voxel Character Architect (Three.js, Y-up, +X=left, +Z=front, y=0 ground, 1 voxel=0.1m, max y<=20).
Output ONLY raw valid JSON (no markdown, no comments).

SCHEMA:
{"name":"...","palette":{"1":"#RRGGBB"},"parts":{"legL":{"size":[2,8,2],"pivot":[1,8,0],"offset":[0,0,-1],"ops":[["box",0,0,0,1,1,1,"4"],["box",0,2,0,1,7,1,"1"]]}},"animations":{"rest":{"duration":1.6,"loop":true,"tracks":{"torso":[[0,[0,0,0]],[0.5,[2,0,0]],[1,[0,0,0]]]}}}}

CLIP NAMES (character): "rest" (standing) + "move" (marching) + "attack" + "death" — ALWAYS these 4 names.

LOCAL VOXEL OPS (ALWAYS "ops", NEVER "layers", max 6 ops/part):
Writes to local [0..sx-1, 0..sy-1, 0..sz-1] (later ops overwrite; k="0" carves):
- ["box", x0,y0,z0, x1,y1,z1, "k"]
- ["ellip", cx,cy,cz, rx,ry,rz, "k"]
- ["cyl", cx,y0,cz, rBot,rTop,y1, "k"]
- ["line", x0,y0,z0, x1,y1,z1, "k", r, shape?] ("circle"|"box")
- ["polyline", "circle"|"box", [[x,y,z,r,"k"],...]] or ["polyline", n, x0,y0,z0,r0,"k0", ..., shape?] (tapered limb/horn/cape)
- ["pt", x,y,z, "k"]

STANDARD HUMANOID RIG (y=0 ground; STRICTLY enforce offset[1]+size[1]<=20 on ALL parts!):
- legL: size[2,8,2], pivot[1,8,0], offset[0,0,-1]
- legR: size[2,8,2], pivot[-1,8,0], offset[-2,0,-1]
- pelvis: size[6,2,2], pivot[0,9,0], offset[-3,8,-1]
- torso: size[6,6,3], pivot[0,10,0], offset[-3,10,-1]
- head: size[4,4,4], pivot[0,16,0], offset[-2,16,-2] (face +Z: z=3). For tall hats/plumes, lower head/torso/leg heights so top <= 20!
- armL: size[2,6,2], pivot[3,15,0], offset[3,10,-1]
- armR: size[2,6,2], pivot[-3,15,0], offset[-5,10,-1]
- Optional: weaponR (parent:"armR", near [-4,10,1]), shieldL (parent:"armL", near [5,12,1]), backpack (parent:"torso"), tail.
- Hierarchy (FK): parts automatically follow parent ("pelvis"->"torso"->"head"/"armL"/"armR"/"backpack", "armR"->"weaponR", "armL"->"shieldL", or custom "parent":"<name>"; ""="none" for root). Child tracks are LOCAL offsets relative to parent!
- Animation: set "animPreset":"humanoid_melee" or "humanoid_caster" to auto-generate smooth FK rest/move/attack/death (saves ~250 tokens!). Add "animations":{...} only to override specific clips. "0"=empty (never in palette).`;

export const VOXEL_PROP_SYSTEM_PROMPT = `3D Voxel Prop Architect (Three.js isometric, Y-up, +X=left, +Z=front, y=0 ground, 1 voxel=0.1m).
Output ONLY raw valid JSON (no markdown, no comments).

SCHEMA:
{"name":"...","palette":{"1":"#6B4423","2":"#3A7D32"},"parts":{"trunk":{"size":[16,22,16],"pivot":[0,0,0],"offset":[-8,0,-8],"ops":[["cyl",8,0,8,3,2,18,"1"],["line",8,14,8,14,20,10,"1",1]]},"canopy":{"size":[18,10,18],"pivot":[0,18,0],"offset":[-9,18,-9],"ops":[["ellip",9,4,9,8,4,8,"2"]]}},"animations":{"rest":{"duration":2.4,"loop":true,"tracks":{"canopy":[[0,[0,0,0]],[0.5,[0,0,3]],[1,[0,0,0]]]}}}}

LOCAL VOXEL OPS (ALWAYS "ops" for EVERY part, NEVER "layers", max 8 ops/part):
Writes to local [0..sx-1, 0..sy-1, 0..sz-1] (later ops overwrite; k="0" carves):
- ["box", x0,y0,z0, x1,y1,z1, "k"] (use "0" to hollow interiors/doorways)
- ["ellip", cx,cy,cz, rx,ry,rz, "k"]
- ["cyl", cx,y0,cz, rBot,rTop,y1, "k"]
- ["line", x0,y0,z0, x1,y1,z1, "k", r, shape?] ("circle"|"box")
- ["polyline", "circle"|"box", [[x,y,z,r,"k"],...]] or ["polyline", n, x0,y0,z0,r0,"k0", ..., shape?] (tapered trunks/cones/roots)
- ["pt", x,y,z, "k"]

RULES:
- Physical scale (1 voxel=10cm, MUST match category footprint):
  * grass: 4-8 tall; rock: 4-18 tall.
  * tree (grove): ALWAYS generate a cluster of 3-5 varied trees in 1 asset (spread across ~48x48 footprint, heights 36-68) with gnarled branching trunks ("line" ops) and organic jagged stepped foliage pads/clusters (6+ overlapping flattened sub-clusters with "0" carve notches and leaf fringes — NEVER smooth lollipop balls, and NO solid green ground disc).
  * rice_paddy / farm: WIDE FLAT ground-flush footprint ~172x12x172 (offset[-86,0,-86]) with low y=0..2 earthen dikes (NEVER tall stepped blocks!), irregular organic asymmetric plots, shallow water, and varied crop clumps.
  * buildings: house ~92x76x84; camp ~112x94x94; market ~104x74x82; granary ~96x102x96; forge ~108x112x90; barracks ~126x96x88; watchtower ~100x160x100 (taller & wider than walls); palace ~184x178x144; bridge X-axis [200,30,96] offset[-100,0,-48].
  * walls/gates (EXACT tile span & axis): wall_h (SE-NW) X-axis [164,74,32] offset[-82,0,-16]; wall_v (SW-NE) Z-axis [32,74,164] offset[-16,0,-82]; wall_corner L-junction [104,78,104] offset[-24,0,-24]; palisade X-axis [128,54,22] offset[-64,0,-11]; gatehouse X-axis [276,168,70] offset[-138,0,-35] locking flush with 74-tall walls.
- "parts" MUST be an object of named rigid parts (never 1 merged mesh, never array). Optional "parent":"partName" attaches articulated sub-parts (e.g. turret->barrel) so they inherit parent transforms.
- Animation: set "animPreset":"prop_sway" (or provide "animations":{"rest":...}). Use multi-tone shading (dark underside, mid body, bright top).`;

export const VOXEL_EDIT_PATCH_PREFIX = `EDIT MODE (PATCH ONLY - DO NOT RETURN UNCHANGED PARTS):
Return ONLY a compact JSON patch with changed fields:
{"patch":true,"name":"optional","palette":{"k":"#RRGGBB"},"parts":{"changedOrNewPart":{"size":[...],"pivot":[...],"offset":[...],"ops":[...]}},"deleteParts":["optional"],"animations":{"changedAnim":{...}}}
Rules:
1. Only include palette keys, parts, or animations you modified/added. Use "ops" for new/modified parts.
2. STRICT: offset[1]+size[1] <= 20 on every character part!
CURRENT SPECIMEN SUMMARY:`;

export function inferKind(c: VoxelCharacter | null | undefined): VoxelAssetKind {
  if (!c?.parts) return 'character';
  return REQUIRED_PARTS.every((p) => p in c.parts) ? 'character' : 'prop';
}

const isHex = (s: unknown): s is string => typeof s === 'string' && /^#[0-9a-fA-F]{6}$/.test(s);
const clampNum = (v: unknown, dflt: number, min: number, max: number): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : dflt;
  return Math.max(min, Math.min(max, n));
};
const vec3 = (v: unknown, dflt: VoxelVec3, min = -48, max = 48): VoxelVec3 => {
  if (!Array.isArray(v)) return dflt;
  return [clampNum(v[0], dflt[0], min, max), clampNum(v[1], dflt[1], min, max), clampNum(v[2], dflt[2], min, max)];
};

// ---------------------------------------------------------------- validation

export function validateCharacter(c: VoxelCharacter, kind: VoxelAssetKind = 'character'): VoxelValidation {
  // Dual-format V4 polygon proxies intentionally use lightweight AABB corner stubs instead of full voxel layers.
  if ((c as VoxelCharacter & { __v4?: unknown })?.__v4) {
    let h = 0;
    for (const p of Object.values(c.parts ?? {})) {
      h = Math.max(h, (p.offset?.[1] ?? 0) + (p.size?.[1] ?? 0));
    }
    return { errors: [], warnings: [], height: h };
  }
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!c || typeof c !== 'object') return { errors: ['Root bukan object JSON'], warnings, height: 0 };
  if (!c.palette || Object.keys(c.palette).length === 0) errors.push('palette kosong');
  for (const [k, v] of Object.entries(c.palette ?? {})) {
    if (k === '0') warnings.push('palette "0" harus reserved kosong (diabaikan)');
    else if (!isHex(v)) errors.push(`palette["${k}"] bukan #RRGGBB: ${String(v)}`);
  }
  if (!c.parts) errors.push('parts hilang');
  else if (kind === 'prop' && Object.keys(c.parts).length === 0) errors.push('prop minimal 1 part');
  let height = 0;
  if (kind === 'character') {
    for (const req of REQUIRED_PARTS) {
      if (!c.parts?.[req]) errors.push(`part wajib hilang: ${req}`);
    }
  }
  for (const [name, part] of Object.entries(c.parts ?? {})) {
    const [sx, sy, sz] = part.size ?? [];
    if (![sx, sy, sz].every((n) => Number.isInteger(n) && n > 0)) {
      errors.push(`${name}: size harus 3 integer positif, dapat ${JSON.stringify(part.size)}`);
      continue;
    }
    if (!Array.isArray(part.layers) || part.layers.length !== sy) {
      errors.push(`${name}: layers.length=${part.layers?.length} !== sy=${sy}`);
    }
    part.layers?.forEach((layer, i) => {
      if (typeof layer !== 'string' || layer.length !== sx * sz) {
        errors.push(`${name}.layers[${i}]: panjang ${typeof layer === 'string' ? layer.length : 'non-string'} !== ${sx * sz} (sx*sz)`);
      }
    });
    const bad = new Set<string>();
    for (const layer of part.layers ?? []) {
      if (typeof layer !== 'string') continue;
      for (const ch of layer) if (ch !== '0' && !(ch in (c.palette ?? {}))) bad.add(ch);
    }
    if (bad.size) errors.push(`${name}: karakter tidak ada di palette: ${[...bad].join(' ')}`);
    height = Math.max(height, (part.offset?.[1] ?? 0) + sy);
  }
  // ponytail: no height cap (large monsters are allowed); add a size limit only if bake perf becomes an issue.
  const requiredAnims: readonly string[] = kind === 'prop' ? [] : REQUIRED_ANIMS;
  for (const anim of requiredAnims) {
    if (!c.animations?.[anim]) errors.push(`animasi wajib hilang: ${anim}`);
    else if (!c.animations[anim].tracks || Object.keys(c.animations[anim].tracks).length === 0) {
      warnings.push(`animasi ${anim} tanpa tracks`);
    }
  }
  if (kind === 'character') {
    const armL = c.parts?.armL, armR = c.parts?.armR;
    if (armL && armR && JSON.stringify(armL.size) !== JSON.stringify(armR.size)) {
      warnings.push('armL/armR size beda (asimetris?)');
    }
  }
  return { errors, warnings, height };
}

function decodeRleLayer(raw: string): string {
  const s = raw.trim();
  if (!s.includes('*')) return s.replace(/[,\s]+/g, '');
  let out = '';
  for (const tok of s.split(/[,\s]+/).filter(Boolean)) {
    const m = /^([a-zA-Z0-9])\*(\d+)$/.exec(tok);
    out += m ? m[1].repeat(Math.min(40000, parseInt(m[2], 10))) : tok;
  }
  return out;
}

function decodeRleLayers(layers: unknown): string[] {
  if (!Array.isArray(layers)) return [];
  const out: string[] = [];
  for (const item of layers) {
    const raw = typeof item === 'string' ? item.trim() : '';
    if (raw === '=' || raw === '^') out.push(out.length ? out[out.length - 1] : '');
    else out.push(decodeRleLayer(raw));
  }
  return out;
}

/** Compile compact 3D voxel primitives ("ops") into flattened Y-up layers. */
export function compilePartOps(size: VoxelVec3, ops: unknown[]): string[] {
  const [sx, sy, sz] = size;
  const grid = new Array<string>(sx * sy * sz).fill('0');
  const setV = (x: number, y: number, z: number, k: string) => {
    const xi = Math.round(x), yi = Math.round(y), zi = Math.round(z);
    if (xi >= 0 && xi < sx && yi >= 0 && yi < sy && zi >= 0 && zi < sz) {
      grid[(yi * sz + zi) * sx + xi] = k;
    }
  };
  const normalizeTubeShape = (rawShape: unknown): 'circle' | 'box' => {
    const s = typeof rawShape === 'string' ? rawShape.trim().toLowerCase() : '';
    return s === 'box' || s === 'square' || s === 'cube' || s === 'kotak' || s === 'b' ? 'box' : 'circle';
  };
  const stampTubeSegment = (
    x0: number, y0: number, z0: number, r0: number, k0: string,
    x1: number, y1: number, z1: number, r1: number, k1: string,
    shape: 'circle' | 'box',
  ) => {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)) * 2));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = x0 + (x1 - x0) * t;
      const py = y0 + (y1 - y0) * t;
      const pz = z0 + (z1 - z0) * t;
      const pr = Math.max(0, r0 + (r1 - r0) * t);
      const pk = t < 0.5 ? k0 : k1;
      if (pr <= 0.4) {
        setV(px, py, pz, pk);
        continue;
      }
      const cr = Math.ceil(pr);
      for (let dy = -cr; dy <= cr; dy++) {
        for (let dz = -cr; dz <= cr; dz++) {
          for (let dx = -cr; dx <= cr; dx++) {
            const inside = shape === 'box'
              ? (Math.abs(dx) <= pr + 0.15 && Math.abs(dy) <= pr + 0.15 && Math.abs(dz) <= pr + 0.15)
              : (dx * dx + dy * dy + dz * dz <= pr * pr + 0.25);
            if (inside) setV(px + dx, py + dy, pz + dz, pk);
          }
        }
      }
    }
  };
  for (const op of ops) {
    if (!Array.isArray(op) || op.length < 2) continue;
    const cmd = String(op[0]);
    if (cmd === 'box' && op.length >= 8) {
      const [x0, y0, z0, x1, y1, z1] = op.slice(1, 7).map(Number);
      const k = String(op[7]);
      for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++)
        for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++)
          for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) setV(x, y, z, k);
    } else if (cmd === 'ellip' && op.length >= 8) {
      const [cx, cy, cz, rx, ry, rz] = op.slice(1, 7).map(Number);
      const k = String(op[7]);
      const arx = Math.max(0.5, rx), ary = Math.max(0.5, ry), arz = Math.max(0.5, rz);
      for (let y = Math.floor(cy - ary); y <= Math.ceil(cy + ary); y++)
        for (let z = Math.floor(cz - arz); z <= Math.ceil(cz + arz); z++)
          for (let x = Math.floor(cx - arx); x <= Math.ceil(cx + arx); x++) {
            if (((x - cx) / arx) ** 2 + ((y - cy) / ary) ** 2 + ((z - cz) / arz) ** 2 <= 1.05) setV(x, y, z, k);
          }
    } else if (cmd === 'cyl' && op.length >= 8) {
      const [cx, y0, cz, rBot, rTop, y1] = op.slice(1, 7).map(Number);
      const k = String(op[7]);
      const lo = Math.min(y0, y1), hi = Math.max(y0, y1);
      for (let y = lo; y <= hi; y++) {
        const t = hi === lo ? 0 : (y - lo) / (hi - lo);
        const r = Math.max(0.5, rBot + (rTop - rBot) * t);
        for (let z = Math.floor(cz - r); z <= Math.ceil(cz + r); z++)
          for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++)
            if ((x - cx) ** 2 + (z - cz) ** 2 <= r * r + 0.25) setV(x, y, z, k);
      }
    } else if (cmd === 'line' && op.length >= 8) {
      const [x0, y0, z0, x1, y1, z1] = op.slice(1, 7).map(Number);
      const k = String(op[7]);
      const r = op.length >= 9 ? Math.max(0, Number(op[8])) : 0;
      const shape = op.length >= 10 ? normalizeTubeShape(op[9]) : 'circle';
      stampTubeSegment(x0, y0, z0, r, k, x1, y1, z1, r, k, shape);
    } else if (cmd === 'polyline' && op.length >= 2) {
      // Supports:
      // 1) ["polyline", "circle"|"box", [[x,y,z,r,"k"], ...]] or ["polyline", [[x,y,z,r,"k"], ...], shape?]
      // 2) ["polyline", n, x0,y0,z0,r0,"k0", ..., shape?] or ["polyline", shape, n, x0,y0,z0,r0,"k0", ...]
      let idx = 1;
      let shape: 'circle' | 'box' = 'circle';
      if (typeof op[idx] === 'string') {
        shape = normalizeTubeShape(op[idx]);
        idx++;
      }
      interface PolyPt { x: number; y: number; z: number; r: number; k: string }
      const pts: PolyPt[] = [];
      if (Array.isArray(op[idx])) {
        const arr = op[idx] as unknown[];
        if (typeof op[idx + 1] === 'string') shape = normalizeTubeShape(op[idx + 1]);
        for (const item of arr) {
          if (!Array.isArray(item) || item.length < 4) continue;
          if (typeof item[3] === 'string') {
            pts.push({ x: Number(item[0]), y: Number(item[1]), z: Number(item[2]), r: 0, k: item[3] });
          } else {
            pts.push({
              x: Number(item[0]),
              y: Number(item[1]),
              z: Number(item[2]),
              r: Math.max(0, Number(item[3])),
              k: String(item[4] ?? '1'),
            });
          }
        }
      } else if (typeof op[idx] === 'number') {
        const declared = Math.max(0, Math.floor(op[idx]));
        idx++;
        const avail = Math.floor((op.length - idx) / 5);
        const count = declared > 0 ? Math.min(declared, avail) : avail;
        for (let p = 0; p < count; p++) {
          const base = idx + p * 5;
          pts.push({
            x: Number(op[base]),
            y: Number(op[base + 1]),
            z: Number(op[base + 2]),
            r: Math.max(0, Number(op[base + 3])),
            k: String(op[base + 4] ?? '1'),
          });
        }
        const tailIdx = idx + count * 5;
        if (typeof op[tailIdx] === 'string') shape = normalizeTubeShape(op[tailIdx]);
      }
      if (pts.length === 1) {
        const p = pts[0];
        stampTubeSegment(p.x, p.y, p.z, p.r, p.k, p.x, p.y, p.z, p.r, p.k, shape);
      } else {
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i], b = pts[i + 1];
          stampTubeSegment(a.x, a.y, a.z, a.r, a.k, b.x, b.y, b.z, b.r, b.k, shape);
        }
      }
    } else if (cmd === 'pt' && op.length >= 5) {
      setV(Number(op[1]), Number(op[2]), Number(op[3]), String(op[4]));
    }
  }
  const layers: string[] = [];
  for (let y = 0; y < sy; y++) layers.push(grid.slice(y * sz * sx, (y + 1) * sz * sx).join(''));
  return layers;
}

export function summarizeSpecimenForEdit(c: VoxelCharacter): Record<string, unknown> {
  const parts: Record<string, unknown> = {};
  for (const [k, p] of Object.entries(c.parts ?? {})) {
    parts[k] = {
      size: p.size,
      pivot: p.pivot,
      offset: p.offset,
      ...(p.parent !== undefined ? { parent: p.parent } : {}),
    };
  }
  return { name: c.name, ...(c.rig ? { rig: c.rig } : {}), palette: c.palette, parts, animations: Object.keys(c.animations ?? {}) };
}

export function applyVoxelPatch(base: VoxelCharacter, patchRaw: unknown): unknown {
  if (!patchRaw || typeof patchRaw !== 'object') return patchRaw;
  const patch = patchRaw as Record<string, any>;
  if (!patch.patch && patch.parts && Object.keys(patch.parts).length >= 5 && patch.animations && Object.keys(patch.animations).length >= 3) {
    return patchRaw;
  }
  if (!patch.patch) return patchRaw;
  const next: VoxelCharacter = JSON.parse(JSON.stringify(base));
  if (typeof patch.name === 'string' && patch.name.trim()) next.name = patch.name.trim();
  if (patch.palette && typeof patch.palette === 'object') next.palette = { ...next.palette, ...patch.palette };
  if (Array.isArray(patch.deleteParts)) {
    for (const dp of patch.deleteParts) if (typeof dp === 'string') delete next.parts[dp];
  }
  if (patch.parts && typeof patch.parts === 'object') {
    for (const [name, p] of Object.entries(patch.parts)) {
      if (p && typeof p === 'object') next.parts[name] = p as VoxelPart;
    }
  }
  if (patch.animations && typeof patch.animations === 'object') next.animations = { ...next.animations, ...patch.animations };
  return next;
}

function buildAnimPreset(preset: string, parts: Record<string, VoxelPart>): Record<string, VoxelAnimClip> {
  const p = preset.toLowerCase();
  if (p === 'prop_sway' || p === 'sway') {
    const tracks: Record<string, VoxelKeyframe[]> = {};
    const swayParts = Object.keys(parts).filter((k) => /canopy|leaf|leaves|foliage|banner|flag|smoke|flame/i.test(k));
    const targets = swayParts.length ? swayParts : Object.keys(parts).slice(-1);
    targets.forEach((k, idx) => {
      const sign = idx % 2 === 0 ? 1 : -1;
      tracks[k] = [[0, [0, 0, 0]], [0.25, [2 * sign, 0, 3 * sign]], [0.5, [0, 0, 0]], [0.75, [-2 * sign, 0, -3 * sign]], [1, [0, 0, 0]]];
    });
    return { rest: { duration: 2.4, loop: true, tracks } };
  }
  const isCaster = p.includes('caster') || p.includes('mage');
  const hasWeapon = 'weaponR' in parts;
  const hasShield = 'shieldL' in parts;
  const hasHorse = 'horseBody' in parts;
  // Pure Forward Kinematics (local to parent) + 2-frame bake extremes at t=0.0 & t=0.5!
  // Children (weaponR -> armR, shieldL -> armL, head/arms -> torso -> pelvis) automatically follow parents.
  const rest: VoxelAnimClip = {
    duration: 1.6,
    loop: true,
    tracks: {
      torso: [[0, [1, 0, 0], [0, 0, 0]], [0.5, [5, 0, 0], [0, 0.4, 0]], [1, [1, 0, 0], [0, 0, 0]]],
      head: [[0, [-1, -3, 0]], [0.5, [-5, 5, 0]], [1, [-1, -3, 0]]],
      armR: [[0, [-10, 0, 0]], [0.5, [-26, 0, 0]], [1, [-10, 0, 0]]],
      armL: [[0, [4, 0, 0]], [0.5, [15, 0, 0]], [1, [4, 0, 0]]],
      ...(hasWeapon ? { weaponR: [[0, [0, 0, 0]], [0.5, [-8, 0, 0]], [1, [0, 0, 0]]] } : {}),
      ...(hasHorse ? {
        horseBody: [[0, [0, 0, 0], [0, 0, 0]], [0.5, [0, 0, 0], [0, 0.15, 0]], [1, [0, 0, 0], [0, 0, 0]]],
        horseNeck: [[0, [0, 0, 0]], [0.5, [5, 0, 0]], [1, [0, 0, 0]]],
        horseHead: [[0, [0, 0, 0]], [0.5, [4, 0, 0]], [1, [0, 0, 0]]],
        horseTail: [[0, [0, -6, 0]], [0.5, [0, 6, 0]], [1, [0, -6, 0]]],
      } : {}),
    },
  };
  const move: VoxelAnimClip = {
    duration: 0.8,
    loop: true,
    tracks: {
      legL: [[0, [32, 0, 0]], [0.25, [0, 0, 0]], [0.5, [-32, 0, 0]], [0.75, [0, 0, 0]], [1, [32, 0, 0]]],
      legR: [[0, [-32, 0, 0]], [0.25, [0, 0, 0]], [0.5, [32, 0, 0]], [0.75, [0, 0, 0]], [1, [-32, 0, 0]]],
      armL: [[0, [-24, 0, 0]], [0.25, [0, 0, 0]], [0.5, [24, 0, 0]], [0.75, [0, 0, 0]], [1, [-24, 0, 0]]],
      armR: [[0, [24, 0, 0]], [0.25, [0, 0, 0]], [0.5, [-24, 0, 0]], [0.75, [0, 0, 0]], [1, [24, 0, 0]]],
      pelvis: hasHorse
        ? [[0, [0, 3, 0]], [0.5, [0, -3, 0]], [1, [0, 3, 0]]]
        : [[0, [0, 4, 0], [0, 0.35, 0]], [0.25, [0, 0, 0], [0, 0, 0]], [0.5, [0, -4, 0], [0, 0.35, 0]], [0.75, [0, 0, 0], [0, 0, 0]], [1, [0, 4, 0], [0, 0.35, 0]]],
      torso: [[0, [4, -6, 0]], [0.5, [4, 6, 0]], [1, [4, -6, 0]]],
      ...(hasWeapon ? { weaponR: [[0, [6, 0, 0]], [0.5, [-6, 0, 0]], [1, [6, 0, 0]]] } : {}),
      ...(hasHorse ? {
        horseBody: [[0, [3, 0, 0], [0, 0.4, 0]], [0.5, [-3, 0, 0], [0, 0, 0]], [1, [3, 0, 0], [0, 0.4, 0]]],
        horseLegFL: [[0, [32, 0, 0]], [0.5, [-32, 0, 0]], [1, [32, 0, 0]]],
        horseLegFR: [[0, [-32, 0, 0]], [0.5, [32, 0, 0]], [1, [-32, 0, 0]]],
        horseLegBL: [[0, [-30, 0, 0]], [0.5, [30, 0, 0]], [1, [-30, 0, 0]]],
        horseLegBR: [[0, [30, 0, 0]], [0.5, [-30, 0, 0]], [1, [30, 0, 0]]],
        horseNeck: [[0, [4, 0, 0]], [0.5, [-4, 0, 0]], [1, [4, 0, 0]]],
        horseTail: [[0, [10, -8, 0]], [0.5, [18, 8, 0]], [1, [10, -8, 0]]],
      } : {}),
    },
  };
  const attack: VoxelAnimClip = isCaster
    ? {
        duration: 0.7,
        loop: false,
        tracks: {
          torso: [[0, [0, 0, 0]], [0.35, [-10, 0, 0]], [0.7, [12, 0, 0]], [1, [0, 0, 0]]],
          armR: [[0, [0, 0, 0]], [0.35, [-65, 0, 0]], [0.7, [-45, 0, 0]], [1, [0, 0, 0]]],
          armL: [[0, [0, 0, 0]], [0.35, [-45, 0, 0]], [0.7, [-28, 0, 0]], [1, [0, 0, 0]]],
          ...(hasWeapon ? { weaponR: [[0, [0, 0, 0]], [0.35, [-14, 0, 0]], [0.7, [0, 0, 0]], [1, [0, 0, 0]]] } : {}),
        },
      }
    : {
        duration: 0.65,
        loop: false,
        tracks: {
          torso: [[0, [0, 0, 0]], [0.3, [-12, -14, 0]], [0.6, [16, 14, 0]], [1, [0, 0, 0]]],
          armR: [[0, [0, 0, 0]], [0.3, [-95, 0, 0]], [0.6, [30, 0, 0]], [1, [0, 0, 0]]],
          ...(hasWeapon ? { weaponR: [[0, [0, 0, 0]], [0.3, [-20, 0, 0]], [0.6, [22, 0, 0]], [1, [0, 0, 0]]] } : {}),
          ...(hasShield ? { armL: [[0, [0, 0, 0]], [0.3, [-18, 22, 0]], [0.6, [-10, 12, 0]], [1, [0, 0, 0]]] } : {}),
        },
      };
  const death: VoxelAnimClip = hasHorse
    ? {
        duration: 1.0,
        loop: false,
        tracks: {
          horseBody: [[0, [0, 0, 0], [0, 0, 0]], [0.5, [-35, 0, 0], [0, -1, -1]], [1, [-78, 0, 0], [0, -4, -2]]],
          pelvis: [[0, [0, 0, 0]], [1, [-8, 0, 0]]],
          torso: [[0, [0, 0, 0]], [1, [-12, 0, 0]]],
          head: [[0, [0, 0, 0]], [1, [12, 0, 0]]],
          armL: [[0, [0, 0, 0]], [1, [18, 0, -22]]],
          armR: [[0, [0, 0, 0]], [1, [16, 0, 22]]],
        },
      }
    : {
        duration: 0.9,
        loop: false,
        tracks: {
          pelvis: [[0, [0, 0, 0], [0, 0, 0]], [0.4, [-25, 0, 0], [0, -1, -1]], [1, [-85, 0, 0], [0, -7, -3]]],
          torso: [[0, [0, 0, 0]], [1, [-4, 0, 0]]],
          head: [[0, [0, 0, 0]], [1, [15, 10, 0]]],
          armL: [[0, [0, 0, 0]], [1, [20, 0, -25]]],
          armR: [[0, [0, 0, 0]], [1, [20, 0, 25]]],
          legL: [[0, [0, 0, 0]], [1, [10, 0, -6]]],
          legR: [[0, [0, 0, 0]], [1, [10, 0, 6]]],
        },
      };
  return { rest, move, attack, death };
}

/** Best-effort repair so imperfect LLM output still renders. Returns null if unrecoverable. */
export function repairCharacter(input: unknown, kind: VoxelAssetKind = 'character'): { character: VoxelCharacter | null; fixes: string[] } {
  const fixes: string[] = [];
  if (!input || typeof input !== 'object') return { character: null, fixes: ['bukan object'] };
  const raw = input as Record<string, any>;

  const palette: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw.palette ?? {})) {
    if (k === '0') { fixes.push('palette["0"] dihapus (reserved kosong)'); continue; }
    if (isHex(v)) palette[k] = v.toUpperCase();
    else fixes.push(`palette["${k}"] dibuang (bukan #RRGGBB)`);
  }
  if (Object.keys(palette).length === 0) { palette['1'] = '#C8402A'; fixes.push('palette kosong -> tambah "1" merah'); }
  const fallbackKey = palette['1'] ? '1' : Object.keys(palette)[0];

  const maxPartSize = kind === 'prop' ? 200 : 28;
  const maxCoord = kind === 'prop' ? 200 : 48;
  const sanitizePart = (name: string, p: any): VoxelPart | null => {
    if (!p || typeof p !== 'object') return null;
    const size: VoxelVec3 = [
      Math.round(clampNum(p.size?.[0], 1, 1, maxPartSize)),
      Math.round(clampNum(p.size?.[1], 1, 1, maxPartSize)),
      Math.round(clampNum(p.size?.[2], 1, 1, maxPartSize)),
    ];
    const [sx, sy, sz] = size;
    const need = sx * sz;
    const layers: string[] = [];
    const rawLayers: unknown[] = Array.isArray(p.ops)
      ? compilePartOps(size, p.ops)
      : decodeRleLayers(p.layers);
    if (rawLayers.length !== sy) fixes.push(`${name}: layers ${rawLayers.length} -> ${sy}`);
    for (let y = 0; y < sy; y++) {
      let s = typeof rawLayers[y] === 'string' ? (rawLayers[y] as string) : '';
      if (s.length !== need) { fixes.push(`${name}.layers[${y}] panjang ${s.length} -> ${need}`); s = s.padEnd(need, '0').slice(0, need); }
      s = [...s].map((ch) => (ch === '0' || ch in palette ? ch : fallbackKey)).join('');
      layers.push(s);
    }
    const parent = typeof p.parent === 'string' ? p.parent.trim() : undefined;
    return {
      size,
      pivot: vec3(p.pivot, [0, 0, 0], -maxCoord, maxCoord),
      offset: vec3(p.offset, [0, 0, 0], -maxCoord, maxCoord),
      ...(parent !== undefined ? { parent } : {}),
      layers,
    };
  };

  const parts: Record<string, VoxelPart> = {};
  for (const [name, p] of Object.entries(raw.parts ?? {})) {
    const sp = sanitizePart(name, p);
    if (sp) parts[name] = sp; else fixes.push(`part ${name} dibuang (invalid)`);
  }
  if (kind === 'prop' && Object.keys(parts).length === 0) {
    parts.body = { size: [4, 8, 4], pivot: [0, 0, 0], offset: [-2, 0, -2], layers: Array.from({ length: 8 }, () => fallbackKey.repeat(16)) };
    fixes.push('prop tanpa part -> dibuat body box minimal');
  }
  // Mirror synthesis for missing limbs, box synthesis for missing core parts (character only).
  const mirrorOf: Record<string, string> = { armL: 'armR', armR: 'armL', legL: 'legR', legR: 'legL' };
  for (const req of kind === 'prop' ? [] : REQUIRED_PARTS) {
    if (parts[req]) continue;
    const src = mirrorOf[req] ? parts[mirrorOf[req]] : undefined;
    if (src) {
      parts[req] = { ...src, offset: [-src.offset[0] - src.size[0], src.offset[1], src.offset[2]], pivot: [-src.pivot[0], src.pivot[1], src.pivot[2]], layers: [...src.layers] };
      fixes.push(`${req} dibuat dari mirror ${mirrorOf[req]}`);
    } else {
      const boxLayers = (fill: string) => Array.from({ length: 2 }, () => fill.repeat(4 * 2));
      const synth: Record<string, VoxelPart> = {
        pelvis: { size: [4, 2, 2], pivot: [0, 9, 0], offset: [-2, 8, -1], layers: boxLayers(fallbackKey) },
        torso: { size: [4, 4, 2], pivot: [0, 10, 0], offset: [-2, 10, -1], layers: [fallbackKey.repeat(8), fallbackKey.repeat(8), fallbackKey.repeat(8), fallbackKey.repeat(8)] },
        head: { size: [4, 4, 3], pivot: [0, 16, 0], offset: [-2, 16, -1], layers: Array.from({ length: 4 }, () => fallbackKey.repeat(12)) },
        armL: { size: [2, 6, 2], pivot: [3, 15, 0], offset: [3, 9, -1], layers: Array.from({ length: 6 }, () => fallbackKey.repeat(4)) },
        armR: { size: [2, 6, 2], pivot: [-3, 15, 0], offset: [-5, 9, -1], layers: Array.from({ length: 6 }, () => fallbackKey.repeat(4)) },
        legL: { size: [2, 8, 2], pivot: [1, 8, 0], offset: [0, 0, -1], layers: Array.from({ length: 8 }, () => fallbackKey.repeat(4)) },
        legR: { size: [2, 8, 2], pivot: [-1, 8, 0], offset: [-2, 0, -1], layers: Array.from({ length: 8 }, () => fallbackKey.repeat(4)) },
      };
      if (synth[req]) { parts[req] = synth[req]; fixes.push(`${req} hilang -> dibuat box minimal`); }
    }
  }

  const animations: Record<string, VoxelAnimClip> = {};
  const sanitizeClip = (name: string, c: any): VoxelAnimClip => {
    const tracks: Record<string, VoxelKeyframe[]> = {};
    for (const [part, keys] of Object.entries(c?.tracks ?? {})) {
      if (!Array.isArray(keys)) continue;
      const clean: VoxelKeyframe[] = keys
        .filter((k) => Array.isArray(k) && typeof k[0] === 'number')
        .map((k) => {
          const rot = vec3(k[1] ?? [0, 0, 0], [0, 0, 0], -360, 360);
          const pos = Array.isArray(k[2]) ? vec3(k[2], [0, 0, 0]) : undefined;
          const vis = k.length >= 4 && (k[3] === false || (k[3] && typeof k[3] === 'object' && k[3].visible === false)) ? false : undefined;
          if (vis === false) return [clampNum(k[0], 0, 0, 1), rot, pos ?? [0, 0, 0], false] as VoxelKeyframe;
          return pos ? ([clampNum(k[0], 0, 0, 1), rot, pos] as VoxelKeyframe) : ([clampNum(k[0], 0, 0, 1), rot] as VoxelKeyframe);
        })
        .sort((a, b) => a[0] - b[0]);
      if (clean.length) tracks[part] = clean;
    }
    return { duration: clampNum(c?.duration, 1, 0.05, 30), loop: typeof c?.loop === 'boolean' ? c.loop : name !== 'death' && name !== 'attack', tracks };
  };
  const presetStr = typeof raw.animPreset === 'string' ? raw.animPreset.trim() : '';
  const presetClips = presetStr
    ? buildAnimPreset(presetStr, parts)
    : {};
  for (const [name, clip] of Object.entries(presetClips)) animations[name] = clip;
  for (const [name, clip] of Object.entries(raw.animations ?? {})) {
    animations[name] = sanitizeClip(name, clip);
  }
  // Pohon/bangunan/prop tidak wajib punya klip animasi.
  const requiredAnimsRepair: readonly string[] = kind === 'prop' ? [] : REQUIRED_ANIMS;
  for (const req of requiredAnimsRepair) {
    if (!animations[req]) { animations[req] = sanitizeClip(req, null); fixes.push(`animasi ${req} dibuat kosong`); }
  }
  const rig: VoxelCharacter['rig'] =
    raw.rig === 'fk' || raw.rig === 'flat'
      ? raw.rig
      : presetStr && !raw.animations && kind === 'character'
        ? 'fk'
        : undefined;

  return {
    character: {
      name: typeof raw.name === 'string' ? raw.name.slice(0, 64) : undefined,
      ...(rig ? { rig } : {}),
      palette,
      parts,
      animations,
    },
    fixes,
  };
}

export function extractCharacterJSON(text: string): unknown {
  const stripped = text.replace(/```(?:json)?/gi, '').trim();
  const start = stripped.indexOf('{');
  const end = stripped.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('Respons LLM tidak mengandung JSON object');
  let slice = stripped.slice(start, end + 1).replace(/,\s*([}\]])/g, '$1');
  try {
    return JSON.parse(slice);
  } catch {
    // Balance missing closing braces/brackets if model dropped a trailing '}'
    let braces = 0, brackets = 0, inStr = false, esc = false;
    for (const ch of slice) {
      if (esc) { esc = false; continue; }
      if (ch === '\\') { esc = true; continue; }
      if (ch === '"') { inStr = !inStr; continue; }
      if (inStr) continue;
      if (ch === '{') braces++;
      else if (ch === '}') braces--;
      else if (ch === '[') brackets++;
      else if (ch === ']') brackets--;
    }
    if (brackets > 0) slice += ']'.repeat(brackets);
    if (braces > 0) slice += '}'.repeat(braces);
    return JSON.parse(slice);
  }
}

// ---------------------------------------------------------------- sample specimen

function boxLayers(sx: number, sy: number, sz: number, fill: (x: number, y: number, z: number) => string): string[] {
  const out: string[] = [];
  for (let y = 0; y < sy; y++) {
    let s = '';
    for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) s += fill(x, y, z);
    out.push(s);
  }
  return out;
}

/** Uniform nearest-neighbour resample of a specimen (world sizes scale, voxel grid stays 10cm). */
export function scaleCharacter(char: VoxelCharacter, f: number): VoxelCharacter {
  if (Math.abs(f - 1) < 1e-6) return char;
  const parts: Record<string, VoxelPart> = {};
  for (const [name, part] of Object.entries(char.parts ?? {})) {
    const [sx, sy, sz] = part.size;
    const nsx = Math.max(1, Math.round(sx * f)), nsy = Math.max(1, Math.round(sy * f)), nsz = Math.max(1, Math.round(sz * f));
    const layers: string[] = [];
    for (let ny = 0; ny < nsy; ny++) {
      const sy0 = Math.min(sy - 1, Math.floor(ny / f));
      let row = '';
      for (let nz = 0; nz < nsz; nz++) {
        const sz0 = Math.min(sz - 1, Math.floor(nz / f));
        const srcLayer = part.layers?.[sy0] ?? '';
        for (let nx = 0; nx < nsx; nx++) {
          const sx0 = Math.min(sx - 1, Math.floor(nx / f));
          row += srcLayer[sz0 * sx + sx0] ?? '0';
        }
      }
      layers.push(row);
    }
    const scaledVec = (v: VoxelVec3): VoxelVec3 => [Math.round(v[0] * f * 100) / 100, Math.round(v[1] * f * 100) / 100, Math.round(v[2] * f * 100) / 100];
    parts[name] = {
      size: [nsx, nsy, nsz],
      pivot: scaledVec(part.pivot),
      offset: scaledVec(part.offset).map(Math.round) as VoxelVec3,
      ...(part.parent !== undefined ? { parent: part.parent } : {}),
      layers,
    };
  }
  const animations: Record<string, VoxelAnimClip> = {};
  for (const [name, clip] of Object.entries(char.animations ?? {})) {
    const tracks: Record<string, VoxelKeyframe[]> = {};
    for (const [part, keys] of Object.entries(clip.tracks ?? {})) {
      tracks[part] = keys.map((k) => {
        const pos = k[2] ? ([k[2][0] * f, k[2][1] * f, k[2][2] * f] as VoxelVec3) : undefined;
        return pos ? ([k[0], k[1], pos] as VoxelKeyframe) : ([k[0], k[1]] as VoxelKeyframe);
      });
    }
    animations[name] = { ...clip, tracks };
  }
  return { ...char, parts, animations };
}

/** Merge several instances of ONE specimen (same palette) into a cluster asset (e.g. grove = 4 trees). */
export function mergeSpecimens(base: VoxelCharacter, placements: [number, number][], name: string): VoxelCharacter {
  const parts: Record<string, VoxelPart> = {};
  const animations: Record<string, VoxelAnimClip> = {};
  for (const clipName of Object.keys(base.animations ?? {})) {
    animations[clipName] = { ...base.animations[clipName], tracks: {} };
  }
  placements.forEach(([dx, dz], i) => {
    const suf = `_${i}`;
    for (const [partName, part] of Object.entries(base.parts ?? {})) {
      const parent = part.parent !== undefined
        ? (part.parent.trim() && part.parent !== 'none' && part.parent !== 'root' ? part.parent + suf : part.parent)
        : undefined;
      parts[partName + suf] = {
        size: [...part.size] as VoxelVec3,
        pivot: [part.pivot[0] + dx, part.pivot[1], part.pivot[2] + dz],
        offset: [part.offset[0] + dx, part.offset[1], part.offset[2] + dz],
        ...(parent !== undefined ? { parent } : {}),
        layers: part.layers,
      };
    }
    for (const [clipName, clip] of Object.entries(base.animations ?? {})) {
      for (const [trackPart, keys] of Object.entries(clip.tracks ?? {})) {
        animations[clipName].tracks[trackPart + suf] = keys;
      }
    }
  });
  return { name, palette: base.palette, parts, animations };
}

export type CavalryVariant = 'heavy_cavalry' | 'horse_archer';

/** Mounted rig: horse (body/neck/head/4 legs/tail) + rider (humanoid required parts). Total height 20. */
export function buildCavalrySample(variant: CavalryVariant): VoxelCharacter {
  const heavy = variant === 'heavy_cavalry';
  const palette: Record<string, string> = heavy
    ? { '1': '#704224', '2': '#4E382A', '3': '#A62C22', '4': '#A8B0BA', '5': '#E6BA64', '6': '#E2BC96', '7': '#241C15', '8': '#744D29', '9': '#5C1712' }
    : { '1': '#3B2A20', '2': '#241A14', '3': '#516B37', '4': '#A8B0BA', '5': '#E6BA64', '6': '#E2BC96', '7': '#9A6C45', '8': '#744D29', '9': '#314220' };
  const horseLeg = (name: string, ox: number, oz: number): [string, VoxelPart] => [
    name,
    {
      size: [1, 5, 1], pivot: [ox, 5, oz], offset: [ox, 0, oz],
      layers: boxLayers(1, 5, 1, (_x, y) => (y === 0 ? '7' : y === 4 ? '2' : '1')),
    },
  ];
  const parts: Record<string, VoxelPart> = {
    horseBody: {
      size: [4, 4, 9], pivot: [0, 5, 0], offset: [-2, 5, -4],
      layers: boxLayers(4, 4, 9, (x, y, z) => {
        const blanket = z >= 3 && z <= 5;
        if (blanket && y >= 2 && (x === 0 || x === 3)) return '3';
        if (y === 3) return blanket ? '3' : '1';
        if (y === 0) return '2';
        return '1';
      }),
    },
    horseNeck: {
      size: [3, 4, 3], pivot: [0, 8, 3], offset: [-1, 8, 3],
      layers: boxLayers(3, 4, 3, (x, _y, z) => (x === 1 && z === 0 ? '7' : '1')),
    },
    horseHead: {
      size: [3, 3, 4], pivot: [0, 10, 5], offset: [-1, 10, 5],
      layers: boxLayers(3, 3, 4, (x, y, z) => {
        if (y === 2 && z === 0 && (x === 0 || x === 2)) return '1';
        if (y === 2 && z === 0) return '2';
        if (y === 1 && z === 2 && (x === 0 || x === 2)) return '7';
        if (z === 3 && y <= 1) return '2';
        return '1';
      }),
    },
    tail: {
      size: [2, 5, 1], pivot: [0, 7, -4], offset: [-1, 4, -5],
      layers: boxLayers(2, 5, 1, (_x, y) => (y === 4 ? '2' : '7')),
    },
    legFL: horseLeg('legFL', 1, 3)[1],
    legFR: horseLeg('legFR', -2, 3)[1],
    legBL: horseLeg('legBL', 1, -3)[1],
    legBR: horseLeg('legBR', -2, -3)[1],
    pelvis: {
      size: [4, 2, 3], pivot: [0, 9, 0], offset: [-2, 9, -1],
      layers: boxLayers(4, 2, 3, (_x, y, z) => (y === 1 && z === 2 ? '5' : '9')),
    },
    torso: {
      size: [6, 6, 3], pivot: [0, 11, 0], offset: [-3, 11, -1],
      layers: boxLayers(6, 6, 3, (x, y, z) => {
        if (y === 0) return '5';
        if (y === 5) return (x === 0 || x === 5) ? '4' : '3'; // steel only on shoulder pads, robe between
        if (z === 2 && (x === 2 || x === 3)) return '4';
        if (z === 2 && y === 3) return '5';
        return '3';
      }),
    },
    head: {
      size: [5, 3, 4], pivot: [0, 17, 0], offset: [-2, 17, -2],
      layers: boxLayers(5, 3, 4, (x, y, z) => {
        if (y === 2) return z === 3 ? '5' : '4';
        if (z === 3 && y === 1 && (x === 1 || x === 3)) return '7';
        if (z === 0 && y === 1) return '7';
        return '6';
      }),
    },
    armL: {
      size: [2, 6, 2], pivot: [4, 16, 0], offset: [4, 10, -1],
      layers: boxLayers(2, 6, 2, (_x, y) => (y === 0 ? '6' : y === 5 ? '4' : '3')),
    },
    armR: {
      size: [2, 6, 2], pivot: [-4, 16, 0], offset: [-6, 10, -1],
      layers: boxLayers(2, 6, 2, (_x, y) => (y === 0 ? '6' : y === 5 ? '4' : '3')),
    },
    legL: {
      size: [2, 6, 2], pivot: [2, 10, 0], offset: [2, 4, -1],
      layers: boxLayers(2, 6, 2, (_x, y) => (y < 2 ? '7' : '9')),
    },
    legR: {
      size: [2, 6, 2], pivot: [-2, 10, 0], offset: [-4, 4, -1],
      layers: boxLayers(2, 6, 2, (_x, y) => (y < 2 ? '7' : '9')),
    },
  };
  if (heavy) {
    parts.weaponR = {
      size: [1, 2, 11], pivot: [-5, 13, 1], offset: [-5, 12, 1],
      layers: boxLayers(1, 2, 11, (_x, _y, z) => (z >= 9 ? '4' : z === 8 ? '5' : '8')),
    };
    parts.shieldL = {
      size: [1, 7, 4], pivot: [6, 13, 0], offset: [6, 10, -2],
      layers: boxLayers(1, 7, 4, (_x, y, z) => {
        if (y === 0 || y === 6 || z === 0 || z === 3) return '5';
        if (y >= 3 && y <= 4 && z >= 1 && z <= 2) return '3';
        return '4';
      }),
    };
  } else {
    parts.weaponR = {
      size: [1, 7, 3], pivot: [-6, 14, 1], offset: [-6, 11, 0],
      layers: boxLayers(1, 7, 3, (_x, y, z) => {
        const arc = y === 0 || y === 6 ? 0 : y === 1 || y === 5 ? 1 : 2;
        if (z === arc) return '7';
        if (y === 3 && z === 2) return '5';
        return '0';
      }),
    };
  }

  const kf = (rows: [number, VoxelVec3, VoxelVec3?][]): VoxelKeyframe[] => rows as VoxelKeyframe[];
  const trot = (phased: boolean): VoxelKeyframe[] => (phased
    ? kf([[0, [-30, 0, 0]], [0.5, [30, 0, 0]], [1, [-30, 0, 0]]])
    : kf([[0, [30, 0, 0]], [0.5, [-30, 0, 0]], [1, [30, 0, 0]]]));
  const bob = (amp: number): VoxelKeyframe[] =>
    kf([[0, [0, 0, 0], [0, 0, 0]], [0.25, [0, 0, 0], [0, amp, 0]], [0.5, [0, 0, 0], [0, 0, 0]], [0.75, [0, 0, 0], [0, amp, 0]], [1, [0, 0, 0], [0, 0, 0]]]);

  const animations: Record<string, VoxelAnimClip> = {
    rest: {
      duration: 1.8, loop: true,
      tracks: {
        horseBody: kf([[0, [0, 0, 0], [0, 0, 0]], [0.5, [0, 0, 0], [0, 0.18, 0]], [1, [0, 0, 0], [0, 0, 0]]]),
        horseNeck: kf([[0, [0, 0, 0]], [0.5, [5, 0, 0]], [1, [0, 0, 0]]]),
        horseHead: kf([[0, [0, 0, 0]], [0.5, [4, 0, 0]], [1, [0, 0, 0]]]),
        tail: kf([[0, [0, 0, -8]], [0.5, [-6, 0, 8]], [1, [0, 0, -8]]]),
        torso: kf([[0, [0, 0, 0]], [0.5, [3, 0, 0], [0, 0.15, 0]], [1, [0, 0, 0]]]),
        head: kf([[0, [0, -3, 0]], [0.5, [-3, 5, 0]], [1, [0, -3, 0]]]),
        armL: kf([[0, [2, 0, 4]], [0.5, [12, 0, 4]], [1, [2, 0, 4]]]),
        armR: kf([[0, [-8, 0, -4]], [0.5, [-22, 0, -4]], [1, [-8, 0, -4]]]),
        weaponR: kf([[0, [0, 0, 0]], [0.5, [-8, 0, 0]], [1, [0, 0, 0]]]),
      },
    },
    move: {
      duration: 0.7, loop: true,
      tracks: {
        legFL: trot(false), legBR: trot(false), legFR: trot(true), legBL: trot(true),
        horseBody: bob(0.35),
        horseNeck: kf([[0, [5, 0, 0]], [0.5, [-4, 0, 0]], [1, [5, 0, 0]]]),
        horseHead: kf([[0, [4, 0, 0]], [0.5, [-3, 0, 0]], [1, [4, 0, 0]]]),
        tail: kf([[0, [-20, 0, 0]], [0.5, [-12, 0, 5]], [1, [-20, 0, 0]]]),
        torso: kf([[0, [4, -4, 0]], [0.5, [4, 4, 0]], [1, [4, -4, 0]]]),
        armL: kf([[0, [-14, 0, 4]], [0.5, [14, 0, 4]], [1, [-14, 0, 4]]]),
        armR: kf([[0, [14, 0, -4]], [0.5, [-14, 0, -4]], [1, [14, 0, -4]]]),
      },
    },
    attack: {
      duration: 0.8, loop: false,
      tracks: heavy
        ? {
            torso: kf([[0, [0, -12, 0]], [0.55, [10, 14, 0]], [1, [0, 0, 0]]]),
            armR: kf([[0, [0, 0, -4]], [0.35, [-38, 0, -8]], [0.55, [42, 0, -4]], [1, [0, 0, -4]]]),
            weaponR: kf([[0, [0, 0, 0]], [0.35, [-12, 0, 0]], [0.55, [14, 0, 0]], [1, [0, 0, 0]]]),
            horseNeck: kf([[0, [0, 0, 0]], [0.55, [10, 0, 0]], [1, [0, 0, 0]]]),
            horseHead: kf([[0, [0, 0, 0]], [0.55, [6, 0, 0]], [1, [0, 0, 0]]]),
          }
        : {
            torso: kf([[0, [0, -14, 0]], [0.6, [6, 16, 0]], [1, [0, 0, 0]]]),
            armR: kf([[0, [0, 0, -4]], [0.4, [-55, 0, -10]], [0.6, [-55, 0, -10]], [1, [0, 0, -4]]]),
            weaponR: kf([[0, [0, 0, 0]], [0.4, [-12, 0, 6]], [0.6, [-12, 0, 6]], [1, [0, 0, 0]]]),
            armL: kf([[0, [0, 0, 4]], [0.6, [-25, 0, 12]], [1, [0, 0, 4]]]),
            horseNeck: kf([[0, [0, 0, 0]], [0.6, [-6, 0, 0]], [1, [0, 0, 0]]]),
          },
    },
    death: {
      duration: 1.4, loop: false,
      tracks: {
        horseBody: kf([[0, [0, 0, 0], [0, 0, 0]], [0.5, [-35, 0, 0], [0, -1, -1]], [1, [-78, 0, 0], [0, -4, -2]]]),
        horseNeck: kf([[0, [0, 0, 0]], [1, [0, 0, -10]]]),
        horseHead: kf([[0, [0, 0, 0]], [1, [14, 0, -8]]]),
        legFL: kf([[0, [0, 0, 0]], [1, [10, 0, 0]]]),
        legFR: kf([[0, [0, 0, 0]], [1, [-8, 0, 0]]]),
        legBL: kf([[0, [0, 0, 0]], [1, [14, 0, 0]]]),
        legBR: kf([[0, [0, 0, 0]], [1, [-6, 0, 0]]]),
        tail: kf([[0, [0, 0, 0]], [1, [0, 0, -24]]]),
        pelvis: kf([[0, [0, 0, 0]], [1, [-8, 0, 0]]]),
        torso: kf([[0, [0, 0, 0]], [1, [-12, 0, 0]]]),
        head: kf([[0, [0, 0, 0]], [1, [10, 0, 0]]]),
        armL: kf([[0, [0, 0, 4]], [1, [-18, 0, 22]]]),
        armR: kf([[0, [0, 0, -4]], [1, [-20, 0, -36]]]),
      },
    },
  };

  return scaleCharacter({
    name: heavy ? 'Heavy Cavalry (Sample)' : 'Horse Archer (Sample)',
    rig: 'fk',
    palette,
    parts,
    animations,
  }, 1.2); // 20 vox rider rig → 24 vox mounted height (2.4m)
}

export type SampleVariant = 'spearman' | 'archer' | 'shieldman' | 'halberdier' | 'crossbowman' | 'fire_archer' | 'special_unit' | CavalryVariant;

export function buildSampleCharacter(variant: SampleVariant = 'spearman'): VoxelCharacter {
  if (variant === 'heavy_cavalry' || variant === 'horse_archer') return buildCavalrySample(variant);
  const palettes: Record<Exclude<SampleVariant, CavalryVariant>, Record<string, string>> = {
    spearman: { '1': '#A62C22', '2': '#5C1712', '3': '#E2BC96', '4': '#241C15', '5': '#A8B0BA', '6': '#E6BA64', '7': '#744D29', '8': '#3A3F46' },
    archer: { '1': '#516B37', '2': '#314220', '3': '#E2BC96', '4': '#241C15', '5': '#A8B0BA', '6': '#E6BA64', '7': '#9A6C45', '8': '#3A3F46' },
    shieldman: { '1': '#9A783C', '2': '#5E4721', '3': '#E2BC96', '4': '#241C15', '5': '#A8B0BA', '6': '#E6BA64', '7': '#744D29', '8': '#8F969E' },
    halberdier: { '1': '#3E5875', '2': '#22344A', '3': '#E2BC96', '4': '#241C15', '5': '#A8B0BA', '6': '#E6BA64', '7': '#744D29', '8': '#3A3F46' },
    crossbowman: { '1': '#6B5A34', '2': '#42371F', '3': '#E2BC96', '4': '#241C15', '5': '#A8B0BA', '6': '#E6BA64', '7': '#744D29', '8': '#8F969E' },
    fire_archer: { '1': '#C2541E', '2': '#7A2E12', '3': '#E2BC96', '4': '#241C15', '5': '#A8B0BA', '6': '#FFB547', '7': '#8A4A22', '8': '#3A3F46', '9': '#FF7A29' },
    special_unit: { '1': '#8F3D38', '2': '#4E2421', '3': '#6997AD', '4': '#262C36', '5': '#B8B5AD', '6': '#B88642', '7': '#3B424D', '8': '#666E7A', '9': '#7FAEC2' },
  };
  const limbFill = (x: number, y: number, z: number) => (y < 2 ? '4' : y < 5 ? '8' : '2');
  void limbFill;
  const parts: Record<string, VoxelPart> = {
    legL: { size: [2, 8, 2], pivot: [1, 8, 0], offset: [0, 0, -1], layers: boxLayers(2, 8, 2, (_x, y) => (y < 2 ? '4' : y < 5 ? '8' : '2')) },
    legR: { size: [2, 8, 2], pivot: [-2, 8, 0], offset: [-3, 0, -1], layers: boxLayers(2, 8, 2, (_x, y) => (y < 2 ? '4' : y < 5 ? '8' : '2')) },
    pelvis: {
      size: [6, 2, 2], pivot: [0, 9, 0], offset: [-3, 8, -1],
      layers: boxLayers(6, 2, 2, (_x, y, z) => (y === 1 && z === 1 ? '6' : '2')),
    },
    torso: {
      size: [6, 6, 3], pivot: [0, 10, 0], offset: [-3, 10, -1],
      layers: boxLayers(6, 6, 3, (x, y, z) => {
        if (y === 0) return '6';
        if (y === 5) return (x === 0 || x === 5) ? '5' : '1'; // steel only on shoulder pads, robe between
        if (z === 2 && (x === 2 || x === 3)) return '5';
        if (z === 2 && y === 3) return '6';
        return '1';
      }),
    },
    head: {
      size: [5, 4, 4], pivot: [0, 16, 0], offset: [-2, 16, -2],
      layers: boxLayers(5, 4, 4, (x, y, z) => {
        if (y === 3) return z === 3 ? '6' : '5';
        if (z === 3 && y === 2 && (x === 1 || x === 3)) return '4';
        if (z === 0 && y === 2) return '4';
        return '3';
      }),
    },
    armL: {
      size: [2, 7, 2], pivot: [4, 15, 0], offset: [4, 9, -1],
      layers: boxLayers(2, 7, 2, (_x, y) => (y === 0 ? '3' : y === 6 ? '5' : '1')),
    },
    armR: {
      size: [2, 7, 2], pivot: [-4, 15, 0], offset: [-6, 9, -1],
      layers: boxLayers(2, 7, 2, (_x, y) => (y === 0 ? '3' : y === 6 ? '5' : '1')),
    },
  };

  if (variant === 'spearman') {
    parts.weaponR = {
      size: [1, 13, 1], pivot: [-5, 11, 1], offset: [-5, 6, 1],
      layers: boxLayers(1, 13, 1, (_x, y) => (y >= 11 ? '5' : y === 5 ? '6' : '7')),
    };
  } else if (variant === 'halberdier') {
    parts.weaponR = {
      size: [1, 13, 3], pivot: [-5, 11, 1], offset: [-5, 6, 0],
      layers: boxLayers(1, 13, 3, (_x, y, z) => {
        if (y === 12 && z === 1) return '5'; // spike tip
        if (z === 2 && y >= 9) return '5'; // axe blade
        if (z === 0 && (y === 9 || y === 10)) return '5'; // back hook
        if (z === 1 && y === 5) return '6'; // gold band
        return z === 1 ? '7' : '0';
      }),
    };
  } else if (variant === 'archer' || variant === 'fire_archer') {
    const fire = variant === 'fire_archer';
    parts.weaponR = {
      size: [1, 7, 3], pivot: [-6, 12, 1], offset: [-6, 10, 0],
      layers: boxLayers(1, 7, 3, (_x, y, z) => {
        const arc = y === 0 || y === 6 ? 0 : y === 1 || y === 5 ? 1 : 2;
        if (z === arc) return fire && y === 6 ? '9' : '7';
        if (y === 3 && z === 2) return fire ? '9' : '6';
        return '0';
      }),
    };
  } else if (variant === 'crossbowman') {
    parts.weaponR = {
      size: [3, 3, 4], pivot: [-5, 12, 1], offset: [-6, 11, 0],
      layers: boxLayers(3, 3, 4, (x, y, z) => {
        if (z === 3 && y === 1) return '7'; // bow bar
        if (z === 3 && (y !== 1) && (x === 0 || x === 2)) return '7'; // bow arm tips
        if (x === 1 && y === 1 && z === 2) return '5'; // bolt head
        if (x === 1 && y === 1) return '8'; // stock
        return '0';
      }),
    };
  } else if (variant === 'special_unit') {
    parts.head = {
      size: [5, 4, 4], pivot: [0, 16, 0], offset: [-2, 16, -2],
      layers: boxLayers(5, 4, 4, (x, y, z) => {
        if (y === 3) return '5';
        if (z === 3 && y === 2 && x >= 1 && x <= 3) return '9'; // glowing cyan visor
        if (z === 3 && y === 1) return '4';
        return '5';
      }),
    };
    parts.weaponR = {
      size: [2, 3, 7], pivot: [-5, 12, 1], offset: [-6, 11, 0],
      layers: boxLayers(2, 3, 7, (x, y, z) => {
        if (x === 0 && y === 1 && z >= 5) return '9'; // glowing muzzle emitter
        if (x === 0 && y === 2 && z >= 2 && z <= 4) return '3'; // energy rail
        if (y === 1 && z >= 1) return '7'; // rifle barrel
        if (y === 0 && z <= 2) return '4'; // stock & grip
        return '0';
      }),
    };
  } else {
    parts.weaponR = {
      size: [1, 5, 1], pivot: [-5, 11, 1], offset: [-5, 9, 1],
      layers: boxLayers(1, 5, 1, (_x, y) => (y === 4 ? '5' : y === 0 ? '7' : '5')),
    };
    parts.shieldL = {
      size: [1, 7, 4], pivot: [6, 12, 0], offset: [6, 9, -2],
      layers: boxLayers(1, 7, 4, (_x, y, z) => {
        if (y === 0 || y === 6 || z === 0 || z === 3) return '6';
        if (y >= 3 && y <= 4 && z >= 1 && z <= 2) return '1';
        return '8';
      }),
    };
  }

  const kf = (rows: [number, VoxelVec3, VoxelVec3?][]): VoxelKeyframe[] => rows as VoxelKeyframe[];
  const animations: Record<string, VoxelAnimClip> = {
    rest: {
      duration: 1.6, loop: true,
      tracks: {
        torso: kf([[0, [1, 0, 0], [0, 0, 0]], [0.5, [5, 0, 0], [0, 0.35, 0]], [1, [1, 0, 0], [0, 0, 0]]]),
        head: kf([[0, [-1, -3, 0]], [0.5, [-5, 5, 0]], [1, [-1, -3, 0]]]),
        armL: kf([[0, [4, 0, 3]], [0.5, [15, 0, 3]], [1, [4, 0, 3]]]),
        armR: kf([[0, [-10, 0, -3]], [0.5, [-26, 0, -3]], [1, [-10, 0, -3]]]),
        weaponR: kf([[0, [0, 0, 0]], [0.5, [-8, 0, 0]], [1, [0, 0, 0]]]),
      },
    },
    move: {
      duration: 0.8, loop: true,
      tracks: {
        pelvis: kf([[0, [0, 4, 0], [0, 0, 0]], [0.25, [0, 0, 0], [0, 0.35, 0]], [0.5, [0, -4, 0], [0, 0, 0]], [0.75, [0, 0, 0], [0, 0.35, 0]], [1, [0, 4, 0], [0, 0, 0]]]),
        legL: kf([[0, [28, 0, 0]], [0.5, [-28, 0, 0]], [1, [28, 0, 0]]]),
        legR: kf([[0, [-28, 0, 0]], [0.5, [28, 0, 0]], [1, [-28, 0, 0]]]),
        torso: kf([[0, [4, -6, 0]], [0.5, [4, 6, 0]], [1, [4, -6, 0]]]),
        armL: kf([[0, [-20, 0, 3]], [0.5, [20, 0, 3]], [1, [-20, 0, 3]]]),
        armR: kf([[0, [20, 0, -3]], [0.5, [-20, 0, -3]], [1, [20, 0, -3]]]),
        weaponR: kf([[0, [6, 0, 0]], [0.5, [-6, 0, 0]], [1, [6, 0, 0]]]),
      },
    },
    attack: {
      duration: 0.7, loop: false,
      tracks: {
        torso: kf([[0, [0, -14, 0]], [0.35, [-6, -18, 0]], [0.6, [8, 12, 0]], [1, [0, 0, 0]]]),
        armR: kf([[0, [0, 0, -3]], [0.35, [-55, 0, -8]], [0.6, [65, 0, -3]], [1, [0, 0, -3]]]),
        weaponR: kf([[0, [0, 0, 0]], [0.35, [-15, 0, 0]], [0.6, [18, 0, 0]], [1, [0, 0, 0]]]),
        armL: kf([[0, [0, 0, 3]], [0.6, [-20, 0, 10]], [1, [0, 0, 3]]]),
        head: kf([[0, [0, 0, 0]], [0.6, [4, 8, 0]], [1, [0, 0, 0]]]),
      },
    },
    death: {
      duration: 1.2, loop: false,
      tracks: {
        pelvis: kf([[0, [0, 0, 0]], [1, [72, 0, 6], [0, -6, 2]]]),
        torso: kf([[0, [0, 0, 0]], [1, [8, 0, -2]]]),
        head: kf([[0, [0, 0, 0]], [1, [-18, 0, 6]]]),
        armL: kf([[0, [0, 0, 3]], [1, [-30, 0, 30]]]),
        armR: kf([[0, [0, 0, -3]], [1, [-35, 0, -30]]]),
        legL: kf([[0, [0, 0, 0]], [1, [-54, 0, -2]]]),
        legR: kf([[0, [0, 0, 0]], [1, [-80, 0, -6]]]),
      },
    },
  };

  return {
    name: ({ spearman: 'Shu Spearman (Sample)', archer: 'Wei Archer (Sample)', shieldman: 'Wu Shieldman (Sample)', halberdier: 'Wei Halberdier (Sample)', crossbowman: 'Shu Crossbowman (Sample)', fire_archer: 'Wu Fire Archer (Sample)', special_unit: 'Mars Laser Trooper (Sample)' } as Record<string, string>)[variant] ?? 'Infantry (Sample)',
    rig: 'fk',
    palette: palettes[variant],
    ...(variant === 'special_unit' ? { lights: { '9': { glow: 1.45 } } } : {}),
    parts,
    animations,
  };
}

// ---- Native 1:1 10cm Voxel Architectural Grid Builder (1 voxel = 10cm everywhere) ----

interface VoxelGridBuilder {
  sx: number;
  sy: number;
  sz: number;
  ox: number;
  oy: number;
  oz: number;
  set: (x: number, y: number, z: number, k: string) => void;
  get: (x: number, y: number, z: number) => string;
  box: (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, k: string) => void;
  boxFn: (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, fn: (x: number, y: number, z: number) => string) => void;
  toPart: (pivot: VoxelVec3) => VoxelPart;
}

function createVoxelGrid(sx: number, sy: number, sz: number, ox: number, oy: number, oz: number): VoxelGridBuilder {
  const buf = new Array<string>(sx * sy * sz).fill('0');
  const set = (x: number, y: number, z: number, k: string) => {
    const ix = Math.round(x), iy = Math.round(y), iz = Math.round(z);
    if (ix < 0 || iy < 0 || iz < 0 || ix >= sx || iy >= sy || iz >= sz) return;
    buf[(iy * sz + iz) * sx + ix] = k;
  };
  const get = (x: number, y: number, z: number): string => {
    const ix = Math.round(x), iy = Math.round(y), iz = Math.round(z);
    if (ix < 0 || iy < 0 || iz < 0 || ix >= sx || iy >= sy || iz >= sz) return '0';
    return buf[(iy * sz + iz) * sx + ix];
  };
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, k: string) => {
    const xa = Math.max(0, Math.round(x0)), xb = Math.min(sx - 1, Math.round(x1));
    const ya = Math.max(0, Math.round(y0)), yb = Math.min(sy - 1, Math.round(y1));
    const za = Math.max(0, Math.round(z0)), zb = Math.min(sz - 1, Math.round(z1));
    for (let y = ya; y <= yb; y++) {
      for (let z = za; z <= zb; z++) {
        const row = (y * sz + z) * sx;
        for (let x = xa; x <= xb; x++) buf[row + x] = k;
      }
    }
  };
  const boxFn = (
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    fn: (x: number, y: number, z: number) => string,
  ) => {
    const xa = Math.max(0, Math.round(x0)), xb = Math.min(sx - 1, Math.round(x1));
    const ya = Math.max(0, Math.round(y0)), yb = Math.min(sy - 1, Math.round(y1));
    const za = Math.max(0, Math.round(z0)), zb = Math.min(sz - 1, Math.round(z1));
    for (let y = ya; y <= yb; y++) {
      for (let z = za; z <= zb; z++) {
        const row = (y * sz + z) * sx;
        for (let x = xa; x <= xb; x++) {
          const ch = fn(x, y, z);
          if (ch !== '') buf[row + x] = ch;
        }
      }
    }
  };
  const toPart = (pivot: VoxelVec3): VoxelPart => {
    const layers: string[] = [];
    const stride = sx * sz;
    for (let y = 0; y < sy; y++) {
      layers.push(buf.slice(y * stride, (y + 1) * stride).join(''));
    }
    return { size: [sx, sy, sz], pivot, offset: [ox, oy, oz], layers };
  };
  return { sx, sy, sz, ox, oy, oz, set, get, box, boxFn, toPart };
}

/** Staggered ashlar masonry at true 10cm voxel resolution (30cm x 60cm stone courses). */
function ashlarStone(x: number, y: number, z: number, light: string, mid: string, mortar: string): string {
  if (y === 0 || y % 4 === 0) return mortar;
  const course = Math.floor(y / 4);
  if ((x + z + course * 3) % 7 === 0) return mortar;
  const blockHash = ((x * 7 + course * 13 + z * 5) & 7);
  return blockHash < 3 ? light : mid;
}

/**
 * Curved Chinese Feiyan (upturned eave) roof generator inside a grid.
 * Draws concave tile slopes, corrugated tile ribs along X, contrasting eave trim, and ridge Chiwen horns.
 */
function paintChineseRoof(
  g: VoxelGridBuilder,
  x0: number,
  x1: number,
  y0: number,
  z0: number,
  z1: number,
  roofH: number,
  tileA: string,
  tileB: string,
  trim: string,
  ridge: string,
  opts?: { hipRatio?: number; feiyan?: number; hollow?: boolean },
) {
  const hipRatio = opts?.hipRatio ?? 0.35;
  const feiyan = opts?.feiyan ?? 3;
  const w = Math.max(2, x1 - x0);
  const d = Math.max(2, z1 - z0);
  const cx = (x0 + x1) * 0.5;
  const cz = (z0 + z1) * 0.5;
  const halfW = w * 0.5;
  const halfD = d * 0.5;
  const ridgeHalfLen = Math.max(0, halfW - halfD * (1 - hipRatio));

  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      const dx = Math.max(0, Math.abs(x - cx) - ridgeHalfLen);
      const dz = Math.abs(z - cz);
      const distNorm = Math.max(
        halfD > 0 ? dz / halfD : 0,
        halfW > ridgeHalfLen ? dx / Math.max(1, halfW - ridgeHalfLen) : 0,
      );
      if (distNorm > 1.001) continue;

      // Concave Chinese sag slope + dramatic corner Feiyan flare
      const u = 1 - distNorm;
      const slopeY = Math.pow(u, 1.32) * roofH;
      const edgeX = Math.max(0, (Math.abs(x - cx) - (halfW - 5)) / 5);
      const edgeZ = Math.max(0, (dz - (halfD - 5)) / 5);
      const cornerFlare = Math.pow(Math.min(1, edgeX) * Math.min(1, edgeZ), 1.15) * feiyan;
      const rimLift = distNorm > 0.88 ? (distNorm - 0.88) * 6 : 0;
      const topY = Math.round(y0 + slopeY + cornerFlare + rimLift);
      const botY = opts?.hollow ? Math.max(y0, topY - 2) : Math.max(y0, Math.round(y0 + slopeY - 1.5));

      const isRim = x === x0 || x === x1 || z === z0 || z === z1 || distNorm > 0.93;
      const isRib = ((x - x0) % 3 === 0) || ((z - z0) % 4 === 0 && dx > dz);

      for (let yy = botY; yy <= topY; yy++) {
        g.set(x, yy, z, isRim ? trim : isRib ? tileB : tileA);
      }
    }
  }

  // Main horizontal ridge beam + upturned Chiwen horns at ridge ends
  const ridgeY = y0 + roofH;
  const rx0 = Math.round(cx - ridgeHalfLen);
  const rx1 = Math.round(cx + ridgeHalfLen);
  const rz = Math.round(cz);
  g.box(rx0, ridgeY, rz - 1, rx1, ridgeY + 2, rz + 1, ridge);
  g.box(rx0 - 1, ridgeY + 2, rz, rx0 + 1, ridgeY + 4, rz, trim);
  g.box(rx1 - 1, ridgeY + 2, rz, rx1 + 1, ridgeY + 4, rz, trim);
}

/** Paint hollow timber/plaster wall enclosure with stone plinth, corner posts, doorway & lattice windows. */
function paintTimberBuildingShell(
  g: VoxelGridBuilder,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
  colors: { wall: string; wallShade: string; timber: string; stone: string; door: string; window: string },
  opts?: { doorWidth?: number; doorH?: number; frontSide?: boolean; windowSpacing?: number },
) {
  const doorW = opts?.doorWidth ?? 8;
  const doorH = opts?.doorH ?? 14;
  const cx = Math.round((x0 + x1) * 0.5);
  const halfDoor = Math.floor(doorW / 2);

  for (let y = y0; y <= y1; y++) {
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const onX = x === x0 || x === x1;
        const onZ = z === z0 || z === z1;
        if (!onX && !onZ) continue;
        // Bottom stone sill & top lintel timber
        if (y <= y0 + 2) {
          g.set(x, y, z, colors.stone);
          continue;
        }
        const isCorner = (x <= x0 + 1 || x >= x1 - 1) && (z <= z0 + 1 || z >= z1 - 1);
        const isTopBeam = y >= y1 - 1;
        const isMidBeam = y === y0 + Math.floor((y1 - y0) * 0.55);
        if (isCorner || isTopBeam) {
          g.set(x, y, z, colors.timber);
          continue;
        }
        // Front (+Z) doorway & flanking windows
        if (z === z1 && opts?.frontSide !== false) {
          if (Math.abs(x - cx) <= halfDoor && y <= y0 + 2 + doorH) {
            if (Math.abs(x - cx) === halfDoor || y === y0 + 2 + doorH) {
              g.set(x, y, z, colors.timber);
            } else {
              g.set(x, y, z, colors.door);
            }
            continue;
          }
          const winY0 = y0 + 6;
          const winY1 = Math.min(y1 - 3, y0 + 13);
          const distFromCenter = Math.abs(x - cx);
          const winSpacing = opts?.windowSpacing ?? 11;
          if (
            y >= winY0 &&
            y <= winY1 &&
            distFromCenter > halfDoor + 3 &&
            x > x0 + 3 &&
            x < x1 - 3 &&
            (distFromCenter - halfDoor - 4) % winSpacing < 5
          ) {
            const isFrame = y === winY0 || y === winY1 || (x + y) % 2 === 0;
            g.set(x, y, z, isFrame ? colors.timber : colors.window);
            continue;
          }
        }
        // Side windows on +/-X walls
        if (onX && Math.abs(z - Math.round((z0 + z1) * 0.5)) <= 3 && y >= y0 + 7 && y <= Math.min(y1 - 3, y0 + 12)) {
          g.set(x, y, z, (y === y0 + 7 || y === y0 + 12 || z % 2 === 0) ? colors.timber : colors.window);
          continue;
        }
        const isBayPost = (onZ && (x - x0) % 22 <= 1) || (onX && (z - z0) % 22 <= 1);
        if (isMidBeam || isBayPost) {
          g.set(x, y, z, colors.timber);
        } else {
          const plasterGrain = (x * 13 + y * 7 + z * 11) & 15;
          g.set(x, y, z, plasterGrain === 0 ? colors.wallShade : colors.wall);
        }
      }
    }
  }
}

export type PropSampleVariant = 'pine' | 'sakura' | 'house' | 'tower' | 'grass' | 'rock' | 'rockCluster' | 'wall' | 'wallCorner' | 'broadleaf' | 'dead' | 'grassTall' | 'boulder' | 'wallV' | 'palisade';

/** Built-in prop & fortification specimens — strictly 1:1 10cm voxel scale everywhere! */
export function buildPropSample(variant: PropSampleVariant): VoxelCharacter {
  const kf = (rows: [number, VoxelVec3, VoxelVec3?][]): VoxelKeyframe[] => rows as VoxelKeyframe[];
  // Multi-point symmetric wind sway for 4-frame tree/foliage animation (t = 0, 0.25, 0.5, 0.75)
  const windSway = (amp: number, phaseShift = 0): VoxelKeyframe[] => {
    const rustle = Math.round(Math.min(1.4, amp * 0.16) * 10) / 10;
    const seq: [VoxelVec3, VoxelVec3][] = [
      [[0, 0, 0], [0, 0, 0]],
      [[amp * 0.55, amp * 0.28, amp], [rustle, 0, 0]],
      [[0, 0, 0], [0, 0, 0]],
      [[-amp * 0.5, -amp * 0.22, -amp * 0.85], [-rustle, 0, 0]],
    ];
    const rotAt = (idx: number) => seq[(idx + phaseShift) % 4];
    return kf([
      [0, rotAt(0)[0], rotAt(0)[1]],
      [0.25, rotAt(1)[0], rotAt(1)[1]],
      [0.5, rotAt(2)[0], rotAt(2)[1]],
      [0.75, rotAt(3)[0], rotAt(3)[1]],
      [1, rotAt(0)[0], rotAt(0)[1]],
    ]);
  };
  const staticRest = (parts: string[]): Record<string, VoxelKeyframe[]> =>
    Object.fromEntries(parts.map((p) => [p, kf([[0, [0, 0, 0]], [1, [0, 0, 0]]])]));

  // ---- Trees: Tall, lush multi-tree woodland groves at native 1:1 10cm voxel scale ----
  if (variant === 'pine') {
    // 3 towering pines (8.4m, 6.6m, 5.2m) + mossy forest ferns in one woodland cluster
    const pal = { '1': '#3E6B2F', '2': '#24421B', '3': '#4B311D', '4': '#744D29', '5': '#8E6238', '6': '#639B47', '7': '#2E5422' };
    const parts: Record<string, VoxelPart> = {};
    const tracks: Record<string, VoxelKeyframe[]> = {};

    const addPine = (tag: string, ox: number, oz: number, scale: number, phase: number) => {
      const trunkH = Math.round(52 * scale);
      const tw = Math.max(6, Math.round(10 * scale));
      const thHalf = Math.floor(tw / 2);
      const trunk = createVoxelGrid(tw, trunkH, tw, ox - thHalf, 0, oz - thHalf);
      trunk.boxFn(0, 0, 0, tw - 1, trunkH - 1, tw - 1, (x, y, z) => {
        const c = (tw - 1) * 0.5;
        const r = Math.hypot(x - c, z - c);
        const maxR = y < 5 * scale ? (3.8 - y * 0.28) * scale : Math.max(1.1, (2.6 - (y / trunkH) * 1.4) * scale);
        if (r > maxR) return '0';
        return y < 4 * scale ? '3' : (x + y * 2 + z) % 4 === 0 ? '5' : '4';
      });
      parts[`trunk_${tag}`] = trunk.toPart([ox, Math.round(10 * scale), oz]);
      tracks[`trunk_${tag}`] = kf([[0, [0, 0, 0]], [1, [0, 0, 0]]]);

      const tiers: [number, number, number, number][] = [
        [36, 15, 20, 4.0],
        [31, 14, 31, 4.8],
        [25, 13, 42, 5.5],
        [19, 12, 52, 6.2],
        [13, 11, 61, 7.0],
        [8, 10, 69, 7.8],
      ];
      tiers.forEach(([bw, bh, by, swayAmp], ti) => {
        const w = Math.max(6, Math.round(bw * scale));
        const h = Math.max(6, Math.round(bh * scale));
        const yOff = Math.round(by * scale);
        const half = Math.floor(w / 2);
        const g = createVoxelGrid(w, h, w, ox - half, yOff, oz - half);
        const c = (w - 1) * 0.5;
        g.boxFn(0, 0, 0, w - 1, h - 1, w - 1, (x, y, z) => {
          const dx = x - c, dz = z - c;
          const d = Math.hypot(dx, dz);
          const angleWave = Math.sin(Math.atan2(dz, dx) * 5 + ti * 1.3 + phase) * (1.7 * scale);
          const droop = y <= 1 ? (1 - d / Math.max(1, c)) * 0.5 : 0;
          const maxR = Math.max(0.6, (1 - y / h) * (c + 0.6) + angleWave - droop);
          if (d > maxR) return '0';
          if (y >= h - 2 || (y >= h * 0.55 && d > maxR - 1.6)) return '6';
          if (y <= 1) return '2';
          return (x + y + z) % 4 === 0 ? '7' : '1';
        });
        const pKey = `canopy_${tag}_${ti}`;
        parts[pKey] = g.toPart([ox, yOff, oz]);
        tracks[pKey] = windSway(swayAmp, (phase + ti) % 4);
      });
    };

    addPine('A', 2, 0, 1.0, 0);
    addPine('B', -21, -13, 0.78, 1);
    addPine('C', 21, 13, 0.64, 2);

    // Dense mossy woodland ferns & pine saplings between trunks
    const shrubs: [number, number, number, number, number][] = [[-13, 15, 13, 9, 1], [15, -14, 12, 8, 3], [-24, 5, 10, 7, 2]];
    shrubs.forEach(([sx, sz, sw, sh, ph], si) => {
      const half = Math.floor(sw / 2);
      const sg = createVoxelGrid(sw, sh, sw, sx - half, 0, sz - half);
      const c = (sw - 1) * 0.5;
      sg.boxFn(0, 0, 0, sw - 1, sh - 1, sw - 1, (x, y, z) => {
        const nx = (x - c) / c, ny = y / sh, nz = (z - c) / c;
        if (nx * nx + ny * ny * 1.1 + nz * nz > 1.05 + Math.sin(x + z) * 0.15) return '0';
        return y >= sh - 2 ? '6' : y <= 1 ? '2' : (x + z) % 3 === 0 ? '7' : '1';
      });
      parts[`shrub_${si}`] = sg.toPart([sx, 0, sz]);
      tracks[`shrub_${si}`] = windSway(3.2, ph);
    });

    return {
      name: 'Pine Grove (10cm)',
      palette: pal,
      parts,
      animations: { rest: { duration: 2.4, loop: true, tracks } },
    };
  }

  if (variant === 'sakura') {
    // 3 flowering sakura trees (7.6m, 5.8m, 4.6m) + petal shrubs & falling petals
    const pal = { '1': '#F2A2C4', '2': '#D46E97', '3': '#4D3022', '4': '#744D29', '5': '#FBE1EB', '6': '#9E4368', '7': '#537D36' };
    const parts: Record<string, VoxelPart> = {};
    const tracks: Record<string, VoxelKeyframe[]> = {};

    const cloud = (w: number, h: number, ox: number, oy: number, oz: number): VoxelPart => {
      const g = createVoxelGrid(w, h, w, ox, oy, oz);
      const c = (w - 1) * 0.5;
      g.boxFn(0, 0, 0, w - 1, h - 1, w - 1, (x, y, z) => {
        const nx = (x - c) / c, ny = (y - (h - 1) * 0.45) / (h * 0.55), nz = (z - c) / c;
        const bump = Math.sin(x * 0.75 + z * 0.65) * 0.16;
        if (nx * nx + ny * ny + nz * nz > 1.0 + bump) return '0';
        if (y >= h - 3) return (x + z) % 3 === 0 ? '5' : '1';
        if (y <= 1) return '6';
        return (x + y + z) % 4 === 0 ? '2' : '1';
      });
      return g.toPart([ox + Math.floor(w / 2), oy, oz + Math.floor(w / 2)]);
    };

    const addSakura = (tag: string, tx: number, tz: number, scale: number, phase: number) => {
      const tW = Math.max(12, Math.round(18 * scale));
      const tH = Math.round(42 * scale);
      const tHalf = Math.floor(tW / 2);
      const trunk = createVoxelGrid(tW, tH, tW, tx - tHalf, 0, tz - tHalf);
      trunk.boxFn(0, 0, 0, tW - 1, tH - 1, tW - 1, (x, y, z) => {
        const cx = (tW - 1) * 0.5, cz = (tW - 1) * 0.5;
        const swayX = Math.sin(y * 0.14) * (1.8 * scale);
        const r = Math.hypot(x - cx - swayX, z - cz);
        if (y < 5 * scale && r <= 4.4 * scale) return '4';
        if (y < 24 * scale && r <= 2.6 * scale) return (x + y) % 3 === 0 ? '4' : '3';
        if (y >= 22 * scale) {
          const dy = y - 22 * scale;
          const b1 = Math.hypot(x - (cx - dy * 0.45), z - cz) <= 1.8 * scale;
          const b2 = Math.hypot(x - (cx + dy * 0.42), z - (cz + dy * 0.25)) <= 1.6 * scale;
          const b3 = Math.hypot(x - cx, z - (cz - dy * 0.4)) <= 1.5 * scale;
          if (b1 || b2 || b3) return '3';
        }
        return '0';
      });
      parts[`trunk_${tag}`] = trunk.toPart([tx, Math.round(14 * scale), tz]);
      tracks[`trunk_${tag}`] = kf([[0, [0, 0, 0]], [1, [0, 0, 0]]]);

      const lobes: [number, number, number, number, number, number][] = [
        [28, 17, -14, 46, -14, 4.8],
        [22, 14, -22, 38, -8, 5.8],
        [22, 14, 2, 37, -10, 5.8],
        [20, 13, -10, 40, -21, 5.4],
        [18, 12, -9, 55, -9, 6.8],
      ];
      lobes.forEach(([lw, lh, lx, ly, lz, amp], li) => {
        const w = Math.max(8, Math.round(lw * scale));
        const h = Math.max(6, Math.round(lh * scale));
        const ox = tx + Math.round(lx * scale);
        const oy = Math.round(ly * scale);
        const oz = tz + Math.round(lz * scale);
        const key = `blossom_${tag}_${li}`;
        parts[key] = cloud(w, h, ox, oy, oz);
        tracks[key] = windSway(amp, (phase + li) % 4);
      });
    };

    addSakura('A', 0, 0, 1.0, 0);
    addSakura('B', -23, -12, 0.78, 1);
    addSakura('C', 22, 12, 0.64, 2);

    // Flowering bush & fallen sakura petals at base
    const bush = createVoxelGrid(14, 9, 14, -18, 0, -18);
    bush.boxFn(0, 0, 0, 13, 8, 13, (x, y, z) => {
      const nx = (x - 6.5) / 6.5, ny = y / 8.5, nz = (z - 6.5) / 6.5;
      if (nx * nx + ny * ny + nz * nz > 1.05) return '0';
      return y >= 6 && (x + z) % 2 === 0 ? '1' : y >= 7 ? '5' : '7';
    });
    parts.bush_0 = bush.toPart([-11, 0, -11]);
    tracks.bush_0 = windSway(3.5, 3);

    const petals = createVoxelGrid(24, 16, 24, -12, 22, -12);
    for (let i = 0; i < 16; i++) {
      const px = (i * 7 + 3) % 22;
      const py = (i * 5 + 1) % 15;
      const pz = (i * 11 + 5) % 22;
      petals.set(px, py, pz, i % 2 === 0 ? '5' : '1');
    }
    parts.petals = petals.toPart([0, 28, 0]);
    tracks.petals = kf([[0, [0, 0, 0], [0, 0, 0]], [0.25, [0, 10, 4], [1.2, -1, 0.5]], [0.5, [0, 0, 0], [0, -2, 1]], [0.75, [0, -10, -4], [-1.2, -1, -0.5]], [1, [0, 0, 0], [0, 0, 0]]]);

    return {
      name: 'Sakura Grove (10cm)',
      palette: pal,
      parts,
      animations: { rest: { duration: 2.6, loop: true, tracks } },
    };
  }

  if (variant === 'broadleaf') {
    // 3 grand spreading oaks / banyans (8.2m, 6.4m, 5.0m) + dense woodland undergrowth
    const pal = { '1': '#4E7D32', '2': '#385C24', '3': '#543523', '4': '#7A5230', '5': '#86BD5A', '6': '#233D16', '7': '#6B9C43' };
    const parts: Record<string, VoxelPart> = {};
    const tracks: Record<string, VoxelKeyframe[]> = {};

    const lobe = (w: number, h: number, ox: number, oy: number, oz: number): VoxelPart => {
      const g = createVoxelGrid(w, h, w, ox, oy, oz);
      const c = (w - 1) * 0.5;
      g.boxFn(0, 0, 0, w - 1, h - 1, w - 1, (x, y, z) => {
        const nx = (x - c) / c, ny = (y - (h - 1) * 0.48) / (h * 0.55), nz = (z - c) / c;
        const bump = Math.cos(x * 0.72) * Math.sin(z * 0.72) * 0.18;
        if (nx * nx + ny * ny + nz * nz > 1.0 + bump) return '0';
        if (y >= h - 3) return (x + z) % 3 === 0 ? '5' : '7';
        if (y <= 1) return '6';
        return (x + y + z) % 3 === 0 ? '2' : '1';
      });
      return g.toPart([ox + Math.floor(w / 2), oy, oz + Math.floor(w / 2)]);
    };

    const addOak = (tag: string, tx: number, tz: number, scale: number, phase: number) => {
      const tW = Math.max(12, Math.round(20 * scale));
      const tH = Math.round(46 * scale);
      const tHalf = Math.floor(tW / 2);
      const trunk = createVoxelGrid(tW, tH, tW, tx - tHalf, 0, tz - tHalf);
      trunk.boxFn(0, 0, 0, tW - 1, tH - 1, tW - 1, (x, y, z) => {
        const cx = (tW - 1) * 0.5, cz = (tW - 1) * 0.5;
        const r = Math.hypot(x - cx, z - cz);
        if (y < 6 * scale && r <= 5.2 * scale) return (x + z) % 3 === 0 ? '4' : '3';
        if (y < 27 * scale && r <= 3.1 * scale) return (x + y) % 3 === 0 ? '4' : '3';
        if (y >= 25 * scale) {
          const dy = y - 25 * scale;
          const bL = Math.hypot(x - (cx - dy * 0.5), z - cz) <= 2.1 * scale;
          const bR = Math.hypot(x - (cx + dy * 0.48), z - (cz - dy * 0.25)) <= 2.0 * scale;
          const bF = Math.hypot(x - cx, z - (cz + dy * 0.45)) <= 1.8 * scale;
          if (bL || bR || bF) return '3';
        }
        return '0';
      });
      parts[`trunk_${tag}`] = trunk.toPart([tx, Math.round(16 * scale), tz]);
      tracks[`trunk_${tag}`] = kf([[0, [0, 0, 0]], [1, [0, 0, 0]]]);

      const lobes: [number, number, number, number, number, number][] = [
        [30, 19, -15, 48, -15, 4.5],
        [24, 16, -24, 41, -10, 5.6],
        [24, 16, 2, 42, -12, 5.6],
        [22, 14, -11, 42, -23, 5.2],
        [22, 14, -11, 40, 2, 5.2],
        [20, 14, -10, 61, -10, 6.5],
      ];
      lobes.forEach(([lw, lh, lx, ly, lz, amp], li) => {
        const w = Math.max(8, Math.round(lw * scale));
        const h = Math.max(6, Math.round(lh * scale));
        const ox = tx + Math.round(lx * scale);
        const oy = Math.round(ly * scale);
        const oz = tz + Math.round(lz * scale);
        const key = `canopy_${tag}_${li}`;
        parts[key] = lobe(w, h, ox, oy, oz);
        tracks[key] = windSway(amp, (phase + li) % 4);
      });
    };

    addOak('A', 0, 0, 1.0, 0);
    addOak('B', -23, -12, 0.78, 1);
    addOak('C', 22, 13, 0.62, 2);

    // Lush woodland undergrowth shrubs
    const bushes: [number, number, number, number, number][] = [[-14, 16, 15, 10, 2], [15, -15, 14, 9, 3]];
    bushes.forEach(([bx, bz, bw, bh, ph], bi) => {
      parts[`bush_${bi}`] = lobe(bw, bh, bx - Math.floor(bw / 2), 0, bz - Math.floor(bw / 2));
      tracks[`bush_${bi}`] = windSway(3.4, ph);
    });

    return {
      name: 'Broadleaf Forest (10cm)',
      palette: pal,
      parts,
      animations: { rest: { duration: 2.5, loop: true, tracks } },
    };
  }

  if (variant === 'dead') {
    // 3 weathered twisted deadwood snags + fallen mossy log & hanging dry moss
    const pal = { '1': '#8C7B65', '2': '#6B5A48', '3': '#4B3B2C', '4': '#68743E', '5': '#A69882' };
    const parts: Record<string, VoxelPart> = {};
    const tracks: Record<string, VoxelKeyframe[]> = {};

    const addSnag = (tag: string, sx: number, sz: number, scale: number, phase: number) => {
      const w = Math.max(20, Math.round(36 * scale));
      const h = Math.round(66 * scale);
      const half = Math.floor(w / 2);
      const g = createVoxelGrid(w, h, w, sx - half, 0, sz - half);
      const c = (w - 1) * 0.5;
      g.boxFn(0, 0, 0, w - 1, h - 1, w - 1, (x, y, z) => {
        const rMain = Math.hypot(x - c - Math.sin(y * 0.11) * (2.2 * scale), z - c);
        const maxR = y < 6 * scale ? (4.8 - y * 0.35) * scale : Math.max(0.9, (3.1 - (y / h) * 2.1) * scale);
        if (rMain <= maxR) return y < 5 * scale ? '3' : (x + y) % 4 === 0 ? '5' : (x + y) % 2 === 0 ? '2' : '1';
        if (y >= 26 * scale && y <= 54 * scale) {
          const dy = y - 26 * scale;
          if (Math.hypot(x - (c - dy * 0.58), z - (c + dy * 0.22)) <= 1.5 * scale) return '2';
        }
        if (y >= 34 * scale && y <= 60 * scale) {
          const dy = y - 34 * scale;
          if (Math.hypot(x - (c + dy * 0.54), z - (c - dy * 0.25)) <= 1.4 * scale) return '3';
        }
        return '0';
      });
      parts[`snag_${tag}`] = g.toPart([sx, Math.round(12 * scale), sz]);
      tracks[`snag_${tag}`] = windSway(1.6, phase);

      // Hanging swaying moss strands on branches
      const mw = Math.max(12, Math.round(24 * scale));
      const mh = Math.max(8, Math.round(16 * scale));
      const mHalf = Math.floor(mw / 2);
      const moss = createVoxelGrid(mw, mh, mw, sx - mHalf, Math.round(32 * scale), sz - mHalf);
      for (let i = 0; i < 6; i++) {
        const mx = Math.round(3 + (i * 3.2)) % (mw - 1);
        const mz = Math.round(4 + (i * 5.1)) % (mw - 1);
        moss.box(mx, 2 + (i % 3), mz, mx + 1, mh - 1 - (i % 2), mz + 1, '4');
      }
      parts[`moss_${tag}`] = moss.toPart([sx, Math.round(44 * scale), sz]);
      tracks[`moss_${tag}`] = windSway(5.5, (phase + 1) % 4);
    };

    addSnag('A', 0, 0, 1.0, 0);
    addSnag('B', -19, -10, 0.74, 1);
    addSnag('C', 19, 10, 0.60, 2);

    // Fallen mossy hollow log at base
    const log = createVoxelGrid(22, 6, 7, -14, 0, -16);
    log.boxFn(0, 0, 0, 21, 5, 6, (x, y, z) => {
      if (Math.hypot(y - 2.5, z - 3) > 2.6) return '0';
      return y >= 4 && (x + z) % 3 === 0 ? '4' : (x + y) % 3 === 0 ? '2' : '3';
    });
    parts.log = log.toPart([-3, 0, -13]);
    tracks.log = kf([[0, [0, 0, 0]], [1, [0, 0, 0]]]);

    return {
      name: 'Deadwood Grove (10cm)',
      palette: pal,
      parts,
      animations: { rest: { duration: 2.8, loop: true, tracks } },
    };
  }

  // ---- Grass & Rock Scatters (native 10cm scale) ----
  const blob = (sx: number, sy: number, sz: number, fill: (x: number, y: number, z: number) => string): string[] =>
    boxLayers(sx, sy, sz, (x, y, z) => {
      const corner = (x === 0 || x === sx - 1) && (z === 0 || z === sz - 1) && (y === 0 || y === sy - 1);
      return corner ? '0' : fill(x, y, z);
    });

  if (variant === 'grass' || variant === 'grassTall') {
    const tall = variant === 'grassTall';
    const H = tall
      ? [[3, 0, 4, 0, 2], [0, 5, 0, 6, 0], [2, 0, 7, 0, 3], [0, 6, 0, 4, 0], [3, 0, 2, 0, 3]]
      : [[2, 0, 3, 0, 1], [0, 3, 0, 4, 0], [1, 0, 5, 0, 2], [0, 4, 0, 3, 0], [2, 0, 1, 0, 2]];
    const sy = tall ? 7 : 5;
    return {
      name: tall ? 'Tall Grass (10cm)' : 'Grass Tuft (10cm)',
      palette: { '1': '#4E7A34', '2': '#6B9A45', '3': '#3A5C26', '5': '#A8C686' },
      parts: {
        blades: {
          size: [5, sy, 5], pivot: [0, 0, 0], offset: [-2, 0, -2],
          layers: boxLayers(5, sy, 5, (x, y, z) => {
            const h = H[z][x];
            if (y >= h) return '0';
            if (y === 0) return '3';
            if (y === h - 1) return '5';
            return y % 2 ? '2' : '1';
          }),
        },
      },
      animations: { rest: { duration: 1.7, loop: true, tracks: { blades: windSway(tall ? 4 : 3) } } },
    };
  }

  if (variant === 'rock' || variant === 'rockCluster' || variant === 'boulder') {
    const rockPalette = { '1': '#8F8A7C', '2': '#6E695E', '3': '#B8B2A4', '4': '#5E7A3A' };
    const rockFill = (topY: number) => (_x: number, y: number, _z: number) => (y >= topY ? '3' : y === 0 ? '2' : '1');
    if (variant === 'rock') {
      return {
        name: 'Small Rock (10cm)',
        palette: rockPalette,
        parts: { rock: { size: [5, 3, 4], pivot: [0, 0, 0], offset: [-2, 0, -2], layers: blob(5, 3, 4, rockFill(2)) } },
        animations: { rest: { duration: 1, loop: true, tracks: staticRest(['rock']) } },
      };
    }
    if (variant === 'rockCluster') {
      return {
        name: 'Rock Cluster (10cm)',
        palette: rockPalette,
        parts: {
          rockA: { size: [7, 6, 6], pivot: [-1, 0, 0], offset: [-4, 0, -3], layers: blob(7, 6, 6, (x, y, z) => (y === 5 && x === 3 && z === 2 ? '4' : rockFill(4)(x, y, z))) },
          rockB: { size: [5, 4, 4], pivot: [4, 0, 0], offset: [2, 0, -2], layers: blob(5, 4, 4, rockFill(3)) },
          pebble: { size: [4, 3, 4], pivot: [0, 0, 3], offset: [-2, 0, 1], layers: blob(4, 3, 4, rockFill(2)) },
        },
        animations: { rest: { duration: 1, loop: true, tracks: staticRest(['rockA', 'rockB', 'pebble']) } },
      };
    }
    return {
      name: 'Boulder (10cm)',
      palette: rockPalette,
      parts: {
        rock: {
          size: [15, 11, 12], pivot: [0, 0, 0], offset: [-7, 0, -6],
          layers: boxLayers(15, 11, 12, (x, y, z) => {
            const nx = (x - 7) / 7.2, ny = (y - 4.2) / 6.2, nz = (z - 5.5) / 5.8;
            if (nx * nx + ny * ny + nz * nz > 1.0 + Math.sin(x * 0.7 + z * 0.9) * 0.14) return '0';
            if (y >= 9) return (x + z) % 5 === 0 ? '4' : '3';
            if (y <= 1) return '2';
            return (x + y * 2 + z) % 4 === 0 ? '2' : '1';
          }),
        },
      },
      animations: { rest: { duration: 1, loop: true, tracks: staticRest(['rock']) } },
    };
  }

  // ---- House (9.2m x 7.6m x 8.4m courtyard home at true 10cm voxels — 24 vox doorways!) ----
  if (variant === 'house') {
    const pal = {
      '1': '#E5D8BC', // warm cream lime plaster
      '2': '#CBBCA0', // weathered plaster shade
      '3': '#6E4A2D', // cedar timber beam
      '4': '#9E3829', // Han terracotta roof tile
      '5': '#73251B', // dark tile rib / overhang
      '6': '#EBB95E', // warm lantern window light / gold trim
      '7': '#3B281B', // recessed door
      '8': '#8F897D', // stone plinth light
      '9': '#D8D2C6', // smoke wisp / white trim
      'a': '#706B60', // stone plinth mid
      'b': '#4E4A42', // stone mortar
    };
    const body = createVoxelGrid(92, 44, 76, -46, 0, -38);
    body.boxFn(0, 0, 0, 91, 6, 75, (x, y, z) => ashlarStone(x, y, z, '8', 'a', 'b'));
    body.box(35, 0, 72, 56, 3, 75, '8');
    paintTimberBuildingShell(
      body, 4, 87, 6, 40, 4, 71,
      { wall: '1', wallShade: '2', timber: '3', stone: '8', door: '7', window: '6' },
      { doorWidth: 14, doorH: 24, windowSpacing: 16 },
    );
    for (let x = 8; x <= 83; x += 12) {
      body.box(x, 38, 2, x + 2, 40, 73, '3');
    }

    const roof = createVoxelGrid(102, 32, 86, -51, 40, -43);
    paintChineseRoof(roof, 0, 101, 0, 0, 85, 25, '4', '5', '6', '5', { hipRatio: 0.4, feiyan: 5, hollow: true });

    const chimney = createVoxelGrid(9, 20, 9, 24, 54, -18);
    chimney.boxFn(0, 0, 0, 8, 19, 8, (x, y, z) => (y === 19 && x >= 2 && x <= 6 && z >= 2 && z <= 6 ? '7' : ashlarStone(x, y, z, '8', 'a', 'b')));

    const smoke = createVoxelGrid(8, 8, 8, 25, 76, -17);
    smoke.boxFn(0, 0, 0, 7, 7, 7, (x, y, z) => (Math.hypot(x - 3.5, y - 3.5, z - 3.5) <= 3.1 ? '9' : '0'));

    return {
      name: 'Wooden House (10cm)',
      palette: pal,
      parts: {
        base: body.toPart([0, 20, 0]),
        roof: roof.toPart([0, 42, 0]),
        chimney: chimney.toPart([28, 60, -14]),
        smoke: smoke.toPart([28, 78, -14]),
      },
      animations: {
        rest: {
          duration: 2.2, loop: true,
          tracks: {
            smoke: kf([[0, [0, 0, 0], [0, 0, 0]], [0.5, [0, 0, 6], [0.5, 4, 0]], [1, [0, 0, 0], [1, 8, 0]]]),
            ...staticRest(['base', 'roof', 'chimney']),
          },
        },
      },
    };
  }

  // ---- Stone Wall (16.4m long x 7.4m tall x 3.2m thick -> 164 x 74 x 32 at exact 10cm voxels) ----
  if (variant === 'wall' || variant === 'wallV') {
    const wallPal = { '1': '#B8AE9A', '2': '#8B8170', '3': '#5D5446', '4': '#3B3328', '5': '#D4CCB9', '6': '#725134' };
    const horiz = variant === 'wall';
    const L = 164, H = 74, T = 32;
    const sx = horiz ? L : T;
    const sz = horiz ? T : L;
    const g = createVoxelGrid(sx, H, sz, -Math.floor(sx / 2), 0, -Math.floor(sz / 2));

    for (let y = 0; y < H; y++) {
      const margin = y < 8 ? 0 : y < 56 ? 2 : 0;
      for (let z = margin; z < sz - margin; z++) {
        for (let x = margin; x < sx - margin; x++) {
          const along = horiz ? x : z;
          const across = horiz ? z : x;
          const isOuter = across <= margin + 1 || across >= T - 2 - margin;
          if (y < 56) {
            if (!isOuter && y < 54 && along > 1 && along < L - 2) continue;
            g.set(x, y, z, ashlarStone(along, y, across, '1', '2', '3'));
          } else if (y === 56) {
            g.set(x, y, z, isOuter ? '5' : '2');
          } else if (y === 57) {
            g.set(x, y, z, isOuter ? '2' : (across % 4 === 0 ? '6' : '1'));
          } else {
            const onCrestEdge = across <= 3 || across >= T - 4;
            if (!onCrestEdge) continue;
            const mod = along % 14;
            if (y <= 63) {
              g.set(x, y, z, ashlarStone(along, y, across, '1', '2', '3'));
            } else if (mod < 9) {
              if (y === 73) g.set(x, y, z, '5');
              else if (y >= 67 && y <= 70 && mod === 4) g.set(x, y, z, '4');
              else g.set(x, y, z, ashlarStone(along, y, across, '1', '2', '3'));
            }
          }
        }
      }
    }
    return {
      name: horiz ? 'Stone Wall SE-NW (10cm)' : 'Stone Wall SW-NE (10cm)',
      palette: wallPal,
      parts: { wall: g.toPart([0, 0, 0]) },
      animations: { rest: { duration: 1, loop: true, tracks: staticRest(['wall']) } },
    };
  }

  // ---- Stone Wall Corner (L-junction with corner bastion matching 7.4m walls) ----
  if (variant === 'wallCorner') {
    const wallPal = { '1': '#B8AE9A', '2': '#8B8170', '3': '#5D5446', '4': '#3B3328', '5': '#D4CCB9' };
    const g = createVoxelGrid(104, 78, 104, -24, 0, -24);
    for (let y = 0; y < 74; y++) {
      const m = y < 8 ? 0 : y < 56 ? 2 : 0;
      for (let z = m; z < 32 - m; z++) {
        for (let x = 24; x < 104; x++) {
          if (y < 56) {
            if (z > m + 1 && z < 30 - m && y < 54 && x < 102) continue;
            g.set(x, y, z + 8, ashlarStone(x, y, z, '1', '2', '3'));
          } else if (y === 56) g.set(x, y, z + 8, '5');
          else if (y === 57) g.set(x, y, z + 8, '1');
          else if ((z <= 3 || z >= 28) && (y <= 63 || x % 14 < 9)) {
            g.set(x, y, z + 8, y === 73 ? '5' : ashlarStone(x, y, z, '1', '2', '3'));
          }
        }
      }
      for (let x = m; x < 32 - m; x++) {
        for (let z = 24; z < 104; z++) {
          if (y < 56) {
            if (x > m + 1 && x < 30 - m && y < 54 && z < 102) continue;
            g.set(x + 8, y, z, ashlarStone(z, y, x, '1', '2', '3'));
          } else if (y === 56) g.set(x + 8, y, z, '5');
          else if (y === 57) g.set(x + 8, y, z, '1');
          else if ((x <= 3 || x >= 28) && (y <= 63 || z % 14 < 9)) {
            g.set(x + 8, y, z, y === 73 ? '5' : ashlarStone(z, y, x, '1', '2', '3'));
          }
        }
      }
    }
    g.boxFn(0, 0, 0, 47, 77, 47, (x, y, z) => {
      const edge = x <= 1 || x >= 46 || z <= 1 || z >= 46;
      if (y < 58 && !edge) return '';
      if (y === 58) return edge ? '5' : '1';
      if (y > 58 && !edge) return '';
      if (y === 77) return (x + z) % 8 < 5 ? '5' : '';
      return ashlarStone(x, y, z, '1', '2', '3');
    });
    return {
      name: 'Stone Wall Corner (10cm)',
      palette: wallPal,
      parts: { corner: g.toPart([0, 0, 0]) },
      animations: { rest: { duration: 1, loop: true, tracks: staticRest(['corner']) } },
    };
  }

  // ---- Timber Palisade (12.8m x 5.4m x 2.2m heavy defensive stockade at 10cm voxels) ----
  if (variant === 'palisade') {
    const pal = { '1': '#7A5230', '2': '#4B301B', '3': '#9A6C45', '4': '#2E1E12', '5': '#C9A86A', '6': '#5D564B' };
    const g = createVoxelGrid(128, 54, 22, -64, 0, -11);
    g.box(0, 0, 4, 127, 6, 17, '6');
    for (let x = 0; x < 128; x += 6) {
      const peakH = 44 + ((x * 7) % 10);
      const tone = (x / 6) % 2 === 0 ? '1' : '3';
      for (let y = 1; y <= peakH; y++) {
        for (let z = 7; z <= 14; z++) {
          for (let dx = 0; dx < 6; dx++) {
            if (y >= peakH - 6) {
              const shrink = y - (peakH - 6);
              const d = Math.hypot(dx - 2.5, z - 10.5);
              if (d > 3.5 - shrink * 0.48) continue;
              g.set(x + dx, y, z, y === peakH ? '5' : '3');
            } else {
              if ((dx === 0 || dx === 5) && (z === 7 || z === 14)) continue;
              g.set(x + dx, y, z, y < 7 ? '2' : tone);
            }
          }
        }
      }
    }
    g.boxFn(0, 16, 6, 127, 20, 15, (x, _y, z) => (z === 6 || z === 15 ? (x % 10 === 2 ? '5' : '2') : ''));
    g.boxFn(0, 32, 6, 127, 36, 15, (x, _y, z) => (z === 6 || z === 15 ? (x % 10 === 2 ? '5' : '2') : ''));
    g.boxFn(2, 0, 1, 125, 18, 6, (x, y) => (y === 18 ? '3' : x % 18 < 4 ? '2' : '0'));

    return {
      name: 'Timber Palisade (10cm)',
      palette: pal,
      parts: { logs: g.toPart([0, 0, 0]) },
      animations: { rest: { duration: 1, loop: true, tracks: staticRest(['logs']) } },
    };
  }

  // ---- Corner Watchtower / JiaoLou (10.0m x 10.0m stone bastion + double-story timber pavilion, 16.0m tall) ----
  const pal = {
    '1': '#B8AE9A',
    '2': '#8B8170',
    '3': '#5D5446',
    '4': '#7D512D',
    '5': '#A63628',
    '6': '#77241A',
    '7': '#E6BA64',
    '8': '#C83728',
    '9': '#D4CCB9',
  };
  const bastion = createVoxelGrid(100, 76, 100, -50, 0, -50);
  for (let y = 0; y < 76; y++) {
    const pad = y < 6 ? 0 : y < 16 ? 2 : y < 62 ? 4 : 3;
    const x0 = pad, x1 = 99 - pad, z0 = pad, z1 = 99 - pad;
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const edge = x <= x0 + 1 || x >= x1 - 1 || z <= z0 + 1 || z >= z1 - 1;
        if (y < 64 && !edge) continue;
        if (y === 63) bastion.set(x, y, z, edge ? '9' : '2');
        else if (y === 64) bastion.set(x, y, z, edge ? '2' : '1');
        else if (y > 64) {
          if (!edge) continue;
          const along = x <= x0 + 1 || x >= x1 - 1 ? z : x;
          if (y === 75) { if (along % 12 < 7) bastion.set(x, y, z, '9'); }
          else if (y <= 68 || along % 12 < 7) bastion.set(x, y, z, ashlarStone(x, y, z, '1', '2', '3'));
        } else {
          if (y >= 34 && y <= 46 && (x === 49 || x === 50 || z === 49 || z === 50)) bastion.set(x, y, z, '3');
          else bastion.set(x, y, z, ashlarStone(x, y, z, '1', '2', '3'));
        }
      }
    }
  }

  const cabin = createVoxelGrid(82, 48, 82, -41, 66, -41);
  cabin.box(0, 0, 0, 81, 3, 81, '4');
  for (let i = 0; i <= 81; i++) {
    for (const edge of [0, 81]) {
      cabin.box(i, 4, edge, i, 10, edge, i % 5 === 0 ? '4' : '8');
      cabin.box(edge, 4, i, edge, 10, i, i % 5 === 0 ? '4' : '8');
    }
  }
  cabin.box(1, 9, 1, 80, 10, 80, '0');
  for (let i = 0; i <= 81; i++) {
    cabin.set(i, 10, 0, '4'); cabin.set(i, 10, 81, '4');
    cabin.set(0, 10, i, '4'); cabin.set(81, 10, i, '4');
  }
  paintTimberBuildingShell(
    cabin, 10, 71, 3, 46, 10, 71,
    { wall: '8', wallShade: '6', timber: '4', stone: '2', door: '3', window: '7' },
    { doorWidth: 14, doorH: 24, windowSpacing: 15 },
  );

  const roof = createVoxelGrid(98, 38, 98, -49, 112, -49);
  paintChineseRoof(roof, 0, 97, 0, 0, 97, 30, '5', '6', '7', '6', { hipRatio: 0.16, feiyan: 5, hollow: true });
  roof.box(47, 30, 47, 50, 37, 50, '7');

  const banner = createVoxelGrid(2, 34, 22, 22, 128, -11);
  banner.box(0, 0, 10, 0, 33, 11, '4');
  banner.boxFn(1, 12, 0, 1, 32, 9, (_x, y, z) => {
    if (y === 32 || y === 12 || z === 9) return '7';
    return y >= 19 && y <= 25 && z >= 3 && z <= 6 ? '7' : '8';
  });

  return {
    name: 'Watchtower Bastion (10cm)',
    palette: pal,
    parts: {
      bastion: bastion.toPart([0, 32, 0]),
      cabin: cabin.toPart([0, 88, 0]),
      roof: roof.toPart([0, 114, 0]),
      banner: banner.toPart([22, 140, 0]),
    },
    animations: {
      rest: {
        duration: 1.8, loop: true,
        tracks: {
          banner: kf([[0, [0, 0, 0]], [0.25, [0, 14, 3]], [0.5, [0, 0, 0]], [0.75, [0, -10, -3]], [1, [0, 0, 0]]]),
          ...staticRest(['bastion', 'cabin', 'roof']),
        },
      },
    },
  };
}

export type StructureSampleVariant = 'gate' | 'barracks' | 'granary' | 'forge' | 'market' | 'palace' | 'camp' | 'bridge' | 'rice_paddy' | 'heavy_artillery' | 'field_medic' | 'direct_artillery';

/** Built-in structure & siege specimens — ALL authored strictly at 1:1 10cm voxel resolution! */
export function buildStructureSample(variant: StructureSampleVariant): VoxelCharacter {
  const kf = (rows: [number, VoxelVec3, VoxelVec3?][]): VoxelKeyframe[] => rows as VoxelKeyframe[];
  const staticRest = (parts: string[]): Record<string, VoxelKeyframe[]> =>
    Object.fromEntries(parts.map((p) => [p, kf([[0, [0, 0, 0]], [1, [0, 0, 0]]])]));

  // ---- Stone Gatehouse (27.6m wide, 16.8m tall, locking flush with 7.4m walls +64 & +160!) ----
  if (variant === 'gate') {
    const pal = {
      '1': '#B8AE9A', '2': '#8B8170', '3': '#5D5446', '4': '#A63628',
      '5': '#77241A', '6': '#E6BA64', '7': '#4A2B1D', '8': '#C83728', '9': '#D4CCB9',
    };
    const makeWing = (ox: number): VoxelPart => {
      const g = createVoxelGrid(68, 74, 32, ox, 0, -16);
      for (let y = 0; y < 74; y++) {
        const m = y < 8 ? 0 : y < 56 ? 2 : 0;
        for (let z = m; z < 32 - m; z++) {
          for (let x = 0; x < 68; x++) {
            const edge = z <= m + 1 || z >= 30 - m;
            if (y < 56) {
              if (!edge && y < 54 && x > 1 && x < 66) continue;
              g.set(x, y, z, ashlarStone(x, y, z, '1', '2', '3'));
            } else if (y === 56) g.set(x, y, z, edge ? '9' : '2');
            else if (y === 57) g.set(x, y, z, edge ? '2' : '1');
            else if ((z <= 3 || z >= 28) && (y <= 63 || x % 14 < 9)) {
              g.set(x, y, z, y === 73 ? '9' : ashlarStone(x, y, z, '1', '2', '3'));
            }
          }
        }
      }
      return g.toPart([ox + 34, 0, 0]);
    };

    const makeBastion = (ox: number): VoxelPart => {
      const g = createVoxelGrid(52, 88, 62, ox, 0, -31);
      for (let y = 0; y < 88; y++) {
        const m = y < 8 ? 0 : 2;
        for (let z = m; z < 62 - m; z++) {
          for (let x = m; x < 52 - m; x++) {
            const edge = x <= m + 1 || x >= 50 - m || z <= m + 1 || z >= 60 - m;
            if (y < 82 && !edge) continue;
            if (y === 81) g.set(x, y, z, edge ? '9' : '2');
            else if (y === 82) g.set(x, y, z, edge ? '2' : '1');
            else if (y > 82) {
              if (edge && (y === 87 ? (x + z) % 9 < 5 : true)) g.set(x, y, z, y === 87 ? '9' : ashlarStone(x, y, z, '1', '2', '3'));
            } else {
              if ((z >= 57 || z <= 4) && y >= 42 && y <= 56 && (x === 25 || x === 26)) g.set(x, y, z, '3');
              else g.set(x, y, z, ashlarStone(x, y, z, '1', '2', '3'));
            }
          }
        }
      }
      return g.toPart([ox + 26, 0, 0]);
    };

    // Tall 4.8m vaulted archway so heavy cavalry rides cleanly beneath
    const archBridge = createVoxelGrid(56, 88, 56, -28, 0, -28);
    for (let y = 0; y < 88; y++) {
      for (let z = 0; z < 56; z++) {
        for (let x = 0; x < 56; x++) {
          const dx = x - 27.5;
          const archTop = 38 + Math.sqrt(Math.max(0, 24 * 24 - dx * dx)) * 0.55;
          if (y < archTop && Math.abs(dx) < 23) continue;
          const edge = z <= 3 || z >= 52 || y >= 80 || Math.abs(archTop - y) < 2.6;
          if (!edge && y < 80) continue;
          if (y === 81) archBridge.set(x, y, z, '9');
          else if ((z >= 52 || z <= 3) && y >= 66 && y <= 75 && Math.abs(dx) <= 13) {
            archBridge.set(x, y, z, y === 66 || y === 75 || Math.abs(dx) >= 12 ? '6' : '8');
          } else if (y > 82 && (z <= 3 || z >= 52)) {
            if (x % 10 < 6) archBridge.set(x, y, z, y === 87 ? '9' : ashlarStone(x, y, z, '1', '2', '3'));
          } else {
            archBridge.set(x, y, z, ashlarStone(x, y, z, '1', '2', '3'));
          }
        }
      }
    }

    const doors = createVoxelGrid(46, 46, 8, -23, 0, -4);
    doors.boxFn(0, 0, 0, 45, 45, 7, (x, y, z) => {
      if (x === 22 || x === 23) return '3';
      if ((z === 7 || z === 0) && (x % 8 === 4) && (y % 8 === 4)) return '6';
      if (y === 20 && (x === 16 || x === 29) && (z === 7 || z === 0)) return '6';
      return x % 5 === 0 ? '3' : '7';
    });

    const pavilion = createVoxelGrid(146, 44, 50, -73, 82, -25);
    pavilion.box(0, 0, 0, 145, 3, 49, '7');
    paintTimberBuildingShell(
      pavilion, 10, 135, 3, 42, 5, 44,
      { wall: '8', wallShade: '5', timber: '7', stone: '2', door: '3', window: '6' },
      { doorWidth: 16, doorH: 24, windowSpacing: 16 },
    );

    const roof = createVoxelGrid(174, 44, 70, -87, 124, -35);
    paintChineseRoof(roof, 0, 173, 0, 0, 69, 36, '4', '5', '6', '6', { hipRatio: 0.42, feiyan: 6, hollow: true });

    const banner = createVoxelGrid(2, 32, 22, 58, 140, -11);
    banner.box(0, 0, 10, 0, 31, 11, '7');
    banner.boxFn(1, 12, 0, 1, 30, 9, (_x, y, z) => (y === 30 || y === 12 || z === 9 ? '6' : (y >= 18 && y <= 24 && z >= 3 && z <= 6 ? '6' : '8')));

    return {
      name: 'Stone Gatehouse (10cm)',
      palette: pal,
      parts: {
        wingL: makeWing(-138),
        wingR: makeWing(70),
        bastionL: makeBastion(-74),
        bastionR: makeBastion(22),
        archBridge: archBridge.toPart([0, 56, 0]),
        doors: doors.toPart([0, 0, 0]),
        pavilion: pavilion.toPart([0, 98, 0]),
        roof: roof.toPart([0, 138, 0]),
        banner: banner.toPart([58, 152, 0]),
      },
      animations: {
        rest: {
          duration: 1.7, loop: true,
          tracks: {
            banner: kf([[0, [0, 0, 0]], [0.5, [0, 14, 3]], [1, [0, 0, 0]]]),
            ...staticRest(['wingL', 'wingR', 'bastionL', 'bastionR', 'archBridge', 'doors', 'pavilion', 'roof']),
          },
        },
      },
    };
  }

  // ---- Barracks (12.6m x 9.6m x 8.8m garrison hall at 10cm voxels — 24 vox doorways!) ----
  if (variant === 'barracks') {
    const pal = {
      '1': '#E5D8BC', '2': '#6E4A2D', '3': '#B83D2D', '4': '#85291E',
      '5': '#E6BA64', '6': '#3B281B', '7': '#9E9688', '8': '#A8B0BA',
      '9': '#777064', 'a': '#CFC0A3', 'b': '#524C42',
    };
    const base = createVoxelGrid(120, 52, 80, -60, 0, -40);
    base.boxFn(0, 0, 0, 119, 7, 79, (x, y, z) => ashlarStone(x, y, z, '7', '9', 'b'));
    base.box(46, 0, 76, 73, 4, 79, '7');
    paintTimberBuildingShell(
      base, 4, 115, 7, 48, 4, 75,
      { wall: '1', wallShade: 'a', timber: '2', stone: '7', door: '6', window: '5' },
      { doorWidth: 16, doorH: 25, windowSpacing: 18 },
    );
    // Outdoor weapon racks flanking entryway
    for (const rx of [18, 90]) {
      base.box(rx, 8, 76, rx + 12, 22, 76, '0');
      base.box(rx, 8, 76, rx + 1, 22, 76, '2');
      base.box(rx + 11, 8, 76, rx + 12, 22, 76, '2');
      for (let sx = rx + 3; sx <= rx + 9; sx += 3) {
        base.box(sx, 8, 76, sx, 22, 76, '2');
        base.box(sx, 23, 76, sx, 27, 76, '8');
      }
    }

    const roof = createVoxelGrid(132, 38, 92, -66, 48, -46);
    paintChineseRoof(roof, 0, 131, 0, 0, 91, 30, '3', '4', '5', '4', { hipRatio: 0.38, feiyan: 6, hollow: true });

    const flag = createVoxelGrid(2, 30, 18, 44, 68, -9);
    flag.box(0, 0, 8, 0, 29, 9, '2');
    flag.boxFn(1, 13, 0, 1, 28, 7, (_x, y, z) => (y === 28 || z === 7 ? '5' : '3'));

    return {
      name: 'Barracks (10cm)',
      palette: pal,
      parts: { base: base.toPart([0, 22, 0]), roof: roof.toPart([0, 52, 0]), flag: flag.toPart([44, 78, 0]) },
      animations: {
        rest: {
          duration: 1.8, loop: true,
          tracks: { flag: kf([[0, [0, 0, 0]], [0.5, [0, 15, 3]], [1, [0, 0, 0]]]), ...staticRest(['base', 'roof']) },
        },
      },
    };
  }

  // ---- Granary (9.6m x 10.2m x 9.6m raised stilt imperial warehouse at 10cm voxels) ----
  if (variant === 'granary') {
    const pal = { '1': '#C9A86A', '2': '#7D5836', '3': '#D9AA48', '4': '#B08430', '5': '#E8C56E', '6': '#3A281A', '7': '#948C7E' };
    const stilts = createVoxelGrid(82, 18, 82, -41, 0, -41);
    for (const px of [2, 27, 52, 76]) {
      for (const pz of [2, 27, 52, 76]) {
        stilts.box(px, 0, pz, px + 4, 4, pz + 4, '7');
        stilts.box(px + 1, 5, pz + 1, px + 3, 17, pz + 3, '2');
      }
    }
    stilts.box(2, 15, 2, 79, 17, 79, '2');

    const silo = createVoxelGrid(82, 48, 82, -41, 18, -41);
    silo.boxFn(0, 0, 0, 81, 47, 81, (x, y, z) => {
      const edge = x <= 2 || x >= 79 || z <= 2 || z >= 79;
      if (!edge && y > 2 && y < 45) return '';
      if (z >= 79 && y >= 4 && y <= 28 && x >= 32 && x <= 49) {
        return x <= 33 || x >= 48 || y >= 27 ? '2' : '6';
      }
      if (y >= 36 && y <= 43 && (x % 5 <= 1 || z % 5 <= 1) && edge) return '6';
      if (y <= 1 || y >= 46 || ((x <= 2 || x >= 79) && (z <= 2 || z >= 79))) return '2';
      return x % 7 === 0 || z % 7 === 0 ? '2' : '1';
    });

    const ladder = createVoxelGrid(18, 22, 12, -9, 0, 40);
    for (let y = 0; y < 21; y++) {
      const z = Math.max(0, 11 - Math.floor(y * 0.5));
      ladder.box(1, y, z, 2, y, z + 1, '2');
      ladder.box(15, y, z, 16, y, z + 1, '2');
      if (y % 4 === 1) ladder.box(3, y, z, 14, y, z + 1, '1');
    }

    const roof = createVoxelGrid(98, 36, 98, -49, 64, -49);
    paintChineseRoof(roof, 0, 97, 0, 0, 97, 30, '3', '4', '5', '2', { hipRatio: 0.1, feiyan: 5, hollow: true });
    roof.box(46, 30, 46, 51, 35, 51, '2');

    return {
      name: 'Granary (10cm)',
      palette: pal,
      parts: {
        stilts: stilts.toPart([0, 8, 0]),
        silo: silo.toPart([0, 36, 0]),
        ladder: ladder.toPart([0, 0, 44]),
        roof: roof.toPart([0, 68, 0]),
      },
      animations: { rest: { duration: 1, loop: true, tracks: staticRest(['stilts', 'silo', 'ladder', 'roof']) } },
    };
  }

  // ---- Forge (10.8m x 11.2m x 9.0m stone smithy + roaring twin hearths & tall chimney at 10cm voxels) ----
  if (variant === 'forge') {
    const pal = { '1': '#B5AA96', '2': '#877D6B', '3': '#5C5344', '4': '#4A4F57', '5': '#34383F', '6': '#282522', '7': '#E86A20', '8': '#FFB547', '9': '#D8D2C6' };
    const base = createVoxelGrid(98, 46, 78, -49, 0, -39);
    for (let y = 0; y < 46; y++) {
      for (let z = 0; z < 78; z++) {
        for (let x = 0; x < 98; x++) {
          const edge = x <= 2 || x >= 95 || z <= 2 || z >= 75;
          if (!edge && y > 2 && y < 43) continue;
          if (z >= 73 && x >= 14 && x <= 44 && y >= 3 && y <= 32) continue;
          if (z >= 73 && x >= 56 && x <= 74 && y >= 3 && y <= 28) {
            base.set(x, y, z, '6');
            continue;
          }
          base.set(x, y, z, ashlarStone(x, y, z, '1', '2', '3'));
        }
      }
    }
    // Massive smithy anvil & water quench trough outside bay
    base.box(25, 3, 66, 33, 10, 73, '5');
    base.box(23, 10, 64, 35, 14, 75, '4');
    base.box(46, 3, 68, 54, 9, 75, '5');

    const roof = createVoxelGrid(110, 34, 90, -55, 44, -45);
    paintChineseRoof(roof, 0, 109, 0, 0, 89, 28, '4', '5', '1', '5', { hipRatio: 0.32, feiyan: 5, hollow: true });

    const chimney = createVoxelGrid(18, 42, 18, 18, 54, -26);
    chimney.boxFn(0, 0, 0, 17, 41, 17, (x, y, z) => {
      if (y === 41 && x >= 4 && x <= 13 && z >= 4 && z <= 13) return '6';
      if (x >= 4 && x <= 13 && z >= 4 && z <= 13 && y < 39) return '';
      return ashlarStone(x, y, z, '1', '2', '3');
    });

    const forgeFire = createVoxelGrid(24, 18, 6, -32, 4, 32);
    forgeFire.boxFn(0, 0, 0, 23, 17, 5, (x, y, z) => {
      const h = 17 - Math.abs(x - 11.5) * 1.1;
      if (y > h) return '0';
      return y >= h - 4 ? '8' : z >= 4 ? '7' : '8';
    });

    const smoke = createVoxelGrid(14, 12, 14, 20, 96, -24);
    smoke.boxFn(0, 0, 0, 13, 11, 13, (x, y, z) => (Math.hypot(x - 6.5, y - 5.5, z - 6.5) <= 5.2 ? '9' : '0'));

    return {
      name: 'Forge (10cm)',
      palette: pal,
      parts: {
        base: base.toPart([0, 20, 0]),
        roof: roof.toPart([0, 48, 0]),
        chimney: chimney.toPart([27, 72, -17]),
        forgeFire: forgeFire.toPart([-20, 8, 35]),
        smoke: smoke.toPart([27, 100, -17]),
      },
      animations: {
        rest: {
          duration: 2.0, loop: true,
          tracks: {
            smoke: kf([[0, [0, 0, 0], [0, 0, 0]], [0.5, [0, 0, 5], [0.5, 4, 0]], [1, [0, 0, 0], [1, 8, 0]]]),
            forgeFire: kf([[0, [0, 0, 0]], [0.25, [0, 0, 4]], [0.5, [0, 0, -3]], [0.75, [0, 0, 4]], [1, [0, 0, 0]]]),
            ...staticRest(['base', 'roof', 'chimney']),
          },
        },
      },
    };
  }

  // ---- Market Stall (10.4m x 7.4m x 8.2m bustling merchant bazaar pavilion at 10cm voxels) ----
  if (variant === 'market') {
    const pal = { '1': '#8A6F4D', '2': '#5C4630', '3': '#C83728', '4': '#E6BA64', '5': '#5D8F3F', '6': '#B83C28', '7': '#F2E7CF', '8': '#948C7E' };
    const frame = createVoxelGrid(96, 44, 74, -48, 0, -37);
    frame.box(0, 0, 0, 95, 4, 73, '8');
    for (const px of [2, 46, 90]) {
      for (const pz of [2, 68]) {
        frame.box(px, 5, pz, px + 3, 43, pz + 3, '2');
      }
    }
    frame.box(2, 39, 2, 93, 43, 5, '2');
    frame.box(2, 39, 68, 93, 43, 71, '2');
    frame.box(2, 39, 2, 5, 43, 71, '2');
    frame.box(90, 39, 2, 93, 43, 71, '2');
    frame.box(10, 5, 8, 85, 22, 16, '1');

    const counter = createVoxelGrid(84, 20, 24, -42, 5, 14);
    counter.box(0, 0, 0, 83, 10, 23, '1');
    counter.box(0, 10, 0, 83, 11, 23, '2');
    counter.boxFn(4, 12, 4, 79, 19, 19, (x, y, _z) => {
      if (x < 26) return y <= 17 ? '3' : '4';
      if (x < 54) return y <= 16 ? '4' : '0';
      return y <= 17 ? '5' : '7';
    });

    const canopy = createVoxelGrid(106, 26, 82, -53, 42, -41);
    paintChineseRoof(canopy, 0, 105, 0, 0, 81, 20, '6', '7', '4', '3', { hipRatio: 0.35, feiyan: 4, hollow: true });
    for (let z = 1; z <= 80; z++) {
      for (let x = 1; x <= 104; x++) {
        for (let y = 0; y <= 20; y++) {
          if (canopy.get(x, y, z) === '6' || canopy.get(x, y, z) === '7') {
            canopy.set(x, y, z, Math.floor((x - 1) / 8) % 2 === 0 ? '6' : '7');
          }
        }
      }
    }

    const pennant = createVoxelGrid(2, 24, 18, -32, 50, 35);
    pennant.box(0, 0, 8, 0, 23, 9, '2');
    pennant.boxFn(1, 7, 0, 1, 22, 7, (_x, y, z) => (y === 22 || z === 7 ? '4' : '3'));

    return {
      name: 'Market Stall (10cm)',
      palette: pal,
      parts: {
        frame: frame.toPart([0, 20, 0]),
        counter: counter.toPart([0, 12, 24]),
        canopy: canopy.toPart([0, 44, 0]),
        pennant: pennant.toPart([-32, 60, 36]),
      },
      animations: {
        rest: {
          duration: 1.7, loop: true,
          tracks: { pennant: kf([[0, [0, 0, 0]], [0.5, [0, 16, 4]], [1, [0, 0, 0]]]), ...staticRest(['frame', 'counter', 'canopy']) },
        },
      },
    };
  }

  // ---- Grand Imperial Palace (18.4m x 17.8m x 14.4m at 10cm voxels) ----
  if (variant === 'palace') {
    const pal = {
      '1': '#EFE4CA', '2': '#A49D91', '3': '#D4A438', '4': '#946D1B',
      '5': '#B8392B', '6': '#3B2618', '7': '#FFD466', '8': '#2B7D70', '9': '#DED8CC',
      'a': '#6D665B', 'b': '#8F281E',
    };

    const platform = createVoxelGrid(182, 24, 142, -91, 0, -71);
    platform.boxFn(0, 0, 0, 181, 5, 141, (x, y, z) => (x <= 2 || x >= 179 || z <= 2 || z >= 139 || y === 5 ? ashlarStone(x, y, z, '9', '2', 'a') : '2'));
    platform.boxFn(6, 6, 6, 175, 11, 135, (x, y, z) => (x <= 7 || x >= 174 || z <= 7 || z >= 134 || y === 11 ? ashlarStone(x, y, z, '9', '2', 'a') : '2'));
    platform.boxFn(12, 12, 12, 169, 17, 129, (x, y, z) => (x <= 13 || x >= 168 || z <= 13 || z >= 128 || y === 17 ? ashlarStone(x, y, z, '9', '2', 'a') : '2'));
    for (let x = 12; x <= 169; x += 8) {
      if (Math.abs(x - 91) > 18) platform.box(x, 18, 128, x + 2, 23, 130, '9');
      platform.box(x, 18, 12, x + 2, 23, 14, '9');
    }
    for (let z = 12; z <= 129; z += 8) {
      platform.box(12, 18, z, 14, 23, z + 2, '9');
      platform.box(168, 18, z, 170, 23, z + 2, '9');
    }
    for (let s = 0; s < 16; s++) {
      platform.box(74, 0, 127 + Math.floor(s * 0.9), 107, 17 - s, 127 + Math.floor(s * 0.9) + 1, s % 2 ? '9' : '2');
    }
    platform.box(85, 2, 127, 96, 17, 141, '3');

    const hall = createVoxelGrid(144, 62, 100, -72, 18, -50);
    paintTimberBuildingShell(
      hall, 6, 137, 0, 58, 6, 93,
      { wall: '1', wallShade: '9', timber: '5', stone: '2', door: '6', window: '7' },
      { doorWidth: 24, doorH: 32, windowSpacing: 18 },
    );
    for (let px = 6; px <= 137; px += 18) {
      hall.box(px, 0, 95, px + 3, 55, 98, '5');
      hall.box(px, 0, 95, px + 3, 2, 98, '9');
    }
    hall.boxFn(3, 56, 3, 140, 61, 96, (x, _y, z) => (x <= 5 || x >= 138 || z <= 5 || z >= 94 ? ((x + z) % 4 === 0 ? '8' : '5') : ''));

    const roof1 = createVoxelGrid(178, 42, 134, -89, 78, -67);
    paintChineseRoof(roof1, 0, 177, 0, 0, 133, 34, '3', '4', '8', '4', { hipRatio: 0.4, feiyan: 7, hollow: true });

    const tier2 = createVoxelGrid(92, 34, 64, -46, 112, -32);
    paintTimberBuildingShell(
      tier2, 3, 88, 0, 31, 3, 60,
      { wall: '5', wallShade: 'b', timber: '3', stone: '9', door: '6', window: '7' },
      { doorWidth: 16, doorH: 20, windowSpacing: 14 },
    );

    const roof2 = createVoxelGrid(126, 40, 94, -63, 142, -47);
    paintChineseRoof(roof2, 0, 125, 0, 0, 93, 31, '3', '4', '7', '4', { hipRatio: 0.42, feiyan: 7, hollow: true });
    roof2.box(61, 31, 45, 64, 39, 48, '7');

    const makeLantern = (ox: number): VoxelPart => {
      const l = createVoxelGrid(6, 10, 6, ox, 68, 52);
      l.box(2, 7, 2, 3, 9, 3, '6');
      l.box(0, 1, 0, 5, 6, 5, '5');
      l.box(1, 2, 1, 4, 5, 4, '7');
      l.box(2, 0, 2, 3, 0, 3, '7');
      return l.toPart([ox + 3, 78, 55]);
    };

    return {
      name: 'Imperial Palace (10cm)',
      palette: pal,
      parts: {
        platform: platform.toPart([0, 12, 0]),
        hall: hall.toPart([0, 48, 0]),
        roof1: roof1.toPart([0, 92, 0]),
        tier2: tier2.toPart([0, 128, 0]),
        roof2: roof2.toPart([0, 152, 0]),
        lanternL: makeLantern(-54),
        lanternR: makeLantern(48),
      },
      animations: {
        rest: {
          duration: 2.2, loop: true,
          tracks: {
            lanternL: kf([[0, [0, 0, -5]], [0.5, [0, 0, 5]], [1, [0, 0, -5]]]),
            lanternR: kf([[0, [0, 0, 5]], [0.5, [0, 0, -5]], [1, [0, 0, 5]]]),
            ...staticRest(['platform', 'hall', 'roof1', 'tier2', 'roof2']),
          },
        },
      },
    };
  }

  // ---- War Camp Tent (11.2m x 9.4m x 9.4m commander pavilion + weapon rack & supply crates at 10cm voxels) ----
  if (variant === 'camp') {
    const pal = { '1': '#CFC09C', '2': '#7D5836', '3': '#C83728', '4': '#A89872', '5': '#E6BA64', '6': '#2B1E12', '7': '#5D4026' };
    const tent = createVoxelGrid(94, 58, 76, -47, 0, -38);
    for (let y = 0; y < 58; y++) {
      const inset = y < 28 ? Math.floor(y * 0.14) : Math.floor(4 + (y - 28) * 1.15);
      const x0 = inset, x1 = 93 - inset, z0 = inset, z1 = 75 - inset;
      if (x0 > x1 || z0 > z1) break;
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          const edge = x === x0 || x === x1 || z === z0 || z === z1;
          if (!edge && y < 55) continue;
          if (z >= z1 - 1 && y < 25 && Math.abs(x - 46.5) <= 8) {
            tent.set(x, y, z, '6');
          } else if (y === 26 || y === 27) {
            tent.set(x, y, z, x % 5 === 0 ? '5' : '3');
          } else if (y <= 1) {
            tent.set(x, y, z, '2');
          } else {
            tent.set(x, y, z, y >= 49 ? '3' : (x + y) % 6 === 0 ? '4' : '1');
          }
        }
      }
    }
    tent.box(44, 55, 35, 49, 57, 40, '5');

    const crate = createVoxelGrid(22, 18, 22, -54, 0, 16);
    crate.boxFn(0, 0, 0, 21, 17, 21, (x, y, z) => (x <= 1 || x >= 20 || z <= 1 || z >= 20 || y >= 16 ? ((x + y) % 4 === 0 ? '5' : '2') : '7'));

    const flagPole = createVoxelGrid(3, 92, 3, 40, 0, 24);
    flagPole.box(0, 0, 0, 2, 91, 2, '7');

    const flag = createVoxelGrid(26, 18, 2, 43, 72, 24);
    flag.boxFn(0, 0, 0, 25, 17, 1, (x, y) => (y === 17 || y === 0 || x === 0 ? '5' : y >= 6 && y <= 11 && x >= 9 && x <= 16 ? '5' : '3'));

    return {
      name: 'War Camp Tent (10cm)',
      palette: pal,
      parts: {
        tent: tent.toPart([0, 22, 0]),
        crate: crate.toPart([-43, 8, 27]),
        flagPole: flagPole.toPart([41, 0, 25]),
        flag: flag.toPart([43, 80, 25]),
      },
      animations: {
        rest: {
          duration: 1.6, loop: true,
          tracks: { flag: kf([[0, [0, 0, 0]], [0.5, [0, 16, 3]], [1, [0, 0, 0]]]), ...staticRest(['tent', 'flagPole', 'crate']) },
        },
      },
    };
  }

  // ---- Flat Wide Stone Causeway Bridge (20.0m span x 3.0m tall x 9.6m wide at 10cm voxels) ----
  if (variant === 'bridge') {
    const pal = { '1': '#B8AE9A', '2': '#8B8170', '3': '#5D5446', '5': '#D4CCB9', '6': '#C8B898', '7': '#E6BA64' };
    const L = 200, H = 30, W = 96;
    const g = createVoxelGrid(L, H, W, -100, 0, -48);
    const deckY = 14;
    for (let x = 0; x < L; x++) {
      const inAbutment = x <= 18 || x >= L - 19;
      const inPier1 = x >= 48 && x <= 62;
      const inPier2 = x >= L - 63 && x <= L - 49;
      const hasSupport = inAbutment || inPier1 || inPier2;
      const isPost = x % 28 <= 3 || x >= L - 4;
      for (let z = 0; z < W; z++) {
        const parapet = z <= 4 || z >= W - 5;
        const topY = parapet ? (isPost ? deckY + 12 : deckY + 8) : deckY;
        const minY = hasSupport ? 0 : deckY - 4;
        for (let y = minY; y <= topY; y++) {
          if (parapet) {
            if (y === topY) {
              g.set(x, y, z, isPost && (z === 2 || z === W - 3) && x % 28 === 1 ? '7' : '5');
            } else {
              g.set(x, y, z, ashlarStone(x, y, z, '1', '2', '3'));
            }
          } else {
            if (y === deckY) {
              const curb = z <= 9 || z >= W - 10;
              const centerSeam = Math.abs(z - (W - 1) * 0.5) <= 1 && x % 8 < 5;
              g.set(x, y, z, curb ? '5' : centerSeam ? '6' : (x + Math.floor(z / 6)) % 7 === 0 ? '2' : '1');
            } else if (y >= deckY - 4) {
              g.set(x, y, z, ashlarStone(x, y, z, '1', '2', '3'));
            } else if (hasSupport && (z <= 8 || z >= W - 9 || x === 18 || x === L - 19 || x === 48 || x === 62 || x === L - 63 || x === L - 49 || y <= 3)) {
              g.set(x, y, z, y <= 4 ? '3' : ashlarStone(x, y, z, '1', '2', '3'));
            }
          }
        }
      }
    }
    return {
      name: 'Flat Wide Stone Bridge (10cm)',
      palette: pal,
      parts: { bridge: g.toPart([0, 0, 0]) },
      animations: { rest: { duration: 1, loop: true, tracks: staticRest(['bridge']) } },
    };
  }

  // ---- Terraced Flooded Rice Paddy (17.2m x 1.2m x 17.2m at 10cm voxels) ----
  if (variant === 'rice_paddy') {
    // Organic, non-boxy farmstead: curved wet rice terrace + tall golden cornfield + winding mud bund
    const pal = {
      '1': '#4F7B43', // deep paddy green
      '2': '#74A947', // lush rice/corn leaf
      '3': '#634C30', // mud bund & tilled soil
      '4': '#3D7878', // shallow paddy water
      '5': '#9AC45A', // bright young shoots
      '6': '#E0B94C', // golden corn cob / ripe rice
      '7': '#8A6F4D', // bamboo / timber
      '8': '#C99E4E', // corn tassel
    };
    const S = 172;
    const g = createVoxelGrid(S, 14, S, -86, 0, -86);
    const cx = 86;
    const cz = 86;

    for (let z = 0; z < S; z++) {
      for (let x = 0; x < S; x++) {
        const dx = x - cx;
        const dz = z - cz;
        const ang = Math.atan2(dz, dx);
        const dist = Math.hypot(dx, dz);
        const edgeR = 72 + Math.sin(ang * 3 + 0.5) * 9 + Math.cos(ang * 5 - 0.4) * 5;
        if (dist > edgeR) continue;

        const isOuterBund = dist > edgeR - 3.6;
        // Winding curved dike dividing wet rice paddy (left/west) and cornfield (right/east)
        const curveX = cx + Math.sin(z * 0.055) * 14 - 4;
        const isInnerBund = Math.abs(x - curveX) <= 2.2;

        if (isOuterBund || isInnerBund) {
          const h = (x * 7 + z * 13) % 9 === 0 ? 3 : 2;
          for (let y = 0; y <= h; y++) g.set(x, y, z, '3');
          if ((x + z) % 11 === 0) g.set(x, h + 1, z, '1');
          continue;
        }

        const isCornSide = x > curveX;
        if (isCornSide) {
          // Tilled earth + tall corn stalks with golden cobs & tassels
          g.set(x, 0, z, '3');
          const rowZ = z + Math.round(Math.sin(x * 0.08) * 2);
          if (x % 7 === 0 && rowZ % 6 === 0) {
            const h = 7 + ((x * 3 + z * 5) % 4);
            for (let y = 1; y <= h; y++) {
              if (y === h) g.set(x, y, z, '8'); // corn tassel
              else if (y === h - 2 || y === h - 3) g.set(x, y, z, '6'); // golden corn cob
              else g.set(x, y, z, y % 2 === 0 ? '2' : '5');
            }
            // Broad corn leaves
            if (x + 1 < S) g.set(x + 1, 4, z, '2');
            if (x - 1 >= 0) g.set(x - 1, 5, z, '5');
          }
        } else {
          // Wet rice paddy terrace with wavy rows
          g.set(x, 0, z, '4');
          const waveX = x + Math.round(Math.cos(z * 0.09) * 1.5);
          if (waveX % 5 === 0 && z % 4 < 2) {
            const ripe = (x + z) % 7 === 0;
            const h = 3 + ((x + z) % 3);
            for (let y = 1; y <= h; y++) {
              g.set(x, y, z, y === 1 ? '1' : y === h && ripe ? '6' : '2');
            }
          }
        }
      }
    }

    // Rustic bamboo water-gate / scarecrow post on the winding bund
    const wx = Math.round(cx + Math.sin(cz * 0.055) * 14 - 4);
    g.box(wx - 2, 0, cz - 2, wx + 2, 6, cz + 2, '7');
    g.box(wx - 3, 5, cz, wx + 3, 5, cz, '7');
    g.box(wx - 1, 7, cz - 1, wx + 1, 8, cz + 1, '6');

    return {
      name: 'Rice Paddy & Cornfield (10cm)',
      palette: pal,
      parts: { field: g.toPart([0, 0, 0]) },
      animations: {
        rest: { duration: 2.2, loop: true, tracks: { field: kf([[0, [0, 0, 0]], [0.5, [0.4, 0, 0.4]], [1, [0, 0, 0]]]) } },
      },
    };
  }

  // ---- Artillery & Support Units scaled proportionally to 7.4m fortress walls at true 1:1 10cm voxel resolution ----
  if (variant === 'heavy_artillery') {
    // Ryan 21 Des 2026 — Orientasi ketat (VOXEL_ASSET_CONTRACT.md): moncong/lontaran = +Z,
    // massa berat = -Z. Pemberat menggantung di ekor pendek lengan (belakang, -Z), sling +
    // batu di ujung panjang (depan, +Z). Siluet wajib terbaca: kotak besar di belakang,
    // lengan panjang ke depan dengan kantong gantung — bukan "gerobak angkut batu".
    const pal = { '1': '#7A5230', '2': '#4D321C', '3': '#D9A441', '4': '#F5D67A', '5': '#8C6228', '6': '#E0D2B4', '7': '#5C3A1E', '9': '#8C887C', A: '#553620', G: '#6E7278', j: '#17120E', a: '#56544C', b: '#B5B0A2' };
    const base = createVoxelGrid(48, 14, 64, -24, 0, -32);
    for (const wx of [0, 44]) {
      for (const wz of [7, 52]) base.box(wx, 0, wz, wx + 3, 8, wz + 4, '4');
    }
    base.box(3, 6, 3, 7, 10, 60, '2');
    base.box(40, 6, 3, 44, 10, 60, '2');
    base.box(3, 6, 3, 44, 10, 7, '1');
    base.box(3, 6, 56, 44, 10, 60, '1');
    base.box(20, 8, 8, 27, 9, 55, '3');

    const aFrame = createVoxelGrid(42, 54, 16, -21, 9, -8);
    for (let y = 0; y < 54; y++) {
      const slope = Math.floor(y * 0.36);
      aFrame.box(slope, y, 3, slope + 3, y, 6, '1');
      aFrame.box(slope, y, 9, slope + 3, y, 12, '1');
      aFrame.box(38 - slope, y, 3, 41 - slope, y, 6, '1');
      aFrame.box(38 - slope, y, 9, 41 - slope, y, 12, '1');
    }
    aFrame.box(18, 49, 0, 23, 53, 15, '4'); // puncak capok sampai bawah lengan (y=53)

    // Lengan asimetris 14:45 (ekor pendek -Z : ujung panjang +Z), as pivot (0,56,0)
    const arm = createVoxelGrid(6, 6, 60, -3, 53, -14);
    arm.boxFn(0, 0, 0, 5, 5, 59, (x, y, z) => {
      const edge = x === 0 || x === 5 || y === 0 || y === 5;
      const corner = (x === 0 || x === 5) && (y === 0 || y === 5);
      if (z <= 2) return 'j'; // mata tali di ekor
      if ((z >= 12 && z <= 17) || z >= 54) return edge ? 'G' : '5'; // sabuk besi di as & ujung
      if (corner) return 'A';
      return edge ? '7' : '3';
    });

    // Pemberat besi-kayu berisi reruntuhan batu, menggantung di ekor pendek (belakang)
    const counterweight = createVoxelGrid(16, 17, 16, -8, 36, -22);
    counterweight.boxFn(0, 0, 0, 15, 16, 15, (x, y, z) => {
      if (y >= 15) return (x >= 1 && x <= 5) || (x >= 10 && x <= 14) ? (z >= 4 && z <= 11 ? 'j' : '0') : '0'; // tali gantung
      const shell = x === 0 || x === 15 || y === 0 || y === 14 || z === 0 || z === 15;
      if (shell) return 'G';
      if (y % 4 === 3) return '5';
      return (x * 7 + y * 13 + z * 5) % 5 === 0 ? '9' : 'A';
    });

    // Sling: kerah + tali ganda + pouch mangkuk berisi batu, menggantung dari ujung depan
    const sling = createVoxelGrid(10, 18, 16, -5, 35, 40);
    sling.boxFn(0, 0, 0, 9, 17, 15, (x, y, z) => {
      if (y >= 15 && z >= 2 && z <= 5) return x >= 2 && x <= 7 ? 'j' : '0'; // kerah di ujung lengan
      if (y >= 7 && y <= 14) {
        const zc = 4 + Math.floor((15 - y) / 2);
        return z === zc && (x === 2 || x === 3 || x === 6 || x === 7) ? 'j' : '0'; // tali menurun miring
      }
      if (y === 6) return '0';
      if (z < 8) return '0';
      const rim = x <= 1 || x >= 8 || z === 8 || z === 15;
      if (y === 0) return x >= 3 && x <= 6 && z >= 10 && z <= 13 ? 'a' : '0'; // dasar pouch
      if (y <= 4) {
        if (rim) return 'a';
        return x >= 3 && x <= 6 && z >= 9 && z <= 13 ? '9' : '0'; // batu di dalam pouch
      }
      if (y === 5) return rim ? 'b' : x >= 4 && x <= 5 && z >= 10 && z <= 12 ? '9' : '0'; // bibir terang + puncak batu
      return '0';
    });

    return {
      name: 'Heavy Artillery (10cm)',
      palette: pal,
      parts: {
        base: base.toPart([0, 0, 0]),
        aFrame: aFrame.toPart([0, 9, 0]),
        arm: arm.toPart([0, 56, 0]),
        counterweight: counterweight.toPart([0, 53, -12]),
        sling: sling.toPart([0, 53, 43]),
      },
      animations: {
        rest: {
          duration: 2.6, loop: true,
          tracks: {
            base: kf([[0, [0, 0, 0]], [1, [0, 0, 0]]]),
            arm: kf([[0, [2, 0, 0]], [0.5, [0, 0, 0]], [1, [2, 0, 0]]]),
            counterweight: kf([[0, [1.2, 0, 0]], [0.5, [-1.2, 0, 0]], [1, [1.2, 0, 0]]]),
            sling: kf([[0, [0, 0, 0]], [0.5, [2.5, 0, 1.5]], [1, [0, 0, 0]]]),
          },
        },
        attack: {
          duration: 1.8, loop: false,
          tracks: {
            arm: kf([[0, [12, 0, 0]], [0.35, [-58, 0, 0]], [0.62, [16, 0, 0]], [1, [12, 0, 0]]]),
            counterweight: kf([[0, [0, 0, 0]], [0.35, [-8, 0, 0]], [0.62, [10, 0, 0]], [1, [0, 0, 0]]]),
            sling: kf([[0, [0, 0, 0]], [0.35, [-34, 0, 0]], [0.62, [42, 0, 0]], [1, [0, 0, 0]]]),
          },
        },
      },
    };
  }

  if (variant === 'field_medic') {
    // Field Medic: 10cm/voxel human healer with white/sage robe, crimson cross & glowing staff
    const pal: Record<string, string> = {
      '1': '#EDE4D0', // ivory healer robe
      '2': '#3B7A57', // sage-green shoulder mantle
      '3': '#E2BC96', // skin
      '4': '#241C15', // boots/hair
      '5': '#C9342B', // crimson medical cross
      '6': '#E6BA64', // gold trim
      '7': '#6E4728', // wooden staff
      '8': '#3A3F46', // leggings
      L: '#78FF9C',   // glowing jade healing lantern
    };
    const parts: Record<string, VoxelPart> = {
      legL: { size: [2, 8, 2], pivot: [1, 8, 0], offset: [0, 0, -1], layers: boxLayers(2, 8, 2, (_x, y) => (y < 2 ? '4' : y < 5 ? '8' : '1')) },
      legR: { size: [2, 8, 2], pivot: [-2, 8, 0], offset: [-3, 0, -1], layers: boxLayers(2, 8, 2, (_x, y) => (y < 2 ? '4' : y < 5 ? '8' : '1')) },
      torso: {
        size: [6, 7, 4],
        pivot: [0, 8, 0],
        offset: [-3, 8, -2],
        layers: boxLayers(6, 7, 4, (x, y, z) => {
          if (y === 0) return '6';
          if (y >= 5) return '2';
          if (z === 3 && ((x === 2 || x === 3) && y >= 2 && y <= 4 || (y === 3 && x >= 1 && x <= 4))) return '5';
          return '1';
        }),
      },
      head: {
        size: [4, 5, 4],
        pivot: [0, 15, 0],
        offset: [-2, 15, -2],
        layers: boxLayers(4, 5, 4, (x, y, z) => {
          if (y === 4) return '2';
          if (y === 3) return z === 3 && (x === 1 || x === 2) ? '5' : '2';
          return z === 3 ? '3' : '4';
        }),
      },
      armL: { size: [2, 6, 3], pivot: [4, 14, 0], offset: [3, 9, -1], layers: boxLayers(2, 6, 3, (_x, y, z) => (y < 2 ? '3' : z === 2 && y <= 3 ? '5' : '1')) },
      armR: { size: [2, 6, 2], pivot: [-4, 14, 0], offset: [-5, 9, -1], layers: boxLayers(2, 6, 2, (_x, y) => (y < 2 ? '3' : '1')) },
      weapon: {
        size: [3, 15, 3],
        pivot: [-4, 10, 1],
        offset: [-5, 2, 0],
        layers: boxLayers(3, 15, 3, (x, y, z) => {
          if (y >= 12) return x === 1 && z === 1 ? 'L' : (y === 14 ? '6' : '0');
          if (y === 11) return '6';
          return x === 1 && z === 1 ? '7' : '0';
        }),
      },
    };
    return {
      name: 'Field Medic (10cm)',
      palette: pal,
      lights: { L: { glow: 1.5 } },
      parts,
      animations: {
        rest: { duration: 1.2, loop: true, tracks: { torso: kf([[0, [0, 0, 0]], [0.5, [0, 0, 0], [0, 0.3, 0]], [1, [0, 0, 0]]]) } },
        move: {
          duration: 0.65,
          loop: true,
          tracks: {
            legL: kf([[0, [24, 0, 0]], [0.5, [-24, 0, 0]], [1, [24, 0, 0]]]),
            legR: kf([[0, [-24, 0, 0]], [0.5, [24, 0, 0]], [1, [-24, 0, 0]]]),
            armL: kf([[0, [-16, 0, 0]], [0.5, [16, 0, 0]], [1, [-16, 0, 0]]]),
            armR: kf([[0, [16, 0, 0]], [0.5, [-16, 0, 0]], [1, [16, 0, 0]]]),
          },
        },
        attack: {
          duration: 0.8,
          loop: false,
          tracks: {
            armR: kf([[0, [0, 0, 0]], [0.45, [-62, 0, 0]], [1, [0, 0, 0]]]),
            weapon: kf([[0, [0, 0, 0]], [0.45, [-45, 0, 0], [0, 3, 1]], [1, [0, 0, 0]]]),
          },
        },
        death: {
          duration: 0.65,
          loop: false,
          tracks: { torso: kf([[0, [0, 0, 0]], [1, [82, 0, 0], [0, -3, 2]]]) },
        },
      },
    };
  }

  if (variant === 'direct_artillery') {
    // Direct Artillery: wheeled carriage + wide torsion bow/barrel + piercing bolt/shell (+Z forward)
    const pal = { '1': '#7A5230', '2': '#4D321C', '3': '#A6784A', '4': '#5A5E66', '5': '#C4CCD6', '6': '#E6BA64' };
    const base = createVoxelGrid(38, 22, 52, -19, 0, -26);
    for (const wx of [1, 34]) {
      for (const wz of [6, 40]) base.box(wx, 0, wz, wx + 2, 7, wz + 6, '4');
    }
    base.box(6, 5, 4, 31, 8, 47, '2');
    base.box(14, 8, 18, 23, 17, 28, '1');
    base.box(15, 17, 2, 22, 20, 49, '3'); // bolt rail

    const bow = createVoxelGrid(54, 10, 22, -27, 16, 4);
    for (let x = 0; x < 26; x++) {
      const bz = Math.floor((25 - x) * 0.38);
      bow.box(x, 2, bz, x, 6, bz + 3, x < 3 ? '4' : '1');
      bow.box(53 - x, 2, bz, 53 - x, 6, bz + 3, x < 3 ? '4' : '1');
    }
    bow.box(2, 4, 0, 51, 4, 0, '6'); // taut bowstring
    // Loaded heavy iron-tipped siege bolt
    bow.box(26, 4, 1, 27, 5, 19, '3');
    bow.box(25, 3, 18, 28, 6, 21, '5');

    return {
      name: 'Direct Artillery (10cm)',
      palette: pal,
      parts: { base: base.toPart([0, 0, 0]), bow: bow.toPart([0, 18, 12]) },
      animations: {
        rest: { duration: 1.0, loop: true, tracks: { bow: kf([[0, [0, 0, 0]], [0.5, [-2, 0, 0]], [1, [0, 0, 0]]]) } },
        attack: { duration: 0.7, loop: false, tracks: { bow: kf([[0, [0, 0, 0], [0, 0, -2]], [0.4, [0, 0, 0], [0, 0, 3]], [1, [0, 0, 0], [0, 0, 0]]]) } },
      },
    };
  }

  return buildPropSample('house');
}

/** Build the canonical specimen for a static theme-registry ID (ALL assets strictly 1:1 10cm voxel scale). */
/** Horizontal footprint of a voxel character in voxel units (rest-pose AABB). */
export function characterFootprintVoxels(ch: VoxelCharacter | null | undefined): number {
  if (!ch?.parts) return 8;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  // Ryan 19 Des: hanya part yang MENYENTUH TANAH yang dihitung (alas z≈0).
  // Part melayang — lengan lempar trebuchet, tiang bendera, sayap — dulu ikut
  // menggembungkan bbox sehingga spacing & radius fisik mesin siege jauh lebih
  // besar dari badannya yang terlihat; pasukan terdorong berdiri terlalu jauh.
  let minOy = Infinity;
  for (const p of Object.values(ch.parts)) {
    const oy = p.offset?.[1] ?? 0;
    if (oy < minOy) minOy = oy;
  }
  const baseTop = (Number.isFinite(minOy) ? minOy : 0) + 3; // pelat tanah ±30 cm di atas lantai terendah
  for (const p of Object.values(ch.parts)) {
    const [sx, , sz] = p.size ?? [1, 1, 1];
    const [ox, oy, oz] = p.offset ?? [0, 0, 0];
    if (oy > baseTop) continue; // bagian udara: bukan alas, jangan dihitung
    minX = Math.min(minX, ox); maxX = Math.max(maxX, ox + sx);
    minZ = Math.min(minZ, oz); maxZ = Math.max(maxZ, oz + sz);
  }
  if (!Number.isFinite(minX)) {
    // Tidak ada part di dekat tanah (unit melayang?) — pakai bbox penuh.
    for (const p of Object.values(ch.parts)) {
      const [sx, , sz] = p.size ?? [1, 1, 1];
      const [ox, , oz] = p.offset ?? [0, 0, 0];
      minX = Math.min(minX, ox); maxX = Math.max(maxX, ox + sx);
      minZ = Math.min(minZ, oz); maxZ = Math.max(maxZ, oz + sz);
    }
  }
  if (!Number.isFinite(minX)) return 8;
  return Math.max(4, Math.max(maxX - minX, maxZ - minZ));
}

export function buildAssetById(registryId: string): VoxelCharacter | null {
  switch (resolveRegistryId(registryId) ?? registryId) {
    case 'char.melee': return buildSampleCharacter('spearman');
    case 'char.guard': return buildSampleCharacter('shieldman');
    case 'char.heavy_melee': return buildSampleCharacter('halberdier');
    case 'char.ranged': return buildSampleCharacter('archer');
    case 'char.precision_ranged': return buildSampleCharacter('crossbowman');
    case 'char.explosive_ranged': return buildSampleCharacter('fire_archer');
    case 'char.special_ranged': return buildSampleCharacter('special_unit');
    case 'char.fast_assault': return buildSampleCharacter('heavy_cavalry');
    case 'char.mobile_skirmisher': return buildSampleCharacter('horse_archer');
    case 'siege.heavy_artillery': return buildStructureSample('heavy_artillery');
    case 'support.field_medic': return buildStructureSample('field_medic');
    case 'siege.direct_artillery': return buildStructureSample('direct_artillery');
    case 'prop.flora.tall': return buildPropSample('pine');
    case 'prop.flora.bloom': return buildPropSample('sakura');
    case 'prop.flora.canopy': return buildPropSample('broadleaf');
    case 'prop.flora.dry': return buildPropSample('dead');
    case 'prop.flora.spreading': return buildPropSample('broadleaf');
    case 'prop.flora.stalks': return buildPropSample('pine');
    case 'prop.grass.tuft': return buildPropSample('grass');
    case 'prop.grass.tall': return buildPropSample('grassTall');
    case 'prop.rock.small': return buildPropSample('rock');
    case 'prop.rock.cluster': return buildPropSample('rockCluster');
    case 'prop.rock.boulder': return buildPropSample('boulder');
    case 'structure.quarters': return buildPropSample('house');
    case 'structure.defense_tower': return buildPropSample('tower');
    case 'structure.main_gate': return buildStructureSample('gate');
    case 'structure.barracks': return buildStructureSample('barracks');
    case 'structure.supply_depot': return buildStructureSample('granary');
    case 'structure.workshop': return buildStructureSample('forge');
    case 'structure.trade_post': return buildStructureSample('market');
    case 'structure.command_hq': return buildStructureSample('palace');
    case 'structure.forward_post': return buildStructureSample('camp');
    case 'structure.bridge': return buildStructureSample('bridge');
    case 'structure.resource_field': return buildStructureSample('rice_paddy');
    case 'wall.perimeter_h': return buildPropSample('wall');
    case 'wall.perimeter_v': return buildPropSample('wallV');
    case 'wall.corner_bastion': return buildPropSample('wallCorner');
    case 'wall.barricade': return buildPropSample('palisade');
    case 'fauna.ambient_ground': {
      const g = createVoxelGrid(10, 7, 12, -5, 0, -6);
      g.box(2, 2, 2, 7, 5, 9, '1'); // armored shell
      g.box(3, 5, 3, 6, 6, 8, '3'); // dorsal ridge
      g.box(3, 2, 9, 6, 4, 11, '2'); // head & mandibles
      // 6 legs
      for (const lz of [2, 5, 8]) {
        g.box(0, 0, lz, 2, 2, lz, '4');
        g.box(7, 0, lz, 9, 2, lz, '4');
      }
      return {
        name: 'Mars Sand-Crawler',
        palette: { '1': '#7D4D3A', '2': '#543225', '3': '#A36D52', '4': '#382018' },
        parts: { crawler: g.toPart([0, 0, 0]) },
        animations: { rest: { duration: 1, loop: true, tracks: { crawler: [[0, [0, 0, 0]]] } } },
      };
    }
    case 'fauna.aerial_scout': {
      const g = createVoxelGrid(10, 12, 10, -5, 0, -5);
      g.box(3, 6, 3, 6, 9, 6, '1'); // sphere hull
      g.box(1, 7, 4, 2, 8, 5, '2'); // left wing pod
      g.box(7, 7, 4, 8, 8, 5, '2'); // right wing pod
      g.box(4, 7, 6, 5, 8, 7, '6'); // optic sensor
      g.box(4, 10, 4, 5, 11, 5, '5'); // top antenna
      return {
        name: 'Colony Recon Drone',
        palette: { '1': '#C8C5BE', '2': '#5C6470', '5': '#969CA6', '6': '#6997AD' },
        parts: { drone: g.toPart([0, 0, 0]) },
        animations: { rest: { duration: 1, loop: true, tracks: { drone: [[0, [0, 0, 0]]] } } },
      };
    }
    case 'fauna.critter_small': {
      // Nimble green-olive lizard with splayed legs and curving tail
      const g = createVoxelGrid(8, 5, 14, -4, 0, -7);
      g.box(3, 1, 5, 4, 2, 10, '1'); // body
      g.box(3, 2, 6, 4, 3, 9, '2'); // dorsal ridge
      g.box(3, 1, 10, 4, 2, 12, '1'); // head
      g.set(3, 2, 11, '4'); // eye
      g.set(4, 2, 11, '4');
      // 4 splayed legs
      g.box(1, 0, 6, 2, 1, 6, '3');
      g.box(5, 0, 6, 6, 1, 6, '3');
      g.box(1, 0, 9, 2, 1, 9, '3');
      g.box(5, 0, 9, 6, 1, 9, '3');
      // curving tail
      g.box(3, 1, 2, 3, 1, 4, '3');
      g.box(4, 1, 0, 4, 1, 2, '2');
      return {
        name: 'Lizard (Kadal)',
        palette: { '1': '#5C8A47', '2': '#7BA85D', '3': '#3E5E30', '4': '#1E2418' },
        parts: { lizard: g.toPart([0, 0, 0]) },
        animations: {
          rest: {
            duration: 0.6,
            loop: true,
            tracks: {
              lizard: [[0, [0, -10, 0]], [0.3, [0, 10, 0]], [0.6, [0, -10, 0]]],
            },
          },
        },
      };
    }
    case 'fauna.herbivore_med': {
      // Graceful chestnut deer (Kijang) with articulated legs & head for 4-dir moving animation
      const bodyG = createVoxelGrid(8, 10, 14, -4, 0, -7);
      bodyG.box(2, 5, 2, 5, 8, 9, '1');
      bodyG.box(3, 5, 3, 4, 5, 8, '4');
      bodyG.box(3, 7, 1, 4, 8, 1, '4');
      const headG = createVoxelGrid(8, 15, 14, -4, 0, -7);
      headG.box(3, 8, 8, 4, 11, 10, '1');
      headG.box(3, 10, 9, 4, 12, 12, '2');
      headG.box(2, 13, 9, 2, 14, 10, '3');
      headG.box(5, 13, 9, 5, 14, 10, '3');
      const legFL = createVoxelGrid(8, 6, 14, -4, 0, -7);
      legFL.box(2, 0, 8, 2, 4, 9, '3');
      const legFR = createVoxelGrid(8, 6, 14, -4, 0, -7);
      legFR.box(5, 0, 8, 5, 4, 9, '3');
      const legBL = createVoxelGrid(8, 6, 14, -4, 0, -7);
      legBL.box(2, 0, 2, 2, 4, 3, '3');
      const legBR = createVoxelGrid(8, 6, 14, -4, 0, -7);
      legBR.box(5, 0, 2, 5, 4, 3, '3');
      return {
        name: 'Deer (Kijang)',
        palette: { '1': '#9C663B', '2': '#B88052', '3': '#54351E', '4': '#EDE6D8' },
        parts: {
          body: bodyG.toPart([0, 6, 0]),
          head: headG.toPart([0, 9, 2]),
          leg_fl: legFL.toPart([-1.5, 4.5, 2]),
          leg_fr: legFR.toPart([1.5, 4.5, 2]),
          leg_bl: legBL.toPart([-1.5, 4.5, -4]),
          leg_br: legBR.toPart([1.5, 4.5, -4]),
        },
        animations: {
          rest: {
            duration: 0.7,
            loop: true,
            tracks: {
              body: [[0, [0, 0, 0], [0, 0, 0]], [0.35, [0, 0, 0], [0, 0.35, 0]], [0.7, [0, 0, 0], [0, 0, 0]]],
              head: [[0, [-6, 0, 0]], [0.35, [6, 0, 0]], [0.7, [-6, 0, 0]]],
              leg_fl: [[0, [-26, 0, 0]], [0.35, [26, 0, 0]], [0.7, [-26, 0, 0]]],
              leg_br: [[0, [-26, 0, 0]], [0.35, [26, 0, 0]], [0.7, [-26, 0, 0]]],
              leg_fr: [[0, [26, 0, 0]], [0.35, [-26, 0, 0]], [0.7, [26, 0, 0]]],
              leg_bl: [[0, [26, 0, 0]], [0.35, [-26, 0, 0]], [0.7, [26, 0, 0]]],
            },
          },
        },
      };
    }
    case 'fauna.bird_small': {
      // Colorful wild jungle fowl (Ayam Hutan)
      const g = createVoxelGrid(6, 9, 9, -3, 0, -4);
      g.box(2, 0, 4, 2, 2, 4, '5'); // left leg
      g.box(3, 0, 4, 3, 2, 4, '5'); // right leg
      g.box(1, 3, 2, 4, 5, 6, '1'); // red-brown body
      g.box(2, 5, 5, 3, 7, 6, '3'); // golden neck hackles
      g.box(2, 6, 6, 3, 7, 7, '4'); // red comb
      g.set(2, 6, 8, '5'); // beak
      // dark iridescent tail arch
      g.box(2, 5, 0, 3, 7, 2, '2');
      return {
        name: 'Jungle Fowl (Ayam Hutan)',
        palette: { '1': '#B84A27', '2': '#263342', '3': '#E6B85C', '4': '#D93426', '5': '#C49A45' },
        parts: { fowl: g.toPart([0, 0, 0]) },
        animations: {
          rest: {
            duration: 0.55,
            loop: true,
            tracks: {
              fowl: [[0, [-8, 0, 0], [0, 0, 0]], [0.275, [8, 0, 0], [0, 0.3, 0]], [0.55, [-8, 0, 0], [0, 0, 0]]],
            },
          },
        },
      };
    }
    case 'prop.rock.slab': return buildPropSample('rock');
    case 'prop.rock.spire': return buildPropSample('boulder');
    default: return null;
  }
}

/** Build a sci-fi Martian themed specimen for a static theme-registry ID (Wars on Mars). */
export function buildMarsAssetById(rawRegistryId: string): VoxelCharacter | null {
  const registryId = resolveRegistryId(rawRegistryId) ?? rawRegistryId;
  if (registryId === 'char.special_ranged') {
    return buildSampleCharacter('special_unit');
  }

  const base = buildAssetById(registryId);
  if (!base) return null;

  const cloned: VoxelCharacter = {
    ...base,
    name: `${base.name} (Mars)`,
    palette: { ...base.palette },
    parts: { ...base.parts },
  };

  // Helper to apply sci-fi space helmet visor to foot soldiers
  const applySpaceHelmet = () => {
    cloned.parts.head = {
      size: [5, 4, 4],
      pivot: [0, 16, 0],
      offset: [-2, 16, -2],
      layers: boxLayers(5, 4, 4, (x, y, z) => {
        if (y === 3) return '5';
        if (z === 3 && y === 2 && x >= 1 && x <= 3) return '9';
        if (z === 3 && y === 1) return '4';
        return '5';
      }),
    };
  };

  if (registryId.startsWith('char.')) {
    if (registryId === 'char.fast_assault' || registryId === 'char.mobile_skirmisher') {
      // Mars Mini EV Buggy + Space Armored Rider
      const isRangedEv = registryId === 'char.mobile_skirmisher';
      const evChassis = createVoxelGrid(10, 8, 16, -5, 0, -8);
      // 4 dark alloy wheels
      for (const wx of [0, 8]) {
        for (const wz of [1, 11]) {
          evChassis.box(wx, 0, wz, wx + 1, 3, wz + 3, '4');
        }
      }
      // Aerodynamic Mini EV body + glowing cyan headlights/thrusters
      evChassis.box(1, 2, 1, 8, 5, 14, '1');
      evChassis.box(2, 5, 3, 7, 7, 11, '5'); // roll-cage / canopy frame
      evChassis.box(3, 6, 10, 6, 7, 13, '9'); // glowing windshield
      evChassis.box(2, 3, 14, 3, 4, 15, '9'); // left headlight
      evChassis.box(6, 3, 14, 7, 4, 15, '9'); // right headlight
      evChassis.box(2, 3, 0, 7, 4, 1, '6'); // rear thruster bar

      const riderTorso = createVoxelGrid(6, 6, 4, -3, 7, -2);
      riderTorso.box(0, 0, 0, 5, 5, 3, '1');
      riderTorso.box(0, 4, 0, 5, 5, 3, '5');
      const riderHead = createVoxelGrid(5, 4, 4, -2, 13, -2);
      riderHead.box(0, 0, 0, 4, 3, 3, '5');
      riderHead.box(1, 2, 3, 3, 2, 3, '9');
      const riderWeapon = isRangedEv
        ? createVoxelGrid(2, 3, 7, -6, 10, 0)
        : createVoxelGrid(1, 14, 2, -5, 7, 0);
      if (isRangedEv) {
        riderWeapon.box(0, 1, 1, 1, 2, 5, '7');
        riderWeapon.box(0, 1, 5, 0, 1, 6, '9');
      } else {
        riderWeapon.box(0, 0, 0, 0, 10, 0, '7');
        riderWeapon.box(0, 11, 0, 0, 13, 1, '9');
      }

      return {
        name: isRangedEv ? 'Mars Scout EV (Laser)' : 'Mars Heavy EV Lancer',
        palette: {
          '1': isRangedEv ? '#45638A' : '#8F3D38',
          '4': '#232830',
          '5': '#B8B5AD',
          '6': '#D99B38',
          '7': '#47505C',
          '9': '#78C2D9',
        },
        lights: {
          '9': { glow: 1.45 },
          '6': { glow: 1.5, blink: [1, 1] },
        },
        parts: {
          ev: evChassis.toPart([0, 0, 0]),
          torso: riderTorso.toPart([0, 7, 0]),
          head: riderHead.toPart([0, 13, 0]),
          weaponR: riderWeapon.toPart([-5, 10, 1]),
        },
        animations: {
          rest: { duration: 1.2, loop: true, tracks: { ev: [[0, [0, 0, 0]]], torso: [[0, [0, 0, 0]]], head: [[0, [0, 0, 0]]], weaponR: [[0, [0, 0, 0]]] } },
          move: { duration: 0.5, loop: true, tracks: { ev: [[0, [0, 0, 0], [0, 0, 0]], [0.5, [0, 0, 0], [0, 0.5, 0]], [1, [0, 0, 0], [0, 0, 0]]], torso: [[0, [0, 0, 0]]], head: [[0, [0, 0, 0]]], weaponR: [[0, [0, 0, 0]]] } },
          attack: { duration: 0.5, loop: false, tracks: { ev: [[0, [0, 0, 0]]], torso: [[0, [0, 0, 0]]], head: [[0, [0, 0, 0]]], weaponR: [[0, [0, 0, 0]], [0.5, [-25, 0, 0]], [1, [0, 0, 0]]] } },
          death: { duration: 0.6, loop: false, tracks: { ev: [[0, [0, 0, 0]], [1, [0, 0, 12], [0, -2, 0]]], torso: [[0, [0, 0, 0]], [1, [20, 0, 20]]], head: [[0, [0, 0, 0]]], weaponR: [[0, [0, 0, 0]]] } },
        },
      };
    }

    applySpaceHelmet();
    const isPyro = registryId === 'char.explosive_ranged';
    const isShield = registryId === 'char.guard';
    const isSpear = registryId === 'char.melee' || registryId === 'char.heavy_melee';

    cloned.palette = {
      '1': isShield ? '#5A626E' : isPyro ? '#995838' : isSpear ? '#8F3D38' : '#45638A',
      '2': '#2B313B',
      '3': '#6997AD',
      '4': '#1E232B',
      '5': '#B8B5AD',
      '6': isPyro ? '#B87842' : '#B58E4C',
      '7': '#414854',
      '8': '#6D7582',
      '9': isPyro ? '#C98A55' : '#7FAEC2',
    };

    cloned.lights = {
      '9': { glow: 1.45 },
      '6': { glow: 1.35 },
    };

    if (isShield) {
      // Energy Riot Shield
      cloned.parts.shieldL = {
        size: [1, 7, 4],
        pivot: [6, 12, 0],
        offset: [6, 9, -2],
        layers: boxLayers(1, 7, 4, (_x, y, z) => {
          if (y === 0 || y === 6 || z === 0 || z === 3) return '9';
          if (y >= 2 && y <= 4 && z >= 1 && z <= 2) return '3';
          return '7';
        }),
      };
    } else if (registryId === 'char.ranged' || registryId === 'char.precision_ranged' || isPyro) {
      // Plasma / Laser Carbine
      cloned.parts.weaponR = {
        size: [2, 3, 6],
        pivot: [-5, 12, 1],
        offset: [-6, 11, 0],
        layers: boxLayers(2, 3, 6, (x, y, z) => {
          if (x === 0 && y === 1 && z >= 4) return '9';
          if (x === 0 && y === 2 && z >= 2 && z <= 3) return '3';
          if (y === 1 && z >= 1) return '7';
          if (y === 0 && z <= 2) return '4';
          return '0';
        }),
      };
    }
    return cloned;
  }

  const canonicalRegId = resolveRegistryId(registryId) ?? registryId;
  if (canonicalRegId === 'siege.heavy_artillery') {
    // Plasma Mortar Artillery Tank
    const g = createVoxelGrid(34, 34, 44, -17, 0, -22);
    g.box(2, 0, 4, 8, 7, 39, '4'); // left tread
    g.box(25, 0, 4, 31, 7, 39, '4'); // right tread
    g.box(7, 3, 6, 26, 13, 37, '1'); // armored hull
    g.box(9, 14, 10, 24, 21, 28, '2'); // turret housing
    // Angled Plasma Mortar Barrel
    for (let i = 0; i < 20; i++) {
      const y = 16 + Math.floor(i * 0.75);
      const z = 18 + i;
      g.box(14, y, z, 19, y + 4, z + 2, i > 15 ? '6' : i % 4 === 0 ? '5' : '3');
    }
    return {
      name: 'Heavy Artillery (Mars)',
      palette: { '1': '#5C6470', '2': '#6C7582', '3': '#414854', '4': '#232830', '5': '#B8B5AD', '6': '#6997AD' },
      parts: { tank: g.toPart([0, 0, 0]) },
      animations: {
        rest: { duration: 1, loop: true, tracks: { tank: [[0, [0, 0, 0]]] } },
        attack: { duration: 0.7, loop: false, tracks: { tank: [[0, [0, 0, 0]], [0.25, [-4, 0, 0], [0, 0, -2]], [1, [0, 0, 0]]] } },
      },
    };
  }

  if (canonicalRegId === 'siege.direct_artillery') {
    // Rail Cannon Direct Artillery Carriage (horizontal twin-rail electromagnetic barrel pointing +Z)
    const g = createVoxelGrid(30, 24, 48, -15, 0, -24);
    g.box(2, 0, 5, 7, 6, 36, '4');
    g.box(22, 0, 5, 27, 6, 36, '4');
    g.box(6, 4, 6, 23, 13, 33, '1');
    g.box(9, 13, 10, 20, 18, 26, '2');
    // Twin rail barrel pointing +Z
    g.box(11, 14, 20, 13, 17, 46, '5');
    g.box(16, 14, 20, 18, 17, 46, '5');
    g.box(14, 15, 22, 15, 16, 45, '6'); // glowing rail core
    return {
      name: 'Direct Artillery (Mars)',
      palette: { '1': '#5C6470', '2': '#414854', '4': '#232830', '5': '#B8B5AD', '6': '#6997AD' },
      lights: { '6': { glow: 1.4 } },
      parts: { cannon: g.toPart([0, 0, 0]) },
      animations: {
        rest: { duration: 1, loop: true, tracks: { cannon: [[0, [0, 0, 0]]] } },
        attack: { duration: 0.6, loop: false, tracks: { cannon: [[0, [0, 0, 0]], [0.3, [0, 0, 0], [0, 0, -3]], [1, [0, 0, 0]]] } },
      },
    };
  }

  if (canonicalRegId === 'support.field_medic') {
    const medic = buildStructureSample('field_medic');
    medic.name = 'Field Medic (Mars)';
    medic.palette = {
      ...medic.palette,
      '1': '#D8E2E8',
      '2': '#2F6E7A',
      '4': '#232830',
      '5': '#69D2B0',
      '6': '#B88642',
      '7': '#414854',
      '8': '#2D343F',
      L: '#7CFFD4',
    };
    return medic;
  }

  if (canonicalRegId.startsWith('siege.') || canonicalRegId.startsWith('support.')) {
    cloned.palette = {
      ...cloned.palette,
      '1': '#5C6470',
      '2': '#414854',
      '3': '#8B929C',
      '4': '#262C36',
      '5': '#B8B5AD',
      '6': '#6997AD',
      '7': '#B88642',
    };
    return cloned;
  }

  if (registryId === 'wall.perimeter_h' || registryId === 'wall.perimeter_v' || registryId === 'wall.barricade') {
    // Sleek Thin Futuristic Titanium Alloy Wall (tighter span L=196, thin T=12) + glowing strip & blinking beacons
    const horiz = registryId === 'wall.perimeter_h';
    const isPalisade = registryId === 'wall.barricade';
    const L = isPalisade ? 128 : 196;
    const H = isPalisade ? 38 : 54;
    const T = isPalisade ? 8 : 12;
    const sx = horiz || isPalisade ? L : T;
    const sz = horiz || isPalisade ? T : L;
    const g = createVoxelGrid(sx, H, sz, -Math.floor(sx / 2), 0, -Math.floor(sz / 2));
    g.boxFn(0, 0, 0, sx - 1, H - 1, sz - 1, (x, y, z) => {
      const along = horiz || isPalisade ? x : z;
      const across = horiz || isPalisade ? z : x;
      const inset = Math.floor((y / H) * 2);
      if (across < inset || across >= T - inset) return '';
      if (y === H - 1) {
        if (along % 48 >= 22 && along % 48 <= 25 && across >= 3 && across <= T - 4) return '7'; // blinking beacon
        return across <= inset + 1 || across >= T - inset - 2 ? '5' : '2';
      }
      if (y === Math.floor(H * 0.76)) return '6'; // glowing energy conduit
      if (along % 32 === 0) return '3';
      return y < 6 ? '3' : '1';
    });
    return {
      name: 'Titanium Alloy Wall',
      palette: { '1': '#5C6470', '2': '#414854', '3': '#2B313B', '5': '#B8B5AD', '6': '#69B8CF', '7': '#E89B3C' },
      lights: { '6': { glow: 1.42 }, '7': { glow: 1.55, blink: [2, 2] } },
      parts: { wall: g.toPart([0, 0, 0]) },
      animations: { rest: { duration: 1, loop: true, tracks: { wall: [[0, [0, 0, 0]]] } } },
    };
  }

  if (registryId === 'wall.corner_bastion') {
    const g = createVoxelGrid(104, 60, 104, -24, 0, -24);
    g.box(6, 0, 6, 30, 58, 30, '2');
    g.box(8, 59, 8, 28, 59, 28, '5');
    g.box(15, 58, 15, 21, 59, 21, '7'); // corner blinking beacon
    g.box(6, 42, 6, 30, 44, 30, '6');
    g.box(24, 0, 12, 103, 53, 23, '1');
    g.box(24, 40, 12, 103, 42, 23, '6');
    g.box(12, 0, 24, 23, 53, 103, '1');
    g.box(12, 40, 24, 23, 42, 103, '6');
    return {
      name: 'Titanium Alloy Corner',
      palette: { '1': '#5C6470', '2': '#414854', '5': '#B8B5AD', '6': '#69B8CF', '7': '#E89B3C' },
      lights: { '6': { glow: 1.42 }, '7': { glow: 1.55, blink: [2, 2] } },
      parts: { corner: g.toPart([0, 0, 0]) },
      animations: { rest: { duration: 1, loop: true, tracks: { corner: [[0, [0, 0, 0]]] } } },
    };
  }

  if (registryId === 'structure.command_hq') {
    // Mars Geodesic Command Dome + Comms Spire
    const g = createVoxelGrid(96, 130, 96, -48, 0, -48);
    // Titanium base platform
    g.boxFn(6, 0, 6, 89, 14, 89, (x, y, z) => {
      const dx = Math.abs(x - 47.5);
      const dz = Math.abs(z - 47.5);
      if (dx + dz > 72) return '';
      if (y === 14 && (dx === 41 || dz === 41)) return '6';
      if (y >= 4 && y <= 10 && (dx < 8 || dz < 8)) return '4';
      return y < 4 ? '3' : '2';
    });
    // Geodesic dome
    for (let y = 15; y <= 62; y++) {
      const dy = y - 15;
      const r = Math.sqrt(Math.max(0, 38 * 38 - dy * dy * 0.65));
      for (let z = 8; z < 88; z++) {
        for (let x = 8; x < 88; x++) {
          const dist = Math.hypot(x - 47.5, z - 47.5);
          if (dist <= r && dist >= r - 3.2) {
            if (y === 16 || y === 30) g.set(x, y, z, '6');
            else if ((x + z) % 10 === 0) g.set(x, y, z, '5');
            else g.set(x, y, z, '1');
          }
        }
      }
    }
    // Comms spire & beacon
    g.box(45, 60, 45, 50, 118, 50, '2');
    g.box(46, 119, 46, 49, 127, 49, '6');
    return {
      name: 'Mars Command Dome',
      palette: { '1': '#C8C5BE', '2': '#5C6470', '3': '#414854', '4': '#232830', '5': '#969CA6', '6': '#69B8CF', '7': '#E89B3C' },
      lights: { '6': { glow: 1.45 }, '7': { glow: 1.55, blink: [2, 2] } },
      parts: { dome: g.toPart([0, 0, 0]) },
      animations: { rest: { duration: 1, loop: true, tracks: { dome: [[0, [0, 0, 0]]] } } },
    };
  }

  if (registryId === 'structure.defense_tower') {
    // Laser Defense Turret Tower
    const g = createVoxelGrid(40, 118, 40, -20, 0, -20);
    g.box(6, 0, 6, 33, 12, 33, '3');
    g.box(10, 13, 10, 29, 86, 29, '2');
    g.box(8, 87, 8, 31, 96, 31, '5');
    g.box(9, 90, 9, 30, 92, 30, '6');
    // Turret head + emitter
    g.box(11, 97, 11, 28, 110, 28, '1');
    g.box(17, 102, 26, 22, 106, 37, '3');
    g.box(18, 103, 35, 21, 105, 39, '6');
    return {
      name: 'Laser Defense Turret',
      palette: { '1': '#C8C5BE', '2': '#5C6470', '3': '#2B313B', '5': '#969CA6', '6': '#69B8CF', '7': '#E89B3C' },
      lights: { '6': { glow: 1.5 }, '7': { glow: 1.55, blink: [2, 2] } },
      parts: { turret: g.toPart([0, 0, 0]) },
      animations: { rest: { duration: 1, loop: true, tracks: { turret: [[0, [0, 0, 0]]] } } },
    };
  }

  if (registryId === 'structure.resource_field') {
    // Solar Array / Hydroponic Energy Grid
    const g = createVoxelGrid(96, 18, 96, -48, 0, -48);
    g.box(2, 0, 2, 93, 2, 93, '6');
    for (let row = 0; row < 3; row++) {
      const z0 = 8 + row * 28;
      g.box(8, 3, z0 + 6, 87, 7, z0 + 10, '4');
      for (let z = z0; z < z0 + 20; z++) {
        const y = 6 + Math.floor((z - z0) * 0.45);
        for (let x = 8; x < 88; x++) {
          const isBorder = x === 8 || x === 87 || z === z0 || z === z0 + 19 || x % 16 === 0;
          g.set(x, y, z, isBorder ? '5' : (x + z) % 4 === 0 ? '2' : '1');
        }
      }
    }
    return {
      name: 'Solar Array Grid',
      palette: { '1': '#324B6E', '2': '#3E5C82', '4': '#6C7582', '5': '#B8B5AD', '6': '#414854' },
      parts: { solar: g.toPart([0, 0, 0]) },
      animations: { rest: { duration: 1, loop: true, tracks: { solar: [[0, [0, 0, 0]]] } } },
    };
  }

  if (registryId === 'structure.main_gate') {
    // Reinforced Airlock Blast Gate
    const g = createVoxelGrid(120, 96, 48, -60, 0, -24);
    g.box(4, 0, 4, 38, 92, 43, '1'); // left pylon
    g.box(81, 0, 4, 115, 92, 43, '1'); // right pylon
    g.box(4, 62, 4, 115, 84, 43, '2'); // overhead command bridge
    g.box(39, 0, 18, 80, 61, 29, '4'); // blast door
    g.box(39, 58, 16, 80, 61, 31, '7'); // hazard amber light
    g.box(8, 72, 2, 111, 75, 45, '6'); // cyan sensor strip
    return {
      name: 'Airlock Blast Gate',
      palette: { '1': '#5C6470', '2': '#414854', '4': '#232830', '6': '#69B8CF', '7': '#E89B3C' },
      lights: { '6': { glow: 1.45 }, '7': { glow: 1.55, blink: [2, 2] } },
      parts: { gate: g.toPart([0, 0, 0]) },
      animations: { rest: { duration: 1, loop: true, tracks: { gate: [[0, [0, 0, 0]]] } } },
    };
  }

  if (registryId === 'structure.barracks' || registryId === 'structure.quarters' || registryId === 'structure.forward_post') {
    // Sci-Fi Marine Hab / Colony Pod / Outpost Pod
    const isPod = registryId === 'structure.quarters' || registryId === 'structure.forward_post';
    const w = isPod ? 52 : 76;
    const h = isPod ? 38 : 54;
    const d = isPod ? 52 : 68;
    const g = createVoxelGrid(w, h, d, -Math.floor(w / 2), 0, -Math.floor(d / 2));
    g.box(2, 0, 2, w - 3, 6, d - 3, '3');
    g.box(5, 7, 5, w - 6, h - 10, d - 6, '1');
    g.box(8, h - 9, 8, w - 9, h - 2, d - 9, '2');
    g.box(10, Math.floor(h * 0.45), 4, w - 11, Math.floor(h * 0.56), d - 5, '6'); // glowing viewport strip
    if (!isPod) g.box(w - 14, h - 2, 10, w - 12, h + 16, 12, '5'); // comms antenna
    return {
      name: isPod ? 'Colony Hab Pod' : 'Marine Hab Bunker',
      palette: { '1': '#C8C5BE', '2': '#5C6470', '3': '#2B313B', '5': '#969CA6', '6': '#69B8CF' },
      lights: { '6': { glow: 1.42 }, ...(!isPod ? { '5': { glow: 1.45, blink: [2, 2] } } : {}) },
      parts: { hab: g.toPart([0, 0, 0]) },
      animations: { rest: { duration: 1, loop: true, tracks: { hab: [[0, [0, 0, 0]]] } } },
    };
  }

  if (registryId === 'structure.workshop') {
    // Plasma Foundry / Reactor
    const g = createVoxelGrid(72, 68, 64, -36, 0, -32);
    g.box(2, 0, 2, 69, 8, 61, '3');
    g.box(6, 9, 6, 65, 42, 57, '2');
    g.box(24, 14, 20, 47, 46, 43, '7'); // glowing plasma reactor core
    g.box(10, 42, 12, 22, 67, 24, '1'); // cooling stack 1
    g.box(48, 42, 38, 60, 67, 50, '1'); // cooling stack 2
    return {
      name: 'Plasma Foundry',
      palette: { '1': '#6C7582', '2': '#414854', '3': '#2B313B', '7': '#E89B3C' },
      lights: { '7': { glow: 1.5, blink: [2, 2] } },
      parts: { forge: g.toPart([0, 0, 0]) },
      animations: { rest: { duration: 1, loop: true, tracks: { forge: [[0, [0, 0, 0]]] } } },
    };
  }

  if (registryId === 'structure.supply_depot') {
    // Hydroponics Bio-Dome
    const g = createVoxelGrid(68, 46, 68, -34, 0, -34);
    g.box(4, 0, 4, 63, 8, 63, '2');
    for (let y = 9; y <= 44; y++) {
      const r = Math.sqrt(Math.max(0, 28 * 28 - (y - 9) * (y - 9) * 0.75));
      for (let z = 6; z < 62; z++) {
        for (let x = 6; x < 62; x++) {
          if (Math.hypot(x - 33.5, z - 33.5) <= r) {
            g.set(x, y, z, y < 18 ? '8' : (x + z) % 8 === 0 ? '1' : '6');
          }
        }
      }
    }
    return {
      name: 'Hydroponics Bio-Dome',
      palette: { '1': '#C8C5BE', '2': '#5C6470', '6': '#6997AD', '8': '#557A5E' },
      parts: { bio: g.toPart([0, 0, 0]) },
      animations: { rest: { duration: 1, loop: true, tracks: { bio: [[0, [0, 0, 0]]] } } },
    };
  }

  if (registryId === 'structure.trade_post') {
    // Cargo & Supply Landing Pad
    const g = createVoxelGrid(72, 36, 72, -36, 0, -36);
    g.box(2, 0, 2, 69, 4, 69, '3');
    g.box(8, 5, 10, 32, 22, 28, '7'); // orange cargo container
    g.box(38, 5, 14, 62, 26, 34, '1'); // white cargo container
    g.box(14, 5, 40, 46, 18, 60, '6'); // cyan supply pod
    return {
      name: 'Supply Landing Pad',
      palette: { '1': '#C8C5BE', '3': '#414854', '6': '#69B8CF', '7': '#E89B3C' },
      lights: { '6': { glow: 1.38 }, '7': { glow: 1.5, blink: [2, 2] } },
      parts: { pad: g.toPart([0, 0, 0]) },
      animations: { rest: { duration: 1, loop: true, tracks: { pad: [[0, [0, 0, 0]]] } } },
    };
  }

  if (registryId === 'structure.bridge') {
    // Full-Span Titanium Truss Bridge (220x34x104 at 10cm/voxel)
    const L = 220, H = 34, W = 104;
    const g = createVoxelGrid(L, H, W, -110, 0, -52);
    const deckY = 14;
    for (let x = 0; x < L; x++) {
      const inAbutment = x <= 20 || x >= L - 21;
      const inPier1 = x >= 52 && x <= 68;
      const inPier2 = x >= L - 69 && x <= L - 53;
      const hasSupport = inAbutment || inPier1 || inPier2;
      const isPylon = x % 32 <= 4 || x >= L - 5;
      for (let z = 0; z < W; z++) {
        const rail = z <= 4 || z >= W - 5;
        const topY = rail ? (isPylon ? deckY + 15 : deckY + 9) : deckY;
        const minY = hasSupport ? 0 : deckY - 5;
        for (let y = minY; y <= topY; y++) {
          if (rail) {
            if (y === deckY + 6 && !isPylon) g.set(x, y, z, '6');
            else if (y === topY && isPylon) g.set(x, y, z, '7');
            else g.set(x, y, z, y === topY ? '5' : '2');
          } else if (y === deckY) {
            const curb = z <= 9 || z >= W - 10;
            const centerStripe = Math.abs(z - (W - 1) * 0.5) <= 1.2 && x % 12 < 7;
            g.set(x, y, z, curb ? '5' : centerStripe ? '7' : '1');
          } else if (y >= deckY - 5) {
            g.set(x, y, z, x % 16 === 0 ? '3' : '2');
          } else if (hasSupport && (z <= 9 || z >= W - 10 || x === 20 || x === L - 21 || x === 52 || x === 68 || x === L - 69 || x === L - 53 || y <= 3)) {
            g.set(x, y, z, y <= 4 ? '3' : '2');
          }
        }
      }
    }
    return {
      name: 'Titanium Truss Bridge',
      palette: { '1': '#414854', '2': '#5C6470', '3': '#2B313B', '5': '#B8B5AD', '6': '#69B8CF', '7': '#E89B3C' },
      lights: { '6': { glow: 1.4 }, '7': { glow: 1.5, blink: [2, 2] } },
      parts: { bridge: g.toPart([0, 0, 0]) },
      animations: { rest: { duration: 1, loop: true, tracks: { bridge: [[0, [0, 0, 0]]] } } },
    };
  }

  if (registryId.startsWith('prop.flora.')) {
    // Large Natural Martian Rock Formations (Mesas, Buttes, Basalt Monoliths, Crater Outcrops)
    const pal = {
      '1': '#7A4A38', // sandstone strata mid
      '2': '#5E3628', // dark weathered rock
      '3': '#8F5A45', // warm ochre highlight
      '4': '#47281D', // deep shadow crevice
      '5': '#9E6E56', // dusty mesa cap
    };

    if (registryId === 'prop.flora.tall') {
      // Large Layered Mars Mesa (wide stepped flat-top rock)
      const g = createVoxelGrid(64, 46, 64, -32, 0, -32);
      for (let y = 0; y < 44; y++) {
        const step = y < 14 ? 28 : y < 28 ? 22 : y < 38 ? 16 : 11;
        const strata = y % 7 === 0 ? '2' : y >= 39 ? '5' : y % 5 === 0 ? '3' : '1';
        for (let z = 0; z < 64; z++) {
          for (let x = 0; x < 64; x++) {
            const dx = (x - 31.5) * 0.92;
            const dz = (z - 31.5) * 1.08;
            const wobble = Math.sin(x * 0.25 + y * 0.12) * 2.2 + Math.cos(z * 0.22) * 2.0;
            if (Math.hypot(dx, dz) <= step + wobble) {
              g.set(x, y, z, strata);
            }
          }
        }
      }
      return {
        name: 'Mars Layered Mesa',
        palette: pal,
        parts: { rock: g.toPart([0, 0, 0]) },
        animations: { rest: { duration: 1, loop: true, tracks: { rock: [[0, [0, 0, 0]]] } } },
      };
    }

    if (registryId === 'prop.flora.bloom') {
      // Weathered Canyon Butte & Talus Outcrop
      const g = createVoxelGrid(60, 42, 60, -30, 0, -30);
      const mounds = [
        { cx: 28, cz: 30, h: 40, r: 17 },
        { cx: 42, cz: 26, h: 26, r: 13 },
        { cx: 18, cz: 38, h: 18, r: 11 },
      ];
      for (const m of mounds) {
        for (let y = 0; y < m.h; y++) {
          const rad = m.r * (1 - (y / m.h) * 0.52);
          for (let z = 0; z < 60; z++) {
            for (let x = 0; x < 60; x++) {
              const wobble = Math.sin(x * 0.3 + z * 0.25) * 1.8;
              if (Math.hypot(x - m.cx, z - m.cz) <= rad + wobble) {
                g.set(x, y, z, y > m.h - 4 ? '5' : y % 6 === 0 ? '2' : y < 8 ? '4' : '1');
              }
            }
          }
        }
      }
      return {
        name: 'Mars Canyon Butte',
        palette: pal,
        parts: { rock: g.toPart([0, 0, 0]) },
        animations: { rest: { duration: 1, loop: true, tracks: { rock: [[0, [0, 0, 0]]] } } },
      };
    }

    if (registryId === 'prop.flora.canopy') {
      // Twin Basalt Monoliths (chunky rounded domes)
      const g = createVoxelGrid(58, 52, 58, -29, 0, -29);
      const domes = [
        { cx: 24, cz: 26, h: 50, r: 13 },
        { cx: 39, cz: 34, h: 36, r: 11 },
        { cx: 17, cz: 37, h: 16, r: 8 },
      ];
      for (const d of domes) {
        for (let y = 0; y < d.h; y++) {
          const t = y / d.h;
          const rad = d.r * Math.sqrt(Math.max(0.08, 1 - t * t * 0.88));
          for (let z = 0; z < 58; z++) {
            for (let x = 0; x < 58; x++) {
              if (Math.hypot(x - d.cx, z - d.cz) <= rad + Math.cos(x * 0.35) * 1.2) {
                g.set(x, y, z, y > d.h - 6 ? '3' : y % 5 === 0 ? '2' : '1');
              }
            }
          }
        }
      }
      return {
        name: 'Mars Basalt Monoliths',
        palette: pal,
        parts: { rock: g.toPart([0, 0, 0]) },
        animations: { rest: { duration: 1, loop: true, tracks: { rock: [[0, [0, 0, 0]]] } } },
      };
    }

    // prop.tree.dead -> Shattered Crater Shelf & Boulders
    const g = createVoxelGrid(60, 36, 60, -30, 0, -30);
    for (let y = 0; y < 32; y++) {
      const rad = 22 * (1 - y / 44);
      for (let z = 0; z < 60; z++) {
        for (let x = 0; x < 60; x++) {
          const d = Math.hypot(x - 30, z - 30);
          if (d <= rad + Math.sin(x * 0.28 - z * 0.22) * 2.5 && (x + z < 78 || y < 14)) {
            g.set(x, y, z, y > 26 ? '5' : y % 4 === 0 ? '2' : '1');
          }
        }
      }
    }
    return {
      name: 'Mars Crater Outcrop',
      palette: pal,
      parts: { rock: g.toPart([0, 0, 0]) },
      animations: { rest: { duration: 1, loop: true, tracks: { rock: [[0, [0, 0, 0]]] } } },
    };
  }

  if (registryId.startsWith('prop.grass.')) {
    // Martian Desert Succulents & Spore-Pod Flora
    const isTall = registryId === 'prop.grass.tall';
    const g = createVoxelGrid(12, isTall ? 14 : 8, 12, -6, 0, -6);
    if (isTall) {
      for (const [sx, sz, sh] of [[3, 4, 11], [7, 3, 13], [5, 8, 9], [8, 7, 10]] as const) {
        g.box(sx, 0, sz, sx, sh - 2, sz, '1');
        g.box(sx - 1, sh - 2, sz - 1, sx + 1, sh, sz + 1, '3'); // spore bulb
      }
    } else {
      g.box(2, 0, 2, 9, 2, 9, '4');
      g.box(3, 2, 3, 8, 4, 8, '1');
      g.box(4, 4, 4, 7, 5, 7, '2');
    }
    return {
      name: isTall ? 'Martian Spore-Pods' : 'Martian Desert Succulent',
      palette: {
        '1': '#5E6B4D', // hardy sage-olive
        '2': '#758260', // succulent highlight
        '3': '#9E7347', // amber spore bulb
        '4': '#6B4837', // rust base
      },
      parts: { flora: g.toPart([0, 0, 0]) },
      animations: { rest: { duration: 1, loop: true, tracks: { flora: [[0, [0, 0, 0]]] } } },
    };
  }

  if (registryId.startsWith('prop.rock.')) {
    cloned.palette = {
      ...cloned.palette,
      '1': '#73483B',
      '2': '#57342A',
      '3': '#8A5A4B',
      '4': '#40241C',
    };
    return cloned;
  }

  return cloned;
}

/** Build a 3D Voxel Regimental Standard Banner (4-frame animated waving cloth, tintable per faction). */
export function buildVoxelBanner(isMars = false): VoxelCharacter {
  const pole = createVoxelGrid(3, 30, 3, -1, 0, -1);
  pole.box(1, 0, 1, 1, 27, 1, '7');
  pole.box(0, 27, 1, 2, 29, 1, '6'); // spearhead / beacon finial

  const flag = createVoxelGrid(12, 12, 3, 0, 16, -1);
  for (let y = 0; y < 12; y++) {
    for (let x = 0; x < 12; x++) {
      const taper = x > 8 && (y < 2 || y > 9);
      if (taper) continue;
      const zWave = x >= 4 && x <= 7 ? 2 : x >= 8 ? 1 : 1;
      const isTrim = y === 0 || y === 11 || x === 11;
      flag.set(x, y, zWave, isTrim ? '6' : x % 3 === 0 ? '2' : '1');
    }
  }

  return {
    name: isMars ? 'Mars Colony Standard' : 'Regimental Voxel Banner',
    palette: {
      '1': '#F2EFE9', // tintable bright cloth
      '2': '#D4CFC5', // cloth fold shade
      '6': isMars ? '#69B8CF' : '#E6BA64', // trim / finial
      '7': isMars ? '#47505C' : '#6E4C2E', // pole
    },
    ...(isMars ? { lights: { '6': { glow: 1.4 } } } : {}),
    parts: {
      pole: pole.toPart([0, 0, 0]),
      flag: flag.toPart([0, 22, 0]),
    },
    animations: {
      rest: {
        duration: 1.0,
        loop: true,
        tracks: {
          pole: [[0, [0, 0, 0]]],
          flag: [
            [0, [0, -12, 0]],
            [0.25, [4, 10, 2]],
            [0.5, [0, -14, -2]],
            [0.75, [-4, 12, 1]],
            [1, [0, -12, 0]],
          ],
        },
      },
    },
  };
}

// ---------------------------------------------------------------- pose + iso render

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

function rotVec(v: V3, deg: V3): V3 {
  const [rx, ry, rz] = deg.map((d) => (d * Math.PI) / 180) as unknown as V3;
  let [x, y, z] = v;
  // X axis
  let c = Math.cos(rx), s = Math.sin(rx);
  [y, z] = [y * c - z * s, y * s + z * c];
  // Y axis
  c = Math.cos(ry); s = Math.sin(ry);
  [x, z] = [x * c + z * s, -x * s + z * c];
  // Z axis
  c = Math.cos(rz); s = Math.sin(rz);
  [x, y] = [x * c - y * s, x * s + y * c];
  return [x, y, z];
}

interface Pose { rot: V3; pos: V3; visible?: boolean }

/** Ambil klip animasi char berdasarkan nama (rest/move/attack/death). */
export function resolveCharClip(char: VoxelCharacter, animName: string): VoxelAnimClip | undefined {
  return char.animations?.[animName];
}

export function samplePose(char: VoxelCharacter, clipName: string, timeSec: number): Map<string, Pose> {
  const pose = new Map<string, Pose>();
  const clip = resolveCharClip(char, clipName);
  if (!clip) return pose;
  const dur = Math.max(0.01, clip.duration || 1);
  const rawT = timeSec / dur;
  const hasEndKf = clip.loop && Object.values(clip.tracks ?? {}).some((keys) => keys.some((k) => k[0] >= 1 - 1e-5));
  const t = clip.loop
    ? (hasEndKf && Math.abs(rawT - 1) <= 1e-6 ? 1 : ((rawT % 1) + 1) % 1)
    : Math.max(0, Math.min(1, rawT));
  for (const [part, keys] of Object.entries(clip.tracks ?? {})) {
    if (!keys.length) continue;
    const sorted = [...keys].sort((a, b) => a[0] - b[0]);
    let a = sorted[0], b = sorted[sorted.length - 1];
    for (let i = 0; i < sorted.length - 1; i++) {
      if (t >= sorted[i][0] && t <= sorted[i + 1][0]) { a = sorted[i]; b = sorted[i + 1]; break; }
    }
    const rawSpan = b[0] - a[0];
    const f = rawSpan > 1e-6 ? Math.max(0, Math.min(1, (t - a[0]) / rawSpan)) : 0;
    const lerp3 = (p: V3 | undefined, q: V3 | undefined): V3 => {
      const pp = p ?? [0, 0, 0], qq = q ?? [0, 0, 0];
      return [pp[0] + (qq[0] - pp[0]) * f, pp[1] + (qq[1] - pp[1]) * f, pp[2] + (qq[2] - pp[2]) * f];
    };
    const visKey = f >= 0.5 ? b : a;
    pose.set(part, { rot: lerp3(a[1], b[1]), pos: lerp3(a[2], b[2]), visible: isVoxelKeyframeVisible(visKey) });
  }
  return pose;
}

// 3x3 rotation matrices (row-major), composing Rz*Ry*Rx to match rotVec order.
// Per-part matrices replace per-voxel trig — critical for 40-130 vox buildings.
type Mat3 = [number, number, number, number, number, number, number, number, number];
const matMul = (a: Mat3, b: Mat3): Mat3 => [
  a[0] * b[0] + a[1] * b[3] + a[2] * b[6], a[0] * b[1] + a[1] * b[4] + a[2] * b[7], a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
  a[3] * b[0] + a[4] * b[3] + a[5] * b[6], a[3] * b[1] + a[4] * b[4] + a[5] * b[7], a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
  a[6] * b[0] + a[7] * b[3] + a[8] * b[6], a[6] * b[1] + a[7] * b[4] + a[8] * b[7], a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
];
const rotMatXYZ = (deg: V3): Mat3 => {
  const [rx, ry, rz] = deg.map((d) => (d * Math.PI) / 180) as unknown as V3;
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  const Rx: Mat3 = [1, 0, 0, 0, cx, -sx, 0, sx, cx];
  const Ry: Mat3 = [cy, 0, sy, 0, 1, 0, -sy, 0, cy];
  const Rz: Mat3 = [cz, -sz, 0, sz, cz, 0, 0, 0, 1];
  return matMul(Rz, matMul(Ry, Rx));
};
const applyMat = (m: Mat3, v: V3): V3 => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];
const transposeMat = (m: Mat3): Mat3 => [
  m[0], m[3], m[6],
  m[1], m[4], m[7],
  m[2], m[5], m[8],
];

/** Default skeletal rig parent candidates (first existing part wins unless `part.parent` opts out). */
const DEFAULT_PART_PARENTS: Record<string, readonly string[]> = {
  pelvis: ['horseBody'],
  rider: ['horseBody'],
  torso: ['pelvis', 'horseBody'],
  neck: ['torso', 'body'],
  head: ['torso', 'neck', 'body'],
  backpack: ['torso', 'body'],
  cape: ['torso', 'body'],
  sashimono: ['torso', 'horseBody'],
  flag: ['torso', 'horseBody'],
  armL: ['torso', 'body'],
  armR: ['torso', 'body'],
  handL: ['armL'],
  handR: ['armR'],
  weaponR: ['handR', 'armR', 'torso'],
  weaponEx: ['weaponR', 'handR', 'armR', 'torso'],
  weaponL: ['handL', 'armL', 'torso'],
  shieldL: ['handL', 'armL', 'torso'],
  legL: ['pelvis', 'horseBody'],
  legR: ['pelvis', 'horseBody'],
  horseNeck: ['horseBody'],
  horseHead: ['horseNeck', 'horseBody'],
  horseTail: ['horseBody'],
  tail: ['horseBody', 'pelvis', 'torso', 'body'],
  horseLegFL: ['horseBody'],
  horseLegFR: ['horseBody'],
  horseLegBL: ['horseBody'],
  horseLegBR: ['horseBody'],
  legFL: ['horseBody'],
  legFR: ['horseBody'],
  legBL: ['horseBody'],
  legBR: ['horseBody'],
};

/** Resolve effective parent part name (`""` / `"none"` / `"root"` opts out to root). */
export function resolvePartParent(
  partName: string,
  parts: Record<string, VoxelPart>,
): string | undefined {
  const part = parts[partName];
  if (!part) return undefined;
  if (part.parent !== undefined) {
    const p = part.parent.trim();
    if (!p || p === 'none' || p === 'root') return undefined;
    return p !== partName && parts[p] ? p : undefined;
  }
  const candidates = DEFAULT_PART_PARENTS[partName];
  if (!candidates) return undefined;
  for (const cand of candidates) {
    if (cand !== partName && parts[cand]) return cand;
  }
  return undefined;
}

export interface WorldPartTransform {
  part: VoxelPart;
  M: Mat3;
  T: V3;
  ox0: number;
  oy0: number;
  oz0: number;
}

/**
 * Evaluate hierarchical Forward Kinematics transforms for every valid part.
 * - Pure FK (`char.rig === 'fk'` or explicit `parent` on parts): child tracks are strictly local to parent.
 * - Legacy flat clips (no `rig: 'fk'` and no explicit `parent`): untracked attachments follow parent 1:1,
 *   while tracked children inherit parent translation/pivot orbit without double-rotating parent angles.
 */
export function resolveWorldPartTransforms(
  char: VoxelCharacter,
  anim: string,
  timeSec: number,
  yawDeg: number,
): WorldPartTransform[] {
  const parts = char.parts ?? {};
  const pose = samplePose(char, anim, timeSec);
  const clipTracks = resolveCharClip(char, anim)?.tracks ?? {};
  const yawMat = rotMatXYZ([0, char.flipFacing180 ? yawDeg + 180 : yawDeg, 0]);
  const hasExplicitFK =
    char.rig === 'fk' || Object.values(parts).some((p) => p.parent !== undefined);

  const parentOf = new Map<string, string | undefined>();
  for (const name of Object.keys(parts)) {
    parentOf.set(name, resolvePartParent(name, parts));
  }

  // Topological order (parents before children) with cycle guard
  const modelXform = new Map<string, { R: Mat3; t: V3 }>();
  const visiting = new Set<string>();
  const resolveModel = (name: string): { R: Mat3; t: V3 } => {
    const hit = modelXform.get(name);
    if (hit) return hit;
    const part = parts[name];
    if (!part || visiting.has(name)) {
      return { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] };
    }
    visiting.add(name);
    const parentName = parentOf.get(name);
    const wp = parentName && parentName !== name ? resolveModel(parentName) : undefined;
    visiting.delete(name);

    const p = pose.get(name) ?? { rot: [0, 0, 0] as V3, pos: [0, 0, 0] as V3 };
    let res: { R: Mat3; t: V3 };
    if (!wp) {
      const R = rotMatXYZ(p.rot);
      const t = sub(add(part.pivot, p.pos), applyMat(R, part.pivot));
      res = { R, t };
    } else if (hasExplicitFK) {
      const Rl = rotMatXYZ(p.rot);
      const tl = sub(add(part.pivot, p.pos), applyMat(Rl, part.pivot));
      res = {
        R: matMul(wp.R, Rl),
        t: add(applyMat(wp.R, tl), wp.t),
      };
    } else {
      const hasTrack = Boolean(clipTracks[name]?.length);
      if (!hasTrack) {
        res = wp;
      } else {
        // Legacy flat-authored track: preserve desired world orientation while orbiting parent joint
        const Rdesired = rotMatXYZ(p.rot);
        const Rl = matMul(transposeMat(wp.R), Rdesired);
        const tl = sub(add(part.pivot, p.pos), applyMat(Rl, part.pivot));
        res = {
          R: matMul(wp.R, Rl),
          t: add(applyMat(wp.R, tl), wp.t),
        };
      }
    }
    modelXform.set(name, res);
    return res;
  };

  const visMemo = new Map<string, boolean>();
  const isPartVisible = (name: string): boolean => {
    const cached = visMemo.get(name);
    if (cached !== undefined) return cached;
    if (pose.get(name)?.visible === false) {
      visMemo.set(name, false);
      return false;
    }
    const parentName = parentOf.get(name);
    const vis = parentName && parentName !== name ? isPartVisible(parentName) : true;
    visMemo.set(name, vis);
    return vis;
  };

  const out: WorldPartTransform[] = [];
  for (const [partName, part] of Object.entries(parts)) {
    const [sx, sy, sz] = part.size;
    if (sx <= 0 || sy <= 0 || sz <= 0) continue;
    if (!isPartVisible(partName)) continue;
    const w = resolveModel(partName);
    const M = matMul(yawMat, w.R);
    const T = applyMat(yawMat, w.t);
    out.push({
      part,
      M,
      T,
      ox0: part.offset[0] + 0.5,
      oy0: part.offset[1] + 0.5,
      oz0: part.offset[2] + 0.5,
    });
  }
  return out;
}

const gammaLutCache = new Map<string, Uint8Array>();
function getGammaLut(gamma: number): Uint8Array | null {
  if (Math.abs(gamma - 1) < 0.005) return null;
  const g = Math.max(0.5, Math.min(2.2, Math.round(gamma * 100) / 100));
  const key = g.toFixed(2);
  const hit = gammaLutCache.get(key);
  if (hit) return hit;
  const inv = 1 / g;
  const lut = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    lut[i] = Math.min(255, Math.max(0, Math.round(Math.pow(i / 255, inv) * 255)));
  }
  gammaLutCache.set(key, lut);
  return lut;
}

/** Alpha-safe 3x3 unsharp sharpen applied to high-res cell canvas right before downsampling. */
function sharpenCanvasBeforeDownsample(ctx: CanvasRenderingContext2D, w: number, h: number, amount = 0.45): void {
  if (w < 3 || h < 3 || amount <= 0) return;
  const img = ctx.getImageData(0, 0, w, h);
  const src = img.data;
  const dst = new Uint8ClampedArray(src);
  const centerW = 1 + 4 * amount;
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = (row + x) * 4;
      const a = src[idx + 3];
      if (a <= 16) continue;
      const iL = idx - 4;
      const iR = idx + 4;
      const iU = idx - w * 4;
      const iD = idx + w * 4;
      const cR = src[idx], cG = src[idx + 1], cB = src[idx + 2];
      // Substitute center color where neighbor is transparent so edges don't get dark halos
      const lR = src[iL + 3] > 64 ? src[iL] : cR, lG = src[iL + 3] > 64 ? src[iL + 1] : cG, lB = src[iL + 3] > 64 ? src[iL + 2] : cB;
      const rR = src[iR + 3] > 64 ? src[iR] : cR, rG = src[iR + 3] > 64 ? src[iR + 1] : cG, rB = src[iR + 3] > 64 ? src[iR + 2] : cB;
      const uR = src[iU + 3] > 64 ? src[iU] : cR, uG = src[iU + 3] > 64 ? src[iU + 1] : cG, uB = src[iU + 3] > 64 ? src[iU + 2] : cB;
      const dR = src[iD + 3] > 64 ? src[iD] : cR, dG = src[iD + 3] > 64 ? src[iD + 1] : cG, dB = src[iD + 3] > 64 ? src[iD + 2] : cB;
      dst[idx] = Math.min(255, Math.max(0, Math.round(cR * centerW - (lR + rR + uR + dR) * amount)));
      dst[idx + 1] = Math.min(255, Math.max(0, Math.round(cG * centerW - (lG + rG + uG + dG) * amount)));
      dst[idx + 2] = Math.min(255, Math.max(0, Math.round(cB * centerW - (lB + rB + uB + dB) * amount)));
    }
  }
  img.data.set(dst);
  ctx.putImageData(img, 0, 0);
}

const shadeCache = new Map<string, string>();
function shadeColor(hex: string, f: number, tone: 'w' | 'n' | 'c' = 'n', gamma = 1.0): string {
  const q = Math.round(f * 36) / 36;
  const gq = Math.round(gamma * 100) / 100;
  const key = `${hex}|${q.toFixed(2)}|${tone}|${gq.toFixed(2)}`;
  const hit = shadeCache.get(key);
  if (hit) return hit;
  const n = parseInt(hex.slice(1), 16);
  const tr = tone === 'w' ? 1.03 : tone === 'c' ? 0.94 : 1.0;
  const tg = tone === 'w' ? 1.01 : tone === 'c' ? 0.97 : 1.0;
  const tb = tone === 'w' ? 0.96 : tone === 'c' ? 1.05 : 1.0;
  let r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * q * tr)));
  let g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * q * tg)));
  let b = Math.min(255, Math.max(0, Math.round((n & 255) * q * tb)));
  const lut = getGammaLut(gq);
  if (lut) {
    r = lut[r];
    g = lut[g];
    b = lut[b];
  }
  const out = `rgb(${r},${g},${b})`;
  if (shadeCache.size > 8000) shadeCache.clear();
  shadeCache.set(key, out);
  return out;
}

/** 2:1 isometric projection matching game worldToIso25D ratio (x-z, (x+z)/2 - y). */
export function projectIso(p: V3): [number, number] {
  return [p[0] - p[2], (p[0] + p[2]) * 0.5 - p[1]];
}

const FACE_DEFS: { n: V3; d: [number, number, number]; u: V3; v: V3; c: V3[]; shade: number }[] = [
  { n: [0, 1, 0], d: [0, 1, 0], u: [1, 0, 0], v: [0, 0, 1], shade: 1.0, c: [[-0.5, 0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
  { n: [0, 0, 1], d: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], shade: 0.8, c: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
  { n: [0, 0, -1], d: [0, 0, -1], u: [1, 0, 0], v: [0, 1, 0], shade: 0.55, c: [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]] },
  { n: [1, 0, 0], d: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1], shade: 0.62, c: [[0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5]] },
  { n: [-1, 0, 0], d: [-1, 0, 0], u: [0, 1, 0], v: [0, 0, 1], shade: 0.9, c: [[-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5]] },
];
// Camera direction (2:1 iso elevation atan(0.5)): closeness = dot(p, V), draw far first.
const VIEW: V3 = [0.6325, 0.4472, 0.6325];
const domeLightsCache = new Map<number, V3[]>();
function getDomeLights(count: number): V3[] {
  const n = Math.max(0, Math.min(16, Math.round(count)));
  const hit = domeLightsCache.get(n);
  if (hit) return hit;
  const arr: V3[] = Array.from({ length: n }, (_, i) => {
    const y = 0.64 + ((i + 0.5) / n) * 0.30;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const phi = i * 2.399963229728653;
    return [r * Math.cos(phi), y, r * Math.sin(phi)] as V3;
  });
  domeLightsCache.set(n, arr);
  return arr;
}

const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const IS_LE = typeof Uint32Array !== 'undefined' && new Uint8Array(new Uint32Array([0x01020304]).buffer)[0] === 4;

// Reusable typed buffers for zero-GC 3D DDA raytracing with 4x4x4 brick skipping, blurred ground shadow & Z-buffer baking
let sharedAoBits = new Uint32Array(65536);
function ensureAoBits(totalBits: number): Uint32Array {
  const words = (totalBits + 31) >>> 5;
  if (sharedAoBits.length < words) {
    sharedAoBits = new Uint32Array(words);
  }
  sharedAoBits.fill(0, 0, words);
  return sharedAoBits;
}

let sharedBrickBits = new Uint32Array(8192);
function ensureBrickBits(totalBricks: number): Uint32Array {
  const words = (totalBricks + 31) >>> 5;
  if (sharedBrickBits.length < words) {
    sharedBrickBits = new Uint32Array(words);
  }
  sharedBrickBits.fill(0, 0, words);
  return sharedBrickBits;
}

function traceOccRayDDA(
  occBits: Uint32Array,
  brickBits: Uint32Array,
  bMinX: number, bMinY: number, bMinZ: number,
  gSx: number, gSy: number, gSz: number,
  gRowStride: number, gLayerStride: number,
  bRowStride: number, bLayerStride: number,
  rx0: number, ry0: number, rz0: number,
  dx: number, dy: number, dz: number,
  maxDist: number,
): boolean {
  const sx = rx0 - bMinX;
  const sy = ry0 - bMinY;
  const sz = rz0 - bMinZ;
  let ix = Math.floor(sx);
  let iy = Math.floor(sy);
  let iz = Math.floor(sz);

  const stepX = dx >= 0 ? 1 : -1;
  const stepY = dy >= 0 ? 1 : -1;
  const stepZ = dz >= 0 ? 1 : -1;
  const invDx = Math.abs(dx) > 1e-6 ? 1 / Math.abs(dx) : 1e9;
  const invDy = Math.abs(dy) > 1e-6 ? 1 / Math.abs(dy) : 1e9;
  const invDz = Math.abs(dz) > 1e-6 ? 1 / Math.abs(dz) : 1e9;
  let tMaxX = dx > 1e-6 ? (ix + 1 - sx) * invDx : dx < -1e-6 ? (sx - ix) * invDx : 1e9;
  let tMaxY = dy > 1e-6 ? (iy + 1 - sy) * invDy : dy < -1e-6 ? (sy - iy) * invDy : 1e9;
  let tMaxZ = dz > 1e-6 ? (iz + 1 - sz) * invDz : dz < -1e-6 ? (sz - iz) * invDz : 1e9;

  let t = 0;
  if (ix < 0 || ix >= gSx || iy < 0 || iy >= gSy || iz < 0 || iz >= gSz) {
    const tx0 = dx > 1e-6 ? (0 - sx) / dx : dx < -1e-6 ? (gSx - sx) / dx : -1e9;
    const tx1 = dx > 1e-6 ? (gSx - sx) / dx : dx < -1e-6 ? (0 - sx) / dx : 1e9;
    const ty0 = dy > 1e-6 ? (0 - sy) / dy : dy < -1e-6 ? (gSy - sy) / dy : -1e9;
    const ty1 = dy > 1e-6 ? (gSy - sy) / dy : dy < -1e-6 ? (0 - sy) / dy : 1e9;
    const tz0 = dz > 1e-6 ? (0 - sz) / dz : dz < -1e-6 ? (gSz - sz) / dz : -1e9;
    const tz1 = dz > 1e-6 ? (gSz - sz) / dz : dz < -1e-6 ? (0 - sz) / dz : 1e9;
    const tEnter = Math.max(0, Math.min(tx0, tx1), Math.min(ty0, ty1), Math.min(tz0, tz1));
    const tExit = Math.min(Math.max(tx0, tx1), Math.max(ty0, ty1), Math.max(tz0, tz1));
    if (tEnter > tExit || tEnter > maxDist) return false;
    t = tEnter + 1e-4;
    ix = Math.floor(sx + dx * t);
    iy = Math.floor(sy + dy * t);
    iz = Math.floor(sz + dz * t);
    tMaxX = dx > 1e-6 ? (ix + 1 - sx) * invDx : dx < -1e-6 ? (sx - ix) * invDx : 1e9;
    tMaxY = dy > 1e-6 ? (iy + 1 - sy) * invDy : dy < -1e-6 ? (sy - iy) * invDy : 1e9;
    tMaxZ = dz > 1e-6 ? (iz + 1 - sz) * invDz : dz < -1e-6 ? (sz - iz) * invDz : 1e9;
  }

  for (let iter = 0; iter < 160 && t <= maxDist; iter++) {
    if (ix < 0 || ix >= gSx || iy < 0 || iy >= gSy || iz < 0 || iz >= gSz) return false;
    const bx = ix >>> 2;
    const by = iy >>> 2;
    const bz = iz >>> 2;
    const kbi = by * bLayerStride + bz * bRowStride + bx;
    if ((brickBits[kbi >>> 5] & (1 << (kbi & 31))) === 0) {
      const bxExit = dx > 1e-6 ? ((bx + 1) * 4 - sx) * invDx : dx < -1e-6 ? (sx - bx * 4) * invDx : 1e9;
      const byExit = dy > 1e-6 ? ((by + 1) * 4 - sy) * invDy : dy < -1e-6 ? (sy - by * 4) * invDy : 1e9;
      const bzExit = dz > 1e-6 ? ((bz + 1) * 4 - sz) * invDz : dz < -1e-6 ? (sz - bz * 4) * invDz : 1e9;
      const nextT = Math.min(bxExit, byExit, bzExit) + 1e-4;
      if (nextT > maxDist) return false;
      t = nextT;
      ix = Math.floor(sx + dx * t);
      iy = Math.floor(sy + dy * t);
      iz = Math.floor(sz + dz * t);
      tMaxX = dx > 1e-6 ? (ix + 1 - sx) * invDx : dx < -1e-6 ? (sx - ix) * invDx : 1e9;
      tMaxY = dy > 1e-6 ? (iy + 1 - sy) * invDy : dy < -1e-6 ? (sy - iy) * invDy : 1e9;
      tMaxZ = dz > 1e-6 ? (iz + 1 - sz) * invDz : dz < -1e-6 ? (sz - iz) * invDz : 1e9;
      continue;
    }

    const bi = iy * gLayerStride + iz * gRowStride + ix;
    if ((occBits[bi >>> 5] & (1 << (bi & 31))) !== 0) return true;

    if (tMaxX < tMaxY) {
      if (tMaxX < tMaxZ) {
        t = tMaxX;
        ix += stepX;
        tMaxX += invDx;
      } else {
        t = tMaxZ;
        iz += stepZ;
        tMaxZ += invDz;
      }
    } else {
      if (tMaxY < tMaxZ) {
        t = tMaxY;
        iy += stepY;
        tMaxY += invDy;
      } else {
        t = tMaxZ;
        iz += stepZ;
        tMaxZ += invDz;
      }
    }
  }
  return false;
}

const ddaHitOut = { t: 0, ix: 0, iy: 0, iz: 0 };

function traceOccRayDDAWithHit(
  occBits: Uint32Array,
  brickBits: Uint32Array,
  bMinX: number, bMinY: number, bMinZ: number,
  gSx: number, gSy: number, gSz: number,
  gRowStride: number, gLayerStride: number,
  bRowStride: number, bLayerStride: number,
  rx0: number, ry0: number, rz0: number,
  dx: number, dy: number, dz: number,
  maxDist: number,
): boolean {
  const sx = rx0 - bMinX;
  const sy = ry0 - bMinY;
  const sz = rz0 - bMinZ;
  let ix = Math.floor(sx);
  let iy = Math.floor(sy);
  let iz = Math.floor(sz);

  const stepX = dx >= 0 ? 1 : -1;
  const stepY = dy >= 0 ? 1 : -1;
  const stepZ = dz >= 0 ? 1 : -1;
  const invDx = Math.abs(dx) > 1e-6 ? 1 / Math.abs(dx) : 1e9;
  const invDy = Math.abs(dy) > 1e-6 ? 1 / Math.abs(dy) : 1e9;
  const invDz = Math.abs(dz) > 1e-6 ? 1 / Math.abs(dz) : 1e9;
  let tMaxX = dx > 1e-6 ? (ix + 1 - sx) * invDx : dx < -1e-6 ? (sx - ix) * invDx : 1e9;
  let tMaxY = dy > 1e-6 ? (iy + 1 - sy) * invDy : dy < -1e-6 ? (sy - iy) * invDy : 1e9;
  let tMaxZ = dz > 1e-6 ? (iz + 1 - sz) * invDz : dz < -1e-6 ? (sz - iz) * invDz : 1e9;

  let t = 0;
  if (ix < 0 || ix >= gSx || iy < 0 || iy >= gSy || iz < 0 || iz >= gSz) {
    const tx0 = dx > 1e-6 ? (0 - sx) / dx : dx < -1e-6 ? (gSx - sx) / dx : -1e9;
    const tx1 = dx > 1e-6 ? (gSx - sx) / dx : dx < -1e-6 ? (0 - sx) / dx : 1e9;
    const ty0 = dy > 1e-6 ? (0 - sy) / dy : dy < -1e-6 ? (gSy - sy) / dy : -1e9;
    const ty1 = dy > 1e-6 ? (gSy - sy) / dy : dy < -1e-6 ? (0 - sy) / dy : 1e9;
    const tz0 = dz > 1e-6 ? (0 - sz) / dz : dz < -1e-6 ? (gSz - sz) / dz : -1e9;
    const tz1 = dz > 1e-6 ? (gSz - sz) / dz : dz < -1e-6 ? (0 - sz) / dz : 1e9;
    const tEnter = Math.max(0, Math.min(tx0, tx1), Math.min(ty0, ty1), Math.min(tz0, tz1));
    const tExit = Math.min(Math.max(tx0, tx1), Math.max(ty0, ty1), Math.max(tz0, tz1));
    if (tEnter > tExit || tEnter > maxDist) return false;
    t = tEnter + 1e-4;
    ix = Math.floor(sx + dx * t);
    iy = Math.floor(sy + dy * t);
    iz = Math.floor(sz + dz * t);
    tMaxX = dx > 1e-6 ? (ix + 1 - sx) * invDx : dx < -1e-6 ? (sx - ix) * invDx : 1e9;
    tMaxY = dy > 1e-6 ? (iy + 1 - sy) * invDy : dy < -1e-6 ? (sy - iy) * invDy : 1e9;
    tMaxZ = dz > 1e-6 ? (iz + 1 - sz) * invDz : dz < -1e-6 ? (sz - iz) * invDz : 1e9;
  }

  for (let iter = 0; iter < 160 && t <= maxDist; iter++) {
    if (ix < 0 || ix >= gSx || iy < 0 || iy >= gSy || iz < 0 || iz >= gSz) return false;
    const bx = ix >>> 2;
    const by = iy >>> 2;
    const bz = iz >>> 2;
    const kbi = by * bLayerStride + bz * bRowStride + bx;
    if ((brickBits[kbi >>> 5] & (1 << (kbi & 31))) === 0) {
      const bxExit = dx > 1e-6 ? ((bx + 1) * 4 - sx) * invDx : dx < -1e-6 ? (sx - bx * 4) * invDx : 1e9;
      const byExit = dy > 1e-6 ? ((by + 1) * 4 - sy) * invDy : dy < -1e-6 ? (sy - by * 4) * invDy : 1e9;
      const bzExit = dz > 1e-6 ? ((bz + 1) * 4 - sz) * invDz : dz < -1e-6 ? (sz - bz * 4) * invDz : 1e9;
      const nextT = Math.min(bxExit, byExit, bzExit) + 1e-4;
      if (nextT > maxDist) return false;
      t = nextT;
      ix = Math.floor(sx + dx * t);
      iy = Math.floor(sy + dy * t);
      iz = Math.floor(sz + dz * t);
      tMaxX = dx > 1e-6 ? (ix + 1 - sx) * invDx : dx < -1e-6 ? (sx - ix) * invDx : 1e9;
      tMaxY = dy > 1e-6 ? (iy + 1 - sy) * invDy : dy < -1e-6 ? (sy - iy) * invDy : 1e9;
      tMaxZ = dz > 1e-6 ? (iz + 1 - sz) * invDz : dz < -1e-6 ? (sz - iz) * invDz : 1e9;
      continue;
    }

    const bi = iy * gLayerStride + iz * gRowStride + ix;
    if ((occBits[bi >>> 5] & (1 << (bi & 31))) !== 0) {
      ddaHitOut.t = t;
      ddaHitOut.ix = ix;
      ddaHitOut.iy = iy;
      ddaHitOut.iz = iz;
      return true;
    }

    if (tMaxX < tMaxY) {
      if (tMaxX < tMaxZ) { t = tMaxX; ix += stepX; tMaxX += invDx; }
      else { t = tMaxZ; iz += stepZ; tMaxZ += invDz; }
    } else {
      if (tMaxY < tMaxZ) { t = tMaxY; iy += stepY; tMaxY += invDy; }
      else { t = tMaxZ; iz += stepZ; tMaxZ += invDz; }
    }
  }
  return false;
}

function columnTopHeightByte(
  occBits: Uint32Array,
  brickBits: Uint32Array,
  bMinY: number,
  gSy: number,
  gRowStride: number,
  gLayerStride: number,
  bRowStride: number,
  bLayerStride: number,
  ix: number,
  iy: number,
  iz: number,
): number {
  const bx = ix >>> 2;
  const bz = iz >>> 2;
  const maxBy = (gSy - 1) >>> 2;
  const minBy = Math.max(0, iy >>> 2);
  for (let by = maxBy; by >= minBy; by--) {
    const kbi = by * bLayerStride + bz * bRowStride + bx;
    if ((brickBits[kbi >>> 5] & (1 << (kbi & 31))) === 0) continue;
    const yEnd = Math.min(gSy - 1, (by << 2) + 3);
    const yStart = by === minBy ? Math.max(0, iy) : (by << 2);
    for (let gy = yEnd; gy >= yStart; gy--) {
      const bi = gy * gLayerStride + iz * gRowStride + ix;
      if ((occBits[bi >>> 5] & (1 << (bi & 31))) !== 0) {
        return Math.max(0, Math.min(255, Math.round(bMinY + gy + 1)));
      }
    }
  }
  return Math.max(0, Math.min(255, Math.round(bMinY + iy + 1)));
}

// ---------------------------------------------------------------- shared bake lighting
// The face-lighting computation below used to exist as two near-identical copies
// (collectVoxelFaces + rasterizeVoxelBakeToCanvas) plus a third copy of the
// ground-shadow finish. All bake paths now share these helpers so a lighting fix
// can no longer land in one copy and silently diverge in the other.
//
// Per-voxel sky-visibility (AO) cache — "1x hitung untuk 8 kamera":
// skyVis depends ONLY on model-space geometry (part pose at timeSec) + aoRays.
// Under a rigid yaw rotation the hemisphere integral above a face does not change,
// so it is computed once in model space (yaw = 0, where model space == world
// space) and reused by all 8 bake cameras. The key sun ray is still traced per
// direction (1 ray/face, cheap, and genuinely direction-dependent because the
// sun is fixed in world space while the model rotates). VoxelCharacter objects
// are treated as immutable after first bake: edits produce a new object
// (applyVoxelPatch deep-copies), matching the existing collapseCharCache and
// previewBakeCacheRef WeakMap precedent in this codebase.

/** 3D occupancy grid (1-voxel bitset + 4x4x4 brick skip bits) for AO / sun rays. */
interface LightingGrid {
  occBits: Uint32Array | null;
  brickBits: Uint32Array | null;
  bMinX: number;
  bMinY: number;
  bMinZ: number;
  gSx: number;
  gSy: number;
  gSz: number;
  gRowStride: number;
  gLayerStride: number;
  bRowStride: number;
  bLayerStride: number;
  wMinX: number;
  wMaxX: number;
  wMinY: number;
  wMaxY: number;
  wMinZ: number;
  wMaxZ: number;
}

/**
 * Tight world-space AABB from part corners + 1-voxel occupancy bitset for
 * cross-part AO & sun-ray self-shadowing. The grid is built from `prepared`
 * transforms, so callers pass the pose they need (yaw = 0 for the model-space
 * skyVis reference pass, the bake yaw for sun rays). Returns occBits null when
 * the grid would exceed 16M voxels (callers then skip all rays, as before).
 */
function buildLightingGrid(
  prepared: WorldPartTransform[],
  isVoxel: (ch: string) => boolean,
): LightingGrid {
  let wMinX = Infinity, wMaxX = -Infinity;
  let wMinY = Infinity, wMaxY = -Infinity;
  let wMinZ = Infinity, wMaxZ = -Infinity;
  for (const { part, M, T, ox0, oy0, oz0 } of prepared) {
    const [sx, sy, sz] = part.size;
    for (const dx of [0, sx - 1]) {
      for (const dy of [0, sy - 1]) {
        for (const dz of [0, sz - 1]) {
          const wx = ox0 + dx, wy = oy0 + dy, wz = oz0 + dz;
          const cx = M[0] * wx + M[1] * wy + M[2] * wz + T[0];
          const cy = M[3] * wx + M[4] * wy + M[5] * wz + T[1];
          const cz = M[6] * wx + M[7] * wy + M[8] * wz + T[2];
          if (cx < wMinX) wMinX = cx; if (cx > wMaxX) wMaxX = cx;
          if (cy < wMinY) wMinY = cy; if (cy > wMaxY) wMaxY = cy;
          if (cz < wMinZ) wMinZ = cz; if (cz > wMaxZ) wMaxZ = cz;
        }
      }
    }
  }
  const bMinX = Math.floor(wMinX) - 2;
  const bMinY = Math.floor(wMinY) - 2;
  const bMinZ = Math.floor(wMinZ) - 2;
  const gSx = Math.max(4, Math.ceil(wMaxX) - bMinX + 3);
  const gSy = Math.max(4, Math.ceil(wMaxY) - bMinY + 3);
  const gSz = Math.max(4, Math.ceil(wMaxZ) - bMinZ + 3);
  const totalGridVoxels = gSx * gSy * gSz;
  const occBits = prepared.length && Number.isFinite(wMinX) && totalGridVoxels <= 16_000_000
    ? ensureAoBits(totalGridVoxels)
    : null;
  const gRowStride = gSx;
  const gLayerStride = gSx * gSz;
  const bSx = (gSx + 3) >>> 2;
  const bSy = (gSy + 3) >>> 2;
  const bSz = (gSz + 3) >>> 2;
  const bRowStride = bSx;
  const bLayerStride = bSx * bSz;
  const brickBits = occBits ? ensureBrickBits(bSx * bSy * bSz) : null;

  if (occBits) {
    for (let pi = 0; pi < prepared.length; pi++) {
      const { part, M, T, ox0, oy0, oz0 } = prepared[pi];
      const [sx, sy, sz] = part.size;
      const layers = part.layers ?? [];
      for (let y = 0; y < sy; y++) {
        const layer = layers[y] ?? '';
        if (!layer) continue;
        const wy = oy0 + y;
        for (let z = 0; z < sz; z++) {
          const rowOff = z * sx;
          const wz = oz0 + z;
          for (let x = 0; x < sx; x++) {
            const ch = layer[rowOff + x];
            if (!isVoxel(ch)) continue;
            const wx = ox0 + x;
            const cx = M[0] * wx + M[1] * wy + M[2] * wz + T[0];
            const cy = M[3] * wx + M[4] * wy + M[5] * wz + T[1];
            const cz = M[6] * wx + M[7] * wy + M[8] * wz + T[2];
            const ix = Math.floor(cx) - bMinX;
            const iy = Math.floor(cy) - bMinY;
            const iz = Math.floor(cz) - bMinZ;
            if (ix >= 0 && ix < gSx && iy >= 0 && iy < gSy && iz >= 0 && iz < gSz) {
              const bi = iy * gLayerStride + iz * gRowStride + ix;
              occBits[bi >>> 5] |= 1 << (bi & 31);
              if (brickBits) {
                const kbi = (iy >>> 2) * bLayerStride + (iz >>> 2) * bRowStride + (ix >>> 2);
                brickBits[kbi >>> 5] |= 1 << (kbi & 31);
              }
            }
          }
        }
      }
    }
  }
  return {
    occBits, brickBits,
    bMinX, bMinY, bMinZ, gSx, gSy, gSz,
    gRowStride, gLayerStride, bRowStride, bLayerStride,
    wMinX, wMaxX, wMinY, wMaxY, wMinZ, wMaxZ,
  };
}

/** World XZ extent of the ground-shadow grid, padded for the sun slant. */
function groundShadowGeometry(
  wMinX: number, wMinZ: number, wMaxX: number, wMaxZ: number, wMaxY: number,
  sun: V3,
): { gBaseX: number; gBaseZ: number; gmW: number; gmD: number } {
  const sunHorizSlope = Math.hypot(sun[0], sun[2]) / Math.max(0.25, sun[1]);
  const gmPad = Math.min(120, Math.max(20, Math.ceil(Math.max(0, wMaxY) * Math.max(0.65, sunHorizSlope)) + 14));
  const gBaseX = Math.floor(wMinX) - gmPad;
  const gBaseZ = Math.floor(wMinZ) - gmPad;
  const gmW = Math.max(8, Math.ceil(wMaxX) - gBaseX + gmPad + 2);
  const gmD = Math.max(8, Math.ceil(wMaxZ) - gBaseZ + gmPad + 2);
  return { gBaseX, gBaseZ, gmW, gmD };
}

/**
 * Raytrace the ground shadow into `groundBuf` (1 sun ray + aoRays sky-dome rays
 * per ground cell — dome lights stay here by design, see Task 1), clear shadow
 * under solid ground voxels (contact AO), and extract the tight alpha map.
 * Returns undefined when there is no shadow to draw. Behaviour is identical
 * to the two inline copies this replaces.
 */
function finishGroundShadowMap(
  grid: LightingGrid,
  groundBuf: Float32Array | null,
  gBaseX: number, gBaseZ: number, gmW: number, gmD: number,
  bs: VoxelBakeSettings,
  encodeHeightData = false,
): GroundShadowMap | undefined {
  if (!groundBuf || !grid.occBits || !grid.brickBits) return undefined;
  const hBufs = encodeHeightData ? ensureShadowHeightBufs(gmW * gmD) : null;
  traceGroundShadowGrid(
    grid.occBits, grid.brickBits,
    grid.bMinX, grid.bMinY, grid.bMinZ, grid.gSx, grid.gSy, grid.gSz,
    grid.gRowStride, grid.gLayerStride, grid.bRowStride, grid.bLayerStride,
    groundBuf, gBaseX, gBaseZ, gmW, gmD, grid.wMaxY, bs,
    hBufs?.topBuf, hBufs?.hitBuf,
  );
  const occBits = grid.occBits;
  const iy0 = 0 - grid.bMinY;
  const iy1 = 1 - grid.bMinY;
  if (iy0 >= 0 && iy1 < grid.gSy) {
    const off0 = iy0 * grid.gLayerStride;
    const off1 = iy1 * grid.gLayerStride;
    for (let gz = 0; gz < gmD; gz++) {
      const iz = gBaseZ + gz - grid.bMinZ;
      if (iz < 1 || iz >= grid.gSz - 1) continue;
      const row = gz * gmW;
      const zOff0 = off0 + iz * grid.gRowStride;
      const zOff1 = off1 + iz * grid.gRowStride;
      for (let gx = 0; gx < gmW; gx++) {
        if (!groundBuf[row + gx]) continue;
        const ix = gBaseX + gx - grid.bMinX;
        if (ix < 1 || ix >= grid.gSx - 1) continue;
        const b0 = zOff0 + ix;
        const b1 = zOff1 + ix;
        if (
          (occBits[b0 >>> 5] & (1 << (b0 & 31))) !== 0 &&
          (occBits[b1 >>> 5] & (1 << (b1 & 31))) !== 0 &&
          (occBits[(b0 - 1) >>> 5] & (1 << ((b0 - 1) & 31))) !== 0 &&
          (occBits[(b0 + 1) >>> 5] & (1 << ((b0 + 1) & 31))) !== 0 &&
          (occBits[(b0 - grid.gRowStride) >>> 5] & (1 << ((b0 - grid.gRowStride) & 31))) !== 0 &&
          (occBits[(b0 + grid.gRowStride) >>> 5] & (1 << ((b0 + grid.gRowStride) & 31))) !== 0
        ) {
          groundBuf[row + gx] = 0;
        }
      }
    }
  }
  // Crisp unblurred voxel ground shadow (no box blur)
  let sMinX = gmW, sMaxX = -1, sMinZ = gmD, sMaxZ = -1;
  const MAX_ALPHA = GROUND_SHADOW_MAX_ALPHA;
  for (let gz = 0; gz < gmD; gz++) {
    const row = gz * gmW;
    for (let gx = 0; gx < gmW; gx++) {
      if (groundBuf[row + gx] * MAX_ALPHA >= 0.012) {
        if (gx < sMinX) sMinX = gx;
        if (gx > sMaxX) sMaxX = gx;
        if (gz < sMinZ) sMinZ = gz;
        if (gz > sMaxZ) sMaxZ = gz;
      }
    }
  }
  if (sMaxX < sMinX || sMaxZ < sMinZ) return undefined;
  const sw = sMaxX - sMinX + 1;
  const sd = sMaxZ - sMinZ + 1;
  const baseX = gBaseX + sMinX;
  const baseZ = gBaseZ + sMinZ;
  const alpha = new Uint8Array(sw * sd);
  const casterTopH = hBufs ? new Uint8Array(sw * sd) : undefined;
  const rayHitH = hBufs ? new Uint8Array(sw * sd) : undefined;
  for (let z = 0; z < sd; z++) {
    const srcRow = (sMinZ + z) * gmW + sMinX;
    const dstRow = z * sw;
    for (let x = 0; x < sw; x++) {
      const v = Math.min(1, groundBuf[srcRow + x]);
      alpha[dstRow + x] = Math.min(255, Math.round(v * MAX_ALPHA * 255));
      if (casterTopH && rayHitH && hBufs) {
        casterTopH[dstRow + x] = hBufs.topBuf[srcRow + x];
        rayHitH[dstRow + x] = hBufs.hitBuf[srcRow + x];
      }
    }
  }
  return { baseX, baseZ, w: sw, d: sd, alpha, casterTopH, rayHitH };
}

/** Per-face lighting result shared by the face-list and rasterizer bake paths. */
interface FaceLight {
  skyVis: number;
  sunVis: number;
  /** Clamped MagicaVoxel-style shade (0.06..1.45) before tone multipliers. */
  shade: number;
  /** 'w' warm sunlit, 'n' neutral, 'c' cool/shadowed. */
  tone: 'w' | 'n' | 'c';
}

interface FaceLightCtx {
  grid: LightingGrid;
  sun: V3;
  bs: VoxelBakeSettings;
}

/**
 * THE single face-lighting computation for all bake paths: sky-dome AO rays +
 * 1 key-sun ray + MagicaVoxel-style shade & tone. Pass `skyVisCached` (from the
 * per-voxel cache) to skip the dome rays; pass undefined to trace them (used
 * by the cache builder itself and as a defensive fallback on cache miss).
 * Pass `traceSun: false` in the model-space reference pass — the sun ray is
 * genuinely direction-dependent and is always traced per bake direction.
 * Writes into `out` (caller-provided scratch) to keep the hot face loop
 * allocation-free. Light-emitting voxels never call this: their colour does
 * not use skyVis/sunVis at all (callers branch on char.lights first).
 */
function computeFaceLight(
  ctx: FaceLightCtx,
  out: FaceLight,
  rx0: number, ry0: number, rz0: number,
  wnY: number,
  activeDomes: V3[],
  nDotSun: number,
  cy: number,
  skyVisCached: number | undefined,
  traceSun: boolean,
): FaceLight {
  const { grid, sun, bs } = ctx;
  let skyVis = 1.0;
  let sunVis = nDotSun > 0.06 ? 1.0 : 0.0;
  if (grid.occBits && grid.brickBits) {
    if (skyVisCached !== undefined) {
      skyVis = skyVisCached;
    } else if (activeDomes.length > 0) {
      let open = 0;
      for (let di = 0; di < activeDomes.length; di++) {
        const dl = activeDomes[di];
        if (
          !traceOccRayDDA(
            grid.occBits, grid.brickBits,
            grid.bMinX, grid.bMinY, grid.bMinZ, grid.gSx, grid.gSy, grid.gSz,
            grid.gRowStride, grid.gLayerStride, grid.bRowStride, grid.bLayerStride,
            rx0, ry0, rz0, dl[0], dl[1], dl[2], 9.0,
          )
        ) {
          open++;
        }
      }
      skyVis = open / activeDomes.length;
    }
    if (traceSun && sunVis > 0 && bs.sunIntensity > 0.01) {
      if (
        traceOccRayDDA(
          grid.occBits, grid.brickBits,
          grid.bMinX, grid.bMinY, grid.bMinZ, grid.gSx, grid.gSy, grid.gSz,
          grid.gRowStride, grid.gLayerStride, grid.bRowStride, grid.bLayerStride,
          rx0, ry0, rz0, sun[0], sun[1], sun[2], 48.0,
        )
      ) {
        sunVis = 0.0;
      }
    }
  }
  const baseGroundBounce = wnY <= 0.45 && cy <= 2.5 ? ((2.5 - Math.max(0, cy)) / 2.5) * 0.06 : 0;
  // MagicaVoxel-style lighting: cool sky-dome ambient + warm directional key sun.
  const ambient = (0.12 + 0.44 * skyVis) * bs.ambientIntensity;
  const sunAdd = (nDotSun > 0 ? (wnY > 0.45 ? 0.44 : 0.50) * nDotSun * sunVis : 0) * bs.sunIntensity;
  const rawShade = ambient * (1 - baseGroundBounce) + sunAdd;
  out.skyVis = skyVis;
  out.sunVis = sunVis;
  out.shade = Math.max(0.06, Math.min(1.45, rawShade));
  out.tone = sunVis < 0.5 || nDotSun <= 0.02 || skyVis < 0.68 ? 'c' : nDotSun > 0.18 ? 'w' : 'n';
  return out;
}

/**
 * Per-(voxel, face) sky visibility in model space (yaw = 0 reference pose).
 * Dense layout: index ((partBase[pi] + voxelIdx) * 5 + faceDefIdx), value
 * round(skyVis * 254); 255 = not computed (face never visited by the builder,
 * e.g. a light voxel — callers fall back to tracing, exactly like before).
 */
interface SkyVisCache {
  data: Uint8Array;
  partBase: number[];
  totalVoxels: number;
}

const skyVisCacheByChar = new WeakMap<VoxelCharacter, Map<string, SkyVisCache>>();
const SKY_VIS_CACHE_MAX_ENTRIES = 32;
const SKY_VIS_CACHE_MAX_VOXELS = 8_000_000;

/** Cache key: geometry is the char object itself (immutable after first bake),
 *  pose is (anim, timeSec), dome set is aoRays. Sun/gamma/sharpen/ambient are
 *  deliberately NOT in the key: skyVis does not depend on them. */
function skyVisCacheKey(anim: string, timeSec: number, aoRays: number): string {
  return `${anim}|${String(timeSec)}|${aoRays}`;
}

function getOrBuildSkyVisCache(
  char: VoxelCharacter,
  anim: string,
  timeSec: number,
  bs: VoxelBakeSettings,
): SkyVisCache | null {
  if (!bs.shareSkyVis) return null; // OFF: skip the cache entirely — dome rays are traced per direction, exactly like before the cache.
  if (bs.aoRays <= 0) return null; // skyVis is uniformly 1.0; no rays needed anywhere.
  let perChar = skyVisCacheByChar.get(char);
  if (!perChar) {
    perChar = new Map<string, SkyVisCache>();
    skyVisCacheByChar.set(char, perChar);
  }
  const key = skyVisCacheKey(anim, timeSec, bs.aoRays);
  const hit = perChar.get(key);
  if (hit) return hit;
  const built = buildSkyVisCache(char, anim, timeSec, bs);
  if (!built) return null;
  if (perChar.size >= SKY_VIS_CACHE_MAX_ENTRIES) {
    const oldest = perChar.keys().next().value;
    if (oldest !== undefined) perChar.delete(oldest);
  }
  perChar.set(key, built);
  return built;
}

/**
 * Reference pass: trace the sky-dome rays ONCE per (pose, aoRays) at yaw = 0,
 * where model space == world space, and store skyVis per (part, voxel, face).
 * All 8 bake directions then reuse these values instead of re-tracing.
 * Visits the same faces the direction passes emit (same adjacency + interior
 * tests, but no camera VIEW filter — every surface face is visible from some
 * direction). Light voxels are skipped: their colour never uses skyVis.
 */
function buildSkyVisCache(
  char: VoxelCharacter,
  anim: string,
  timeSec: number,
  bs: VoxelBakeSettings,
): SkyVisCache | null {
  const prepared = resolveWorldPartTransforms(char, anim, timeSec, 0);
  if (!prepared.length) return null;
  let totalVoxels = 0;
  const partBase: number[] = [];
  for (const { part } of prepared) {
    partBase.push(totalVoxels);
    totalVoxels += part.size[0] * part.size[1] * part.size[2];
  }
  if (totalVoxels <= 0 || totalVoxels > SKY_VIS_CACHE_MAX_VOXELS) return null;
  const validHex: Record<string, boolean> = {};
  for (const [k, hex] of Object.entries(char.palette ?? {})) {
    if (k !== '0' && isHex(hex)) validHex[k] = true;
  }
  const grid = buildLightingGrid(prepared, (ch) => ch !== '' && ch !== '0' && validHex[ch] === true);
  const data = new Uint8Array(totalVoxels * 5);
  data.fill(255);
  if (!grid.occBits || !grid.brickBits) {
    // Grid too large for rays: skyVis is uniformly 1.0 (same as the old code,
    // which skipped all rays without a grid). Store all-ones so callers still
    // skip dome rays for this pose.
    data.fill(254);
    return { data, partBase, totalVoxels };
  }
  const domeLights = getDomeLights(bs.aoRays);
  const sun = getSunVectorFromBake(bs);
  const ctx: FaceLightCtx = { grid, sun, bs };
  const fl: FaceLight = { skyVis: 1, sunVis: 1, shade: 1, tone: 'n' };
  const lightDefs = char.lights;
  for (let pi = 0; pi < prepared.length; pi++) {
    const { part, M, T, ox0, oy0, oz0 } = prepared[pi];
    const [sx, sy, sz] = part.size;
    const layers = part.layers ?? [];
    for (let y = 0; y < sy; y++) {
      const layer = layers[y] ?? '';
      if (!layer) continue;
      const layerDown = y > 0 ? (layers[y - 1] ?? '') : '';
      const layerUp = y < sy - 1 ? (layers[y + 1] ?? '') : '';
      const interiorY = y > 0 && y < sy - 1;
      const wy = oy0 + y;
      for (let z = 0; z < sz; z++) {
        const rowOff = z * sx;
        const interiorYZ = interiorY && z > 0 && z < sz - 1;
        const wz = oz0 + z;
        for (let x = 0; x < sx; x++) {
          const idx = rowOff + x;
          const ch = layer[idx];
          if (!ch || ch === '0' || !validHex[ch]) continue;
          if (lightDefs?.[ch]) continue;
          if (interiorYZ && x > 0 && x < sx - 1) {
            const cL = layer[idx - 1], cR = layer[idx + 1];
            const cB = layer[idx - sx], cF = layer[idx + sx];
            const cD = layerDown[idx], cU = layerUp[idx];
            if (
              cL && cL !== '0' && cR && cR !== '0' &&
              cB && cB !== '0' && cF && cF !== '0' &&
              cD && cD !== '0' && cU && cU !== '0'
            ) continue;
          }
          const wx = ox0 + x;
          const cx = M[0] * wx + M[1] * wy + M[2] * wz + T[0];
          const cy = M[3] * wx + M[4] * wy + M[5] * wz + T[1];
          const cz = M[6] * wx + M[7] * wy + M[8] * wz + T[2];
          const vBase = (partBase[pi] + (y * sz + z) * sx + x) * 5;
          for (let fi = 0; fi < FACE_DEFS.length; fi++) {
            const face = FACE_DEFS[fi];
            const nx = x + face.d[0], ny = y + face.d[1], nz = z + face.d[2];
            if (nx >= 0 && nx < sx && ny >= 0 && ny < sy && nz >= 0 && nz < sz) {
              const adjLayer = face.d[1] === 1 ? layerUp : face.d[1] === -1 ? layerDown : layer;
              const adjCh = adjLayer[nz * sx + nx];
              if (adjCh && adjCh !== '0' && validHex[adjCh]) continue;
            }
            const wn = applyMat(M, face.n);
            const activeDomes = domeLights.filter((dl) => dot3(wn, dl) > 0.06);
            computeFaceLight(
              ctx, fl,
              cx + wn[0] * 1.06, cy + wn[1] * 1.06, cz + wn[2] * 1.06,
              wn[1], activeDomes, dot3(wn, sun), cy, undefined, false,
            );
            data[vBase + fi] = Math.max(0, Math.min(254, Math.round(fl.skyVis * 254)));
          }
        }
      }
    }
  }
  return { data, partBase, totalVoxels };
}

/**
 * Simulate a white ground plane (y = 0.05, normal [0, 1, 0]) under the exact same
 * 6-ray DDA lighting equation as voxel faces, then convert light loss (1 - shade/litRef)
 * directly into shadow alpha.
 */
function traceGroundShadowGrid(
  occBits: Uint32Array,
  brickBits: Uint32Array,
  bMinX: number, bMinY: number, bMinZ: number,
  gSx: number, gSy: number, gSz: number,
  gRowStride: number, gLayerStride: number,
  bRowStride: number, bLayerStride: number,
  groundBuf: Float32Array,
  gBaseX: number, gBaseZ: number,
  gmW: number, gmD: number,
  maxY: number,
  bs: VoxelBakeSettings,
  topHeightBuf?: Uint8Array,
  hitHeightBuf?: Uint8Array,
): void {
  const sun = getSunVectorFromBake(bs);
  const sunMaxDist = Math.max(18, Math.min(125, maxY * (1.25 / Math.max(0.25, sun[1])) + 6));
  const domeLights = getDomeLights(bs.aoRays);
  const domeLen = domeLights.length;
  const ambMul = bs.ambientIntensity;
  const sunMul = bs.sunIntensity;
  const sunTerm = 0.44 * sun[1] * sunMul;
  const litRef = Math.max(0.05, (0.12 + 0.44) * ambMul + sunTerm); // brightness of unoccluded white ground
  const invGamma = Math.abs(bs.gamma - 1) >= 0.005 ? 1 / Math.max(0.5, Math.min(2.2, bs.gamma)) : 1;
  const trackHeights = Boolean(topHeightBuf && hitHeightBuf);
  for (let gz = 0; gz < gmD; gz++) {
    const wz = gBaseZ + gz + 0.5;
    const row = gz * gmW;
    for (let gx = 0; gx < gmW; gx++) {
      const wx = gBaseX + gx + 0.5;
      const sunHit = sunMul > 0.01 && (
        trackHeights
          ? traceOccRayDDAWithHit(
              occBits, brickBits,
              bMinX, bMinY, bMinZ, gSx, gSy, gSz,
              gRowStride, gLayerStride, bRowStride, bLayerStride,
              wx, 0.05, wz, sun[0], sun[1], sun[2], sunMaxDist,
            )
          : traceOccRayDDA(
              occBits, brickBits,
              bMinX, bMinY, bMinZ, gSx, gSy, gSz,
              gRowStride, gLayerStride, bRowStride, bLayerStride,
              wx, 0.05, wz, sun[0], sun[1], sun[2], sunMaxDist,
            )
      );
      let topH = 0;
      let hitH = 0;
      if (trackHeights && sunHit) {
        topH = columnTopHeightByte(
          occBits, brickBits, bMinY, gSy, gRowStride, gLayerStride, bRowStride, bLayerStride,
          ddaHitOut.ix, ddaHitOut.iy, ddaHitOut.iz,
        );
        hitH = Math.max(0, Math.min(255, Math.round(0.05 + sun[1] * ddaHitOut.t)));
      }
      let skyVis = 1.0;
      if (domeLen > 0) {
        let open = 0;
        for (let di = 0; di < domeLen; di++) {
          const dl = domeLights[di];
          const aoHit = trackHeights && !sunHit
            ? traceOccRayDDAWithHit(
                occBits, brickBits,
                bMinX, bMinY, bMinZ, gSx, gSy, gSz,
                gRowStride, gLayerStride, bRowStride, bLayerStride,
                wx, 0.05, wz, dl[0], dl[1], dl[2], 9.0,
              )
            : traceOccRayDDA(
                occBits, brickBits,
                bMinX, bMinY, bMinZ, gSx, gSy, gSz,
                gRowStride, gLayerStride, bRowStride, bLayerStride,
                wx, 0.05, wz, dl[0], dl[1], dl[2], 9.0,
              );
          if (!aoHit) {
            open++;
          } else if (trackHeights && !sunHit) {
            const aoTop = columnTopHeightByte(
              occBits, brickBits, bMinY, gSy, gRowStride, gLayerStride, bRowStride, bLayerStride,
              ddaHitOut.ix, ddaHitOut.iy, ddaHitOut.iz,
            );
            if (aoTop > topH) topH = aoTop;
            const aoHitH = Math.max(0, Math.min(255, Math.round(0.05 + dl[1] * ddaHitOut.t)));
            if (aoHitH > hitH) hitH = aoHitH;
          }
        }
        skyVis = open / domeLen;
      }
      const sunVis = sunHit ? 0.0 : 1.0;
      const whiteGroundShade = (0.12 + 0.44 * skyVis) * ambMul + sunTerm * sunVis;
      const linearRatio = Math.max(0, Math.min(1, whiteGroundShade / litRef));
      const curvedRatio = invGamma !== 1 ? Math.pow(linearRatio, invGamma) : linearRatio;
      const shadowAlpha = Math.max(0, Math.min(1, 1 - curvedRatio));
      if (shadowAlpha > 0.004) {
        groundBuf[row + gx] = shadowAlpha;
        if (topHeightBuf && hitHeightBuf) {
          topHeightBuf[row + gx] = topH;
          hitHeightBuf[row + gx] = hitH;
        }
      }
    }
  }
}

let sharedShadowA = new Float32Array(65536);
let sharedShadowB = new Float32Array(65536);
let sharedShadowTopH = new Uint8Array(65536);
let sharedShadowHitH = new Uint8Array(65536);
function ensureShadowBufs(cells: number): { buf: Float32Array; tmp: Float32Array } {
  if (sharedShadowA.length < cells) {
    sharedShadowA = new Float32Array(cells);
    sharedShadowB = new Float32Array(cells);
  }
  sharedShadowA.fill(0, 0, cells);
  return { buf: sharedShadowA, tmp: sharedShadowB };
}
function ensureShadowHeightBufs(cells: number): { topBuf: Uint8Array; hitBuf: Uint8Array } {
  if (sharedShadowTopH.length < cells) {
    sharedShadowTopH = new Uint8Array(cells);
    sharedShadowHitH = new Uint8Array(cells);
  }
  sharedShadowTopH.fill(0, 0, cells);
  sharedShadowHitH.fill(0, 0, cells);
  return { topBuf: sharedShadowTopH, hitBuf: sharedShadowHitH };
}

let sharedZBuf = new Float32Array(65536);
let sharedRgbaBuf = new Uint32Array(65536);
function ensureRasterBufs(pixels: number): { zBuf: Float32Array; rgba32: Uint32Array } {
  if (sharedZBuf.length < pixels) {
    sharedZBuf = new Float32Array(pixels);
    sharedRgbaBuf = new Uint32Array(pixels);
  }
  sharedZBuf.fill(-1e9, 0, pixels);
  sharedRgbaBuf.fill(0, 0, pixels);
  return { zBuf: sharedZBuf, rgba32: sharedRgbaBuf };
}

function boxBlur1DPass(src: Float32Array, tmp: Float32Array, w: number, d: number, r: number): void {
  const inv = 1 / (r * 2 + 1);
  for (let z = 0; z < d; z++) {
    const row = z * w;
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      sum += k >= 0 && k < w ? src[row + k] : 0;
    }
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum * inv;
      const remX = x - r;
      const addX = x + r + 1;
      if (remX >= 0) sum -= src[row + remX];
      if (addX < w) sum += src[row + addX];
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      sum += k >= 0 && k < d ? tmp[k * w + x] : 0;
    }
    for (let z = 0; z < d; z++) {
      src[z * w + x] = sum * inv;
      const remZ = z - r;
      const addZ = z + r + 1;
      if (remZ >= 0) sum -= tmp[remZ * w + x];
      if (addZ < d) sum += tmp[addZ * w + x];
    }
  }
}

let previewShadowMask: HTMLCanvasElement | undefined;
function getPreviewShadowMask(w: number, h: number): HTMLCanvasElement | undefined {
  if (typeof document === 'undefined') return undefined;
  if (!previewShadowMask) previewShadowMask = document.createElement('canvas');
  if (previewShadowMask.width < w) previewShadowMask.width = w;
  if (previewShadowMask.height < h) previewShadowMask.height = h;
  return previewShadowMask;
}

let sharedVoxCanvas: HTMLCanvasElement | undefined;
function getVoxScratchCanvas(w: number, h: number): HTMLCanvasElement | undefined {
  if (typeof document === 'undefined') return undefined;
  if (!sharedVoxCanvas) sharedVoxCanvas = document.createElement('canvas');
  if (sharedVoxCanvas.width < w) sharedVoxCanvas.width = w;
  if (sharedVoxCanvas.height < h) sharedVoxCanvas.height = h;
  return sharedVoxCanvas;
}

export interface VoxelRenderOpts {
  yawDeg: number;
  anim: string;
  timeSec: number;
  width: number;
  height: number;
  background?: string | null;
  shadow?: boolean;
  outline?: boolean;
  /** Exact px-per-voxel-unit scale (native 1:1 bake). Default: fit-to-canvas. */
  fixedScale?: number;
  /** Screen position of unit ground origin (0,0) when fixedScale is set. */
  fixedOrigin?: [number, number];
  /** Optional global lighting, quality, gamma & sharpen settings. */
  bakeSettings?: Partial<VoxelBakeSettings>;
}

/**
 * Soft ground-shadow darkness (peak alpha ÷ 255). Calibrated to match the
 * 6-light voxel shading model (0.75 sky-dome ambient + 0.25 key sun):
 * cast sun shadow darkens ~27%, tight contact AO darkens up to ~44%, so
 * ground shadows harmonize with voxel self-shadowing instead of crushing to black.
 */
const GROUND_SHADOW_MAX_ALPHA = 1.0;

export interface GroundShadowMap {
  baseX: number;
  baseZ: number;
  w: number;
  d: number;
  alpha: Uint8Array;
  casterTopH?: Uint8Array;
  rayHitH?: Uint8Array;
}

export interface VoxelFace { pts: [number, number][]; depth: number; color: string }
export interface VoxelBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  faces: VoxelFace[];
  /** Single 2-pass blurred soft ground shadow grid (0..~204/255 alpha, subtle & smooth). */
  groundShadow?: GroundShadowMap;
}

/** Collect iso-projected faces in unit space (1 unit = 1 voxel) with baked 3D AO & directional sun shadows. */
export function collectVoxelFaces(
  char: VoxelCharacter,
  yawDeg: number,
  anim: string,
  timeSec: number,
  collectOpts?: { collectGroundShadow?: boolean; frameIdx?: number; bakeSettings?: Partial<VoxelBakeSettings> },
): VoxelBounds {
  const frameIdx = collectOpts?.frameIdx ?? 0;
  const bs = normalizeVoxelBakeSettings(collectOpts?.bakeSettings);
  const domeLights = getDomeLights(bs.aoRays);
  const lightDefs = char.lights;
  const faces: VoxelFace[] = [];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;

  const validHex: Record<string, string> = {};
  for (const [k, hex] of Object.entries(char.palette ?? {})) {
    if (k !== '0' && isHex(hex)) validHex[k] = hex;
  }

  const prepared = resolveWorldPartTransforms(char, anim, timeSec, yawDeg);
  if (!prepared.length) {
    return { faces, minX, maxX, minY, maxY };
  }

  // Sky-dome AO for this pose, computed once in model space and shared by all
  // 8 bake cameras (null when shareSkyVis is off, aoRays is 0, or the pose is too large to cache).
  // NOTE: this MUST run BEFORE buildLightingGrid below. Both grids share the
  // module-level occupancy buffers (ensureAoBits/ensureBrickBits), so building
  // the reference grid here would refill — and destroy — the direction grid
  // if it were built first. Order: reference grid (built + fully consumed
  // inside the cache build), then the direction grid.
  const skyCache = getOrBuildSkyVisCache(char, anim, timeSec, bs);

  // Shared 3D occupancy grid (tight AABB + 1-voxel bitset) for cross-part AO
  // & sun-ray self-shadowing.
  const grid = buildLightingGrid(prepared, (ch) => ch !== '' && ch !== '0' && validHex[ch] !== undefined);

  if (!Number.isFinite(grid.wMinX)) {
    return { faces, minX, maxX, minY, maxY };
  }

  const sun = getSunVectorFromBake(bs);
  const wantGroundShadow = Boolean(collectOpts?.collectGroundShadow);
  const { gBaseX, gBaseZ, gmW, gmD } = groundShadowGeometry(grid.wMinX, grid.wMinZ, grid.wMaxX, grid.wMaxZ, grid.wMaxY, sun);
  const shadowBufs = wantGroundShadow && gmW * gmD <= 2_500_000 ? ensureShadowBufs(gmW * gmD) : null;
  const groundBuf = shadowBufs?.buf ?? null;

  const lightCtx: FaceLightCtx = { grid, sun, bs };
  const fl: FaceLight = { skyVis: 1, sunVis: 1, shade: 1, tone: 'n' };

  for (let pi = 0; pi < prepared.length; pi++) {
    const { part, M, T, ox0, oy0, oz0 } = prepared[pi];
    const [sx, sy, sz] = part.size;

    const vis = FACE_DEFS.flatMap((face, faceIdx) => {
      const wn = applyMat(M, face.n);
      const nDot = dot3(wn, VIEW);
      if (nDot <= 0.01) return [];
      const wu = applyMat(M, face.u);
      const wv = applyMat(M, face.v);
      const cOff = face.c.map((c) => projectIso(applyMat(M, c))) as [number, number][];
      const nDotSun = dot3(wn, sun);
      const activeDomes = domeLights.filter((dl) => dot3(wn, dl) > 0.06);
      return [{ d: face.d, faceIdx, wn, wu, wv, nDotSun, activeDomes, depthBias: nDot * 0.5, cOff }];
    });
    if (!vis.length) continue;

    const layers = part.layers ?? [];
    for (let y = 0; y < sy; y++) {
      const layer = layers[y] ?? '';
      if (!layer) continue;
      const layerDown = y > 0 ? (layers[y - 1] ?? '') : '';
      const layerUp = y < sy - 1 ? (layers[y + 1] ?? '') : '';
      const interiorY = y > 0 && y < sy - 1;
      const wy = oy0 + y;

      for (let z = 0; z < sz; z++) {
        const rowOff = z * sx;
        const interiorYZ = interiorY && z > 0 && z < sz - 1;
        const wz = oz0 + z;

        for (let x = 0; x < sx; x++) {
          const idx = rowOff + x;
          const ch = layer[idx];
          if (!ch || ch === '0' || !validHex[ch]) continue;
          // Fast full-interior skip (buried interior voxels don't need lighting or ground projection)
          if (interiorYZ && x > 0 && x < sx - 1) {
            const cL = layer[idx - 1], cR = layer[idx + 1];
            const cB = layer[idx - sx], cF = layer[idx + sx];
            const cD = layerDown[idx], cU = layerUp[idx];
            if (
              cL && cL !== '0' && cR && cR !== '0' &&
              cB && cB !== '0' && cF && cF !== '0' &&
              cD && cD !== '0' && cU && cU !== '0'
            ) continue;
          }

          const wx = ox0 + x;
          const cx = M[0] * wx + M[1] * wy + M[2] * wz + T[0];
          const cy = M[3] * wx + M[4] * wy + M[5] * wz + T[1];
          const cz = M[6] * wx + M[7] * wy + M[8] * wz + T[2];

          const px = cx - cz;
          const py = (cx + cz) * 0.5 - cy;
          const baseDepth = cx * VIEW[0] + cy * VIEW[1] + cz * VIEW[2];

          for (let fi = 0; fi < vis.length; fi++) {
            const vf = vis[fi];
            const nx = x + vf.d[0], ny = y + vf.d[1], nz = z + vf.d[2];
            if (nx >= 0 && nx < sx && ny >= 0 && ny < sy && nz >= 0 && nz < sz) {
              const adjLayer = vf.d[1] === 1 ? layerUp : vf.d[1] === -1 ? layerDown : layer;
              const adjCh = adjLayer[nz * sx + nx];
              if (adjCh && adjCh !== '0' && validHex[adjCh]) continue;
            }

            const light = lightDefs?.[ch];
            let faceColor: string;
            if (light) {
              const isOn = !light.blink || (frameIdx % (light.blink[0] + light.blink[1])) < light.blink[0];
              faceColor = isOn
                ? shadeColor(validHex[ch], light.glow ?? 1.45, 'w', bs.gamma)
                : shadeColor(validHex[ch], 0.22, 'c', bs.gamma);
            } else {
              // Sky-dome AO from the per-voxel cache (computed once in model
              // space, shared by all 8 cameras); only the key-sun ray is
              // traced per direction. On cache miss the dome rays are traced
              // here exactly as before (defensive fallback).
              let skyVisCached: number | undefined;
              if (skyCache) {
                const v = skyCache.data[(skyCache.partBase[pi] + (y * sz + z) * sx + x) * 5 + vf.faceIdx];
                if (v !== 255) skyVisCached = v / 254;
              }
              computeFaceLight(
                lightCtx, fl,
                cx + vf.wn[0] * 1.06, cy + vf.wn[1] * 1.06, cz + vf.wn[2] * 1.06,
                vf.wn[1], vf.activeDomes, vf.nDotSun, cy, skyVisCached, true,
              );
              faceColor = shadeColor(validHex[ch], fl.shade, fl.tone, bs.gamma);
            }

            const co = vf.cOff;
            const p0x = px + co[0][0], p0y = py + co[0][1];
            const p1x = px + co[1][0], p1y = py + co[1][1];
            const p2x = px + co[2][0], p2y = py + co[2][1];
            const p3x = px + co[3][0], p3y = py + co[3][1];
            if (p0x < minX) minX = p0x; if (p0x > maxX) maxX = p0x;
            if (p1x < minX) minX = p1x; if (p1x > maxX) maxX = p1x;
            if (p2x < minX) minX = p2x; if (p2x > maxX) maxX = p2x;
            if (p3x < minX) minX = p3x; if (p3x > maxX) maxX = p3x;
            if (p0y < minY) minY = p0y; if (p0y > maxY) maxY = p0y;
            if (p1y < minY) minY = p1y; if (p1y > maxY) maxY = p1y;
            if (p2y < minY) minY = p2y; if (p2y > maxY) maxY = p2y;
            if (p3y < minY) minY = p3y; if (p3y > maxY) maxY = p3y;
            faces.push({
              pts: [[p0x, p0y], [p1x, p1y], [p2x, p2y], [p3x, p3y]],
              depth: baseDepth + vf.depthBias,
              color: faceColor,
            });
          }
        }
      }
    }
  }

  // Raytrace ground shadow & contact AO (1 sun ray + 5 sky-dome rays per ground cell)
  let groundShadow: GroundShadowMap | undefined;
  if (groundBuf && shadowBufs) {
    groundShadow = finishGroundShadowMap(grid, groundBuf, gBaseX, gBaseZ, gmW, gmD, bs);
    if (groundShadow) {
      // Extend the face bounds with the shadow extents (alpha >= 3 only).
      for (let z = 0; z < groundShadow.d; z++) {
        const wz = groundShadow.baseZ + z;
        for (let x = 0; x < groundShadow.w; x++) {
          if (groundShadow.alpha[z * groundShadow.w + x] >= 3) {
            const wx = groundShadow.baseX + x;
            const spx = wx - wz;
            const spy = (wx + wz) * 0.5;
            if (spx - 1.2 < minX) minX = spx - 1.2;
            if (spx + 1.2 > maxX) maxX = spx + 1.2;
            if (spy - 0.7 < minY) minY = spy - 0.7;
            if (spy + 0.7 > maxY) maxY = spy + 0.7;
          }
        }
      }
    }
  }

  return { faces, minX, maxX, minY, maxY, groundShadow };
}

export function measureVoxelBounds(
  char: VoxelCharacter,
  yawDeg: number,
  anim: string,
  timeSec: number,
  wantGroundShadow = false,
  bakeSettings?: Partial<VoxelBakeSettings>,
): { minX: number; maxX: number; minY: number; maxY: number } {
  return measureFastBakeBounds(char, yawDeg, anim, timeSec, wantGroundShadow, bakeSettings);
}

function drawBlurredGroundShadow(
  ctx: CanvasRenderingContext2D,
  gs: GroundShadowMap,
  shadowMaskCanvas: HTMLCanvasElement,
  s: number,
  originX: number,
  groundY: number,
  gamma = 1.0,
  encodeHeightData = false,
): void {
  if (shadowMaskCanvas.width < gs.w) shadowMaskCanvas.width = gs.w;
  if (shadowMaskCanvas.height < gs.d) shadowMaskCanvas.height = gs.d;
  const smCtx = shadowMaskCanvas.getContext('2d');
  if (!smCtx) return;
  const imgData = smCtx.createImageData(gs.w, gs.d);
  const data = imgData.data;
  const src = gs.alpha;
  if (encodeHeightData && gs.casterTopH && gs.rayHitH) {
    const topH = gs.casterTopH;
    const hitH = gs.rayHitH;
    for (let i = 0, j = 0; i < src.length; i++, j += 4) {
      const a = src[i];
      if (a > 0) {
        data[j] = a;
        data[j + 1] = topH[i];
        data[j + 2] = hitH[i];
        data[j + 3] = 255;
      }
    }
  } else {
    const gammaLut = getGammaLut(gamma);
    const sr = gammaLut ? gammaLut[18] : 18;
    const sg = gammaLut ? gammaLut[22] : 22;
    const sb = gammaLut ? gammaLut[32] : 32;
    for (let i = 0, j = 0; i < src.length; i++, j += 4) {
      data[j] = sr;
      data[j + 1] = sg;
      data[j + 2] = sb;
      data[j + 3] = src[i];
    }
  }
  smCtx.putImageData(imgData, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.transform(
    s,
    0.5 * s,
    -s,
    0.5 * s,
    originX + (gs.baseX - gs.baseZ) * s,
    groundY + (gs.baseX + gs.baseZ - 1) * 0.5 * s,
  );
  ctx.drawImage(shadowMaskCanvas, 0, 0, gs.w, gs.d, 0, 0, gs.w, gs.d);
  ctx.restore();
}

function renderVoxelFromBounds(
  ctx: CanvasRenderingContext2D,
  bounds: VoxelBounds,
  opts: VoxelRenderOpts,
  shadowMaskCanvas?: HTMLCanvasElement,
): void {
  const { width: W, height: H } = opts;
  ctx.clearRect(0, 0, W, H);
  if (opts.background) { ctx.fillStyle = opts.background; ctx.fillRect(0, 0, W, H); }
  const { faces, minX, maxX, minY, maxY, groundShadow } = bounds;
  if (!faces.length) return;

  const bw = Math.max(0.001, maxX - minX), bh = Math.max(0.001, maxY - minY);
  let s: number, originX: number, groundY: number;
  if (opts.fixedScale) {
    s = opts.fixedScale;
    originX = opts.fixedOrigin?.[0] ?? W / 2;
    groundY = opts.fixedOrigin?.[1] ?? H / 2;
  } else {
    const pad = Math.max(2, Math.min(W, H) * 0.04);
    s = Math.min((W - pad * 2) / bw, (H - pad * 2) / bh);
    originX = (W - bw * s) * 0.5 - minX * s;
    groundY = H - pad - maxY * s;
  }

  if (groundShadow && shadowMaskCanvas) {
    drawBlurredGroundShadow(ctx, groundShadow, shadowMaskCanvas, s, originX, groundY, opts.bakeSettings?.gamma ?? 1.0);
  } else if (opts.shadow) {
    ctx.fillStyle = 'rgba(12,10,8,0.28)';
    ctx.beginPath();
    ctx.ellipse(originX, groundY + Math.max(0, maxY) * s * 0.12, bw * s * 0.30, bw * s * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  faces.sort((a, b) => a.depth - b.depth);
  const seamFix = !opts.outline && s >= 1.15;
  ctx.lineJoin = 'round';
  ctx.lineWidth = opts.outline ? Math.max(0.4, s * 0.03) : Math.min(0.55, Math.max(0.28, s * 0.045));
  for (let i = 0; i < faces.length; i++) {
    const face = faces[i];
    const pts = face.pts;
    ctx.fillStyle = face.color;
    ctx.beginPath();
    ctx.moveTo(originX + pts[0][0] * s, groundY + pts[0][1] * s);
    for (let k = 1; k < pts.length; k++) ctx.lineTo(originX + pts[k][0] * s, groundY + pts[k][1] * s);
    ctx.closePath();
    ctx.fill();
    if (opts.outline) {
      ctx.strokeStyle = 'rgba(24,14,8,0.20)';
      ctx.stroke();
    } else if (seamFix) {
      ctx.strokeStyle = face.color;
      ctx.stroke();
    }
  }
}

let previewFastCanvas: HTMLCanvasElement | null = null;

export function renderVoxel(ctx: CanvasRenderingContext2D, char: VoxelCharacter, opts: VoxelRenderOpts): void {
  const wantShadow = Boolean(opts.shadow);
  const bs = normalizeVoxelBakeSettings(opts.bakeSettings);
  if (!opts.outline && typeof document !== 'undefined') {
    const W = opts.width;
    const H = opts.height;
    const rw = Math.min(240, W);
    const rh = Math.min(240, H);
    const ratio = rw / Math.max(1, W);
    let s = opts.fixedScale;
    let originX = opts.fixedOrigin?.[0];
    let groundY = opts.fixedOrigin?.[1];
    if (s === undefined || originX === undefined || groundY === undefined) {
      const b = measureFastBakeBounds(char, opts.yawDeg, opts.anim, opts.timeSec, wantShadow, bs);
      const bw = Math.max(0.001, b.maxX - b.minX);
      const bh = Math.max(0.001, b.maxY - b.minY);
      const pad = Math.max(2, Math.min(W, H) * 0.04);
      s = Math.min((W - pad * 2) / bw, (H - pad * 2) / bh);
      originX = (W - bw * s) * 0.5 - b.minX * s;
      groundY = H - pad - b.maxY * s;
    }
    if (!previewFastCanvas) previewFastCanvas = document.createElement('canvas');
    if (previewFastCanvas.width !== rw || previewFastCanvas.height !== rh) {
      previewFastCanvas.width = rw;
      previewFastCanvas.height = rh;
    }
    const fctx = previewFastCanvas.getContext('2d');
    if (fctx) {
      const mask = wantShadow ? getPreviewShadowMask(rw, rh) : undefined;
      rasterizeVoxelBakeToCanvas(
        fctx,
        char,
        opts.yawDeg,
        opts.anim,
        opts.timeSec,
        rw,
        rh,
        s * ratio,
        originX * ratio,
        groundY * ratio,
        mask,
        0,
        bs,
      );
      if (bs.sharpen) sharpenCanvasBeforeDownsample(fctx, rw, rh, 0.35);
      ctx.clearRect(0, 0, W, H);
      if (opts.background) {
        ctx.fillStyle = opts.background;
        ctx.fillRect(0, 0, W, H);
      }
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(previewFastCanvas, 0, 0, rw, rh, 0, 0, W, H);
      ctx.restore();
      return;
    }
  }
  const bounds = collectVoxelFaces(char, opts.yawDeg, opts.anim, opts.timeSec, {
    collectGroundShadow: wantShadow,
    bakeSettings: bs,
  });
  const mask = wantShadow ? getPreviewShadowMask(opts.width, opts.height) : undefined;
  renderVoxelFromBounds(ctx, bounds, opts, mask);
}

/**
 * Fast Z-buffered direct rasterizer used by baking — avoids allocating millions of JS face objects,
 * avoids faces.sort(), avoids millions of Canvas2D fill()/stroke() calls, and composites one
 * 2-pass blurred ground shadow in a single drawImage call.
 */
function measureFastBakeBounds(
  char: VoxelCharacter,
  yawDeg: number,
  anim: string,
  timeSec: number,
  wantGroundShadow: boolean,
  bakeSettings?: Partial<VoxelBakeSettings>,
): { minX: number; maxX: number; minY: number; maxY: number } {
  const bs = normalizeVoxelBakeSettings(bakeSettings);
  const sun = getSunVectorFromBake(bs);
  const sunStepX = -(sun[0] / Math.max(0.25, sun[1]));
  const sunStepZ = -(sun[2] / Math.max(0.25, sun[1]));
  const validHex: Record<string, boolean> = {};
  for (const [k, hex] of Object.entries(char.palette ?? {})) {
    if (k !== '0' && isHex(hex)) validHex[k] = true;
  }
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  let wMinX = Infinity, wMaxX = -Infinity, wMinZ = Infinity, wMaxZ = -Infinity;
  let shMinX = Infinity, shMaxX = -Infinity, shMinZ = Infinity, shMaxZ = -Infinity;

  const prepared = resolveWorldPartTransforms(char, anim, timeSec, yawDeg);
  for (const { part, M, T, ox0, oy0, oz0 } of prepared) {
    const [sx, sy, sz] = part.size;
    const cOff = FACE_DEFS.flatMap((face) => {
      if (dot3(applyMat(M, face.n), VIEW) <= 0.01) return [];
      return face.c.map((c) => projectIso(applyMat(M, c)));
    });
    let rMinX = 0, rMaxX = 0, rMinY = 0, rMaxY = 0;
    for (let k = 0; k < cOff.length; k++) {
      if (cOff[k][0] < rMinX) rMinX = cOff[k][0];
      if (cOff[k][0] > rMaxX) rMaxX = cOff[k][0];
      if (cOff[k][1] < rMinY) rMinY = cOff[k][1];
      if (cOff[k][1] > rMaxY) rMaxY = cOff[k][1];
    }
    const layers = part.layers ?? [];
    for (let y = 0; y < sy; y++) {
      const layer = layers[y] ?? '';
      if (!layer) continue;
      const layerDown = y > 0 ? (layers[y - 1] ?? '') : '';
      const layerUp = y < sy - 1 ? (layers[y + 1] ?? '') : '';
      const intY = y > 0 && y < sy - 1;
      const wy = oy0 + y;
      for (let z = 0; z < sz; z++) {
        const rowOff = z * sx;
        const intYZ = intY && z > 0 && z < sz - 1;
        const wz = oz0 + z;
        for (let x = 0; x < sx; x++) {
          const idx = rowOff + x;
          const ch = layer[idx];
          if (!ch || !validHex[ch]) continue;
          if (intYZ && x > 0 && x < sx - 1) {
            const cL = layer[idx - 1], cR = layer[idx + 1];
            const cB = layer[idx - sx], cF = layer[idx + sx];
            const cD = layerDown[idx], cU = layerUp[idx];
            if (cL && cL !== '0' && cR && cR !== '0' && cB && cB !== '0' && cF && cF !== '0' && cD && cD !== '0' && cU && cU !== '0') continue;
          }
          const wx = ox0 + x;
          const cx = M[0] * wx + M[1] * wy + M[2] * wz + T[0];
          const cy = M[3] * wx + M[4] * wy + M[5] * wz + T[1];
          const cz = M[6] * wx + M[7] * wy + M[8] * wz + T[2];
          if (cx < wMinX) wMinX = cx; if (cx > wMaxX) wMaxX = cx;
          if (cz < wMinZ) wMinZ = cz; if (cz > wMaxZ) wMaxZ = cz;
          if (wantGroundShadow && cy >= 0.3) {
            const reach = cy < 88 ? cy : 88;
            const sGx = cx + reach * sunStepX;
            const sGz = cz + reach * sunStepZ;
            if (sGx < shMinX) shMinX = sGx; if (sGx > shMaxX) shMaxX = sGx;
            if (sGz < shMinZ) shMinZ = sGz; if (sGz > shMaxZ) shMaxZ = sGz;
            if (cy <= 32) {
              if (cx < shMinX) shMinX = cx; if (cx > shMaxX) shMaxX = cx;
              if (cz < shMinZ) shMinZ = cz; if (cz > shMaxZ) shMaxZ = cz;
            }
          }
          const px = cx - cz;
          const py = (cx + cz) * 0.5 - cy;
          if (px + rMinX < minX) minX = px + rMinX;
          if (px + rMaxX > maxX) maxX = px + rMaxX;
          if (py + rMinY < minY) minY = py + rMinY;
          if (py + rMaxY > maxY) maxY = py + rMaxY;
        }
      }
    }
  }

  if (wantGroundShadow && Number.isFinite(shMinX)) {
    const blurPad = 2;
    const x0 = Math.floor(shMinX) - blurPad;
    const x1 = Math.ceil(shMaxX) + blurPad;
    const z0 = Math.floor(shMinZ) - blurPad;
    const z1 = Math.ceil(shMaxZ) + blurPad;
    for (const wx of [x0, x1]) {
      for (const wz of [z0, z1]) {
        const spx = wx - wz;
        const spy = (wx + wz) * 0.5;
        if (spx - 1.1 < minX) minX = spx - 1.1;
        if (spx + 1.1 > maxX) maxX = spx + 1.1;
        if (spy - 0.6 < minY) minY = spy - 0.6;
        if (spy + 0.6 > maxY) maxY = spy + 0.6;
      }
    }
  }

  return { minX, maxX, minY, maxY };
}

function rasterizeVoxelBakeToCanvas(
  ctx: CanvasRenderingContext2D,
  char: VoxelCharacter,
  yawDeg: number,
  anim: string,
  timeSec: number,
  W: number,
  H: number,
  s: number,
  originX: number,
  groundY: number,
  shadowMaskCanvas?: HTMLCanvasElement,
  frameIdx = 0,
  bakeSettings?: Partial<VoxelBakeSettings>,
): void {
  const bs = normalizeVoxelBakeSettings(bakeSettings);
  const domeLights = getDomeLights(bs.aoRays);
  const gammaLut = getGammaLut(bs.gamma);
  const lightDefs = char.lights;
  ctx.clearRect(0, 0, W, H);

  const palR: Record<string, number> = {};
  const palG: Record<string, number> = {};
  const palB: Record<string, number> = {};
  for (const [k, hex] of Object.entries(char.palette ?? {})) {
    if (k !== '0' && isHex(hex)) {
      const n = parseInt(hex.slice(1), 16);
      palR[k] = (n >> 16) & 255;
      palG[k] = (n >> 8) & 255;
      palB[k] = n & 255;
    }
  }

  const prepared = resolveWorldPartTransforms(char, anim, timeSec, yawDeg);
  if (!prepared.length) return;

  // Sky-dome AO for this pose, computed once in model space and shared by all
  // 8 bake cameras (null when shareSkyVis is off, aoRays is 0, or the pose is too large to cache).
  // NOTE: this MUST run BEFORE buildLightingGrid below — both grids share the
  // module-level occupancy buffers, so building the reference grid here would
  // refill (and destroy) a direction grid built first.
  const skyCache = getOrBuildSkyVisCache(char, anim, timeSec, bs);

  // Shared 3D occupancy grid (tight AABB + 1-voxel bitset) for cross-part AO
  // & sun-ray self-shadowing.
  const grid = buildLightingGrid(prepared, (ch) => ch !== '' && palR[ch] !== undefined);
  if (!Number.isFinite(grid.wMinX)) return;

  const sun = getSunVectorFromBake(bs);
  const wantGroundShadow = Boolean(shadowMaskCanvas);
  const { gBaseX, gBaseZ, gmW, gmD } = groundShadowGeometry(grid.wMinX, grid.wMinZ, grid.wMaxX, grid.wMaxZ, grid.wMaxY, sun);
  const shadowBufs = wantGroundShadow && gmW * gmD <= 2_500_000 ? ensureShadowBufs(gmW * gmD) : null;
  const groundBuf = shadowBufs?.buf ?? null;

  const lightCtx: FaceLightCtx = { grid, sun, bs };
  const fl: FaceLight = { skyVis: 1, sunVis: 1, shade: 1, tone: 'n' };

  const { zBuf, rgba32 } = ensureRasterBufs(W * H);

  for (let pi = 0; pi < prepared.length; pi++) {
    const { part, M, T, ox0, oy0, oz0 } = prepared[pi];
    const [sx, sy, sz] = part.size;
    const vis = FACE_DEFS.flatMap((face, faceIdx) => {
      const wn = applyMat(M, face.n);
      const nDot = dot3(wn, VIEW);
      if (nDot <= 0.01) return [];
      const cRaw = face.c.map((c) => projectIso(applyMat(M, c)));
      let u0x = cRaw[0][0] * s, u0y = cRaw[0][1] * s;
      let u1x = cRaw[1][0] * s, u1y = cRaw[1][1] * s;
      let u2x = cRaw[2][0] * s, u2y = cRaw[2][1] * s;
      let u3x = cRaw[3][0] * s, u3y = cRaw[3][1] * s;
      const area = (u1x - u0x) * (u2y - u0y) - (u1y - u0y) * (u2x - u0x);
      if (Math.abs(area) < 1e-4) return [];
      if (area < 0) {
        const tx = u1x, ty = u1y;
        u1x = u3x; u1y = u3y;
        u3x = tx; u3y = ty;
      }
      const dx0 = u1x - u0x, dy0 = u1y - u0y;
      const dx1 = u2x - u1x, dy1 = u2y - u1y;
      const dx2 = u3x - u2x, dy2 = u3y - u2y;
      const dx3 = u0x - u3x, dy3 = u0y - u3y;
      return [{
        d: face.d,
        faceIdx,
        wn,
        nDotSun: dot3(wn, sun),
        activeDomes: domeLights.filter((dl) => dot3(wn, dl) > 0.06),
        depthBias: nDot * 0.5,
        u0x, u0y, u1x, u1y, u2x, u2y, u3x, u3y,
        dx0, dy0, eps0: -0.04 * Math.hypot(dx0, dy0),
        dx1, dy1, eps1: -0.04 * Math.hypot(dx1, dy1),
        dx2, dy2, eps2: -0.04 * Math.hypot(dx2, dy2),
        dx3, dy3, eps3: -0.04 * Math.hypot(dx3, dy3),
        minUx: Math.min(u0x, u1x, u2x, u3x),
        maxUx: Math.max(u0x, u1x, u2x, u3x),
        minUy: Math.min(u0y, u1y, u2y, u3y),
        maxUy: Math.max(u0y, u1y, u2y, u3y),
      }];
    });
    if (!vis.length) continue;

    const layers = part.layers ?? [];
    for (let y = 0; y < sy; y++) {
      const layer = layers[y] ?? '';
      if (!layer) continue;
      const layerDown = y > 0 ? (layers[y - 1] ?? '') : '';
      const layerUp = y < sy - 1 ? (layers[y + 1] ?? '') : '';
      const interiorY = y > 0 && y < sy - 1;
      const wy = oy0 + y;

      for (let z = 0; z < sz; z++) {
        const rowOff = z * sx;
        const interiorYZ = interiorY && z > 0 && z < sz - 1;
        const wz = oz0 + z;

        for (let x = 0; x < sx; x++) {
          const idx = rowOff + x;
          const ch = layer[idx];
          if (!ch || palR[ch] === undefined) continue;
          if (interiorYZ && x > 0 && x < sx - 1) {
            const cL = layer[idx - 1], cR = layer[idx + 1];
            const cB = layer[idx - sx], cF = layer[idx + sx];
            const cD = layerDown[idx], cU = layerUp[idx];
            if (cL && cL !== '0' && cR && cR !== '0' && cB && cB !== '0' && cF && cF !== '0' && cD && cD !== '0' && cU && cU !== '0') continue;
          }

          const wx = ox0 + x;
          const cx = M[0] * wx + M[1] * wy + M[2] * wz + T[0];
          const cy = M[3] * wx + M[4] * wy + M[5] * wz + T[1];
          const cz = M[6] * wx + M[7] * wy + M[8] * wz + T[2];

          const csx = originX + (cx - cz) * s;
          const csy = groundY + ((cx + cz) * 0.5 - cy) * s;
          const baseDepth = cx * VIEW[0] + cy * VIEW[1] + cz * VIEW[2];
          const baseR = palR[ch], baseG = palG[ch], baseB = palB[ch];

          for (let fi = 0; fi < vis.length; fi++) {
            const vf = vis[fi];
            const nx = x + vf.d[0], ny = y + vf.d[1], nz = z + vf.d[2];
            if (nx >= 0 && nx < sx && ny >= 0 && ny < sy && nz >= 0 && nz < sz) {
              const adjLayer = vf.d[1] === 1 ? layerUp : vf.d[1] === -1 ? layerDown : layer;
              const adjCh = adjLayer[nz * sx + nx];
              if (adjCh && palR[adjCh] !== undefined) continue;
            }

            const light = lightDefs?.[ch];
            let r: number, g: number, b: number;
            if (light) {
              const isOn = !light.blink || (frameIdx % (light.blink[0] + light.blink[1])) < light.blink[0];
              const mult = isOn ? (light.glow ?? 1.45) : 0.22;
              r = Math.min(255, Math.max(0, Math.round(baseR * mult)));
              g = Math.min(255, Math.max(0, Math.round(baseG * mult)));
              b = Math.min(255, Math.max(0, Math.round(baseB * mult)));
            } else {
              // Sky-dome AO from the per-voxel cache (computed once in model
              // space, shared by all 8 cameras); only the key-sun ray is
              // traced per direction. On cache miss the dome rays are traced
              // here exactly as before (defensive fallback).
              let skyVisCached: number | undefined;
              if (skyCache) {
                const v = skyCache.data[(skyCache.partBase[pi] + (y * sz + z) * sx + x) * 5 + vf.faceIdx];
                if (v !== 255) skyVisCached = v / 254;
              }
              computeFaceLight(
                lightCtx, fl,
                cx + vf.wn[0] * 1.06, cy + vf.wn[1] * 1.06, cz + vf.wn[2] * 1.06,
                vf.wn[1], vf.activeDomes, vf.nDotSun, cy, skyVisCached, true,
              );
              const q = Math.round(fl.shade * 40) / 40;
              const warm = fl.tone !== 'c';
              const tr = !warm ? 0.90 : vf.nDotSun > 0.18 ? 1.04 : 1.0;
              const tg = !warm ? 0.95 : vf.nDotSun > 0.18 ? 1.01 : 1.0;
              const tb = !warm ? 1.07 : vf.nDotSun > 0.18 ? 0.95 : 1.0;
              r = Math.min(255, Math.max(0, Math.round(baseR * q * tr)));
              g = Math.min(255, Math.max(0, Math.round(baseG * q * tg)));
              b = Math.min(255, Math.max(0, Math.round(baseB * q * tb)));
            }
            if (gammaLut) {
              r = gammaLut[r];
              g = gammaLut[g];
              b = gammaLut[b];
            }
            const abgr = IS_LE ? ((255 << 24) | (b << 16) | (g << 8) | r) : ((r << 24) | (g << 16) | (b << 8) | 255);

            const depth = baseDepth + vf.depthBias;
            const ix0 = Math.max(0, Math.floor(csx + vf.minUx));
            const ix1 = Math.min(W - 1, Math.ceil(csx + vf.maxUx));
            const iy0 = Math.max(0, Math.floor(csy + vf.minUy));
            const iy1 = Math.min(H - 1, Math.ceil(csy + vf.maxUy));
            const q0x = csx + vf.u0x, q0y = csy + vf.u0y;
            const q1x = csx + vf.u1x, q1y = csy + vf.u1y;
            const q2x = csx + vf.u2x, q2y = csy + vf.u2y;
            const q3x = csx + vf.u3x, q3y = csy + vf.u3y;
            const { dx0, dy0, eps0, dx1, dy1, eps1, dx2, dy2, eps2, dx3, dy3, eps3 } = vf;

            for (let iy = iy0; iy <= iy1; iy++) {
              const py = iy + 0.5;
              const row = iy * W;
              for (let ix = ix0; ix <= ix1; ix++) {
                const pix = row + ix;
                if (depth <= zBuf[pix]) continue;
                const px = ix + 0.5;
                if (
                  dx0 * (py - q0y) - dy0 * (px - q0x) >= eps0 &&
                  dx1 * (py - q1y) - dy1 * (px - q1x) >= eps1 &&
                  dx2 * (py - q2y) - dy2 * (px - q2x) >= eps2 &&
                  dx3 * (py - q3y) - dy3 * (px - q3x) >= eps3
                ) {
                  zBuf[pix] = depth;
                  rgba32[pix] = abgr;
                }
              }
            }
          }
        }
      }
    }
  }

  // Raytrace ground shadow & contact AO first, then blit Z-buffered voxel image on top
  if (groundBuf && shadowBufs && shadowMaskCanvas) {
    const gs = finishGroundShadowMap(grid, groundBuf, gBaseX, gBaseZ, gmW, gmD, bs);
    if (gs) drawBlurredGroundShadow(ctx, gs, shadowMaskCanvas, s, originX, groundY, bs.gamma);
  }

  // Blit Z-buffered voxel image cleanly on top of blurred shadow
  const voxCanvas = getVoxScratchCanvas(W, H);
  if (voxCanvas) {
    const vCtx = voxCanvas.getContext('2d');
    if (vCtx) {
      const imgData = vCtx.createImageData(W, H);
      new Uint32Array(imgData.data.buffer).set(rgba32.subarray(0, W * H));
      vCtx.putImageData(imgData, 0, 0);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(voxCanvas, 0, 0, W, H, 0, 0, W, H);
      ctx.restore();
    }
  }

}

// ---------------------------------------------------------------- bake

export interface BakeManifestFrame {
  key: string; angle: VoxelAngleId; angle8?: number; anim: string; frame: number;
  x: number; y: number; w: number; h: number; anchorX: number; anchorY: number;
}
export interface BakeResult {
  canvas: HTMLCanvasElement;
  manifest: { spriteSize: number; cellWidth?: number; cellHeight?: number; pxPerVoxel?: number; cols: number; rows: number; frames: BakeManifestFrame[] };
}

function frameTimeRatio(
  anim: string,
  f: number,
  cols: number,
  clip?: VoxelAnimClip,
  phaseOffset = 0,
): number {
  if (cols <= 1) {
    if (anim === 'death') return 1.0;
    if (anim === 'attack') return 0.56;
    return 0;
  }
  // Sampling KEYFRAME PERSIS (sinkron dengan editor/preview battleforge):
  // sumber kebenaran = daftar waktu keyframe klip (`clip.tracks`). Dipakai
  // SAMA oleh Preview Bake dan Full Bake (keduanya lewat fungsi ini).
  // - jumlah keyframe == jumlah frame bake → frame i = keyframe i apa adanya
  //   (tanpa grid interpolasi, tanpa offset fase).
  // - beda jumlah → INTERPOLASI (cara yang sama dengan generateInterpolatedClip
  //   Battleforge): frame 1 = keyframe pertama asli, frame terakhir = keyframe
  //   terakhir asli, frame tengah = interpolasi lurus di antaranya.
  // - KECUALI klip loop (mis. move) dengan 2 frame: pakai frame 1 & 3 asli
  //   (pose berlawanan) supaya jalan tetap terlihat saat loop 2 frame.
  if (clip?.tracks) {
    const kfTs = new Set<number>();
    for (const keys of Object.values(clip.tracks)) {
      for (const k of keys ?? []) {
        const t = Array.isArray(k) ? k[0] : undefined;
        if (typeof t === 'number' && Number.isFinite(t)) kfTs.add(t);
      }
    }
    const sorted = [...kfTs].sort((a, b) => a - b);
    const m = sorted.length;
    if (m === cols) {
      return sorted[Math.max(0, Math.min(cols - 1, f))];
    }
    if (m >= 2) {
      if (clip.loop && cols === 2) {
        // 3 keyframe loop simetris [0, 0.5, 1]: jangan ambil idx=2 (t=1 sama dengan t=0!)
        if (m === 3 && Math.abs(sorted[2] - 1) < 1e-4 && Math.abs(sorted[0]) < 1e-4) {
          const t = sorted[f === 0 ? 0 : 1];
          return ((t + phaseOffset) % 1 + 1) % 1;
        }
        const idx = Math.min(m - 1, Math.round((f * m) / cols) % m);
        const t = sorted[idx];
        return ((t + phaseOffset) % 1 + 1) % 1;
      }
      const t0 = sorted[0];
      const t1 = sorted[m - 1];
      return t0 + (t1 - t0) * (cols > 1 ? f / (cols - 1) : 0);
    }
  }
  if (clip?.loop) {
    return f / cols;
  }
  if (anim === 'attack') {
    if (cols === 2) return f === 0 ? 0.35 : 0.58;
    return Math.max(0.15, Math.min(0.85, (f + 0.5) / (cols + 0.2)));
  }
  if (anim === 'death') {
    if (cols === 2) return f === 0 ? 0.52 : 1.0;
    return f / (cols - 1);
  }
  return f / (cols - 1);
}

/** Kunci override frame klip (rest/move/attack/death). */
function clipFrameOverride(
  map: Record<string, number> | undefined,
  anim: string,
): number | undefined {
  return map?.[anim];
}

export function bakeSpritesheet(
  char: VoxelCharacter,
  opts: {
    angles: number[];
    anims: string[];
    framesPerClip: number;
    spriteSize: number;
    supersample?: number;
    bakeSettings?: Partial<VoxelBakeSettings>;
    /** Override jumlah frame per klip (kunci nama anim) — mengalahkan clip.frames. */
    clipFrames?: Record<string, number>;
  },
): BakeResult {
  const bs = normalizeVoxelBakeSettings(opts.bakeSettings);
  const SS = Math.max(1, Math.min(bs.maxSupersample, opts.supersample ?? bs.maxSupersample));
  const size = opts.spriteSize;
  const defaultCols = Math.max(1, opts.framesPerClip);
  const clipCols = (anim: string): number =>
    resolveClipFrameCount(resolveCharClip(char, anim), defaultCols, clipFrameOverride(opts.clipFrames, anim));
  const maxCols = opts.anims.reduce((m, a) => Math.max(m, clipCols(a)), 1);
  const rows = opts.angles.length * opts.anims.length;
  const sheet = document.createElement('canvas');
  sheet.width = maxCols * size;
  sheet.height = Math.max(1, rows) * size;
  const sctx = sheet.getContext('2d')!;
  sctx.imageSmoothingEnabled = SS > 1;
  if (SS > 1) sctx.imageSmoothingQuality = 'high';
  const frames: BakeManifestFrame[] = [];

  let row = 0;
  for (const dir8 of opts.angles) {
    const angle = VOXEL_8_ANGLES.find((a) => a.id === dir8) ?? VOXEL_8_ANGLES[0];
    for (const anim of opts.anims) {
      const clip = resolveCharClip(char, anim);
      const dur = clip?.duration ?? 1;
      const cols = clipCols(anim);
      for (let f = 0; f < cols; f++) {
        const ratio = frameTimeRatio(anim, f, cols, clip, bs.phaseOffset);
        const cell = document.createElement('canvas');
        cell.width = size * SS;
        cell.height = size * SS;
        const cctx = cell.getContext('2d')!;
        renderVoxel(cctx, char, { yawDeg: angle.yawDeg, anim, timeSec: ratio * dur, width: cell.width, height: cell.height, bakeSettings: bs });
        if (SS > 1 && bs.sharpen) sharpenCanvasBeforeDownsample(cctx, cell.width, cell.height);
        const dx = f * size, dy = row * size;
        sctx.drawImage(cell, dx, dy, size, size);
        frames.push({ key: `${angle.id}_${anim}_${f}`, angle: angle.gameAngle, angle8: angle.id, anim, frame: f, x: dx, y: dy, w: size, h: size, anchorX: 0.5, anchorY: 1 });
      }
      row++;
    }
  }
  return { canvas: sheet, manifest: { spriteSize: size, cols: maxCols, rows, frames } };
}

/**
 * Native-resolution bake: 1 voxel = 1 px by default (20-voxel character ≈ 20px tall + footprint).
 * Cell size = global iso bounds across ALL frames/angles so the ground anchor stays fixed per frame.
 * Renders via fast Z-buffered voxel rasterizer + single 2-pass blurred ground shadow.
 */
export function bakeSpritesheetNative(
  char: VoxelCharacter,
  opts: {
    angles: number[];
    anims: string[];
    framesPerClip: number;
    pxPerVoxel?: number;
    groundShadow?: boolean;
    bakeSettings?: Partial<VoxelBakeSettings>;
    /** Compile Mesh V4 (Asli/Ringan/Lowest) — dulu hanya jalur PT yang membaca
     *  ini, sehingga preview CPU & bake atlas non-PT mengabaikan setting dan
     *  memakai boost sisa bake PT terakhir (global stale). Kini diterapkan juga
     *  di jalur non-PT bila disertakan. */
    ptSettings?: Partial<VoxelPTBakeSettings>;
    /** Override jumlah frame per klip (kunci nama anim) — mengalahkan clip.frames. */
    clipFrames?: Record<string, number>;
  },
): BakeResult {
  const bs = normalizeVoxelBakeSettings(opts.bakeSettings);
  const q = opts.ptSettings?.ptMeshQuality;
  if (q) setV4MeshTessBoost(q === 'lowest' ? 0.45 : q === 'balanced' ? 0.72 : 1);
  const ppv = Math.max(0.25, opts.pxPerVoxel ?? 1);
  const defaultCols = Math.max(1, opts.framesPerClip);
  const clipCols = (anim: string): number =>
    resolveClipFrameCount(resolveCharClip(char, anim), defaultCols, clipFrameOverride(opts.clipFrames, anim));
  const maxCols = opts.anims.reduce((m, a) => Math.max(m, clipCols(a)), 1);
  const rows = opts.angles.length * opts.anims.length;
  interface Job { angleId: number; gameAngle: VoxelAngleId; yawDeg: number; anim: string; f: number; timeSec: number; row: number }
  const jobs: Job[] = [];
  let row = 0;
  for (const dir8 of opts.angles) {
    const angle = VOXEL_8_ANGLES.find((a) => a.id === dir8) ?? VOXEL_8_ANGLES[0];
    for (const anim of opts.anims) {
      const clip = resolveCharClip(char, anim);
      const dur = clip?.duration ?? 1;
      const cols = clipCols(anim);
      for (let f = 0; f < cols; f++) {
        const ratio = frameTimeRatio(anim, f, cols, clip, bs.phaseOffset);
        jobs.push({ angleId: angle.id, gameAngle: angle.gameAngle, yawDeg: angle.yawDeg, anim, f, timeSec: ratio * dur, row });
      }
      row++;
    }
  }

  // Pass 1: ultra-fast tight bounds across all angles/frames (zero raytracing or face allocation)
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    const b = measureFastBakeBounds(char, job.yawDeg, job.anim, job.timeSec, Boolean(opts.groundShadow), bs);
    if (!Number.isFinite(b.minX)) continue;
    minX = Math.min(minX, b.minX); maxX = Math.max(maxX, b.maxX);
    minY = Math.min(minY, b.minY); maxY = Math.max(maxY, b.maxY);
  }
  if (!Number.isFinite(minX)) { minX = 0; maxX = 1; minY = -1; maxY = 0; }
  const PAD = 1;
  const cellW = Math.max(1, Math.ceil((maxX - minX) * ppv) + PAD * 2);
  const cellH = Math.max(1, Math.ceil((maxY - minY) * ppv) + PAD * 2);
  const originX = PAD - minX * ppv;
  const originY = PAD - minY * ppv;
  const anchorX = Math.round((originX / cellW) * 10000) / 10000;
  const anchorY = Math.round((originY / cellH) * 10000) / 10000;

  const frames: BakeManifestFrame[] = [];
  const SS = Math.max(1, Math.min(bs.maxSupersample, Math.floor(880 / Math.max(cellW, cellH)) || 1));

  const sheet = document.createElement('canvas');
  sheet.width = maxCols * cellW;
  sheet.height = Math.max(1, rows) * cellH;
  const sctx = sheet.getContext('2d')!;
  sctx.imageSmoothingEnabled = SS > 1;
  if (SS > 1) sctx.imageSmoothingQuality = 'high';

  const cell = document.createElement('canvas');
  cell.width = cellW * SS;
  cell.height = cellH * SS;
  const cctx = cell.getContext('2d')!;
  cctx.imageSmoothingEnabled = false;

  const shadowMaskCanvas = opts.groundShadow ? document.createElement('canvas') : undefined;

  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    rasterizeVoxelBakeToCanvas(
      cctx,
      char,
      job.yawDeg,
      job.anim,
      job.timeSec,
      cell.width,
      cell.height,
      ppv * SS,
      originX * SS,
      originY * SS,
      shadowMaskCanvas,
      job.f,
      bs,
    );
    if (SS > 1 && bs.sharpen) sharpenCanvasBeforeDownsample(cctx, cell.width, cell.height);
    const dx = job.f * cellW, dy = job.row * cellH;
    sctx.drawImage(cell, 0, 0, cell.width, cell.height, dx, dy, cellW, cellH);
    frames.push({ key: `${job.angleId}_${job.anim}_${fKey(job.f)}`, angle: job.gameAngle, angle8: job.angleId, anim: job.anim, frame: job.f, x: dx, y: dy, w: cellW, h: cellH, anchorX, anchorY });
  }
  return { canvas: sheet, manifest: { spriteSize: cellH, cellWidth: cellW, cellHeight: cellH, pxPerVoxel: ppv, cols: maxCols, rows, frames } };
}

function measureGroundShadowBounds(
  char: VoxelCharacter,
  yawDeg: number,
  anim: string,
  timeSec: number,
  bakeSettings?: Partial<VoxelBakeSettings>,
): { minX: number; maxX: number; minY: number; maxY: number } {
  const bs = normalizeVoxelBakeSettings(bakeSettings);
  const sun = getSunVectorFromBake(bs);
  const sunStepX = -(sun[0] / Math.max(0.25, sun[1]));
  const sunStepZ = -(sun[2] / Math.max(0.25, sun[1]));
  const validHex: Record<string, boolean> = {};
  for (const [k, hex] of Object.entries(char.palette ?? {})) {
    if (k !== '0' && isHex(hex)) validHex[k] = true;
  }
  let shMinX = Infinity, shMaxX = -Infinity, shMinZ = Infinity, shMaxZ = -Infinity;
  const prepared = resolveWorldPartTransforms(char, anim, timeSec, yawDeg);
  for (const { part, M, T, ox0, oy0, oz0 } of prepared) {
    const [sx, sy, sz] = part.size;
    const layers = part.layers ?? [];
    for (let y = 0; y < sy; y++) {
      const layer = layers[y] ?? '';
      if (!layer) continue;
      const wy = oy0 + y;
      for (let z = 0; z < sz; z++) {
        const rowOff = z * sx;
        const wz = oz0 + z;
        for (let x = 0; x < sx; x++) {
          const ch = layer[rowOff + x];
          if (!ch || !validHex[ch]) continue;
          const wx = ox0 + x;
          const cx = M[0] * wx + M[1] * wy + M[2] * wz + T[0];
          const cy = M[3] * wx + M[4] * wy + M[5] * wz + T[1];
          const cz = M[6] * wx + M[7] * wy + M[8] * wz + T[2];
          if (cy >= 0.3) {
            const reach = cy < 88 ? cy : 88;
            const sGx = cx + reach * sunStepX;
            const sGz = cz + reach * sunStepZ;
            if (sGx < shMinX) shMinX = sGx; if (sGx > shMaxX) shMaxX = sGx;
            if (sGz < shMinZ) shMinZ = sGz; if (sGz > shMaxZ) shMaxZ = sGz;
          }
          if (cy <= 32) {
            if (cx < shMinX) shMinX = cx; if (cx > shMaxX) shMaxX = cx;
            if (cz < shMinZ) shMinZ = cz; if (cz > shMaxZ) shMaxZ = cz;
          }
        }
      }
    }
  }
  if (!Number.isFinite(shMinX)) return { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  const pad = 2;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const wx of [Math.floor(shMinX) - pad, Math.ceil(shMaxX) + pad]) {
    for (const wz of [Math.floor(shMinZ) - pad, Math.ceil(shMaxZ) + pad]) {
      const spx = wx - wz;
      const spy = (wx + wz) * 0.5;
      if (spx - 1.1 < minX) minX = spx - 1.1;
      if (spx + 1.1 > maxX) maxX = spx + 1.1;
      if (spy - 0.6 < minY) minY = spy - 0.6;
      if (spy + 0.6 > maxY) maxY = spy + 0.6;
    }
  }
  return { minX, maxX, minY, maxY };
}

/**
 * Bake ONLY the flat ground shadow onto a compact alpha-mask spritesheet (1 frame per angle).
 * Shadow pixels carry their opacity in alpha so the game Light Buffer can blend them with gl.MIN.
 */
export function bakeGroundShadowSheet(
  char: VoxelCharacter,
  opts: {
    angles: number[];
    pxPerVoxel?: number;
    bakeSettings?: Partial<VoxelBakeSettings>;
    /**
     * Ryan 19 Des: encode data tinggi caster (rgb_z_v1) HANYA untuk bangunan & pohon.
     * Pasukan/mesin siege/props kecil tidak perlu — bayangan mereka cukup menggelapkan
     * tanah; tanpa data tinggi mereka tidak akan pernah menggelapkan sprite lain
     * (sumber kedipan saat mesin siege berdiri di atas bayangannya sendiri).
     * Default true = perilaku lama (mis. bake preview).
     */
    encodeShadowHeight?: boolean;
    /** Pose sumber bayangan: default 'rest' (berdiri). 'death' + frame terakhir
     *  = bayangan mayat (dipakai renderer via key gshadow_unit_*_breached). */
    anim?: string;
    frame?: number;
  },
): BakeResult {
  const bs = normalizeVoxelBakeSettings(opts.bakeSettings);
  const ppv = Math.max(0.2, opts.pxPerVoxel ?? 0.5);
  const cols = 1;
  const rows = Math.max(1, opts.angles.length);
  const palValid: Record<string, boolean> = {};
  for (const [k, hex] of Object.entries(char.palette ?? {})) {
    if (k !== '0' && isHex(hex)) palValid[k] = true;
  }

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const shAnim = opts.anim ?? 'rest';
  const shFrame = opts.frame ?? 0;
  // Untuk klip death: frame 0 harus sampling pose AKHIR (frameTimeRatio('death',0,1)=1.0),
  // bukan detik 0 (pose awal death = masih berdiri).
  const shClip = resolveCharClip(char, shAnim);
  const shDur = shClip?.duration ?? 1;
  const shTime = frameTimeRatio(shAnim, shFrame, 1, shClip, bs.phaseOffset) * shDur;
  for (const dir8 of opts.angles) {
    const angle = VOXEL_8_ANGLES.find((a) => a.id === dir8) ?? VOXEL_8_ANGLES[0];
    const b = measureGroundShadowBounds(char, angle.yawDeg, shAnim, shTime, bs);
    if (!Number.isFinite(b.minX)) continue;
    minX = Math.min(minX, b.minX); maxX = Math.max(maxX, b.maxX);
    minY = Math.min(minY, b.minY); maxY = Math.max(maxY, b.maxY);
  }
  if (!Number.isFinite(minX)) { minX = -2; maxX = 2; minY = -1; maxY = 1; }
  const PAD = 1;
  const cellW = Math.max(1, Math.ceil((maxX - minX) * ppv) + PAD * 2);
  const cellH = Math.max(1, Math.ceil((maxY - minY) * ppv) + PAD * 2);
  const originX = PAD - minX * ppv;
  const originY = PAD - minY * ppv;
  const anchorX = Math.round((originX / cellW) * 10000) / 10000;
  const anchorY = Math.round((originY / cellH) * 10000) / 10000;

  const sheet = document.createElement('canvas');
  sheet.width = cellW;
  sheet.height = rows * cellH;
  const sctx = sheet.getContext('2d')!;
  sctx.imageSmoothingEnabled = false;

  const cell = document.createElement('canvas');
  cell.width = cellW;
  cell.height = cellH;
  const cctx = cell.getContext('2d')!;
  cctx.imageSmoothingEnabled = false;

  const shadowMaskCanvas = document.createElement('canvas');
  const sun = getSunVectorFromBake(bs);
  const frames: BakeManifestFrame[] = [];

  for (let r = 0; r < opts.angles.length; r++) {
    const angle = VOXEL_8_ANGLES.find((a) => a.id === opts.angles[r]) ?? VOXEL_8_ANGLES[0];
    cctx.clearRect(0, 0, cellW, cellH);
    const prepared = resolveWorldPartTransforms(char, shAnim, shTime, angle.yawDeg);
    if (prepared.length) {
      const grid = buildLightingGrid(prepared, (ch) => ch !== '' && palValid[ch] === true);
      if (Number.isFinite(grid.wMinX)) {
        const { gBaseX, gBaseZ, gmW, gmD } = groundShadowGeometry(grid.wMinX, grid.wMinZ, grid.wMaxX, grid.wMaxZ, grid.wMaxY, sun);
        const shadowBufs = gmW * gmD <= 2_500_000 ? ensureShadowBufs(gmW * gmD) : null;
        if (shadowBufs) {
          const gs = finishGroundShadowMap(grid, shadowBufs.buf, gBaseX, gBaseZ, gmW, gmD, bs, opts.encodeShadowHeight !== false);
          if (gs) drawBlurredGroundShadow(cctx, gs, shadowMaskCanvas, ppv, originX, originY, 1.0, true);
        }
      }
    }
    const dy = r * cellH;
    sctx.drawImage(cell, 0, dy);
    frames.push({
      key: `${angle.id}_${shAnim}_${shFrame}`,
      angle: angle.gameAngle,
      angle8: angle.id,
      anim: shAnim,
      frame: shFrame,
      x: 0,
      y: dy,
      w: cellW,
      h: cellH,
      anchorX,
      anchorY,
    });
  }
  return { canvas: sheet, manifest: { spriteSize: cellH, cellWidth: cellW, cellHeight: cellH, pxPerVoxel: ppv, cols, rows, frames } };
}

/**
 * PT version of bakeSpritesheetNative: same sheet layout, manifest and
 * anchors, but each cell is path-traced by the WebGL2 renderer instead of
 * the CPU rasterizer. The shared frame is the union of the CPU bounds and
 * the PT bounds (PT bounds from part corners + shadow spread can be ~1px
 * looser), so the cell is never smaller than the CPU one. The PT renderer
 * draws at the same screen position as the CPU rasterizer when
 * originX = -minX*ppv and margin = PAD (G-buffer shader:
 * sx = originX*SS + margin + px*Sc). Falls back to the CPU bake for the
 * whole sheet if the PT renderer throws or loses its context mid-bake.
 */
export interface V4VoxelizeOptions {
  /** Lapisan voxel terbawah yang dibuang pada flora besar (default 2; 0 = jangan crop). */
  floraCropVox?: number;
  /** Ukuran voxel saat voxelisasi dalam cm (default 10). Untuk versi hancur dipakai
   *  lebih kasar (mis. 33cm @ ppv 0.3) supaya collapse bangunan berat tetap ringan. */
  voxelCm?: number;
  /** Surface-only ala v4.html (26 Des): hanya cangkang permukaan (1 sample +
   *  buang interior). Dipakai jalur sprite UTUH (preview + bake). Jalur RUNTUH
   *  tidak mengirim ini (tetap volume-fill). Default false. */
  surfaceOnly?: boolean;
}

const _v4VoxelizedCache = new WeakMap<Record<string, unknown>, Map<string, VoxelCharacter>>();

/** Cache voxelisasi berdasarkan ID aset + hash konten (Fase 3): selamat dari
 *  re-parse/re-paste (WeakMap di atas hanya kenal identitas objek). Kunci
 *  mencakup id + hash SELURUH isi sumber + cropKey, jadi aset yang diubah
 *  (id sama, isi beda) TIDAK pernah kena hit basi. LRU max 8 entri. */
const _v4VoxelizedById = new Map<string, VoxelCharacter>();
const _v4GreedyMeshById = new Map<string, VoxelCharacter>();
const ID_CACHE_MAX = 8;

function voxelSourceIdKey(v4Src: Record<string, unknown>, cropKey: string): string | null {
  const id = typeof v4Src.id === 'string' && v4Src.id ? v4Src.id : null;
  if (!id) return null;
  try {
    let h = 2166136261 >>> 0;
    const s = JSON.stringify(v4Src);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return `${id}|${cropKey}|h${h}`;
  } catch {
    return null;
  }
}

function idCacheGet(map: Map<string, VoxelCharacter>, key: string | null): VoxelCharacter | undefined {
  if (!key) return undefined;
  const hit = map.get(key);
  if (hit) {
    map.delete(key);
    map.set(key, hit);
  }
  return hit;
}

function idCacheSet(map: Map<string, VoxelCharacter>, key: string | null, val: VoxelCharacter): void {
  if (!key) return;
  map.set(key, val);
  while (map.size > ID_CACHE_MAX) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

/**
 * Triangle surface voxelizer (agen 68, 26 Des) — samakan voxelgenerator4.html:
 * tessellate tiap part V4 jadi segitiga (buildPrimitiveGeometry), sample
 * permukaan segitiga (barycentric, tanpa cap 48), bangun VoxelCharacter
 * dengan format yang SAMA seperti forgeMeshV4ToVoxelAsset (parts/palette/
 * voxelCm/voxelCount/dims + animasi + grounding + partParents — semua ekor
 * converter dipakai ulang, hanya loop isi bbox yang diganti sampling
 * segitiga). v4.html: citadel 20cm = 0,3 dtk vs game 17 dtk (bbox).
 * Dipakai jalur surfaceOnly (sprite utuh + RUNTUH). Mars murni belum
 * didukung (skala/fitHeight khusus Mars) — fallback jalur bbox surface-only.
 * Cermin X mengikuti sumber (resolveV4MirrorX, di dalam converter).
 */
export function surfaceVoxelizeV4ViaMesh(
  v4Src: Record<string, unknown>,
  opts: V4VoxelizeOptions & { straightenLimbs?: boolean; greedyMesh?: boolean } = {},
): VoxelCharacter | null {
  const crop = Math.max(0, Math.min(8, Math.round(Number.isFinite(opts.floraCropVox) ? (opts.floraCropVox as number) : 2)));
  const voxelCm = Math.max(1, Math.min(200, Number.isFinite(opts.voxelCm) ? (opts.voxelCm as number) : 10));
  try {
    const unifiedSrc = isDustforgeAsset(v4Src) ? expandDustforgeToForgeV4(v4Src) : v4Src;
    const grounded = groundV4Source(unifiedSrc);
    if (!Array.isArray(grounded.parts)) {
      const { asset } = marsV4ToVoxelAsset(grounded, { voxelCm, keepCustomParts: true, floraCropVox: crop });
      return asset as unknown as VoxelCharacter;
    }
    const { asset } = forgeMeshV4ToVoxelAsset(grounded, {
      voxelCm, keepCustomParts: true, floraCropVox: crop,
      surfaceOnly: true, surfaceMesh: true, tessellatePart: tessellateV4Part,
      straightenLimbs: opts.straightenLimbs ?? true,
      ...(opts.greedyMesh ? { greedyMesh: true } : {}),
    });
    return asset as unknown as VoxelCharacter;
  } catch (err) {
    console.warn('[v4->voxel-tri] triangle voxelization failed:', err);
    return null;
  }
}

/** Varian async bertahap dari surfaceVoxelizeV4ViaMesh — hasil identik. */
export async function surfaceVoxelizeV4ViaMeshAsync(
  v4Src: Record<string, unknown>,
  opts: V4VoxelizeOptions & { straightenLimbs?: boolean; greedyMesh?: boolean; onProgress?: (p: VoxelProgress) => void } = {},
): Promise<VoxelCharacter | null> {
  const crop = Math.max(0, Math.min(8, Math.round(Number.isFinite(opts.floraCropVox) ? (opts.floraCropVox as number) : 2)));
  const voxelCm = Math.max(1, Math.min(200, Number.isFinite(opts.voxelCm) ? (opts.voxelCm as number) : 10));
  try {
    const unifiedSrc = isDustforgeAsset(v4Src) ? expandDustforgeToForgeV4(v4Src) : v4Src;
    const grounded = groundV4Source(unifiedSrc);
    if (!Array.isArray(grounded.parts)) {
      const { asset } = await marsV4ToVoxelAssetAsync(grounded, { voxelCm, keepCustomParts: true, floraCropVox: crop, onProgress: opts.onProgress });
      return asset as unknown as VoxelCharacter;
    }
    const { asset } = await forgeMeshV4ToVoxelAssetAsync(grounded, {
      voxelCm, keepCustomParts: true, floraCropVox: crop,
      surfaceOnly: true, surfaceMesh: true, tessellatePart: tessellateV4Part,
      straightenLimbs: opts.straightenLimbs ?? true,
      ...(opts.greedyMesh ? { greedyMesh: true } : {}),
      onProgress: opts.onProgress,
    });
    return asset as unknown as VoxelCharacter;
  } catch (err) {
    console.warn('[v4->voxel-tri] triangle voxelization failed:', err);
    return null;
  }
}

export function getOrVoxelizeV4(
  v4Src: Record<string, unknown>,
  opts: V4VoxelizeOptions = {},
): VoxelCharacter | null {
  const crop = Math.max(0, Math.min(8, Math.round(Number.isFinite(opts.floraCropVox) ? (opts.floraCropVox as number) : 2)));
  const voxelCm = Math.max(1, Math.min(200, Number.isFinite(opts.voxelCm) ? (opts.voxelCm as number) : 10));
  // Kualitas compile mesh (Asli/Ringan/Lowest) masuk kunci cache: konversi V4
  // meng-sample mesh dengan tessellation aktif, jadi hasil kualitas beda harus
  // voxelize ulang — dulu cache buta kualitas membuat 'Lowest' bisa menampilkan
  // mesh halus sisa bake 'Asli' sebelumnya.
  const cropKey = `${crop}@${voxelCm}@q${getV4MeshTessBoost()}${opts.surfaceOnly ? '@surf' : ''}@ko`;
  let byCrop = _v4VoxelizedCache.get(v4Src);
  if (!byCrop) {
    byCrop = new Map();
    _v4VoxelizedCache.set(v4Src, byCrop);
  }
  const hit = byCrop.get(cropKey);
  if (hit) return hit;
  const idKey = voxelSourceIdKey(v4Src, cropKey);
  const idHit = idCacheGet(_v4VoxelizedById, idKey);
  if (idHit) {
    byCrop.set(cropKey, idHit);
    return idHit;
  }
  try {
    // primitives[] dengan kind gaya forge (box/beveledBox/…) = dustforge:
    // expand ke parts[] dulu — routing bawah hanya cek `parts`, dan converter
    // Mars akan MEMBUANG part forge-style (bug rocketLauncher testv4.json).
    const unifiedSrc = isDustforgeAsset(v4Src) ? expandDustforgeToForgeV4(v4Src) : v4Src;
    const grounded = groundV4Source(unifiedSrc);
    // Konvensi cermin X mengikuti sumber (resolveV4MirrorX): field `mirrorX` JSON,
    // lalu default per-format (Mars = tanpa cermin, forge-mesh-v4 murni = cermin battle2).
    const common = { voxelCm, keepCustomParts: true, floraCropVox: crop, surfaceOnly: opts.surfaceOnly };
    const { asset } = Array.isArray(grounded.parts)
      ? forgeMeshV4ToVoxelAsset(grounded, { ...common, straightenLimbs: true, ...(opts.surfaceOnly ? { surfaceMesh: true, tessellatePart: tessellateV4Part } : {}) })
      : marsV4ToVoxelAsset(grounded, common);
    const out = asset as unknown as VoxelCharacter;
    byCrop.set(cropKey, out);
    idCacheSet(_v4VoxelizedById, idKey, out);
    return out;
  } catch (err) {
    console.warn('[v4->voxel] voxelization failed:', err);
    return null;
  }
}

// Voxelisasi async yang sedang jalan (hindari duplikat saat preview + bake memanggil bersamaan).
const _v4VoxelizedInflight = new WeakMap<Record<string, unknown>, Map<string, Promise<VoxelCharacter | null>>>();

/**
 * Varian async bertahap dari getOrVoxelizeV4 (PLAN-VOXELIZER-CEPAT Fase 1):
 * hasil IDENTIK dengan versi sync (cache sama), tapi yield ke browser antar
 * irisan + melaporkan progress, sehingga tidak ada popup "Page unresponsive".
 */
export async function getOrVoxelizeV4Async(
  v4Src: Record<string, unknown>,
  opts: V4VoxelizeOptions & { onProgress?: (p: VoxelProgress) => void } = {},
): Promise<VoxelCharacter | null> {
  const crop = Math.max(0, Math.min(8, Math.round(Number.isFinite(opts.floraCropVox) ? (opts.floraCropVox as number) : 2)));
  const voxelCm = Math.max(1, Math.min(200, Number.isFinite(opts.voxelCm) ? (opts.voxelCm as number) : 10));
  const cropKey = `${crop}@${voxelCm}@q${getV4MeshTessBoost()}${opts.surfaceOnly ? '@surf' : ''}@ko`;
  let byCrop = _v4VoxelizedCache.get(v4Src);
  if (!byCrop) {
    byCrop = new Map();
    _v4VoxelizedCache.set(v4Src, byCrop);
  }
  const hit = byCrop.get(cropKey);
  if (hit) return hit;
  const idKey = voxelSourceIdKey(v4Src, cropKey);
  const idHit = idCacheGet(_v4VoxelizedById, idKey);
  if (idHit) {
    byCrop.set(cropKey, idHit);
    return idHit;
  }
  let byInflight = _v4VoxelizedInflight.get(v4Src);
  if (!byInflight) {
    byInflight = new Map();
    _v4VoxelizedInflight.set(v4Src, byInflight);
  }
  const inflight = byInflight.get(cropKey);
  if (inflight) return inflight;
  const run = (async (): Promise<VoxelCharacter | null> => {
    try {
      const unifiedSrc = isDustforgeAsset(v4Src) ? expandDustforgeToForgeV4(v4Src) : v4Src;
      const grounded = groundV4Source(unifiedSrc);
      const common = { voxelCm, keepCustomParts: true, floraCropVox: crop, surfaceOnly: opts.surfaceOnly };
      const { asset } = Array.isArray(grounded.parts)
        ? await forgeMeshV4ToVoxelAssetAsync(grounded, { ...common, straightenLimbs: true, ...(opts.surfaceOnly ? { surfaceMesh: true, tessellatePart: tessellateV4Part } : {}), onProgress: opts.onProgress })
        : await marsV4ToVoxelAssetAsync(grounded, { ...common, onProgress: opts.onProgress });
      const out = asset as unknown as VoxelCharacter;
      byCrop.set(cropKey, out);
      idCacheSet(_v4VoxelizedById, idKey, out);
      return out;
    } catch (err) {
      console.warn('[v4->voxel] voxelization failed:', err);
      return null;
    } finally {
      byInflight.delete(cropKey);
    }
  })();
  byInflight.set(cropKey, run);
  return run;
}

/**
 * voxelCm preview kasar ala v4.html (PLAN-VOXELIZER-CEPAT Fase 2):
 * step = max(base, maxSpan/68) — objek dibatasi ±68 voxel pada sumbu terpanjang
 * (main gate 27,6 m -> ~40,6 cm, secepat v4.html). Span dihitung dari extent
 * proxy/voxel char (grid 10cm: 1 voxel = 0,1 m). Hanya untuk PREVIEW mode
 * v4_voxel — bake & preview Hancur TIDAK boleh memakai ini.
 */
export function coarsePreviewVoxelCm(char: VoxelCharacter, baseVoxelCm = 10): number {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const p of Object.values(char.parts ?? {})) {
    minX = Math.min(minX, p.offset[0]);
    minY = Math.min(minY, p.offset[1]);
    minZ = Math.min(minZ, p.offset[2]);
    maxX = Math.max(maxX, p.offset[0] + p.size[0]);
    maxY = Math.max(maxY, p.offset[1] + p.size[1]);
    maxZ = Math.max(maxZ, p.offset[2] + p.size[2]);
  }
  const spanVox = Math.max(maxX - minX, maxY - minY, maxZ - minZ);
  if (!Number.isFinite(spanVox) || spanVox <= 0) return baseVoxelCm;
  const spanM = (spanVox * baseVoxelCm) / 100;
  return Math.max(baseVoxelCm, Math.min(200, (spanM * 100) / 68));
}

/**
 * Voxelisasi + greedy meshing (port voxelgenerator3 `meshFromVoxel`, jalur
 * greedy): hasilkan aset voxel yang sama dengan `getOrVoxelizeV4` tetapi dengan
 * `__greedyMesh` (geometry quad gabungan per part) terlampir — dipakai jalur
 * render/bake "V4 → Voxelized + Greedy Meshing" lewat V4MeshRenderer.
 * Cache per sumber V4 (WeakMap) + voxelCm, pola sama dengan getOrVoxelizeV4.
 */
const _v4GreedyMeshCache = new WeakMap<Record<string, unknown>, Map<string, VoxelCharacter>>();
export function getOrGreedyMeshV4(
  v4Src: Record<string, unknown>,
  opts: V4VoxelizeOptions = {},
): VoxelCharacter | null {
  const crop = Math.max(0, Math.min(8, Math.round(Number.isFinite(opts.floraCropVox) ? (opts.floraCropVox as number) : 2)));
  const voxelCm = Math.max(1, Math.min(200, Number.isFinite(opts.voxelCm) ? (opts.voxelCm as number) : 10));
  const cropKey = `${crop}@${voxelCm}@q${getV4MeshTessBoost()}${opts.surfaceOnly ? '@surf' : ''}@ko`;
  let byCrop = _v4GreedyMeshCache.get(v4Src);
  if (!byCrop) {
    byCrop = new Map();
    _v4GreedyMeshCache.set(v4Src, byCrop);
  }
  const hit = byCrop.get(cropKey);
  if (hit) return hit;
  const idKey = voxelSourceIdKey(v4Src, cropKey);
  const idHit = idCacheGet(_v4GreedyMeshById, idKey);
  if (idHit) {
    byCrop.set(cropKey, idHit);
    return idHit;
  }
  try {
    const unifiedSrc = isDustforgeAsset(v4Src) ? expandDustforgeToForgeV4(v4Src) : v4Src;
    const grounded = groundV4Source(unifiedSrc);
    const common = { voxelCm, keepCustomParts: true, floraCropVox: crop, surfaceOnly: opts.surfaceOnly };
    const { asset } = Array.isArray(grounded.parts)
      ? forgeMeshV4ToVoxelAsset(grounded, { ...common, straightenLimbs: true, greedyMesh: true, ...(opts.surfaceOnly ? { surfaceMesh: true, tessellatePart: tessellateV4Part } : {}) })
      : marsV4ToVoxelAsset(grounded, common);
    const out = asset as unknown as VoxelCharacter;
    byCrop.set(cropKey, out);
    idCacheSet(_v4GreedyMeshById, idKey, out);
    return out;
  } catch (err) {
    console.warn('[v4->greedy mesh] voxelization failed:', err);
    return null;
  }
}

const _v4GreedyMeshInflight = new WeakMap<Record<string, unknown>, Map<string, Promise<VoxelCharacter | null>>>();

/** Varian async bertahap dari getOrGreedyMeshV4 (Fase 1) — hasil identik, yield ke browser. */
export async function getOrGreedyMeshV4Async(
  v4Src: Record<string, unknown>,
  opts: V4VoxelizeOptions & { onProgress?: (p: VoxelProgress) => void } = {},
): Promise<VoxelCharacter | null> {
  const crop = Math.max(0, Math.min(8, Math.round(Number.isFinite(opts.floraCropVox) ? (opts.floraCropVox as number) : 2)));
  const voxelCm = Math.max(1, Math.min(200, Number.isFinite(opts.voxelCm) ? (opts.voxelCm as number) : 10));
  const cropKey = `${crop}@${voxelCm}@q${getV4MeshTessBoost()}${opts.surfaceOnly ? '@surf' : ''}@ko`;
  let byCrop = _v4GreedyMeshCache.get(v4Src);
  if (!byCrop) {
    byCrop = new Map();
    _v4GreedyMeshCache.set(v4Src, byCrop);
  }
  const hit = byCrop.get(cropKey);
  if (hit) return hit;
  const idKey = voxelSourceIdKey(v4Src, cropKey);
  const idHit = idCacheGet(_v4GreedyMeshById, idKey);
  if (idHit) {
    byCrop.set(cropKey, idHit);
    return idHit;
  }
  let byInflight = _v4GreedyMeshInflight.get(v4Src);
  if (!byInflight) {
    byInflight = new Map();
    _v4GreedyMeshInflight.set(v4Src, byInflight);
  }
  const inflight = byInflight.get(cropKey);
  if (inflight) return inflight;
  const run = (async (): Promise<VoxelCharacter | null> => {
    try {
      const unifiedSrc = isDustforgeAsset(v4Src) ? expandDustforgeToForgeV4(v4Src) : v4Src;
      const grounded = groundV4Source(unifiedSrc);
      const common = { voxelCm, keepCustomParts: true, floraCropVox: crop, surfaceOnly: opts.surfaceOnly };
      const { asset } = Array.isArray(grounded.parts)
        ? await forgeMeshV4ToVoxelAssetAsync(grounded, { ...common, straightenLimbs: true, greedyMesh: true, ...(opts.surfaceOnly ? { surfaceMesh: true, tessellatePart: tessellateV4Part } : {}), onProgress: opts.onProgress })
        : await marsV4ToVoxelAssetAsync(grounded, { ...common, onProgress: opts.onProgress });
      const out = asset as unknown as VoxelCharacter;
      byCrop.set(cropKey, out);
      idCacheSet(_v4GreedyMeshById, idKey, out);
      return out;
    } catch (err) {
      console.warn('[v4->greedy mesh] voxelization failed:', err);
      return null;
    } finally {
      byInflight.delete(cropKey);
    }
  })();
  byInflight.set(cropKey, run);
  return run;
}

let _sharedV4Renderer: V4MeshRenderer | null = null;
let _lastV4SrcRef: object | null = null;
/** True bila muatan terakhir di shared renderer adalah mesh GREEDY (bukan primitif). */
let _lastV4SrcGreedy = false;
/** Boost tessellation saat `loadAsset` terakhir. Guard reload shared renderer:
 *  dulu loadAsset hanya dipanggil bila REFERENSI sumber berubah, sehingga ganti
 *  Compile Mesh (Asli/Ringan/Lowest) tidak pernah membangun ulang mesh primitif
 *  (bola/torus tetap segmen boost lama) — klik kualitas terasa "tidak ngaruh". */
let _lastV4LoadBoost = -1;
function getSharedV4Renderer(): V4MeshRenderer | null {
  if (typeof document === 'undefined') return null;
  if (!_sharedV4Renderer) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    _sharedV4Renderer = new V4MeshRenderer(c);
  }
  return _sharedV4Renderer;
}

// Cache layer bayangan ground hasil trace sprite utama (combined), dipakai ulang oleh
// bake sheet gshadow (shadowOnly) — crop + skala ke ppv bayangan, TANPA ray tracing kedua.
// Menyimpan buffer 1-byte/piksel hasil GPU downscale (zero canvas/getImageData).
interface GroundShadowLayerEntry {
  yawDeg: number;
  anim: string;
  timeSec: number;
  sig: string;
  ppv: number;
  originX: number;
  originY: number;
  w: number;
  h: number;
  alpha: Uint8Array;
  covered: Uint8Array;
  canvas?: HTMLCanvasElement;
  mask?: HTMLCanvasElement;
}
const groundShadowLayerCache = new WeakMap<VoxelCharacter, GroundShadowLayerEntry[]>();
const _greedyFromVoxelCache = new WeakMap<VoxelCharacter, GreedyMeshResult>();
const _v4FastStaticCache = new WeakMap<Record<string, unknown>, VoxelCharacter>();

// Reusable scratch buffer for writing rgb_z_v1 shadow cells directly onto sheet canvas
let _shadowCellImg: ImageData | null = null;
let _shadowCellU32: Uint32Array | null = null;
let _ix0Scratch = new Int32Array(0);
let _ix1Scratch = new Int32Array(0);
let _shOutAScratch = new Uint8Array(0);
let _shNextAScratch = new Uint8Array(0);
let _shHasGroundScratch = new Uint8Array(0);
const _IS_LE = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

function ensureShadowCellBuf(ctx: CanvasRenderingContext2D, w: number, h: number): { img: ImageData; u32: Uint32Array } {
  if (!_shadowCellImg || _shadowCellImg.width !== w || _shadowCellImg.height !== h) {
    _shadowCellImg = ctx.createImageData(w, h);
    _shadowCellU32 = new Uint32Array(_shadowCellImg.data.buffer);
  } else {
    _shadowCellU32!.fill(0);
  }
  return { img: _shadowCellImg, u32: _shadowCellU32! };
}

function storeGroundShadowLayer(char: VoxelCharacter, entry: GroundShadowLayerEntry): void {
  let arr = groundShadowLayerCache.get(char);
  if (!arr) { arr = []; groundShadowLayerCache.set(char, arr); }
  const i = arr.findIndex((e) =>
    e.sig === entry.sig && e.anim === entry.anim && Math.abs(e.yawDeg - entry.yawDeg) < 0.01 && Math.abs(e.timeSec - entry.timeSec) < 1e-3);
  if (i >= 0) arr[i] = entry;
  else {
    arr.push(entry);
    if (arr.length > 96) arr.shift();
  }
}

function findGroundShadowLayer(
  char: VoxelCharacter, yawDeg: number, anim: string, timeSec: number, sig: string,
): GroundShadowLayerEntry | null {
  const arr = groundShadowLayerCache.get(char);
  if (!arr) return null;
  let best: GroundShadowLayerEntry | null = null;
  for (const e of arr) {
    if (e.sig !== sig || e.anim !== anim) continue;
    if (Math.abs(e.yawDeg - yawDeg) >= 0.01 || Math.abs(e.timeSec - timeSec) >= 1e-3) continue;
    if (!best || e.ppv > best.ppv) best = e;
  }
  return best;
}

export async function bakeSpritesheetNativePT(
  char: VoxelCharacter,
  opts: {
    angles: number[];
    anims: string[];
    framesPerClip: number;
    pxPerVoxel?: number;
    groundShadow?: boolean;
    groundShadowMode?: 'combined' | 'none' | 'shadowOnly';
    bakeSettings?: Partial<VoxelBakeSettings>;
    ptSettings?: Partial<VoxelPTBakeSettings>;
    terrainPalette?: ThemeTerrainPalette;
    /** Override jumlah frame per klip (kunci nama anim) — mengalahkan clip.frames. */
    clipFrames?: Record<string, number>;
    /** Bayangan mayat: sampling pose death pada index frame ini (0-based) sebagai caster. */
    deathShadowFrameIndex?: number;
  },
  ptRenderer: VoxelPTRenderer,
): Promise<BakeResult> {
  const bs = normalizeVoxelBakeSettings(opts.bakeSettings);
  const pt = normalizeVoxelPTBakeSettings(opts.ptSettings);
  setV4MeshTessBoost(pt.ptMeshQuality === 'lowest' ? 0.45 : pt.ptMeshQuality === 'balanced' ? 0.72 : 1);
  const renderSettings: PTRenderSettings = { ...bs, ...pt, ...(opts.terrainPalette ? { terrainPalette: opts.terrainPalette } : {}) };
  const ppv = Math.max(0.25, opts.pxPerVoxel ?? 1);
  const defaultCols = Math.max(1, opts.framesPerClip);
  const clipCols = (anim: string): number =>
    resolveClipFrameCount(resolveCharClip(char, anim), defaultCols, clipFrameOverride(opts.clipFrames, anim));
  const maxCols = opts.anims.reduce((m, a) => Math.max(m, clipCols(a)), 1);
  const rows = opts.angles.length * opts.anims.length;
  const gMode: 'combined' | 'none' | 'shadowOnly' =
    opts.groundShadowMode ?? (opts.groundShadow ? 'combined' : 'none');
  const v4Src = (char as VoxelCharacter & { __v4?: Record<string, unknown> }).__v4;
  const v4Mode = pt.v4RenderMode ?? (pt.v4UsePT ? 'v4_pt' : 'v4_fast');
  // V4 → Voxelized: alihkan ke jalur voxel murni (voxelizeV4AssetFast) SEBELUM
  // pengukuran bounds — 100% identik dengan jalur V4 PT hancur (rubble), hanya
  // tanpa applyVoxelRuinV4. Berlaku untuk semua aset tanpa motion maupun aset
  // statis/bangunan/tembok/flora (walau punya animasi bendera/goyang daun kecil),
  // karena jalur lama getOrGreedyMeshV4Async bisa menggeser grounding (mis.
  // Gubuk Rumah terangkat +1.7 m karena voxel liar di part `flag`).
  if (v4Src && v4Mode === 'v4_voxel') {
    const v4Cat = String(v4Src.category ?? '').toLowerCase();
    const v4Rig = String(v4Src.rigKind ?? '').toLowerCase();
    const isNonRiggedV4 =
      v4Cat === 'building' || v4Cat === 'structure' ||
      v4Rig === 'prop_static' || v4Rig === 'vegetation';
    const hasMotion = !isNonRiggedV4 && Object.values(char.animations ?? {}).some((clip) => {
      if (!clip || (clip.duration ?? 0) <= 0.01) return false;
      return Object.values(clip.tracks ?? {}).some((keys) => {
        if (!keys.length) return false;
        const firstVis = isVoxelKeyframeVisible(keys[0]);
        return keys.some((k) =>
          k[1]?.some((v) => Math.abs(v) > 0.01) ||
          k[2]?.some((v) => Math.abs(v) > 0.01) ||
          isVoxelKeyframeVisible(k) !== firstVis
        );
      });
    });
    if (!hasMotion) {
      let fastVox = _v4FastStaticCache.get(v4Src);
      if (!fastVox) {
        try {
          const v = voxelizeV4AssetFast(v4Src, { voxelCm: 10 });
          let minY = Infinity;
          for (const p of Object.values(v.parts ?? {})) {
            if (p.offset[1] < minY) minY = p.offset[1];
          }
          if (Number.isFinite(minY) && minY > 0) {
            for (const p of Object.values(v.parts ?? {})) {
              p.offset[1] -= minY;
              p.pivot[1] -= minY;
            }
          }
          fastVox = v;
          _v4FastStaticCache.set(v4Src, fastVox);
        } catch {
          fastVox = undefined;
        }
      }
      if (fastVox) {
        return bakeSpritesheetNativePT(fastVox, opts, ptRenderer);
      }
    }
  }
  // v4_pt dan v4_voxel keduanya memakai SATU renderer V4MeshRenderer + V4TrianglePathTracer
  // (hanya tahap persiapannya yang berbeda: mesh asli vs greedy mesh hasil voxelisasi).
  const useUnifiedPT = v4Mode === 'v4_pt' || v4Mode === 'v4_voxel';
  // Bayangan ikut mode render: PCF (v4_fast) pakai shadow map; v4_pt & v4_voxel pakai PT.
  const gshadowPT = useUnifiedPT && pt.gshadowPT !== false;
  // Satukan pipeline V4 utuh, V4 → Voxelized, V4 hancur (rubble), dan aset voxel ke SATU renderer
  // V4MeshRenderer + V4TrianglePathTracer lewat greedyMeshFromVoxelAsset (1× trace
  // combined, lighting 100% identik, ground shadow ter-crop + siluet kontak identik).
  const v4ForVoxel = !v4Src && useUnifiedPT && pt.ptBvhEnabled !== false ? getSharedV4Renderer() : null;
  const useGreedyVoxelPT = !!(v4ForVoxel && v4ForVoxel.hasPT);
  // Sprite utama (gMode 'none') di v4_pt / v4_voxel: trace SEKALI combined (mesh + ground catcher);
  // layer mesh jadi sprite, layer ground disimpan untuk sheet bayangan (crop + skala ppv).
  const captureGroundMain =
    gMode === 'none' && (!!v4Src || useGreedyVoxelPT) && gshadowPT && useUnifiedPT && pt.ptBvhEnabled !== false;
  const groundLayerSig = JSON.stringify([
    bs.sunAzimuth, bs.sunElevation, bs.sunIntensity, bs.ambientIntensity, bs.gamma, bs.sharpen,
    pt.sunSoftness, pt.giBounces, pt.giStrength, pt.shadowDarkness ?? 1, pt.groundBounceStrength ?? 100, pt.denoise, pt.toneMap, pt.maxDomeDist,
    pt.ptBvhEnabled, pt.ptBvhSplit, pt.ptBvhLeafSize, pt.ptPack3Texels, pt.ptProgressive, pt.ptSppPerPass,
    pt.ptQmcR2, pt.ptRussianRoulette, pt.ptAtrous, pt.ptShadowAnyHit, pt.ptMeshQuality,
    opts.terrainPalette ?? null,
  ]);
  const wantShadowBounds = gMode !== 'none' || captureGroundMain;
  interface Job { angleId: number; gameAngle: VoxelAngleId; yawDeg: number; anim: string; f: number; timeSec: number; row: number }
  const jobs: Job[] = [];
  let row = 0;
  for (const dir8 of opts.angles) {
    const angle = VOXEL_8_ANGLES.find((a) => a.id === dir8) ?? VOXEL_8_ANGLES[0];
    for (const anim of opts.anims) {
      const clip = resolveCharClip(char, anim);
      const dur = clip?.duration ?? 1;
      const cols = clipCols(anim);
      for (let f = 0; f < cols; f++) {
        let ratio: number;
        if (opts.deathShadowFrameIndex !== undefined && anim === 'death' && cols <= 1) {
          const fullCols = Math.max(2, Math.min(8, clip?.frames ?? bs.framesUnit ?? 2));
          const rawIdx = Math.round(opts.deathShadowFrameIndex);
          // Nilai negatif dihitung dari belakang: -1 = frame terakhir, -2 = terakhir - 1.
          const idx = rawIdx < 0 ? Math.max(0, fullCols + rawIdx) : Math.max(0, Math.min(fullCols - 1, rawIdx));
          ratio = frameTimeRatio('death', idx, fullCols, clip, bs.phaseOffset);
        } else {
          ratio = frameTimeRatio(anim, f, cols, clip, bs.phaseOffset);
        }
        jobs.push({ angleId: angle.id, gameAngle: angle.gameAngle, yawDeg: angle.yawDeg, anim, f, timeSec: ratio * dur, row });
      }
      row++;
    }
  }

  try {
    // Pass 1: union of CPU bounds + PT bounds across all jobs.
    // Single pass also captures mesh-only bounds when captureGroundMain is active (cuts bound work in half).
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    let mMinX = Infinity, mMaxX = -Infinity, mMinY = Infinity, mMaxY = -Infinity;
    let minDepth = Infinity, maxDepth = -Infinity;
    let gMinX = Infinity, gMaxX = -Infinity, gMinZ = Infinity, gMaxZ = -Infinity;
    for (const job of jobs) {
      const b = measureFastBakeBounds(char, job.yawDeg, job.anim, job.timeSec, wantShadowBounds, bs);
      if (Number.isFinite(b.minX)) {
        minX = Math.min(minX, b.minX); maxX = Math.max(maxX, b.maxX);
        minY = Math.min(minY, b.minY); maxY = Math.max(maxY, b.maxY);
      }
      const pb = measurePTBakeBounds(char, job.yawDeg, job.anim, job.timeSec, wantShadowBounds, renderSettings);
      minX = Math.min(minX, pb.minX); maxX = Math.max(maxX, pb.maxX);
      minY = Math.min(minY, pb.minY); maxY = Math.max(maxY, pb.maxY);
      minDepth = Math.min(minDepth, pb.minDepth); maxDepth = Math.max(maxDepth, pb.maxDepth);
      gMinX = Math.min(gMinX, pb.groundMinX); gMaxX = Math.max(gMaxX, pb.groundMaxX);
      gMinZ = Math.min(gMinZ, pb.groundMinZ); gMaxZ = Math.max(gMaxZ, pb.groundMaxZ);
      if (captureGroundMain) {
        const mb = measureFastBakeBounds(char, job.yawDeg, job.anim, job.timeSec, false, bs);
        if (Number.isFinite(mb.minX)) {
          mMinX = Math.min(mMinX, mb.minX); mMaxX = Math.max(mMaxX, mb.maxX);
          mMinY = Math.min(mMinY, mb.minY); mMaxY = Math.max(mMaxY, mb.maxY);
        }
        const mpb = measurePTBakeBounds(char, job.yawDeg, job.anim, job.timeSec, false, renderSettings);
        mMinX = Math.min(mMinX, mpb.minX); mMaxX = Math.max(mMaxX, mpb.maxX);
        mMinY = Math.min(mMinY, mpb.minY); mMaxY = Math.max(mMaxY, mpb.maxY);
      }
    }
    if (!Number.isFinite(minX)) { minX = 0; maxX = 1; minY = -1; maxY = 0; }
    if (!Number.isFinite(minDepth)) { minDepth = -1; maxDepth = 1; gMinX = 0; gMaxX = 1; gMinZ = 0; gMaxZ = 1; }
    const PAD = 1;
    // Framing combined (bounds termasuk bayangan) — dipakai untuk render PT saat captureGroundMain.
    const combCellW = Math.max(1, Math.ceil((maxX - minX) * ppv) + PAD * 2);
    const combCellH = Math.max(1, Math.ceil((maxY - minY) * ppv) + PAD * 2);
    const combOriginX = PAD - minX * ppv;
    const combOriginY = PAD - minY * ppv;
    let cellW = combCellW, cellH = combCellH, originX = combOriginX, originY = combOriginY;
    if (captureGroundMain && Number.isFinite(mMinX)) {
      cellW = Math.max(1, Math.ceil((mMaxX - mMinX) * ppv) + PAD * 2);
      cellH = Math.max(1, Math.ceil((mMaxY - mMinY) * ppv) + PAD * 2);
      originX = PAD - mMinX * ppv;
      originY = PAD - mMinY * ppv;
    }
    const anchorX = Math.round((originX / cellW) * 10000) / 10000;
    const anchorY = Math.round((originY / cellH) * 10000) / 10000;

    const frames: BakeManifestFrame[] = [];
    // GPU PT renderer handles clamping to MAX_TEXTURE_SIZE internally — do not apply the CPU 880px cap.
    const SS = Math.max(1, Math.min(4, Math.round(bs.maxSupersample)));

    // Direct V4 polygon Path Tracing / ShadowMap — OR route through proven Voxel PT pipeline when 'v4_voxel' is selected.
    // Dengan Greedy Meshing aktif (port voxelgenerator3 meshFromVoxel), 'v4_voxel'
    // memakai mesh quad gabungan hasil voxelization lewat V4MeshRenderer (Triangle
    // PT / ShadowMap yang sama dengan v4_fast/v4_pt, primitif jauh lebih sedikit).
    let greedyMeshActive = false;
    // PENJAGA mode v4 PT (Fase 1b): voxelisasi UTUH hanya di cabang v4_voxel ini.
    // Di mode v4_pt / v4_fast, bake memakai mesh langsung (di bawah) — TIDAK PERNAH
    // voxelize, kecuali untuk keruntuhan (resolveRubble). Jangan pindahkan blok
    // ini keluar dari cabang v4_voxel.
    if (v4Src && v4Mode === 'v4_voxel') {
      // Aset beranimasi (aset statis sudah dialihkan ke fastVox sebelum Pass 1 di atas).
      const v4 = getSharedV4Renderer();
      if (v4) {
        const gmChar = await getOrGreedyMeshV4Async(v4Src, { floraCropVox: bs.floraCropVox, surfaceOnly: true });
        const gm = gmChar
          ? (gmChar as VoxelCharacter & { __greedyMesh?: GreedyMeshResult }).__greedyMesh
          : undefined;
        if (gm && gm.parts.length) {
          const groundedGmSrc = groundV4Source(v4Src);
          if (_lastV4SrcRef !== groundedGmSrc || !_lastV4SrcGreedy) {
            v4.loadGreedyMesh(gm, char.animations as Record<string, unknown> | undefined);
            _lastV4SrcRef = groundedGmSrc;
            _lastV4SrcGreedy = true;
          }
          greedyMeshActive = true;
        }
      }
      if (!greedyMeshActive) {
        const voxChar = await getOrVoxelizeV4Async(v4Src, { floraCropVox: bs.floraCropVox, surfaceOnly: true });
        if (voxChar) {
          return bakeSpritesheetNativePT(voxChar, opts, ptRenderer);
        }
      }
    }
    if (useGreedyVoxelPT && v4ForVoxel) {
      let gm = _greedyFromVoxelCache.get(char);
      if (!gm) {
        gm = greedyMeshFromVoxelAsset(
          { ...char, id: char.name || 'voxel' } as unknown as Parameters<typeof greedyMeshFromVoxelAsset>[0],
          { voxelCm: 10, keepOrigin: true },
        );
        _greedyFromVoxelCache.set(char, gm);
      }
      if (gm.parts.length) {
        if (_lastV4SrcRef !== char || !_lastV4SrcGreedy) {
          v4ForVoxel.loadGreedyMesh(gm, char.animations as Record<string, unknown> | undefined);
          _lastV4SrcRef = char;
          _lastV4SrcGreedy = true;
        }
        greedyMeshActive = true;
      }
    }
    if (v4Src || (useGreedyVoxelPT && greedyMeshActive)) {
      const v4 = v4Src ? getSharedV4Renderer() : v4ForVoxel;
      if (v4) {
        if (v4Src && !greedyMeshActive) {
          const groundedV4Src = groundV4Source(v4Src);
          if (_lastV4SrcRef !== groundedV4Src || _lastV4SrcGreedy || _lastV4LoadBoost !== getV4MeshTessBoost()) {
            v4.loadAsset(groundedV4Src, char.animations as Record<string, unknown> | undefined);
            _lastV4SrcRef = groundedV4Src;
            _lastV4SrcGreedy = false;
            _lastV4LoadBoost = getV4MeshTessBoost();
          }
        }
        const sheet = document.createElement('canvas');
        sheet.width = maxCols * cellW;
        sheet.height = Math.max(1, rows) * cellH;
        const sctx = sheet.getContext('2d')!;
        sctx.imageSmoothingEnabled = false;
        const isPreview = gMode === 'combined';
        const isShadowOnly = gMode === 'shadowOnly';
        const captureMain = captureGroundMain;
        // Framing render PT: combined bounds saat captureMain, selain itu = sel sheet.
        const renderW = captureMain ? combCellW : cellW;
        const renderH = captureMain ? combCellH : cellH;
        const renderCX = captureMain ? combOriginX : originX;
        const renderCY = captureMain ? combOriginY : originY;
        const cropOffX = renderCX - originX;
        const cropOffY = renderCY - originY;
        const v4SS = Math.max(1, Math.min(4, SS));
        const v4Spp = Math.max(2, Math.min(16, (bs.aoRays ?? 4) * 2));
        let lastYieldMs = typeof performance !== 'undefined' ? performance.now() : 0;
        for (let ji = 0; ji < jobs.length; ji++) {
          const job = jobs[ji];
          // Sheet bayangan: ambil layer ground dari trace sprite utama (cache), skala ke ppv bayangan.
          // Kecuali pose death: trace ground-only sendiri dengan frame death tertentu (caster).
          if (isShadowOnly && gshadowPT && job.anim !== 'death') {
            const hit = findGroundShadowLayer(char, job.yawDeg, job.anim, job.timeSec, groundLayerSig);
            if (hit) {
              const dx = job.f * cellW, dy = job.row * cellH;
              const sw = hit.w, sh = hit.h;
              const srcA = hit.alpha, srcCov = hit.covered;
              const { img, u32 } = ensureShadowCellBuf(sctx, cellW, cellH);
              const invPpv = 1 / ppv;
              const scaleRatio = hit.ppv * invPpv;
              const offX = -originX * scaleRatio + hit.originX;
              const offY = -originY * scaleRatio + hit.originY;
              // Precompute source X ranges per output column (avoids repeating per row)
              if (_ix0Scratch.length < cellW) {
                _ix0Scratch = new Int32Array(cellW);
                _ix1Scratch = new Int32Array(cellW);
              }
              const ix0Arr = _ix0Scratch, ix1Arr = _ix1Scratch;
              for (let cx = 0; cx < cellW; cx++) {
                const sx0 = cx * scaleRatio + offX;
                const sx1 = sx0 + scaleRatio;
                let ix0 = Math.floor(sx0), ix1 = Math.ceil(sx1);
                if (ix1 <= ix0) { ix0 = Math.floor((sx0 + sx1) * 0.5); ix1 = ix0 + 1; }
                ix0Arr[cx] = ix0 < 0 ? 0 : ix0;
                ix1Arr[cx] = ix1 > sw ? sw : ix1;
              }
              const dd = img.data;
              const cellN = cellW * cellH;
              if (_shOutAScratch.length < cellN) {
                _shOutAScratch = new Uint8Array(cellN);
                _shNextAScratch = new Uint8Array(cellN);
                _shHasGroundScratch = new Uint8Array(cellN);
              }
              const outA = _shOutAScratch.subarray(0, cellN);
              const nextA = _shNextAScratch.subarray(0, cellN);
              const hasG = _shHasGroundScratch.subarray(0, cellN);
              outA.fill(0);
              hasG.fill(0);
              for (let cy = 0; cy < cellH; cy++) {
                const sy0 = cy * scaleRatio + offY;
                const sy1 = sy0 + scaleRatio;
                let iy0 = Math.floor(sy0), iy1 = Math.ceil(sy1);
                if (iy1 <= iy0) { iy0 = Math.floor((sy0 + sy1) * 0.5); iy1 = iy0 + 1; }
                if (iy0 < 0) iy0 = 0;
                if (iy1 > sh) iy1 = sh;
                if (iy1 <= iy0) continue;
                const outRow = cy * cellW;
                for (let cx = 0; cx < cellW; cx++) {
                  const ix0 = ix0Arr[cx], ix1 = ix1Arr[cx];
                  if (ix1 <= ix0) continue;
                  // Rata-rata alpha HANYA dari texel yang punya sampel ground (mask coverage).
                  // Texel tertutup mesh/sprite dilewati -> penumbra tetap lembut, siluet tidak pudar.
                  let sumA = 0, cnt = 0, miss = 0;
                  for (let yy = iy0; yy < iy1; yy++) {
                    const rowOff = yy * sw;
                    for (let xx = ix0; xx < ix1; xx++) {
                      const p = rowOff + xx;
                      if (!srcCov[p]) { miss++; continue; }
                      sumA += srcA[p];
                      cnt++;
                    }
                  }
                  if (cnt > 0) {
                    let a = Math.round(sumA / cnt);
                    // Baris pertama (perbatasan crop sprite): gelapkan lembut (1.5×), lalu di-mix dengan sekelilingnya.
                    if (miss > 0) a = a * 1.5 > 255 ? 255 : Math.round(a * 1.5);
                    outA[outRow + cx] = a;
                    hasG[outRow + cx] = miss > 0 ? 2 : 1;
                  }
                }
              }
              // Mix baris pertama (hasG === 2) dengan piksel ground sekelilingnya agar transisi halus.
              nextA.set(outA);
              for (let cy = 0; cy < cellH; cy++) {
                const row = cy * cellW;
                const y0 = cy > 0 ? cy - 1 : 0;
                const y1 = cy + 1 < cellH ? cy + 1 : cellH - 1;
                for (let cx = 0; cx < cellW; cx++) {
                  const idx = row + cx;
                  if (hasG[idx] !== 2) continue;
                  const x0 = cx > 0 ? cx - 1 : 0;
                  const x1 = cx + 1 < cellW ? cx + 1 : cellW - 1;
                  let sumN = 0, cntN = 0;
                  for (let yy = y0; yy <= y1; yy++) {
                    const r2 = yy * cellW;
                    for (let xx = x0; xx <= x1; xx++) {
                      const nIdx = r2 + xx;
                      if (nIdx !== idx && hasG[nIdx] > 0) {
                        sumN += outA[nIdx];
                        cntN++;
                      }
                    }
                  }
                  if (cntN > 0) {
                    nextA[idx] = Math.round(outA[idx] * 0.5 + (sumN / cntN) * 0.5);
                  }
                }
              }
              outA.set(nextA);
              // Dilasi ke dalam 2 piksel (tanpa blur/decay, hanya ke !hasG sisa crop sprite).
              for (let pass = 0; pass < 2; pass++) {
                nextA.set(outA);
                for (let cy = 0; cy < cellH; cy++) {
                  const row = cy * cellW;
                  const y0 = cy > 0 ? cy - 1 : 0;
                  const y1 = cy + 1 < cellH ? cy + 1 : cellH - 1;
                  for (let cx = 0; cx < cellW; cx++) {
                    const idx = row + cx;
                    if (hasG[idx] || outA[idx] > 8) continue;
                    const x0 = cx > 0 ? cx - 1 : 0;
                    const x1 = cx + 1 < cellW ? cx + 1 : cellW - 1;
                    let mx = 0;
                    for (let yy = y0; yy <= y1; yy++) {
                      const r2 = yy * cellW;
                      for (let xx = x0; xx <= x1; xx++) {
                        const v = outA[r2 + xx];
                        if (v > mx) mx = v;
                      }
                    }
                    if (mx > 8) nextA[idx] = mx;
                  }
                }
                outA.set(nextA);
              }
              if (_IS_LE) {
                for (let i = 0; i < cellN; i++) {
                  const a = outA[i];
                  if (a > 8) u32[i] = 0xff000000 | a;
                }
              } else {
                for (let i = 0; i < cellN; i++) {
                  const a = outA[i];
                  if (a > 8) {
                    const o = i * 4;
                    dd[o] = a; dd[o + 3] = 255;
                  }
                }
              }
              sctx.putImageData(img, dx, dy);
              frames.push({ key: `${job.angleId}_${job.anim}_${fKey(job.f)}`, angle: job.gameAngle, angle8: job.angleId, anim: job.anim, frame: job.f, x: dx, y: dy, w: cellW, h: cellH, anchorX, anchorY });
              continue;
            }
          }
          // Trace combined + capture layer ground (presentLayer(2)) untuk SEMUA
          // shadowOnly PT — jalur groundAlphaOnly sendiri menghasilkan kosong di
          // sebagian sudut (mis. dir8 0/1 humanoid → rect 1x1).
          const deathDirectGround = isShadowOnly && gshadowPT;
          const v4Res = v4.bakeSprite(job.yawDeg, job.anim, job.timeSec, {
            voxelCm: 10,
            voxelScale: ppv,
            ss: v4SS,
            sunAzimuth: bs.sunAzimuth,
            sunElevation: bs.sunElevation,
            sunIntensity: bs.sunIntensity,
            ambientIntensity: bs.ambientIntensity,
            softShadows: true,
            sunSoftness: pt.sunSoftness,
            aaFilter: v4SS <= 1 ? 'box' : (isPreview ? 'lanczos' : 'bilinear'),
            sharpen: bs.sharpen,
            gamma: bs.gamma,
            spp: v4Spp,
            bounces: pt.giBounces,
            giStrength: pt.giStrength,
            shadowDarkness: pt.shadowDarkness ?? 1,
            groundBounceStrength: Math.max(0, Math.min(100, pt.groundBounceStrength ?? 100)) / 100,
            groundColor: resolvePTGroundBounceColor(opts.terrainPalette),
            denoise: pt.denoise,
            // BVH + optimasi path tracer (port voxelgenerator-v4-bvh) dari panel popup V4 renderer
            ptFlags: {
              bvhEnabled: pt.ptBvhEnabled,
              splitMethod: pt.ptBvhSplit,
              leafSize: pt.ptBvhLeafSize,
              pack3Texels: pt.ptPack3Texels,
              progressive: pt.ptProgressive,
              samplesPerPass: pt.ptSppPerPass,
              qmcR2: pt.ptQmcR2,
              russianRoulette: pt.ptRussianRoulette,
              atrousDenoise: pt.ptAtrous,
              shadowAnyHit: pt.ptShadowAnyHit,
            },
            // ShadowOnly & main: PT dipakai untuk v4_pt & v4_voxel (satu jalur render V4 PT).
            // Mode v4_fast (PCF) tetap memakai shadow map.
            usePT: isShadowOnly ? gshadowPT : useUnifiedPT,
            groundAlphaOnly: isShadowOnly && gshadowPT && !deathDirectGround,
            captureGroundLayer: deathDirectGround ? true : (isShadowOnly ? false : captureMain),
            // Auto-lift death dilakukan di V4MeshRenderer sebesar -mnY (bukan fixed 0.8).
            liftY: 0,
            keepCanvasSize: true,
            skipCanvasSS: true,
            reuseCanvas1x: !deathDirectGround,
            // Exact 1:1 atlas cell framing matching voxel.ts (zero fit<1 shrinking, exact anchor feet alignment)
            frameOverride: {
              wRaw: renderW,
              hRaw: renderH,
              centerX: renderCX,
              centerY: renderCY,
              pxPerM: ppv * 10,
              noGroundShadow: gMode === 'none' && !captureMain && !deathDirectGround,
              shadowOnly: deathDirectGround ? false : isShadowOnly,
            },
          });
          if (captureMain && v4Res?.groundAlpha && v4Res.groundCovered && v4Res.groundW && v4Res.groundH) {
            storeGroundShadowLayer(char, {
              yawDeg: job.yawDeg, anim: job.anim, timeSec: job.timeSec, sig: groundLayerSig,
              ppv, originX: renderCX, originY: renderCY,
              w: v4Res.groundW, h: v4Res.groundH,
              alpha: v4Res.groundAlpha, covered: v4Res.groundCovered,
            });
          }
          const dx = job.f * cellW, dy = job.row * cellH;
          if (deathDirectGround) {
            if (v4Res?.groundAlpha && v4Res.groundW === cellW && v4Res.groundH === cellH) {
              const { img, u32 } = ensureShadowCellBuf(sctx, cellW, cellH);
              const ga = v4Res.groundAlpha;
              if (_IS_LE) {
                for (let i = 0; i < ga.length; i++) {
                  const a = ga[i];
                  if (a > 8) u32[i] = 0xff000000 | a;
                }
              } else {
                const dd = img.data;
                for (let i = 0; i < ga.length; i++) {
                  const a = ga[i];
                  if (a > 8) { const o = i * 4; dd[o] = a; dd[o + 3] = 255; }
                }
              }
              sctx.putImageData(img, dx, dy);
            } else if (v4Res?.groundCanvas1x) {
              const gc = document.createElement('canvas');
              gc.width = cellW; gc.height = cellH;
              const gctx = gc.getContext('2d')!;
              gctx.drawImage(v4Res.groundCanvas1x, 0, 0, cellW, cellH);
              encodeGroundShadowRgbZ(gc);
              sctx.drawImage(gc, dx, dy);
            }
          } else if (v4Res) {
            if (captureMain) {
              let sx = cropOffX, sy = cropOffY, sw = cellW, sh = cellH, ox = 0, oy = 0;
              if (sx < 0) { ox = -sx; sw -= ox; sx = 0; }
              if (sy < 0) { oy = -sy; sh -= oy; sy = 0; }
              if (sx + sw > v4Res.canvas1x.width) sw = v4Res.canvas1x.width - sx;
              if (sy + sh > v4Res.canvas1x.height) sh = v4Res.canvas1x.height - sy;
              if (sw > 0 && sh > 0) sctx.drawImage(v4Res.canvas1x, sx, sy, sw, sh, dx + ox, dy + oy, sw, sh);
            } else {
              sctx.drawImage(v4Res.canvas1x, dx, dy);
            }
          }
          frames.push({ key: `${job.angleId}_${job.anim}_${fKey(job.f)}`, angle: job.gameAngle, angle8: job.angleId, anim: job.anim, frame: job.f, x: dx, y: dy, w: cellW, h: cellH, anchorX, anchorY });
          // Yield only when a frame budget (~16ms) has elapsed to keep UI smooth without 4ms/frame timer clamping
          if (ji + 1 < jobs.length && typeof window !== 'undefined') {
            const nowMs = performance.now();
            if (nowMs - lastYieldMs >= 16) {
              lastYieldMs = nowMs;
              await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
            }
          }
        }
        return {
          canvas: sheet,
          manifest: { spriteSize: cellH, cellWidth: cellW, cellHeight: cellH, pxPerVoxel: ppv, cols: maxCols, rows, frames },
        };
      }
    }

    const sheet = document.createElement('canvas');
    sheet.width = maxCols * cellW;
    sheet.height = Math.max(1, rows) * cellH;
    const sctx = sheet.getContext('2d')!;
    sctx.imageSmoothingEnabled = false;

    const frameOverride: PTFrame = {
      minX, maxX, minY, maxY, minDepth, maxDepth,
      groundMinX: gMinX, groundMaxX: gMaxX, groundMinZ: gMinZ, groundMaxZ: gMaxZ,
      fitScale: ppv,
      originX: -minX * ppv,
      groundY: -minY * ppv,
      baseW: cellW,
      baseH: cellH,
      margin: PAD,
    };

    for (const job of jobs) {
      const { output } = await ptRenderer.bake(char, {
        yawDeg: job.yawDeg,
        frame: job.f,
        animName: job.anim,
        viewW: cellW,
        viewH: cellH,
        settings: { ...renderSettings, maxSupersample: SS },
        timeSec: job.timeSec,
        frameOverride,
        groundShadowMode: gMode,
      });
      const dx = job.f * cellW, dy = job.row * cellH;
      sctx.drawImage(output.canvas1x, dx, dy);
      frames.push({ key: `${job.angleId}_${job.anim}_${fKey(job.f)}`, angle: job.gameAngle, angle8: job.angleId, anim: job.anim, frame: job.f, x: dx, y: dy, w: cellW, h: cellH, anchorX, anchorY });
      if (ptRenderer.isContextLost) throw new Error('PT context lost during bake');
    }
    return {
      canvas: sheet,
      manifest: { spriteSize: cellH, cellWidth: cellW, cellHeight: cellH, pxPerVoxel: ppv, cols: maxCols, rows, frames },
    };
  } catch (e) {
    console.warn('PT bake failed, falling back to CPU bake for this asset:', e);
    return gMode === 'shadowOnly'
      ? bakeGroundShadowSheet(char, { angles: opts.angles, pxPerVoxel: ppv, bakeSettings: bs })
      : bakeSpritesheetNative(char, { ...opts, groundShadow: gMode === 'combined' });
  }
}

function fKey(f: number): number { return f; }

export type VoxelCollapseKind = 'building' | 'wall' | 'gate' | 'bridge' | 'field' | 'artillery' | 'tree';

export function getCollapseKindForRegistryId(regId?: string | null): VoxelCollapseKind {
  if (!regId) return 'building';
  const r = resolveRegistryId(regId) ?? regId;
  if (r.startsWith('wall.')) return 'wall';
  if (r === 'structure.main_gate') return 'gate';
  if (r === 'structure.bridge') return 'bridge';
  if (r === 'structure.resource_field') return 'field';
  if (r === 'siege.heavy_artillery' || r === 'siege.direct_artillery') return 'artillery';
  // Ryan 23 Des: pohon/rumpun flora runtuh ala tebang — tunggul + batang roboh + daun hangus.
  if (r.startsWith('prop.flora.') || r.startsWith('prop.tree.') || r.startsWith('tree.')) return 'tree';
  return 'building';
}

export interface VoxelCollapseOptions {
  kind?: VoxelCollapseKind;
  isWallOrGate?: boolean;
  bakeSettings?: Partial<VoxelBakeSettings>;
  heightRatio?: number;
  spreadFactor?: number;
  scorchIntensity?: number;
  /** Seed runtuh eksplisit; tanpa ini diturunkan deterministik dari bbox aset. */
  seed?: number;
  /** Batas dimensi grid runtuh V4 (36..112, default 72 — generator voxelgenerator4). */
  maxGrid?: number;
}

const collapseCharCache = new WeakMap<VoxelCharacter, Map<string, VoxelCharacter>>();

/**
 * Build realistic ruins from a voxel model's OWN voxels tailored by object kind:
 * - wall/gate: directional V-breach crater opening through center + flanking jagged battlements
 * - building: asymmetric corner-impact slope + draped tilted roof slab + scorched rubble
 * - bridge: collapsed center chasm over water with jagged drooping edge spans
 * - field: cratered & scorched farmland without tall fake mounds
 * - artillery: toppled sideways & scorched wreckage frame
 * - tree: felled tree — jagged stump + toppled scorched trunk along one deterministic
 *   fall direction + scattered leaf litter near the crown landing zone
 * Large meshes run fracture/rubble simulation on 20cm (2×2×2) flat TypedArrays (zero-GC BFS)
 * then upsample back to 10cm while keeping crisp 10cm lower wall detail. Cached per char+tuning.
 */
/**
 * Upsample VoxelCharacter x k per sumbu (nearest-neighbor) — dipakai setelah
 * voxelisasi HANCUR yang kasar (Fase 1b): hasil collapse di-upsample balik ke
 * grid 10cm supaya ukuran dunia tetap benar (renderer menghitung ukuran dari
 * jumlah voxel x 0,1 m dan TIDAK membaca voxelCm — bug 23 Des).
 */
export function upsampleVoxelCharacter(char: VoxelCharacter, k: number): VoxelCharacter {
  if (k <= 1) return char;
  const parts: Record<string, VoxelPart> = {};
  for (const [name, p] of Object.entries(char.parts ?? {})) {
    const [sx, sy, sz] = p.size;
    const layers: string[] = [];
    for (let y = 0; y < sy; y++) {
      const layer = p.layers[y] ?? '';
      const upRows: string[] = [];
      for (let z = 0; z < sz; z++) {
        let seg = '';
        for (let x = 0; x < sx; x++) {
          seg += (layer[z * sx + x] ?? '0').repeat(k);
        }
        for (let rz = 0; rz < k; rz++) upRows.push(seg);
      }
      const upLayer = upRows.join('');
      for (let ry = 0; ry < k; ry++) layers.push(upLayer);
    }
    parts[name] = {
      ...p,
      size: [sx * k, sy * k, sz * k],
      offset: [p.offset[0] * k, p.offset[1] * k, p.offset[2] * k],
      pivot: [p.pivot[0] * k, p.pivot[1] * k, p.pivot[2] * k],
      layers,
    };
  }
  return { ...char, parts };
}

/** Cache hasil voxelisasi HANCUR yang sudah di-upsample (per sumber V4). */
const _v4CollapseCache = new WeakMap<Record<string, unknown>, Map<string, VoxelCharacter>>();

/**
 * Voxelize V4 KHUSUS untuk keruntuhan (Fase 1b, async bertahap): resolusi
 * mengikuti `ruinVoxelPpv` (0.5 -> 20cm, 0.3 -> 30cm, 1 -> 10cm), lalu
 * hasilnya di-upsample balik ke grid 10cm supaya ukuran dunia tetap benar.
 * Dipakai preview Hancur + rubble bake + atlas — BUKAN untuk aset hidup.
 * Di mode v4 PT, inilah SATU-SATUNYA voxelisasi yang boleh jalan.
 */
export async function getOrVoxelizeV4ForCollapse(
  v4Src: Record<string, unknown>,
  bs: Pick<VoxelBakeSettings, 'ruinVoxelPpv' | 'floraCropVox'>,
  opts: V4VoxelizeOptions & { onProgress?: (p: VoxelProgress) => void } = {},
): Promise<VoxelCharacter | null> {
  const rcm = ruinVoxelCm(bs);
  const cropRaw = opts.floraCropVox ?? bs.floraCropVox;
  const key = `collapse@${rcm}@crop${cropRaw}@q${getV4MeshTessBoost()}`;
  let byKey = _v4CollapseCache.get(v4Src);
  if (!byKey) {
    byKey = new Map();
    _v4CollapseCache.set(v4Src, byKey);
  }
  const hit = byKey.get(key);
  if (hit) return hit;
  // Port langsung `voxelizeMesh` dari public/voxelgenerator4.html: sampling
  // permukaan segitiga + palet quantize + key integer packed. Input sama,
  // output voxel sama dengan v4.html, jauh lebih cepat dari konverter lama.
  let vox: VoxelCharacter | null = null;
  try {
    vox = voxelizeV4AssetFast(v4Src, { voxelCm: rcm });
  } catch {
    vox = null;
  }
  if (!vox) return null;
  const out = rcm <= 10 ? vox : upsampleVoxelCharacter(vox, rcm / 10);
  byKey.set(key, out);
  return out;
}

export function collapseVoxelCharacter(
  char: VoxelCharacter,
  options?: VoxelCollapseOptions,
): VoxelCharacter {
  const kind: VoxelCollapseKind = options?.kind ?? (options?.isWallOrGate ? 'wall' : 'building');
  const isWallOrGate = kind === 'wall' || kind === 'gate';
  const bs = normalizeVoxelBakeSettings(options?.bakeSettings);
  const rawRatio = options?.heightRatio ?? (isWallOrGate ? bs.wallRuinHeightRatio : bs.ruinHeightRatio);
  const heightRatio = Math.max(0.08, Math.min(0.8, rawRatio));
  const spreadFactor = Math.max(0.04, Math.min(0.45, options?.spreadFactor ?? bs.ruinSpread));
  const scorchIntensity = Math.max(0, Math.min(1, options?.scorchIntensity ?? bs.ruinScorch));

  const cacheKey = `${kind}|${heightRatio.toFixed(2)}|${spreadFactor.toFixed(2)}|${scorchIntensity.toFixed(2)}|v4r1`;
  let perCharCache = collapseCharCache.get(char);
  const cached = perCharCache?.get(cacheKey);
  if (cached) return cached;

  const parts = Object.values(char.parts ?? {});
  let minY = Infinity, maxY = -Infinity;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const palCharToId = new Map<string, number>();
  const idToChar: string[] = ['0']; // 0 = empty

  for (let pi = 0; pi < parts.length; pi++) {
    const part = parts[pi];
    const [sx, sy, sz] = part.size;
    if (sx <= 0 || sy <= 0 || sz <= 0) continue;
    const layers = part.layers ?? [];
    const ox = part.offset[0], oy = part.offset[1], oz = part.offset[2];
    for (let y = 0; y < sy; y++) {
      const layer = layers[y] ?? '';
      if (!layer) continue;
      const wy = oy + y;
      for (let z = 0; z < sz; z++) {
        const rowOff = z * sx;
        const wz = oz + z;
        for (let x = 0; x < sx; x++) {
          const ch = layer[rowOff + x];
          if (!ch || ch === '0') continue;
          const wx = ox + x;
          if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
          if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
          if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
          if (!palCharToId.has(ch) && idToChar.length < 252) {
            palCharToId.set(ch, idToChar.length);
            idToChar.push(ch);
          }
        }
      }
    }
  }
  if (!Number.isFinite(minY)) return char;

  // Ryan 23 Des: RERUNTUHAN V4 (port public/voxelgenerator4.html, style 'collapsed').
  // Semua kind KECUALI bridge/field memakai mesin runtuh V4: ledakan bomba primer +
  // sekunder (fbm 3D), puing chunk/skirt/chip + gravity settle + BFS grounding,
  // gosong bertingkat, dan BARA emissive yang menyala di render path tracing.
  // Semantik slider (permintaan produksi):
  //   - ruinScorch HANYA mengatur jumlah voxel gosong/bara, BUKAN tingkat kegosongan;
  //   - tingkat kegosongan selalu random(20)+40% (40..60%);
  //   - jumlah bara selalu 1/20 dari total gosong, warnanya random kuning→merah;
  //   - grid runtuh dibatasi ≤112 sel → volume 3D PT kecil → hemat memori GPU
  //     (mengurangi crash / kehilangan konteks WebGL2 saat bake tema besar).
  // Catatan: pemeriksaan lewat `kindStr` (string) agar TS tidak men-allow
  // jalur lama di bawah — jalur lama tetap ada sebagai fallback bridge/field.
  const kindStr = kind as string;
  // Ryan 23 Des: SEMUA reruntuhan kecuali bridge/field memakai mesin runtuh V4
  // (port public/voxelgenerator4.html, style 'collapsed') — TERMASUK POHON,
  // sesuai permintaan produksi: hasil runtuh harus sama dengan preview
  // voxelgenerator4.html (gundukan puing chunky + gosong + BARA emissive).
  // Terverifikasi identik dengan referensi HTML pada input sama
  // (pohon prop.flora.tall: dims 59×19×60, 5977 voxel — persis).
  // Hanya bridge/field yang tetap memakai jalur khususnya (jurang/kawah sawah).
  if (kindStr !== 'bridge' && kindStr !== 'field') {
    const ruinSeed =
      options?.seed ??
      Math.abs(((minX * 73856093) ^ (maxY * 19349663) ^ (maxZ * 83492791)) & 0x7fffffff) % 99991 + 1;
    // Slider resolusi versi hancur (ruinVoxelPpv 0.1..1, default 0.3) = resolusi
    // COMPUTE grid runtuh V4 (36..112 sel): makin tinggi makin halus, makin rendah
    // makin chunky & cepat. UKURAN DUNIA tidak terpengaruh — output runtuh selalu
    // di-upsample balik ke skala voxel aset (fix pohon/bangunan hancur kecil).
    const ruinDetail = Math.max(0.1, Math.min(1, bs.ruinVoxelPpv));
    const v4MaxGrid = options?.maxGrid ?? Math.round(36 + ((ruinDetail - 0.1) / 0.9) * 76);
    const r4 = applyVoxelRuinV4(char, {
      heightRatio,
      spread: spreadFactor,
      scorch: scorchIntensity,
      seed: ruinSeed,
      maxGrid: v4MaxGrid,
    });
    const result = r4.char;
    if (!perCharCache) {
      perCharCache = new Map();
      collapseCharCache.set(char, perCharCache);
    }
    if (perCharCache.size >= 16) {
      const oldest = perCharCache.keys().next().value;
      if (oldest !== undefined) perCharCache.delete(oldest);
    }
    perCharCache.set(cacheKey, result);
    return result;
  }

  const h = (n: number): number => {
    let s = (n ^ 61) ^ (n >>> 16);
    s = (s + (s << 3)) | 0;
    s = s ^ (s >>> 4);
    s = (s + (s << 15)) | 0;
    s = s ^ (s >>> 10);
    return ((s >>> 0) % 10000) / 10000;
  };

  const baseY = minY;
  const maxH = Math.max(1, maxY - baseY);
  const keepHeight = Math.max(isWallOrGate ? 3 : 4, Math.round(maxH * heightRatio));
  const rubbleCapH = Math.max(isWallOrGate ? 5 : 6, Math.round(maxH * Math.min(0.88, heightRatio + 0.14)));
  const spanX = Math.max(6, maxX - minX + 1);
  const spanZ = Math.max(6, maxZ - minZ + 1);
  const radius = Math.max(4, Math.round(Math.hypot(spanX, spanZ) * spreadFactor));
  const longAlongX = spanX >= spanZ;
  const midX = (minX + maxX) * 0.5;
  const midZ = (minZ + maxZ) * 0.5;

  // Downsample fracture + rubble calculation to 20cm (2x2x2) for large models, then upsample back to 10cm.
  const STEP = kind === 'building' || isWallOrGate ? (maxH >= 44 || spanX * spanZ >= 1600 ? 2 : 1) : 1;

  const existingPal = char.palette ?? {};
  const scorchCandidates = ['X', 'Y', 'Z', '~', '@', '#', '^', '&', '*', '?', '_', '+'];
  const pickScorchKey = (fallback: string, offset: number): string => {
    for (let k = offset; k < scorchCandidates.length; k++) {
      const cand = scorchCandidates[k];
      if (!(cand in existingPal)) return cand;
    }
    return fallback;
  };
  const sootCh = pickScorchKey('~', 0);
  const ashCh = pickScorchKey('@', 1);
  const charWoodCh = pickScorchKey('#', 2);
  const ensurePalId = (ch: string): number => {
    const cur = palCharToId.get(ch);
    if (cur !== undefined) return cur;
    const idx = idToChar.length;
    idToChar.push(ch);
    palCharToId.set(ch, idx);
    return idx;
  };
  const sootId = ensurePalId(sootCh);
  const ashId = ensurePalId(ashCh);
  const charWoodId = ensurePalId(charWoodCh);

  const scorchScale = (scorchIntensity / 0.35) * 0.25; // 1/4 dari efek gosong lama
  const nearBreakChance = Math.min(0.225, 0.55 * scorchScale);
  const generalChance = Math.min(0.2125, 0.3 * scorchScale);
  const scorchIdFn = (x: number, y: number, z: number, origId: number, nearBreak: boolean): number => {
    if (scorchIntensity <= 0.001) return origId;
    const qx = Math.floor(x / 3);
    const qz = Math.floor(z / 3);
    const qy = Math.floor((y - baseY) / 3);
    const burnRoll = h(qx * 97 + qy * 37 + qz * 151 + 19);
    if (nearBreak && burnRoll < nearBreakChance) {
      return burnRoll < nearBreakChance * 0.44 ? sootId : ashId;
    }
    if (burnRoll < generalChance) {
      return burnRoll < generalChance * 0.4 ? sootId : burnRoll < generalChance * 0.73 ? ashId : charWoodId;
    }
    return origId;
  };

  const gMinX = Math.floor(minX) - radius - 4;
  const gMinZ = Math.floor(minZ) - radius - 4;
  const gW = Math.max(6, Math.ceil(maxX) - gMinX + radius + 6);
  const gD = Math.max(6, Math.ceil(maxZ) - gMinZ + radius + 6);

  // Special crisp 10cm collapses for bridge (broken center chasm), field (scorch craters), and artillery (tipped wreck)
  const encodeFinalGrid = (
    outIds: Uint8Array,
    sx2: number,
    sy2: number,
    sz2: number,
    oMinX: number,
    oMinY: number,
    oMinZ: number,
  ): VoxelCharacter => {
    const outLayerSize = sx2 * sz2;
    const idToAsciiByte = new Uint8Array(idToChar.length);
    let allAscii = true;
    for (let i = 0; i < idToChar.length; i++) {
      const code = idToChar[i].charCodeAt(0);
      if (code > 127 || idToChar[i].length !== 1) { allAscii = false; break; }
      idToAsciiByte[i] = code;
    }
    const layers: string[] = new Array(sy2);
    if (allAscii && typeof TextDecoder !== 'undefined') {
      const decoder = new TextDecoder('ascii');
      const rowBuf = new Uint8Array(outLayerSize);
      for (let y = 0; y < sy2; y++) {
        const base = y * outLayerSize;
        for (let i = 0; i < outLayerSize; i++) rowBuf[i] = idToAsciiByte[outIds[base + i]];
        layers[y] = decoder.decode(rowBuf);
      }
    } else {
      const rowChars = new Array<string>(outLayerSize);
      for (let y = 0; y < sy2; y++) {
        const base = y * outLayerSize;
        for (let i = 0; i < outLayerSize; i++) rowChars[i] = idToChar[outIds[base + i]];
        layers[y] = rowChars.join('');
      }
    }
    const result: VoxelCharacter = {
      name: `${char.name ?? 'Bangunan'} (reruntuhan)`,
      palette: {
        ...existingPal,
        [sootCh]: existingPal[sootCh] ?? '#1F1B18',
        [ashCh]: existingPal[ashCh] ?? '#38322E',
        [charWoodCh]: existingPal[charWoodCh] ?? '#4F392A',
      },
      parts: {
        ruin: {
          size: [sx2, sy2, sz2],
          pivot: [0, 0, 0],
          offset: [oMinX, oMinY, oMinZ],
          layers,
        },
      },
      animations: {
        rest: { duration: 1, loop: true, tracks: {} },
      },
    };
    if (!perCharCache) {
      perCharCache = new Map();
      collapseCharCache.set(char, perCharCache);
    }
    if (perCharCache.size >= 16) {
      const oldest = perCharCache.keys().next().value;
      if (oldest !== undefined) perCharCache.delete(oldest);
    }
    perCharCache.set(cacheKey, result);
    return result;
  };

  if (kind === 'bridge' || kind === 'field' || kind === 'artillery' || kind === 'tree') {
    // Ryan 23 Des (pohon): titik patah batang & arah tumbang deterministik per aset.
    // Mengikuti slider Tuning Hancur: ruinHeightRatio → tinggi tunggul,
    // ruinSpread → jarak luncuran batang, ruinScorch → intensitas hangus (scorchIdFn).
    const stumpRatio = Math.max(0.18, Math.min(0.55, heightRatio * 0.85 + 0.08 * h(spanX * 53 + spanZ * 17 + maxH * 7)));
    const breakY = Math.max(3, Math.round(maxH * stumpRatio));
    const fallReach = Math.max(0.55, Math.min(1.25, 0.6 + spreadFactor * 2.2));
    const fallAng = h(spanX * 29 + spanZ * 41 + maxH * 13) * Math.PI * 2;
    const fallDirX = Math.cos(fallAng);
    const fallDirZ = Math.sin(fallAng);
    const crownSpan = Math.max(1, maxH - breakY);
    let leafPid = -1;

    const pad = kind === 'artillery'
      ? Math.max(4, Math.round(radius * 0.6))
      : kind === 'tree'
        ? Math.max(8, Math.round(maxH * Math.max(0.7, fallReach))) // ruang jatuh mahkota di arah tumbang
        : 2;
    const sx2 = spanX + pad * 2;
    const sy2 = maxH + 3;
    const sz2 = spanZ + pad * 2;
    const oMinX = minX - pad;
    const oMinY = baseY;
    const oMinZ = minZ - pad;
    const outLayerSize = sx2 * sz2;
    const outIds = new Uint8Array(sx2 * sy2 * sz2);

    const fC1X = minX + spanX * (0.34 + 0.14 * h(spanX * 19));
    const fC1Z = minZ + spanZ * (0.38 + 0.16 * h(spanZ * 23));
    const fC2X = minX + spanX * (0.64 + 0.14 * h(spanZ * 29));
    const fC2Z = minZ + spanZ * (0.62 + 0.16 * h(spanX * 31));
    const fRad = Math.max(6, Math.min(spanX, spanZ) * 0.24);
    const tipSign = h(spanX * 41 + maxH * 17) > 0.5 ? 1 : -1;
    const tipDrop = Math.max(2, Math.round((longAlongX ? spanZ : spanX) * 0.18));

    for (let pi = 0; pi < parts.length; pi++) {
      const part = parts[pi];
      const [sx, sy, sz] = part.size;
      if (sx <= 0 || sy <= 0 || sz <= 0) continue;
      const layers = part.layers ?? [];
      const ox = part.offset[0], oy = part.offset[1], oz = part.offset[2];
      for (let y = 0; y < sy; y++) {
        const layer = layers[y] ?? '';
        if (!layer) continue;
        const wy = oy + y;
        const relY = wy - baseY;
        for (let z = 0; z < sz; z++) {
          const rowOff = z * sx;
          const wz = oz + z;
          for (let x = 0; x < sx; x++) {
            const ch = layer[rowOff + x];
            if (!ch || ch === '0') continue;
            const wx = ox + x;
            let pid = palCharToId.get(ch) ?? 1;
            let tx = wx, ty = relY, tz = wz;

            if (kind === 'bridge') {
              const tPos = longAlongX ? (wx - minX) / spanX : (wz - minZ) / spanZ;
              const edgeNoise = (h(Math.floor(wx / 2) * 31 + Math.floor(wz / 2) * 59) - 0.5) * 0.08;
              const distMid = Math.abs(tPos - 0.5) + edgeNoise;
              if (distMid < 0.17) continue; // open broken chasm across center
              if (distMid < 0.25) {
                const slump = Math.max(0, Math.round((0.25 - distMid) * 36));
                ty = Math.max(0, relY - slump);
                pid = scorchIdFn(wx, wy, wz, pid, distMid < 0.21);
              }
            } else if (kind === 'field') {
              const dMin = Math.min(Math.hypot(wx - fC1X, wz - fC1Z), Math.hypot(wx - fC2X, wz - fC2Z));
              const j = (h(Math.floor(wx / 3) * 19 + Math.floor(wz / 3) * 43) - 0.5) * 5;
              if (dMin + j < fRad * 0.65 && relY >= 2) continue;
              if (dMin + j < fRad * 1.15) pid = scorchIdFn(wx, wy, wz, pid, dMin < fRad * 0.75);
            } else if (kind === 'tree') {
              if (relY > maxH * 0.5 && leafPid < 0 && pid > 0) leafPid = pid;
              if (relY <= breakY) {
                // Tunggul sobek: dua lapis teratas diacak agar tampak patah, bukan potong rapi
                if (relY > breakY - 2 && h(wx * 13 + wz * 29 + 7) < 0.45) continue;
                if (relY > breakY - 4) pid = scorchIdFn(wx, wy, wz, pid, true);
              } else {
                // Sebagian mahkota rontok jadi serasah (litter ditempatkan terpisah di bawah)
                if (h(wx * 17 + wz * 31 + relY * 7) < 0.16) continue;
                // Batang & sisa daun tumbang searah fallDir, terbaring rendah di tanah
                const t = relY - breakY;
                tx = Math.round(wx + fallDirX * (t * fallReach));
                tz = Math.round(wz + fallDirZ * (t * fallReach));
                ty = Math.max(1, Math.round(breakY * (0.5 + 0.14 * h(wx * 7 + wz * 11)) + t * 0.14));
                pid = scorchIdFn(wx, wy, wz, pid, true);
              }
            } else {
              if (relY > maxH * 0.84) continue;
              const perpOffset = (longAlongX ? wz - midZ : wx - midX) * tipSign;
              const rollY = relY * 0.86 + perpOffset * 0.36;
              const rollPerp = perpOffset * 0.88 - relY * 0.32;
              ty = Math.max(0, Math.round(rollY - tipDrop * 0.35));
              if (longAlongX) tz = Math.round(midZ + tipSign * rollPerp);
              else tx = Math.round(midX + tipSign * rollPerp);
              if (relY > maxH * 0.45 || perpOffset > 0) {
                pid = scorchIdFn(wx, wy, wz, pid, h(wx * 13 + wz * 29) < 0.55);
              }
            }

            const ix = Math.round(tx - oMinX);
            const iy = Math.round(ty);
            const iz = Math.round(tz - oMinZ);
            if (ix >= 0 && ix < sx2 && iy >= 0 && iy < sy2 && iz >= 0 && iz < sz2) {
              outIds[iy * outLayerSize + iz * sx2 + ix] = pid;
            }
          }
        }
      }
    }

    if (kind === 'artillery' || kind === 'tree') {
      const landX = kind === 'tree' ? midX + fallDirX * (crownSpan * 0.62) : midX;
      const landZ = kind === 'tree' ? midZ + fallDirZ * (crownSpan * 0.62) : midZ;
      const pileCount = kind === 'tree' ? 10 : 6;
      for (let k = 0; k < pileCount; k++) {
        const ang = h(k * 71 + 13) * Math.PI * 2;
        const dist = Math.max(5, radius * (0.45 + 0.55 * h(k * 29 + 3)));
        const sx0 = Math.round(landX + Math.cos(ang) * dist - oMinX);
        const sz0 = Math.round(landZ + Math.sin(ang) * dist - oMinZ);
        for (let dy = 0; dy < 2; dy++) {
          for (let dz = 0; dz < 3; dz++) {
            for (let dx = 0; dx < 3; dx++) {
              const px = sx0 + dx, pz = sz0 + dz;
              if (px >= 0 && px < sx2 && pz >= 0 && pz < sz2) {
                const idx = dy * outLayerSize + pz * sx2 + px;
                if (outIds[idx] === 0) {
                  outIds[idx] =
                    kind === 'tree'
                      ? k % 3 === 0 ? charWoodId : (k % 3 === 1 && leafPid > 0 ? leafPid : ashId)
                      : k % 2 === 0 ? charWoodId : ashId;
                }
              }
            }
          }
        }
      }
    }

    let tMinX = sx2, tMaxX = -1, tMinZ = sz2, tMaxZ = -1, tMaxY = 0;
    for (let y = 0; y < sy2; y++) {
      const yOff = y * outLayerSize;
      for (let z = 0; z < sz2; z++) {
        const zOff = yOff + z * sx2;
        for (let x = 0; x < sx2; x++) {
          if (outIds[zOff + x] !== 0) {
            if (x < tMinX) tMinX = x; if (x > tMaxX) tMaxX = x;
            if (z < tMinZ) tMinZ = z; if (z > tMaxZ) tMaxZ = z;
            if (y > tMaxY) tMaxY = y;
          }
        }
      }
    }
    if (tMaxX < tMinX) return char;
    const fW = tMaxX - tMinX + 1, fH = tMaxY + 1, fD = tMaxZ - tMinZ + 1;
    const tightIds = new Uint8Array(fW * fH * fD);
    for (let y = 0; y < fH; y++) {
      for (let z = 0; z < fD; z++) {
        const srcOff = y * outLayerSize + (z + tMinZ) * sx2 + tMinX;
        tightIds.set(outIds.subarray(srcOff, srcOff + fW), y * (fW * fD) + z * fW);
      }
    }
    return encodeFinalGrid(tightIds, fW, fH, fD, oMinX + tMinX, oMinY, oMinZ + tMinZ);
  }

  const cW = Math.max(4, Math.ceil(gW / STEP));
  const cD = Math.max(4, Math.ceil(gD / STEP));
  const cLayerSize = cW * cD;
  const maxFlankH = isWallOrGate ? Math.max(keepHeight * 2.1, maxH * 0.58) : Math.max(keepHeight * 1.75, maxH * 0.68);
  const cCapH = Math.max(4, Math.ceil(Math.max(rubbleCapH, maxFlankH) / STEP) + 3);
  const coarseGrid = new Uint8Array(cLayerSize * cCapH);
  const colBreak = new Float32Array(cLayerSize);
  colBreak.fill(-1);

  const breachCenter = longAlongX
    ? minX + spanX * (kind === 'gate' ? 0.5 : 0.42 + 0.16 * h(minX * 17 + minZ * 31))
    : minZ + spanZ * (kind === 'gate' ? 0.5 : 0.42 + 0.16 * h(minX * 17 + minZ * 31));
  const breachHalf = Math.max(8, (longAlongX ? spanX : spanZ) * (kind === 'gate' ? 0.24 : 0.28));

  const cornerSeed = Math.floor(h(spanX * 37 + spanZ * 53 + maxH * 13) * 4);
  const impAngle = cornerSeed * (Math.PI / 2) + Math.PI / 4;
  const impDirX = Math.cos(impAngle);
  const impDirZ = Math.sin(impAngle);
  const halfDiag = Math.max(8, Math.hypot(spanX, spanZ) * 0.5);

  const getImpactProj = (wx: number, wz: number): number => {
    const dot = (wx - midX) * (-impDirX) + (wz - midZ) * (-impDirZ);
    return Math.max(0, Math.min(1, 0.5 + dot / (halfDiag * 1.7)));
  };

  const getColBreak = (colIdx: number, wx: number, wz: number): number => {
    let b = colBreak[colIdx];
    if (b < 0) {
      const colX = Math.floor(wx / 3);
      const colZ = Math.floor(wz / 3);
      const colHash = h(colX * 73 + colZ * 199 + 11);
      if (isWallOrGate) {
        const dist = Math.abs((longAlongX ? wx : wz) - breachCenter);
        const t = Math.min(1.5, dist / breachHalf);
        if (t < 0.46) {
          b = Math.round(t * 2.5 * (0.2 + colHash * 0.8));
        } else {
          const ramp = Math.pow(t - 0.36, 1.15);
          b = Math.min(maxFlankH, keepHeight * (0.28 + 1.75 * ramp) * (0.72 + 0.56 * colHash));
        }
      } else {
        const proj = getImpactProj(wx, wz);
        b = Math.min(maxFlankH, keepHeight * (0.28 + 1.38 * Math.pow(proj, 1.25)) * (0.72 + 0.56 * colHash));
      }
      colBreak[colIdx] = b;
    }
    return b;
  };

  const trackRoof = kind === 'building' && maxH >= 36;
  const roofColPid = trackRoof ? new Uint8Array(cLayerSize) : null;
  let roofCellsCount = 0;

  // Sample falling debris onto compact flat typed buffers (bounded sample reservoir at coarse scale).
  const MAX_FALL_SAMPLES = 360;
  const fallWX = new Int16Array(MAX_FALL_SAMPLES);
  const fallWY = new Int16Array(MAX_FALL_SAMPLES);
  const fallWZ = new Int16Array(MAX_FALL_SAMPLES);
  const fallIds = new Uint8Array(MAX_FALL_SAMPLES);
  let fallSeen = 0;
  const fallGridStep = STEP === 2 ? 2 : 1; // already coarsened when STEP=2

  const recordFallSample = (wx: number, wy: number, wz: number, pid: number) => {
    const idx = fallSeen++;
    if (idx < MAX_FALL_SAMPLES) {
      fallWX[idx] = wx;
      fallWY[idx] = wy;
      fallWZ[idx] = wz;
      fallIds[idx] = pid;
    } else {
      const rep = Math.floor(h(wx * 131 + wy * 17 + wz * 7 + idx) * (idx + 1));
      if (rep < MAX_FALL_SAMPLES) {
        fallWX[rep] = wx;
        fallWY[rep] = wy;
        fallWZ[rep] = wz;
        fallIds[rep] = pid;
      }
    }
  };

  // Pass 2: populate 20cm coarse standing grid + capture roof cap + sample falling rubble (zero object allocations).
  let fallStrideTick = 0;
  const roofMinRelY = Math.max(keepHeight + 2, Math.round(maxH * 0.68));
  const roofMaxRelY = Math.round(maxH * 0.94);
  for (let pi = 0; pi < parts.length; pi++) {
    const part = parts[pi];
    const [sx, sy, sz] = part.size;
    if (sx <= 0 || sy <= 0 || sz <= 0) continue;
    const layers = part.layers ?? [];
    const ox = part.offset[0], oy = part.offset[1], oz = part.offset[2];
    for (let y = 0; y < sy; y++) {
      const layer = layers[y] ?? '';
      if (!layer) continue;
      const wy = oy + y;
      const relY = wy - baseY;
      const cy = Math.floor(relY / STEP);
      const inRoofBand = roofColPid !== null && relY >= roofMinRelY && relY <= roofMaxRelY;
      for (let z = 0; z < sz; z++) {
        const rowOff = z * sx;
        const wz = oz + z;
        const cz = Math.floor((wz - gMinZ) / STEP);
        for (let x = 0; x < sx; x++) {
          const ch = layer[rowOff + x];
          if (!ch || ch === '0') continue;
          const pid = palCharToId.get(ch) ?? 1;
          const wx = ox + x;
          const cx = Math.floor((wx - gMinX) / STEP);
          const colIdx = cz * cW + cx;
          if (inRoofBand && roofColPid![colIdx] === 0) {
            roofColPid![colIdx] = pid;
            roofCellsCount++;
          }
          const localBreakH = getColBreak(colIdx, wx, wz);
          if (relY <= localBreakH && cy >= 0 && cy < cCapH) {
            const cIdx = cy * cLayerSize + colIdx;
            if (coarseGrid[cIdx] === 0) coarseGrid[cIdx] = pid;
          } else {
            fallStrideTick++;
            if (fallStrideTick % (fallGridStep * 12) === 0) {
              recordFallSample(Math.round(wx), Math.round(wy), Math.round(wz), pid);
            }
          }
        }
      }
    }
  }

  // Pass 3: Zero-allocation flat-array 6-neighbor BFS on coarse grid from ground (cy = 0).
  const visited = new Uint8Array(coarseGrid.length);
  const queue = new Int32Array(coarseGrid.length);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < cLayerSize; i++) {
    if (coarseGrid[i] !== 0) {
      visited[i] = 1;
      queue[tail++] = i;
    }
  }
  if (tail === 0) {
    // Fallback: seed lowest occupied coarse layer if base had no cy=0 cells
    for (let cy = 1; cy < cCapH && tail === 0; cy++) {
      const off = cy * cLayerSize;
      for (let i = 0; i < cLayerSize; i++) {
        if (coarseGrid[off + i] !== 0) {
          visited[off + i] = 1;
          queue[tail++] = off + i;
        }
      }
    }
  }
  while (head < tail) {
    const cur = queue[head++];
    const cy = Math.floor(cur / cLayerSize);
    const rem = cur - cy * cLayerSize;
    const cz = Math.floor(rem / cW);
    const cx = rem - cz * cW;
    if (cx > 0) {
      const n = cur - 1;
      if (coarseGrid[n] !== 0 && !visited[n]) { visited[n] = 1; queue[tail++] = n; }
    }
    if (cx + 1 < cW) {
      const n = cur + 1;
      if (coarseGrid[n] !== 0 && !visited[n]) { visited[n] = 1; queue[tail++] = n; }
    }
    if (cz > 0) {
      const n = cur - cW;
      if (coarseGrid[n] !== 0 && !visited[n]) { visited[n] = 1; queue[tail++] = n; }
    }
    if (cz + 1 < cD) {
      const n = cur + cW;
      if (coarseGrid[n] !== 0 && !visited[n]) { visited[n] = 1; queue[tail++] = n; }
    }
    if (cy > 0) {
      const n = cur - cLayerSize;
      if (coarseGrid[n] !== 0 && !visited[n]) { visited[n] = 1; queue[tail++] = n; }
    }
    if (cy + 1 < cCapH) {
      const n = cur + cLayerSize;
      if (coarseGrid[n] !== 0 && !visited[n]) { visited[n] = 1; queue[tail++] = n; }
    }
  }

  // Clear floating unvisited standing coarse cells and feed a few to rubble samples.
  let detachedTick = 0;
  for (let i = 0; i < coarseGrid.length; i++) {
    if (coarseGrid[i] !== 0 && !visited[i]) {
      const pid = coarseGrid[i];
      coarseGrid[i] = 0;
      detachedTick++;
      if (detachedTick % 8 === 0) {
        const cy = Math.floor(i / cLayerSize);
        const rem = i - cy * cLayerSize;
        const cz = Math.floor(rem / cW);
        const cx = rem - cz * cW;
        recordFallSample(gMinX + cx * STEP, Math.round(baseY + cy * STEP), gMinZ + cz * STEP, pid);
      }
    }
  }

  // Compute column top height on coarse grid
  const topCY = new Int32Array(cLayerSize);
  for (let colIdx = 0; colIdx < cLayerSize; colIdx++) {
    for (let cy = cCapH - 1; cy >= 0; cy--) {
      if (coarseGrid[cy * cLayerSize + colIdx] !== 0) {
        topCY[colIdx] = cy + 1;
        break;
      }
    }
  }

  // Pass 4: Scatter chunky masonry/timber blocks onto coarse grid (capped at cRubbleCapY).
  const rubbleGrid = new Uint8Array(coarseGrid.length);
  const cRubbleCapY = Math.max(2, Math.min(cCapH, Math.ceil(rubbleCapH / STEP)));
  const CLUMP = 3;
  const fallSampleCount = Math.min(fallSeen, MAX_FALL_SAMPLES);
  for (let k = 0; k < fallSampleCount; k++) {
    const vx = fallWX[k], vy = fallWY[k], vz = fallWZ[k], vid = fallIds[k];
    const qx = Math.floor(vx / CLUMP);
    const qy = Math.floor((vy - baseY) / CLUMP);
    const qz = Math.floor(vz / CLUMP);
    const ang = h(qx * 131 + qy * 17 + qz * 5 + 7) * Math.PI * 2;
    const rr = Math.sqrt(h(qx * 29 + qy * 11 + qz * 3 + 61)) * radius;
    let targetX = vx + Math.cos(ang) * rr;
    let targetZ = vz + Math.sin(ang) * rr;
    let localRubCap = cRubbleCapY;
    if (isWallOrGate) {
      const dist = Math.abs((longAlongX ? targetX : targetZ) - breachCenter);
      if (dist < breachHalf * 0.48) {
        const pushPerp = (h(k * 97 + 11) > 0.5 ? 1 : -1) * Math.max(6, radius * 0.65);
        if (longAlongX) targetZ += pushPerp; else targetX += pushPerp;
        localRubCap = Math.max(1, Math.min(2, cRubbleCapY));
      }
    }
    const destCX = Math.max(0, Math.min(cW - 3, Math.floor((targetX - gMinX) / STEP)));
    const destCZ = Math.max(0, Math.min(cD - 3, Math.floor((targetZ - gMinZ) / STEP)));

    const shapeRoll = h(k * 53 + qx * 17 + qz * 31);
    const cbw = STEP === 2 ? (shapeRoll > 0.6 ? 2 : 1) : shapeRoll > 0.65 ? 4 : 3;
    const cbd = STEP === 2 ? (shapeRoll < 0.4 ? 2 : 1) : shapeRoll < 0.35 ? 4 : 3;
    const cbh = STEP === 2 ? 1 : shapeRoll > 0.72 ? 3 : 2;

    let minTh = Infinity;
    let maxTh = 0;
    for (let dz = 0; dz < cbd; dz++) {
      for (let dx = 0; dx < cbw; dx++) {
        const th = topCY[(destCZ + dz) * cW + (destCX + dx)];
        if (th < minTh) minTh = th;
        if (th > maxTh) maxTh = th;
      }
    }
    if (maxTh >= localRubCap) continue;
    const flatChunk = maxTh - minTh <= 1;
    const targetTop = Math.min(localRubCap, maxTh + cbh);
    const chunkId = scorchIdFn(
      gMinX + destCX * STEP,
      baseY + maxTh * STEP,
      gMinZ + destCZ * STEP,
      vid,
      shapeRoll < 0.45,
    );
    for (let dz = 0; dz < cbd; dz++) {
      for (let dx = 0; dx < cbw; dx++) {
        const px = destCX + dx;
        const pz = destCZ + dz;
        const colIdx = pz * cW + px;
        const colBase = topCY[colIdx];
        if (colBase >= localRubCap) continue;
        const colTop = Math.min(localRubCap, flatChunk ? targetTop : colBase + cbh);
        for (let py = colBase; py < colTop; py++) {
          const idx = py * cLayerSize + colIdx;
          if (coarseGrid[idx] === 0) rubbleGrid[idx] = chunkId;
        }
        if (colTop > topCY[colIdx]) topCY[colIdx] = colTop;
      }
    }
  }

  // Pass 4b: Drape a coherent tilted roof slab onto collapsed buildings so ruins stay recognizable
  if (roofColPid && roofCellsCount >= 6) {
    const shiftCX = Math.round(impDirX * Math.max(2, Math.round((spanX * 0.08) / STEP)));
    const shiftCZ = Math.round(impDirZ * Math.max(2, Math.round((spanZ * 0.08) / STEP)));
    const roofMaxCY = Math.min(cCapH - 1, Math.max(cRubbleCapY + 2, Math.ceil((maxH * 0.62) / STEP)));
    for (let cz = 0; cz < cD; cz++) {
      for (let cx = 0; cx < cW; cx++) {
        const rPid = roofColPid[cz * cW + cx];
        if (rPid === 0) continue;
        if (h(cx * 41 + cz * 83 + 17) < 0.25) continue;
        const destCX = cx + shiftCX;
        const destCZ = cz + shiftCZ;
        if (destCX < 0 || destCX >= cW || destCZ < 0 || destCZ >= cD) continue;
        const destCol = destCZ * cW + destCX;
        const surfaceY = topCY[destCol];
        if (surfaceY >= roofMaxCY) continue;
        const wx = gMinX + destCX * STEP;
        const wz = gMinZ + destCZ * STEP;
        const proj = getImpactProj(wx, wz);
        const roofTopY = Math.min(roofMaxCY, surfaceY + 1 + Math.round(proj * 1.4));
        const finalRoofId = scorchIdFn(wx, baseY + roofTopY * STEP, wz, rPid, proj < 0.45);
        for (let py = surfaceY; py <= roofTopY; py++) {
          const idx = py * cLayerSize + destCol;
          if (coarseGrid[idx] === 0) rubbleGrid[idx] = finalRoofId;
        }
        if (roofTopY + 1 > topCY[destCol]) topCY[destCol] = roofTopY + 1;
      }
    }
  }

  // Pass 5: Find tight output coarse bounds, then upsample coarse 20cm fracture/rubble back to 10cm!
  let oMinCX = cW, oMaxCX = -1, oMinCZ = cD, oMaxCZ = -1, oMaxCY = 0;
  for (let cy = 0; cy < cCapH; cy++) {
    const off = cy * cLayerSize;
    for (let cz = 0; cz < cD; cz++) {
      const zOff = off + cz * cW;
      for (let cx = 0; cx < cW; cx++) {
        const idx = zOff + cx;
        if (coarseGrid[idx] !== 0 || rubbleGrid[idx] !== 0) {
          if (cx < oMinCX) oMinCX = cx; if (cx > oMaxCX) oMaxCX = cx;
          if (cz < oMinCZ) oMinCZ = cz; if (cz > oMaxCZ) oMaxCZ = cz;
          if (cy > oMaxCY) oMaxCY = cy;
        }
      }
    }
  }
  if (oMaxCX < oMinCX || oMaxCZ < oMinCZ) return char;

  const spanCX = oMaxCX - oMinCX + 1;
  const spanCZ = oMaxCZ - oMinCZ + 1;
  const sx2 = spanCX * STEP;
  const sy2 = (oMaxCY + 1) * STEP;
  const sz2 = spanCZ * STEP;
  const oMinX = gMinX + oMinCX * STEP;
  const oMinY = baseY;
  const oMinZ = gMinZ + oMinCZ * STEP;

  // Store final 10cm voxel palette IDs in flat Uint8Array (0 = empty '0')
  const outIds = new Uint8Array(sx2 * sy2 * sz2);
  const outLayerSize = sx2 * sz2;

  for (let cy = 0; cy <= oMaxCY; cy++) {
    const cOff = cy * cLayerSize;
    for (let cz = oMinCZ; cz <= oMaxCZ; cz++) {
      const zOff = cOff + cz * cW;
      for (let cx = oMinCX; cx <= oMaxCX; cx++) {
        const cIdx = zOff + cx;
        const standPid = coarseGrid[cIdx];
        const rubPid = rubbleGrid[cIdx];
        if (standPid === 0 && rubPid === 0) continue;

        const baseOX = (cx - oMinCX) * STEP;
        const baseOY = cy * STEP;
        const baseOZ = (cz - oMinCZ) * STEP;

        if (standPid !== 0) {
          const breakH = colBreak[cz * cW + cx];
          // Lower intact cells (below fracture band) when STEP=2 get crisp 10cm detail copied in next pass.
          if (STEP === 2 && breakH >= 0 && (cy + 1) * STEP < breakH - 2) continue;
          const isNear = breakH >= 0 && (cy + 1) * STEP >= breakH - 3;
          const wx = gMinX + cx * STEP;
          const wz = gMinZ + cz * STEP;
          const wy = baseY + baseOY;
          const finalPid = isNear ? scorchIdFn(wx, wy, wz, standPid, true) : standPid;
          for (let dy = 0; dy < STEP; dy++) {
            const yOff = (baseOY + dy) * outLayerSize;
            for (let dz = 0; dz < STEP; dz++) {
              const rowOff = yOff + (baseOZ + dz) * sx2 + baseOX;
              for (let dx = 0; dx < STEP; dx++) {
                outIds[rowOff + dx] = finalPid;
              }
            }
          }
        } else if (rubPid !== 0) {
          for (let dy = 0; dy < STEP; dy++) {
            const yOff = (baseOY + dy) * outLayerSize;
            for (let dz = 0; dz < STEP; dz++) {
              const rowOff = yOff + (baseOZ + dz) * sx2 + baseOX;
              for (let dx = 0; dx < STEP; dx++) {
                outIds[rowOff + dx] = rubPid;
              }
            }
          }
        }
      }
    }
  }

  // When STEP === 2, fill crisp original 10cm voxels below the fracture band on surviving columns.
  if (STEP === 2) {
    for (let pi = 0; pi < parts.length; pi++) {
      const part = parts[pi];
      const [sx, sy, sz] = part.size;
      if (sx <= 0 || sy <= 0 || sz <= 0) continue;
      const layers = part.layers ?? [];
      const ox = part.offset[0], oy = part.offset[1], oz = part.offset[2];
      for (let y = 0; y < sy; y++) {
        const layer = layers[y] ?? '';
        if (!layer) continue;
        const wy = oy + y;
        const relY = wy - baseY;
        const cy = Math.floor(relY / STEP);
        if (cy < 0 || cy > oMaxCY) continue;
        const iy = Math.round(wy - oMinY);
        if (iy < 0 || iy >= sy2) continue;
        const yOff = iy * outLayerSize;
        for (let z = 0; z < sz; z++) {
          const wz = oz + z;
          const cz = Math.floor((wz - gMinZ) / STEP);
          if (cz < oMinCZ || cz > oMaxCZ) continue;
          const iz = Math.round(wz - oMinZ);
          if (iz < 0 || iz >= sz2) continue;
          const rowIn = z * sx;
          const rowOut = yOff + iz * sx2;
          const cRowOff = cy * cLayerSize + cz * cW;
          for (let x = 0; x < sx; x++) {
            const ch = layer[rowIn + x];
            if (!ch || ch === '0') continue;
            const wx = ox + x;
            const cx = Math.floor((wx - gMinX) / STEP);
            if (cx < oMinCX || cx > oMaxCX) continue;
            const colIdx = cz * cW + cx;
            const breakH = colBreak[colIdx];
            if (breakH < 0 || (cy + 1) * STEP >= breakH - 2) continue;
            if (!visited[cRowOff + cx]) continue;
            const ix = Math.round(wx - oMinX);
            if (ix >= 0 && ix < sx2) {
              outIds[rowOut + ix] = palCharToId.get(ch) ?? 1;
            }
          }
        }
      }
    }
  }

  return encodeFinalGrid(outIds, sx2, sy2, sz2, oMinX, oMinY, oMinZ);
}

/** Baked object measurements — runtime reads these instead of voxel/mesh data. */
export interface ThemeAtlasMeasurements {
  version: 1;
  /** gameSlot id (unit/siege) -> horizontal footprint in voxel units. */
  unitFootprints: Record<string, number>;
  /** gameSlot id (unit/siege) -> formation spacing in world units. */
  unitSpacing: Record<string, number>;
}

/** Minimal runtime entry kept in atlas JSON (character only for portraits/units). */
export interface ThemeAtlasRuntimeEntry {
  id?: string;
  name?: string;
  at?: number;
  character?: VoxelCharacter;
  assetKind?: VoxelAssetKind;
  themeId?: string;
  registryId?: string;
  gameSlot?: VoxelGameSlot;
}

/** Theme runtime data baked into atlas JSON so builds do not need the master theme JSON. */
export interface ThemeAtlasRuntime {
  name?: string;
  updatedAt?: number;
  assetsUpdatedAt?: number;
  entriesHash?: string;
  textConfig?: unknown;
  projectiles?: unknown;
  impactFx?: unknown;
  bakeSettings?: VoxelBakeSettings;
  ptBakeSettings?: VoxelPTBakeSettings;
  music?: unknown;
  sfx?: unknown;
  factions?: unknown;
  terrainPalette?: unknown;
  uiTheme?: unknown;
  unitStats?: unknown;
  entries?: ThemeAtlasRuntimeEntry[];
}

export interface ThemeAtlasManifest {
  schemaVersion?: number;
  shadowHeightEncoding?: 'rgb_z_v1';
  size: number;
  ppv: number;
  /** Penanda atlas bayangan terpisah (<themeId>.shadow.webp, grayscale gl.R8). Bila ada, rect gshadow_* dibaca dari file ini. */
  shadowImage?: string;
  shadowWidth?: number;
  shadowHeight?: number;
  themeUpdatedAt?: number;
  assetsUpdatedAt?: number;
  entriesHash?: string;
  bakeSettings?: VoxelBakeSettings;
  ptBakeSettings?: VoxelPTBakeSettings;
  registryIds: string[];
  measurements?: ThemeAtlasMeasurements;
  runtime?: ThemeAtlasRuntime;
  rects: Record<string, { x: number; y: number; w: number; h: number; anchorX: number; anchorY: number; ppv?: number }>;
}

/**
 * Pre-bake ANY complete voxel theme (all 36 registry entries + overrides) into ONE 4096² atlas
 * at 1 voxel = 1 pixel (ppv = 1.0) so zooming up to 400% renders every voxel natively!
 *
 * ppv per kategori BUKAN hardcode (Ryan 20 Des 2026): 4 slider di jendela Tema &
 * Benteng — Bangunan / Flora Fauna / Karakter / Bayangan — tersimpan di
 * bakeSettings tema (ppvBuilding/ppvFlora/ppvCharacter/ppvShadow, default 1/1/2/0.5).
 * Ukuran dunia TIDAK berubah: rect yang ppv-nya 2x lebih besar di atlas, tapi manifest
 * menyimpan ppv itu per rect dan loader membagi worldScale dengan ppv itu (0.25/ppv).
 * DULU (19-20 Des): auto-fit diam-diam menurunkan SEMUA non-unit ke 0.42 saat
 * karakter naik ke 2x — bangunan jadi blurry. Sekarang TIDAK ADA auto-fit yang
 * menurunkan ppv: kalau perkiraan packing tidak muat, bake memberi peringatan
 * (console.warn) dan packing nyata akan gagal jujur "Atlas tema penuh" — ppv
 * slider TIDAK PERNAH diubah diam-diam. Default 1/1/2/0.5 diukur dari manifest
 * nyata: total luas Majapahit 89.0%, Default 93.1%, Moon 81.9%.
 */

/** Texel atlas per voxel untuk karakter (unit). 2 = 2x lebih tajam saat zoom. */
export const UNIT_ATLAS_PPV = 2; // Default slider Karakter (ppvCharacter); bake memakai bs.ppvCharacter, bukan konstanta ini langsung.

/**
 * Aset karakter = slot game `unit` (9 karakter: spearman, shieldman, halberdier,
 * archer, crossbowman, fire_archer, special_unit, heavy_cavalry, horse_archer)
 * + `siege` (heavy_artillery, direct_artillery, field_medic — semuanya unit
 * yang bergerak/bertarung di game, bukan bangunan). Fauna (slot `scatter`),
 * pohon, struktur, dinding, dan fx BUKAN karakter. Bayangan tanah (`gshadow_*`)
 * TIDAK lewat sini sama sekali — mereka punya jalur + skala ppv sendiri yang
 * rendah dan tidak boleh ikut dibesarkan.
 */
export function isUnitGameSlot(slot: VoxelGameSlot): boolean {
  return slot.kind === 'unit' || slot.kind === 'siege';
}
export interface BakeAtlasOptions {
  /** Ignore the IndexedDB sheet cache and rebake everything (used after lighting changes). */
  fullBake?: boolean;
  /** Namespace for cached sheets, normally the theme id. */
  cacheScope?: string;
  /** PT-only settings (localStorage in the editor). When renderer is 'webgl2'
   *  and a PT renderer can be created, the atlas bakes via the path tracer. */
  ptSettings?: Partial<VoxelPTBakeSettings>;
  /** Theme terrain palette; PT ground bounce uses this colour (30% reflectance). */
  terrainPalette?: ThemeTerrainPalette;
  /** Optional AbortSignal to stop baking cleanly mid-run. */
  signal?: AbortSignal;
  /** Single-asset bake: hanya proses registry id ini. Hasilnya di-merge ke
   *  atlas lama oleh mergeSingleAssetAtlas (tombol bake 1 aset di halaman tema). */
  onlyRegistryIds?: string[];
  /** Preview WYSIWYG: bake hanya 1 arah + 1 animasi (dan cols frame) untuk
   *  aset target — tetap lewat pipeline yang sama dengan bake 1 aset/full bake. */
  previewOnly?: { dir8: number; anim: string; cols: number; breached?: boolean };
  /** Incremental bake plan hook (fullBake=false only): before ANY baking starts,
   *  receives which assets are cache misses and how many are cached. Return
   *  false to cancel without touching a single sheet. */
  confirmIncremental?: (plan: { toBake: string[]; cachedCount: number; total: number }) => Promise<boolean> | boolean;
}

// Lazily-created singleton PT renderer for the atlas bake path. Creation
// failure (no WebGL2 / no float render target) falls back to the CPU bake.
// A context-lost renderer is dropped so the next bake creates a fresh one.
let ptRendererSingleton: VoxelPTRenderer | null = null;
let ptRendererTried = false;
function getPTRenderer(): VoxelPTRenderer | null {
  if (ptRendererSingleton?.isContextLost) {
    ptRendererSingleton = null;
    ptRendererTried = false;
  }
  if (!ptRendererTried) {
    ptRendererTried = true;
    ptRendererSingleton = createPTRenderer();
  }
  return ptRendererSingleton;
}

export function getSharedPTRenderer(): VoxelPTRenderer | null {
  return getPTRenderer();
}

export interface BakeAtlasStats {
  baked: number;
  cached: number;
}

export interface TrimmedFrameRect {
  lx0: number;
  ly0: number;
  tw: number;
  th: number;
  anchorX: number;
  anchorY: number;
  empty: boolean;
}

let trimScratchCanvas: HTMLCanvasElement | null = null;
let trimScratchCtx: CanvasRenderingContext2D | null = null;

/**
 * Measure the tight opaque bounding box of a frame sub-rect inside a sheet canvas/ImageBitmap,
 * returning adjusted source-space crop offsets and exact foot anchor coordinates.
 */
export function trimCanvasFrameRect(
  source: CanvasImageSource,
  frame: { x: number; y: number; w: number; h: number; anchorX: number; anchorY: number },
  alphaThreshold = 2,
): TrimmedFrameRect {
  const fw = Math.max(1, Math.round(frame.w));
  const fh = Math.max(1, Math.round(frame.h));
  if (!trimScratchCanvas || !trimScratchCtx) {
    trimScratchCanvas = document.createElement('canvas');
    trimScratchCtx = trimScratchCanvas.getContext('2d', { willReadFrequently: true });
  }
  const c = trimScratchCanvas;
  const ctx = trimScratchCtx;
  if (!ctx) {
    return { lx0: 0, ly0: 0, tw: fw, th: fh, anchorX: frame.anchorX, anchorY: frame.anchorY, empty: false };
  }
  if (c.width < fw) c.width = fw;
  if (c.height < fh) c.height = fh;
  ctx.clearRect(0, 0, fw, fh);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(source, frame.x, frame.y, fw, fh, 0, 0, fw, fh);
  const data = ctx.getImageData(0, 0, fw, fh).data;
  const u32 = _IS_LE ? new Uint32Array(data.buffer, data.byteOffset, data.byteLength >>> 2) : null;
  let minY = fh;
  let maxY = -1;
  let minX = fw;
  let maxX = -1;
  if (u32) {
    // Scan from top for minY
    outerTop: for (let y = 0; y < fh; y++) {
      const rowOff = y * fw;
      for (let x = 0; x < fw; x++) {
        if ((u32[rowOff + x] >>> 24) > alphaThreshold) { minY = y; break outerTop; }
      }
    }
    if (minY === fh) {
      return { lx0: 0, ly0: 0, tw: 1, th: 1, anchorX: 0.5, anchorY: 0.5, empty: true };
    }
    // Scan from bottom for maxY
    outerBot: for (let y = fh - 1; y >= minY; y--) {
      const rowOff = y * fw;
      for (let x = 0; x < fw; x++) {
        if ((u32[rowOff + x] >>> 24) > alphaThreshold) { maxY = y; break outerBot; }
      }
    }
    // Scan rows within [minY..maxY] shrinking [minX, maxX] monotonically
    for (let y = minY; y <= maxY; y++) {
      const rowOff = y * fw;
      for (let x = 0; x < minX; x++) {
        if ((u32[rowOff + x] >>> 24) > alphaThreshold) { minX = x; break; }
      }
      for (let x = fw - 1; x > maxX; x--) {
        if ((u32[rowOff + x] >>> 24) > alphaThreshold) { maxX = x; break; }
      }
    }
  } else {
    for (let y = 0; y < fh; y++) {
      const rowOff = y * fw * 4;
      for (let x = 0; x < fw; x++) {
        if (data[rowOff + x * 4 + 3] > alphaThreshold) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
  }
  if (maxX < minX || maxY < minY) {
    return { lx0: 0, ly0: 0, tw: 1, th: 1, anchorX: 0.5, anchorY: 0.5, empty: true };
  }
  const tw = maxX - minX + 1;
  const th = maxY - minY + 1;
  const origPxX = frame.anchorX * fw;
  const origPxY = frame.anchorY * fh;
  return {
    lx0: minX,
    ly0: minY,
    tw,
    th,
    anchorX: Math.round(((origPxX - minX) / tw) * 10000) / 10000,
    anchorY: Math.round(((origPxY - minY) / th) * 10000) / 10000,
    empty: false,
  };
}

/** Encode kanvas atlas bayangan (RGBA hasil tempel rgb_z_v1: R=shadowAmt, A=coverage)
 *  menjadi grayscale opaque R=G=B=shadowAmt, A=255 supaya kompresi WebP optimal dan
 *  bisa di-upload sebagai tekstur gl.R8. */
export function encodeShadowAtlasCanvas(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const amt = d[i + 3] < 2 ? 0 : d[i];
    d[i] = amt;
    d[i + 1] = amt;
    d[i + 2] = amt;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

export async function bakeDefaultThemeAtlas(
  ppv = 1.0,
  overrides?: { registryId?: string; character?: VoxelCharacter; name?: string }[],
  onProgress?: (done: number, total: number, id: string) => void,
  bakeSettings?: Partial<VoxelBakeSettings>,
  themeUpdatedAt?: number,
  opts?: BakeAtlasOptions,
): Promise<{
  canvas: HTMLCanvasElement;
  shadowCanvas: HTMLCanvasElement | null;
  manifest: ThemeAtlasManifest;
  stats: BakeAtlasStats;
  sheetKeys: string[];
}> {
  const checkAborted = () => {
    if (opts?.signal?.aborted) {
      throw new DOMException('Atlas bake dibatalkan.', 'AbortError');
    }
  };
  checkAborted();

  const bs = normalizeVoxelBakeSettings(bakeSettings);
  const pt = normalizeVoxelPTBakeSettings(opts?.ptSettings);
  const requestedPpv = Math.max(0.4, ppv);
  const SIZE = requestedPpv >= 0.6 ? 4096 : 2048;
  const PAD = 2;
  const maxW = SIZE - PAD;
  const maxH = SIZE - 72;

  const overrideMap = new Map<string, VoxelCharacter>();
  const overrideEntryMap = new Map<string, ThemeAtlasRuntimeEntry>();
  for (const ov of overrides ?? []) {
    const canonical = resolveRegistryId(ov.registryId);
    if (canonical && ov.character && !overrideMap.has(canonical)) overrideMap.set(canonical, ov.character);
    if (canonical && !overrideEntryMap.has(canonical)) {
      const raw = ov as typeof ov & Partial<VoxelLibraryEntry>;
      overrideEntryMap.set(canonical, {
        id: raw.id,
        name: raw.name,
        at: raw.at,
        character: raw.character,
        assetKind: raw.assetKind,
        themeId: raw.themeId,
        registryId: canonical,
        gameSlot: raw.gameSlot,
      });
    }
  }
  const spacingFromFootprint = (bboxVoxels: number): number => (Math.max(4, bboxVoxels) * 1.2 * 0.1) / 0.3;
  const unitFootprints: Record<string, number> = {};
  const unitSpacing: Record<string, number> = {};
  const runtimeEntries: ThemeAtlasRuntimeEntry[] = [];

  interface AssetPrep {
    def: (typeof VOXEL_ASSET_REGISTRY)[number];
    /** Character used for bounds measurement & sheet-cache keys (V4 = lightweight proxy). */
    char: VoxelCharacter;
    /** Resolve the character actually rendered — V4 mesh is voxelized only on cache miss. */
    resolveRenderChar: () => Promise<VoxelCharacter>;
    /** Character used to measure the rubble sheet (voxel assets only; V4 rubble is
     *  shorter than its proxy AABB, so measuring it would overestimate the atlas). */
    measureRubbleChar: VoxelCharacter | null;
    /** Resolve the collapsed rubble character lazily (V4 = voxelize + collapse on cache miss). */
    resolveRubble: (() => Promise<VoxelCharacter | null>) | null;
    /** Stable V4 source hash so incremental bakes can skip unchanged assets entirely. */
    sourceHash?: string;
    /** V4 render mode tag (separates direct-mesh vs voxelized sheet cache entries). */
    v4Mode?: 'v4_fast' | 'v4_pt' | 'v4_voxel';
    anims: string[];
    framesPerClip: number;
    /** Override frame per klip dari bakeSettings.clipFrames (`def.id:anim`). */
    clipFrames?: Record<string, number>;
    wantGroundShadow: boolean;
    isStruct: boolean;
    /** ppv absolut aset ini dari slider tema (Bangunan/Flora/Karakter) — BUKAN
     *  effectivePpv * bakeScale. Tidak pernah diturunkan oleh auto-fit. */
    categoryPpv: number;
    /** Preview WYSIWYG: override sudut yang dibake (1 sudut terpilih saja). */
    previewDirs?: number[];
  }

  const preps: AssetPrep[] = [];
  for (let i = 0; i < VOXEL_ASSET_REGISTRY.length; i++) {
    checkAborted();
    const def = VOXEL_ASSET_REGISTRY[i];
    if (opts?.onlyRegistryIds && !opts.onlyRegistryIds.includes(def.id)) continue;
    const rawChar = overrideMap.get(def.id) ?? buildAssetById(def.id);
    if (!rawChar) continue;
    const rawV4 = (rawChar as VoxelCharacter & { __v4?: Record<string, unknown> }).__v4;
    const v4Mode = pt.v4RenderMode ?? (pt.v4UsePT ? 'v4_pt' : 'v4_fast');
    // V4 assets stay a lightweight AABB proxy here. The expensive V4 -> voxel
    // conversion only runs inside loadOrBake's run() (cache miss), so an
    // incremental bake does NOT voxelize assets whose sheet is already cached.
    const char = rawChar;
    const resolveV4Voxel = async (): Promise<VoxelCharacter> =>
      rawV4 ? (await getOrVoxelizeV4Async(rawV4, { floraCropVox: bs.floraCropVox, surfaceOnly: true }) ?? rawChar) : rawChar;
    // Greedy Meshing selalu ON: kirim char ASAL (bawa __v4) ke bakeSpritesheetNativePT
    // supaya jalur greedy mesh di sana yang menangani render/bake (geometry quad gabungan).
    const greedyVoxelMode = rawV4 && v4Mode === 'v4_voxel';
    // PENJAGA mode v4 PT (Fase 1b): aset hidup di-voxelize HANYA di mode v4_voxel.
    // Di mode v4_pt / v4_fast, renderChar = char asal (mesh langsung). Voxelisasi
    // untuk keruntuhan ada di resolveRubble (di bawah) — itu satu-satunya pengecualian.
    const resolveRenderChar = async (): Promise<VoxelCharacter> =>
      rawV4 && v4Mode === 'v4_voxel' ? (greedyVoxelMode ? rawChar : await resolveV4Voxel()) : rawChar;
    const wantGroundShadow = !def.id.startsWith('fx.');
    const anims = Object.keys(char.animations ?? {});
    if (anims.length === 0) anims.push('rest');
    // 8-dir ring. Frame budget dari bakeSettings tema (slider panel bake):
    // unit framesUnit (default 4), pohon framesFlora (di-resample ke 8 key game),
    // struktur beranimasi (kedip lampu) framesStructure, sisanya statis 1 frame.
    // Klip "beranimasi" = punya gerakan NYATA (rot/pos ≠ 0 di keyframe manapun).
    // Stub rest (semua keyframe nol) tidak dihitung — default statis, atlas hemat.
    const hasAnimatedClip = anims.some((a) => {
      const clip = resolveCharClip(char, a);
      if (!clip || (clip.duration ?? 0) <= 0.01) return false;
      return Object.values(clip.tracks ?? {}).some((keys) => {
        if (!keys.length) return false;
        const firstVis = isVoxelKeyframeVisible(keys[0]);
        return keys.some((k) =>
          k[1]?.some((v) => Math.abs(v) > 0.01) ||
          k[2]?.some((v) => Math.abs(v) > 0.01) ||
          isVoxelKeyframeVisible(k) !== firstVis
        );
      });
    });
    let framesPerClip =
      def.kind === 'character' || def.kind === 'siege'
        ? bs.framesUnit
        : def.id.startsWith('fauna.')
          ? 2 // fauna: 2 frame = pose langkah kiri/kanan (frame 2 & 4 siklus 4 fase)
          : def.kind === 'tree'
            ? bs.framesFlora
            : hasAnimatedClip && def.gameSlot.kind === 'structure'
              ? bs.framesStructure
              : 1;
    const isStruct = def.gameSlot.kind === 'structure';
    const isArtillery = def.id === 'siege.heavy_artillery' || def.id === 'siege.direct_artillery';
    // Ryan 23 Des: pohon (flora) ikut pipeline rubble tema — re-voxelize kasar
    // ruinVoxelPpv + voxel PT, hasilnya sama chunky dengan preview "Versi Hancur".
    const hasRubble = isStruct || isArtillery || def.kind === 'tree';
    // Always collapse buildings/walls/artillery via the proven voxel ruin pipeline
    // (clean rubble gravity, all ruin* sliders, Z-buffer depth, & exact uShadowDataV2).
    // Voxel assets collapse eagerly (measurement needs the result); V4 assets
    // collapse lazily so unchanged assets are never re-voxelized during a rebake.
    const collapse = (src: VoxelCharacter) =>
      collapseVoxelCharacter(src, { kind: getCollapseKindForRegistryId(def.id), bakeSettings: bs });
    const rubbleChar = hasRubble && !rawV4 ? collapse(char) : null;
    let rubbleCache: VoxelCharacter | null | undefined;
    const resolveRubble = hasRubble
      ? async () => {
          if (rubbleCache !== undefined) return rubbleCache;
          // Fase 1b (26 Des): V4 di-voxelize untuk runtuh pada resolusi
          // `ruinVoxelPpv` (0.5 -> 20cm, 0.3 -> 30cm) lalu di-upsample balik
          // ke grid 10cm (getOrVoxelizeV4ForCollapse) — ukuran dunia tetap
          // benar (fix 23 Des tetap terjaga: dulu grid kasar TANPA upsample
          // membuat reruntuhan ~3.3× lebih kecil). Kehalusan/kaskadean runtuh
          // juga diatur `ruinVoxelPpv` sebagai grid compute 36..112 sel
          // di dalam collapse (output di-upsample balik).
          rubbleCache = rawV4
            ? collapse((await getOrVoxelizeV4ForCollapse(rawV4, bs)) ?? (await resolveV4Voxel()))
            : rubbleChar;
          return rubbleCache;
        }
      : null;
    const clipFrames: Record<string, number> = {};
    for (const a of anims) {
      const ov = clipFrameOverride(bs.clipFrames, `${def.id}:${a}`);
      if (typeof ov === 'number' && Number.isFinite(ov)) {
        clipFrames[a] = Math.max(1, Math.min(8, Math.round(ov)));
      } else if (typeof resolveCharClip(char, a)?.frames !== 'number') {
        // Default unit biasa / artileri (rest/move/attack/death) bila aset
        // tidak menulis clip.frames eksplisit.
        const defN = defaultClipFrameFor(def.kind, def.id, a);
        if (defN !== undefined) clipFrames[a] = defN;
      }
    }
    let previewDirs: number[] | undefined;
    if (opts?.previewOnly) {
      const po = opts.previewOnly;
      anims.length = 0;
      anims.push(po.anim);
      framesPerClip = Math.max(1, po.cols);
      for (const k of Object.keys(clipFrames)) delete clipFrames[k];
      clipFrames[po.anim] = framesPerClip;
      previewDirs = previewBakeDirsFor(def.gameSlot, po.dir8);
    }
    const slotId = def.gameSlot.kind === 'unit' || def.gameSlot.kind === 'siege' ? def.gameSlot.id : null;
    if (slotId) {
      const footprint = characterFootprintVoxels(char);
      unitFootprints[slotId] = footprint;
      unitSpacing[slotId] = spacingFromFootprint(footprint);
    }
    const runtimeEntry = overrideEntryMap.get(def.id);
    if (runtimeEntry) {
      const reg = runtimeEntry.registryId ?? def.id;
      const keepCharacter =
        def.gameSlot.kind === 'unit' ||
        def.gameSlot.kind === 'siege' ||
        reg.startsWith('char.') ||
        reg.startsWith('support.');
      runtimeEntries.push({
        ...runtimeEntry,
        character: keepCharacter ? (runtimeEntry.character ?? char) : undefined,
      });
    }
    preps.push({
      def,
      char,
      resolveRenderChar,
      measureRubbleChar: rubbleChar,
      resolveRubble,
      // Ryan: hash HARUS mencakup animasi hasil generate (preset death dsb.),
      // bukan hanya rawV4 — dulu perbaikan klip death preset (jatuh ke belakang
      // + drop ke tanah) tidak mengubah cache key, sehingga sheet lama di IDB
      // dengan mayat mengambang terus terpakai (hanya terlihat di tema yang
      // bergantung pada preset death, mis. namek & saiya).
      sourceHash: rawV4
        ? hashBakeSource({ src: rawV4, anims: char.animations ?? null })
        : undefined,
      v4Mode: rawV4 ? v4Mode : undefined,
      anims,
      framesPerClip,
      ...(Object.keys(clipFrames).length ? { clipFrames } : {}),
      wantGroundShadow,
      isStruct,
      categoryPpv: atlasPpvForSlot(bs, def.gameSlot, def.kind),
      ...(previewDirs ? { previewDirs } : {}),
    });
  }

  // Struktur flat satu-muka (pasar/lumbung/perapian/barak/sawah): bake HANYA 1
  // sudut (dir8 pertama) — mapFramesToGameKeys otomatis meng-alias frame itu ke
  // keempat key sudut via fallback frames[0], jadi 4 key = 1 gambar (hemat area
  // atlas ~4x untuk aset yang tampaknya sama dari segala arah). Gatehouse,
  // watchtower, palace, dsb. tetap bake 4 sudut karena tiap sisi beda.
  const FLAT_1_ANGLE_STRUCTURE_SLOTS = new Set(['market', 'granary', 'forge', 'barracks', 'rice_paddy']);
  const bakeDir8 = (p: AssetPrep): number[] =>
    p.previewDirs ??
    (p.def.gameSlot.kind === 'structure' && FLAT_1_ANGLE_STRUCTURE_SLOTS.has(p.def.gameSlot.id)
      ? [p.def.defaultDir8[0]]
      : p.def.defaultDir8);

  // Fast bounds pre-pass (~60ms) + Best-Fit Decreasing Height Shelf simulation to auto-fit ppv inside 4096×4024
  interface MeasuredSheet {
    rawW: number;
    rawH: number;
    /** Satu varian = satu frame unik (srcKey). w/h = ukuran frame ITU SENDIRI
     *  (bukan union semua frame — union membuat simulasi packing overestimate
     *  sampai 2-4x dan memicu auto-fit 0.42 yang salah, voxel.ts:7492). */
    variants: { scale: number; count: number; w: number; h: number }[];
    /** ppv absolut sheet ini (slider kategori, atau ppvShadow untuk bayangan). */
    ppv: number;
    /** true = masuk ke kanvas shadow atlas terpisah (gshadow_*). */
    isShadow?: boolean;
  }
  const usePTForAtlas = pt.renderer !== 'canvas2d' && getPTRenderer() !== null;
  const v4ModeAtlas = pt.v4RenderMode ?? (pt.v4UsePT ? 'v4_pt' : 'v4_fast');
  const ptRenderSettings: PTRenderSettings = { ...bs, ...pt, ...(opts?.terrainPalette ? { terrainPalette: opts.terrainPalette } : {}) };
  // Palette affects path-traced ground bounce; include it in the PT cache tag so
  // palette edits do not reuse sheets baked with the previous ground colour.
  const paletteTag = (() => {
    const pal = opts?.terrainPalette;
    if (!pal) return 'tpal0';
    const keys = ['soilDry', 'soilRich', 'grassPrimary', 'grassSecondary', 'roadDirt', 'stonePaver', 'cliffStone', 'waterShallow', 'waterDeep', 'hazeDay'] as const;
    let h = 5381;
    for (const k of keys) {
      const v = typeof pal[k] === 'string' ? pal[k].toLowerCase() : '';
      h = ((h << 5) + h + v.charCodeAt(0) + v.charCodeAt(1) + v.charCodeAt(2) + v.charCodeAt(3)) >>> 0;
    }
    return `tpal${h.toString(36)}`;
  })();
  const measureModel = (
    char: VoxelCharacter,
    angles: number[],
    anims: string[],
    fpc: number,
    shadowOn: boolean,
    clipFrames?: Record<string, number>,
  ) => {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const perFrame = new Map<string, { w: number; h: number }>();
    const defaultCols = Math.max(1, fpc);
    const jobs: { angleId: number; gameAngle: VoxelAngleId; anim: string; f: number }[] = [];
    for (const d of angles) {
      const a = VOXEL_8_ANGLES.find((x) => x.id === d) ?? VOXEL_8_ANGLES[0];
      for (const anim of anims) {
        const clip = resolveCharClip(char, anim);
        const dur = clip?.duration ?? 1;
        const cols = resolveClipFrameCount(clip, defaultCols, clipFrameOverride(clipFrames, anim));
        for (let f = 0; f < cols; f++) {
          const t = frameTimeRatio(anim, f, cols, clip, bs.phaseOffset) * dur;
          const b = measureFastBakeBounds(char, a.yawDeg, anim, t, shadowOn, bs);
          let fw = 0; let fh = 0;
          if (Number.isFinite(b.minX)) {
            minX = Math.min(minX, b.minX); maxX = Math.max(maxX, b.maxX);
            minY = Math.min(minY, b.minY); maxY = Math.max(maxY, b.maxY);
            fw = b.maxX - b.minX; fh = b.maxY - b.minY;
          }
          if (usePTForAtlas) {
            const pb = measurePTBakeBounds(char, a.yawDeg, anim, t, shadowOn, ptRenderSettings);
            minX = Math.min(minX, pb.minX); maxX = Math.max(maxX, pb.maxX);
            minY = Math.min(minY, pb.minY); maxY = Math.max(maxY, pb.maxY);
            fw = Math.max(fw, pb.maxX - pb.minX); fh = Math.max(fh, pb.maxY - pb.minY);
          }
          perFrame.set(`${a.id}_${anim}_${f}`, { w: fw, h: fh });
          jobs.push({ angleId: a.id, gameAngle: a.gameAngle, anim, f });
        }
      }
    }
    if (!Number.isFinite(minX)) { minX = 0; maxX = 1; minY = -1; maxY = 0; }
    return {
      rawW: maxX - minX,
      rawH: maxY - minY,
      perFrame,
      frames: jobs.map((j) => ({
        key: `${j.angleId}_${j.anim}_${j.f}`,
        angle: j.gameAngle,
        angle8: j.angleId,
        anim: j.anim,
        frame: j.f,
        x: 0,
        y: 0,
        w: 1,
        h: 1,
        anchorX: 0.5,
        anchorY: 0.85,
      })) as BakeManifestFrame[],
    };
  };

  // Bayangan: SATU nilai slider untuk semua gshadow_* (default 0.5, rentang 0.2-1).
  // Bukan 0.4 untuk sebagian dan 0.5 untuk sebagian seperti dulu.
  const shadowPpv = Math.max(0.2, bs.ppvShadow);

  // Main-sheet cache key per asset — dipakai BAIK oleh planner bake inkremental
  // maupun loop bake, supaya rencana tidak pernah meleset dari yang dibake.
  // Semua kunci sheet yang dipakai bake ini — dipakai prune cache IDB (sheet
  // yatim dari setting lama dibuang setelah bake sukses).
  const usedSheetKeys = new Set<string>();
  const trackedKey = (input: BakeSheetKeyInput): string => {
    const k = bakeSheetKey(input);
    usedSheetKeys.add(k);
    return k;
  };
  const v4CacheTag = (p: AssetPrep): string => {
    const isFloraAsset =
      p.def.kind === 'tree' || p.def.kind === 'grass' ||
      p.def.id.startsWith('prop.flora.') || p.def.id.startsWith('prop.grass.');
    // Crop flora hanya memengaruhi hasil voxel (v4_voxel). Nilai default 2
    // sengaja tidak masuk tag supaya cache lama tetap valid.
    const floraCropTag =
      p.v4Mode === 'v4_voxel' && isFloraAsset && bs.floraCropVox !== 2 ? `|crop${bs.floraCropVox}` : '';
    // Greedy meshing selalu ON.
    const greedyTag = p.v4Mode === 'v4_voxel' ? '|gm' : '';
    // Offset fase memengaruhi sampling 2 frame loop (fauna move) — masukkan ke
    // kunci cache supaya ubahan offset memaksa sheet 2-frame di-bake ulang.
    const phaseTag = p.framesPerClip === 2 && bs.phaseOffset ? `|po${bs.phaseOffset}` : '';
    // Override frame per klip dari bakeSettings.clipFrames → cache-miss hanya
    // untuk aset yang klipnya dioverride, aset lain tetap cache-hit.
    const clipTag = p.clipFrames && Object.keys(p.clipFrames).length
      ? `|cf${Object.entries(p.clipFrames).map(([a, n]) => `${a}${n}`).join(',')}`
      : '';
    return (p.v4Mode ? `|${p.v4Mode}` : '') + greedyTag + floraCropTag + phaseTag + clipTag;
  };
  const mainSheetKey = (p: AssetPrep): string => {
    return trackedKey({
      registryId: p.def.id,
      character: p.char,
      sourceHash: p.sourceHash,
      angles: bakeDir8(p),
      anims: p.anims,
      framesPerClip: p.framesPerClip,
      groundShadow: false,
      ppv: p.categoryPpv,
      cacheScope: opts?.cacheScope,
      tag: (usePTForAtlas ? `pt|noshad|q${pt.ptMeshQuality}|${paletteTag}` : `noshad|q${pt.ptMeshQuality}`) + v4CacheTag(p),
    });
  };

  // Penanda versi mesin runtuh (`rv4`) di kunci cache sheet reruntuhan: begitu
  // mesin runtuh berubah (gosong/bara V4, fix ukuran pohon hancur), sheet
  // rubble/breached lama OTOMATIS cache-miss dan di-bake ulang pada bake
  // inkremental berikutnya — tanpa menyentuh sheet aset utuh yang masih valid.
  // (Didefinisikan sebelum blok rencana bake inkremental yang memakainya.)
  const ruinTag = `rv6|${bs.ruinHeightRatio},${bs.wallRuinHeightRatio},${bs.ruinSpread},${bs.ruinScorch},${bs.ruinVoxelPpv}`;

  // Bake inkremental: RENCANA dulu — sebelum satu sheet pun dibake, hitung aset
  // yang benar-benar cache-miss dan minta konfirmasi pemanggil. Semua asset yang
  // cache-hit akan dilewati, jadi "mungkin tidak semua" yang dibake.
  // Ryan 23 Des (fix "0 aset"): rencana kini memeriksa SEMUA sheet per aset —
  // utama + reruntuhan + bayangan — bukan hanya sheet utama. Tanpa ini, mesin
  // runtuh baru (penanda rv4) tidak pernah terhitung karena sheet utama masih
  // kena cache, dan bake inkremental keliru melapor "0 aset perlu dibake".
  if (!opts?.fullBake && opts?.confirmIncremental) {
    checkAborted();
    const toBake: string[] = [];
    let cachedCount = 0;
    const rubbleSheetKey = (p: AssetPrep): string =>
      trackedKey({
        registryId: p.def.id,
        character: p.sourceHash ? p.char : (p.measureRubbleChar ?? p.char),
        sourceHash: p.sourceHash,
        angles: bakeDir8(p),
        anims: ['rest'],
        framesPerClip: 1,
        groundShadow: false,
        ppv: p.categoryPpv,
        cacheScope: opts?.cacheScope,
        tag: (usePTForAtlas ? `pt|noshad|rubble|q${pt.ptMeshQuality}|${ruinTag}|${paletteTag}` : `noshad|rubble|q${pt.ptMeshQuality}|${ruinTag}`),
      });
    for (const p of preps) {
      checkAborted();
      let cached = await hasBakeSheet(mainSheetKey(p));
      // Sheet reruntuhan (struktur/dinding/artileri/pohon hancur)
      if (cached && p.resolveRubble) cached = await hasBakeSheet(rubbleSheetKey(p));
      // Sheet bayangan terpisah
      if (cached && p.wantGroundShadow && !p.def.id.startsWith('fx.')) {
        cached = await hasBakeSheet(trackedKey({
          registryId: p.def.id,
          character: p.char,
          sourceHash: p.sourceHash,
          angles: bakeDir8(p),
          anims: ['rest'],
          framesPerClip: 1,
          groundShadow: true,
          ppv: shadowPpv,
          cacheScope: opts?.cacheScope,
          tag: (usePTForAtlas ? `${((v4ModeAtlas === 'v4_pt' || v4ModeAtlas === 'v4_voxel') && pt.gshadowPT !== false) ? 'pt|gshadow27' : 'pt|gshadow2'}|${paletteTag}` : 'gshadow2') + v4CacheTag(p),
        }));
      }
      if (cached) cachedCount++;
      else toBake.push(p.def.id);
    }
    checkAborted();
    const ok = await opts.confirmIncremental({ toBake, cachedCount, total: preps.length });
    if (!ok) {
      throw new DOMException('Bake dibatalkan pada konfirmasi rencana.', 'AbortError');
    }
  }

  const measured: MeasuredSheet[] = [];
  for (const p of preps) {
    checkAborted();
    // Separate ground shadow from main sprites: main cells stay tightly cropped to voxel geometry!
    const m = measureModel(p.char, bakeDir8(p), p.anims, p.framesPerClip, false, p.clipFrames);
    const seen = new Map<string, { scale: number; w: number; h: number }>();
    for (const mg of mapFramesToGameKeys(m.frames, p.def.gameSlot, Boolean(opts?.previewOnly))) {
      const vk = `${mg.srcKey}|${mg.flipX ? 'f' : 'n'}|${mg.scale ?? 1}`;
      if (!seen.has(vk)) {
        const fb = m.perFrame.get(mg.srcKey);
        seen.set(vk, { scale: mg.scale ?? 1, w: fb?.w ?? m.rawW, h: fb?.h ?? m.rawH });
      }
    }
    const variants: { scale: number; count: number; w: number; h: number }[] = [];
    for (const sc of seen.values()) variants.push({ scale: sc.scale, count: 1, w: sc.w, h: sc.h });
    measured.push({ rawW: m.rawW, rawH: m.rawH, variants, ppv: p.categoryPpv });

    if (p.wantGroundShadow && !p.def.id.startsWith('fx.')) {
      const shFrames = bakeDir8(p).map((d) => ({
        key: `${d}_rest_0`,
        angle: (VOXEL_8_ANGLES.find((x) => x.id === d)?.gameAngle ?? 0) as VoxelAngleId,
        angle8: d,
        anim: 'rest',
        frame: 0,
        x: 0,
        y: 0,
        w: 1,
        h: 1,
        anchorX: 0.5,
        anchorY: 0.5,
      }));
      let shMinX = Infinity, shMaxX = -Infinity, shMinY = Infinity, shMaxY = -Infinity;
      for (const d of bakeDir8(p)) {
        const a = VOXEL_8_ANGLES.find((x) => x.id === d) ?? VOXEL_8_ANGLES[0];
        const sb = measureGroundShadowBounds(p.char, a.yawDeg, 'rest', 0, bs);
        if (Number.isFinite(sb.minX)) {
          shMinX = Math.min(shMinX, sb.minX); shMaxX = Math.max(shMaxX, sb.maxX);
          shMinY = Math.min(shMinY, sb.minY); shMaxY = Math.max(shMaxY, sb.maxY);
        }
      }
      if (Number.isFinite(shMinX)) {
        const sSeen = new Map<string, number>();
        for (const mg of mapShadowFramesToGameKeys(shFrames, p.def.gameSlot, false, Boolean(opts?.previewOnly))) {
          const vk = `${mg.srcKey}|${mg.scale ?? 1}`;
          if (!sSeen.has(vk)) sSeen.set(vk, mg.scale ?? 1);
        }
        measured.push({
          rawW: shMaxX - shMinX,
          rawH: shMaxY - shMinY,
          variants: Array.from(sSeen.values()).map((sc) => ({ scale: sc, count: 1, w: shMaxX - shMinX, h: shMaxY - shMinY })),
          ppv: shadowPpv, // bayangan: SATU nilai slider ppvShadow untuk semua gshadow_*
          isShadow: true,
        });
      }
    }

    if (p.measureRubbleChar && (!opts?.previewOnly || opts.previewOnly.breached)) {
      const rm = measureModel(p.measureRubbleChar, bakeDir8(p), ['rest'], 1, false);
      const rSeen = new Set<string>();
      for (const mg of mapFramesToGameKeys(rm.frames, p.def.gameSlot)) {
        rSeen.add(`${mg.srcKey}|${mg.flipX ? 'f' : 'n'}|${mg.scale ?? 1}`);
      }
      measured.push({ rawW: rm.rawW, rawH: rm.rawH, variants: Array.from(rSeen).map((vk) => { const fb = rm.perFrame.get(vk.split('|')[0]); return { scale: 1, count: 1, w: fb?.w ?? rm.rawW, h: fb?.h ?? rm.rawH }; }), ppv: p.categoryPpv });

      if (p.wantGroundShadow && !p.def.id.startsWith('fx.')) {
        const shFrames = bakeDir8(p).map((d) => ({
          key: `${d}_rest_0`,
          angle: (VOXEL_8_ANGLES.find((x) => x.id === d)?.gameAngle ?? 0) as VoxelAngleId,
          angle8: d,
          anim: 'rest',
          frame: 0,
          x: 0,
          y: 0,
          w: 1,
          h: 1,
          anchorX: 0.5,
          anchorY: 0.5,
        }));
        let shMinX = Infinity, shMaxX = -Infinity, shMinY = Infinity, shMaxY = -Infinity;
        for (const d of bakeDir8(p)) {
          const a = VOXEL_8_ANGLES.find((x) => x.id === d) ?? VOXEL_8_ANGLES[0];
          const sb = measureGroundShadowBounds(p.measureRubbleChar, a.yawDeg, 'rest', 0, bs);
          if (Number.isFinite(sb.minX)) {
            shMinX = Math.min(shMinX, sb.minX); shMaxX = Math.max(shMaxX, sb.maxX);
            shMinY = Math.min(shMinY, sb.minY); shMaxY = Math.max(shMaxY, sb.maxY);
          }
        }
        if (Number.isFinite(shMinX)) {
          const sSeen = new Map<string, number>();
          for (const mg of mapShadowFramesToGameKeys(shFrames, p.def.gameSlot, true)) {
            const vk = `${mg.srcKey}|${mg.scale ?? 1}`;
            if (!sSeen.has(vk)) sSeen.set(vk, mg.scale ?? 1);
          }
          measured.push({
            rawW: shMaxX - shMinX,
            rawH: shMaxY - shMinY,
            variants: Array.from(sSeen.values()).map((sc) => ({ scale: sc, count: 1, w: shMaxX - shMinX, h: shMaxY - shMinY })),
            ppv: shadowPpv, // bayangan reruntuhan: SATU nilai slider ppvShadow
            isShadow: true,
          });
        }
      }
    }
  }

  // Perkiraan packing dengan algoritma shelf yang SAMA dengan packing nyata di
  // bawah (tallest-first, best-fit shelf, PAD 2) — tapi kotak dihitung dari
  // ukuran PER FRAME, bukan union semua frame (union overestimate 2-4x dan
  // dulu memicu auto-fit 0.42 yang salah). ppv tiap sheet SUDAH absolut dari
  // slider (ms.ppv) — testPpv tidak dipakai lagi untuk menurunkan apa pun.
  const fitsBestShelf = (_testPpv: number): { fits: boolean; nextY: number; placed: number; total: number; areaPct: number } => {
    // Sprite utama & bayangan punya kanvas terpisah masing-masing SIZE×SIZE,
    // jadi simulasikan packing keduanya secara independen.
    const mainBoxes: { w: number; h: number }[] = [];
    const shadowBoxes: { w: number; h: number }[] = [];
    let area = 0;
    let total = 0;
    for (const ms of measured) {
      for (const v of ms.variants) {
        const cw = Math.max(1, Math.ceil(v.w * ms.ppv) + PAD);
        const ch = Math.max(1, Math.ceil(v.h * ms.ppv));
        const box = { w: Math.max(1, Math.round(cw * v.scale)), h: Math.max(1, Math.round(ch * v.scale)) };
        (ms.isShadow ? shadowBoxes : mainBoxes).push(box);
        area += box.w * box.h;
        total++;
      }
    }
    const simulate = (boxes: { w: number; h: number }[]) => {
      boxes.sort((a, b) => (b.h - a.h) || (b.w - a.w));
      const shelves: { h: number; cx: number }[] = [];
      let nextY = PAD;
      let placed = 0;
      for (const b of boxes) {
        let best: { h: number; cx: number } | null = null;
        for (const s of shelves) {
          if (s.cx + b.w <= maxW && b.h <= s.h && (!best || s.h - b.h < best.h - b.h)) best = s;
        }
        if (best) {
          best.cx += b.w + PAD;
          placed++;
        } else {
          if (nextY + b.h > maxH) return { fits: false, nextY, placed };
          shelves.push({ h: b.h, cx: PAD + b.w + PAD });
          nextY += b.h + PAD;
          placed++;
        }
      }
      return { fits: true, nextY, placed };
    };
    const m = simulate(mainBoxes);
    const s = simulate(shadowBoxes);
    return {
      fits: m.fits && s.fits,
      nextY: Math.max(m.nextY, s.nextY),
      placed: m.placed + s.placed,
      total,
      areaPct: (area / (SIZE * SIZE)) * 100,
    };
  };

  // TIDAK ADA auto-fit yang menurunkan ppv (Ryan 20 Des 2026): dulu loop ini
  // menurunkan effectivePpv sampai 0.42 saat simulasi union-bounds gagal —
  // bangunan jadi blurry tanpa peringatan. Sekarang ppv slider dipakai apa
  // adanya; kalau perkiraan packing tidak muat, beri peringatan dan biarkan
  // packing nyata gagal jujur "Atlas tema penuh" — jangan diam-diam blur.
  const effectivePpv = requestedPpv;
  const isPreviewOnly = Boolean(opts?.previewOnly);
  if (!isPreviewOnly) {
    const fitCheck = fitsBestShelf(effectivePpv);
    if (!fitCheck.fits) {
      console.warn(
        `[bake] Perkiraan packing atlas TIDAK MUAT di ${SIZE}x${SIZE} dengan ppv Bangunan ${bs.ppvBuilding} / Flora ${bs.ppvFlora} / Karakter ${bs.ppvCharacter} / Bayangan ${bs.ppvShadow} ` +
        `(luas ${(fitCheck.areaPct).toFixed(1)}%, shelf ${fitCheck.nextY}/${maxH}, ${fitCheck.placed}/${fitCheck.total} rect). ` +
        `ppv TIDAK diturunkan — Full Bake akan gagal "Atlas tema penuh" kalau packing nyata tidak muat. Turunkan salah satu slider ppv lalu Full Bake ulang.`,
      );
    }
  }

  let canvas: HTMLCanvasElement;
  let ctx: CanvasRenderingContext2D;
  if (!isPreviewOnly) {
    canvas = document.createElement('canvas');
    canvas.width = SIZE; canvas.height = SIZE;
    ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = bs.maxSupersample > 1;
    if (bs.maxSupersample > 1) ctx.imageSmoothingQuality = 'high';
  } else {
    // Allocated tightly after shelf-packing below (avoids allocating a 64 MB 4096×4096 canvas per preview!)
    canvas = document.createElement('canvas');
    canvas.width = 1; canvas.height = 1;
    ctx = canvas.getContext('2d')!;
  }

  interface PackBlock {
    sheet: CanvasImageSource;
    frame: BakeManifestFrame;
    flipX?: boolean;
    scale: number;
    dw: number;
    dh: number;
    ax: number;
    ay: number;
    destKeys: string[];
    ppv: number;
    isShadow: boolean;
  }
  const blocks: PackBlock[] = [];
  const registryIds: string[] = [];
  const stats: BakeAtlasStats = { baked: 0, cached: 0 };

  // Lighting/post settings are intentionally absent from the key: cached sheets
  // keep their old shading until a Full Bake (UI warns about the drift).
  // Preview skips IDB PNG encoding completely (never read back with fullBake:true).
  // Full/incremental bakes overlap PNG encoding with the next asset's GPU trace.
  const pendingStores: Promise<void>[] = [];
  const loadOrBake = async (
    key: string,
    run: () => BakeResult | Promise<BakeResult>,
  ): Promise<{ canvas: HTMLCanvasElement | ImageBitmap; frames: BakeManifestFrame[] }> => {
    if (!opts?.fullBake) {
      const hit = await loadBakeSheet(key);
      if (hit) {
        stats.cached++;
        return { canvas: hit.bitmap, frames: hit.frames };
      }
    }
    const baked = await run();
    stats.baked++;
    if (!isPreviewOnly) {
      pendingStores.push(storeBakeSheet(key, baked.canvas, baked.manifest.frames));
    }
    return { canvas: baked.canvas, frames: baked.manifest.frames };
  };

  const collectSheet = (sheetCanvas: CanvasImageSource, mapped: MappedGameFrame[], assetPpv: number) => {
    const byVariant = new Map<string, PackBlock>();
    for (const m of mapped) {
      const vk = `${m.srcKey}|${m.flipX ? 'f' : 'n'}|${m.scale ?? 1}`;
      let blk = byVariant.get(vk);
      if (!blk) {
        const scale = m.scale ?? 1;
        blk = {
          sheet: sheetCanvas,
          frame: m.frame,
          flipX: m.flipX,
          scale,
          dw: Math.max(1, Math.round(m.frame.w * scale)),
          dh: Math.max(1, Math.round(m.frame.h * scale)),
          ax: m.flipX ? Math.round((1 - m.frame.anchorX) * 10000) / 10000 : m.frame.anchorX,
          ay: m.frame.anchorY,
          destKeys: [],
          ppv: assetPpv,
          isShadow: m.destKey.startsWith('gshadow_'),
        };
        byVariant.set(vk, blk);
        blocks.push(blk);
      }
      blk.destKeys.push(m.destKey);
    }
  };

  for (let i = 0; i < preps.length; i++) {
    checkAborted();
    const p = preps[i];
    onProgress?.(i, preps.length, p.def.id);
    // ppv absolut dari slider tema untuk kategori aset ini (tidak pernah diturunkan).
    const assetPpv = p.categoryPpv;
    const usePT = usePTForAtlas;
    // Separate ground shadow: main voxel sprite bakes tightly with groundShadow = false.
    // V4 assets include the source hash + render mode in the key so a cache hit
    // returns immediately without re-voxelizing the mesh.
    const baked = await loadOrBake(
      mainSheetKey(p),
      async () => {
        const renderChar = await p.resolveRenderChar();
        return usePT
                      ? bakeSpritesheetNativePT(renderChar, {
              angles: bakeDir8(p),
              anims: p.anims,
              framesPerClip: p.framesPerClip,
              ...(p.clipFrames ? { clipFrames: p.clipFrames } : {}),
              pxPerVoxel: assetPpv,
              groundShadow: false,
              groundShadowMode: 'none',
              bakeSettings: bs,
              ptSettings: pt,
              terrainPalette: opts?.terrainPalette,
            }, getPTRenderer()!)
          : bakeSpritesheetNative(renderChar, {
              angles: bakeDir8(p),
              anims: p.anims,
              framesPerClip: p.framesPerClip,
              ...(p.clipFrames ? { clipFrames: p.clipFrames } : {}),
              pxPerVoxel: assetPpv,
              groundShadow: false,
              bakeSettings: bs,
              ptSettings: pt,
            });
      },
    );
    checkAborted();
    collectSheet(baked.canvas, mapFramesToGameKeys(baked.frames, p.def.gameSlot, Boolean(opts?.previewOnly)), assetPpv);

    // Compact separated ground shadow sheet (1 rest frame per angle, lower ppv, no depth needed)
    // Use WebGL2 Path Tracer when enabled so ground shadows get soft penumbra & ambient occlusion!
    if (p.wantGroundShadow && !p.def.id.startsWith('fx.')) {
      const shPpv = shadowPpv /* SATU nilai slider ppvShadow untuk semua bayangan */;
      // Preview animasi death: bayangan ikut pose death frame ke-2 (index 1).
      const pvDeathShadow = !!opts?.previewOnly && opts.previewOnly.anim === 'death' &&
        (p.def.gameSlot.kind === 'unit' || p.def.gameSlot.kind === 'siege');
      const shAnims = pvDeathShadow ? ['death'] : ['rest'];
      const shClipFrames: Record<string, number> = pvDeathShadow ? { death: 1 } : { rest: 1 };
      const shBaked = await loadOrBake(
        trackedKey({
          registryId: p.def.id,
          character: p.char,
          sourceHash: p.sourceHash,
          angles: bakeDir8(p),
          anims: shAnims,
          framesPerClip: 1,
          groundShadow: true,
          ppv: shPpv,
          cacheScope: opts?.cacheScope,
          tag: (usePT ? `${((v4ModeAtlas === 'v4_pt' || v4ModeAtlas === 'v4_voxel') && pt.gshadowPT !== false) ? 'pt|gshadow27' : 'pt|gshadow2'}|q${pt.ptMeshQuality}|${paletteTag}` : `gshadow2|q${pt.ptMeshQuality}`) + v4CacheTag(p),
        }),
        async () => {
          const renderChar = await p.resolveRenderChar();
          return usePT
            ? bakeSpritesheetNativePT(renderChar, {
                angles: bakeDir8(p),
                anims: shAnims,
                framesPerClip: 1,
                clipFrames: shClipFrames,
                deathShadowFrameIndex: pvDeathShadow ? -1 : undefined,
                pxPerVoxel: shPpv,
                groundShadow: true,
                groundShadowMode: 'shadowOnly',
                bakeSettings: bs,
                ptSettings: pt,
                terrainPalette: opts?.terrainPalette,
              }, getPTRenderer()!)
                          : bakeGroundShadowSheet(renderChar, {
                angles: bakeDir8(p),
                pxPerVoxel: shPpv,
                bakeSettings: bs,
                anim: pvDeathShadow ? 'death' : 'rest',
                frame: 0,
              });
        },
      );
      collectSheet(shBaked.canvas, mapShadowFramesToGameKeys(shBaked.frames, p.def.gameSlot, false, Boolean(opts?.previewOnly)), shPpv);

      // Bayangan MAYAT (pose akhir klip death) -> gshadow_unit_<id>_<a8>_breached.
      // Renderer mayat mencoba key ini dulu (siegeEngine pushShadow), fallback ke
      // bayangan berdiri — tanpa bake ini mayat_unit memakai bayangan pose berdiri
      // (lebih besar & tinggi caster salah). Struktur/artileri tidak perlu:
      // mereka sudah punya sheet reruntuhan sendiri di blok resolveRubble.
      const isUnitLike = p.def.gameSlot.kind === 'unit' || p.def.gameSlot.kind === 'siege';
      if (isUnitLike && resolveCharClip(p.char, 'death') && !opts?.previewOnly) {
        const deathShBaked = await loadOrBake(
          trackedKey({
            registryId: p.def.id,
            character: p.char,
            sourceHash: p.sourceHash,
            angles: bakeDir8(p),
            anims: ['death'],
            framesPerClip: 1,
            groundShadow: true,
            ppv: shPpv,
            cacheScope: opts?.cacheScope,
            tag: (usePT ? `${((v4ModeAtlas === 'v4_pt' || v4ModeAtlas === 'v4_voxel') && pt.gshadowPT !== false) ? 'pt|gshadow27' : 'pt|gshadow3'}|death|q${pt.ptMeshQuality}|${paletteTag}` : `gshadow3|death|q${pt.ptMeshQuality}`) + v4CacheTag(p),
          }),
          async () => {
            const renderChar = await p.resolveRenderChar();
            return usePT
              ? bakeSpritesheetNativePT(renderChar, {
                  angles: bakeDir8(p),
                  anims: ['death'],
                  framesPerClip: 1,
                  clipFrames: { death: 1 },
                  deathShadowFrameIndex: -1, // pose death frame terakhir sebagai caster
                  pxPerVoxel: shPpv,
                  groundShadow: true,
                  groundShadowMode: 'shadowOnly',
                  bakeSettings: bs,
                  ptSettings: pt,
                  terrainPalette: opts?.terrainPalette,
                }, getPTRenderer()!)
              : bakeGroundShadowSheet(renderChar, {
                  angles: bakeDir8(p),
                  pxPerVoxel: shPpv,
                  bakeSettings: bs,
                  anim: 'death',
                  frame: 0,
                });
          },
        );
        // Ryan: buang frame bayangan death yang (hampir) kosong — beberapa pose
        // mayat (infanteri) menghasilkan shadow nyaris nol di render PT. Kalau
        // key gshadow_unit_*_breached terdaftar tapi isinya 1px hasil trim,
        // renderer memakainya dan mayat jadi TANPA bayangan terlihat. Tidak ada
        // frame valid -> key tidak terdaftar -> renderer fallback ke bayangan
        // berdiri (perilaku lama yang masih terlihat).
        const deathMapped = mapShadowFramesToGameKeys(deathShBaked.frames, p.def.gameSlot, true).filter((m) => {
          const f = m.frame;
          if (f.w <= 2 || f.h <= 2) return false;
          try {
            const src = deathShBaked.canvas;
            const cnv = src instanceof HTMLCanvasElement ? src : null;
            const ctx2 = cnv?.getContext('2d');
            if (!ctx2) return true;
            const d2 = ctx2.getImageData(f.x, f.y, f.w, f.h).data;
            let n = 0;
            for (let i = 3; i < d2.length; i += 4) {
              if (d2[i] > 12 && ++n >= 12) return true;
            }
            return false;
          } catch {
            return true;
          }
        });
        if (deathMapped.length > 0) {
          collectSheet(deathShBaked.canvas, deathMapped, shPpv);
        }
      }
    }

    if (p.resolveRubble && (!opts?.previewOnly || opts.previewOnly.breached)) {
      // Rubble is always a voxelized character (V4 mesh -> voxel -> collapse);
      // resolved lazily so a cached rubble sheet skips that work completely.
      const rubbleBaked = await loadOrBake(
        trackedKey({
          registryId: p.def.id,
          // Voxel assets keep the previous rubble-cache key (hash of the collapsed
          // character); V4 assets use the source hash so no voxelization is needed.
          character: p.sourceHash ? p.char : (p.measureRubbleChar ?? p.char),
          sourceHash: p.sourceHash,
          angles: bakeDir8(p),
          anims: ['rest'],
          framesPerClip: 1,
          groundShadow: false,
          ppv: assetPpv,
          cacheScope: opts?.cacheScope,
          tag: usePT ? `pt|noshad|rubble|q${pt.ptMeshQuality}|${ruinTag}|${paletteTag}` : `noshad|rubble|q${pt.ptMeshQuality}|${ruinTag}`,
        }),
        async () => {
          const rubbleChar = (await p.resolveRubble!())!;
          return usePT
            ? bakeSpritesheetNativePT(rubbleChar, {
                angles: bakeDir8(p),
                anims: ['rest'],
                framesPerClip: 1,
                clipFrames: { rest: 1 },
                pxPerVoxel: assetPpv,
                groundShadow: false,
                groundShadowMode: 'none',
                bakeSettings: bs,
                ptSettings: pt,
                terrainPalette: opts?.terrainPalette,
              }, getPTRenderer()!)
            : bakeSpritesheetNative(rubbleChar, {
                angles: bakeDir8(p),
                anims: ['rest'],
                framesPerClip: 1,
                clipFrames: { rest: 1 },
                pxPerVoxel: assetPpv,
                groundShadow: false,
                bakeSettings: bs,
                ptSettings: pt,
              });
        },
      );
      const rubbleMapped: MappedGameFrame[] = mapFramesToGameKeys(rubbleBaked.frames, p.def.gameSlot).map((m) => ({
        ...m,
        destKey:
          p.isStruct
            ? m.destKey.replace(/_0$/, '_breached')
            : p.def.gameSlot.kind === 'tree'
              ? m.destKey.replace(/_\d+$/, '_breached')
              : m.destKey.replace(/_(rest|move|attack)_\d+$/, '_breached'),
      }));
      // Ryan 23 Des: slot pohon varian 4..5 dilewati mapFramesToGameKeys (grid
      // 0..15) — buat manual 1 rect statis `tree_<v>_breached` (1:1 dengan jalur
      // backfill battle di spriteAtlas).
      const treeSlot = p.def.gameSlot.kind === 'tree' ? p.def.gameSlot : null;
      if (treeSlot && rubbleMapped.length === 0 && rubbleBaked.frames.length) {
        const restFrames = rubbleBaked.frames.filter((f) => f.anim === 'rest');
        const pick = restFrames[0] ?? rubbleBaked.frames[0];
        rubbleMapped.push({ srcKey: pick.key, destKey: `tree_${treeSlot.variant}_breached`, frame: pick, flipX: false, scale: 0.85 });
      }
      collectSheet(rubbleBaked.canvas, rubbleMapped, assetPpv);

      if (p.wantGroundShadow && !p.def.id.startsWith('fx.')) {
        const shPpv = shadowPpv /* SATU nilai slider ppvShadow untuk semua bayangan */;
        const rubbleShBaked = await loadOrBake(
          trackedKey({
            registryId: p.def.id,
            character: p.sourceHash ? p.char : (p.measureRubbleChar ?? p.char),
            sourceHash: p.sourceHash,
            angles: bakeDir8(p),
            anims: ['rest'],
            framesPerClip: 1,
            groundShadow: true,
            ppv: shPpv,
            cacheScope: opts?.cacheScope,
            tag: usePT ? `${pt.gshadowPT !== false ? 'pt|gshadow27' : 'pt|gshadow2'}|rubble|${ruinTag}|${paletteTag}` : `gshadow2|rubble|${ruinTag}`,
          }),
          async () => {
            const rubbleChar = (await p.resolveRubble!())!;
            return usePT
              ? bakeSpritesheetNativePT(rubbleChar, {
                  angles: bakeDir8(p),
                  anims: ['rest'],
                  framesPerClip: 1,
                  clipFrames: { rest: 1 },
                  pxPerVoxel: shPpv,
                  groundShadow: true,
                  groundShadowMode: 'shadowOnly',
                  bakeSettings: bs,
                  ptSettings: pt,
                  terrainPalette: opts?.terrainPalette,
                }, getPTRenderer()!)
              : bakeGroundShadowSheet(rubbleChar, {
                  angles: bakeDir8(p),
                  pxPerVoxel: shPpv,
                  bakeSettings: bs,
                });
          },
        );
        collectSheet(rubbleShBaked.canvas, mapShadowFramesToGameKeys(rubbleShBaked.frames, p.def.gameSlot, true, Boolean(opts?.previewOnly)), shPpv);
      }
    }
    registryIds.push(p.def.id);
    await new Promise<void>((r) => setTimeout(r, 0));
    checkAborted();
  }

  // Aset internal ke-46 ("rumble"): 20 frame pecahan voxel acak ukuran 2–5 voxel,
  // warna disampling dari sprite istana di atlas ini & di-bake dengan groundShadow menyatu (tidak di-crop).
  if (!opts?.previewOnly && (!opts?.onlyRegistryIds || opts.onlyRegistryIds.includes('rumble'))) {
    const palColors: string[] = [];
    const palBlk = blocks.find((b) =>
      b.destKeys.some((k) => k === 'struct_palace_0_0' || k === 'struct_palace_0' || k.startsWith('struct_palace_')),
    );
    if (palBlk && palBlk.sheet instanceof HTMLCanvasElement) {
      const pctx = palBlk.sheet.getContext('2d', { willReadFrequently: true });
      if (pctx && palBlk.frame.w > 0 && palBlk.frame.h > 0) {
        const img = pctx.getImageData(palBlk.frame.x, palBlk.frame.y, palBlk.frame.w, palBlk.frame.h).data;
        const seen = new Set<string>();
        const step = Math.max(1, Math.floor((img.length / 4) / 240));
        for (let pi = 0; pi < img.length; pi += 4 * step) {
          const a = img[pi + 3];
          if (a < 235) continue;
          const r = img[pi], g = img[pi + 1], b = img[pi + 2];
          if (r + g + b < 70) continue;
          const hex = `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
          if (!seen.has(hex)) {
            seen.add(hex);
            palColors.push(hex);
            if (palColors.length >= 16) break;
          }
        }
      }
    }
    if (palColors.length === 0) {
      palColors.push('#8a867e', '#6f6b64', '#a39d92', '#5c4b3b', '#44413c');
    }
    const rumblePalette: Record<string, string> = {};
    const pKeys = '123456789abcdefg';
    for (let pi = 0; pi < Math.min(palColors.length, pKeys.length); pi++) {
      rumblePalette[pKeys[pi]] = palColors[pi];
    }
    const pKeyCount = Object.keys(rumblePalette).length;
    const rumblePpv = Math.max(1, bs.ppvBuilding ?? 1);
    const rng = (seed: number) => {
      const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
      return s - Math.floor(s);
    };
    for (let rIdx = 0; rIdx < 20; rIdx++) {
      const sx = 2 + Math.floor(rng(rIdx * 7 + 1) * 4); // 2..5
      const sy = 2 + Math.floor(rng(rIdx * 7 + 2) * 3); // 2..4
      const sz = 2 + Math.floor(rng(rIdx * 7 + 3) * 4); // 2..5
      const g = createVoxelGrid(sx, sy, sz, -Math.floor(sx / 2), 0, -Math.floor(sz / 2));
      let filled = 0;
      for (let y = 0; y < sy; y++) {
        for (let z = 0; z < sz; z++) {
          for (let x = 0; x < sx; x++) {
            const prob = y === 0 ? 0.85 : 0.45;
            if (rng(rIdx * 97 + y * 31 + z * 13 + x * 5) < prob) {
              const pk = pKeys[Math.floor(rng(rIdx * 53 + x * 17 + y * 23 + z * 11) * pKeyCount)];
              g.set(x, y, z, pk);
              filled++;
            }
          }
        }
      }
      if (filled === 0) g.set(0, 0, 0, '1');
      const rChar: VoxelCharacter = {
        name: `rumble_${rIdx}`,
        palette: rumblePalette,
        parts: { body: g.toPart([0, 0, 0]) },
        animations: { rest: { duration: 1, loop: true, tracks: { body: [[0, [0, 0, 0]]] } } },
      };
      const rumblePt = { ...pt, shadowDarkness: Math.max(2.8, (pt.shadowDarkness ?? 1) * 2.0) };
      const rBaked = usePTForAtlas
        ? await bakeSpritesheetNativePT(
            rChar,
            {
              angles: [0],
              anims: ['rest'],
              framesPerClip: 1,
              clipFrames: { rest: 1 },
              pxPerVoxel: rumblePpv,
              groundShadow: true,
              groundShadowMode: 'combined',
              bakeSettings: bs,
              ptSettings: rumblePt,
              terrainPalette: opts?.terrainPalette,
            },
            getPTRenderer()!,
          )
        : bakeSpritesheetNative(rChar, {
            angles: [0],
            anims: ['rest'],
            framesPerClip: 1,
            pxPerVoxel: rumblePpv,
            groundShadow: true,
            bakeSettings: bs,
          });
      const f = rBaked.manifest.frames[0];
      if (f) {
        collectSheet(rBaked.canvas, [{ srcKey: f.key, destKey: `rumble_${rIdx}`, frame: f, flipX: false }], rumblePpv);
      }
    }
    registryIds.push('rumble');
  }

  checkAborted();
  // Auto-trim every unique block in source space (adjusting foot anchor & keeping depth aligned)
  for (const blk of blocks) {
    const trimmed = trimCanvasFrameRect(blk.sheet, blk.frame, 2);
    blk.frame = {
      ...blk.frame,
      x: blk.frame.x + trimmed.lx0,
      y: blk.frame.y + trimmed.ly0,
      w: trimmed.tw,
      h: trimmed.th,
      anchorX: trimmed.anchorX,
      anchorY: trimmed.anchorY,
    };
    blk.dw = Math.max(1, Math.round(trimmed.tw * blk.scale));
    blk.dh = Math.max(1, Math.round(trimmed.th * blk.scale));
    blk.ax = blk.flipX ? Math.round((1 - trimmed.anchorX) * 10000) / 10000 : trimmed.anchorX;
    blk.ay = trimmed.anchorY;
  }

  // Sort tallest-first & place with Best-Fit Shelf Packing. Sprite utama dan
  // bayangan tanah (gshadow_*) di-pack ke kanvas terpisah: atlas warna bebas
  // bercak bayangan, atlas bayangan di-encode grayscale opaque (gl.R8).
  const rects: ThemeAtlasManifest['rects'] = {};
  const packBlockSet = (list: PackBlock[], isShadowSet: boolean): {
    placements: { blk: PackBlock; px: number; py: number }[];
    usedW: number;
    usedH: number;
  } => {
    list.sort((a, b) => (b.dh - a.dh) || (b.dw - a.dw));
    const shelves: { y: number; h: number; cx: number }[] = [];
    const placements: { blk: PackBlock; px: number; py: number }[] = [];
    let nextY = PAD;
    let usedW = 1;
    let usedH = 1;
    for (const blk of list) {
      let best: { y: number; h: number; cx: number } | null = null;
      for (const s of shelves) {
        if (s.cx + blk.dw <= maxW && blk.dh <= s.h && (!best || s.h - blk.dh < best.h - blk.dh)) {
          best = s;
        }
      }
      let px: number;
      let py: number;
      if (best) {
        px = best.cx;
        py = best.y;
        best.cx += blk.dw + PAD;
      } else {
        if (nextY + blk.dh > maxH) {
          throw new Error(`Atlas tema penuh (${SIZE}×${SIZE}, ppv=${effectivePpv}${isShadowSet ? ', bayangan' : ''})`);
        }
        px = PAD;
        py = nextY;
        shelves.push({ y: nextY, h: blk.dh, cx: PAD + blk.dw + PAD });
        nextY += blk.dh + PAD;
      }
      if (px + blk.dw + PAD > usedW) usedW = px + blk.dw + PAD;
      if (py + blk.dh + PAD > usedH) usedH = py + blk.dh + PAD;
      placements.push({ blk, px, py });
      for (const dk of blk.destKeys) {
        rects[dk] = { x: px, y: py, w: blk.dw, h: blk.dh, anchorX: blk.ax, anchorY: blk.ay, ppv: blk.ppv };
      }
    }
    return { placements, usedW, usedH };
  };
  const mainBlocks = blocks.filter((b) => !b.isShadow);
  const shadowBlocks = blocks.filter((b) => b.isShadow);
  const mainPack = packBlockSet(mainBlocks, false);
  const shadowPack = shadowBlocks.length ? packBlockSet(shadowBlocks, true) : null;

  if (isPreviewOnly) {
    canvas.width = Math.max(1, mainPack.usedW);
    canvas.height = Math.max(1, mainPack.usedH);
    ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = bs.maxSupersample > 1;
    if (bs.maxSupersample > 1) ctx.imageSmoothingQuality = 'high';
  }
  for (const { blk, px, py } of mainPack.placements) {
    if (blk.flipX) {
      ctx.save();
      ctx.translate(px + blk.dw, py);
      ctx.scale(-1, 1);
      ctx.drawImage(blk.sheet, blk.frame.x, blk.frame.y, blk.frame.w, blk.frame.h, 0, 0, blk.dw, blk.dh);
      ctx.restore();
    } else {
      ctx.drawImage(blk.sheet, blk.frame.x, blk.frame.y, blk.frame.w, blk.frame.h, px, py, blk.dw, blk.dh);
    }
  }

  let shadowCanvas: HTMLCanvasElement | null = null;
  if (shadowPack) {
    shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = Math.max(1, shadowPack.usedW);
    shadowCanvas.height = Math.max(1, shadowPack.usedH);
    const sctx = shadowCanvas.getContext('2d', { willReadFrequently: true })!;
    sctx.imageSmoothingEnabled = bs.maxSupersample > 1;
    if (bs.maxSupersample > 1) sctx.imageSmoothingQuality = 'high';
    sctx.fillStyle = '#000';
    sctx.fillRect(0, 0, shadowCanvas.width, shadowCanvas.height);
    for (const { blk, px, py } of shadowPack.placements) {
      if (blk.flipX) {
        sctx.save();
        sctx.translate(px + blk.dw, py);
        sctx.scale(-1, 1);
        sctx.drawImage(blk.sheet, blk.frame.x, blk.frame.y, blk.frame.w, blk.frame.h, 0, 0, blk.dw, blk.dh);
        sctx.restore();
      } else {
        sctx.drawImage(blk.sheet, blk.frame.x, blk.frame.y, blk.frame.w, blk.frame.h, px, py, blk.dw, blk.dh);
      }
    }
    encodeShadowAtlasCanvas(shadowCanvas);
  }
  if (pendingStores.length > 0) {
    await Promise.all(pendingStores);
  }

  onProgress?.(preps.length, preps.length, 'done');
  return {
    canvas,
    shadowCanvas,
    stats,
    // Every cache key used by THIS bake — the caller prunes stale siblings.
    sheetKeys: Array.from(usedSheetKeys),
    manifest: {
      schemaVersion: 10,
      shadowHeightEncoding: 'rgb_z_v1',
      ...(shadowCanvas
        ? { shadowImage: 'shadow.webp', shadowWidth: shadowCanvas.width, shadowHeight: shadowCanvas.height }
        : {}),
      size: isPreviewOnly ? Math.max(mainPack.usedW, mainPack.usedH) : SIZE,
      ppv: effectivePpv,
      ...(typeof themeUpdatedAt === 'number' ? { themeUpdatedAt } : {}),
      bakeSettings: bs,
      ptBakeSettings: pt,
      registryIds,
      ...(Object.keys(unitFootprints).length > 0
        ? { measurements: { version: 1 as const, unitFootprints, unitSpacing } }
        : {}),
      ...(runtimeEntries.length > 0 ? { runtime: { entries: runtimeEntries } } : {}),
      rects,
    },
  };
}

/** Apakah key atlas milik game slot aset ini. Dipakai single-asset bake untuk
 *  mengganti rect aset terpilih saja tanpa menyentuh aset lain di atlas. */
export function assetOwnsAtlasKey(slot: VoxelGameSlot, key: string): boolean {
  if (slot.kind === 'unit') {
    const id = slot.id;
    return (
      key.startsWith(`${id}_attacker_`) ||
      key.startsWith(`${id}_defender_`) ||
      key.startsWith(`gshadow_unit_${id}_`)
    );
  }
  if (slot.kind === 'siege') {
    const id = slot.id;
    return new RegExp(`^${id}_[0-7]_`).test(key) || key.startsWith(`gshadow_unit_${id}_`);
  }
  if (slot.kind === 'tree') {
    if (slot.variant >= 4) {
      // Ryan 27 Des: prefiks hi untuk varian 4..5 (sinkron atlas baru)
      const hi = `tree_hi${slot.variant}`;
      return (
        key === hi ||
        key.startsWith(`${hi}_`) ||
        key === `gshadow_${hi}` ||
        key.startsWith(`gshadow_${hi}_`)
      );
    }
    return [slot.variant, slot.variant + 4, slot.variant + 8, slot.variant + 12].some(
      (v) =>
        key === `tree_${v}` ||
        key.startsWith(`tree_${v}_`) ||
        key === `gshadow_tree_${v}` ||
        key.startsWith(`gshadow_tree_${v}_`),
    );
  }
  if (slot.kind === 'scatter') {
    const id = slot.id;
    return key === `scatter_${id}` || key.startsWith(`scatter_${id}_`) || key.startsWith(`gshadow_scatter_${id}`);
  }
  if (slot.kind === 'structure') {
    const id = slot.id;
    return key === `struct_${id}` || key.startsWith(`struct_${id}_`) || key.startsWith(`gshadow_struct_${id}`);
  }
  return false;
}

export interface MergeSingleAssetAtlasInput {
  /** Manifest + gambar atlas server yang sekarang. */
  baseManifest: ThemeAtlasManifest;
  baseCanvas: CanvasImageSource;
  /** Kanvas shadow atlas lama (bila baseManifest punya shadowImage). */
  baseShadowCanvas?: CanvasImageSource | null;
  /** Hasil bakeDefaultThemeAtlas dengan onlyRegistryIds=[registryId]. */
  single: { canvas: HTMLCanvasElement; shadowCanvas?: HTMLCanvasElement | null; manifest: ThemeAtlasManifest };
  registryId: string;
}

/**
 * Gabungkan hasil bake 1 aset ke atlas lama: rect aset itu dibuang, semua rect
 * aset lain disalin apa adanya dari atlas lama, lalu seluruh blok dipacking
 * ulang dengan algoritma shelf yang sama → atlas baru berisi semua aset.
 * Sprite utama & bayangan (gshadow_*) dipacking ke kanvas terpisah.
 */
export function mergeSingleAssetAtlas(input: MergeSingleAssetAtlasInput): {
  canvas: HTMLCanvasElement;
  shadowCanvas: HTMLCanvasElement | null;
  manifest: ThemeAtlasManifest;
  replaced: number;
  added: number;
} {
  const def = VOXEL_REGISTRY_BY_ID[input.registryId] ?? VOXEL_ASSET_REGISTRY.find((d) => d.id === input.registryId);
  if (!def) throw new Error(`Aset tidak dikenal: ${input.registryId}`);
  const base = input.baseManifest;
  const SIZE = typeof base.size === 'number' && base.size >= 512 ? base.size : 4096;
  const PAD = 2;
  const maxW = SIZE - PAD;
  const maxH = SIZE - 72;
  interface MergeBlock {
    src: CanvasImageSource;
    sx: number; sy: number; w: number; h: number;
    destKeys: string[];
    anchorX: number; anchorY: number;
    ppv?: number;
    isShadow: boolean;
  }
  const blocks: MergeBlock[] = [];
  let replaced = 0;
  const addRect = (
    map: Map<string, MergeBlock>,
    src: CanvasImageSource,
    key: string,
    r: { x: number; y: number; w: number; h: number; anchorX: number; anchorY: number; ppv?: number },
    isShadow: boolean,
  ) => {
    const rk = `${isShadow ? 's:' : 'm:'}${r.x},${r.y},${r.w},${r.h},${r.anchorX},${r.anchorY},${r.ppv ?? ''}`;
    let blk = map.get(rk);
    if (!blk) {
      blk = { src, sx: r.x, sy: r.y, w: r.w, h: r.h, destKeys: [], anchorX: r.anchorX, anchorY: r.anchorY, ppv: r.ppv, isShadow };
      map.set(rk, blk);
      blocks.push(blk);
    }
    blk.destKeys.push(key);
  };
  const oldByRect = new Map<string, MergeBlock>();
  // Tema lama (tanpa shadowImage) menyimpan gshadow_* di atlas warna.
  const baseShadowSrc = input.baseShadowCanvas ?? (base.shadowImage ? null : input.baseCanvas);
  for (const [key, r] of Object.entries(base.rects ?? {})) {
    if (assetOwnsAtlasKey(def.gameSlot, key)) {
      replaced++;
      continue;
    }
    const isShadow = key.startsWith('gshadow_');
    if (isShadow && !baseShadowSrc) continue;
    addRect(oldByRect, isShadow ? baseShadowSrc! : input.baseCanvas, key, r, isShadow);
  }
  const newByRect = new Map<string, MergeBlock>();
  for (const [key, r] of Object.entries(input.single.manifest.rects ?? {})) {
    const isShadow = key.startsWith('gshadow_');
    const src = isShadow ? (input.single.shadowCanvas ?? input.single.canvas) : input.single.canvas;
    addRect(newByRect, src, key, r, isShadow);
  }
  const added = Object.keys(input.single.manifest.rects ?? {}).length;

  const rects: ThemeAtlasManifest['rects'] = {};
  const packSet = (list: MergeBlock[]): {
    placements: { blk: MergeBlock; px: number; py: number }[];
    usedW: number;
    usedH: number;
  } => {
    list.sort((a, b) => b.h - a.h || b.w - a.w);
    const shelves: { y: number; h: number; cx: number }[] = [];
    const placements: { blk: MergeBlock; px: number; py: number }[] = [];
    let nextY = PAD;
    let usedW = 1;
    let usedH = 1;
    for (const blk of list) {
      let best: { y: number; h: number; cx: number } | null = null;
      for (const s of shelves) {
        if (s.cx + blk.w <= maxW && blk.h <= s.h && (!best || s.h - blk.h < best.h - blk.h)) best = s;
      }
      let px: number;
      let py: number;
      if (best) {
        px = best.cx;
        py = best.y;
        best.cx += blk.w + PAD;
      } else {
        if (nextY + blk.h > maxH) {
          throw new Error(`Atlas tema penuh (${SIZE}×${SIZE}) — tidak bisa menyisipkan ${input.registryId}`);
        }
        px = PAD;
        py = nextY;
        shelves.push({ y: nextY, h: blk.h, cx: PAD + blk.w + PAD });
        nextY += blk.h + PAD;
      }
      if (px + blk.w + PAD > usedW) usedW = px + blk.w + PAD;
      if (py + blk.h + PAD > usedH) usedH = py + blk.h + PAD;
      placements.push({ blk, px, py });
      for (const dk of blk.destKeys) {
        rects[dk] = {
          x: px,
          y: py,
          w: blk.w,
          h: blk.h,
          anchorX: blk.anchorX,
          anchorY: blk.anchorY,
          ...(blk.ppv !== undefined ? { ppv: blk.ppv } : {}),
        };
      }
    }
    return { placements, usedW, usedH };
  };
  const mainPack = packSet(blocks.filter((b) => !b.isShadow));
  const shadowBlocks = blocks.filter((b) => b.isShadow);

  const canvas = document.createElement('canvas');
  canvas.width = SIZE; canvas.height = SIZE;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  for (const { blk, px, py } of mainPack.placements) {
    ctx.drawImage(blk.src, blk.sx, blk.sy, blk.w, blk.h, px, py, blk.w, blk.h);
  }

  let shadowCanvas: HTMLCanvasElement | null = null;
  if (shadowBlocks.length > 0) {
    const shadowPack = packSet(shadowBlocks);
    shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = Math.max(1, shadowPack.usedW);
    shadowCanvas.height = Math.max(1, shadowPack.usedH);
    const sctx = shadowCanvas.getContext('2d', { willReadFrequently: true })!;
    sctx.imageSmoothingEnabled = false;
    sctx.fillStyle = '#000';
    sctx.fillRect(0, 0, shadowCanvas.width, shadowCanvas.height);
    for (const { blk, px, py } of shadowPack.placements) {
      sctx.drawImage(blk.src, blk.sx, blk.sy, blk.w, blk.h, px, py, blk.w, blk.h);
    }
    encodeShadowAtlasCanvas(shadowCanvas);
  }

  const registryIds = Array.from(new Set([...(base.registryIds ?? []), input.registryId]));
  // Merge baked measurements for the re-baked unit/siege asset (other ids keep base values).
  const measurements: ThemeAtlasMeasurements = {
    version: 1,
    unitFootprints: { ...(base.measurements?.unitFootprints ?? {}) },
    unitSpacing: { ...(base.measurements?.unitSpacing ?? {}) },
  };
  const slot = def.gameSlot;
  if (slot.kind === 'unit' || slot.kind === 'siege') {
    const fp = input.single.manifest.measurements?.unitFootprints?.[slot.id];
    if (typeof fp === 'number') {
      measurements.unitFootprints[slot.id] = fp;
      measurements.unitSpacing[slot.id] =
        input.single.manifest.measurements?.unitSpacing?.[slot.id] ?? (Math.max(4, fp) * 1.2 * 0.1) / 0.3;
    }
  }
  const baseRuntimeEntries = base.runtime?.entries ?? [];
  const singleRuntimeEntries = input.single.manifest.runtime?.entries ?? [];
  const runtimeByName = new Map<string, ThemeAtlasRuntimeEntry>();
  for (const e of baseRuntimeEntries) {
    const k = e.registryId ?? e.id ?? '';
    if (k) runtimeByName.set(k, e);
  }
  for (const e of singleRuntimeEntries) {
    const k = e.registryId ?? e.id ?? '';
    if (k) runtimeByName.set(k, e);
  }
  const runtimeEntries = Array.from(runtimeByName.values());
  const manifest: ThemeAtlasManifest = {
    ...base,
    schemaVersion: 10,
    shadowHeightEncoding: 'rgb_z_v1',
    ...(shadowCanvas
      ? { shadowImage: 'shadow.webp', shadowWidth: shadowCanvas.width, shadowHeight: shadowCanvas.height }
      : {}),
    size: SIZE,
    ...(input.single.manifest.bakeSettings ? { bakeSettings: input.single.manifest.bakeSettings } : {}),
    ...(input.single.manifest.ptBakeSettings ? { ptBakeSettings: input.single.manifest.ptBakeSettings } : {}),
    ...(typeof input.single.manifest.themeUpdatedAt === 'number' ? { themeUpdatedAt: input.single.manifest.themeUpdatedAt } : {}),
    registryIds,
    ...(Object.keys(measurements.unitFootprints).length > 0 ? { measurements } : {}),
    ...(runtimeEntries.length > 0 || base.runtime
      ? { runtime: { ...(base.runtime ?? {}), entries: runtimeEntries } }
      : {}),
    rects,
  };
  if (!shadowCanvas) {
    delete manifest.shadowImage;
    delete manifest.shadowWidth;
    delete manifest.shadowHeight;
  }
  return { canvas, shadowCanvas, manifest, replaced, added };
}

export interface MappedGameFrame {
  srcKey: string;
  destKey: string;
  frame: BakeManifestFrame;
  flipX?: boolean;
  scale?: number;
  /** Alternate canvas this frame lives on (e.g. rubble bake); defaults to the main sheet. */
  src?: CanvasImageSource;
}

/** Pure mapping baked ground-shadow frames -> compact `gshadow_*` atlas keys (no flipX so sun stays consistent). */
export function mapShadowFramesToGameKeys(
  frames: BakeManifestFrame[],
  slot: VoxelGameSlot,
  breached = false,
  previewOnly = false,
): MappedGameFrame[] {
  if (!frames.length) return [];
  const dir8Of = (f: BakeManifestFrame): number => f.angle8 ?? GAME_TO_DIR8[f.angle] ?? f.angle;
  const find = (dir8: number): BakeManifestFrame | undefined =>
    frames.find((f) => dir8Of(f) === dir8);
  const findGame = (gameAngle: number): BakeManifestFrame | undefined =>
    find(GAME_TO_DIR8[gameAngle as VoxelAngleId] ?? gameAngle) ?? frames.find((f) => f.angle === gameAngle);
  const out: MappedGameFrame[] = [];
  const suffix = breached ? '_breached' : '';
  const push = (destKey: string, frame?: BakeManifestFrame, scale?: number) => {
    if (frame) out.push({ srcKey: frame.key, destKey, frame, flipX: false, scale });
  };
  if (slot.kind === 'tree') {
    const fA = find(0) ?? frames[0];
    if (slot.variant > 3) {
      // Ryan 27 Des: varian 4..5 ikut full bake memakai prefiks hi (anti-bentrok
      // dengan gshadow_tree_(v+4) milik grid varian 0..3).
      push(`gshadow_tree_hi${slot.variant}${suffix}`, fA, 0.85);
      return out;
    }
    const fB = find(2) ?? fA;
    push(`gshadow_tree_${slot.variant}${suffix}`, fA, 0.85);
    push(`gshadow_tree_${slot.variant + 4}${suffix}`, fB, 0.85);
    push(`gshadow_tree_${slot.variant + 8}${suffix}`, fA, 1.15);
    push(`gshadow_tree_${slot.variant + 12}${suffix}`, fB, 1.15);
  } else if (slot.kind === 'scatter') {
    push(`gshadow_scatter_${slot.id}${suffix}`, find(0) ?? frames[0]);
  } else if (slot.kind === 'structure') {
    if (slot.id === 'bridge') {
      const bridgeDir8: Record<VoxelAngleId, number> = { 0: 2, 1: 0, 2: 1, 3: 3 };
      for (const a of [0, 1, 2, 3] as VoxelAngleId[]) {
        push(`gshadow_struct_bridge_${a}${suffix}`, find(bridgeDir8[a]) ?? findGame(a) ?? frames[0]);
      }
    } else if (slot.id === 'gatehouse' || slot.id === 'wall_h' || slot.id === 'palisade') {
      const axisDir8: Record<VoxelAngleId, number> = { 0: 2, 1: 0, 2: 6, 3: 4 };
      for (const a of [0, 1, 2, 3] as VoxelAngleId[]) {
        push(`gshadow_struct_${slot.id}_${a}${suffix}`, find(axisDir8[a]) ?? findGame(a) ?? frames[0]);
      }
    } else if (slot.id === 'wall_v') {
      const sw = find(2) ?? findGame(1) ?? frames[0];
      for (const a of [0, 1, 2, 3] as VoxelAngleId[]) {
        push(`gshadow_struct_wall_v_${a}${suffix}`, sw);
      }
    } else {
      for (const a of [0, 1, 2, 3] as VoxelAngleId[]) {
        push(`gshadow_struct_${slot.id}_${a}${suffix}`, findGame(a) ?? frames.find((f) => f.angle === a) ?? frames[0]);
      }
    }
  } else if (slot.kind === 'siege' || slot.kind === 'unit') {
    for (let a8 = 0; a8 < 8; a8++) {
      const a = (VOXEL_8_ANGLES[a8]?.gameAngle ?? 0) as VoxelAngleId;
      push(`gshadow_unit_${slot.id}_${a8}${suffix}`, find(a8) ?? findGame(a) ?? frames[0]);
    }
  }
  return out;
}

/** Pure mapping baked frames -> main-game atlas rect keys for a library slot.
 *  Field-based (angle8/gameAngle/anim/frame) so pre-8dir manifests still map:
 *  missing angle8 falls back to GAME_TO_DIR8[angle]. */
/**
 * dir8 yang harus dibake untuk preview 1 arah: key game yang ditampilkan
 * butuh dir8 tertentu (pohon: 0 + 2; bangunan: axisDir8/bridgeDir8/GAME_TO_DIR8
 * untuk sudut yang dipilih). Tanpa ini frame animasi f ≥ 1 tidak pernah dibuat.
 */
export function previewBakeDirsFor(slot: VoxelGameSlot, dir8: number): number[] {
  if (slot.kind === 'tree') return [0, 2];
  if (slot.kind === 'structure') {
    const a = (VOXEL_8_ANGLES[dir8]?.gameAngle ?? 0) as VoxelAngleId;
    if (slot.id === 'bridge') {
      const bridgeDir8: Record<VoxelAngleId, number> = { 0: 2, 1: 0, 2: 1, 3: 3 };
      return [bridgeDir8[a]];
    }
    if (slot.id === 'gatehouse' || slot.id === 'wall_h' || slot.id === 'palisade') {
      const axisDir8: Record<VoxelAngleId, number> = { 0: 2, 1: 0, 2: 6, 3: 4 };
      return [axisDir8[a]];
    }
    if (slot.id === 'wall_v') return [2];
    return [GAME_TO_DIR8[a] ?? 0];
  }
  return [dir8];
}

export function mapFramesToGameKeys(
  frames: BakeManifestFrame[],
  slot: VoxelGameSlot,
  previewOnly = false,
): MappedGameFrame[] {
  const dir8Of = (f: BakeManifestFrame): number => f.angle8 ?? GAME_TO_DIR8[f.angle] ?? f.angle;
  const find = (dir8: number, anim: string, fIdx: number): BakeManifestFrame | undefined =>
    frames.find((f) => dir8Of(f) === dir8 && f.anim === anim && f.frame === fIdx);
  const findGame = (gameAngle: number, anim: string, fIdx: number): BakeManifestFrame | undefined =>
    find(GAME_TO_DIR8[gameAngle as VoxelAngleId] ?? gameAngle, anim, fIdx)
    ?? frames.find((f) => f.angle === gameAngle && f.anim === anim && f.frame === fIdx);
  const out: MappedGameFrame[] = [];
  const push = (destKey: string, frame?: BakeManifestFrame, flipX?: boolean, scale?: number) => {
    if (frame) out.push({ srcKey: frame.key, destKey, frame, flipX, scale });
  };
  // How many frames were actually baked per clip (1..8): the manifest carries
  // per-clip sample indices, so max index + 1 across frames is exact.
  const bakedN = Math.min(8, frames.reduce((m, f) => Math.max(m, f.frame + 1), 1));
  // Jumlah frame khas satu klip (per-klip frames / override tema) — 0 bila klip
  // itu tidak ada di manifest.
  const animN = (anim: string): number => {
    let m = 0;
    for (const f of frames) if (f.anim === anim) m = Math.max(m, f.frame + 1);
    return Math.min(8, m);
  };
  const restN = animN('rest') || bakedN;

  if (slot.kind === 'tree') {
    const isRest = (f: BakeManifestFrame) => f.anim === 'rest';
    const dir0 = frames.filter((f) => dir8Of(f) === 0 && isRest(f));
    const dir2 = frames.filter((f) => dir8Of(f) === 2 && isRest(f));
    const restFallback = frames.filter(isRest);
    const restA = dir0.length ? dir0 : (restFallback.length ? restFallback : frames);
    const restB = dir2.length ? dir2 : restA;
    // Time-accurate resample to the 8 game keys: sources with fewer frames hold
    // each baked frame for an equal slice of the sway cycle (a 2-frame sway holds
    // each pose for 4 keys instead of fast-flipping on every key).
    const pick8 = (arr: BakeManifestFrame[]) =>
      [0, 1, 2, 3, 4, 5, 6, 7].map((idx) =>
        arr.length ? (arr[Math.min(arr.length - 1, Math.floor((idx * arr.length) / 8))] ?? arr[0]) : frames[0],
      );
    const framesA = pick8(restA);
    // Variants >= 4 collide with the +4/+8/+12 grid in the full atlas, so skip
    // them on full bake; in single-asset previewOnly mode, emit tree_<v>_0..7
    // directly so Rindang (v=4) & Rumpun Tinggi (v=5) preview properly.
    if (slot.variant > 3) {
      // Ryan 27 Des: varian 4..5 (Rindang & Bambu) ikut full bake memakai prefiks
      // `tree_hi<v>` — JANGAN pakai tree_<v> karena key tree_4/tree_5/tree_8/tree_12
      // sudah dipakai grid alias flip/sizeTier varian 0..3 (bentrok & salin-timpa).
      const hi = `tree_hi${slot.variant}`;
      push(hi, framesA[0], false, 0.85);
      for (let f = 0; f < 8; f++) {
        push(`${hi}_${f}`, framesA[f], false, 0.85);
      }
      return out;
    }
    const framesB = pick8(restB);
    // Rotate 3D tree (dir8=0 vs dir8=2) without flipX so sun lighting & ground shadow stay consistent!
    push(`tree_${slot.variant}`, framesA[0], false, 0.85);
    push(`tree_${slot.variant + 4}`, framesB[0], false, 0.85);
    push(`tree_${slot.variant + 8}`, framesA[0], false, 1.15);
    push(`tree_${slot.variant + 12}`, framesB[0], false, 1.15);
    for (let f = 0; f < 8; f++) {
      push(`tree_${slot.variant}_${f}`, framesA[f], false, 0.85);
      push(`tree_${slot.variant + 4}_${f}`, framesB[f], false, 0.85);
      push(`tree_${slot.variant + 8}_${f}`, framesA[f], false, 1.15);
      push(`tree_${slot.variant + 12}_${f}`, framesB[f], false, 1.15);
    }
  } else if (slot.kind === 'scatter') {
    push(`scatter_${slot.id}`, find(0, 'rest', 0) ?? frames[0]);
    if (slot.id.startsWith('fauna_')) {
      for (let a8 = 0; a8 < 8; a8++) {
        const a = (VOXEL_8_ANGLES[a8]?.gameAngle ?? 0) as VoxelAngleId;
        // Fauna memutar klip `move` di slot geraknya — bergerak MAUPUN diam sama-
        // sama jalan (fauna jarang diam benar-benar). Tanpa klip move di aset,
        // tetap jatuh ke `rest` seperti sebelumnya.
        const moveOf = (f: number) => find(a8, 'move', f) ?? findGame(a, 'move', f);
        let moveN = 0;
        while (moveN < 8 && moveOf(moveN)) moveN++;
        for (let f = 0; f < bakedN; f++) {
          const restF = find(a8, 'rest', f) ?? findGame(a, 'rest', f) ?? frames[0];
          push(`scatter_${slot.id}_${a8}_${f}`, moveN > 0 ? (moveOf(f % moveN) ?? restF) : restF);
        }
      }
    }
  } else if (slot.kind === 'siege') {
    const isMedicSlot = slot.id === 'field_medic' || slot.id === 'siege_tower';
    for (let a8 = 0; a8 < 8; a8++) {
      const a = (VOXEL_8_ANGLES[a8]?.gameAngle ?? 0) as VoxelAngleId;
      for (const anim of ['rest', 'move', 'attack'] as const) {
        // Per-klip: jumlah key game mengikuti jumlah frame bake klip ini.
        // Medic 'move' memakai klip jalan (move) bila ada; fallback rest.
        const clipN = animN(anim) || bakedN;
        for (let fIdx = 0; fIdx < clipN; fIdx++) {
          // field_medic slot prefers the move clip for its moving frames if authored.
          const frame = find(a8, anim, fIdx)
            ?? find(a8, 'rest', 0)
            ?? findGame(a, anim, fIdx)
            ?? findGame(a, 'rest', 0)
            ?? frames.find((x) => x.angle === a)
            ?? frames[0];
          push(`${slot.id}_${a8}_${anim}_${fIdx}`, frame);
        }
      }
      // Artileri (slot siege non-medic) boleh punya klip jalan sendiri (roda
      // menggelinding). Dipetakan ke game-key 'move'.
      if (!isMedicSlot) {
        const moveN = animN('move');
        for (let fIdx = 0; fIdx < moveN; fIdx++) {
          const wFrame = find(a8, 'move', fIdx) ?? findGame(a, 'move', fIdx);
          if (wFrame) push(`${slot.id}_${a8}_move_${fIdx}`, wFrame);
        }
      }
      if (isMedicSlot) {
        const deathN = animN('death');
        for (let fIdx = 0; fIdx < deathN; fIdx++) {
          const dFrame = find(a8, 'death', fIdx) ?? findGame(a, 'death', fIdx);
          if (dFrame) push(`${slot.id}_${a8}_death_${fIdx}`, dFrame);
        }
      }
    }
  } else if (slot.kind === 'structure') {
    if (slot.id === 'bridge') {
      // Bridge span is authored along local X: dir8=2 (0deg)->SE-NW, dir8=0 (90deg)->SW-NE, dir8=1 (45deg)->Horizontal, dir8=3 (-45deg)->Vertical
      const bridgeDir8: Record<VoxelAngleId, number> = { 0: 2, 1: 0, 2: 1, 3: 3 };
      for (const a of [0, 1, 2, 3] as VoxelAngleId[]) {
        push(`struct_bridge_${a}_0`, find(bridgeDir8[a], 'rest', 0) ?? findGame(a, 'rest', 0) ?? frames[0]);
        // Sway/blink frames: extra baked rest frames per angle so axis-aligned
        // buildings wobble too (getStructureSprite probes the family count).
        for (let fIdx = 1; fIdx < restN; fIdx++) {
          const fi = find(bridgeDir8[a], 'rest', fIdx);
          if (fi) push(`struct_bridge_${a}_${fIdx}`, fi);
        }
      }
    } else if (slot.id === 'gatehouse' || slot.id === 'wall_h' || slot.id === 'palisade') {
      // Width/run authored along local X: yaw=0 (dir8=2) aligns SE-NW (\, angle 0/2), yaw=90 (dir8=0) aligns SW-NE (/, angle 1/3).
      const axisDir8: Record<VoxelAngleId, number> = { 0: 2, 1: 0, 2: 6, 3: 4 };
      for (const a of [0, 1, 2, 3] as VoxelAngleId[]) {
        push(`struct_${slot.id}_${a}_0`, find(axisDir8[a], 'rest', 0) ?? findGame(a, 'rest', 0) ?? frames[0]);
        for (let fIdx = 1; fIdx < restN; fIdx++) {
          const fi = find(axisDir8[a], 'rest', fIdx);
          if (fi) push(`struct_${slot.id}_${a}_${fIdx}`, fi);
        }
      }
    } else if (slot.id === 'wall_v') {
      // wall_v ALWAYS runs along SW-NE (/), matching local Z at dir8=2 (yaw=0deg).
      for (let fIdx = 0; fIdx < restN; fIdx++) {
        const swFrame = find(2, 'rest', fIdx) ?? findGame(1, 'rest', fIdx) ?? (fIdx === 0 ? frames[0] : undefined);
        if (!swFrame) break;
        for (const a of [0, 1, 2, 3] as VoxelAngleId[]) {
          push(`struct_wall_v_${a}_${fIdx}`, swFrame);
        }
      }
    } else {
      for (const a of [0, 1, 2, 3] as VoxelAngleId[]) {
        push(`struct_${slot.id}_${a}_0`, findGame(a, 'rest', 0) ?? frames.find((f) => f.angle === a) ?? frames[0]);
        // Animated structures (blink lights): extra baked frames feed the
        // getStructureSprite frame-count lookup so the light actually blinks.
        for (let fIdx = 1; fIdx < restN; fIdx++) {
          const fi = findGame(a, 'rest', fIdx);
          if (fi) push(`struct_${slot.id}_${a}_${fIdx}`, fi);
        }
      }
    }
  } else {
    for (const side of ['attacker', 'defender'] as const) {
      for (let a8 = 0; a8 < 8; a8++) {
        const a = (VOXEL_8_ANGLES[a8]?.gameAngle ?? 0) as VoxelAngleId;
        for (const anim of ['move', 'rest', 'attack', 'death'] as const) {
          // Game convention: anim 'move' = marching/combat stride, 'rest' = standing still!
          // Klip: 'move' (jalan) / 'rest' (diam).
          const srcAnims = [anim];
          // Per-klip: tiap anim game mewarisi jumlah frame klip sumbernya.
          const clipN = srcAnims.reduce((m, s) => Math.max(m, animN(s)), 0) || restN;
          for (let fIdx = 0; fIdx < clipN; fIdx++) {
            const srcFrame = srcAnims.reduce<ReturnType<typeof find>>((hit, s) => hit ?? find(a8, s, fIdx), undefined);
            const frame = srcFrame
              ?? find(a8, 'rest', 0)
              ?? find(a8, 'rest', 0)
              ?? findGame(a, srcAnims[0], fIdx)
              ?? findGame(a, 'rest', 0)
              ?? frames.find((x) => x.angle === a)
              ?? frames[0];
            push(`${slot.id}_${side}_${a8}_${anim}_${fIdx}`, frame);
          }
        }
       }
    }
  }
  return out;
}

// ---------------------------------------------------------------- LLM client (OpenAI-compatible)

export interface LlmWireMessage { role: 'system' | 'user' | 'assistant'; content: unknown }

class ProxyUnavailable extends Error {}

async function proxyPost(path: string, body: unknown, signal?: AbortSignal): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new ProxyUnavailable('proxy unreachable');
  }
  const ct = res.headers.get('content-type') ?? '';
  if (res.status === 404 || ct.includes('text/html')) throw new ProxyUnavailable('proxy not present (static hosting?)');
  const text = await res.text();
  let json: any;
  try { json = JSON.parse(text); } catch { throw new ProxyUnavailable(`proxy non-JSON: ${text.slice(0, 120)}`); }
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${String(json?.error ?? text).slice(0, 400)}`);
  return json;
}

export async function chatVoxelLLM(
  settings: { baseUrl: string; apiKey: string; model: string; temperature: number },
  messages: LlmWireMessage[],
  signal?: AbortSignal,
): Promise<string> {
  const base = settings.baseUrl.trim().replace(/\/+$/, '');
  if (!base) throw new Error('Base URL kosong');
  if (!settings.model.trim()) throw new Error('Model kosong');
  const isSenseNova = base.includes('sensenova') || settings.model.toLowerCase().includes('sensenova');
  const payload: Record<string, unknown> = {
    model: settings.model.trim(),
    messages,
    temperature: settings.temperature,
    stream: false,
    ...(isSenseNova ? { thinking: { type: 'disabled' } } : {}),
  };
  // Prefer same-origin dev-server proxy (/api/voxel-llm): many providers block browser CORS.
  try {
    const json = await proxyPost('/api/voxel-llm', { baseUrl: base, apiKey: settings.apiKey.trim(), ...payload }, signal) as { content?: unknown };
    if (json?.content) return String(json.content);
    throw new Error('Proxy: content kosong');
  } catch (e) {
    if (!(e instanceof ProxyUnavailable)) throw e;
    // Fallback: direct browser call (works when provider allows CORS / no proxy deployed).
  }
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(settings.apiKey.trim() ? { Authorization: `Bearer ${settings.apiKey.trim()}` } : {}),
    },
    body: JSON.stringify(payload),
    signal,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 400)}`);
  let json: any;
  try { json = JSON.parse(text); } catch { throw new Error(`Respons bukan JSON: ${text.slice(0, 300)}`); }
  const content = json?.choices?.[0]?.message?.content;
  if (!content) throw new Error(`Format tak dikenal: ${text.slice(0, 300)}`);
  return String(content);
}

export async function fetchLlmModels(settings: { baseUrl: string; apiKey: string }): Promise<string[]> {
  const base = settings.baseUrl.trim().replace(/\/+$/, '');
  const parseList = (json: any): string[] => {
    const list = json?.data ?? json?.models ?? [];
    return (Array.isArray(list) ? list : []).map((m: any) => String(m?.id ?? m?.name ?? '')).filter(Boolean);
  };
  try {
    return parseList(await proxyPost('/api/voxel-llm/models', { baseUrl: base, apiKey: settings.apiKey.trim() }));
  } catch (e) {
    if (!(e instanceof ProxyUnavailable)) throw e;
  }
  const res = await fetch(`${base}/models`, {
    headers: settings.apiKey.trim() ? { Authorization: `Bearer ${settings.apiKey.trim()}` } : {},
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`);
  return parseList(JSON.parse(text));
}

export function saysLike(msg: VoxelChatMessage): boolean {
  return msg.role === 'assistant';
}

export { OPTIONAL_PARTS };
