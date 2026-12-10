'use strict';
// Pure gesture recogniser. Feed it pointer events; it emits device-level actions via `emit`.
// Times come from the caller (`t` in ms) so tests need no timers.
const LONG_MS = 500, MOVE_PX = 6, DBL_MS = 300, DBL_PX = 20, HOLD_MIN_MS = 150;

// Each extra pointerMove costs ~60 ms inside WDA, so keep only the start, the end and (if the path is really curved) one corner.
function distToSeg(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const k = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - (a.x + k * dx), p.y - (a.y + k * dy));
}
function simplify(path, tol = 25) {
  if (path.length <= 2) return path;
  const a = path[0], b = path[path.length - 1];
  let best = -1, bd = 0;
  for (let i = 1; i < path.length - 1; i++) { const d = distToSeg(path[i], a, b); if (d > bd) { bd = d; best = i; } }
  return bd > tol ? [a, path[best], b] : [a, b];
}

// Key combo string for an event-like object, e.g. "Ctrl+Shift+KeyA", "ArrowLeft". Uses `code` so it ignores layout/shift state.
function combo(e) {
  if (['ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight'].includes(e.code)) return '';
  return (e.ctrlKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '') + e.code;
}

// Turn a saved key binding into an action for act(). Percent coordinates are of the screen in points (orientation-safe);
// a blank x/y means "where the mouse cursor is". Returns null when the cursor is needed but unknown.
function bindingToAction(b, win, cursor) {
  const pt = (x, y) => {
    const useCur = x === null || x === undefined || x === '' || y === null || y === undefined || y === '';
    if (useCur) return cursor ? { x: cursor.x, y: cursor.y } : null;
    return { x: (x / 100) * win.w, y: (y / 100) * win.h };
  };
  if (b.type === 'swipe') {
    const a = pt(b.fromX, b.fromY), z = pt(b.toX, b.toY); if (!a || !z) return null;
    return { type: 'drag', path: [{ ...a, t: 0 }, { ...z, t: b.ms || 80 }], holdMs: b.holdMs || 0 };
  }
  if (b.type === 'tap') { const p = pt(b.x, b.y); return p && { type: 'tap', ...p }; }
  if (b.type === 'hold') { const p = pt(b.x, b.y); return p && { type: 'longpress', ...p, ms: b.ms || 800 }; }
  if (b.type === 'button') return { type: 'button', name: b.name };
  if (b.type === 'switcher') return { type: 'switcher' };
  return null;
}

class Gestures {
  constructor(emit, live = false) { this.emit = emit; this.live = live; this.s = null; this.lastTap = null; }

  down(p, t) { this.s = { start: p, last: p, t0: t, path: [{ ...p, t: 0 }], dragging: false, long: false }; }

  move(p, t) {
    const s = this.s; if (!s) return;
    s.last = p;
    if (!s.dragging && Math.hypot(p.x - s.start.x, p.y - s.start.y) > MOVE_PX) {
      s.dragging = true;
      if (this.live) this.emit({ type: 'touch', phase: 'down', ...s.start });
    }
    if (s.dragging) { s.path.push({ ...p, t: t - s.t0 }); if (this.live) this.emit({ type: 'touch', phase: 'move', ...p }); }
  }

  // Call periodically (or on a timer) while pressed; fires the long-press once.
  tick(t) {
    const s = this.s;
    if (s && !s.dragging && !s.long && t - s.t0 >= LONG_MS) { s.long = true; this.emit({ type: 'longpress', ...s.start, ms: 800 }); }
  }

  up(p, t) {
    const s = this.s; this.s = null; if (!s) return;
    if (s.long) return;
    if (s.dragging && this.live) { this.emit({ type: 'touch', phase: 'up', ...p }); return; }
    if (s.dragging) {
      s.path.push({ ...p, t: t - s.t0 });
      const lastMove = s.path[s.path.length - 2].t, holdMs = Math.max(0, t - s.t0 - lastMove);
      s.path[s.path.length - 1].t = lastMove; // the release point is where the last move ended; the wait becomes a hold
      this.emit({ type: 'drag', path: simplify(s.path), holdMs: holdMs > HOLD_MIN_MS ? Math.min(holdMs, 5000) : 0 });
      return;
    }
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

var api = { Gestures, LONG_MS, MOVE_PX, DBL_MS, simplify, combo, bindingToAction };
if (typeof module !== 'undefined') module.exports = api; else globalThis.PD = Object.assign(globalThis.PD || {}, api);
