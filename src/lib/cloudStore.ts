import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  deleteDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import type {
  CampaignRuntimeState,
  FortressMapData,
  FortressTileStructure,
  LanguageMode,
  StructureType,
  TerrainType,
} from '../types/game';

const TERRAIN_CODE: Record<TerrainType, string> = {
  plains: 'p',
  grass: 'g',
  river: 'r',
  ford: 'f',
  road: 'd',
  paddy: 'a',
  trench: 't',
  forest: 'o',
  hills: 'h',
};

const CODE_TERRAIN: Record<string, TerrainType> = Object.fromEntries(
  Object.entries(TERRAIN_CODE).map(([k, v]) => [v, k as TerrainType]),
);

const STRUCT_CODE: Record<StructureType, string> = {
  none: '.',
  wall_h: 'H',
  wall_v: 'V',
  wall_corner: 'C',
  gatehouse: 'G',
  watchtower: 'T',
  moat: 'M',
  bridge: 'B',
  palisade: 'P',
  palace: 'A',
  barracks: 'K',
  granary: 'N',
  market: 'E',
  forge: 'F',
  house: 'U',
  camp: 'Z',
  rice_paddy: 'R',
};

const CODE_STRUCT: Record<string, StructureType> = Object.fromEntries(
  Object.entries(STRUCT_CODE).map(([k, v]) => [v, k as StructureType]),
);

export function encodeFortressGrid(map: FortressMapData): {
  terrainRows: string[];
  structureRows: string[];
} {
  const terrainRows = map.terrain.map((row) =>
    row.map((t) => TERRAIN_CODE[t] ?? 'p').join(''),
  );
  const structureRows = map.structures.map((row) =>
    row.map((s) => STRUCT_CODE[s.type] ?? '.').join(''),
  );
  return { terrainRows, structureRows };
}

function encodeHeightmapB64(heightmap?: number[]): string | undefined {
  if (!heightmap || heightmap.length !== 128 * 128) return undefined;
  const bytes = new Uint8Array(heightmap.length);
  for (let i = 0; i < heightmap.length; i++) {
    bytes[i] = Math.max(0, Math.min(255, Math.round((heightmap[i] + 16) * 4)));
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function decodeHeightmapB64(b64?: string): number[] | undefined {
  if (!b64) return undefined;
  try {
    const bin = atob(b64);
    if (bin.length !== 128 * 128) return undefined;
    const out = new Array<number>(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i) / 4 - 16;
    }
    return out;
  } catch {
    return undefined;
  }
}

export function decodeFortressGrid(
  id: string,
  title: string,
  description: string,
  gridSize: number,
  terrainRows: string[],
  structureRows: string[],
  spawnConfig: {
    attackerSpawn: { x: number; y: number };
    defenderSpawn: { x: number; y: number };
    splines?: FortressMapData['splines'];
    placedStructures?: FortressMapData['placedStructures'];
    heightData?: string;
  },
  ownerId?: string,
  isPublic?: boolean,
): FortressMapData {
  const hpByStruct: Partial<Record<StructureType, number>> = {
    wall_h: 900,
    wall_v: 900,
    wall_corner: 1100,
    gatehouse: 1400,
    watchtower: 1200,
    palisade: 350,
    palace: 2200,
    barracks: 800,
    granary: 700,
    market: 650,
    forge: 750,
    house: 450,
    camp: 500,
    bridge: 600,
  };
  const terrain: TerrainType[][] = [];
  const structures: FortressTileStructure[][] = [];
  for (let y = 0; y < gridSize; y++) {
    const tStr = terrainRows[y] || '';
    const sStr = structureRows[y] || '';
    const tRow: TerrainType[] = [];
    const sRow: FortressTileStructure[] = [];
    for (let x = 0; x < gridSize; x++) {
      tRow.push(CODE_TERRAIN[tStr[x]] ?? 'plains');
      const sType = CODE_STRUCT[sStr[x]] ?? 'none';
      const maxHp = hpByStruct[sType] ?? 0;
      sRow.push({
        type: sType,
        hp: maxHp,
        maxHp,
        ownerSide: sType === 'camp' ? 'attacker' : 'defender',
        breached: false,
      });
    }
    terrain.push(tRow);
    structures.push(sRow);
  }
  const heightmap = decodeHeightmapB64(spawnConfig?.heightData);
  return {
    id,
    title,
    description,
    gridSize,
    worldSize: 1000,
    heightSize: 128,
    heightmap,
    terrain,
    structures,
    splines: spawnConfig?.splines,
    placedStructures: spawnConfig?.placedStructures,
    attackerSpawn: spawnConfig?.attackerSpawn ?? { x: 10, y: 20 },
    defenderSpawn: spawnConfig?.defenderSpawn ?? { x: 24, y: 19 },
    ownerId,
    isPublic,
  };
}

export async function ensureUserProfile(preferredLang: LanguageMode = 'bilingual') {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return null;
  const path = 'users';
  const ref = doc(db, path, user.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const displayName = (user.displayName || user.email?.split('@')[0] || 'Warlord').slice(0, 64);
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        preferredLang,
        victories: 0,
        battlesPlayed: 0,
        updatedAt: serverTimestamp(),
      });
      return { uid: user.uid, displayName, preferredLang, victories: 0, battlesPlayed: 0 };
    }
    return snap.data();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${path}/${user.uid}`);
  }
}

export async function saveCampaignToCloud(
  saveId: string,
  title: string,
  state: CampaignRuntimeState,
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Please sign in with a verified Google account to save to the cloud.');
  }
  const cleanId = saveId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const cleanTitle = title.trim().slice(0, 80) || 'Campaign Save';
  const seasonNames = ['Spring', 'Summer', 'Autumn', 'Winter'];
  const docPath = `campaigns/${cleanId}`;
  const ref = doc(db, 'campaigns', cleanId);

  try {
    const existing = await getDoc(ref);
    const compactPayload = {
      playerFactionId: state.playerFactionId,
      activeCityId: state.activeCityId,
      seasonIndex: state.seasonIndex,
      resources: state.resources,
      unlockedTechIds: state.unlockedTechIds.slice(0, 32),
      activeTechId: state.activeTechId,
      activeTechProgress: state.activeTechProgress,
      armyComposition: state.armyComposition,
      citiesSummary: Object.fromEntries(
        Object.entries(state.cities).map(([cid, c]) => [
          cid,
          {
            factionId: c.factionId,
            irrigationLevel: c.irrigationLevel,
            irrigationTier: c.irrigationTier,
            taxRate: c.taxRate,
            popSupport: c.popSupport,
            garrisonStrength: c.garrisonStrength,
          },
        ]),
      ),
      recruitedOfficerIds: Object.values(state.officers)
        .filter((o) => o.recruited)
        .map((o) => o.id),
    };

    if (existing.exists()) {
      await setDoc(
        ref,
        {
          id: cleanId,
          ownerId: user.uid,
          title: cleanTitle,
          campaignPackId: state.campaignPackId,
          factionId: state.playerFactionId,
          year: state.year,
          season: seasonNames[state.seasonIndex % 4],
          statePayload: compactPayload,
          createdAt: existing.data().createdAt,
          updatedAt: serverTimestamp(),
        },
        { merge: false },
      );
    } else {
      await setDoc(ref, {
        id: cleanId,
        ownerId: user.uid,
        title: cleanTitle,
        campaignPackId: state.campaignPackId,
        factionId: state.playerFactionId,
        year: state.year,
        season: seasonNames[state.seasonIndex % 4],
        statePayload: compactPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export interface CloudCampaignEntry {
  id: string;
  title: string;
  campaignPackId: string;
  factionId: string;
  year: number;
  season: string;
  statePayload: Record<string, unknown>;
}

export async function listMyCampaignSaves(): Promise<CloudCampaignEntry[]> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return [];
  const path = 'campaigns';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', user.uid),
      limit(20),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id),
        title: String(data.title),
        campaignPackId: String(data.campaignPackId),
        factionId: String(data.factionId),
        year: Number(data.year),
        season: String(data.season),
        statePayload: (data.statePayload as Record<string, unknown>) || {},
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveFortressToCloud(map: FortressMapData, isPublic = true): Promise<string> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Please sign in with Google to save custom fortresses to the cloud.');
  }
  const cleanId = (map.id || `fort_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const { terrainRows, structureRows } = encodeFortressGrid(map);
  const compactSplines = (map.splines ?? []).slice(0, 32).map((sp) => ({
    id: sp.id,
    kind: sp.kind,
    width: Math.round(sp.width),
    points: sp.points.slice(0, 48).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })),
  }));
  const compactStructures = (map.placedStructures ?? []).slice(0, 400).map((st) => ({
    id: st.id,
    type: st.type,
    x: Math.round(st.x),
    y: Math.round(st.y),
    angle: st.angle,
    hp: st.hp,
    maxHp: st.maxHp,
    breached: Boolean(st.breached),
    ownerSide: st.ownerSide,
  }));
  const heightData = encodeHeightmapB64(map.heightmap);

  const spawnConfig: Record<string, unknown> = {
    attackerSpawn: map.attackerSpawn,
    defenderSpawn: map.defenderSpawn,
    splines: compactSplines,
    placedStructures: compactStructures,
  };
  if (heightData) {
    spawnConfig.heightData = heightData;
  }

  const ref = doc(db, 'fortresses', cleanId);
  try {
    const existing = await getDoc(ref);
    await setDoc(ref, {
      id: cleanId,
      ownerId: user.uid,
      title: (map.title || 'Custom Fortress').slice(0, 80),
      description: (map.description || 'Custom isometric Chinese fortress').slice(0, 240),
      isPublic,
      gridSize: map.gridSize,
      terrainRows,
      structureRows,
      spawnConfig,
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return cleanId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `fortresses/${cleanId}`);
  }
}

export async function listCloudFortresses(): Promise<FortressMapData[]> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return [];
  const path = 'fortresses';
  try {
    const mineQ = query(
      collection(db, path),
      where('ownerId', '==', user.uid),
      limit(20),
    );
    const pubQ = query(
      collection(db, path),
      where('isPublic', '==', true),
      limit(20),
    );
    const [mineSnap, pubSnap] = await Promise.all([getDocs(mineQ), getDocs(pubQ)]);
    const merged = new Map<string, FortressMapData>();
    for (const d of [...mineSnap.docs, ...pubSnap.docs]) {
      const data = d.data();
      merged.set(
        d.id,
        decodeFortressGrid(
          String(data.id),
          String(data.title),
          String(data.description || ''),
          Number(data.gridSize || 48),
          (data.terrainRows as string[]) || [],
          (data.structureRows as string[]) || [],
          (data.spawnConfig as {
            attackerSpawn: { x: number; y: number };
            defenderSpawn: { x: number; y: number };
            splines?: FortressMapData['splines'];
            placedStructures?: FortressMapData['placedStructures'];
            heightData?: string;
          }) || { attackerSpawn: { x: 10, y: 20 }, defenderSpawn: { x: 24, y: 19 } },
          String(data.ownerId),
          Boolean(data.isPublic),
        ),
      );
    }
    return Array.from(merged.values());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteCloudFortress(mapId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await deleteDoc(doc(db, 'fortresses', mapId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `fortresses/${mapId}`);
  }
}
