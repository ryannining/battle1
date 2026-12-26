// @ts-nocheck — faithful port of voxelgel converter (typed incrementally later)
import type { VoxelCharacter } from '../types/voxel';

// Ported from voxelgel `reconstruct2x4ImageToBattle1` (2x4 orthographic sheet:
// row0 = albedo, row1 = segmentation colors Head/Torso/Pelvis/Limb/Boot).
// Output: battle1 rig in rig:'fk' with rest/move/attack/death clips.
// NOTE: assumes the sheet layout 2 rows x 4 views (front, right, back, left).
const IMG_SEG_COLORS = [
        ["head",      [250, 250,  15]],
        ["torso",     [245,  20,  20]],
        ["pelvis",    [250, 128,  15]],
        ["right_arm", [ 10,  15, 155]],
        ["left_arm",  [ 20, 185, 250]],
        ["hand",      [ 25, 245, 245]],
        ["sword",     [ 30, 245,  30]],
        ["right_leg", [245,  25, 245]],
        ["left_leg",  [140,  15, 145]],
        ["boot",      [250, 105, 180]],
      ];

      const PALETTE_KEYS = "123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

const PART_SEG_HEX = {
        pelvis:  [250, 128, 15],
        torso:   [245,  20, 20],
        head:    [250, 240, 25],
        armR:    [ 15,  45, 220],
        armL:    [ 25, 190, 250],
        weaponR: [ 30, 235,  45],
        legR:    [235,  35, 225],
        legL:    [150,  25, 175],
      };

function quantizeMedianCut(rgbs, maxColors) {
        const n = rgbs.length;
        if (n === 0) return { palette: { "1": "#888888" }, indices: new Int32Array(0) };
        let buckets = [Array.from({ length: n }, (_, i) => i)];

        while (buckets.length < maxColors) {
          let bestIdx = -1, bestSpan = -1, bestCh = 0;
          for (let b = 0; b < buckets.length; b++) {
            const idxs = buckets[b];
            if (idxs.length <= 1) continue;
            let minR = 255, maxR = 0, minG = 255, maxG = 0, minB = 255, maxB = 0;
            for (let i = 0; i < idxs.length; i++) {
              const c = rgbs[idxs[i]];
              if (c[0] < minR) minR = c[0]; if (c[0] > maxR) maxR = c[0];
              if (c[1] < minG) minG = c[1]; if (c[1] > maxG) maxG = c[1];
              if (c[2] < minB) minB = c[2]; if (c[2] > maxB) maxB = c[2];
            }
            const spans = [maxR - minR, maxG - minG, maxB - minB];
            let ch = 0;
            if (spans[1] > spans[ch]) ch = 1;
            if (spans[2] > spans[ch]) ch = 2;
            if (spans[ch] > bestSpan) {
              bestSpan = spans[ch];
              bestIdx = b;
              bestCh = ch;
            }
          }
          if (bestIdx < 0 || bestSpan < 4) break;
          const idxs = buckets.splice(bestIdx, 1)[0];
          idxs.sort((a, b) => rgbs[a][bestCh] - rgbs[b][bestCh]);
          const mid = idxs.length >> 1;
          buckets.push(idxs.slice(0, mid), idxs.slice(mid));
        }

        const centroids = buckets.map((idxs) => {
          let sr = 0, sg = 0, sb = 0;
          for (let i = 0; i < idxs.length; i++) {
            const c = rgbs[idxs[i]];
            sr += c[0]; sg += c[1]; sb += c[2];
          }
          const k = idxs.length;
          return [Math.round(sr / k), Math.round(sg / k), Math.round(sb / k)];
        });
        centroids.sort((a, b) => (a[0] * 0.299 + a[1] * 0.587 + a[2] * 0.114) - (b[0] * 0.299 + b[1] * 0.587 + b[2] * 0.114));

        const palette = {};
        for (let i = 0; i < centroids.length; i++) {
          const [r, g, b] = centroids[i];
          palette[PALETTE_KEYS[i]] =
            "#" + [r, g, b].map((x) => Math.max(0, Math.min(255, x)).toString(16).padStart(2, "0")).join("").toUpperCase();
        }
        const indices = new Int32Array(n);
        for (let i = 0; i < n; i++) {
          const c = rgbs[i];
          let best = 0, bestD = 1e9;
          for (let j = 0; j < centroids.length; j++) {
            const dr = c[0] - centroids[j][0];
            const dg = c[1] - centroids[j][1];
            const db = c[2] - centroids[j][2];
            const d = dr * dr + dg * dg + db * db;
            if (d < bestD) { bestD = d; best = j; }
          }
          indices[i] = best;
        }
        return { palette, indices };
      }

      function keepSingleLargest3D(mask, nx, ny, nz) {
        const total = nx * ny * nz;
        const visited = new Uint8Array(total);
        const strideX = ny * nz;
        let bestComp = [];
        const q = [];

        for (let idx = 0; idx < total; idx++) {
          if (!mask[idx] || visited[idx]) continue;
          visited[idx] = 1;
          q.length = 0;
          q.push(idx);
          const comp = [];
          let head = 0;
          while (head < q.length) {
            const cur = q[head++];
            comp.push(cur);
            const x = Math.floor(cur / strideX);
            const rem = cur - x * strideX;
            const y = Math.floor(rem / nz);
            const z = rem - y * nz;
            for (let dx = -1; dx <= 1; dx++) {
              const x2 = x + dx; if (x2 < 0 || x2 >= nx) continue;
              for (let dy = -1; dy <= 1; dy++) {
                const y2 = y + dy; if (y2 < 0 || y2 >= ny) continue;
                for (let dz = -1; dz <= 1; dz++) {
                  const z2 = z + dz; if (z2 < 0 || z2 >= nz) continue;
                  const ni = x2 * strideX + y2 * nz + z2;
                  if (mask[ni] && !visited[ni]) {
                    visited[ni] = 1;
                    q.push(ni);
                  }
                }
              }
            }
          }
          if (comp.length > bestComp.length) bestComp = comp;
        }
        const out = new Uint8Array(total);
        for (let i = 0; i < bestComp.length; i++) out[bestComp[i]] = 1;
        return out;
      }

export function reconstruct2x4ImageToVoxelCharacter(imgEl, targetHeight, maxColors, charName, poseMode = "auto", kind: string = "character") {
        const __wt = typeof poseMode === 'string' && poseMode.includes(':') ? poseMode.split(':').pop() : '';
        const weaponType: string = __wt || 'auto';
        poseMode = typeof poseMode === 'string' ? poseMode.split(':')[0] : 'auto';
        const wImg = imgEl.naturalWidth || imgEl.width;
        const hImg = imgEl.naturalHeight || imgEl.height;
        const cv = document.createElement("canvas");
        cv.width = wImg; cv.height = hImg;
        const ctx = cv.getContext("2d");
        ctx.drawImage(imgEl, 0, 0);
        const full = ctx.getImageData(0, 0, wImg, hImg).data;

        const rh = Math.floor(hImg / 2);
        const cw = Math.floor(wImg / 4);

        // Extract 4 columns for Row 0 (albedo) and Row 1 (seg)
        const albCells = [];
        const segIds = [];
        const fgMasks = [];
        const torsoCxs = [];
        let yTop = rh, yBot = 0;

        for (let c = 0; c < 4; c++) {
          const alb = new Uint8Array(cw * rh * 3);
          const sid = new Int8Array(cw * rh).fill(-1);
          const fg = new Uint8Array(cw * rh);
          let tSumX = 0, tCnt = 0, fSumX = 0, fCnt = 0;

          for (let y = 0; y < rh; y++) {
            for (let x = 0; x < cw; x++) {
              const p0 = ((y * wImg) + (c * cw + x)) * 4;
              const p1 = (((rh + y) * wImg) + (c * cw + x)) * 4;
              const o3 = (y * cw + x) * 3;
              alb[o3] = full[p0]; alb[o3 + 1] = full[p0 + 1]; alb[o3 + 2] = full[p0 + 2];

              const sr = full[p1], sg = full[p1 + 1], sb = full[p1 + 2];
              const sat = Math.max(sr, sg, sb) - Math.min(sr, sg, sb);
              if (sat >= 45 && Math.min(sr, sg, sb) < 225) {
                let bestI = -1, bestD = 115 * 115;
                for (let k = 0; k < IMG_SEG_COLORS.length; k++) {
                  const ref = IMG_SEG_COLORS[k][1];
                  const d = (sr - ref[0]) ** 2 + (sg - ref[1]) ** 2 + (sb - ref[2]) ** 2;
                  if (d < bestD) { bestD = d; bestI = k; }
                }
                if (bestI >= 0) {
                  sid[y * cw + x] = bestI;
                  fg[y * cw + x] = 1;
                  if (y < yTop) yTop = y;
                  if (y > yBot) yBot = y;
                  fSumX += x; fCnt++;
                  if (bestI === 1) { tSumX += x; tCnt++; } // torso = index 1
                }
              }
            }
          }
          albCells.push(alb);
          segIds.push(sid);
          fgMasks.push(fg);
          torsoCxs.push(tCnt > 0 ? tSumX / tCnt : (fCnt > 0 ? fSumX / fCnt : cw / 2));
        }

        const hPx = Math.max(1, yBot - yTop);
        const pxPerVox = hPx / targetHeight;
        const halfWin = Math.max(0, Math.round(pxPerVox * 0.42));

        // Find horizontal half-extents
        let minFx = cw, maxFx = 0, minFz = cw, maxFz = 0;
        for (let y = 0; y < rh; y++) {
          for (let x = 0; x < cw; x++) {
            if (fgMasks[0][y * cw + x]) { if (x < minFx) minFx = x; if (x > maxFx) maxFx = x; }
            if (fgMasks[1][y * cw + x]) { if (x < minFz) minFz = x; if (x > maxFz) maxFz = x; }
          }
        }
        const halfX = Math.ceil(Math.max(Math.abs(minFx - torsoCxs[0]), Math.abs(maxFx - torsoCxs[0])) / pxPerVox) + 2;
        const halfZ = Math.ceil(Math.max(Math.abs(minFz - torsoCxs[1]), Math.abs(maxFz - torsoCxs[1])) / pxPerVox) + 2;

        const nx = halfX * 2 + 1;
        const ny = targetHeight;
        const nz = halfZ * 2 + 1;
        const strideX = ny * nz;

        const vY = new Int32Array(ny);
        for (let y = 0; y < ny; y++) vY[y] = Math.max(0, Math.min(rh - 1, Math.round(yBot - y * pxPerVox)));
        const uFront = new Int32Array(nx), uBack = new Int32Array(nx);
        for (let ix = 0; ix < nx; ix++) {
          const x = ix - halfX;
          uFront[ix] = Math.max(0, Math.min(cw - 1, Math.round(torsoCxs[0] + x * pxPerVox)));
          uBack[ix]  = Math.max(0, Math.min(cw - 1, Math.round(torsoCxs[2] - x * pxPerVox)));
        }
        const uRight = new Int32Array(nz), uLeft = new Int32Array(nz);
        for (let iz = 0; iz < nz; iz++) {
          const z = iz - halfZ;
          uRight[iz] = Math.max(0, Math.min(cw - 1, Math.round(torsoCxs[1] + z * pxPerVox)));
          uLeft[iz]  = Math.max(0, Math.min(cw - 1, Math.round(torsoCxs[3] - z * pxPerVox)));
        }

        function cellMatch(viewIdx, uC, vC, targetIds, minFrac) {
          const sid = segIds[viewIdx];
          const u0 = Math.max(0, uC - halfWin), u1 = Math.min(cw - 1, uC + halfWin);
          const v0 = Math.max(0, vC - halfWin), v1 = Math.min(rh - 1, vC + halfWin);
          let hit = 0, tot = 0;
          for (let y = v0; y <= v1; y++) {
            const row = y * cw;
            for (let x = u0; x <= u1; x++) {
              tot++;
              const id = sid[row + x];
              if (id >= 0 && targetIds.includes(id)) hit++;
            }
          }
          return tot > 0 && (hit / tot) >= minFrac;
        }

        // Build per-bone 3D masks (Battle1 8 parts: pelvis, torso, head, armL, armR, legL, legR, weaponR)
        // IMG_SEG_COLORS indices: 0=head, 1=torso, 2=pelvis, 3=right_arm, 4=left_arm, 5=hand, 6=sword, 7=right_leg, 8=left_leg, 9=boot
        const partSpecs = [
          { name: "torso",   xyIds: [1],    zyIds: [1, 3, 4], zyViews: [1, 3], xSide: 0,  minFrac: 0.22 },
          { name: "pelvis",  xyIds: [2],    zyIds: [2, 3, 4], zyViews: [1, 3], xSide: 0,  minFrac: 0.22 },
          { name: "head",    xyIds: [0],    zyIds: [0],       zyViews: [1, 3], xSide: 0,  minFrac: 0.22 },
          { name: "legR",    xyIds: [7, 9], zyIds: [7, 9],    zyViews: [1, 3], xSide: -1, minFrac: 0.20 },
          { name: "legL",    xyIds: [8, 9], zyIds: [8, 9],    zyViews: [1, 3], xSide: 1,  minFrac: 0.20 },
          { name: "armR",    xyIds: [3, 5], zyIds: [3, 5],    zyViews: [1],    xSide: -1, minFrac: 0.14 },
          { name: "armL",    xyIds: [4, 5], zyIds: [4, 5],    zyViews: [3],    xSide: 1,  minFrac: 0.14 },
          { name: "weaponR", xyIds: [6],    zyIds: [6],       zyViews: [1, 3], xSide: 0,  minFrac: 0.08 },
        ];

        const occ = new Uint8Array(nx * ny * nz);
        const label = new Int8Array(nx * ny * nz).fill(-1);
        let weaponYShift = 0;

        for (let pIdx = 0; pIdx < partSpecs.length; pIdx++) {
          const sp = partSpecs[pIdx];
          const xyOk = new Uint8Array(nx * ny);
          for (let ix = 0; ix < nx; ix++) {
            const x = ix - halfX;
            if (sp.xSide < 0 && x >= 0) continue;
            if (sp.xSide > 0 && x < 0) continue;
            for (let iy = 0; iy < ny; iy++) {
              if (
                cellMatch(0, uFront[ix], vY[iy], sp.xyIds, sp.minFrac) ||
                cellMatch(2, uBack[ix], vY[iy], sp.xyIds, sp.minFrac)
              ) {
                xyOk[ix * ny + iy] = 1;
              }
            }
          }
          const zyOk = new Uint8Array(ny * nz);
          // For floating weaponR, align Side-view Y to Front-view Y locally so even if the weapon
          // floats at different heights in Front vs Side, the entire blade + pommel aligns 100%!
          let yShiftSide = 0;
          if (sp.name === "weaponR") {
            let fyMin = ny, syMin = ny;
            for (let ix = 0; ix < nx; ix++)
              for (let iy = 0; iy < ny; iy++)
                if (xyOk[ix * ny + iy] && iy < fyMin) fyMin = iy;
            for (let iy = 0; iy < ny; iy++)
              for (let iz = 0; iz < nz; iz++)
                if (
                  (sp.zyViews.includes(1) && cellMatch(1, uRight[iz], vY[iy], sp.zyIds, sp.minFrac)) ||
                  (sp.zyViews.includes(3) && cellMatch(3, uLeft[iz], vY[iy], sp.zyIds, sp.minFrac))
                ) {
                  if (iy < syMin) syMin = iy;
                }
            if (fyMin < ny && syMin < ny) {
              yShiftSide = syMin - fyMin;
              weaponYShift = yShiftSide;
            }
          }
          for (let iy = 0; iy < ny; iy++) {
            const sy = iy + yShiftSide;
            if (sy < 0 || sy >= ny) continue;
            for (let iz = 0; iz < nz; iz++) {
              let ok = false;
              if (sp.zyViews.includes(1) && cellMatch(1, uRight[iz], vY[sy], sp.zyIds, sp.minFrac)) ok = true;
              if (sp.zyViews.includes(3) && cellMatch(3, uLeft[iz], vY[sy], sp.zyIds, sp.minFrac)) ok = true;
              if (ok) zyOk[iy * nz + iz] = 1;
            }
          }
          const bMask = new Uint8Array(nx * ny * nz);
          // Support side-only weapons (weapon drawn ONLY in Frame 2 & 4, absent in Frame 1 & 3):
          // Extrude its exact 2D Side profile (Z, Y) onto a crisp 1-voxel-thick X slice!
          let hasXY = false;
          for (let i = 0; i < xyOk.length; i++) { if (xyOk[i]) { hasXY = true; break; } }
          if (sp.name === "weaponR" && !hasXY) {
            const ixMid = halfX;
            for (let iy = 0; iy < ny; iy++) {
              const base = ixMid * strideX + iy * nz;
              const zRow = iy * nz;
              for (let iz = 0; iz < nz; iz++) {
                if (zyOk[zRow + iz]) bMask[base + iz] = 1;
              }
            }
          } else {
            for (let ix = 0; ix < nx; ix++) {
              for (let iy = 0; iy < ny; iy++) {
                if (!xyOk[ix * ny + iy]) continue;
                const base = ix * strideX + iy * nz;
                const zRow = iy * nz;
                for (let iz = 0; iz < nz; iz++) {
                  if (zyOk[zRow + iz]) bMask[base + iz] = 1;
                }
              }
            }
          }
          const clean = keepSingleLargest3D(bMask, nx, ny, nz);
          // Enforce 1-voxel-thin weapon width along X (keep dominant center X-slice)
          if (sp.name === "weaponR") {
            let bestX = -1, bestCnt = 0;
            for (let ix = 0; ix < nx; ix++) {
              let cnt = 0;
              const xBase = ix * strideX;
              for (let j = 0; j < strideX; j++) if (clean[xBase + j]) cnt++;
              if (cnt > bestCnt) { bestCnt = cnt; bestX = ix; }
            }
            if (bestX >= 0) {
              for (let ix = 0; ix < nx; ix++) {
                if (ix === bestX) continue;
                clean.fill(0, ix * strideX, (ix + 1) * strideX);
              }
            }
          }
          for (let i = 0; i < clean.length; i++) {
            if (clean[i] && !occ[i]) {
              occ[i] = 1;
              label[i] = pIdx;
            }
          }
        }

        // Visibility depth bounds for exact 4-way cardinal Albedo sampling
        const maxZ = new Int32Array(nx * ny).fill(-1);
        const minZ = new Int32Array(nx * ny).fill(nz);
        const minX = new Int32Array(ny * nz).fill(nx);
        const maxX = new Int32Array(ny * nz).fill(-1);
        for (let ix = 0; ix < nx; ix++) {
          for (let iy = 0; iy < ny; iy++) {
            const xyI = ix * ny + iy;
            const base = ix * strideX + iy * nz;
            for (let iz = 0; iz < nz; iz++) {
              if (!occ[base + iz]) continue;
              if (iz > maxZ[xyI]) maxZ[xyI] = iz;
              if (iz < minZ[xyI]) minZ[xyI] = iz;
              const yzI = iy * nz + iz;
              if (ix < minX[yzI]) minX[yzI] = ix;
              if (ix > maxX[yzI]) maxX[yzI] = ix;
            }
          }
        }

        function sampleAlbedo(viewIdx, uC, vC) {
          const alb = albCells[viewIdx];
          const fg = fgMasks[viewIdx];
          const u0 = Math.max(0, uC - halfWin), u1 = Math.min(cw - 1, uC + halfWin);
          const v0 = Math.max(0, vC - halfWin), v1 = Math.min(rh - 1, vC + halfWin);
          let sr = 0, sg = 0, sb = 0, cnt = 0;
          for (let y = v0; y <= v1; y++) {
            for (let x = u0; x <= u1; x++) {
              const p = y * cw + x;
              if (fg[p]) {
                const o = p * 3;
                if (Math.min(alb[o], alb[o + 1], alb[o + 2]) < 238) {
                  sr += alb[o]; sg += alb[o + 1]; sb += alb[o + 2]; cnt++;
                }
              }
            }
          }
          if (cnt > 0) return [Math.round(sr / cnt), Math.round(sg / cnt), Math.round(sb / cnt)];
          const o = (vC * cw + uC) * 3;
          return [alb[o], alb[o + 1], alb[o + 2]];
        }

        // Extract surface + joint-cap voxels & project cardinal Albedo
        const rawVoxels = [];
        const rawRgbs = [];
        let minY = ny;
        for (let ix = 0; ix < nx; ix++) {
          for (let iy = 0; iy < ny; iy++) {
            for (let iz = 0; iz < nz; iz++) {
              const idx = ix * strideX + iy * nz + iz;
              if (!occ[idx]) continue;
              const myL = label[idx];
              // Check exposure or joint boundary
              let exposed = false;
              const dirs = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
              let nVecX = 0, nVecZ = 0;
              for (let d = 0; d < 6; d++) {
                const x2 = ix + dirs[d][0], y2 = iy + dirs[d][1], z2 = iz + dirs[d][2];
                const out = x2 < 0 || x2 >= nx || y2 < 0 || y2 >= ny || z2 < 0 || z2 >= nz;
                const nbIdx = out ? -1 : (x2 * strideX + y2 * nz + z2);
                if (out || !occ[nbIdx]) {
                  exposed = true;
                  nVecX += dirs[d][0];
                  nVecZ += dirs[d][2];
                } else if (label[nbIdx] !== myL) {
                  exposed = true;
                }
              }
              if (!exposed) continue;

              const xyI = ix * ny + iy;
              const yzI = iy * nz + iz;
              const vySide = partSpecs[myL].name === "weaponR"
                ? vY[Math.max(0, Math.min(ny - 1, iy + weaponYShift))]
                : vY[iy];
              const isSideOnlyWeap = partSpecs[myL].name === "weaponR" && !fgMasks[0][vY[iy] * cw + uFront[ix]];
              const cands = isSideOnlyWeap
                ? [
                    [(ix - minX[yzI] <= 1 ? 10 : 0) - nVecX + 1, 1, uRight[iz], vySide],
                    [(maxX[yzI] - ix <= 1 ? 10 : 0) + nVecX,     3, uLeft[iz],  vySide],
                  ]
                : [
                    [(maxZ[xyI] - iz <= 1 ? 10 : 0) + nVecZ, 0, uFront[ix], vY[iy]],
                    [(iz - minZ[xyI] <= 1 ? 10 : 0) - nVecZ, 2, uBack[ix],  vY[iy]],
                    [(ix - minX[yzI] <= 1 ? 10 : 0) - nVecX, 1, uRight[iz], vySide],
                    [(maxX[yzI] - ix <= 1 ? 10 : 0) + nVecX, 3, uLeft[iz],  vySide],
                  ];
              let best = cands[0];
              for (let k = 1; k < cands.length; k++) if (cands[k][0] > best[0]) best = cands[k];
              const rgb = sampleAlbedo(best[1], best[2], best[3]);
              rawVoxels.push([ix - halfX, iy, iz - halfZ, partSpecs[myL].name]);
              rawRgbs.push(rgb);
              if (iy < minY) minY = iy;
            }
          }
        }

        // Ground-contact centering (Battle1 contract: y = 0 ground, centered X,Z from boots)
        let gxSum = 0, gzSum = 0, gCnt = 0;
        for (let i = 0; i < rawVoxels.length; i++) {
          if (rawVoxels[i][1] === minY) { gxSum += rawVoxels[i][0]; gzSum += rawVoxels[i][2]; gCnt++; }
        }
        const cx0 = gCnt > 0 ? Math.round(gxSum / gCnt) : 0;
        const cz0 = gCnt > 0 ? Math.round(gzSum / gCnt) : 0;


        const { palette, indices } = quantizeMedianCut(rawRgbs, maxColors);
        if (kind === 'prop') {
          // Generic blob: one part "body" from all voxels (structures/props/fauna base).
          const pts = [];
          for (let i = 0; i < rawVoxels.length; i++) {
            const [x, y, z] = rawVoxels[i];
            pts.push([x - cx0, y - minY, z - cz0, PALETTE_KEYS[indices[i]]]);
          }
          let ox = 1e9, oy = 1e9, oz = 1e9, mx = -1e9, my = -1e9, mz = -1e9;
          for (const [x, y, z] of pts) {
            if (x < ox) ox = x; if (x > mx) mx = x;
            if (y < oy) oy = y; if (y > my) my = y;
            if (z < oz) oz = z; if (z > mz) mz = z;
          }
          const sx = mx - ox + 1, sy = my - oy + 1, sz = mz - oz + 1;
          const layersArr = [];
          for (let y = 0; y < sy; y++) layersArr.push(new Array(sz * sx).fill("0"));
          for (const [x, y, z, ch] of pts) layersArr[y - oy][(z - oz) * sx + (x - ox)] = ch;
          const parts = {
            body: { size: [sx, sy, sz], pivot: [0, 0, 0], offset: [ox, oy, oz], parent: "", layers: layersArr.map((a) => a.join("")) },
          };
          const animations = { idle: { duration: 1.6, loop: true, tracks: { body: [[0.0, [0, 0, 0]], [0.25, [0, 0, 2]], [0.5, [0, 0, 0]], [0.75, [0, 0, -2]], [1.0, [0, 0, 0]]] } } };
          return { name: charName || "voxel_unit", rig: "fk", palette, parts, animations };
        }

        const byPart = {};
        for (let i = 0; i < rawVoxels.length; i++) {
          const [x, y, z, pname] = rawVoxels[i];
          const ch = PALETTE_KEYS[indices[i]];
          if (!byPart[pname]) byPart[pname] = [];
          byPart[pname].push([x - cx0, y - minY, z - cz0, ch]);
        }

        function statsOf(pname) {
          const pts = byPart[pname];
          if (!pts || !pts.length) return null;
          let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9;
          let sx = 0, sy = 0, sz = 0;
          for (let i = 0; i < pts.length; i++) {
            const [x, y, z] = pts[i];
            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (y < minY) minY = y; if (y > maxY) maxY = y;
            if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
            sx += x; sy += y; sz += z;
          }
          const k = pts.length;
          return { min: [minX, minY, minZ], max: [maxX, maxY, maxZ], mean: [sx / k, sy / k, sz / k] };
        }

        const r2 = (v) => Math.round(v * 100) / 100;
        const stPelvis = statsOf("pelvis") || statsOf("torso") || { min:[0,6,0], max:[0,10,0], mean:[0,8,0] };
        const stTorso  = statsOf("torso") || stPelvis;
        const stHead   = statsOf("head") || stTorso;
        const stArmR   = statsOf("armR") || stTorso;
        const stArmL   = statsOf("armL") || stTorso;
        const stWeap   = statsOf("weaponR") || stArmR;
        const stLegR   = statsOf("legR") || stPelvis;
        const stLegL   = statsOf("legL") || stPelvis;

        const weapH0 = stWeap ? stWeap.max[1] - stWeap.min[1] + 1 : 0;
        const isPolearm = weaponType === 'spear' || (weaponType === 'auto' && weapH0 > 13);
        const isAxeType = weaponType === 'axe';

        // Auto-detect T-Pose (horizontal arms: sx > sy * 1.2) vs A-Pose
        const armLW = stArmL.max[0] - stArmL.min[0] + 1;
        const armLH = stArmL.max[1] - stArmL.min[1] + 1;
        const armRW = stArmR.max[0] - stArmR.min[0] + 1;
        const armRH = stArmR.max[1] - stArmR.min[1] + 1;
        const isTPose = poseMode === "tpose" || (poseMode === "auto" && (armLW > armLH * 1.15 || armRW > armRH * 1.15));
        const armDownZ = isTPose ? 74 : 20;

        const handSocket = [r2(stArmR.min[0] + 0.5), r2(isTPose ? stArmR.mean[1] : stArmR.min[1] + 0.5), r2(stArmR.mean[2])];
        // Auto-snap floating detached weapon (e.g. sword/spear floating on the side in T-pose sheet) directly into right hand!
        if (byPart.weaponR && byPart.weaponR.length > 0 && stWeap) {
          const weapH = stWeap.max[1] - stWeap.min[1] + 1;
          // Grip point by weapon type: polearms near lower-middle shaft (38%),
          // swords near hilt (1.5v from bottom), axes near top head.
          const gripY = isAxeType ? stWeap.max[1] - 1.5
            : isPolearm ? (stWeap.min[1] + weapH * 0.38)
            : (stWeap.min[1] + 1.5);
          const weapGrip = [stWeap.mean[0], gripY, stWeap.mean[2]];
          const gap = Math.hypot(handSocket[0] - weapGrip[0], handSocket[1] - weapGrip[1], handSocket[2] - weapGrip[2]);
          if (gap > 2.5) {
            const dx = Math.round(handSocket[0] - weapGrip[0]);
            const dy = Math.round(handSocket[1] - weapGrip[1]);
            const dz = Math.round(handSocket[2] - weapGrip[2]);
            for (let i = 0; i < byPart.weaponR.length; i++) {
              byPart.weaponR[i][0] += dx;
              byPart.weaponR[i][1] += dy;
              byPart.weaponR[i][2] += dz;
            }
          }
        }

        const pivots = {
          pelvis:  [0, r2(stPelvis.mean[1]), r2(stPelvis.mean[2])],
          torso:   [0, r2(stTorso.min[1]), r2(stTorso.mean[2])],
          head:    [0, r2(stHead.min[1]), r2(stHead.mean[2])],
          armR:    [r2(stArmR.max[0]), r2(isTPose ? stArmR.mean[1] : stArmR.max[1] - 0.5), r2(stArmR.mean[2])],
          armL:    [r2(stArmL.min[0]), r2(isTPose ? stArmL.mean[1] : stArmL.max[1] - 0.5), r2(stArmL.mean[2])],
          weaponR: handSocket,
          legR:    [r2(stLegR.mean[0]), r2(stLegR.max[1]), r2(stLegR.mean[2])],
          legL:    [r2(stLegL.mean[0]), r2(stLegL.max[1]), r2(stLegL.mean[2])],
        };

        const parentMap = {
          pelvis: "", torso: "pelvis", head: "torso",
          armL: "torso", armR: "torso", weaponR: "armR",
          legL: "pelvis", legR: "pelvis",
        };

        const parts = {};
        for (const pname of ["pelvis", "torso", "head", "armL", "armR", "legL", "legR", "weaponR"]) {
          let pts = byPart[pname];
          if (!pts || !pts.length) {
            if (pname === "weaponR") continue;
            pts = [[0, 0, 0, "1"]];
          }
          let ox = 1e9, oy = 1e9, oz = 1e9, mx = -1e9, my = -1e9, mz = -1e9;
          for (const [x, y, z] of pts) {
            if (x < ox) ox = x; if (x > mx) mx = x;
            if (y < oy) oy = y; if (y > my) my = y;
            if (z < oz) oz = z; if (z > mz) mz = z;
          }
          const sx = mx - ox + 1, sy = my - oy + 1, sz = mz - oz + 1;
          const layers = [];
          for (let y = 0; y < sy; y++) {
            const arr = new Array(sz * sx).fill("0");
            layers.push(arr);
          }
          for (const [x, y, z, ch] of pts) {
            layers[y - oy][(z - oz) * sx + (x - ox)] = ch;
          }
          parts[pname] = {
            size: [sx, sy, sz],
            pivot: pivots[pname],
            offset: [ox, oy, oz],
            parent: parentMap[pname],
            layers: layers.map((a) => a.join("")),
          };
        }

        // REQUIRED_ANIMS: rest (diam), move (jalan, ekstrem t=0.0 & 0.5),
        // attack, death — kontrak karakter baru (dulu idle/walk).
        // Automatically calibrated for T-Pose (armDownZ=74) or A-Pose (armDownZ=20)!
        const az = armDownZ;
        const animations = {
          rest: {
            duration: 1.6,
            loop: true,
            tracks: {
              pelvis:  [[0.0, [0, 0, 0], [0, 0, 0]], [0.5, [1, 0, 0], [0, 0.3, 0]], [1.0, [0, 0, 0], [0, 0, 0]]],
              torso:   [[0.0, [0, 0, 0]], [0.5, [-2, 1, 0]], [1.0, [0, 0, 0]]],
              head:    [[0.0, [0, 0, 0]], [0.5, [2, -3, 0]], [1.0, [0, 0, 0]]],
              armR:    [[0.0, [-6, 0, az]], [0.5, [2, 0, az + 4]], [1.0, [-6, 0, az]]],
              weaponR: [[0.0, [14, 0, -14]], [0.5, [18, 0, -16]], [1.0, [14, 0, -14]]],
              armL:    [[0.0, [2, 0, -(az + 2)]], [0.5, [-4, 0, -(az + 6)]], [1.0, [2, 0, -(az + 2)]]],
            },
          },
          move: {
            duration: 0.8,
            loop: true,
            tracks: {
              pelvis:  [[0.0, [2, -6, 0], [0, 0, 0]], [0.25, [2, 0, 0], [0, 0.6, 0]], [0.5, [2, 6, 0], [0, 0, 0]], [0.75, [2, 0, 0], [0, 0.6, 0]], [1.0, [2, -6, 0], [0, 0, 0]]],
              torso:   [[0.0, [3, 8, 0]], [0.5, [3, -8, 0]], [1.0, [3, 8, 0]]],
              head:    [[0.0, [-3, -4, 0]], [0.5, [-3, 4, 0]], [1.0, [-3, -4, 0]]],
              legR:    [[0.0, [-28, 0, 0]], [0.5, [26, 0, 0]], [1.0, [-28, 0, 0]]],
              legL:    [[0.0, [26, 0, 0]], [0.5, [-28, 0, 0]], [1.0, [26, 0, 0]]],
              armR:    [[0.0, [22, 0, az + 2]], [0.5, [-24, 0, az + 2]], [1.0, [22, 0, az + 2]]],
              weaponR: [[0.0, [16, 0, -14]], [0.5, [8, 0, -14]], [1.0, [16, 0, -14]]],
              armL:    [[0.0, [-24, 0, -(az + 4)]], [0.5, [22, 0, -(az + 4)]], [1.0, [-24, 0, -(az + 4)]]],
            },
          },
          attack: {
            duration: 0.9,
            loop: false,
            tracks: {
              pelvis:  [[0.0, [0, 0, 0], [0, 0, 0]], [0.3, [-4, -22, 0], [0, 0.3, 0]], [0.55, [8, 28, 0], [0, -0.4, 0]], [1.0, [0, 0, 0], [0, 0, 0]]],
              torso:   [[0.0, [0, 0, 0]], [0.3, [-10, -22, -5]], [0.55, [14, 28, 6]], [1.0, [0, 0, 0]]],
              head:    [[0.0, [0, 0, 0]], [0.3, [4, 18, 0]], [0.55, [-8, -22, 0]], [1.0, [0, 0, 0]]],
              armR:    [[0.0, [-10, 0, az]], [0.3, [-110, -14, Math.max(10, az - 35)]], [0.52, [34, 24, az + 4]], [1.0, [-10, 0, az]]],
              weaponR: [[0.0, [14, 0, -12]], [0.3, [-14, 0, -8]], [0.52, [46, 10, 6]], [1.0, [14, 0, -12]]],
              armL:    [[0.0, [4, 0, -az]], [0.3, [-24, 12, -(az - 12)]], [0.55, [26, -14, -(az - 8)]], [1.0, [4, 0, -az]]],
              legR:    [[0.0, [0, 0, 0]], [0.3, [10, 0, 0]], [0.55, [-16, 0, 0]], [1.0, [0, 0, 0]]],
              legL:    [[0.0, [0, 0, 0]], [0.3, [-10, 0, 0]], [0.55, [16, 0, 0]], [1.0, [0, 0, 0]]],
            },
          },
          death: {
            duration: 0.8,
            loop: false,
            tracks: {
              pelvis:  [[0.0, [0, 0, 0], [0, 0, 0]], [0.4, [-28, 0, 0], [0, -2.5, -1.5]], [1.0, [-85, 0, 0], [0, -7.5, -4.0]]],
              torso:   [[0.0, [0, 0, 0]], [1.0, [-10, 0, 0]]],
              head:    [[0.0, [0, 0, 0]], [1.0, [-15, 10, 0]]],
              armR:    [[0.0, [0, 0, az]], [1.0, [-35, 0, az - 45]]],
              armL:    [[0.0, [0, 0, -az]], [1.0, [-30, 0, -(az - 45)]]],
              legR:    [[0.0, [0, 0, 0]], [1.0, [12, 0, -8]]],
              legL:    [[0.0, [0, 0, 0]], [1.0, [10, 0, 8]]],
            },
          },
        };

        return { name: charName || "voxel_unit", rig: "fk", palette, parts, animations };
      }

// voxelgel-style weapon grips, retargeted to battle1's Rz*Ry*Rx rotation order.
// Presets are authored in Three.js "XYZ"; convert to battle1's engine order
// (R = Rz*Ry*Rx) so the exported JSON poses identically in the game.
const DEG2RAD = Math.PI / 180;
export function eulerXyzToBattle1Order(rot: number[]): [number, number, number] {
  const [xd, yd, zd] = rot;
  const rx = xd * DEG2RAD, ry = yd * DEG2RAD, rz = zd * DEG2RAD;
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  // R = Rx * Ry * Rz (Three.js "XYZ"), row-major:
  const R = [
    cy * cz, -cy * sz, sy,
    cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy,
    sx * sz - cx * sy * cz, sx * cz + cx * sy * sz, cx * cy,
  ];
  // Re-express as R = Rz(a) * Ry(b) * Rx(c). Battle1's rotMatXYZ computes exactly
  // Rz*Ry*Rx from [rx,ry,rz], so return [c, b, a] in degrees (verified vs Three.js).
  const b = Math.asin(Math.max(-1, Math.min(1, -R[6])));
  const c = Math.atan2(R[7], R[8]);
  const a = Math.atan2(R[3], R[0]);
  const rnd = (v: number) => Math.round((v * 180) / Math.PI * 1000) / 1000;
  return [rnd(c) + 0, rnd(b) + 0, rnd(a) + 0];
}

export type WeaponGripMode = 'forward' | 'spear' | 'upright' | 'side';

export function applyImageWeaponGrip(
  character: VoxelCharacter,
  grip: WeaponGripMode,
  armIdleZ = 74,
  spin90 = false,
): VoxelCharacter {
  const anim = (character as any).animations;
  if (!anim || !(character as any).parts?.weaponR) return character;
  const cz = -armIdleZ;
  const spinY = spin90 ? 90 : 0;
  let idleR: number[], walk0: number[], walk1: number[], atk0: number[], atkWind: number[], atkHit: number[];
  if (grip === 'forward') {
    idleR = [88, spinY, -12]; walk0 = [92, spinY, -10]; walk1 = [82, spinY, -14];
    atk0 = [88, spinY, -12]; atkWind = [65, spinY, -35]; atkHit = [118, spinY, -6];
  } else if (grip === 'spear') {
    idleR = [90, spinY, -42]; walk0 = [90, spinY, -38]; walk1 = [90, spinY, -46];
    atk0 = [90, spinY, -40]; atkWind = [85, spinY, -55]; atkHit = [95, spinY, -8];
  } else if (grip === 'upright') {
    idleR = [0, spinY, cz]; walk0 = [6, spinY, cz]; walk1 = [-6, spinY, cz];
    atk0 = [0, spinY, cz]; atkWind = [-18, spinY, cz]; atkHit = [85, spinY, -10];
  } else {
    idleR = [0, spinY, 0]; walk0 = [8, spinY, 0]; walk1 = [-8, spinY, 0];
    atk0 = [0, spinY, 0]; atkWind = [-15, spinY, 0]; atkHit = [45, spinY, 0];
  }
  const enc = (r: number[]) => eulerXyzToBattle1Order(r);
  if (anim.idle?.tracks) anim.idle.tracks.weaponR = [[0.0, enc(idleR)], [0.5, enc([idleR[0] + 4, idleR[1], idleR[2]])], [1.0, enc(idleR)]];
  if (anim.walk?.tracks) anim.walk.tracks.weaponR = [[0.0, enc(walk0)], [0.5, enc(walk1)], [1.0, enc(walk0)]];
  if (anim.attack?.tracks) anim.attack.tracks.weaponR = [[0.0, enc(atk0)], [0.3, enc(atkWind)], [0.52, enc(atkHit)], [1.0, enc(atk0)]];
  return character;
}

