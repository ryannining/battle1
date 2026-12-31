import {
  normalizeUnitTypeId,
  type BattleThemeId,
  type FacingAngle,
  type FacingAngle8,
  type FactionSide,
  type StructureType,
  type UnitAnimState,
  type UnitTypeId,
} from '../types/game';
import {
  atlasPpvForSlot,
  bakeSettingsEqual,
  defaultClipFrameFor,
  normalizeVoxelBakeSettings,
  normalizeVoxelPTBakeSettings,
  type VoxelBakeSettings,
  type VoxelCharacter,
  type VoxelLibraryEntry,
  type VoxelPTBakeSettings,
} from '../types/voxel';
import {
  bakeGroundShadowSheet,
  bakeSpritesheetNative,
  bakeSpritesheetNativePT,
  buildAssetById,
  buildMarsAssetById,
  buildVoxelBanner,
  collapseVoxelCharacter,
  getCollapseKindForRegistryId,
  getOrVoxelizeV4ForCollapse,
  getSharedPTRenderer,
  mapFramesToGameKeys,
  mapShadowFramesToGameKeys,
  trimCanvasFrameRect,
  type BakeManifestFrame,
  type BakeResult,
  type MappedGameFrame,
} from './voxel';
import {
  VOXEL_ASSET_REGISTRY,
  VOXEL_REGISTRY_BY_ID,
  resolveGameSlot,
  resolveRegistryId,
} from '../data/voxelAssetRegistry';
import {
  hydrateV4ThemeData,
  readLocalThemeBakeSettings,
  themeDataFromAtlasManifest,
  readLocalThemePTSettings,
  readLocalThemeTerrainPalette,
  staticThemeUrl,
  type ThemeTerrainPalette,
  type VoxelThemeData,
} from '../lib/voxelThemes';

// 1 voxel = 1 atlas texel so 400% zoom (1px -> 4px world) renders every 20-voxel soldier at native 20px!
// At default 100% zoom, worldScale = 0.25 maps 20 texels -> 5px on screen.
const VOXEL_ATLAS_PPV = 1.0;
const WORLD_RENDER_PPV = 0.25;
const ATLAS_SIZE = 4096;

// Bake resolution in atlas texels per voxel. ALL assets bake at half resolution
// (0.5) for performance: the atlas pastes them back at the same world size
// (texScale in applyVoxelEntry compensates via manifest.pxPerVoxel), so the only
// cost is slightly softer texels at 400% zoom — much faster bake + less memory.
const BAKE_PPV_DEFAULT = 0.75;

// Session caches avoid redundant re-baking when starting another battle with the same theme.
const voxBakeCache = new Map<string, BakeResult>();
function voxCacheKey(entry: VoxelLibraryEntry, bs?: VoxelBakeSettings, tag = ''): string {
  const json = JSON.stringify(entry.character ?? {});
  let h = 5381;
  for (let i = 0; i < json.length; i++) h = ((h << 5) + h + json.charCodeAt(i)) >>> 0;
  const bTag = bs ? `${bs.sunIntensity},${bs.ambientIntensity},${bs.aoRays},${bs.maxSupersample},${bs.sharpen ? 1 : 0},${bs.gamma},${bs.sunAzimuth},${bs.sunElevation},${bs.ruinHeightRatio},${bs.wallRuinHeightRatio},${bs.ruinSpread},${bs.ruinScorch},${bs.shareSkyVis ? 1 : 0},crop${bs.floraCropVox},po${bs.phaseOffset ?? 0}` : 'def';
  return `${entry.registryId ?? entry.name}|${json.length}|${h.toString(36)}|${bTag}|${tag}`;
}

function readLocalPTBakeSettings(): VoxelPTBakeSettings {
  try {
    const raw = localStorage.getItem('battle1_pt_bake_v1');
    if (!raw) return normalizeVoxelPTBakeSettings(undefined);
    return normalizeVoxelPTBakeSettings(JSON.parse(raw) as Partial<VoxelPTBakeSettings>);
  } catch {
    return normalizeVoxelPTBakeSettings(undefined);
  }
}

export interface AtlasSpriteRect {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  w: number;
  h: number;
  anchorX: number; // 0..1
  anchorY: number; // 0..1 (base feet/ground)
}

export interface PixelSpriteAtlas {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  version: number;
  /** Versi kanvas shadow terpisah (gl.R8); naik saat shadow atlas berubah. */
  shadowVersion: number;
  /** Kanvas atlas bayangan terpisah (grayscale, R=shadowAmt, A=255), atau null bila tema lama. */
  getShadowImage: () => HTMLCanvasElement | null;
  getUnitSprite: (
    unitType: UnitTypeId,
    side: FactionSide,
    angle: FacingAngle8,
    anim: UnitAnimState,
    frame: number,
  ) => AtlasSpriteRect;
  /** Jumlah frame asli klip anim unit (mengikuti resolusi prefix yang sama dengan getUnitSprite). */
  getUnitClipFrames: (
    unitType: UnitTypeId,
    side: FactionSide,
    angle: FacingAngle8,
    anim: UnitAnimState,
  ) => number;
  getStructureSprite: (
    type: StructureType,
    angle: FacingAngle,
    breached: boolean,
    frame?: number,
  ) => AtlasSpriteRect;
  getTreeSprite: (variant: number, flip?: boolean, sizeTier?: 0 | 1, frame?: number, collapsed?: boolean) => AtlasSpriteRect;
  getScatterSprite: (id: string) => AtlasSpriteRect | null;
  getBannerSprite: (side: FactionSide, frame: number) => AtlasSpriteRect;
  getRumbleSprites: () => AtlasSpriteRect[];
  getGroundShadowSprite: (key: string) => AtlasSpriteRect | null;
  hasSeparatedShadows: () => boolean;
  hasHeightEncodedShadows: () => boolean;
  getShadowSprite: (size: 'sm' | 'md' | 'lg') => AtlasSpriteRect;
  getDigitSprite: (digit: number) => AtlasSpriteRect;
  listSpriteRects: () => {
    key: string;
    pxX: number;
    pxY: number;
    pxW: number;
    pxH: number;
    worldW: number;
    worldH: number;
  }[];
  getLoadInfo: () => { themeId: string; serverEntries: number; source: 'server_prebaked' | 'static_prebaked' | 'baked' | 'missing_atlas' | 'pending'; staleReason?: string };
  /** Info ppv atlas untuk panel Render Settings battlevid: ukuran atlas,
   *  manifest ppv (man.ppv — null bila live-bake), jumlah rect, dan ppv
   *  eksplisit per rect (r.ppv). ppv efektif satu rect =
   *  rectPpvs[key] ?? manifestPpv ?? 1 (rumus applyPrebakedAtlas). */
  getPpvInfo: () => { atlasSize: number; manifestPpv: number | null; rectCount: number; rectPpvs: Record<string, number> };
  loadNanoBananaSheets: (
    onReady: () => void,
    themeId?: string,
    onProgress?: (progress: number, label?: string) => void,
    battleTheme?: BattleThemeId,
    options?: {
      allowBake?: boolean;
      onError?: (reason: string) => void;
    },
  ) => void;
}

function px(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(ox + x), Math.round(oy + y), Math.round(w), Math.round(h));
}

export function buildPixelSpriteAtlas(): PixelSpriteAtlas {
  const width = ATLAS_SIZE;
  const height = ATLAS_SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const rects = new Map<string, AtlasSpriteRect>();
  const rectPpvs = new Map<string, number>();
  // Consecutive-frame probe: how many numeric `_f` keys exist for a key family
  // (1..8). Theme atlases register lazily, so the cache is cleared in
  // applyVoxelEntry whenever new rects land.
  const frameCountCache = new Map<string, number>();
  const frameCount = (prefix: string): number => {
    const hit = frameCountCache.get(prefix);
    if (hit !== undefined) return hit;
    let n = 1;
    while (n < 8 && rects.has(`${prefix}${n}`)) n++;
    frameCountCache.set(prefix, n);
    return n;
  };
  // Cache hasil getUnitSprite per (unit, sisi, arah, anim, fase frame). Ratusan
  // prajurit berbagi sprite yang sama tiap frame; ini menghindari puluhan ribu
  // string template + Map lookup per detik di CPU.
  const unitSpriteCache = new Map<string, AtlasSpriteRect>();
  let hasSeparatedGShadows = false;
  let hasHeightEncodedGShadows = false;
  let shadowCanvas: HTMLCanvasElement | null = null;
  let shadowCtx: CanvasRenderingContext2D | null = null;
  let shadowWidth = width;
  let shadowHeight = height;
  let hasSeparateShadowAtlas = false;
  let shadowShelves: { y: number; h: number; cx: number }[] = [];
  let shadowNextShelfY = 2;
  let loadInfo: { themeId: string; serverEntries: number; source: 'server_prebaked' | 'static_prebaked' | 'baked' | 'missing_atlas' | 'pending'; staleReason?: string } = {
    themeId: 'kerajaan_nobunaga',
    serverEntries: 0,
    source: 'pending',
  };
  /** Manifest ppv atlas pre-baked yang dimuat (man.ppv); null bila live-bake. */
  let manifestPpv: number | null = null;

  const registerRect = (
    key: string,
    x: number,
    y: number,
    texW: number,
    texH: number,
    worldW: number,
    worldH: number,
    anchorX = 0.5,
    anchorY = 0.85,
    ppvOverride?: number,
  ) => {
    if (key.startsWith('gshadow_')) hasSeparatedGShadows = true;
    if (unitSpriteCache.size > 0) unitSpriteCache.clear();
    if (ppvOverride !== undefined && ppvOverride > 0) {
      rectPpvs.set(key, ppvOverride);
    }
    const useShadowDims = hasSeparateShadowAtlas && key.startsWith('gshadow_');
    const uw = useShadowDims ? shadowWidth : width;
    const uh = useShadowDims ? shadowHeight : height;
    rects.set(key, {
      u0: x / uw,
      v0: y / uh,
      u1: (x + texW) / uw,
      v1: (y + texH) / uh,
      w: worldW,
      h: worldH,
      anchorX,
      anchorY,
    });
  };

  // Dedicated bottom utility strip (y = 4032..4096) for crisp HUD/regimental glyphs
  const utilY = ATLAS_SIZE - 64;
  const sides: FactionSide[] = ['attacker', 'defender'];

  // 1. Minimal fallback 2x2 rect so pre-load lookups are never undefined
  px(ctx, 4, utilY, 0, 0, 2, 2, '#00000000');
  const fallback: AtlasSpriteRect = {
    u0: 4 / width,
    v0: utilY / height,
    u1: 6 / width,
    v1: (utilY + 2) / height,
    w: 2,
    h: 2,
    anchorX: 0.5,
    anchorY: 0.85,
  };

  // 2. Regimental banners (world size 8x10, stored cleanly at 16x20 -> worldScale 0.5 for crisp 400% zoom)
  for (let f = 0; f < 2; f++) {
    for (const side of sides) {
      const bx = 24 + (side === 'attacker' ? 0 : 48) + f * 24;
      const by = utilY + 4;
      px(ctx, bx + 2, by + 2, 0, 0, 2, 16, '#2B1E14');
      if (side === 'attacker') {
        px(ctx, bx + 4, by + 2, 0, 0, 10, 4, '#C83728');
        px(ctx, bx + 4, by + 6, 0, f * 2, 10, 2, '#E8BE54');
        px(ctx, bx + 4, by + 8, 0, 0, 10, 2, '#3C7A3D');
      } else {
        px(ctx, bx + 4, by + 2, 0, 0, 10, 4, '#2D568B');
        px(ctx, bx + 4, by + 6, 0, f * 2, 10, 2, '#DFC365');
        px(ctx, bx + 4, by + 8, 0, 0, 10, 2, '#2D568B');
      }
      registerRect(`banner_${side}_${f}`, bx, by, 16, 20, 8, 10, 0.2, 0.9);
    }
  }

  // 3. Soft ground contact shadows (stored at 2x world resolution for smooth 400% zoom)
  const shadowSpecs: { key: 'sm' | 'md' | 'lg'; ww: number; wh: number }[] = [
    { key: 'sm', ww: 5, wh: 3 },
    { key: 'md', ww: 13, wh: 6 },
    { key: 'lg', ww: 26, wh: 12 },
  ];
  shadowSpecs.forEach((sp, idx) => {
    const sx = 140 + idx * 72;
    const sy = utilY + 8;
    const tw = sp.ww * 2;
    const th = sp.wh * 2;
    ctx.fillStyle = 'rgba(22, 18, 13, 0.36)';
    ctx.beginPath();
    ctx.ellipse(sx + tw / 2, sy + th / 2, tw / 2, th / 2, 0, 0, Math.PI * 2);
    ctx.fill();
    registerRect(`shadow_${sp.key}`, sx, sy, tw, th, sp.ww, sp.wh, 0.5, 0.5);
  });

  // 4. Pixel number badges (0..9)
  const digitBitmaps: string[][] = [
    ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
    ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
    ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
    ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
    ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
    ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
    ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
    ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  ];
  for (let d = 0; d <= 9; d++) {
    const dx = 380 + d * 24;
    const dy = utilY + 4;
    px(ctx, dx, dy, 0, 0, 18, 22, '#D8A84E');
    px(ctx, dx, dy, 2, 2, 14, 18, '#1A120A');
    const rows = digitBitmaps[d];
    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < rows[r].length; c++) {
        if (rows[r][c] === '1') {
          px(ctx, dx, dy, 4 + c * 2, 4 + r * 2, 2, 2, '#FFE88A');
        }
      }
    }
    registerRect(`digit_${d}`, dx, dy, 18, 22, 9, 11, 0.5, 1.0);
  }

  let loadStarted = false;

  const computeUnitSprite = (
    unitType: UnitTypeId,
    side: FactionSide,
    angle: FacingAngle8,
    anim: UnitAnimState,
    frame: number,
  ): AtlasSpriteRect => {
      const canonical = normalizeUnitTypeId(unitType);
      const legacySlot =
        canonical === 'heavy_artillery'
          ? 'trebuchet'
          : canonical === 'direct_artillery'
            ? 'battering_ram'
            : canonical === 'field_medic'
              ? 'siege_tower'
              : null;
      if (legacySlot) {
        if (anim === 'death' && (canonical === 'heavy_artillery' || canonical === 'direct_artillery')) {
          const wreck =
            rects.get(`${canonical}_${angle}_breached`) ??
            rects.get(`${canonical}_0_breached`) ??
            rects.get(`${legacySlot}_${angle}_breached`) ??
            rects.get(`${legacySlot}_0_breached`);
          if (wreck) return wreck;
        }
        if (anim === 'death' && canonical === 'field_medic') {
          const nField = rects.has(`field_medic_${angle}_death_0`) ? frameCount(`field_medic_${angle}_death_`) : 0;
          const nTower = rects.has(`siege_tower_${angle}_death_0`) ? frameCount(`siege_tower_${angle}_death_`) : 0;
          const deadIdx = (n: number) => (n > 0 ? Math.max(0, Math.min(frame, n - 1)) : Math.max(0, frame % 2));
          const deadMedic =
            rects.get(`field_medic_${angle}_death_${deadIdx(nField)}`) ??
            rects.get(`siege_tower_${angle}_death_${deadIdx(nTower)}`);
          if (deadMedic) return deadMedic;
        }
        // Konvensi baru: game-key 'move' = klip stride JALAN, 'rest' = berdiri.
        // Key atlas memakai nama klip rest/move.
        const aKey: UnitAnimState =
          anim === 'attack' ? 'attack' : anim === 'rest' ? 'rest' : anim === 'death' ? 'death' : 'move';
        const keyAliases = [aKey];
        // Probe how many frames this family actually has (1..8) so N-frame bakes
        // play at full length. Death frame runtime asks up to 3 even when the
        // clip was baked with fewer frames: clamp to the LAST frame so a dead
        // unit stays lying down instead of wrapping back to standing (frame 0).
        const pickLegacy = (prefix: string): AtlasSpriteRect | undefined => {
          if (!rects.has(`${prefix}0`)) return undefined;
          const n = Math.max(1, frameCount(prefix));
          const idx = anim === 'death'
            ? Math.max(0, Math.min(frame, n - 1))
            : ((frame % n) + n) % n;
          return rects.get(`${prefix}${idx}`);
        };
        for (const key of keyAliases) {
          const hit =
            pickLegacy(`${canonical}_${angle}_${key}_`) ??
            pickLegacy(`${legacySlot}_${angle}_${key}_`);
          if (hit) return hit;
        }
        return fallback;
      }
      const mappedType: UnitTypeId =
        canonical === 'spearman' ||
        canonical === 'shieldman' ||
        canonical === 'halberdier' ||
        canonical === 'archer' ||
        canonical === 'crossbowman' ||
        canonical === 'fire_archer' ||
        canonical === 'special_unit' ||
        canonical === 'heavy_cavalry' ||
        canonical === 'horse_archer'
          ? canonical
          : 'spearman';
      const spriteSide = side === 'attacker' ? 'attacker' : 'defender';
      const fallbackAngles = [angle, [0, 0, 1, 1, 3, 2, 2, 0][angle] ?? 0];
      for (const a of fallbackAngles) {
                const keyAliases = [anim];
        for (const key of keyAliases) {
          const prefix = `${mappedType}_${spriteSide}_${a}_${key}_`;
          if (!rects.has(`${prefix}0`)) continue;
          const unitN = Math.max(1, frameCount(prefix));
          // Death frame runtime asks up to 3; clamp to the last baked frame so a
          // 3-frame death clip ends lying down instead of wrapping to standing.
          const idx = anim === 'death'
            ? Math.max(0, Math.min(frame, unitN - 1))
            : ((frame % unitN) + unitN) % unitN;
          const hit = rects.get(`${prefix}${idx}`);
          if (hit) return hit;
        }
      }
      return fallback;
  };

  const atlasObj: PixelSpriteAtlas = {
    canvas,
    width,
    height,
    version: 1,
    shadowVersion: 0,
    getShadowImage() {
      return hasSeparateShadowAtlas ? shadowCanvas : null;
    },
    getUnitSprite(unitType, side, angle, anim, frame) {
      // LCM(1..8)=840, jadi frame % 840 menentukan frame % N untuk semua N<=8.
      const phase = ((frame % 840) + 840) % 840;
      const cacheKey = `${unitType}|${side}|${angle}|${anim}|${phase}`;
      const cached = unitSpriteCache.get(cacheKey);
      if (cached) return cached;
      const res = computeUnitSprite(unitType, side, angle, anim, frame);
      unitSpriteCache.set(cacheKey, res);
      return res;
    },
    getUnitClipFrames(unitType, side, angle, anim) {
      // Resolusi prefix HARUS sama dengan computeUnitSprite supaya jumlah frame
      // klip yang dilaporkan cocok dengan sprite yang benar-benar dipakai.
      const canonical = normalizeUnitTypeId(unitType);
      const legacySlot =
        canonical === 'heavy_artillery'
          ? 'trebuchet'
          : canonical === 'direct_artillery'
            ? 'battering_ram'
            : canonical === 'field_medic'
              ? 'siege_tower'
              : null;
      if (legacySlot) {
                const keyAliases = [anim];
        for (const key of keyAliases) {
          for (const prefix of [`${canonical}_${angle}_${key}_`, `${legacySlot}_${angle}_${key}_`]) {
            if (rects.has(`${prefix}0`)) return Math.max(1, frameCount(prefix));
          }
        }
        return 1;
      }
      const mappedType: UnitTypeId =
        canonical === 'spearman' ||
        canonical === 'shieldman' ||
        canonical === 'halberdier' ||
        canonical === 'archer' ||
        canonical === 'crossbowman' ||
        canonical === 'fire_archer' ||
        canonical === 'special_unit' ||
        canonical === 'heavy_cavalry' ||
        canonical === 'horse_archer'
          ? canonical
          : 'spearman';
      const spriteSide = side === 'attacker' ? 'attacker' : 'defender';
      const fallbackAngles = [angle, [0, 0, 1, 1, 3, 2, 2, 0][angle] ?? 0];
      for (const a of fallbackAngles) {
                const keyAliases = [anim];
        for (const key of keyAliases) {
          const prefix = `${mappedType}_${spriteSide}_${a}_${key}_`;
          if (!rects.has(`${prefix}0`)) continue;
          return Math.max(1, frameCount(prefix));
        }
      }
      return 1;
    },
    getStructureSprite(type, angle, breached, frame = 0) {
      if (breached) {
        return (
          rects.get(`struct_${type}_${angle}_breached`) ??
          rects.get(`struct_${type}_breached`) ??
          rects.get(`struct_${type}_${angle}_0`) ??
          fallback
        );
      }
      const structN = frameCount(`struct_${type}_${angle}_`);
      return (
        rects.get(`struct_${type}_${angle}_${frame % structN}`) ??
        rects.get(`struct_${type}_${angle}_${frame % 4}`) ??
        rects.get(`struct_${type}_${angle}_${frame % 2}`) ??
        rects.get(`struct_${type}_${angle}_0`) ??
        fallback
      );
    },
    getTreeSprite(variant, flip = false, sizeTier: 0 | 1 = 0, frame = 0, collapsed = false) {
      const f8 = ((Math.floor(frame) % 8) + 8) % 8;
      const f = f8 % 4;
      const v6 = Math.abs(variant) % 6;
      if (collapsed) {
        // Pohon runtuh (Ryan 23 Des): 1 sprite statis per varian, kunci `tree_<v>_breached`
        // yang di-bake oleh jalur breach di bawah. Fallback: varian lain yang runtuh,
        // lalu varian dasar (v>=4 dipetakan ke 0..3 seperti atlas voxel biasa).
        return (
          rects.get(`tree_hi${v6}_breached`) ??
          rects.get(`tree_${v6}_breached`) ??
          rects.get(`tree_${v6 % 4}_breached`) ??
          rects.get(`tree_${(v6 + 1) % 6}_breached`) ??
          rects.get(`tree_${(v6 + 2) % 6}_breached`) ??
          rects.get(`tree_hi${v6}_${f8}`) ??
          rects.get(`tree_${v6}_${f8}`) ??
          rects.get(`tree_${v6}`) ??
          this.getTreeSprite(variant, flip, sizeTier, frame, false)
        );
      }
      if (v6 >= 4) {
        // Ryan 27 Des: varian 4..5 dibake dengan prefiks `tree_hi<v>` (anti-bentrok
        // grid alias flip/sizeTier varian 0..3). Legacy tree_<v> tetap dicek untuk
        // atlas lama (previewOnly) yang masih memakai key tanpa hi.
        const hit6 = rects.get(`tree_hi${v6}_${f8}`) ?? rects.get(`tree_hi${v6}_${f}`) ?? rects.get(`tree_hi${v6}`)
          ?? rects.get(`tree_${v6}_${f8}`) ?? rects.get(`tree_${v6}_${f}`) ?? rects.get(`tree_${v6}`);
        if (hit6) return hit6;
      }
      const idx = (Math.abs(variant) % 4) + (flip ? 4 : 0) + (sizeTier === 1 ? 8 : 0);
      return (
        rects.get(`tree_${idx}_${f8}`) ??
        rects.get(`tree_${idx}_${f}`) ??
        rects.get(`tree_${idx}`) ??
        rects.get(`tree_${Math.abs(variant) % 4}_${f}`) ??
        rects.get(`tree_${Math.abs(variant) % 4}`) ??
        fallback
      );
    },
    getScatterSprite(id) {
      const hit = rects.get(`scatter_${id}`);
      if (hit) return hit;
      // #AnimBug: pemanggil membungkus indeks frame % 8, sedangkan keluarga
      // sprite fauna hanya membake 2..6 frame. Frame 6..7 dulu tidak match dan
      // jatuh ke sprite statis (ikon arah SE) — fauna yang bergerak ke arah lain
      // jadi "kedip" memakai sprite SE tiap 4 tick. Bungkus indeks modulo jumlah
      // frame keluarga arah tersebut.
      const m = /^(.*)_([0-7])_(\d+)$/.exec(id);
      if (m) {
        const a8 = Number(m[2]);
        if (rects.has(`scatter_${m[1]}_${a8}_0`)) {
          const famN = frameCount(`scatter_${m[1]}_${a8}_`);
          return rects.get(`scatter_${m[1]}_${a8}_${Number(m[3]) % famN}`) ?? null;
        }
        // Legacy/prebaked atlases only carry 4 angles x 2 frames: fold dir8 to
        // the nearest baked game angle, wrap the frame the same way.
        const gameAngle = [0, 0, 1, 1, 3, 2, 2, 0][a8] ?? 0;
        const scatN = frameCount(`scatter_${m[1]}_${gameAngle}_`);
        return (
          rects.get(`scatter_${m[1]}_${gameAngle}_${Number(m[3]) % scatN}`) ??
          rects.get(`scatter_${m[1]}_${gameAngle}_0`) ??
          rects.get(`scatter_${m[1]}`) ??
          null
        );
      }
      return null;
    },
    getBannerSprite(side, frame) {
      const spriteSide = side === 'attacker' ? 'attacker' : 'defender';
      return (
        rects.get(`banner_voxel_${frame % 4}`) ??
        rects.get(`banner_${spriteSide}_${frame % 2}`) ??
        fallback
      );
    },
    getRumbleSprites() {
      const out: AtlasSpriteRect[] = [];
      for (let i = 0; i < 20; i++) {
        const r = rects.get(`rumble_${i}`);
        if (r) out.push(r);
      }
      return out;
    },
    getGroundShadowSprite(key) {
      return rects.get(`gshadow_${key}`) ?? null;
    },
    hasSeparatedShadows() {
      return hasSeparatedGShadows;
    },
    hasHeightEncodedShadows() {
      return hasHeightEncodedGShadows;
    },
    getShadowSprite(size) {
      return rects.get(`shadow_${size}`) ?? fallback;
    },
    getDigitSprite(digit) {
      const clamped = Math.max(0, Math.min(9, Math.floor(digit)));
      return rects.get(`digit_${clamped}`) ?? fallback;
    },
    listSpriteRects() {
      const out: {
        key: string;
        pxX: number;
        pxY: number;
        pxW: number;
        pxH: number;
        worldW: number;
        worldH: number;
      }[] = [];
      for (const [key, r] of rects.entries()) {
        const isSepShadow = hasSeparateShadowAtlas && key.startsWith('gshadow_');
        const uw = isSepShadow ? shadowWidth : width;
        const uh = isSepShadow ? shadowHeight : height;
        out.push({
          key,
          pxX: Math.round(r.u0 * uw),
          pxY: Math.round(r.v0 * uh),
          pxW: Math.max(1, Math.round((r.u1 - r.u0) * uw)),
          pxH: Math.max(1, Math.round((r.v1 - r.v0) * uh)),
          worldW: r.w,
          worldH: r.h,
        });
      }
      return out;
    },
    getLoadInfo() {
      return loadInfo;
    },
    getPpvInfo() {
      return { atlasSize: width, manifestPpv, rectCount: rects.size, rectPpvs: Object.fromEntries(rectPpvs) };
    },
    /**
     * Load ONE unified Voxel Theme off-screen in a single pass and invoke onReady()
     * EXACTLY ONCE when 100% finished — zero AI image sheets and zero mid-game swapping.
     */
    loadNanoBananaSheets(
      onReady: () => void,
      themeId?: string,
      onProgress?: (progress: number, label?: string) => void,
      battleTheme: BattleThemeId = 'three_kingdoms',
      options?: {
        allowBake?: boolean;
        onError?: (reason: string) => void;
      },
    ) {
      if (loadStarted) return;
      loadStarted = true;
      const allowBake = Boolean(options?.allowBake);

      const PAD = 2;
      const maxX = width - PAD;
      const maxY = utilY - PAD;
      const shelves: { y: number; h: number; cx: number }[] = [];
      let nextShelfY = PAD;

      const allocRect = (rw: number, rh: number): { x: number; y: number } | null => {
        let best: { y: number; h: number; cx: number } | null = null;
        for (const s of shelves) {
          if (s.cx + rw <= maxX && rh <= s.h && (!best || s.h - rh < best.h - rh)) {
            best = s;
          }
        }
        if (best) {
          const x = best.cx;
          best.cx += rw + PAD;
          return { x, y: best.y };
        }
        if (nextShelfY + rh > maxY) return null;
        const y = nextShelfY;
        shelves.push({ y, h: rh, cx: PAD + rw + PAD });
        nextShelfY += rh + PAD;
        return { x: PAD, y };
      };

      const applyPrebakedAtlas = async (
        manUrl: string,
        pngUrl: string,
        expectedAssetsUpdatedAt?: number,
        expectedEntriesHash?: string,
        expectedBakeSettings?: VoxelBakeSettings,
        shadowUrl?: string,
      ): Promise<{ ok: boolean; reason?: string; staleReason?: string }> => {
        try {
          const res = await fetch(manUrl, { cache: 'no-store' });
          if (!res.ok) return { ok: false, reason: 'missing' };
          const man = (await res.json()) as {
            schemaVersion?: number;
            shadowHeightEncoding?: string;
            shadowImage?: string;
            shadowWidth?: number;
            shadowHeight?: number;
            size?: number;
            ppv?: number;
            themeUpdatedAt?: number;
            assetsUpdatedAt?: number;
            entriesHash?: string;
            bakeSettings?: Partial<VoxelBakeSettings>;
            rects?: Record<string, { x: number; y: number; w: number; h: number; anchorX: number; anchorY: number; ppv?: number }>;
          };
          manifestPpv = typeof man.ppv === 'number' ? man.ppv : null;
          if (!man?.rects || Object.keys(man.rects).length === 0 || (man.size ?? 0) > width) {
            return { ok: false, reason: 'missing' };
          }
          let staleReason: string | undefined;
          if (man.schemaVersion !== 10) {
            staleReason = 'outdated_schema';
          } else if (Object.keys(man.rects).length < 500) {
            staleReason = 'incomplete';
          } else if (typeof man.entriesHash === 'string' && man.entriesHash.length > 0 && expectedEntriesHash) {
            if (man.entriesHash !== expectedEntriesHash) {
              staleReason = 'theme_modified';
            }
          } else {
            const atlasStamp = man.assetsUpdatedAt ?? man.themeUpdatedAt;
            if (expectedAssetsUpdatedAt !== undefined && expectedAssetsUpdatedAt > 0 && atlasStamp !== expectedAssetsUpdatedAt) {
              staleReason = 'theme_modified';
            }
          }
          if (!staleReason && expectedBakeSettings && !bakeSettingsEqual(man.bakeSettings, expectedBakeSettings)) {
            staleReason = 'bake_settings_changed';
          }
          if (man.shadowHeightEncoding === 'rgb_z_v1') {
            hasHeightEncodedGShadows = true;
          }
          // Diag: tampilkan atlas yang benar-benar dimuat game (bandingkan dengan
          // log [bake-single] di console setelah bake 1 aset).
          const manRec = man as unknown as { assetsUpdatedAt?: number; entriesHash?: string };
          const treeRects = Object.entries(man.rects ?? {})
            .filter(([k]) => /^tree_(hi\d|\d+)(_0|_breached)?$/.test(k))
            .slice(0, 8)
            .map(([k, r]) => `${k}@${r.x},${r.y},${r.w}x${r.h}`);
          console.info(
            `[atlas] prebaked tema=${themeId ?? 'active'} rects=${Object.keys(man.rects).length} assetsUpdatedAt=${manRec.assetsUpdatedAt ?? '-'} themeUpdatedAt=${man.themeUpdatedAt ?? '-'} entriesHash=${manRec.entriesHash ?? '-'} stale=${staleReason ?? 'no'} treeRects=${treeRects.join(' ')}`,
          );
          // Launch build menyimpan atlas sebagai .webp; coba ekstensi pasangannya
          // bila URL utama gagal (server/dev tetap pakai .png).
          const loadAtlasImage = (url: string): Promise<HTMLImageElement> =>
            new Promise((resolve, reject) => {
              const im = new Image();
              let triedAlt = false;
              im.onload = () => resolve(im);
              im.onerror = () => {
                if (triedAlt) {
                  reject(new Error(`atlas image failed: ${url}`));
                  return;
                }
                triedAlt = true;
                if (/\.webp$/i.test(url)) im.src = url.replace(/\.webp$/i, '.png');
                else if (/\.png$/i.test(url)) im.src = url.replace(/\.png$/i, '.webp');
                else reject(new Error(`atlas image failed: ${url}`));
              };
              im.src = url;
            });
          const img = await loadAtlasImage(pngUrl);
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(img, 0, 0);
          // Atlas bayangan terpisah (gl.R8): hanya bila manifest menandai
          // shadowImage dan file bayangan berhasil dimuat. Kalau tidak, fallback
          // perilaku lama (gshadow_* dibaca dari atlas.webp).
          let shadowImg: HTMLImageElement | null = null;
          if (man.shadowImage && shadowUrl) {
            try {
              shadowImg = await loadAtlasImage(shadowUrl);
            } catch {
              shadowImg = null;
            }
          }
          let maxShadowBottom = 0;
          if (shadowImg) {
            const sw = Math.max(1, shadowImg.naturalWidth || shadowImg.width || man.shadowWidth || 1);
            const sh = Math.max(1, shadowImg.naturalHeight || shadowImg.height || man.shadowHeight || 1);
            if (!shadowCanvas) shadowCanvas = document.createElement('canvas');
            shadowCanvas.width = sw;
            shadowCanvas.height = sh;
            shadowCtx = shadowCanvas.getContext('2d', { willReadFrequently: true });
            if (shadowCtx) {
              shadowCtx.imageSmoothingEnabled = false;
              shadowCtx.drawImage(shadowImg, 0, 0, sw, sh);
            }
            shadowWidth = sw;
            shadowHeight = sh;
            hasSeparateShadowAtlas = true;
            atlasObj.shadowVersion += 1;
          } else {
            hasSeparateShadowAtlas = false;
            shadowCanvas = null;
            shadowCtx = null;
            shadowWidth = width;
            shadowHeight = height;
          }
          let maxBottom = 0;
          for (const [key, r] of Object.entries(man.rects)) {
            const isSepShadow = hasSeparateShadowAtlas && key.startsWith('gshadow_');
            if (isSepShadow) {
              maxShadowBottom = Math.max(maxShadowBottom, r.y + r.h);
            } else {
              maxBottom = Math.max(maxBottom, r.y + r.h);
            }
            // Buildings and separated ground shadows may be baked at lower ppv; keep exact world scale.
            const effPpv = r.ppv || man.ppv || 1;
            const worldScale = WORLD_RENDER_PPV / effPpv;
            registerRect(
              key,
              r.x,
              r.y,
              r.w,
              r.h,
              r.w * worldScale,
              r.h * worldScale,
              r.anchorX,
              r.anchorY,
              r.ppv,
            );
          }
          if (maxBottom > 0) {
            shelves.length = 0;
            nextShelfY = maxBottom + PAD;
          }
          shadowShelves = [];
          shadowNextShelfY = maxShadowBottom > 0 ? maxShadowBottom + PAD : PAD;
          return { ok: true, ...(staleReason ? { staleReason } : {}) };
        } catch {
          return { ok: false, reason: 'missing' };
        }
      };

      const applyVoxelEntry = (
        entry: VoxelLibraryEntry,
        source: CanvasImageSource,
        extraFrames?: MappedGameFrame[],
        // Texel atlas per voxel untuk entry ini = slider ppv kategorinya.
        atlasPpv: number = VOXEL_ATLAS_PPV,
      ): void => {
        // New rects may add/extend `_f` frame families — drop probe caches.
        frameCountCache.clear();
        unitSpriteCache.clear();
        const resolvedSlot = resolveGameSlot(entry.gameSlot, entry.registryId);
        const mapped =
          resolvedSlot && entry.manifest?.frames?.length
            ? mapFramesToGameKeys(entry.manifest.frames as BakeManifestFrame[], resolvedSlot)
            : [];
        const allMapped = extraFrames && extraFrames.length ? [...mapped, ...extraFrames] : mapped;
        if (!allMapped.length) return;
        const srcPpv = entry.manifest?.pxPerVoxel ?? 1;
        // texScale menaikkan sheet ke atlasPpv texel/voxel; worldScale membagi
        // kembali dengan atlasPpv — ukuran DUNIA tetap identik, hanya texel 2x.
        const texScale = atlasPpv / srcPpv;
        const worldScale = WORLD_RENDER_PPV / atlasPpv;

        const uniqueVariants = new Map<
          string,
          {
            frame: BakeManifestFrame;
            flipX?: boolean;
            dw: number;
            dh: number;
            ax: number;
            ay: number;
            src?: CanvasImageSource;
            destKeys: string[];
          }
        >();

        for (const m of allMapped) {
          const variantKey = `${m.srcKey}|${m.flipX ? 'f' : 'n'}|${m.scale ?? 1}`;
          let uv = uniqueVariants.get(variantKey);
          if (!uv) {
            const img = m.src ?? source;
            const trimmed = trimCanvasFrameRect(img, m.frame, 2);
            const cropFrame: BakeManifestFrame = {
              ...m.frame,
              x: m.frame.x + trimmed.lx0,
              y: m.frame.y + trimmed.ly0,
              w: trimmed.tw,
              h: trimmed.th,
              anchorX: trimmed.anchorX,
              anchorY: trimmed.anchorY,
            };
            const s = texScale * (m.scale ?? 1);
            const dw = Math.max(1, Math.round(cropFrame.w * s));
            const dh = Math.max(1, Math.round(cropFrame.h * s));
            const ax = m.flipX ? Math.round((1 - cropFrame.anchorX) * 10000) / 10000 : cropFrame.anchorX;
            uv = {
              frame: cropFrame,
              flipX: m.flipX,
              dw,
              dh,
              ax,
              ay: cropFrame.anchorY,
              src: m.src,
              destKeys: [],
            };
            uniqueVariants.set(variantKey, uv);
          }
          uv.destKeys.push(m.destKey);
        }

        const sorted = Array.from(uniqueVariants.values()).sort((a, b) => (b.dh - a.dh) || (b.dw - a.dw));
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        for (const item of sorted) {
          const slot = allocRect(item.dw, item.dh);
          if (!slot) {
            console.warn(`[voxel-atlas] "${entry.name}" tidak muat di atlas ${width}×${height}.`);
            continue;
          }
          const img = item.src ?? source;
          if (item.flipX) {
            ctx.save();
            ctx.translate(slot.x + item.dw, slot.y);
            ctx.scale(-1, 1);
            ctx.drawImage(img, item.frame.x, item.frame.y, item.frame.w, item.frame.h, 0, 0, item.dw, item.dh);
            ctx.restore();
          } else {
            ctx.drawImage(img, item.frame.x, item.frame.y, item.frame.w, item.frame.h, slot.x, slot.y, item.dw, item.dh);
          }
          for (const dk of item.destKeys) {
            registerRect(
              dk,
              slot.x,
              slot.y,
              item.dw,
              item.dh,
              item.dw * worldScale,
              item.dh * worldScale,
              item.ax,
              item.ay,
              atlasPpv,
            );
          }
        }
      };

      const allocShadowRect = (rw: number, rh: number): { x: number; y: number } | null => {
        const maxX = shadowWidth - PAD;
        const maxY = shadowHeight - PAD;
        let best: { y: number; h: number; cx: number } | null = null;
        for (const s of shadowShelves) {
          if (s.cx + rw <= maxX && rh <= s.h && (!best || s.h - rh < best.h - rh)) best = s;
        }
        if (best) {
          const x = best.cx;
          best.cx += rw + PAD;
          return { x, y: best.y };
        }
        if (shadowNextShelfY + rh > maxY) return null;
        const y = shadowNextShelfY;
        shadowShelves.push({ y, h: rh, cx: PAD + rw + PAD });
        shadowNextShelfY += rh + PAD;
        return { x: PAD, y };
      };

      const ensureShadowCanvas = (): CanvasRenderingContext2D | null => {
        if (!shadowCanvas) {
          shadowCanvas = document.createElement('canvas');
          shadowCanvas.width = ATLAS_SIZE;
          shadowCanvas.height = ATLAS_SIZE;
          shadowCtx = shadowCanvas.getContext('2d', { willReadFrequently: true });
          if (shadowCtx) {
            shadowCtx.imageSmoothingEnabled = false;
            shadowCtx.fillStyle = '#000';
            shadowCtx.fillRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);
          }
          shadowWidth = ATLAS_SIZE;
          shadowHeight = ATLAS_SIZE;
          shadowShelves = [];
          shadowNextShelfY = PAD;
        }
        if (!hasSeparateShadowAtlas) {
          hasSeparateShadowAtlas = true;
          atlasObj.shadowVersion += 1;
        }
        return shadowCtx;
      };

      let shadowScratchCanvas: HTMLCanvasElement | null = null;
      const encodeShadowFrame = (src: CanvasImageSource, frame: BakeManifestFrame, dw: number, dh: number): HTMLCanvasElement | null => {
        if (!shadowScratchCanvas) shadowScratchCanvas = document.createElement('canvas');
        shadowScratchCanvas.width = dw;
        shadowScratchCanvas.height = dh;
        const sc = shadowScratchCanvas.getContext('2d', { willReadFrequently: true });
        if (!sc) return null;
        sc.imageSmoothingEnabled = false;
        sc.clearRect(0, 0, dw, dh);
        sc.drawImage(src, frame.x, frame.y, frame.w, frame.h, 0, 0, dw, dh);
        const img = sc.getImageData(0, 0, dw, dh);
        const d = img.data;
        for (let i = 0; i < d.length; i += 4) {
          const amt = d[i + 3] < 2 ? 0 : d[i];
          d[i] = amt;
          d[i + 1] = amt;
          d[i + 2] = amt;
          d[i + 3] = 255;
        }
        sc.putImageData(img, 0, 0);
        return shadowScratchCanvas;
      };

      const applyShadowEntry = (
        mapped: MappedGameFrame[],
        source: CanvasImageSource,
        shadowPpv: number,
      ): void => {
        if (!mapped.length) return;
        const safePpv = Math.max(0.15, shadowPpv);
        const worldScale = WORLD_RENDER_PPV / safePpv;
        const unique = new Map<string, { frame: BakeManifestFrame; dw: number; dh: number; ax: number; ay: number; destKeys: string[] }>();
        for (const m of mapped) {
          const variantKey = `${m.srcKey}|${m.scale ?? 1}`;
          let uv = unique.get(variantKey);
          if (!uv) {
            const trimmed = trimCanvasFrameRect(source, m.frame, 2);
            const cropFrame: BakeManifestFrame = {
              ...m.frame,
              x: m.frame.x + trimmed.lx0,
              y: m.frame.y + trimmed.ly0,
              w: trimmed.tw,
              h: trimmed.th,
              anchorX: trimmed.anchorX,
              anchorY: trimmed.anchorY,
            };
            const sc = m.scale ?? 1;
            uv = {
              frame: cropFrame,
              dw: Math.max(1, Math.round(cropFrame.w * sc)),
              dh: Math.max(1, Math.round(cropFrame.h * sc)),
              ax: cropFrame.anchorX,
              ay: cropFrame.anchorY,
              destKeys: [],
            };
            unique.set(variantKey, uv);
          }
          uv.destKeys.push(m.destKey);
        }
        const sorted = Array.from(unique.values()).sort((a, b) => (b.dh - a.dh) || (b.dw - a.dw));
        // Tema lama yang gshadow_*-nya ada di atlas warna (tanpa shadow.webp)
        // tetap memakai jalur lama supaya UV-nya tidak tercampur dua kanvas.
        const useSeparateShadow = !hasSeparatedGShadows || hasSeparateShadowAtlas;
        const sctx = useSeparateShadow ? ensureShadowCanvas() : null;
        ctx.imageSmoothingEnabled = false;
        if (sctx) sctx.imageSmoothingEnabled = false;
        let drewShadow = false;
        for (const item of sorted) {
          const slot = useSeparateShadow ? allocShadowRect(item.dw, item.dh) : allocRect(item.dw, item.dh);
          if (!slot) {
            console.warn(`[voxel-atlas] shadow "${item.destKeys[0]}" tidak muat di atlas ${width}×${height}.`);
            continue;
          }
          if (useSeparateShadow) {
            const enc = sctx ? encodeShadowFrame(source, item.frame, item.dw, item.dh) : null;
            if (!sctx || !enc) continue;
            sctx.drawImage(enc, 0, 0, item.dw, item.dh, slot.x, slot.y, item.dw, item.dh);
            drewShadow = true;
          } else {
            ctx.drawImage(source, item.frame.x, item.frame.y, item.frame.w, item.frame.h, slot.x, slot.y, item.dw, item.dh);
          }
          for (const dk of item.destKeys) {
            registerRect(
              dk,
              slot.x,
              slot.y,
              item.dw,
              item.dh,
              item.dw * worldScale,
              item.dh * worldScale,
              item.ax,
              item.ay,
              safePpv,
            );
          }
        }
        if (useSeparateShadow && drewShadow) atlasObj.shadowVersion += 1;
      };

      void (async () => {
        try {
          const report = (p: number, label?: string) => {
            try { onProgress?.(Math.max(0, Math.min(1, p)), label); } catch { /* user callback must never break the bake */ }
          };
          report(0.01, 'check');
          let activeThemeId = !themeId || themeId === 'default' ? 'kerajaan_nobunaga' : themeId;
          let themeUpdatedAt = 0;
          let themeAssetsUpdatedAt = 0;
          let themeEntriesHash: string | undefined;
          let serverEntries: VoxelLibraryEntry[] = [];
          let themeBakeSettings: VoxelBakeSettings = normalizeVoxelBakeSettings(readLocalThemeBakeSettings(activeThemeId));
          let themePtSettings: VoxelPTBakeSettings = normalizeVoxelPTBakeSettings(
            readLocalThemePTSettings(activeThemeId) ?? readLocalPTBakeSettings(),
          );
          let themeTerrainPalette: ThemeTerrainPalette | undefined = readLocalThemeTerrainPalette(activeThemeId);
          const paletteCacheTag = (): string => {
            const pal = themeTerrainPalette;
            if (!pal) return 'tpal0';
            const keys = ['soilDry', 'soilRich', 'grassPrimary', 'grassSecondary', 'roadDirt', 'stonePaver', 'cliffStone', 'waterShallow', 'waterDeep', 'hazeDay'] as const;
            let h = 5381;
            for (const k of keys) {
              const v = typeof pal[k] === 'string' ? String(pal[k]).toLowerCase() : '';
              h = ((h << 5) + h + v.charCodeAt(0) + v.charCodeAt(1) + v.charCodeAt(2) + v.charCodeAt(3)) >>> 0;
            }
            return `tpal${h.toString(36)}`;
          };
          type ThemePayload = {
            activeThemeId?: string;
            theme?: {
              id?: string;
              updatedAt?: number;
              assetsUpdatedAt?: number;
              entriesHash?: string;
              entries?: VoxelLibraryEntry[];
              bakeSettings?: Partial<VoxelBakeSettings>;
              ptBakeSettings?: Partial<VoxelPTBakeSettings>;
              terrainPalette?: ThemeTerrainPalette;
              textConfig?: { bakeSettings?: Partial<VoxelBakeSettings>; ptBakeSettings?: Partial<VoxelPTBakeSettings> };
            };
            id?: string;
            updatedAt?: number;
            assetsUpdatedAt?: number;
            entriesHash?: string;
            entries?: VoxelLibraryEntry[];
            bakeSettings?: Partial<VoxelBakeSettings>;
            ptBakeSettings?: Partial<VoxelPTBakeSettings>;
            terrainPalette?: ThemeTerrainPalette;
            textConfig?: { bakeSettings?: Partial<VoxelBakeSettings>; ptBakeSettings?: Partial<VoxelPTBakeSettings> };
          };
          const applyThemePayload = (data: ThemePayload): void => {
            const payload = data.theme ?? data;
            activeThemeId = data.activeThemeId ?? payload.id ?? activeThemeId;
            themeUpdatedAt = typeof payload.updatedAt === 'number' ? payload.updatedAt : 0;
            // Stamp aset VISUAL saja (bukan updatedAt — naik tiap simpan stats/
            // balance). 0 = stamp belum pernah dipin → cek stamp dilewati, status
            // tetap dijaga oleh entriesHash (visual) & bake/pt settings.
            themeAssetsUpdatedAt =
              typeof payload.assetsUpdatedAt === 'number' ? payload.assetsUpdatedAt : 0;
            themeEntriesHash = typeof payload.entriesHash === 'string' ? payload.entriesHash : undefined;
            if (Array.isArray(payload.entries)) serverEntries = payload.entries;
            const serverBake = payload.bakeSettings ?? payload.textConfig?.bakeSettings;
            // TEMA MENANG (Ryan 20 Des 2026): field yang ada di JSON tema dipakai,
            // localStorage hanya mengisi field yang belum ada di tema (tema lama
            // tanpa ppv*). Dulu local menang penuh saat allowBake — PC lain yang
            // local-nya masih default menimpa slider custom dari tema.
            const localBakeForMerge = readLocalThemeBakeSettings(activeThemeId);
            themeBakeSettings = normalizeVoxelBakeSettings(
              localBakeForMerge ? { ...localBakeForMerge, ...(serverBake ?? {}) } : serverBake,
            );
            const serverPt = payload.ptBakeSettings ?? payload.textConfig?.ptBakeSettings;
            themePtSettings = normalizeVoxelPTBakeSettings(
              allowBake
                ? (readLocalThemePTSettings(activeThemeId) ?? serverPt ?? readLocalPTBakeSettings())
                : (serverPt ?? readLocalThemePTSettings(activeThemeId) ?? readLocalPTBakeSettings()),
            );
            themeTerrainPalette = allowBake
              ? (readLocalThemeTerrainPalette(activeThemeId) ?? payload.terrainPalette)
              : (payload.terrainPalette ?? readLocalThemeTerrainPalette(activeThemeId));
          };
          try {
            const url = themeId
              ? `/api/voxel-themes/${encodeURIComponent(activeThemeId)}`
              : '/api/voxel-themes/active';
            const res = await fetch(url, { cache: 'no-store' });
            if (res.ok) {
              applyThemePayload(hydrateV4ThemeData((await res.json()) as VoxelThemeData) as unknown as ThemePayload);
            } else {
              throw new Error(`HTTP ${res.status}`);
            }
          } catch {
            // Static offline hosting fallback: bundled theme file next to index.html,
            // or baked atlas JSON only (launch build has no master theme JSON).
            try {
              const res = await fetch(staticThemeUrl(`${activeThemeId}.json`), { cache: 'no-store' });
              if (res.ok) {
                applyThemePayload(hydrateV4ThemeData((await res.json()) as VoxelThemeData) as unknown as ThemePayload);
              } else {
                const atlasRes = await fetch(staticThemeUrl(`${activeThemeId}.atlas.json`), { cache: 'no-store' });
                if (atlasRes.ok) {
                  const man = (await atlasRes.json()) as Parameters<typeof themeDataFromAtlasManifest>[1];
                  applyThemePayload(themeDataFromAtlasManifest(activeThemeId, man) as unknown as ThemePayload);
                }
              }
            } catch {
              // No static theme either: continue with builtin bake.
            }
          }

          const isMarsBattle = battleTheme === 'wars_on_mars';
          const isGrandKingdomBattle = battleTheme === 'grand_kingdom';

          const bakeVoxelBannerFrames = () => {
            const bannerCh = buildVoxelBanner(isMarsBattle);
            const baked = bakeSpritesheetNative(bannerCh, {
              angles: [0],
              anims: ['rest'],
              framesPerClip: 4,
              pxPerVoxel: BAKE_PPV_DEFAULT,
              groundShadow: false,
              bakeSettings: themeBakeSettings,
            });
            const texScale = VOXEL_ATLAS_PPV / (baked.manifest.pxPerVoxel || 1);
            const worldScale = WORLD_RENDER_PPV / VOXEL_ATLAS_PPV;
            for (let fi = 0; fi < baked.manifest.frames.length; fi++) {
              const fr = baked.manifest.frames[fi];
              const dw = Math.max(1, Math.round(fr.w * texScale));
              const dh = Math.max(1, Math.round(fr.h * texScale));
              const slot = allocRect(dw, dh);
              if (!slot) break;
              ctx.drawImage(baked.canvas, fr.x, fr.y, fr.w, fr.h, slot.x, slot.y, dw, dh);
              registerRect(
                `banner_voxel_${fi}`,
                slot.x,
                slot.y,
                dw,
                dh,
                dw * worldScale,
                dh * worldScale,
                fr.anchorX,
                fr.anchorY,
              );
            }
          };

          const ptSettings = themePtSettings;
          const ptRenderer = ptSettings.renderer === 'webgl2' ? getSharedPTRenderer() : null;
          // ptMeshQuality masuk tag cache: ganti kualitas compile harus cache-miss
          // (dulu buta kualitas — 'Lowest' bisa dilayari sheet halus sisa 'Asli').
          const ptTag = `${ptRenderer ? 'pt' : 'noshad'}|q${ptSettings.ptMeshQuality ?? 'full'}|${paletteCacheTag()}`;

          // Fase 1b (26 Des): voxelisasi HANCUR mengikuti `ruinVoxelPpv`
          // (0.5 -> 20cm, 0.3 -> 30cm) lalu di-upsample balik ke grid 10cm
          // (getOrVoxelizeV4ForCollapse) — ukuran dunia tetap benar (fix 23 Des
          // tetap terjaga: dulu grid kasar TANPA upsample membuat reruntuhan
          // ~3.3× lebih kecil). Slider `ruinVoxelPpv` juga tetap mengatur
          // resolusi COMPUTE grid runtuh (36..112 sel) di collapseVoxelCharacter.
          const resolveRubbleCollapseSrc = async (
            character: NonNullable<VoxelLibraryEntry['character']>,
          ): Promise<NonNullable<VoxelLibraryEntry['character']>> => {
            const rawV4 = (character as VoxelCharacter & { __v4?: Record<string, unknown> }).__v4;
            if (!rawV4) return character;
            return (await getOrVoxelizeV4ForCollapse(rawV4, themeBakeSettings)) ?? character;
          };

          const buildBreachedMappedFrames = async (
            character: NonNullable<VoxelLibraryEntry['character']>,
            slot: NonNullable<VoxelLibraryEntry['gameSlot']>,
            regId: string,
            angles: number[],
            ppv: number,
            cacheKeyBase?: string,
          ): Promise<{ frames: MappedGameFrame[]; canvas: HTMLCanvasElement; manifest: BakeResult['manifest'] }> => {
            const isStruct = slot.kind === 'structure';
            const slotId = 'id' in slot ? slot.id : regId;
            const cacheId = cacheKeyBase ? `${cacheKeyBase}|breached|${ppv}` : null;
            let baked = cacheId ? voxBakeCache.get(cacheId) : undefined;
            if (!baked) {
              const collapsed = collapseVoxelCharacter(await resolveRubbleCollapseSrc(character), {
                kind: getCollapseKindForRegistryId(regId),
                bakeSettings: themeBakeSettings,
              });
              const bakeOpts = {
                angles: angles.length ? angles : [0, 2, 4, 6],
                anims: ['rest'],
                framesPerClip: 1,
                // Reruntuhan selalu 1 frame, abaikan clip.frames aset hidup.
                clipFrames: { rest: 1 },
                pxPerVoxel: ppv,
                groundShadow: false,
                groundShadowMode: 'none' as const,
                bakeSettings: themeBakeSettings,
                ptSettings,
                terrainPalette: themeTerrainPalette,
              };
              baked = ptRenderer
                ? await bakeSpritesheetNativePT(collapsed, bakeOpts, ptRenderer)
                : bakeSpritesheetNative(collapsed, bakeOpts);
              if (cacheId) voxBakeCache.set(cacheId, baked);
            }
            const tagPrefix = isStruct ? 'ruin' : slot.kind === 'tree' ? 'rubble' : 'wreck';
            const frames = mapFramesToGameKeys(baked.manifest.frames, slot).map((m) => {
              const uniqueKey = `${tagPrefix}_${slotId}_${m.frame.angle8 ?? m.frame.angle}`;
              return {
                ...m,
                srcKey: uniqueKey,
                destKey: isStruct
                  ? m.destKey.replace(/_0$/, '_breached')
                  : slot.kind === 'tree'
                    ? m.destKey.replace(/_\d+$/, '_breached')
                    : m.destKey.replace(/_(rest|move|attack)_\d+$/, '_breached'),
                frame: { ...m.frame, key: uniqueKey },
                src: baked!.canvas,
              } as MappedGameFrame;
            });
            // Ryan 23 Des: slot pohon varian 4..5 — fallback 1 rect statis
            // `tree_hi<v>_breached` (prefiks hi, Ryan 27 Des: tree_<v>_breached
            // untuk v>=4 bentrok dengan grid alias flip varian 0..3).
            if (slot.kind === 'tree' && frames.length === 0 && baked.manifest.frames.length) {
              const restFrames = baked.manifest.frames.filter((f) => f.anim === 'rest');
              const pick = restFrames[0] ?? baked.manifest.frames[0];
              frames.push({
                srcKey: pick.key,
                destKey: slot.variant >= 4 ? `tree_hi${slot.variant}_breached` : `tree_${slot.variant}_breached`,
                frame: pick,
                flipX: false,
                scale: 0.85,
                src: baked.canvas,
              } as MappedGameFrame);
            }
            return { frames, canvas: baked.canvas, manifest: baked.manifest };
          };

          const buildBreachedGroundShadow = async (
            character: NonNullable<VoxelLibraryEntry['character']>,
            slot: NonNullable<VoxelLibraryEntry['gameSlot']>,
            regId: string,
            angles: number[],
            shPpv: number,
            cacheKeyBase?: string,
          ): Promise<{ mapped: MappedGameFrame[]; canvas: HTMLCanvasElement } | null> => {
            if (slot.kind === 'structure' && (slot.id === 'bridge' || slot.id === 'rice_paddy')) return null;
            const shTag = ptRenderer ? `${ptSettings.gshadowPT !== false ? 'pt|gshadow27' : 'pt|gshadow2'}|rubble|${paletteCacheTag()}|${shPpv}` : `gshadow2|rubble|${shPpv}`;
            const cacheId = cacheKeyBase ? `${cacheKeyBase}|${shTag}` : null;
            let shBaked = cacheId ? voxBakeCache.get(cacheId) : undefined;
            if (!shBaked) {
              const collapsed = collapseVoxelCharacter(await resolveRubbleCollapseSrc(character), {
                kind: getCollapseKindForRegistryId(regId),
                bakeSettings: themeBakeSettings,
              });
              const targetAngles = angles.length ? angles : [0, 2, 4, 6];
              shBaked = ptRenderer
                ? await bakeSpritesheetNativePT(
                    collapsed,
                    {
                      angles: targetAngles,
                      anims: ['rest'],
                      framesPerClip: 1,
                      clipFrames: { rest: 1 },
                      pxPerVoxel: shPpv,
                      groundShadow: true,
                      groundShadowMode: 'shadowOnly',
                      bakeSettings: themeBakeSettings,
                      ptSettings,
                      terrainPalette: themeTerrainPalette,
                    },
                    ptRenderer,
                  )
                : bakeGroundShadowSheet(collapsed, {
                    angles: targetAngles,
                    pxPerVoxel: shPpv,
                    bakeSettings: themeBakeSettings,
                    // Data tinggi bayangan hanya untuk bangunan & pohon (Ryan 19 Des).
                    encodeShadowHeight: slot.kind === 'structure' || slot.kind === 'tree',
                  });
              if (cacheId) voxBakeCache.set(cacheId, shBaked);
            }
            const mapped = mapShadowFramesToGameKeys(shBaked.manifest.frames, slot, true);
            return mapped.length > 0 ? { mapped, canvas: shBaked.canvas } : null;
          };

          const backfillMissingBreachedSprites = async (forceAll = false) => {
            const entryByReg = new Map<string, VoxelLibraryEntry>();
            for (const e of serverEntries) {
              const cid = resolveRegistryId(e?.registryId);
              if (cid && e.character && !entryByReg.has(cid)) entryByReg.set(cid, e);
            }
            for (const def of VOXEL_ASSET_REGISTRY) {
              // Ryan 23 Des: slot pohon ({kind:'tree',variant}) ikut backfill runtuh
              if (!('id' in def.gameSlot) && def.gameSlot.kind !== 'tree') continue;
              const isStruct = def.gameSlot.kind === 'structure';
              const isArtillery = def.id === 'siege.heavy_artillery' || def.id === 'siege.direct_artillery';
              if (!isStruct && !isArtillery && def.gameSlot.kind !== 'tree') continue;
              const probeKey = def.gameSlot.kind === 'tree'
                ? `tree_${def.gameSlot.variant}_breached`
                : def.gameSlot.kind === 'structure'
                  ? `struct_${def.gameSlot.id}_0_breached`
                  : `${def.gameSlot.id}_0_breached`;
              const needsShadow = !(
                def.gameSlot.kind === 'structure' &&
                (def.gameSlot.id === 'bridge' || def.gameSlot.id === 'rice_paddy')
              );
              const shadowProbeKey = def.gameSlot.kind === 'tree'
                ? `gshadow_tree_${def.gameSlot.variant}_breached`
                : def.gameSlot.kind === 'structure'
                  ? `gshadow_struct_${def.gameSlot.id}_0_breached`
                  : `gshadow_unit_${def.gameSlot.id}_0_breached`;
              const missingSprite = forceAll || !rects.has(probeKey);
              const missingShadow = needsShadow && (forceAll || !rects.has(shadowProbeKey));
              if (!missingSprite && !missingShadow) continue;
              const custom = !isMarsBattle ? entryByReg.get(def.id)?.character : undefined;
              const ch = custom ?? (isMarsBattle ? buildMarsAssetById(def.id) : buildAssetById(def.id));
              if (!ch) continue;
              if (missingSprite) {
                // Reruntuhan pakai ppv slider kategori yang sama (Karakter/Bangunan).
                // Output reruntuhan = resolusi bake (ppv kategori) × resolusi runtuh.
                const breachTargetPpv = atlasPpvForSlot(themeBakeSettings, def.gameSlot, def.kind) * themeBakeSettings.ruinVoxelPpv;
                const { frames, canvas: rubbleCanvas, manifest: rubbleManifest } = await buildBreachedMappedFrames(
                  ch,
                  def.gameSlot,
                  def.id,
                  def.defaultDir8,
                  BAKE_PPV_DEFAULT * breachTargetPpv,
                );
                if (frames.length > 0) {
                  applyVoxelEntry(
                    {
                      id: `breached_${def.id}`,
                      name: `${def.label.en} (Reruntuhan)`,
                      at: 0,
                      character: ch,
                      registryId: def.id,
                      gameSlot: def.gameSlot,
                      assetKind: 'prop',
                      manifest: { ...rubbleManifest, frames: [] },
                    },
                    rubbleCanvas,
                    frames,
                    breachTargetPpv,
                  );
                }
              }
              if (missingShadow) {
                const shPpv = themeBakeSettings.ppvShadow; // SATU nilai slider Bayangan
                const shRes = await buildBreachedGroundShadow(
                  ch,
                  def.gameSlot,
                  def.id,
                  def.defaultDir8,
                  shPpv,
                );
                if (shRes) {
                  applyShadowEntry(shRes.mapped, shRes.canvas, shPpv);
                }
              }
            }
          };

          // 1) Try pre-baked single-file atlas saved on server for this theme
          {
            const serverPrebaked = await applyPrebakedAtlas(
              `/api/voxel-themes/${encodeURIComponent(activeThemeId)}/atlas.json`,
              `/api/voxel-themes/${encodeURIComponent(activeThemeId)}/atlas.webp`,
              themeAssetsUpdatedAt,
              themeEntriesHash,
              themeBakeSettings,
              `/api/voxel-themes/${encodeURIComponent(activeThemeId)}/shadow.webp`,
            );
            if (serverPrebaked.ok) {
              loadInfo = {
                themeId: activeThemeId,
                serverEntries: serverEntries.length,
                source: 'server_prebaked',
                ...(serverPrebaked.staleReason ? { staleReason: serverPrebaked.staleReason } : {}),
              };
              // Ryan 23 Des: atlas prebaked lama belum punya rect `tree_*_breached`
              // (pohon runtuh) — bake live on-demand supaya kehancuran pohon tetap
              // tampil tanpa harus bake ulang penuh.
              await backfillMissingBreachedSprites();
              bakeVoxelBannerFrames();
              atlasObj.version += 1;
              report(1, 'prebaked');
              onReady();
              return;
            }
            // 2) Static launch build: bundled pre-baked atlas next to index.html.
            const staticPrebaked = await applyPrebakedAtlas(
              staticThemeUrl(`${activeThemeId}.atlas.json`),
              staticThemeUrl(`${activeThemeId}.atlas.webp`),
              undefined,
              undefined,
              undefined,
              staticThemeUrl(`${activeThemeId}.shadow.webp`),
            );
            if (staticPrebaked.ok) {
              loadInfo = {
                themeId: activeThemeId,
                serverEntries: serverEntries.length,
                source: 'static_prebaked',
                ...(staticPrebaked.staleReason ? { staleReason: staticPrebaked.staleReason } : {}),
              };
              await backfillMissingBreachedSprites();
              bakeVoxelBannerFrames();
              atlasObj.version += 1;
              report(1, 'prebaked');
              onReady();
              return;
            }
          }

          if (!allowBake) {
            loadInfo = { themeId: activeThemeId, serverEntries: serverEntries.length, source: 'missing_atlas' };
            const reasonMsg = `File atlas tema "${activeThemeId}" belum ada di server. Silakan Bake terlebih dahulu di menu Tema & Benteng.`;
            if (options?.onError) {
              options.onError(reasonMsg);
              return;
            }
            atlasObj.version += 1;
            onReady();
            return;
          }

          // 3) Single-pass off-screen voxel bake of all registry slots
          const libVox = [...serverEntries].reverse().filter((e) => e?.gameSlot);
          const customIds = new Set(libVox.map((e) => e.registryId).filter(Boolean) as string[]);
          const allEntries: VoxelLibraryEntry[] = [...libVox];
          for (const def of VOXEL_ASSET_REGISTRY) {
            if (customIds.has(def.id)) continue;
            const ch = isMarsBattle ? buildMarsAssetById(def.id) : buildAssetById(def.id);
            if (ch) {
              allEntries.push({
                id: `builtin_${def.id}`,
                name: `${def.label.en} (${isMarsBattle ? 'Mars' : 'Default'})`,
                at: 0,
                character: ch,
                registryId: def.id,
                gameSlot: def.gameSlot,
                assetKind: def.kind === 'character' ? 'character' : 'prop',
              });
            }
          }

          const total = Math.max(1, allEntries.length);
          report(0.05, 'bake');

          for (let i = 0; i < allEntries.length; i++) {
            const entry = allEntries[i];
            if (
              entry.registryId === 'siege.ladder_crew' ||
              (entry.gameSlot?.kind === 'siege' && entry.gameSlot.id === 'ladder_crew')
            ) {
              report((i + 1) / total, entry.name);
              continue;
            }
            const canonicalRegId = resolveRegistryId(entry.registryId);
            const canonicalSlot = resolveGameSlot(entry.gameSlot, entry.registryId);
            const entryResolved = {
              ...entry,
              registryId: canonicalRegId ?? entry.registryId,
              gameSlot: canonicalSlot,
            };
            try {
              if (entry.sheetDataUrl && entry.manifest) {
                await new Promise<void>((resolve) => {
                  const voxImg = new Image();
                  voxImg.onload = () => {
                    applyVoxelEntry(entryResolved, voxImg);
                    resolve();
                  };
                  voxImg.onerror = () => resolve();
                  voxImg.src = entry.sheetDataUrl as string;
                });
              } else if (entry.character) {
                const def = canonicalRegId ? VOXEL_REGISTRY_BY_ID[canonicalRegId] : undefined;
                const angles = def?.defaultDir8 ?? [0, 2, 4, 6];
                // ppv dari slider tema per kategori (Bangunan/Flora/Karakter).
                // Bayangan (gshadow) TIDAK lewat sini — jalurnya sendiri di bawah.
                const targetPpv = canonicalSlot ? atlasPpvForSlot(themeBakeSettings, canonicalSlot, def?.kind) : VOXEL_ATLAS_PPV;
                const bakePpv = BAKE_PPV_DEFAULT * targetPpv;
                const anims = Object.keys(entry.character.animations ?? {});
                if (anims.length === 0) anims.push('rest');
                // Override frame per klip dari bakeSettings.clipFrames (`regId:anim`).
                // Hanya override aset ini yang masuk cache tag supaya aset lain
                // tetap cache-hit saat satu klip diubah.
                const clipOverride: Record<string, number> = {};
                if (canonicalRegId) {
                  for (const a of anims) {
                    const ov = themeBakeSettings.clipFrames?.[`${canonicalRegId}:${a}`];
                    if (typeof ov === 'number' && Number.isFinite(ov)) {
                      clipOverride[a] = Math.max(1, Math.min(8, Math.round(ov)));
                    } else if (typeof entry.character.animations?.[a]?.frames !== 'number') {
                      const defN = defaultClipFrameFor(def?.kind, canonicalRegId, a);
                      if (defN !== undefined) clipOverride[a] = defN;
                    }
                  }
                }
                const clipFramesTag = Object.keys(clipOverride).length
                  ? `|cf${Object.entries(clipOverride).map(([a, n]) => `${a}${n}`).join(',')}`
                  : '';
                const cacheKey = voxCacheKey(entryResolved, themeBakeSettings, `${ptTag}|ppv${targetPpv}${clipFramesTag}`);
                let baked = voxBakeCache.get(cacheKey);
                if (!baked) {
                  // Same frame budget as the theme atlas (voxel.ts AssetPrep), from
                  // the theme's bakeSettings frames* sliders. Only clips with real
                  // motion count — zero-motion stub rest stay static (1 frame).
                  const hasAnimatedClip = anims.some((a) => {
                    const clip = entry.character.animations?.[a];
                    if (!clip || (clip.duration ?? 0) <= 0.01) return false;
                    return Object.values(clip.tracks ?? {}).some((keys) =>
                      keys.some((k) => k[1]?.some((v) => Math.abs(v) > 0.01) || k[2]?.some((v) => Math.abs(v) > 0.01)),
                    );
                  });
                  const bakeOpts = {
                    angles,
                    anims,
                    framesPerClip:
                      def?.kind === 'character' || def?.kind === 'siege'
                        ? themeBakeSettings.framesUnit
                        : (canonicalRegId ?? '').startsWith('fauna.')
                          ? 2 // fauna: 2 frame langkah (frame 2 & 4 siklus 4 fase)
                          : def?.kind === 'tree'
                            ? themeBakeSettings.framesFlora
                            : hasAnimatedClip && def?.gameSlot?.kind === 'structure'
                              ? themeBakeSettings.framesStructure
                              : 1,
                    ...(Object.keys(clipOverride).length ? { clipFrames: clipOverride } : {}),
                    pxPerVoxel: bakePpv,
                    groundShadow: false,
                    groundShadowMode: 'none' as const,
                    bakeSettings: themeBakeSettings,
                    ptSettings,
                    terrainPalette: themeTerrainPalette,
                  };
                  baked = ptRenderer
                    ? await bakeSpritesheetNativePT(entry.character, bakeOpts, ptRenderer)
                    : bakeSpritesheetNative(entry.character, bakeOpts);
                  voxBakeCache.set(cacheKey, baked);
                }
                // Ruins: bake a collapsed rubble variant for structures/walls/artillery/trees
                // so breached objects render as debris (pohon runtuh — Ryan 23 Des).
                // Output reruntuhan = resolusi bake (ppv kategori) × resolusi runtuh.
                const extra: MappedGameFrame[] = [];
                let rubblePart: { frames: MappedGameFrame[]; canvas: HTMLCanvasElement; manifest: BakeResult['manifest'] } | null = null;
                if (
                  canonicalSlot &&
                  (canonicalSlot.kind === 'structure' ||
                    canonicalSlot.kind === 'tree' ||
                    (canonicalSlot.kind === 'siege' &&
                      (canonicalSlot.id === 'heavy_artillery' || canonicalSlot.id === 'direct_artillery')))
                ) {
                  const rubblePpv = targetPpv * themeBakeSettings.ruinVoxelPpv;
                  rubblePart = await buildBreachedMappedFrames(
                    entry.character,
                    canonicalSlot,
                    canonicalRegId ?? entry.registryId ?? '',
                    angles,
                    BAKE_PPV_DEFAULT * rubblePpv,
                    cacheKey,
                  );
                } else if (canonicalSlot?.kind === 'siege' && canonicalSlot.id === 'field_medic') {
                  for (const fr of baked.manifest.frames) {
                    if (fr.anim === 'death') {
                      extra.push({
                        srcKey: fr.key,
                        destKey: `field_medic_${fr.angle}_death_${fr.frame}`,
                        frame: fr,
                      });
                    }
                  }
                }
                applyVoxelEntry({ ...entryResolved, manifest: baked.manifest }, baked.canvas, extra, targetPpv);
                if (rubblePart && rubblePart.frames.length) {
                  const rubblePpv = targetPpv * themeBakeSettings.ruinVoxelPpv;
                  applyVoxelEntry(
                    { ...entryResolved, manifest: { ...rubblePart.manifest, frames: [] } },
                    rubblePart.canvas,
                    rubblePart.frames,
                    rubblePpv,
                  );
                }

                // Bake separated compact ground shadow sheet (1 rest frame per angle, lower ppv, no depth)
                // Use WebGL2 Path Tracer when enabled for soft penumbra & ambient occlusion shadows!
                if (canonicalSlot && !(canonicalRegId ?? '').startsWith('fx.')) {
                  const shPpv = themeBakeSettings.ppvShadow; // SATU nilai slider Bayangan
                  const shTag = ptRenderer ? `${ptSettings.gshadowPT !== false ? 'pt|gshadow27' : 'pt|gshadow2'}|${paletteCacheTag()}|${shPpv}` : `gshadow2|${shPpv}`;
                  const shCacheKey = voxCacheKey(entryResolved, themeBakeSettings, shTag);
                  let shBaked = voxBakeCache.get(shCacheKey);
                  if (!shBaked) {
                    shBaked = ptRenderer
                      ? await bakeSpritesheetNativePT(
                          entry.character,
                          {
                            angles,
                            anims: ['rest'],
                            framesPerClip: 1,
                            clipFrames: { rest: 1 },
                            pxPerVoxel: shPpv,
                            groundShadow: true,
                            groundShadowMode: 'shadowOnly',
                            bakeSettings: themeBakeSettings,
                            ptSettings,
                            terrainPalette: themeTerrainPalette,
                          },
                          ptRenderer,
                        )
                      : bakeGroundShadowSheet(entry.character, {
                          angles,
                          pxPerVoxel: shPpv,
                          bakeSettings: themeBakeSettings,
                          // Data tinggi bayangan hanya untuk bangunan & pohon (Ryan 19 Des).
                          encodeShadowHeight: canonicalSlot.kind === 'structure' || canonicalSlot.kind === 'tree',
                        });
                    voxBakeCache.set(shCacheKey, shBaked);
                  }
                  applyShadowEntry(
                    mapShadowFramesToGameKeys(shBaked.manifest.frames, canonicalSlot),
                    shBaked.canvas,
                    shPpv,
                  );
                  if (
                    canonicalSlot.kind === 'structure' ||
                    canonicalSlot.kind === 'tree' ||
                    (canonicalSlot.kind === 'siege' &&
                      (canonicalSlot.id === 'heavy_artillery' || canonicalSlot.id === 'direct_artillery'))
                  ) {
                    const rubbleSh = await buildBreachedGroundShadow(
                      entry.character,
                      canonicalSlot,
                      canonicalRegId ?? entry.registryId ?? '',
                      angles,
                      shPpv,
                      cacheKey,
                    );
                    if (rubbleSh) {
                      applyShadowEntry(rubbleSh.mapped, rubbleSh.canvas, shPpv);
                    }
                  }
                }
              }
            } catch (err) {
              console.warn(`[voxel-atlas] entry "${entry.name}" gagal:`, err);
            }
            report((i + 1) / total, entry.name);
            if (i % 6 === 5) await new Promise<void>((r) => setTimeout(r, 0));
          }
          bakeVoxelBannerFrames();
          hasHeightEncodedGShadows = true;
          loadInfo = { themeId: activeThemeId, serverEntries: serverEntries.length, source: 'baked' };
          manifestPpv = 1;
          atlasObj.version += 1;
          onReady();
        } catch (err) {
          if (options?.onError) {
            options.onError(err instanceof Error ? err.message : String(err));
          } else {
            atlasObj.version += 1;
            onReady();
          }
        }
      })();
    },
  };

  return atlasObj;
}
