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
  normalizeVoxelBakeSettings,
  normalizeVoxelPTBakeSettings,
  type VoxelBakeSettings,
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
  readLocalThemeBakeSettings,
  readLocalThemePTSettings,
  readLocalThemeTerrainPalette,
  staticThemeUrl,
  type ThemeTerrainPalette,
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
  const bTag = bs ? `${bs.sunIntensity},${bs.ambientIntensity},${bs.aoRays},${bs.maxSupersample},${bs.sharpen ? 1 : 0},${bs.gamma},${bs.sunAzimuth},${bs.sunElevation},${bs.ruinHeightRatio},${bs.wallRuinHeightRatio},${bs.ruinSpread},${bs.ruinScorch},${bs.shareSkyVis ? 1 : 0}` : 'def';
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
  depthCanvas: HTMLCanvasElement;
  width: number;
  height: number;
  version: number;
  getUnitSprite: (
    unitType: UnitTypeId,
    side: FactionSide,
    angle: FacingAngle8,
    anim: UnitAnimState,
    frame: number,
  ) => AtlasSpriteRect;
  getStructureSprite: (
    type: StructureType,
    angle: FacingAngle,
    breached: boolean,
    frame?: number,
  ) => AtlasSpriteRect;
  getTreeSprite: (variant: number, flip?: boolean, sizeTier?: 0 | 1, frame?: number) => AtlasSpriteRect;
  getScatterSprite: (id: string) => AtlasSpriteRect | null;
  getBannerSprite: (side: FactionSide, frame: number) => AtlasSpriteRect;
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

  const depthCanvas = document.createElement('canvas');
  depthCanvas.width = width;
  depthCanvas.height = height;
  const depthCtx = depthCanvas.getContext('2d')!;
  depthCtx.imageSmoothingEnabled = false;

  const rects = new Map<string, AtlasSpriteRect>();
  const rectPpvs = new Map<string, number>();
  let hasSeparatedGShadows = false;
  let hasHeightEncodedGShadows = false;
  let loadInfo: { themeId: string; serverEntries: number; source: 'server_prebaked' | 'static_prebaked' | 'baked' | 'missing_atlas' | 'pending'; staleReason?: string } = {
    themeId: 'default',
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
    if (ppvOverride !== undefined && ppvOverride > 0) {
      rectPpvs.set(key, ppvOverride);
    }
    rects.set(key, {
      u0: x / width,
      v0: y / height,
      u1: (x + texW) / width,
      v1: (y + texH) / height,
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

  const atlasObj: PixelSpriteAtlas = {
    canvas,
    depthCanvas,
    width,
    height,
    version: 1,
    getUnitSprite(unitType, side, angle, anim, frame) {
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
          const deadMedic =
            rects.get(`field_medic_${angle}_death_${frame % 2}`) ??
            rects.get(`siege_tower_${angle}_death_${frame % 2}`);
          if (deadMedic) return deadMedic;
        }
        const aKey: UnitAnimState = anim === 'attack' ? 'attack' : 'idle';
        return (
          rects.get(`${canonical}_${angle}_${aKey}_${frame % 4}`) ??
          rects.get(`${canonical}_${angle}_${aKey}_${frame % 2}`) ??
          rects.get(`${legacySlot}_${angle}_${aKey}_${frame % 4}`) ??
          rects.get(`${legacySlot}_${angle}_${aKey}_${frame % 2}`) ??
          fallback
        );
      }
      const mappedType: UnitTypeId =
        canonical === 'spearman' ||
        canonical === 'shieldman' ||
        canonical === 'halberdier' ||
        canonical === 'archer' ||
        canonical === 'crossbowman' ||
        canonical === 'fire_archer' ||
        canonical === 'laser_rifle' ||
        canonical === 'heavy_cavalry' ||
        canonical === 'horse_archer'
          ? canonical
          : 'spearman';
      const spriteSide = side === 'attacker' ? 'attacker' : 'defender';
      const fallbackAngles = [angle, [0, 0, 1, 1, 3, 2, 2, 0][angle] ?? 0];
      for (const a of fallbackAngles) {
        const hit =
          rects.get(`${mappedType}_${spriteSide}_${a}_${anim}_${frame % 4}`) ??
          rects.get(`${mappedType}_${spriteSide}_${a}_${anim}_${frame % 2}`);
        if (hit) return hit;
      }
      return fallback;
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
      return (
        rects.get(`struct_${type}_${angle}_${frame % 4}`) ??
        rects.get(`struct_${type}_${angle}_${frame % 2}`) ??
        rects.get(`struct_${type}_${angle}_0`) ??
        fallback
      );
    },
    getTreeSprite(variant, flip = false, sizeTier: 0 | 1 = 0, frame = 0) {
      const f8 = ((Math.floor(frame) % 8) + 8) % 8;
      const f = f8 % 4;
      const v6 = Math.abs(variant) % 6;
      if (v6 >= 4) {
        const hit6 = rects.get(`tree_${v6}_${f8}`) ?? rects.get(`tree_${v6}_${f}`) ?? rects.get(`tree_${v6}`);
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
      // Legacy/prebaked atlases only carry 4 angles x 2 frames.
      const m = /^(.*)_([0-7])_([0-3])$/.exec(id);
      if (m) {
        const a8 = Number(m[2]);
        const gameAngle = [0, 0, 1, 1, 3, 2, 2, 0][a8] ?? 0;
        return (
          rects.get(`scatter_${m[1]}_${gameAngle}_${Number(m[3]) % 2}`) ??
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
        out.push({
          key,
          pxX: Math.round(r.u0 * width),
          pxY: Math.round(r.v0 * height),
          pxW: Math.max(1, Math.round((r.u1 - r.u0) * width)),
          pxH: Math.max(1, Math.round((r.v1 - r.v0) * height)),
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
        depthUrl?: string,
      ): Promise<{ ok: boolean; reason?: string; staleReason?: string }> => {
        try {
          const res = await fetch(manUrl, { cache: 'no-store' });
          if (!res.ok) return { ok: false, reason: 'missing' };
          const man = (await res.json()) as {
            schemaVersion?: number;
            shadowHeightEncoding?: string;
            size?: number;
            ppv?: number;
            themeUpdatedAt?: number;
            assetsUpdatedAt?: number;
            entriesHash?: string;
            depthThemeUpdatedAt?: number;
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
          const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const im = new Image();
            im.onload = () => resolve(im);
            im.onerror = reject;
            im.src = pngUrl;
          });
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(img, 0, 0);
          // Optional per-pixel depth atlas: restores true occlusion inside tall
          // sprites (walls/gatehouse) instead of the flat-depth fallback.
          // The marker must match this manifest's themeUpdatedAt, otherwise a
          // depth file baked from an older atlas layout would misalign.
          if (depthUrl && man.depthThemeUpdatedAt === man.themeUpdatedAt && (man.themeUpdatedAt ?? 0) > 0) {
            try {
              const dImg = await new Promise<HTMLImageElement>((resolve, reject) => {
                const im = new Image();
                im.onload = () => resolve(im);
                im.onerror = reject;
                im.src = depthUrl;
              });
              depthCtx.imageSmoothingEnabled = false;
              depthCtx.drawImage(dImg, 0, 0);
            } catch {
              // Depth stays blank; sprites fall back to flat depth.
            }
          }
          let maxBottom = 0;
          for (const [key, r] of Object.entries(man.rects)) {
            maxBottom = Math.max(maxBottom, r.y + r.h);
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
          return { ok: true, ...(staleReason ? { staleReason } : {}) };
        } catch {
          return { ok: false, reason: 'missing' };
        }
      };

      const applyVoxelEntry = (
        entry: VoxelLibraryEntry,
        source: CanvasImageSource,
        extraFrames?: MappedGameFrame[],
        depthSource?: CanvasImageSource,
        // Texel atlas per voxel untuk entry ini = slider ppv kategorinya.
        // Depth ikut skala yang sama karena
        // digambar dengan dw/dh yang sama di bawah — jangan pisahkan.
        atlasPpv: number = VOXEL_ATLAS_PPV,
      ): void => {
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
            depthSrc?: CanvasImageSource;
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
              depthSrc: (m as MappedGameFrame & { depthSrc?: CanvasImageSource }).depthSrc,
              destKeys: [],
            };
            uniqueVariants.set(variantKey, uv);
          }
          uv.destKeys.push(m.destKey);
        }

        const sorted = Array.from(uniqueVariants.values()).sort((a, b) => (b.dh - a.dh) || (b.dw - a.dw));
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        depthCtx.imageSmoothingEnabled = false;
        for (const item of sorted) {
          const slot = allocRect(item.dw, item.dh);
          if (!slot) {
            console.warn(`[voxel-atlas] "${entry.name}" tidak muat di atlas ${width}×${height}.`);
            continue;
          }
          const img = item.src ?? source;
          const dImg = item.depthSrc ?? (item.src ? undefined : depthSource);
          if (item.flipX) {
            ctx.save();
            ctx.translate(slot.x + item.dw, slot.y);
            ctx.scale(-1, 1);
            ctx.drawImage(img, item.frame.x, item.frame.y, item.frame.w, item.frame.h, 0, 0, item.dw, item.dh);
            ctx.restore();
            if (dImg) {
              depthCtx.save();
              depthCtx.translate(slot.x + item.dw, slot.y);
              depthCtx.scale(-1, 1);
              depthCtx.drawImage(dImg, item.frame.x, item.frame.y, item.frame.w, item.frame.h, 0, 0, item.dw, item.dh);
              depthCtx.restore();
            }
          } else {
            ctx.drawImage(img, item.frame.x, item.frame.y, item.frame.w, item.frame.h, slot.x, slot.y, item.dw, item.dh);
            if (dImg) {
              depthCtx.drawImage(dImg, item.frame.x, item.frame.y, item.frame.w, item.frame.h, slot.x, slot.y, item.dw, item.dh);
            }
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
        ctx.imageSmoothingEnabled = false;
        for (const item of sorted) {
          const slot = allocRect(item.dw, item.dh);
          if (!slot) {
            console.warn(`[voxel-atlas] shadow "${item.destKeys[0]}" tidak muat di atlas ${width}×${height}.`);
            continue;
          }
          ctx.drawImage(source, item.frame.x, item.frame.y, item.frame.w, item.frame.h, slot.x, slot.y, item.dw, item.dh);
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
      };

      void (async () => {
        try {
          const report = (p: number, label?: string) => {
            try { onProgress?.(Math.max(0, Math.min(1, p)), label); } catch { /* user callback must never break the bake */ }
          };
          report(0.01, 'check');
          let activeThemeId = themeId ?? 'default';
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
              ? `/api/voxel-themes/${encodeURIComponent(themeId)}`
              : '/api/voxel-themes/active';
            const res = await fetch(url, { cache: 'no-store' });
            if (res.ok) {
              applyThemePayload((await res.json()) as ThemePayload);
            } else {
              throw new Error(`HTTP ${res.status}`);
            }
          } catch {
            // Static offline hosting fallback: bundled theme file next to index.html.
            try {
              const res = await fetch(staticThemeUrl(`${activeThemeId}.json`), { cache: 'no-store' });
              if (res.ok) {
                applyThemePayload((await res.json()) as ThemePayload);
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
              anims: ['idle'],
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
          const ptTag = ptRenderer ? `pt|noshad|${paletteCacheTag()}` : 'noshad';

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
              const collapsed = collapseVoxelCharacter(character, {
                kind: getCollapseKindForRegistryId(regId),
                bakeSettings: themeBakeSettings,
              });
              const bakeOpts = {
                angles: angles.length ? angles : [0, 2, 4, 6],
                anims: ['idle'],
                framesPerClip: 1,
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
            const tagPrefix = isStruct ? 'ruin' : 'wreck';
            const frames = mapFramesToGameKeys(baked.manifest.frames, slot).map((m) => {
              const uniqueKey = `${tagPrefix}_${slotId}_${m.frame.angle8 ?? m.frame.angle}`;
              return {
                ...m,
                srcKey: uniqueKey,
                destKey: isStruct
                  ? m.destKey.replace(/_0$/, '_breached')
                  : m.destKey.replace(/_(idle|attack)_\d+$/, '_breached'),
                frame: { ...m.frame, key: uniqueKey },
                src: baked!.canvas,
                depthSrc: baked!.depthCanvas,
              } as MappedGameFrame & { depthSrc?: CanvasImageSource };
            });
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
            const shTag = ptRenderer ? `pt|gshadow2|rubble|${paletteCacheTag()}|${shPpv}` : `gshadow2|rubble|${shPpv}`;
            const cacheId = cacheKeyBase ? `${cacheKeyBase}|${shTag}` : null;
            let shBaked = cacheId ? voxBakeCache.get(cacheId) : undefined;
            if (!shBaked) {
              const collapsed = collapseVoxelCharacter(character, {
                kind: getCollapseKindForRegistryId(regId),
                bakeSettings: themeBakeSettings,
              });
              const targetAngles = angles.length ? angles : [0, 2, 4, 6];
              shBaked = ptRenderer
                ? await bakeSpritesheetNativePT(
                    collapsed,
                    {
                      angles: targetAngles,
                      anims: ['idle'],
                      framesPerClip: 1,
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
              if (!('id' in def.gameSlot)) continue;
              const isStruct = def.gameSlot.kind === 'structure';
              const isArtillery = def.id === 'siege.heavy_artillery' || def.id === 'siege.direct_artillery';
              if (!isStruct && !isArtillery) continue;
              const probeKey = isStruct
                ? `struct_${def.gameSlot.id}_0_breached`
                : `${def.gameSlot.id}_0_breached`;
              const needsShadow = !(isStruct && (def.gameSlot.id === 'bridge' || def.gameSlot.id === 'rice_paddy'));
              const shadowProbeKey = isStruct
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
                const breachTargetPpv = atlasPpvForSlot(themeBakeSettings, def.gameSlot, def.kind);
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
                    undefined,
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

          // 1) Try pre-baked single-file atlas saved on server for this theme (skip if Mars builtin override)
          if (!isMarsBattle || (activeThemeId !== 'default' && activeThemeId !== 'gurun')) {
            const serverPrebaked = await applyPrebakedAtlas(
              `/api/voxel-themes/${encodeURIComponent(activeThemeId)}/atlas.json`,
              `/api/voxel-themes/${encodeURIComponent(activeThemeId)}/atlas.png`,
              themeAssetsUpdatedAt,
              themeEntriesHash,
              themeBakeSettings,
              `/api/voxel-themes/${encodeURIComponent(activeThemeId)}/atlas.depth.png`,
            );
            if (serverPrebaked.ok) {
              loadInfo = {
                themeId: activeThemeId,
                serverEntries: serverEntries.length,
                source: 'server_prebaked',
                ...(serverPrebaked.staleReason ? { staleReason: serverPrebaked.staleReason } : {}),
              };
              bakeVoxelBannerFrames();
              atlasObj.version += 1;
              report(1, 'prebaked');
              onReady();
              return;
            }
            // 2) Static launch build: bundled pre-baked atlas next to index.html.
            const staticPrebaked = await applyPrebakedAtlas(
              staticThemeUrl(`${activeThemeId}.atlas.json`),
              staticThemeUrl(`${activeThemeId}.atlas.png`),
              undefined,
              undefined,
              undefined,
              staticThemeUrl(`${activeThemeId}.atlas.depth.png`),
            );
            if (staticPrebaked.ok) {
              loadInfo = {
                themeId: activeThemeId,
                serverEntries: serverEntries.length,
                source: 'static_prebaked',
                ...(staticPrebaked.staleReason ? { staleReason: staticPrebaked.staleReason } : {}),
              };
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

          // 3) Single-pass off-screen voxel bake of all registry slots (theme overrides + builtin defaults or Mars sci-fi)
          const libVox =
            isMarsBattle && (activeThemeId === 'default' || activeThemeId === 'gurun')
              ? []
              : [...serverEntries].reverse().filter((e) => e?.gameSlot);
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
                const cacheKey = voxCacheKey(entryResolved, themeBakeSettings, `${ptTag}|ppv${targetPpv}`);
                let baked = voxBakeCache.get(cacheKey);
                if (!baked) {
                  const anims = Object.keys(entry.character.animations ?? {});
                  if (anims.length === 0) anims.push('idle');
                  const bakeOpts = {
                    angles,
                    anims,
                    framesPerClip:
                      def?.kind === 'character' || def?.kind === 'siege' || (canonicalRegId ?? '').startsWith('fauna.')
                        ? 4
                        : def?.kind === 'tree'
                          ? 8
                          : 1,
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
                // Ruins: bake a collapsed rubble variant for structures/walls/artillery so breached objects render as debris.
                const extra: MappedGameFrame[] = [];
                if (
                  canonicalSlot &&
                  (canonicalSlot.kind === 'structure' ||
                    (canonicalSlot.kind === 'siege' &&
                      (canonicalSlot.id === 'heavy_artillery' || canonicalSlot.id === 'direct_artillery')))
                ) {
                  extra.push(
                    ...(
                      await buildBreachedMappedFrames(
                        entry.character,
                        canonicalSlot,
                        canonicalRegId ?? entry.registryId ?? '',
                        angles,
                        bakePpv,
                        cacheKey,
                      )
                    ).frames,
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
                applyVoxelEntry({ ...entryResolved, manifest: baked.manifest }, baked.canvas, extra, baked.depthCanvas, targetPpv);

                // Bake separated compact ground shadow sheet (1 idle frame per angle, lower ppv, no depth)
                // Use WebGL2 Path Tracer when enabled for soft penumbra & ambient occlusion shadows!
                if (canonicalSlot && !(canonicalRegId ?? '').startsWith('fx.')) {
                  const shPpv = themeBakeSettings.ppvShadow; // SATU nilai slider Bayangan
                  const shTag = ptRenderer ? `pt|gshadow2|${paletteCacheTag()}|${shPpv}` : `gshadow2|${shPpv}`;
                  const shCacheKey = voxCacheKey(entryResolved, themeBakeSettings, shTag);
                  let shBaked = voxBakeCache.get(shCacheKey);
                  if (!shBaked) {
                    shBaked = ptRenderer
                      ? await bakeSpritesheetNativePT(
                          entry.character,
                          {
                            angles,
                            anims: ['idle'],
                            framesPerClip: 1,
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
