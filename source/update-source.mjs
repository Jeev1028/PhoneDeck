// Usage: node source/update-source.mjs v0.1.2  (needs gh + python3 + a published release).
// Prepends the version to apps.json after verifying the IPA's own Info.plist version equals the tag (SideStore requires this).
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const tag = process.argv[2]; if (!/^v\d+\.\d+\.\d+$/.test(tag || '')) throw new Error('usage: update-source.mjs vX.Y.Z');
const rel = JSON.parse(execFileSync('gh', ['release', 'view', tag, '--json', 'assets,publishedAt'], { encoding: 'utf8' }));
const a = rel.assets.find((x) => x.name === 'PhoneDeckRunner.ipa'); if (!a) throw new Error('release has no PhoneDeckRunner.ipa');
const dir = mkdtempSync(join(tmpdir(), 'ipa-'));
execFileSync('gh', ['release', 'download', tag, '-p', 'PhoneDeckRunner.ipa', '-D', dir]);
const inIpa = execFileSync('python3', ['-c', 'import zipfile,plistlib,sys,re;z=zipfile.ZipFile(sys.argv[1]);n=[x for x in z.namelist() if re.fullmatch(r"Payload/[^/]+\.app/Info\.plist",x)][0];print(plistlib.loads(z.read(n))["CFBundleShortVersionString"])', join(dir, 'PhoneDeckRunner.ipa')], { encoding: 'utf8' }).trim();
if (inIpa !== tag.slice(1)) throw new Error(`IPA says version ${inIpa} but tag is ${tag}: SideStore would refuse it`);
const f = new URL('./apps.json', import.meta.url), src = JSON.parse(readFileSync(f, 'utf8')), app = src.apps[0];
app.versions = app.versions.filter((v) => v.version !== tag.slice(1));
app.versions.unshift({ version: tag.slice(1), date: rel.publishedAt.slice(0, 10), downloadURL: a.url, size: a.size, minOSVersion: '13.0' });
writeFileSync(f, JSON.stringify(src, null, 2) + '\n');
