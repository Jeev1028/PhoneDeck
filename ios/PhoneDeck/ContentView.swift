import SwiftUI

struct ContentView: View {
    @State private var state: WdaState = .checking
    @State private var addrs = localAddresses()
    let port = 8100
    let timer = Timer.publish(every: 3, on: .main, in: .common).autoconnect()

    var statusText: String {
        switch state {
        case .checking: return "Checking..."
        case .running: return "WDA running"
        case .protected: return "WDA running (token protected)"
        case .stopped: return "WDA not running"
        }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("PhoneDeck").font(.largeTitle.bold())
                HStack {
                    Circle().fill(state == .stopped ? Color.red : state == .checking ? Color.gray : Color.green).frame(width: 14, height: 14)
                    Text(statusText).font(.headline)
                }
                GroupBox("Addresses (port \(port))") {
                    VStack(alignment: .leading, spacing: 6) {
                        ForEach(addrs.lan, id: \.ip) { Text("LAN  \($0.ip)  (\($0.name))").textSelection(.enabled) }
                        ForEach(addrs.tailscale, id: \.ip) { Text("Tailscale  \($0.ip)").textSelection(.enabled) }
                        if addrs.lan.isEmpty && addrs.tailscale.isEmpty { Text("No network address. Join Wi-Fi or Tailscale.") }
                    }.frame(maxWidth: .infinity, alignment: .leading)
                }
                GroupBox("How to start") {
                    Text("""
                    1. Install this app and PhoneDeckRunner (sideload both).
                    2. Settings > Privacy & Security > Developer Mode: On.
                    3. Trust both apps in Settings > General > VPN & Device Management.
                    4. Plug into the PC, open PhoneDeck for Windows, pick this device, press Start WDA session.
                    5. Afterwards you can switch the PC to Wi-Fi or Tailscale using the address above.
                    The runner cannot be started by tapping its icon. Free Apple ID installs expire after 7 days: re-sign.
                    """).frame(maxWidth: .infinity, alignment: .leading)
                }
            }.padding()
        }
        .task { state = await probeWDA(port: port) }
        .onReceive(timer) { _ in addrs = localAddresses(); Task { state = await probeWDA(port: port) } }
    }
}
