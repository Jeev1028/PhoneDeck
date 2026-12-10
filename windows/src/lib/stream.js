'use strict';
// Local MJPEG relay: renderer <img> -> 127.0.0.1:relay -> WDA MJPEG port (token added here, auto-reconnect).
const http = require('node:http');
const net = require('node:net');

function startRelay(getTarget, onState) {
  let down = null, fps = 0, frames = 0, upstream = null, want = false, timer = null;
  const tick = setInterval(() => { fps = frames; frames = 0; onState({ fps }); }, 1000);

  function connect() {
    if (!want) return;
    const t = getTarget();
    let hdr = Buffer.alloc(0), headed = false;
    upstream = net.connect(t.port, t.host);
    upstream.setNoDelay(true);
    upstream.on('connect', () => upstream.write(`GET /${t.token ? '?pdtoken=' + encodeURIComponent(t.token) : ''} HTTP/1.1\r\nHost: ${t.host}\r\n\r\n`));
    upstream.on('data', (b) => {
      if (!headed) {
        hdr = Buffer.concat([hdr, b]); const i = hdr.indexOf('\r\n\r\n'); if (i < 0) return;
        if (!/^HTTP\/1\.\d 200/.test(hdr.toString('latin1', 0, 12))) { onState({ error: /401/.test(hdr.toString('latin1', 0, 12)) ? 'Stream rejected: wrong token' : 'Stream refused' }); upstream.destroy(); return; }
        headed = true; b = hdr.subarray(i + 4); onState({ streaming: true, error: null });
      }
      // each part starts with the boundary line; count them as frames
      let n = 0, k = -1; while ((k = b.indexOf('--BoundaryString', k + 1)) >= 0) n++; frames += n;
      if (down && !down.destroyed) down.write(b);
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

module.exports = { startRelay };
