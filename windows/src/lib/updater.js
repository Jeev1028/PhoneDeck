'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const API = 'https://api.github.com/repos/Jeev1028/PhoneDeck/releases?per_page=15';
const ASSET = /^PhoneDeck-(\d+\.\d+\.\d+)-win\.exe$/;

const parse = (v) => v.split('.').map(Number);
function newer(a, b) { const x = parse(a), y = parse(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; }

// Highest-versioned Windows installer in a releases list that is newer than `current` and has a sha256 digest to verify against.
function pickUpdate(releases, current) {
  let best = null;
  for (const r of releases) {
    if (r.draft || r.prerelease) continue;
    for (const a of r.assets || []) {
      const m = ASSET.exec(a.name); if (!m || !newer(m[1], current)) continue;
      if (best && !newer(m[1], best.version)) continue;
      best = { version: m[1], url: a.browser_download_url, sha256: /^sha256:([0-9a-f]{64})$/.exec(a.digest || '')?.[1], page: r.html_url };
    }
  }
  return best;
}

async function check(current) {
  const r = await fetch(API, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'PhoneDeck-updater' } });
  if (!r.ok) throw new Error('Update check failed: HTTP ' + r.status);
  return pickUpdate(await r.json(), current);
}

async function download(u) {
  if (!u.sha256) throw new Error('Release has no checksum; get it manually: ' + u.page);
  if (!/^https:\/\/github\.com\/Jeev1028\/PhoneDeck\/releases\/download\//.test(u.url)) throw new Error('Unexpected download URL');
  const r = await fetch(u.url); if (!r.ok) throw new Error('Download failed: HTTP ' + r.status);
  const buf = Buffer.from(await r.arrayBuffer());
  if (crypto.createHash('sha256').update(buf).digest('hex') !== u.sha256) throw new Error('Checksum mismatch, update discarded');
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'phonedeck-')), `PhoneDeck-${u.version}-win.exe`);
  fs.writeFileSync(f, buf);
  return f;
}

module.exports = { newer, pickUpdate, check, download };
