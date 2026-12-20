export interface SpritePackItem {
  animName: string;
  dirId: number;
  dirLabel: string;
  frame: number;
  source: HTMLCanvasElement;
  w: number;
  h: number;
  anchorX: number;
  anchorY: number;
}

export interface PackedAtlasFrameMeta {
  key: string;
  animName: string;
  dirId: number;
  dirLabel: string;
  frame: number;
  x: number;
  y: number;
  w: number;
  h: number;
  sourceW: number;
  sourceH: number;
  trimX: number;
  trimY: number;
  anchorX: number;
  anchorY: number;
  pivotPxX: number;
  pivotPxY: number;
}

export interface PackedSpriteSheetResult {
  sheetCanvas: HTMLCanvasElement;
  atlas: {
    name: string;
    autoTrim: boolean;
    width: number;
    height: number;
    count: number;
    frames: PackedAtlasFrameMeta[];
  };
}

function measureOpaqueBounds(
  canvas: HTMLCanvasElement,
  w: number,
  h: number,
): { minX: number; minY: number; maxX: number; maxY: number } {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || w <= 0 || h <= 0) {
    return { minX: 0, minY: 0, maxX: Math.max(0, w - 1), maxY: Math.max(0, h - 1) };
  }
  const data = ctx.getImageData(0, 0, w, h).data;
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let x = 0; x < w; x++) {
      if (data[row + x * 4 + 3] > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  }
  return { minX, minY, maxX, maxY };
}

export function trimAndPackSpriteSheet(
  items: SpritePackItem[],
  name: string,
  autoTrim = true,
): PackedSpriteSheetResult {
  const pad = 2;
  const trimmed = items.map((item) => {
    const srcW = Math.max(1, item.w);
    const srcH = Math.max(1, item.h);
    const b = autoTrim
      ? measureOpaqueBounds(item.source, srcW, srcH)
      : { minX: 0, minY: 0, maxX: srcW - 1, maxY: srcH - 1 };
    const tw = Math.max(1, b.maxX - b.minX + 1);
    const th = Math.max(1, b.maxY - b.minY + 1);
    const origAnchorPxX = item.anchorX * srcW;
    const origAnchorPxY = item.anchorY * srcH;
    const pivotPxX = origAnchorPxX - b.minX;
    const pivotPxY = origAnchorPxY - b.minY;
    return {
      item,
      srcW,
      srcH,
      trimX: b.minX,
      trimY: b.minY,
      tw,
      th,
      pivotPxX,
      pivotPxY,
      anchorX: Math.round((pivotPxX / tw) * 10000) / 10000,
      anchorY: Math.round((pivotPxY / th) * 10000) / 10000,
    };
  });

  const totalArea = trimmed.reduce((acc, t) => acc + (t.tw + pad) * (t.th + pad), 0);
  const maxItemW = trimmed.reduce((m, t) => Math.max(m, t.tw + pad * 2), 64);
  const targetWidth = Math.max(maxItemW, Math.ceil(Math.sqrt(totalArea * 1.15)));
  const sheetWidth = Math.min(4096, Math.max(maxItemW, Math.ceil(targetWidth / 16) * 16));

  let cx = pad;
  let cy = pad;
  let shelfH = 0;
  let usedW = 0;

  const placed = trimmed.map((t) => {
    if (cx + t.tw + pad > sheetWidth && cx > pad) {
      cx = pad;
      cy += shelfH + pad;
      shelfH = 0;
    }
    const x = cx;
    const y = cy;
    cx += t.tw + pad;
    shelfH = Math.max(shelfH, t.th);
    usedW = Math.max(usedW, cx);
    return { ...t, x, y };
  });

  const sheetCanvas = document.createElement('canvas');
  sheetCanvas.width = Math.max(1, usedW);
  sheetCanvas.height = Math.max(1, cy + shelfH + pad);
  const ctx = sheetCanvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const frames: PackedAtlasFrameMeta[] = [];
  for (const p of placed) {
    ctx.drawImage(p.item.source, p.trimX, p.trimY, p.tw, p.th, p.x, p.y, p.tw, p.th);
    frames.push({
      key: `${p.item.animName}_dir${p.item.dirId}_f${p.item.frame}`,
      animName: p.item.animName,
      dirId: p.item.dirId,
      dirLabel: p.item.dirLabel,
      frame: p.item.frame,
      x: p.x,
      y: p.y,
      w: p.tw,
      h: p.th,
      sourceW: p.srcW,
      sourceH: p.srcH,
      trimX: p.trimX,
      trimY: p.trimY,
      anchorX: p.anchorX,
      anchorY: p.anchorY,
      pivotPxX: Math.round(p.pivotPxX * 100) / 100,
      pivotPxY: Math.round(p.pivotPxY * 100) / 100,
    });
  }

  return {
    sheetCanvas,
    atlas: {
      name,
      autoTrim,
      width: sheetCanvas.width,
      height: sheetCanvas.height,
      count: frames.length,
      frames,
    },
  };
}
