const test = require('node:test');
const assert = require('node:assert');
const { toDevice, reconcile, fitRect } = require('../src/lib/mapping');

const win = { w: 390, h: 844 };
test('centre maps to centre, portrait fills box exactly', () => {
  assert.deepStrictEqual(toDevice(195, 422, { w: 390, h: 844 }, { w: 780, h: 1688 }, win), { x: 195, y: 422 });
});
test('letterbox bars return null', () => {
  assert.strictEqual(toDevice(5, 400, { w: 800, h: 844 }, { w: 390, h: 844 }, win), null);
});
test('scaled + letterboxed: 2x box, bars left/right', () => {
  const box = { w: 1000, h: 1688 }; // image fits to 780x1688, centred at x=110
  assert.deepStrictEqual(fitRect(box, { w: 390, h: 844 }), { x: 110, y: 0, w: 780, h: 1688 });
  assert.deepStrictEqual(toDevice(110 + 390, 844, box, { w: 390, h: 844 }, win), { x: 195, y: 422 });
});
test('edges clamp inside window (no off-screen taps)', () => {
  const p = toDevice(390, 844, { w: 390, h: 844 }, { w: 390, h: 844 }, win);
  assert.deepStrictEqual(p, { x: 389, y: 843 });
});
test('landscape frame with stale portrait window is reconciled', () => {
  const w = reconcile({ w: 390, h: 844 }, { w: 1688, h: 780 });
  assert.deepStrictEqual(w, { w: 844, h: 390 });
  assert.deepStrictEqual(toDevice(1688, 780, { w: 1688, h: 780 }, { w: 1688, h: 780 }, w), { x: 843, y: 389 });
});
test('calibration offset shifts target', () => {
  assert.deepStrictEqual(toDevice(100, 100, { w: 390, h: 844 }, { w: 390, h: 844 }, win, { offset: { x: 3, y: -2 } }), { x: 103, y: 98 });
});
test('zero-sized inputs are safe', () => {
  assert.strictEqual(toDevice(1, 1, { w: 0, h: 0 }, { w: 0, h: 0 }, win), null);
});
