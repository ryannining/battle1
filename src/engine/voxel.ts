import {
  OPTIONAL_PARTS,
  REQUIRED_ANIMS,
  REQUIRED_PARTS,
  GAME_TO_DIR8,
  VOXEL_8_ANGLES,
  VOXEL_ANGLES,
  type VoxelAnimClip,
  type VoxelAngleId,
  type VoxelAssetKind,
  type VoxelCharacter,
  type VoxelChatMessage,
  type VoxelKeyframe,
  type VoxelGameSlot,
  type VoxelPart,
  type VoxelValidation,
  type VoxelVec3,
} from '../types/voxel';
import { VOXEL_ASSET_REGISTRY } from '../data/voxelAssetRegistry';

export const VOXEL_SYSTEM_PROMPT = `You are a 3D Voxel Character & Procedural Animation Architect for a Three.js game engine.
Your task is to convert a text description or reference image into a strict, compact, valid JSON object representing a rigged 3D voxel character and its animations.

### 1. SPATIAL & SCALE RULES (STRICT)
- Scale: 1 voxel = 0.1 meters (10 cm).
- Total Height Limit: Maximum 20 voxels tall (2.0m) in neutral standing pose (y = 0 at ground level up to y <= 20).
- Coordinate System: Right-handed Y-up (+X = character's left, -X = character's right, +Y = up, +Z = forward facing).
- Articulated Parts: NEVER output a single merged mesh. Split the character into rigid articulated parts:
  - Required: pelvis, torso, head, armL, armR, legL, legR
  - Optional: weaponR, shieldL, backpack, tail

### 2. VOXEL ENCODING FORMAT (TOKEN-EFFICIENT)
- Define a compact palette mapping single alphanumeric keys ("1", "2", "a", etc.) to #RRGGBB hex colors. "0" is ALWAYS reserved for empty/transparent space.
- For each body part:
  - size: [sx, sy, sz] integer dimensions of that part's local bounding box.
  - pivot: [px, py, pz] joint rotation origin in world voxel coordinates (relative to ground center [0, 0, 0]).
  - offset: [ox, oy, oz] local voxel offset from the part's pivot to the minimum corner (0,0,0) of its local layers grid.
  - layers: Array of sy strings (ordered from bottom y = 0 to top y = sy - 1). Each string represents a flattened sz * sx 2D slice (ordered row-by-row from back z = 0 to front z = sz - 1, and left x = 0 to right x = sx - 1).
  - Exact length check: layers.length === sy, and every string in layers MUST have exact length sx * sz.

### 3. ANIMATION CONTRACT (KEYFRAME + PROCEDURAL)
- Output an animations dictionary containing clips: idle, walk, attack, death.
- Each clip defines:
  - duration: float in seconds.
  - loop: boolean.
  - tracks: Object mapping partName to an array of keyframes [timeRatio, [rotX, rotY, rotZ], [posOffsetX, posOffsetY, posOffsetZ]]:
    - timeRatio: 0.0 to 1.0.
    - rotX, rotY, rotZ: Euler angles in degrees (converted to radians by viewer).
    - posOffset: Optional [dx, dy, dz] in voxel units (default [0,0,0]).

### 4. OUTPUT RULES
- Output ONLY raw, valid JSON. No markdown fences, no commentary, no trailing commas.
- Ensure bilateral symmetry for humanoid base parts (armL/armR, legL/legR) unless asymmetry is explicitly requested.
- Keep silhouettes readable at 20-voxel resolution: emphasize distinct headgear, shoulder pads, torso armor/clothing contrast, and clear limb separation.
- Shape sketch: {"name":"...","palette":{"1":"#RRGGBB"},"parts":{"torso":{"size":[6,6,3],"pivot":[0,10,0],"offset":[-3,10,-1],"layers":["..."]}, "...":"..."},"animations":{"idle":{"duration":1.6,"loop":true,"tracks":{...}},"walk":{...},"attack":{...},"death":{...}}}`;

export const VOXEL_PROP_SYSTEM_PROMPT = `You are a 3D Voxel Prop Architect for a Three.js isometric game engine.
Convert a text description or reference image into a strict, compact, valid JSON object representing a rigged voxel PROP (tree, plant, building, tower, rock, decoration — NOT a character).

### 1. SPATIAL & SCALE RULES (STRICT)
- Scale: 1 voxel = 0.1 meters (10 cm). Ground level y = 0, right-handed Y-up (+X = left, +Z = front).
- Height (1 voxel = 10cm, physical): grass tufts 3-8 voxels (0.3-0.8m), small rocks 3-16, trees 35-56 (3.5-5.6m), houses ~40-50 (4-5m to roof peak), towers/gates/palaces 70-100, fortress walls 40-60 tall. Size footprints in voxels the same way (a 4m-wide house = 40 voxels).
- Articulated Parts: split into rigid named parts that can sway/move separately (tree: trunk, canopy, canopyTop; house: base, roof, chimney, smoke; tower: frame, platform, cabin, roof, banner). NEVER one merged mesh. Part names are free-form.

### 2. VOXEL ENCODING FORMAT (TOKEN-EFFICIENT)
- palette: single alphanumeric keys ("1","2",...) -> #RRGGBB. "0" is ALWAYS reserved for empty/transparent space (use it to hollow out frames/interiors).
- Per part: size [sx,sy,sz]; pivot = joint origin in world voxel coords; offset = minimum corner (0,0,0) in world voxel coords; layers = sy strings bottom-to-top, each flattened sz*sx (row z=0..sz-1, x=0..sx-1). layers.length === sy and every string length === sx*sz exactly.

### 3. ANIMATION CONTRACT
- animations MUST contain at least "idle" (looping ambient motion): trees sway (canopy rotZ/rotX ±2-5 degrees, phase-offset per canopy layer), banners wave (rotY), smoke rises (posOffset +Y loop). Static buildings may have an almost-static idle with small moving details only.
- Clip shape: {"duration":seconds,"loop":bool,"tracks":{partName:[[timeRatio,[rotX,rotY,rotZ degrees],[posOffset dx,dy,dz]], ...]}}.

### 4. OUTPUT RULES
- Output ONLY raw valid JSON (same top-level shape as character spec: name, palette, parts, animations). No markdown fences, no commentary.
- Front (+Z) should carry doors/windows/signage. Keep silhouette readable at low resolution; strong value contrast between separate parts.`;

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
  const maxH = kind === 'prop' ? 200 : (c.parts && 'horseBody' in c.parts ? 24 : 20);
  if (height > maxH) errors.push(`tinggi total ${height} voxel > batas ${maxH}`);
  const requiredAnims = kind === 'prop' ? (['idle'] as const) : REQUIRED_ANIMS;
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
    const rawLayers: unknown[] = Array.isArray(p.layers) ? p.layers : [];
    if (rawLayers.length !== sy) fixes.push(`${name}: layers ${rawLayers.length} -> ${sy}`);
    for (let y = 0; y < sy; y++) {
      let s = typeof rawLayers[y] === 'string' ? (rawLayers[y] as string) : '';
      if (s.length !== need) { fixes.push(`${name}.layers[${y}] panjang ${s.length} -> ${need}`); s = s.padEnd(need, '0').slice(0, need); }
      s = [...s].map((ch) => (ch === '0' || ch in palette ? ch : fallbackKey)).join('');
      layers.push(s);
    }
    return {
      size,
      pivot: vec3(p.pivot, [0, 0, 0], -maxCoord, maxCoord),
      offset: vec3(p.offset, [0, 0, 0], -maxCoord, maxCoord),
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
          const rot = vec3(k[1] ?? [0, 0, 0], [0, 0, 0]);
          const pos = Array.isArray(k[2]) ? vec3(k[2], [0, 0, 0]) : undefined;
          return pos ? ([clampNum(k[0], 0, 0, 1), rot, pos] as VoxelKeyframe) : ([clampNum(k[0], 0, 0, 1), rot] as VoxelKeyframe);
        })
        .sort((a, b) => a[0] - b[0]);
      if (clean.length) tracks[part] = clean;
    }
    return { duration: clampNum(c?.duration, 1, 0.05, 30), loop: typeof c?.loop === 'boolean' ? c.loop : name !== 'death' && name !== 'attack', tracks };
  };
  for (const [name, clip] of Object.entries(raw.animations ?? {})) animations[name] = sanitizeClip(name, clip);
  for (const req of kind === 'prop' ? (['idle'] as const) : REQUIRED_ANIMS) {
    if (!animations[req]) { animations[req] = sanitizeClip(req, null); fixes.push(`animasi ${req} dibuat kosong`); }
  }

  return { character: { name: typeof raw.name === 'string' ? raw.name.slice(0, 64) : undefined, palette, parts, animations }, fixes };
}

export function extractCharacterJSON(text: string): unknown {
  const stripped = text.replace(/```(?:json)?/gi, '').trim();
  const start = stripped.indexOf('{');
  const end = stripped.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('Respons LLM tidak mengandung JSON object');
  return JSON.parse(stripped.slice(start, end + 1));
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
    parts[name] = { size: [nsx, nsy, nsz], pivot: scaledVec(part.pivot), offset: scaledVec(part.offset).map(Math.round) as VoxelVec3, layers };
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
      parts[partName + suf] = {
        size: [...part.size] as VoxelVec3,
        pivot: [part.pivot[0] + dx, part.pivot[1], part.pivot[2] + dz],
        offset: [part.offset[0] + dx, part.offset[1], part.offset[2] + dz],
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
    idle: {
      duration: 1.8, loop: true,
      tracks: {
        horseHead: kf([[0, [0, 0, 0]], [0.5, [7, 0, 0]], [1, [0, 0, 0]]]),
        horseNeck: kf([[0, [0, 0, 0]], [0.5, [4, 0, 0]], [1, [0, 0, 0]]]),
        tail: kf([[0, [0, 0, -8]], [0.5, [-6, 0, 8]], [1, [0, 0, -8]]]),
        horseBody: kf([[0, [0, 0, 0], [0, 0, 0]], [0.5, [0, 0, 0], [0, 0.12, 0]], [1, [0, 0, 0], [0, 0, 0]]]),
        torso: kf([[0, [0, 0, 0]], [0.5, [2, 0, 0], [0, 0.15, 0]], [1, [0, 0, 0]]]),
        head: kf([[0, [0, 0, 0]], [0.5, [-2, 5, 0]], [1, [0, 0, 0]]]),
        armL: kf([[0, [0, 0, 4]], [0.5, [3, 0, 4]], [1, [0, 0, 4]]]),
        armR: kf([[0, [0, 0, -4]], [0.5, [-3, 0, -4]], [1, [0, 0, -4]]]),
      },
    },
    walk: {
      duration: 0.7, loop: true,
      tracks: {
        legFL: trot(false), legBR: trot(false), legFR: trot(true), legBL: trot(true),
        horseBody: bob(0.3),
        horseNeck: kf([[0, [5, 0, 0]], [0.5, [-4, 0, 0]], [1, [5, 0, 0]]]),
        horseHead: kf([[0, [7, 0, 0]], [0.5, [-5, 0, 0]], [1, [7, 0, 0]]]),
        tail: kf([[0, [-20, 0, 0]], [0.5, [-12, 0, 5]], [1, [-20, 0, 0]]]),
        torso: kf([[0, [4, 0, 0], [0, 0.3, 0]], [0.5, [4, 0, 0], [0, 0, 0]], [1, [4, 0, 0], [0, 0.3, 0]]]),
        pelvis: kf([[0, [0, 0, 0], [0, 0.3, 0]], [0.5, [0, 0, 0], [0, 0, 0]], [1, [0, 0, 0], [0, 0.3, 0]]]),
        armL: kf([[0, [-14, 0, 4]], [0.5, [14, 0, 4]], [1, [-14, 0, 4]]]),
      },
    },
    attack: {
      duration: 0.8, loop: false,
      tracks: heavy
        ? {
            weaponR: kf([[0, [0, 0, 0]], [0.35, [-24, 0, 0]], [0.55, [16, 0, 0]], [1, [0, 0, 0]]]),
            armR: kf([[0, [0, 0, -4]], [0.35, [-38, 0, -8]], [0.55, [42, 0, -4]], [1, [0, 0, -4]]]),
            torso: kf([[0, [0, -12, 0]], [0.55, [10, 14, 0]], [1, [0, 0, 0]]]),
            horseNeck: kf([[0, [0, 0, 0]], [0.55, [10, 0, 0]], [1, [0, 0, 0]]]),
            horseHead: kf([[0, [0, 0, 0]], [0.55, [12, 0, 0]], [1, [0, 0, 0]]]),
          }
        : {
            weaponR: kf([[0, [0, 0, 0]], [0.4, [-30, 0, 8]], [0.6, [-30, 0, 8]], [1, [0, 0, 0]]]),
            armR: kf([[0, [0, 0, -4]], [0.4, [-55, 0, -10]], [0.6, [-55, 0, -10]], [1, [0, 0, -4]]]),
            armL: kf([[0, [0, 0, 4]], [0.6, [-25, 0, 12]], [1, [0, 0, 4]]]),
            torso: kf([[0, [0, -14, 0]], [0.6, [6, 16, 0]], [1, [0, 0, 0]]]),
            horseNeck: kf([[0, [0, 0, 0]], [0.6, [-6, 0, 0]], [1, [0, 0, 0]]]),
          },
    },
    death: {
      duration: 1.4, loop: false,
      tracks: {
        horseBody: kf([[0, [0, 0, 0]], [1, [0, 0, 62], [0, -3, 0]]]),
        horseNeck: kf([[0, [0, 0, 0]], [1, [0, 0, 50], [0, -3, 1]]]),
        horseHead: kf([[0, [0, 0, 0]], [1, [20, 0, 40], [0, -4, 2]]]),
        legFL: kf([[0, [0, 0, 0]], [1, [10, 0, 30]]]),
        legFR: kf([[0, [0, 0, 0]], [1, [-8, 0, 42]]]),
        legBL: kf([[0, [0, 0, 0]], [1, [14, 0, 26]]]),
        legBR: kf([[0, [0, 0, 0]], [1, [-6, 0, 38]]]),
        tail: kf([[0, [0, 0, 0]], [1, [0, 0, 30]]]),
        pelvis: kf([[0, [0, 0, 0]], [1, [30, 0, 30], [0, -4, 1]]]),
        torso: kf([[0, [0, 0, 0]], [1, [55, 0, 20], [0, -5, 2]]]),
        head: kf([[0, [0, 0, 0]], [1, [35, 0, 25], [0, -4, 3]]]),
        armL: kf([[0, [0, 0, 4]], [1, [25, 0, 45], [0, -2, 1]]]),
        armR: kf([[0, [0, 0, -4]], [1, [20, 0, -40], [0, -2, 1]]]),
      },
    },
  };

  return scaleCharacter({
    name: heavy ? 'Heavy Cavalry (Sample)' : 'Horse Archer (Sample)',
    palette,
    parts,
    animations,
  }, 1.2); // 20 vox rider rig → 24 vox mounted height (2.4m)
}

export type SampleVariant = 'spearman' | 'archer' | 'shieldman' | 'halberdier' | 'crossbowman' | 'fire_archer' | 'laser_rifle' | CavalryVariant;

export function buildSampleCharacter(variant: SampleVariant = 'spearman'): VoxelCharacter {
  if (variant === 'heavy_cavalry' || variant === 'horse_archer') return buildCavalrySample(variant);
  const palettes: Record<Exclude<SampleVariant, CavalryVariant>, Record<string, string>> = {
    spearman: { '1': '#A62C22', '2': '#5C1712', '3': '#E2BC96', '4': '#241C15', '5': '#A8B0BA', '6': '#E6BA64', '7': '#744D29', '8': '#3A3F46' },
    archer: { '1': '#516B37', '2': '#314220', '3': '#E2BC96', '4': '#241C15', '5': '#A8B0BA', '6': '#E6BA64', '7': '#9A6C45', '8': '#3A3F46' },
    shieldman: { '1': '#9A783C', '2': '#5E4721', '3': '#E2BC96', '4': '#241C15', '5': '#A8B0BA', '6': '#E6BA64', '7': '#744D29', '8': '#8F969E' },
    halberdier: { '1': '#3E5875', '2': '#22344A', '3': '#E2BC96', '4': '#241C15', '5': '#A8B0BA', '6': '#E6BA64', '7': '#744D29', '8': '#3A3F46' },
    crossbowman: { '1': '#6B5A34', '2': '#42371F', '3': '#E2BC96', '4': '#241C15', '5': '#A8B0BA', '6': '#E6BA64', '7': '#744D29', '8': '#8F969E' },
    fire_archer: { '1': '#C2541E', '2': '#7A2E12', '3': '#E2BC96', '4': '#241C15', '5': '#A8B0BA', '6': '#FFB547', '7': '#8A4A22', '8': '#3A3F46', '9': '#FF7A29' },
    laser_rifle: { '1': '#8F3D38', '2': '#4E2421', '3': '#6997AD', '4': '#262C36', '5': '#B8B5AD', '6': '#B88642', '7': '#3B424D', '8': '#666E7A', '9': '#7FAEC2' },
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
  } else if (variant === 'laser_rifle') {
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
    idle: {
      duration: 1.6, loop: true,
      tracks: {
        torso: kf([[0, [0, 0, 0]], [0.5, [2, 0, 0], [0, 0.15, 0]], [1, [0, 0, 0]]]),
        head: kf([[0, [0, 0, 0]], [0.5, [-2, 4, 0]], [1, [0, 0, 0]]]),
        armL: kf([[0, [0, 0, 3]], [0.5, [4, 0, 3]], [1, [0, 0, 3]]]),
        armR: kf([[0, [0, 0, -3]], [0.5, [-4, 0, -3]], [1, [0, 0, -3]]]),
      },
    },
    walk: {
      duration: 0.8, loop: true,
      tracks: {
        legL: kf([[0, [28, 0, 0]], [0.5, [-28, 0, 0]], [1, [28, 0, 0]]]),
        legR: kf([[0, [-28, 0, 0]], [0.5, [28, 0, 0]], [1, [-28, 0, 0]]]),
        armL: kf([[0, [-18, 0, 3]], [0.5, [18, 0, 3]], [1, [-18, 0, 3]]]),
        armR: kf([[0, [18, 0, -3]], [0.5, [-18, 0, -3]], [1, [18, 0, -3]]]),
        torso: kf([[0, [4, 0, 0], [0, 0, 0]], [0.25, [4, 0, 0], [0, 0.35, 0]], [0.5, [4, 0, 0], [0, 0, 0]], [0.75, [4, 0, 0], [0, 0.35, 0]], [1, [4, 0, 0], [0, 0, 0]]]),
        weaponR: kf([[0, [12, 0, -3]], [0.5, [-12, 0, -3]], [1, [12, 0, -3]]]),
      },
    },
    attack: {
      duration: 0.7, loop: false,
      tracks: {
        torso: kf([[0, [0, -14, 0]], [0.35, [-6, -18, 0]], [0.6, [8, 12, 0]], [1, [0, 0, 0]]]),
        armR: kf([[0, [0, 0, -3]], [0.35, [-55, 0, -8]], [0.6, [65, 0, -3]], [1, [0, 0, -3]]]),
        weaponR: kf([[0, [0, 0, 0]], [0.35, [-70, 0, 0]], [0.6, [80, 0, 0]], [1, [0, 0, 0]]]),
        armL: kf([[0, [0, 0, 3]], [0.6, [-20, 0, 10]], [1, [0, 0, 3]]]),
        head: kf([[0, [0, 0, 0]], [0.6, [4, 8, 0]], [1, [0, 0, 0]]]),
      },
    },
    death: {
      duration: 1.2, loop: false,
      tracks: {
        pelvis: kf([[0, [0, 0, 0]], [1, [72, 0, 6], [0, -2, 2]]]),
        torso: kf([[0, [0, 0, 0]], [1, [80, 0, 4], [0, -4, 3]]]),
        head: kf([[0, [0, 0, 0]], [1, [60, 0, 10], [0, -4, 4]]]),
        armL: kf([[0, [0, 0, 3]], [1, [40, 0, 35], [0, -2, 2]]]),
        armR: kf([[0, [0, 0, -3]], [1, [30, 0, -30], [0, -2, 2]]]),
        legL: kf([[0, [0, 0, 0]], [1, [18, 0, 4]]]),
        legR: kf([[0, [0, 0, 0]], [1, [-8, 0, -4]]]),
      },
    },
  };

  return {
    name: ({ spearman: 'Shu Spearman (Sample)', archer: 'Wei Archer (Sample)', shieldman: 'Wu Shieldman (Sample)', halberdier: 'Wei Halberdier (Sample)', crossbowman: 'Shu Crossbowman (Sample)', fire_archer: 'Wu Fire Archer (Sample)', laser_rifle: 'Mars Laser Trooper (Sample)' } as Record<string, string>)[variant] ?? 'Infantry (Sample)',
    palette: palettes[variant],
    ...(variant === 'laser_rifle' ? { lights: { '9': { glow: 1.45 } } } : {}),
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
  const staticIdle = (parts: string[]): Record<string, VoxelKeyframe[]> =>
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
      animations: { idle: { duration: 2.4, loop: true, tracks } },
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
      animations: { idle: { duration: 2.6, loop: true, tracks } },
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
      animations: { idle: { duration: 2.5, loop: true, tracks } },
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
      animations: { idle: { duration: 2.8, loop: true, tracks } },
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
      animations: { idle: { duration: 1.7, loop: true, tracks: { blades: windSway(tall ? 4 : 3) } } },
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
        animations: { idle: { duration: 1, loop: true, tracks: staticIdle(['rock']) } },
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
        animations: { idle: { duration: 1, loop: true, tracks: staticIdle(['rockA', 'rockB', 'pebble']) } },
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
      animations: { idle: { duration: 1, loop: true, tracks: staticIdle(['rock']) } },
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
        idle: {
          duration: 2.2, loop: true,
          tracks: {
            smoke: kf([[0, [0, 0, 0], [0, 0, 0]], [0.5, [0, 0, 6], [0.5, 4, 0]], [1, [0, 0, 0], [1, 8, 0]]]),
            ...staticIdle(['base', 'roof', 'chimney']),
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
      animations: { idle: { duration: 1, loop: true, tracks: staticIdle(['wall']) } },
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
      animations: { idle: { duration: 1, loop: true, tracks: staticIdle(['corner']) } },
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
      animations: { idle: { duration: 1, loop: true, tracks: staticIdle(['logs']) } },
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
      idle: {
        duration: 1.8, loop: true,
        tracks: {
          banner: kf([[0, [0, 0, 0]], [0.25, [0, 14, 3]], [0.5, [0, 0, 0]], [0.75, [0, -10, -3]], [1, [0, 0, 0]]]),
          ...staticIdle(['bastion', 'cabin', 'roof']),
        },
      },
    },
  };
}

export type StructureSampleVariant = 'gate' | 'barracks' | 'granary' | 'forge' | 'market' | 'palace' | 'camp' | 'bridge' | 'rice_paddy' | 'trebuchet' | 'siege_tower' | 'battering_ram' | 'ladder_crew';

/** Built-in structure & siege specimens — ALL authored strictly at 1:1 10cm voxel resolution! */
export function buildStructureSample(variant: StructureSampleVariant): VoxelCharacter {
  const kf = (rows: [number, VoxelVec3, VoxelVec3?][]): VoxelKeyframe[] => rows as VoxelKeyframe[];
  const staticIdle = (parts: string[]): Record<string, VoxelKeyframe[]> =>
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
        idle: {
          duration: 1.7, loop: true,
          tracks: {
            banner: kf([[0, [0, 0, 0]], [0.5, [0, 14, 3]], [1, [0, 0, 0]]]),
            ...staticIdle(['wingL', 'wingR', 'bastionL', 'bastionR', 'archBridge', 'doors', 'pavilion', 'roof']),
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
        idle: {
          duration: 1.8, loop: true,
          tracks: { flag: kf([[0, [0, 0, 0]], [0.5, [0, 15, 3]], [1, [0, 0, 0]]]), ...staticIdle(['base', 'roof']) },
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
      animations: { idle: { duration: 1, loop: true, tracks: staticIdle(['stilts', 'silo', 'ladder', 'roof']) } },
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
        idle: {
          duration: 2.0, loop: true,
          tracks: {
            smoke: kf([[0, [0, 0, 0], [0, 0, 0]], [0.5, [0, 0, 5], [0.5, 4, 0]], [1, [0, 0, 0], [1, 8, 0]]]),
            forgeFire: kf([[0, [0, 0, 0]], [0.25, [0, 0, 4]], [0.5, [0, 0, -3]], [0.75, [0, 0, 4]], [1, [0, 0, 0]]]),
            ...staticIdle(['base', 'roof', 'chimney']),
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
        idle: {
          duration: 1.7, loop: true,
          tracks: { pennant: kf([[0, [0, 0, 0]], [0.5, [0, 16, 4]], [1, [0, 0, 0]]]), ...staticIdle(['frame', 'counter', 'canopy']) },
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
        idle: {
          duration: 2.2, loop: true,
          tracks: {
            lanternL: kf([[0, [0, 0, -5]], [0.5, [0, 0, 5]], [1, [0, 0, -5]]]),
            lanternR: kf([[0, [0, 0, 5]], [0.5, [0, 0, -5]], [1, [0, 0, 5]]]),
            ...staticIdle(['platform', 'hall', 'roof1', 'tier2', 'roof2']),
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
        idle: {
          duration: 1.6, loop: true,
          tracks: { flag: kf([[0, [0, 0, 0]], [0.5, [0, 16, 3]], [1, [0, 0, 0]]]), ...staticIdle(['tent', 'flagPole', 'crate']) },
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
      animations: { idle: { duration: 1, loop: true, tracks: staticIdle(['bridge']) } },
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
        idle: { duration: 2.2, loop: true, tracks: { field: kf([[0, [0, 0, 0]], [0.5, [0.4, 0, 0.4]], [1, [0, 0, 0]]]) } },
      },
    };
  }

  // ---- Siege Engines scaled proportionally to 7.4m fortress walls at true 1:1 10cm voxel resolution ----
  if (variant === 'trebuchet') {
    const pal = { '1': '#7A5230', '2': '#4D321C', '3': '#A6784A', '4': '#5A5E66', '5': '#C83728', '6': '#E0D2B4' };
    // Authored strictly facing +Z forward (counterweight & firing arc toward +Z, sling tail at -Z)
    const base = createVoxelGrid(48, 14, 64, -24, 0, -32);
    for (const wx of [0, 44]) {
      for (const wz of [7, 52]) base.box(wx, 0, wz, wx + 3, 8, wz + 4, '4');
    }
    base.box(3, 6, 3, 7, 10, 60, '2');
    base.box(40, 6, 3, 44, 10, 60, '2');
    base.box(3, 6, 3, 44, 10, 7, '1');
    base.box(3, 6, 56, 44, 10, 60, '1');
    base.box(20, 8, 8, 27, 9, 55, '3');

    const aFrame = createVoxelGrid(42, 52, 16, -21, 9, -8);
    for (let y = 0; y < 52; y++) {
      const slope = Math.floor(y * 0.36);
      aFrame.box(slope, y, 3, slope + 3, y, 6, '1');
      aFrame.box(slope, y, 9, slope + 3, y, 12, '1');
      aFrame.box(38 - slope, y, 3, 41 - slope, y, 6, '1');
      aFrame.box(38 - slope, y, 9, 41 - slope, y, 12, '1');
    }
    aFrame.box(18, 49, 0, 23, 51, 15, '4');

    const arm = createVoxelGrid(5, 5, 66, -2, 58, -42);
    arm.box(1, 1, 0, 3, 3, 65, '3');
    arm.box(0, 0, 0, 4, 4, 7, '6');   // sling pouch at rear (-Z)
    arm.box(0, 0, 58, 4, 4, 65, '4'); // counterweight collar at front (+Z)

    const counterweight = createVoxelGrid(14, 18, 14, -7, 38, 15);
    counterweight.boxFn(0, 0, 0, 13, 17, 13, (x, y, z) => (y === 0 || y === 17 || x === 0 || x === 13 || z === 0 || z === 13 ? '4' : '5'));

    return {
      name: 'Trebuchet (10cm)',
      palette: pal,
      parts: {
        base: base.toPart([0, 0, 0]),
        aFrame: aFrame.toPart([0, 9, 0]),
        arm: arm.toPart([0, 60, 0]),
        counterweight: counterweight.toPart([0, 56, 21]),
      },
      animations: {
        idle: {
          duration: 1.4, loop: true,
          tracks: { arm: kf([[0, [-18, 0, 0]], [0.5, [-14, 0, 0]], [1, [-18, 0, 0]]]), counterweight: kf([[0, [0, 0, 0]], [0.5, [2, 0, 0]], [1, [0, 0, 0]]]) },
        },
        attack: {
          duration: 0.9, loop: false,
          tracks: { arm: kf([[0, [-24, 0, 0]], [0.45, [48, 0, 0]], [1, [-18, 0, 0]]]), counterweight: kf([[0, [12, 0, 0], [0, 3, 0]], [0.45, [-18, 0, 0], [0, -12, 0]], [1, [0, 0, 0], [0, 0, 0]]]) },
        },
      },
    };
  }

  if (variant === 'siege_tower') {
    // Field Medic (Tabib Medan): 10cm/voxel human healer with white/sage robe, crimson cross & glowing herb staff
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
      name: 'Tabib Medan (10cm)',
      palette: pal,
      lights: { L: { glow: 1.5 } },
      parts,
      animations: {
        idle: { duration: 1.2, loop: true, tracks: { torso: kf([[0, [0, 0, 0]], [0.5, [0, 0, 0], [0, 0.3, 0]], [1, [0, 0, 0]]]) } },
        walk: {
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

  if (variant === 'battering_ram') {
    // Heavy Ballista (Balista Berat): wheeled oak carriage + wide torsion bow arms + iron-tipped siege bolt (+Z forward)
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
      name: 'Balista Berat (10cm)',
      palette: pal,
      parts: { base: base.toPart([0, 0, 0]), bow: bow.toPart([0, 18, 12]) },
      animations: {
        idle: { duration: 1.0, loop: true, tracks: { bow: kf([[0, [0, 0, 0]], [0.5, [-2, 0, 0]], [1, [0, 0, 0]]]) } },
        attack: { duration: 0.7, loop: false, tracks: { bow: kf([[0, [0, 0, 0], [0, 0, -2]], [0.4, [0, 0, 0], [0, 0, 3]], [1, [0, 0, 0], [0, 0, 0]]]) } },
      },
    };
  }

  if (variant === 'ladder_crew') {
    const pal = { '1': '#9A6C45', '2': '#6B4828', '3': '#A63628', '4': '#3A281A', '5': '#E8C5A0', '6': '#4F555E' };
    // Authored strictly facing +Z forward (front soldier & grapple tip at +Z)
    const makeCrew = (oz: number): VoxelPart => {
      const g = createVoxelGrid(6, 20, 8, -3, 0, oz);
      g.box(2, 0, 1, 3, 7, 2, '4');
      g.box(2, 0, 5, 3, 7, 6, '4');
      g.box(1, 8, 1, 4, 15, 6, '3');
      g.box(1, 16, 2, 4, 19, 5, '5');
      g.box(1, 18, 1, 4, 19, 6, '6');
      return g.toPart([0, 0, oz + 4]);
    };
    const ladder = createVoxelGrid(8, 3, 46, -4, 11, -23);
    ladder.box(0, 0, 0, 1, 1, 45, '2');
    ladder.box(6, 0, 0, 7, 1, 45, '2');
    for (let z = 2; z < 45; z += 4) ladder.box(1, 1, z, 6, 2, z + 1, z >= 42 ? '6' : '1');
    return {
      name: 'Ladder Crew (10cm)',
      palette: pal,
      parts: { crewFront: makeCrew(8), crewBack: makeCrew(-16), ladder: ladder.toPart([0, 12, 0]) },
      animations: {
        idle: { duration: 0.9, loop: true, tracks: { ladder: kf([[0, [-8, 0, 0]], [0.5, [-12, 0, 0]], [1, [-8, 0, 0]]]) } },
        attack: { duration: 0.7, loop: false, tracks: { ladder: kf([[0, [-15, 0, 0]], [0.55, [-62, 0, 0]], [1, [-12, 0, 0]]]) } },
      },
    };
  }

  return buildPropSample('house');
}

/** Build the canonical specimen for a static theme-registry ID (ALL assets strictly 1:1 10cm voxel scale). */
export function buildAssetById(registryId: string): VoxelCharacter | null {
  switch (registryId) {
    case 'char.spearman': return buildSampleCharacter('spearman');
    case 'char.shieldman': return buildSampleCharacter('shieldman');
    case 'char.halberdier': return buildSampleCharacter('halberdier');
    case 'char.archer': return buildSampleCharacter('archer');
    case 'char.crossbowman': return buildSampleCharacter('crossbowman');
    case 'char.fire_archer': return buildSampleCharacter('fire_archer');
    case 'char.laser_rifle': return buildSampleCharacter('laser_rifle');
    case 'char.heavy_cavalry': return buildSampleCharacter('heavy_cavalry');
    case 'char.horse_archer': return buildSampleCharacter('horse_archer');
    case 'siege.trebuchet': return buildStructureSample('trebuchet');
    case 'siege.siege_tower': return buildStructureSample('siege_tower');
    case 'siege.battering_ram': return buildStructureSample('battering_ram');
    case 'siege.ladder_crew': return buildStructureSample('ladder_crew');
    case 'prop.tree.pine': return buildPropSample('pine');
    case 'prop.tree.sakura': return buildPropSample('sakura');
    case 'prop.tree.broadleaf': return buildPropSample('broadleaf');
    case 'prop.tree.dead': return buildPropSample('dead');
    case 'prop.grass.tuft': return buildPropSample('grass');
    case 'prop.grass.tall': return buildPropSample('grassTall');
    case 'prop.rock.small': return buildPropSample('rock');
    case 'prop.rock.cluster': return buildPropSample('rockCluster');
    case 'prop.rock.boulder': return buildPropSample('boulder');
    case 'structure.house.wood': return buildPropSample('house');
    case 'structure.tower.watch': return buildPropSample('tower');
    case 'structure.gate.stone': return buildStructureSample('gate');
    case 'structure.barracks': return buildStructureSample('barracks');
    case 'structure.granary': return buildStructureSample('granary');
    case 'structure.forge': return buildStructureSample('forge');
    case 'structure.market': return buildStructureSample('market');
    case 'structure.palace': return buildStructureSample('palace');
    case 'structure.camp.tent': return buildStructureSample('camp');
    case 'structure.bridge.stone': return buildStructureSample('bridge');
    case 'structure.rice_paddy': return buildStructureSample('rice_paddy');
    case 'wall.stone': return buildPropSample('wall');
    case 'wall.stone.v': return buildPropSample('wallV');
    case 'wall.stone.corner': return buildPropSample('wallCorner');
    case 'wall.palisade': return buildPropSample('palisade');
    case 'fauna.mars_crawler': {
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
        animations: { idle: { duration: 1, loop: true, tracks: { crawler: [[0, [0, 0, 0]]] } } },
      };
    }
    case 'fauna.mars_drone': {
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
        animations: { idle: { duration: 1, loop: true, tracks: { drone: [[0, [0, 0, 0]]] } } },
      };
    }
    case 'fauna.lizard': {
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
          idle: {
            duration: 0.6,
            loop: true,
            tracks: {
              lizard: [[0, [0, -10, 0]], [0.3, [0, 10, 0]], [0.6, [0, -10, 0]]],
            },
          },
        },
      };
    }
    case 'fauna.deer': {
      // Graceful chestnut deer (Kijang) with articulated legs & head for 4-dir walking animation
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
          idle: {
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
    case 'fauna.junglefowl': {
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
          idle: {
            duration: 0.55,
            loop: true,
            tracks: {
              fowl: [[0, [-8, 0, 0], [0, 0, 0]], [0.275, [8, 0, 0], [0, 0.3, 0]], [0.55, [-8, 0, 0], [0, 0, 0]]],
            },
          },
        },
      };
    }
    case 'fx.fire': {
      // 3D Voxel Flame Cluster (self-illuminated, zero ground shadow)
      const g = createVoxelGrid(8, 12, 8, -4, 0, -4);
      g.box(2, 0, 2, 5, 3, 5, '2');
      g.box(3, 1, 3, 4, 4, 4, '1'); // bright hot core
      g.box(2, 4, 2, 4, 7, 4, '2');
      g.box(4, 3, 4, 5, 8, 5, '3');
      g.box(3, 7, 3, 4, 10, 4, '2');
      g.set(3, 11, 3, '3');
      g.set(5, 6, 2, '3');
      g.set(1, 3, 4, '3');
      return {
        name: 'Voxel Fire',
        palette: { '1': '#FFF2A6', '2': '#FF8C24', '3': '#D93D1A' },
        lights: { '1': { glow: 1.5 }, '2': { glow: 1.45 }, '3': { glow: 1.32 } },
        parts: { fire: g.toPart([0, 0, 0]) },
        animations: { idle: { duration: 1, loop: true, tracks: { fire: [[0, [0, 0, 0]]] } } },
      };
    }
    case 'fx.smoke': {
      // 3D Voxel Smoke Puff (soft ash-grey cloudlet, zero ground shadow)
      const g = createVoxelGrid(10, 9, 10, -5, 0, -5);
      for (let y = 0; y < 9; y++) {
        for (let z = 0; z < 10; z++) {
          for (let x = 0; x < 10; x++) {
            const d1 = Math.hypot(x - 4.5, y - 4, z - 4.5);
            const d2 = Math.hypot(x - 6, y - 5.5, z - 3.5);
            if (d1 <= 3.6 || d2 <= 2.6) {
              g.set(x, y, z, y >= 6 ? '3' : y <= 2 ? '2' : '1');
            }
          }
        }
      }
      return {
        name: 'Voxel Smoke',
        palette: { '1': '#635E59', '2': '#45413D', '3': '#7D7770' },
        parts: { smoke: g.toPart([0, 0, 0]) },
        animations: { idle: { duration: 1, loop: true, tracks: { smoke: [[0, [0, 0, 0]]] } } },
      };
    }
    default: return null;
  }
}

/** Build a sci-fi Martian themed specimen for a static theme-registry ID (Wars on Mars). */
export function buildMarsAssetById(registryId: string): VoxelCharacter | null {
  if (registryId === 'char.laser_rifle') {
    return buildSampleCharacter('laser_rifle');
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
    if (registryId === 'char.heavy_cavalry' || registryId === 'char.horse_archer') {
      // Mars Mini EV Buggy + Space Armored Rider
      const isRangedEv = registryId === 'char.horse_archer';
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
          idle: { duration: 1.2, loop: true, tracks: { ev: [[0, [0, 0, 0]]], torso: [[0, [0, 0, 0]]], head: [[0, [0, 0, 0]]], weaponR: [[0, [0, 0, 0]]] } },
          walk: { duration: 0.5, loop: true, tracks: { ev: [[0, [0, 0, 0], [0, 0, 0]], [0.5, [0, 0, 0], [0, 0.5, 0]], [1, [0, 0, 0], [0, 0, 0]]], torso: [[0, [0, 0, 0]]], head: [[0, [0, 0, 0]]], weaponR: [[0, [0, 0, 0]]] } },
          attack: { duration: 0.5, loop: false, tracks: { ev: [[0, [0, 0, 0]]], torso: [[0, [0, 0, 0]]], head: [[0, [0, 0, 0]]], weaponR: [[0, [0, 0, 0]], [0.5, [-25, 0, 0]], [1, [0, 0, 0]]] } },
          death: { duration: 0.6, loop: false, tracks: { ev: [[0, [0, 0, 0]], [1, [0, 0, 12], [0, -2, 0]]], torso: [[0, [0, 0, 0]], [1, [20, 0, 20]]], head: [[0, [0, 0, 0]]], weaponR: [[0, [0, 0, 0]]] } },
        },
      };
    }

    applySpaceHelmet();
    const isPyro = registryId === 'char.fire_archer';
    const isShield = registryId === 'char.shieldman';
    const isSpear = registryId === 'char.spearman' || registryId === 'char.halberdier';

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
    } else if (registryId === 'char.archer' || registryId === 'char.crossbowman' || isPyro) {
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

  if (registryId === 'siege.trebuchet') {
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
      name: 'Plasma Mortar Tank',
      palette: { '1': '#5C6470', '2': '#6C7582', '3': '#414854', '4': '#232830', '5': '#B8B5AD', '6': '#6997AD' },
      parts: { tank: g.toPart([0, 0, 0]) },
      animations: {
        idle: { duration: 1, loop: true, tracks: { tank: [[0, [0, 0, 0]]] } },
        attack: { duration: 0.7, loop: false, tracks: { tank: [[0, [0, 0, 0]], [0.25, [-4, 0, 0], [0, 0, -2]], [1, [0, 0, 0]]] } },
      },
    };
  }

  if (registryId === 'siege.battering_ram') {
    // Laser Drill Siege Dozer
    const g = createVoxelGrid(30, 24, 44, -15, 0, -22);
    g.box(2, 0, 4, 7, 6, 36, '4');
    g.box(22, 0, 4, 27, 6, 36, '4');
    g.box(6, 3, 6, 23, 17, 34, '1');
    g.box(8, 17, 10, 21, 20, 26, '5');
    // Glowing plasma drill cone at front
    g.box(9, 6, 34, 20, 14, 38, '2');
    g.box(11, 8, 38, 18, 12, 41, '7');
    g.box(13, 9, 41, 16, 11, 43, '6');
    return {
      name: 'Laser Drill Dozer',
      palette: { '1': '#5C6470', '2': '#6C7582', '4': '#232830', '5': '#B8B5AD', '6': '#6997AD', '7': '#B88642' },
      parts: { dozer: g.toPart([0, 0, 0]) },
      animations: {
        idle: { duration: 1, loop: true, tracks: { dozer: [[0, [0, 0, 0]]] } },
        attack: { duration: 0.6, loop: false, tracks: { dozer: [[0, [0, 0, 0]], [0.5, [0, 0, 0], [0, 0, 4]], [1, [0, 0, 0]]] } },
      },
    };
  }

  if (registryId === 'siege.siege_tower') {
    // Orbital Assault Pod Tower
    const g = createVoxelGrid(34, 76, 34, -17, 0, -17);
    g.box(2, 0, 2, 31, 6, 31, '4');
    g.box(5, 7, 5, 28, 66, 28, '1');
    g.box(7, 14, 7, 26, 58, 26, '2');
    g.box(12, 18, 27, 21, 52, 29, '6'); // glowing drop-door seam
    g.box(8, 67, 8, 25, 74, 25, '5');
    return {
      name: 'Orbital Assault Pod',
      palette: { '1': '#5C6470', '2': '#414854', '4': '#232830', '5': '#B8B5AD', '6': '#6997AD' },
      parts: { pod: g.toPart([0, 0, 0]) },
      animations: {
        idle: { duration: 1, loop: true, tracks: { pod: [[0, [0, 0, 0]]] } },
        attack: { duration: 0.8, loop: false, tracks: { pod: [[0, [0, 0, 0]], [0.5, [6, 0, 0]], [1, [0, 0, 0]]] } },
      },
    };
  }

  if (registryId.startsWith('siege.')) {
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

  if (registryId === 'wall.stone' || registryId === 'wall.stone.v' || registryId === 'wall.palisade') {
    // Sleek Thin Futuristic Titanium Alloy Wall (tighter span L=196, thin T=12) + glowing strip & blinking beacons
    const horiz = registryId === 'wall.stone';
    const isPalisade = registryId === 'wall.palisade';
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
      animations: { idle: { duration: 1, loop: true, tracks: { wall: [[0, [0, 0, 0]]] } } },
    };
  }

  if (registryId === 'wall.stone.corner') {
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
      animations: { idle: { duration: 1, loop: true, tracks: { corner: [[0, [0, 0, 0]]] } } },
    };
  }

  if (registryId === 'structure.palace') {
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
      animations: { idle: { duration: 1, loop: true, tracks: { dome: [[0, [0, 0, 0]]] } } },
    };
  }

  if (registryId === 'structure.tower.watch') {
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
      animations: { idle: { duration: 1, loop: true, tracks: { turret: [[0, [0, 0, 0]]] } } },
    };
  }

  if (registryId === 'structure.rice_paddy') {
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
      animations: { idle: { duration: 1, loop: true, tracks: { solar: [[0, [0, 0, 0]]] } } },
    };
  }

  if (registryId === 'structure.gate.stone') {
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
      animations: { idle: { duration: 1, loop: true, tracks: { gate: [[0, [0, 0, 0]]] } } },
    };
  }

  if (registryId === 'structure.barracks' || registryId === 'structure.house.wood' || registryId === 'structure.camp.tent') {
    // Sci-Fi Marine Hab / Colony Pod / Outpost Pod
    const isPod = registryId === 'structure.house.wood' || registryId === 'structure.camp.tent';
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
      animations: { idle: { duration: 1, loop: true, tracks: { hab: [[0, [0, 0, 0]]] } } },
    };
  }

  if (registryId === 'structure.forge') {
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
      animations: { idle: { duration: 1, loop: true, tracks: { forge: [[0, [0, 0, 0]]] } } },
    };
  }

  if (registryId === 'structure.granary') {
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
      animations: { idle: { duration: 1, loop: true, tracks: { bio: [[0, [0, 0, 0]]] } } },
    };
  }

  if (registryId === 'structure.market') {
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
      animations: { idle: { duration: 1, loop: true, tracks: { pad: [[0, [0, 0, 0]]] } } },
    };
  }

  if (registryId === 'structure.bridge.stone') {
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
      animations: { idle: { duration: 1, loop: true, tracks: { bridge: [[0, [0, 0, 0]]] } } },
    };
  }

  if (registryId.startsWith('prop.tree.')) {
    // Large Natural Martian Rock Formations (Mesas, Buttes, Basalt Monoliths, Crater Outcrops)
    const pal = {
      '1': '#7A4A38', // sandstone strata mid
      '2': '#5E3628', // dark weathered rock
      '3': '#8F5A45', // warm ochre highlight
      '4': '#47281D', // deep shadow crevice
      '5': '#9E6E56', // dusty mesa cap
    };

    if (registryId === 'prop.tree.pine') {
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
        animations: { idle: { duration: 1, loop: true, tracks: { rock: [[0, [0, 0, 0]]] } } },
      };
    }

    if (registryId === 'prop.tree.sakura') {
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
        animations: { idle: { duration: 1, loop: true, tracks: { rock: [[0, [0, 0, 0]]] } } },
      };
    }

    if (registryId === 'prop.tree.broadleaf') {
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
        animations: { idle: { duration: 1, loop: true, tracks: { rock: [[0, [0, 0, 0]]] } } },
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
      animations: { idle: { duration: 1, loop: true, tracks: { rock: [[0, [0, 0, 0]]] } } },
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
      animations: { idle: { duration: 1, loop: true, tracks: { flora: [[0, [0, 0, 0]]] } } },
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
      idle: {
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

interface Pose { rot: V3; pos: V3 }

export function samplePose(char: VoxelCharacter, clipName: string, timeSec: number): Map<string, Pose> {
  const pose = new Map<string, Pose>();
  const clip = char.animations?.[clipName];
  if (!clip) return pose;
  const dur = Math.max(0.01, clip.duration || 1);
  let t = timeSec / dur;
  t = clip.loop ? ((t % 1) + 1) % 1 : Math.max(0, Math.min(1, t));
  for (const [part, keys] of Object.entries(clip.tracks ?? {})) {
    if (!keys.length) continue;
    const sorted = [...keys].sort((a, b) => a[0] - b[0]);
    let a = sorted[0], b = sorted[sorted.length - 1];
    for (let i = 0; i < sorted.length - 1; i++) {
      if (t >= sorted[i][0] && t <= sorted[i + 1][0]) { a = sorted[i]; b = sorted[i + 1]; break; }
    }
    const span = Math.max(1e-6, b[0] - a[0]);
    const f = Math.max(0, Math.min(1, (t - a[0]) / span));
    const lerp3 = (p: V3 | undefined, q: V3 | undefined): V3 => {
      const pp = p ?? [0, 0, 0], qq = q ?? [0, 0, 0];
      return [pp[0] + (qq[0] - pp[0]) * f, pp[1] + (qq[1] - pp[1]) * f, pp[2] + (qq[2] - pp[2]) * f];
    };
    pose.set(part, { rot: lerp3(a[1], b[1]), pos: lerp3(a[2], b[2]) });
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

const shadeCache = new Map<string, string>();
function shadeColor(hex: string, f: number, tone: 'w' | 'n' | 'c' = 'n'): string {
  const q = Math.round(f * 36) / 36;
  const key = `${hex}|${q.toFixed(2)}|${tone}`;
  const hit = shadeCache.get(key);
  if (hit) return hit;
  const n = parseInt(hex.slice(1), 16);
  const tr = tone === 'w' ? 1.03 : tone === 'c' ? 0.94 : 1.0;
  const tg = tone === 'w' ? 1.01 : tone === 'c' ? 0.97 : 1.0;
  const tb = tone === 'w' ? 0.96 : tone === 'c' ? 1.05 : 1.0;
  const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * q * tr)));
  const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * q * tg)));
  const b = Math.min(255, Math.max(0, Math.round((n & 255) * q * tb)));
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
// Crisp high-afternoon upper-left-front sun + 5 Fibonacci sky-dome hemisphere lights
const SUN: V3 = [-0.46, 0.851, 0.25];
const SUN_STEP_X = -(SUN[0] / SUN[1]);
const SUN_STEP_Z = -(SUN[2] / SUN[1]);
const DOME_LIGHTS: V3[] = Array.from({ length: 5 }, (_, i) => {
  const y = 0.64 + ((i + 0.5) / 5) * 0.30;
  const r = Math.sqrt(Math.max(0, 1 - y * y));
  const phi = i * 2.399963229728653;
  return [r * Math.cos(phi), y, r * Math.sin(phi)] as V3;
});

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
): void {
  const sunMaxDist = Math.max(18, Math.min(110, maxY * 1.35 + 6));
  const domeLen = DOME_LIGHTS.length;
  const sunTerm = 0.44 * SUN[1];
  const litRef = 0.12 + 0.44 + sunTerm; // brightness of unoccluded white ground
  for (let gz = 0; gz < gmD; gz++) {
    const wz = gBaseZ + gz + 0.5;
    const row = gz * gmW;
    for (let gx = 0; gx < gmW; gx++) {
      const wx = gBaseX + gx + 0.5;
      const sunHit = traceOccRayDDA(
        occBits, brickBits,
        bMinX, bMinY, bMinZ, gSx, gSy, gSz,
        gRowStride, gLayerStride, bRowStride, bLayerStride,
        wx, 0.05, wz, SUN[0], SUN[1], SUN[2], sunMaxDist,
      );
      let open = 0;
      for (let di = 0; di < domeLen; di++) {
        const dl = DOME_LIGHTS[di];
        if (
          !traceOccRayDDA(
            occBits, brickBits,
            bMinX, bMinY, bMinZ, gSx, gSy, gSz,
            gRowStride, gLayerStride, bRowStride, bLayerStride,
            wx, 0.05, wz, dl[0], dl[1], dl[2], 9.0,
          )
        ) {
          open++;
        }
      }
      const skyVis = open / domeLen;
      const sunVis = sunHit ? 0.0 : 1.0;
      const whiteGroundShade = 0.12 + 0.44 * skyVis + sunTerm * sunVis;
      const shadowAlpha = Math.max(0, Math.min(1, 1 - whiteGroundShade / litRef));
      if (shadowAlpha > 0.004) groundBuf[row + gx] = shadowAlpha;
    }
  }
}

let sharedShadowA = new Float32Array(65536);
let sharedShadowB = new Float32Array(65536);
function ensureShadowBufs(cells: number): { buf: Float32Array; tmp: Float32Array } {
  if (sharedShadowA.length < cells) {
    sharedShadowA = new Float32Array(cells);
    sharedShadowB = new Float32Array(cells);
  }
  sharedShadowA.fill(0, 0, cells);
  return { buf: sharedShadowA, tmp: sharedShadowB };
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
  collectOpts?: { collectGroundShadow?: boolean; frameIdx?: number },
): VoxelBounds {
  const frameIdx = collectOpts?.frameIdx ?? 0;
  const lightDefs = char.lights;
  const pose = samplePose(char, anim, timeSec);
  const yawMat = rotMatXYZ([0, yawDeg, 0]);
  const faces: VoxelFace[] = [];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;

  const validHex: Record<string, string> = {};
  for (const [k, hex] of Object.entries(char.palette ?? {})) {
    if (k !== '0' && isHex(hex)) validHex[k] = hex;
  }

  interface PreparedPart {
    part: VoxelPart;
    M: Mat3;
    T: V3;
    ox0: number;
    oy0: number;
    oz0: number;
  }
  const prepared: PreparedPart[] = [];
  let wMinX = Infinity, wMaxX = -Infinity;
  let wMinY = Infinity, wMaxY = -Infinity;
  let wMinZ = Infinity, wMaxZ = -Infinity;

  for (const [partName, part] of Object.entries(char.parts ?? {})) {
    const [sx, sy, sz] = part.size;
    if (sx <= 0 || sy <= 0 || sz <= 0) continue;
    const p = pose.get(partName) ?? { rot: [0, 0, 0] as V3, pos: [0, 0, 0] as V3 };
    const M = matMul(yawMat, rotMatXYZ(p.rot));
    const yawedPivotPos = applyMat(yawMat, add(part.pivot, p.pos));
    const Mp = applyMat(M, part.pivot);
    const T: V3 = [yawedPivotPos[0] - Mp[0], yawedPivotPos[1] - Mp[1], yawedPivotPos[2] - Mp[2]];
    const ox0 = part.offset[0] + 0.5, oy0 = part.offset[1] + 0.5, oz0 = part.offset[2] + 0.5;
    prepared.push({ part, M, T, ox0, oy0, oz0 });

    // Tight world-space AABB from part corners for the 3D AO/shadow occupancy grid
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

  if (!prepared.length || !Number.isFinite(wMinX)) {
    return { faces, minX, maxX, minY, maxY };
  }

  // Build 1-voxel 3D occupancy bitset for cross-part AO & sun-ray self-shadowing
  const bMinX = Math.floor(wMinX) - 2;
  const bMinY = Math.floor(wMinY) - 2;
  const bMinZ = Math.floor(wMinZ) - 2;
  const gSx = Math.max(4, Math.ceil(wMaxX) - bMinX + 3);
  const gSy = Math.max(4, Math.ceil(wMaxY) - bMinY + 3);
  const gSz = Math.max(4, Math.ceil(wMaxZ) - bMinZ + 3);
  const totalGridVoxels = gSx * gSy * gSz;
  const useGrid = totalGridVoxels <= 16_000_000;
  const occBits = useGrid ? ensureAoBits(totalGridVoxels) : null;
  const gRowStride = gSx;
  const gLayerStride = gSx * gSz;
  const bSx = (gSx + 3) >>> 2;
  const bSy = (gSy + 3) >>> 2;
  const bSz = (gSz + 3) >>> 2;
  const bRowStride = bSx;
  const bLayerStride = bSx * bSz;
  const brickBits = occBits ? ensureBrickBits(bSx * bSy * bSz) : null;

  const isOcc = (cx: number, cy: number, cz: number): boolean => {
    if (!occBits) return false;
    const ix = Math.round(cx) - bMinX;
    if (ix < 0 || ix >= gSx) return false;
    const iy = Math.round(cy) - bMinY;
    if (iy < 0 || iy >= gSy) return false;
    const iz = Math.round(cz) - bMinZ;
    if (iz < 0 || iz >= gSz) return false;
    const bi = iy * gLayerStride + iz * gRowStride + ix;
    return (occBits[bi >>> 5] & (1 << (bi & 31))) !== 0;
  };

  const wantGroundShadow = Boolean(collectOpts?.collectGroundShadow);
  const gmPad = Math.min(72, Math.max(20, Math.ceil(Math.max(0, wMaxY) * 0.65) + 14));
  const gBaseX = Math.floor(wMinX) - gmPad;
  const gBaseZ = Math.floor(wMinZ) - gmPad;
  const gmW = Math.max(8, Math.ceil(wMaxX) - gBaseX + gmPad + 2);
  const gmD = Math.max(8, Math.ceil(wMaxZ) - gBaseZ + gmPad + 2);
  const shadowBufs = wantGroundShadow && gmW * gmD <= 2_500_000 ? ensureShadowBufs(gmW * gmD) : null;
  const groundBuf = shadowBufs?.buf ?? null;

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
            if (!ch || ch === '0' || !validHex[ch]) continue;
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

  for (let pi = 0; pi < prepared.length; pi++) {
    const { part, M, T, ox0, oy0, oz0 } = prepared[pi];
    const [sx, sy, sz] = part.size;

    const vis = FACE_DEFS.flatMap((face) => {
      const wn = applyMat(M, face.n);
      const nDot = dot3(wn, VIEW);
      if (nDot <= 0.01) return [];
      const wu = applyMat(M, face.u);
      const wv = applyMat(M, face.v);
      const cOff = face.c.map((c) => projectIso(applyMat(M, c))) as [number, number][];
      const nDotSun = dot3(wn, SUN);
      const activeDomes = DOME_LIGHTS.filter((dl) => dot3(wn, dl) > 0.06);
      return [{ d: face.d, wn, wu, wv, nDotSun, activeDomes, depthBias: nDot * 0.5, cOff }];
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

            // 6-light ray tracing on surface: 5 sky-dome rays (0.15 each = 0.75) + 1 key sun (0.25/0.50); floor 0.25
            let skyVis = 1.0;
            let sunVis = vf.nDotSun > 0.06 ? 1.0 : 0.0;
            if (occBits && brickBits) {
              const rx0 = cx + vf.wn[0] * 1.06;
              const ry0 = cy + vf.wn[1] * 1.06;
              const rz0 = cz + vf.wn[2] * 1.06;

              const domes = vf.activeDomes;
              if (domes.length > 0) {
                let open = 0;
                for (let di = 0; di < domes.length; di++) {
                  const dl = domes[di];
                  if (
                    !traceOccRayDDA(
                      occBits, brickBits,
                      bMinX, bMinY, bMinZ, gSx, gSy, gSz,
                      gRowStride, gLayerStride, bRowStride, bLayerStride,
                      rx0, ry0, rz0, dl[0], dl[1], dl[2], 9.0,
                    )
                  ) {
                    open++;
                  }
                }
                skyVis = open / domes.length;
              }

              if (sunVis > 0) {
                if (
                  traceOccRayDDA(
                    occBits, brickBits,
                    bMinX, bMinY, bMinZ, gSx, gSy, gSz,
                    gRowStride, gLayerStride, bRowStride, bLayerStride,
                    rx0, ry0, rz0, SUN[0], SUN[1], SUN[2], 48.0,
                  )
                ) {
                  sunVis = 0.0;
                }
              }
            }

            const light = lightDefs?.[ch];
            let faceColor: string;
            if (light) {
              const isOn = !light.blink || (frameIdx % (light.blink[0] + light.blink[1])) < light.blink[0];
              faceColor = isOn
                ? shadeColor(validHex[ch], light.glow ?? 1.45, 'w')
                : shadeColor(validHex[ch], 0.22, 'c');
            } else {
              const baseGroundBounce = vf.wn[1] <= 0.45 && cy <= 2.5 ? ((2.5 - Math.max(0, cy)) / 2.5) * 0.06 : 0;
              // MagicaVoxel-style lighting: cool sky-dome ambient (0.12..0.56) + warm directional key sun.
              const ambient = 0.12 + 0.44 * skyVis;
              const sunAdd = vf.nDotSun > 0 ? (vf.wn[1] > 0.45 ? 0.44 : 0.50) * vf.nDotSun * sunVis : 0;
              const rawShade = ambient * (1 - baseGroundBounce) + sunAdd;
              const finalShade = Math.max(0.12, Math.min(1.06, rawShade));
              const tone: 'w' | 'n' | 'c' = sunVis < 0.5 || vf.nDotSun <= 0.02 || skyVis < 0.68 ? 'c' : vf.nDotSun > 0.18 ? 'w' : 'n';
              faceColor = shadeColor(validHex[ch], finalShade, tone);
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
    if (occBits && brickBits) {
      traceGroundShadowGrid(
        occBits, brickBits,
        bMinX, bMinY, bMinZ, gSx, gSy, gSz,
        gRowStride, gLayerStride, bRowStride, bLayerStride,
        groundBuf, gBaseX, gBaseZ, gmW, gmD, wMaxY,
      );
    }
    if (occBits) {
      const iy0 = 0 - bMinY;
      const iy1 = 1 - bMinY;
      if (iy0 >= 0 && iy1 < gSy) {
        const off0 = iy0 * gLayerStride;
        const off1 = iy1 * gLayerStride;
        for (let gz = 0; gz < gmD; gz++) {
          const iz = gBaseZ + gz - bMinZ;
          if (iz < 1 || iz >= gSz - 1) continue;
          const row = gz * gmW;
          const zOff0 = off0 + iz * gRowStride;
          const zOff1 = off1 + iz * gRowStride;
          for (let gx = 0; gx < gmW; gx++) {
            if (!groundBuf[row + gx]) continue;
            const ix = gBaseX + gx - bMinX;
            if (ix < 1 || ix >= gSx - 1) continue;
            const b0 = zOff0 + ix;
            const b1 = zOff1 + ix;
            if (
              (occBits[b0 >>> 5] & (1 << (b0 & 31))) !== 0 &&
              (occBits[b1 >>> 5] & (1 << (b1 & 31))) !== 0 &&
              (occBits[(b0 - 1) >>> 5] & (1 << ((b0 - 1) & 31))) !== 0 &&
              (occBits[(b0 + 1) >>> 5] & (1 << ((b0 + 1) & 31))) !== 0 &&
              (occBits[(b0 - gRowStride) >>> 5] & (1 << ((b0 - gRowStride) & 31))) !== 0 &&
              (occBits[(b0 + gRowStride) >>> 5] & (1 << ((b0 + gRowStride) & 31))) !== 0
            ) {
              groundBuf[row + gx] = 0;
            }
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
    if (sMaxX >= sMinX && sMaxZ >= sMinZ) {
      const sw = sMaxX - sMinX + 1;
      const sd = sMaxZ - sMinZ + 1;
      const baseX = gBaseX + sMinX;
      const baseZ = gBaseZ + sMinZ;
      const alpha = new Uint8Array(sw * sd);
      for (let z = 0; z < sd; z++) {
        const srcRow = (sMinZ + z) * gmW + sMinX;
        const dstRow = z * sw;
        const wz = baseZ + z;
        for (let x = 0; x < sw; x++) {
          const v = Math.min(1, groundBuf[srcRow + x]);
          const ab = Math.min(255, Math.round(v * MAX_ALPHA * 255));
          alpha[dstRow + x] = ab;
          if (ab >= 3) {
            const wx = baseX + x;
            const spx = wx - wz;
            const spy = (wx + wz) * 0.5;
            if (spx - 1.2 < minX) minX = spx - 1.2;
            if (spx + 1.2 > maxX) maxX = spx + 1.2;
            if (spy - 0.7 < minY) minY = spy - 0.7;
            if (spy + 0.7 > maxY) maxY = spy + 0.7;
          }
        }
      }
      groundShadow = { baseX, baseZ, w: sw, d: sd, alpha };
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
): { minX: number; maxX: number; minY: number; maxY: number } {
  return measureFastBakeBounds(char, yawDeg, anim, timeSec, wantGroundShadow);
}

function drawBlurredGroundShadow(
  ctx: CanvasRenderingContext2D,
  gs: GroundShadowMap,
  shadowMaskCanvas: HTMLCanvasElement,
  s: number,
  originX: number,
  groundY: number,
): void {
  if (shadowMaskCanvas.width < gs.w) shadowMaskCanvas.width = gs.w;
  if (shadowMaskCanvas.height < gs.d) shadowMaskCanvas.height = gs.d;
  const smCtx = shadowMaskCanvas.getContext('2d');
  if (!smCtx) return;
  const imgData = smCtx.createImageData(gs.w, gs.d);
  const data = imgData.data;
  const src = gs.alpha;
  for (let i = 0, j = 0; i < src.length; i++, j += 4) {
    data[j] = 18;
    data[j + 1] = 22;
    data[j + 2] = 32;
    data[j + 3] = src[i];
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
    drawBlurredGroundShadow(ctx, groundShadow, shadowMaskCanvas, s, originX, groundY);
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
      const b = measureFastBakeBounds(char, opts.yawDeg, opts.anim, opts.timeSec, wantShadow);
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
      );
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
): { minX: number; maxX: number; minY: number; maxY: number } {
  const pose = samplePose(char, anim, timeSec);
  const yawMat = rotMatXYZ([0, yawDeg, 0]);
  const validHex: Record<string, boolean> = {};
  for (const [k, hex] of Object.entries(char.palette ?? {})) {
    if (k !== '0' && isHex(hex)) validHex[k] = true;
  }
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  let wMinX = Infinity, wMaxX = -Infinity, wMinZ = Infinity, wMaxZ = -Infinity;
  let shMinX = Infinity, shMaxX = -Infinity, shMinZ = Infinity, shMaxZ = -Infinity;

  for (const [partName, part] of Object.entries(char.parts ?? {})) {
    const [sx, sy, sz] = part.size;
    if (sx <= 0 || sy <= 0 || sz <= 0) continue;
    const p = pose.get(partName) ?? { rot: [0, 0, 0] as V3, pos: [0, 0, 0] as V3 };
    const M = matMul(yawMat, rotMatXYZ(p.rot));
    const yawedPivotPos = applyMat(yawMat, add(part.pivot, p.pos));
    const Mp = applyMat(M, part.pivot);
    const T: V3 = [yawedPivotPos[0] - Mp[0], yawedPivotPos[1] - Mp[1], yawedPivotPos[2] - Mp[2]];
    const ox0 = part.offset[0] + 0.5, oy0 = part.offset[1] + 0.5, oz0 = part.offset[2] + 0.5;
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
            const sGx = cx + reach * SUN_STEP_X;
            const sGz = cz + reach * SUN_STEP_Z;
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
  depthOutCtx?: CanvasRenderingContext2D,
): void {
  const lightDefs = char.lights;
  ctx.clearRect(0, 0, W, H);
  const pose = samplePose(char, anim, timeSec);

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

  const yawMat = rotMatXYZ([0, yawDeg, 0]);
  interface BakedPart { part: VoxelPart; M: Mat3; T: V3; ox0: number; oy0: number; oz0: number }
  const prepared: BakedPart[] = [];
  let wMinX = Infinity, wMaxX = -Infinity, wMinY = Infinity, wMaxY = -Infinity, wMinZ = Infinity, wMaxZ = -Infinity;

  for (const [partName, part] of Object.entries(char.parts ?? {})) {
    const [sx, sy, sz] = part.size;
    if (sx <= 0 || sy <= 0 || sz <= 0) continue;
    const p = pose.get(partName) ?? { rot: [0, 0, 0] as V3, pos: [0, 0, 0] as V3 };
    const M = matMul(yawMat, rotMatXYZ(p.rot));
    const yawedPivotPos = applyMat(yawMat, add(part.pivot, p.pos));
    const Mp = applyMat(M, part.pivot);
    const T: V3 = [yawedPivotPos[0] - Mp[0], yawedPivotPos[1] - Mp[1], yawedPivotPos[2] - Mp[2]];
    const ox0 = part.offset[0] + 0.5, oy0 = part.offset[1] + 0.5, oz0 = part.offset[2] + 0.5;
    prepared.push({ part, M, T, ox0, oy0, oz0 });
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
  if (!prepared.length || !Number.isFinite(wMinX)) return;

  const bMinX = Math.floor(wMinX) - 2, bMinY = Math.floor(wMinY) - 2, bMinZ = Math.floor(wMinZ) - 2;
  const gSx = Math.max(4, Math.ceil(wMaxX) - bMinX + 3);
  const gSy = Math.max(4, Math.ceil(wMaxY) - bMinY + 3);
  const gSz = Math.max(4, Math.ceil(wMaxZ) - bMinZ + 3);
  const totalGridVoxels = gSx * gSy * gSz;
  const occBits = totalGridVoxels <= 16_000_000 ? ensureAoBits(totalGridVoxels) : null;
  const gRowStride = gSx;
  const gLayerStride = gSx * gSz;
  const bSx = (gSx + 3) >>> 2;
  const bSy = (gSy + 3) >>> 2;
  const bSz = (gSz + 3) >>> 2;
  const bRowStride = bSx;
  const bLayerStride = bSx * bSz;
  const brickBits = occBits ? ensureBrickBits(bSx * bSy * bSz) : null;

  const wantGroundShadow = Boolean(shadowMaskCanvas);
  const gmPad = Math.min(72, Math.max(20, Math.ceil(Math.max(0, wMaxY) * 0.65) + 14));
  const gBaseX = Math.floor(wMinX) - gmPad;
  const gBaseZ = Math.floor(wMinZ) - gmPad;
  const gmW = Math.max(8, Math.ceil(wMaxX) - gBaseX + gmPad + 2);
  const gmD = Math.max(8, Math.ceil(wMaxZ) - gBaseZ + gmPad + 2);
  const shadowBufs = wantGroundShadow && gmW * gmD <= 2_500_000 ? ensureShadowBufs(gmW * gmD) : null;
  const groundBuf = shadowBufs?.buf ?? null;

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
            if (!ch || palR[ch] === undefined) continue;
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

  const { zBuf, rgba32 } = ensureRasterBufs(W * H);

  for (let pi = 0; pi < prepared.length; pi++) {
    const { part, M, T, ox0, oy0, oz0 } = prepared[pi];
    const [sx, sy, sz] = part.size;
    const vis = FACE_DEFS.flatMap((face) => {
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
        wn,
        nDotSun: dot3(wn, SUN),
        activeDomes: DOME_LIGHTS.filter((dl) => dot3(wn, dl) > 0.06),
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

            let skyVis = 1.0;
            let sunVis = vf.nDotSun > 0.06 ? 1.0 : 0.0;
            if (occBits && brickBits) {
              const rx0 = cx + vf.wn[0] * 1.06;
              const ry0 = cy + vf.wn[1] * 1.06;
              const rz0 = cz + vf.wn[2] * 1.06;
              const domes = vf.activeDomes;
              if (domes.length > 0) {
                let open = 0;
                for (let di = 0; di < domes.length; di++) {
                  const dl = domes[di];
                  if (
                    !traceOccRayDDA(
                      occBits, brickBits,
                      bMinX, bMinY, bMinZ, gSx, gSy, gSz,
                      gRowStride, gLayerStride, bRowStride, bLayerStride,
                      rx0, ry0, rz0, dl[0], dl[1], dl[2], 9.0,
                    )
                  ) {
                    open++;
                  }
                }
                skyVis = open / domes.length;
              }
              if (sunVis > 0) {
                if (
                  traceOccRayDDA(
                    occBits, brickBits,
                    bMinX, bMinY, bMinZ, gSx, gSy, gSz,
                    gRowStride, gLayerStride, bRowStride, bLayerStride,
                    rx0, ry0, rz0, SUN[0], SUN[1], SUN[2], 48.0,
                  )
                ) {
                  sunVis = 0.0;
                }
              }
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
              const baseGroundBounce = vf.wn[1] <= 0.45 && cy <= 2.5 ? ((2.5 - Math.max(0, cy)) / 2.5) * 0.06 : 0;
              // MagicaVoxel-style lighting: cool sky-dome ambient (0.12..0.56) + warm directional key sun.
              const ambient = 0.12 + 0.44 * skyVis;
              const sunAdd = vf.nDotSun > 0 ? (vf.wn[1] > 0.45 ? 0.44 : 0.50) * vf.nDotSun * sunVis : 0;
              const rawShade = ambient * (1 - baseGroundBounce) + sunAdd;
              const q = Math.round(Math.max(0.12, Math.min(1.06, rawShade)) * 40) / 40;
              const warm = !(sunVis < 0.5 || vf.nDotSun <= 0.02 || skyVis < 0.68);
              const tr = !warm ? 0.90 : vf.nDotSun > 0.18 ? 1.04 : 1.0;
              const tg = !warm ? 0.95 : vf.nDotSun > 0.18 ? 1.01 : 1.0;
              const tb = !warm ? 1.07 : vf.nDotSun > 0.18 ? 0.95 : 1.0;
              r = Math.min(255, Math.max(0, Math.round(baseR * q * tr)));
              g = Math.min(255, Math.max(0, Math.round(baseG * q * tg)));
              b = Math.min(255, Math.max(0, Math.round(baseB * q * tb)));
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
    if (occBits && brickBits) {
      traceGroundShadowGrid(
        occBits, brickBits,
        bMinX, bMinY, bMinZ, gSx, gSy, gSz,
        gRowStride, gLayerStride, bRowStride, bLayerStride,
        groundBuf, gBaseX, gBaseZ, gmW, gmD, wMaxY,
      );
    }
    if (occBits) {
      const iy0 = 0 - bMinY, iy1 = 1 - bMinY;
      if (iy0 >= 0 && iy1 < gSy) {
        const off0 = iy0 * gLayerStride, off1 = iy1 * gLayerStride;
        for (let gz = 0; gz < gmD; gz++) {
          const iz = gBaseZ + gz - bMinZ;
          if (iz < 1 || iz >= gSz - 1) continue;
          const row = gz * gmW;
          const zOff0 = off0 + iz * gRowStride, zOff1 = off1 + iz * gRowStride;
          for (let gx = 0; gx < gmW; gx++) {
            if (!groundBuf[row + gx]) continue;
            const ix = gBaseX + gx - bMinX;
            if (ix < 1 || ix >= gSx - 1) continue;
            const b0 = zOff0 + ix, b1 = zOff1 + ix;
            if (
              (occBits[b0 >>> 5] & (1 << (b0 & 31))) !== 0 &&
              (occBits[b1 >>> 5] & (1 << (b1 & 31))) !== 0 &&
              (occBits[(b0 - 1) >>> 5] & (1 << ((b0 - 1) & 31))) !== 0 &&
              (occBits[(b0 + 1) >>> 5] & (1 << ((b0 + 1) & 31))) !== 0 &&
              (occBits[(b0 - gRowStride) >>> 5] & (1 << ((b0 - gRowStride) & 31))) !== 0 &&
              (occBits[(b0 + gRowStride) >>> 5] & (1 << ((b0 + gRowStride) & 31))) !== 0
            ) {
              groundBuf[row + gx] = 0;
            }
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
    if (sMaxX >= sMinX && sMaxZ >= sMinZ) {
      const sw = sMaxX - sMinX + 1, sd = sMaxZ - sMinZ + 1;
      const alpha = new Uint8Array(sw * sd);
      for (let z = 0; z < sd; z++) {
        const srcRow = (sMinZ + z) * gmW + sMinX, dstRow = z * sw;
        for (let x = 0; x < sw; x++) {
          alpha[dstRow + x] = Math.min(255, Math.round(Math.min(1, groundBuf[srcRow + x]) * MAX_ALPHA * 255));
        }
      }
      drawBlurredGroundShadow(ctx, { baseX: gBaseX + sMinX, baseZ: gBaseZ + sMinZ, w: sw, d: sd, alpha }, shadowMaskCanvas, s, originX, groundY);
    }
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

  // Bake per-pixel Z-buffer (0 = empty/ground shadow, 1..255 = encoded 3D voxel depth)
  if (depthOutCtx) {
    const depthImg = depthOutCtx.createImageData(W, H);
    const depth32 = new Uint32Array(depthImg.data.buffer);
    const total = W * H;
    for (let pix = 0; pix < total; pix++) {
      if (rgba32[pix] === 0) continue;
      const enc = Math.max(1, Math.min(255, Math.round(128 + zBuf[pix] * (127 / 96))));
      depth32[pix] = IS_LE ? ((255 << 24) | (enc << 16) | (enc << 8) | enc) : ((enc << 24) | (enc << 16) | (enc << 8) | 255);
    }
    depthOutCtx.putImageData(depthImg, 0, 0);
  }
}

// ---------------------------------------------------------------- bake

export interface BakeManifestFrame {
  key: string; angle: VoxelAngleId; angle8?: number; anim: string; frame: number;
  x: number; y: number; w: number; h: number; anchorX: number; anchorY: number;
}
export interface BakeResult {
  canvas: HTMLCanvasElement;
  depthCanvas?: HTMLCanvasElement;
  manifest: { spriteSize: number; cellWidth?: number; cellHeight?: number; pxPerVoxel?: number; cols: number; rows: number; frames: BakeManifestFrame[] };
}

function frameTimeRatio(anim: string, f: number, cols: number, clip?: VoxelAnimClip): number {
  if (cols <= 1) {
    if (anim === 'death') return 1.0;
    if (anim === 'attack') return 0.56;
    return 0;
  }
  if (clip?.loop) return f / cols;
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

export function bakeSpritesheet(
  char: VoxelCharacter,
  opts: { angles: number[]; anims: string[]; framesPerClip: number; spriteSize: number; supersample?: number },
): BakeResult {
  const SS = Math.max(1, Math.min(6, opts.supersample ?? 4));
  const size = opts.spriteSize;
  const cols = Math.max(1, opts.framesPerClip);
  const rows = opts.angles.length * opts.anims.length;
  const sheet = document.createElement('canvas');
  sheet.width = cols * size;
  sheet.height = Math.max(1, rows) * size;
  const sctx = sheet.getContext('2d')!;
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';
  const frames: BakeManifestFrame[] = [];

  let row = 0;
  for (const dir8 of opts.angles) {
    const angle = VOXEL_8_ANGLES.find((a) => a.id === dir8) ?? VOXEL_8_ANGLES[0];
    for (const anim of opts.anims) {
      const clip = char.animations?.[anim];
      const dur = clip?.duration ?? 1;
      for (let f = 0; f < cols; f++) {
        const ratio = frameTimeRatio(anim, f, cols, clip);
        const cell = document.createElement('canvas');
        cell.width = size * SS;
        cell.height = size * SS;
        const cctx = cell.getContext('2d')!;
        renderVoxel(cctx, char, { yawDeg: angle.yawDeg, anim, timeSec: ratio * dur, width: cell.width, height: cell.height });
        const dx = f * size, dy = row * size;
        sctx.drawImage(cell, dx, dy, size, size);
        frames.push({ key: `${angle.id}_${anim}_${f}`, angle: angle.gameAngle, angle8: angle.id, anim, frame: f, x: dx, y: dy, w: size, h: size, anchorX: 0.5, anchorY: 1 });
      }
      row++;
    }
  }
  return { canvas: sheet, manifest: { spriteSize: size, cols, rows, frames } };
}

/**
 * Native-resolution bake: 1 voxel = 1 px by default (20-voxel character ≈ 20px tall + footprint).
 * Cell size = global iso bounds across ALL frames/angles so the ground anchor stays fixed per frame.
 * Renders via fast Z-buffered voxel rasterizer + single 2-pass blurred ground shadow.
 */
export function bakeSpritesheetNative(
  char: VoxelCharacter,
  opts: { angles: number[]; anims: string[]; framesPerClip: number; pxPerVoxel?: number; groundShadow?: boolean },
): BakeResult {
  const ppv = Math.max(0.25, opts.pxPerVoxel ?? 1);
  const cols = Math.max(1, opts.framesPerClip);
  const rows = opts.angles.length * opts.anims.length;
  interface Job { angleId: number; gameAngle: VoxelAngleId; yawDeg: number; anim: string; f: number; timeSec: number; row: number }
  const jobs: Job[] = [];
  let row = 0;
  for (const dir8 of opts.angles) {
    const angle = VOXEL_8_ANGLES.find((a) => a.id === dir8) ?? VOXEL_8_ANGLES[0];
    for (const anim of opts.anims) {
      const clip = char.animations?.[anim];
      const dur = clip?.duration ?? 1;
      for (let f = 0; f < cols; f++) {
        const ratio = frameTimeRatio(anim, f, cols, clip);
        jobs.push({ angleId: angle.id, gameAngle: angle.gameAngle, yawDeg: angle.yawDeg, anim, f, timeSec: ratio * dur, row });
      }
      row++;
    }
  }

  // Pass 1: ultra-fast tight bounds across all angles/frames (zero raytracing or face allocation)
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    const b = measureFastBakeBounds(char, job.yawDeg, job.anim, job.timeSec, Boolean(opts.groundShadow));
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

  const sheet = document.createElement('canvas');
  sheet.width = cols * cellW;
  sheet.height = Math.max(1, rows) * cellH;
  const sctx = sheet.getContext('2d')!;
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';

  const depthSheet = document.createElement('canvas');
  depthSheet.width = sheet.width;
  depthSheet.height = sheet.height;
  const dsctx = depthSheet.getContext('2d')!;
  dsctx.imageSmoothingEnabled = false;

  const frames: BakeManifestFrame[] = [];
  const SS = Math.max(2, Math.min(3, Math.floor(880 / Math.max(cellW, cellH)) || 2));

  const cell = document.createElement('canvas');
  cell.width = cellW * SS;
  cell.height = cellH * SS;
  const cctx = cell.getContext('2d')!;
  cctx.imageSmoothingEnabled = false;

  const depthCell = document.createElement('canvas');
  depthCell.width = cell.width;
  depthCell.height = cell.height;
  const dcctx = depthCell.getContext('2d')!;
  dcctx.imageSmoothingEnabled = false;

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
      dcctx,
    );
    const dx = job.f * cellW, dy = job.row * cellH;
    sctx.drawImage(cell, 0, 0, cell.width, cell.height, dx, dy, cellW, cellH);
    dsctx.drawImage(depthCell, 0, 0, depthCell.width, depthCell.height, dx, dy, cellW, cellH);
    frames.push({ key: `${job.angleId}_${job.anim}_${fKey(job.f)}`, angle: job.gameAngle, angle8: job.angleId, anim: job.anim, frame: job.f, x: dx, y: dy, w: cellW, h: cellH, anchorX, anchorY });
  }
  return { canvas: sheet, depthCanvas: depthSheet, manifest: { spriteSize: cellH, cellWidth: cellW, cellHeight: cellH, pxPerVoxel: ppv, cols, rows, frames } };
}
function fKey(f: number): number { return f; }

/**
 * Build a low mound of ruins from a building's OWN voxels: every filled voxel is
 * kept (total count identical) but scattered outward & dropped under gravity onto
 * a column grid — a cheap "sand" collapse. Deterministic (seeded by voxel
 * position), so the result is stable across bakes. Returns a single-part
 * character with the same palette that renders as scattered rubble around the
 * original footprint.
 */
export function collapseVoxelCharacter(char: VoxelCharacter): VoxelCharacter {
  interface Vox { x: number; y: number; z: number; ch: string }
  const voxels: Vox[] = [];
  let minY = Infinity;
  let maxY = -Infinity;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const part of Object.values(char.parts ?? {})) {
    const [sx, sy, sz] = part.size;
    if (sx <= 0 || sy <= 0 || sz <= 0) continue;
    const layers = part.layers ?? [];
    const ox = part.offset[0], oy = part.offset[1], oz = part.offset[2];
    for (let y = 0; y < sy; y++) {
      const layer = layers[y] ?? '';
      if (!layer) continue;
      for (let z = 0; z < sz; z++) {
        const rowOff = z * sx;
        for (let x = 0; x < sx; x++) {
          const ch = layer[rowOff + x];
          if (!ch || ch === '0') continue;
          const wx = ox + x, wy = oy + y, wz = oz + z;
          voxels.push({ x: wx, y: wy, z: wz, ch });
          if (wy < minY) minY = wy;
          if (wy > maxY) maxY = wy;
          if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
          if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
        }
      }
    }
  }
  if (!voxels.length) return char;

  const h = (n: number): number => {
    let s = (n ^ 61) ^ (n >>> 16);
    s = (s + (s << 3)) | 0;
    s = s ^ (s >>> 4);
    s = (s + (s << 15)) | 0;
    s = s ^ (s >>> 10);
    return ((s >>> 0) % 10000) / 10000;
  };

  const baseY = Number.isFinite(minY) ? minY : 0;
  const maxH = Math.max(1, maxY - baseY);
  // Keep roughly half the building height (+ jagged random breaks); anything above collapses into chunky clumps.
  const keepHeight = Math.max(4, Math.round(maxH * 0.5));
  const spanX = Math.max(6, maxX - minX);
  const spanZ = Math.max(6, maxZ - minZ);
  const radius = Math.max(4, Math.round(Math.hypot(spanX, spanZ) * 0.14));

  const gMinX = Math.floor(minX) - radius - 4;
  const gMinZ = Math.floor(minZ) - radius - 4;
  const gW = Math.max(6, Math.ceil(maxX) - gMinX + radius + 6);
  const gD = Math.max(6, Math.ceil(maxZ) - gMinZ + radius + 6);
  const top = new Int32Array(gW * gD);

  // Pick a few scorch-patch centers for realistic random burn marks
  const scorchChar = (x: number, y: number, z: number, origCh: string, nearBreak: boolean): string => {
    const qx = Math.floor(x / 3);
    const qz = Math.floor(z / 3);
    const qy = Math.floor((y - baseY) / 3);
    const burnRoll = h(qx * 97 + qy * 37 + qz * 151 + 19);
    if (nearBreak && burnRoll < 0.55) return burnRoll < 0.24 ? 'X' : 'Y';
    if (burnRoll < 0.30) return burnRoll < 0.12 ? 'X' : burnRoll < 0.22 ? 'Y' : 'Z';
    return origCh;
  };

  // Standing fragment: jagged broken height per 3x3 column (~34%–60% of original height)
  const rawStanding: Vox[] = [];
  const falling: Vox[] = [];
  for (let i = 0; i < voxels.length; i++) {
    const v = voxels[i];
    const colX = Math.floor(v.x / 3);
    const colZ = Math.floor(v.z / 3);
    const localBreakH = keepHeight * (0.68 + 0.52 * h(colX * 73 + colZ * 199 + 11));
    const relY = v.y - baseY;
    if (relY <= localBreakH) {
      rawStanding.push(v);
    } else {
      falling.push(v);
    }
  }

  // Structural ground-connectivity check (6-neighbor BFS from ground y == baseY):
  // Any standing voxel not connected to the ground falls into the rubble pile so nothing floats.
  const standing: Vox[] = [];
  if (rawStanding.length > 0) {
    const posToIdx = new Map<string, number>();
    for (let i = 0; i < rawStanding.length; i++) {
      const v = rawStanding[i];
      posToIdx.set(`${Math.round(v.x)},${Math.round(v.y)},${Math.round(v.z)}`, i);
    }
    const visited = new Uint8Array(rawStanding.length);
    const queue: number[] = [];
    for (let i = 0; i < rawStanding.length; i++) {
      if (Math.round(rawStanding[i].y - baseY) <= 0) {
        visited[i] = 1;
        queue.push(i);
      }
    }
    const dirs = [
      [1, 0, 0], [-1, 0, 0],
      [0, 1, 0], [0, -1, 0],
      [0, 0, 1], [0, 0, -1],
    ];
    for (let qi = 0; qi < queue.length; qi++) {
      const cur = rawStanding[queue[qi]];
      const rx = Math.round(cur.x), ry = Math.round(cur.y), rz = Math.round(cur.z);
      for (let d = 0; d < 6; d++) {
        const nIdx = posToIdx.get(`${rx + dirs[d][0]},${ry + dirs[d][1]},${rz + dirs[d][2]}`);
        if (nIdx !== undefined && !visited[nIdx]) {
          visited[nIdx] = 1;
          queue.push(nIdx);
        }
      }
    }
    for (let i = 0; i < rawStanding.length; i++) {
      if (visited[i]) standing.push(rawStanding[i]);
      else falling.push(rawStanding[i]);
    }
  }

  // Pile output = grounded jagged scorched walls + large chunky collapsed masonry blocks.
  const out: Vox[] = [];
  for (let i = 0; i < standing.length; i++) {
    const v = standing[i];
    out.push(v);
    let cx = Math.floor(v.x) - gMinX;
    let cz = Math.floor(v.z) - gMinZ;
    if (cx < 0) cx = 0; else if (cx >= gW) cx = gW - 1;
    if (cz < 0) cz = 0; else if (cz >= gD) cz = gD - 1;
    const ci = cz * gW + cx;
    const ly = Math.round(v.y - baseY) + 1;
    if (ly > top[ci]) top[ci] = ly;
  }

  // Scatter larger 3x3x2 / 4x3x2 masonry & charred timber chunks (no 1x1x1 sand grains, no floating overhangs).
  const CLUMP = 3;
  const order = falling.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const v = falling[i];
    const j = Math.floor(h(v.x * 131 + v.y * 17 + v.z * 7 + i) * (i + 1));
    const t = order[i]; order[i] = order[j]; order[j] = t;
  }
  const stride = Math.max(18, Math.min(42, Math.floor(order.length / 24) || 18));
  for (let k = 0; k < order.length; k += stride) {
    const v = falling[order[k]];
    const qx = Math.floor(v.x / CLUMP);
    const qy = Math.floor((v.y - baseY) / CLUMP);
    const qz = Math.floor(v.z / CLUMP);
    const ang = h(qx * 131 + qy * 17 + qz * 5 + 7) * Math.PI * 2;
    const rr = Math.sqrt(h(qx * 29 + qy * 11 + qz * 3 + 61)) * radius;
    const cx = Math.max(0, Math.min(gW - 5, Math.floor(v.x + Math.cos(ang) * rr) - gMinX));
    const cz = Math.max(0, Math.min(gD - 5, Math.floor(v.z + Math.sin(ang) * rr) - gMinZ));

    const shapeRoll = h(k * 53 + qx * 17 + qz * 31);
    const bw = shapeRoll > 0.65 ? 4 : 3;
    const bd = shapeRoll < 0.35 ? 4 : 3;
    const bh = shapeRoll > 0.72 ? 3 : 2;

    let minTh = Infinity;
    let maxTh = 0;
    for (let dz = 0; dz < bd; dz++) {
      for (let dx = 0; dx < bw; dx++) {
        const th = top[(cz + dz) * gW + (cx + dx)];
        if (th < minTh) minTh = th;
        if (th > maxTh) maxTh = th;
      }
    }
    const flatChunk = maxTh - minTh <= 2;
    const targetTop = maxTh + bh;
    const chunkCh = scorchChar(cx + gMinX, baseY + maxTh, cz + gMinZ, v.ch, shapeRoll < 0.45);
    for (let dz = 0; dz < bd; dz++) {
      for (let dx = 0; dx < bw; dx++) {
        const px = cx + dx;
        const pz = cz + dz;
        const colBase = top[pz * gW + px];
        const colTop = flatChunk ? targetTop : colBase + bh;
        for (let py = colBase; py < colTop; py++) {
          out.push({ x: px + gMinX, y: baseY + py, z: pz + gMinZ, ch: chunkCh });
        }
        if (colTop > top[pz * gW + px]) top[pz * gW + px] = colTop;
      }
    }
  }

  let oMinX = Infinity, oMaxX = -Infinity;
  let oMinY = Infinity, oMaxY = -Infinity;
  let oMinZ = Infinity, oMaxZ = -Infinity;
  for (let i = 0; i < out.length; i++) {
    const v = out[i];
    if (v.x < oMinX) oMinX = v.x; if (v.x > oMaxX) oMaxX = v.x;
    if (v.y < oMinY) oMinY = v.y; if (v.y > oMaxY) oMaxY = v.y;
    if (v.z < oMinZ) oMinZ = v.z; if (v.z > oMaxZ) oMaxZ = v.z;
  }
  const sx2 = Math.max(1, Math.round(oMaxX - oMinX) + 1);
  const sy2 = Math.max(1, Math.round(oMaxY - oMinY) + 1);
  const sz2 = Math.max(1, Math.round(oMaxZ - oMinZ) + 1);

  const cellCh = new Map<number, string>();
  for (let i = 0; i < out.length; i++) {
    const v = out[i];
    const ix = Math.round(v.x - oMinX);
    const iy = Math.round(v.y - oMinY);
    const iz = Math.round(v.z - oMinZ);
    if (ix < 0 || ix >= sx2 || iy < 0 || iy >= sy2 || iz < 0 || iz >= sz2) continue;
    const cell = (iy * sz2 + iz) * sx2 + ix;
    if (!cellCh.has(cell)) cellCh.set(cell, v.ch);
  }

  const layers: string[] = [];
  for (let y = 0; y < sy2; y++) {
    let s = '';
    for (let z = 0; z < sz2; z++) {
      for (let x = 0; x < sx2; x++) {
        s += cellCh.get((y * sz2 + z) * sx2 + x) ?? '0';
      }
    }
    layers.push(s);
  }

  return {
    name: `${char.name ?? 'Bangunan'} (reruntuhan)`,
    palette: {
      ...char.palette,
      X: '#1F1B18', // deep soot / charred black
      Y: '#38322E', // burnt ash grey
      Z: '#4F392A', // scorched timber/brick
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
      idle: { duration: 1, loop: true, tracks: {} },
    },
  };
}

export interface ThemeAtlasManifest {
  schemaVersion?: number;
  size: number;
  ppv: number;
  registryIds: string[];
  rects: Record<string, { x: number; y: number; w: number; h: number; anchorX: number; anchorY: number }>;
}

/**
 * Pre-bake ANY complete voxel theme (all 36 registry entries + overrides) into ONE 4096² atlas
 * at 1 voxel = 1 pixel (ppv = 1.0) so zooming up to 400% renders every voxel natively!
 */
export async function bakeDefaultThemeAtlas(
  ppv = 1.0,
  overrides?: { registryId?: string; character?: VoxelCharacter; name?: string }[],
  onProgress?: (done: number, total: number, id: string) => void,
): Promise<{ canvas: HTMLCanvasElement; manifest: ThemeAtlasManifest }> {
  const SIZE = ppv >= 0.8 ? 4096 : 2048;
  const canvas = document.createElement('canvas');
  canvas.width = SIZE; canvas.height = SIZE;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Reserve bottom strip y = SIZE-64..SIZE for tiny utility glyphs (banners, shadows, digits);
  // pack ALL 36 voxel assets cleanly across the entire upper region with 4px mipmap-safe gaps.
  const PAD = 4;
  let cx = PAD, cy = PAD, shelf = 0;
  const maxW = SIZE - PAD;
  const maxH = SIZE - 72;
  const rects: ThemeAtlasManifest['rects'] = {};
  const registryIds: string[] = [];
  const overrideMap = new Map<string, VoxelCharacter>();
  for (const ov of overrides ?? []) {
    if (ov.registryId && ov.character) overrideMap.set(ov.registryId, ov.character);
  }

  for (let i = 0; i < VOXEL_ASSET_REGISTRY.length; i++) {
    const def = VOXEL_ASSET_REGISTRY[i];
    onProgress?.(i, VOXEL_ASSET_REGISTRY.length, def.id);
    const char = overrideMap.get(def.id) ?? buildAssetById(def.id);
    if (!char) continue;
    const wantGroundShadow = !def.id.startsWith('fx.');
    const baked = bakeSpritesheetNative(char, {
      angles: def.defaultDir8,
      anims: Object.keys(char.animations ?? {}),
      framesPerClip: def.kind === 'character' || def.kind === 'siege' ? 2 : def.kind === 'tree' ? 4 : 1,
      pxPerVoxel: ppv,
      groundShadow: wantGroundShadow,
    });
    const placed = new Map<string, { x: number; y: number; w: number; h: number; anchorX: number; anchorY: number }>();
    for (const m of mapFramesToGameKeys(baked.manifest.frames, def.gameSlot)) {
      const variantKey = `${m.srcKey}|${m.flipX ? 'f' : 'n'}|${m.scale ?? 1}`;
      let at = placed.get(variantKey);
      if (!at) {
        const scale = m.scale ?? 1;
        const dw = Math.max(1, Math.round(m.frame.w * scale));
        const dh = Math.max(1, Math.round(m.frame.h * scale));
        if (cx + dw > maxW) { cx = PAD; cy += shelf + PAD; shelf = 0; }
        if (cy + dh > maxH) {
          throw new Error(`Atlas tema penuh sebelum ${def.id} (${SIZE}×${SIZE})`);
        }
        const ax = m.flipX ? Math.round((1 - m.frame.anchorX) * 10000) / 10000 : m.frame.anchorX;
        at = { x: cx, y: cy, w: dw, h: dh, anchorX: ax, anchorY: m.frame.anchorY };
        placed.set(variantKey, at);
        if (m.flipX) {
          ctx.save();
          ctx.translate(at.x + dw, at.y);
          ctx.scale(-1, 1);
          ctx.drawImage(baked.canvas, m.frame.x, m.frame.y, m.frame.w, m.frame.h, 0, 0, dw, dh);
          ctx.restore();
        } else {
          ctx.drawImage(baked.canvas, m.frame.x, m.frame.y, m.frame.w, m.frame.h, at.x, at.y, dw, dh);
        }
        cx += dw + PAD;
        shelf = Math.max(shelf, dh);
      }
      rects[m.destKey] = { x: at.x, y: at.y, w: at.w, h: at.h, anchorX: at.anchorX, anchorY: at.anchorY };
    }
    registryIds.push(def.id);
    if (i % 4 === 3) await new Promise<void>((r) => setTimeout(r, 0));
  }
  onProgress?.(VOXEL_ASSET_REGISTRY.length, VOXEL_ASSET_REGISTRY.length, 'done');
  return { canvas, manifest: { schemaVersion: 9, size: SIZE, ppv, registryIds, rects } };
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

/** Pure mapping baked frames -> main-game atlas rect keys for a library slot.
 *  Field-based (angle8/gameAngle/anim/frame) so pre-8dir manifests still map:
 *  missing angle8 falls back to GAME_TO_DIR8[angle]. */
export function mapFramesToGameKeys(
  frames: BakeManifestFrame[],
  slot: VoxelGameSlot,
): MappedGameFrame[] {
  const dir8Of = (f: BakeManifestFrame): number => f.angle8 ?? GAME_TO_DIR8[f.angle] ?? f.angle;
  const find = (dir8: number, anim: string, fIdx: number): BakeManifestFrame | undefined =>
    frames.find((f) => dir8Of(f) === dir8 && f.anim === anim && f.frame === fIdx);
  const findGame = (gameAngle: number, anim: string, fIdx: number): BakeManifestFrame | undefined =>
    find(GAME_TO_DIR8[gameAngle as VoxelAngleId] ?? gameAngle, anim, fIdx) ?? frames.find((f) => f.angle === gameAngle && f.anim === anim && f.frame === fIdx);
  const out: MappedGameFrame[] = [];
  const push = (destKey: string, frame?: BakeManifestFrame, flipX?: boolean, scale?: number) => {
    if (frame) out.push({ srcKey: frame.key, destKey, frame, flipX, scale });
  };

  if (slot.kind === 'tree') {
    const dir0 = frames.filter((f) => dir8Of(f) === 0 && f.anim === 'idle');
    const dir2 = frames.filter((f) => dir8Of(f) === 2 && f.anim === 'idle');
    const idleA = dir0.length ? dir0 : frames.filter((f) => f.anim === 'idle');
    const idleB = dir2.length ? dir2 : idleA;
    const pick4 = (arr: BakeManifestFrame[]) =>
      [0, 1, 2, 3].map((idx) => {
        if (arr.length >= 4) return arr[Math.floor((idx * arr.length) / 4)] ?? arr[0];
        return arr[idx % Math.max(1, arr.length)] ?? frames[0];
      });
    const framesA = pick4(idleA);
    const framesB = pick4(idleB);
    // Rotate 3D tree (dir8=0 vs dir8=2) without flipX so sun lighting & ground shadow stay consistent!
    push(`tree_${slot.variant}`, framesA[0], false, 0.85);
    push(`tree_${slot.variant + 4}`, framesB[0], false, 0.85);
    push(`tree_${slot.variant + 8}`, framesA[0], false, 1.15);
    push(`tree_${slot.variant + 12}`, framesB[0], false, 1.15);
    for (let f = 0; f < 4; f++) {
      push(`tree_${slot.variant}_${f}`, framesA[f], false, 0.85);
      push(`tree_${slot.variant + 4}_${f}`, framesB[f], false, 0.85);
      push(`tree_${slot.variant + 8}_${f}`, framesA[f], false, 1.15);
      push(`tree_${slot.variant + 12}_${f}`, framesB[f], false, 1.15);
    }
  } else if (slot.kind === 'scatter') {
    push(`scatter_${slot.id}`, find(0, 'idle', 0) ?? frames[0]);
    if (slot.id.startsWith('fauna_')) {
      for (const a of [0, 1, 2, 3] as VoxelAngleId[]) {
        for (const f of [0, 1]) {
          push(`scatter_${slot.id}_${a}_${f}`, findGame(a, 'idle', f) ?? find(0, 'idle', f) ?? frames[0]);
        }
      }
    }
  } else if (slot.kind === 'siege') {
    for (const a of [0, 1, 2, 3] as VoxelAngleId[]) {
      for (const anim of ['idle', 'attack'] as const) {
        for (const fIdx of [0, 1]) {
          const frame = findGame(a, anim, fIdx) ?? findGame(a, 'idle', 0) ?? frames.find((x) => x.angle === a) ?? frames[0];
          push(`${slot.id}_${a}_${anim}_${fIdx}`, frame);
        }
      }
    }
  } else if (slot.kind === 'structure') {
    if (slot.id === 'bridge') {
      // Bridge span is authored along local X: dir8=2 (0deg)->SE-NW, dir8=0 (90deg)->SW-NE, dir8=1 (45deg)->Horizontal, dir8=3 (-45deg)->Vertical
      const bridgeDir8: Record<VoxelAngleId, number> = { 0: 2, 1: 0, 2: 1, 3: 3 };
      for (const a of [0, 1, 2, 3] as VoxelAngleId[]) {
        push(`struct_bridge_${a}_0`, find(bridgeDir8[a], 'idle', 0) ?? findGame(a, 'idle', 0) ?? frames[0]);
      }
    } else if (slot.id === 'gatehouse' || slot.id === 'wall_h' || slot.id === 'palisade') {
      // Width/run authored along local X: yaw=0 (dir8=2) aligns SE-NW (\, angle 0/2), yaw=90 (dir8=0) aligns SW-NE (/, angle 1/3).
      const axisDir8: Record<VoxelAngleId, number> = { 0: 2, 1: 0, 2: 6, 3: 4 };
      for (const a of [0, 1, 2, 3] as VoxelAngleId[]) {
        push(`struct_${slot.id}_${a}_0`, find(axisDir8[a], 'idle', 0) ?? findGame(a, 'idle', 0) ?? frames[0]);
      }
    } else if (slot.id === 'wall_v') {
      // wall_v ALWAYS runs along SW-NE (/), matching local Z at dir8=2 (yaw=0deg).
      const swFrame = find(2, 'idle', 0) ?? findGame(1, 'idle', 0) ?? frames[0];
      for (const a of [0, 1, 2, 3] as VoxelAngleId[]) {
        push(`struct_wall_v_${a}_0`, swFrame);
      }
    } else {
      for (const a of [0, 1, 2, 3] as VoxelAngleId[]) {
        push(`struct_${slot.id}_${a}_0`, findGame(a, 'idle', 0) ?? frames.find((f) => f.angle === a) ?? frames[0]);
      }
    }
  } else {
    for (const side of ['attacker', 'defender'] as const) {
      for (const a of [0, 1, 2, 3] as VoxelAngleId[]) {
        for (const anim of ['idle', 'rest', 'attack', 'death'] as const) {
          for (const fIdx of [0, 1]) {
            // Game convention: anim 'idle' = marching/combat stride, 'rest' = standing still!
            const srcAnim = anim === 'idle' ? 'walk' : anim === 'rest' ? 'idle' : anim;
            const frame = findGame(a, srcAnim, fIdx) ?? findGame(a, 'idle', 0) ?? frames.find((x) => x.angle === a) ?? frames[0];
            push(`${slot.id}_${side}_${a}_${anim}_${fIdx}`, frame);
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
  const payload = { model: settings.model.trim(), messages, temperature: settings.temperature, stream: false };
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
