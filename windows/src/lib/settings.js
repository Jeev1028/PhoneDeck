'use strict';
const fs = require('node:fs');
const crypto = require('node:crypto');

const DEFAULTS = { mode: 'usb', port: 8100, mjpegPort: 9100, token: '', fps: 30, scale: 50, quality: 25, tunnelMode: 'userspace', bundleId: '', rightClick: 'back', offset: { x: 0, y: 0 }, hosts: [], lastHost: '' };

function validate(s) {
  const e = [];
  const port = (n) => Number.isInteger(n) && n > 0 && n < 65536;
  if (!['usb', 'wifi', 'tailscale'].includes(s.mode)) e.push('mode');
  if (!port(s.port) || !port(s.mjpegPort)) e.push('port');
  if (s.mode !== 'usb' && !s.token) e.push('A token/PIN is required for Wi-Fi and Tailscale control');
  if (s.token && !/^[\w.~-]{4,64}$/.test(s.token)) e.push('Token must be 4-64 chars of letters, digits, . _ ~ -');
  if (!(s.fps >= 1 && s.fps <= 60)) e.push('fps 1-60');
  return e;
}

// Network hosts must be private/CGNAT(Tailscale)/loopback: refuse anything routable from the internet.
function isPrivateHost(h) {
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
  if (!m) return /^[a-z0-9-]+(\.[a-z0-9-]+)*$/i.test(h) && (/\.(ts\.net|local)$/i.test(h) || !h.includes('.')); // single-label, .local or .ts.net only
  const [a, b] = [+m[1], +m[2]];
  return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254);
}

function load(file) {
  let s = {};
  try { s = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  s = { ...DEFAULTS, ...s };
  if (!s.token) s.token = crypto.randomBytes(4).toString('hex'); // always have a token; USB use is unaffected
  return s;
}
const save = (file, s) => fs.writeFileSync(file, JSON.stringify(s, null, 2));

module.exports = { DEFAULTS, validate, isPrivateHost, load, save };
