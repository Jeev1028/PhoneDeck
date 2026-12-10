'use strict';
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { Wda } = require('./lib/wda');
const S = require('./lib/settings');
const pmd = require('./lib/pmd3');
const { UsbSession, listUsb } = require('./lib/session');
const { startRelay } = require('./lib/stream');

// No telemetry, no auto-update, no remote content: the only network peers are the device and Apple's DDI download via pmd3.
const file = () => path.join(app.getPath('userData'), 'settings.json');
let win, cfg, wda, relay, relayPort, host = '127.0.0.1', usb = new UsbSession(), logs = [];
const log = (l) => { logs.push(l); if (logs.length > 500) logs.shift(); win?.webContents.send('log', l); };
const state = (o) => win?.webContents.send('state', o);

const target = () => ({ host, port: cfg.mjpegPort, token: cfg.token });
const mk = () => { wda = new Wda({ host, port: cfg.port, mjpegPort: cfg.mjpegPort, token: cfg.token }); };

async function connect(h) {
  const errs = S.validate(cfg); if (errs.length) throw new Error(errs.join('; '));
  if (cfg.mode === 'usb') host = '127.0.0.1';
  else { host = (h || cfg.lastHost || '').trim(); if (!S.isPrivateHost(host)) throw new Error('Host must be a LAN, Tailscale (100.x / *.ts.net) or loopback address. Public addresses are refused.'); cfg.lastHost = host; S.save(file(), cfg); }
  mk();
  const st = await wda.status();
  const win_ = await wda.windowSize();
  relay.start();
  return { status: st, window: win_, stream: `http://127.0.0.1:${relayPort}/` };
}

function handlers() {
  const h = ipcMain.handle.bind(ipcMain);
  h('cfg:get', () => cfg);
  h('cfg:set', (_, c) => { const n = { ...cfg, ...c }; const e = S.validate(n); if (e.length) throw new Error(e.join('; ')); cfg = n; S.save(file(), cfg); return cfg; });
  h('env:check', async () => ({ usbmuxd: await pmd.usbmuxdInstalled(), logs }));
  h('usb:list', async () => { try { return { devices: await listUsb() }; } catch (e) { return { devices: [], error: e.message }; } });
  h('session:start', async (_, d) => { try { await usb.start(d, cfg, log); return { ok: true }; } catch (e) { await usb.stop(); return { ok: false, error: e.message }; } });
  h('session:stop', async () => { relay.stop(); await usb.stop(); return { ok: true }; });
  h('connect', async (_, hostArg) => { try { return { ok: true, ...(await connect(hostArg)) }; } catch (e) { return { ok: false, error: e.message }; } });
  h('test', async (_, hostArg) => {
    if (!S.isPrivateHost(hostArg)) return { ok: false, error: 'Public addresses are refused' };
    try { const w = new Wda({ host: hostArg, port: cfg.port, token: cfg.token }); const t0 = Date.now(); const s = await w.status(); const probe = await w.windowSize().catch((e) => { throw e; }); return { ok: true, ms: Date.now() - t0, ios: s.os?.version, window: probe }; }
    catch (e) { return { ok: false, error: e.message }; }
  });
  h('ping', async () => { const t = Date.now(); try { await wda.status(); return { ms: Date.now() - t }; } catch (e) { return { error: e.message }; } });
  h('wda', async (_, m, args) => { try { return { ok: true, v: await wda[m](...args) }; } catch (e) { return { ok: false, error: e.message }; } });
  h('screenshot', async () => {
    try { const b = await wda.screenshot(); const dir = app.getPath('pictures'); const f = path.join(dir, `PhoneDeck-${new Date().toISOString().replace(/[:.]/g, '-')}.png`); fs.writeFileSync(f, Buffer.from(b, 'base64')); return { ok: true, file: f }; }
    catch (e) { return { ok: false, error: e.message }; }
  });
  h('quality', async (_, q) => { try { await wda.settings({ mjpegServerFramerate: q.fps, mjpegScalingFactor: q.scale, mjpegServerScreenshotQuality: q.quality }); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; } });
  h('tunnel:stop', () => pmd.elevated('taskkill', ['/F', '/IM', 'pmd3.exe']));
  h('clipboard:read', () => require('electron').clipboard.readText());
}

app.whenReady().then(async () => {
  cfg = S.load(file()); host = '127.0.0.1'; mk();
  relay = startRelay(target, state); relayPort = await relay.listen();
  handlers();
  win = new BrowserWindow({ width: 520, height: 960, minWidth: 360, minHeight: 480, backgroundColor: '#111', webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true } });
  win.setMenuBarVisibility(false);
  win.webContents.session.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file:|devtools:|http:\/\/127\.0\.0\.1)/.test(d.url) }));
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
});
app.on('before-quit', () => { usb.stop(); relay?.close(); });
app.on('window-all-closed', () => app.quit());
