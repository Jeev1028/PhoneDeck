# Using PhoneDeck over Tailscale

PhoneDeck has **its own token (PIN)**. It is not a Tailscale auth key, and PhoneDeck never talks to Tailscale's API. Tailscale only provides the encrypted network path; the PhoneDeck token is the lock on the phone's control port.

## 1. Put both devices on one tailnet
1. Install Tailscale on the iPhone/iPad (App Store) and on the Windows PC (tailscale.com/download). Sign in with the **same account** on both.
2. Both must show *Connected*. In the admin console (login.tailscale.com/admin/machines) you should see both machines.
3. Note the phone's address: the `100.x.y.z` shown in the machines list, in the Tailscale app, or in the PhoneDeck host app under "Tailscale". Its MagicDNS name (`iphone.<tailnet>.ts.net`) also works.
4. Check from the PC: `tailscale ping <phone-100.x>` should reply. If it says "direct" or "via DERP", both are fine.

## 2. Make sure the ACL allows it
The default tailnet policy already allows everything between your own devices. If you edited it (login.tailscale.com/admin/acls), allow your PC to reach the phone on ports 8100 and 9100, e.g.:
```
{ "action": "accept", "src": ["<your-user-or-pc-tag>"], "dst": ["<phone-or-tag>:8100,9100"] }
```
Phone and PC owned by different users or shared nodes: the phone must be shared to the PC's user, and the ACL must name that user.

## 3. Create the PhoneDeck token
1. Open PhoneDeck > **Settings**.
2. **Token / PIN**: 4-64 characters from letters, digits and `. _ ~ -` (for example `maple-4821-river`). A random 8-character one is generated on first run; you may replace it.
3. Set **Mode** to Tailscale and press Save.
4. **Restart the WDA session over USB** (Start WDA session). The token is handed to the runner when it launches; changing it later has no effect on an already-running runner.

## 4. Connect
1. Unplug USB (optional). Keep the phone unlocked or recently active; WDA stops if the runner is killed or the phone reboots.
2. Choose **Tailscale**, type the phone's `100.x.y.z` (or `*.ts.net` name), press **Test connection** (shows iOS version and round-trip time), then **Connect**.
3. "WDA rejected the token" means the token in Settings differs from the one the runner started with: restart the session over USB.

## Notes
- PhoneDeck refuses public addresses; only LAN, `100.64.0.0/10`, loopback, `.local` and `.ts.net` hosts are accepted.
- Do **not** enable Tailscale Funnel or serve these ports publicly.
- On the tailnet the traffic is WireGuard-encrypted. On plain Wi-Fi the token travels unencrypted, so prefer Tailscale on untrusted networks.
- Windows Firewall does not matter for outgoing connections, but the phone's Tailscale app must be running (iOS may pause VPNs in Low Power Mode).
