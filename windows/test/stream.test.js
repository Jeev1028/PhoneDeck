const test = require('node:test');
const assert = require('node:assert');
const { splitFrames } = require('../src/lib/stream');

const frame = (body) => Buffer.concat([Buffer.from(`--BoundaryString\r\nContent-type: image/jpeg\r\nContent-Length: ${body.length}\r\n\r\n`), Buffer.from(body), Buffer.from('\r\n\r\n')]);

test('complete frame is emitted immediately, without waiting for the next boundary', () => {
  const r = splitFrames(frame('abc'));
  assert.strictEqual(r.frames.length, 1); assert.ok(r.frames[0].toString().endsWith('abc'));
});
test('two frames in one chunk -> both returned in order', () => {
  const r = splitFrames(Buffer.concat([frame('one'), frame('two')]));
  assert.deepStrictEqual(r.frames.map((f) => f.toString().slice(-3)), ['one', 'two']);
});
test('partial frame is kept and completed by the next chunk', () => {
  const all = frame('0123456789'), a = all.subarray(0, 60), b = all.subarray(60);
  const r1 = splitFrames(a); assert.strictEqual(r1.frames.length, 0);
  const r2 = splitFrames(Buffer.concat([r1.rest, b])); assert.strictEqual(r2.frames.length, 1);
});
test('boundary split across chunks is not lost', () => {
  const all = frame('xyz'); const cut = 5;
  const r1 = splitFrames(all.subarray(0, cut)); const r2 = splitFrames(Buffer.concat([r1.rest, all.subarray(cut)]));
  assert.strictEqual(r2.frames.length, 1);
});
test('binary body containing CRLFCRLF does not confuse Content-Length framing', () => {
  const r = splitFrames(Buffer.concat([frame('a\r\n\r\nb'), frame('next')]));
  assert.strictEqual(r.frames.length, 2); assert.ok(r.frames[0].toString().endsWith('a\r\n\r\nb'));
});
