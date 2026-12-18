// Run: bunx tsx scripts/check-facing8.ts
import assert from 'node:assert/strict';
import { facing8FromVector, worldHeadingFromFacing8 } from '../src/engine/siegeEngine';

const cases: [number, number, number][] = [
  [1, 0, 0], [1, 1, 1], [0, 1, 2], [-1, 1, 3],
  [-1, 0, 4], [-1, -1, 5], [0, -1, 6], [1, -1, 7],
];
for (const [x, y, want] of cases) {
  assert.equal(facing8FromVector(x, y), want, `dir ${x},${y}`);
}
for (let a = 0; a < 8; a++) {
  const h = worldHeadingFromFacing8(a as Parameters<typeof worldHeadingFromFacing8>[0]);
  assert.equal(facing8FromVector(Math.cos(h), Math.sin(h)), a, `roundtrip ${a}`);
}
console.log('facing8 ok');
