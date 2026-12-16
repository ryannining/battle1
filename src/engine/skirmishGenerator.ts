import type {
  BattleThemeId,
  FacingAngle,
  FactionSide,
  FortressBounds,
  FortressMapData,
  LandscapeSpline,
  PlacedStructure,
  SkirmishBiome,
  SplinePoint,
  StructureType,
} from '../types/game';
import { sampleSpline } from './landscapeGenerator';

function hashSeed(seedStr: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seedStr: string) {
  let a = hashSeed(seedStr) || 1337;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2dSeeded(ix: number, iy: number, seedOffset: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7 + seedOffset * 19.3) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoiseSeeded(x: number, y: number, seedOffset: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash2dSeeded(ix, iy, seedOffset);
  const b = hash2dSeeded(ix + 1, iy, seedOffset);
  const c = hash2dSeeded(ix, iy + 1, seedOffset);
  const d = hash2dSeeded(ix + 1, iy + 1, seedOffset);
  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
}

export function randomSeedCode(): string {
  const prefixes = ['HULA', 'CHIB', 'GUAN', 'XIAP', 'JING', 'LUOY', 'HEFE', 'HANZ', 'CHDU', 'YECH'];
  const p = prefixes[Math.floor(Math.random() * prefixes.length)];
  const n = Math.floor(100 + Math.random() * 900);
  return `${p}-${n}`;
}

export function generateSkirmishMap(
  seed: string,
  biome: SkirmishBiome = 'river_valley',
  battleTheme: BattleThemeId = 'three_kingdoms',
): FortressMapData {
  const cleanSeed = seed.trim() || 'GUAN-208';
  const isGrandKingdom = battleTheme === 'grand_kingdom';
  const rng = createRng(`${cleanSeed}_${biome}_${battleTheme}`);
  const seedOffset = rng() * 500;

  // Grand 1600 x 1600 battlefield with 320 x 320 high-res heightmap/mask (5u per texel for smooth moats & rivers)
  const worldSize = 1600;
  const heightSize = 320;

  // Twin Fortress Bounds snapped to 32-unit isometric wall steps!
  // Player Fortress (West/Left on isometric screen: low X, high Y -> isoX ≈ -1180)
  // Enemy Fortress (East/Right on isometric screen: high X, low Y -> isoX ≈ +1180)
  const shiftP = isGrandKingdom ? 0 : (Math.floor(rng() * 3) - 1) * 32;
  const shiftE = isGrandKingdom ? 0 : (Math.floor(rng() * 3) - 1) * 32;
  const townSpan = isGrandKingdom ? 288 : 224;
  const pMinX = (isGrandKingdom ? 128 : 160) + Math.max(0, shiftP);
  const pMinY = (isGrandKingdom ? 1184 : 1216) + Math.min(0, shiftP);
  const pMaxX = pMinX + townSpan;
  const pMaxY = pMinY + townSpan;

  const eMinX = (isGrandKingdom ? 1184 : 1216) + Math.min(0, shiftE);
  const eMinY = (isGrandKingdom ? 128 : 160) + Math.max(0, shiftE);
  const eMaxX = eMinX + townSpan;
  const eMaxY = eMinY + townSpan;

  const playerTown: FortressBounds = {
    minX: pMinX,
    minY: pMinY,
    maxX: pMaxX,
    maxY: pMaxY,
    centerX: (pMinX + pMaxX) / 2,
    centerY: (pMinY + pMaxY) / 2,
  };
  const enemyTown: FortressBounds = {
    minX: eMinX,
    minY: eMinY,
    maxX: eMaxX,
    maxY: eMaxY,
    centerX: (eMinX + eMaxX) / 2,
    centerY: (eMinY + eMaxY) / 2,
  };

  // Grand Central Meandering River (8 winding S-curve nodes with per-node randomized width)
  const baseW = biome === 'river_valley' ? 29 : 23;
  const randW = (mult = 1) => Math.round(baseW * mult * (0.72 + rng() * 0.62));
  const c1 = (rng() - 0.5) * 190;
  const c2 = (rng() - 0.5) * 210;
  const c3 = (rng() - 0.5) * 200;
  const c4 = (rng() - 0.5) * 210;
  const c5 = (rng() - 0.5) * 185;
  const hasRiver = biome !== 'twin_plains' || rng() > 0.3;

  const riverPoints: SplinePoint[] = isGrandKingdom
    ? (() => {
        const pts: SplinePoint[] = [{ x: -40, y: -90, width: randW(1.0) }];
        const bendCount = 16;
        for (let i = 0; i <= bendCount; i++) {
          const t = i / bendCount;
          const baseX = 70 + t * 1460;
          const baseY = 60 + t * 1480;
          const sign = i % 2 === 0 ? 1 : -1;
          const amp = (115 + rng() * 105) * Math.sin(t * Math.PI);
          pts.push({
            x: baseX + sign * amp * 0.72,
            y: baseY - sign * amp * 0.72,
            width: randW(i % 3 === 0 ? 1.24 : 0.88),
          });
        }
        pts.push({ x: 1640, y: 1690, width: randW(1.0) });
        return pts;
      })()
    : [
        { x: 40 + c1 * 0.25, y: -80, width: randW(1.0) },
        { x: 145 + c1 * 0.35, y: 80, width: randW(0.95) },
        { x: 340 + c1, y: 260 - c1 * 0.35, width: randW(1.15) },
        { x: 520 - c2 * 0.85, y: 470 + c2 * 0.32, width: randW(0.85) },
        { x: 705 + c3 * 0.9, y: 690 - c3 * 0.38, width: randW(1.22) },
        { x: 895 - c4 * 0.85, y: 905 + c4 * 0.35, width: randW(0.9) },
        { x: 1090 + c5 * 0.9, y: 1125 - c5 * 0.35, width: randW(1.18) },
        { x: 1275 - c1 * 0.6, y: 1330 + c1 * 0.28, width: randW(0.92) },
        { x: 1455 + c5 * 0.35, y: 1520, width: randW(1.0) },
        { x: 1560 + c5 * 0.25, y: 1680, width: randW(1.0) },
      ];

  // Sample actual Catmull-Rom river centerline so EVERY arched bridge sits dead-center on the water!
  const sampledRiver = sampleSpline(riverPoints, 20);
  const pickRiverBridge = (frac: number) => {
    const idx = Math.max(2, Math.min(sampledRiver.length - 3, Math.round((sampledRiver.length - 1) * frac)));
    const pt = sampledRiver[idx];
    const prev = sampledRiver[idx - 2];
    const next = sampledRiver[idx + 2];
    const dWx = next.x - prev.x;
    const dWy = next.y - prev.y;
    const isoTx = (dWx - dWy) * 1.12;
    const isoTy = (dWx + dWy) * 0.56;
    let crossIsoX = isoTy;
    let crossIsoY = -isoTx;
    if (crossIsoX < 0) {
      crossIsoX = -crossIsoX;
      crossIsoY = -crossIsoY;
    }
    const deg = (Math.atan2(crossIsoY, crossIsoX) * 180) / Math.PI;
    let angle: FacingAngle = 2;
    if (deg > 20) angle = 0;
    else if (deg < -20) angle = 1;

    const approach =
      angle === 0
        ? { dx: 34, dy: 0 }
        : angle === 1
          ? { dx: 0, dy: -34 }
          : { dx: 26, dy: -26 };

    return {
      pt: { x: pt.x, y: pt.y },
      leftApproach: { x: pt.x - approach.dx, y: pt.y - approach.dy },
      rightApproach: { x: pt.x + approach.dx, y: pt.y + approach.dy },
      angle,
    };
  };

  const northBridge = pickRiverBridge(0.28);
  const centerBridge = pickRiverBridge(0.5);
  const southBridge = pickRiverBridge(0.72);
  const bridgeCount = biome === 'highland_pass' ? 2 : 3;

  const splines: LandscapeSpline[] = [];
  if (hasRiver) {
    splines.push({
      id: 'skirmish_river',
      kind: 'river',
      width: biome === 'river_valley' ? 27 : 22,
      points: riverPoints,
    });
  }

  // Main Central War Road spanning cleanly across Player West->East Plaza -> Central Bridge -> Enemy West->East Plaza
  splines.push({
    id: 'road_main',
    kind: 'road',
    width: 20,
    points: [
      { x: playerTown.minX + 24, y: playerTown.centerY },
      { x: playerTown.centerX, y: playerTown.centerY },
      { x: playerTown.maxX + 30, y: playerTown.centerY },
      { x: playerTown.maxX + 64, y: playerTown.centerY },
      { x: (playerTown.maxX + centerBridge.leftApproach.x) * 0.5, y: (playerTown.centerY + centerBridge.leftApproach.y) * 0.52 },
      centerBridge.leftApproach,
      centerBridge.pt,
      centerBridge.rightApproach,
      { x: (enemyTown.minX + centerBridge.rightApproach.x) * 0.5, y: (enemyTown.centerY + centerBridge.rightApproach.y) * 0.48 },
      { x: enemyTown.minX - 64, y: enemyTown.centerY },
      { x: enemyTown.minX - 30, y: enemyTown.centerY },
      { x: enemyTown.centerX, y: enemyTown.centerY },
      { x: enemyTown.maxX - 24, y: enemyTown.centerY },
    ],
  });

  // Northern Flank Road running continuously through Player North->South Avenue & North Bridge
  splines.push({
    id: 'road_north',
    kind: 'road',
    width: 18,
    points: [
      { x: playerTown.centerX, y: playerTown.maxY - 24 },
      { x: playerTown.centerX, y: playerTown.centerY },
      { x: playerTown.centerX, y: playerTown.minY - 30 },
      { x: playerTown.centerX, y: playerTown.minY - 64 },
      { x: (playerTown.centerX + northBridge.leftApproach.x) * 0.5, y: (playerTown.minY + northBridge.leftApproach.y) * 0.5 },
      northBridge.leftApproach,
      northBridge.pt,
      northBridge.rightApproach,
      { x: enemyTown.minX - 64, y: enemyTown.centerY },
      { x: enemyTown.minX - 30, y: enemyTown.centerY },
    ],
  });

  // Southern Flank Road connecting Player East flank -> South Bridge -> Enemy South->North Avenue
  if (bridgeCount === 3) {
    splines.push({
      id: 'road_south',
      kind: 'road',
      width: 18,
      points: [
        { x: playerTown.maxX + 30, y: playerTown.centerY },
        { x: playerTown.maxX + 64, y: playerTown.centerY },
        { x: (playerTown.maxX + southBridge.leftApproach.x) * 0.5, y: (playerTown.centerY + southBridge.leftApproach.y) * 0.5 },
        southBridge.leftApproach,
        southBridge.pt,
        southBridge.rightApproach,
        { x: enemyTown.centerX, y: enemyTown.maxY + 64 },
        { x: enemyTown.centerX, y: enemyTown.maxY + 30 },
        { x: enemyTown.centerX, y: enemyTown.centerY },
        { x: enemyTown.centerX, y: enemyTown.minY + 24 },
      ],
    });
  }

  // Forward field earthwork trenches flanking the central battleground
  splines.push({
    id: 'trench_player',
    kind: 'trench',
    width: 11,
    points: [
      { x: playerTown.maxX + 115, y: playerTown.minY - 10 },
      { x: playerTown.maxX + 135, y: playerTown.centerY - 75 },
    ],
  });
  splines.push({
    id: 'trench_enemy',
    kind: 'trench',
    width: 11,
    points: [
      { x: enemyTown.minX - 115, y: enemyTown.maxY + 10 },
      { x: enemyTown.minX - 135, y: enemyTown.centerY + 75 },
    ],
  });

  // Fortress Moats in River Valley biome (intermediate points along every side eliminate Catmull-Rom bowing!)
  const moatPad = 30;
  const buildSquareMoatPoints = (
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    pad: number,
  ): SplinePoint[] => {
    const x0 = minX - pad;
    const x1 = maxX + pad;
    const y0 = minY - pad;
    const y1 = maxY + pad;
    const pts: SplinePoint[] = [];
    const steps = 4;
    for (let i = 0; i < steps; i++) pts.push({ x: x0 + ((x1 - x0) * i) / steps, y: y0 });
    for (let i = 0; i < steps; i++) pts.push({ x: x1, y: y0 + ((y1 - y0) * i) / steps });
    for (let i = 0; i < steps; i++) pts.push({ x: x1 - ((x1 - x0) * i) / steps, y: y1 });
    for (let i = 0; i < steps; i++) pts.push({ x: x0, y: y1 - ((y1 - y0) * i) / steps });
    pts.push({ x: x0, y: y0 });
    pts.push({ x: x0 + (x1 - x0) / steps, y: y0 });
    return pts;
  };

  if (biome === 'river_valley') {
    splines.push({
      id: 'moat_player',
      kind: 'moat',
      width: 14,
      points: buildSquareMoatPoints(pMinX, pMinY, pMaxX, pMaxY, moatPad),
    });
    splines.push({
      id: 'moat_enemy',
      kind: 'moat',
      width: 14,
      points: buildSquareMoatPoints(eMinX, eMinY, eMaxX, eMaxY, moatPad),
    });
    if (isGrandKingdom) {
      splines.push({
        id: 'moat_player_inner',
        kind: 'moat',
        width: 9,
        points: buildSquareMoatPoints(pMinX + 26, pMaxY - 114, pMinX + 114, pMaxY - 26, 12),
      });
      splines.push({
        id: 'moat_enemy_inner',
        kind: 'moat',
        width: 9,
        points: buildSquareMoatPoints(eMaxX - 114, eMinY + 26, eMaxX - 26, eMinY + 114, 12),
      });
    }
  }

  // Impassable dense forest zones along the top edge (closed splines)
  splines.push({
    id: 'forest_top_west',
    kind: 'forest_zone',
    width: 20,
    closed: true,
    points: [
      { x: 24, y: 210 },
      { x: 185, y: 240 },
      { x: 250, y: 385 },
      { x: 215, y: 555 },
      { x: 95, y: 620 },
      { x: 24, y: 490 },
    ],
  });
  splines.push({
    id: 'forest_top_east',
    kind: 'forest_zone',
    width: 20,
    closed: true,
    points: [
      { x: 245, y: 24 },
      { x: 520, y: 24 },
      { x: 650, y: 110 },
      { x: 560, y: 215 },
      { x: 375, y: 245 },
      { x: 255, y: 155 },
    ],
  });
  if (isGrandKingdom) {
    splines.push({
      id: 'forest_flank_sw',
      kind: 'forest_zone',
      width: 22,
      closed: true,
      points: [
        { x: 36, y: 690 },
        { x: 195, y: 675 },
        { x: 285, y: 805 },
        { x: 240, y: 955 },
        { x: 115, y: 1015 },
        { x: 32, y: 890 },
      ],
    });
    splines.push({
      id: 'forest_flank_ne',
      kind: 'forest_zone',
      width: 22,
      closed: true,
      points: [
        { x: 740, y: 28 },
        { x: 1030, y: 28 },
        { x: 1095, y: 145 },
        { x: 965, y: 235 },
        { x: 790, y: 205 },
        { x: 710, y: 105 },
      ],
    });
    splines.push({
      id: 'forest_flank_se',
      kind: 'forest_zone',
      width: 22,
      closed: true,
      points: [
        { x: 1320, y: 980 },
        { x: 1530, y: 940 },
        { x: 1575, y: 1180 },
        { x: 1455, y: 1320 },
        { x: 1295, y: 1220 },
        { x: 1265, y: 1080 },
      ],
    });
    splines.push({
      id: 'trench_grand_west',
      kind: 'trench',
      width: 10,
      points: [
        { x: playerTown.maxX + 180, y: playerTown.minY + 120 },
        { x: playerTown.maxX + 210, y: playerTown.centerY + 20 },
        { x: playerTown.maxX + 175, y: playerTown.maxY - 90 },
      ],
    });
    splines.push({
      id: 'trench_grand_east',
      kind: 'trench',
      width: 10,
      points: [
        { x: enemyTown.minX - 180, y: enemyTown.maxY - 120 },
        { x: enemyTown.minX - 210, y: enemyTown.centerY - 20 },
        { x: enemyTown.minX - 175, y: enemyTown.minY + 90 },
      ],
    });
  }

  // Generate 160x160 Heightmap with flat elevated plateaus under BOTH fortresses + open central battle plains
  const heightmap: number[] = new Array(heightSize * heightSize);
  const hillAmp = biome === 'highland_pass' ? 28 : biome === 'twin_plains' ? 9 : 15;
  for (let iy = 0; iy < heightSize; iy++) {
    for (let ix = 0; ix < heightSize; ix++) {
      const wx = (ix / (heightSize - 1)) * worldSize;
      const wy = (iy / (heightSize - 1)) * worldSize;
      let h =
        smoothNoiseSeeded(wx * 0.004, wy * 0.004, seedOffset) * hillAmp +
        smoothNoiseSeeded(wx * 0.013, wy * 0.013, seedOffset + 77) * (hillAmp * 0.28);

      if (biome === 'highland_pass') {
        const ridgeDist = Math.abs((wx + wy) - worldSize);
        if (ridgeDist > 380) {
          h += Math.min(24, (ridgeDist - 380) * 0.065);
        }
      }

      const blendTown = (tb: FortressBounds) => {
        const dx = Math.max(tb.minX - 32 - wx, 0, wx - (tb.maxX + 32));
        const dy = Math.max(tb.minY - 32 - wy, 0, wy - (tb.maxY + 32));
        const d = Math.hypot(dx, dy);
        if (d < 68) {
          const t = Math.max(0, Math.min(1, 1 - d / 68));
          const smooth = t * t * (3 - 2 * t);
          h = h * (1 - smooth) + 9.5 * smooth;
        }
      };
      blendTown(playerTown);
      blendTown(enemyTown);

      heightmap[iy * heightSize + ix] = Number(h.toFixed(2));
    }
  }

  // Place Auto-Generated Twin Fortresses, Interior Towns & Grain-Producing Rice Paddies!
  const placedStructures: PlacedStructure[] = [];
  let sid = 1;
  const addStruct = (
    type: StructureType,
    x: number,
    y: number,
    angle: FacingAngle,
    ownerSide: FactionSide,
  ) => {
    const maxHp =
      type === 'palace'
        ? 2600
        : type === 'gatehouse'
          ? 1450
          : type === 'watchtower'
            ? 1100
            : type === 'barracks' || type === 'forge'
              ? 1050
              : type === 'rice_paddy'
                ? 650
                : 900;
    placedStructures.push({
      id: `sk_${sid++}`,
      type,
      x,
      y,
      angle,
      hp: maxHp,
      maxHp,
      breached: false,
      ownerSide,
    });
  };

  const buildFortifiedTown = (tb: FortressBounds, side: FactionSide) => {
    const isPlayer = side === 'attacker';
    const { minX, minY, maxX, maxY } = tb;

    // 4 Corner Watchtowers (96x96 stone bastions locking flush with walls!)
    addStruct('watchtower', minX, minY, 0, side);
    addStruct('watchtower', maxX, minY, 1, side);
    addStruct('watchtower', minX, maxY, 0, side);
    addStruct('watchtower', maxX, maxY, 1, side);

    // Gated wall segments (+28, +64, [gatehouse +112], +160, +196) & solid wall (+28, +62, +96, +128, +162, +196)
    // overlap cleanly by 3-11 voxels with corners & gatehouses so there are ZERO perimeter gaps!
    const mid = Math.round(townSpan / 2);
    const gatedOffsets = isGrandKingdom ? [28, 62, 96, 192, 226, 260] : [28, 64, 160, 196];
    const solidOffsets = isGrandKingdom ? [28, 62, 96, 128, 160, 192, 226, 260] : [28, 62, 96, 128, 162, 196];

    // North Wall (always open on Player side for N flank road; optional on Enemy side)
    const northGate = isPlayer;
    if (northGate) {
      for (const ox of gatedOffsets) addStruct('wall_h', minX + ox, minY, 0, side);
      addStruct('gatehouse', minX + mid, minY, 2, side);
      if (biome === 'river_valley') addStruct('bridge', minX + mid, minY - moatPad, 1, side);
    } else {
      for (const ox of solidOffsets) addStruct('wall_h', minX + ox, minY, 0, side);
    }

    // South Wall (always open on Enemy side when 3rd bridge exists; solid on Player side for clean sheltered rear)
    const southGate = !isPlayer && bridgeCount === 3;
    if (southGate) {
      for (const ox of gatedOffsets) addStruct('wall_h', minX + ox, maxY, 0, side);
      addStruct('gatehouse', minX + mid, maxY, 0, side);
      if (biome === 'river_valley') addStruct('bridge', minX + mid, maxY + moatPad, 1, side);
    } else {
      for (const ox of solidOffsets) addStruct('wall_h', minX + ox, maxY, 0, side);
    }

    // West Wall (Enemy front gate)
    const westGate = !isPlayer;
    if (westGate) {
      for (const oy of gatedOffsets) addStruct('wall_v', minX, minY + oy, 1, side);
      addStruct('gatehouse', minX, minY + mid, 3, side);
      if (biome === 'river_valley') addStruct('bridge', minX - moatPad, minY + mid, 0, side);
    } else {
      for (const oy of solidOffsets) addStruct('wall_v', minX, minY + oy, 1, side);
    }

    // East Wall (Player front gate)
    const eastGate = isPlayer;
    if (eastGate) {
      for (const oy of gatedOffsets) addStruct('wall_v', maxX, minY + oy, 1, side);
      addStruct('gatehouse', maxX, minY + mid, 1, side);
      if (biome === 'river_valley') addStruct('bridge', maxX + moatPad, minY + mid, 0, side);
    } else {
      for (const oy of solidOffsets) addStruct('wall_v', maxX, minY + oy, 1, side);
    }

    // Grand Kingdom Inner Citadel Keep around the Palace (double-ringed imperial stronghold!)
    if (isGrandKingdom) {
      const kMinX = isPlayer ? minX + 26 : maxX - 114;
      const kMinY = isPlayer ? maxY - 114 : minY + 26;
      const kMaxX = kMinX + 88;
      const kMaxY = kMinY + 88;
      addStruct('watchtower', kMinX, kMinY, 0, side);
      addStruct('watchtower', kMaxX, kMinY, 1, side);
      addStruct('watchtower', kMinX, kMaxY, 0, side);
      addStruct('watchtower', kMaxX, kMaxY, 1, side);
      addStruct('wall_h', kMinX + 28, kMinY, 0, side);
      addStruct('wall_h', kMinX + 60, kMinY, 0, side);
      addStruct('wall_h', kMinX + 28, kMaxY, 0, side);
      addStruct('wall_h', kMinX + 60, kMaxY, 0, side);
      addStruct('wall_v', kMinX, kMinY + 28, 1, side);
      addStruct('wall_v', kMinX, kMinY + 60, 1, side);
      if (isPlayer) {
        addStruct('gatehouse', kMaxX, kMinY + 44, 1, side);
        addStruct('bridge', kMaxX + 12, kMinY + 44, 0, side);
      } else {
        addStruct('gatehouse', kMinX, kMinY + 44, 3, side);
        addStruct('bridge', kMinX - 12, kMinY + 44, 0, side);
      }
      // Extra dense outer quarters filling the 288x288 Grand Dynasty city
      const extraQuarter: { type: StructureType; x: number; y: number; ang: FacingAngle }[] = isPlayer
        ? [
            { type: 'house', x: minX + 228, y: minY + 42, ang: 0 },
            { type: 'barracks', x: minX + 228, y: minY + 82, ang: 1 },
            { type: 'house', x: minX + 228, y: minY + 190, ang: 0 },
            { type: 'forge', x: minX + 228, y: minY + 232, ang: 1 },
            { type: 'granary', x: minX + 178, y: minY + 232, ang: 0 },
            { type: 'market', x: minX + 136, y: minY + 232, ang: 1 },
          ]
        : [
            { type: 'house', x: minX + 60, y: minY + 246, ang: 1 },
            { type: 'barracks', x: minX + 60, y: minY + 206, ang: 0 },
            { type: 'house', x: minX + 60, y: minY + 98, ang: 1 },
            { type: 'forge', x: minX + 60, y: minY + 56, ang: 0 },
            { type: 'granary', x: minX + 110, y: minY + 56, ang: 1 },
            { type: 'market', x: minX + 152, y: minY + 56, ang: 0 },
          ];
      extraQuarter.forEach((it) => addStruct(it.type, it.x, it.y, it.ang, side));
    }

    // Bustling Han Walled Capital: 4 densely built quarters + Imperial Palace Ward (15 interior buildings!)
    const palacePos = isPlayer
      ? { x: minX + (isGrandKingdom ? 70 : 60), y: isGrandKingdom ? maxY - 70 : minY + 174, ang: 1 as FacingAngle }
      : { x: isGrandKingdom ? maxX - 70 : minX + 164, y: minY + (isGrandKingdom ? 70 : 50), ang: 0 as FacingAngle };
    addStruct('palace', palacePos.x, palacePos.y, palacePos.ang, side);

    const wardItems: { type: StructureType; x: number; y: number; ang: FacingAngle }[] = isPlayer
      ? [
          // Palace Ward companions (SW)
          { type: 'house', x: minX + 40, y: minY + 138, ang: 1 },
          { type: 'granary', x: minX + 78, y: minY + 139, ang: 0 },
          // Grand Bazaar Quarter (NE near front & north gates)
          { type: 'market', x: minX + 140, y: minY + 40, ang: 0 },
          { type: 'market', x: minX + 178, y: minY + 40, ang: 1 },
          { type: 'market', x: minX + 140, y: minY + 76, ang: 1 },
          { type: 'market', x: minX + 178, y: minY + 76, ang: 0 },
          // Garrison & Artisan Quarter (NW)
          { type: 'barracks', x: minX + 44, y: minY + 42, ang: 0 },
          { type: 'forge', x: minX + 82, y: minY + 42, ang: 0 },
          { type: 'granary', x: minX + 42, y: minY + 78, ang: 1 },
          { type: 'house', x: minX + 80, y: minY + 78, ang: 0 },
          // Residential Courtyard Quarter (SE)
          { type: 'house', x: minX + 142, y: minY + 144, ang: 1 },
          { type: 'house', x: minX + 180, y: minY + 144, ang: 0 },
          { type: 'granary', x: minX + 142, y: minY + 180, ang: 0 },
          { type: 'house', x: minX + 180, y: minY + 180, ang: 1 },
        ]
      : [
          // Palace Ward companions (NE)
          { type: 'house', x: minX + 184, y: minY + 86, ang: 0 },
          { type: 'granary', x: minX + 146, y: minY + 85, ang: 1 },
          // Grand Bazaar Quarter (SW near front & south gates)
          { type: 'market', x: minX + 46, y: minY + 148, ang: 1 },
          { type: 'market', x: minX + 84, y: minY + 148, ang: 0 },
          { type: 'market', x: minX + 46, y: minY + 184, ang: 0 },
          { type: 'market', x: minX + 84, y: minY + 184, ang: 1 },
          // Garrison & Artisan Quarter (SE)
          { type: 'barracks', x: minX + 180, y: minY + 182, ang: 1 },
          { type: 'forge', x: minX + 142, y: minY + 182, ang: 1 },
          { type: 'granary', x: minX + 182, y: minY + 146, ang: 0 },
          { type: 'house', x: minX + 144, y: minY + 146, ang: 1 },
          // Residential Courtyard Quarter (NW)
          { type: 'house', x: minX + 82, y: minY + 80, ang: 0 },
          { type: 'house', x: minX + 44, y: minY + 80, ang: 1 },
          { type: 'granary', x: minX + 82, y: minY + 44, ang: 1 },
          { type: 'house', x: minX + 44, y: minY + 44, ang: 0 },
        ];

    wardItems.forEach((item) => {
      addStruct(item.type, item.x, item.y, item.ang, side);
    });

    // Forward Military Staging Outpost + Sheltered Rear Agricultural Terraced Paddies & Village
    if (isPlayer) {
      // Grouped Military Outpost on forward NE flank (clear of moat & roads)
      addStruct('barracks', maxX + 86, minY + 30, 0, side);
      addStruct('forge', maxX + 128, minY + 32, 0, side);
      addStruct('camp', maxX + 106, minY + 74, 0, side);

      // Sheltered Rear-West & Rear-South Terraced Rice Belt + Hamlet (spaced for 43x43 10cm paddies!)
      addStruct('rice_paddy', minX - 74, minY + 56, 0, side);
      addStruct('rice_paddy', minX - 74, minY + 114, 0, side);
      addStruct('rice_paddy', minX - 74, minY + 172, 0, side);
      addStruct('rice_paddy', minX + 46, maxY + 74, 1, side);
      addStruct('rice_paddy', minX + 112, maxY + 74, 1, side);
      addStruct('granary', minX - 74, minY - 4, 0, side);
      addStruct('house', minX + 178, maxY + 70, 0, side);
      addStruct('house', minX - 74, maxY + 4, 1, side);
    } else {
      // Grouped Enemy Military Outpost on forward SW flank
      addStruct('barracks', minX - 86, maxY - 30, 1, side);
      addStruct('forge', minX - 128, maxY - 32, 1, side);
      addStruct('camp', minX - 106, maxY - 74, 1, side);

      // Sheltered Rear-East & Rear-North Terraced Rice Belt + Hamlet
      addStruct('rice_paddy', maxX + 74, maxY - 56, 0, side);
      addStruct('rice_paddy', maxX + 74, maxY - 114, 0, side);
      addStruct('rice_paddy', maxX + 74, maxY - 172, 0, side);
      addStruct('rice_paddy', maxX - 46, minY - 74, 1, side);
      addStruct('rice_paddy', maxX - 112, minY - 74, 1, side);
      addStruct('granary', maxX + 74, maxY + 4, 1, side);
      addStruct('house', maxX - 178, minY - 70, 1, side);
      addStruct('house', maxX + 74, minY - 4, 0, side);
    }
  };

  buildFortifiedTown(playerTown, 'attacker');
  buildFortifiedTown(enemyTown, 'defender');

  // Arched Stone Bridges across the Grand River + forward flanking palisades
  if (hasRiver) {
    addStruct('bridge', centerBridge.pt.x, centerBridge.pt.y, centerBridge.angle, 'defender');
    addStruct('bridge', northBridge.pt.x, northBridge.pt.y, northBridge.angle, 'defender');
    if (bridgeCount === 3) {
      addStruct('bridge', southBridge.pt.x, southBridge.pt.y, southBridge.angle, 'defender');
    }
  }
  if (rng() > 0.25) {
    addStruct('palisade', centerBridge.pt.x - 86, centerBridge.pt.y + 42, 0, 'attacker');
    addStruct('palisade', centerBridge.pt.x + 86, centerBridge.pt.y - 42, 1, 'defender');
  }

  const biomeLabel =
    biome === 'highland_pass'
      ? 'Highland Pass'
      : biome === 'twin_plains'
        ? 'Twin Plains'
        : 'River Valley';

  return {
    id: `skirmish_${cleanSeed.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
    title: `${biomeLabel} · Seed ${cleanSeed}`,
    description: `Grand 1600×1600 Twin-Fortress Skirmish (${biomeLabel}) with irrigated rice paddies`,
    gridSize: 32,
    terrain: [],
    structures: [],
    worldSize,
    heightSize,
    heightmap,
    splines,
    placedStructures,
    townBounds: [playerTown, enemyTown],
    skirmishSeed: cleanSeed,
    biome,
    attackerSpawn: { x: playerTown.maxX + 60, y: playerTown.centerY },
    defenderSpawn: { x: enemyTown.minX - 60, y: enemyTown.centerY },
  };
}
