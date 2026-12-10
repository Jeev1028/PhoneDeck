'use strict';
// Starts/stops the WDA runner over USB: DDI mount, developer-mode check, tunnel (iOS 17+), usbmux forwards, xcuitest.
const pmd = require('./pmd3');
const { Wda } = require('./wda');

const RUNNER_RE = /[\w.-]*WebDriverAgentRunner[\w.-]*\.xctrunner[\w.-]*/i; // sideloading appends the team id: ...xctrunner.KZ895PWL7P
const findRunnerId = (text) => (text.match(RUNNER_RE) || [])[0];

async function listUsb() {
  const r = await pmd.run(['usbmux', 'list', '--usb']);
  if (r.code) throw new Error(r.err.trim() || 'usbmux list failed');
  try { return JSON.parse(r.out).map((d) => ({ udid: d.Identifier || d.SerialNumber, name: d.DeviceName || d.Identifier, ios: d.ProductVersion, type: d.ProductType })); }
  catch { return []; }
}

const major = (v) => parseInt(String(v || '0'), 10);

function tunnelUp() {
  return fetch('http://127.0.0.1:49151/', { signal: AbortSignal.timeout(1500) }).then((r) => r.ok, () => false);
}

async function prepare(dev, cfg, log) {
  const base = ['--udid', dev.udid];
  const dm = await pmd.run(['amfi', 'developer-mode-status', ...base]);
  if (/false/i.test(dm.out)) throw new Error('Developer Mode is OFF. On the device: Settings > Privacy & Security > Developer Mode > On, then restart and confirm. (If the toggle is missing, install any sideloaded app first.)');
  log('Mounting developer disk image (downloads on first use)...');
  const mt = await pmd.run(['mounter', 'auto-mount', ...base], 300000);
  if (mt.code) throw new Error('DDI mount failed: ' + (mt.err.trim().split('\n').pop() || 'unknown') + '. Unlock the phone, tap Trust, and check internet access for the first download.');
  const args = [];
  if (major(dev.ios) >= 17) {
    if (cfg.tunnelMode === 'userspace') args.push('--userspace');
    else {
      if (!(await tunnelUp())) {
        log('Starting iOS 17+ tunnel (accept the Windows admin prompt)...');
        await pmd.elevated(pmd.exe(), ['remote', 'tunneld']);
        for (let i = 0; i < 20 && !(await tunnelUp()); i++) await new Promise((r) => setTimeout(r, 1000));
        if (!(await tunnelUp())) throw new Error('iOS 17+ tunnel did not come up. Accept the UAC prompt, make sure Apple Devices/iTunes is installed, or switch Settings > Tunnel to "userspace".');
      }
      args.push('--tunnel', dev.udid);
    }
  }
  return args;
}

async function findRunner(dev, devArgs, cfg) {
  if (cfg.bundleId) return cfg.bundleId;
  const r = await pmd.run(['developer', 'dvt', 'applist', ...devArgs, '--udid', dev.udid], 60000);
  const id = findRunnerId(r.out);
  if (!id) throw new Error('WebDriverAgent runner is not installed on the device. Sideload PhoneDeckRunner.ipa first (see README).');
  return id;
}

// The usbmux forward listens locally before WDA is up, so a TCP connect proves nothing: wait for a real /status reply.
async function waitWda(cfg, ms = 60000) {
  const w = new Wda({ host: '127.0.0.1', port: cfg.port, token: cfg.token });
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((r) => setTimeout(r, 1000))) {
    try { await w.status(); return; } catch (e) { if (/token/i.test(e.message)) throw e; }
  }
  throw new Error('timeout');
}

class UsbSession {
  constructor() { this.procs = []; }
  async start(dev, cfg, log) {
    await this.stop();
    const devArgs = await prepare(dev, cfg, log);
    const bundle = await findRunner(dev, devArgs, cfg);
    // A runner left over from an earlier session keeps its old token and ports: stop it first.
    await pmd.run(['developer', 'dvt', 'pkill', 'WebDriverAgentRunner', ...devArgs, '--udid', dev.udid], 30000);
    log('Launching ' + bundle);
    const env = ['--env', `USE_PORT=${cfg.port}`, '--env', `MJPEG_SERVER_PORT=${cfg.mjpegPort}`];
    if (cfg.token) env.push('--env', `PHONEDECK_TOKEN=${cfg.token}`);
    this.procs.push(pmd.spawnLong(['developer', 'dvt', 'xcuitest', bundle, ...devArgs, '--udid', dev.udid, ...env], (l) => log('[wda] ' + l)));
    for (const p of [cfg.port, cfg.mjpegPort]) this.procs.push(pmd.spawnLong(['usbmux', 'forward', '--udid', dev.udid, String(p), String(p)], (l) => log('[fwd] ' + l)));
    await waitWda(cfg).catch((e) => { if (/token/i.test(e.message)) throw e; throw new Error('WDA did not start. Check the log; typical causes: runner not trusted (Settings > General > VPN & Device Management), Developer Mode off, or free-account profile expired.'); });
  }
  async stop() { this.procs.forEach((p) => { try { p.kill(); } catch {} }); this.procs = []; }
  get running() { return this.procs.some((p) => p.exitCode === null); }
}

module.exports = { UsbSession, listUsb, tunnelUp, findRunnerId };
