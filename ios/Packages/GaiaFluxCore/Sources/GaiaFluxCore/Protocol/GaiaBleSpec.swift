import Foundation

/// Single source of truth for GAIA Open Flux Chamber v1 BLE 5.0 Extended Advertising
/// and Strictly READ-ONLY GATT Service UUIDs and wire constants.
///
/// Mirrors `hardware/gaia-flux-chamber-v1/firmware/include/gaia_flux/ble_telemetry.hpp`
/// and Android `GaiaBleSpec.kt` bit-for-bit.
/// Zero UIKit / CoreBluetooth imports by architectural invariant.
public enum GaiaBleSpec: Sendable {
    // MARK: - Canonical 128-bit GAIA Read-Only Telemetry Service & Characteristics

    /// Primary Read-Only Service UUID: `6a1a0001-f10c-4a7e-9b2d-000000000001`
    public static let serviceUUIDString: String = "6a1a0001-f10c-4a7e-9b2d-000000000001"
    public static let serviceUUID: UUID = UUID(uuidString: serviceUUIDString)!

    /// Read-Only Manifest & Latest Closure Characteristic (`...0002`, <= 192 B)
    public static let charManifestUUIDString: String = "6a1a0001-f10c-4a7e-9b2d-000000000002"
    public static let charManifestUUID: UUID = UUID(uuidString: charManifestUUIDString)!

    /// 8 Read-Only Summary Pages (`...0010`..`0017`), 6 x 80 B frames + 4 B CRC-32 = 484 B each (48 closures)
    public static let charSummaryPageUUIDs: [UUID] = (0..<8).map { i in
        let hex = String(format: "%02x", 0x10 + i)
        return UUID(uuidString: "6a1a0001-f10c-4a7e-9b2d-0000000000\(hex)")!
    }

    /// 6 Read-Only Level-0 Raw 5 s Closure Chunks (`...0020`..`0025`), <= 508 B each (up to 186 raw samples)
    public static let charRawL0ChunkUUIDs: [UUID] = (0..<6).map { i in
        let hex = String(format: "%02x", 0x20 + i)
        return UUID(uuidString: "6a1a0001-f10c-4a7e-9b2d-0000000000\(hex)")!
    }

    // Semantic aliases matching cross-platform iOS / Android spec contracts
    public static let charInfoUUID: UUID = charManifestUUID
    public static let charStatusUUID: UUID = charManifestUUID
    public static let charBacklogUUID: UUID = charSummaryPageUUIDs[0]
    public static let charWindowPageUUIDs: [UUID] = charSummaryPageUUIDs
    public static let charRawChunkUUIDs: [UUID] = charRawL0ChunkUUIDs

    /// Strictly READ-ONLY characteristic allowlist (15 characteristics total).
    /// Any attempt to read an unlisted UUID or perform a write is rejected.
    public static let readOnlyAllowedCharacteristicUUIDs: Set<UUID> = {
        var set = Set<UUID>()
        set.insert(charManifestUUID)
        for u in charSummaryPageUUIDs { set.insert(u) }
        for u in charRawL0ChunkUUIDs { set.insert(u) }
        return set
    }()

    public static func isReadOnlyAllowed(_ uuid: UUID) -> Bool {
        readOnlyAllowedCharacteristicUUIDs.contains(uuid)
    }

    /// 16-bit Service Data UUID / identifier used inside BLE 4.2 Legacy SCAN_RSP (AD type 0x16)
    public static let legacyServiceDataUUID16: UInt16 = 0x6A1A
    public static let companyId: UInt16 = legacyServiceDataUUID16

    /// Bluetooth little-endian 16-byte wire representation of `serviceUUID` (AD Type 0x21)
    public static let serviceUUID128LE: [UInt8] = [
        0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x2D, 0x9B,
        0x7E, 0x4A, 0x0C, 0xF1, 0x01, 0x00, 0x1A, 0x6A
    ]

    // MARK: - Wire Framing Constants

    /// Little-endian magic `"FG"` (`0x46, 0x47`)
    public static let advFrameMagic: UInt16 = 0x4746
    public static let advFrameMagicBytes: [UInt8] = [0x46, 0x47]
    public static let advFrameVersion: UInt8 = 0x01
    public static let advFrameBytes: Int = 80
    public static let legacyBeaconBytes: Int = 20
    public static let extAdvPduBytes: Int = 115
    public static let summaryPagesCount: Int = 8
    public static let framesPerSummaryPage: Int = 6
    public static let summaryRingCapacity: Int = summaryPagesCount * framesPerSummaryPage
    public static let summaryPageMaxBytes: Int = framesPerSummaryPage * advFrameBytes + 4
    public static let rawL0MaxChunks: Int = 6
    public static let rawL0SampleBytes: Int = 16
    public static let rawL0HeaderBytes: Int = 8
    public static let rawL0ChunkMaxPayload: Int = 496
    public static let rawL0ChunkMaxBytes: Int = rawL0HeaderBytes + rawL0ChunkMaxPayload + 4
    public static let rawL0MaxSamples: Int = rawL0MaxChunks * (rawL0ChunkMaxPayload / rawL0SampleBytes)
    public static let maxGattPullBytes: Int = 65_536  // Red Team local DoS cap

    // MARK: - Provenance Flags Byte Bit Assignments

    public static let provChannelMask: UInt8 = 0x03
    public static let provChannelOfficial: UInt8 = 0x00
    public static let provChannelCustom: UInt8 = 0x03
    public static let provFwDirty: UInt8 = 1 << 2
    public static let provCustomQaBit: UInt8 = 1 << 3
    public static let provSlsaRepro: UInt8 = 1 << 4
    public static let provCh4Present: UInt8 = 1 << 5
    public static let provSdHealthy: UInt8 = 1 << 6
    public static let provRtcSynced: UInt8 = 1 << 7

    // MARK: - QA Bitmask Flags (matching flux_regression.hpp)

    public static let fluxQaLidBreach: UInt16 = 1 << 0
    public static let fluxQaVentOverpressure: UInt16 = 1 << 1
    public static let fluxQaSealLeakDrop: UInt16 = 1 << 2
    public static let fluxQaThermalExcursion: UInt16 = 1 << 3
    public static let fluxQaHumidityConfound: UInt16 = 1 << 4
    public static let fluxQaEbullition: UInt16 = 1 << 5
    public static let fluxQaHmrNonlinear: UInt16 = 1 << 6
    public static let fluxQaCollarSpinup: UInt16 = 1 << 7
    public static let fluxQaFanAcousticFb: UInt16 = 1 << 8
    public static let fluxQaSpikeTrimmed: UInt16 = 1 << 9
    public static let fluxQaCustomFirmware: UInt16 = 1 << 13

    // MARK: - Red Team Physical Plausibility Bounds (Zero-Trust BLE Decoding)

    public static let minTempC: Double = -60.0
    public static let maxTempC: Double = 80.0
    public static let minPressPa: Double = 50_000.0
    public static let maxPressPa: Double = 115_535.0
    public static let minUtcEpoch: Int64 = 1_735_689_600  // 2025-01-01T00:00:00Z (or 0 if RTC unset)
    public static let maxUtcEpoch: Int64 = 4_102_444_800  // 2099-12-31T23:59:59Z

    // MARK: - 128-bit Little-Endian UUID Conversion Helper

    /// Converts a 16-byte Bluetooth little-endian wire UUID to a standard RFC 4122 `Foundation.UUID`.
    public static func uuidFrom128LE(_ bytes: [UInt8], offset: Int = 0) -> UUID? {
        guard offset >= 0, offset + 16 <= bytes.count else { return nil }
        let uuidBytes: uuid_t = (
            bytes[offset + 15], bytes[offset + 14], bytes[offset + 13], bytes[offset + 12],
            bytes[offset + 11], bytes[offset + 10], bytes[offset + 9],  bytes[offset + 8],
            bytes[offset + 7],  bytes[offset + 6],  bytes[offset + 5],  bytes[offset + 4],
            bytes[offset + 3],  bytes[offset + 2],  bytes[offset + 1],  bytes[offset + 0]
        )
        return UUID(uuid: uuidBytes)
    }

    /// Converts a standard `Foundation.UUID` into Bluetooth 128-bit little-endian wire bytes.
    public static func uuidTo128LE(_ uuid: UUID) -> [UInt8] {
        let u = uuid.uuid
        return [
            u.15, u.14, u.13, u.12, u.11, u.10, u.9, u.8,
            u.7,  u.6,  u.5,  u.4,  u.3,  u.2,  u.1, u.0
        ]
    }
}
