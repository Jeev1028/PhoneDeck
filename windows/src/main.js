'use strict';
const { app, BrowserWindow, ipcMain, screen, clipboard, nativeImage } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { Wda } = require('./lib/wda');
const S = require('./lib/settings');
const pmd = require('./lib/pmd3');
const { UsbSession, listUsb } = require('./lib/session');
const { startRelay } = require('./lib/stream');
const updater = require('./lib/updater');
const { Hid } = require('./lib/hid');
const { Pointer, locate } = require('./lib/pointer');

// No telemetry or remote content. Network peers: the device, Apple's DDI download via pmd3, and (update check) github.com releases of this repo; installs only on click, after a SHA-256 check.
const file = () => path.join(app.getPath('userData'), 'settings.json');
const TB = 44; // mirror toolbar height (px); keep in sync with mirror.html
let win, mirror, cfg, wda, relay, relayPort, host = '127.0.0.1', usb = new UsbSession(), logs = [];
let want = false, fails = 0, lastLand = null, lastHost = '';

const send = (ch, v) => BrowserWindow.getAllWindows().forEach((w) => !w.isDestroyed() && w.webContents.send(ch, v));
const log = (l) => { logs.push(l); if (logs.length > 500) logs.shift(); send('log', l); };
const state = (o) => send('state', o);
const target = () => ({ host, port: cfg.mjpegPort, token: cfg.token });
const tune = () => ({ fps: cfg.fps, scale: cfg.scale, quality: cfg.quality });
const mk = () => { wda = new Wda({ host, port: cfg.port, mjpegPort: cfg.mjpegPort, token: cfg.token, tune: tune() }); };

async function connect(h) {
  const errs = S.validate(cfg); if (errs.length) throw new Error(errs.join('; '));
  if (cfg.mode === 'usb') host = '127.0.0.1';
  else { host = (h || cfg.lastHost || '').trim(); if (!S.isPrivateHost(host)) throw new Error('Host must be a LAN, Tailscale (100.x / *.ts.net) or loopback address. Public addresses are refused.'); cfg.lastHost = host; S.save(file(), cfg); }
  lastHost = h || '';
  mk();
  const st = await wda.status();
  const size = await wda.windowSize();
  relay.start(); want = true; fails = 0;
  openMirror();
  return { status: st, window: size };
}

// Watchdog: auto-reconnect when the connection drops.
setInterval(async () => {
  if (!want || !wda) return;
  const t = Date.now();
  try { await wda.status(); fails = 0; state({ rtt: Date.now() - t, banner: '' }); }
  catch (e) {
    fails++; state({ banner: 'Connection lost, retrying... ' + e.message });
    if (fails >= 2) { try { await connect(lastHost); } catch (e2) { state({ banner: e2.message }); } }
  }
}, 2000);

function openMirror() {
  if (mirror && !mirror.isDestroyed()) { mirror.show(); mirror.focus(); mirror.webContents.send('reload'); return; }
  lastLand = null;
  mirror = new BrowserWindow({ width: 420, height: 900, minWidth: 240, minHeight: 300, useContentSize: true, title: 'PhoneDeck Mirror', backgroundColor: '#000', autoHideMenuBar: true, webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true } });
  mirror.setMenuBarVisibility(false);
  lockDown(mirror);
  mirror.loadFile(path.join(__dirname, 'renderer', 'mirror.html'));
}

// Fit the mirror window to the frame: keep the aspect ratio while resizing and swap dimensions when the device rotates.
function fitMirror(w, h) {
  if (!mirror || mirror.isDestroyed() || !w || !h) return;
  const land = w > h, ratio = w / h, area = screen.getDisplayMatching(mirror.getBounds()).workArea;
  let [cw, ch] = mirror.getContentSize();
  let sw = cw, sh = ch - TB;
  if (lastLand === null) { sh = Math.min(area.height * 0.85, 900) - TB; sw = sh * ratio; }
  else if (land !== lastLand) { [sw, sh] = [sh, sw]; }
  const k = Math.min(1, (area.width * 0.95) / sw, (area.height * 0.95 - TB) / sh);
  sw *= k; sh *= k;
  lastLand = land;
  mirror.setAspectRatio(0); // clear, resize, then lock the new ratio (frame size counts as "extra")
  mirror.setContentSize(Math.round(sw), Math.round(sh) + TB);
  const [ow, oh] = mirror.getSize(), [cw2, ch2] = mirror.getContentSize();
  mirror.setAspectRatio(ratio, { width: ow - cw2, height: oh - ch2 + TB });
}

function lockDown(w) { w.webContents.session.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file:|devtools:|http:\/\/127\.0\.0\.1)/.test(d.url) })); }

// Bluetooth mouse (real-time input). pdhid.exe makes this PC a BLE mouse; Pointer turns device points into mouse reports.
let hid = null, ptr = null, calibrating = false;
const hidExe = () => (app.isPackaged ? path.join(process.resourcesPath, 'hid', 'pdhid.exe') : path.join(__dirname, '..', 'hid', 'bin', 'Release', 'net9.0-windows10.0.19041.0', 'pdhid.exe'));
function hidStart() {
  if (hid) return;
  hid = new Hid(hidExe(), (ev) => {
    if (ev.log) log('[bt] ' + ev.log);
    if (ev.running === false) { hid = null; ptr = null; }
    if (ev.running !== undefined) state({ hid: { running: ev.running, connected: ev.connected } });
    if (ev.connected && !cfg.hidCal.done && want) calibrate().catch((e) => state({ banner: e.message }));
  });
  ptr = new Pointer({ send: (l) => hid.send(l), table: cfg.hidCal.table, lo: cfg.hidCal.lo });
  hid.start();
  if (!cfg.hidOn) { cfg = { ...cfg, hidOn: true }; S.save(file(), cfg); }
}
function hidStop() { hid?.stop(); hid = null; ptr = null; state({ hid: { running: false, connected: false } }); if (cfg.hidOn) { cfg = { ...cfg, hidOn: false }; S.save(file(), cfg); } }
const bmp = (png) => { const im = nativeImage.createFromBuffer(png), s = im.getSize(); return { w: s.width, h: s.height, data: im.toBitmap() }; };
async function calibrate() {
  if (!ptr || !hid.connected) throw new Error('Pair the phone with the PC first (Settings > Bluetooth), with AssistiveTouch on.');
  if (calibrating) return; calibrating = true; state({ banner: 'Calibrating the pointer (about 20 s), do not touch the phone...' });
  try {
    const win = await wda.windowSize(); ptr.setSize(win.width, win.height);
    await new Promise((r) => setTimeout(r, 4000)); // let the pointer fade out so the first screenshot has none
    const base = bmp(Buffer.from(await wda.screenshot(), 'base64')), scale = base.w / win.width;
    const r = await ptr.calibrate(async () => locate(base, bmp(Buffer.from(await wda.screenshot(), 'base64')), scale));
    cfg = { ...cfg, hidCal: { done: true, lo: r.lo, table: r.table } }; S.save(file(), cfg);
    state({ banner: '' }); log('pointer calibrated: ' + JSON.stringify(r));
  } finally { calibrating = false; }
}

function handlers() {
  const h = ipcMain.handle.bind(ipcMain);
  h('cfg:get', () => cfg);
  h('cfg:set', (_, c) => { const n = { ...cfg, ...c }; const e = S.validate(n); if (e.length) throw new Error(e.join('; ')); cfg = n; S.save(file(), cfg); send('cfg', cfg); return cfg; });
  h('update:check', async () => { try { return { ok: true, cur: app.getVersion(), update: await updater.check(app.getVersion()) }; } catch (e) { return { ok: false, error: e.message }; } });
  h('update:install', async (_, u) => {
    try { const f = await updater.download(u); require('node:child_process').spawn(f, [], { detached: true, stdio: 'ignore' }).unref(); setTimeout(() => app.quit(), 500); return { ok: true }; }
    catch (e) { return { ok: false, error: e.message }; }
  });
  h('env:check', async () => ({ usbmuxd: await pmd.usbmuxdInstalled(), logs }));
  h('usb:list', async () => { try { return { devices: await listUsb() }; } catch (e) { return { devices: [], error: e.message }; } });
  h('session:start', async (_, d) => { try { await usb.start(d, cfg, log); return { ok: true }; } catch (e) { await usb.stop(); return { ok: false, error: e.message }; } });
  h('session:stop', async () => { want = false; relay.stop(); await usb.stop(); if (mirror && !mirror.isDestroyed()) mirror.close(); return { ok: true }; });
  h('connect', async (_, hostArg) => { try { return { ok: true, ...(await connect(hostArg)) }; } catch (e) { return { ok: false, error: e.message }; } });
  h('mirror:open', () => { if (!want) return { ok: false, error: 'Not connected yet' }; openMirror(); return { ok: true }; });
  h('mirror:init', async () => { const size = await wda.windowSize().catch(() => null); return { stream: `http://127.0.0.1:${relayPort}/`, window: size && { w: size.width, h: size.height }, cfg }; });
  h('mirror:aspect', (_, w, hh) => fitMirror(w, hh));
  h('test', async (_, hostArg) => {
    if (!S.isPrivateHost(hostArg)) return { ok: false, error: 'Public addresses are refused' };
    try { const w = new Wda({ host: hostArg, port: cfg.port, token: cfg.token }); const t0 = Date.now(); const s = await w.status(); const probe = await w.windowSize(); return { ok: true, ms: Date.now() - t0, ios: s.os?.version, window: probe }; }
    catch (e) { return { ok: false, error: e.message }; }
  });
  h('wda', async (_, m, args) => { try { return { ok: true, v: await wda[m](...args) }; } catch (e) { return { ok: false, error: e.message }; } });
  h('screenshot', async () => {
    try { const b = await wda.screenshot(); const f = path.join(app.getPath('pictures'), `PhoneDeck-${new Date().toISOString().replace(/[:.]/g, '-')}.png`); fs.writeFileSync(f, Buffer.from(b, 'base64')); return { ok: true, file: f }; }
    catch (e) { return { ok: false, error: e.message }; }
  });
  h('quality', async (_, q) => {
    try { cfg = { ...cfg, fps: q.fps, scale: q.scale, quality: q.quality }; S.save(file(), cfg); wda.tune = tune(); await wda.settings({ mjpegServerFramerate: q.fps, mjpegScalingFactor: q.scale, mjpegServerScreenshotQuality: q.quality }); return { ok: true }; }
    catch (e) { return { ok: false, error: e.message }; }
  });
  h('tunnel:stop', () => pmd.elevated('taskkill', ['/F', '/IM', 'pmd3.exe']));
  h('hid:start', () => { try { hidStart(); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; } });
  h('hid:stop', () => { hidStop(); return { ok: true }; });
  h('hid:calibrate', async () => { try { cfg = { ...cfg, hidCal: { ...cfg.hidCal, done: false } }; await calibrate(); return { ok: true, cal: cfg.hidCal }; } catch (e) { state({ banner: '' }); return { ok: false, error: e.message }; } });
  h('hid:home', () => ptr?.home());
  h('hid:touch', async (_, t) => {
    if (!ptr || calibrating) return { ok: false };
    ptr.setSize(t.w, t.h);
    if (t.phase === 'down') await ptr.press(t.x, t.y); else if (t.phase === 'move') ptr.follow(t.x, t.y); else await ptr.release(t.x, t.y);
    return { ok: true };
  });
  h('hid:act', async (_, a, size) => {
    if (!ptr || calibrating) return { ok: false };
    ptr.setSize(size.w, size.h);
    if (a.type === 'tap') await ptr.tap(a.x, a.y); else if (a.type === 'longpress') await ptr.hold(a.x, a.y, a.ms); else if (a.type === 'drag') await ptr.drag(a.path, a.holdMs || 0);
    return { ok: true };
  });
  h('hid:wheel', (_, n) => ptr?.wheel(n));
  h('clipboard:read', () => clipboard.readText());
}

app.whenReady().then(async () => {
  cfg = S.load(file()); host = '127.0.0.1'; mk();
  relay = startRelay(target, state); relayPort = await relay.listen();
  handlers();
  win = new BrowserWindow({ width: 320, height: 760, minWidth: 300, minHeight: 480, backgroundColor: '#111', title: 'PhoneDeck', webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true } });
  win.setMenuBarVisibility(false);
  lockDown(win);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.on('closed', () => app.quit());
  if (cfg.hidOn) try { hidStart(); } catch (e) { log(e.message); }
});
app.on('before-quit', () => { hid?.stop(); usb.stop(); relay?.close(); });
app.on('window-all-closed', () => app.quit());
