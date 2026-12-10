import Foundation

struct Addr { let name: String; let ip: String }

/// IPv4 addresses of this device. Tailscale shows up as a utun interface in 100.64.0.0/10.
func localAddresses() -> (lan: [Addr], tailscale: [Addr]) {
    var lan: [Addr] = [], ts: [Addr] = []
    var head: UnsafeMutablePointer<ifaddrs>?
    guard getifaddrs(&head) == 0, let first = head else { return ([], []) }
    defer { freeifaddrs(head) }
    for p in sequence(first: first, next: { $0.pointee.ifa_next }) {
        let i = p.pointee
        guard let sa = i.ifa_addr, sa.pointee.sa_family == UInt8(AF_INET), (i.ifa_flags & UInt32(IFF_UP)) != 0 else { continue }
        var host = [CChar](repeating: 0, count: Int(NI_MAXHOST))
        getnameinfo(sa, socklen_t(sa.pointee.sa_len), &host, socklen_t(host.count), nil, 0, NI_NUMERICHOST)
        let ip = String(cString: host), name = String(cString: i.ifa_name)
        let o = ip.split(separator: ".").compactMap { Int($0) }
        if o.count == 4, o[0] == 100, (64...127).contains(o[1]) { ts.append(Addr(name: name, ip: ip)) }
        else if name.hasPrefix("en") || name.hasPrefix("pdp_ip") { lan.append(Addr(name: name, ip: ip)) }
    }
    return (lan, ts)
}

enum WdaState: Equatable { case checking, running, protected, stopped }

/// WDA answers 200 on /status, or 401 when started with a PhoneDeck token (still running).
func probeWDA(port: Int) async -> WdaState {
    guard let url = URL(string: "http://127.0.0.1:\(port)/status") else { return .stopped }
    var req = URLRequest(url: url); req.timeoutInterval = 2
    do {
        let (_, r) = try await URLSession.shared.data(for: req)
        switch (r as? HTTPURLResponse)?.statusCode { case 200: return .running; case 401: return .protected; default: return .stopped }
    } catch { return .stopped }
}
