'use strict';
// Runs the bundled pymobiledevice3 (pmd3.exe). Dev fallback: PMD3 env var or `pymobiledevice3` on PATH.
const { spawn, execFile } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

function exe() {
  if (process.env.PMD3) return process.env.PMD3;
  const bundled = path.join(process.resourcesPath || '', 'pmd3', 'pmd3.exe');
  return fs.existsSync(bundled) ? bundled : 'pymobiledevice3';
}

// One-shot; resolves {code, out, err}. Never rejects: callers turn failures into UI messages.
function run(args, timeout = 60000) {
  return new Promise((res) => execFile(exe(), args, { timeout, windowsHide: true, maxBuffer: 8e6 },
    (e, out, err) => res({ code: e ? (e.code ?? 1) : 0, out: String(out), err: String(err) + (e && e.code === 'ENOENT' ? 'pymobiledevice3 not found' : '') })));
}

function spawnLong(args, onLine) {
  const p = spawn(exe(), args, { windowsHide: true });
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

// usbmuxd is provided by Apple Devices / iTunes (service "Apple Mobile Device Service").
function usbmuxdInstalled() {
  return new Promise((res) => execFile('sc', ['query', 'Apple Mobile Device Service'], { windowsHide: true }, (e, out) => res(!e && /RUNNING/.test(out) ? 'running' : !e ? 'stopped' : 'missing')));
}

module.exports = { exe, run, spawnLong, elevated, usbmuxdInstalled };
