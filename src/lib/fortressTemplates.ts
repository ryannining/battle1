import type {
  FacingAngle,
  FortressTemplate,
  FortressTemplateStructure,
  StructureType,
} from '../types/game';

const STORAGE_KEY = 'battle1_fortress_templates_v1';

function s(
  id: string,
  type: StructureType,
  lx: number,
  ly: number,
  angle: FacingAngle,
): FortressTemplateStructure {
  return { id, type, lx, ly, angle };
}

function buildPerimeterRing(
  halfSpan: number,
  opts: { eastGate?: boolean; northGate?: boolean; southGate?: boolean; westGate?: boolean },
): FortressTemplateStructure[] {
  const out: FortressTemplateStructure[] = [];
  let seq = 1;
  const push = (type: StructureType, lx: number, ly: number, angle: FacingAngle) => {
    out.push(s(`t_${seq++}`, type, lx, ly, angle));
  };

  // 4 corner towers
  push('watchtower', -halfSpan, -halfSpan, 0);
  push('watchtower', halfSpan, -halfSpan, 1);
  push('watchtower', -halfSpan, halfSpan, 0);
  push('watchtower', halfSpan, halfSpan, 1);

  const gatedOffsets = [-84, -48, 48, 84];
  const solidOffsets = [-84, -50, -16, 16, 50, 84];

  // Right / East wall (canonical FRONT facing +X)
  for (const oy of opts.eastGate ? gatedOffsets : solidOffsets) push('wall_v', halfSpan, oy, 1);
  if (opts.eastGate) push('gatehouse', halfSpan, 0, 1);

  // Left / West wall
  for (const oy of opts.westGate ? gatedOffsets : solidOffsets) push('wall_v', -halfSpan, oy, 1);
  if (opts.westGate) push('gatehouse', -halfSpan, 0, 3);

  // Top / North wall
  for (const ox of opts.northGate ? gatedOffsets : solidOffsets) push('wall_h', ox, -halfSpan, 0);
  if (opts.northGate) push('gatehouse', 0, -halfSpan, 2);

  // Bottom / South wall
  for (const ox of opts.southGate ? gatedOffsets : solidOffsets) push('wall_h', ox, halfSpan, 0);
  if (opts.southGate) push('gatehouse', 0, halfSpan, 0);

  return out;
}

export const BUILTIN_FORTRESS_TEMPLATES: FortressTemplate[] = [
  {
    id: 'classic_moat_bastion',
    name: 'Benteng Klasik (Parit)',
    description: 'Benteng lengkap 4 menara sudut, gerbang utama ke kanan, sayap utara, parit air & sumber daya lengkap.',
    radius: 112,
    hasMoat: true,
    updatedAt: 11, // Ryan 24 Des: forge pindah ke luar tembok — regenerate peta cache
    builtin: true,
    structures: [
      ...buildPerimeterRing(112, { eastGate: true, northGate: true }),
      s('pal_1', 'palace', -52, 62, 1),
      s('h_1', 'house', -72, 26, 1),
      s('gr_1', 'granary', -34, 27, 0),
      s('mk_1', 'market', 28, -72, 0),
      s('mk_2', 'market', 66, -72, 1),
      s('mk_3', 'market', 28, -36, 1),
      s('br_1', 'barracks', -68, -70, 0),
      // Ryan 24 Des: benteng klasik — bengkel (forge/artillery) dipindah KELUAR
      // tembok depan (sisi musuh) supaya unit artileri produksi tidak macet
      // menyusuri jalan sempat & gerbang di dalam benteng.
      s('fg_1', 'forge', 170, -78, 0),
      s('br_2', 'barracks', -70, -28, 1),
      s('fg_2', 'forge', 170, 78, 0),
      s('h_2', 'house', 64, 20, 0),
      s('h_3', 'house', 26, 62, 1),
      s('h_4', 'house', 64, 62, 0),
      s('cmp_1', 'camp', 66, -34, 0),
      s('res_1', 'rice_paddy', -112, -184, 0),
      s('res_2', 'rice_paddy', 64, -186, 1),
      s('gr_2', 'granary', -186, -112, 0),
      s('h_5', 'house', -186, -42, 1),
      s('res_3', 'rice_paddy', -114, 184, 0),
      s('gr_3', 'granary', -186, 112, 0),
      s('h_6', 'house', -186, 44, 1),
      s('pls_1', 'palisade', 166, -44, 1),
      s('pls_2', 'palisade', 166, 44, 1),
    ],
  },
  {
    id: 'open_frontier_outpost',
    name: 'Kubu Terbuka (Tanpa Parit)',
    description: 'Benteng cepat tanpa sungai parit dengan 2 gerbang lebar & formasi produksi agresif.',
    radius: 112,
    hasMoat: false,
    updatedAt: 12, // Ryan 24 Des: forge pindah ke luar tembok — regenerate peta cache
    builtin: true,
    structures: [
      ...buildPerimeterRing(112, { eastGate: true, northGate: true, southGate: true }),
      s('pal_1', 'palace', -50, 0, 1),
      s('br_1', 'barracks', -54, -56, 0),
      s('br_2', 'barracks', 30, -56, 0),
      // Ryan 24 Des: bengkel di luar tembok depan — artileri tidak macet di dalam kubu.
      s('fg_1', 'forge', 168, -72, 0),
      s('fg_2', 'forge', 168, 72, 1),
      s('gr_1', 'granary', -8, -56, 0),
      s('mk_1', 'market', -8, 56, 1),
      s('h_1', 'house', 64, -36, 0),
      s('h_2', 'house', 64, 36, 1),
      s('cmp_1', 'camp', 14, 0, 0),
      s('res_1', 'rice_paddy', -172, -52, 0),
      s('res_2', 'rice_paddy', -172, 52, 1),
      s('pls_1', 'palisade', 148, -40, 1),
      s('pls_2', 'palisade', 148, 40, 1),
    ],
  },
  {
    id: 'iron_citadel',
    name: 'Benteng Pertahanan Ketat',
    description: 'Tembok tertutup 3 sisi dengan hanya gerbang utama di depan kanan & ekstra menara pengawas.',
    radius: 112,
    hasMoat: true,
    updatedAt: 13, // Ryan 24 Des: forge pindah ke luar tembok — regenerate peta cache
    builtin: true,
    structures: [
      ...buildPerimeterRing(112, { eastGate: true }),
      s('wt_extra_1', 'watchtower', 92, -46, 1),
      s('wt_extra_2', 'watchtower', 92, 46, 1),
      s('pal_1', 'palace', -56, 0, 1),
      s('br_1', 'barracks', -58, -64, 0),
      // Ryan 24 Des: bengkel di luar tembok depan, agak utara dari gerbang supaya
      // jalan keluar gerbang tetap bersih — artileri langsung maju ke musuh.
      s('fg_1', 'forge', 170, -40, 0),
      s('gr_1', 'granary', 2, -64, 0),
      s('mk_1', 'market', 2, 64, 1),
      s('h_1', 'house', 42, -32, 0),
      s('h_2', 'house', 42, 32, 1),
      s('cmp_1', 'camp', -2, 0, 0),
      s('res_1', 'rice_paddy', -112, -184, 0),
      s('res_2', 'rice_paddy', -112, 184, 1),
      s('res_3', 'rice_paddy', -184, 0, 0),
    ],
  },
  {
    id: 'imperial_double_citadel',
    name: 'Benteng Ganda Kekaisaran',
    description: 'Benteng berlapis dua: tembok luar 4 gerbang, tembok dalam istana, distrik militer & permukiman lengkap.',
    radius: 168,
    hasMoat: true,
    updatedAt: 4,
    builtin: true,
    structures: [
      ...buildPerimeterRing(160, { eastGate: true, westGate: true, northGate: true, southGate: true }),
      ...buildPerimeterRing(88, { eastGate: true, southGate: true }),
      // Extra outer flank watchtowers
      s('imp_wt1', 'watchtower', 160, -96, 1),
      s('imp_wt2', 'watchtower', 160, 96, 1),
      s('imp_wt3', 'watchtower', -160, -96, 3),
      s('imp_wt4', 'watchtower', -160, 96, 3),
      // Inner imperial core
      s('imp_pal', 'palace', -20, -16, 0),
      s('imp_bar1', 'barracks', 34, -44, 0),
      s('imp_bar2', 'barracks', 34, 40, 1),
      s('imp_frg1', 'forge', -48, 36, 0),
      s('imp_grn1', 'granary', -50, -52, 0),
      // Outer ring quarters & trade
      s('imp_mk1', 'market', 120, -56, 0),
      s('imp_mk2', 'market', 120, 56, 1),
      s('imp_cmp1', 'camp', -122, 0, 0),
      s('imp_h1', 'house', -122, -62, 0),
      s('imp_h2', 'house', -122, 62, 1),
      s('imp_h3', 'house', -62, -122, 0),
      s('imp_h4', 'house', 62, -122, 0),
      s('imp_h5', 'house', -62, 122, 1),
      s('imp_h6', 'house', 62, 122, 1),
      s('imp_h7', 'house', 122, -112, 0),
      s('imp_h8', 'house', 122, 112, 1),
      // Outer farms
      s('imp_res1', 'rice_paddy', -224, -64, 0),
      s('imp_res2', 'rice_paddy', -224, 64, 1),
      s('imp_res3', 'rice_paddy', -64, -224, 0),
      s('imp_res4', 'rice_paddy', 64, 224, 1),
    ],
  },
  {
    id: 'grand_merchant_port',
    name: 'Kota Pelabuhan Besar',
    description: 'Kota dagang luas bertembok dengan pasar kembar, lumbung besar, rumah padat & sawah melimpah.',
    radius: 156,
    hasMoat: true,
    updatedAt: 5,
    builtin: true,
    structures: [
      ...buildPerimeterRing(152, { eastGate: true, northGate: true, southGate: true }),
      s('gmp_pal', 'palace', -66, 0, 0),
      s('gmp_bar1', 'barracks', -18, -88, 0),
      s('gmp_bar2', 'barracks', -18, 88, 1),
      s('gmp_frg1', 'forge', -92, -88, 0),
      s('gmp_grn1', 'granary', -92, 88, 1),
      s('gmp_grn2', 'granary', -120, 44, 1),
      s('gmp_mk1', 'market', 64, -46, 0),
      s('gmp_mk2', 'market', 64, 46, 1),
      s('gmp_mk3', 'market', 112, 0, 0),
      // Dense town housing blocks
      s('gmp_h1', 'house', 18, -32, 0),
      s('gmp_h2', 'house', 18, 32, 1),
      s('gmp_h3', 'house', 64, -96, 0),
      s('gmp_h4', 'house', 64, 96, 1),
      s('gmp_h5', 'house', 106, -96, 0),
      s('gmp_h6', 'house', 106, 96, 1),
      s('gmp_h7', 'house', -120, -44, 0),
      s('gmp_h8', 'house', 20, -108, 0),
      s('gmp_h9', 'house', 20, 108, 1),
      s('gmp_h10', 'house', 112, -52, 0),
      s('gmp_res1', 'rice_paddy', -216, -48, 0),
      s('gmp_res2', 'rice_paddy', -216, 48, 1),
      s('gmp_res3', 'rice_paddy', -152, -216, 0),
      s('gmp_res4', 'rice_paddy', -152, 216, 1),
    ],
  },
  {
    id: 'star_bastion_fortress',
    name: 'Benteng Bintang Epik',
    description: 'Benteng pertahanan berlapis 12 menara, 2 gerbang utama, kompleks militer berat & bastion sudut.',
    radius: 162,
    hasMoat: true,
    updatedAt: 6,
    builtin: true,
    structures: [
      ...buildPerimeterRing(148, { eastGate: true, westGate: true }),
      ...buildPerimeterRing(76, { eastGate: true, northGate: true, southGate: true }),
      // 8 outer bastion towers for star silhouette
      s('sb_wt1', 'watchtower', -182, -182, 0),
      s('sb_wt2', 'watchtower', 182, -182, 1),
      s('sb_wt3', 'watchtower', -182, 182, 3),
      s('sb_wt4', 'watchtower', 182, 182, 2),
      s('sb_wt5', 'watchtower', 0, -182, 0),
      s('sb_wt6', 'watchtower', 0, 182, 2),
      s('sb_wt7', 'watchtower', -182, -58, 3),
      s('sb_wt8', 'watchtower', 182, 58, 1),
      // Inner citadel keep
      s('sb_pal', 'palace', -12, 0, 0),
      s('sb_bar1', 'barracks', -112, -52, 0),
      s('sb_bar2', 'barracks', -112, 52, 1),
      s('sb_frg1', 'forge', 112, -52, 0),
      s('sb_frg2', 'forge', 112, 52, 1),
      s('sb_grn1', 'granary', 0, -112, 0),
      s('sb_mk1', 'market', 0, 112, 1),
      s('sb_cmp1', 'camp', -58, -112, 0),
      s('sb_cmp2', 'camp', 58, 112, 1),
      s('sb_h1', 'house', -58, 112, 0),
      s('sb_h2', 'house', 58, -112, 1),
    ],
  },
];

export function normalizeTemplateName(name: string): string {
  return name.trim().toLowerCase();
}

export function listFortressTemplates(): FortressTemplate[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const custom: FortressTemplate[] = raw ? (JSON.parse(raw) as FortressTemplate[]) : [];
    const seenCustomNames = new Set<string>();
    const valid: FortressTemplate[] = [];
    if (Array.isArray(custom)) {
      for (const t of custom) {
        if (!t || typeof t.id !== 'string' || !Array.isArray(t.structures)) continue;
        const norm = normalizeTemplateName(t.name || t.id);
        if (seenCustomNames.has(norm)) continue;
        seenCustomNames.add(norm);
        valid.push(t);
      }
    }
    const customIds = new Set(valid.map((t) => t.id));
    return [
      ...BUILTIN_FORTRESS_TEMPLATES.filter(
        (b) => !customIds.has(b.id) && !seenCustomNames.has(normalizeTemplateName(b.name)),
      ),
      ...valid,
    ];
  } catch {
    return [...BUILTIN_FORTRESS_TEMPLATES];
  }
}

export function getFortressTemplateById(id?: string): FortressTemplate {
  const all = listFortressTemplates();
  return all.find((t) => t.id === id) ?? all[0] ?? BUILTIN_FORTRESS_TEMPLATES[0];
}

export function saveFortressTemplate(tpl: FortressTemplate): FortressTemplate[] {
  const cleanName = tpl.name.trim() || 'Template Benteng Kustom';
  const normName = normalizeTemplateName(cleanName);
  const builtinMatch = BUILTIN_FORTRESS_TEMPLATES.find(
    (b) => b.id === tpl.id || normalizeTemplateName(b.name) === normName,
  );
  const resolvedId = builtinMatch ? builtinMatch.id : tpl.id;
  const clean: FortressTemplate = {
    ...tpl,
    id: resolvedId,
    name: cleanName,
    updatedAt: Date.now(),
    builtin: false,
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const prev: FortressTemplate[] = raw ? (JSON.parse(raw) as FortressTemplate[]) : [];
    // Overwrite BOTH same id AND any previously saved custom templates with the exact same name
    const list = (Array.isArray(prev) ? prev : []).filter(
      (t) =>
        t &&
        t.id !== clean.id &&
        normalizeTemplateName(t.name || '') !== normName,
    );
    const next = [clean, ...list].slice(0, 24);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore quota error
  }
  return listFortressTemplates();
}

export function deleteFortressTemplate(id: string): FortressTemplate[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const prev: FortressTemplate[] = raw ? (JSON.parse(raw) as FortressTemplate[]) : [];
    const next = (Array.isArray(prev) ? prev : []).filter((t) => t.id !== id);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return listFortressTemplates();
}

/**
 * Determine discrete 90-degree clockwise rotation steps (0=East/+X, 1=South/+Y, 2=West/-X, 3=North/-Y)
 * so an East-facing canonical fortress template faces toward `(targetX, targetY)`.
 */
export function getRotationTowardTarget(
  fromX: number,
  fromY: number,
  targetX: number,
  targetY: number,
): 0 | 1 | 2 | 3 {
  const dx = targetX - fromX;
  const dy = targetY - fromY;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 0 : 2;
  }
  return dy >= 0 ? 1 : 3;
}

/**
 * Rotate canonical East-facing template structures by `rot` * 90° clockwise `(lx, ly) -> (-ly, lx)`
 * and adjust wall orientation (`wall_h <-> wall_v`) + `FacingAngle`.
 */
export function rotateTemplateStructures(
  structures: FortressTemplateStructure[],
  rot: 0 | 1 | 2 | 3,
): { type: StructureType; lx: number; ly: number; angle: FacingAngle; id: string }[] {
  return structures.map((st) => {
    let lx = st.lx;
    let ly = st.ly;
    for (let k = 0; k < rot; k++) {
      const nx = -ly;
      const ny = lx;
      lx = nx;
      ly = ny;
    }

    let type = st.type;
    let angle: FacingAngle;
    if (type === 'wall_h' || type === 'wall_v') {
      if (rot % 2 === 1) type = type === 'wall_h' ? 'wall_v' : 'wall_h';
      angle = type === 'wall_h' ? 0 : 1;
    } else if (type === 'bridge') {
      angle = (((st.angle + rot) % 2) as FacingAngle);
    } else {
      angle = ((((st.angle - rot) % 4) + 4) % 4) as FacingAngle;
    }

    return { id: st.id, type, lx, ly, angle };
  });
}

/** Rotate a canonical local vector `(lx, ly)` by `rot * 90°` clockwise. */
export function rotateLocalOffset(lx: number, ly: number, rot: 0 | 1 | 2 | 3): { lx: number; ly: number } {
  let x = lx;
  let y = ly;
  for (let k = 0; k < rot; k++) {
    const nx = -y;
    const ny = x;
    x = nx;
    y = ny;
  }
  return { lx: x, ly: y };
}
