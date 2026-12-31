import type {
  CampaignPack,
  FortressMapData,
  FortressTileStructure,
  StructureType,
  TechNode,
  TerrainType,
  UnitDefinition,
  UnitTypeId,
} from '../types/game';

export const UNIT_DEFINITIONS: Record<UnitTypeId, UnitDefinition> = {
  spearman: {
    id: 'spearman',
    name: { en: 'Melee Attacker', id: 'Penyerang Dekat' },
    role: { en: 'Frontline Anti-Assault Unit', id: 'Infanteri Jarak Dekat' },
    category: 'infantry',
    cost: { gold: 1200, grain: 700, iron: 300, timber: 150, horses: 0 },
    stats: {
      hp: 100,
      attack: 16,
      defense: 5,
      speed: 24,
      range: 8,
      siegeDamage: 3,
      soldiersPerSquad: 180,
      massKg: 85, // zirah kulit + lembing; bbox tubuh ~0.08 m3
      spriteSize: 4,
      turnRadius: 0,
      footprint: 0.45,
    },
  },
  shieldman: {
    id: 'shieldman',
    name: { en: 'Frontline Guard', id: 'Garda Depan' },
    role: { en: 'Heavy Defensive Vanguard', id: 'Pertahanan Lapis Berat' },
    category: 'infantry',
    cost: { gold: 1350, grain: 750, iron: 450, timber: 200, horses: 0 },
    stats: {
      hp: 115,
      attack: 9,
      defense: 16,
      speed: 19,
      range: 2,
      siegeDamage: 5,
      soldiersPerSquad: 160,
      massKg: 105, // perisai besar ~10 kg + lamelar
      spriteSize: 4,
      turnRadius: 0,
      footprint: 0.5,
    },
  },
  halberdier: {
    id: 'halberdier',
    name: { en: 'Heavy Melee', id: 'Serbu Jarak Dekat' },
    role: { en: 'Elite Anti-Armor Melee', id: 'Pasukan Elit Jarak Dekat' },
    category: 'infantry',
    cost: { gold: 1800, grain: 900, iron: 650, timber: 250, horses: 0 },
    stats: {
      hp: 115,
      attack: 24,
      defense: 8,
      speed: 21,
      range: 11,
      siegeDamage: 5,
      soldiersPerSquad: 150,
      massKg: 115, // zirah skala; infanteri terberat
      spriteSize: 4,
      turnRadius: 0,
      footprint: 0.5,
    },
    requiredTech: 'mil_2',
  },
  archer: {
    id: 'archer',
    name: { en: 'Ranged Attacker', id: 'Penyerang Jauh' },
    role: { en: 'Standard Long-Range Fire', id: 'Tembakan Jarak Jauh' },
    category: 'ranged',
    cost: { gold: 850, grain: 500, iron: 150, timber: 400, horses: 0 },
    stats: {
      hp: 90,
      attack: 11,
      defense: 3,
      speed: 24,
      range: 150,
      siegeDamage: 2,
      soldiersPerSquad: 160,
      massKg: 70, // pemanah ringan tanpa zirah tebal
      spriteSize: 4,
      turnRadius: 0,
      footprint: 0.45,
      ammo: 30,
    },
    projectile: {
      shape: 'line',
      speed: 46,
      length: 4,
      weight: 0.25,
      areaRadius: 0,
      color: [0.94, 0.89, 0.78, 0.95],
      blendMode: 'normal',
      size: 2,
    },
  },
  crossbowman: {
    id: 'crossbowman',
    name: { en: 'Precision Ranged', id: 'Penembak Jitu' },
    role: { en: 'Armor-Piercing Rapid Fire', id: 'Penembak Penembus Zirah' },
    category: 'ranged',
    cost: { gold: 1400, grain: 650, iron: 420, timber: 500, horses: 0 },
    stats: {
      hp: 90,
      attack: 17,
      defense: 5,
      speed: 20,
      range: 130,
      siegeDamage: 3,
      soldiersPerSquad: 140,
      massKg: 90, // arbalest ~6 kg + zirah sebagian
      spriteSize: 4,
      turnRadius: 0,
      footprint: 0.45,
      ammo: 30,
    },
    projectile: {
      shape: 'line',
      speed: 105,
      length: 15,
      weight: 0.025,
      areaRadius: 0,
      color: [0.92, 0.94, 1.0, 0.95],
      blendMode: 'normal',
      size: 2,
    },
    requiredTech: 'mil_3',
  },
  fire_archer: {
    id: 'fire_archer',
    name: { en: 'Siege Ranged', id: 'Penyerang Ledak/Api' },
    role: { en: 'Anti-Structure Incendiary Fire', id: 'Penyerang Pembakar Struktur' },
    category: 'ranged',
    cost: { gold: 1250, grain: 600, iron: 250, timber: 550, horses: 0 },
    stats: {
      hp: 85,
      attack: 12,
      defense: 3,
      speed: 23,
      range: 110,
      siegeDamage: 44,
      soldiersPerSquad: 130,
      massKg: 75, // pemanah + pot api
      spriteSize: 4,
      turnRadius: 0,
      footprint: 0.45,
      ammo: 20,
    },
    projectile: {
      shape: 'box',
      speed: 40,
      length: 5,
      weight: 0.3,
      areaRadius: 8,
      color: [1.0, 0.62, 0.18, 0.98],
      blendMode: 'additive',
      trail: true,
      size: 3,
    },
    requiredTech: 'siege_2',
  },
  special_unit: {
    id: 'special_unit',
    name: { en: 'Special Unit (Boss/General/King)', id: 'Unit Spesial (Bos/Jendral/Raja)' },
    role: { en: 'Boss / General / King / Specialist', id: 'Bos / Jendral / Raja / Khusus' },
    category: 'ranged',
    cost: { gold: 2400, grain: 1050, iron: 650, timber: 250, horses: 0 },
    stats: {
      hp: 100,
      attack: 34,
      defense: 8,
      speed: 22,
      range: 100,
      siegeDamage: 6,
      soldiersPerSquad: 80,
      massKg: 78, // skirmisher lembing ringan
      spriteSize: 4,
      turnRadius: 0,
      footprint: 0.45,
      ammo: 10,
    },
    projectile: {
      shape: 'line',
      speed: 90,
      length: 14,
      weight: 0.4,
      areaRadius: 0,
      color: [0.86, 0.6, 0.36, 0.95],
      blendMode: 'normal',
      size: 3,
    },
  },
  heavy_cavalry: {
    id: 'heavy_cavalry',
    name: { en: 'Fast Assault', id: 'Unit Serbu Cepat' },
    role: { en: 'High-Speed Shock Flank Unit', id: 'Penyerbu Sayap Kecepatan Tinggi' },
    category: 'cavalry',
    cost: { gold: 2200, grain: 1100, iron: 750, timber: 150, horses: 90 },
    stats: {
      hp: 135,
      attack: 18,
      defense: 9,
      speed: 36,
      range: 12,
      siegeDamage: 7,
      soldiersPerSquad: 90,
      massKg: 560, // penunggang berzirah ~120 + kuda berlapis ~440
      spriteSize: 5,
      turnRadius: 10,
      footprint: 3.0,
    },
  },
  horse_archer: {
    id: 'horse_archer',
    name: { en: 'Mobile Skirmisher', id: 'Skirmisher Cepat' },
    role: { en: 'Fast Mobile Ranged Unit', id: 'Penembak Bergerak Cepat' },
    category: 'cavalry',
    cost: { gold: 1550, grain: 900, iron: 300, timber: 350, horses: 80 },
    stats: {
      hp: 105,
      attack: 12,
      defense: 4,
      speed: 34,
      range: 120,
      siegeDamage: 2,
      soldiersPerSquad: 85,
      massKg: 440, // penunggang ~85 + kuda steppe ~355
      spriteSize: 5,
      turnRadius: 4,
      footprint: 1.3,
      ammo: 24,
    },
    projectile: {
      shape: 'line',
      speed: 44,
      length: 4,
      weight: 0.22,
      areaRadius: 0,
      color: [0.94, 0.89, 0.78, 0.95],
      blendMode: 'normal',
      size: 2,
    },
    requiredTech: 'mil_1',
  },
  heavy_artillery: {
    id: 'heavy_artillery',
    name: { en: 'Heavy Artillery', id: 'Artileri Berat' },
    role: { en: 'Long-Range Indirect Bombardment', id: 'Artileri Hantam Jarak Jauh' },
    category: 'siege',
    cost: { gold: 4500, grain: 1100, iron: 1100, timber: 2400, horses: 0 },
    stats: {
      hp: 165,
      attack: 75, // batu 28 kg @34 m/s = crush massal; dulu 26 (tak pernah membunuh di tes mass)
      defense: 14,
      speed: 8,
      range: 200,
      siegeDamage: 110,
      soldiersPerSquad: 6,
      massKg: 3600, // rangka kayu bbox 40×8×56 voxel, ~30% isi × 450 kg/m3 + lengan
      spriteSize: 5,
      turnRadius: 10,
      footprint: 2.4,
    },
    projectile: {
      shape: 'ball',
      speed: 34,
      length: 0,
      weight: 28,
      areaRadius: 13,
      color: [1.0, 0.55, 0.16, 1.0],
      blendMode: 'normal',
      trail: true,
      size: 5,
    },
  },
  field_medic: {
    id: 'field_medic',
    name: { en: 'Field Medic', id: 'Unit Medis' },
    role: { en: 'Backline Support Healer', id: 'Penyembuh Garis Belakang' },
    category: 'ranged',
    cost: { gold: 1100, grain: 550, iron: 120, timber: 250, horses: 0 },
    stats: {
      hp: 80,
      attack: 10,
      defense: 6,
      speed: 16, // juru obat bawa peti obat: lebih lambat dari shieldman (19)
      range: 8,
      ammo: 25,
      siegeDamage: 0,
      soldiersPerSquad: 16,
      massKg: 68, // tanpa zirah berat
      spriteSize: 4,
      turnRadius: 0,
      footprint: 0.45,
    },
  },
  direct_artillery: {
    id: 'direct_artillery',
    name: { en: 'Direct Artillery', id: 'Artileri Tembak Lurus' },
    role: { en: 'Piercing Direct-Fire Siege Weapon', id: 'Penembak Lurus Anti-Benteng' },
    category: 'siege',
    cost: { gold: 3600, grain: 900, iron: 1200, timber: 1800, horses: 0 },
    stats: {
      hp: 140,
      attack: 48,
      defense: 12,
      speed: 10,
      range: 125,
      siegeDamage: 78,
      soldiersPerSquad: 6,
      massKg: 1100, // gerobak torsion: kayu ~2 m3 + besi + bolt
      spriteSize: 5,
      turnRadius: 5,
      footprint: 1.8,
    },
    projectile: {
      shape: 'line',
      speed: 135,
      length: 7,
      weight: 2.5,
      areaRadius: 0,
      color: [0.95, 0.88, 0.72, 0.96],
      blendMode: 'normal',
      size: 3,
    },
  },
};

export const SHARED_TECH_TREE: TechNode[] = [
  // Military Tactics branch
  {
    id: 'mil_1',
    branch: 'military',
    tier: 1,
    name: { en: 'Stirrup & Saddle Craft', id: 'Teknologi Sanggurdi Kavaleri' },
    effect: { en: '+15% Cavalry Speed & Unlocks Horse Archers', id: '+15% Kecepatan Kavaleri & Buka Kavaleri Panah' },
    cost: { gold: 1400, grain: 600, iron: 400, timber: 300 },
    prereqIds: [],
    modifiers: { cavalrySpeedPct: 15 },
  },
  {
    id: 'mil_2',
    branch: 'military',
    tier: 2,
    name: { en: 'Eight-Gate Phalanx Drill', id: 'Formasi Falanks Delapan Gerbang' },
    effect: { en: '+14% Infantry Attack & Unlocks Imperial Halberdiers', id: '+14% Serangan Infanteri & Buka Garda Tombak Panjang' },
    cost: { gold: 2100, grain: 900, iron: 700, timber: 400 },
    prereqIds: ['mil_1'],
    modifiers: { infantryAttackPct: 14 },
  },
  {
    id: 'mil_3',
    branch: 'military',
    tier: 3,
    name: { en: 'Zhuge Repeating Mechanism', id: 'Mekanisme Busur Silang Zhuge' },
    effect: { en: '+12% Ranged Range & Unlocks Repeating Crossbow', id: '+12% Jarak Pemanah & Buka Busur Silang Zhuge' },
    cost: { gold: 2800, grain: 1000, iron: 950, timber: 800 },
    prereqIds: ['mil_2'],
    modifiers: { rangedRangePct: 12 },
  },
  {
    id: 'mil_4',
    branch: 'military',
    tier: 4,
    name: { en: 'Imperial Dragon Doctrine', id: 'Doktrin Perang Naga Kekaisaran' },
    effect: { en: '+20% All Infantry Attack & +15% Cavalry Charge', id: '+20% Serangan Infanteri & +15% Kavaleri' },
    cost: { gold: 4200, grain: 1600, iron: 1400, timber: 900 },
    prereqIds: ['mil_3'],
    modifiers: { infantryAttackPct: 20, cavalrySpeedPct: 15 },
  },
  // Siegecraft branch
  {
    id: 'siege_1',
    branch: 'siege',
    tier: 1,
    name: { en: 'Timber Truss Engineering', id: 'Teknik Rangka Kayu Kepung' },
    effect: { en: '+18% Siege Damage & Unlocks Siege Towers', id: '+18% Kerusakan Pengepungan & Buka Menara Kepung' },
    cost: { gold: 1500, grain: 450, iron: 350, timber: 900 },
    prereqIds: [],
    modifiers: { siegeDamagePct: 18 },
  },
  {
    id: 'siege_2',
    branch: 'siege',
    tier: 2,
    name: { en: 'Sulfur & Oil Fire Volleys', id: 'Ramuan Panah Api Belerang' },
    effect: { en: '+15% Siege Burn & Unlocks Fire Arrow Corps', id: '+15% Daya Bakar & Buka Pemanah Panah Api' },
    cost: { gold: 2300, grain: 700, iron: 500, timber: 1100 },
    prereqIds: ['siege_1'],
    modifiers: { siegeDamagePct: 15 },
  },
  {
    id: 'siege_3',
    branch: 'siege',
    tier: 3,
    name: { en: 'Rammed-Earth Bastion Mortar', id: 'Benteng Tanah Padat & Mortir' },
    effect: { en: '+25% Fortress Wall Durability', id: '+25% Ketahanan Tembok Benteng' },
    cost: { gold: 3100, grain: 800, iron: 800, timber: 1300 },
    prereqIds: ['siege_2'],
    modifiers: { wallHpPct: 25 },
  },
  {
    id: 'siege_4',
    branch: 'siege',
    tier: 4,
    name: { en: 'Heavy Siege Engineering', id: 'Rekayasa Artileri Berat' },
    effect: { en: '+30% Heavy Artillery Power & +10% Range', id: '+30% Kekuatan Artileri Berat & +10% Jarak' },
    cost: { gold: 4500, grain: 1000, iron: 1200, timber: 2000 },
    prereqIds: ['siege_3'],
    modifiers: { siegeDamagePct: 30, rangedRangePct: 10 },
  },
  // Agriculture & Irrigation branch
  {
    id: 'agri_1',
    branch: 'agriculture',
    tier: 1,
    name: { en: 'Dujiangyan Canal Locks', id: 'Pintu Air Irigasi Dujiangyan' },
    effect: { en: '+20% Monthly Grain Harvest', id: '+20% Hasil Panen Padi Bulanan' },
    cost: { gold: 1100, grain: 300, iron: 200, timber: 650 },
    prereqIds: [],
    modifiers: { grainYieldPct: 20 },
  },
  {
    id: 'agri_2',
    branch: 'agriculture',
    tier: 2,
    name: { en: 'Ox-Driven Waterwheels', id: 'Kincir Air Penggerak Sapi' },
    effect: { en: '+25% Monthly Grain & +10% Population Growth', id: '+25% Panen Padi & Pertumbuhan Penduduk' },
    cost: { gold: 1850, grain: 500, iron: 450, timber: 950 },
    prereqIds: ['agri_1'],
    modifiers: { grainYieldPct: 25 },
  },
  {
    id: 'agri_3',
    branch: 'agriculture',
    tier: 3,
    name: { en: 'State Granary Reserves', id: 'Lumbung Pangan Kekaisaran' },
    effect: { en: '+30% Grain Harvest & Spoilage Protection', id: '+30% Hasil Pangan & Ketahanan Musim' },
    cost: { gold: 2700, grain: 700, iron: 500, timber: 1400 },
    prereqIds: ['agri_2'],
    modifiers: { grainYieldPct: 30 },
  },
  {
    id: 'agri_4',
    branch: 'agriculture',
    tier: 4,
    name: { en: 'Tuntian Military Farming', id: 'Sistem Pertanian Militer Tuntian' },
    effect: { en: '+35% Grain Harvest & +15% Gold Tax Yield', id: '+35% Panen & +15% Pendapatan Pajak' },
    cost: { gold: 3800, grain: 1000, iron: 800, timber: 1500 },
    prereqIds: ['agri_3'],
    modifiers: { grainYieldPct: 35, goldIncomePct: 15 },
  },
  // Metallurgy & Commerce branch
  {
    id: 'com_1',
    branch: 'commerce',
    tier: 1,
    name: { en: 'Han Cast-Iron Smelters', id: 'Tungku Peleburan Besi Han' },
    effect: { en: '+20% Monthly Tax & Workshop Gold', id: '+20% Pajak & Pendapatan Bengkel' },
    cost: { gold: 1200, grain: 400, iron: 500, timber: 500 },
    prereqIds: [],
    modifiers: { goldIncomePct: 20 },
  },
  {
    id: 'com_2',
    branch: 'commerce',
    tier: 2,
    name: { en: 'Silk Road Guild Charters', id: 'Piagam Dagang Jalur Sutra' },
    effect: { en: '+25% Commerce & Caravan Gold Revenue', id: '+25% Pendapatan Perdagangan Kafilah' },
    cost: { gold: 2000, grain: 600, iron: 500, timber: 700 },
    prereqIds: ['com_1'],
    modifiers: { goldIncomePct: 25 },
  },
  {
    id: 'com_3',
    branch: 'commerce',
    tier: 3,
    name: { en: 'Water-Powered Bellows', id: 'Penghembus Tungku Tenaga Air' },
    effect: { en: '+18% Infantry & Wall Forging Bonus', id: '+18% Kekuatan Infanteri & Zirah' },
    cost: { gold: 2900, grain: 800, iron: 1200, timber: 900 },
    prereqIds: ['com_2'],
    modifiers: { infantryAttackPct: 18, wallHpPct: 15 },
  },
  {
    id: 'com_4',
    branch: 'commerce',
    tier: 4,
    name: { en: 'Imperial Coinage Mint', id: 'Percetakan Koin Kekaisaran' },
    effect: { en: '+40% Gold Revenue Across All Cities', id: '+40% Pendapatan Emas Seluruh Kota' },
    cost: { gold: 4100, grain: 1000, iron: 1100, timber: 1000 },
    prereqIds: ['com_3'],
    modifiers: { goldIncomePct: 40 },
  },
];

export const THREE_KINGDOMS_PACK: CampaignPack = {
  id: 'three_kingdoms_194',
  dynastyName: {
    en: 'Three Kingdoms: Warlord Ascendancy',
    id: 'Tiga Kerajaan: Kebangkitan Panglima',
  },
  eraLabel: {
    en: 'Late Eastern Han · 194 AD',
    id: 'Akhir Dinasti Han Timur · 194 M',
  },
  startYear: 194,
  startSeason: 'Spring',
  factions: [
    {
      id: 'shu',
      name: 'Shu (Han)',
      hanzi: 'SHU',
      color: '#2E6F40',
      bannerBg: '#1D4D2B',
      rulerOfficerId: 'liu_bei',
      capitalCityId: 'chengdu',
      description: {
        en: 'Led by Liu Bei with sworn brothers Guan Yu & Zhang Fei, defending the fertile Sichuan basin.',
        id: 'Dipimpin Liu Bei bersama Guan Yu & Zhang Fei, mempertahankan lembah subur Chengdu.',
      },
    },
    {
      id: 'wei',
      name: 'Wei',
      hanzi: 'WEI',
      color: '#2B4C7E',
      bannerBg: '#1C3357',
      rulerOfficerId: 'cao_cao',
      capitalCityId: 'luoyang',
      description: {
        en: 'Cao Cao commands the central plains with elite heavy cavalry and disciplined legalist armies.',
        id: 'Cao Cao menguasai dataran tengah dengan kavaleri berat elit dan pasukan berdisiplin tinggi.',
      },
    },
    {
      id: 'wu',
      name: 'Wu',
      hanzi: 'WU',
      color: '#9B2C2C',
      bannerBg: '#6B1C1C',
      rulerOfficerId: 'sun_quan',
      capitalCityId: 'jianye',
      description: {
        en: 'The Sun clan commands riverine fortresses, fire-arrow flotillas, and prosperous southern trade.',
        id: 'Klan Sun menguasai benteng sungai, korps panah api, dan perdagangan makmur selatan.',
      },
    },
  ],
  cities: [
    {
      id: 'chengdu',
      name: 'Chengdu',
      factionId: 'shu',
      mapX: 30,
      mapY: 56,
      population: 112400,
      irrigationLevel: 100,
      irrigationTier: 3,
      taxRate: 22,
      popSupport: 85,
      garrisonStrength: 24500,
      wallLevel: 3,
      fortressPresetId: 'chengdu_bastion',
    },
    {
      id: 'hanzhong',
      name: 'Hanzhong',
      factionId: 'shu',
      mapX: 38,
      mapY: 42,
      population: 68200,
      irrigationLevel: 75,
      irrigationTier: 2,
      taxRate: 20,
      popSupport: 82,
      garrisonStrength: 14200,
      wallLevel: 2,
      fortressPresetId: 'hulao_pass',
    },
    {
      id: 'luoyang',
      name: 'Luoyang',
      factionId: 'wei',
      mapX: 56,
      mapY: 34,
      population: 164000,
      irrigationLevel: 85,
      irrigationTier: 3,
      taxRate: 25,
      popSupport: 78,
      garrisonStrength: 32000,
      wallLevel: 4,
      fortressPresetId: 'luoyang_imperial',
    },
    {
      id: 'changan',
      name: "Chang'an",
      factionId: 'wei',
      mapX: 43,
      mapY: 30,
      population: 128500,
      irrigationLevel: 80,
      irrigationTier: 3,
      taxRate: 24,
      popSupport: 76,
      garrisonStrength: 26800,
      wallLevel: 4,
      fortressPresetId: 'luoyang_imperial',
    },
    {
      id: 'jianye',
      name: 'Jianye',
      factionId: 'wu',
      mapX: 74,
      mapY: 54,
      population: 138000,
      irrigationLevel: 92,
      irrigationTier: 3,
      taxRate: 20,
      popSupport: 88,
      garrisonStrength: 27400,
      wallLevel: 3,
      fortressPresetId: 'chengdu_bastion',
    },
    {
      id: 'xiangyang',
      name: 'Xiangyang',
      factionId: 'wu',
      mapX: 57,
      mapY: 50,
      population: 92000,
      irrigationLevel: 78,
      irrigationTier: 2,
      taxRate: 22,
      popSupport: 80,
      garrisonStrength: 21500,
      wallLevel: 3,
      fortressPresetId: 'hulao_pass',
    },
  ],
  officers: [
    {
      id: 'liu_bei',
      name: 'Liu Bei',
      courtesyName: 'Xuande',
      factionId: 'shu',
      title: { en: 'Ruler · Benevolent Lord', id: 'Penguasa · Raja Bijaksana' },
      command: 88,
      war: 76,
      intel: 81,
      politics: 92,
      loyalty: 100,
      popularity: 98,
      recruitCost: 0,
      recruited: true,
      specialSkill: {
        id: 'imperial_rally',
        name: { en: 'Imperial Benevolence', id: 'Seruan Kebaikan Han' },
        description: { en: 'Restores +25% squad morale & boosts nearby defense.', id: 'Memulihkan +25% moral pasukan & pertahanan.' },
        cooldownSec: 25,
      },
      portraitPalette: { skin: '#e8c19b', robe: '#9e2a22', armor: '#c89b3c', trim: '#f0cf7b', headgear: 'crown', beard: 'goatee' },
      bio: {
        en: 'Descendant of the Han Imperial Clan renowned for virtue and inspiring loyalty.',
        id: 'Keturunan Klan Kekaisaran Han yang terkenal akan kebajikan dan kesetiaan pengikutnya.',
      },
    },
    {
      id: 'zhao_yun',
      name: 'Zhao Yun',
      courtesyName: 'Zilong',
      factionId: 'shu',
      title: { en: 'General of the Standard', id: 'Jenderal Pengawal Tombak Perak' },
      command: 91,
      war: 87,
      intel: 76,
      politics: 68,
      loyalty: 77,
      popularity: 92,
      recruitCost: 1200,
      recruited: false,
      specialSkill: {
        id: 'dragon_breakthrough',
        name: { en: 'White Dragon Charge', id: 'Terjangan Naga Putih' },
        description: { en: 'Cavalry and spears gain +40% speed and pierce bonus.', id: 'Kavaleri dan tombak mendapat +40% kecepatan & tusukan.' },
        cooldownSec: 20,
      },
      portraitPalette: { skin: '#ecc8a6', robe: '#2c4a70', armor: '#bcc7d4', trim: '#e2eaf2', headgear: 'helmet', beard: 'none' },
      bio: {
        en: 'Undefeated cavalry vanguard who rescued Liu Shan single-handedly at Changban.',
        id: 'Panglima kavaleri tak terkalahkan yang menerobos kepungan di Changban.',
      },
    },
    {
      id: 'zhang_fei',
      name: 'Zhang Fei',
      courtesyName: 'Yide',
      factionId: 'shu',
      title: { en: 'Fierce Vanguard General', id: 'Jenderal Garang Tombak Ular' },
      command: 84,
      war: 96,
      intel: 74,
      politics: 48,
      loyalty: 98,
      popularity: 85,
      recruitCost: 1200,
      recruited: false,
      specialSkill: {
        id: 'bridge_roar',
        name: { en: 'Thunderous Roar', id: 'Raungan Jembatan Changban' },
        description: { en: 'Shocks nearby enemy formations and boosts melee attack +35%.', id: 'Menggentarkan musuh dan menaikkan serangan +35%.' },
        cooldownSec: 22,
      },
      portraitPalette: { skin: '#d89d76', robe: '#7a2e1d', armor: '#453830', trim: '#d48b3b', headgear: 'bandana', beard: 'full' },
      bio: {
        en: 'Sworn brother of Liu Bei whose roar alone halted Cao Cao’s vanguard at Changban Bridge.',
        id: 'Saudara angkat Liu Bei yang raungannya menghentikan pasukan Cao Cao di Jembatan Changban.',
      },
    },
    {
      id: 'zhuge_liang',
      name: 'Zhuge Liang',
      courtesyName: 'Kongming',
      factionId: 'shu',
      title: { en: 'Grand Strategist · Sleeping Dragon', id: 'Ahli Strategi Agung · Naga Tidur' },
      command: 94,
      war: 85,
      intel: 88,
      politics: 96,
      loyalty: 78,
      popularity: 96,
      recruitCost: 1200,
      recruited: false,
      specialSkill: {
        id: 'southeast_wind',
        name: { en: 'Summon Southeast Wind', id: 'Panggil Angin Tenggara' },
        description: { en: 'Shifts battlefield wind & unleashes devastating fire volleys.', id: 'Mengubah arah angin & memperkuat panah api.' },
        cooldownSec: 30,
      },
      portraitPalette: { skin: '#ecd0b4', robe: '#2f6b58', armor: '#426b82', trim: '#e0c684', headgear: 'scholar', beard: 'goatee' },
      bio: {
        en: 'Master tactician, inventor of the repeating crossbow and eight-trigram formations.',
        id: 'Ahli siasat legendaris, penemu busur silang Zhuge dan formasi delapan trigram.',
      },
    },
    {
      id: 'huang_zhong',
      name: 'Huang Zhong',
      courtesyName: 'Hansheng',
      factionId: 'shu',
      title: { en: 'Veteran Master Archer', id: 'Jenderal Pemanah Ulung' },
      command: 82,
      war: 86,
      intel: 86,
      politics: 64,
      loyalty: 89,
      popularity: 88,
      recruitCost: 1200,
      recruited: false,
      specialSkill: {
        id: 'meteor_volley',
        name: { en: 'Thousand-Arrow Rain', id: 'Hujan Seribu Panah' },
        description: { en: 'Doubles archer & crossbow firing rate for 10 seconds.', id: 'Menggandakan kecepatan tembak pemanah selama 10 detik.' },
        cooldownSec: 22,
      },
      portraitPalette: { skin: '#dfc0a0', robe: '#6e5232', armor: '#9e8554', trim: '#ebd083', headgear: 'helmet', beard: 'long' },
      bio: {
        en: 'Indomitable veteran general famous for archery precision and slaying Xiahou Yuan at Mt. Dingjun.',
        id: 'Jenderal sepuh dengan ketepatan panah luar biasa yang menaklukkan Gunung Dingjun.',
      },
    },
    {
      id: 'guan_yu',
      name: 'Guan Yu',
      courtesyName: 'Yunchang',
      factionId: 'shu',
      title: { en: 'General of Exquisite Might', id: 'Dewa Perang Golok Naga Hijau' },
      command: 95,
      war: 97,
      intel: 80,
      politics: 72,
      loyalty: 99,
      popularity: 97,
      recruitCost: 1500,
      recruited: true,
      specialSkill: {
        id: 'green_dragon_slash',
        name: { en: 'Green Dragon Crescent', id: 'Tebasan Naga Hijau' },
        description: { en: 'Shatters enemy morale and deals heavy siege & melee blows.', id: 'Meruntuhkan moral musuh dan menghantam gerbang.' },
        cooldownSec: 24,
      },
      portraitPalette: { skin: '#d89b79', robe: '#1f5e3b', armor: '#967b3c', trim: '#e6c366', headgear: 'scholar', beard: 'long' },
      bio: {
        en: 'Peerless warrior famed for unbreakable loyalty and the Green Dragon Crescent Blade.',
        id: 'Ksatria tiada tanding yang dihormati karena kesetiaan dan Golok Naga Hijau.',
      },
    },
    {
      id: 'cao_cao',
      name: 'Cao Cao',
      courtesyName: 'Mengde',
      factionId: 'wei',
      title: { en: 'Chancellor of Wei', id: 'Perdana Menteri Wei' },
      command: 96,
      war: 79,
      intel: 91,
      politics: 94,
      loyalty: 100,
      popularity: 84,
      recruitCost: 0,
      recruited: true,
      specialSkill: {
        id: 'northern_blitz',
        name: { en: 'Northern Cavalry Surge', id: 'Serbuan Kavaleri Utara' },
        description: { en: 'Accelerates all Wei formations and boosts attack +25%.', id: 'Mempercepat seluruh formasi Wei dan serangan +25%.' },
        cooldownSec: 24,
      },
      portraitPalette: { skin: '#e6c2a0', robe: '#263a63', armor: '#6d788a', trim: '#d4af52', headgear: 'crown', beard: 'goatee' },
      bio: {
        en: 'Brilliant statesman, poet, and military genius who unified northern China.',
        id: 'Negarawan ulung, penyair, dan jenius militer yang menyatukan Tiongkok utara.',
      },
    },
    {
      id: 'xiahou_dun',
      name: 'Xiahou Dun',
      courtesyName: 'Yuanrang',
      factionId: 'wei',
      title: { en: 'One-Eyed Vanguard', id: 'Panglima Garis Depan Wei' },
      command: 89,
      war: 90,
      intel: 74,
      politics: 70,
      loyalty: 96,
      popularity: 86,
      recruitCost: 1200,
      recruited: true,
      specialSkill: {
        id: 'iron_resolve',
        name: { en: 'Unflinching Vanguard', id: 'Tekad Besi' },
        description: { en: 'Grants +35% armor to nearby infantry and cavalry.', id: 'Memberikan +35% pertahanan zirah ke pasukan sekitar.' },
        cooldownSec: 22,
      },
      portraitPalette: { skin: '#deba98', robe: '#293c5e', armor: '#495870', trim: '#c7a454', headgear: 'helmet', beard: 'full' },
      bio: {
        en: 'Trusted cousin of Cao Cao renowned for iron discipline and fearless front-line command.',
        id: 'Kerabat kepercayaan Cao Cao yang terkenal berdisiplin baja di garis depan.',
      },
    },
    {
      id: 'zhang_liao',
      name: 'Zhang Liao',
      courtesyName: 'Wenyuan',
      factionId: 'wei',
      title: { en: 'Terror of Hefei', id: 'Penjaga Benteng Hefei' },
      command: 94,
      war: 93,
      intel: 82,
      politics: 75,
      loyalty: 92,
      popularity: 91,
      recruitCost: 1300,
      recruited: false,
      specialSkill: {
        id: 'hefei_ambush',
        name: { en: 'Hefei Lightning Raid', id: 'Sergapan Kilat Hefei' },
        description: { en: 'Triggers sudden flanking shock against besieging forces.', id: 'Menghancurkan moral pengepung lewat serangan mendadak.' },
        cooldownSec: 24,
      },
      portraitPalette: { skin: '#e5c19e', robe: '#304975', armor: '#8c96a6', trim: '#d9b55f', headgear: 'plume', beard: 'goatee' },
      bio: {
        en: 'Master of decisive counter-raids who routed 100,000 Wu troops at Hefei with 800 riders.',
        id: 'Ahli serangan balik yang memukul mundur puluhan ribu pasukan di Hefei.',
      },
    },
    {
      id: 'sun_quan',
      name: 'Sun Quan',
      courtesyName: 'Zhongmou',
      factionId: 'wu',
      title: { en: 'Lord of Jiangdong', id: 'Penguasa Jiangdong' },
      command: 89,
      war: 74,
      intel: 84,
      politics: 90,
      loyalty: 100,
      popularity: 90,
      recruitCost: 0,
      recruited: true,
      specialSkill: {
        id: 'jiangdong_bastion',
        name: { en: 'Bastion of the Yangtze', id: 'Benteng Sungai Yangtze' },
        description: { en: 'Reinforces walls & boosts ranged volley accuracy.', id: 'Memperkuat tembok benteng & ketepatan pemanah.' },
        cooldownSec: 25,
      },
      portraitPalette: { skin: '#e4be9c', robe: '#852424', armor: '#967c4b', trim: '#edd074', headgear: 'crown', beard: 'goatee' },
      bio: {
        en: 'Pragmatic ruler of Eastern Wu who forged the Red Cliffs alliance and secured the south.',
        id: 'Pemimpin bijak Wu Timur yang mengukuhkan aliansi Tebing Merah.',
      },
    },
    {
      id: 'zhou_yu',
      name: 'Zhou Yu',
      courtesyName: 'Gongjin',
      factionId: 'wu',
      title: { en: 'Grand Commander of Wu', id: 'Panglima Agung Wu' },
      command: 96,
      war: 79,
      intel: 96,
      politics: 86,
      loyalty: 95,
      popularity: 94,
      recruitCost: 1400,
      recruited: true,
      specialSkill: {
        id: 'red_cliffs_inferno',
        name: { en: 'Red Cliffs Inferno', id: 'Kobaran Api Tebing Merah' },
        description: { en: 'Supercharges incendiary units & heavy artillery with blazing siege rounds.', id: 'Memperkuat unit pembakar & proyektil bakar artileri berat.' },
        cooldownSec: 26,
      },
      portraitPalette: { skin: '#efd0b4', robe: '#9c2d2d', armor: '#c7b8a3', trim: '#f2cb6b', headgear: 'plume', beard: 'none' },
      bio: {
        en: 'Architect of the fiery triumph at Red Cliffs and master of combined naval-land tactics.',
        id: 'Arsitek kemenangan api di Tebing Merah dan ahli strategi darat-sungai.',
      },
    },
    {
      id: 'taishi_ci',
      name: 'Taishi Ci',
      courtesyName: 'Ziyi',
      factionId: 'wu',
      title: { en: 'Dual-Halberd Champion', id: 'Ksatria Tombak Kembar' },
      command: 86,
      war: 93,
      intel: 72,
      politics: 60,
      loyalty: 92,
      popularity: 88,
      recruitCost: 1200,
      recruited: false,
      specialSkill: {
        id: 'twin_lance_storm',
        name: { en: 'Twin-Lance Volley', id: 'Badai Panah & Tombak' },
        description: { en: 'Increases cavalry and archer attack rate by +30%.', id: 'Meningkatkan laju serangan kavaleri & pemanah +30%.' },
        cooldownSec: 22,
      },
      portraitPalette: { skin: '#e6c09d', robe: '#8c2828', armor: '#9fa8b5', trim: '#dfb65c', headgear: 'helmet', beard: 'goatee' },
      bio: {
        en: 'Honored warrior famed for archery on horseback and fierce loyalty.',
        id: 'Ksatria terhormat yang mahir memanah dari atas kuda.',
      },
    },
  ],
  techTree: SHARED_TECH_TREE,
  historicalEvents: [
    {
      year: 194,
      season: 'Spring',
      title: { en: 'Struggle for Xuzhou & Chengdu Harvest', id: 'Perebutan Xuzhou & Panen Musim Semi' },
      summary: {
        en: 'Abundant spring rains bolster Sichuan granaries (+12% Grain) while warlords mobilize across the Central Plains.',
        id: 'Hujan musim semi menyuburkan lumbung Chengdu (+12% Pangan) saat para panglima bersiap perang.',
      },
    },
    {
      year: 195,
      season: 'Autumn',
      title: { en: 'Siege Engines at Luoyang Gates', id: 'Pengepungan Gerbang Luoyang' },
      summary: {
        en: 'Trebuchets and siege towers reshape fortress warfare along the Yellow River.',
        id: 'Manjanik dan menara kepung mengubah taktik penyerbuan benteng di Sungai Kuning.',
      },
    },
  ],
};

// Second switchable dynasty preset demonstrating flexible Campaign Engine architecture
export const QIN_UNIFICATION_PACK: CampaignPack = {
  id: 'qin_unification_230bc',
  dynastyName: {
    en: 'Warring States: Qin Unification',
    id: 'Negara Berperang: Penyatuan Dinasti Qin',
  },
  eraLabel: {
    en: 'Late Warring States · 230 BC',
    id: 'Akhir Negara Berperang · 230 SM',
  },
  startYear: -230,
  startSeason: 'Autumn',
  factions: [
    {
      id: 'qin',
      name: 'Qin',
      hanzi: 'QIN',
      color: '#3B3B4F',
      bannerBg: '#1E1E2B',
      rulerOfficerId: 'ying_zheng',
      capitalCityId: 'xianyang',
      description: {
        en: 'Disciplined iron-armored Qin armies marching east with repeating crossbows and legalist supply trains.',
        id: 'Pasukan besi Dinasti Qin bergerak ke timur dengan busur silang dan logistik terpusat.',
      },
    },
    {
      id: 'zhao',
      name: 'Zhao',
      hanzi: 'ZHO',
      color: '#9B2C2C',
      bannerBg: '#6B1C1C',
      rulerOfficerId: 'li_mu',
      capitalCityId: 'handan',
      description: {
        en: 'Northern steppe-hardened cavalry and deep mountain fortresses holding back Qin advances.',
        id: 'Kavaleri tangguh utara dan benteng pegunungan yang menahan gempuran Qin.',
      },
    },
    {
      id: 'chu',
      name: 'Chu',
      hanzi: 'CHU',
      color: '#2E6F40',
      bannerBg: '#1D4D2B',
      rulerOfficerId: 'xiang_yan',
      capitalCityId: 'shouchun',
      description: {
        en: 'Vast southern kingdom rich in bronze, grain, and riverine fortress networks.',
        id: 'Kerajaan selatan yang luas, kaya lumbung pangan dan jaringan benteng sungai.',
      },
    },
  ],
  cities: [
    {
      id: 'xianyang',
      name: 'Xianyang',
      factionId: 'qin',
      mapX: 40,
      mapY: 34,
      population: 145000,
      irrigationLevel: 95,
      irrigationTier: 3,
      taxRate: 24,
      popSupport: 82,
      garrisonStrength: 34000,
      wallLevel: 4,
      fortressPresetId: 'luoyang_imperial',
    },
    {
      id: 'handan',
      name: 'Handan',
      factionId: 'zhao',
      mapX: 60,
      mapY: 26,
      population: 112000,
      irrigationLevel: 76,
      irrigationTier: 2,
      taxRate: 22,
      popSupport: 84,
      garrisonStrength: 26500,
      wallLevel: 3,
      fortressPresetId: 'hulao_pass',
    },
    {
      id: 'shouchun',
      name: 'Shouchun',
      factionId: 'chu',
      mapX: 68,
      mapY: 54,
      population: 132000,
      irrigationLevel: 90,
      irrigationTier: 3,
      taxRate: 18,
      popSupport: 89,
      garrisonStrength: 28000,
      wallLevel: 3,
      fortressPresetId: 'chengdu_bastion',
    },
  ],
  officers: [
    {
      id: 'ying_zheng',
      name: 'Ying Zheng',
      courtesyName: 'Qin Shi Huang',
      factionId: 'qin',
      title: { en: 'King of Qin', id: 'Raja Qin' },
      command: 92,
      war: 72,
      intel: 90,
      politics: 98,
      loyalty: 100,
      popularity: 80,
      recruitCost: 0,
      recruited: true,
      specialSkill: {
        id: 'legalist_march',
        name: { en: 'Iron Discipline', id: 'Disiplin Besi Qin' },
        description: { en: 'Boosts infantry & crossbow damage +30%.', id: 'Meningkatkan serangan infanteri & busur silang +30%.' },
        cooldownSec: 25,
      },
      portraitPalette: { skin: '#e8c4a2', robe: '#1f1f29', armor: '#5c5c6b', trim: '#d9b552', headgear: 'crown', beard: 'goatee' },
      bio: {
        en: 'Ambitious monarch who forged the first unified Chinese empire.',
        id: 'Penguasa yang menyatukan seluruh negara berperang menjadi Kekaisaran Qin.',
      },
    },
    {
      id: 'wang_jian',
      name: 'Wang Jian',
      courtesyName: 'Grand General',
      factionId: 'qin',
      title: { en: 'Marshal of Qin', id: 'Panglima Tertinggi Qin' },
      command: 97,
      war: 85,
      intel: 91,
      politics: 82,
      loyalty: 95,
      popularity: 90,
      recruitCost: 1300,
      recruited: false,
      specialSkill: {
        id: 'grand_encirclement',
        name: { en: 'Grand Siege Encirclement', id: 'Pengepungan Sempurna' },
        description: { en: 'Heavy and direct artillery deal +40% wall damage.', id: 'Artileri berat dan tembak lurus mendapat +40% daya hancur.' },
        cooldownSec: 24,
      },
      portraitPalette: { skin: '#dfc0a0', robe: '#2e2e3b', armor: '#6e6e7a', trim: '#d9b552', headgear: 'helmet', beard: 'long' },
      bio: {
        en: 'Master of massive logistics and patient siege campaigns.',
        id: 'Panglima ahli pengepungan skala besar dengan ratusan ribu prajurit.',
      },
    },
    {
      id: 'li_mu',
      name: 'Li Mu',
      courtesyName: 'Wuan',
      factionId: 'zhao',
      title: { en: 'Shield of Zhao', id: 'Perisai Negara Zhao' },
      command: 96,
      war: 86,
      intel: 94,
      politics: 78,
      loyalty: 99,
      popularity: 96,
      recruitCost: 0,
      recruited: true,
      specialSkill: {
        id: 'steppe_bastion',
        name: { en: 'Northern Bastion', id: 'Benteng Utara' },
        description: { en: 'Boosts wall defense and horse archer fire rate.', id: 'Memperkuat pertahanan benteng dan kavaleri panah.' },
        cooldownSec: 22,
      },
      portraitPalette: { skin: '#e6c19d', robe: '#7a2525', armor: '#968b7c', trim: '#e0c070', headgear: 'helmet', beard: 'full' },
      bio: {
        en: 'One of the Four Great Generals of the Warring States, undefeated in open battle.',
        id: 'Salah satu dari Empat Jenderal Agung Negara Berperang.',
      },
    },
    {
      id: 'xiang_yan',
      name: 'Xiang Yan',
      courtesyName: 'Marshal of Chu',
      factionId: 'chu',
      title: { en: 'Grand Marshal of Chu', id: 'Panglima Agung Chu' },
      command: 90,
      war: 89,
      intel: 84,
      politics: 76,
      loyalty: 98,
      popularity: 92,
      recruitCost: 0,
      recruited: true,
      specialSkill: {
        id: 'chu_counter',
        name: { en: 'Southern Counterattack', id: 'Serangan Balik Chu' },
        description: { en: 'Restores morale and rallies southern halberdiers.', id: 'Memulihkan moral dan kekuatan pasukan tombak.' },
        cooldownSec: 22,
      },
      portraitPalette: { skin: '#e3bd9b', robe: '#245233', armor: '#917a45', trim: '#e6c365', headgear: 'plume', beard: 'goatee' },
      bio: {
        en: 'Defiant defender of Chu who stalled Qin’s southern invasion.',
        id: 'Panglima gagah berani yang mempertahankan tanah selatan Chu.',
      },
    },
  ],
  techTree: SHARED_TECH_TREE,
  historicalEvents: [
    {
      year: -230,
      season: 'Autumn',
      title: { en: 'Fall of Han & Mobilization East', id: 'Mobilisasi Besar ke Timur' },
      summary: {
        en: 'Qin mobilization swells Xianyang armories with bronze and cast-iron weaponry.',
        id: 'Gudang senjata Xianyang terisi penuh untuk kampanye penyatuan.',
      },
    },
  ],
};

export const MARS_WARS_PACK: CampaignPack = {
  id: 'wars_on_mars',
  dynastyName: { en: 'Wars on Mars', id: 'Perang di Mars' },
  eraLabel: { en: '2189 AD · Red Frontier Siege', id: '2189 M · Pengepungan Planet Merah' },
  startYear: 2189,
  startSeason: 'Spring',
  factions: [
    {
      id: 'ares',
      name: 'Ares',
      hanzi: 'MRS',
      color: '#D94336',
      bannerBg: '#6B1C16',
      rulerOfficerId: 'mars_vance',
      capitalCityId: 'ares_prime',
      description: {
        en: 'Ares Colony Command — disciplined orbital marines & heavy laser platoons.',
        id: 'Komando Koloni Ares — marinir orbit disiplin & peleton senapan laser berat.',
      },
    },
    {
      id: 'olympus',
      name: 'Olympus',
      hanzi: 'OLY',
      color: '#3898EC',
      bannerBg: '#163D69',
      rulerOfficerId: 'mars_kaelen',
      capitalCityId: 'olympus_mons',
      description: {
        en: 'Olympus Syndicate — high-tech plasma artillery & shield-wall exo-troopers.',
        id: 'Sindikat Olympus — artileri plasma berteknologi tinggi & pasukan perisai exo.',
      },
    },
    {
      id: 'tharsis',
      name: 'Tharsis',
      hanzi: 'THR',
      color: '#34B87A',
      bannerBg: '#164B33',
      rulerOfficerId: 'mars_lyra',
      capitalCityId: 'tharsis_ridge',
      description: {
        en: 'Tharsis Republic — rapid rover cavalry & precision laser skirmishers.',
        id: 'Republik Tharsis — kavaleri rover cepat & penembak laser presisi.',
      },
    },
  ],
  cities: [],
  officers: [
    {
      id: 'mars_vance',
      name: 'Cmdr. Vance',
      courtesyName: 'Ares-01',
      factionId: 'ares',
      title: { en: 'Marshal of Ares', id: 'Marsekal Ares' },
      command: 92,
      war: 88,
      intel: 84,
      politics: 80,
      loyalty: 100,
      popularity: 90,
      recruitCost: 0,
      recruited: true,
      specialSkill: {
        id: 'orbital_overdrive',
        name: { en: 'Laser Overcharge', id: 'Overcharge Laser' },
        description: { en: 'Boosts ranged & siege firepower across the sector.', id: 'Meningkatkan daya tembak laser & artileri.' },
        cooldownSec: 45,
      },
      portraitPalette: {
        skin: '#D7A988',
        robe: '#7A2018',
        armor: '#4A5462',
        trim: '#F59E0B',
        headgear: 'helmet',
        beard: 'none',
      },
      bio: {
        en: 'Veteran commander of the Valles Marineris defense perimeter.',
        id: 'Komandan veteran pertahanan Valles Marineris.',
      },
    },
    {
      id: 'mars_kaelen',
      name: 'Adm. Kaelen',
      courtesyName: 'Olympus-7',
      factionId: 'olympus',
      title: { en: 'Syndicate Strategist', id: 'Ahli Strategi Sindikat' },
      command: 90,
      war: 82,
      intel: 95,
      politics: 88,
      loyalty: 100,
      popularity: 85,
      recruitCost: 0,
      recruited: true,
      specialSkill: {
        id: 'cryo_shield',
        name: { en: 'Aegis Dome', id: 'Kubah Aegis' },
        description: { en: 'Reinforces infantry armor & exo-shields.', id: 'Memperkuat zirah infanteri & perisai exo.' },
        cooldownSec: 45,
      },
      portraitPalette: {
        skin: '#E0B99B',
        robe: '#1A3B63',
        armor: '#8EA2B8',
        trim: '#38BDF8',
        headgear: 'scholar',
        beard: 'goatee',
      },
      bio: {
        en: 'Architect of Olympus Mons automated laser bastions.',
        id: 'Arsitek benteng laser otomatis Olympus Mons.',
      },
    },
    {
      id: 'mars_lyra',
      name: 'Gen. Lyra',
      courtesyName: 'Tharsis-3',
      factionId: 'tharsis',
      title: { en: 'Frontier Warden', id: 'Penjaga Perbatasan' },
      command: 89,
      war: 91,
      intel: 86,
      politics: 82,
      loyalty: 100,
      popularity: 92,
      recruitCost: 0,
      recruited: true,
      specialSkill: {
        id: 'thruster_charge',
        name: { en: 'Dust-Storm Rush', id: 'Serbuan Badai Debu' },
        description: { en: 'Accelerates all squad thrusters & flank speed.', id: 'Mempercepat pendorong skuadron & serbuan sayap.' },
        cooldownSec: 45,
      },
      portraitPalette: {
        skin: '#CE9B7A',
        robe: '#1D523A',
        armor: '#687686',
        trim: '#34D399',
        headgear: 'helmet',
        beard: 'none',
      },
      bio: {
        en: 'Leader of the Tharsis mobile laser-cavalry regiments.',
        id: 'Pemimpin resimen kavaleri laser cepat Tharsis.',
      },
    },
  ],
  techTree: SHARED_TECH_TREE,
  historicalEvents: [],
};

export const GRAND_KINGDOM_PACK: CampaignPack = {
  id: 'grand_kingdom',
  dynastyName: { en: 'Grand Dynasty: Imperial Siege', id: 'Perang Kerajaan Epik' },
  eraLabel: { en: '190 AD · Grand Citadel Siege', id: '190 M · Pengepungan Benteng Agung' },
  startYear: 190,
  startSeason: 'Autumn',
  factions: [
    {
      id: 'han_imperial',
      name: 'Han Imperial',
      hanzi: 'HAN',
      color: '#C93A2B',
      bannerBg: '#6B1C14',
      rulerOfficerId: 'han_huangfu',
      capitalCityId: 'luoyang_grand',
      description: {
        en: 'Imperial Han Guard — disciplined heavy halberdiers, fire archers & grand siege batteries.',
        id: 'Garda Kekaisaran Han — pasukan halberd berat, pemanah api & artileri kepung agung.',
      },
    },
    {
      id: 'coalition_three',
      name: 'Three Kingdoms',
      hanzi: 'TRI',
      color: '#346EC9',
      bannerBg: '#183666',
      rulerOfficerId: 'coalition_caoren',
      capitalCityId: 'xuchang_grand',
      description: {
        en: 'Grand Coalition — ironclad shield walls, elite crossbowmen & armored cavalry wedges.',
        id: 'Koalisi Tiga Kerajaan — dinding perisai baja, busur silang elit & kavaleri berat.',
      },
    },
    {
      id: 'jade_legion',
      name: 'Jade Vanguard',
      hanzi: 'JAD',
      color: '#2E8B57',
      bannerBg: '#144229',
      rulerOfficerId: 'jade_zhaoyun',
      capitalCityId: 'chengdu_grand',
      description: {
        en: 'Jade River Vanguard — swift horse archers, siege towers & relentless river-crossing assaults.',
        id: 'Garda Sungai Giok — pemanah berkuda cepat, menara pengepung & serbuan lintas sungai.',
      },
    },
  ],
  cities: [],
  officers: [
    {
      id: 'han_huangfu',
      name: 'Huangfu Song',
      courtesyName: 'Yizhen',
      factionId: 'han_imperial',
      title: { en: 'Grand Imperial Marshal', id: 'Panglima Agung Kekaisaran' },
      command: 96,
      war: 90,
      intel: 91,
      politics: 88,
      loyalty: 100,
      popularity: 95,
      recruitCost: 0,
      recruited: true,
      specialSkill: {
        id: 'imperial_drum',
        name: { en: 'Imperial War Drums', id: 'Genderang Agung Kekaisaran' },
        description: { en: 'Surges attack speed, morale & fire volley intensity.', id: 'Meningkatkan moral, kecepatan serang & hujan panah api.' },
        cooldownSec: 42,
      },
      portraitPalette: {
        skin: '#E0AC88',
        robe: '#7B1D16',
        armor: '#C99636',
        trim: '#F5C451',
        headgear: 'crown',
        beard: 'long',
      },
      bio: {
        en: 'Supreme commander of the Northern & Imperial Armies.',
        id: 'Panglima tertinggi pasukan Kekaisaran Han.',
      },
    },
    {
      id: 'coalition_caoren',
      name: 'Cao Ren',
      courtesyName: 'Zixiao',
      factionId: 'coalition_three',
      title: { en: 'Bastion Commander', id: 'Komandan Benteng Agung' },
      command: 94,
      war: 92,
      intel: 86,
      politics: 82,
      loyalty: 100,
      popularity: 88,
      recruitCost: 0,
      recruited: true,
      specialSkill: {
        id: 'iron_phalanx',
        name: { en: 'Iron Phalanx', id: 'Formasi Baja' },
        description: { en: 'Hardens shields & fortifies wall defenders.', id: 'Memperkuat perisai & pertahanan tembok.' },
        cooldownSec: 45,
      },
      portraitPalette: {
        skin: '#D9A782',
        robe: '#1D3E6E',
        armor: '#6C7A89',
        trim: '#D4A13E',
        headgear: 'helmet',
        beard: 'full',
      },
      bio: {
        en: 'Master of multi-ringed citadel defense and counter-siege.',
        id: 'Ahli pertahanan benteng berlapis dan serangan balik.',
      },
    },
    {
      id: 'jade_zhaoyun',
      name: 'Zhao Yun',
      courtesyName: 'Zilong',
      factionId: 'jade_legion',
      title: { en: 'Dragon Vanguard General', id: 'Jenderal Garda Naga' },
      command: 93,
      war: 98,
      intel: 85,
      politics: 82,
      loyalty: 100,
      popularity: 96,
      recruitCost: 0,
      recruited: true,
      specialSkill: {
        id: 'dragon_charge',
        name: { en: 'Dragon Charge', id: 'Serbuan Naga' },
        description: { en: 'Unleashes devastating cavalry & spear breakthroughs.', id: 'Melancarkan terobosan kavaleri & tombak.' },
        cooldownSec: 40,
      },
      portraitPalette: {
        skin: '#E2B48E',
        robe: '#1A5236',
        armor: '#C5CCD4',
        trim: '#E6BA64',
        headgear: 'helmet',
        beard: 'none',
      },
      bio: {
        en: 'Undefeated vanguard general famed for fearless breakthroughs.',
        id: 'Jenderal garda depan tak terkalahkan.',
      },
    },
  ],
  techTree: SHARED_TECH_TREE,
  historicalEvents: [],
};

export const CAMPAIGN_PACKS: CampaignPack[] = [
  THREE_KINGDOMS_PACK,
];

// --- Isometric Fortress Preset Generator (strictly calibrated to <5x5px soldier scale) ---
function createEmptyMap(gridSize: number): {
  terrain: TerrainType[][];
  structures: FortressTileStructure[][];
} {
  const terrain: TerrainType[][] = [];
  const structures: FortressTileStructure[][] = [];
  for (let y = 0; y < gridSize; y++) {
    const tRow: TerrainType[] = [];
    const sRow: FortressTileStructure[] = [];
    for (let x = 0; x < gridSize; x++) {
      tRow.push((x + y) % 5 === 0 ? 'grass' : 'plains');
      sRow.push({ type: 'none', hp: 0, maxHp: 0 });
    }
    terrain.push(tRow);
    structures.push(sRow);
  }
  return { terrain, structures };
}

function setStructure(
  structures: FortressTileStructure[][],
  x: number,
  y: number,
  type: StructureType,
  ownerSide: 'attacker' | 'defender' = 'defender',
) {
  if (y < 0 || y >= structures.length || x < 0 || x >= structures[0].length) return;
  const hpMap: Partial<Record<StructureType, number>> = {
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
    moat: 0,
    bridge: 600,
  };
  const maxHp = hpMap[type] ?? 0;
  structures[y][x] = { type, hp: maxHp, maxHp, ownerSide, breached: false };
}

export function buildConcentricChineseCitadel(
  id: string,
  title: string,
  description: string,
  variant: 'imperial' | 'bastion' | 'pass',
): FortressMapData {
  const gridSize = 48;
  const { terrain, structures } = createEmptyMap(gridSize);

  // Winding river on west/south flank with stone bridges (matches Screenshot 2!)
  for (let y = 0; y < gridSize; y++) {
    const rx = Math.round(7 + Math.sin(y * 0.22) * 2);
    for (let dx = 0; dx <= 1; dx++) {
      if (rx + dx >= 0 && rx + dx < gridSize) {
        terrain[y][rx + dx] = 'river';
      }
    }
    if (y === 14 || y === 31) {
      terrain[y][rx] = 'ford';
      terrain[y][rx + 1] = 'ford';
      setStructure(structures, rx, y, 'bridge', 'defender');
      setStructure(structures, rx + 1, y, 'bridge', 'defender');
    }
  }

  // Southern winding tributary river
  for (let x = 14; x < gridSize; x++) {
    const ry = Math.round(41 + Math.cos(x * 0.2) * 1.4);
    if (ry >= 0 && ry < gridSize) {
      terrain[ry][x] = 'river';
      if (x === 28 || x === 29) {
        terrain[ry][x] = 'ford';
        setStructure(structures, x, ry, 'bridge', 'defender');
      }
    }
  }

  // Rice paddies outside southeast & trenches on attacker approach
  for (let y = 34; y < 39; y++) {
    for (let x = 35; x < 43; x++) {
      terrain[y][x] = 'paddy';
    }
  }
  for (let y = 16; y <= 30; y++) {
    if (y !== 23 && y !== 24) {
      terrain[y][14] = 'trench';
    }
  }
  for (let x = 12; x <= 20; x++) {
    terrain[23][x] = 'road';
    terrain[24][x] = 'road';
  }

  // Outer Fortress Walls + Moat (x: 20..44, y: 6..32)
  const ox1 = 20;
  const ox2 = 44;
  const oy1 = 6;
  const oy2 = 32;

  for (let x = ox1 - 1; x <= ox2 + 1; x++) {
    setStructure(structures, x, oy1 - 1, 'moat');
    setStructure(structures, x, oy2 + 1, 'moat');
  }
  for (let y = oy1 - 1; y <= oy2 + 1; y++) {
    setStructure(structures, ox1 - 1, y, 'moat');
    setStructure(structures, ox2 + 1, y, 'moat');
  }

  // Bridges across moat at West, North, South gates
  setStructure(structures, ox1 - 1, 19, 'bridge');
  setStructure(structures, ox1 - 1, 20, 'bridge');
  setStructure(structures, 32, oy1 - 1, 'bridge');
  setStructure(structures, 32, oy2 + 1, 'bridge');

  for (let x = ox1; x <= ox2; x++) {
    setStructure(structures, x, oy1, x === 32 ? 'gatehouse' : 'wall_h');
    setStructure(structures, x, oy2, x === 32 ? 'gatehouse' : 'wall_h');
  }
  for (let y = oy1; y <= oy2; y++) {
    setStructure(structures, ox1, y, y === 19 || y === 20 ? 'gatehouse' : 'wall_v');
    setStructure(structures, ox2, y, y === 19 ? 'gatehouse' : 'wall_v');
  }

  // Outer corners & interval watchtowers
  const outerTowers = [
    [ox1, oy1],
    [ox2, oy1],
    [ox1, oy2],
    [ox2, oy2],
    [ox1, 13],
    [ox1, 26],
    [26, oy1],
    [38, oy1],
    [26, oy2],
    [38, oy2],
  ];
  for (const [tx, ty] of outerTowers) {
    setStructure(structures, tx, ty, tx === ox1 || tx === ox2 ? 'watchtower' : 'watchtower');
  }

  // Inner Citadel (Concentric palace complex)
  if (variant !== 'pass') {
    const ix1 = 27;
    const ix2 = 39;
    const iy1 = 12;
    const iy2 = 24;
    for (let x = ix1; x <= ix2; x++) {
      setStructure(structures, x, iy1, x === 33 ? 'gatehouse' : 'wall_h');
      setStructure(structures, x, iy2, x === 33 ? 'gatehouse' : 'wall_h');
    }
    for (let y = iy1; y <= iy2; y++) {
      setStructure(structures, ix1, y, y === 18 ? 'gatehouse' : 'wall_v');
      setStructure(structures, ix2, y, y === 18 ? 'gatehouse' : 'wall_v');
    }
    setStructure(structures, ix1, iy1, 'watchtower');
    setStructure(structures, ix2, iy1, 'watchtower');
    setStructure(structures, ix1, iy2, 'watchtower');
    setStructure(structures, ix2, iy2, 'watchtower');

    // Imperial Palace & Courtyards
    setStructure(structures, 33, 17, 'palace');
    setStructure(structures, 30, 15, 'barracks');
    setStructure(structures, 36, 15, 'granary');
    setStructure(structures, 30, 20, 'forge');
    setStructure(structures, 36, 20, 'market');
  } else {
    // Mountain Pass Citadel
    setStructure(structures, 32, 19, 'palace');
    setStructure(structures, 28, 15, 'barracks');
    setStructure(structures, 28, 24, 'barracks');
    setStructure(structures, 36, 18, 'granary');
    setStructure(structures, 36, 22, 'forge');
  }

  // Outer ward city buildings (houses, markets, barracks)
  const wardBuildings: [number, number, StructureType][] = [
    [23, 9, 'barracks'],
    [23, 12, 'house'],
    [23, 15, 'forge'],
    [23, 24, 'barracks'],
    [23, 28, 'granary'],
    [27, 9, 'house'],
    [30, 9, 'market'],
    [35, 9, 'house'],
    [41, 10, 'house'],
    [41, 14, 'granary'],
    [41, 24, 'house'],
    [41, 28, 'market'],
    [28, 28, 'house'],
    [34, 28, 'barracks'],
  ];
  for (const [bx, by, bType] of wardBuildings) {
    setStructure(structures, bx, by, bType);
  }

  // Roads inside city
  for (let x = ox1 + 1; x < ox2; x++) {
    terrain[19][x] = 'road';
    terrain[27][x] = 'road';
  }
  for (let y = oy1 + 1; y < oy2; y++) {
    terrain[y][25] = 'road';
    terrain[y][33] = 'road';
  }

  // Attacker forward siege camps on western hills
  terrain[10][3] = 'hills';
  terrain[11][3] = 'hills';
  terrain[28][3] = 'hills';
  setStructure(structures, 4, 14, 'camp', 'attacker');
  setStructure(structures, 4, 26, 'camp', 'attacker');
  setStructure(structures, 11, 11, 'palisade', 'attacker');
  setStructure(structures, 11, 29, 'palisade', 'attacker');

  // Scattered trees outside
  const forestCoords = [
    [2, 5], [3, 6], [4, 5], [13, 4], [14, 5], [44, 36], [45, 37], [18, 37], [19, 38],
  ];
  for (const [fx, fy] of forestCoords) {
    terrain[fy][fx] = 'forest';
  }

  return {
    id,
    title,
    description,
    gridSize,
    terrain,
    structures,
    attackerSpawn: { x: 11, y: 20 },
    defenderSpawn: { x: 24, y: 19 },
    isPublic: true,
  };
}

export const FORTRESS_PRESETS: FortressMapData[] = [
  buildConcentricChineseCitadel(
    'luoyang_imperial',
    'Luoyang Imperial Citadel',
    'Grand concentric Chinese fortress with double stone ramparts, outer moat, bridges, and western river crossings.',
    'imperial',
  ),
  buildConcentricChineseCitadel(
    'chengdu_bastion',
    'Chengdu River Bastion',
    'Fertile Sichuan stronghold surrounded by irrigated rice paddies, canals, and layered gatehouses.',
    'bastion',
  ),
  buildConcentricChineseCitadel(
    'hulao_pass',
    'Hulao Strategic Pass',
    'Fortified frontier garrison engineered to hold overwhelming siege armies at the outer gates.',
    'pass',
  ),
];
