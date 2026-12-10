'use strict';
// Thin WDA client. Every request carries ?pdtoken= when a token is set (see ios/patches).
class Wda {
  constructor({ host, port = 8100, mjpegPort = 9100, token = '', tune = {} }) { Object.assign(this, { host, port, mjpegPort, token, tune }); this.sid = null; }

  url(p, port = this.port) {
    const q = this.token ? (p.includes('?') ? '&' : '?') + 'pdtoken=' + encodeURIComponent(this.token) : '';
    return `http://${this.host}:${port}${p}${q}`;
  }

  async req(method, p, body, timeout = 8000) {
    let r;
    try {
      r = await fetch(this.url(p), { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
    } catch (e) { throw new Error(`Cannot reach WDA at ${this.host}:${this.port} (${e.cause?.code || e.name}). Is the session started and the device reachable?`); }
    if (r.status === 401) throw new Error('WDA rejected the token. Restart the session after changing the token in Settings.');
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.value?.message || `WDA HTTP ${r.status}`);
    return j.value;
  }

  status() { return this.req('GET', '/status', undefined, 3000); }
  async session() {
    if (!this.sid) {
      const v = await this.req('POST', '/session', { capabilities: { alwaysMatch: {} } });
      this.sid = v.sessionId;
      await this.req('POST', `/session/${this.sid}/appium/settings`, { settings: { mjpegServerFramerate: this.tune.fps || 60, mjpegScalingFactor: this.tune.scale || 50, mjpegServerScreenshotQuality: this.tune.quality || 25, waitForIdleTimeout: 0, animationCoolOffTimeout: 0, snapshotMaxDepth: 1 } }).catch(() => {});
    }
    return this.sid;
  }
  async s(method, p, body) {
    try { return await this.req(method, `/session/${await this.session()}${p}`, body); }
    catch (e) { if (/invalid session|no such driver/i.test(e.message)) { this.sid = null; return this.req(method, `/session/${await this.session()}${p}`, body); } throw e; }
  }
  windowSize() { return this.s('GET', '/window/size'); }
  settings(o) { return this.s('POST', '/appium/settings', { settings: o }); }
  button(name) { return this.s('POST', '/wda/pressButton', { name }); }
  home() { return this.req('POST', '/wda/homescreen'); }
  lock() { return this.req('POST', '/wda/lock'); }
  screenshot() { return this.req('GET', '/screenshot', undefined, 15000); }
  orientation(o) { return this.s('POST', '/orientation', { orientation: o }); }
  setClipboard(text) { return this.req('POST', '/wda/setPasteboard', { content: Buffer.from(text).toString('base64'), contentType: 'plaintext' }); }
  keys(text) { return this.s('POST', '/wda/keys', { value: [...text] }); }
  tap(x, y) { return this.act([{ type: 'pointer', id: 'f', parameters: { pointerType: 'touch' }, actions: [{ type: 'pointerMove', duration: 0, x, y }, { type: 'pointerDown' }, { type: 'pause', duration: 20 }, { type: 'pointerUp' }] }]); }
  doubleTap(x, y) { return this.s('POST', '/wda/doubleTap', { x, y }); }
  longPress(x, y, ms) { return this.act([{ type: 'pointer', id: 'f', parameters: { pointerType: 'touch' }, actions: [{ type: 'pointerMove', duration: 0, x, y }, { type: 'pointerDown' }, { type: 'pause', duration: ms }, { type: 'pointerUp' }] }]); }
  // Live path drag: WDA W3C actions with one pointerMove per recorded sample.
  drag(path, holdMs = 0) {
    const a = [{ type: 'pointerMove', duration: 0, x: path[0].x, y: path[0].y }, { type: 'pointerDown' }];
    for (let i = 1; i < path.length; i++) a.push({ type: 'pointerMove', duration: Math.max(Math.round(path[i].t - path[i - 1].t), 1), x: path[i].x, y: path[i].y });
    if (holdMs > 0) a.push({ type: 'pause', duration: Math.round(holdMs) });
    a.push({ type: 'pointerUp' });
    return this.act([{ type: 'pointer', id: 'f', parameters: { pointerType: 'touch' }, actions: a }]);
  }
  scroll(from, to) { return this.drag([{ ...from, t: 0 }, { ...to, t: 120 }]); }
  pinch(x, y, scale, velocity) { return this.s('POST', '/wda/pinch', { x, y, scale, velocity }); }
  touch(phase, x, y) { return this.s('POST', '/wda/pd/touch', { phase, x, y }); } // needs the patched runner (ios/patches/phonedeck-touch.patch)
  act(actions) { return this.s('POST', '/actions', { actions }); }
}

module.exports = { Wda };
