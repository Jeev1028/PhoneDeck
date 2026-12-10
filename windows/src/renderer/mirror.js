'use strict';
const $ = (id) => document.getElementById(id);
const M = window.PD;
let bt = false, btDown = false, btMove = null, cfg, winSize = { w: 393, h: 852 }, fps = 0, rtt = 0, trail = [], orient = 'PORTRAIT', cursor = null, lastDims = '';
const g = new M.Gestures(act);

const toast = (t) => { $('toast').textContent = t; $('toast').style.opacity = 1; clearTimeout(toast.t); toast.t = setTimeout(() => ($('toast').style.opacity = 0), 2500); };
const banner = (t) => { $('banner').style.display = t ? 'block' : 'none'; $('banner').textContent = t || ''; };
let q = Promise.resolve();
// Calls are serialised on purpose: WDA runs one touch at a time (~400 ms each), so queueing keeps gestures in order.
const wda = (m, ...a) => (q = q.then(() => window.pd.invoke('wda', m, a)).then((r) => { if (!r.ok) toast(r.error); return r; }));

// Bluetooth mode: the phone sees a real mouse, so send raw press/move/release and let iOS decide tap / hold / drag.
const hidTouch = (phase, p) => window.pd.invoke('hid:touch', { phase, x: p.x, y: p.y, w: winSize.w, h: winSize.h });
function flushMove() { if (btMove && btDown) { const p = btMove; btMove = null; hidTouch('move', p); } }
setInterval(flushMove, 8);

function act(a) {
  if (bt && ['tap', 'longpress', 'drag'].includes(a.type)) { window.pd.invoke('hid:act', a, winSize); return; }
  if (bt && a.type === 'scroll') { window.pd.invoke('hid:wheel', Math.sign(a.from.y - a.to.y) * 3); return; }
  if (a.type === 'tap') wda('tap', a.x, a.y);
  else if (a.type === 'doubletap') wda('doubleTap', a.x, a.y);
  else if (a.type === 'longpress') wda('longPress', a.x, a.y, a.ms);
  else if (a.type === 'drag') wda('drag', a.path, a.holdMs || 0);
  else if (a.type === 'scroll') wda('scroll', a.from, a.to);
  else if (a.type === 'pinch') wda('pinch', a.x, a.y, a.scale, a.velocity);
  else if (a.type === 'button') wda(a.name === 'home' ? 'home' : 'button', a.name);
  else if (a.type === 'switcher') { const { w, h } = winSize; const x = w / 2; wda('drag', [{ x, y: h - 2, t: 0 }, { x, y: h * 0.6, t: 250 }], 500); }
}

function geom() {
  const r = $('ov').getBoundingClientRect(), v = $('video');
  const img = { w: v.naturalWidth, h: v.naturalHeight };
  return { box: { w: r.width, h: r.height }, img, win: M.reconcile(winSize, img), r };
}
function dev(e) { const o = geom(); return { p: M.toDevice(e.clientX - o.r.left, e.clientY - o.r.top, o.box, o.img, o.win, { offset: cfg.offset }), o }; }

const ov = $('ov');
ov.addEventListener('mousedown', (e) => { const { p } = dev(e); if (!p || e.button !== 0) return; ov.focus(); if (bt) { btDown = true; hidTouch('down', p); return; } g.down(p, performance.now()); trail = [e]; });
window.addEventListener('mousemove', (e) => {
  const { p, o } = dev(e); cursor = p;
  if (btDown) { if (p) btMove = p; return; }
  if (g.s && p) { g.move(p, performance.now()); trail.push(e); }
  draw(e, p, o);
});
window.addEventListener('mouseup', (e) => { if (btDown && e.button === 0) { const { p } = dev(e); btDown = false; btMove = null; hidTouch('up', p || cursor || { x: 0, y: 0 }); return; } if (!g.s || e.button !== 0) return; const { p } = dev(e); g.up(p || g.s.last, performance.now()); trail = []; draw(); });
ov.addEventListener('contextmenu', (e) => {
  e.preventDefault(); const { p } = dev(e); if (!p) return;
  if (cfg.rightClick === 'home') return act({ type: 'button', name: 'home' });
  wda('drag', [{ x: 1, y: p.y, t: 0 }, { x: Math.min(winSize.w * 0.6, 200), y: p.y, t: 80 }], 0); // iOS Back = left-edge swipe
});
ov.addEventListener('wheel', (e) => { e.preventDefault(); if (bt) { window.pd.invoke('hid:wheel', -Math.sign(e.deltaY) * Math.max(1, Math.round(Math.abs(e.deltaY) / 40))); return; } const { p } = dev(e); if (p) g.wheel(p, e.deltaX, e.deltaY, e.ctrlKey); }, { passive: false });
setInterval(() => g.tick(performance.now()), 50);

// keys: user bindings first, then plain typing into the focused device field
let buf = '', kt = null;
const flush = () => { if (buf) { wda('keys', buf); buf = ''; } };
window.addEventListener('keydown', (e) => {
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
  const k = M.combo(e); if (!k) return;
  if ($('bind').checked && !e.repeat) {
    const b = cfg.bindings.find((x) => x.key === k);
    if (b) {
      e.preventDefault();
      const a = M.bindingToAction(b, M.reconcile(winSize, { w: $('video').naturalWidth, h: $('video').naturalHeight }), cursor);
      if (a) act(a); else toast('Move the mouse over the screen first (binding uses the cursor position)');
      return;
    }
  }
  let c = null;
  if (e.key.length === 1 && !e.ctrlKey && !e.altKey) c = e.key;
  else if (e.key === 'Enter') c = '\n'; else if (e.key === 'Backspace') c = '\b'; else if (e.key === 'Tab') c = '\t';
  else if (e.ctrlKey && e.key.toLowerCase() === 'v') return paste();
  if (c === null) return;
  e.preventDefault(); buf += c; clearTimeout(kt); kt = setTimeout(flush, 30);
});
async function paste() { const t = await window.pd.invoke('clipboard:read'); if (t) wda('keys', t); }

$('bar').addEventListener('click', async (e) => {
  const a = e.target.dataset.a; if (!a) return;
  if (a === 'home') act({ type: 'button', name: 'home' }); else if (a === 'lock') wda('lock');
  else if (a === 'volUp') wda('button', 'volumeUp'); else if (a === 'volDown') wda('button', 'volumeDown');
  else if (a === 'paste') paste(); else if (a === 'switcher') act({ type: 'switcher' });
  else if (a === 'rotate') { orient = orient === 'PORTRAIT' ? 'LANDSCAPE' : 'PORTRAIT'; await wda('orientation', orient); }
  else if (a === 'shot') { const r = await window.pd.invoke('screenshot'); toast(r.ok ? 'Saved ' + r.file : r.error); }
});
$('q').addEventListener('change', () => window.pd.invoke('quality', { fps: cfg.fps, scale: +$('q').value, quality: cfg.quality }).then((r) => !r.ok && toast(r.error)));

function draw(e, p, o) {
  const c = ov, x = c.getContext('2d'), r = c.getBoundingClientRect();
  c.width = r.width; c.height = r.height; x.clearRect(0, 0, c.width, c.height);
  if (trail.length > 1) { x.strokeStyle = '#4aa3ff'; x.lineWidth = 3; x.beginPath(); trail.forEach((t, i) => { const px = t.clientX - r.left, py = t.clientY - r.top; i ? x.lineTo(px, py) : x.moveTo(px, py); }); x.stroke(); }
  if (!$('dbg').checked) return;
  o = o || geom(); const f = M.fitRect(o.box, o.img.w ? o.img : { w: 1, h: 1 });
  x.strokeStyle = '#0f0'; x.strokeRect(f.x, f.y, f.w, f.h); x.fillStyle = '#0f0'; x.font = '12px monospace';
  x.fillText(`frame ${o.img.w}x${o.img.h}px  window ${o.win.w}x${o.win.h}pt  off ${cfg.offset.x},${cfg.offset.y}`, 8, 16);
  if (e && p) x.fillText(`device ${p.x}, ${p.y}`, 8, 32);
}
$('dbg').addEventListener('change', () => draw());

// Rotate: when the frame's dimensions change, resize the window (main process) and re-read the point size.
setInterval(async () => {
  const v = $('video'), d = v.naturalWidth + 'x' + v.naturalHeight;
  if (!v.naturalWidth || d === lastDims) return;
  const flipped = lastDims && (v.naturalWidth > v.naturalHeight) !== (+lastDims.split('x')[0] > +lastDims.split('x')[1]);
  lastDims = d; orient = v.naturalWidth > v.naturalHeight ? 'LANDSCAPE' : 'PORTRAIT';
  window.pd.invoke('mirror:aspect', v.naturalWidth, v.naturalHeight);
  if (flipped || !winSize) { const r = await window.pd.invoke('wda', 'windowSize', []); if (r.ok) winSize = { w: r.v.width, h: r.v.height }; }
}, 300);

function load(init) {
  cfg = init.cfg; if (init.window) winSize = init.window; $('q').value = cfg.scale;
  $('video').src = init.stream + '?t=' + Date.now();
}
$('video').addEventListener('error', () => setTimeout(() => ($('video').src = $('video').src.replace(/\?t=\d+/, '?t=' + Date.now())), 1500));
window.pd.on('state', (s) => { if (s.hid) { bt = !!s.hid.connected; $('btn').textContent = bt ? 'BT on' : 'BT off'; $('btn').className = bt ? 'on' : ''; } if (s.fps !== undefined) fps = s.fps; if (s.rtt !== undefined) rtt = s.rtt; if (s.banner !== undefined) banner(s.banner); if (s.error) banner(s.error); $('stats').textContent = `${fps} fps | ${rtt} ms`; });
window.pd.on('cfg', (c) => { cfg = c; });
window.pd.on('reload', () => window.pd.invoke('mirror:init').then(load));
window.pd.invoke('mirror:init').then(load);
