'use strict';
// Turns "put the pointer at device point (x,y)" into relative Bluetooth-mouse reports.
// iOS applies pointer acceleration that depends on the size of each report, so we measure a table
// [reportSize, pointsMovedPerReport] (calibrate()) and invert it. The pointer position is tracked in a model
// (iOS never tells us), re-synced by home() which slams the pointer into the top-left corner.

const STEPS = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 127];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Piecewise-linear interpolation through (0,0) and the table, forced monotonic so it can be inverted.
function gainFn(table) {
  const pts = [[0, 0]]; let top = 0;
  for (const [s, g] of table) { top = Math.max(top, g); pts.push([s, top]); }
  const f = (s) => {
    if (s <= 0) return 0;
    for (let i = 1; i < pts.length; i++) if (s <= pts[i][0]) { const [s0, g0] = pts[i - 1], [s1, g1] = pts[i]; return g0 + ((g1 - g0) * (s - s0)) / (s1 - s0); }
    const [s0, g0] = pts[pts.length - 2], [s1, g1] = pts[pts.length - 1]; return g1 + ((g1 - g0) / (s1 - s0)) * (s - s1);
  };
  const inv = (g) => { // smallest report size s whose gain is g
    for (let i = 1; i < pts.length; i++) if (g <= pts[i][1]) { const [s0, g0] = pts[i - 1], [s1, g1] = pts[i]; return g1 === g0 ? s1 : s0 + ((s1 - s0) * (g - g0)) / (g1 - g0); }
    return pts[pts.length - 1][0];
  };
  return { f, inv, max: pts[pts.length - 1][0] };
}

class Pointer {
  // send(line): writes a command to pdhid. lo = distance (pt) the pointer centre keeps from each screen edge.
  constructor({ send, table, lo = 16, size = { w: 393, h: 852 } }) {
    this.send = send; this.g = gainFn(table); this.lo = lo; this.size = size; this.pos = null; this.target = null; this.busy = null; this.down = false;
  }

  setSize(w, h) { if (w !== this.size.w || h !== this.size.h) { this.size = { w, h }; this.pos = null; } }
  clamp(x, y) { const { w, h } = this.size, lo = this.lo; return { x: Math.min(Math.max(x, lo), w - lo), y: Math.min(Math.max(y, lo), h - lo) }; }

  async home() { // slam into the top-left corner; enough reports to cross the whole screen at the biggest step
    const n = Math.ceil(Math.max(this.size.w, this.size.h) / Math.max(this.g.f(127), 1)) + 2;
    for (let i = 0; i < n; i++) { this.send('m -127 -127'); await sleep(12); }
    this.pos = { x: this.lo, y: this.lo }; await sleep(80);
  }

  // Reports (integer vectors) that move the modelled pointer from `from` towards `to`; also returns where it ends up.
  plan(from, to) {
    const out = []; let p = { ...from };
    for (let i = 0; i < 64; i++) {
      const dx = to.x - p.x, dy = to.y - p.y, m = Math.hypot(dx, dy);
      if (m < 0.6) break;
      const s = Math.min(this.g.inv(Math.min(m, this.g.f(this.g.max))), this.g.max);
      let cx = Math.round((dx / m) * s), cy = Math.round((dy / m) * s);
      if (cx === 0 && cy === 0) { if (s < 0.5) break; cx = dx > 0 ? 1 : dx < 0 ? -1 : 0; cy = cx === 0 ? (dy > 0 ? 1 : -1) : 0; }
      const sc = Math.hypot(cx, cy), g = this.g.f(sc);
      if (g < 0.05) break; // dead zone: very small reports do not move the pointer at all
      const np = this.clamp(p.x + (cx / sc) * g, p.y + (cy / sc) * g);
      if (np.x === p.x && np.y === p.y) break;
      out.push([cx, cy]); p = np;
    }
    return { reports: out, end: p };
  }

  async moveTo(x, y) {
    if (!this.pos) await this.home();
    const { reports, end } = this.plan(this.pos, this.clamp(x, y));
    for (const [cx, cy] of reports) { this.send(`m ${cx} ${cy}`); const s = Math.hypot(cx, cy); await sleep(s >= 48 ? 70 : s >= 20 ? 40 : 12); } // big reports are dropped when sent back to back
    this.pos = end;
  }

  // Follow the mouse: only the newest target is kept while a move is being sent.
  follow(x, y) {
    this.target = { x, y };
    if (!this.busy) this.busy = (async () => { while (this.target) { const t = this.target; this.target = null; await this.moveTo(t.x, t.y); await sleep(4); } this.busy = null; })();
    return this.busy;
  }
  async settle() { while (this.busy) await this.busy; }

  async press(x, y) { await this.settle(); await this.moveTo(x, y); this.send('b 1'); this.down = true; }
  async release(x, y) { await this.settle(); if (x !== undefined) await this.moveTo(x, y); this.send('b 0'); this.down = false; }

  async tap(x, y) { await this.press(x, y); await sleep(45); await this.release(); }
  async hold(x, y, ms) { await this.press(x, y); await sleep(ms); await this.release(); }
  async wheel(n) { this.send(`w ${Math.max(-127, Math.min(127, Math.round(n)))}`); }

  // path: [{x,y,t}] (t in ms from start); holdMs: stay down at the end.
  async drag(path, holdMs = 0) {
    await this.press(path[0].x, path[0].y);
    const t0 = Date.now();
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], dur = Math.max(b.t - a.t, 1), start = Date.now();
      for (;;) {
        const k = Math.min((Date.now() - start) / dur, 1);
        await this.moveTo(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k);
        if (k >= 1) break;
        await sleep(10);
      }
    }
    if (holdMs) await sleep(holdMs);
    await this.release();
    return Date.now() - t0;
  }

  // Measure the table. shot() -> {x, y} pointer centre in points (or null) after the previous send; base must have no pointer.
  async calibrate(shot, onProgress = () => {}) {
    await this.home(); await sleep(300);
    const c = await shot(); if (!c) throw new Error('Pointer not visible: is AssistiveTouch on and the phone paired?');
    this.lo = Math.round(c.x); // corner reading = how far the pointer centre stays from the edge
    const table = [], maxX = this.size.w - this.lo - 2;
    for (const s of STEPS) {
      let n = Math.max(2, Math.min(60, Math.round(150 / Math.max(0.3, s * 0.5))));
      for (let tries = 0; tries < 4; tries++) {
        await this.home(); await sleep(150);
        for (let i = 0; i < n; i++) { this.send(`m ${s} 0`); await sleep(10); }
        await sleep(250);
        const p = await shot(); if (!p) { n = Math.max(1, Math.floor(n / 2)); continue; }
        if (p.x >= maxX && n > 1) { n = Math.max(1, Math.floor(n / 2)); continue; } // hit the right edge: measure with fewer reports
        table.push([s, Math.max(0, (p.x - this.lo) / n)]); break;
      }
      onProgress(s);
    }
    await this.home();
    this.g = gainFn(table);
    return { table, lo: this.lo };
  }
}

// Where the pointer is, from two BGRA screenshots ({w,h,data}); base must not contain it. Returns points (px / scale) or null.
function locate(base, img, scale) {
  const xs = [], ys = [], n = img.w * img.h, a = base.data, b = img.data;
  for (let i = 0, o = 0; i < n; i++, o += 4) {
    const d = Math.abs(a[o] - b[o]) + Math.abs(a[o + 1] - b[o + 1]) + Math.abs(a[o + 2] - b[o + 2]);
    if (d > 60) { xs.push(i % img.w); ys.push((i / img.w) | 0); }
  }
  if (xs.length < 50) return null;
  const med = (v) => v.sort((p, q) => p - q)[v.length >> 1];
  return { x: med(xs) / scale, y: med(ys) / scale };
}

const api = { Pointer, gainFn, locate, STEPS };
if (typeof module !== 'undefined') module.exports = api; else globalThis.PD = Object.assign(globalThis.PD || {}, api);
