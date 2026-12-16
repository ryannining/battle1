import type {
  BattleThemeId,
  FacingAngle,
  FactionSide,
  StructureType,
  UnitAnimState,
  UnitTypeId,
} from '../types/game';
import type { VoxelLibraryEntry } from '../types/voxel';
import {
  bakeSpritesheetNative,
  buildAssetById,
  buildMarsAssetById,
  buildVoxelBanner,
  collapseVoxelCharacter,
  mapFramesToGameKeys,
  type BakeManifestFrame,
  type BakeResult,
  type MappedGameFrame,
} from './voxel';
import { VOXEL_ASSET_REGISTRY, VOXEL_REGISTRY_BY_ID } from '../data/voxelAssetRegistry';
import { saveServerVoxelThemeAtlas } from '../lib/voxelThemes';

// 1 voxel = 1 atlas texel so 400% zoom (1px -> 4px world) renders every 20-voxel soldier at native 20px!
// At default 100% zoom, worldScale = 0.25 maps 20 texels -> 5px on screen.
const VOXEL_ATLAS_PPV = 1.0;
const WORLD_RENDER_PPV = 0.25;
const ATLAS_SIZE = 4096;

// Bake resolution in atlas texels per voxel. ALL assets bake at half resolution
// (0.5) for performance: the atlas pastes them back at the same world size
// (texScale in applyVoxelEntry compensates via manifest.pxPerVoxel), so the only
// cost is slightly softer texels at 400% zoom — much faster bake + less memory.
const BAKE_PPV_DEFAULT = 0.5;

// Session caches avoid redundant re-baking when starting another battle with the same theme.
const voxBakeCache = new Map<string, BakeResult>();
function voxCacheKey(entry: VoxelLibraryEntry): string {
  const json = JSON.stringify(entry.character ?? {});
  let h = 5381;
  for (let i = 0; i < json.length; i++) h = ((h << 5) + h + json.charCodeAt(i)) >>> 0;
  return `${entry.registryId ?? entry.name}|${json.length}|${h.toString(36)}`;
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
    angle: FacingAngle,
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
  getLoadInfo: () => { themeId: string; serverEntries: number; source: 'server_prebaked' | 'static_prebaked' | 'baked' | 'pending' };
  loadNanoBananaSheets: (
    onReady: () => void,
    themeId?: string,
    onProgress?: (progress: number, label?: string) => void,
    battleTheme?: BattleThemeId,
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
  let loadInfo: { themeId: string; serverEntries: number; source: 'server_prebaked' | 'static_prebaked' | 'baked' | 'pending' } = {
    themeId: 'default',
    serverEntries: 0,
    source: 'pending',
  };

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
  ) => {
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
      if (
        unitType === 'trebuchet' ||
        unitType === 'siege_tower' ||
        unitType === 'battering_ram' ||
        unitType === 'ladder_crew'
      ) {
        if (anim === 'death' && (unitType === 'trebuchet' || unitType === 'battering_ram')) {
          const wreck = rects.get(`${unitType}_${angle}_breached`) ?? rects.get(`${unitType}_0_breached`);
          if (wreck) return wreck;
        }
        if (anim === 'death' && unitType === 'siege_tower') {
          const deadMedic = rects.get(`siege_tower_${angle}_death_${frame % 2}`);
          if (deadMedic) return deadMedic;
        }
        const aKey: UnitAnimState = anim === 'attack' ? 'attack' : 'idle';
        return rects.get(`${unitType}_${angle}_${aKey}_${frame % 2}`) ?? fallback;
      }
      const mappedType: UnitTypeId =
        unitType === 'spearman' ||
        unitType === 'shieldman' ||
        unitType === 'halberdier' ||
        unitType === 'archer' ||
        unitType === 'crossbowman' ||
        unitType === 'fire_archer' ||
        unitType === 'laser_rifle' ||
        unitType === 'heavy_cavalry' ||
        unitType === 'horse_archer'
          ? unitType
          : 'spearman';
      return rects.get(`${mappedType}_${side}_${angle}_${anim}_${frame % 2}`) ?? fallback;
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
      const f = ((Math.floor(frame) % 4) + 4) % 4;
      const v6 = Math.abs(variant) % 6;
      if (v6 >= 4) {
        const hit6 = rects.get(`tree_${v6}_${f}`) ?? rects.get(`tree_${v6}`);
        if (hit6) return hit6;
      }
      const idx = (Math.abs(variant) % 4) + (flip ? 4 : 0) + (sizeTier === 1 ? 8 : 0);
      return (
        rects.get(`tree_${idx}_${f}`) ??
        rects.get(`tree_${idx}`) ??
        rects.get(`tree_${Math.abs(variant) % 4}_${f}`) ??
        rects.get(`tree_${Math.abs(variant) % 4}`) ??
        fallback
      );
    },
    getScatterSprite(id) {
      return rects.get(`scatter_${id}`) ?? null;
    },
    getBannerSprite(side, frame) {
      return (
        rects.get(`banner_voxel_${frame % 4}`) ??
        rects.get(`banner_${side}_${frame % 2}`) ??
        fallback
      );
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
    /**
     * Load ONE unified Voxel Theme off-screen in a single pass and invoke onReady()
     * EXACTLY ONCE when 100% finished — zero AI image sheets and zero mid-game swapping.
     */
    loadNanoBananaSheets(
      onReady: () => void,
      themeId?: string,
      onProgress?: (progress: number, label?: string) => void,
      battleTheme: BattleThemeId = 'three_kingdoms',
    ) {
      if (loadStarted) return;
      loadStarted = true;

      const PAD = 4;
      const maxX = width - PAD;
      const maxY = utilY - PAD;
      let cx = PAD;
      let cy = PAD;
      let shelfH = 0;

      const applyPrebakedAtlas = async (
        manUrl: string,
        pngUrl: string,
        expectedUpdatedAt?: number,
      ): Promise<boolean> => {
        try {
          const res = await fetch(manUrl, { cache: 'no-store' });
          if (!res.ok) return false;
          const man = (await res.json()) as {
            schemaVersion?: number;
            size?: number;
            ppv?: number;
            themeUpdatedAt?: number;
            rects?: Record<string, { x: number; y: number; w: number; h: number; anchorX: number; anchorY: number }>;
          };
          if (man?.schemaVersion !== 9 || !man.rects || (man.size ?? 0) > width) return false;
          if (expectedUpdatedAt !== undefined && expectedUpdatedAt > 0 && man.themeUpdatedAt !== expectedUpdatedAt) {
            return false;
          }
          const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const im = new Image();
            im.onload = () => resolve(im);
            im.onerror = reject;
            im.src = pngUrl;
          });
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(img, 0, 0);
          const worldScale = WORLD_RENDER_PPV / (man.ppv || 1);
          let maxBottom = 0;
          for (const [key, r] of Object.entries(man.rects)) {
            maxBottom = Math.max(maxBottom, r.y + r.h);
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
            );
          }
          if (maxBottom > 0) {
            cx = PAD;
            cy = maxBottom + PAD;
            shelfH = 0;
          }
          return true;
        } catch {
          return false;
        }
      };

      const applyVoxelEntry = (
        entry: VoxelLibraryEntry,
        source: CanvasImageSource,
        extraFrames?: MappedGameFrame[],
        depthSource?: CanvasImageSource,
      ): void => {
        if (!entry.gameSlot || !entry.manifest?.frames?.length) return;
        const mapped = mapFramesToGameKeys(entry.manifest.frames as BakeManifestFrame[], entry.gameSlot);
        const allMapped = extraFrames && extraFrames.length ? [...mapped, ...extraFrames] : mapped;
        if (!allMapped.length) return;
        const srcPpv = entry.manifest.pxPerVoxel ?? 1;
        const texScale = VOXEL_ATLAS_PPV / srcPpv;
        const worldScale = WORLD_RENDER_PPV / VOXEL_ATLAS_PPV;

        interface Placed {
          dx: number;
          dy: number;
          dw: number;
          dh: number;
          ax: number;
          ay: number;
        }
        const placed = new Map<string, Placed>();
        const plan: {
          destKey: string;
          frame: BakeManifestFrame;
          flipX?: boolean;
          p: Placed;
          src?: CanvasImageSource;
          depthSrc?: CanvasImageSource;
        }[] = [];

        for (const m of allMapped) {
          const variantKey = `${m.srcKey}|${m.flipX ? 'f' : 'n'}|${m.scale ?? 1}`;
          const hit = placed.get(variantKey);
          if (hit) {
            plan.push({
              destKey: m.destKey,
              frame: m.frame,
              flipX: m.flipX,
              p: hit,
              src: m.src,
              depthSrc: (m as MappedGameFrame & { depthSrc?: CanvasImageSource }).depthSrc,
            });
            continue;
          }
          const s = texScale * (m.scale ?? 1);
          const dw = Math.max(1, Math.round(m.frame.w * s));
          const dh = Math.max(1, Math.round(m.frame.h * s));
          if (cx + dw > maxX) {
            cx = PAD;
            cy += shelfH + PAD;
            shelfH = 0;
          }
          if (cy + dh > maxY) {
            console.warn(`[voxel-atlas] "${entry.name}" tidak muat di atlas ${width}×${height}.`);
            return;
          }
          const ax = m.flipX ? 1 - m.frame.anchorX : m.frame.anchorX;
          const p: Placed = { dx: cx, dy: cy, dw, dh, ax, ay: m.frame.anchorY };
          placed.set(variantKey, p);
          plan.push({
            destKey: m.destKey,
            frame: m.frame,
            flipX: m.flipX,
            p,
            src: m.src,
            depthSrc: (m as MappedGameFrame & { depthSrc?: CanvasImageSource }).depthSrc,
          });
          cx += dw + PAD;
          shelfH = Math.max(shelfH, dh);
        }

        const drawn = new Set<string>();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        depthCtx.imageSmoothingEnabled = false;
        for (const item of plan) {
          const drawKey = `${item.frame.key}|${item.flipX ? 'f' : 'n'}|${item.p.dw}x${item.p.dh}|${item.src ? 'x' : ''}`;
          if (!drawn.has(drawKey)) {
            const img = item.src ?? source;
            const dImg = item.depthSrc ?? (item.src ? undefined : depthSource);
            if (item.flipX) {
              ctx.save();
              ctx.translate(item.p.dx + item.p.dw, item.p.dy);
              ctx.scale(-1, 1);
              ctx.drawImage(
                img,
                item.frame.x,
                item.frame.y,
                item.frame.w,
                item.frame.h,
                0,
                0,
                item.p.dw,
                item.p.dh,
              );
              ctx.restore();
              if (dImg) {
                depthCtx.save();
                depthCtx.translate(item.p.dx + item.p.dw, item.p.dy);
                depthCtx.scale(-1, 1);
                depthCtx.drawImage(
                  dImg,
                  item.frame.x,
                  item.frame.y,
                  item.frame.w,
                  item.frame.h,
                  0,
                  0,
                  item.p.dw,
                  item.p.dh,
                );
                depthCtx.restore();
              }
            } else {
              ctx.drawImage(
                img,
                item.frame.x,
                item.frame.y,
                item.frame.w,
                item.frame.h,
                item.p.dx,
                item.p.dy,
                item.p.dw,
                item.p.dh,
              );
              if (dImg) {
                depthCtx.drawImage(
                  dImg,
                  item.frame.x,
                  item.frame.y,
                  item.frame.w,
                  item.frame.h,
                  item.p.dx,
                  item.p.dy,
                  item.p.dw,
                  item.p.dh,
                );
              }
            }
            drawn.add(drawKey);
          }
          registerRect(
            item.destKey,
            item.p.dx,
            item.p.dy,
            item.p.dw,
            item.p.dh,
            item.p.dw * worldScale,
            item.p.dh * worldScale,
            item.p.ax,
            item.p.ay,
          );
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
          let serverEntries: VoxelLibraryEntry[] = [];
          try {
            const url = themeId
              ? `/api/voxel-themes/${encodeURIComponent(themeId)}`
              : '/api/voxel-themes/active';
            const res = await fetch(url, { cache: 'no-store' });
            if (res.ok) {
              const data = (await res.json()) as {
                activeThemeId?: string;
                theme?: { id?: string; updatedAt?: number; entries?: VoxelLibraryEntry[] };
                id?: string;
                updatedAt?: number;
                entries?: VoxelLibraryEntry[];
              };
              const payload = data.theme ?? data;
              activeThemeId = data.activeThemeId ?? payload.id ?? activeThemeId;
              themeUpdatedAt = typeof payload.updatedAt === 'number' ? payload.updatedAt : 0;
              if (Array.isArray(payload.entries)) serverEntries = payload.entries;
            }
          } catch {
            // Static offline hosting fallback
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
            });
            const texScale = VOXEL_ATLAS_PPV / (baked.manifest.pxPerVoxel || 1);
            const worldScale = WORLD_RENDER_PPV / VOXEL_ATLAS_PPV;
            for (let fi = 0; fi < baked.manifest.frames.length; fi++) {
              const fr = baked.manifest.frames[fi];
              const dw = Math.max(1, Math.round(fr.w * texScale));
              const dh = Math.max(1, Math.round(fr.h * texScale));
              if (cx + dw > maxX) {
                cx = PAD;
                cy += shelfH + PAD;
                shelfH = 0;
              }
              if (cy + dh > maxY) break;
              ctx.drawImage(baked.canvas, fr.x, fr.y, fr.w, fr.h, cx, cy, dw, dh);
              registerRect(
                `banner_voxel_${fi}`,
                cx,
                cy,
                dw,
                dh,
                dw * worldScale,
                dh * worldScale,
                fr.anchorX,
                fr.anchorY,
              );
              cx += dw + PAD;
              shelfH = Math.max(shelfH, dh);
            }
          };

          // 1) Try pre-baked single-file atlas saved on server for this theme (skip if Mars builtin override)
          if (!isMarsBattle || (activeThemeId !== 'default' && activeThemeId !== 'gurun')) {
            const serverPrebaked = await applyPrebakedAtlas(
              `/api/voxel-themes/${encodeURIComponent(activeThemeId)}/atlas.json`,
              `/api/voxel-themes/${encodeURIComponent(activeThemeId)}/atlas.png`,
              themeUpdatedAt,
            );
            if (serverPrebaked) {
              loadInfo = { themeId: activeThemeId, serverEntries: serverEntries.length, source: 'server_prebaked' };
              bakeVoxelBannerFrames();
              atlasObj.version += 1;
              report(1, 'prebaked');
              onReady();
              return;
            }
          }

          // 2) Try static pre-baked default atlas if activeThemeId === 'default' and no custom overrides (Three Kingdoms only)
          if (!isMarsBattle && !isGrandKingdomBattle && activeThemeId === 'default' && serverEntries.length === 0) {
            const staticPrebaked = await applyPrebakedAtlas(
              '/voxel-default-atlas.json',
              '/voxel-default-atlas.png',
            );
            if (staticPrebaked) {
              loadInfo = { themeId: activeThemeId, serverEntries: 0, source: 'static_prebaked' };
              bakeVoxelBannerFrames();
              // Re-bake Rice Paddy & moat-bordering walls/bridges (without huge cast shadow boxes in the water)
              for (const regId of [
                'structure.rice_paddy',
                'wall.stone',
                'wall.stone.v',
                'wall.stone.corner',
                'structure.bridge.stone',
                'structure.tower.watch',
                'structure.gate.stone',
                'fauna.lizard',
                'fauna.deer',
                'fauna.junglefowl',
                'fx.fire',
                'fx.smoke',
                'siege.battering_ram',
                'siege.siege_tower',
              ] as const) {
                const ch = buildAssetById(regId);
                const def = VOXEL_REGISTRY_BY_ID[regId];
                if (ch && def) {
                  const wantGroundShadow = !regId.startsWith('fx.');
                  const isSiegeRebake = regId.startsWith('siege.');
                  const isFaunaRebake = regId.startsWith('fauna.');
                  const baked = bakeSpritesheetNative(ch, {
                    angles: def.defaultDir8,
                    anims: Object.keys(ch.animations ?? {}),
                    framesPerClip: isSiegeRebake || isFaunaRebake ? 2 : 1,
                    pxPerVoxel: BAKE_PPV_DEFAULT,
                    groundShadow: wantGroundShadow,
                  });
                  const extraSiege: MappedGameFrame[] = [];
                  if (regId === 'siege.battering_ram') {
                    const wreckChar = collapseVoxelCharacter(ch);
                    const wreck = bakeSpritesheetNative(wreckChar, {
                      angles: def.defaultDir8,
                      anims: ['idle'],
                      framesPerClip: 1,
                      pxPerVoxel: BAKE_PPV_DEFAULT,
                      groundShadow: true,
                    });
                    for (const m of mapFramesToGameKeys(wreck.manifest.frames, def.gameSlot)) {
                      const wKey = `wreck_battering_ram_${m.frame.angle8 ?? m.frame.angle}`;
                      extraSiege.push({
                        ...m,
                        srcKey: wKey,
                        destKey: m.destKey.replace(/_(idle|attack)_\d+$/, '_breached'),
                        frame: { ...m.frame, key: wKey },
                        src: wreck.canvas,
                      });
                    }
                  } else if (regId === 'siege.siege_tower') {
                    for (const fr of baked.manifest.frames) {
                      if (fr.anim === 'death') {
                        extraSiege.push({
                          srcKey: fr.key,
                          destKey: `siege_tower_${fr.angle}_death_${fr.frame}`,
                          frame: fr,
                        });
                      }
                    }
                  }
                  applyVoxelEntry(
                    {
                      id: `builtin_${regId}`,
                      name: def.label.en,
                      at: 0,
                      character: ch,
                      registryId: def.id,
                      gameSlot: def.gameSlot,
                      assetKind: 'prop',
                      manifest: baked.manifest,
                    },
                    baked.canvas,
                    extraSiege,
                  );
                }
              }
              // Bake collapsed 3D wreckage for Trebuchet too (so destroyed trebuchets collapse instead of squashing)
              {
                const trebCh = buildAssetById('siege.trebuchet');
                const trebDef = VOXEL_REGISTRY_BY_ID['siege.trebuchet'];
                if (trebCh && trebDef) {
                  const wreckChar = collapseVoxelCharacter(trebCh);
                  const wreck = bakeSpritesheetNative(wreckChar, {
                    angles: trebDef.defaultDir8,
                    anims: ['idle'],
                    framesPerClip: 1,
                    pxPerVoxel: BAKE_PPV_DEFAULT,
                    groundShadow: true,
                  });
                  const mappedWreck: MappedGameFrame[] = mapFramesToGameKeys(
                    wreck.manifest.frames,
                    trebDef.gameSlot,
                  ).map((m) => {
                    const wKey = `wreck_trebuchet_${m.frame.angle8 ?? m.frame.angle}`;
                    return {
                      ...m,
                      srcKey: wKey,
                      destKey: m.destKey.replace(/_(idle|attack)_\d+$/, '_breached'),
                      frame: { ...m.frame, key: wKey },
                      src: wreck.canvas,
                    };
                  });
                  if (mappedWreck.length > 0) {
                    applyVoxelEntry(
                      {
                        id: 'builtin_siege_trebuchet_wreck',
                        name: 'Trebuchet Wreck',
                        at: 0,
                        character: wreckChar,
                        registryId: trebDef.id,
                        gameSlot: trebDef.gameSlot,
                        assetKind: 'prop',
                        manifest: {
                          ...wreck.manifest,
                          frames: wreck.manifest.frames.map((f) => ({
                            ...f,
                            key: `wreck_trebuchet_${f.angle8 ?? f.angle}`,
                          })),
                        },
                      },
                      wreck.canvas,
                      mappedWreck,
                    );
                  }
                }
              }
              // Re-bake chunky scorched rubble variants for buildings over the prebaked sand-like ruins
              for (const regId of [
                'structure.house.wood',
                'structure.tower.watch',
                'structure.gate.stone',
                'structure.barracks',
                'structure.granary',
                'structure.forge',
                'structure.market',
                'structure.palace',
                'structure.camp.tent',
              ] as const) {
                const ch = buildAssetById(regId);
                const def = VOXEL_REGISTRY_BY_ID[regId];
                if (ch && def && def.gameSlot.kind === 'structure') {
                  const slotId = def.gameSlot.id;
                  const rubbleChar = collapseVoxelCharacter(ch);
                  const rubbleAngles = def.defaultDir8.length ? def.defaultDir8 : [0, 2, 4, 6];
                  const rubble = bakeSpritesheetNative(rubbleChar, {
                    angles: rubbleAngles,
                    anims: ['idle'],
                    framesPerClip: 1,
                    pxPerVoxel: BAKE_PPV_DEFAULT,
                    groundShadow: true,
                  });
                  const mappedRubble: MappedGameFrame[] = mapFramesToGameKeys(
                    rubble.manifest.frames,
                    def.gameSlot,
                  ).map((m) => {
                    const ruinKey = `ruin_${slotId}_${m.frame.angle8 ?? m.frame.angle}`;
                    const destBreached = m.destKey.replace(/_0$/, '_breached');
                    return {
                      ...m,
                      srcKey: ruinKey,
                      destKey: destBreached,
                      frame: { ...m.frame, key: ruinKey },
                      src: rubble.canvas,
                    };
                  });
                  if (mappedRubble.length > 0) {
                    applyVoxelEntry(
                      {
                        id: `builtin_${regId}_rubble`,
                        name: `${def.label.en} Rubble`,
                        at: 0,
                        character: rubbleChar,
                        registryId: def.id,
                        gameSlot: def.gameSlot,
                        assetKind: 'prop',
                        manifest: {
                          ...rubble.manifest,
                          frames: rubble.manifest.frames.map((f) => ({
                            ...f,
                            key: `ruin_${slotId}_${f.angle8 ?? f.angle}`,
                          })),
                        },
                      },
                      rubble.canvas,
                      mappedRubble,
                    );
                  }
                }
              }
              // Bake any newly added builtin registry units (e.g. char.laser_rifle) missing from the prebaked atlas
              if (!rects.has('laser_rifle_attacker_0_idle_0')) {
                const laserCh = buildAssetById('char.laser_rifle');
                const laserDef = VOXEL_REGISTRY_BY_ID['char.laser_rifle'];
                if (laserCh && laserDef) {
                  const baked = bakeSpritesheetNative(laserCh, {
                    angles: laserDef.defaultDir8,
                    anims: Object.keys(laserCh.animations ?? {}),
                    framesPerClip: 2,
                    pxPerVoxel: BAKE_PPV_DEFAULT,
                    groundShadow: true,
                  });
                  applyVoxelEntry(
                    {
                      id: 'builtin_char.laser_rifle',
                      name: 'Laser Rifleman (Default)',
                      at: 0,
                      character: laserCh,
                      registryId: laserDef.id,
                      gameSlot: laserDef.gameSlot,
                      assetKind: 'character',
                      manifest: baked.manifest,
                    },
                    baked.canvas,
                  );
                }
              }
              atlasObj.version += 1;
              report(1, 'prebaked');
              onReady();
              return;
            }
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
            try {
              if (entry.sheetDataUrl && entry.manifest) {
                await new Promise<void>((resolve) => {
                  const voxImg = new Image();
                  voxImg.onload = () => {
                    applyVoxelEntry(entry, voxImg);
                    resolve();
                  };
                  voxImg.onerror = () => resolve();
                  voxImg.src = entry.sheetDataUrl as string;
                });
              } else if (entry.character) {
                const def = entry.registryId ? VOXEL_REGISTRY_BY_ID[entry.registryId] : undefined;
                const cacheKey = voxCacheKey(entry);
                let baked = voxBakeCache.get(cacheKey);
                if (!baked) {
                  const wantGroundShadow = !(entry.registryId ?? '').startsWith('fx.');
                  const hasBlink = Boolean(
                    entry.character.lights &&
                      Object.values(entry.character.lights).some((l) => Boolean(l?.blink)),
                  );
                  baked = bakeSpritesheetNative(entry.character, {
                    angles: def?.defaultDir8 ?? [0, 2, 4, 6],
                    anims: Object.keys(entry.character.animations ?? {}),
                    framesPerClip:
                      def?.kind === 'character' || def?.kind === 'siege' || (entry.registryId ?? '').startsWith('fauna.')
                        ? 2
                        : def?.kind === 'tree' || hasBlink
                          ? 4
                          : 1,
                    pxPerVoxel: BAKE_PPV_DEFAULT,
                    groundShadow: wantGroundShadow,
                  });
                  voxBakeCache.set(cacheKey, baked);
                }
                // Ruins: bake a collapsed rubble variant for structures/walls so a
                // breached building renders as scattered debris instead of intact art.
                const extra: MappedGameFrame[] = [];
                if (entry.gameSlot?.kind === 'structure') {
                  const rubbleKey = `${cacheKey}|rubble`;
                  let rubble = voxBakeCache.get(rubbleKey);
                  if (!rubble) {
                    const rubbleChar = collapseVoxelCharacter(entry.character);
                    rubble = bakeSpritesheetNative(rubbleChar, {
                      angles: def?.defaultDir8 ?? [0, 2, 4, 6],
                      anims: ['idle'],
                      framesPerClip: 1,
                      pxPerVoxel: BAKE_PPV_DEFAULT,
                      groundShadow: true,
                    });
                    voxBakeCache.set(rubbleKey, rubble);
                  }
                  for (const m of mapFramesToGameKeys(rubble.manifest.frames, entry.gameSlot)) {
                    // Unique key so rubble never collides with intact sheet keys, while preserving
                    // exact mapFramesToGameKeys angle mapping (e.g. axisDir8 for gatehouse/wall_h).
                    const ruinKey = `ruin_${entry.gameSlot.id}_${m.frame.angle8 ?? m.frame.angle}`;
                    extra.push({
                      ...m,
                      srcKey: ruinKey,
                      destKey: m.destKey.replace(/_0$/, '_breached'),
                      frame: { ...m.frame, key: ruinKey },
                      src: rubble.canvas,
                      depthSrc: rubble.depthCanvas,
                    } as MappedGameFrame & { depthSrc?: CanvasImageSource });
                  }
                } else if (entry.gameSlot?.kind === 'siege' && (entry.gameSlot.id === 'trebuchet' || entry.gameSlot.id === 'battering_ram')) {
                  const wreckKey = `${cacheKey}|wreck`;
                  let wreck = voxBakeCache.get(wreckKey);
                  if (!wreck) {
                    const wreckChar = collapseVoxelCharacter(entry.character);
                    wreck = bakeSpritesheetNative(wreckChar, {
                      angles: def?.defaultDir8 ?? [0, 2, 4, 6],
                      anims: ['idle'],
                      framesPerClip: 1,
                      pxPerVoxel: BAKE_PPV_DEFAULT,
                      groundShadow: true,
                    });
                    voxBakeCache.set(wreckKey, wreck);
                  }
                  for (const m of mapFramesToGameKeys(wreck.manifest.frames, entry.gameSlot)) {
                    const wKey = `wreck_${entry.gameSlot.id}_${m.frame.angle8 ?? m.frame.angle}`;
                    extra.push({
                      ...m,
                      srcKey: wKey,
                      destKey: m.destKey.replace(/_(idle|attack)_\d+$/, '_breached'),
                      frame: { ...m.frame, key: wKey },
                      src: wreck.canvas,
                      depthSrc: wreck.depthCanvas,
                    } as MappedGameFrame & { depthSrc?: CanvasImageSource });
                  }
                }
                applyVoxelEntry({ ...entry, manifest: baked.manifest }, baked.canvas, extra, baked.depthCanvas);
              }
            } catch (err) {
              console.warn(`[voxel-atlas] entry "${entry.name}" gagal:`, err);
            }
            report((i + 1) / total, entry.name);
            if (i % 6 === 5) await new Promise<void>((r) => setTimeout(r, 0));
          }
          bakeVoxelBannerFrames();
          loadInfo = { themeId: activeThemeId, serverEntries: serverEntries.length, source: 'baked' };
          if (activeThemeId !== 'default' && serverEntries.length > 0) {
            const rectsObj: Record<
              string,
              { x: number; y: number; w: number; h: number; anchorX: number; anchorY: number }
            > = {};
            for (const [key, r] of rects.entries()) {
              if (key === 'fallback' || key.startsWith('banner_voxel_')) continue;
              rectsObj[key] = {
                x: Math.round(r.u0 * width),
                y: Math.round(r.v0 * height),
                w: Math.max(1, Math.round((r.u1 - r.u0) * width)),
                h: Math.max(1, Math.round((r.v1 - r.v0) * height)),
                anchorX: r.anchorX,
                anchorY: r.anchorY,
              };
            }
            void saveServerVoxelThemeAtlas(activeThemeId, {
              manifest: {
                schemaVersion: 9,
                size: width,
                ppv: VOXEL_ATLAS_PPV,
                themeUpdatedAt,
                rects: rectsObj,
              },
              pngDataUrl: canvas.toDataURL('image/png'),
            }).catch(() => {
              /* optional server cache save */
            });
          }
        } finally {
          atlasObj.version += 1;
          onReady();
        }
      })();
    },
  };

  return atlasObj;
}
