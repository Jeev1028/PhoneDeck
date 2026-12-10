'use strict';
const fs = require('node:fs');
const crypto = require('node:crypto');

const DEFAULTS = { mode: 'usb', port: 8100, mjpegPort: 9100, token: '', fps: 60, scale: 50, quality: 25, tunnelMode: 'userspace', bundleId: '', rightClick: 'back', offset: { x: 0, y: 0 }, hosts: [], lastHost: '', hidOn: false,
  hidCal: { done: true, lo: 0, table: [[1, 0.2], [2, 0.4], [3, 0.9], [4, 1.9], [5, 2.9], [6, 3.9], [8, 5.9], [10, 7.9], [12, 9.9], [16, 13.8], [20, 18], [24, 22], [32, 39], [48, 78.3], [64, 117.3], [96, 150], [127, 189.7]] }, // measured on an iPad (iPadOS 18); the pointer curve is the same on iPhone for small steps
  bindings: [
    { key: 'ArrowLeft', type: 'swipe', fromX: 80, fromY: 50, toX: 20, toY: 50, ms: 80 },
    { key: 'ArrowRight', type: 'swipe', fromX: 20, fromY: 50, toX: 80, toY: 50, ms: 80 },
    { key: 'ArrowUp', type: 'swipe', fromX: 50, fromY: 70, toX: 50, toY: 30, ms: 80 },
    { key: 'ArrowDown', type: 'swipe', fromX: 50, fromY: 30, toX: 50, toY: 70, ms: 80 },
    { key: 'F1', type: 'button', name: 'home' },
    { key: 'F2', type: 'switcher' },
  ] };

function validate(s) {
  const e = [];
  const port = (n) => Number.isInteger(n) && n > 0 && n < 65536;
  if (!['usb', 'wifi', 'tailscale'].includes(s.mode)) e.push('mode');
  if (!port(s.port) || !port(s.mjpegPort)) e.push('port');
  if (s.mode !== 'usb' && !s.token) e.push('A token/PIN is required for Wi-Fi and Tailscale control');
  if (s.token && !/^[\w.~-]{4,64}$/.test(s.token)) e.push('Token must be 4-64 chars of letters, digits, . _ ~ -');
  if (!(s.fps >= 1 && s.fps <= 60)) e.push('fps 1-60');
  if (!s.hidCal || !Array.isArray(s.hidCal.table) || !s.hidCal.table.every((r) => r.length === 2 && r[0] > 0 && r[1] >= 0)) e.push('hidCal is invalid');
  e.push(...validateBindings(s.bindings));
  return e;
}

const TYPES = ['swipe', 'tap', 'hold', 'button', 'switcher'], BUTTONS = ['home', 'volumeUp', 'volumeDown'];
const pct = (v) => v === '' || v === null || v === undefined || (typeof v === 'number' && v >= 0 && v <= 100);
function validateBindings(list = []) {
  const e = [], seen = new Set();
  if (!Array.isArray(list)) return ['bindings must be a list'];
  for (const b of list) {
    const n = `Binding "${b.key || '?'}"`;
    if (!b.key || typeof b.key !== 'string') e.push('A binding has no key');
    else if (seen.has(b.key)) e.push(`${n}: key used twice`);
    seen.add(b.key);
    if (!TYPES.includes(b.type)) e.push(`${n}: unknown type`);
    if (b.type === 'button' && !BUTTONS.includes(b.name)) e.push(`${n}: unknown button`);
    if (![b.x, b.y, b.fromX, b.fromY, b.toX, b.toY].every(pct)) e.push(`${n}: coordinates are percentages 0-100`);
    if (b.ms !== undefined && !(b.ms >= 10 && b.ms <= 10000)) e.push(`${n}: ms must be 10-10000`);
  }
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

module.exports = { DEFAULTS, validate, validateBindings, isPrivateHost, load, save };
