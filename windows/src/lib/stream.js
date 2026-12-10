'use strict';
// Local MJPEG relay: renderer <img> -> 127.0.0.1:relay -> WDA MJPEG port (token added here, auto-reconnect).
// Latency: frames are parsed by Content-Length and only the newest complete frame is forwarded;
// if the browser side is backed up, frames are dropped instead of queued.
const http = require('node:http');
const net = require('node:net');

const B = Buffer.from('--BoundaryString');
const HDR_END = Buffer.from('\r\n\r\n');

// Pull every complete frame out of buf. Each frame starts at its boundary line. `rest` is the unconsumed tail.
function splitFrames(buf) {
  const frames = [];
  for (;;) {
    const s = buf.indexOf(B);
    if (s < 0) return { frames, rest: buf.subarray(Math.max(0, buf.length - B.length + 1)) };
    buf = buf.subarray(s);
    const h = buf.indexOf(HDR_END);
    if (h < 0) return { frames, rest: buf };
    const m = /content-length:\s*(\d+)/i.exec(buf.toString('latin1', 0, h));
    if (!m) { buf = buf.subarray(B.length); continue; } // malformed part: skip it
    const end = h + 4 + Number(m[1]);
    if (buf.length < end) return { frames, rest: buf };
    frames.push(buf.subarray(0, end));
    buf = buf.subarray(end);
  }
}

function startRelay(getTarget, onState) {
  let down = null, fps = 0, frames = 0, upstream = null, want = false, timer = null;
  const tick = setInterval(() => { fps = frames; frames = 0; onState({ fps }); }, 1000);

  function connect() {
    if (!want) return;
    const t = getTarget();
    let hdr = Buffer.alloc(0), headed = false, rest = Buffer.alloc(0);
    upstream = net.connect(t.port, t.host);
    upstream.setNoDelay(true);
    upstream.on('connect', () => upstream.write(`GET /${t.token ? '?pdtoken=' + encodeURIComponent(t.token) : ''} HTTP/1.1\r\nHost: ${t.host}\r\n\r\n`));
    upstream.on('data', (b) => {
      if (!headed) {
        hdr = Buffer.concat([hdr, b]); const i = hdr.indexOf(HDR_END); if (i < 0) return;
        if (!/^HTTP\/1\.\d 200/.test(hdr.toString('latin1', 0, 12))) { onState({ error: /401/.test(hdr.toString('latin1', 0, 12)) ? 'Stream rejected: wrong token' : 'Stream refused' }); upstream.destroy(); return; }
        headed = true; b = hdr.subarray(i + 4); onState({ streaming: true, error: null });
      }
      const r = splitFrames(rest.length ? Buffer.concat([rest, b]) : b);
      rest = r.rest;
      if (!r.frames.length) return;
      frames += r.frames.length;
      if (down && !down.destroyed && !down.writableNeedDrain) down.write(Buffer.concat([r.frames[r.frames.length - 1], Buffer.from('\r\n')]));
    });
    const retry = () => { onState({ streaming: false }); if (want) { clearTimeout(timer); timer = setTimeout(connect, 1500); } };
    upstream.on('error', (e) => onState({ error: 'Stream: ' + (e.code || e.message) }));
    upstream.on('close', retry);
  }

  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'multipart/x-mixed-replace; boundary=--BoundaryString', 'Cache-Control': 'no-store', Connection: 'close' });
    res.socket.setNoDelay(true);
    if (down) down.destroy();
    down = res; req.on('close', () => { if (down === res) down = null; });
  });

  return {
    listen: () => new Promise((r) => server.listen(0, '127.0.0.1', () => r(server.address().port))),
    start: () => { want = true; if (upstream) upstream.destroy(); else connect(); },
    stop: () => { want = false; clearTimeout(timer); upstream && upstream.destroy(); upstream = null; },
    close: () => { clearInterval(tick); server.close(); },
  };
}

module.exports = { startRelay, splitFrames };
