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
const vec3 = (v: unknown, dflt: VoxelVec3): VoxelVec3 => {
  if (!Array.isArray(v)) return dflt;
  return [clampNum(v[0], dflt[0], -40, 40), clampNum(v[1], dflt[1], -40, 40), clampNum(v[2], dflt[2], -40, 40)];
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

  const sanitizePart = (name: string, p: any): VoxelPart | null => {
    if (!p || typeof p !== 'object') return null;
    const size: VoxelVec3 = [
      Math.round(clampNum(p.size?.[0], 1, 1, 24)),
      Math.round(clampNum(p.size?.[1], 1, 1, 24)),
      Math.round(clampNum(p.size?.[2], 1, 1, 24)),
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
    return { size, pivot: vec3(p.pivot, [0, 0, 0]), offset: vec3(p.offset, [0, 0, 0]), layers };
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

export type SampleVariant = 'spearman' | 'archer' | 'shieldman' | 'halberdier' | 'crossbowman' | 'fire_archer' | CavalryVariant;

export function buildSampleCharacter(variant: SampleVariant = 'spearman'): VoxelCharacter {
  if (variant === 'heavy_cavalry' || variant === 'horse_archer') return buildCavalrySample(variant);
  const palettes: Record<Exclude<SampleVariant, CavalryVariant>, Record<string, string>> = {
    spearman: { '1': '#A62C22', '2': '#5C1712', '3': '#E2BC96', '4': '#241C15', '5': '#A8B0BA', '6': '#E6BA64', '7': '#744D29', '8': '#3A3F46' },
    archer: { '1': '#516B37', '2': '#314220', '3': '#E2BC96', '4': '#241C15', '5': '#A8B0BA', '6': '#E6BA64', '7': '#9A6C45', '8': '#3A3F46' },
    shieldman: { '1': '#9A783C', '2': '#5E4721', '3': '#E2BC96', '4': '#241C15', '5': '#A8B0BA', '6': '#E6BA64', '7': '#744D29', '8': '#8F969E' },
    halberdier: { '1': '#3E5875', '2': '#22344A', '3': '#E2BC96', '4': '#241C15', '5': '#A8B0BA', '6': '#E6BA64', '7': '#744D29', '8': '#3A3F46' },
    crossbowman: { '1': '#6B5A34', '2': '#42371F', '3': '#E2BC96', '4': '#241C15', '5': '#A8B0BA', '6': '#E6BA64', '7': '#744D29', '8': '#8F969E' },
    fire_archer: { '1': '#C2541E', '2': '#7A2E12', '3': '#E2BC96', '4': '#241C15', '5': '#A8B0BA', '6': '#FFB547', '7': '#8A4A22', '8': '#3A3F46', '9': '#FF7A29' },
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
    name: ({ spearman: 'Shu Spearman (Sample)', archer: 'Wei Archer (Sample)', shieldman: 'Wu Shieldman (Sample)', halberdier: 'Wei Halberdier (Sample)', crossbowman: 'Shu Crossbowman (Sample)', fire_archer: 'Wu Fire Archer (Sample)' } as Record<string, string>)[variant] ?? 'Infantry (Sample)',
    palette: palettes[variant],
    parts,
    animations,
  };
}

export type PropSampleVariant = 'pine' | 'sakura' | 'house' | 'tower' | 'grass' | 'rock' | 'rockCluster' | 'wall' | 'wallCorner' | 'broadleaf' | 'dead' | 'grassTall' | 'boulder' | 'wallV' | 'palisade';

/** Built-in prop specimens: trees with idle sway, house with chimney smoke, tower with waving banner. */
export function buildPropSample(variant: PropSampleVariant): VoxelCharacter {
  const kf = (rows: [number, VoxelVec3, VoxelVec3?][]): VoxelKeyframe[] => rows as VoxelKeyframe[];
  const sway = (amp: number, phase = 0): VoxelKeyframe[] => {
    const a = phase;
    const b = (phase + 0.5) % 1;
    const rows: [number, VoxelVec3, VoxelVec3?][] = phase === 0
      ? [[0, [0, 0, 0]], [0.5, [amp * 0.6, 0, amp]], [1, [0, 0, 0]]]
      : [[0, [amp * 0.6, 0, amp]], [0.5, [0, 0, 0]], [1, [amp * 0.6, 0, amp]]];
    void a; void b;
    return kf(rows);
  };
  const cone = (sx: number, sy: number, sz: number, edge: string, fill: string): string[] =>
    boxLayers(sx, sy, sz, (x, y, z) => {
      const cx = (sx - 1) / 2, cz = (sz - 1) / 2;
      const bound = Math.max(cx, cz) - y;
      const d = Math.max(Math.abs(x - cx), Math.abs(z - cz));
      if (d > bound) return '0';
      return Math.abs(d - bound) < 0.01 ? edge : fill;
    });
  const blob = (sx: number, sy: number, sz: number, fill: (x: number, y: number, z: number) => string): string[] =>
    boxLayers(sx, sy, sz, (x, y, z) => {
      const corner = (x === 0 || x === sx - 1) && (z === 0 || z === sz - 1) && (y === 0 || y === sy - 1);
      return corner ? '0' : fill(x, y, z);
    });

  if (variant === 'pine') {
    return {
      name: 'Pine Tree (Sample)',
      palette: { '1': '#3E6B2F', '2': '#2C4F22', '3': '#4B311D', '4': '#744D29', '5': '#8A5A30' },
      parts: {
        trunk: { size: [2, 8, 2], pivot: [0, 4, 0], offset: [-1, 0, -1], layers: boxLayers(2, 8, 2, (_x, y) => (y < 2 ? '3' : y % 3 === 0 ? '5' : '4')) },
        canopy: { size: [7, 5, 7], pivot: [0, 8, 0], offset: [-3, 8, -3], layers: cone(7, 5, 7, '2', '1') },
        canopyMid: { size: [5, 4, 5], pivot: [0, 12, 0], offset: [-2, 12, -2], layers: cone(5, 4, 5, '2', '1') },
        canopyTop: { size: [3, 3, 3], pivot: [0, 15, 0], offset: [-1, 15, -1], layers: cone(3, 3, 3, '2', '1') },
      },
      animations: {
        idle: {
          duration: 2.4, loop: true,
          tracks: { canopy: sway(2), canopyMid: sway(3, 0.25), canopyTop: sway(4, 0.5) },
        },
      },
    };
  }
  if (variant === 'sakura') {
    return {
      name: 'Sakura Tree (Sample)',
      palette: { '1': '#E9A9C4', '2': '#D97B9F', '3': '#5A3A28', '4': '#744D29', '5': '#F5CFDD', '6': '#B85C7A' },
      parts: {
        trunk: {
          size: [3, 9, 3], pivot: [0, 6, 0], offset: [-1, 0, -1],
          layers: boxLayers(3, 9, 3, (x, y, z) => {
            if (y >= 6 && x === 0 && z === 1) return '4';
            if (y >= 6 && x === 2 && z === 1) return '4';
            if (y < 2 && (x !== 1 || z !== 1)) return '4';
            return '3';
          }),
        },
        canopy: {
          size: [8, 4, 8], pivot: [0, 11, 0], offset: [-4, 11, -4],
          layers: blob(8, 4, 8, (x, y, z) => (y === 3 ? '5' : x === 0 || x === 7 || z === 0 || z === 7 ? '6' : '1')),
        },
        canopyL: {
          size: [5, 3, 5], pivot: [-3, 10, 0], offset: [-6, 10, -2],
          layers: blob(5, 3, 5, (_x, y) => (y === 2 ? '5' : '2')),
        },
        canopyR: {
          size: [5, 3, 5], pivot: [3, 10, 0], offset: [2, 10, -3],
          layers: blob(5, 3, 5, (_x, y) => (y === 2 ? '5' : '1')),
        },
      },
      animations: {
        idle: {
          duration: 3.2, loop: true,
          tracks: { canopy: sway(2), canopyL: sway(3, 0.3), canopyR: sway(3, 0.6) },
        },
      },
    };
  }
  if (variant === 'house') {
    return {
      name: 'House (Sample)',
      palette: { '1': '#D8C9A8', '2': '#8A6F4D', '3': '#A63628', '4': '#7E2A20', '5': '#E6BA64', '6': '#3A2A1A', '7': '#9A938A', '8': '#CFC8BC' },
      parts: {
        base: {
          size: [10, 6, 8], pivot: [0, 3, 0], offset: [-5, 0, -4],
          layers: boxLayers(10, 6, 8, (x, y, z) => {
            if (y === 0) return '7';
            if (z === 7 && y < 4 && (x === 4 || x === 5)) return '6';
            if (z === 7 && (y === 2 || y === 3) && (x === 1 || x === 8)) return '5';
            if (x === 0 || x === 9) return '2';
            return '1';
          }),
        },
        roof: {
          size: [12, 4, 10], pivot: [0, 6, 0], offset: [-6, 6, -5],
          layers: boxLayers(12, 4, 10, (x, y, z) => {
            if (x < y || x >= 12 - y || z < y || z >= 10 - y) return '0';
            return (x === y || x === 11 - y || z === y || z === 9 - y) ? '4' : '3';
          }),
        },
        chimney: { size: [2, 3, 2], pivot: [3, 10, -1], offset: [3, 9, -2], layers: boxLayers(2, 3, 2, (_x, y) => (y === 2 ? '6' : '7')) },
        smoke: {
          size: [2, 2, 2], pivot: [4, 12, -1], offset: [3, 12, -2],
          layers: blob(2, 2, 2, () => '8'),
        },
      },
      animations: {
        idle: {
          duration: 2.0, loop: true,
          tracks: {
            smoke: kf([[0, [0, 0, 0], [0, 0, 0]], [0.5, [0, 0, 4], [0.4, 1.2, 0]], [1, [0, 0, 0], [0.8, 2.4, 0]]]),
          },
        },
      },
    };
  }
  const stoneFill = (x: number, y: number, z: number): string => {
    void z;
    if (y === 0 || y % 3 === 2) return '3';
    const course = Math.floor(y / 3);
    if ((x + course * 2) % 4 === 0) return '3';
    return (x + y) % 2 === 0 ? '1' : '2';
  };
  const staticIdle = (parts: string[]): Record<string, VoxelKeyframe[]> =>
    Object.fromEntries(parts.map((p) => [p, kf([[0, [0, 0, 0]], [1, [0, 0, 0]]])]));

  if (variant === 'grass') {
    const H = [
      [2, 0, 3, 0, 1],
      [0, 3, 0, 4, 0],
      [1, 0, 5, 0, 2],
      [0, 4, 0, 3, 0],
      [2, 0, 1, 0, 2],
    ];
    return {
      name: 'Grass Tuft (Sample)',
      palette: { '1': '#4E7A34', '2': '#6B9A45', '3': '#3A5C26', '5': '#A8C686' },
      parts: {
        blades: {
          size: [5, 5, 5], pivot: [0, 0, 0], offset: [-2, 0, -2],
          layers: boxLayers(5, 5, 5, (x, y, z) => {
            const h = H[z][x];
            if (y >= h) return '0';
            if (y === 0) return '3';
            if (y === h - 1) return '5';
            return y % 2 ? '2' : '1';
          }),
        },
      },
      animations: { idle: { duration: 1.6, loop: true, tracks: { blades: sway(3) } } },
    };
  }
  if (variant === 'rock' || variant === 'rockCluster') {
    const rockPalette = { '1': '#8F8A7C', '2': '#6E695E', '3': '#B8B2A4', '4': '#5E7A3A' };
    const rockFill = (topY: number) => (_x: number, y: number, _z: number) => (y >= topY ? '3' : y === 0 ? '2' : '1');
    if (variant === 'rock') {
      return {
        name: 'Small Rock (Sample)',
        palette: rockPalette,
        parts: {
          rock: { size: [5, 3, 4], pivot: [0, 0, 0], offset: [-2, 0, -2], layers: blob(5, 3, 4, rockFill(2)) },
        },
        animations: { idle: { duration: 1, loop: true, tracks: staticIdle(['rock']) } },
      };
    }
    return {
      name: 'Rock Cluster (Sample)',
      palette: rockPalette,
      parts: {
        rockA: { size: [5, 4, 4], pivot: [-1, 0, 0], offset: [-3, 0, -2], layers: blob(5, 4, 4, (x, y, z) => (y === 3 && x === 2 && z === 1 ? '4' : rockFill(3)(x, y, z))) },
        rockB: { size: [4, 3, 3], pivot: [3, 0, 0], offset: [2, 0, -1], layers: blob(4, 3, 3, rockFill(2)) },
        pebble: { size: [3, 2, 3], pivot: [0, 0, 2], offset: [-1, 0, 1], layers: blob(3, 2, 3, rockFill(1)) },
      },
      animations: { idle: { duration: 1, loop: true, tracks: staticIdle(['rockA', 'rockB', 'pebble']) } },
    };
  }
  if (variant === 'wall' || variant === 'wallCorner') {
    const wallPalette = { '1': '#B5AA96', '2': '#877D6B', '3': '#5C5344', '4': '#3A3227', '5': '#CBC2AF' };
    if (variant === 'wall') {
      return {
        name: 'Stone Wall (Sample)',
        palette: wallPalette,
        parts: {
          wall: { size: [10, 10, 3], pivot: [0, 0, 0], offset: [-5, 0, -1], layers: boxLayers(10, 10, 3, stoneFill) },
          parapet: {
            size: [10, 2, 4], pivot: [0, 10, 0], offset: [-5, 10, -2],
            layers: boxLayers(10, 2, 4, (x, y, z) => {
              if (y === 0) return '5';
              return x % 3 === 1 && z !== 0 && z !== 3 ? '1' : '0';
            }),
          },
        },
        animations: { idle: { duration: 1, loop: true, tracks: staticIdle(['wall', 'parapet']) } },
      };
    }
    return {
      name: 'Stone Wall Corner (Sample)',
      palette: wallPalette,
      parts: {
        wallA: { size: [9, 10, 3], pivot: [0, 0, 0], offset: [0, 0, -1], layers: boxLayers(9, 10, 3, stoneFill) },
        wallB: { size: [3, 10, 9], pivot: [0, 0, 0], offset: [-1, 0, 0], layers: boxLayers(3, 10, 9, (x, y, z) => stoneFill(z, y, x)) },
        post: {
          size: [4, 11, 4], pivot: [0, 0, 0], offset: [-2, 0, -2],
          layers: boxLayers(4, 11, 4, (x, y, z) => {
            if (y === 10) return '5';
            if (x === 0 || x === 3 || z === 0 || z === 3) return (x + y) % 2 ? '2' : '3';
            return '1';
          }),
        },
        parapetA: { size: [9, 2, 4], pivot: [0, 10, 0], offset: [0, 10, -2], layers: boxLayers(9, 2, 4, (x, y, z) => (y === 0 ? '5' : x % 3 === 1 && z !== 0 && z !== 3 ? '1' : '0')) },
        parapetB: { size: [4, 2, 9], pivot: [0, 10, 0], offset: [-2, 10, 0], layers: boxLayers(4, 2, 9, (_x, y, z) => (y === 0 ? '5' : z % 3 === 1 ? '1' : '0')) },
      },
      animations: { idle: { duration: 1, loop: true, tracks: staticIdle(['wallA', 'wallB', 'post', 'parapetA', 'parapetB']) } },
    };
  }
  if (variant === 'broadleaf') {
    return {
      name: 'Broadleaf Tree (Sample)',
      palette: { '1': '#4E7A34', '2': '#3A5C26', '3': '#5A3A28', '4': '#7A5230', '5': '#7FAE56', '6': '#2C4520' },
      parts: {
        trunk: {
          size: [3, 10, 3], pivot: [0, 6, 0], offset: [-1, 0, -1],
          layers: boxLayers(3, 10, 3, (x, y, z) => {
            if (y < 2 && (x !== 1 || z !== 1)) return '4';
            if (y >= 7 && x === 0 && z === 1) return '4';
            if (y >= 7 && x === 2 && z === 1) return '4';
            return y % 3 === 0 ? '4' : '3';
          }),
        },
        canopy: {
          size: [9, 4, 9], pivot: [0, 12, 0], offset: [-4, 11, -4],
          layers: blob(9, 4, 9, (x, y, z) => (y === 3 ? '5' : x === 0 || x === 8 || z === 0 || z === 8 ? '6' : '1')),
        },
        canopyL: { size: [6, 3, 6], pivot: [-4, 10, 0], offset: [-7, 9, -2], layers: blob(6, 3, 6, (_x, y) => (y === 2 ? '5' : y === 0 ? '6' : '2')) },
        canopyR: { size: [6, 3, 6], pivot: [4, 10, 0], offset: [2, 9, -3], layers: blob(6, 3, 6, (_x, y) => (y === 2 ? '5' : y === 0 ? '6' : '1')) },
      },
      animations: { idle: { duration: 2.8, loop: true, tracks: { canopy: sway(2), canopyL: sway(3, 0.3), canopyR: sway(3, 0.6) } } },
    };
  }
  if (variant === 'dead') {
    const taper = (x: number, y: number, z: number): string => {
      const d = Math.abs(x - 1) + Math.abs(z - 1);
      const maxD = y < 5 ? 2 : y < 8 ? 1 : 0;
      if (d > maxD) return '0';
      if (y === 0 && d === 2) return '3';
      return '1';
    };
    return {
      name: 'Dead Tree (Sample)',
      palette: { '1': '#8A7A66', '2': '#6B5B49', '3': '#4B3B2C' },
      parts: {
        trunk: { size: [3, 10, 3], pivot: [0, 5, 0], offset: [-1, 0, -1], layers: boxLayers(3, 10, 3, taper) },
        branchL: {
          size: [5, 2, 2], pivot: [-1, 8, 0], offset: [-5, 7, -1],
          layers: boxLayers(5, 2, 2, (x, y) => (x + y >= 3 ? '2' : '0')),
        },
        branchR: {
          size: [5, 2, 2], pivot: [1, 9, 0], offset: [1, 8, -1],
          layers: boxLayers(5, 2, 2, (x, y) => (x <= 4 - y ? '2' : '0')),
        },
        branchTop: { size: [2, 3, 2], pivot: [0, 9, 0], offset: [0, 9, -1], layers: boxLayers(2, 3, 2, (x, y) => (x + y <= 2 ? '1' : '0')) },
      },
      animations: {
        idle: {
          duration: 3.0, loop: true,
          tracks: {
            branchL: kf([[0, [0, 0, -1.5]], [0.5, [0, 0, 1.5]], [1, [0, 0, -1.5]]]),
            branchR: kf([[0, [0, 0, 1.5]], [0.5, [0, 0, -1.5]], [1, [0, 0, 1.5]]]),
            branchTop: kf([[0, [0, 0, 0]], [0.5, [1, 0, 1]], [1, [0, 0, 0]]]),
          },
        },
      },
    };
  }
  if (variant === 'grassTall') {
    const H = [
      [3, 0, 4, 0, 1],
      [0, 4, 0, 6, 0],
      [2, 0, 7, 0, 3],
      [0, 6, 0, 4, 0],
      [3, 0, 2, 0, 3],
    ];
    return {
      name: 'Tall Grass (Sample)',
      palette: { '1': '#4E7A34', '2': '#6B9A45', '3': '#3A5C26', '5': '#A8C686' },
      parts: {
        blades: {
          size: [5, 7, 5], pivot: [0, 0, 0], offset: [-2, 0, -2],
          layers: boxLayers(5, 7, 5, (x, y, z) => {
            const h = H[z][x];
            if (y >= h) return '0';
            if (y === 0) return '3';
            if (y === h - 1) return '5';
            return y % 2 ? '2' : '1';
          }),
        },
      },
      animations: { idle: { duration: 1.8, loop: true, tracks: { blades: sway(4) } } },
    };
  }
  if (variant === 'boulder') {
    return {
      name: 'Boulder (Sample)',
      palette: { '1': '#8F8A7C', '2': '#6E695E', '3': '#B8B2A4', '4': '#5E7A3A' },
      parts: {
        rock: {
          size: [8, 6, 6], pivot: [0, 0, 0], offset: [-4, 0, -3],
          layers: blob(8, 6, 6, (x, y, z) => {
            if ((x === 2 && z === 2 && y >= 4) || (x === 5 && z === 4 && y === 5) || (x === 6 && z === 1 && y === 4)) return '4';
            if (x === 4 && z === 5 && y >= 1 && y <= 3) return '2';
            if (y === 5) return '3';
            if (y === 0) return '2';
            return (x + y) % 3 === 0 ? '2' : '1';
          }),
        },
      },
      animations: { idle: { duration: 1, loop: true, tracks: staticIdle(['rock']) } },
    };
  }
  if (variant === 'wallV') {
    const wallPalette = { '1': '#B5AA96', '2': '#877D6B', '3': '#5C5344', '4': '#3A3227', '5': '#CBC2AF' };
    return {
      name: 'Stone Wall V (Sample)',
      palette: wallPalette,
      parts: {
        wall: { size: [3, 10, 10], pivot: [0, 0, 0], offset: [-1, 0, -5], layers: boxLayers(3, 10, 10, (x, y, z) => stoneFill(z, y, x)) },
        parapet: {
          size: [4, 2, 10], pivot: [0, 10, 0], offset: [-2, 10, -5],
          layers: boxLayers(4, 2, 10, (x, y, z) => {
            if (y === 0) return '5';
            return z % 3 === 1 && x !== 0 && x !== 3 ? '1' : '0';
          }),
        },
      },
      animations: { idle: { duration: 1, loop: true, tracks: staticIdle(['wall', 'parapet']) } },
    };
  }
  if (variant === 'palisade') {
    return {
      name: 'Timber Palisade (Sample)',
      palette: { '1': '#7A5230', '2': '#4B301B', '3': '#9A6C45', '5': '#C9A86A' },
      parts: {
        logs: {
          size: [12, 8, 2], pivot: [0, 0, 0], offset: [-6, 0, -1],
          layers: boxLayers(12, 8, 2, (x, y, z) => {
            if (y === 7) return x % 2 === 0 ? '3' : '0';
            if (z === 1 && (y === 2 || y === 5)) return x % 4 === 0 ? '5' : '2';
            if (y === 0) return '2';
            return x % 3 === 0 ? '3' : '1';
          }),
        },
      },
      animations: { idle: { duration: 1, loop: true, tracks: staticIdle(['logs']) } },
    };
  }
  // tower
  return {
    name: 'Watchtower (Sample)',
    palette: { '1': '#7D5430', '2': '#4D321C', '3': '#A8784A', '4': '#A63628', '5': '#7E2A20', '6': '#E6BA64', '7': '#C83728' },
    parts: {
      frame: {
        size: [8, 10, 8], pivot: [0, 5, 0], offset: [-4, 0, -4],
        layers: boxLayers(8, 10, 8, (x, y, z) => {
          const post = (x === 0 || x === 7) && (z === 0 || z === 7);
          const rail = (y === 0 || y === 5 || y === 9) && (x === 0 || x === 7 || z === 0 || z === 7);
          const brace = (y % 3 === 2) && (x === 0 || x === 7 || z === 0 || z === 7) && ((x + y + z) % 2 === 0);
          if (post) return '2';
          if (rail) return '1';
          if (brace) return '3';
          return '0';
        }),
      },
      platform: { size: [10, 2, 10], pivot: [0, 10, 0], offset: [-5, 10, -5], layers: boxLayers(10, 2, 10, (x, y, z) => (y === 1 && x > 0 && x < 9 && z > 0 && z < 9 ? '3' : '1')) },
      cabin: {
        size: [8, 5, 8], pivot: [0, 14, 0], offset: [-4, 12, -4],
        layers: boxLayers(8, 5, 8, (x, y, z) => {
          if (z === 7 && (y === 2 || y === 3) && (x === 3 || x === 4)) return '6';
          if (x === 0 || x === 7 || z === 0 || z === 7) return y === 0 ? '2' : '1';
          return '2';
        }),
      },
      roof: {
        size: [10, 3, 10], pivot: [0, 17, 0], offset: [-5, 17, -5],
        layers: boxLayers(10, 3, 10, (x, y, z) => {
          if (x < y || x >= 10 - y || z < y || z >= 10 - y) return '0';
          return (x === y || x === 9 - y || z === y || z === 9 - y) ? '5' : '4';
        }),
      },
      banner: {
        size: [1, 5, 4], pivot: [5, 18, 0], offset: [5, 13, -2],
        layers: boxLayers(1, 5, 4, (_x, y, z) => {
          if (y === 4 || y === 0 || z === 0 || z === 3) return '6';
          if (y === 2 && (z === 1 || z === 2)) return '6';
          return '7';
        }),
      },
    },
    animations: {
      idle: {
        duration: 1.8, loop: true,
        tracks: { banner: kf([[0, [0, 0, 0]], [0.25, [0, 14, 3]], [0.5, [0, 0, 0]], [0.75, [0, -10, -3]], [1, [0, 0, 0]]]) },
      },
    },
  };
}

export type StructureSampleVariant = 'gate' | 'barracks' | 'granary' | 'forge' | 'market' | 'palace' | 'camp' | 'bridge';

/** Built-in structure specimens for the Default theme (registry structure.*). */
export function buildStructureSample(variant: StructureSampleVariant): VoxelCharacter {
  const kf = (rows: [number, VoxelVec3, VoxelVec3?][]): VoxelKeyframe[] => rows as VoxelKeyframe[];
  const staticIdle = (parts: string[]): Record<string, VoxelKeyframe[]> =>
    Object.fromEntries(parts.map((p) => [p, kf([[0, [0, 0, 0]], [1, [0, 0, 0]]])]));
  // Stone courses: keys '1' light, '2' mid, '3' mortar.
  const courses = (x: number, y: number, _z?: number): string => {
    void _z;
    if (y === 0 || y % 3 === 2) return '3';
    const course = Math.floor(y / 3);
    if ((x + course * 2) % 4 === 0) return '3';
    return (x + y) % 2 === 0 ? '1' : '2';
  };
  const pyramid = (sx: number, sy: number, sz: number, edge: string, fill: string): string[] =>
    boxLayers(sx, sy, sz, (x, y, z) => {
      if (x < y || x >= sx - y || z < y || z >= sz - y) return '0';
      return x === y || x === sx - 1 - y || z === y || z === sz - 1 - y ? edge : fill;
    });

  if (variant === 'gate') {
    const pal = { '1': '#B5AA96', '2': '#877D6B', '3': '#5C5344', '4': '#A63628', '5': '#7E2A20', '6': '#E6BA64', '7': '#4A3421', '8': '#C83728' };
    const tower = (ox: number): VoxelPart => ({
      size: [6, 14, 6], pivot: [ox + 3, 0, 0], offset: [ox, 0, -3],
      layers: boxLayers(6, 14, 6, (x, y, z) => {
        if (z === 5 && (y === 9 || y === 10) && (x === 2 || x === 3)) return '6';
        return courses(x, y, z);
      }),
    });
    return {
      name: 'Stone Gatehouse (Sample)', palette: pal,
      parts: {
        towerL: tower(-8), towerR: tower(2),
        arch: {
          size: [5, 5, 6], pivot: [0, 9, 0], offset: [-2, 9, -3],
          layers: boxLayers(5, 5, 6, (x, y, z) => {
            if (z === 5 && y === 2 && x >= 1 && x <= 3) return '6';
            return courses(x, y + 9, z);
          }),
        },
        door: { size: [4, 9, 1], pivot: [0, 0, -2], offset: [-2, 0, -2], layers: boxLayers(4, 9, 1, (x) => (x % 2 === 0 ? '7' : '2')) },
        roofL: { size: [8, 4, 8], pivot: [-5, 14, 0], offset: [-9, 14, -4], layers: pyramid(8, 4, 8, '5', '4') },
        roofR: { size: [8, 4, 8], pivot: [5, 14, 0], offset: [1, 14, -4], layers: pyramid(8, 4, 8, '5', '4') },
        banner: {
          size: [5, 4, 1], pivot: [0, 15, 3], offset: [-2, 11, 3],
          layers: boxLayers(5, 4, 1, (x, y) => (y === 0 || y === 3 || x === 0 || x === 4 ? '6' : (x === 2 && y >= 1 && y <= 2 ? '6' : '8'))),
        },
      },
      animations: { idle: { duration: 1.6, loop: true, tracks: { banner: kf([[0, [0, 0, 0]], [0.5, [7, 0, 2]], [1, [0, 0, 0]]]), ...staticIdle(['towerL', 'towerR', 'arch', 'door', 'roofL', 'roofR']) } } },
    };
  }
  if (variant === 'barracks') {
    return {
      name: 'Barracks (Sample)',
      palette: { '1': '#D8C9A8', '2': '#8A6F4D', '3': '#A63628', '4': '#7E2A20', '5': '#E6BA64', '6': '#3A2A1A' },
      parts: {
        base: {
          size: [14, 6, 9], pivot: [0, 3, 0], offset: [-7, 0, -4],
          layers: boxLayers(14, 6, 9, (x, y, z) => {
            if (z === 8 && y < 4 && (x === 6 || x === 7)) return '6';
            if (z === 8 && (y === 2 || y === 3) && (x === 2 || x === 11)) return '5';
            if (x % 4 === 0 && (z === 0 || z === 8)) return '2';
            if (y === 0) return '2';
            return '1';
          }),
        },
        roof: { size: [16, 5, 11], pivot: [0, 6, 0], offset: [-8, 6, -5], layers: pyramid(16, 5, 11, '4', '3') },
      },
      animations: { idle: { duration: 1, loop: true, tracks: staticIdle(['base', 'roof']) } },
    };
  }
  if (variant === 'granary') {
    return {
      name: 'Granary (Sample)',
      palette: { '1': '#C9A86A', '2': '#8A6F4D', '3': '#E0B452', '4': '#A8784A', '5': '#E6BA64', '6': '#3A2A1A' },
      parts: {
        stilts: {
          size: [8, 3, 8], pivot: [0, 0, 0], offset: [-4, 0, -4],
          layers: boxLayers(8, 3, 8, (x, y, z) => {
            const post = (x === 0 || x === 7) && (z === 0 || z === 7);
            if (post) return '2';
            if (y === 1 && (x === 0 || x === 7 || z === 0 || z === 7) && (x + z) % 2 === 0) return '4';
            return '0';
          }),
        },
        silo: {
          size: [9, 9, 9], pivot: [0, 3, 0], offset: [-4, 3, -4],
          layers: boxLayers(9, 9, 9, (x, y, z) => {
            if (z === 8 && y < 4 && x >= 3 && x <= 5) return '6';
            if (y === 0) return '4';
            return x % 3 === 0 ? '2' : '1';
          }),
        },
        roof: { size: [11, 5, 11], pivot: [0, 12, 0], offset: [-5, 12, -5], layers: pyramid(11, 5, 11, '4', '3') },
        ladder: {
          size: [3, 12, 1], pivot: [0, 0, 5], offset: [-1, 0, 5],
          layers: boxLayers(3, 12, 1, (x, y) => (x === 0 || x === 2 || y % 3 === 0 ? '2' : '0')),
        },
      },
      animations: { idle: { duration: 1, loop: true, tracks: staticIdle(['stilts', 'silo', 'roof', 'ladder']) } },
    };
  }
  if (variant === 'forge') {
    return {
      name: 'Forge (Sample)',
      palette: { '1': '#B5AA96', '2': '#877D6B', '3': '#5C5344', '4': '#4A4F57', '5': '#34383F', '6': '#2B2B2B', '7': '#E87428', '8': '#FFB547', '9': '#FFD23E' },
      parts: {
        base: {
          size: [10, 6, 8], pivot: [0, 3, 0], offset: [-5, 0, -4],
          layers: boxLayers(10, 6, 8, (x, y, z) => {
            if (z === 7 && y < 4 && (x === 5 || x === 6)) return '6';
            return courses(x, y, z);
          }),
        },
        roof: { size: [12, 4, 10], pivot: [0, 6, 0], offset: [-6, 6, -5], layers: pyramid(12, 4, 10, '5', '4') },
        chimney: { size: [3, 5, 3], pivot: [3, 9, -2], offset: [3, 8, -3], layers: boxLayers(3, 5, 3, (x, y) => (y === 4 ? '6' : courses(x, y, 0))) },
        forgeFire: {
          size: [4, 3, 1], pivot: [-3, 1, 4], offset: [-4, 1, 4],
          layers: boxLayers(4, 3, 1, (_x, y) => (y === 2 ? '9' : y === 1 ? '8' : '7')),
        },
        smoke: { size: [3, 2, 3], pivot: [4, 13, -2], offset: [3, 13, -3], layers: boxLayers(3, 2, 3, (_x, y, z) => ((y === 0 && z === 0) || (y === 1 && z === 2) ? '0' : '1')) },
      },
      animations: {
        idle: {
          duration: 2.0, loop: true,
          tracks: {
            smoke: kf([[0, [0, 0, 0], [0, 0, 0]], [0.5, [0, 0, 4], [0.4, 1.2, 0]], [1, [0, 0, 0], [0.8, 2.4, 0]]]),
            forgeFire: kf([[0, [0, 0, 0]], [0.25, [0, 0, 3]], [0.5, [0, 0, -2]], [0.75, [0, 0, 3]], [1, [0, 0, 0]]]),
          },
        },
      },
    };
  }
  if (variant === 'market') {
    return {
      name: 'Market Stall (Sample)',
      palette: { '1': '#8A6F4D', '2': '#5C4630', '3': '#C83728', '4': '#E6BA64', '5': '#6B9A45', '6': '#B8452E', '7': '#EDE0C8' },
      parts: {
        frame: {
          size: [10, 6, 8], pivot: [0, 3, 0], offset: [-5, 0, -4],
          layers: boxLayers(10, 6, 8, (x, y, z) => {
            const post = (x === 0 || x === 9) && (z === 0 || z === 7);
            if (post) return '1';
            if (y === 5 && (x === 0 || x === 9 || z === 0 || z === 7)) return '2';
            if (y === 0) return '2';
            return '0';
          }),
        },
        counter: {
          size: [10, 2, 3], pivot: [0, 1, 3], offset: [-5, 1, 2],
          layers: boxLayers(10, 2, 3, (x, y) => {
            if (y === 1) return x % 3 === 0 ? '3' : x % 3 === 1 ? '4' : '5';
            return '1';
          }),
        },
        canopy: { size: [12, 3, 10], pivot: [0, 6, 0], offset: [-6, 6, -5], layers: boxLayers(12, 3, 10, (x, y, z) => { if (x < y || x >= 12 - y || z < y || z >= 10 - y) return '0'; return x % 4 < 2 ? '6' : '7'; }) },
        pennant: {
          size: [4, 2, 1], pivot: [-2, 9, 3], offset: [-3, 8, 3],
          layers: boxLayers(4, 2, 1, (x, y) => (y === 1 || x === 0 ? '4' : '3')),
        },
      },
      animations: {
        idle: {
          duration: 1.7, loop: true,
          tracks: {
            pennant: kf([[0, [0, 0, 0]], [0.5, [0, 18, 4]], [1, [0, 0, 0]]]),
            ...staticIdle(['frame', 'counter', 'canopy']),
          },
        },
      },
    };
  }
  if (variant === 'palace') {
    return {
      name: 'Palace (Sample)',
      palette: { '1': '#F0E2C4', '2': '#9A938A', '3': '#C9A227', '4': '#8A6D1B', '5': '#B03A2E', '6': '#3A2A1A', '7': '#E6BA64', '8': '#2E7D74' },
      parts: {
        platform: { size: [16, 3, 12], pivot: [0, 0, 0], offset: [-8, 0, -6], layers: boxLayers(16, 3, 12, (_x, y, z) => (y === 2 && (z === 0 || z === 11) ? '8' : '2')) },
        hall: {
          size: [12, 7, 9], pivot: [0, 3, 0], offset: [-6, 3, -4],
          layers: boxLayers(12, 7, 9, (x, y, z) => {
            if (z === 8 && y < 5 && (x === 5 || x === 6)) return '6';
            if (z === 8 && (y === 3 || y === 4) && (x === 2 || x === 9)) return '7';
            if (z === 8 && x % 3 === 0) return '5';
            if (y === 0) return '2';
            return '1';
          }),
        },
        roof1: { size: [15, 4, 12], pivot: [0, 10, 0], offset: [-7, 10, -6], layers: pyramid(15, 4, 12, '4', '3') },
        tier2: {
          size: [8, 5, 6], pivot: [0, 15, 0], offset: [-4, 14, -3],
          layers: boxLayers(8, 5, 6, (x, y, z) => {
            if (z === 5 && (y === 2 || y === 3) && (x === 3 || x === 4)) return '7';
            return y === 0 ? '2' : '5';
          }),
        },
        roof2: { size: [10, 4, 8], pivot: [0, 19, 0], offset: [-5, 19, -4], layers: pyramid(10, 4, 8, '4', '3') },
        lanternL: { size: [1, 2, 1], pivot: [-6, 9, 5], offset: [-6, 7, 5], layers: boxLayers(1, 2, 1, () => '7') },
        lanternR: { size: [1, 2, 1], pivot: [6, 9, 5], offset: [6, 7, 5], layers: boxLayers(1, 2, 1, () => '7') },
      },
      animations: {
        idle: {
          duration: 2.2, loop: true,
          tracks: {
            lanternL: kf([[0, [0, 0, -4]], [0.5, [0, 0, 4]], [1, [0, 0, -4]]]),
            lanternR: kf([[0, [0, 0, 4]], [0.5, [0, 0, -4]], [1, [0, 0, 4]]]),
            ...staticIdle(['platform', 'hall', 'roof1', 'tier2', 'roof2']),
          },
        },
      },
    };
  }
  if (variant === 'camp') {
    return {
      name: 'War Camp Tent (Sample)',
      palette: { '1': '#C2B08B', '2': '#8C6E46', '3': '#C83728', '4': '#A8956E', '5': '#E6BA64', '6': '#2B1E12', '7': '#7A5230' },
      parts: {
        tent: {
          size: [12, 8, 10], pivot: [0, 0, 0], offset: [-6, 0, -5],
          layers: boxLayers(12, 8, 10, (x, y, z) => {
            const h = Math.max(1, 8 - Math.round(Math.abs(z - 4.5) * 1.6));
            if (y >= h) return '0';
            if (z === 9 && y < 3 && (x === 5 || x === 6)) return '6';
            if (y === h - 1) return '4';
            if (y === 0) return '2';
            return '1';
          }),
        },
        flagPole: { size: [1, 10, 1], pivot: [5, 0, 4], offset: [5, 0, 4], layers: boxLayers(1, 10, 1, () => '7') },
        flag: {
          size: [4, 3, 1], pivot: [6, 10, 4], offset: [6, 7, 4],
          layers: boxLayers(4, 3, 1, (x, y) => (y === 2 || x === 0 ? '5' : (x === 2 && y === 1 ? '5' : '3'))),
        },
        crate: { size: [3, 3, 3], pivot: [-8, 0, 3], offset: [-9, 0, 2], layers: boxLayers(3, 3, 3, (x, y, z) => (y === 2 && x === 1 && z === 1 ? '5' : (x === 0 || x === 2 || z === 0 || z === 2 ? '2' : '7'))) },
      },
      animations: {
        idle: {
          duration: 1.6, loop: true,
          tracks: {
            flag: kf([[0, [0, 0, 0]], [0.5, [0, 16, 3]], [1, [0, 0, 0]]]),
            ...staticIdle(['tent', 'flagPole', 'crate']),
          },
        },
      },
    };
  }
  // bridge
  return {
    name: 'Stone Bridge (Sample)',
    palette: { '1': '#B5AA96', '2': '#877D6B', '3': '#5C5344', '5': '#CBC2AF' },
    parts: {
      bridge: {
        size: [16, 8, 6], pivot: [0, 0, 0], offset: [-8, 0, -3],
        layers: boxLayers(16, 8, 6, (x, y, z) => {
          const top = 2 + Math.round(Math.sin(((x + 0.5) / 16) * Math.PI) * 3);
          const parapet = z === 0 || z === 5;
          const limit = parapet ? top + 2 : top;
          if (y > limit) return '0';
          if (y < 2 && x >= 6 && x <= 9 && z >= 1 && z <= 4) return '0'; // arch void
          if (y === limit) return parapet && y > top ? '1' : '5';
          if (y === 0) return '3';
          return (x + y) % 3 === 0 ? '3' : parapet ? '1' : '2';
        }),
      },
    },
    animations: { idle: { duration: 1, loop: true, tracks: staticIdle(['bridge']) } },
  };
}

/** Build the canonical specimen for a static theme-registry ID (null = unknown id). */
export function buildAssetById(registryId: string): VoxelCharacter | null {
  switch (registryId) {
    case 'char.spearman': return buildSampleCharacter('spearman');
    case 'char.shieldman': return buildSampleCharacter('shieldman');
    case 'char.halberdier': return buildSampleCharacter('halberdier');
    case 'char.archer': return buildSampleCharacter('archer');
    case 'char.crossbowman': return buildSampleCharacter('crossbowman');
    case 'char.fire_archer': return buildSampleCharacter('fire_archer');
    case 'char.heavy_cavalry': return buildSampleCharacter('heavy_cavalry');
    case 'char.horse_archer': return buildSampleCharacter('horse_archer');
    // Physical scale: 1 voxel = 10cm for ALL kinds. Base samples are authored compact;
    // scaleCharacter resamples them to true-world heights (soldier 20vox/2m, tree 40vox/4m, house ~42vox, tower/gate/palace ~72-80vox).
    // Trees are CLUSTERS (3-4 individuals per asset) so one placement reads as a lush grove.
    case 'prop.tree.pine': return mergeSpecimens(scaleCharacter(buildPropSample('pine'), 2.2), [[0, 0], [52, 20], [-48, 26], [6, -44]], 'Pine Grove (Cluster)');
    case 'prop.tree.sakura': return mergeSpecimens(scaleCharacter(buildPropSample('sakura'), 2.7), [[0, 0], [44, -14], [-40, 18]], 'Sakura Grove (Cluster)');
    case 'prop.tree.broadleaf': return mergeSpecimens(scaleCharacter(buildPropSample('broadleaf'), 2.6), [[0, 0], [48, 16], [-44, -20], [2, 44]], 'Broadleaf Grove (Cluster)');
    case 'prop.tree.dead': return mergeSpecimens(scaleCharacter(buildPropSample('dead'), 3.7), [[0, 0], [36, 10], [-32, -14]], 'Dead Trees (Cluster)');
    case 'prop.grass.tuft': return buildPropSample('grass'); // 5 vox ≈ 0.5m
    case 'prop.grass.tall': return buildPropSample('grassTall'); // 7 vox ≈ 0.7m
    case 'prop.rock.small': return buildPropSample('rock'); // 3 vox ≈ 0.3m
    case 'prop.rock.cluster': return scaleCharacter(buildPropSample('rockCluster'), 1.5); // 4→6 vox
    case 'prop.rock.boulder': return scaleCharacter(buildPropSample('boulder'), 2); // 6→12 vox ≈ 1.2m
    case 'structure.house.wood': return scaleCharacter(buildPropSample('house'), 3); // 14→42 vox ≈ 4.2m
    case 'structure.tower.watch': return scaleCharacter(buildPropSample('tower'), 4); // 20→80 vox ≈ 8m
    case 'structure.gate.stone': return scaleCharacter(buildStructureSample('gate'), 4); // 18→72 vox
    case 'structure.barracks': return scaleCharacter(buildStructureSample('barracks'), 3.5); // 11→39 vox
    case 'structure.granary': return scaleCharacter(buildStructureSample('granary'), 3); // 17→51 vox
    case 'structure.forge': return scaleCharacter(buildStructureSample('forge'), 3); // 16→48 vox
    case 'structure.market': return scaleCharacter(buildStructureSample('market'), 3); // 11→33 vox
    case 'structure.palace': return scaleCharacter(buildStructureSample('palace'), 3); // 24→72 vox
    case 'structure.camp.tent': return scaleCharacter(buildStructureSample('camp'), 3.2); // 10→32 vox
    case 'structure.bridge.stone': return scaleCharacter(buildStructureSample('bridge'), 3.5); // 8→28 vox
    // Walls scaled ×11: segment iso-width ≈143 vox × 0.25ppv ≈ 35.8px == game wall step (32 units),
    // so perimeter segments tile seamlessly at the physical in-game scale.
    case 'wall.stone': return scaleCharacter(buildPropSample('wall'), 11); // 12→132 vox ≈ 13m fortress wall
    case 'wall.stone.v': return scaleCharacter(buildPropSample('wallV'), 11);
    case 'wall.stone.corner': return scaleCharacter(buildPropSample('wallCorner'), 11);
    case 'wall.palisade': return scaleCharacter(buildPropSample('palisade'), 3); // 8→24 vox ≈ 2.4m
    default: return null;
  }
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
function shadeColor(hex: string, f: number): string {
  const key = `${hex}|${f.toFixed(2)}`;
  const hit = shadeCache.get(key);
  if (hit) return hit;
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * f), g = Math.round(((n >> 8) & 255) * f), b = Math.round((n & 255) * f);
  const out = `rgb(${r},${g},${b})`;
  shadeCache.set(key, out);
  return out;
}

/** 2:1 isometric projection matching game worldToIso25D ratio (x-z, (x+z)/2 - y). */
export function projectIso(p: V3): [number, number] {
  return [p[0] - p[2], (p[0] + p[2]) * 0.5 - p[1]];
}

const FACE_DEFS: { n: V3; c: V3[]; shade: number }[] = [
  { n: [0, 1, 0], shade: 1.0, c: [[-0.5, 0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
  { n: [0, 0, 1], shade: 0.8, c: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
  { n: [0, 0, -1], shade: 0.55, c: [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]] },
  { n: [1, 0, 0], shade: 0.62, c: [[0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5]] },
  { n: [-1, 0, 0], shade: 0.9, c: [[-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5]] },
];
// Camera direction (2:1 iso elevation atan(0.5)): closeness = dot(p, V), draw far first.
const VIEW: V3 = [0.6325, 0.4472, 0.6325];
const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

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

export interface VoxelFace { pts: [number, number][]; depth: number; color: string }
export interface VoxelBounds { minX: number; maxX: number; minY: number; maxY: number; faces: VoxelFace[] }

/** Collect iso-projected faces in unit space (1 unit = 1 voxel), ground origin at (0,0). */
export function collectVoxelFaces(char: VoxelCharacter, yawDeg: number, anim: string, timeSec: number): VoxelBounds {
  const pose = samplePose(char, anim, timeSec);
  const yawMat = rotMatXYZ([0, yawDeg, 0]);
  const faces: VoxelFace[] = [];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;

  for (const [partName, part] of Object.entries(char.parts ?? {})) {
    const [sx, sy, sz] = part.size;
    const p = pose.get(partName) ?? { rot: [0, 0, 0] as V3, pos: [0, 0, 0] as V3 };
    // One composed matrix per part: world = M*rest + T, where M = Ryaw*Rz*Ry*Rx.
    // (Equivalent to per-corner rotVec calls, but zero trig in the voxel loop.)
    const M = matMul(yawMat, rotMatXYZ(p.rot));
    const yawedPivotPos = applyMat(yawMat, add(part.pivot, p.pos));
    const Mp = applyMat(M, part.pivot);
    const T: V3 = [yawedPivotPos[0] - Mp[0], yawedPivotPos[1] - Mp[1], yawedPivotPos[2] - Mp[2]];
    const xf = (v: V3): V3 => { const r = applyMat(M, v); return [r[0] + T[0], r[1] + T[1], r[2] + T[2]]; };
    // Face visibility depends only on part pose + yaw — hoist out of the voxel loop.
    const visibleFaces = FACE_DEFS.filter((face) => dot3(applyMat(M, face.n), VIEW) > 0.01);
    const filled = (x: number, y: number, z: number): boolean => {
      if (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz) return false;
      const ch = (part.layers?.[y] ?? '')[z * sx + x];
      return !!ch && ch !== '0';
    };

    for (let y = 0; y < sy; y++) {
      const layer = part.layers?.[y] ?? '';
      for (let z = 0; z < sz; z++) {
        for (let x = 0; x < sx; x++) {
          const ch = layer[z * sx + x];
          if (!ch || ch === '0') continue;
          const hex = char.palette?.[ch];
          if (!hex || !isHex(hex)) continue;
          // Interior culling: fully surrounded voxels can never be seen. Keeps
          // physical-scale (40-90 vox) solid buildings cheap to bake/preview.
          if (filled(x + 1, y, z) && filled(x - 1, y, z) && filled(x, y + 1, z) && filled(x, y - 1, z) && filled(x, y, z + 1) && filled(x, y, z - 1)) continue;
          const center: V3 = [part.offset[0] + x + 0.5, part.offset[1] + y + 0.5, part.offset[2] + z + 0.5];
          for (const face of visibleFaces) {
            const corners: V3[] = face.c.map((c) => xf(add(center, c)));
            const pts: [number, number][] = corners.map(projectIso);
            const fc: V3 = corners.reduce<V3>((a, b) => add(a, b), [0, 0, 0]);
            const cen: V3 = [fc[0] / 4, fc[1] / 4, fc[2] / 4];
            for (const pt of pts) {
              if (pt[0] < minX) minX = pt[0]; if (pt[0] > maxX) maxX = pt[0];
              if (pt[1] < minY) minY = pt[1]; if (pt[1] > maxY) maxY = pt[1];
            }
            faces.push({ pts, depth: dot3(cen, VIEW), color: shadeColor(hex, face.shade) });
          }
        }
      }
    }
  }
  return { faces, minX, maxX, minY, maxY };
}

export function measureVoxelBounds(char: VoxelCharacter, yawDeg: number, anim: string, timeSec: number): Omit<VoxelBounds, 'faces'> {
  const { faces: _f, ...bounds } = collectVoxelFaces(char, yawDeg, anim, timeSec);
  return bounds;
}

export function renderVoxel(ctx: CanvasRenderingContext2D, char: VoxelCharacter, opts: VoxelRenderOpts): void {
  const { width: W, height: H } = opts;
  ctx.clearRect(0, 0, W, H);
  if (opts.background) { ctx.fillStyle = opts.background; ctx.fillRect(0, 0, W, H); }
  const { faces, minX, maxX, minY, maxY } = collectVoxelFaces(char, opts.yawDeg, opts.anim, opts.timeSec);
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
    originX = W / 2; // ground center x=0,z=0 projects to (0,0)
    groundY = H - pad - maxY * s;
  }
  const toScreen = (pt: [number, number]): [number, number] => [originX + pt[0] * s, groundY + pt[1] * s];

  if (opts.shadow) {
    ctx.fillStyle = 'rgba(10,6,4,0.38)';
    ctx.beginPath();
    ctx.ellipse(originX, groundY + Math.max(0, maxY) * s * 0.12, bw * s * 0.30, bw * s * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  faces.sort((a, b) => a.depth - b.depth);
  ctx.lineWidth = Math.max(0.4, s * 0.03);
  for (const face of faces) {
    const pts = face.pts.map(toScreen);
    ctx.fillStyle = face.color;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fill();
    if (opts.outline) { ctx.strokeStyle = 'rgba(24,14,8,0.20)'; ctx.stroke(); }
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
        const ratio = cols === 1 ? 0 : clip?.loop ? f / cols : f / (cols - 1);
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
 * Cell size = global iso bounds across ALL frames/angles so the ground anchor
 * stays fixed per frame. Each cell is rendered at 6× supersample (hard polygon
 * edges, binary alpha) and downscaled 1/6 with smoothing — premultiplied-alpha
 * blending gives clean antialiased transparent edges (no white halo on any bg).
 */
export function bakeSpritesheetNative(
  char: VoxelCharacter,
  opts: { angles: number[]; anims: string[]; framesPerClip: number; pxPerVoxel?: number },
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
        const ratio = cols === 1 ? 0 : clip?.loop ? f / cols : f / (cols - 1);
        jobs.push({ angleId: angle.id, gameAngle: angle.gameAngle, yawDeg: angle.yawDeg, anim, f, timeSec: ratio * dur, row });
      }
      row++;
    }
  }

  // Pass 1: global bounds at unit scale
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const job of jobs) {
    const b = measureVoxelBounds(char, job.yawDeg, job.anim, job.timeSec);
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
  const frames: BakeManifestFrame[] = [];
  // 6× supersample → 1/6 downscale for alpha-antialiased edges (cap cell at 1024px).
  const SS = Math.max(1, Math.min(6, Math.floor(1024 / Math.max(cellW, cellH)) || 1));

  for (const job of jobs) {
    const cell = document.createElement('canvas');
    cell.width = cellW * SS;
    cell.height = cellH * SS;
    const cctx = cell.getContext('2d')!;
    cctx.imageSmoothingEnabled = false;
    renderVoxel(cctx, char, {
      yawDeg: job.yawDeg, anim: job.anim, timeSec: job.timeSec,
      width: cell.width, height: cell.height, fixedScale: ppv * SS, fixedOrigin: [originX * SS, originY * SS],
    });
    const dx = job.f * cellW, dy = job.row * cellH;
    sctx.drawImage(cell, dx, dy, cellW, cellH);
    frames.push({ key: `${job.angleId}_${job.anim}_${job.f}`, angle: job.gameAngle, angle8: job.angleId, anim: job.anim, frame: job.f, x: dx, y: dy, w: cellW, h: cellH, anchorX, anchorY });
  }
  return { canvas: sheet, manifest: { spriteSize: cellH, cellWidth: cellW, cellHeight: cellH, pxPerVoxel: ppv, cols, rows, frames } };
}

export interface ThemeAtlasManifest {
  size: number;
  ppv: number;
  registryIds: string[];
  rects: Record<string, { x: number; y: number; w: number; h: number; anchorX: number; anchorY: number }>;
}

/**
 * Pre-bake the whole Default theme into ONE 2048² atlas image + rect manifest.
 * Ship the PNG/JSON as static assets (public/voxel-default-atlas.png/.json) so the
 * game only loads an image at runtime — no per-load baking. Yields between assets
 * keep the browser responsive while exporting.
 */
export async function bakeDefaultThemeAtlas(ppv = 0.25): Promise<{ canvas: HTMLCanvasElement; manifest: ThemeAtlasManifest }> {
  const SIZE = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = SIZE; canvas.height = SIZE;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const zones = [
    { x: 1400, y: 980, w: 640, h: 1068 },
    { x: 0, y: 1400, w: 1280, h: 640 },
    { x: 1700, y: 480, w: 348, h: 496 },
  ];
  let zone = 0, cx = zones[0].x, cy = zones[0].y, shelf = 0;
  const rects: ThemeAtlasManifest['rects'] = {};
  const registryIds: string[] = [];

  for (const def of VOXEL_ASSET_REGISTRY) {
    const char = buildAssetById(def.id);
    if (!char) continue;
    const baked = bakeSpritesheetNative(char, {
      angles: def.defaultDir8,
      anims: Object.keys(char.animations ?? {}),
      framesPerClip: def.kind === 'character' ? 2 : 1,
      pxPerVoxel: ppv,
    });
    const placed = new Map<string, { x: number; y: number }>();
    for (const m of mapFramesToGameKeys(baked.manifest.frames, def.gameSlot)) {
      let at = placed.get(m.srcKey);
      if (!at) {
        let z = zones[zone];
        if (cx + m.frame.w > z.x + z.w - 4) { cx = z.x; cy += shelf + 2; shelf = 0; }
        if (cy + m.frame.h > z.y + z.h - 4) {
          zone++;
          if (zone >= zones.length) throw new Error(`Atlas tema penuh sebelum ${def.id}`);
          z = zones[zone];
          cx = z.x; cy = z.y; shelf = 0;
        }
        at = { x: cx, y: cy };
        placed.set(m.srcKey, at);
        ctx.drawImage(baked.canvas, m.frame.x, m.frame.y, m.frame.w, m.frame.h, at.x, at.y, m.frame.w, m.frame.h);
        cx += m.frame.w + 2;
        shelf = Math.max(shelf, m.frame.h);
      }
      rects[m.destKey] = { x: at.x, y: at.y, w: m.frame.w, h: m.frame.h, anchorX: m.frame.anchorX, anchorY: m.frame.anchorY };
    }
    registryIds.push(def.id);
    await new Promise<void>((r) => setTimeout(r, 0));
  }
  return { canvas, manifest: { size: SIZE, ppv, registryIds, rects } };
}

/** Pure mapping baked frames -> main-game atlas rect keys for a library slot.
 *  Field-based (angle8/gameAngle/anim/frame) so pre-8dir manifests still map:
 *  missing angle8 falls back to GAME_TO_DIR8[angle]. */
export function mapFramesToGameKeys(
  frames: BakeManifestFrame[],
  slot: VoxelGameSlot,
): { srcKey: string; destKey: string; frame: BakeManifestFrame }[] {
  const dir8Of = (f: BakeManifestFrame): number => f.angle8 ?? GAME_TO_DIR8[f.angle] ?? f.angle;
  const find = (dir8: number, anim: string, fIdx: number): BakeManifestFrame | undefined =>
    frames.find((f) => dir8Of(f) === dir8 && f.anim === anim && f.frame === fIdx);
  const findGame = (gameAngle: number, anim: string, fIdx: number): BakeManifestFrame | undefined =>
    find(GAME_TO_DIR8[gameAngle as VoxelAngleId] ?? gameAngle, anim, fIdx) ?? frames.find((f) => f.angle === gameAngle && f.anim === anim && f.frame === fIdx);
  const out: { srcKey: string; destKey: string; frame: BakeManifestFrame }[] = [];
  const push = (destKey: string, frame?: BakeManifestFrame) => {
    if (frame) out.push({ srcKey: frame.key, destKey, frame });
  };

  if (slot.kind === 'tree') {
    // Game trees are static single frames; bake SE idle frame 0 (sway lives in preview/bake, not in-world yet).
    // Also claim flip (+4) and size-tier (+8/+12) rect keys so no fallback tree slips through.
    const frame = find(0, 'idle', 0) ?? frames.find((f) => f.anim === 'idle') ?? frames[0];
    for (const k of [slot.variant, slot.variant + 4, slot.variant + 8, slot.variant + 12]) push(`tree_${k}`, frame);
  } else if (slot.kind === 'scatter') {
    push(`scatter_${slot.id}`, find(0, 'idle', 0) ?? frames[0]);
  } else if (slot.kind === 'structure') {
    for (const a of [0, 1, 2, 3] as VoxelAngleId[]) {
      push(`struct_${slot.id}_${a}_0`, findGame(a, 'idle', 0) ?? frames.find((f) => f.angle === a));
    }
  } else {
    for (const side of ['attacker', 'defender'] as const) {
      for (const a of [0, 1, 2, 3] as VoxelAngleId[]) {
        for (const anim of ['idle', 'rest', 'attack', 'death'] as const) {
          for (const fIdx of [0, 1]) {
            // Game 'rest' has no voxel clip by default: prefer baked 'walk', else 'idle'.
            const srcAnim = anim === 'rest' ? 'walk' : anim;
            const frame = findGame(a, srcAnim, fIdx) ?? findGame(a, 'idle', 0) ?? frames.find((x) => x.angle === a);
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
