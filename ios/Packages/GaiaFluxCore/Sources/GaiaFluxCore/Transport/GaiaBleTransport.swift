import Foundation

/// Deep-copied BLE advertisement event observed off the radio callback thread.
public struct GaiaScanAdvertisement: Equatable, Hashable, Sendable {
    /// Ephemeral transport peer handle (never persisted to SQLite).
    public let transportHandle: String
    public let deviceName: String?
    public let rssiDbm: Int
    public let isLegacy: Bool
    public let primaryPhy: UInt8
    public let secondaryPhy: UInt8
    public let rawScanRecordCopy: Data
    public let observedAtMs: Int64

    public init(
        transportHandle: String,
        deviceName: String?,
        rssiDbm: Int,
        isLegacy: Bool,
        primaryPhy: UInt8 = 1,
        secondaryPhy: UInt8 = 1,
        rawScanRecordCopy: Data,
        observedAtMs: Int64
    ) {
        self.transportHandle = transportHandle
        self.deviceName = deviceName
        self.rssiDbm = rssiDbm
        self.isLegacy = isLegacy
        self.primaryPhy = primaryPhy
        self.secondaryPhy = secondaryPhy
        // Ensure immutable value copy independent of caller buffer lifecycle
        self.rawScanRecordCopy = Data(rawScanRecordCopy)
        self.observedAtMs = observedAtMs
    }
}

/// Structured transport failure taxonomy (internal — never surfaced raw to volunteers).
public enum BleFailureReason: String, Codable, Equatable, Hashable, Sendable {
    case radioBusyTransient
    case connectionDropped
    case serviceNotFound
    case characteristicNotFound
    case characteristicNotAllowed
    case readFailed
    case invalidStateTransition
    case bluetoothDisabled
    case payloadTooLarge
    case decodeFailed
    case timeout
    case cancelled
}

/// Typed BLE transport error.
public struct BleTransactionError: Error, Equatable, Hashable, Sendable, CustomStringConvertible {
    public let reason: BleFailureReason
    public let wireStatus: Int?
    public let detail: String

    public init(reason: BleFailureReason, wireStatus: Int? = nil, detail: String = "") {
        self.reason = reason
        self.wireStatus = wireStatus
        self.detail = detail
    }

    public var isTransientRadioBusy: Bool {
        reason == .radioBusyTransient || wireStatus == 133 || wireStatus == 0x85
    }

    public var description: String {
        if let wireStatus {
            return "\(reason.rawValue)(status=\(wireStatus)): \(detail)"
        }
        return "\(reason.rawValue): \(detail)"
    }
}

/// Configurable BLE timing and retry strategy (Bitgatt-aligned).
public struct BleQuirkStrategy: Equatable, Hashable, Sendable {
    public var connectTransientMaxRetries: Int
    public var transientRetryBackoffMs: UInt64
    public var postConnectDelayMs: UInt64
    public var desiredMtu: Int
    public var readTimeoutMs: UInt64

    public init(
        connectTransientMaxRetries: Int = 1,
        transientRetryBackoffMs: UInt64 = 150,
        postConnectDelayMs: UInt64 = 0,
        desiredMtu: Int = 517,
        readTimeoutMs: UInt64 = 5_000
    ) {
        self.connectTransientMaxRetries = connectTransientMaxRetries
        self.transientRetryBackoffMs = transientRetryBackoffMs
        self.postConnectDelayMs = postConnectDelayMs
        self.desiredMtu = desiredMtu
        self.readTimeoutMs = readTimeoutMs
    }
}

/// Platform-agnostic, strictly READ-ONLY per-peripheral GATT session contract.
///
/// Architectural security invariant:
///   - ZERO write methods
///   - ZERO CCCD notification/indication subscription methods
///   - ZERO pairing or bonding methods
public protocol ReadOnlyGattSession: Sendable {
    var transportHandle: String { get }

    func connectLe() async throws
    func requestMtu(_ mtu: Int) async throws -> Int
    func discoverServices(requiredServiceUUID: UUID) async throws -> Set<UUID>
    func readCharacteristic(serviceUUID: UUID, characteristicUUID: UUID) async throws -> Data
    func disconnectAndClose() async
    func forceCloseImmediate() async
}

/// Callbacks invoked immediately as verified data arrives during a read-only GATT backlog pull,
/// enabling atomic per-record / per-chunk SQLite commit before the next GATT read begins.
public struct BacklogReadCallbacks: Sendable {
    public let onPhase: @Sendable (_ phaseLabel: String, _ completed: Int, _ total: Int) async -> Void
    public let onManifest: @Sendable (_ manifest: GaiaManifest) async -> Void
    /// Returns `true` if all closures in the backlog are now known and remaining summary pages can be skipped.
    public let onSummaryPage: @Sendable (_ frames: [GaiaExtendedFrameV1]) async -> Bool
    public let onRawChunk: @Sendable (_ chunk: Level0RawChunk) async -> Void
    public let onDecodeRejected: @Sendable (_ failure: GaiaDecodeFailure) async -> Void

    public init(
        onPhase: @escaping @Sendable (_ phaseLabel: String, _ completed: Int, _ total: Int) async -> Void = { _, _, _ in },
        onManifest: @escaping @Sendable (_ manifest: GaiaManifest) async -> Void,
        onSummaryPage: @escaping @Sendable (_ frames: [GaiaExtendedFrameV1]) async -> Bool,
        onRawChunk: @escaping @Sendable (_ chunk: Level0RawChunk) async -> Void,
        onDecodeRejected: @escaping @Sendable (_ failure: GaiaDecodeFailure) async -> Void = { _ in }
    ) {
        self.onPhase = onPhase
        self.onManifest = onManifest
        self.onSummaryPage = onSummaryPage
        self.onRawChunk = onRawChunk
        self.onDecodeRejected = onDecodeRejected
    }
}

/// Outcome of a read-only GATT backlog pull.
public struct BacklogPullOutcome: Equatable, Sendable {
    public let manifest: GaiaManifest?
    public let totalBytesRead: Int
    public let failure: BleTransactionError?
    public let failedDuringRawChunks: Bool
    public let expectedRawChunkCount: Int

    public init(
        manifest: GaiaManifest?,
        totalBytesRead: Int,
        failure: BleTransactionError?,
        failedDuringRawChunks: Bool = false,
        expectedRawChunkCount: Int = 0
    ) {
        self.manifest = manifest
        self.totalBytesRead = totalBytesRead
        self.failure = failure
        self.failedDuringRawChunks = failedDuringRawChunks
        self.expectedRawChunkCount = expectedRawChunkCount
    }

    public var succeeded: Bool { failure == nil }
}

/// Strictly READ-ONLY BLE Transport abstraction implemented by:
///   - `CoreBluetoothTransport` (production iOS, outside `GaiaFluxCore`)
///   - `VirtualL2capBleTransport` (`#if DEBUG` only, L2CAP/ATT over TCP :9400)
///   - `MockBleTransport` (unit tests & demo mode)
///
/// Contains ZERO write, notify, or pairing/bonding methods by architectural invariant.
public protocol GaiaBleTransport: Sendable {
    var availability: BluetoothAvailability { get async }

    func startScan(onAdvertisement: @escaping @Sendable (GaiaScanAdvertisement) -> Void) async throws
    func stopScan() async
    func openReadOnlySession(for transportHandle: String) async -> any ReadOnlyGattSession

    func readChamberBacklog(
        transportHandle: String,
        includeLevel0Raw: Bool,
        alreadySavedRawChunkIndices: Set<Int>,
        strategy: BleQuirkStrategy,
        callbacks: BacklogReadCallbacks
    ) async -> BacklogPullOutcome
}

public extension GaiaBleTransport {
    /// Default Bitgatt-serialized strictly read-only GATT backlog pull implementation.
    func readChamberBacklog(
        transportHandle: String,
        includeLevel0Raw: Bool,
        alreadySavedRawChunkIndices: Set<Int>,
        strategy: BleQuirkStrategy,
        callbacks: BacklogReadCallbacks
    ) async -> BacklogPullOutcome {
        let session = await openReadOnlySession(for: transportHandle)
        let queue = PeripheralConnectionQueue(session: session, strategy: strategy)
        return await queue.executeBacklogPull(
            includeLevel0Raw: includeLevel0Raw,
            alreadySavedRawChunkIndices: alreadySavedRawChunkIndices,
            callbacks: callbacks
        )
    }
}
