import {
  getFortressTemplateById,
  getRotationTowardTarget,
  rotateLocalOffset,
  rotateTemplateStructures,
} from '../lib/fortressTemplates';
import type {
  BattleSlotSpec,
  BattleThemeId,
  FacingAngle,
  FactionSide,
  FortressBounds,
  FortressMapData,
  FortressTemplate,
  LandscapeSpline,
  PlacedStructure,
  SkirmishBiome,
  SplinePoint,
  StructureType,
} from '../types/game';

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

export interface SkirmishGenerateOptions {
  playerSidePos?: 'left' | 'right' | 'random';
  battleSlots?: BattleSlotSpec[];
  templatesById?: Record<string, FortressTemplate>;
}

const DEFAULT_SLOTS: BattleSlotSpec[] = [
  {
    side: 'attacker',
    teamId: 0,
    factionId: 'player',
    name: 'Benteng Anda',
    tag: 'P1',
    color: '#B83A2A',
    actorName: 'Komandan',
    isPlayer: true,
  },
  {
    side: 'defender',
    teamId: 1,
    factionId: 'enemy_1',
    name: 'Benteng Musuh',
    tag: 'AI',
    color: '#2B4C7E',
    actorName: 'Komandan Musuh',
    isPlayer: false,
  },
];

function structureMaxHp(type: StructureType): number {
  return type === 'palace'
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
}

/**
 * Push any point cleanly outside all fortress perimeter pads so rivers/roads/hubs
 * never smash through walls or buildings of uninvolved fortresses.
 */
function pushOutsideFortresses(
  x: number,
  y: number,
  centers: { x: number; y: number; clearRadius: number }[],
  worldSize: number,
  margin = 80,
): { x: number; y: number } {
  let px = x;
  let py = y;
  for (let pass = 0; pass < 3; pass++) {
    for (const c of centers) {
      const dx = px - c.x;
      const dy = py - c.y;
      const d = Math.hypot(dx, dy);
      if (d < c.clearRadius) {
        const nx = d > 0.01 ? dx / d : 1;
        const ny = d > 0.01 ? dy / d : 0;
        px = c.x + nx * (c.clearRadius + 6);
        py = c.y + ny * (c.clearRadius + 6);
      }
    }
    px = Math.max(margin, Math.min(worldSize - margin, px));
    py = Math.max(margin, Math.min(worldSize - margin, py));
  }
  return { x: px, y: py };
}

export function generateSkirmishMap(
  seed: string,
  biome: SkirmishBiome = 'river_valley',
  battleTheme: BattleThemeId = 'three_kingdoms',
  playerSidePosOrOpts: 'left' | 'right' | 'random' | SkirmishGenerateOptions = 'left',
): FortressMapData {
  const opts: SkirmishGenerateOptions =
    typeof playerSidePosOrOpts === 'string'
      ? { playerSidePos: playerSidePosOrOpts }
      : playerSidePosOrOpts ?? {};

  const playerSidePos = opts.playerSidePos ?? 'left';
  const slots: BattleSlotSpec[] =
    opts.battleSlots && opts.battleSlots.length >= 2 ? opts.battleSlots.slice(0, 4) : DEFAULT_SLOTS;

  const cleanSeed = seed.trim() || 'GUAN-208';
  const rng = createRng(`${cleanSeed}_${biome}_${battleTheme}_${slots.length}_${playerSidePos}`);
  const seedOffset = rng() * 500;

  // Larger battlefield automatically scales when > 2 factions are fighting so forts have room & varied spacing!
  const worldSize = slots.length > 2 ? 1920 : 1600;
  const heightSize = slots.length > 2 ? 384 : 320;
  const halfWorld = worldSize * 0.5;

  // Resolve Fortress Templates for every faction slot
  const slotTemplates: FortressTemplate[] = slots.map((sl) => {
    if (sl.templateId && opts.templatesById?.[sl.templateId]) {
      return opts.templatesById[sl.templateId];
    }
    return getFortressTemplateById(sl.templateId);
  });

  // 1) Varied Procedural Fortress Placement with Minimum Pairwise Distance
  const borderPad = 240;
  const minPairDist = slots.length === 2 ? 840 : slots.length === 3 ? 720 : 680;
  const baseAngle =
    playerSidePos === 'left'
      ? Math.PI * (0.75 + (rng() - 0.5) * 0.55) // SW..NW hemisphere -> West/Left side
      : playerSidePos === 'right'
        ? (rng() - 0.5) * Math.PI * 0.55 // NE..SE hemisphere -> East/Right side
        : rng() * Math.PI * 2;

  const snap16 = (v: number) => Math.round(v / 16) * 16;
  const placedCenters: { x: number; y: number; radius: number; rot: 0 | 1 | 2 | 3 }[] = [];

  for (let i = 0; i < slots.length; i++) {
    const radius = Math.max(96, Math.min(136, slotTemplates[i].radius || 112));
    const sectorAng = baseAngle + (i / slots.length) * Math.PI * 2;
    let bestPt = { x: snap16(halfWorld + Math.cos(sectorAng) * 460), y: snap16(halfWorld + Math.sin(sectorAng) * 460) };
    let bestMinD = -1;

    for (let attempt = 0; attempt < 96; attempt++) {
      const angJitter = attempt < 48 ? (rng() - 0.5) * (slots.length === 2 ? 1.05 : 0.72) : (rng() - 0.5) * 0.35;
      const ang = sectorAng + angJitter;
      const ringMin = worldSize * (slots.length === 2 ? 0.28 : 0.31);
      const ringMax = worldSize * 0.43;
      const rad = ringMin + rng() * (ringMax - ringMin);
      let cx = snap16(Math.max(borderPad, Math.min(worldSize - borderPad, halfWorld + Math.cos(ang) * rad)));
      let cy = snap16(Math.max(borderPad, Math.min(worldSize - borderPad, halfWorld + Math.sin(ang) * rad)));

      // Respect Left/Right preference for Slot 0 (Player) when requested
      if (i === 0 && playerSidePos === 'left' && cx > halfWorld - 140) {
        cx = snap16(Math.max(borderPad, halfWorld - 240 - rng() * 260));
      } else if (i === 0 && playerSidePos === 'right' && cx < halfWorld + 140) {
        cx = snap16(Math.min(worldSize - borderPad, halfWorld + 240 + rng() * 260));
      }

      let minD = Infinity;
      for (const prev of placedCenters) {
        minD = Math.min(minD, Math.hypot(cx - prev.x, cy - prev.y));
      }
      if (minD >= minPairDist) {
        bestPt = { x: cx, y: cy };
        bestMinD = minD;
        break;
      }
      if (minD > bestMinD) {
        bestMinD = minD;
        bestPt = { x: cx, y: cy };
      }
    }

    const rot = getRotationTowardTarget(bestPt.x, bestPt.y, halfWorld, halfWorld);
    placedCenters.push({ x: bestPt.x, y: bestPt.y, radius, rot });
  }

  // 2) Continuous Heightmap Generation + Flat Plateaus Under Every Fortress
  const heightmap: number[] = new Array(heightSize * heightSize);
  const hillScale = biome === 'highland_pass' ? 17.5 : biome === 'river_valley' ? 12.0 : 9.5;
  const targetFortHeight = 9.0;

  for (let iy = 0; iy < heightSize; iy++) {
    for (let ix = 0; ix < heightSize; ix++) {
      const wx = (ix / (heightSize - 1)) * worldSize;
      const wy = (iy / (heightSize - 1)) * worldSize;

      let h =
        smoothNoiseSeeded(wx * 0.005, wy * 0.005, seedOffset) * hillScale +
        smoothNoiseSeeded(wx * 0.015, wy * 0.015, seedOffset + 7) * 4.5 +
        3.2;

      // Extra perimeter ridges in Highland Pass (keeps outer edges tactical)
      if (biome === 'highland_pass') {
        const edgeDist = Math.min(wx, worldSize - wx, wy, worldSize - wy);
        if (edgeDist < 220) h += (1 - edgeDist / 220) * 10;
      }

      // Flatten ground smoothly around EVERY placed fortress so structures & gates sit completely level!
      for (const fc of placedCenters) {
        const dist = Math.hypot(wx - fc.x, wy - fc.y);
        const flatR = fc.radius + 46;
        const fadeR = fc.radius + 118;
        if (dist <= flatR) {
          h = targetFortHeight;
        } else if (dist < fadeR) {
          const t = (dist - flatR) / (fadeR - flatR);
          const smoothT = t * t * (3 - 2 * t);
          h = targetFortHeight * (1 - smoothT) + h * smoothT;
        }
      }

      heightmap[iy * heightSize + ix] = Number(h.toFixed(2));
    }
  }

  // 3) Build Rotated Fortress Structures, Perimeter Bounds, Optional Moat Splines & Gate Road Anchors
  const placedStructures: PlacedStructure[] = [];
  const townBounds: FortressBounds[] = [];
  const splines: LandscapeSpline[] = [];
  let sid = 1;

  const addStruct = (
    type: StructureType,
    x: number,
    y: number,
    angle: FacingAngle,
    ownerSide: FactionSide,
  ) => {
    const maxHp = structureMaxHp(type);
    placedStructures.push({
      id: `sk_${sid++}`,
      type,
      x: Math.round(x),
      y: Math.round(y),
      angle,
      hp: maxHp,
      maxHp,
      breached: false,
      ownerSide,
    });
  };

  interface GateAnchor {
    slotIdx: number;
    side: FactionSide;
    gx: number;
    gy: number;
    outX: number;
    outY: number;
  }
  const fortGateAnchors: GateAnchor[][] = [];

  for (let i = 0; i < slots.length; i++) {
    const sl = slots[i];
    const fc = placedCenters[i];
    const tpl = slotTemplates[i];
    const { x: cx, y: cy, radius, rot } = fc;

    townBounds.push({
      minX: cx - radius,
      minY: cy - radius,
      maxX: cx + radius,
      maxY: cy + radius,
      centerX: cx,
      centerY: cy,
    });

    const rotated = rotateTemplateStructures(tpl.structures, rot);
    const localGates: GateAnchor[] = [];
    const moatPad = radius + 34;

    if (tpl.hasMoat) {
      const mMinX = cx - moatPad;
      const mMaxX = cx + moatPad;
      const mMinY = cy - moatPad;
      const mMaxY = cy + moatPad;
      splines.push({
        id: `moat_${sl.side}`,
        kind: 'moat',
        width: 17,
        points: [
          { x: mMinX, y: mMinY },
          { x: mMaxX, y: mMinY },
          { x: mMaxX, y: mMaxY },
          { x: mMinX, y: mMaxY },
          { x: mMinX, y: mMinY },
        ],
      });
    }

    for (const st of rotated) {
      const wx = cx + st.lx;
      const wy = cy + st.ly;
      addStruct(st.type, wx, wy, st.angle, sl.side);

      if (st.type === 'gatehouse') {
        // Outward normal by gate orientation: 0=+Y (South), 1=+X (East), 2=-Y (North), 3=-X (West)
        const dir =
          st.angle === 1
            ? { ux: 1, uy: 0, bridgeAng: 0 as FacingAngle }
            : st.angle === 0
              ? { ux: 0, uy: 1, bridgeAng: 1 as FacingAngle }
              : st.angle === 3
                ? { ux: -1, uy: 0, bridgeAng: 0 as FacingAngle }
                : { ux: 0, uy: -1, bridgeAng: 1 as FacingAngle };

        const outDist = tpl.hasMoat ? moatPad - radius + 28 : 42;
        const gx = wx + dir.ux * (moatPad - radius);
        const gy = wy + dir.uy * (moatPad - radius);
        const outX = wx + dir.ux * outDist;
        const outY = wy + dir.uy * outDist;
        const hasManualBridge =
          !tpl.hasMoat ||
          rotated.some((b) => b.type === 'bridge' && Math.hypot(cx + b.lx - gx, cy + b.ly - gy) < 42);

        localGates.push({
          slotIdx: i,
          side: sl.side,
          // Only connect the road straight into the gate if there is no moat or a bridge was manually placed there
          gx: hasManualBridge ? wx : outX,
          gy: hasManualBridge ? wy : outY,
          outX,
          outY,
        });
      }
    }

    // Fallback road anchor if template had no gatehouse
    if (localGates.length === 0) {
      const off = rotateLocalOffset(radius + (tpl.hasMoat ? 62 : 42), 0, rot);
      localGates.push({
        slotIdx: i,
        side: sl.side,
        gx: cx + off.lx * 0.6,
        gy: cy + off.ly * 0.6,
        outX: cx + off.lx,
        outY: cy + off.ly,
      });
    }

    fortGateAnchors.push(localGates);
  }

  // 4) Automatic Winding River(s) Passing Through the Open Battlefield All the Way to Map Edges
  const fortClearList = placedCenters.map((fc) => ({ x: fc.x, y: fc.y, clearRadius: fc.radius + 88 }));
  const riverWidth = biome === 'river_valley' ? 27 : biome === 'highland_pass' ? 21 : 16;

  // Choose an axis roughly orthogonal to the vector from Slot 0 to Slot 1 (or map center angle)
  const f0 = placedCenters[0];
  const f1 = placedCenters[1];
  const pairAng = Math.atan2(f1.y - f0.y, f1.x - f0.x);
  const perpAng = pairAng + Math.PI * 0.5 + (rng() - 0.5) * 0.35;
  const rDirX = Math.cos(perpAng);
  const rDirY = Math.sin(perpAng);
  // Compute exact ray length to reach cleanly beyond the world boundary box [0..worldSize]
  const rEdgeScale = 1 / Math.max(Math.abs(rDirX), Math.abs(rDirY), 0.001);
  const rSpan = halfWorld * rEdgeScale + 22;

  const riverPoints: SplinePoint[] = [];
  const riverNodes = 11;
  for (let k = 0; k < riverNodes; k++) {
    const t = k / (riverNodes - 1);
    const along = (t - 0.5) * 2 * rSpan;
    const isEndpoint = k === 0 || k === riverNodes - 1;
    // Taper meander smoothly to 0 at endpoints so the river exits straight off the map edge
    const edgeFade = Math.sin(t * Math.PI);
    const meander = (Math.sin(t * Math.PI * 2 + seedOffset) * 95 + (rng() - 0.5) * 45) * edgeFade;
    const rawX = halfWorld + rDirX * along - rDirY * meander;
    const rawY = halfWorld + rDirY * along + rDirX * meander;
    const safePt = isEndpoint
      ? { x: rawX, y: rawY }
      : pushOutsideFortresses(rawX, rawY, fortClearList, worldSize, 18);
    const wVar = Math.round(riverWidth * (0.85 + 0.32 * Math.abs(Math.sin(t * Math.PI * 2.5 + rng()))));
    riverPoints.push({ x: Math.round(safePt.x), y: Math.round(safePt.y), width: wVar });
  }
  splines.push({
    id: 'skirmish_river_main',
    kind: 'river',
    width: riverWidth,
    points: riverPoints,
  });

  // Helper to spawn lush forest_zone groves flanking river mouth/headwater banks at the map border
  const addRiverEndForestGroves = (idPrefix: string, pt: { x: number; y: number }, flowDx: number, flowDy: number) => {
    const len = Math.max(0.001, Math.hypot(flowDx, flowDy));
    const ux = flowDx / len;
    const uy = flowDy / len;
    const nx = -uy;
    const ny = ux;
    const edgeX = Math.max(24, Math.min(worldSize - 24, pt.x));
    const edgeY = Math.max(24, Math.min(worldSize - 24, pt.y));

    for (const sideSign of [-1, 1]) {
      const gx = Math.max(36, Math.min(worldSize - 36, edgeX - ux * 36 + nx * sideSign * (riverWidth + 52)));
      const gy = Math.max(36, Math.min(worldSize - 36, edgeY - uy * 36 + ny * sideSign * (riverWidth + 52)));
      // Keep groves well clear of fortresses & central approach roads
      const nearFort = placedCenters.some((fc) => Math.hypot(gx - fc.x, gy - fc.y) < fc.radius + 135);
      if (nearFort) continue;
      const radX = 68 + rng() * 24;
      const radY = 58 + rng() * 22;
      const poly: SplinePoint[] = [];
      for (let v = 0; v < 7; v++) {
        const a = (v / 7) * Math.PI * 2;
        const wob = 0.82 + rng() * 0.34;
        poly.push({
          x: Math.round(Math.max(4, Math.min(worldSize - 4, gx + Math.cos(a) * radX * wob))),
          y: Math.round(Math.max(4, Math.min(worldSize - 4, gy + Math.sin(a) * radY * wob))),
        });
      }
      splines.push({
        id: `${idPrefix}_${sideSign > 0 ? 'a' : 'b'}`,
        kind: 'forest_zone',
        width: 24,
        points: poly,
      });
    }
  };

  addRiverEndForestGroves('forest_river_head', riverPoints[0], -rDirX, -rDirY);
  addRiverEndForestGroves('forest_river_tail', riverPoints[riverPoints.length - 1], rDirX, rDirY);

  // For 3+ factions in river_valley, add a secondary tributary arm extending cleanly to map border
  if (slots.length >= 3 && biome === 'river_valley') {
    const tribAng = perpAng + Math.PI * 0.5;
    const tDirX = Math.cos(tribAng);
    const tDirY = Math.sin(tribAng);
    const tribMidIdx = Math.floor(riverPoints.length / 2);
    const joinPt = riverPoints[tribMidIdx];
    const txBound = tDirX > 0.001 ? (worldSize - joinPt.x) / tDirX : tDirX < -0.001 ? -joinPt.x / tDirX : Infinity;
    const tyBound = tDirY > 0.001 ? (worldSize - joinPt.y) / tDirY : tDirY < -0.001 ? -joinPt.y / tDirY : Infinity;
    const tribSpan = Math.min(worldSize * 0.85, Math.min(txBound, tyBound)) + 24;
    const tribPts: SplinePoint[] = [];
    for (let k = 0; k < 6; k++) {
      const t = k / 5;
      const dist = t * tribSpan;
      const wiggle = Math.sin(k * 1.4 + seedOffset) * 55 * Math.sin(t * Math.PI);
      const rx = joinPt.x + tDirX * dist - tDirY * wiggle;
      const ry = joinPt.y + tDirY * dist + tDirX * wiggle;
      const safe = k === 5 ? { x: rx, y: ry } : pushOutsideFortresses(rx, ry, fortClearList, worldSize, 18);
      tribPts.push({ x: Math.round(safe.x), y: Math.round(safe.y), width: Math.round(riverWidth * 0.78) });
    }
    splines.push({
      id: 'skirmish_river_branch',
      kind: 'river',
      width: Math.round(riverWidth * 0.8),
      points: tribPts,
    });
    addRiverEndForestGroves('forest_river_branch', tribPts[tribPts.length - 1], tDirX, tDirY);
  }

  // 5) Guaranteed Road Network Connecting Every Fortress to Central Hub & Enemy Fortresses
  const hubClearList = placedCenters.map((fc) => ({ x: fc.x, y: fc.y, clearRadius: fc.radius + 115 }));
  const hubPos = pushOutsideFortresses(
    halfWorld + (rng() - 0.5) * 90,
    halfWorld + (rng() - 0.5) * 90,
    hubClearList,
    worldSize,
    180,
  );

  const buildObstacleAwareRoad = (id: string, ax: number, ay: number, bx: number, by: number, width = 20) => {
    const midX = (ax + bx) * 0.5 + (rng() - 0.5) * 70;
    const midY = (ay + by) * 0.5 + (rng() - 0.5) * 70;
    const safeMid = pushOutsideFortresses(midX, midY, fortClearList, worldSize, 65);
    const q1 = pushOutsideFortresses((ax + safeMid.x) * 0.5, (ay + safeMid.y) * 0.5, fortClearList, worldSize, 65);
    const q3 = pushOutsideFortresses((safeMid.x + bx) * 0.5, (safeMid.y + by) * 0.5, fortClearList, worldSize, 65);
    splines.push({
      id,
      kind: 'road',
      width,
      points: [
        { x: Math.round(ax), y: Math.round(ay) },
        { x: Math.round(q1.x), y: Math.round(q1.y) },
        { x: Math.round(safeMid.x), y: Math.round(safeMid.y) },
        { x: Math.round(q3.x), y: Math.round(q3.y) },
        { x: Math.round(bx), y: Math.round(by) },
      ],
    });
  };

  // Hub roads from every fortress gate to central plaza (guarantees path between ANY pair of fortresses!)
  for (let i = 0; i < fortGateAnchors.length; i++) {
    const gates = fortGateAnchors[i];
    const mainGate = gates[0];
    buildObstacleAwareRoad(`road_hub_${i}`, mainGate.gx, mainGate.gy, hubPos.x, hubPos.y, 22);
    // Secondary gates connect to next neighbor or hub via flank road
    for (let gi = 1; gi < gates.length; gi++) {
      const g = gates[gi];
      const nextGate = fortGateAnchors[(i + 1) % fortGateAnchors.length][0];
      buildObstacleAwareRoad(`road_flank_${i}_${gi}`, g.gx, g.gy, nextGate.outX, nextGate.outY, 18);
    }
  }

  // Ring/direct perimeter highways connecting each pair of fortresses directly
  for (let i = 0; i < slots.length; i++) {
    const j = (i + 1) % slots.length;
    if (slots.length === 2 && i > 0) break;
    const ga = fortGateAnchors[i][0];
    const gb = fortGateAnchors[j][0];
    buildObstacleAwareRoad(`road_direct_${i}_${j}`, ga.outX, ga.outY, gb.outX, gb.outY, 20);
  }

  // Forward defensive palisades near first hub approach for each faction
  for (let i = 0; i < slots.length; i++) {
    if (rng() > 0.35) {
      const ga = fortGateAnchors[i][0];
      const fc = placedCenters[i];
      const vx = hubPos.x - fc.x;
      const vy = hubPos.y - fc.y;
      const dist = Math.max(1, Math.hypot(vx, vy));
      const px = ga.outX + (vx / dist) * 65;
      const py = ga.outY + (vy / dist) * 65;
      const palAngle: FacingAngle = Math.abs(vx) >= Math.abs(vy) ? 1 : 0;
      if (placedCenters.every((c) => Math.hypot(px - c.x, py - c.y) >= c.radius + 70)) {
        addStruct('palisade', px, py, palAngle, slots[i].side);
      }
    }
  }

  const biomeLabel =
    biome === 'highland_pass'
      ? 'Highland Pass'
      : biome === 'twin_plains'
        ? 'Twin Plains'
        : 'River Valley';

  const g0 = fortGateAnchors[0][0];
  const g1 = fortGateAnchors[1][0];

  return {
    id: `skirmish_${cleanSeed.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
    title: `${biomeLabel} · Seed ${cleanSeed} (${slots.length} Kubu)`,
    description: `${worldSize}×${worldSize} Procedural Skirmish (${slots.length} fortresses)`,
    gridSize: 32,
    terrain: [],
    structures: [],
    worldSize,
    heightSize,
    heightmap,
    splines,
    placedStructures,
    townBounds,
    battleSlots: slots,
    skirmishSeed: cleanSeed,
    biome,
    attackerSpawn: { x: g0.outX, y: g0.outY },
    defenderSpawn: { x: g1.outX, y: g1.outY },
  };
}
