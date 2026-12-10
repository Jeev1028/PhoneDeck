'use strict';
const $ = (id) => document.getElementById(id);
const { toDevice, reconcile } = window.PD;
let cfg, devs = [], sel = null, winSize = { w: 390, h: 844 }, fps = 0, connected = false, fails = 0, trail = [], want = false, orient = 'PORTRAIT';
const g = new window.PD.Gestures(act);

const msg = (t, err) => { $('msg').textContent = t || ''; $('msg').className = err ? 'err' : ''; };
const banner = (t) => { $('banner').style.display = t ? 'block' : 'none'; $('banner').textContent = t || ''; };
let q = Promise.resolve();
const wda = (m, ...a) => (q = q.then(() => window.pd.invoke('wda', m, a)).then((r) => { if (!r.ok) msg(r.error, true); return r; }));

function act(a) {
  if (a.type === 'tap') wda('tap', a.x, a.y);
  else if (a.type === 'doubletap') wda('doubleTap', a.x, a.y);
  else if (a.type === 'longpress') wda('longPress', a.x, a.y, a.ms);
  else if (a.type === 'drag') wda('drag', a.path);
  else if (a.type === 'scroll') wda('scroll', a.from, a.to);
  else if (a.type === 'pinch') wda('pinch', a.x, a.y, a.scale, a.velocity);
}

function geom() {
  const r = $('ov').getBoundingClientRect(), v = $('video');
  const img = { w: v.naturalWidth, h: v.naturalHeight };
  return { box: { w: r.width, h: r.height }, img, win: reconcile(winSize, img), r };
}
function dev(e) { const o = geom(); return { p: toDevice(e.clientX - o.r.left, e.clientY - o.r.top, o.box, o.img, o.win, { offset: cfg.offset }), o }; }

const ov = $('ov');
ov.addEventListener('mousedown', (e) => {
  const { p } = dev(e); if (!p || e.button !== 0) return;
  g.down(p, performance.now()); trail = [e]; ov.focus();
});
window.addEventListener('mousemove', (e) => {
  const { p, o } = dev(e);
  if (g.s && p) { g.move(p, performance.now()); trail.push(e); }
  draw(e, p, o);
});
window.addEventListener('mouseup', (e) => {
  if (!g.s || e.button !== 0) return;
  const { p } = dev(e); g.up(p || g.s.last, performance.now()); trail = []; draw();
});
ov.addEventListener('contextmenu', (e) => {
  e.preventDefault(); const { p } = dev(e); if (!p) return;
  if (cfg.rightClick === 'home') return wda('home');
  wda('drag', [{ x: 1, y: p.y, t: 0 }, { x: Math.min(winSize.w * 0.6, 200), y: p.y, t: 120 }]); // iOS Back = left-edge swipe
});
ov.addEventListener('wheel', (e) => {
  e.preventDefault(); const { p } = dev(e); if (!p) return;
  g.wheel(p, e.deltaX, e.deltaY, e.ctrlKey);
}, { passive: false });
setInterval(() => g.tick(performance.now()), 50);

// keyboard -> focused field on the device
let buf = '', kt = null;
const flush = () => { if (buf) { wda('keys', buf); buf = ''; } };
window.addEventListener('keydown', (e) => {
  if (!connected || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || $('dlg').open) return;
  let c = null;
  if (e.key.length === 1 && !e.ctrlKey && !e.altKey) c = e.key;
  else if (e.key === 'Enter') c = '\n'; else if (e.key === 'Backspace') c = '\b'; else if (e.key === 'Tab') c = '\t';
  else if (e.ctrlKey && e.key.toLowerCase() === 'v') return paste();
  if (c === null) return;
  e.preventDefault(); buf += c; clearTimeout(kt); kt = setTimeout(flush, 30);
});
async function paste() { const t = await window.pd.invoke('clipboard:read'); if (t) wda('keys', t); }

// toolbar
$('bar').addEventListener('click', async (e) => {
  const a = e.target.dataset.a; if (!a || !connected) return;
  if (a === 'home') wda('home'); else if (a === 'lock') wda('lock');
  else if (a === 'volUp') wda('button', 'volumeUp'); else if (a === 'volDown') wda('button', 'volumeDown');
  else if (a === 'paste') paste();
  else if (a === 'rotate') { orient = orient === 'PORTRAIT' ? 'LANDSCAPE' : 'PORTRAIT'; await wda('orientation', orient); setTimeout(refreshWin, 600); }
  else if (a === 'switcher') { const { w, h } = winSize; const x = w / 2; wda('drag', [{ x, y: h - 2, t: 0 }, { x, y: h * 0.6, t: 300 }, { x, y: h * 0.6, t: 800 }]); }
  else if (a === 'shot') { const r = await window.pd.invoke('screenshot'); msg(r.ok ? 'Saved ' + r.file : r.error, !r.ok); }
});
$('q').addEventListener('change', () => window.pd.invoke('quality', { fps: cfg.fps, scale: +$('q').value, quality: cfg.quality }).then((r) => !r.ok && msg(r.error, true)));
async function refreshWin() { const r = await window.pd.invoke('wda', 'windowSize', []); if (r.ok) winSize = { w: r.v.width, h: r.v.height }; }

// overlay: live drag trail + calibration
function draw(e, p, o) {
  const c = ov, x = c.getContext('2d'), r = c.getBoundingClientRect();
  c.width = r.width; c.height = r.height; x.clearRect(0, 0, c.width, c.height);
  if (trail.length > 1) { x.strokeStyle = '#4aa3ff'; x.lineWidth = 3; x.beginPath(); trail.forEach((t, i) => { const px = t.clientX - r.left, py = t.clientY - r.top; i ? x.lineTo(px, py) : x.moveTo(px, py); }); x.stroke(); }
  if (!$('dbg').checked) return;
  o = o || geom(); const f = window.PD.fitRect(o.box, o.img.w ? o.img : { w: 1, h: 1 });
  x.strokeStyle = '#0f0'; x.strokeRect(f.x, f.y, f.w, f.h);
  x.fillStyle = '#0f0'; x.font = '12px monospace';
  x.fillText(`frame ${o.img.w}x${o.img.h}px  window ${o.win.w}x${o.win.h}pt  off ${cfg.offset.x},${cfg.offset.y}`, 8, 16);
  if (e && p) { x.fillText(`device ${p.x}, ${p.y}`, 8, 32); x.beginPath(); x.moveTo(e.clientX - r.left - 8, e.clientY - r.top); x.lineTo(e.clientX - r.left + 8, e.clientY - r.top); x.moveTo(e.clientX - r.left, e.clientY - r.top - 8); x.lineTo(e.clientX - r.left, e.clientY - r.top + 8); x.stroke(); }
}
$('dbg').addEventListener('change', () => draw());

// connection
async function connect() {
  msg('Connecting...');
  const r = await window.pd.invoke('connect', $('host').value);
  want = true;
  if (!r.ok) { connected = false; msg(r.error, true); banner(r.error); return false; }
  winSize = { w: r.window.width, h: r.window.height };
  $('video').src = r.stream + '?t=' + Date.now(); connected = true; fails = 0; banner(''); msg('Connected' + (r.status?.ios?.ip ? ' - device Wi-Fi IP ' + r.status.ios.ip : ''));
  return true;
}
$('connect').onclick = connect;
$('video').addEventListener('error', () => { if (connected) setTimeout(() => ($('video').src = $('video').src.replace(/\?t=\d+/, '?t=' + Date.now())), 1500); });
setInterval(async () => {
  if (!want) return;
  const r = await window.pd.invoke('ping');
  if (r.error) { fails++; banner('Connection lost, retrying... ' + r.error); if (fails >= 2) await connect(); }
  else { fails = 0; banner(''); $('stats').textContent = `${fps} fps | ${r.ms} ms RTT`; }
}, 2000);
window.pd.on('state', (s) => { if (s.fps !== undefined) fps = s.fps; if (s.error) banner(s.error); });
window.pd.on('log', (l) => { const el = $('log'); el.textContent += l + '\n'; el.scrollTop = el.scrollHeight; });

// devices / session
async function refreshDevs() {
  const r = await window.pd.invoke('usb:list'); devs = r.devices; if (r.error) msg(r.error, true);
  $('devs').innerHTML = ''; devs.forEach((d) => { const li = document.createElement('li'); li.textContent = `${d.name} (iOS ${d.ios || '?'})`; li.className = sel && sel.udid === d.udid ? 'sel' : ''; li.onclick = () => { sel = d; refreshDevs(); }; $('devs').append(li); });
  if (!sel && devs[0]) { sel = devs[0]; refreshDevs(); }
}
$('refresh').onclick = refreshDevs;
$('startWda').onclick = async () => { if (!sel) return msg('Pick a USB device first', true); msg('Starting WDA (first run mounts the developer image, may take minutes)...'); const r = await window.pd.invoke('session:start', sel); r.ok ? connect() : (msg(r.error, true), banner(r.error)); };
$('stopWda').onclick = async () => { await window.pd.invoke('session:stop'); connected = false; want = false; $('video').removeAttribute('src'); msg('Stopped'); };
$('stopTun').onclick = () => window.pd.invoke('tunnel:stop');
$('test').onclick = async () => { const r = await window.pd.invoke('test', $('host').value); msg(r.ok ? `OK: iOS ${r.ios}, ${r.ms} ms, screen ${r.window.width}x${r.window.height}` : r.error, !r.ok); };
$('saveHost').onclick = async () => { const h = $('host').value.trim(); if (!h) return; cfg = await window.pd.invoke('cfg:set', { hosts: [...new Set([...cfg.hosts, h])] }); hostsUi(); };
const hostsUi = () => { $('hosts').innerHTML = cfg.hosts.map((h) => `<option value="${h.replace(/[^\w.:-]/g, '')}">`).join(''); };
const modeUi = () => { $('usbBox').style.display = cfg.mode === 'usb' ? '' : 'none'; $('netBox').style.display = cfg.mode === 'usb' ? 'none' : ''; $('mode').value = cfg.mode; };
$('mode').onchange = async () => { try { cfg = await window.pd.invoke('cfg:set', { mode: $('mode').value }); } catch (e) { cfg.mode = $('mode').value; msg('Set a token in Settings to use network modes', true); $('dlg').showModal(); } modeUi(); };

// settings
$('settingsBtn').onclick = () => { const f = $('form').elements; for (const k of ['mode', 'port', 'mjpegPort', 'token', 'fps', 'quality', 'tunnelMode', 'bundleId', 'rightClick']) f[k].value = cfg[k]; f.ox.value = cfg.offset.x; f.oy.value = cfg.offset.y; $('serr').textContent = ''; $('dlg').showModal(); };
$('save').onclick = async (e) => {
  e.preventDefault(); const f = $('form').elements;
  try { cfg = await window.pd.invoke('cfg:set', { mode: f.mode.value, port: +f.port.value, mjpegPort: +f.mjpegPort.value, token: f.token.value, fps: +f.fps.value, quality: +f.quality.value, tunnelMode: f.tunnelMode.value, bundleId: f.bundleId.value, rightClick: f.rightClick.value, offset: { x: +f.ox.value, y: +f.oy.value } }); $('dlg').close(); modeUi(); msg('Saved. Restart the WDA session to apply port/token changes.'); }
  catch (er) { $('serr').textContent = er.message.replace(/^Error invoking remote method '[^']+': Error: /, ''); }
};

(async () => {
  cfg = await window.pd.invoke('cfg:get'); modeUi(); hostsUi(); $('host').value = cfg.lastHost;
  const env = await window.pd.invoke('env:check');
  if (env.usbmuxd !== 'running') $('env').textContent = env.usbmuxd === 'missing' ? 'Apple usbmuxd not found: install "Apple Devices" from the Microsoft Store (or iTunes) for USB.' : 'Apple Mobile Device Service is stopped: start it or reinstall Apple Devices.';
  refreshDevs();
})();
