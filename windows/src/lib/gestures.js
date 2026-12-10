'use strict';
// Pure gesture recogniser. Feed it pointer events; it emits device-level actions via `emit`.
// Times come from the caller (`t` in ms) so tests need no timers.
const LONG_MS = 500, MOVE_PX = 6, DBL_MS = 300, DBL_PX = 20;

class Gestures {
  constructor(emit) { this.emit = emit; this.s = null; this.lastTap = null; }

  down(p, t) { this.s = { start: p, last: p, t0: t, path: [{ ...p, t: 0 }], dragging: false, long: false }; }

  move(p, t) {
    const s = this.s; if (!s) return;
    s.last = p;
    if (!s.dragging && Math.hypot(p.x - s.start.x, p.y - s.start.y) > MOVE_PX) s.dragging = true;
    if (s.dragging) s.path.push({ ...p, t: t - s.t0 });
  }

  // Call periodically (or on a timer) while pressed; fires the long-press once.
  tick(t) {
    const s = this.s;
    if (s && !s.dragging && !s.long && t - s.t0 >= LONG_MS) { s.long = true; this.emit({ type: 'longpress', ...s.start, ms: 800 }); }
  }

  up(p, t) {
    const s = this.s; this.s = null; if (!s) return;
    if (s.long) return;
    if (s.dragging) { s.path.push({ ...p, t: t - s.t0 }); this.emit({ type: 'drag', path: s.path }); return; }
    const l = this.lastTap;
    if (l && t - l.t < DBL_MS && Math.hypot(p.x - l.x, p.y - l.y) < DBL_PX) {
      this.lastTap = null; this.emit({ type: 'doubletap', ...s.start }); return;
    }
    this.lastTap = { ...s.start, t }; this.emit({ type: 'tap', ...s.start });
  }

  // wheel: dy>0 = wheel down = content moves up = finger swipes up. Ctrl+wheel = pinch.
  wheel(p, dx, dy, ctrl) {
    if (ctrl) return this.emit({ type: 'pinch', ...p, scale: dy < 0 ? 1.5 : 0.6, velocity: dy < 0 ? 2 : -2 });
    const k = 0.6, len = Math.min(Math.hypot(dx, dy) * k, 300) || 0;
    if (!len) return;
    const ux = -dx / Math.hypot(dx, dy), uy = -dy / Math.hypot(dx, dy);
    this.emit({ type: 'scroll', from: p, to: { x: p.x + ux * len, y: p.y + uy * len } });
  }
}

const api = { Gestures, LONG_MS, MOVE_PX, DBL_MS };
if (typeof module !== 'undefined') module.exports = api; else globalThis.PD = Object.assign(globalThis.PD || {}, api);
