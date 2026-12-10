const test = require('node:test');
const assert = require('node:assert');
const { Gestures } = require('../src/lib/gestures');

const mk = () => { const out = []; return { g: new Gestures((a) => out.push(a)), out }; };

test('quick click = tap', () => { const { g, out } = mk(); g.down({ x: 5, y: 5 }, 0); g.up({ x: 5, y: 5 }, 80); assert.deepStrictEqual(out, [{ type: 'tap', x: 5, y: 5 }]); });
test('hold >500ms = single longpress, no tap on release', () => {
  const { g, out } = mk(); g.down({ x: 5, y: 5 }, 0); g.tick(400); g.tick(520); g.tick(900); g.up({ x: 5, y: 5 }, 1000);
  assert.strictEqual(out.length, 1); assert.strictEqual(out[0].type, 'longpress');
});
test('two taps within 300ms = doubletap', () => {
  const { g, out } = mk(); g.down({ x: 5, y: 5 }, 0); g.up({ x: 5, y: 5 }, 50); g.down({ x: 6, y: 5 }, 150); g.up({ x: 6, y: 5 }, 200);
  assert.deepStrictEqual(out.map((a) => a.type), ['tap', 'doubletap']);
});
test('slow second tap stays a tap', () => {
  const { g, out } = mk(); g.down({ x: 5, y: 5 }, 0); g.up({ x: 5, y: 5 }, 50); g.down({ x: 5, y: 5 }, 900); g.up({ x: 5, y: 5 }, 950);
  assert.deepStrictEqual(out.map((a) => a.type), ['tap', 'tap']);
});
test('move records live path, emits drag with timing', () => {
  const { g, out } = mk(); g.down({ x: 0, y: 0 }, 0); g.move({ x: 20, y: 0 }, 30); g.move({ x: 40, y: 10 }, 60); g.up({ x: 50, y: 10 }, 90);
  assert.strictEqual(out[0].type, 'drag'); assert.strictEqual(out[0].path.length, 4); assert.strictEqual(out[0].path[3].t, 90);
});
test('long hold then move does not drag-after-longpress', () => {
  const { g, out } = mk(); g.down({ x: 0, y: 0 }, 0); g.tick(600); g.move({ x: 50, y: 0 }, 700); g.up({ x: 50, y: 0 }, 800);
  assert.deepStrictEqual(out.map((a) => a.type), ['longpress']);
});
test('tiny jitter is still a tap', () => { const { g, out } = mk(); g.down({ x: 0, y: 0 }, 0); g.move({ x: 2, y: 1 }, 10); g.up({ x: 2, y: 1 }, 60); assert.strictEqual(out[0].type, 'tap'); });
test('wheel down swipes finger up; ctrl+wheel pinches', () => {
  const { g, out } = mk(); g.wheel({ x: 100, y: 300 }, 0, 100, false); g.wheel({ x: 100, y: 300 }, 0, -100, true);
  assert.ok(out[0].to.y < out[0].from.y); assert.strictEqual(out[1].type, 'pinch'); assert.ok(out[1].scale > 1);
});
test('zero wheel delta emits nothing', () => { const { g, out } = mk(); g.wheel({ x: 1, y: 1 }, 0, 0, false); assert.strictEqual(out.length, 0); });
