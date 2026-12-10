'use strict';
// Runs the bundled pymobiledevice3 (pmd3.exe). Dev fallback: PMD3 env var or `pymobiledevice3` on PATH.
const { spawn, execFile } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const ENV = { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' }; // device names contain non-ASCII (e.g. curly apostrophes)

function exe() {
  if (process.env.PMD3) return process.env.PMD3;
  const bundled = path.join(process.resourcesPath || '', 'pmd3', 'pmd3.exe');
  return fs.existsSync(bundled) ? bundled : 'pymobiledevice3';
}

// One-shot; resolves {code, out, err}. Never rejects: callers turn failures into UI messages.
function run(args, timeout = 60000) {
  return new Promise((res) => execFile(exe(), args, { timeout, windowsHide: true, maxBuffer: 8e6, env: ENV },
    (e, out, err) => res({ code: e ? (e.code ?? 1) : 0, out: String(out), err: String(err) + (e && e.code === 'ENOENT' ? 'pymobiledevice3 not found' : '') })));
}

function spawnLong(args, onLine) {
  const p = spawn(exe(), args, { windowsHide: true, env: ENV });
  const feed = (b) => String(b).split(/\r?\n/).filter(Boolean).forEach(onLine);
  p.stdout.on('data', feed); p.stderr.on('data', feed);
  p.on('error', (e) => onLine('spawn error: ' + e.message));
  return p;
}

// Elevated start/stop (UAC prompt). iOS 17+ tunneld needs admin on Windows.
function elevated(file, args) {
  const a = args.map((x) => `'${x}'`).join(',');
  return new Promise((res) => execFile('powershell.exe', ['-NoProfile', '-Command',
    `Start-Process -Verb RunAs -WindowStyle Hidden -FilePath '${file}' -ArgumentList ${a || "''"}`], { windowsHide: true }, (e) => res(!e)));
}

// usbmuxd is provided by Apple Devices / iTunes and listens on 127.0.0.1:27015 (service names differ between them).
function usbmuxdInstalled() {
  return new Promise((res) => { const s = require('node:net').connect(27015, '127.0.0.1'); s.setTimeout(1500); s.once('connect', () => { s.destroy(); res('running'); }); s.once('error', () => res('missing')); s.once('timeout', () => { s.destroy(); res('missing'); }); });
}

module.exports = { exe, run, spawnLong, elevated, usbmuxdInstalled };
