'use strict';
const $ = (id) => document.getElementById(id);
let cfg, devs = [], sel = null, binds = [];

const msg = (t, err) => { $('msg').textContent = t || ''; $('msg').className = err ? 'err' : ''; };

async function connect() {
  msg('Connecting...');
  const r = await window.pd.invoke('connect', $('host').value);
  if (!r.ok) { msg(r.error, true); return false; }
  msg('Connected' + (r.status?.ios?.ip ? ' - device Wi-Fi IP ' + r.status.ios.ip : '') + '. Mirror window opened.');
  return true;
}
$('connect').onclick = connect;

window.pd.on('state', (s) => { if (s.banner) msg(s.banner, true); if (s.error) msg(s.error, true); });
window.pd.on('log', (l) => { const el = $('log'); el.textContent += l + '\n'; el.scrollTop = el.scrollHeight; });

// devices / session
async function refreshDevs() {
  const r = await window.pd.invoke('usb:list'); devs = r.devices; if (r.error) msg(r.error, true);
  $('devs').innerHTML = ''; devs.forEach((d) => { const li = document.createElement('li'); li.textContent = `${d.name} (iOS ${d.ios || '?'})`; li.className = sel && sel.udid === d.udid ? 'sel' : ''; li.onclick = () => { sel = d; refreshDevs(); }; $('devs').append(li); });
  if (!sel && devs[0]) { sel = devs[0]; refreshDevs(); }
}
$('refresh').onclick = refreshDevs;
$('startWda').onclick = async () => {
  if (!sel) return msg('Pick a USB device first', true);
  msg('Starting WDA (first run mounts the developer image, may take minutes)...');
  const r = await window.pd.invoke('session:start', sel);
  r.ok ? connect() : msg(r.error, true);
};
$('stopWda').onclick = async () => { await window.pd.invoke('session:stop'); msg('Stopped'); };
$('stopTun').onclick = () => window.pd.invoke('tunnel:stop');
$('test').onclick = async () => { const r = await window.pd.invoke('test', $('host').value); msg(r.ok ? `OK: iOS ${r.ios}, ${r.ms} ms, screen ${r.window.width}x${r.window.height}` : r.error, !r.ok); };
$('saveHost').onclick = async () => { const h = $('host').value.trim(); if (!h) return; cfg = await window.pd.invoke('cfg:set', { hosts: [...new Set([...cfg.hosts, h])] }); hostsUi(); };
const hostsUi = () => { $('hosts').innerHTML = cfg.hosts.map((h) => `<option value="${h.replace(/[^\w.:-]/g, '')}">`).join(''); };
const modeUi = () => { $('usbBox').style.display = cfg.mode === 'usb' ? '' : 'none'; $('netBox').style.display = cfg.mode === 'usb' ? 'none' : ''; $('mode').value = cfg.mode; };
$('mode').onchange = async () => { try { cfg = await window.pd.invoke('cfg:set', { mode: $('mode').value }); } catch (e) { cfg.mode = $('mode').value; msg('Set a token in Settings to use network modes', true); $('dlg').showModal(); } modeUi(); };

// key bindings editor
const NUM = (name, v, ph) => `<input type="number" data-f="${name}" value="${v ?? ''}" placeholder="${ph}" title="${name}">`;
function bindRow(b, i) {
  const t = b.type, el = document.createElement('div'); el.className = 'bind';
  const coords = {
    swipe: NUM('fromX', b.fromX, 'fromX%') + NUM('fromY', b.fromY, 'fromY%') + ' to ' + NUM('toX', b.toX, 'toX%') + NUM('toY', b.toY, 'toY%') + NUM('ms', b.ms ?? 80, 'ms'),
    tap: NUM('x', b.x, 'x% (blank=cursor)') + NUM('y', b.y, 'y%'),
    hold: NUM('x', b.x, 'x% (blank=cursor)') + NUM('y', b.y, 'y%') + NUM('ms', b.ms ?? 800, 'ms'),
    button: `<select data-f="name"><option>home</option><option>volumeUp</option><option>volumeDown</option></select>`,
    switcher: '',
  }[t];
  el.innerHTML = `<button type="button" class="k" data-f="key">${b.key || 'press key...'}</button>
    <select data-f="type">${['swipe', 'tap', 'hold', 'button', 'switcher'].map((x) => `<option ${x === t ? 'selected' : ''}>${x}</option>`).join('')}</select>${coords}
    <button type="button" data-del="${i}">x</button>`;
  const nm = el.querySelector('select[data-f=name]'); if (nm) nm.value = b.name || 'home';
  el.addEventListener('change', (e) => {
    const f = e.target.dataset.f; if (!f) return;
    if (f === 'type') { binds[i] = { key: b.key, type: e.target.value }; renderBinds(); return; }
    b[f] = e.target.type === 'number' ? (e.target.value === '' ? '' : +e.target.value) : e.target.value;
  });
  el.addEventListener('click', (e) => {
    if (e.target.dataset.del !== undefined) { binds.splice(+e.target.dataset.del, 1); renderBinds(); }
    else if (e.target.dataset.f === 'key') {
      e.target.textContent = 'press combo...';
      const on = (ev) => { const k = window.PD.combo(ev); if (!k) return; ev.preventDefault(); ev.stopPropagation(); b.key = k; window.removeEventListener('keydown', on, true); renderBinds(); };
      window.addEventListener('keydown', on, true);
    }
  });
  return el;
}
function renderBinds() { $('binds').replaceChildren(...binds.map(bindRow)); }
$('addBind').onclick = () => { binds.push({ key: '', type: 'tap' }); renderBinds(); };

// settings
$('settingsBtn').onclick = () => {
  const f = $('form').elements;
  for (const k of ['mode', 'port', 'mjpegPort', 'token', 'fps', 'quality', 'tunnelMode', 'bundleId', 'rightClick']) f[k].value = cfg[k];
  f.ox.value = cfg.offset.x; f.oy.value = cfg.offset.y;
  binds = JSON.parse(JSON.stringify(cfg.bindings)); renderBinds();
  $('serr').textContent = ''; $('dlg').showModal();
};
$('save').onclick = async (e) => {
  e.preventDefault(); const f = $('form').elements;
  try {
    cfg = await window.pd.invoke('cfg:set', { mode: f.mode.value, port: +f.port.value, mjpegPort: +f.mjpegPort.value, token: f.token.value, fps: +f.fps.value, quality: +f.quality.value, tunnelMode: f.tunnelMode.value, bundleId: f.bundleId.value, rightClick: f.rightClick.value, offset: { x: +f.ox.value, y: +f.oy.value }, bindings: binds });
    $('dlg').close(); modeUi(); msg('Saved. Restart the WDA session to apply port/token changes.');
  } catch (er) { $('serr').textContent = er.message.replace(/^Error invoking remote method '[^']+': Error: /, ''); }
};

// Bluetooth mouse
let bt = { running: false, connected: false };
const btUi = () => { $('btToggle').textContent = bt.running ? 'Disable Bluetooth input' : 'Enable Bluetooth input'; $('btMsg').textContent = !bt.running ? '' : bt.connected ? 'Phone connected as a Bluetooth mouse.' : 'Waiting: pair this PC from the phone (Settings > Bluetooth).'; };
$('btToggle').onclick = async () => { if (bt.running) await window.pd.invoke('hid:stop'); else { const r = await window.pd.invoke('hid:start'); if (!r.ok) msg(r.error, true); } };
$('btCal').onclick = async () => { const r = await window.pd.invoke('hid:calibrate'); msg(r.ok ? 'Pointer calibrated' : r.error, !r.ok); };
window.pd.on('state', (s) => { if (s.hid) { bt = s.hid; btUi(); } });

// updates: checked on launch (read-only request to github.com); installing needs a click
let upd = null;
async function checkUpdate(manual) {
  const r = await window.pd.invoke('update:check');
  if (!r.ok) return manual && msg(r.error, true);
  upd = r.update; $('upd').hidden = !upd;
  if (!upd) return manual && msg('You are up to date (v' + r.cur + ')');
  $('upd').innerHTML = `Update ${upd.version} available (you have ${r.cur}). <button id="doUpd" class="primary">Install and restart</button>`;
  $('doUpd').onclick = async () => { msg('Downloading update...'); const x = await window.pd.invoke('update:install', upd); x.ok ? msg('Installer started, closing...') : msg(x.error, true); };
}
$('chkUpd').onclick = () => checkUpdate(true);

(async () => {
  checkUpdate(false);
  cfg = await window.pd.invoke('cfg:get'); bt.running = cfg.hidOn; btUi(); modeUi(); hostsUi(); $('host').value = cfg.lastHost;
  const env = await window.pd.invoke('env:check');
  if (env.usbmuxd !== 'running') $('env').textContent = 'Apple usbmuxd not found: install "Apple Devices" from the Microsoft Store (or iTunes) for USB.';
  refreshDevs();
})();
