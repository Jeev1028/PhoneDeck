'use strict';
// Maps a point in the video element (CSS px) to device points.
// The stream image is letterboxed inside the element (object-fit: contain).
// `win` = WDA /window/size in points (already orientation-aware); `img` = stream frame pixel size.
// `safe` = optional safe-area insets in points, only used to clamp when `clampSafe` is set.

function fitRect(box, img) {
  const s = Math.min(box.w / img.w, box.h / img.h);
  const w = img.w * s, h = img.h * s;
  return { x: (box.w - w) / 2, y: (box.h - h) / 2, w, h };
}

// Returns {x,y} in device points, or null when the point is in the letterbox bars.
function toDevice(px, py, box, img, win, opts = {}) {
  if (!img.w || !img.h || !win.w || !win.h) return null;
  const r = fitRect(box, img);
  const u = (px - r.x) / r.w, v = (py - r.y) / r.h;
  if (u < 0 || u > 1 || v < 0 || v > 1) return null;
  let x = u * win.w, y = v * win.h;
  const o = opts.offset || { x: 0, y: 0 }; // manual calibration nudge, points
  x += o.x; y += o.y;
  const c = (n, max) => Math.min(Math.max(n, 0), max - 1);
  return { x: Math.round(c(x, win.w) * 10) / 10, y: Math.round(c(y, win.h) * 10) / 10 };
}

// WDA reports window size in the *current* orientation, but frames can lag behind a rotation.
// If frame and window aspect disagree (one portrait, one landscape), swap the window dims.
function reconcile(win, img) {
  const fp = img.h >= img.w, wp = win.h >= win.w;
  return fp === wp ? win : { w: win.h, h: win.w };
}

const api = { fitRect, toDevice, reconcile };
if (typeof module !== 'undefined') module.exports = api; else globalThis.PD = Object.assign(globalThis.PD || {}, api);
