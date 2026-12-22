import Foundation

/// Quality assurance grade matching `gaia_flux::QaGrade` wire codes bit-for-bit.
public enum QaGrade: UInt8, CaseIterable, Codable, Hashable, Sendable {
    case gradeA = 0
    case gradeANearZero = 1
    case gradeB = 2
    case ebullitionEvent = 3
    case rejectedNoise = 4
    case rejectedLeak = 5
    case rejectedHumidityConfound = 6

    public var wireCode: UInt8 { rawValue }

    public var label: String {
        switch self {
        case .gradeA: return "GRADE_A"
        case .gradeANearZero: return "GRADE_A_NEAR_ZERO"
        case .gradeB: return "GRADE_B"
        case .ebullitionEvent: return "EBULLITION_EVENT"
        case .rejectedNoise: return "REJECTED_NOISE"
        case .rejectedLeak: return "REJECTED_LEAK"
        case .rejectedHumidityConfound: return "REJECTED_HUMIDITY_CONFOUND"
        }
    }

    public var friendlyLabel: String {
        switch self {
        case .gradeA, .gradeANearZero: return "Grade A"
        case .gradeB: return "Grade B"
        case .ebullitionEvent: return "Gas Burst"
        case .rejectedNoise, .rejectedLeak, .rejectedHumidityConfound: return "Check Seal"
        }
    }

    public static func fromCode(_ code: UInt8) -> QaGrade {
        QaGrade(rawValue: code) ?? .rejectedNoise
    }
}

/// Methane transport regime matching `gaia_flux::Ch4Regime` wire codes bit-for-bit.
public enum Ch4Regime: UInt8, CaseIterable, Codable, Hashable, Sendable {
    case absent = 0
    case belowMdf = 1
    case diffusive = 2
    case ebullitive = 3
    case mixed = 4
    case confounded = 5

    public var wireCode: UInt8 { rawValue }

    public var label: String {
        switch self {
        case .absent: return "ABSENT"
        case .belowMdf: return "BELOW_MDF"
        case .diffusive: return "DIFFUSIVE"
        case .ebullitive: return "EBULLITIVE"
        case .mixed: return "MIXED"
        case .confounded: return "CONFOUNDED"
        }
    }

    public static func fromCode(_ code: UInt8) -> Ch4Regime {
        Ch4Regime(rawValue: code) ?? .absent
    }
}

/// Provenance tag describing which read-only BLE path captured a closure record.
public enum IngestTransport: String, Codable, Hashable, Sendable {
    case bleAdvSummary = "ble_adv_summary"
    case bleGattSummary = "ble_gatt_summary"
    case bleGattRaw = "ble_gatt_raw"

    public var wireTag: String { rawValue }
}

/// Offline Data-Mule upload state for a persisted closure record.
public enum UploadStatus: String, Codable, Hashable, Sendable {
    case pending = "PENDING"
    case uploaded = "UPLOADED"
}

/// Cross-platform Bluetooth adapter availability mirroring CoreBluetooth `CBManagerState`.
public enum BluetoothAvailability: String, Codable, Hashable, Sendable {
    case unknown
    case poweredOn
    case poweredOff
    case unauthorized
    case unsupported
    case resetting
}

/// Anonymous TRNG node identity formatter (zero hardware MAC or `CBPeripheral.identifier` persistence).
public enum GaiaNodeIdentity: Sendable {
    /// Full 32-bit anonymous TRNG node identifier persisted in SQLite (`GAIA-Node-XXXXXXXX`).
    public static func nodeId(from nodeUid: UInt32) -> String {
        String(format: "GAIA-Node-%08X", nodeUid)
    }

    /// Compact 16-bit local station display identifier matching firmware `GAIA-FC-XXXX`.
    public static func stationId(from nodeUid: UInt32) -> String {
        String(format: "GAIA-FC-%04X", UInt16(nodeUid & 0xFFFF))
    }
}

/// Decoded zero-PII 80-byte GAIA BLE 5.0 Extended Advertising flux summary frame.
/// Contains ZERO GPS coordinates, ZERO Wi-Fi credentials, and ZERO custom fork commit SHAs.
public struct GaiaExtendedFrameV1: Codable, Hashable, Sendable {
    public var nodeUid: UInt32
    public var fwChannelOfficial: Bool
    public var fwDirty: Bool
    public var slsaReproBuild: Bool
    public var ch4Present: Bool
    public var sdHealthy: Bool
    public var rtcSynced: Bool
    /// `"custom"` whenever non-official or dirty.
    public var fwGitShaHex: String
    /// 8-hex leading ESP-IDF `app_elf_sha256` (`"00000000"` on custom/dirty builds).
    public var fwAppShaHex: String
    public var latestCycleSeq: UInt32
    public var backlogCount: Int
    public var rawL0Chunks: Int
    public var tsStartUtc: Int64
    public var closureDurS: Int
    public var nFitSamples: Int
    public var co2DeltaPpm: Double
    public var tDeltaC: Double
    public var fco2LinUmolM2S: Double
    public var fco2HmrUmolM2S: Double
    public var fco2R2: Double
    public var fco2RmsePpm: Double
    public var fch4DiffMgcM2D: Double
    public var fch4EbullMgcM2D: Double
    public var tMeanC: Double
    public var rhMeanPct: Double
    public var pMeanPa: Double
    public var vbatMv: Int
    public var co2Grade: QaGrade
    public var ch4Grade: QaGrade
    public var ch4Regime: Ch4Regime
    /// `0 = soil`, `1 = floating_water`
    public var chamberModeCode: UInt8
    public var qaFlags: UInt16
    public var volMl: Int
    public var areaCm2: Int
    public var payloadCrc32: UInt32

    public init(
        nodeUid: UInt32,
        fwChannelOfficial: Bool,
        fwDirty: Bool,
        slsaReproBuild: Bool,
        ch4Present: Bool,
        sdHealthy: Bool,
        rtcSynced: Bool,
        fwGitShaHex: String,
        fwAppShaHex: String,
        latestCycleSeq: UInt32,
        backlogCount: Int,
        rawL0Chunks: Int,
        tsStartUtc: Int64,
        closureDurS: Int,
        nFitSamples: Int,
        co2DeltaPpm: Double,
        tDeltaC: Double,
        fco2LinUmolM2S: Double,
        fco2HmrUmolM2S: Double,
        fco2R2: Double,
        fco2RmsePpm: Double,
        fch4DiffMgcM2D: Double,
        fch4EbullMgcM2D: Double,
        tMeanC: Double,
        rhMeanPct: Double,
        pMeanPa: Double,
        vbatMv: Int,
        co2Grade: QaGrade,
        ch4Grade: QaGrade,
        ch4Regime: Ch4Regime,
        chamberModeCode: UInt8,
        qaFlags: UInt16,
        volMl: Int,
        areaCm2: Int,
        payloadCrc32: UInt32
    ) {
        self.nodeUid = nodeUid
        self.fwChannelOfficial = fwChannelOfficial
        self.fwDirty = fwDirty
        self.slsaReproBuild = slsaReproBuild
        self.ch4Present = ch4Present
        self.sdHealthy = sdHealthy
        self.rtcSynced = rtcSynced
        self.fwGitShaHex = fwGitShaHex
        self.fwAppShaHex = fwAppShaHex
        self.latestCycleSeq = latestCycleSeq
        self.backlogCount = backlogCount
        self.rawL0Chunks = rawL0Chunks
        self.tsStartUtc = tsStartUtc
        self.closureDurS = closureDurS
        self.nFitSamples = nFitSamples
        self.co2DeltaPpm = co2DeltaPpm
        self.tDeltaC = tDeltaC
        self.fco2LinUmolM2S = fco2LinUmolM2S
        self.fco2HmrUmolM2S = fco2HmrUmolM2S
        self.fco2R2 = fco2R2
        self.fco2RmsePpm = fco2RmsePpm
        self.fch4DiffMgcM2D = fch4DiffMgcM2D
        self.fch4EbullMgcM2D = fch4EbullMgcM2D
        self.tMeanC = tMeanC
        self.rhMeanPct = rhMeanPct
        self.pMeanPa = pMeanPa
        self.vbatMv = vbatMv
        self.co2Grade = co2Grade
        self.ch4Grade = ch4Grade
        self.ch4Regime = ch4Regime
        self.chamberModeCode = chamberModeCode
        self.qaFlags = qaFlags
        self.volMl = volMl
        self.areaCm2 = areaCm2
        self.payloadCrc32 = payloadCrc32
    }

    public var nodeId: String {
        GaiaNodeIdentity.nodeId(from: nodeUid)
    }

    public var stationId: String {
        GaiaNodeIdentity.stationId(from: nodeUid)
    }

    public var chamberModeLabel: String {
        chamberModeCode == 1 ? "floating_water" : "soil"
    }

    public var friendlyChamberMode: String {
        chamberModeCode == 1 ? "Floating Wetland" : "Soil Collar"
    }

    public var isCustomSandbox: Bool {
        !fwChannelOfficial || fwDirty || ((qaFlags & GaiaBleSpec.fluxQaCustomFirmware) != 0)
    }

    public var fch4TotalMgcM2D: Double {
        fch4DiffMgcM2D + fch4EbullMgcM2D
    }

    /// Approximate battery % for 12.8 V 4S LiFePO4 / 12 V AGM rail (`nil` if unmonitored).
    public var batteryPercent: Int? {
        guard vbatMv > 0 else { return nil }
        let raw = ((vbatMv - 11_600) * 100) / (13_400 - 11_600)
        return min(100, max(0, raw))
    }
}

/// Decoded 20-byte Legacy BLE 4.2 `SCAN_RSP` beacon (CRC-16-CCITT checked).
public struct GaiaLegacyBeaconV1: Codable, Hashable, Sendable {
    public var nodeUid: UInt32
    public var fwChannelOfficial: Bool
    public var fwDirty: Bool
    public var latestCycleSeq: UInt32
    public var backlogCount: Int
    public var fco2LinUmolM2S: Double
    public var qaFlags: UInt16
    public var crc16: UInt16

    public init(
        nodeUid: UInt32,
        fwChannelOfficial: Bool,
        fwDirty: Bool,
        latestCycleSeq: UInt32,
        backlogCount: Int,
        fco2LinUmolM2S: Double,
        qaFlags: UInt16,
        crc16: UInt16
    ) {
        self.nodeUid = nodeUid
        self.fwChannelOfficial = fwChannelOfficial
        self.fwDirty = fwDirty
        self.latestCycleSeq = latestCycleSeq
        self.backlogCount = backlogCount
        self.fco2LinUmolM2S = fco2LinUmolM2S
        self.qaFlags = qaFlags
        self.crc16 = crc16
    }

    public var nodeId: String {
        GaiaNodeIdentity.nodeId(from: nodeUid)
    }

    public var stationId: String {
        GaiaNodeIdentity.stationId(from: nodeUid)
    }
}

/// Unified decoded advertisement summary covering both 80-byte `EXT80` and 20-byte `LEG20` broadcasts.
public enum GaiaAdvSummary: Codable, Hashable, Sendable {
    case extended(GaiaExtendedFrameV1)
    case legacy(GaiaLegacyBeaconV1)

    public var nodeUid: UInt32 {
        switch self {
        case .extended(let f): return f.nodeUid
        case .legacy(let b): return b.nodeUid
        }
    }

    public var nodeId: String {
        GaiaNodeIdentity.nodeId(from: nodeUid)
    }

    public var stationId: String {
        GaiaNodeIdentity.stationId(from: nodeUid)
    }

    public var latestCycleSeq: UInt32 {
        switch self {
        case .extended(let f): return f.latestCycleSeq
        case .legacy(let b): return b.latestCycleSeq
        }
    }

    public var backlogCount: Int {
        switch self {
        case .extended(let f): return f.backlogCount
        case .legacy(let b): return b.backlogCount
        }
    }

    public var fco2LinUmolM2S: Double {
        switch self {
        case .extended(let f): return f.fco2LinUmolM2S
        case .legacy(let b): return b.fco2LinUmolM2S
        }
    }

    public var isLegacy: Bool {
        if case .legacy = self { return true }
        return false
    }

    public var extendedFrame: GaiaExtendedFrameV1? {
        if case .extended(let f) = self { return f }
        return nil
    }

    public var legacyBeacon: GaiaLegacyBeaconV1? {
        if case .legacy(let b) = self { return b }
        return nil
    }
}

/// Single 5-second Level-0 raw un-transformed measurand record for Tier-1 server recomputation.
public struct Level0RawSample: Codable, Hashable, Sendable {
    public var dtSeconds: Double
    public var co2WetPpm: Double
    public var tempC: Double
    public var rhPct: Double
    public var pressPa: Double
    public var tgsV0V: Double
    public var tgsV1V: Double
    public var lidClosed: Bool
    public var ch4Valid: Bool

    public init(
        dtSeconds: Double,
        co2WetPpm: Double,
        tempC: Double,
        rhPct: Double,
        pressPa: Double,
        tgsV0V: Double,
        tgsV1V: Double,
        lidClosed: Bool,
        ch4Valid: Bool
    ) {
        self.dtSeconds = dtSeconds
        self.co2WetPpm = co2WetPpm
        self.tempC = tempC
        self.rhPct = rhPct
        self.pressPa = pressPa
        self.tgsV0V = tgsV0V
        self.tgsV1V = tgsV1V
        self.lidClosed = lidClosed
        self.ch4Valid = ch4Valid
    }
}

/// Verified Level-0 raw GATT chunk (up to 31 samples, CRC-32 checked).
public struct Level0RawChunk: Codable, Hashable, Sendable {
    public var cycleSeq: UInt32
    public var chunkIndex: Int
    public var totalChunks: Int
    public var samples: [Level0RawSample]
    public var crc32: UInt32

    public init(
        cycleSeq: UInt32,
        chunkIndex: Int,
        totalChunks: Int,
        samples: [Level0RawSample],
        crc32: UInt32
    ) {
        self.cycleSeq = cycleSeq
        self.chunkIndex = chunkIndex
        self.totalChunks = totalChunks
        self.samples = samples
        self.crc32 = crc32
    }
}

/// Manifest read from strictly read-only GATT characteristic `...0002`.
public struct GaiaManifest: Codable, Hashable, Sendable {
    public var latestFrame: GaiaExtendedFrameV1
    public var summaryPageCount: Int
    public var rawChunkCount: Int
    public var firmwareVersion: String

    public init(
        latestFrame: GaiaExtendedFrameV1,
        summaryPageCount: Int,
        rawChunkCount: Int,
        firmwareVersion: String
    ) {
        self.latestFrame = latestFrame
        self.summaryPageCount = summaryPageCount
        self.rawChunkCount = rawChunkCount
        self.firmwareVersion = firmwareVersion
    }
}

/// Persisted offline Data-Mule closure record keyed strictly by anonymous TRNG `nodeId`.
public struct GaiaClosureRecord: Codable, Hashable, Sendable {
    public var nodeId: String
    public var stationId: String
    public var cycleSeq: UInt32
    public var frame: GaiaExtendedFrameV1
    public var transport: IngestTransport
    public var capturedAtMs: Int64
    public var uploadStatus: UploadStatus

    public init(
        nodeId: String? = nil,
        stationId: String? = nil,
        cycleSeq: UInt32,
        frame: GaiaExtendedFrameV1,
        transport: IngestTransport,
        capturedAtMs: Int64,
        uploadStatus: UploadStatus = .pending
    ) {
        self.nodeId = nodeId ?? frame.nodeId
        self.stationId = stationId ?? frame.stationId
        self.cycleSeq = cycleSeq
        self.frame = frame
        self.transport = transport
        self.capturedAtMs = capturedAtMs
        self.uploadStatus = uploadStatus
    }
}

/// Exact non-technical UX state for chamber sync cards & banners.
/// Verified free of BLE jargon (`GATT 133`, `PDU`, `EXT80`, `MTU`) across all user-facing strings.
public enum SyncBannerState: Codable, Hashable, Sendable {
    case broadcastCaptured
    case historyWaiting(estimatedMissing: Int)
    case pulling(completed: Int, total: Int, phaseLabel: String)
    case syncComplete(savedCount: Int)
    case partialResumable(saved: Int, remaining: Int, reason: String)
    case transientBusy(saved: Int, cooldownSeconds: Int, message: String)

    /// Canonical reassuring copy when chamber radio/sensor is temporarily busy.
    public static let transientBusyDefaultMessage =
        "Chamber is taking a reading — waiting a moment, then syncing automatically"

    /// Exact total for resumable transfers guaranteeing `saved + remaining == total`.
    public var resumableTotal: Int? {
        if case .partialResumable(let saved, let remaining, _) = self {
            return saved + remaining
        }
        return nil
    }

    /// Friendly non-technical headline copy for UI banners and cards.
    public var headline: String {
        switch self {
        case .broadcastCaptured:
            return "Latest reading saved automatically"
        case .historyWaiting(let missing):
            return missing == 1
                ? "1 new reading waiting on chamber"
                : "\(missing) new readings waiting on chamber"
        case .pulling(_, _, let phaseLabel):
            return phaseLabel
        case .syncComplete(let savedCount):
            return savedCount == 1
                ? "All 1 reading saved safely"
                : "All \(savedCount) readings saved safely"
        case .partialResumable(let saved, let remaining, _):
            let total = saved + remaining
            return "Saved \(saved) of \(total) safely — nothing lost"
        case .transientBusy:
            return "Bluetooth is briefly busy"
        }
    }

    /// Friendly non-technical subtitle copy for UI banners and cards.
    public var subtitle: String {
        switch self {
        case .broadcastCaptured:
            return "Safe to keep walking — your phone captured this reading automatically."
        case .historyWaiting:
            return "Tap Sync Readings to save the remaining history on your phone."
        case .pulling:
            return "Stay within ~5 m (15 ft) · Saving each reading as it arrives"
        case .syncComplete:
            return "Safe to leave the marsh — export CSV or upload when you have internet."
        case .partialResumable(_, _, let reason):
            return reason
        case .transientBusy(let saved, _, let message):
            let safety: String
            if saved == 1 {
                safety = "Your 1 saved reading is safe. "
            } else if saved > 1 {
                safety = "Your \(saved) saved readings are safe. "
            } else {
                safety = ""
            }
            return "\(safety)\(message)"
        }
    }

    /// Friendly action button label for UI controls.
    public var actionButtonTitle: String? {
        switch self {
        case .broadcastCaptured, .syncComplete:
            return nil
        case .historyWaiting:
            return "Sync Readings"
        case .pulling:
            return "Stop"
        case .partialResumable(_, let remaining, _):
            return "Resume (\(remaining))"
        case .transientBusy(_, let cooldownSeconds, _):
            return cooldownSeconds > 0 ? "Wait \(cooldownSeconds)s" : "Retry Sync"
        }
    }
}

/// Snapshot of a nearby GAIA chamber for Field Sync UI & CLI JSON reports.
public struct GaiaChamberSnapshot: Codable, Hashable, Identifiable, Sendable {
    public var id: String { nodeId }
    /// Anonymous TRNG node ID (`GAIA-Node-XXXXXXXX`), persisted in SQLite.
    public var nodeId: String
    /// Short display station ID (`GAIA-FC-XXXX`).
    public var stationId: String
    /// Ephemeral in-memory transport handle (never written to disk).
    public var transportHandle: String
    public var rssiDbm: Int
    public var isLegacyBeacon: Bool
    public var latestFrame: GaiaExtendedFrameV1?
    public var latestSeq: UInt32
    public var backlogCount: Int
    public var lastSeenMs: Int64
    public var isSimulated: Bool
    public var syncStatus: SyncBannerState

    public init(
        nodeId: String,
        stationId: String,
        transportHandle: String,
        rssiDbm: Int,
        isLegacyBeacon: Bool,
        latestFrame: GaiaExtendedFrameV1?,
        latestSeq: UInt32,
        backlogCount: Int,
        lastSeenMs: Int64,
        isSimulated: Bool = false,
        syncStatus: SyncBannerState = .broadcastCaptured
    ) {
        self.nodeId = nodeId
        self.stationId = stationId
        self.transportHandle = transportHandle
        self.rssiDbm = rssiDbm
        self.isLegacyBeacon = isLegacyBeacon
        self.latestFrame = latestFrame
        self.latestSeq = latestSeq
        self.backlogCount = backlogCount
        self.lastSeenMs = lastSeenMs
        self.isSimulated = isSimulated
        self.syncStatus = syncStatus
    }

    /// Plain-English signal strength label (zero raw dBm jargon on primary cards).
    public var signalStrengthLabel: String {
        if case .partialResumable = syncStatus {
            return "Signal lost"
        }
        if rssiDbm >= -65 { return "Strong" }
        if rssiDbm >= -78 { return "Good" }
        return "Weak"
    }
}

/// Zero-trust wire decoding failure categories.
public enum DecodeError: String, Codable, Hashable, Sendable {
    case wrongLength = "WRONG_LENGTH"
    case badMagicOrVersion = "BAD_MAGIC_OR_VERSION"
    case crcMismatch = "CRC_MISMATCH"
    case outOfPhysicalBounds = "OUT_OF_PHYSICAL_BOUNDS"
}

/// Structured decoding error carrying category and diagnostic detail.
public struct GaiaDecodeFailure: Error, Equatable, Hashable, Sendable, CustomStringConvertible {
    public let error: DecodeError
    public let detail: String

    public init(_ error: DecodeError, _ detail: String) {
        self.error = error
        self.detail = detail
    }

    public var description: String {
        "\(error.rawValue): \(detail)"
    }
}
