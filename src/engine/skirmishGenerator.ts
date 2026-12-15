import type {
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
): FortressMapData {
  const cleanSeed = seed.trim() || 'GUAN-208';
  const rng = createRng(`${cleanSeed}_${biome}`);
  const seedOffset = rng() * 500;

  // Grand 1600 x 1600 battlefield with wide central valley for large-scale field battles!
  const worldSize = 1600;
  const heightSize = 160;

  // Twin Fortress Bounds snapped to 32-unit isometric wall steps!
  // Player Fortress (West/Left on isometric screen: low X, high Y -> isoX ≈ -1180)
  // Enemy Fortress (East/Right on isometric screen: high X, low Y -> isoX ≈ +1180)
  // Leaves ~950 world units of sweeping open plains & river valley in the middle for epic clashes!
  const shiftP = (Math.floor(rng() * 3) - 1) * 32;
  const shiftE = (Math.floor(rng() * 3) - 1) * 32;
  const pMinX = 160 + Math.max(0, shiftP);
  const pMinY = 1216 + Math.min(0, shiftP);
  const pMaxX = pMinX + 224;
  const pMaxY = pMinY + 224;

  const eMinX = 1216 + Math.min(0, shiftE);
  const eMinY = 160 + Math.max(0, shiftE);
  const eMaxX = eMinX + 224;
  const eMaxY = eMinY + 224;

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

  // Grand Central Winding River flowing NW -> SE in world (= Top -> Bottom through center of isometric map)
  const riverCurveA = (rng() - 0.5) * 145;
  const riverCurveB = (rng() - 0.5) * 155;
  const riverCurveC = (rng() - 0.5) * 130;
  const hasRiver = biome !== 'twin_plains' || rng() > 0.3;

  const riverPoints: SplinePoint[] = [
    { x: 160 + riverCurveA * 0.4, y: 70 },
    { x: 470 + riverCurveA, y: 430 - riverCurveA * 0.35 },
    { x: 795 + riverCurveB * 0.65, y: 805 - riverCurveB * 0.45 },
    { x: 1125 + riverCurveC, y: 1165 - riverCurveC * 0.35 },
    { x: 1440 + riverCurveC * 0.4, y: 1530 },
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
    const gatedOffsets = [28, 64, 160, 196];
    const solidOffsets = [28, 62, 96, 128, 162, 196];

    // North Wall (always open on Player side for N flank road; optional on Enemy side)
    const northGate = isPlayer;
    if (northGate) {
      for (const ox of gatedOffsets) addStruct('wall_h', minX + ox, minY, 0, side);
      addStruct('gatehouse', minX + 112, minY, 2, side);
      if (biome === 'river_valley') addStruct('bridge', minX + 112, minY - moatPad, 1, side);
    } else {
      for (const ox of solidOffsets) addStruct('wall_h', minX + ox, minY, 0, side);
    }

    // South Wall (always open on Enemy side when 3rd bridge exists; solid on Player side for clean sheltered rear)
    const southGate = !isPlayer && bridgeCount === 3;
    if (southGate) {
      for (const ox of gatedOffsets) addStruct('wall_h', minX + ox, maxY, 0, side);
      addStruct('gatehouse', minX + 112, maxY, 0, side);
      if (biome === 'river_valley') addStruct('bridge', minX + 112, maxY + moatPad, 1, side);
    } else {
      for (const ox of solidOffsets) addStruct('wall_h', minX + ox, maxY, 0, side);
    }

    // West Wall (Enemy front gate)
    const westGate = !isPlayer;
    if (westGate) {
      for (const oy of gatedOffsets) addStruct('wall_v', minX, minY + oy, 1, side);
      addStruct('gatehouse', minX, minY + 112, 3, side);
      if (biome === 'river_valley') addStruct('bridge', minX - moatPad, minY + 112, 0, side);
    } else {
      for (const oy of solidOffsets) addStruct('wall_v', minX, minY + oy, 1, side);
    }

    // East Wall (Player front gate)
    const eastGate = isPlayer;
    if (eastGate) {
      for (const oy of gatedOffsets) addStruct('wall_v', maxX, minY + oy, 1, side);
      addStruct('gatehouse', maxX, minY + 112, 1, side);
      if (biome === 'river_valley') addStruct('bridge', maxX + moatPad, minY + 112, 0, side);
    } else {
      for (const oy of solidOffsets) addStruct('wall_v', maxX, minY + oy, 1, side);
    }

    // Bustling Han Walled Capital: 4 densely built quarters + Imperial Palace Ward (15 interior buildings!)
    const palacePos = isPlayer
      ? { x: minX + 60, y: minY + 174, ang: 1 as FacingAngle }
      : { x: minX + 164, y: minY + 50, ang: 0 as FacingAngle };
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
