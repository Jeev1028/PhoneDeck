'use strict';
const { spawn } = require('node:child_process');
const fs = require('node:fs');

// Wraps pdhid.exe (the Bluetooth LE mouse). Commands go to stdin; "subscribed N" / "ready" / "adv ..." come back on stdout.
class Hid {
  constructor(exe, onEvent) { this.exe = exe; this.onEvent = onEvent; this.p = null; this.connected = false; }

  start() {
    if (this.p) return;
    if (!fs.existsSync(this.exe)) throw new Error('Bluetooth helper missing: ' + this.exe);
    this.p = spawn(this.exe, [], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let buf = '';
    this.p.stdout.on('data', (d) => {
      buf += d; let i;
      while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); this.line(l); }
    });
    this.p.stderr.on('data', (d) => this.onEvent({ log: String(d).trim() }));
    this.p.stdin.on('error', () => {});
    this.p.on('exit', (c) => { this.p = null; this.connected = false; this.onEvent({ running: false, connected: false, log: 'pdhid exited ' + c }); });
    this.onEvent({ running: true, connected: false });
  }

  line(l) {
    const m = /^subscribed (\d+)/.exec(l);
    if (m) { this.connected = +m[1] > 0; this.onEvent({ running: true, connected: this.connected }); }
    else if (l) this.onEvent({ log: l });
  }

  send(l) { if (this.p && this.p.stdin.writable) this.p.stdin.write(l + '\n'); }
  stop() { if (this.p) { this.send('b 0'); this.send('q'); const p = this.p; setTimeout(() => p.kill(), 500); } }
}

module.exports = { Hid };
