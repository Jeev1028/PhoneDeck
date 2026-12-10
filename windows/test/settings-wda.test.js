const test = require('node:test');
const assert = require('node:assert');
const S = require('../src/lib/settings');
const { Wda } = require('../src/lib/wda');

test('network modes require a token', () => { assert.ok(S.validate({ ...S.DEFAULTS, mode: 'wifi', token: '' }).length); assert.deepStrictEqual(S.validate({ ...S.DEFAULTS, mode: 'wifi', token: 'abcd1234' }), []); });
test('usb mode works without token', () => assert.deepStrictEqual(S.validate({ ...S.DEFAULTS, token: '' }), []));
test('token charset is restricted (URL-safe)', () => assert.ok(S.validate({ ...S.DEFAULTS, token: 'a b&c=d' }).length));
test('private/tailnet hosts allowed, public refused', () => {
  for (const h of ['192.168.1.5', '10.0.0.2', '172.20.1.1', '100.101.102.103', '127.0.0.1', 'iphone.tail1234.ts.net', 'my-iphone.local']) assert.ok(S.isPrivateHost(h), h);
  for (const h of ['8.8.8.8', '100.63.0.1', '172.32.0.1', '203.0.113.9', 'example.com']) assert.ok(!S.isPrivateHost(h), h);
});
test('wda url carries token, encoded', () => assert.strictEqual(new Wda({ host: 'h', token: 'a~b' }).url('/status'), 'http://h:8100/status?pdtoken=a~b'));
test('wda url appends with & when query exists', () => assert.match(new Wda({ host: 'h', token: 't' }).url('/x?y=1'), /\?y=1&pdtoken=t$/));
test('drag builds one pointerMove per sample with deltas', () => {
  const w = new Wda({ host: 'h' }); let sent;
  w.act = (a) => { sent = a; };
  w.drag([{ x: 1, y: 1, t: 0 }, { x: 2, y: 2, t: 30 }, { x: 3, y: 3, t: 80 }]);
  const a = sent[0].actions; assert.strictEqual(a.length, 5); assert.strictEqual(a[3].duration, 50); assert.strictEqual(a[4].type, 'pointerUp');
});

test('runner id keeps the sideload team suffix', () => {
  const { findRunnerId } = require('../src/lib/session');
  assert.strictEqual(findRunnerId('"WebDriverAgentRunner-Runner" "com.facebook.WebDriverAgentRunner.xctrunner.KZ895PWL7P"'), 'com.facebook.WebDriverAgentRunner.xctrunner.KZ895PWL7P');
  assert.strictEqual(findRunnerId('"com.facebook.WebDriverAgentRunner.xctrunner"'), 'com.facebook.WebDriverAgentRunner.xctrunner');
  assert.strictEqual(findRunnerId('nothing here'), undefined);
});
