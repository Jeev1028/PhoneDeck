'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { Pointer, gainFn } = require('../src/lib/pointer');

// A made-up accelerating mouse: gain grows with report size.
const TABLE = [[1, 0.2], [2, 0.4], [3, 0.9], [4, 1.9], [6, 3.9], [8, 5.9], [12, 9.9], [16, 13.8], [24, 22], [32, 39], [48, 78.3], [64, 117.3], [127, 189.7]];
const mk = () => { const sent = []; return { p: new Pointer({ send: (l) => sent.push(l), table: TABLE }), sent }; };

test('gain is interpolated, monotonic and invertible', () => {
  const g = gainFn([[2, 0.4], [4, 2], [8, 1.5]]); // 8 is non-monotonic noise: forced up to 2
  assert.ok(Math.abs(g.f(3) - 1.2) < 1e-9);
  assert.ok(g.f(8) >= g.f(4));
  const s = g.inv(1.2); assert.ok(Math.abs(g.f(s) - 1.2) < 1e-6);
});
test('plan lands within ~1.5pt of the target for many targets', () => {
  const { p } = mk();
  for (const [x, y] of [[200, 400], [30, 40], [380, 840], [100, 100], [17, 700]]) {
    const { end } = p.plan({ x: 50, y: 50 }, p.clamp(x, y));
    assert.ok(Math.hypot(end.x - p.clamp(x, y).x, end.y - p.clamp(x, y).y) < 1.5, `target ${x},${y} ended ${end.x},${end.y}`);
  }
});
test('long moves use few reports (big steps are accelerated)', () => {
  const { p } = mk(); assert.ok(p.plan({ x: 16, y: 16 }, { x: 370, y: 830 }).reports.length <= 8);
});
test('moveTo homes first, then tracks the model; tap sends button down/up', async () => {
  const { p, sent } = mk();
  await p.tap(200, 300);
  assert.ok(sent.filter((l) => l === 'm -127 -127').length >= 3);
  assert.deepStrictEqual(sent.filter((l) => l[0] === 'b'), ['b 1', 'b 0']);
  assert.ok(Math.hypot(p.pos.x - 200, p.pos.y - 300) < 1.5);
});
test('targets are clamped to the screen', () => {
  const { p } = mk(); assert.deepStrictEqual(p.clamp(-50, 5000), { x: 16, y: 852 - 16 });
});
test('follow keeps only the newest target', async () => {
  const { p, sent } = mk(); await p.home();
  p.follow(100, 100); p.follow(200, 200); p.follow(300, 300); await p.settle();
  assert.ok(Math.hypot(p.pos.x - 300, p.pos.y - 300) < 1.5);
  assert.ok(sent.length < 40);
});
test('size change forgets the position (re-home)', () => {
  const { p } = mk(); p.pos = { x: 5, y: 5 }; p.setSize(852, 393); assert.strictEqual(p.pos, null);
});

test('locate finds the changed blob and ignores a tiny change', () => {
  const { locate } = require('../src/lib/pointer');
  const w = 60, h = 60, mkI = () => ({ w, h, data: new Uint8Array(w * h * 4) });
  const a = mkI(), b = mkI();
  for (let y = 20; y < 30; y++) for (let x = 30; x < 40; x++) { const o = (y * w + x) * 4; b.data[o] = b.data[o + 1] = b.data[o + 2] = 200; }
  const p = locate(a, b, 3); assert.ok(Math.abs(p.x - 35 / 3) < 1 && Math.abs(p.y - 25 / 3) < 1);
  assert.strictEqual(locate(a, a, 3), null);
});
