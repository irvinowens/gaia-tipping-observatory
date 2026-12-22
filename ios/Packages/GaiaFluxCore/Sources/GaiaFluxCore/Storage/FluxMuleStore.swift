import Foundation

/// Exact resume cursor persisted per anonymous TRNG `nodeId` so mid-transfer drops
/// resume seamlessly even across app termination or power loss.
public struct ResumeCursor: Codable, Equatable, Hashable, Sendable {
    public var nodeId: String
    public var targetSeq: UInt32
    public var expectedTotal: Int
    public var savedClosures: Int
    public var savedRawChunks: Int
    public var updatedAtMs: Int64

    public init(
        nodeId: String,
        targetSeq: UInt32,
        expectedTotal: Int,
        savedClosures: Int,
        savedRawChunks: Int,
        updatedAtMs: Int64
    ) {
        self.nodeId = nodeId
        self.targetSeq = targetSeq
        self.expectedTotal = expectedTotal
        self.savedClosures = savedClosures
        self.savedRawChunks = savedRawChunks
        self.updatedAtMs = updatedAtMs
    }
}

/// Offline Data-Mule durable storage contract (zero UIKit / CoreBluetooth imports).
/// Keyed strictly by anonymous TRNG `nodeId` (`GAIA-Node-XXXXXXXX`), NEVER by
/// `CBPeripheral.identifier` or hardware MAC address.
public protocol FluxMuleStore: Sendable {
    /// Returns `true` if inserted (new record), `false` if duplicate or rejected by Red Team DoS cap.
    @discardableResult
    func saveClosure(_ closure: GaiaClosureRecord) throws -> Bool
    func hasClosure(nodeId: String, cycleSeq: UInt32) -> Bool
    func getClosures(forNodeId nodeId: String) -> [GaiaClosureRecord]
    func getAllClosures() -> [GaiaClosureRecord]
    func getPendingUploads() -> [GaiaClosureRecord]
    func markUploaded(nodeId: String, cycleSeq: UInt32) throws
    func lastSyncedSeq(forNodeId nodeId: String) -> UInt32?

    /// Commits each verified Level-0 raw chunk immediately for mid-transfer partial resume.
    func saveRawChunk(nodeId: String, chunk: Level0RawChunk) throws
    func getRawChunks(forNodeId nodeId: String, cycleSeq: UInt32) -> [Int: Level0RawChunk]

    /// Persists and loads exact resume cursors across app restarts.
    func saveResumeCursor(_ cursor: ResumeCursor) throws
    func resumeCursor(forNodeId nodeId: String) -> ResumeCursor?
    func clearResumeCursor(forNodeId nodeId: String) throws
}

public enum FluxMuleLimits: Sendable {
    public static let maxStationsCap: Int = 100
    public static let maxStoredClosuresCap: Int = 2_000
}

/// Thread-safe in-memory `FluxMuleStore` for fast unit tests.
public final class InMemoryFluxMuleStore: FluxMuleStore, @unchecked Sendable {
    private struct ClosureKey: Hashable {
        let nodeId: String
        let cycleSeq: UInt32
    }

    private let lock = NSLock()
    private var closures: [ClosureKey: GaiaClosureRecord] = [:]
    private var rawChunks: [ClosureKey: [Int: Level0RawChunk]] = [:]
    private var cursors: [String: ResumeCursor] = [:]
    private var knownNodes: Set<String> = []

    public init() {}

    @discardableResult
    public func saveClosure(_ closure: GaiaClosureRecord) throws -> Bool {
        lock.lock()
        defer { lock.unlock() }
        let key = ClosureKey(nodeId: closure.nodeId, cycleSeq: closure.cycleSeq)
        if closures[key] != nil { return false }
        if !knownNodes.contains(closure.nodeId) && knownNodes.count >= FluxMuleLimits.maxStationsCap {
            return false
        }
        if closures.count >= FluxMuleLimits.maxStoredClosuresCap {
            return false
        }
        knownNodes.insert(closure.nodeId)
        closures[key] = closure
        return true
    }

    public func hasClosure(nodeId: String, cycleSeq: UInt32) -> Bool {
        lock.lock()
        defer { lock.unlock() }
        return closures[ClosureKey(nodeId: nodeId, cycleSeq: cycleSeq)] != nil
    }

    public func getClosures(forNodeId nodeId: String) -> [GaiaClosureRecord] {
        lock.lock()
        defer { lock.unlock() }
        return closures.values
            .filter { $0.nodeId == nodeId }
            .sorted { $0.cycleSeq > $1.cycleSeq }
    }

    public func getAllClosures() -> [GaiaClosureRecord] {
        lock.lock()
        defer { lock.unlock() }
        return closures.values.sorted {
            if $0.capturedAtMs != $1.capturedAtMs { return $0.capturedAtMs > $1.capturedAtMs }
            return $0.cycleSeq > $1.cycleSeq
        }
    }

    public func getPendingUploads() -> [GaiaClosureRecord] {
        lock.lock()
        defer { lock.unlock() }
        return closures.values
            .filter { $0.uploadStatus == .pending }
            .sorted {
                if $0.capturedAtMs != $1.capturedAtMs { return $0.capturedAtMs < $1.capturedAtMs }
                return $0.cycleSeq < $1.cycleSeq
            }
    }

    public func markUploaded(nodeId: String, cycleSeq: UInt32) throws {
        lock.lock()
        defer { lock.unlock() }
        let key = ClosureKey(nodeId: nodeId, cycleSeq: cycleSeq)
        if var existing = closures[key] {
            existing.uploadStatus = .uploaded
            closures[key] = existing
        }
    }

    public func lastSyncedSeq(forNodeId nodeId: String) -> UInt32? {
        lock.lock()
        defer { lock.unlock() }
        return closures.values
            .filter { $0.nodeId == nodeId }
            .map(\.cycleSeq)
            .max()
    }

    public func saveRawChunk(nodeId: String, chunk: Level0RawChunk) throws {
        lock.lock()
        defer { lock.unlock() }
        let key = ClosureKey(nodeId: nodeId, cycleSeq: chunk.cycleSeq)
        var map = rawChunks[key] ?? [:]
        map[chunk.chunkIndex] = chunk
        rawChunks[key] = map
    }

    public func getRawChunks(forNodeId nodeId: String, cycleSeq: UInt32) -> [Int: Level0RawChunk] {
        lock.lock()
        defer { lock.unlock() }
        return rawChunks[ClosureKey(nodeId: nodeId, cycleSeq: cycleSeq)] ?? [:]
    }

    public func saveResumeCursor(_ cursor: ResumeCursor) throws {
        lock.lock()
        defer { lock.unlock() }
        cursors[cursor.nodeId] = cursor
    }

    public func resumeCursor(forNodeId nodeId: String) -> ResumeCursor? {
        lock.lock()
        defer { lock.unlock() }
        return cursors[nodeId]
    }

    public func clearResumeCursor(forNodeId nodeId: String) throws {
        lock.lock()
        defer { lock.unlock() }
        cursors.removeValue(forKey: nodeId)
    }
}
