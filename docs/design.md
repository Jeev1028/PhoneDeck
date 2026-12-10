# PhoneDeck design notes

## Decisions (and what was checked)
| Question | Decision | Basis |
|---|---|---|
| Touch injection | WebDriverAgent (XCTest runner). No jailbreak. | iOS sandbox blocks in-app injection. WDA endpoints (`/actions`, `/wda/touchAndHold`, `/wda/doubleTap`, `/wda/pinch`, `/wda/keys`, `/wda/pressButton`, `/wda/lock`, `/wda/homescreen`, `/orientation`, `/screenshot`) were confirmed by grepping `appium/WebDriverAgent` @ `30aac06`. |
| Video | WDA MJPEG server (port 9100), relayed locally by the Electron main process. | ReplayKit broadcast needs a user-started system picker each time and an extra extension target; not worth it for v1. Expect ~15-30 fps. |
| Launching the runner | `pymobiledevice3 developer dvt xcuitest <runner-bundle-id> --env ...` | CLI help of pymobiledevice3 11.74.0 inspected locally. Bundled with PyInstaller (built and smoke-tested). |
| iOS 17+ | `remote tunneld` (admin, UAC prompt) then `--tunnel <udid>`; optional `--userspace` mode. | CLI help. Not tested on a device. |
| Desktop shell | Electron | `<img>` MJPEG decoding is hardware accelerated and zero-copy; no Rust toolchain; electron-builder gives NSIS + zip. |
| Auth | Token enforced inside WDA by `ios/patches/phonedeck-token.patch` (HTTP `?pdtoken=` and MJPEG request line). | Stock WDA has no auth and listens on all interfaces. The token is passed to the runner as env `PHONEDECK_TOKEN` at launch. |
| IPAs | Two: `PhoneDeck.ipa` (host app) and `PhoneDeckRunner.ipa` (patched WDA). | Sideloaders sign one app per IPA; an `.xctrunner` cannot host another app. |

## Data flow
```
 Windows (Electron)                                    iPhone / iPad
 +-----------------------------+                       +---------------------------+
 | renderer: <img> + canvas    |                       | PhoneDeckRunner (WDA)     |
 |  gestures.js, mapping.js    |                       |  HTTP  :8100  (token)     |
 | main: wda.js  --HTTP------------------------------->|  MJPEG :9100  (token)     |
 |       stream.js (relay) <---MJPEG-------------------|                           |
 |       session.js -> pmd3.exe (usbmux, tunneld,      | PhoneDeck host app        |
 |        mounter, xcuitest launch) ---USB------------>|  status, IPs, guide       |
 +-----------------------------+   (or Wi-Fi/Tailscale for :8100/:9100 once WDA runs)
```

## Security model
- Nothing is exposed to the internet; the app refuses hosts that are not RFC1918, 100.64/10 (Tailscale), loopback, `*.local`, `*.ts.net`.
- Renderer CSP and a request filter only allow `127.0.0.1`. No telemetry, no update checks.
- Token is mandatory for Wi-Fi/Tailscale modes (app-side), and enforced device-side whenever the runner was launched by PhoneDeck (it always passes a token).
- Limit: the token travels in plain HTTP inside the LAN/tailnet (Tailscale is WireGuard-encrypted; plain Wi-Fi is not).
