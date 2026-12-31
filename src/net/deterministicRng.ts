/**
 * Deterministic PRNG (Mulberry32) and lightweight simulation state checksum
 * for lockstep/command-sync multiplayer verification.
 */

export function nextMulberry32(state: number): { value: number; nextState: number } {
  let t = (state + 0x6d2b79f5) | 0;
  const nextState = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState };
}

export function seedFromString(seedStr: string | number): number {
  if (typeof seedStr === 'number' && Number.isFinite(seedStr)) {
    return (seedStr | 0) || 0x12345678;
  }
  const s = String(seedStr || 'battle2');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h | 0 || 0x12345678;
}

export function hashMixInt(acc: number, v: number): number {
  let h = (acc ^ (v | 0)) | 0;
  h = Math.imul(h, 16777619);
  return h | 0;
}

export function hashMixFloat(acc: number, v: number, scale = 100): number {
  return hashMixInt(acc, Math.round((Number.isFinite(v) ? v : 0) * scale));
}
