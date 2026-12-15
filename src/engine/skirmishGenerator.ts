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

  // Main Central War Road connecting Player East Gate -> shallow moat/river fords -> Enemy West Gate
  splines.push({
    id: 'road_main',
    kind: 'road',
    width: 24,
    points: [
      { x: playerTown.centerX, y: playerTown.centerY },
      { x: playerTown.maxX + 26, y: playerTown.centerY },
      { x: playerTown.maxX + 58, y: playerTown.centerY },
      { x: (playerTown.maxX + centerBridge.leftApproach.x) * 0.5, y: (playerTown.centerY + centerBridge.leftApproach.y) * 0.52 },
      centerBridge.leftApproach,
      centerBridge.pt,
      centerBridge.rightApproach,
      { x: (enemyTown.minX + centerBridge.rightApproach.x) * 0.5, y: (enemyTown.centerY + centerBridge.rightApproach.y) * 0.48 },
      { x: enemyTown.minX - 58, y: enemyTown.centerY },
      { x: enemyTown.minX - 26, y: enemyTown.centerY },
      { x: enemyTown.centerX, y: enemyTown.centerY },
    ],
  });

  // Northern Flank Road with clean moat & river shallow fords
  splines.push({
    id: 'road_north',
    kind: 'road',
    width: 20,
    points: [
      { x: playerTown.centerX, y: playerTown.centerY },
      { x: playerTown.centerX, y: playerTown.minY - 26 },
      { x: playerTown.centerX, y: playerTown.minY - 58 },
      { x: (playerTown.centerX + northBridge.leftApproach.x) * 0.5, y: (playerTown.minY + northBridge.leftApproach.y) * 0.5 },
      northBridge.leftApproach,
      northBridge.pt,
      northBridge.rightApproach,
      { x: enemyTown.minX - 58, y: enemyTown.centerY },
      { x: enemyTown.minX - 26, y: enemyTown.centerY },
    ],
  });

  // Southern Flank Road with clean moat & river shallow fords
  if (bridgeCount === 3) {
    splines.push({
      id: 'road_south',
      kind: 'road',
      width: 20,
      points: [
        { x: playerTown.maxX + 26, y: playerTown.centerY },
        { x: playerTown.maxX + 58, y: playerTown.centerY },
        { x: (playerTown.maxX + southBridge.leftApproach.x) * 0.5, y: (playerTown.centerY + southBridge.leftApproach.y) * 0.5 },
        southBridge.leftApproach,
        southBridge.pt,
        southBridge.rightApproach,
        { x: enemyTown.centerX, y: enemyTown.maxY + 58 },
        { x: enemyTown.centerX, y: enemyTown.maxY + 26 },
        { x: enemyTown.centerX, y: enemyTown.centerY },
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
    // Top edge (x0 -> x1 at y0)
    for (let i = 0; i < steps; i++) pts.push({ x: x0 + ((x1 - x0) * i) / steps, y: y0 });
    // Right edge (y0 -> y1 at x1)
    for (let i = 0; i < steps; i++) pts.push({ x: x1, y: y0 + ((y1 - y0) * i) / steps });
    // Bottom edge (x1 -> x0 at y1)
    for (let i = 0; i < steps; i++) pts.push({ x: x1 - ((x1 - x0) * i) / steps, y: y1 });
    // Left edge (y1 -> y0 at x0)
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

    // 4 Corner Watchtowers
    addStruct('watchtower', minX, minY, 0, side);
    addStruct('watchtower', maxX, minY, 1, side);
    addStruct('watchtower', minX, maxY, 0, side);
    addStruct('watchtower', maxX, maxY, 1, side);

    // North Wall
    const northGate = isPlayer || rng() > 0.55;
    if (northGate) {
      addStruct('wall_h', minX + 32, minY, 0, side);
      addStruct('wall_h', minX + 64, minY, 0, side);
      addStruct('gatehouse', minX + 112, minY, 0, side);
      addStruct('wall_h', minX + 160, minY, 0, side);
      addStruct('wall_h', minX + 192, minY, 0, side);
    } else {
      for (let x = minX + 32; x <= maxX - 32; x += 32) {
        addStruct('wall_h', x, minY, 0, side);
      }
    }

    // South Wall
    const southGate = !isPlayer || rng() > 0.55;
    if (southGate) {
      addStruct('wall_h', minX + 32, maxY, 0, side);
      addStruct('wall_h', minX + 64, maxY, 0, side);
      addStruct('gatehouse', minX + 112, maxY, 0, side);
      addStruct('wall_h', minX + 160, maxY, 0, side);
      addStruct('wall_h', minX + 192, maxY, 0, side);
    } else {
      for (let x = minX + 32; x <= maxX - 32; x += 32) {
        addStruct('wall_h', x, maxY, 0, side);
      }
    }

    // West Wall
    const westGate = !isPlayer;
    if (westGate) {
      addStruct('wall_v', minX, minY + 32, 1, side);
      addStruct('wall_v', minX, minY + 64, 1, side);
      addStruct('gatehouse', minX, minY + 112, 1, side);
      addStruct('wall_v', minX, minY + 160, 1, side);
      addStruct('wall_v', minX, minY + 192, 1, side);
    } else {
      for (let y = minY + 32; y <= maxY - 32; y += 32) {
        addStruct('wall_v', minX, y, 1, side);
      }
    }

    // East Wall
    const eastGate = isPlayer;
    if (eastGate) {
      addStruct('wall_v', maxX, minY + 32, 1, side);
      addStruct('wall_v', maxX, minY + 64, 1, side);
      addStruct('gatehouse', maxX, minY + 112, 1, side);
      addStruct('wall_v', maxX, minY + 160, 1, side);
      addStruct('wall_v', maxX, minY + 192, 1, side);
    } else {
      for (let y = minY + 32; y <= maxY - 32; y += 32) {
        addStruct('wall_v', maxX, y, 1, side);
      }
    }

    // Gatehouse exits cross the moat via seamless shallow-water fords (road blended with water in shader)

    // Auto-Generated Interior Town Layout (shuffled per seed!)
    const palacePos = isPlayer
      ? { x: minX + 76, y: maxY - 72 }
      : { x: maxX - 76, y: minY + 72 };
    addStruct('palace', palacePos.x, palacePos.y, isPlayer ? 0 : 1, side);

    const candidatePlots: { x: number; y: number; ang: FacingAngle }[] = isPlayer
      ? [
          { x: minX + 152, y: minY + 64, ang: 0 },
          { x: minX + 66, y: minY + 64, ang: 1 },
          { x: minX + 158, y: maxY - 62, ang: 0 },
          { x: minX + 126, y: minY + 118, ang: 1 },
          { x: minX + 62, y: minY + 118, ang: 0 },
        ]
      : [
          { x: minX + 66, y: maxY - 64, ang: 1 },
          { x: maxX - 66, y: maxY - 64, ang: 0 },
          { x: minX + 66, y: minY + 64, ang: 1 },
          { x: minX + 102, y: minY + 116, ang: 0 },
          { x: maxX - 62, y: minY + 132, ang: 1 },
        ];

    // Civilian & Treasury districts protected inside the fortress walls
    const districts: StructureType[] = ['granary', 'market', 'house', 'house', 'market'];
    for (let i = districts.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [districts[i], districts[j]] = [districts[j], districts[i]];
    }
    candidatePlots.forEach((plot, idx) => {
      addStruct(districts[idx], plot.x, plot.y, plot.ang, side);
    });

    // Infill plots: physical-scale sprites (ppv 0.25) are far smaller than the old
    // assumptions, so densify the interior instead of leaving empty plots.
    const infillRel: [number, number][] = isPlayer
      ? [[110, 64], [190, 110], [110, 162], [48, 180]]
      : [[114, 64], [34, 110], [114, 162], [176, 180]];
    const infillTypes: StructureType[] = ['house', 'market', 'house', 'granary'];
    infillRel.forEach(([rx, ry], idx) => {
      addStruct(infillTypes[idx % infillTypes.length], minX + rx, minY + ry, (idx % 2) as FacingAngle, side);
    });

    // Military Production on Side/Forward Flanks + Agricultural & Village Districts Sheltered Behind the Fortress!
    if (isPlayer) {
      // Outdoor Barracks (Infantry/Archers/Cavalry) & Siege Forge (Rams/Towers/Trebuchets)
      addStruct('barracks', maxX + 94, minY + 18, 0, side);
      addStruct('forge', minX + 128, minY - 88, 0, side);
      addStruct('camp', maxX + 150, minY + 62, 0, side);

      // Sheltered Rear-West & Rear-South Agricultural Belt (far behind SW fortress walls, safe from enemy)
      addStruct('rice_paddy', minX - 66, minY + 68, 0, side);
      addStruct('rice_paddy', minX - 66, minY + 144, 2, side);
      addStruct('rice_paddy', minX + 54, maxY + 72, 1, side);
      addStruct('rice_paddy', minX + 128, maxY + 72, 3, side);
      addStruct('rice_paddy', minX - 48, maxY + 58, 0, side);
      // Protected rear granary & village houses boosting civilian growth & population cap
      addStruct('granary', minX - 60, minY + 6, 0, side);
      addStruct('house', minX + 206, maxY + 70, 0, side);
      addStruct('house', minX - 62, maxY - 12, 1, side);
    } else {
      // Enemy Outdoor Barracks & Siege Forge
      addStruct('barracks', minX - 94, maxY - 18, 1, side);
      addStruct('forge', maxX - 128, maxY + 88, 1, side);
      addStruct('camp', minX - 150, maxY - 62, 1, side);

      // Sheltered Rear-East & Rear-North Agricultural Belt (far behind NE fortress walls, safe from player)
      addStruct('rice_paddy', maxX + 66, maxY - 68, 0, side);
      addStruct('rice_paddy', maxX + 66, maxY - 144, 2, side);
      addStruct('rice_paddy', maxX - 54, minY - 72, 1, side);
      addStruct('rice_paddy', maxX - 128, minY - 72, 3, side);
      addStruct('rice_paddy', maxX + 48, minY - 58, 0, side);
      // Protected rear granary & village houses
      addStruct('granary', maxX + 60, maxY - 6, 1, side);
      addStruct('house', maxX - 206, minY - 70, 1, side);
      addStruct('house', maxX + 62, minY + 12, 0, side);
    }
  };

  buildFortifiedTown(playerTown, 'attacker');
  buildFortifiedTown(enemyTown, 'defender');

  // River crossings use natural shallow-water fords (central valley kept open for battles & flanking palisades)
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
