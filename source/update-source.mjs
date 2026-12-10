// Usage: node source/update-source.mjs v0.1.2  (needs gh + a published release). Prepends the version to apps.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const tag = process.argv[2]; if (!/^v\d+\.\d+\.\d+$/.test(tag || '')) throw new Error('usage: update-source.mjs vX.Y.Z');
const rel = JSON.parse(execFileSync('gh', ['release', 'view', tag, '--json', 'assets,publishedAt'], { encoding: 'utf8' }));
const a = rel.assets.find((x) => x.name === 'PhoneDeckRunner.ipa'); if (!a) throw new Error('release has no PhoneDeckRunner.ipa');
const f = new URL('./apps.json', import.meta.url), src = JSON.parse(readFileSync(f, 'utf8')), app = src.apps[0];
app.versions = app.versions.filter((v) => v.version !== tag.slice(1));
app.versions.unshift({ version: tag.slice(1), date: rel.publishedAt.slice(0, 10), downloadURL: a.url, size: a.size, minOSVersion: '13.0' });
writeFileSync(f, JSON.stringify(src, null, 2) + '\n');
