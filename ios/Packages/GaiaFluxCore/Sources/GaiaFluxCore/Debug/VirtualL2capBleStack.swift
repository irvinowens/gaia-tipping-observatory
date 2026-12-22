#if DEBUG
import Foundation
#if canImport(Glibc)
import Glibc
#elseif canImport(Darwin)
import Darwin
#endif

#if os(Linux)
private let gaiaSockStream: Int32 = Int32(SOCK_STREAM.rawValue)
private let gaiaSendFlags: Int32 = Int32(MSG_NOSIGNAL)
private let gaiaShutRdWr: Int32 = Int32(SHUT_RDWR)
#else
private let gaiaSockStream: Int32 = SOCK_STREAM
private let gaiaSendFlags: Int32 = 0
private let gaiaShutRdWr: Int32 = SHUT_RDWR
#endif

/// Debug-only configuration & Bluetooth Core Spec 5.3 L2CAP/ATT wire constants
/// for talking to `gaia_virtual_esp32s3` over loopback TCP (`127.0.0.1:9400` / `:9401`).
///
/// Compiled STRICTLY under `#if DEBUG` — completely absent from Release builds!
public enum VirtualBleL2capConfig: Sendable {
    public static let host: String = "127.0.0.1"
    public static let blePort: UInt16 = 9400
    public static let controlPort: UInt16 = 9401

    public static let linkAdvPdu: UInt8 = 0x01
    public static let linkConnReq: UInt8 = 0x02
    public static let linkConnRsp: UInt8 = 0x03
    public static let linkL2capPdu: UInt8 = 0x04
    public static let linkDisconnect: UInt8 = 0x05

    public static let l2capCidAtt: UInt16 = 0x0004
    public static let attErrorRsp: UInt8 = 0x01
    public static let attExchangeMtuReq: UInt8 = 0x02
    public static let attExchangeMtuRsp: UInt8 = 0x03
    public static let attReadByTypeReq: UInt8 = 0x08
    public static let attReadByTypeRsp: UInt8 = 0x09
    public static let attReadReq: UInt8 = 0x0A
    public static let attReadRsp: UInt8 = 0x0B
    public static let attReadBlobReq: UInt8 = 0x0C
    public static let attReadBlobRsp: UInt8 = 0x0D
    public static let attReadByGroupTypeReq: UInt8 = 0x10
    public static let attReadByGroupTypeRsp: UInt8 = 0x11
    public static let attWriteReq: UInt8 = 0x12

    public static let attErrWriteNotPermitted: UInt8 = 0x03
    public static let attErrInvalidOffset: UInt8 = 0x07

    public static func formatMac(_ bytes: [UInt8], offset: Int = 0) -> String {
        guard offset >= 0, offset + 6 <= bytes.count else { return "00:00:00:00:00:00" }
        return (0..<6).map { String(format: "%02X", bytes[offset + $0]) }.joined(separator: ":")
    }

    public static func parseMac(_ address: String) -> [UInt8] {
        let parts = address.split(separator: ":")
        guard parts.count == 6 else { return [UInt8](repeating: 0, count: 6) }
        return parts.map { UInt8($0, radix: 16) ?? 0 }
    }

    public static func isVirtualBridgeReachable(
        host: String = VirtualBleL2capConfig.host,
        port: UInt16 = VirtualBleL2capConfig.blePort,
        timeoutMs: Int = 300
    ) -> Bool {
        guard let fd = try? PosixTcpWire.connect(host: host, port: port, timeoutMs: timeoutMs) else {
            return false
        }
        PosixTcpWire.closeFd(fd)
        return true
    }
}

// MARK: - Low-Level POSIX TCP & L2CAP Wire I/O (DEBUG ONLY)

private enum PosixTcpWire {
    struct LinkFrame {
        let linkType: UInt8
        let payload: [UInt8]
    }

    static func connect(host: String, port: UInt16, timeoutMs: Int = 5_000) throws -> Int32 {
        let fd = socket(AF_INET, gaiaSockStream, 0)
        guard fd >= 0 else {
            throw BleTransactionError(reason: .connectionDropped, detail: "socket() failed errno=\(errno)")
        }

        var yes: Int32 = 1
        _ = setsockopt(fd, Int32(IPPROTO_TCP), TCP_NODELAY, &yes, socklen_t(MemoryLayout<Int32>.size))
        #if canImport(Darwin)
        _ = setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &yes, socklen_t(MemoryLayout<Int32>.size))
        #endif

        var tv = timeval()
        tv.tv_sec = timeoutMs / 1000
        #if os(Linux)
        tv.tv_usec = (timeoutMs % 1000) * 1000
        #else
        tv.tv_usec = Int32((timeoutMs % 1000) * 1000)
        #endif
        _ = setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, socklen_t(MemoryLayout<timeval>.size))
        _ = setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &tv, socklen_t(MemoryLayout<timeval>.size))

        var addr = sockaddr_in()
        #if canImport(Darwin)
        addr.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
        #endif
        addr.sin_family = sa_family_t(AF_INET)
        addr.sin_port = port.bigEndian
        let ptonRes = host.withCString { inet_pton(AF_INET, $0, &addr.sin_addr) }
        guard ptonRes == 1 else {
            closeFd(fd)
            throw BleTransactionError(reason: .connectionDropped, detail: "Invalid IPv4 host \(host)")
        }

        let res = withUnsafePointer(to: &addr) { ptr in
            ptr.withMemoryRebound(to: sockaddr.self, capacity: 1) { sa in
                #if canImport(Glibc)
                Glibc.connect(fd, sa, socklen_t(MemoryLayout<sockaddr_in>.size))
                #else
                Darwin.connect(fd, sa, socklen_t(MemoryLayout<sockaddr_in>.size))
                #endif
            }
        }
        guard res == 0 else {
            let err = errno
            closeFd(fd)
            throw BleTransactionError(reason: .connectionDropped, detail: "connect(\(host):\(port)) failed errno=\(err)")
        }
        return fd
    }

    static func closeFd(_ fd: Int32) {
        guard fd >= 0 else { return }
        _ = shutdown(fd, gaiaShutRdWr)
        #if canImport(Glibc)
        _ = Glibc.close(fd)
        #else
        _ = Darwin.close(fd)
        #endif
    }

    static func sendAll(_ fd: Int32, bytes: [UInt8]) throws {
        var sent = 0
        while sent < bytes.count {
            let n = bytes.withUnsafeBufferPointer { buf -> Int in
                guard let base = buf.baseAddress else { return -1 }
                return send(fd, base + sent, bytes.count - sent, gaiaSendFlags)
            }
            if n <= 0 {
                throw BleTransactionError(reason: .connectionDropped, detail: "TCP send failed errno=\(errno)")
            }
            sent += n
        }
    }

    static func readExact(_ fd: Int32, count: Int) throws -> [UInt8] {
        if count == 0 { return [] }
        var out = [UInt8](repeating: 0, count: count)
        var got = 0
        while got < count {
            let n = out.withUnsafeMutableBufferPointer { buf -> Int in
                guard let base = buf.baseAddress else { return -1 }
                return recv(fd, base + got, count - got, 0)
            }
            if n <= 0 {
                let err = errno
                if err == EAGAIN || err == EWOULDBLOCK {
                    throw BleTransactionError(reason: .timeout, detail: "TCP recv timeout")
                }
                throw BleTransactionError(reason: .connectionDropped, detail: "TCP recv closed/error n=\(n) errno=\(err)")
            }
            got += n
        }
        return out
    }

    static func sendLinkFrame(_ fd: Int32, linkType: UInt8, payload: [UInt8]) throws {
        let len = UInt16(clamping: payload.count)
        var frame = [UInt8]()
        frame.reserveCapacity(3 + payload.count)
        frame.append(linkType)
        frame.append(UInt8(len & 0xFF))
        frame.append(UInt8((len >> 8) & 0xFF))
        frame.append(contentsOf: payload)
        try sendAll(fd, bytes: frame)
    }

    static func readLinkFrame(_ fd: Int32) throws -> LinkFrame {
        let hdr = try readExact(fd, count: 3)
        let ltype = hdr[0]
        let len = Int(UInt16(hdr[1]) | (UInt16(hdr[2]) << 8))
        let payload = try readExact(fd, count: len)
        return LinkFrame(linkType: ltype, payload: payload)
    }

    static func sendAttOverL2cap(_ fd: Int32, attPdu: [UInt8]) throws {
        let l2Len = UInt16(clamping: attPdu.count)
        var l2cap = [UInt8]()
        l2cap.reserveCapacity(4 + attPdu.count)
        l2cap.append(UInt8(l2Len & 0xFF))
        l2cap.append(UInt8((l2Len >> 8) & 0xFF))
        l2cap.append(UInt8(VirtualBleL2capConfig.l2capCidAtt & 0xFF))
        l2cap.append(UInt8((VirtualBleL2capConfig.l2capCidAtt >> 8) & 0xFF))
        l2cap.append(contentsOf: attPdu)
        try sendLinkFrame(fd, linkType: VirtualBleL2capConfig.linkL2capPdu, payload: l2cap)
    }

    /// Reads next L2CAP CID `0x0004` ATT PDU, ignoring stray advertising frames and reporting disconnects.
    static func readAttOverL2cap(_ fd: Int32) throws -> (disconnectReason: UInt8, attPdu: [UInt8]?) {
        while true {
            let frame = try readLinkFrame(fd)
            switch frame.linkType {
            case VirtualBleL2capConfig.linkAdvPdu:
                continue
            case VirtualBleL2capConfig.linkDisconnect:
                let reason: UInt8 = frame.payload.first ?? 0x08
                return (reason, nil)
            case VirtualBleL2capConfig.linkL2capPdu:
                guard frame.payload.count >= 4 else { continue }
                let l2Len = Int(UInt16(frame.payload[0]) | (UInt16(frame.payload[1]) << 8))
                let cid = UInt16(frame.payload[2]) | (UInt16(frame.payload[3]) << 8)
                if cid == VirtualBleL2capConfig.l2capCidAtt, 4 + l2Len <= frame.payload.count {
                    return (0, Array(frame.payload[4..<(4 + l2Len)]))
                }
            default:
                continue
            }
        }
    }
}

// MARK: - Control Port Client (127.0.0.1:9401, DEBUG ONLY)

/// Debug-only TCP control client for `gaia_virtual_esp32s3` fault injection & mode commands.
public struct VirtualEsp32ControlClient: Sendable {
    public let host: String
    public let port: UInt16

    public init(
        host: String = VirtualBleL2capConfig.host,
        port: UInt16 = VirtualBleL2capConfig.controlPort
    ) {
        self.host = host
        self.port = port
    }

    @discardableResult
    public func sendCommand(_ command: String) throws -> String {
        let fd = try PosixTcpWire.connect(host: host, port: port, timeoutMs: 2_000)
        defer { PosixTcpWire.closeFd(fd) }
        try PosixTcpWire.sendAll(fd, bytes: Array("\(command)\n".utf8))
        var responseBytes: [UInt8] = []
        var buf = [UInt8](repeating: 0, count: 512)
        while true {
            let n = buf.withUnsafeMutableBufferPointer { ptr -> Int in
                guard let base = ptr.baseAddress else { return -1 }
                return recv(fd, base, ptr.count, 0)
            }
            if n <= 0 { break }
            responseBytes.append(contentsOf: buf[0..<n])
            if responseBytes.contains(0x0A) { break }
        }
        return String(bytes: responseBytes, encoding: .utf8)?
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    }
}

// MARK: - Virtual L2CAP/ATT Strictly Read-Only GATT Session (DEBUG ONLY)

/// Real Bluetooth Core Spec 5.3 L2CAP (CID `0x0004`) + ATT/GATT Client over POSIX TCP `:9400`.
public final class VirtualL2capGattSession: ReadOnlyGattSession, @unchecked Sendable {
    public let transportHandle: String
    public let host: String
    public let port: UInt16

    private let lock = NSLock()
    private var fd: Int32 = -1
    private var negotiatedMtu: Int = 23
    private var discoveredCharHandles: [UUID: UInt16] = [:]

    public init(
        transportHandle: String,
        host: String = VirtualBleL2capConfig.host,
        port: UInt16 = VirtualBleL2capConfig.blePort
    ) {
        self.transportHandle = transportHandle
        self.host = host
        self.port = port
    }

    deinit {
        closeSocketLocked()
    }

    private func closeSocketLocked() {
        lock.lock()
        let current = fd
        fd = -1
        negotiatedMtu = 23
        discoveredCharHandles.removeAll()
        lock.unlock()
        if current >= 0 {
            PosixTcpWire.closeFd(current)
        }
    }

    private func currentFd() -> Int32 {
        lock.lock()
        defer { lock.unlock() }
        return fd
    }

    public func connectLe() async throws {
        try await withCheckedThrowingContinuation { (cont: CheckedContinuation<Void, Error>) in
            DispatchQueue.global(qos: .userInitiated).async { [self] in
                do {
                    closeSocketLocked()
                    let newFd = try PosixTcpWire.connect(host: host, port: port, timeoutMs: 5_000)
                    lock.lock()
                    self.fd = newFd
                    self.negotiatedMtu = 23
                    self.discoveredCharHandles.removeAll()
                    lock.unlock()

                    try PosixTcpWire.sendLinkFrame(
                        newFd,
                        linkType: VirtualBleL2capConfig.linkConnReq,
                        payload: VirtualBleL2capConfig.parseMac(transportHandle)
                    )
                    while true {
                        let frame = try PosixTcpWire.readLinkFrame(newFd)
                        if frame.linkType == VirtualBleL2capConfig.linkAdvPdu { continue }
                        if frame.linkType == VirtualBleL2capConfig.linkConnRsp, let status = frame.payload.first {
                            switch status {
                            case 0x00:
                                cont.resume()
                                return
                            case 0x85:
                                closeSocketLocked()
                                cont.resume(throwing: BleTransactionError(
                                    reason: .radioBusyTransient,
                                    wireStatus: 133,
                                    detail: "Virtual L2CAP transient radio busy"
                                ))
                                return
                            default:
                                closeSocketLocked()
                                cont.resume(throwing: BleTransactionError(
                                    reason: .connectionDropped,
                                    wireStatus: Int(status),
                                    detail: "Connect rejected status=\(status)"
                                ))
                                return
                            }
                        }
                    }
                } catch {
                    closeSocketLocked()
                    cont.resume(throwing: error)
                }
            }
        }
    }

    public func requestMtu(_ mtu: Int) async throws -> Int {
        try await withCheckedThrowingContinuation { (cont: CheckedContinuation<Int, Error>) in
            DispatchQueue.global(qos: .userInitiated).async { [self] in
                let curFd = currentFd()
                guard curFd >= 0 else {
                    cont.resume(throwing: BleTransactionError(reason: .connectionDropped, detail: "Not connected"))
                    return
                }
                do {
                    let clamped = UInt16(min(max(mtu, 23), 517))
                    let req: [UInt8] = [
                        VirtualBleL2capConfig.attExchangeMtuReq,
                        UInt8(clamped & 0xFF),
                        UInt8((clamped >> 8) & 0xFF)
                    ]
                    try PosixTcpWire.sendAttOverL2cap(curFd, attPdu: req)
                    let (disc, rsp) = try PosixTcpWire.readAttOverL2cap(curFd)
                    guard let rsp else {
                        cont.resume(throwing: BleTransactionError(reason: .connectionDropped, wireStatus: Int(disc)))
                        return
                    }
                    guard rsp.count >= 3, rsp[0] == VirtualBleL2capConfig.attExchangeMtuRsp else {
                        cont.resume(throwing: BleTransactionError(reason: .readFailed, detail: "Unexpected MTU response"))
                        return
                    }
                    let agreed = Int(UInt16(rsp[1]) | (UInt16(rsp[2]) << 8))
                    lock.lock()
                    self.negotiatedMtu = agreed
                    lock.unlock()
                    cont.resume(returning: agreed)
                } catch {
                    cont.resume(throwing: error)
                }
            }
        }
    }

    public func discoverServices(requiredServiceUUID: UUID) async throws -> Set<UUID> {
        try await withCheckedThrowingContinuation { (cont: CheckedContinuation<Set<UUID>, Error>) in
            DispatchQueue.global(qos: .userInitiated).async { [self] in
                let curFd = currentFd()
                guard curFd >= 0 else {
                    cont.resume(throwing: BleTransactionError(reason: .connectionDropped, detail: "Not connected"))
                    return
                }
                do {
                    // 1) ATT_READ_BY_GROUP_TYPE_REQ (0x10) for Primary Service (0x2800)
                    let svcReq: [UInt8] = [
                        VirtualBleL2capConfig.attReadByGroupTypeReq,
                        0x01, 0x00, 0xFF, 0xFF,
                        0x00, 0x28
                    ]
                    try PosixTcpWire.sendAttOverL2cap(curFd, attPdu: svcReq)
                    let (disc1, svcRsp) = try PosixTcpWire.readAttOverL2cap(curFd)
                    guard let svcRsp else {
                        cont.resume(throwing: BleTransactionError(reason: .connectionDropped, wireStatus: Int(disc1)))
                        return
                    }
                    guard svcRsp.count >= 22, svcRsp[0] == VirtualBleL2capConfig.attReadByGroupTypeRsp else {
                        cont.resume(throwing: BleTransactionError(reason: .serviceNotFound, detail: "No primary service"))
                        return
                    }
                    let startHandle = UInt16(svcRsp[2]) | (UInt16(svcRsp[3]) << 8)
                    let endHandle = UInt16(svcRsp[4]) | (UInt16(svcRsp[5]) << 8)
                    guard let svcUuid = GaiaBleSpec.uuidFrom128LE(svcRsp, offset: 6),
                          svcUuid == requiredServiceUUID
                    else {
                        cont.resume(throwing: BleTransactionError(reason: .serviceNotFound, detail: "Service UUID mismatch"))
                        return
                    }

                    // 2) Paginated ATT_READ_BY_TYPE_REQ (0x08) for Characteristic Declarations (0x2803)
                    var handles: [UUID: UInt16] = [:]
                    var cursor = startHandle
                    while cursor <= endHandle {
                        let chReq: [UInt8] = [
                            VirtualBleL2capConfig.attReadByTypeReq,
                            UInt8(cursor & 0xFF), UInt8((cursor >> 8) & 0xFF),
                            UInt8(endHandle & 0xFF), UInt8((endHandle >> 8) & 0xFF),
                            0x03, 0x28
                        ]
                        try PosixTcpWire.sendAttOverL2cap(curFd, attPdu: chReq)
                        let (disc2, chRsp) = try PosixTcpWire.readAttOverL2cap(curFd)
                        guard let chRsp else {
                            cont.resume(throwing: BleTransactionError(reason: .connectionDropped, wireStatus: Int(disc2)))
                            return
                        }
                        let op = chRsp[0]
                        if op == VirtualBleL2capConfig.attErrorRsp { break }
                        guard op == VirtualBleL2capConfig.attReadByTypeRsp, chRsp.count >= 2 else { break }
                        let entryLen = Int(chRsp[1])
                        guard entryLen == 21 else { break }

                        var off = 2
                        var lastDecl = cursor
                        while off + entryLen <= chRsp.count {
                            let declHandle = UInt16(chRsp[off]) | (UInt16(chRsp[off + 1]) << 8)
                            let valHandle = UInt16(chRsp[off + 3]) | (UInt16(chRsp[off + 4]) << 8)
                            if let charUuid = GaiaBleSpec.uuidFrom128LE(chRsp, offset: off + 5) {
                                handles[charUuid] = valHandle
                            }
                            lastDecl = declHandle
                            off += entryLen
                        }
                        if lastDecl == UInt16.max { break }
                        cursor = lastDecl + 1
                    }

                    lock.lock()
                    self.discoveredCharHandles = handles
                    lock.unlock()
                    cont.resume(returning: Set(handles.keys))
                } catch {
                    cont.resume(throwing: error)
                }
            }
        }
    }

    public func readCharacteristic(serviceUUID: UUID, characteristicUUID: UUID) async throws -> Data {
        try await withCheckedThrowingContinuation { (cont: CheckedContinuation<Data, Error>) in
            DispatchQueue.global(qos: .userInitiated).async { [self] in
                lock.lock()
                let curFd = self.fd
                let mtu = self.negotiatedMtu
                let handle = self.discoveredCharHandles[characteristicUUID]
                lock.unlock()

                guard curFd >= 0 else {
                    cont.resume(throwing: BleTransactionError(reason: .connectionDropped, detail: "Not connected"))
                    return
                }
                guard let handle else {
                    cont.resume(throwing: BleTransactionError(reason: .characteristicNotFound, detail: characteristicUUID.uuidString))
                    return
                }
                do {
                    var acc: [UInt8] = []
                    let maxChunk = max(22, mtu - 1)
                    var offset: UInt16 = 0
                    while true {
                        let req: [UInt8]
                        if offset == 0 {
                            req = [
                                VirtualBleL2capConfig.attReadReq,
                                UInt8(handle & 0xFF),
                                UInt8((handle >> 8) & 0xFF)
                            ]
                        } else {
                            req = [
                                VirtualBleL2capConfig.attReadBlobReq,
                                UInt8(handle & 0xFF),
                                UInt8((handle >> 8) & 0xFF),
                                UInt8(offset & 0xFF),
                                UInt8((offset >> 8) & 0xFF)
                            ]
                        }
                        try PosixTcpWire.sendAttOverL2cap(curFd, attPdu: req)
                        let (disc, rsp) = try PosixTcpWire.readAttOverL2cap(curFd)
                        guard let rsp else {
                            cont.resume(throwing: BleTransactionError(reason: .connectionDropped, wireStatus: Int(disc), detail: "Link dropped during read"))
                            return
                        }
                        guard !rsp.isEmpty else {
                            cont.resume(throwing: BleTransactionError(reason: .readFailed, detail: "Empty ATT response"))
                            return
                        }
                        let op = rsp[0]
                        if op == VirtualBleL2capConfig.attErrorRsp {
                            let errCode: UInt8 = rsp.count >= 5 ? rsp[4] : 0x0E
                            if errCode == VirtualBleL2capConfig.attErrInvalidOffset && offset > 0 {
                                break  // Exact multiple of (MTU - 1) finished cleanly
                            }
                            cont.resume(throwing: BleTransactionError(reason: .readFailed, wireStatus: Int(errCode), detail: "ATT error \(errCode)"))
                            return
                        }
                        let expectedOp = offset == 0 ? VirtualBleL2capConfig.attReadRsp : VirtualBleL2capConfig.attReadBlobRsp
                        guard op == expectedOp else {
                            cont.resume(throwing: BleTransactionError(reason: .readFailed, detail: "Unexpected ATT op \(op)"))
                            return
                        }
                        let chunkLen = rsp.count - 1
                        if chunkLen > 0 {
                            acc.append(contentsOf: rsp[1...])
                        }
                        offset = UInt16(clamping: Int(offset) + chunkLen)
                        if chunkLen < maxChunk || offset >= 512 {
                            break
                        }
                    }
                    cont.resume(returning: Data(acc))
                } catch {
                    cont.resume(throwing: error)
                }
            }
        }
    }

    /// DEBUG-ONLY security test helper: sends `ATT_WRITE_REQ (0x12)` over L2CAP CID `0x0004`
    /// and verifies the virtual ESP32-S3 rejects with `ATT_ERROR_RSP (0x01)` error `0x03 (WRITE_NOT_PERMITTED)`.
    public func probeWriteRejected(characteristicUUID: UUID) async throws -> UInt8 {
        try await withCheckedThrowingContinuation { (cont: CheckedContinuation<UInt8, Error>) in
            DispatchQueue.global(qos: .userInitiated).async { [self] in
                lock.lock()
                let curFd = self.fd
                let handle = self.discoveredCharHandles[characteristicUUID]
                lock.unlock()

                guard curFd >= 0, let handle else {
                    cont.resume(throwing: BleTransactionError(reason: .characteristicNotFound, detail: "Handle unavailable"))
                    return
                }
                do {
                    let req: [UInt8] = [
                        VirtualBleL2capConfig.attWriteReq,
                        UInt8(handle & 0xFF),
                        UInt8((handle >> 8) & 0xFF),
                        0x42
                    ]
                    try PosixTcpWire.sendAttOverL2cap(curFd, attPdu: req)
                    let (_, rsp) = try PosixTcpWire.readAttOverL2cap(curFd)
                    if let rsp, rsp.count >= 5, rsp[0] == VirtualBleL2capConfig.attErrorRsp {
                        cont.resume(returning: rsp[4])
                    } else {
                        cont.resume(returning: 0xFF)
                    }
                } catch {
                    cont.resume(throwing: error)
                }
            }
        }
    }

    public func disconnectAndClose() async {
        let curFd = currentFd()
        if curFd >= 0 {
            try? PosixTcpWire.sendLinkFrame(curFd, linkType: VirtualBleL2capConfig.linkDisconnect, payload: [0x13])
        }
        closeSocketLocked()
    }

    public func forceCloseImmediate() async {
        closeSocketLocked()
    }
}

// MARK: - Virtual L2CAP BLE Transport (Scanner + Read-Only GATT Factory, DEBUG ONLY)

/// Complete DEBUG-only `GaiaBleTransport` binding to `gaia_virtual_esp32s3` over TCP `:9400`.
public final class VirtualL2capBleTransport: GaiaBleTransport, @unchecked Sendable {
    public let host: String
    public let port: UInt16

    private let lock = NSLock()
    private var scanFd: Int32 = -1
    private var isScanningFlag: Bool = false

    public init(
        host: String = VirtualBleL2capConfig.host,
        port: UInt16 = VirtualBleL2capConfig.blePort
    ) {
        self.host = host
        self.port = port
    }

    deinit {
        stopScanSync()
    }

    public var availability: BluetoothAvailability {
        get async { .poweredOn }
    }

    public func startScan(onAdvertisement: @escaping @Sendable (GaiaScanAdvertisement) -> Void) async throws {
        stopScanSync()
        let fd = try PosixTcpWire.connect(host: host, port: port, timeoutMs: 5_000)

        lock.withLock {
            scanFd = fd
            isScanningFlag = true
        }

        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            defer {
                PosixTcpWire.closeFd(fd)
                if let self {
                    self.lock.lock()
                    if self.scanFd == fd {
                        self.scanFd = -1
                        self.isScanningFlag = false
                    }
                    self.lock.unlock()
                }
            }
            while true {
                guard let self else { break }
                self.lock.lock()
                let keepGoing = self.isScanningFlag && self.scanFd == fd
                self.lock.unlock()
                if !keepGoing { break }

                do {
                    let frame = try PosixTcpWire.readLinkFrame(fd)
                    guard frame.linkType == VirtualBleL2capConfig.linkAdvPdu, frame.payload.count > 10 else {
                        continue
                    }
                    let p = frame.payload
                    let mac = VirtualBleL2capConfig.formatMac(p, offset: 0)
                    let rssi = Int(Int8(bitPattern: p[6]))
                    let flags = p[7]
                    let isLegacy = (flags & 0x01) != 0
                    let primaryPhy = p[8]
                    let secondaryPhy = p[9]
                    let advData = Data(p[10...])
                    let devName = GaiaAdvDecoder.parseLocalName(advData)

                    let adv = GaiaScanAdvertisement(
                        transportHandle: mac,
                        deviceName: devName,
                        rssiDbm: rssi,
                        isLegacy: isLegacy,
                        primaryPhy: primaryPhy,
                        secondaryPhy: secondaryPhy,
                        rawScanRecordCopy: advData,
                        observedAtMs: Int64(Date().timeIntervalSince1970 * 1000.0)
                    )
                    onAdvertisement(adv)
                } catch let err as BleTransactionError where err.reason == .timeout {
                    continue
                } catch {
                    break
                }
            }
        }
    }

    public func stopScan() async {
        stopScanSync()
    }

    private func stopScanSync() {
        lock.lock()
        isScanningFlag = false
        let fd = scanFd
        scanFd = -1
        lock.unlock()
        if fd >= 0 {
            PosixTcpWire.closeFd(fd)
        }
    }

    public func openReadOnlySession(for transportHandle: String) async -> any ReadOnlyGattSession {
        VirtualL2capGattSession(transportHandle: transportHandle, host: host, port: port)
    }
}
#endif
