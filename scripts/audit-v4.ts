/**
 * audit-v4.ts — Fast CLI contract validator & optional visual SVG contact-sheet
 * generator for `battle2-theme-v4` / `forge-mesh-v4` theme JSON files.
 *
 * Usage:
 *   npx tsx scripts/audit-v4.ts data/voxel-themes/kerajaan_gorila_v4.json
 *   npx tsx scripts/audit-v4.ts data/voxel-themes/kerajaan_gorila_v4.json --svg /tmp/v4_preview.svg
 */

import fs from 'fs';
import path from 'path';
import { normalizeCustomMidiSong, type ThemeMusicSongInput } from '../src/lib/snesMidi';
import { buildV4BoundsProxy } from '../src/standalone/voxelSources';
import { CONTRACT_TARGET_M, measureV4Bounds } from './v4/contract';

type P = Record<string, unknown>;

function renderIsoSvgContactSheet(assets: P[], outPath: string): void {
  const cols = 6;
  const cellW = 190;
  const cellH = 160;
  const rows = Math.ceil(assets.length / cols);
  const svgW = cols * cellW;
  const svgH = rows * cellH;
  const chunks: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}" font-family="monospace">`,
    `<rect width="100%" height="100%" fill="#1e1913"/>`,
  ];

  assets.forEach((a, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const ox = col * cellW;
    const oy = row * cellH;
    const parts = (a.parts as P[]) || [];
    const b = measureV4Bounds(parts);
    const cx = (b.mnX + b.mxX) * 0.5;
    const cz = (b.mnZ + b.mxZ) * 0.5;
    const span = Math.max(0.5, b.mxX - b.mnX, b.mxY - b.mnY, b.mxZ - b.mnZ);
    const sc = 88 / span;
    const baseX = ox + cellW * 0.5;
    const baseY = oy + cellH * 0.78;
    const iso = (x: number, y: number, z: number): [number, number] => {
      const lx = x - cx, ly = y - b.mnY, lz = z - cz;
      return [baseX + (lx - lz) * 0.72 * sc, baseY + ((lx + lz) * 0.36 - ly * 0.92) * sc];
    };

    chunks.push(`<rect x="${ox + 4}" y="${oy + 4}" width="${cellW - 8}" height="${cellH - 8}" rx="6" fill="#2a2219" stroke="#5a452b"/>`);
    const drawItems: Array<{ depth: number; svg: string }> = [];
    for (const p of parts) {
      const k = String(p.kind || '');
      const color = String(p.color || '#999');
      const pos = (p.pos as [number, number, number]) ?? [0, 0, 0];
      if (k === 'cylinder' || k === 'cone') {
        const [x0, y0] = iso(Number(p.x0), Number(p.y0), Number(p.z0));
        const [x1, y1] = iso(Number(p.x1), Number(p.y1), Number(p.z1));
        const sw = Math.max(1.5, Number(p.rBot ?? p.r ?? 0.05) * 2 * sc);
        const depth = (Number(p.x0) + Number(p.x1) + Number(p.z0) + Number(p.z1)) * 0.5;
        drawItems.push({ depth, svg: `<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}" stroke="${color}" stroke-width="${sw.toFixed(1)}" stroke-linecap="round"/>` });
      } else if (k === 'ellipsoid' || k === 'box' || k === 'beveledBox' || k === 'taperedBox') {
        const px = Number(p.cx ?? pos[0]), py = Number(p.cy ?? pos[1]), pz = Number(p.cz ?? pos[2]);
        const [sx, sy] = iso(px, py, pz);
        const rx = Math.max(2, Number(p.rx ?? Number(p.sx ?? 0.2) * 0.5) * sc);
        const ry = Math.max(2, Number(p.ry ?? Number(p.sy ?? 0.2) * 0.5) * sc);
        const depth = px + pz;
        drawItems.push({ depth, svg: `<ellipse cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="${color}" stroke="#00000055" stroke-width="0.6"/>` });
      } else if (k === 'tube' && Array.isArray(p.points)) {
        const pts = (p.points as Array<{ x: number; y: number; z: number }>).map((pt) => iso(pt.x, pt.y, pt.z).map((v) => v.toFixed(1)).join(',')).join(' ');
        drawItems.push({ depth: 0, svg: `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2"/>` });
      }
    }
    drawItems.sort((u, v) => u.depth - v.depth);
    for (const it of drawItems) chunks.push(it.svg);

    const reg = String(a.registryId || a.id || '');
    const dim = `${(b.mxX - b.mnX).toFixed(1)}×${(b.mxY - b.mnY).toFixed(1)}×${(b.mxZ - b.mnZ).toFixed(1)}m`;
    chunks.push(`<text x="${ox + 10}" y="${oy + 18}" fill="#f5dfad" font-size="9">${reg}</text>`);
    chunks.push(`<text x="${ox + 10}" y="${oy + cellH - 10}" fill="#b6a489" font-size="8.5">${dim} · ${parts.length}p</text>`);
  });

  chunks.push(`</svg>`);
  fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
  fs.writeFileSync(outPath, chunks.join('\n'));
}

function main() {
  const args = process.argv.slice(2);
  const fileArg = args.find((a) => !a.startsWith('--'));
  const svgIdx = args.indexOf('--svg');
  const svgOut = svgIdx >= 0 ? args[svgIdx + 1] : undefined;

  if (!fileArg) {
    console.error('Usage: npx tsx scripts/audit-v4.ts <theme-v4.json> [--svg out.svg]');
    process.exit(1);
  }

  const raw = JSON.parse(fs.readFileSync(fileArg, 'utf8')) as P;
  const assets = (Array.isArray(raw.assetsV4) ? raw.assetsV4 : [raw]) as P[];
  const entries = Array.isArray(raw.entries) ? (raw.entries as P[]) : [];
  const errors: string[] = [];
  const warnings: string[] = [];

  if (raw.assetsV4) {
    if (raw.format !== 'battle2-theme-v4') warnings.push(`format bukan "battle2-theme-v4" (ditemukan: ${raw.format})`);
    if (entries.length !== 45) warnings.push(`jumlah entries = ${entries.length} (kontrak meminta 45)`);
    for (const k of ['bakeSettings', 'projectiles', 'textConfig', 'factions']) {
      if (!raw[k]) warnings.push(`metadata opsional/direkomendasikan hilang: ${k}`);
    }
  }

  let okProxy = 0;
  for (const a of assets) {
    const reg = String(a.registryId || a.id || '?');
    const parts = (a.parts as P[]) || [];
    if (!parts.length) {
      errors.push(`${reg}: parts[] kosong`);
      continue;
    }
    const b = measureV4Bounds(parts);
    const w = b.mxX - b.mnX;
    const h = b.mxY - b.mnY;
    const d = b.mxZ - b.mnZ;

    const mustGround = reg.startsWith('prop.flora.') || reg.startsWith('prop.scatter.') || reg.startsWith('structure.') || reg.startsWith('wall.');
    if (mustGround && (b.mnY > 0.05 || b.mnY < -0.05)) {
      errors.push(`${reg}: minY=${b.mnY.toFixed(2)}m — aset statis/flora WAJIB menapak tanah (minY≈0, batang/fondasi tidak boleh melayang)`);
    } else if (b.mnY < -0.15 || b.mnY > 0.15) {
      warnings.push(`${reg}: minY=${b.mnY.toFixed(2)}m (sebaiknya ~0.00m menapak tanah)`);
    }

    const tgt = /^(wall\.|structure\.|siege\.|prop\.flora\.)/.test(reg) ? CONTRACT_TARGET_M[reg] : undefined;
    if (tgt && (reg.startsWith('wall.') || reg.startsWith('structure.'))) {
      const rh = h / tgt[1];
      const rw = w / tgt[0];
      if (rh < 0.7 || rh > 1.45 || rw < 0.7 || rw > 1.45) {
        errors.push(`${reg}: ukuran [${w.toFixed(1)}, ${h.toFixed(1)}, ${d.toFixed(1)}]m melenceng jauh dari kontrak [${tgt.join(', ')}]m`);
      }
    }

    const combatKind = String(a.combatKind || '');
    const isPoleOrStaff = reg === 'support.field_medic' || reg === 'char.heavy_melee' || combatKind === 'spear';
    const isFirearm = combatKind === 'pistol' || combatKind === 'rifle';
    for (const p of parts) {
      if (p.part === 'weaponR' && (p.kind === 'cylinder' || p.kind === 'cone')) {
        const dy = Math.abs(Number(p.y1) - Number(p.y0));
        const dz = Number(p.z1) - Number(p.z0);
        const len = Math.hypot(Number(p.x1) - Number(p.x0), dy, dz);
        if (len >= 0.4) {
          if (dz < -0.25) {
            errors.push(`${reg}: weaponR (${p.kind}) mengarah ke belakang -Z (dz=${dz.toFixed(2)})!`);
          } else if (isFirearm && dz < dy) {
            errors.push(`${reg}: laras ${combatKind} weaponR (${p.kind}) harus mengarah dominan +Z (dy=${dy.toFixed(2)}, dz=${dz.toFixed(2)}).`);
          } else if (!isPoleOrStaff && !isFirearm && dz < dy * 0.5) {
            warnings.push(`${reg}: weaponR (${p.kind}) mengarah cukup tegak (dy=${dy.toFixed(2)}, dz=${dz.toFixed(2)}) — pastikan bilah tidak menembus bahu.`);
          }
        }
      }
    }

    const partNames = new Set(parts.map((p) => String(p.part || '')));
    if (reg === 'char.fast_assault' || reg === 'char.mobile_skirmisher') {
      const hasMount = ['mountLegFL', 'mountLegFR', 'mountLegBL', 'mountLegBR'].every((n) => partNames.has(n));
      if (!hasMount) {
        warnings.push(`${reg}: unit penunggang belum memisahkan mountLegFL/FR/BL/BR dari pelvis`);
      }
    }

    try {
      const proxy = buildV4BoundsProxy(a, { voxelCm: 10 });
      if (Object.keys(proxy.parts).length > 0 && (proxy as unknown as P).__v4) okProxy++;
      else errors.push(`${reg}: buildV4BoundsProxy kosong`);
    } catch (err) {
      errors.push(`${reg}: buildV4BoundsProxy throw: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // Validate music (4 slots) & sfx (8 slots) against engine schema (theme files only)
  if (raw.assetsV4) {
    const music = (raw.music ?? {}) as Record<string, unknown>;
    for (const slot of ['menu', 'battle', 'victory', 'defeat'] as const) {
      const rawSlot = music[slot] as ThemeMusicSongInput | undefined;
      if (!rawSlot || typeof rawSlot !== 'object') {
        errors.push(`music.${slot}: slot wajib tidak ada`);
        continue;
      }
      if (typeof rawSlot.totalSteps !== 'number' || !Number.isFinite(rawSlot.totalSteps)) {
        errors.push(`music.${slot}: wajib punya totalSteps (integer 16th note, bukan bars)`);
      }
      if (Array.isArray(rawSlot.channels) && rawSlot.channels.length > 8) {
        errors.push(`music.${slot}: maksimal 8 channel (ditemukan ${rawSlot.channels.length})`);
      }
      const normalized = normalizeCustomMidiSong(rawSlot, `audit_${slot}`, slot === 'menu' || slot === 'battle');
      if (!normalized) {
        errors.push(`music.${slot}: format tidak valid (notes wajib tuple [step, midi, dur, vel])`);
      }
    }

    const sfx = (raw.sfx ?? {}) as Record<string, unknown>;
    for (const slot of ['ranged', 'melee', 'heavyArtillery', 'directArtillery', 'horn', 'drum', 'collapse', 'click'] as const) {
      const patch = sfx[slot] as P | undefined;
      if (!patch || typeof patch !== 'object') {
        errors.push(`sfx.${slot}: slot wajib tidak ada`);
        continue;
      }
      const sample = typeof patch.sample === 'string' ? patch.sample.trim() : '';
      const layers = Array.isArray(patch.layers) ? (patch.layers as P[]) : [];
      if (sample) {
        const clean = sample.replace(/^\.?\//, '').replace(/^audio\//, '');
        const samplePath = path.resolve('public/audio', clean);
        if (!fs.existsSync(samplePath)) {
          errors.push(`sfx.${slot}: sample "${sample}" tidak ditemukan di public/audio/`);
        }
      }
      if (!sample && layers.length === 0) {
        errors.push(`sfx.${slot}: wajib punya sample (public/audio/*.mp3) atau layers (1..6)`);
      }
      if (layers.length > 6) {
        errors.push(`sfx.${slot}: maksimal 6 layer (ditemukan ${layers.length})`);
      }
      for (let li = 0; li < layers.length; li++) {
        const l = layers[li];
        if (!l || (l.kind !== 'tone' && l.kind !== 'noise')) {
          errors.push(`sfx.${slot}.layers[${li}]: wajib punya kind: 'tone' | 'noise' (bukan type)`);
        }
        if (typeof l?.fStart !== 'number' || !Number.isFinite(l.fStart) || l.fStart <= 0) {
          errors.push(`sfx.${slot}.layers[${li}]: wajib punya fStart > 0 (bukan freq/f0/cutoff)`);
        }
        if (typeof l?.dur !== 'number' || !Number.isFinite(l.dur) || l.dur <= 0) {
          errors.push(`sfx.${slot}.layers[${li}]: wajib punya dur > 0`);
        }
      }
    }
  }

  if (svgOut) {
    renderIsoSvgContactSheet(assets, svgOut);
    console.log(`SVG contact sheet: ${path.resolve(svgOut)}`);
  }

  console.log(`Audit V4: ${assets.length} aset, ${okProxy} proxy ok, ${errors.length} error, ${warnings.length} warning`);
  for (const w of warnings) console.warn(`  [WARN] ${w}`);
  for (const e of errors) console.error(`  [ERR]  ${e}`);
  if (errors.length > 0) process.exit(1);
}

main();
