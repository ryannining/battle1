#!/usr/bin/env node
/**
 * tree-v4.mjs — Tool standalone generator pohon Battle2 (format forge-mesh-v4).
 *
 * Menghasilkan aset JSON V4 (forge-mesh-v4) dari preset atau parameter bebas.
 * Tanpa dependensi. Bisa dipakai sebagai CLI atau di-import sebagai modul.
 *
 *   node scripts/tree-v4.mjs --preset "English Oak" --out tree.json
 *   node scripts/tree-v4.mjs --preset "Blue Spruce" --seed 755 --entry --out entry.json
 *   node scripts/tree-v4.mjs --list-presets
 *
 * Lihat TREE_ASSET_CONTRACT_V4.md untuk panduan lengkap.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const cross3 = (a,b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const norm3 = (v) => { const l = Math.hypot(v[0],v[1],v[2]) || 1; return [v[0]/l, v[1]/l, v[2]/l]; };
  function hexToRgb(hex, fb="#888888") {
    const s = (typeof hex === "string" ? hex : "").trim();
    const m = /^#([0-9a-fA-F]{6})$/.exec(s);
    const v = parseInt(m ? m[1] : fb.replace("#",""), 16);
    return [((v>>16)&255)/255, ((v>>8)&255)/255, (v&255)/255];
  }
  function shadeHex(hex, mul, add=0) {
    const [r,g,b] = hexToRgb(hex);
    return "#" + [r,g,b].map(c => Math.max(0, Math.min(255, Math.round((c*mul + add)*255))).toString(16).padStart(2,"0")).join("");
  }
  function mixHex(h1, h2, t) {
    const a = hexToRgb(h1), b = hexToRgb(h2);
    return "#" + [0,1,2].map(i => Math.max(0, Math.min(255, Math.round((a[i]*(1-t)+b[i]*t)*255))).toString(16).padStart(2,"0")).join("");
  }
  function mulberry32(seed) {
    let t = seed >>> 0;
    return () => {
      t += 0x6d2b79f5;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash3i(x, y, z, seed) {
    let h = (x * 374761393 + y * 668265263 + z * 2147483647 + seed * 1597334677) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  // --- 24 Vegetation Sample Presets (Distilled from ProcThreeTree rules.js) ---
  const TREE_PRESETS = {
    'English Oak': {
      slot: 'prop.flora.canopy|2', shape: 'oak', seed: 334, height: 6.4, radius: 0.36, flare: 0.72,
      bend: 0.65, lean: 0.0, branches: 21, start: 0.24, spread: 0.62, lift: 0.52, twist: 0.75,
      forks: 8, shoots: 4, droop: 0.12, density: 0.90, leafSize: 0.22, jagged: 0.45,
      bark: '#796955', leaf: '#4e752d', tips: '#bdda58', grove: false
    },
    'Ancient Banyan': {
      slot: 'prop.flora.spreading|4', shape: 'oak', seed: 842, height: 6.0, radius: 0.52, flare: 1.15,
      bend: 0.52, lean: 0.02, branches: 18, start: 0.18, spread: 0.85, lift: 0.42, twist: 0.80,
      forks: 9, shoots: 4, droop: 0.35, density: 0.95, leafSize: 0.24, jagged: 0.40,
      bark: '#6e5c4a', leaf: '#3d6928', tips: '#96bf49', grove: false
    },
    'Blue Spruce': {
      slot: 'prop.flora.tall|0', shape: 'conical', seed: 755, height: 7.2, radius: 0.28, flare: 0.55,
      bend: 0.08, lean: 0.0, branches: 38, start: 0.10, spread: 0.28, lift: 0.16, twist: 0.35,
      forks: 6, shoots: 4, droop: 0.28, density: 0.90, leafSize: 0.24, jagged: 0.35,
      bark: '#6b5342', leaf: '#3f6e62', tips: '#9bc4aa', grove: false
    },
    'Siberian Fir': {
      slot: 'prop.flora.tall|0', shape: 'conical', seed: 412, height: 7.8, radius: 0.24, flare: 0.45,
      bend: 0.05, lean: 0.0, branches: 42, start: 0.12, spread: 0.22, lift: 0.14, twist: 0.25,
      forks: 5, shoots: 4, droop: 0.38, density: 0.90, leafSize: 0.21, jagged: 0.30,
      bark: '#5c493e', leaf: '#284d3e', tips: '#628f6c', grove: false
    },
    'Scots Pine': {
      slot: 'prop.flora.tall|0', shape: 'pine', seed: 98, height: 7.0, radius: 0.31, flare: 0.55,
      bend: 0.26, lean: 0.04, branches: 24, start: 0.42, spread: 0.46, lift: 0.26, twist: 0.55,
      forks: 7, shoots: 4, droop: 0.10, density: 0.80, leafSize: 0.22, jagged: 0.40,
      bark: '#9e623d', leaf: '#446a48', tips: '#93ab6c', grove: false
    },
    'Japanese Black Pine': {
      slot: 'prop.flora.tall|0', shape: 'pine', seed: 1204, height: 5.4, radius: 0.34, flare: 0.70,
      bend: 0.78, lean: 0.22, branches: 16, start: 0.32, spread: 0.64, lift: 0.24, twist: 0.85,
      forks: 6, shoots: 4, droop: 0.08, density: 0.85, leafSize: 0.23, jagged: 0.45,
      bark: '#59483f', leaf: '#2f5938', tips: '#6da358', grove: false
    },
    'Silver Birch': {
      slot: 'prop.flora.tall|0', shape: 'oval', seed: 6132, height: 6.8, radius: 0.20, flare: 0.40,
      bend: 0.24, lean: 0.05, branches: 19, start: 0.21, spread: 0.32, lift: 0.52, twist: 0.50,
      forks: 7, shoots: 5, droop: 0.72, density: 0.85, leafSize: 0.16, jagged: 0.50,
      bark: '#d5cdbc', leaf: '#6d9e38', tips: '#d4e866', grove: false
    },
    'Lombardy Poplar': {
      slot: 'prop.flora.tall|0', shape: 'columnar', seed: 382, height: 7.6, radius: 0.24, flare: 0.45,
      bend: 0.10, lean: 0.0, branches: 28, start: 0.12, spread: 0.16, lift: 0.86, twist: 0.28,
      forks: 6, shoots: 4, droop: 0.04, density: 0.90, leafSize: 0.18, jagged: 0.35,
      bark: '#6e6559', leaf: '#5c7d2e', tips: '#b8cf47', grove: false
    },
    'Weeping Willow': {
      slot: 'prop.flora.spreading|4', shape: 'willow', seed: 137, height: 6.4, radius: 0.38, flare: 0.65,
      bend: 0.45, lean: 0.0, branches: 18, start: 0.22, spread: 0.58, lift: 0.62, twist: 0.55,
      forks: 7, shoots: 5, droop: 0.92, density: 0.90, leafSize: 0.20, jagged: 0.35,
      bark: '#735741', leaf: '#5c7c32', tips: '#c7d46d', grove: false
    },
    'Cypress Swamp': {
      slot: 'prop.flora.tall|0', shape: 'columnar', seed: 644, height: 7.2, radius: 0.44, flare: 1.35,
      bend: 0.14, lean: 0.03, branches: 24, start: 0.28, spread: 0.36, lift: 0.38, twist: 0.45,
      forks: 6, shoots: 4, droop: 0.34, density: 0.80, leafSize: 0.20, jagged: 0.45,
      bark: '#635347', leaf: '#4b6b3a', tips: '#8ca65b', grove: false
    },
    'Flat-top Acacia': {
      slot: 'prop.flora.canopy|2', shape: 'umbrella', seed: 365, height: 5.6, radius: 0.32, flare: 0.60,
      bend: 0.62, lean: 0.04, branches: 14, start: 0.37, spread: 0.78, lift: 0.56, twist: 0.62,
      forks: 8, shoots: 4, droop: 0.04, density: 0.70, leafSize: 0.24, jagged: 0.40,
      bark: '#66513d', leaf: '#54742b', tips: '#bdcb4c', grove: false
    },
    'African Baobab': {
      slot: 'prop.flora.canopy|2', shape: 'umbrella', seed: 901, height: 6.2, radius: 0.68, flare: 0.85,
      bend: 0.18, lean: 0.0, branches: 12, start: 0.68, spread: 0.56, lift: 0.65, twist: 0.55,
      forks: 7, shoots: 3, droop: 0.05, density: 0.70, leafSize: 0.22, jagged: 0.45,
      bark: '#8a7362', leaf: '#5c7834', tips: '#a4bd53', grove: false
    },
    'Cherry Bloom': {
      slot: 'prop.flora.bloom|1', shape: 'oak', seed: 984, height: 5.2, radius: 0.28, flare: 0.55,
      bend: 0.58, lean: 0.03, branches: 16, start: 0.24, spread: 0.60, lift: 0.45, twist: 0.65,
      forks: 7, shoots: 4, droop: 0.16, density: 0.85, leafSize: 0.23, jagged: 0.42,
      bark: '#59463d', leaf: '#d46b8e', tips: '#ffc2d6', grove: false
    },
    'Jacaranda': {
      slot: 'prop.flora.bloom|1', shape: 'oak', seed: 122, height: 5.8, radius: 0.31, flare: 0.55,
      bend: 0.72, lean: 0.04, branches: 17, start: 0.26, spread: 0.66, lift: 0.48, twist: 0.70,
      forks: 7, shoots: 4, droop: 0.14, density: 0.85, leafSize: 0.22, jagged: 0.45,
      bark: '#6b5e54', leaf: '#6d4fa8', tips: '#b894ff', grove: false
    },
    'Golden Cassia': {
      slot: 'prop.flora.bloom|1', shape: 'umbrella', seed: 477, height: 5.2, radius: 0.27, flare: 0.50,
      bend: 0.48, lean: 0.05, branches: 15, start: 0.30, spread: 0.64, lift: 0.50, twist: 0.55,
      forks: 7, shoots: 4, droop: 0.22, density: 0.90, leafSize: 0.23, jagged: 0.38,
      bark: '#6e5c4a', leaf: '#c78c18', tips: '#ffe047', grove: false
    },
    'Japanese Maple': {
      slot: 'prop.flora.bloom|1', shape: 'oak', seed: 261, height: 4.6, radius: 0.20, flare: 0.45,
      bend: 0.72, lean: 0.04, branches: 15, start: 0.14, spread: 0.68, lift: 0.38, twist: 0.92,
      forks: 7, shoots: 4, droop: 0.18, density: 0.85, leafSize: 0.22, jagged: 0.48,
      bark: '#897065', leaf: '#9c2238', tips: '#fa5238', grove: false
    },
    'Ginkgo Autumn': {
      slot: 'prop.flora.bloom|1', shape: 'oval', seed: 551, height: 6.0, radius: 0.28, flare: 0.50,
      bend: 0.32, lean: 0.02, branches: 18, start: 0.22, spread: 0.44, lift: 0.58, twist: 0.48,
      forks: 7, shoots: 4, droop: 0.08, density: 0.85, leafSize: 0.21, jagged: 0.42,
      bark: '#7a6c5d', leaf: '#d49a1c', tips: '#ffdf4d', grove: false
    },
    'Coconut Palm': {
      slot: 'prop.flora.bloom|1', shape: 'palm', seed: 784, height: 6.8, radius: 0.24, flare: 0.32,
      bend: 0.72, lean: 0.18, branches: 16, start: 0.88, spread: 0.46, lift: 0.48, twist: 0.30,
      forks: 2, shoots: 3, droop: 0.55, density: 0.80, leafSize: 0.26, jagged: 0.25,
      bark: '#9c8061', leaf: '#477727', tips: '#b5cc48', grove: false
    },
    'Desert Date Palm': {
      slot: 'prop.flora.bloom|1', shape: 'palm', seed: 309, height: 6.2, radius: 0.28, flare: 0.42,
      bend: 0.22, lean: 0.04, branches: 20, start: 0.86, spread: 0.42, lift: 0.55, twist: 0.25,
      forks: 2, shoots: 3, droop: 0.42, density: 0.85, leafSize: 0.24, jagged: 0.30,
      bark: '#856b4d', leaf: '#537a38', tips: '#9fc265', grove: false
    },
    'Bamboo Grove': {
      slot: 'prop.flora.stalks|5', shape: 'bamboo', seed: 711, height: 6.2, radius: 0.13, flare: 0.15,
      bend: 0.42, lean: 0.08, branches: 21, start: 0.55, spread: 0.38, lift: 0.45, twist: 0.30,
      forks: 4, shoots: 3, droop: 0.24, density: 0.75, leafSize: 0.18, jagged: 0.45,
      bark: '#628c3e', leaf: '#4a7a2c', tips: '#a6d154', grove: false
    },
    'Desert Saguaro': {
      slot: 'prop.flora.stalks|5', shape: 'bamboo', seed: 229, height: 5.4, radius: 0.25, flare: 0.20,
      bend: 0.16, lean: 0.02, branches: 12, start: 0.45, spread: 0.25, lift: 0.70, twist: 0.15,
      forks: 2, shoots: 0, droop: 0.0, density: 0.0, leafSize: 0.16, jagged: 0.20,
      bark: '#4e7d3b', leaf: '#5e8f48', tips: '#9bc474', grove: false
    },
    'Flowering Shrub': {
      slot: 'prop.flora.spreading|4', shape: 'shrub', seed: 188, height: 3.0, radius: 0.16, flare: 0.30,
      bend: 0.55, lean: 0.0, branches: 16, start: 0.08, spread: 0.82, lift: 0.52, twist: 0.75,
      forks: 6, shoots: 4, droop: 0.18, density: 0.95, leafSize: 0.22, jagged: 0.45,
      bark: '#665242', leaf: '#497a32', tips: '#ff7aa8', grove: false
    },
    'Dead / Dry Snag': {
      slot: 'prop.flora.dry|3', shape: 'oak', seed: 519, height: 5.8, radius: 0.32, flare: 0.75,
      bend: 0.85, lean: 0.08, branches: 14, start: 0.26, spread: 0.56, lift: 0.48, twist: 1.05,
      forks: 6, shoots: 3, droop: 0.10, density: 0.0, leafSize: 0.18, jagged: 0.50,
      bark: '#6b6058', leaf: '#5c6142', tips: '#8f8964', grove: false
    },
    'Charred Burned Tree': {
      slot: 'prop.flora.dry|3', shape: 'oak', seed: 993, height: 5.4, radius: 0.30, flare: 0.68,
      bend: 0.65, lean: 0.10, branches: 11, start: 0.32, spread: 0.45, lift: 0.58, twist: 0.90,
      forks: 5, shoots: 2, droop: 0.05, density: 0.0, leafSize: 0.15, jagged: 0.50,
      bark: '#2e2a28', leaf: '#3d3733', tips: '#594e47', grove: false
    }
  };

  // --- V4 Mesh Tree Generator (ProcThreeTree Essence -> SVG-CAD forge-mesh-v4) ---
  const V4_MIN_TUBE_R = 0.035; // kontrak V4: radius tube >= 0.035 m
  function generateV4Tree(tp) {
    const t0 = performance.now();
    const sketches = [];
    const sketchPts = new Map(); // id -> [[u,v], ...] untuk bounds & grounding analitik
    const woodList = [];
    const leafList = [];
    const woodCol = tp.bark;
    const woodDark = shadeHex(tp.bark, 0.66);
    const woodLight = shadeHex(tp.bark, 1.16, 0.03);
    const leafBot = shadeHex(tp.leaf, 0.66);
    const leafTop = mixHex(tp.leaf, tp.tips, 0.68);
    let skSeq = 0;

    const polyToSvgD = (pts) => {
      if (!pts.length) return "M 0 0 Z";
      let d = "M " + pts[0][0].toFixed(4) + " " + pts[0][1].toFixed(4);
      for (let i = 1; i < pts.length; i++) {
        d += " L " + pts[i][0].toFixed(4) + " " + pts[i][1].toFixed(4);
      }
      return d + " Z";
    };

    const addSketchPoly = (prefix, pts) => {
      const id = prefix + "_" + (++skSeq);
      sketches.push({ id, kind: "path", d: polyToSvgD(pts) });
      sketchPts.set(id, pts);
      return id;
    };

    // Profil batang fluted / beralur (untuk svgSweep)
    const makeBarkProfilePts = (lobes, fluteAmp, rng) => {
      const n = Math.max(10, lobes * 2);
      const ph = rng() * Math.PI * 2;
      const pts = [];
      let mx = 0;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const r = Math.max(0.45, 1 + fluteAmp * Math.cos(lobes * a + ph) + (rng() * 2 - 1) * fluteAmp * 0.25);
        if (r > mx) mx = r;
        pts.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
      return pts.map(([x, y]) => [+(x / mx).toFixed(4), +(y / mx).toFixed(4)]);
    };

    // Profil lingkaran unit (radius 1.0) untuk svgSweep default agar sx/sy = meter langsung
    const circleProfId = addSketchPoly("circle_prof", Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2;
      return [+Math.cos(a).toFixed(4), +Math.sin(a).toFixed(4)];
    }));

    // Profil V-chevron daun palem (untuk svgSweep pelepah)
    const palmFrondProfileId = addSketchPoly("frond_prof", [
      [-1.0, -0.18], [0.0, 0.34], [1.0, -0.18], [0.85, -0.32], [0.0, 0.14], [-0.85, -0.32]
    ]);

    // Siluet bantalan daun organik star-shaped (aman untuk earClipTriangulate)
    const makeFoliagePadPts = (rx, rz, lobes, jagged, rng) => {
      const n = Math.max(14, Math.min(22, lobes * 3 + 4));
      const ph1 = rng() * Math.PI * 2;
      const ph2 = rng() * Math.PI * 2;
      const pts = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const wave = 0.14 * Math.cos(lobes * a + ph1) + 0.08 * Math.sin((lobes + 2) * a + ph2);
        const tooth = (i % 2 === 0 ? 1 : -1) * jagged * 0.16;
        const jit = (rng() * 2 - 1) * (0.06 + 0.10 * jagged);
        const scale = Math.max(0.38, 1.0 + wave + tooth + jit);
        pts.push([+(Math.cos(a) * rx * scale).toFixed(4), +(Math.sin(a) * rz * scale).toFixed(4)]);
      }
      return pts;
    };

    // Siluet bintang konifer (whorl jarum cemara/spruce)
    const makeConiferWhorlPts = (radius, arms, jagged, rng) => {
      const n = arms * 2;
      const ph = rng() * Math.PI * 2;
      const pts = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + ph;
        const isTip = i % 2 === 0;
        const r = isTip
          ? radius * (0.92 + 0.16 * rng())
          : radius * Math.max(0.24, 0.44 - 0.16 * jagged + 0.08 * rng());
        pts.push([+(Math.cos(a) * r).toFixed(4), +(Math.sin(a) * r).toFixed(4)]);
      }
      return pts;
    };

    // Siluet tirai menjuntai willow / mangrove (extrude axis 'z')
    const makeWillowCurtainPts = (halfW, dropH, strands, jagged, rng) => {
      const pts = [];
      const nTop = 5;
      for (let i = 0; i <= nTop; i++) {
        const u = -halfW + (2 * halfW * i) / nTop;
        const arch = Math.cos((u / halfW) * Math.PI * 0.5) * halfW * 0.25;
        pts.push([+u.toFixed(4), +arch.toFixed(4)]);
      }
      for (let s = strands - 1; s >= 0; s--) {
        const uR = -halfW + (2 * halfW * (s + 0.85)) / strands;
        const uM = -halfW + (2 * halfW * (s + 0.5)) / strands;
        const uL = -halfW + (2 * halfW * (s + 0.15)) / strands;
        const dTip = -dropH * (0.58 + 0.42 * rng());
        const dSlot = -dropH * Math.max(0.12, 0.26 - 0.10 * jagged);
        pts.push([+uR.toFixed(4), +dSlot.toFixed(4)]);
        pts.push([+uM.toFixed(4), +dTip.toFixed(4)]);
        if (s > 0) pts.push([+uL.toFixed(4), +dSlot.toFixed(4)]);
      }
      return pts;
    };

    const addSweep = (pts, r0, r1, opts = {}) => {
      const n = pts.length;
      if (n < 2) return;
      const isTrunk = !!opts.isTrunk;
      const pathPoints = [];
      let maxR = 0;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        let rad = r0 + (r1 - r0) * t;
        if (isTrunk) {
          const yPt = pts[i][1];
          const yAboveGround = Math.max(0, yPt - 0.18);
          const uFlare = yAboveGround / Math.max(1.5, tp.height);
          if (uFlare < 0.30) rad *= 1 + tp.flare * 0.70 * Math.exp(-uFlare * 14);
        }
        rad = Math.max(V4_MIN_TUBE_R, rad);
        if (rad > maxR) maxR = rad;
        const sx = opts.sxFn ? opts.sxFn(t, rad) : rad;
        const sy = opts.syFn ? opts.syFn(t, rad) : rad;
        pathPoints.push({
          x: +pts[i][0].toFixed(4),
          y: +pts[i][1].toFixed(4),
          z: +pts[i][2].toFixed(4),
          sx: +Math.max(V4_MIN_TUBE_R * 0.5, sx).toFixed(4),
          sy: +Math.max(V4_MIN_TUBE_R * 0.5, sy).toFixed(4),
        });
      }
      const isCanopy = opts.part === "canopy";
      const obj = {
        part: opts.part || "trunk",
        kind: "svgSweep",
        profileId: opts.profileId || circleProfId,
        profileScale: 1,
        pathPoints,
        subdivisions: opts.subdivisions || (isTrunk ? 12 : 7),
        radialSegments: opts.radialSegments || (isTrunk ? 8 : 6),
        smooth: opts.smooth !== false,
        shading: "smooth",
        color: isCanopy ? tp.leaf : woodCol,
        botColor: isCanopy ? leafBot : (opts.dark ? woodDark : shadeHex(tp.bark, 0.84)),
        topColor: isCanopy ? leafTop : woodLight,
        roughness: isCanopy ? 0.68 : 0.78,
        metalness: 0,
      };
      if (opts.profileId) obj.profileId = opts.profileId;
      if (isCanopy) obj.opacity = 0.4;
      (isCanopy ? leafList : woodList).push(obj);
    };

    const addFoliageExtrude = (sketchId, cx, cy, cz, depth, axis = "y", rot = [0, 0, 0]) => {
      if (tp.density <= 0.01) return;
      leafList.push({
        part: "canopy",
        kind: "svgExtrude",
        sketchId,
        axis,
        depth: +Math.max(0.06, depth).toFixed(4),
        pos: [+cx.toFixed(4), +cy.toFixed(4), +cz.toFixed(4)],
        rot: [+rot[0].toFixed(4), +rot[1].toFixed(4), +rot[2].toFixed(4)],
        shading: "smooth",
        color: tp.leaf,
        botColor: leafBot,
        topColor: leafTop,
        opacity: 0.4, // kontrak V4: kanopi wajib opacity 0.4 (anti-lolipop)
        roughness: 0.68,
        metalness: 0,
      });
    };

    // Crown shape profile from ProcThreeTree grow.js
    const crownProfile = (u, shape) => {
      if (shape === 'conical') return Math.pow(1 - u, 0.82);
      if (shape === 'pine') return Math.pow(1 - u, 0.42) * (0.72 + 0.30 * Math.sin(Math.PI * u));
      if (shape === 'oval') return Math.pow(1 - u, 0.52) * (0.57 + 0.36 * Math.sin(Math.PI * u));
      if (shape === 'columnar') return (0.45 + 0.30 * Math.sin(Math.PI * u)) * Math.pow(1 - u, 0.35);
      if (shape === 'umbrella') return 1.0 - 0.47 * u;
      if (shape === 'willow') return 1.0 - 0.58 * u;
      if (shape === 'palm') return 0.9 + 0.2 * u;
      return Math.pow(1 - u, 0.43) * (0.99 + 0.195 * Math.sin(Math.PI * u));
    };

    const samplePoly = (pts, t) => {
      const x = Math.max(0, Math.min(1, t)) * (pts.length - 1);
      const i = Math.min(pts.length - 2, Math.floor(x));
      const f = x - i;
      return [
        pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f,
        pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f,
        pts[i][2] + (pts[i + 1][2] - pts[i][2]) * f,
      ];
    };

    const buildLimbPoints = (origin, delta, segs, level, arch, droopAmt, rng) => {
      const len = Math.hypot(delta[0], delta[1], delta[2]) || 0.01;
      const phase = rng() * Math.PI * 2;
      const rough = tp.twist * (level === 0 ? 0.025 : 0.085);
      const dir = [delta[0] / len, delta[1] / len, delta[2] / len];
      let lat = cross3(dir, [0, 1, 0]);
      if (Math.hypot(lat[0], lat[1], lat[2]) < 1e-4) lat = [1, 0, 0];
      else lat = norm3(lat);

      const pts = [origin.slice()];
      for (let i = 1; i <= segs; i++) {
        const t = i / segs;
        const pt = [origin[0] + delta[0] * t, origin[1] + delta[1] * t, origin[2] + delta[2] * t];
        pt[1] += len * arch * Math.sin(t * Math.PI) - len * droopAmt * t * t;
        const sway = len * rough * (Math.sin(5 * t + phase) - Math.sin(phase)) * 0.65;
        pt[0] += lat[0] * sway; pt[1] += lat[1] * sway; pt[2] += lat[2] * sway;
        if (level === 0) {
          const b = len * tp.bend * 0.098 * t;
          pt[0] += Math.cos(phase + 6 * t) * b;
          pt[2] += Math.sin(phase + 6 * t) * b;
        }
        const jit = (level ? 1 : tp.bend) * len * rough * 0.30;
        pt[0] += (rng() * 2 - 1) * jit;
        pt[1] += (rng() * 2 - 1) * jit * 0.45;
        pt[2] += (rng() * 2 - 1) * jit;
        pts.push(pt);
      }
      const prev = pts.map(p => p.slice());
      for (let i = 1; i < segs; i++) {
        pts[i][0] = prev[i][0] * 0.5 + (prev[i - 1][0] + prev[i + 1][0]) * 0.25;
        pts[i][1] = prev[i][1] * 0.5 + (prev[i - 1][1] + prev[i + 1][1]) * 0.25;
        pts[i][2] = prev[i][2] * 0.5 + (prev[i - 1][2] + prev[i + 1][2]) * 0.25;
      }
      return pts;
    };

    const growSingleTree = (ox, oz, scaleH, seedOffset) => {
      const rng = mulberry32(tp.seed + seedOffset);
      const leafRng = mulberry32(tp.seed + seedOffset + 893);
      const r = () => rng() * 2 - 1;
      const h = tp.height * scaleH;
      const rad0 = tp.radius * Math.pow(scaleH, 0.85);
      const isSpruce = tp.shape === 'conical';
      const isPine = tp.shape === 'pine';
      const isWillow = tp.shape === 'willow';
      const isUmbrella = tp.shape === 'umbrella';
      const isPalm = tp.shape === 'palm';
      const isBamboo = tp.shape === 'bamboo';
      const isColumnar = tp.shape === 'columnar';
      const isShrub = tp.shape === 'shrub';

      // 1. Bamboo / Saguaro Cactus
      if (isBamboo) {
        const nStalks = Math.max(3, Math.min(7, Math.round(tp.branches / 3)));
        const hasLeaves = tp.density > 0.01;
        const cactusProfId = !hasLeaves ? addSketchPoly("cactus_rib", makeBarkProfilePts(7, 0.20, rng)) : null;
        for (let s = 0; s < nStalks; s++) {
          const ang = s * 2.39996 + r() * 0.4;
          const dist = s === 0 ? 0 : rad0 * (1.8 + 4.2 * rng());
          const sx = ox + Math.cos(ang) * dist, sz = oz + Math.sin(ang) * dist;
          const sh = h * (0.72 + 0.35 * rng());
          const sRad = Math.max(0.05, rad0 * (0.75 + 0.35 * rng()));
          const sDelta = [Math.cos(ang) * sh * tp.spread * 0.25 + sh * tp.lean, sh, Math.sin(ang) * sh * tp.spread * 0.25];
          const sPts = buildLimbPoints([sx, 0, sz], sDelta, 7, 0, 0.06 * tp.bend, 0, rng);
          addSweep(sPts, sRad, sRad * (hasLeaves ? 0.45 : 0.82), {
            isTrunk: true, profileId: cactusProfId, subdivisions: 10, radialSegments: cactusProfId ? 14 : 7
          });
          if (hasLeaves) {
            const nFans = Math.max(2, Math.min(3, Math.round(tp.forks)));
            for (let k = 0; k < nFans; k++) {
              const node = samplePoly(sPts, 0.58 + 0.38 * (k / Math.max(1, nFans - 1)));
              const tAng = ang + (k % 2 ? 1 : -1) * (0.8 + r() * 0.5);
              const padR = tp.leafSize * scaleH * (2.4 + 0.9 * tp.density);
              const skId = addSketchPoly("bamboo_fan", makeFoliagePadPts(padR * 1.35, padR * 0.85, 5, Math.max(0.35, tp.jagged), leafRng));
              addFoliageExtrude(skId, node[0] + Math.cos(tAng) * padR * 0.55, node[1] + 0.12, node[2] + Math.sin(tAng) * padR * 0.55, padR * 0.45, "y", [0.22 * r(), tAng, 0.22 * r()]);
            }
          } else if (s % 2 === 0) {
            for (const side of [-1, 1]) {
              if (rng() < 0.35) continue;
              const armBase = samplePoly(sPts, 0.42 + 0.22 * rng());
              const armAng = ang + side * 1.4;
              const armReach = sh * 0.18;
              const mid = [armBase[0] + Math.cos(armAng) * armReach, armBase[1] + armReach * 0.3, armBase[2] + Math.sin(armAng) * armReach];
              const top = [mid[0], mid[1] + sh * (0.18 + 0.14 * rng()), mid[2]];
              addSweep([armBase, mid, top], sRad * 0.72, sRad * 0.65, { profileId: cactusProfId, subdivisions: 8 });
            }
          }
        }
        return;
      }

      // 2. Trunk (svgSweep dengan profil fluted, atau svgRevolve untuk botol Baobab)
      const isBottle = !isPalm && !isSpruce && !isColumnar && (rad0 / Math.max(0.5, h) > 0.13) && tp.flare > 0.6;
      const trunkDelta = [h * tp.lean, h * (isPalm ? 0.94 : isShrub ? 0.55 : 0.96), h * tp.lean * 0.35];
      const trunkPts = buildLimbPoints([ox, 0, oz], trunkDelta, 8, 0, isPalm ? 0.14 : 0, 0, rng);
      const trunkTipRad = isPalm ? rad0 * 0.48 : Math.max(0.05, rad0 * 0.08);
      if (isBottle) {
        const bottlePts = [
          [rad0 * 1.35, 0], [rad0 * 1.15, h * 0.22], [rad0 * 1.24, h * 0.48],
          [rad0 * 0.92, h * 0.68], [rad0 * 0.42, h * 0.78], [0.04, h * 0.80]
        ];
        const skId = addSketchPoly("baobab_bole", bottlePts);
        woodList.push({
          part: "trunk", kind: "svgRevolve", sketchId: skId,
          cx: +ox.toFixed(4), cy: 0, cz: +oz.toFixed(4), radialSegs: 10,
          shading: "smooth", color: woodCol, botColor: woodDark, topColor: woodLight, roughness: 0.78, metalness: 0
        });
      } else {
        const barkProfId = addSketchPoly("bark_flute", makeBarkProfilePts(isPalm ? 5 : 6, isPalm ? 0.04 : 0.06 + tp.flare * 0.14, rng));
        addSweep(trunkPts, rad0, trunkTipRad, { isTrunk: true, profileId: barkProfId, subdivisions: 12 });
      }

      // Root spurs (menjulur turun menempel tanah y=0.20 m dan menancap ke bawah tanah y=0.03 m)
      if (!isPalm && tp.flare >= 0.25) {
        const rootCount = Math.max(3, Math.min(6, Math.round(3 + tp.flare * 2.4)));
        for (let a = 0; a < rootCount; a++) {
          const ang0 = ((a + 0.20 * r()) * Math.PI * 2) / rootCount;
          const ang1 = ang0 + 0.14 * r();
          const ang2 = ang1 + 0.16 * r();
          const yCollar = Math.min(h * 0.32, 0.22 + rad0 * (0.85 + tp.flare * 1.10) * (0.85 + 0.30 * rng()));
          const tCollar = Math.min(0.35, yCollar / Math.max(0.6, h));
          const c0 = samplePoly(trunkPts, tCollar);
          const rLen = rad0 * (1.75 + tp.flare * 1.25 + 0.30 * r());
          const p0 = [c0[0], yCollar, c0[2]];
          const p1 = [c0[0] + Math.cos(ang0) * rLen * 0.36, 0.20 + (yCollar - 0.20) * 0.34, c0[2] + Math.sin(ang0) * rLen * 0.36];
          const p2 = [c0[0] + Math.cos(ang1) * rLen * 0.74, 0.15, c0[2] + Math.sin(ang1) * rLen * 0.74];
          const p3 = [c0[0] + Math.cos(ang2) * rLen, 0.03, c0[2] + Math.sin(ang2) * rLen];
          addSweep([p0, p1, p2, p3], rad0 * (0.32 + tp.flare * 0.18), V4_MIN_TUBE_R, {
            dark: true,
            subdivisions: 6,
            syFn: (t, rad) => rad * (1 - 0.25 * t),
          });
        }
      }

      // 3. Palm: 1 rachis + 1 V-blade svgSweep per pelepah
      if (isPalm) {
        const nFronds = Math.max(7, Math.min(16, Math.round(tp.branches * (scaleH < 0.85 ? 0.8 : 1))));
        const phase0 = rng() * Math.PI * 2;
        for (let i = 0; i < nFronds; i++) {
          const u = nFronds > 1 ? i / (nFronds - 1) : 1;
          const a = phase0 + i * 2.39996 + r() * 0.22 * tp.twist;
          const base = samplePoly(trunkPts, 0.90 + 0.08 * u);
          const tier = i % 3;
          const reach = h * tp.spread * (0.72 + 0.22 * rng());
          const rise = h * (0.18 - tier * 0.11 + 0.08 * r());
          const frondPts = buildLimbPoints(base, [Math.cos(a) * reach, rise, Math.sin(a) * reach], 5, 1, 0.26, tp.droop * 0.65, rng);
          addSweep(frondPts, rad0 * 0.16, V4_MIN_TUBE_R, { subdivisions: 7 });
          if (tp.density > 0.01) {
            const bladeW = tp.leafSize * scaleH * (0.95 + 0.35 * tp.density);
            addSweep(frondPts.slice(1), bladeW * 0.45, bladeW * 0.18, {
              part: "canopy",
              profileId: palmFrondProfileId,
              subdivisions: 8,
              sxFn: (t) => Math.max(V4_MIN_TUBE_R, bladeW * (0.28 + 0.95 * Math.sin(Math.PI * Math.pow(t, 0.8)))),
              syFn: () => Math.max(V4_MIN_TUBE_R, bladeW * 0.16),
            });
          }
        }
        return;
      }

      // 4. Conical (Spruce / Cedar): tumpukan star-whorl svgExtrude
      if (isSpruce) {
        const nStubs = Math.min(5, Math.max(3, Math.round(tp.branches * 0.2)));
        const phase0 = rng() * Math.PI * 2;
        for (let i = 0; i < nStubs; i++) {
          const u = i / nStubs;
          const a = phase0 + i * 2.39996;
          const base = samplePoly(trunkPts, tp.start + 0.45 * u);
          const reach = h * tp.spread * (1 - u * 0.5) * 0.65;
          const bPts = buildLimbPoints(base, [Math.cos(a) * reach, -reach * 0.12, Math.sin(a) * reach], 3, 1, -0.06, tp.droop * 0.25, rng);
          addSweep(bPts, Math.max(0.04, rad0 * 0.32 * (1 - 0.5 * u)), V4_MIN_TUBE_R, { subdivisions: 4 });
        }
        if (tp.density > 0.01) {
          const nTiers = Math.max(5, Math.min(10, Math.round(5 + tp.branches * 0.16 * tp.density)));
          const yStart = h * Math.max(0.16, tp.start);
          const ySpan = h * 0.98 - yStart;
          for (let tIdx = 0; tIdx < nTiers; tIdx++) {
            const u = nTiers > 1 ? tIdx / (nTiers - 1) : 1;
            const cy = yStart + ySpan * u;
            const tierR = Math.max(0.18, h * tp.spread * crownProfile(u * 0.92, 'conical') * (0.85 + 0.25 * tp.density));
            const tierD = Math.max(0.14, (ySpan / nTiers) * (0.82 + 0.35 * tp.leafSize));
            const arms = Math.max(6, Math.min(9, 6 + (tIdx % 3)));
            const skId = addSketchPoly("spruce_whorl", makeConiferWhorlPts(tierR, arms, tp.jagged, leafRng));
            addFoliageExtrude(skId, ox + h * tp.lean * u, cy, oz + h * tp.lean * 0.35 * u, tierD, "y", [0.06 * r(), tIdx * 2.39996, 0.06 * r()]);
          }
        }
        return;
      }

      // 5. Columnar (Cypress / Poplar): 1 svgRevolve spindle + staggered svgExtrude collars
      if (isColumnar) {
        const nLimbs = Math.min(5, Math.max(3, Math.round(tp.branches * 0.3)));
        for (let i = 0; i < nLimbs; i++) {
          const a = i * 2.39996 + r() * 0.3;
          const base = samplePoly(trunkPts, tp.start + 0.4 * (i / nLimbs));
          const bPts = buildLimbPoints(base, [Math.cos(a) * h * tp.spread * 0.65, h * 0.35, Math.sin(a) * h * tp.spread * 0.65], 3, 1, 0.05, 0, rng);
          addSweep(bPts, Math.max(0.04, rad0 * 0.35), V4_MIN_TUBE_R, { subdivisions: 5 });
        }
        if (tp.density > 0.01) {
          const cRad = Math.max(0.22, h * tp.spread * (0.85 + 0.25 * tp.density));
          const y0 = h * Math.max(0.14, tp.start);
          const y1 = h * 1.02;
          const revPts = [];
          const steps = 8;
          for (let i = 0; i <= steps; i++) {
            const u = i / steps;
            const rr = i === 0 || i === steps ? 0.04 : Math.max(0.08, cRad * crownProfile(u, 'columnar') * (0.9 + 0.14 * Math.sin(u * 14) * tp.jagged));
            revPts.push([+rr.toFixed(4), +(y0 + (y1 - y0) * u).toFixed(4)]);
          }
          const revId = addSketchPoly("col_core", revPts);
          leafList.push({
            part: "canopy", kind: "svgRevolve", sketchId: revId,
            cx: +(ox + h * tp.lean * 0.5).toFixed(4), cy: 0, cz: +(oz + h * tp.lean * 0.18).toFixed(4),
            radialSegs: 10, shading: "smooth", color: tp.leaf, botColor: leafBot, topColor: leafTop,
            opacity: 0.4, roughness: 0.68, metalness: 0
          });
          const nCollars = 5;
          for (let c = 0; c < nCollars; c++) {
            const u = (c + 0.5) / nCollars;
            const rr = Math.max(0.2, cRad * crownProfile(u, 'columnar') * 1.15);
            const skId = addSketchPoly("col_collar", makeFoliagePadPts(rr, rr * 0.92, 6, tp.jagged, leafRng));
            addFoliageExtrude(skId, ox + h * tp.lean * u + r() * 0.08, y0 + (y1 - y0) * u, oz + h * tp.lean * 0.35 * u + r() * 0.08, (y1 - y0) / nCollars * 0.85, "y", [0.08 * r(), c * 1.9, 0.08 * r()]);
          }
        }
        return;
      }

      // 6. Broadleaf, Pine, Umbrella, Willow, Shrub
      const phase0 = rng() * Math.PI * 2;
      const isBare = tp.density <= 0.01;
      const nBranches = isBare
        ? Math.min(14, Math.max(4, tp.branches))
        : Math.max(4, Math.min(11, Math.round(tp.branches * (scaleH < 0.85 ? 0.45 : 0.55))));
      const twR = tp.twigRad ?? 0.65;
      const twL = tp.twigLen ?? 0.85;
      const crownAnchors = [];

      for (let i = 0; i < nBranches; i++) {
        const u = nBranches > 1 ? i / (nBranches - 1) : 1;
        const a = phase0 + i * 2.39996 + r() * 0.28 * tp.twist;
        const tier = isPine ? (Math.floor(u * 4) + 0.45 + 0.15 * r()) / 4 : u;
        const tAttach = tp.start + (0.97 - tp.start) * (isPine ? u + (tier - u) * 0.3 : u);
        const base = samplePoly(trunkPts, tAttach);
        const prof = crownProfile(u, tp.shape);
        const reach = h * tp.spread * prof * (0.85 + 0.25 * r());
        const rise = isUmbrella
          ? (h * 0.88 - base[1]) * (0.75 + 0.2 * tp.lift + 0.1 * r())
          : (h - base[1]) * (tp.lift * (0.62 + 0.32 * u) + 0.12 * u + 0.11 * r());
        const bDelta = [Math.cos(a) * reach * (isUmbrella ? 0.95 : 0.78), rise * (isUmbrella ? 0.95 : 0.82), Math.sin(a) * reach * (isUmbrella ? 0.95 : 0.78)];
        const bLen = Math.hypot(bDelta[0], bDelta[1], bDelta[2]);
        const bRad = Math.max(0.04, rad0 * (0.46 - 0.36 * u) * twR);
        const bArch = isWillow ? 0.22 : isUmbrella ? 0.11 : 0.05 + 0.06 * r();
        const bPts = buildLimbPoints(base, bDelta, 5, 1, bArch, 0, rng);
        addSweep(bPts, bRad, Math.max(0.04, bRad * 0.22), { subdivisions: 6 });

        const tip1 = bPts[bPts.length - 1];
        crownAnchors.push({ pos: tip1, ang: a, u, reach });

        // L2 forks selektif
        const nForks = isBare ? Math.min(3, tp.forks) : (twR > 0.2 ? Math.min(2, Math.max(0, Math.round(tp.forks * 0.3))) : 0);
        for (let f = 0; f < nForks; f++) {
          const v = (f + 0.5 + r() * 0.2) / Math.max(1, nForks);
          const anchor = samplePoly(bPts, 0.38 + 0.58 * v);
          const phi = a + (f % 2 === 0 ? -1 : 1) * (0.55 + (1 - v) * 0.7 + r() * 0.2);
          const ext = Math.max(h * 0.07, bLen * (0.28 + 0.16 * (1 - v))) * twL;
          const fRise = isUmbrella ? (h * 0.92 - anchor[1]) * 0.65 : ext * (0.35 + tp.lift * 0.5 + 0.25 * r());
          const fRad = Math.max(0.036, bRad * (0.48 - 0.22 * v));
          const fPts = buildLimbPoints(anchor, [Math.cos(phi) * ext * 0.85, fRise, Math.sin(phi) * ext * 0.85], 4, 2, isWillow ? 0.18 : 0.02, 0, rng);
          addSweep(fPts, fRad, Math.max(V4_MIN_TUBE_R, fRad * 0.35), { subdivisions: 5 });
          if (!isBare) {
            crownAnchors.push({ pos: fPts[fPts.length - 1], ang: phi, u, reach: ext, isFork: true });
          }
          if (isBare && tp.shoots > 0) {
            const sOrig = fPts[fPts.length - 1];
            const sLen = Math.max(h * 0.05, ext * 0.45) * twL;
            const sPts = buildLimbPoints(sOrig, [Math.cos(phi + 0.7 * r()) * sLen, sLen * (0.3 - tp.droop * 0.9), Math.sin(phi + 0.7 * r()) * sLen], 3, 3, 0.1, 0, rng);
            addSweep(sPts, V4_MIN_TUBE_R, V4_MIN_TUBE_R, { subdivisions: 4 });
          }
        }
      }

      if (isBare) return;

      // Kanopi Willow: kubah atas + tirai svgExtrude menjuntai
      if (isWillow) {
        for (let i = 0; i < Math.min(6, crownAnchors.length); i++) {
          const ca = crownAnchors[i];
          const padR = Math.max(0.45, tp.leafSize * scaleH * (3.6 + 1.4 * tp.density));
          const skCap = addSketchPoly("willow_cap", makeFoliagePadPts(padR, padR * 0.9, 6, tp.jagged, leafRng));
          addFoliageExtrude(skCap, ca.pos[0], ca.pos[1] + 0.08, ca.pos[2], padR * 0.42, "y", [0.12 * r(), ca.ang, 0.12 * r()]);
          const maxDrop = Math.max(0.35, ca.pos[1] - 0.30);
          const dropH = Math.min(maxDrop, Math.max(0.45, h * tp.droop * (0.55 + 0.35 * leafRng())));
          const skCurt = addSketchPoly("willow_curt", makeWillowCurtainPts(padR * 0.95, dropH, 4, tp.jagged, leafRng));
          addFoliageExtrude(skCurt, ca.pos[0], ca.pos[1] - 0.05, ca.pos[2], padR * 0.35, "z", [0, ca.ang + Math.PI * 0.5, 0]);
        }
        return;
      }

      // Kanopi Broadleaf / Pine / Umbrella / Shrub: rak daun SVG bertingkat
      const padBaseScale = isUmbrella ? 4.8 : isPine ? 4.0 : isShrub ? 3.8 : 4.6;
      for (let i = 0; i < crownAnchors.length; i++) {
        const ca = crownAnchors[i];
        const forkMul = ca.isFork ? 0.78 : 1.0;
        const padR = Math.max(0.42, tp.leafSize * scaleH * padBaseScale * forkMul * (0.78 + 0.42 * tp.density) * (0.85 + 0.3 * leafRng()));
        const padD = isUmbrella
          ? Math.max(0.24, padR * 0.32)
          : Math.max(0.32, padR * (0.42 + 0.18 * tp.density));
        const pitch = (0.08 + 0.16 * tp.droop) * (r() * 0.5 + 0.5);
        const skId = addSketchPoly("leaf_pad", makeFoliagePadPts(padR * 1.12, padR * 0.95, isPine ? 5 : 6, tp.jagged, leafRng));
        addFoliageExtrude(skId, ca.pos[0], ca.pos[1], ca.pos[2], padD, "y", [pitch * Math.sin(ca.ang), ca.ang, -pitch * Math.cos(ca.ang)]);
        if (!ca.isFork && i % 2 === 0 && tp.shoots >= 2) {
          const skTop = addSketchPoly("leaf_subcap", makeFoliagePadPts(padR * 0.72, padR * 0.65, 5, tp.jagged, leafRng));
          addFoliageExtrude(skTop, ca.pos[0] + r() * 0.08, ca.pos[1] + padD * 0.55, ca.pos[2] + r() * 0.08, padD * 0.72, "y", [0.06 * r(), ca.ang + 0.9, 0.06 * r()]);
        }
      }
      // Puncak mahkota tengah
      if (tp.shoots >= 2 && crownAnchors.length >= 3) {
        const apexR = Math.max(0.32, tp.leafSize * scaleH * padBaseScale * 0.95);
        const skApex = addSketchPoly("leaf_apex", makeFoliagePadPts(apexR, apexR * 0.92, 7, tp.jagged, leafRng));
        addFoliageExtrude(skApex, ox + h * tp.lean * 0.92, h * (isShrub ? 0.65 : 0.96), oz + h * tp.lean * 0.32, apexR * 0.44, "y", [0.05 * r(), r() * 3, 0.05 * r()]);
      }
    };

    if (tp.grove) {
      growSingleTree(0, 0, 1.0, 0);
      const rG = mulberry32(tp.seed + 777);
      const d1 = tp.height * 0.26, a1 = rG() * Math.PI * 2;
      growSingleTree(Math.cos(a1) * d1, Math.sin(a1) * d1, 0.74, 101);
      const d2 = tp.height * 0.28, a2 = a1 + 2.2 + rG() * 0.8;
      growSingleTree(Math.cos(a2) * d2, Math.sin(a2) * d2, 0.64, 202);
    } else {
      growSingleTree(0, 0, 1.0, 0);
    }

    const parts = woodList.concat(leafList);

    // Hitung bounds analitik dari semua primitif SVG & geser supaya minY = 0
    const measureBounds = () => {
      let mnX = Infinity, mxX = -Infinity, mnY = Infinity, mxY = -Infinity, mnZ = Infinity, mxZ = -Infinity;
      const ex = (x, y, z) => {
        if (x < mnX) mnX = x; if (x > mxX) mxX = x;
        if (y < mnY) mnY = y; if (y > mxY) mxY = y;
        if (z < mnZ) mnZ = z; if (z > mxZ) mxZ = z;
      };
      for (const p of parts) {
        if (p.kind === "svgSweep") {
          const pts = p.pathPoints;
          for (let i = 0; i < pts.length; i++) {
            const pt = pts[i];
            const prev = pts[Math.max(0, i - 1)];
            const next = pts[Math.min(pts.length - 1, i + 1)];
            const dx = next.x - prev.x, dy = next.y - prev.y, dz = next.z - prev.z;
            const L = Math.hypot(dx, dy, dz);
            const dX = L > 1e-9 ? dx / L : 0, dY = L > 1e-9 ? dy / L : 1, dZ = L > 1e-9 ? dz / L : 0;
            const fX = Math.sqrt(Math.max(0, 1 - dX * dX));
            const fY = Math.sqrt(Math.max(0, 1 - dY * dY));
            const fZ = Math.sqrt(Math.max(0, 1 - dZ * dZ));
            const rr = Math.max(pt.sx || 0.04, pt.sy || 0.04);
            ex(pt.x - rr * fX, pt.y - rr * fY, pt.z - rr * fZ);
            ex(pt.x + rr * fX, pt.y + rr * fY, pt.z + rr * fZ);
          }
        } else if (p.kind === "svgExtrude") {
          const pts = sketchPts.get(p.sketchId) || [];
          const hd = (p.depth || 0.1) * 0.5;
          const pos = p.pos || [0, 0, 0];
          const [rx, ry, rz] = p.rot || [0, 0, 0];
          const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
          const rotPt = (lx, ly, lz) => {
            const y1 = ly * cx - lz * sx, z1 = ly * sx + lz * cx;
            const x2 = lx * cy + z1 * sy, z2 = -lx * sy + z1 * cy;
            const x3 = x2 * cz - y1 * sz, y3 = x2 * sz + y1 * cz;
            return [pos[0] + x3, pos[1] + y3, pos[2] + z2];
          };
          for (const [u, v] of pts) {
            for (const w of [-hd, hd]) {
              const [wx, wy, wz] = p.axis === "x" ? rotPt(w, u, v) : p.axis === "y" ? rotPt(u, w, v) : rotPt(u, v, w);
              ex(wx, wy, wz);
            }
          }
        } else if (p.kind === "svgRevolve") {
          const pts = sketchPts.get(p.sketchId) || [];
          const cx = p.cx || 0, cy = p.cy || 0, cz = p.cz || 0;
          for (const [rr, yy] of pts) {
            const ar = Math.abs(rr);
            ex(cx - ar, cy + yy, cz - ar);
            ex(cx + ar, cy + yy, cz + ar);
          }
        }
      }
      return { mnX, mxX, mnY, mxY, mnZ, mxZ };
    };

    let bnd = measureBounds();
    if (Number.isFinite(bnd.mnY) && Math.abs(bnd.mnY) > 1e-6) {
      const dy = -bnd.mnY;
      for (const p of parts) {
        if (p.kind === "svgSweep") {
          for (const pt of p.pathPoints) pt.y = +(pt.y + dy).toFixed(4);
        } else if (p.kind === "svgExtrude") {
          p.pos = [p.pos[0], +(p.pos[1] + dy).toFixed(4), p.pos[2]];
        } else if (p.kind === "svgRevolve") {
          p.cy = +(p.cy + dy).toFixed(4);
        }
      }
      bnd = measureBounds();
    }

    const partParents = { trunk: null };
    if (leafList.length) partParents.canopy = "trunk";
    const swayPart = leafList.length ? "canopy" : "trunk";
    const swayTracks = (() => {
      if (tp.density <= 0.01) return [[0,[0,0,0]], [0.5,[0.3,0,0.8]], [1,[0,0,0]]];
      if (tp.shape === 'conical' || tp.shape === 'pine' || tp.shape === 'columnar')
        return [[0,[0,0,0]], [0.5,[0.5,0.2,1.6]], [1,[0,0,0]]];
      if (tp.shape === 'willow' || tp.shape === 'oval')
        return [[0,[0,0,0]], [0.5,[1.2,0.6,3.0]], [1,[0,0,0]]];
      if (tp.shape === 'palm')
        return [[0,[0,0,0]], [0.5,[1.8,0.5,2.8]], [1,[0,0,0]]];
      if (tp.shape === 'bamboo')
        return [[0,[0,0,0]], [0.5,[1.4,0.3,3.2]], [1,[0,0,0]]];
      if (tp.shape === 'shrub')
        return [[0,[0,0,0]], [0.5,[0.6,0.6,1.6]], [1,[0,0,0]]];
      return [[0,[0,0,0]], [0.5,[0.7,0.4,2.0]], [1,[0,0,0]]];
    })();
    const animTable = {
      idle: { duration: 2.4, loop: true, tracks: { [swayPart]: swayTracks } }
    };
    const registryId = (tp.slot || "prop.flora.canopy|2").split("|")[0];

    const asset = {
      format: "forge-mesh-v4",
      id: "proc_tree_" + tp.seed,
      registryId,
      name: "proc_tree_" + tp.seed,
      category: "prop",
      rigKind: "vegetation",
      partParents,
      bones: {},
      animations: [{ name: "idle", tracks: [{ part: swayPart, axis: "rotZ", amp: 0.04, freq: 0.8 }] }],
      customAnimations: [],
      voxelScale: 1,
      sketches,
      parts,
    };

    return {
      asset,
      animTable,
      bounds: bnd,
      stats: {
        tubeCount: woodList.length,
        leafCount: leafList.length,
        partCount: parts.length,
        heightM: Math.max(0, (Number.isFinite(bnd.mxY) ? bnd.mxY : 0) - Math.min(0, Number.isFinite(bnd.mnY) ? bnd.mnY : 0)),
      },
      genMs: performance.now() - t0,
    };
  }

// --- Target ukuran kontrak V4 (meter) untuk flora pohon ---
const CONTRACT_TREE_TARGET_M = {
  'prop.flora.tall': [5.6, 6.8, 5.6],
  'prop.flora.bloom': [5.6, 6.8, 5.6],
  'prop.flora.canopy': [5.6, 6.8, 5.6],
  'prop.flora.dry': [5.6, 6.0, 5.6],
  'prop.flora.spreading': [5.6, 6.8, 5.6],
  'prop.flora.stalks': [4.8, 6.4, 4.8],
};

const SHAPES = ['oak', 'conical', 'pine', 'oval', 'umbrella', 'willow', 'palm', 'bamboo', 'shrub', 'columnar'];

function measureParts(parts) {
  let mnX = Infinity, mxX = -Infinity, mnY = Infinity, mxY = -Infinity, mnZ = Infinity, mxZ = -Infinity;
  for (const p of parts) {
    if (p.kind === 'tube') {
      for (const pt of p.points) {
        const r = pt.r;
        if (pt.x - r < mnX) mnX = pt.x - r; if (pt.x + r > mxX) mxX = pt.x + r;
        if (pt.y - r < mnY) mnY = pt.y - r; if (pt.y + r > mxY) mxY = pt.y + r;
        if (pt.z - r < mnZ) mnZ = pt.z - r; if (pt.z + r > mxZ) mxZ = pt.z + r;
      }
    } else {
      const pos = p.pos;
      if (pos[0] - p.rx < mnX) mnX = pos[0] - p.rx; if (pos[0] + p.rx > mxX) mxX = pos[0] + p.rx;
      if (pos[1] - p.ry < mnY) mnY = pos[1] - p.ry; if (pos[1] + p.ry > mxY) mxY = pos[1] + p.ry;
      if (pos[2] - p.rz < mnZ) mnZ = pos[2] - p.rz; if (pos[2] + p.rz > mxZ) mxZ = pos[2] + p.rz;
    }
  }
  return { mnX, mxX, mnY, mxY, mnZ, mxZ };
}

function groundParts(parts) {
  let rawMinY = Infinity;
  for (const p of parts) {
    if (p.kind === 'tube') { for (const pt of p.points) rawMinY = Math.min(rawMinY, pt.y - pt.r); }
    else rawMinY = Math.min(rawMinY, p.pos[1] - p.ry);
  }
  if (Number.isFinite(rawMinY) && Math.abs(rawMinY) > 1e-6) {
    const dy = -rawMinY;
    for (const p of parts) {
      if (p.kind === 'tube') { for (const pt of p.points) pt.y = +(pt.y + dy).toFixed(4); }
      else { p.pos = [+p.pos[0].toFixed(4), +(p.pos[1] + dy).toFixed(4), +p.pos[2].toFixed(4)]; }
    }
  }
}

/** Skala seragam aset supaya muat di target kontrak [W, H, D] meter, lalu grounding ulang. */
function fitAssetToTarget(asset, target) {
  if (!target) return asset;
  const parts = asset.parts || [];
  const b = measureParts(parts);
  const w = b.mxX - b.mnX, h = b.mxY - b.mnY, d = b.mxZ - b.mnZ;
  if (!(w > 0 && h > 0 && d > 0)) return asset;
  const s = Math.min(target[0] / w, target[1] / h, target[2] / d);
  for (const p of parts) {
    if (p.kind === 'tube') {
      for (const pt of p.points) {
        pt.x = +(pt.x * s).toFixed(4); pt.y = +(pt.y * s).toFixed(4); pt.z = +(pt.z * s).toFixed(4);
        pt.r = +Math.max(V4_MIN_TUBE_R, pt.r * s).toFixed(4);
      }
    } else {
      p.pos = [+(p.pos[0] * s).toFixed(4), +(p.pos[1] * s).toFixed(4), +(p.pos[2] * s).toFixed(4)];
      p.rx = +Math.max(0.01, p.rx * s).toFixed(4);
      p.ry = +Math.max(0.01, p.ry * s).toFixed(4);
      p.rz = +Math.max(0.01, p.rz * s).toFixed(4);
    }
  }
  groundParts(parts);
  return asset;
}

/** Validasi aturan kontrak pohon V4. Mengembalikan { errors, bounds, stats }. */
function validateAsset(asset) {
  const errors = [];
  const parts = asset.parts || [];
  if (asset.format !== 'forge-mesh-v4') errors.push('format harus "forge-mesh-v4"');
  if (asset.category !== 'prop') errors.push('category harus "prop"');
  if (asset.rigKind !== 'vegetation') errors.push('rigKind harus "vegetation"');
  if (!/^prop\.flora\.(tall|bloom|canopy|dry|spreading|stalks)$/.test(String(asset.registryId || ''))) {
    errors.push('registryId harus prop.flora.{tall|bloom|canopy|dry|spreading|stalks}');
  }
  let tubeCount = 0, leafCount = 0;
  for (const p of parts) {
    if (p.kind === 'tube') {
      tubeCount++;
      for (const pt of p.points) {
        if (!(pt.r >= V4_MIN_TUBE_R)) { errors.push('tube radius < 0.035 m'); break; }
      }
    } else if (p.kind === 'ellipsoid') {
      leafCount++;
      if (/canopy|leaf|foliage/i.test(String(p.part || '')) && p.opacity !== 0.4) {
        errors.push('part kanopi/daun wajib opacity 0.4 (part: ' + p.part + ')');
        break;
      }
    }
  }
  const b = measureParts(parts);
  if (Math.abs(b.mnY) > 0.05) errors.push('minY=' + b.mnY.toFixed(3) + ' m (harus dalam ±0.05 m)');
  const names = new Set(parts.map((p) => p.part));
  const parents = asset.partParents || {};
  for (const n of names) {
    if (!(n in parents)) { errors.push('part "' + n + '" belum ada di partParents'); continue; }
    const seen = new Set([n]);
    let cur = parents[n];
    while (cur) {
      if (seen.has(cur)) { errors.push('partParents siklus di "' + n + '"'); break; }
      seen.add(cur);
      cur = parents[cur];
    }
  }
  if (!Array.isArray(asset.animations) || !asset.animations.some((a) => a && a.name === 'idle')) {
    errors.push('animations wajib berisi klip "idle"');
  }
  return {
    errors,
    bounds: { w: b.mxX - b.mnX, h: b.mxY - b.mnY, d: b.mxZ - b.mnZ, minY: b.mnY },
    stats: { tubeCount, leafCount, partCount: parts.length },
  };
}

/**
 * Bungkus aset V4 jadi entry tema siap tempel ke theme.entries[].
 * Bentuk: { id, name, at, registryId, gameSlot, assetKind, themeId?, v4 }.
 * Hydrator engine membaca aset dari entry.v4 (entries[].v4), jadi entry ini mandiri.
 */
function makeEntry(asset, tp, presetName, nameOverride, themeId) {
  const [registryId, variantStr] = String((tp && tp.slot) || 'prop.flora.canopy|2').split('|');
  const entry = {
    id: (themeId ? themeId + '_' : 'tree_') + registryId.replace(/\./g, '_'),
    name: (nameOverride || presetName || asset.name || 'Tree') + ' (' + registryId + ')',
    at: Date.now(),
    registryId,
    gameSlot: { kind: 'tree', variant: Number(variantStr) || 0 },
    assetKind: 'prop',
    v4: asset,
  };
  if (themeId) entry.themeId = themeId;
  return entry;
}

const TREE_NUM_KEYS = ['seed', 'height', 'radius', 'flare', 'bend', 'lean', 'branches', 'start', 'spread', 'lift', 'twist', 'forks', 'shoots', 'droop', 'density', 'leafSize', 'jagged', 'twigRad', 'twigLen'];
const TREE_STR_KEYS = ['shape', 'bark', 'leaf', 'tips', 'slot'];
const TREE_BOOL_KEYS = ['grove'];
const FLAG_TO_KEY = {
  '--seed': 'seed', '--height': 'height', '--radius': 'radius', '--flare': 'flare', '--bend': 'bend',
  '--lean': 'lean', '--branches': 'branches', '--start': 'start', '--spread': 'spread', '--lift': 'lift',
  '--twist': 'twist', '--forks': 'forks', '--shoots': 'shoots', '--twig-rad': 'twigRad', '--twig-len': 'twigLen',
  '--droop': 'droop', '--density': 'density', '--leaf-size': 'leafSize', '--jagged': 'jagged',
  '--shape': 'shape', '--bark': 'bark', '--leaf': 'leaf', '--tips': 'tips', '--slot': 'slot',
};

const USAGE = `tree-v4.mjs — generator pohon Battle2 format forge-mesh-v4 (standalone, tanpa dependensi).

Pemakaian:
  node scripts/tree-v4.mjs --preset "English Oak" [opsi] [--out file.json]

Opsi umum:
  --preset <nama>     Preset pohon (lihat --list-presets). Default: "English Oak".
  --slot <reg|var>    Ganti slot kontrak, mis. prop.flora.tall|0 (registryId ikut).
  --fit               Skala seragam agar muat target ukuran kontrak slot (lihat kontrak).
  --entry             Output entry tema siap tempel (entry.v4 = aset), bukan aset mentah.
  --theme <id>        ID tema untuk --entry (id entry jadi <theme>_<registryId>, isi themeId).
  --id <id>           Override asset.id (mis. proc_tree_334).
  --name <nama>       Override asset.name.
  --params <json|file> Objek parameter (JSON string atau path file) untuk override preset.
  --out <file>        Tulis ke file. Tanpa --out, JSON ke stdout.
  --list-presets      Daftar preset beserta slot, shape, tinggi.
  --help              Bantuan ini.
  --quiet             Sembunyikan ringkasan/validasi di stderr.

Parameter pohon (override preset, campur dengan preset):
  --shape <oak|conical|pine|oval|umbrella|willow|palm|bamboo|shrub|columnar>
  --seed <int>        --height <m>        --radius <m>       --flare <0..1.5>
  --bend <0..1.5>     --lean <-0.45..0.45> --branches <int>  --start <0.06..0.8>
  --spread <..>       --lift <..>         --twist <0..1.4>   --forks <1..12>
  --shoots <0..8>     --twig-rad <x>      --twig-len <x>     --droop <0..1.2>
  --density <0..1>    --leaf-size <m>     --jagged <0..1>
  --bark <#hex>       --leaf <#hex>       --tips <#hex>
  --grove             --no-grove

Contoh:
  node scripts/tree-v4.mjs --preset "Blue Spruce" --out blue_spruce.json
  node scripts/tree-v4.mjs --preset "Cherry Bloom" --seed 42 --leaf "#e0558a" --entry --out bloom_entry.json
  node scripts/tree-v4.mjs --preset "Bamboo Grove" --slot prop.flora.stalks|5 --out stalks.json
  node scripts/tree-v4.mjs --preset "English Oak" --params '{"height":7.0,"density":0.9}' --out oak.json
`;

function parseArgv(argv) {
  const opts = { flags: {}, tree: {}, extra: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error('Nilai untuk ' + a + ' tidak ada');
      return argv[++i];
    };
    if (a === '--help' || a === '-h') { opts.flags.help = true; }
    else if (a === '--list-presets') { opts.flags.list = true; }
    else if (a === '--entry') { opts.flags.entry = true; }
    else if (a === '--fit') { opts.flags.fit = true; }
    else if (a === '--quiet') { opts.flags.quiet = true; }
    else if (a === '--grove') { opts.tree.grove = true; }
    else if (a === '--no-grove') { opts.tree.grove = false; }
    else if (a === '--preset') { opts.extra.preset = next(); }
    else if (a === '--out') { opts.extra.out = next(); }
    else if (a === '--id') { opts.extra.id = next(); }
    else if (a === '--name') { opts.extra.name = next(); }
    else if (a === '--theme') { opts.extra.theme = next(); }
    else if (a === '--params') {
      const v = next();
      let obj;
      if (fs.existsSync(v)) obj = JSON.parse(fs.readFileSync(v, 'utf8'));
      else obj = JSON.parse(v);
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('--params harus objek JSON');
      Object.assign(opts.tree, obj);
    }
    else if (FLAG_TO_KEY[a]) {
      const key = FLAG_TO_KEY[a];
      const v = next();
      if (TREE_NUM_KEYS.includes(key)) {
        const n = Number(v);
        if (!Number.isFinite(n)) throw new Error('Nilai ' + a + ' harus angka: ' + v);
        opts.tree[key] = n;
      } else if (TREE_STR_KEYS.includes(key)) {
        opts.tree[key] = String(v);
      } else {
        opts.tree[key] = v;
      }
    }
    else { throw new Error('Argumen tidak dikenal: ' + a + ' (pakai --help)'); }
  }
  return opts;
}

function printPresets() {
  const rows = Object.entries(TREE_PRESETS).map(([name, tp]) => ({
    name,
    slot: tp.slot,
    shape: tp.shape,
    height: tp.height,
    seed: tp.seed,
  }));
  const wN = Math.max(...rows.map((r) => r.name.length));
  for (const r of rows) {
    console.log(r.name.padEnd(wN) + '  ' + String(r.slot).padEnd(22) + '  ' + String(r.shape).padEnd(9) + '  h=' + r.height + 'm  seed=' + r.seed);
  }
}

function normalizeTree(tp) {
  const out = Object.assign({}, tp);
  if (typeof out.bark === 'string') out.bark = out.bark.toLowerCase();
  if (typeof out.leaf === 'string') out.leaf = out.leaf.toLowerCase();
  if (typeof out.tips === 'string') out.tips = out.tips.toLowerCase();
  for (const k of ['bark', 'leaf', 'tips']) {
    if (!/^#[0-9a-f]{6}$/.test(String(out[k] || ''))) throw new Error('Warna ' + k + ' harus #rrggbb: ' + out[k]);
  }
  if (!SHAPES.includes(out.shape)) throw new Error('shape tidak dikenal: ' + out.shape + ' (pilihan: ' + SHAPES.join(', ') + ')');
  if (typeof out.slot !== 'string' || !/^prop\.flora\.(tall|bloom|canopy|dry|spreading|stalks)\|[0-5]$/.test(out.slot)) {
    throw new Error('slot harus prop.flora.{tall|bloom|canopy|dry|spreading|stalks}|<0..5>, dapat: ' + out.slot);
  }
  if (!(out.height > 0)) throw new Error('height harus > 0');
  if (!(out.radius > 0)) throw new Error('radius harus > 0');
  return out;
}

function main() {
  let opts;
  try { opts = parseArgv(process.argv.slice(2)); }
  catch (e) { console.error('Error: ' + e.message); process.exit(2); }
  if (opts.flags.help) { console.log(USAGE); return; }
  if (opts.flags.list) { printPresets(); return; }

  const presetName = opts.extra.preset || 'English Oak';
  const basePreset = TREE_PRESETS[presetName];
  if (!basePreset) {
    console.error('Error: preset "' + presetName + '" tidak ada. Pakai --list-presets.');
    process.exit(2);
  }
  if ('voxCm' in opts.tree) delete opts.tree.voxCm; // hanya untuk render, bukan JSON
  let tp;
  try {
    tp = normalizeTree(Object.assign({}, basePreset, opts.tree));
  } catch (e) { console.error('Error: ' + e.message); process.exit(2); }

  const res = generateV4Tree(tp);
  const asset = res.asset;
  if (opts.extra.id) asset.id = opts.extra.id;
  if (opts.extra.name) asset.name = opts.extra.name;
  if (opts.flags.fit) {
    const target = CONTRACT_TREE_TARGET_M[asset.registryId];
    if (target) fitAssetToTarget(asset, target);
  }

  const check = validateAsset(asset);
  const out = opts.flags.entry ? makeEntry(asset, tp, presetName, opts.extra.name, opts.extra.theme) : asset;
  const json = JSON.stringify(out, null, 2) + '\n';
  if (opts.extra.out) fs.writeFileSync(opts.extra.out, json);
  else process.stdout.write(json);

  if (!opts.flags.quiet) {
    const b = check.bounds, st = check.stats;
    process.stderr.write(
      'tree-v4: preset="' + presetName + '" slot=' + tp.slot + ' registryId=' + asset.registryId +
      ' seed=' + tp.seed + ' | parts=' + st.partCount + ' (tube ' + st.tubeCount + ', daun ' + st.leafCount + ')' +
      ' | ukuran=' + b.w.toFixed(2) + ' x ' + b.h.toFixed(2) + ' x ' + b.d.toFixed(2) + ' m, minY=' + b.minY.toFixed(3) + ' m' +
      (opts.extra.out ? ' | -> ' + opts.extra.out : '') + '\n'
    );
    for (const err of check.errors) process.stderr.write('  [ERR] ' + err + '\n');
    if (check.errors.length === 0) process.stderr.write('  Kontrak pohon V4: OK\n');
  }
  if (check.errors.length > 0) process.exit(1);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();

export {
  TREE_PRESETS,
  V4_MIN_TUBE_R,
  CONTRACT_TREE_TARGET_M,
  SHAPES,
  generateV4Tree,
  fitAssetToTarget,
  validateAsset,
  makeEntry,
};
