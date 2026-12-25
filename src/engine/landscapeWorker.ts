import { buildContinuousLandscape } from './landscapeGenerator';
import type { FortressMapData } from '../types/game';

// Worker untuk membuat landscape pratinjau peta di latar belakang.
// Halaman tetap responsif dan progres bisa ditampilkan.

interface WorkerScope {
  onmessage: ((e: MessageEvent<{ jobId: number; map: FortressMapData }>) => void) | null;
  postMessage: (msg: unknown) => void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = (e) => {
  const { jobId, map } = e.data;
  let lastSent = -1;
  const landscape = buildContinuousLandscape(map, (fraction) => {
    // Batasi pesan: kirim saat persentase berubah minimal 1%
    const pct = Math.round(fraction * 100);
    if (pct === lastSent) return;
    lastSent = pct;
    scope.postMessage({ jobId, type: 'progress', fraction });
  });
  scope.postMessage({ jobId, type: 'done', landscape });
};
