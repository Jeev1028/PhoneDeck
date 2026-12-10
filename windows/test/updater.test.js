'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { newer, pickUpdate } = require('../src/lib/updater');

const D = 'sha256:' + 'a'.repeat(64);
const rel = (v, extra = {}) => ({ html_url: 'p', assets: [{ name: `PhoneDeck-${v}-win.exe`, browser_download_url: 'u' + v, digest: D }, { name: 'PhoneDeck.ipa' }], ...extra });

test('version compare is numeric, not lexical', () => {
  assert.ok(newer('0.1.10', '0.1.9')); assert.ok(!newer('0.1.5', '0.1.5')); assert.ok(!newer('0.1.4', '0.1.5')); assert.ok(newer('0.2.0', '0.1.99'));
});
test('picks the highest newer release; skips drafts, prereleases, current and missing digest', () => {
  assert.strictEqual(pickUpdate([rel('0.1.5'), rel('0.1.7'), rel('0.1.6')], '0.1.5').version, '0.1.7');
  assert.strictEqual(pickUpdate([rel('0.1.9', { draft: true }), rel('0.1.8', { prerelease: true })], '0.1.5'), null);
  assert.strictEqual(pickUpdate([rel('0.1.5')], '0.1.5'), null);
  assert.strictEqual(pickUpdate([{ assets: [{ name: 'PhoneDeck-0.1.9-win.exe', browser_download_url: 'x' }] }], '0.1.5').sha256, undefined);
});
