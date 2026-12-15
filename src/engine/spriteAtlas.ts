import type {
  FacingAngle,
  FactionSide,
  StructureType,
  UnitAnimState,
  UnitTypeId,
} from '../types/game';
import { bakeSpritesheetNative, buildAssetById, mapFramesToGameKeys, type BakeManifestFrame, type BakeResult } from './voxel';
import { VOXEL_ASSET_REGISTRY, VOXEL_REGISTRY_BY_ID } from '../data/voxelAssetRegistry';

// Session cache for runtime-baked theme sheets (shipped atlas file bypasses baking entirely).
const voxBakeCache = new Map<string, BakeResult>();
function voxCacheKey(entry: VoxelLibraryEntry): string {
  const json = JSON.stringify(entry.character ?? {});
  let h = 5381;
  for (let i = 0; i < json.length; i++) h = ((h << 5) + h + json.charCodeAt(i)) >>> 0;
  return `${entry.registryId ?? entry.name}|${json.length}|${h.toString(36)}`;
}
import type { VoxelLibraryEntry } from '../types/voxel';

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
  ) => AtlasSpriteRect;
  getTreeSprite: (variant: number, flip?: boolean, sizeTier?: 0 | 1) => AtlasSpriteRect;
  getBannerSprite: (side: FactionSide, frame: number) => AtlasSpriteRect;
  getShadowSprite: (size: 'sm' | 'md' | 'lg') => AtlasSpriteRect;
  getDigitSprite: (digit: number) => AtlasSpriteRect;
  loadNanoBananaSheets: (onReady: () => void) => void;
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

function dirSign(angle: FacingAngle): { sx: number; front: boolean } {
  return {
    sx: angle === 0 || angle === 2 ? 1 : -1,
    front: angle === 0 || angle === 1,
  };
}

// Section 1: Ultra-crisp 1/4-scale micro-pixel soldiers (~3x4px infantry, ~5x5px cavalry)
function paintSoldierSprite(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  unitType: UnitTypeId,
  side: FactionSide,
  angle: FacingAngle,
  anim: UnitAnimState,
  frame: number,
) {
  const { sx, front } = dirSign(angle);
  const atkColor =
    unitType === 'shieldman' && side === 'attacker'
      ? '#9A783C' // Ochre vanguard shields
      : side === 'attacker'
        ? '#A62C22' // Crimson Han/Shu troops
        : '#3A5B84'; // Slate-blue Wei defenders
  const atkDark =
    unitType === 'shieldman' && side === 'attacker'
      ? '#5E4721'
      : side === 'attacker'
        ? '#5C1712'
        : '#1E314A';
  const trim = side === 'attacker' ? '#E2B659' : '#A9C2E0';
  const steel = '#D6DCE3';
  const skin = '#E2BC96';
  const wood = '#744D29';
  const outline = '#1A130D';

  // Center feet inside 8x8 cell (ox+1..ox+7, oy+1..oy+7)
  const cx = ox + 4;
  const cy = oy + 6;

  if (unitType === 'heavy_cavalry' || unitType === 'horse_archer') {
    const horseBody = side === 'attacker' ? '#704224' : '#4E382A';
    if (anim === 'death') {
      px(ctx, cx, cy, -2, -2, 4, 2, horseBody);
      px(ctx, cx, cy, -1, -2, 2, 1, atkColor);
      px(ctx, cx, cy, sx > 0 ? 2 : -3, -1, 1, 1, outline);
      return;
    }
    const sit = anim === 'rest' ? 1 : 0;
    const gallop = anim === 'attack' ? (frame % 2 === 0 ? 0 : 1) : frame % 2;
    // Compact 5x5 horse + rider
    px(ctx, cx, cy, -2, -3 + sit, 4, 2, horseBody);
    px(ctx, cx, cy, sx > 0 ? 1 : -2, -4 + sit, 2, 1, horseBody); // horse head/neck
    px(ctx, cx, cy, -2 + gallop, -1 + sit, 1, 1, outline); // front/hind leg stride
    px(ctx, cx, cy, 1 - gallop, -1 + sit, 1, 1, outline);
    px(ctx, cx, cy, -1, -5 + sit, 2, 2, atkColor); // armored rider
    px(ctx, cx, cy, -1, -6 + sit, 1, 1, front ? trim : steel); // helmet
    if (unitType === 'heavy_cavalry') {
      if (anim === 'attack') {
        px(ctx, cx, cy, sx > 0 ? 1 : -3, -4 + sit, 3, 1, steel);
      } else {
        px(ctx, cx, cy, sx > 0 ? 1 : -1, -6 + sit, 1, 3, steel);
      }
    } else {
      px(ctx, cx, cy, sx > 0 ? 1 : -2, -5 + sit, 1, 2, '#D4A54F');
    }
    return;
  }

  if (anim === 'death') {
    px(ctx, cx, cy, -2, -1, 4, 1, outline);
    px(ctx, cx, cy, -1, -2, 3, 1, atkColor);
    px(ctx, cx, cy, sx > 0 ? -2 : 1, -2, 1, 1, trim);
    return;
  }

  const isArcher =
    unitType === 'archer' || unitType === 'crossbowman' || unitType === 'fire_archer';
  const tunic = isArcher && side === 'attacker' ? '#516B37' : atkColor;
  const tunicDark = isArcher && side === 'attacker' ? '#314220' : atkDark;
  const bob = anim === 'rest' ? 1 : anim === 'attack' && frame % 2 === 0 ? 0 : 0;

  // Compact ~3x4px soldier (with 1px weapon glint -> <= 5x5px total)
  if (anim === 'rest') {
    px(ctx, cx, cy, -1, -1, 2, 1, tunicDark);
  } else {
    px(ctx, cx, cy, frame % 2 === 0 ? -1 : 0, -1, 1, 1, '#241C15');
    px(ctx, cx, cy, frame % 2 === 0 ? 0 : -1, -1, 1, 1, tunicDark);
  }
  px(ctx, cx, cy, -1, -3 + bob, 2, 2, tunic);
  px(ctx, cx, cy, -1, -4 + bob, 2, 1, front ? skin : tunicDark);
  px(ctx, cx, cy, sx > 0 ? 0 : -1, -5 + bob, 1, 1, trim);

  if (unitType === 'spearman' || unitType === 'halberdier') {
    if (anim === 'attack') {
      px(ctx, cx, cy, sx > 0 ? 1 : -2, -3 + bob, 2, 1, steel);
    } else {
      px(ctx, cx, cy, sx > 0 ? 1 : -2, -5 + bob, 1, 3, wood);
      px(ctx, cx, cy, sx > 0 ? 1 : -2, -6 + bob, 1, 1, steel);
    }
  } else if (unitType === 'shieldman') {
    px(ctx, cx, cy, -sx * 2, -3 + bob, 1, 2, '#C89E4F');
    px(ctx, cx, cy, sx > 0 ? 1 : -1, -3 + bob, 1, 1, steel);
  } else if (isArcher) {
    const bowCol = unitType === 'fire_archer' ? '#E87428' : '#C4954D';
    px(ctx, cx, cy, sx > 0 ? 1 : -2, -4 + bob, 1, 2, bowCol);
    if (anim === 'attack') {
      px(ctx, cx, cy, sx > 0 ? 2 : -3, -3 + bob, 1, 1, unitType === 'fire_archer' ? '#FFB547' : steel);
    }
  }
}

// Fallback procedural siege engines scaled cleanly against 5x5 troops & 112px gatehouse
function paintSiegeFallback(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  unitType: UnitTypeId,
  angle: FacingAngle,
  anim: UnitAnimState,
  frame: number,
) {
  const { sx } = dirSign(angle);
  const woodDark = '#4D321C';
  const woodMid = '#7D5430';
  const woodLight = '#A8784A';
  const iron = '#8F969E';
  const cx = ox + 24;
  const cy = oy + 40;

  if (unitType === 'trebuchet') {
    px(ctx, cx, cy, -8, -4, 16, 4, woodDark);
    px(ctx, cx, cy, -7, -5, 14, 2, woodMid);
    px(ctx, cx, cy, -5, -14, 2, 10, woodMid);
    px(ctx, cx, cy, 3, -14, 2, 10, woodMid);
    if (anim === 'attack' && frame % 2 === 1) {
      px(ctx, cx, cy, -1, -22, 2, 10, woodLight);
      px(ctx, cx, cy, -3, -24, 3, 3, '#D97B29');
    } else {
      px(ctx, cx, cy, -8 * sx, -17, 15 * sx, 2, woodLight);
      px(ctx, cx, cy, 3 * sx, -13, 3, 4, iron);
    }
  } else if (unitType === 'siege_tower') {
    px(ctx, cx, cy, -6, -22, 12, 20, woodDark);
    px(ctx, cx, cy, -5, -20, 10, 17, woodMid);
    px(ctx, cx, cy, -5, -12, 10, 1, woodLight);
    px(ctx, cx, cy, -5, -6, 10, 1, woodLight);
    px(ctx, cx, cy, -5, -2, 3, 3, '#241B13');
    px(ctx, cx, cy, 2, -2, 3, 3, '#241B13');
  } else if (unitType === 'battering_ram') {
    px(ctx, cx, cy, -8, -9, 16, 7, woodDark);
    px(ctx, cx, cy, -9, -11, 18, 4, woodMid);
    px(ctx, cx, cy, sx * 6, -6, sx * 4, 3, iron);
  } else {
    // Scaling ladder
    for (let i = 0; i < 8; i++) {
      px(ctx, cx, cy, -4 + i * 0.9 * sx, -2 - i * 2.5, 1, 2, woodDark);
      px(ctx, cx, cy, -1 + i * 0.9 * sx, -2 - i * 2.5, 1, 2, woodDark);
      px(ctx, cx, cy, -3 + i * 0.9 * sx, -1 - i * 2.5, 4, 1, woodLight);
    }
  }
}

// TRUE 2:1 Isometric Continuous Stone Walls, Bridges, and Fallback Buildings
function paintIsoWallSegment(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  dir: 'se' | 'sw' | 'corner',
  breached: boolean,
) {
  const cx = ox + 64;
  const cy = oy + 86;

  if (breached) {
    // Broken stone rubble mound with dark shadow and timber splinters
    ctx.fillStyle = 'rgba(28, 22, 16, 0.35)';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 2, 24, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6E6454';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 5, 20, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    px(ctx, cx, cy, -12, -10, 9, 5, '#968B78');
    px(ctx, cx, cy, 2, -9, 10, 5, '#7A705F');
    px(ctx, cx, cy, -5, -13, 7, 4, '#B5AA96');
    px(ctx, cx, cy, -9, -6, 6, 3, '#544C40');
    px(ctx, cx, cy, 4, -5, 5, 3, '#8C816F');
    return;
  }

  if (dir === 'corner') {
    // Corner bastion block connecting SE and SW walls cleanly
    const bw = 20;
    const bd = 10;
    const wallH = 26;
    ctx.fillStyle = '#C6BFA9';
    ctx.beginPath();
    ctx.moveTo(cx, cy - wallH - bd * 2);
    ctx.lineTo(cx + bw, cy - wallH - bd);
    ctx.lineTo(cx, cy - wallH);
    ctx.lineTo(cx - bw, cy - wallH - bd);
    ctx.closePath();
    ctx.fill();

    // Left (SW-facing, lit) face matching Watchtower/Gatehouse lighting
    ctx.fillStyle = '#ABA08A';
    ctx.beginPath();
    ctx.moveTo(cx - bw, cy - wallH - bd);
    ctx.lineTo(cx, cy - wallH);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx - bw, cy - bd);
    ctx.closePath();
    ctx.fill();

    // Right (SE-facing, shaded) face
    ctx.fillStyle = '#877D6B';
    ctx.beginPath();
    ctx.moveTo(cx, cy - wallH);
    ctx.lineTo(cx + bw, cy - wallH - bd);
    ctx.lineTo(cx + bw, cy - bd);
    ctx.lineTo(cx, cy);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#332C24';
    ctx.lineWidth = 1;
    ctx.stroke();
    return;
  }

  // Exact 2:1 isometric wall segment: step=32 world => ΔisoX=35.84px, ΔisoY=17.92px
  // Draw half-span 19px (total 38px) with NO vertical seam strokes so adjacent segments fuse seamlessly!
  const hw = 19;
  const hd = 9.5;
  const wallH = 25;
  const thickX = 8;
  const thickY = 4;

  const isSE = dir === 'se'; // SE: (-hw, -hd) -> (+hw, +hd). SW: (-hw, +hd) -> (+hw, -hd)
  const yL = isSE ? -hd : hd;
  const yR = isSE ? hd : -hd;
  const bxOff = isSE ? thickX : -thickX;
  const byOff = -thickY;

  // Soft ground contact shadow strip along base of masonry
  ctx.fillStyle = 'rgba(26, 20, 14, 0.30)';
  ctx.beginPath();
  ctx.moveTo(cx - hw, cy + yL);
  ctx.lineTo(cx + hw, cy + yR);
  ctx.lineTo(cx + hw - bxOff * 0.45, cy + yR + 3.5);
  ctx.lineTo(cx - hw - bxOff * 0.45, cy + yL + 3.5);
  ctx.closePath();
  ctx.fill();

  // Front vertical masonry face (warm sandstone matching Nano Banana Gatehouse & Watchtower)
  ctx.fillStyle = isSE ? '#ACA08B' : '#8A7F6D';
  ctx.beginPath();
  ctx.moveTo(cx - hw, cy + yL - wallH);
  ctx.lineTo(cx + hw, cy + yR - wallH);
  ctx.lineTo(cx + hw, cy + yR);
  ctx.lineTo(cx - hw, cy + yL);
  ctx.closePath();
  ctx.fill();

  // Subtle base plinth darkening for architectural weight
  ctx.fillStyle = isSE ? 'rgba(60, 50, 38, 0.22)' : 'rgba(42, 35, 26, 0.24)';
  ctx.beginPath();
  ctx.moveTo(cx - hw, cy + yL - 4);
  ctx.lineTo(cx + hw, cy + yR - 4);
  ctx.lineTo(cx + hw, cy + yR);
  ctx.lineTo(cx - hw, cy + yL);
  ctx.closePath();
  ctx.fill();

  // Horizontal stone masonry courses (following exact 2:1 slope)
  ctx.strokeStyle = isSE ? 'rgba(72, 62, 48, 0.36)' : 'rgba(48, 40, 31, 0.40)';
  ctx.lineWidth = 1;
  for (let row = 5; row < wallH; row += 5) {
    ctx.beginPath();
    ctx.moveTo(cx - hw, cy + yL - row);
    ctx.lineTo(cx + hw, cy + yR - row);
    ctx.stroke();
  }

  // Staggered vertical stone brick joints
  for (let row = 0; row < 4; row++) {
    const y0 = row * 5;
    const y1 = y0 + 5;
    const offset = row % 2 === 0 ? -0.55 : -0.2;
    for (let t = offset; t <= 0.8; t += 0.65) {
      const jx = cx + hw * t;
      const jy = cy + (isSE ? hd * t : -hd * t);
      ctx.beginPath();
      ctx.moveTo(jx, jy - y0);
      ctx.lineTo(jx, jy - y1);
      ctx.stroke();
    }
  }

  // Crisp bottom & top front rim strokes only (NO vertical end-cap seams!)
  ctx.strokeStyle = '#3A3227';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - hw, cy + yL);
  ctx.lineTo(cx + hw, cy + yR);
  ctx.stroke();

  // Top parapet stone walkway
  ctx.fillStyle = isSE ? '#CBC2AF' : '#BFB6A2';
  ctx.beginPath();
  ctx.moveTo(cx - hw, cy + yL - wallH);
  ctx.lineTo(cx + hw, cy + yR - wallH);
  ctx.lineTo(cx + hw + bxOff, cy + yR - wallH + byOff);
  ctx.lineTo(cx - hw + bxOff, cy + yL - wallH + byOff);
  ctx.closePath();
  ctx.fill();

  // Back lip stroke & inner parapet edge
  ctx.strokeStyle = '#4B4235';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - hw + bxOff, cy + yL - wallH + byOff);
  ctx.lineTo(cx + hw + bxOff, cy + yR - wallH + byOff);
  ctx.moveTo(cx - hw, cy + yL - wallH);
  ctx.lineTo(cx + hw, cy + yR - wallH);
  ctx.stroke();

  // Uniformly spaced 2:1 sloped battlement merlons (seamless across 36px step)
  const merlonTs = [-0.75, -0.25, 0.25, 0.75];
  const mw = 3.2;
  const md = isSE ? 1.6 : -1.6;
  const mh = 4.2;
  for (const t of merlonTs) {
    const mx = cx + hw * t;
    const my = cy + (isSE ? hd * t : -hd * t) - wallH;
    // Merlon front face
    ctx.fillStyle = isSE ? '#C4BBA7' : '#9E9482';
    ctx.beginPath();
    ctx.moveTo(mx - mw, my - md);
    ctx.lineTo(mx + mw, my + md);
    ctx.lineTo(mx + mw, my + md - mh);
    ctx.lineTo(mx - mw, my - md - mh);
    ctx.closePath();
    ctx.fill();
    // Merlon bright stone cap
    ctx.fillStyle = '#DDD5C4';
    ctx.beginPath();
    ctx.moveTo(mx - mw, my - md - mh);
    ctx.lineTo(mx + mw, my + md - mh);
    ctx.lineTo(mx + mw + bxOff * 0.28, my + md - mh + byOff * 0.28);
    ctx.lineTo(mx - mw + bxOff * 0.28, my - md - mh + byOff * 0.28);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#3E362B';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
}

function paintStructureFallback(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  type: StructureType,
  angle: FacingAngle,
  breached: boolean,
) {
  if (type === 'wall_h') {
    paintIsoWallSegment(ctx, ox, oy, angle === 1 || angle === 3 ? 'sw' : 'se', breached);
    return;
  }
  if (type === 'wall_v') {
    // wall_v ALWAYS runs along the SW/NE axis (world Y), preventing double-flip bugs
    paintIsoWallSegment(ctx, ox, oy, 'sw', breached);
    return;
  }
  if (type === 'wall_corner') {
    paintIsoWallSegment(ctx, ox, oy, 'corner', breached);
    return;
  }

  const cx = ox + 64;
  const cy = oy + 96;
  const { sx } = dirSign(angle);

  if (breached) {
    paintIsoWallSegment(ctx, ox, oy, 'se', true);
    return;
  }

  if (type === 'bridge') {
    // Authentic Chinese arched stone bridge matching warm sandstone masonry (4 orientations):
    // angle 0 = SE-NW (\), angle 1 = SW-NE (/), angle 2 = Horizontal (—) river span, angle 3 = Vertical (|)
    const bcx = ox + 64;
    const bcy = oy + 68;

    let ux = 1;
    let uy = 0;
    let spanHalf = 46; // wide enough to plant firmly on both riverbanks
    let deckHalfW = 11;

    if (angle === 0) {
      // SE-NW (\) crossing world-X (East/West fortress moat gates & diagonal river bends)
      ux = 0.894;
      uy = 0.447;
      spanHalf = 40;
      deckHalfW = 11;
    } else if (angle === 1) {
      // SW-NE (/) crossing world-Y (North/South fortress moat gates & diagonal river bends)
      ux = 0.894;
      uy = -0.447;
      spanHalf = 40;
      deckHalfW = 11;
    } else if (angle === 2) {
      // Horizontal (—) wide arched span over vertical central river
      ux = 1.0;
      uy = 0.0;
      spanHalf = 48;
      deckHalfW = 12;
    } else {
      // Vertical (|) arched span over horizontal river
      ux = 0.0;
      uy = 1.0;
      spanHalf = 28;
      deckHalfW = 13;
    }

    // Screen-space perpendicular for bridge deck width (always tilted cleanly for 2.5D top-down readability)
    let vx = -uy;
    let vy = ux * 0.55;
    if (angle === 2) {
      vx = 0;
      vy = 1.0;
    } else if (angle === 3) {
      vx = 1.0;
      vy = 0;
    } else if (angle === 0) {
      vx = -0.894;
      vy = 0.447;
    } else if (angle === 1) {
      vx = 0.894;
      vy = 0.447;
    }
    const vLen = Math.hypot(vx, vy) || 1;
    vx /= vLen;
    vy /= vLen;

    const archLift = (t: number) => Math.sin(t * Math.PI) * 11; // graceful Chinese humpback arch
    const pt = (t: number, side: number, liftScale = 1, extraY = 0) => {
      const s = (t * 2 - 1) * spanHalf;
      const lift = archLift(t) * liftScale;
      return {
        x: bcx + ux * s + vx * side * deckHalfW,
        y: bcy + uy * s + vy * side * deckHalfW - lift + extraY,
      };
    };

    const steps = 16;

    // 1. Soft dark shadow cast onto the water underneath the bridge
    ctx.fillStyle = 'rgba(14, 24, 28, 0.42)';
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const p = pt(i / steps, -1.05, 0, 12);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    for (let i = steps; i >= 0; i--) {
      const p = pt(i / steps, 1.15, 0, 14);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fill();

    // 2. Far stone parapet wall & carved posts (drawn behind roadway deck)
    ctx.fillStyle = '#9C907B';
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const p = pt(i / steps, -1, 1, -5.5);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    for (let i = steps; i >= 0; i--) {
      const p = pt(i / steps, -1, 1, 0.5);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#3F3529';
    ctx.lineWidth = 1;
    ctx.stroke();

    for (let i = 0; i <= 6; i++) {
      const p = pt(i / 6, -1, 1, -7.5);
      ctx.fillStyle = '#C9BDA5';
      ctx.fillRect(Math.round(p.x - 1.5), Math.round(p.y), 3, 4);
      ctx.fillStyle = '#3F3529';
      ctx.fillRect(Math.round(p.x - 1.5), Math.round(p.y), 3, 1);
    }

    // 3. Arched stone roadway deck (warm weathered sandstone slabs)
    ctx.fillStyle = '#C7BCA5';
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const p = pt(i / steps, -1, 1, 0);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    for (let i = steps; i >= 0; i--) {
      const p = pt(i / steps, 1, 1, 0);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fill();

    // Flagstone slab seams & subtle worn earth wheel-track across center of deck
    ctx.strokeStyle = 'rgba(72, 60, 46, 0.35)';
    ctx.lineWidth = 1;
    for (let i = 1; i < steps; i++) {
      const a = pt(i / steps, -0.95, 1, 0);
      const b = pt(i / steps, 0.95, 1, 0);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(138, 118, 88, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const p = pt(i / steps, 0, 1, 0);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();

    // 4. Front masonry arch facade & shadowed water vault underneath!
    // Dark vaulted underside shadow
    ctx.fillStyle = '#2B2823';
    ctx.beginPath();
    const vaultL = pt(0.22, 1, 0, 11);
    const vaultR = pt(0.78, 1, 0, 11);
    ctx.moveTo(vaultL.x, vaultL.y);
    for (let i = 3; i <= steps - 3; i++) {
      const p = pt(i / steps, 1, 1.0, 2.5);
      ctx.lineTo(p.x, p.y);
    }
    ctx.lineTo(vaultR.x, vaultR.y);
    ctx.closePath();
    ctx.fill();

    // Masonry arch face & bank abutments (left + right solid piers with semicircular cutout)
    ctx.fillStyle = '#8F836F';
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const p = pt(i / steps, 1, 1, 0);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    // Right bank abutment down to water/bank
    const rFoot = pt(1, 1, 0, 9);
    const rPier = pt(0.76, 1, 0, 11);
    ctx.lineTo(rFoot.x, rFoot.y);
    ctx.lineTo(rPier.x, rPier.y);
    // Curved arch intrados (carves out the central water arch!)
    for (let i = 12; i >= 4; i--) {
      const t = i / steps;
      const archCurve = Math.sin(((t - 0.24) / 0.52) * Math.PI) * 10.5;
      const p = pt(t, 1, 0, 11 - archCurve);
      ctx.lineTo(p.x, p.y);
    }
    const lPier = pt(0.24, 1, 0, 11);
    const lFoot = pt(0, 1, 0, 9);
    ctx.lineTo(lPier.x, lPier.y);
    ctx.lineTo(lFoot.x, lFoot.y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#3A3126';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Voussoir arch highlight ring
    ctx.strokeStyle = '#C7BAA2';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 4; i <= 12; i++) {
      const t = i / steps;
      const archCurve = Math.sin(((t - 0.24) / 0.52) * Math.PI) * 10.5;
      const p = pt(t, 1, 0, 9.5 - archCurve);
      if (i === 4) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();

    // 5. Near stone parapet wall & carved Chinese balustrade posts
    ctx.fillStyle = '#B5A992';
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const p = pt(i / steps, 1, 1, -5.5);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    for (let i = steps; i >= 0; i--) {
      const p = pt(i / steps, 1, 1, 0.5);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#3A3126';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Cap rail highlight
    ctx.strokeStyle = '#DFD5BF';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const p = pt(i / steps, 1, 1, -5.5);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();

    // Carved square stone finials along near parapet
    for (let i = 0; i <= 6; i++) {
      const p = pt(i / 6, 1, 1, -8);
      ctx.fillStyle = '#DDD2BC';
      ctx.fillRect(Math.round(p.x - 1.5), Math.round(p.y), 3, 5);
      ctx.fillStyle = '#4A3F31';
      ctx.fillRect(Math.round(p.x - 1.5), Math.round(p.y + 4), 3, 1);
      ctx.fillRect(Math.round(p.x - 1.5), Math.round(p.y), 3, 1);
    }
    return;
  }

  if (type === 'palisade') {
    // True 2:1 isometric timber palisade aligned along SE (angle 0/2) or SW (angle 1/3)
    const dir = angle % 2 === 0 ? 1 : -1;
    ctx.strokeStyle = 'rgba(24, 18, 12, 0.35)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - 22 * dir, cy - 11);
    ctx.lineTo(cx + 22 * dir, cy + 11);
    ctx.stroke();

    ctx.strokeStyle = '#4B301B';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx - 20 * dir, cy - 15);
    ctx.lineTo(cx + 20 * dir, cy + 5);
    ctx.stroke();

    for (let i = -20; i <= 20; i += 4) {
      const lx = i * dir;
      const ly = Math.round(i * 0.5); // Exact 2:1 isometric slope!
      px(ctx, cx, cy, lx - 1, ly - 15, 3, 16, '#5A3A21');
      px(ctx, cx, cy, lx - 1, ly - 15, 1, 15, '#7E5432');
      px(ctx, cx, cy, lx, ly - 17, 2, 2, '#9A6C45');
    }
    return;
  }

  if (type === 'camp') {
    // True 2:1 Isometric Han/Three Kingdoms War Camp (main command pavilion + supply tent + flag)
    const f = angle % 2 === 0 ? 1 : -1;
    ctx.fillStyle = 'rgba(28, 21, 14, 0.28)';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 19);
    ctx.lineTo(cx + 38, cy);
    ctx.lineTo(cx, cy + 19);
    ctx.lineTo(cx - 38, cy);
    ctx.closePath();
    ctx.fill();

    const isoPt = (u: number, v: number, z = 0) => ({
      x: cx + (u - v) * f,
      y: cy + (u + v) * 0.5 - z,
    });

    const fillPoly = (pts: { x: number; y: number }[], fill: string, stroke?: string) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    };

    fillPoly(
      [isoPt(10, -14, 0), isoPt(10, 8, 0), isoPt(10, 8, 10), isoPt(10, -14, 10)],
      '#9B8968',
      '#2E2216',
    );
    fillPoly(
      [isoPt(-16, 8, 0), isoPt(10, 8, 0), isoPt(10, 8, 10), isoPt(-16, 8, 10)],
      '#D6C5A1',
      '#2E2216',
    );
    fillPoly(
      [isoPt(-7, 8, 0), isoPt(1, 8, 0), isoPt(1, 8, 8), isoPt(-7, 8, 8)],
      '#2A1E15',
    );
    fillPoly(
      [isoPt(-17, -15, 9), isoPt(11, -15, 9), isoPt(11, -3, 21), isoPt(-17, -3, 21)],
      '#78261D',
      '#2E1912',
    );
    fillPoly(
      [isoPt(-17, 9, 9), isoPt(11, 9, 9), isoPt(11, -3, 21), isoPt(-17, -3, 21)],
      '#A63628',
      '#2E1912',
    );
    fillPoly(
      [isoPt(10, -14, 10), isoPt(10, 8, 10), isoPt(10, -3, 21)],
      '#B59F7A',
      '#2E2216',
    );
    ctx.strokeStyle = '#E0B452';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const e0 = isoPt(-16, 9, 9);
    const e1 = isoPt(10, 9, 9);
    ctx.moveTo(e0.x, e0.y);
    ctx.lineTo(e1.x, e1.y);
    ctx.stroke();

    fillPoly(
      [isoPt(-22, -8, 0), isoPt(-8, -8, 0), isoPt(-8, -8, 6), isoPt(-22, -8, 6)],
      '#C2B08B',
      '#2E2216',
    );
    fillPoly(
      [isoPt(-23, -7, 5.5), isoPt(-7, -7, 5.5), isoPt(-15, -14, 13)],
      '#8C6E46',
      '#2E2216',
    );
    fillPoly(
      [isoPt(-7, -7, 5.5), isoPt(-7, -19, 5.5), isoPt(-15, -14, 13)],
      '#6E5434',
      '#2E2216',
    );

    const poleBase = isoPt(14, 10, 0);
    const poleTop = isoPt(14, 10, 32);
    ctx.strokeStyle = '#3B2616';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(poleBase.x, poleBase.y);
    ctx.lineTo(poleTop.x, poleTop.y);
    ctx.stroke();
    fillPoly(
      [
        { x: poleTop.x, y: poleTop.y },
        { x: poleTop.x + 12 * f, y: poleTop.y + 3 },
        { x: poleTop.x + 9 * f, y: poleTop.y + 6 },
        { x: poleTop.x + 12 * f, y: poleTop.y + 9 },
        { x: poleTop.x, y: poleTop.y + 8 },
      ],
      '#C93626',
      '#4A1510',
    );
    px(ctx, poleTop.x, poleTop.y, f > 0 ? 1 : -8, 3, 7, 1, '#E6BA55');
    return;
  }

  if (type === 'rice_paddy') {
    // Isometric flooded terraced rice paddy fallback until Nano Banana sheet loads
    ctx.fillStyle = '#6A5B3E';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 26);
    ctx.lineTo(cx + 50, cy - 2);
    ctx.lineTo(cx, cy + 22);
    ctx.lineTo(cx - 50, cy - 2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = angle % 2 === 0 ? '#5D9B52' : '#A9A148';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 22);
    ctx.lineTo(cx + 42, cy - 2);
    ctx.lineTo(cx, cy + 18);
    ctx.lineTo(cx - 42, cy - 2);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#7AA8B0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 22, cy - 11);
    ctx.lineTo(cx + 22, cy + 9);
    ctx.stroke();
    return;
  }

  // Fallback block for buildings until Nano Banana sheet finishes loading (~30ms)
  px(ctx, cx, cy, -24, -22, 48, 22, '#7C7466');
  px(ctx, cx, cy, -26, -32, 52, 12, '#343C45');
}

// Flood-fill remove pure exterior white background from Nano Banana sprite cell
function extractCellWithCleanAlpha(
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  targetW: number,
  targetH: number,
  flipX: boolean,
  tintDark = 1.0,
  ySquash = 1.0,
  featherGroundDecal = false,
  cleanTreeRoots = false,
): HTMLCanvasElement {
  const tmp = document.createElement('canvas');
  tmp.width = sw;
  tmp.height = sh;
  const tctx = tmp.getContext('2d')!;
  tctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

  const imgData = tctx.getImageData(0, 0, sw, sh);
  const d = imgData.data;
  const visited = new Uint8Array(sw * sh);
  const stack = new Int32Array(sw * sh);
  let sp = 0;

  const isBg = (idx: number) => {
    const p = idx * 4;
    const r = d[p];
    const g = d[p + 1];
    const b = d[p + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    if (cleanTreeRoots) {
      // Aggressive white + pale-grey paper wash removal for vegetation & tree root shadows
      return (minC > 196 && maxC - minC < 34) || (r + g + b) / 3 > 218;
    }
    if (featherGroundDecal) {
      return (minC > 218 && maxC - minC < 34) || (r + g + b) / 3 > 234;
    }
    return minC > 224 && maxC - minC < 26;
  };

  // Seed flood fill from all 4 borders of the cell
  for (let x = 0; x < sw; x++) {
    const top = x;
    const bot = (sh - 1) * sw + x;
    if (isBg(top)) {
      visited[top] = 1;
      stack[sp++] = top;
    }
    if (isBg(bot) && !visited[bot]) {
      visited[bot] = 1;
      stack[sp++] = bot;
    }
  }
  for (let y = 0; y < sh; y++) {
    const left = y * sw;
    const right = y * sw + (sw - 1);
    if (isBg(left) && !visited[left]) {
      visited[left] = 1;
      stack[sp++] = left;
    }
    if (isBg(right) && !visited[right]) {
      visited[right] = 1;
      stack[sp++] = right;
    }
  }

  while (sp > 0) {
    const cur = stack[--sp];
    d[cur * 4 + 3] = 0;
    const cx = cur % sw;
    const cy = (cur / sw) | 0;
    if (cx > 0) {
      const n = cur - 1;
      if (!visited[n] && isBg(n)) {
        visited[n] = 1;
        stack[sp++] = n;
      }
    }
    if (cx < sw - 1) {
      const n = cur + 1;
      if (!visited[n] && isBg(n)) {
        visited[n] = 1;
        stack[sp++] = n;
      }
    }
    if (cy > 0) {
      const n = cur - sw;
      if (!visited[n] && isBg(n)) {
        visited[n] = 1;
        stack[sp++] = n;
      }
    }
    if (cy < sh - 1) {
      const n = cur + sw;
      if (!visited[n] && isBg(n)) {
        visited[n] = 1;
        stack[sp++] = n;
      }
    }
  }

  // Also punch out enclosed interior pure-white holes (courtyards, rafters, branches, root gaps)
  const holeMinC = cleanTreeRoots ? 202 : 235;
  const holeSat = cleanTreeRoots ? 28 : 18;
  for (let i = 0; i < sw * sh; i++) {
    const p = i * 4;
    if (d[p + 3] === 0) continue;
    const r = d[p];
    const g = d[p + 1];
    const b = d[p + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    if (minC >= holeMinC && maxC - minC <= holeSat) {
      d[p + 3] = 0;
    }
  }

  // Root-zone white/grey watercolor halo cleanup specifically for tree sprites
  if (cleanTreeRoots) {
    const rootStartY = Math.floor(sh * 0.62);
    for (let y = rootStartY; y < sh; y++) {
      const row = y * sw;
      for (let x = 0; x < sw; x++) {
        const p = (row + x) * 4;
        if (d[p + 3] === 0) continue;
        const r = d[p];
        const g = d[p + 1];
        const b = d[p + 2];
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const sat = maxC - minC;
        const lum = (r + g + b) / 3;
        // Strip pale grey/white ground patches around roots & convert residual grey shadow into soft dark earth shadow
        if (sat < 30 && lum > 176) {
          d[p + 3] = 0;
        } else if (sat < 26 && lum > 138) {
          const fade = Math.max(0, 1 - (lum - 138) / 42);
          d[p] = 44;
          d[p + 1] = 35;
          d[p + 2] = 25;
          d[p + 3] = Math.round(d[p + 3] * fade * 0.45);
        }
      }
    }
    // 2-pass edge de-halo around leaves & trunk borders
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 1; y < sh - 1; y++) {
        for (let x = 1; x < sw - 1; x++) {
          const idx = y * sw + x;
          const p = idx * 4;
          if (d[p + 3] === 0) continue;
          const borderEmpty =
            d[(idx - 1) * 4 + 3] < 40 ||
            d[(idx + 1) * 4 + 3] < 40 ||
            d[(idx - sw) * 4 + 3] < 40 ||
            d[(idx + sw) * 4 + 3] < 40;
          if (!borderEmpty) continue;
          const lum = (d[p] + d[p + 1] + d[p + 2]) / 3;
          const sat = Math.max(d[p], d[p + 1], d[p + 2]) - Math.min(d[p], d[p + 1], d[p + 2]);
          if (lum > 168 && sat < 45) {
            d[p + 3] = 0;
          } else if (lum > 148) {
            d[p + 3] = Math.round(d[p + 3] * 0.55);
            d[p] = Math.round(d[p] * 0.72);
            d[p + 1] = Math.round(d[p + 1] * 0.75);
            d[p + 2] = Math.round(d[p + 2] * 0.68);
          }
        }
      }
    }
  }

  if (featherGroundDecal) {
    // Organic ground-decal edge feathering (2-pass distance transform + de-whitening)
    // so rice paddies and crop fields melt seamlessly into the ochre/olive landscape
    const featherPx = Math.max(10, Math.round(Math.min(sw, sh) * 0.045));
    const dist = new Uint16Array(sw * sh);
    for (let i = 0; i < sw * sh; i++) {
      dist[i] = d[i * 4 + 3] === 0 ? 0 : featherPx;
    }
    for (let y = 0; y < sh; y++) {
      const row = y * sw;
      for (let x = 0; x < sw; x++) {
        const idx = row + x;
        let v = dist[idx];
        if (v === 0) continue;
        if (x > 0 && dist[idx - 1] + 1 < v) v = dist[idx - 1] + 1;
        if (y > 0 && dist[idx - sw] + 1 < v) v = dist[idx - sw] + 1;
        dist[idx] = v;
      }
    }
    for (let y = sh - 1; y >= 0; y--) {
      const row = y * sw;
      for (let x = sw - 1; x >= 0; x--) {
        const idx = row + x;
        let v = dist[idx];
        if (v === 0) continue;
        if (x < sw - 1 && dist[idx + 1] + 1 < v) v = dist[idx + 1] + 1;
        if (y < sh - 1 && dist[idx + sw] + 1 < v) v = dist[idx + sw] + 1;
        dist[idx] = v;
      }
    }
    for (let i = 0; i < sw * sh; i++) {
      const p = i * 4;
      if (d[p + 3] === 0) continue;
      const dt = dist[i];
      if (dt < featherPx) {
        const t = dt / featherPx;
        const smooth = t * t * (3 - 2 * t);
        // Remove white paper bleed on feathered outer watercolor wash
        const lum = (d[p] + d[p + 1] + d[p + 2]) / 3;
        if (lum > 175) {
          const pull = Math.min(0.65, ((lum - 175) / 80) * (1 - smooth * 0.6));
          d[p] = Math.round(d[p] * (1 - pull) + 162 * pull);
          d[p + 1] = Math.round(d[p + 1] * (1 - pull) + 136 * pull);
          d[p + 2] = Math.round(d[p + 2] * (1 - pull) + 92 * pull);
        }
        d[p + 3] = Math.round(d[p + 3] * smooth);
      }
      if (tintDark < 0.99) {
        d[p] = Math.round(d[p] * tintDark);
        d[p + 1] = Math.round(d[p + 1] * tintDark);
        d[p + 2] = Math.round(d[p + 2] * tintDark);
      }
    }
  } else {
    // 1px anti-halo cleanup on edge pixels bordering transparent background
    for (let y = 1; y < sh - 1; y++) {
      for (let x = 1; x < sw - 1; x++) {
        const idx = y * sw + x;
        const p = idx * 4;
        if (d[p + 3] === 0) continue;
        const borderEmpty =
          d[(idx - 1) * 4 + 3] === 0 ||
          d[(idx + 1) * 4 + 3] === 0 ||
          d[(idx - sw) * 4 + 3] === 0 ||
          d[(idx + sw) * 4 + 3] === 0;
        const lum = (d[p] + d[p + 1] + d[p + 2]) / 3;
        if (borderEmpty && lum > 198) {
          d[p + 3] = Math.round(d[p + 3] * 0.22);
          d[p] = Math.round(d[p] * 0.65);
          d[p + 1] = Math.round(d[p + 1] * 0.65);
          d[p + 2] = Math.round(d[p + 2] * 0.65);
        } else if (tintDark < 0.99) {
          d[p] = Math.round(d[p] * tintDark);
          d[p + 1] = Math.round(d[p + 1] * tintDark);
          d[p + 2] = Math.round(d[p + 2] * tintDark);
        }
      }
    }
  }

  // 2-pass edge RGB color-bleed into adjacent alpha=0 pixels so smooth downscaling
  // NEVER mixes white paper RGB into antialiased semi-transparent borders!
  for (let pass = 0; pass < 2; pass++) {
    const snap = new Uint8ClampedArray(d);
    for (let y = 1; y < sh - 1; y++) {
      const row = y * sw;
      for (let x = 1; x < sw - 1; x++) {
        const idx = row + x;
        const p = idx * 4;
        if (snap[p + 3] > 0) continue;
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let cnt = 0;
        const nIdx = [idx - 1, idx + 1, idx - sw, idx + sw];
        for (let k = 0; k < 4; k++) {
          const np = nIdx[k] * 4;
          if (snap[np + 3] > 24 || (pass === 1 && (snap[np] + snap[np + 1] + snap[np + 2]) < 740 && snap[np + 3] === 0 && (snap[np] !== 255 || snap[np + 1] !== 255 || snap[np + 2] !== 255))) {
            rSum += snap[np];
            gSum += snap[np + 1];
            bSum += snap[np + 2];
            cnt++;
          }
        }
        if (cnt > 0) {
          d[p] = Math.round(rSum / cnt);
          d[p + 1] = Math.round(gSum / cnt);
          d[p + 2] = Math.round(bSum / cnt);
        } else {
          // Neutral dark earth fallback for remaining transparent background pixels
          d[p] = 0;
          d[p + 1] = 0;
          d[p + 2] = 0;
        }
      }
    }
  }

  tctx.putImageData(imgData, 0, 0);

  // Find tight bounding box of non-transparent sprite pixels
  let minX = sw;
  let minY = sh;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      if (d[(y * sw + x) * 4 + 3] > 16) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX <= minX || maxY <= minY) {
    minX = 0;
    minY = 0;
    maxX = sw - 1;
    maxY = sh - 1;
  }

  // Keep a 1px transparent safety pad around the tight crop so smooth downscale keeps full AA edges
  const padMinX = Math.max(0, minX - 1);
  const padMinY = Math.max(0, minY - 1);
  const padMaxX = Math.min(sw - 1, maxX + 1);
  const padMaxY = Math.min(sh - 1, maxY + 1);
  const bw = padMaxX - padMinX + 1;
  const bh = padMaxY - padMinY + 1;

  const effBh = bh * ySquash;
  const scale = Math.min((targetW - 2) / bw, (targetH - 2) / effBh);
  const drawW = Math.max(1, Math.round(bw * scale));
  const drawH = Math.max(1, Math.round(effBh * scale));

  // Crop at full high resolution first
  let curCanvas = document.createElement('canvas');
  curCanvas.width = bw;
  curCanvas.height = bh;
  const cropCtx = curCanvas.getContext('2d')!;
  cropCtx.drawImage(tmp, padMinX, padMinY, bw, bh, 0, 0, bw, bh);

  // Progressive multi-step 0.5x smooth downscale (supersampled antialiasing for both RGB & alpha!)
  let curW = bw;
  let curH = bh;
  while (curW > drawW * 1.5 || curH > drawH * 1.5) {
    const nextW = curW > drawW * 1.5 ? Math.max(drawW, Math.ceil(curW * 0.5)) : curW;
    const nextH = curH > drawH * 1.5 ? Math.max(drawH, Math.ceil(curH * 0.5)) : curH;
    const stepCanvas = document.createElement('canvas');
    stepCanvas.width = nextW;
    stepCanvas.height = nextH;
    const sctx = stepCanvas.getContext('2d')!;
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(curCanvas, 0, 0, curW, curH, 0, 0, nextW, nextH);
    curCanvas = stepCanvas;
    curW = nextW;
    curH = nextH;
  }

  const out = document.createElement('canvas');
  out.width = targetW;
  out.height = targetH;
  const octx = out.getContext('2d')!;
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';

  const dx = Math.round((targetW - drawW) / 2);
  const dy = Math.round(targetH - drawH - 1);

  octx.save();
  if (flipX) {
    octx.translate(targetW, 0);
    octx.scale(-1, 1);
  }
  octx.drawImage(curCanvas, 0, 0, curW, curH, dx, dy, drawW, drawH);
  octx.restore();
  return out;
}

export function buildPixelSpriteAtlas(): PixelSpriteAtlas {
  // High-resolution 2048 x 2048 atlas for crisp Nano Banana buildings + 1:1 micro-pixel troops
  const width = 2048;
  const height = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const rects = new Map<string, AtlasSpriteRect>();

  // Voxel plug-and-play placement zones in the 2048² atlas (unused areas):
  // structures occupy x<1280/y<1376; trees/digits/banners x>=1320 but y<980.
  // UNIFORM in-game scale: 1 voxel = VOXEL_ATLAS_PPV px on screen (0.25 → soldier 20vox ≈ 5px,
  // matching the original micro sprites; ratios between kinds stay physical).
  const VOXEL_ATLAS_PPV = 0.25;
  const VOX_ZONES = [
    { x: 1400, y: 980, w: 640, h: 1068 },
    { x: 0, y: 1400, w: 1280, h: 640 },
    { x: 1700, y: 480, w: 348, h: 496 },
  ];
  let voxZone = 0, voxX = VOX_ZONES[0].x, voxY = VOX_ZONES[0].y, voxShelfH = 0;
  // Rect keys already claimed by voxel theme entries: later Nano-sheet loads must not overwrite them.
  const voxLocked = new Set<string>();

  const registerRect = (
    key: string,
    x: number,
    y: number,
    w: number,
    h: number,
    anchorX = 0.5,
    anchorY = 0.85,
  ) => {
    if (voxLocked.has(key)) return; // voxel plug-and-play wins over later sheet loads
    rects.set(key, {
      u0: x / width,
      v0: y / height,
      u1: (x + w) / width,
      v1: (y + h) / height,
      w,
      h,
      anchorX,
      anchorY,
    });
  };

  // 1. Micro-Scale 1/4th Infantry & Cavalry (8x8 cells -> tight 6x6 / 7x6 rects, y = 0..128)
  const unitTypes: UnitTypeId[] = [
    'spearman',
    'shieldman',
    'halberdier',
    'archer',
    'crossbowman',
    'fire_archer',
    'heavy_cavalry',
    'horse_archer',
  ];
  const sides: FactionSide[] = ['attacker', 'defender'];
  const anims: UnitAnimState[] = ['idle', 'rest', 'attack', 'death'];
  const angles: FacingAngle[] = [0, 1, 2, 3];

  let curY = 0;
  for (const u of unitTypes) {
    const isCav = u === 'heavy_cavalry' || u === 'horse_archer';
    for (const side of sides) {
      let curX = 0;
      for (const anim of anims) {
        for (const ang of angles) {
          for (let f = 0; f < 2; f++) {
            paintSoldierSprite(ctx, curX, curY, u, side, ang, anim, f);
            registerRect(
              `${u}_${side}_${ang}_${anim}_${f}`,
              curX + 1,
              curY + 1,
              isCav ? 7 : 6,
              6,
              0.5,
              0.82,
            );
            curX += 8;
          }
        }
      }
      curY += 8;
    }
  }

  // 2. Siege Engines (48x48 cells -> y = 272..464)
  const siegeTypes: UnitTypeId[] = ['trebuchet', 'siege_tower', 'battering_ram', 'ladder_crew'];
  const siegeCoords = new Map<string, { x: number; y: number; w: number; h: number }>();
  curY = 272;
  for (const su of siegeTypes) {
    let curX = 0;
    for (const anim of ['idle', 'attack'] as UnitAnimState[]) {
      for (const ang of angles) {
        for (let f = 0; f < 2; f++) {
          paintSiegeFallback(ctx, curX, curY, su, ang, anim, f);
          const key = `${su}_${ang}_${anim}_${f}`;
          siegeCoords.set(key, { x: curX, y: curY, w: 48, h: 48 });
          registerRect(key, curX, curY, 48, 48, 0.5, 0.86);
          curX += 48;
        }
      }
    }
    curY += 48;
  }

  // 3. Buildings & Fortifications (128x112 cells -> y = 480..1920)
  const structTypes: StructureType[] = [
    'wall_h',
    'wall_v',
    'wall_corner',
    'gatehouse',
    'watchtower',
    'palace',
    'barracks',
    'granary',
    'forge',
    'market',
    'house',
    'bridge',
    'palisade',
    'camp',
    'rice_paddy',
  ];
  const structCoords = new Map<string, { x: number; y: number; w: number; h: number }>();
  curY = 480;
  for (let si = 0; si < structTypes.length; si++) {
    const st = structTypes[si];
    const rowY = curY + Math.floor(si / 2) * 112;
    const baseX = (si % 2) * 640;
    for (const ang of angles) {
      const cellX = baseX + ang * 128;
      paintStructureFallback(ctx, cellX, rowY, st, ang, false);
      const key = `struct_${st}_${ang}_0`;
      structCoords.set(key, { x: cellX, y: rowY, w: 128, h: 112 });
      const anchorY =
        st === 'bridge'
          ? 0.61
          : st === 'rice_paddy'
            ? 0.60
            : st.startsWith('wall_')
              ? 0.77
              : 0.88;
      registerRect(key, cellX, rowY, 128, 112, 0.5, anchorY);
    }
    paintStructureFallback(ctx, baseX + 4 * 128, rowY, st, 0, true);
    const bKey = `struct_${st}_breached`;
    structCoords.set(bKey, { x: baseX + 4 * 128, y: rowY, w: 128, h: 112 });
    registerRect(bKey, baseX + 4 * 128, rowY, 128, 112, 0.5, st === 'rice_paddy' ? 0.60 : 0.82);
  }

  // 4. High-Detail 1:1 Pixel-Perfect Vegetation Slots:
  // 4 variants x 2 flip states x 2 pre-downscaled size tiers = 16 exact 1:1 sprites!
  // Rows placed cleanly at y=620, 730, 800, 870 (no overlap with digits at y=700..711)
  const treeCoords = new Map<string, { x: number; y: number; w: number; h: number }>();
  const treeRowYs = [620, 730, 800, 870];
  for (let v = 0; v < 16; v++) {
    const col = v % 4;
    const row = Math.floor(v / 4);
    const tx = 1320 + col * 68;
    const ty = treeRowYs[row];
    treeCoords.set(`tree_${v}`, { x: tx, y: ty, w: 64, h: 64 });
    // Compact fallback tree until Nano Banana vegetation finishes loading (~30ms)
    ctx.fillStyle = 'rgba(28, 22, 16, 0.30)';
    ctx.beginPath();
    ctx.ellipse(tx + 32, ty + 55, 11, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    px(ctx, tx + 31, ty + 53, -1, -11, 3, 11, '#4B311D');
    px(ctx, tx + 32, ty + 53, -10, -24, 20, 13, col % 2 === 0 ? '#3E5A2C' : '#4E6A36');
    px(ctx, tx + 32, ty + 53, -7, -29, 14, 8, '#648345');
    registerRect(`tree_${v}`, tx + 14, ty + 20, 36, 38, 0.5, 0.90);
  }

  // Rectangular striped regimental flags scaled cleanly next to 5x5 soldiers
  for (let f = 0; f < 2; f++) {
    for (const side of sides) {
      const bx = 1320 + (side === 'attacker' ? 0 : 40) + f * 20;
      const by = 524;
      px(ctx, bx + 2, by + 2, 0, 0, 1, 12, '#2B1E14');
      if (side === 'attacker') {
        px(ctx, bx + 3, by + 2, 0, 0, 7, 2, '#C83728');
        px(ctx, bx + 3, by + 4, 0, f, 7, 1, '#E8BE54');
        px(ctx, bx + 3, by + 5, 0, 0, 7, 2, '#3C7A3D');
      } else {
        px(ctx, bx + 3, by + 2, 0, 0, 7, 2, '#2D568B');
        px(ctx, bx + 3, by + 4, 0, f, 7, 1, '#DFC365');
        px(ctx, bx + 3, by + 5, 0, 0, 7, 2, '#2D568B');
      }
      registerRect(`banner_${side}_${f}`, bx, by, 12, 15, 0.25, 0.9);
    }
  }

  // Soft ground contact shadows (sm for 5x5 soldiers, md for siege engines, lg for structures)
  const shadowSpecs: { key: 'sm' | 'md' | 'lg'; w: number; h: number }[] = [
    { key: 'sm', w: 5, h: 3 },
    { key: 'md', w: 18, h: 9 },
    { key: 'lg', w: 44, h: 20 },
  ];
  shadowSpecs.forEach((sp, idx) => {
    const sx = 1320 + idx * 64;
    const sy = 568;
    ctx.fillStyle = 'rgba(22, 18, 13, 0.36)';
    ctx.beginPath();
    ctx.ellipse(sx + sp.w / 2, sy + sp.h / 2, sp.w / 2, sp.h / 2, 0, 0, Math.PI * 2);
    ctx.fill();
    registerRect(`shadow_${sp.key}`, sx, sy, sp.w, sp.h, 0.5, 0.5);
  });

  // 5. Crisp 9x11 Pixel Number Badges (0..9) for In-World Squad Hotkey Labels at y = 700
  const digitBitmaps: string[][] = [
    ['01110', '10001', '10011', '10101', '11001', '10001', '01110'], // 0
    ['00100', '01100', '00100', '00100', '00100', '00100', '01110'], // 1
    ['01110', '10001', '00001', '00110', '01000', '10000', '11111'], // 2
    ['11110', '00001', '00001', '01110', '00001', '00001', '11110'], // 3
    ['00010', '00110', '01010', '10010', '11111', '00010', '00010'], // 4
    ['11111', '10000', '11110', '00001', '00001', '10001', '01110'], // 5
    ['01110', '10000', '11110', '10001', '10001', '10001', '01110'], // 6
    ['11111', '00001', '00010', '00100', '01000', '01000', '01000'], // 7
    ['01110', '10001', '10001', '01110', '10001', '10001', '01110'], // 8
    ['01110', '10001', '10001', '01111', '00001', '00001', '01110'], // 9
  ];
  for (let d = 0; d <= 9; d++) {
    const dx = 1320 + d * 14;
    const dy = 700;
    // Gold border + obsidian badge plate
    px(ctx, dx, dy, 0, 0, 9, 11, '#D8A84E');
    px(ctx, dx, dy, 1, 1, 7, 9, '#1A120A');
    const rows = digitBitmaps[d];
    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < rows[r].length; c++) {
        if (rows[r][c] === '1') {
          px(ctx, dx, dy, 2 + c, 2 + r, 1, 1, '#FFE88A');
        }
      }
    }
    registerRect(`digit_${d}`, dx, dy, 9, 11, 0.5, 1.0);
  }

  const fallback = rects.get('spearman_attacker_0_idle_0')!;
  let nanoLoadStarted = false;

  const atlasObj: PixelSpriteAtlas = {
    canvas,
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
        unitType === 'heavy_cavalry' ||
        unitType === 'horse_archer'
          ? unitType
          : 'spearman';
      return rects.get(`${mappedType}_${side}_${angle}_${anim}_${frame % 2}`) ?? fallback;
    },
    getStructureSprite(type, angle, breached) {
      if (breached) {
        return rects.get(`struct_${type}_breached`) ?? fallback;
      }
      return rects.get(`struct_${type}_${angle}_0`) ?? fallback;
    },
    getTreeSprite(variant, flip = false, sizeTier: 0 | 1 = 0) {
      const idx = (Math.abs(variant) % 4) + (flip ? 4 : 0) + (sizeTier === 1 ? 8 : 0);
      return rects.get(`tree_${idx}`) ?? rects.get(`tree_${Math.abs(variant) % 4}`) ?? fallback;
    },
    getBannerSprite(side, frame) {
      return rects.get(`banner_${side}_${frame % 2}`) ?? fallback;
    },
    getShadowSprite(size) {
      return rects.get(`shadow_${size}`) ?? fallback;
    },
    getDigitSprite(digit) {
      const clamped = Math.max(0, Math.min(9, Math.floor(digit)));
      return rects.get(`digit_${clamped}`) ?? fallback;
    },
    loadNanoBananaSheets(onReady: () => void) {
      if (nanoLoadStarted) return;
      nanoLoadStarted = true;

      // 0. Voxel plug-and-play: library specimens (theme registry IDs) → atlas slots.
      // UNIFORM physical scale: frames rescaled to VOXEL_ATLAS_PPV px/voxel (0.25 = soldier ≈5px),
      // never fit-stretched to slot boxes. Entries saved with a baked sheet use it;
      // theme entries without one are baked here from their stored JSON (no sheet stored).
      const applyVoxelEntry = (entry: VoxelLibraryEntry, source: CanvasImageSource): boolean => {
        if (!entry.gameSlot || !entry.manifest?.frames?.length) return false;
        const mapped = mapFramesToGameKeys(entry.manifest.frames as BakeManifestFrame[], entry.gameSlot);
        if (!mapped.length) return false;
        let zone = voxZone, cx = voxX, cy = voxY, shelf = voxShelfH;
        interface Placed { bx: number; by: number; dw: number; dh: number; dx: number; dy: number }
        const placed = new Map<string, Placed>();
        const plan: { destKey: string; frame: BakeManifestFrame; p: Placed }[] = [];
        for (const m of mapped) {
          const hit = placed.get(m.srcKey);
          if (hit) { plan.push({ destKey: m.destKey, frame: m.frame, p: hit }); continue; }
          // UNIFORM physical scale: rescale source sheet to VOXEL_ATLAS_PPV px/voxel
          // (theme bakes already at that ppv; manual ppv=1 sheets scale down 1/4 →smooth alpha).
          const srcPpv = entry.manifest.pxPerVoxel ?? 1;
          const s = VOXEL_ATLAS_PPV / srcPpv;
          const dw = Math.max(1, Math.round(m.frame.w * s)), dh = Math.max(1, Math.round(m.frame.h * s));
          let z = VOX_ZONES[zone];
          if (cx + dw > z.x + z.w - 4) { cx = z.x; cy += shelf + 2; shelf = 0; }
          if (cy + dh > z.y + z.h - 4) {
            zone++;
            if (zone >= VOX_ZONES.length) { console.warn(`[voxel-atlas] "${entry.name}" tidak muat di zona atlas bebas.`); return false; }
            z = VOX_ZONES[zone];
            cx = z.x; cy = z.y; shelf = 0;
            if (dw > z.w || dh > z.h) { console.warn(`[voxel-atlas] "${entry.name}" frame lebih besar dari zona atlas.`); return false; }
          }
          const p: Placed = { bx: cx, by: cy, dw, dh, dx: cx, dy: cy };
          placed.set(m.srcKey, p);
          plan.push({ destKey: m.destKey, frame: m.frame, p });
          cx += dw + 2;
          shelf = Math.max(shelf, dh);
        }
        const drawn = new Set<string>();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        for (const item of plan) {
          if (!drawn.has(item.frame.key)) {
            ctx.drawImage(source, item.frame.x, item.frame.y, item.frame.w, item.frame.h, item.p.dx, item.p.dy, item.p.dw, item.p.dh);
            drawn.add(item.frame.key);
          }
          // Direct set + lock: later voxel entries may still override, Nano loads may not.
          rects.set(item.destKey, {
            u0: item.p.dx / width, v0: item.p.dy / height,
            u1: (item.p.dx + item.p.dw) / width, v1: (item.p.dy + item.p.dh) / height,
            w: item.p.dw, h: item.p.dh,
            anchorX: item.frame.anchorX, anchorY: item.frame.anchorY,
          });
          voxLocked.add(item.destKey);
        }
        ctx.imageSmoothingEnabled = false;
        voxZone = zone; voxX = cx; voxY = cy; voxShelfH = shelf;
        return true;
      };
      try {
        const rawLib = localStorage.getItem('tk_voxel_library_v1');
        const libEntries: VoxelLibraryEntry[] = rawLib ? (JSON.parse(rawLib) as VoxelLibraryEntry[]) : [];
        void (async () => {
          const shippedCovered = new Set<string>();
          // 1) Shipped pre-baked atlas (public/voxel-default-atlas.png + .json): load image only, ZERO baking.
          try {
            const res = await fetch('/voxel-default-atlas.json');
            if (res.ok) {
              const man = await res.json();
              if (man?.rects) {
                const img = await new Promise<HTMLImageElement>((resolve, reject) => {
                  const im = new Image();
                  im.onload = () => resolve(im);
                  im.onerror = reject;
                  im.src = '/voxel-default-atlas.png';
                });
                // Source-over: transparent parts of the shipped atlas keep fallback sprites intact;
                // placements live in the same free zones the runtime allocator uses.
                ctx.drawImage(img, 0, 0);
                for (const [key, r] of Object.entries(man.rects as Record<string, { x: number; y: number; w: number; h: number; anchorX: number; anchorY: number }>)) {
                  rects.set(key, {
                    u0: r.x / width, v0: r.y / height,
                    u1: (r.x + r.w) / width, v1: (r.y + r.h) / height,
                    w: r.w, h: r.h, anchorX: r.anchorX, anchorY: r.anchorY,
                  });
                  voxLocked.add(key);
                }
                for (const id of (man.registryIds as string[] | undefined) ?? []) shippedCovered.add(id);
                atlasObj.version += 1;
                onReady();
              }
            }
          } catch { /* no shipped atlas file: fall through to runtime bake */ }

          // 2) Library entries (custom sheets baked in the generator) — newest wins.
          const libVox = [...libEntries].reverse().filter((e) => e?.gameSlot);
          // 3) Builtin Default theme for registry IDs covered by neither shipped atlas nor library.
          const covered = new Set<string>([...shippedCovered, ...libVox.map((e) => e.registryId).filter(Boolean) as string[]]);
          const builtin: VoxelLibraryEntry[] = [];
          for (const def of VOXEL_ASSET_REGISTRY) {
            if (covered.has(def.id)) continue;
            const ch = buildAssetById(def.id);
            if (ch) builtin.push({
              id: `builtin_${def.id}`, name: `${def.label.en} (Default)`, at: 0, character: ch,
              registryId: def.id, gameSlot: def.gameSlot,
              assetKind: def.kind === 'character' ? 'character' : 'prop',
            });
          }

          for (const entry of [...builtin, ...libVox]) {
            try {
              if (entry.sheetDataUrl && entry.manifest) {
                await new Promise<void>((resolve) => {
                  const voxImg = new Image();
                  voxImg.onload = () => { if (applyVoxelEntry(entry, voxImg)) { atlasObj.version += 1; onReady(); } resolve(); };
                  voxImg.onerror = () => resolve();
                  voxImg.src = entry.sheetDataUrl as string;
                });
              } else if (entry.character) {
                if (entry.id.startsWith('builtin_') && entry.registryId && shippedCovered.has(entry.registryId)) continue;
                const def = entry.registryId ? VOXEL_REGISTRY_BY_ID[entry.registryId] : undefined;
                const cacheKey = voxCacheKey(entry);
                let baked = voxBakeCache.get(cacheKey);
                if (!baked) {
                  baked = bakeSpritesheetNative(entry.character, {
                    angles: def?.defaultDir8 ?? [0, 2, 4, 6],
                    anims: Object.keys(entry.character.animations ?? {}),
                    framesPerClip: def?.kind === 'character' ? 2 : 1,
                    pxPerVoxel: VOXEL_ATLAS_PPV,
                  });
                  voxBakeCache.set(cacheKey, baked);
                }
                if (applyVoxelEntry({ ...entry, manifest: baked.manifest }, baked.canvas)) {
                  atlasObj.version += 1;
                  onReady();
                }
              }
            } catch (err) {
              console.warn(`[voxel-atlas] entry "${entry.name}" gagal:`, err);
            }
            await new Promise<void>((r) => setTimeout(r, 16));
          }
        })();
      } catch { /* corrupted/unavailable library: fallback sprites stay in place */ }
      void voxShelfH;

      // 1. Load Nano Banana Chinese Fortress Buildings Sheet (exact non-overlapping crop regions!)
      const fortImg = new Image();
      fortImg.crossOrigin = 'anonymous';
      fortImg.onload = () => {
        const iw = fortImg.width;
        const ih = fortImg.height;
        // Exact normalized crop boxes prevent gatehouse right wing from bleeding into watchtower cell
        const mapping: {
          type: StructureType;
          x0: number;
          y0: number;
          x1: number;
          y1: number;
          targetW: number;
          targetH: number;
          ySquash?: number;
        }[] = [
          { type: 'gatehouse', x0: 0.005, y0: 0.01, x1: 0.394, y1: 0.36, targetW: 116, targetH: 98 },
          { type: 'watchtower', x0: 0.398, y0: 0.02, x1: 0.610, y1: 0.34, targetW: 66, targetH: 84 },
          { type: 'palace', x0: 0.616, y0: 0.01, x1: 0.995, y1: 0.35, targetW: 124, targetH: 108 },
          { type: 'barracks', x0: 0.01, y0: 0.37, x1: 0.350, y1: 0.64, targetW: 66, targetH: 56 },
          // Compress granary vertical projection to match exact 2:1 isometric wall angle
          { type: 'granary', x0: 0.355, y0: 0.37, x1: 0.625, y1: 0.64, targetW: 88, targetH: 66, ySquash: 0.80 },
          { type: 'market', x0: 0.630, y0: 0.35, x1: 0.995, y1: 0.65, targetW: 102, targetH: 88 },
          { type: 'house', x0: 0.01, y0: 0.67, x1: 0.355, y1: 0.97, targetW: 88, targetH: 74, ySquash: 0.94 },
          { type: 'forge', x0: 0.660, y0: 0.68, x1: 0.995, y1: 0.97, targetW: 98, targetH: 84 },
        ];

        for (const m of mapping) {
          const sx = Math.round(m.x0 * iw);
          const sy = Math.round(m.y0 * ih);
          const sw = Math.round((m.x1 - m.x0) * iw);
          const sh = Math.round((m.y1 - m.y0) * ih);
          for (const ang of angles) {
            const flipX = ang === 1 || ang === 3;
            const tint = ang >= 2 ? 0.92 : 1.0;
            const spr = extractCellWithCleanAlpha(
              fortImg,
              sx,
              sy,
              sw,
              sh,
              m.targetW,
              m.targetH,
              flipX,
              tint,
              m.ySquash ?? 1.0,
            );
            const slot = structCoords.get(`struct_${m.type}_${ang}_0`);
            if (slot) {
              ctx.clearRect(slot.x, slot.y, slot.w, slot.h);
              const dx = slot.x + Math.round((slot.w - m.targetW) / 2);
              const dy = slot.y + Math.round(slot.h - m.targetH);
              ctx.drawImage(spr, dx, dy);
              registerRect(
                `struct_${m.type}_${ang}_0`,
                dx,
                dy,
                m.targetW,
                m.targetH,
                0.5,
                0.88,
              );
            }
          }
        }
        atlasObj.version += 1;
        onReady();
      };
      fortImg.src = '/src/assets/images/chinese_fortress_sheet_1797257019210.jpg';

      // 2. Load Nano Banana Siege Engines Sheet (2x2 grid on pure white)
      const siegeImg = new Image();
      siegeImg.crossOrigin = 'anonymous';
      siegeImg.onload = () => {
        const cw = Math.floor(siegeImg.width / 2);
        const ch = Math.floor(siegeImg.height / 2);
        const sMap: { type: UnitTypeId; col: number; row: number; targetW: number; targetH: number }[] = [
          { type: 'trebuchet', col: 0, row: 0, targetW: 26, targetH: 26 },
          { type: 'siege_tower', col: 1, row: 0, targetW: 24, targetH: 32 },
          { type: 'battering_ram', col: 0, row: 1, targetW: 24, targetH: 22 },
          { type: 'ladder_crew', col: 1, row: 1, targetW: 16, targetH: 26 },
        ];

        for (const m of sMap) {
          for (const anim of ['idle', 'attack'] as UnitAnimState[]) {
            for (const ang of angles) {
              // Trebuchet, Battering Ram, and Siege Tower base sprites face LEFT (SW/NW); flip when moving RIGHT (SE/NE: ang 0/2)
              const flipX =
                m.type === 'ladder_crew' ? ang === 1 || ang === 3 : ang === 0 || ang === 2;
              const tint = anim === 'attack' ? 1.05 : 1.0;
              const spr = extractCellWithCleanAlpha(
                siegeImg,
                m.col * cw,
                m.row * ch,
                cw,
                ch,
                m.targetW,
                m.targetH,
                flipX,
                tint,
              );
              for (let f = 0; f < 2; f++) {
                const key = `${m.type}_${ang}_${anim}_${f}`;
                const slot = siegeCoords.get(key);
                if (slot) {
                  ctx.clearRect(slot.x, slot.y, slot.w, slot.h);
                  const dx = slot.x + Math.round((slot.w - m.targetW) / 2);
                  const dy = slot.y + Math.round(slot.h - m.targetH - (anim === 'attack' && f === 1 ? 1 : 0));
                  ctx.drawImage(spr, dx, dy);
                  registerRect(key, dx, dy, m.targetW, m.targetH, 0.5, 0.88);
                }
              }
            }
          }
        }
        atlasObj.version += 1;
        onReady();
      };
      siegeImg.src = '/src/assets/images/siege_engines_sheet_1797257019240.jpg';

      // 3. Load Nano Banana Chinese Painterly Vegetation Sheet (2x2 grid -> 16 pre-downscaled 1:1 pixel-perfect sprites!)
      const vegImg = new Image();
      vegImg.crossOrigin = 'anonymous';
      vegImg.onload = () => {
        const cw = Math.floor(vegImg.width / 2);
        const ch = Math.floor(vegImg.height / 2);
        // Realistic scale relative to 6-7px soldiers & 66px barracks (~3.5-5x soldier height),
        // pre-baked into 2 exact integer size tiers so map rendering is ALWAYS 1:1 pixel-perfect!
        const vMap: { variant: number; col: number; row: number; baseW: number; baseH: number }[] = [
          { variant: 0, col: 0, row: 0, baseW: 30, baseH: 32 }, // Gnarled Chinese pine
          { variant: 1, col: 1, row: 0, baseW: 34, baseH: 32 }, // Weeping riverside willow
          { variant: 2, col: 0, row: 1, baseW: 40, baseH: 36 }, // Lush 3-tree oak/banyan grove
          { variant: 3, col: 1, row: 1, baseW: 28, baseH: 30 }, // Bamboo cluster & mossy rocks
        ];

        for (const m of vMap) {
          for (const sizeTier of [0, 1] as const) {
            const mult = sizeTier === 0 ? 0.92 : 1.14;
            const tw = Math.round(m.baseW * mult);
            const th = Math.round(m.baseH * mult);
            for (const flip of [false, true]) {
              const spr = extractCellWithCleanAlpha(
                vegImg,
                m.col * cw,
                m.row * ch,
                cw,
                ch,
                tw,
                th,
                flip,
                flip ? 0.96 : 1.0,
                1.0,
                false,
                true,
              );
              const key = `tree_${m.variant + (flip ? 4 : 0) + (sizeTier === 1 ? 8 : 0)}`;
              const slot = treeCoords.get(key);
              if (slot) {
                ctx.clearRect(slot.x, slot.y, slot.w, slot.h);
                const dx = slot.x + Math.round((slot.w - tw) / 2);
                const dy = slot.y + Math.round(slot.h - th);
                ctx.drawImage(spr, dx, dy);
                registerRect(key, dx, dy, tw, th, 0.5, 0.90);
              }
            }
          }
        }
        atlasObj.version += 1;
        onReady();
      };
      vegImg.src = '/src/assets/images/chinese_vegetation_sheet_1797266349847.jpg';

      // 4. Load Flat Seamless Ground-Integrated Rice Paddies & Farmland Sheet (zero diorama blocks!)
      const paddyImg = new Image();
      paddyImg.crossOrigin = 'anonymous';
      paddyImg.onload = () => {
        const cw = Math.floor(paddyImg.width / 2);
        const ch = Math.floor(paddyImg.height / 2);
        const pMap: { ang: FacingAngle; col: number; row: number }[] = [
          { ang: 0, col: 0, row: 0 }, // Flat flooded jade irrigated rice paddy
          { ang: 1, col: 1, row: 0 }, // Flat golden ripe wheat/rice harvest patch
          { ang: 2, col: 0, row: 1 }, // Flat terraced green paddy with irrigation sluice
          { ang: 3, col: 1, row: 1 }, // Flat tilled vegetable rows & straw sheaves
        ];

        // Feather outer watercolor earth rim seamlessly into the terrain + match 2:1 iso angle
        for (const m of pMap) {
          const targetW = 128;
          const targetH = 74;
          const spr = extractCellWithCleanAlpha(
            paddyImg,
            m.col * cw,
            m.row * ch,
            cw,
            ch,
            targetW,
            targetH,
            false,
            1.0,
            0.80,
            true,
          );
          const key = `struct_rice_paddy_${m.ang}_0`;
          const slot = structCoords.get(key);
          if (slot) {
            ctx.clearRect(slot.x, slot.y, slot.w, slot.h);
            const dx = slot.x + Math.round((slot.w - targetW) / 2);
            const dy = slot.y + Math.round((slot.h - targetH) / 2);
            ctx.drawImage(spr, dx, dy);
            registerRect(key, dx, dy, targetW, targetH, 0.5, 0.54);
          }
        }

        // Darkened raided/scorched flat paddy for breached state
        const raidedSpr = extractCellWithCleanAlpha(
          paddyImg,
          0,
          0,
          cw,
          ch,
          126,
          72,
          false,
          0.52,
          0.80,
          true,
        );
        const bSlot = structCoords.get('struct_rice_paddy_breached');
        if (bSlot) {
          ctx.clearRect(bSlot.x, bSlot.y, bSlot.w, bSlot.h);
          const dx = bSlot.x + Math.round((bSlot.w - 126) / 2);
          const dy = bSlot.y + Math.round((bSlot.h - 72) / 2);
          ctx.drawImage(raidedSpr, dx, dy);
          registerRect('struct_rice_paddy_breached', dx, dy, 126, 72, 0.5, 0.54);
        }

        atlasObj.version += 1;
        onReady();
      };
      paddyImg.src = '/src/assets/images/flat_paddy_sheet_1797293701202.jpg';

      // 5. Load Nano Banana Painterly War Camp (exact style match with fortress buildings!)
      const campImg = new Image();
      campImg.crossOrigin = 'anonymous';
      campImg.onload = () => {
        const targetW = 68;
        const targetH = 54;
        for (const ang of angles) {
          const flipX = ang === 1 || ang === 3;
          const tint = ang >= 2 ? 0.92 : 1.0;
          const spr = extractCellWithCleanAlpha(
            campImg,
            0,
            0,
            campImg.width,
            campImg.height,
            targetW,
            targetH,
            flipX,
            tint,
            0.86,
          );
          const key = `struct_camp_${ang}_0`;
          const slot = structCoords.get(key);
          if (slot) {
            ctx.clearRect(slot.x, slot.y, slot.w, slot.h);
            const dx = slot.x + Math.round((slot.w - targetW) / 2);
            const dy = slot.y + Math.round(slot.h - targetH);
            ctx.drawImage(spr, dx, dy);
            registerRect(key, dx, dy, targetW, targetH, 0.5, 0.80);
          }
        }
        const ruinedCamp = extractCellWithCleanAlpha(
          campImg,
          0,
          0,
          campImg.width,
          campImg.height,
          targetW,
          targetH,
          false,
          0.48,
          0.86,
        );
        const bSlot = structCoords.get('struct_camp_breached');
        if (bSlot) {
          ctx.clearRect(bSlot.x, bSlot.y, bSlot.w, bSlot.h);
          const dx = bSlot.x + Math.round((bSlot.w - targetW) / 2);
          const dy = bSlot.y + Math.round(bSlot.h - targetH);
          ctx.drawImage(ruinedCamp, dx, dy);
          registerRect('struct_camp_breached', dx, dy, targetW, targetH, 0.5, 0.80);
        }
        atlasObj.version += 1;
        onReady();
      };
      campImg.src = '/src/assets/images/war_camp_iso_1797289046251.jpg';

      // 6. Load Nano Banana Painterly Wooden Palisade (exact 2:1 isometric diagonal)
      const palImg = new Image();
      palImg.crossOrigin = 'anonymous';
      palImg.onload = () => {
        const targetW = 78;
        const targetH = 66;
        for (const ang of angles) {
          const flipX = ang === 1 || ang === 3;
          const tint = ang >= 2 ? 0.92 : 1.0;
          const spr = extractCellWithCleanAlpha(
            palImg,
            0,
            0,
            palImg.width,
            palImg.height,
            targetW,
            targetH,
            flipX,
            tint,
            1.0,
          );
          const key = `struct_palisade_${ang}_0`;
          const slot = structCoords.get(key);
          if (slot) {
            ctx.clearRect(slot.x, slot.y, slot.w, slot.h);
            const dx = slot.x + Math.round((slot.w - targetW) / 2);
            const dy = slot.y + Math.round(slot.h - targetH);
            ctx.drawImage(spr, dx, dy);
            registerRect(key, dx, dy, targetW, targetH, 0.5, 0.84);
          }
        }
        atlasObj.version += 1;
        onReady();
      };
      palImg.src = '/src/assets/images/wooden_palisade_iso_1797289045616.jpg';
    },
  };

  return atlasObj;
}
