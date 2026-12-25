export interface VideoTitleConfig {
  enabled: boolean;
  markdown: string;
  textColor: string;
  outlineColor: string;
  outlineWidth: number;
  shadowColor: string;
  shadowBlur: number;
  offsetY: number; // percent from top of BBOX (2..45)
  scale: number;   // 0.6..2.0
}

export const DEFAULT_VIDEO_TITLE_CONFIG: VideoTitleConfig = {
  enabled: false,
  markdown: '# PERANG BESAR\n## Majapahit vs CyberWar',
  textColor: '#FFF4D6',
  outlineColor: '#120C08',
  outlineWidth: 4,
  shadowColor: '#000000',
  shadowBlur: 12,
  offsetY: 6,
  scale: 1.0,
};

export interface MdSpan {
  text: string;
  bold: boolean;
  italic: boolean;
}

export interface MdLine {
  sizeFactor: number; // relative to base font size
  defaultBold: boolean;
  spans: MdSpan[];
}

function parseInlineMarkdown(input: string, defaultBold: boolean): MdSpan[] {
  const spans: MdSpan[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(input)) !== null) {
    if (m.index > last) {
      spans.push({ text: input.slice(last, m.index), bold: defaultBold, italic: false });
    }
    const tok = m[0];
    if (tok.startsWith('**') && tok.endsWith('**')) {
      spans.push({ text: tok.slice(2, -2), bold: true, italic: false });
    } else if (tok.startsWith('*') && tok.endsWith('*')) {
      spans.push({ text: tok.slice(1, -1), bold: defaultBold, italic: true });
    }
    last = regex.lastIndex;
  }
  if (last < input.length) {
    spans.push({ text: input.slice(last), bold: defaultBold, italic: false });
  }
  return spans;
}

/** Lightweight Markdown line parser supporting #, ##, ###, **bold**, *italic*. */
export function parseVideoTitleMarkdown(markdown: string): MdLine[] {
  const rawLines = markdown.replace(/\r\n/g, '\n').split('\n');
  return rawLines.map((raw) => {
    const trimmed = raw.trimStart();
    if (trimmed.startsWith('### ')) {
      return { sizeFactor: 0.72, defaultBold: true, spans: parseInlineMarkdown(trimmed.slice(4), true) };
    }
    if (trimmed.startsWith('## ')) {
      return { sizeFactor: 0.92, defaultBold: true, spans: parseInlineMarkdown(trimmed.slice(3), true) };
    }
    if (trimmed.startsWith('# ')) {
      return { sizeFactor: 1.32, defaultBold: true, spans: parseInlineMarkdown(trimmed.slice(2), true) };
    }
    return { sizeFactor: 0.8, defaultBold: false, spans: parseInlineMarkdown(raw, false) };
  });
}

/** Draw the Markdown title onto a 2D canvas context inside the recorded BBOX frame. */
export function drawVideoTitleOnCanvas(
  ctx: CanvasRenderingContext2D,
  boxW: number,
  boxH: number,
  cfg: VideoTitleConfig,
): void {
  if (!cfg.enabled || !cfg.markdown.trim()) return;
  const lines = parseVideoTitleMarkdown(cfg.markdown);
  const basePx = Math.max(14, Math.min(boxW, boxH) * 0.055 * cfg.scale);
  let y = (cfg.offsetY / 100) * boxH;

  ctx.save();
  ctx.textBaseline = 'top';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  for (const line of lines) {
    const px = basePx * line.sizeFactor;
    const lineH = px * 1.18;
    // Measure total line width
    let totalW = 0;
    const widths: number[] = [];
    for (const sp of line.spans) {
      ctx.font = `${sp.italic ? 'italic ' : ''}${sp.bold ? '800 ' : '500 '}${px}px "Inter", "Segoe UI", system-ui, sans-serif`;
      const w = ctx.measureText(sp.text).width;
      widths.push(w);
      totalW += w;
    }

    let x = (boxW - totalW) * 0.5;
    for (let i = 0; i < line.spans.length; i++) {
      const sp = line.spans[i];
      ctx.font = `${sp.italic ? 'italic ' : ''}${sp.bold ? '800 ' : '500 '}${px}px "Inter", "Segoe UI", system-ui, sans-serif`;
      // Shadow pass
      if (cfg.shadowBlur > 0) {
        ctx.shadowColor = cfg.shadowColor;
        ctx.shadowBlur = cfg.shadowBlur * (boxW / 720);
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = Math.max(1, cfg.shadowBlur * 0.18 * (boxW / 720));
      } else {
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
      }
      if (cfg.outlineWidth > 0) {
        ctx.strokeStyle = cfg.outlineColor;
        ctx.lineWidth = cfg.outlineWidth * 2 * (boxW / 720);
        ctx.strokeText(sp.text, x, y);
      }
      // Disable double-shadow on fill if outline already drew it
      if (cfg.outlineWidth > 0) {
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
      }
      ctx.fillStyle = cfg.textColor;
      ctx.fillText(sp.text, x, y);
      x += widths[i];
    }
    y += lineH;
  }
  ctx.restore();
}

export type RecordAspectPreset = 'full' | '9:16' | '16:9' | '4:5' | '1:1' | '4:3' | '21:9';

export const RECORD_ASPECT_PRESETS: Array<{ id: RecordAspectPreset; label: string; hd: [number, number]; fhd: [number, number] }> = [
  { id: 'full', label: 'Penuh', hd: [0, 0], fhd: [0, 0] },
  { id: '9:16', label: 'TikTok 9:16', hd: [720, 1280], fhd: [1080, 1920] },
  { id: '16:9', label: 'YouTube 16:9', hd: [1280, 720], fhd: [1920, 1080] },
  { id: '4:5', label: 'Feed 4:5', hd: [864, 1080], fhd: [1080, 1350] },
  { id: '1:1', label: 'Square 1:1', hd: [720, 720], fhd: [1080, 1080] },
  { id: '4:3', label: 'Classic 4:3', hd: [960, 720], fhd: [1440, 1080] },
  { id: '21:9', label: 'Cinema 21:9', hd: [1680, 720], fhd: [2520, 1080] },
];

export function computeRecordBBox(
  cw: number,
  ch: number,
  preset: RecordAspectPreset,
  highRes = false,
): { x: number; y: number; w: number; h: number; outW: number; outH: number } {
  if (preset === 'full') {
    return { x: 0, y: 0, w: cw, h: ch, outW: Math.max(2, cw - (cw % 2)), outH: Math.max(2, ch - (ch % 2)) };
  }
  const meta = RECORD_ASPECT_PRESETS.find((p) => p.id === preset) ?? RECORD_ASPECT_PRESETS[1];
  const [outW, outH] = highRes ? meta.fhd : meta.hd;
  const ratio = outW / outH;
  const maxW = cw * 0.9;
  const maxH = ch * 0.86;
  let w = maxW;
  let h = w / ratio;
  if (h > maxH) {
    h = maxH;
    w = h * ratio;
  }
  const x = (cw - w) * 0.5;
  const y = (ch - h) * 0.5 + 14; // slightly below top toolbar
  return { x, y, w, h, outW, outH };
}
