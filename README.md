# PhoneDeck

Mirror **and control** an iPhone/iPad from Windows. Click = tap, hold = long press, drag = swipe, wheel = scroll, keyboard = typing. Works over USB, same Wi-Fi, or Tailscale.

> Status: built without access to a physical iOS device. See [What was not verified](#what-was-not-verified).

```
 Windows PC (Electron)                          iPhone / iPad
 +---------------------------+                  +-----------------------------+
 | video panel + gestures    |  USB (first run) | PhoneDeckRunner = WDA       |
 | pmd3.exe (pymobiledevice3)|----------------->| started by pymobiledevice3  |
 | WDA client + MJPEG relay  |  Wi-Fi/Tailscale | HTTP :8100 / MJPEG :9100    |
 +---------------------------+<================>| (token required)            |
                                                | PhoneDeck host app (status) |
                                                +-----------------------------+
```
Design details: [docs/design.md](docs/design.md).

## Repo layout
`/ios` Xcode project (XcodeGen) + WDA token patch + build script · `/windows` Electron app + pymobiledevice3 bundler · `/docs` · `/.github/workflows`

## Install
Download from Releases: `PhoneDeck-<v>-win.exe` (installer) or `PhoneDeck-<v>-win.zip` (portable), and `PhoneDeckRunner.ipa` (required, uses **one** app slot). `PhoneDeck.ipa` is an optional status screen; skip it if you are short on slots. The Windows app shows the device's Wi-Fi IP after connecting; the Tailscale IP is in the Tailscale app.
Windows needs **Apple Devices** (Microsoft Store) or iTunes for USB (provides usbmuxd). The app tells you if it is missing.

## First-run walkthrough
1. **Sideload `PhoneDeckRunner.ipa`** (and optionally `PhoneDeck.ipa`) with Sideloadly or AltStore using your Apple ID. (Free Apple ID: 3 active apps / 10 App IDs per week limit may apply; the runner embeds a test bundle, so it uses extra IDs.) Profiles last **7 days**: re-sign weekly (AltStore can auto-refresh while on the same Wi-Fi as its server; Sideloadly can re-sign on a schedule).
2. On the device: Settings > General > VPN & Device Management > trust your Apple ID.
3. **Developer Mode**: Settings > Privacy & Security > Developer Mode > On, restart, confirm. (The toggle only appears after a sideloaded app is installed.)
4. Plug in via USB, tap **Trust**. In PhoneDeck choose **USB**, **Refresh**, select the device, **Start WDA session**.
   - First time: it mounts the Developer Disk Image (downloaded from the internet via pymobiledevice3).
   - iOS 17+: the default **userspace** tunnel needs no admin rights (tested on iOS 26.5). If it fails, Settings > Tunnel > tunneld uses a Windows admin (UAC) prompt instead.
   - The runner bundle id is auto-detected (Sideloadly may rename it); override in Settings.
5. The screen appears. Mouse/keyboard now control the device.
6. **Wi-Fi / Tailscale**: set a Token in Settings (required), restart the WDA session once over USB so the runner knows the token, then you may unplug. Choose Wi-Fi or Tailscale, enter the device IP (shown in the host app) or `100.x` address, **Test connection**, **Connect**. **A USB launch is still needed each time the runner stops** (reboot, 7-day re-sign, crash); iOS offers no way to start it from the network.

## Controls
| Input | Action |
|---|---|
| Click | Tap (double click = double tap) |
| Hold > 500 ms | Long press |
| Press-move-release | Drag (path is sampled and replayed with its timing; a live trail is drawn) |
| Wheel | Swipe scroll; Ctrl+Wheel = pinch |
| Right-click | Back (left-edge swipe) or Home, set in Settings |
| Keyboard / Ctrl+V | Types into the focused field / types the Windows clipboard |
Toolbar: Home, Apps (swipe-up-and-hold), Lock, Vol+/-, Shot (saved to Pictures), Rotate, Paste, quality slider, Calibrate overlay, fps + RTT.

## Build from source
```
cd windows && npm ci && npm test && npm run lint
pwsh pmd3/build.ps1      # builds resources/pmd3/pmd3.exe
npm run dist             # installer + zip in windows/dist
```
iOS (macOS only): `cd ios && scripts/build-ios.sh` (needs XcodeGen). CI does all of this; push a `vX.Y.Z` tag to publish a Release.

## Troubleshooting
- **No devices listed**: install Apple Devices/iTunes; unlock phone; tap Trust; try another cable/port.
- **Developer Mode off**: step 3. If the toggle is missing, install a sideloaded app first; `pymobiledevice3 amfi reveal-developer-mode` can also reveal it.
- **DDI mount failed**: unlock the phone, keep it connected, ensure internet for the first download; retry.
- **iOS 17+ tunnel fails**: accept the UAC prompt; reinstall Apple Devices (network driver); try the userspace tunnel; use "Stop tunnel" and retry.
- **WDA does not start**: trust the profile; re-sign if older than 7 days; make sure the runner is installed (log shows `[wda]` lines).
- **Test connection fails on Wi-Fi**: Windows Firewall/AP client isolation; ports 8100 and 9100 must be reachable.
- **Tailscale** (full steps: [docs/tailscale.md](docs/tailscale.md)): both devices on the same tailnet; ACLs must allow your PC to reach the phone on 8100 and 9100; use the phone's `100.x` address or MagicDNS name.
- **"rejected the token"**: the token in Settings differs from the one the runner was launched with. Restart the session.
- **Taps land off-target**: enable Calibrate, compare window/frame sizes, nudge the offset in Settings.

## Known limits
- Frame rate is limited by WDA screenshot-based MJPEG: typically 10-30 fps, higher resolution lowers it. Latency over Wi-Fi is higher than USB.
- Secure text fields, DRM video and some banking apps render black or are not captured.
- Drags are sent after release (WDA actions cannot be streamed live), so the device finger path lags the mouse.
- App switcher uses a swipe gesture (Face ID devices); Home-button devices may need a double Home.
- Free signing expires after 7 days; the runner must be restarted over USB.
- Keyboard input works only when a text field is focused on the device; non-ASCII/IME composition is untested.
- Ctrl+Wheel pinch uses WDA's `/wda/pinch` with scale/velocity; the target point may not be honoured.

## What was not verified
Verified on an iPhone 17 Pro (iOS 26.5) over USB: runner launch, token enforcement, video (~26 fps), tap, drag, long-press, home, screenshot. Not verified: Wi-Fi/Tailscale modes, the tunneld mode, the token patch's runtime behaviour (it compiles in CI, but was never executed), the host app's UI on a device, installing the Windows installer, real fps/latency, and the pinch and App Switcher gestures. Verified locally: unit tests (coordinate mapping, gestures, settings, WDA payloads), ESLint, YAML lint, GitHub Actions builds of both platforms (both IPAs, NSIS installer and zip), the PyInstaller bundle of pymobiledevice3 builds and runs, Electron starts.

## License
MIT. WebDriverAgent is BSD-licensed (Meta/Appium); pymobiledevice3 is GPL-3.0, bundled as a separate executable.

## Mirror window and key bindings (Windows app 0.1.4)

Connect opens a separate, resizable mirror window that keeps the phone's aspect ratio and flips when the phone rotates.
Drags are sent when you release the mouse (tested: WDA lifts the finger at the end of every touch call, so a held finger across calls is impossible); holding still before release becomes a hold at the end,
so "pull and hold" works as a swipe-and-hold. Each touch costs about 0.4 s inside WDA; this is the main source of swipe delay and can't be fixed without an iOS rebuild.
Settings has a key bindings editor: a key combo can run a swipe, tap, hold, hardware button or the app switcher (coordinates are % of the screen; blank = mouse cursor).
Windows-only releases: push a `win-v*` tag (no iOS build).

**Updates:** the Windows app checks this repo's GitHub releases on launch (one read-only request, no identifiers) and shows "Update available". Nothing installs until you click; the installer is verified against the release's SHA-256 first. Windows-only releases (`win-v*` tags) are picked up too.
