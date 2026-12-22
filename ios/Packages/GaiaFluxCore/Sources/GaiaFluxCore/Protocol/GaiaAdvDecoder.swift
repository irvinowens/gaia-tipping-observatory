import Foundation

/// Zero-Trust binary decoder & encoder for GAIA BLE 5.0 Extended Advertising frames (`EXT80`),
/// BLE 4.2 Legacy Beacons (`LEG20`), Read-Only GATT Manifests, Summary Pages, and Level-0 Raw Chunks.
///
/// Mirrors `hardware/gaia-flux-chamber-v1/firmware/include/gaia_flux/ble_telemetry.hpp`
/// and Android `GaiaAdvDecoder.kt` 100% bit-for-bit.
/// Pure Swift — zero UIKit / CoreBluetooth imports.
public enum GaiaAdvDecoder: Sendable {

    // MARK: - Little-Endian Integer Helpers (Zero Alignment UB)

    private static func u16LE(_ b: [UInt8], _ o: Int) -> UInt16 {
        UInt16(b[o]) | (UInt16(b[o + 1]) << 8)
    }

    private static func i16LE(_ b: [UInt8], _ o: Int) -> Int16 {
        Int16(bitPattern: u16LE(b, o))
    }

    private static func u32LE(_ b: [UInt8], _ o: Int) -> UInt32 {
        UInt32(b[o])
            | (UInt32(b[o + 1]) << 8)
            | (UInt32(b[o + 2]) << 16)
            | (UInt32(b[o + 3]) << 24)
    }

    private static func i32LE(_ b: [UInt8], _ o: Int) -> Int32 {
        Int32(bitPattern: u32LE(b, o))
    }

    private static func u64LE(_ b: [UInt8], _ o: Int) -> UInt64 {
        var v: UInt64 = 0
        for i in 0..<8 {
            v |= UInt64(b[o + i]) << UInt64(8 * i)
        }
        return v
    }

    private static func i64LE(_ b: [UInt8], _ o: Int) -> Int64 {
        Int64(bitPattern: u64LE(b, o))
    }

    private static func putU16LE(_ dst: inout [UInt8], _ o: Int, _ v: UInt16) {
        dst[o] = UInt8(v & 0xFF)
        dst[o + 1] = UInt8((v >> 8) & 0xFF)
    }

    private static func putI16LE(_ dst: inout [UInt8], _ o: Int, _ v: Int16) {
        putU16LE(&dst, o, UInt16(bitPattern: v))
    }

    private static func putU32LE(_ dst: inout [UInt8], _ o: Int, _ v: UInt32) {
        dst[o] = UInt8(v & 0xFF)
        dst[o + 1] = UInt8((v >> 8) & 0xFF)
        dst[o + 2] = UInt8((v >> 16) & 0xFF)
        dst[o + 3] = UInt8((v >> 24) & 0xFF)
    }

    private static func putI32LE(_ dst: inout [UInt8], _ o: Int, _ v: Int32) {
        putU32LE(&dst, o, UInt32(bitPattern: v))
    }

    private static func putU64LE(_ dst: inout [UInt8], _ o: Int, _ v: UInt64) {
        for i in 0..<8 {
            dst[o + i] = UInt8((v >> UInt64(8 * i)) & 0xFF)
        }
    }

    private static func putI64LE(_ dst: inout [UInt8], _ o: Int, _ v: Int64) {
        putU64LE(&dst, o, UInt64(bitPattern: v))
    }

    private static func clampI16(_ v: Double) -> Int16 {
        guard v.isFinite else { return 0 }
        let r = v.rounded(.toNearestOrAwayFromZero)
        if r < -32_767.0 { return -32_767 }
        if r > 32_767.0 { return 32_767 }
        return Int16(r)
    }

    private static func clampU16(_ v: Double) -> UInt16 {
        guard v.isFinite, v > 0.0 else { return 0 }
        let r = v.rounded(.toNearestOrAwayFromZero)
        if r > 65_535.0 { return 65_535 }
        return UInt16(r)
    }

    private static func clampI32(_ v: Double) -> Int32 {
        guard v.isFinite else { return 0 }
        let r = v.rounded(.toNearestOrAwayFromZero)
        if r < -2_147_483_647.0 { return -2_147_483_647 }
        if r > 2_147_483_647.0 { return 2_147_483_647 }
        return Int32(r)
    }

    // MARK: - AD Structure Extraction

    /// Extracts raw 80-byte `BleFluxAdvFrame` from full BLE 5.0 Extended AdvData (AD Type `0x21`).
    public static func extractExtAdvServiceData(_ rawScanRecord: Data) -> Data? {
        let bytes = [UInt8](rawScanRecord)
        var pos = 0
        while pos < bytes.count {
            let len = Int(bytes[pos])
            if len == 0 { break }
            let nextPos = pos + 1 + len
            guard nextPos <= bytes.count else { return nil }
            let adType = bytes[pos + 1]
            if adType == 0x21 && len == 1 + 16 + GaiaBleSpec.advFrameBytes {
                var uuidMatch = true
                for i in 0..<16 {
                    if bytes[pos + 2 + i] != GaiaBleSpec.serviceUUID128LE[i] {
                        uuidMatch = false
                        break
                    }
                }
                if uuidMatch {
                    return Data(bytes[(pos + 18)..<(pos + 18 + GaiaBleSpec.advFrameBytes)])
                }
            }
            pos = nextPos
        }
        return nil
    }

    /// Extracts raw 20-byte `BleLegacyBeacon` from BLE 4.2 `SCAN_RSP` (AD Type `0x16`, UUID `0x6A1A`).
    public static func extractLegacyScanRspBeacon(_ rawScanRecord: Data) -> Data? {
        let bytes = [UInt8](rawScanRecord)
        var pos = 0
        while pos < bytes.count {
            let len = Int(bytes[pos])
            if len == 0 { break }
            let nextPos = pos + 1 + len
            guard nextPos <= bytes.count else { return nil }
            let adType = bytes[pos + 1]
            if adType == 0x16 && len == 1 + 2 + GaiaBleSpec.legacyBeaconBytes {
                let uuid16 = u16LE(bytes, pos + 2)
                if uuid16 == GaiaBleSpec.legacyServiceDataUUID16 {
                    return Data(bytes[(pos + 4)..<(pos + 4 + GaiaBleSpec.legacyBeaconBytes)])
                }
            }
            pos = nextPos
        }
        return nil
    }

    /// Parses Complete/Shortened Local Name (AD Type `0x09` / `0x08`) from raw AD structures.
    public static func parseLocalName(_ rawScanRecord: Data) -> String? {
        let bytes = [UInt8](rawScanRecord)
        var pos = 0
        while pos < bytes.count {
            let len = Int(bytes[pos])
            if len == 0 || pos + 1 + len > bytes.count { break }
            let adType = bytes[pos + 1]
            if (adType == 0x09 || adType == 0x08) && len > 1 {
                return String(bytes: bytes[(pos + 2)..<(pos + 1 + len)], encoding: .ascii)
            }
            pos += 1 + len
        }
        return nil
    }

    /// Unified advertisement decoder supporting full AD scan records (`EXT80` / `LEG20`)
    /// as well as CoreBluetooth-unwrapped raw 80-byte or 20-byte service data payloads.
    public static func decodeAdvertisement(_ rawData: Data) -> Result<GaiaAdvSummary, GaiaDecodeFailure> {
        if let ext = extractExtAdvServiceData(rawData) {
            return decodeExtendedFrame(ext).map { .extended($0) }
        }
        if let leg = extractLegacyScanRspBeacon(rawData) {
            return decodeLegacyBeacon(leg).map { .legacy($0) }
        }
        if rawData.count == GaiaBleSpec.advFrameBytes {
            return decodeExtendedFrame(rawData).map { .extended($0) }
        }
        if rawData.count == GaiaBleSpec.legacyBeaconBytes {
            return decodeLegacyBeacon(rawData).map { .legacy($0) }
        }
        return .failure(GaiaDecodeFailure(.wrongLength, "Unrecognized advertisement payload length \(rawData.count)"))
    }

    // MARK: - 80-Byte EXT80 Extended Advertising Frame

    /// Decodes and strictly verifies an 80-byte GAIA BLE 5.0 Extended Advertising frame.
    public static func decodeExtendedFrame(_ data: Data, offset: Int = 0) -> Result<GaiaExtendedFrameV1, GaiaDecodeFailure> {
        let bytes = [UInt8](data)
        return decodeExtendedFrame(bytes, offset: offset)
    }

    public static func decodeExtendedFrame(_ bytes: [UInt8], offset: Int = 0) -> Result<GaiaExtendedFrameV1, GaiaDecodeFailure> {
        guard offset >= 0, offset <= bytes.count, bytes.count - offset >= GaiaBleSpec.advFrameBytes else {
            return .failure(GaiaDecodeFailure(.wrongLength, "Expected 80 bytes at offset=\(offset), size=\(bytes.count)"))
        }
        let magic = u16LE(bytes, offset)
        let ver = bytes[offset + 2]
        guard magic == GaiaBleSpec.advFrameMagic, ver == GaiaBleSpec.advFrameVersion else {
            return .failure(GaiaDecodeFailure(.badMagicOrVersion, String(format: "magic=0x%04x ver=%u", magic, ver)))
        }

        let expectedCrc = GaiaCrc.crc32(bytes, offset: offset, length: 76)
        let wireCrc = u32LE(bytes, offset + 76)
        guard expectedCrc == wireCrc else {
            return .failure(GaiaDecodeFailure(.crcMismatch, "expected=\(expectedCrc) wire=\(wireCrc)"))
        }

        let prov = bytes[offset + 3]
        let fwDirty = (prov & GaiaBleSpec.provFwDirty) != 0
        let fwOfficial = ((prov & GaiaBleSpec.provChannelMask) == GaiaBleSpec.provChannelOfficial) && !fwDirty
        let nodeUid = u32LE(bytes, offset + 4)
        let gitSha32 = u32LE(bytes, offset + 8)
        let seq = u32LE(bytes, offset + 12)
        let backlog = Int(u16LE(bytes, offset + 16))
        let rawChunks = Int(u16LE(bytes, offset + 18))
        let tsUtc = i64LE(bytes, offset + 20)
        let durS = Int(u16LE(bytes, offset + 28))
        let nFit = Int(u16LE(bytes, offset + 30))
        let appSha32 = u32LE(bytes, offset + 32)
        let co2Delta = Double(i16LE(bytes, offset + 36)) / 10.0
        let tDelta = Double(i16LE(bytes, offset + 38)) / 100.0
        let fco2Lin = Double(i32LE(bytes, offset + 40)) / 10_000.0
        let fco2Hmr = Double(i32LE(bytes, offset + 44)) / 10_000.0
        let r2 = Double(u16LE(bytes, offset + 48)) / 10_000.0
        let rmse = Double(u16LE(bytes, offset + 50)) / 100.0
        let fch4Diff = Double(i32LE(bytes, offset + 52)) / 100.0
        let fch4Ebull = Double(i32LE(bytes, offset + 56)) / 100.0
        let tMean = Double(i16LE(bytes, offset + 60)) / 100.0
        let rhMean = Double(u16LE(bytes, offset + 62)) / 100.0
        let pMean = Double(u16LE(bytes, offset + 64)) + 50_000.0
        let vbatMv = Int(u16LE(bytes, offset + 66))
        let gradesPacked = bytes[offset + 68]
        let regimeMode = bytes[offset + 69]
        var qaFlags = u16LE(bytes, offset + 70)
        let volMl = Int(u16LE(bytes, offset + 72))
        let areaCm2 = Int(u16LE(bytes, offset + 74))

        // Zero-Trust physical bounds checks (Red Team Control #4)
        if tMean < GaiaBleSpec.minTempC || tMean > GaiaBleSpec.maxTempC ||
            rhMean < 0.0 || rhMean > 100.0 ||
            pMean < GaiaBleSpec.minPressPa || pMean > GaiaBleSpec.maxPressPa ||
            r2 < 0.0 || r2 > 1.0 ||
            (tsUtc != 0 && (tsUtc < GaiaBleSpec.minUtcEpoch || tsUtc > GaiaBleSpec.maxUtcEpoch))
        {
            return .failure(GaiaDecodeFailure(.outOfPhysicalBounds, "T=\(tMean) RH=\(rhMean) P=\(pMean) ts=\(tsUtc)"))
        }

        if !fwOfficial {
            qaFlags |= GaiaBleSpec.fluxQaCustomFirmware
        }

        let gitHex = (fwOfficial && gitSha32 != 0) ? String(format: "%08x", gitSha32) : "custom"
        let appHex = (fwOfficial && appSha32 != 0) ? String(format: "%08x", appSha32) : "00000000"

        return .success(
            GaiaExtendedFrameV1(
                nodeUid: nodeUid,
                fwChannelOfficial: fwOfficial,
                fwDirty: fwDirty,
                slsaReproBuild: fwOfficial && ((prov & GaiaBleSpec.provSlsaRepro) != 0),
                ch4Present: (prov & GaiaBleSpec.provCh4Present) != 0,
                sdHealthy: (prov & GaiaBleSpec.provSdHealthy) != 0,
                rtcSynced: (prov & GaiaBleSpec.provRtcSynced) != 0,
                fwGitShaHex: gitHex,
                fwAppShaHex: appHex,
                latestCycleSeq: seq,
                backlogCount: backlog,
                rawL0Chunks: rawChunks,
                tsStartUtc: tsUtc,
                closureDurS: durS,
                nFitSamples: nFit,
                co2DeltaPpm: co2Delta,
                tDeltaC: tDelta,
                fco2LinUmolM2S: fco2Lin,
                fco2HmrUmolM2S: fco2Hmr,
                fco2R2: r2,
                fco2RmsePpm: rmse,
                fch4DiffMgcM2D: fch4Diff,
                fch4EbullMgcM2D: fch4Ebull,
                tMeanC: tMean,
                rhMeanPct: rhMean,
                pMeanPa: pMean,
                vbatMv: vbatMv,
                co2Grade: QaGrade.fromCode(gradesPacked & 0x0F),
                ch4Grade: QaGrade.fromCode((gradesPacked >> 4) & 0x0F),
                ch4Regime: Ch4Regime.fromCode(regimeMode & 0x0F),
                chamberModeCode: (regimeMode >> 4) & 0x0F,
                qaFlags: qaFlags,
                volMl: volMl,
                areaCm2: areaCm2,
                payloadCrc32: wireCrc
            )
        )
    }

    /// Encodes an 80-byte frame enforcing wire-boundary privacy & custom-build QA invariants.
    public static func encodeExtendedFrame(_ f: GaiaExtendedFrameV1) -> Data {
        var out = [UInt8](repeating: 0, count: GaiaBleSpec.advFrameBytes)
        let isOfficial = f.fwChannelOfficial && !f.fwDirty
        var pf: UInt8 = isOfficial
            ? (GaiaBleSpec.provChannelOfficial | GaiaBleSpec.provSlsaRepro)
            : GaiaBleSpec.provChannelCustom
        if f.fwDirty { pf |= GaiaBleSpec.provFwDirty }
        if !isOfficial { pf |= GaiaBleSpec.provCustomQaBit }
        if f.ch4Present { pf |= GaiaBleSpec.provCh4Present }
        if f.sdHealthy { pf |= GaiaBleSpec.provSdHealthy }
        if f.rtcSynced { pf |= GaiaBleSpec.provRtcSynced }

        let gitSha: UInt32 = isOfficial ? (UInt32(f.fwGitShaHex, radix: 16) ?? 0) : 0
        let appSha: UInt32 = isOfficial ? (UInt32(f.fwAppShaHex, radix: 16) ?? 0) : 0
        let qa: UInt16 = isOfficial ? f.qaFlags : (f.qaFlags | GaiaBleSpec.fluxQaCustomFirmware)

        putU16LE(&out, 0, GaiaBleSpec.advFrameMagic)
        out[2] = GaiaBleSpec.advFrameVersion
        out[3] = pf
        putU32LE(&out, 4, f.nodeUid)
        putU32LE(&out, 8, gitSha)
        putU32LE(&out, 12, f.latestCycleSeq)
        putU16LE(&out, 16, UInt16(clamping: f.backlogCount))
        putU16LE(&out, 18, UInt16(clamping: f.rawL0Chunks))
        putI64LE(&out, 20, f.tsStartUtc)
        putU16LE(&out, 28, UInt16(clamping: f.closureDurS))
        putU16LE(&out, 30, UInt16(clamping: f.nFitSamples))
        putU32LE(&out, 32, appSha)
        putI16LE(&out, 36, clampI16(f.co2DeltaPpm * 10.0))
        putI16LE(&out, 38, clampI16(f.tDeltaC * 100.0))
        putI32LE(&out, 40, clampI32(f.fco2LinUmolM2S * 10_000.0))
        putI32LE(&out, 44, clampI32(f.fco2HmrUmolM2S * 10_000.0))
        putU16LE(&out, 48, clampU16(f.fco2R2 * 10_000.0))
        putU16LE(&out, 50, clampU16(f.fco2RmsePpm * 100.0))
        putI32LE(&out, 52, clampI32(f.fch4DiffMgcM2D * 100.0))
        putI32LE(&out, 56, clampI32(f.fch4EbullMgcM2D * 100.0))
        putI16LE(&out, 60, clampI16(f.tMeanC * 100.0))
        putU16LE(&out, 62, clampU16(f.rhMeanPct * 100.0))
        putU16LE(&out, 64, clampU16(f.pMeanPa - 50_000.0))
        putU16LE(&out, 66, UInt16(clamping: f.vbatMv))
        out[68] = (f.co2Grade.wireCode & 0x0F) | ((f.ch4Grade.wireCode & 0x0F) << 4)
        out[69] = (f.ch4Regime.wireCode & 0x0F) | ((f.chamberModeCode & 0x0F) << 4)
        putU16LE(&out, 70, qa)
        putU16LE(&out, 72, UInt16(clamping: f.volMl))
        putU16LE(&out, 74, UInt16(clamping: f.areaCm2))
        let crc = GaiaCrc.crc32(out, offset: 0, length: 76)
        putU32LE(&out, 76, crc)
        return Data(out)
    }

    /// Builds a complete 115-byte BLE 5.0 Extended Advertising PDU matching `build_ext_adv_pdu`.
    public static func buildExtAdvPdu(_ frame: GaiaExtendedFrameV1) -> Data {
        var out = [UInt8]()
        out.reserveCapacity(GaiaBleSpec.extAdvPduBytes)
        // 1) Flags: LE General Discoverable + BR/EDR Not Supported
        out.append(contentsOf: [0x02, 0x01, 0x06])
        // 2) Complete Local Name: "GAIA-FC-XXXX"
        let name = frame.stationId
        let nameBytes = Array(name.utf8)
        out.append(UInt8(1 + nameBytes.count))
        out.append(0x09)
        out.append(contentsOf: nameBytes)
        // 3) AD Type 0x21: 128-bit Service Data + 80-byte frame
        out.append(UInt8(1 + 16 + GaiaBleSpec.advFrameBytes))
        out.append(0x21)
        out.append(contentsOf: GaiaBleSpec.serviceUUID128LE)
        out.append(contentsOf: encodeExtendedFrame(frame))
        return Data(out)
    }

    // MARK: - 20-Byte LEG20 Legacy BLE 4.2 Beacon

    /// Decodes a 20-byte BLE 4.2 Legacy Beacon (CRC-16-CCITT checked).
    public static func decodeLegacyBeacon(_ data: Data, offset: Int = 0) -> Result<GaiaLegacyBeaconV1, GaiaDecodeFailure> {
        let bytes = [UInt8](data)
        guard offset >= 0, offset <= bytes.count, bytes.count - offset >= GaiaBleSpec.legacyBeaconBytes else {
            return .failure(GaiaDecodeFailure(.wrongLength, "Expected 20 bytes"))
        }
        let magic = u16LE(bytes, offset)
        let ver = bytes[offset + 2]
        guard magic == GaiaBleSpec.advFrameMagic, ver == GaiaBleSpec.advFrameVersion else {
            return .failure(GaiaDecodeFailure(.badMagicOrVersion, "bad legacy magic/ver"))
        }
        let expected = GaiaCrc.crc16Ccitt(bytes, offset: offset, length: 18)
        let wire = u16LE(bytes, offset + 18)
        guard expected == wire else {
            return .failure(GaiaDecodeFailure(.crcMismatch, "legacy crc16 mismatch"))
        }
        let prov = bytes[offset + 3]
        let dirty = (prov & GaiaBleSpec.provFwDirty) != 0
        let official = ((prov & GaiaBleSpec.provChannelMask) == GaiaBleSpec.provChannelOfficial) && !dirty
        return .success(
            GaiaLegacyBeaconV1(
                nodeUid: u32LE(bytes, offset + 4),
                fwChannelOfficial: official,
                fwDirty: dirty,
                latestCycleSeq: u32LE(bytes, offset + 8),
                backlogCount: Int(u16LE(bytes, offset + 12)),
                fco2LinUmolM2S: Double(i16LE(bytes, offset + 14)) / 100.0,
                qaFlags: u16LE(bytes, offset + 16),
                crc16: wire
            )
        )
    }

    /// Encodes a 20-byte BLE 4.2 Legacy Beacon matching `encode_ble_legacy_beacon` bit-for-bit.
    public static func encodeLegacyBeacon(_ f: GaiaExtendedFrameV1) -> Data {
        var out = [UInt8](repeating: 0, count: GaiaBleSpec.legacyBeaconBytes)
        let isOfficial = f.fwChannelOfficial && !f.fwDirty
        var pf: UInt8 = isOfficial
            ? (GaiaBleSpec.provChannelOfficial | GaiaBleSpec.provSlsaRepro)
            : GaiaBleSpec.provChannelCustom
        if f.fwDirty { pf |= GaiaBleSpec.provFwDirty }
        if !isOfficial { pf |= GaiaBleSpec.provCustomQaBit }
        if f.ch4Present { pf |= GaiaBleSpec.provCh4Present }
        if f.sdHealthy { pf |= GaiaBleSpec.provSdHealthy }
        if f.rtcSynced { pf |= GaiaBleSpec.provRtcSynced }
        let qa: UInt16 = isOfficial ? f.qaFlags : (f.qaFlags | GaiaBleSpec.fluxQaCustomFirmware)

        putU16LE(&out, 0, GaiaBleSpec.advFrameMagic)
        out[2] = GaiaBleSpec.advFrameVersion
        out[3] = pf
        putU32LE(&out, 4, f.nodeUid)
        putU32LE(&out, 8, f.latestCycleSeq)
        putU16LE(&out, 12, UInt16(clamping: f.backlogCount))
        let fco2E4 = Double(clampI32(f.fco2LinUmolM2S * 10_000.0))
        putI16LE(&out, 14, clampI16(fco2E4 / 100.0))
        putU16LE(&out, 16, qa)
        let crc = GaiaCrc.crc16Ccitt(out, offset: 0, length: 18)
        putU16LE(&out, 18, crc)
        return Data(out)
    }

    /// Builds a 24-byte BLE 4.2 `SCAN_RSP` AD record wrapping the 20-byte legacy beacon.
    public static func buildLegacyScanRspPdu(_ f: GaiaExtendedFrameV1) -> Data {
        var out = [UInt8]()
        out.reserveCapacity(24)
        out.append(UInt8(1 + 2 + GaiaBleSpec.legacyBeaconBytes))
        out.append(0x16)
        out.append(UInt8(GaiaBleSpec.legacyServiceDataUUID16 & 0xFF))
        out.append(UInt8((GaiaBleSpec.legacyServiceDataUUID16 >> 8) & 0xFF))
        out.append(contentsOf: encodeLegacyBeacon(f))
        return Data(out)
    }

    // MARK: - Read-Only GATT Manifest, Summary Pages & Level-0 Raw Chunks

    /// Decodes read-only GATT Manifest characteristic (`...0002`).
    public static func decodeManifest(_ data: Data) -> Result<GaiaManifest, GaiaDecodeFailure> {
        let bytes = [UInt8](data)
        guard bytes.count >= GaiaBleSpec.advFrameBytes + 3 else {
            return .failure(GaiaDecodeFailure(.wrongLength, "Manifest too short: \(bytes.count)"))
        }
        switch decodeExtendedFrame(bytes, offset: 0) {
        case .failure(let err):
            return .failure(err)
        case .success(let frame):
            let pageCount = Int(bytes[80])
            let rawCount = Int(bytes[81])
            let vLen = min(Int(bytes[82]), bytes.count - 83)
            let ver = String(bytes: bytes[83..<(83 + vLen)], encoding: .ascii) ?? ""
            return .success(GaiaManifest(latestFrame: frame, summaryPageCount: pageCount, rawChunkCount: rawCount, firmwareVersion: ver))
        }
    }

    /// Encodes a read-only GATT Manifest characteristic (`...0002`).
    public static func encodeManifest(_ manifest: GaiaManifest) -> Data {
        var out = [UInt8](encodeExtendedFrame(manifest.latestFrame))
        let verBytes = Array(manifest.firmwareVersion.utf8.prefix(64))
        out.append(UInt8(clamping: manifest.summaryPageCount))
        out.append(UInt8(clamping: manifest.rawChunkCount))
        out.append(UInt8(clamping: verBytes.count))
        out.append(contentsOf: verBytes)
        return Data(out)
    }

    /// Decodes a read-only GATT Summary Page (`1..6 x 80 B` frames + 4 B page CRC-32).
    public static func decodeSummaryPage(_ data: Data) -> Result<[GaiaExtendedFrameV1], GaiaDecodeFailure> {
        let bytes = [UInt8](data)
        guard bytes.count >= GaiaBleSpec.advFrameBytes + 4,
              (bytes.count - 4) % GaiaBleSpec.advFrameBytes == 0
        else {
            return .failure(GaiaDecodeFailure(.wrongLength, "Bad summary page length: \(bytes.count)"))
        }
        let payloadLen = bytes.count - 4
        let expected = GaiaCrc.crc32(bytes, offset: 0, length: payloadLen)
        let wire = u32LE(bytes, payloadLen)
        guard expected == wire else {
            return .failure(GaiaDecodeFailure(.crcMismatch, "Summary page CRC-32 mismatch"))
        }
        let count = payloadLen / GaiaBleSpec.advFrameBytes
        var frames: [GaiaExtendedFrameV1] = []
        frames.reserveCapacity(count)
        for i in 0..<count {
            switch decodeExtendedFrame(bytes, offset: i * GaiaBleSpec.advFrameBytes) {
            case .success(let f): frames.append(f)
            case .failure(let err): return .failure(err)
            }
        }
        return .success(frames)
    }

    /// Encodes a read-only GATT Summary Page (up to 6 frames + trailing CRC-32).
    public static func encodeSummaryPage(_ frames: [GaiaExtendedFrameV1]) -> Data {
        let capped = Array(frames.prefix(GaiaBleSpec.framesPerSummaryPage))
        let payloadLen = capped.count * GaiaBleSpec.advFrameBytes
        var out = [UInt8](repeating: 0, count: payloadLen + 4)
        for (idx, f) in capped.enumerated() {
            let enc = [UInt8](encodeExtendedFrame(f))
            out.replaceSubrange((idx * GaiaBleSpec.advFrameBytes)..<((idx + 1) * GaiaBleSpec.advFrameBytes), with: enc)
        }
        let crc = GaiaCrc.crc32(out, offset: 0, length: payloadLen)
        putU32LE(&out, payloadLen, crc)
        return Data(out)
    }

    /// Decodes a read-only GATT Level-0 raw 5 s closure chunk (CRC-32 + physical bounds checked).
    public static func decodeRawL0Chunk(_ data: Data) -> Result<Level0RawChunk, GaiaDecodeFailure> {
        let bytes = [UInt8](data)
        guard bytes.count >= GaiaBleSpec.rawL0HeaderBytes + 4 else {
            return .failure(GaiaDecodeFailure(.wrongLength, "Raw chunk too short: \(bytes.count)"))
        }
        let cycleSeq = u32LE(bytes, 0)
        let chunkIdx = Int(bytes[4])
        let totalChunks = Int(bytes[5])
        let payloadLen = Int(u16LE(bytes, 6))
        guard (1...GaiaBleSpec.rawL0MaxChunks).contains(totalChunks), chunkIdx < totalChunks else {
            return .failure(GaiaDecodeFailure(.outOfPhysicalBounds, "Invalid chunkIdx=\(chunkIdx) total=\(totalChunks)"))
        }
        guard payloadLen % GaiaBleSpec.rawL0SampleBytes == 0,
              bytes.count == GaiaBleSpec.rawL0HeaderBytes + payloadLen + 4
        else {
            return .failure(GaiaDecodeFailure(.wrongLength, "Chunk payloadLen=\(payloadLen) size=\(bytes.count)"))
        }
        let crcOff = GaiaBleSpec.rawL0HeaderBytes + payloadLen
        let expected = GaiaCrc.crc32(bytes, offset: 0, length: crcOff)
        let wire = u32LE(bytes, crcOff)
        guard expected == wire else {
            return .failure(GaiaDecodeFailure(.crcMismatch, "Raw chunk CRC-32 mismatch"))
        }

        let nSamples = payloadLen / GaiaBleSpec.rawL0SampleBytes
        var samples: [Level0RawSample] = []
        samples.reserveCapacity(nSamples)
        for i in 0..<nSamples {
            let o = GaiaBleSpec.rawL0HeaderBytes + i * GaiaBleSpec.rawL0SampleBytes
            let co2Wet = Double(u16LE(bytes, o + 2)) / 10.0
            let tempC = Double(i16LE(bytes, o + 4)) / 100.0
            let rhPct = Double(u16LE(bytes, o + 6)) / 100.0
            let pressPa = Double(u16LE(bytes, o + 8)) + 50_000.0
            if co2Wet < 0.0 || co2Wet > 40_000.0 ||
                tempC < GaiaBleSpec.minTempC || tempC > GaiaBleSpec.maxTempC ||
                rhPct < 0.0 || rhPct > 100.0 ||
                pressPa < GaiaBleSpec.minPressPa || pressPa > GaiaBleSpec.maxPressPa
            {
                return .failure(GaiaDecodeFailure(.outOfPhysicalBounds, "Raw sample #\(i) out of bounds"))
            }
            let flags = bytes[o + 14]
            samples.append(
                Level0RawSample(
                    dtSeconds: Double(u16LE(bytes, o)) / 10.0,
                    co2WetPpm: co2Wet,
                    tempC: tempC,
                    rhPct: rhPct,
                    pressPa: pressPa,
                    tgsV0V: Double(u16LE(bytes, o + 10)) / 10_000.0,
                    tgsV1V: Double(u16LE(bytes, o + 12)) / 10_000.0,
                    lidClosed: (flags & 1) != 0,
                    ch4Valid: (flags & 2) != 0
                )
            )
        }
        return .success(Level0RawChunk(cycleSeq: cycleSeq, chunkIndex: chunkIdx, totalChunks: totalChunks, samples: samples, crc32: wire))
    }

    /// Encodes a Level-0 raw 5 s closure chunk (up to 31 samples + trailing CRC-32).
    public static func encodeRawL0Chunk(
        cycleSeq: UInt32,
        chunkIndex: Int,
        totalChunks: Int,
        samples: [Level0RawSample]
    ) -> Data {
        let capped = Array(samples.prefix(31))
        let payloadLen = capped.count * GaiaBleSpec.rawL0SampleBytes
        var out = [UInt8](repeating: 0, count: GaiaBleSpec.rawL0HeaderBytes + payloadLen + 4)
        putU32LE(&out, 0, cycleSeq)
        out[4] = UInt8(clamping: chunkIndex)
        out[5] = UInt8(clamping: totalChunks)
        putU16LE(&out, 6, UInt16(clamping: payloadLen))
        for (i, s) in capped.enumerated() {
            let o = GaiaBleSpec.rawL0HeaderBytes + i * GaiaBleSpec.rawL0SampleBytes
            putU16LE(&out, o, clampU16(s.dtSeconds * 10.0))
            putU16LE(&out, o + 2, clampU16(s.co2WetPpm * 10.0))
            putI16LE(&out, o + 4, clampI16(s.tempC * 100.0))
            putU16LE(&out, o + 6, clampU16(min(100.0, max(0.0, s.rhPct)) * 100.0))
            putU16LE(&out, o + 8, clampU16(s.pressPa - 50_000.0))
            putU16LE(&out, o + 10, clampU16(s.tgsV0V * 10_000.0))
            putU16LE(&out, o + 12, clampU16(s.tgsV1V * 10_000.0))
            out[o + 14] = (s.lidClosed ? 1 : 0) | (s.ch4Valid ? 2 : 0)
            out[o + 15] = 0
        }
        let crcOff = GaiaBleSpec.rawL0HeaderBytes + payloadLen
        putU32LE(&out, crcOff, GaiaCrc.crc32(out, offset: 0, length: crcOff))
        return Data(out)
    }
}
