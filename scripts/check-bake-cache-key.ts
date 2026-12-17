// Run: bunx tsx scripts/check-bake-cache-key.ts
// Guards the incremental-bake contract: geometry/override changes => new key,
// lighting-only changes => same key (reuse cached sheets, warn in UI).
import assert from 'node:assert/strict';
import { bakeSheetKey } from '../src/lib/bakeSheetCache';

const base = {
  registryId: 'char.melee',
  character: { name: 'spearman', parts: { torso: { size: [2, 2, 2] } } },
  angles: [0, 2, 4, 6],
  anims: ['idle', 'walk'],
  framesPerClip: 2,
  groundShadow: true,
  ppv: 0.5,
  cacheScope: 'majapahit',
};

const key = bakeSheetKey(base);
assert.equal(key, bakeSheetKey({ ...base }));
assert.notEqual(key, bakeSheetKey({ ...base, ppv: 0.8 }), 'ppv must change key');
assert.notEqual(key, bakeSheetKey({ ...base, anims: ['idle'] }), 'anims must change key');
assert.notEqual(key, bakeSheetKey({ ...base, character: { name: 'other' } }), 'override must change key');
assert.notEqual(key, bakeSheetKey({ ...base, cacheScope: 'other' }), 'scope must change key');
assert.notEqual(key, bakeSheetKey({ ...base, tag: 'rubble|1' }), 'ruin tag must change key');
console.log('bakeSheetKey ok:', key);
