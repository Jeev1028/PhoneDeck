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
test('move records the path, emits a simplified drag with timing', () => {
  const { g, out } = mk(); g.down({ x: 0, y: 0 }, 0); g.move({ x: 20, y: 0 }, 30); g.move({ x: 40, y: 10 }, 60); g.up({ x: 50, y: 10 }, 90);
  assert.strictEqual(out[0].type, 'drag'); assert.strictEqual(out[0].path.length, 2); assert.deepStrictEqual(out[0].path[1], { x: 50, y: 10, t: 60 });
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

const { simplify, combo, bindingToAction } = require('../src/lib/gestures');
test('straight drag collapses to 2 points, curved keeps one corner', () => {
  const line = [0, 1, 2, 3, 4].map((i) => ({ x: i * 20, y: 0, t: i * 10 }));
  assert.strictEqual(simplify(line).length, 2);
  const curve = [{ x: 0, y: 0, t: 0 }, { x: 100, y: 0, t: 50 }, { x: 100, y: 100, t: 100 }];
  assert.strictEqual(simplify(curve).length, 3);
});
test('mouse held still before release becomes a hold, release point keeps last move time', () => {
  const { g, out } = mk(); g.down({ x: 0, y: 0 }, 0); g.move({ x: 60, y: 0 }, 100); g.up({ x: 60, y: 0 }, 900);
  assert.strictEqual(out[0].type, 'drag'); assert.strictEqual(out[0].holdMs, 800); assert.strictEqual(out[0].path[out[0].path.length - 1].t, 100);
});
test('quick drag has no hold', () => {
  const { g, out } = mk(); g.down({ x: 0, y: 0 }, 0); g.move({ x: 60, y: 0 }, 100); g.up({ x: 60, y: 0 }, 130);
  assert.strictEqual(out[0].holdMs, 0);
});
test('combo ignores bare modifier keys and builds Ctrl+Shift+Code', () => {
  assert.strictEqual(combo({ code: 'ShiftLeft', shiftKey: true }), '');
  assert.strictEqual(combo({ code: 'KeyA', ctrlKey: true, shiftKey: true }), 'Ctrl+Shift+KeyA');
  assert.strictEqual(combo({ code: 'ArrowLeft' }), 'ArrowLeft');
});
test('bindingToAction: percent -> points, blank = cursor, missing cursor -> null', () => {
  const win = { w: 400, h: 800 };
  assert.deepStrictEqual(bindingToAction({ type: 'tap', x: 50, y: 25 }, win, null), { type: 'tap', x: 200, y: 200 });
  assert.deepStrictEqual(bindingToAction({ type: 'tap', x: '', y: '' }, win, { x: 7, y: 9 }), { type: 'tap', x: 7, y: 9 });
  assert.strictEqual(bindingToAction({ type: 'tap' }, win, null), null);
  const s = bindingToAction({ type: 'swipe', fromX: 80, fromY: 50, toX: 20, toY: 50, ms: 90 }, win, null);
  assert.deepStrictEqual(s.path, [{ x: 320, y: 400, t: 0 }, { x: 80, y: 400, t: 90 }]);
  assert.deepStrictEqual(bindingToAction({ type: 'button', name: 'home' }, win, null), { type: 'button', name: 'home' });
  assert.strictEqual(bindingToAction({ type: 'nope' }, win, null), null);
});

test('live mode: drag emits touch down once, moves, then up (no replay drag)', () => {
  const out = []; const g = new Gestures((a) => out.push(a), true);
  g.down({ x: 0, y: 0 }, 0); g.move({ x: 3, y: 0 }, 10); g.move({ x: 30, y: 0 }, 20); g.move({ x: 60, y: 0 }, 30); g.up({ x: 60, y: 0 }, 40);
  assert.deepStrictEqual(out.map((a) => a.type + ':' + a.phase), ['touch:down', 'touch:move', 'touch:move', 'touch:up']);
  assert.strictEqual(out[0].x, 0);
});
test('live mode: plain click is still a tap', () => {
  const out = []; const g = new Gestures((a) => out.push(a), true);
  g.down({ x: 5, y: 5 }, 0); g.up({ x: 5, y: 5 }, 50); assert.strictEqual(out[0].type, 'tap');
});
