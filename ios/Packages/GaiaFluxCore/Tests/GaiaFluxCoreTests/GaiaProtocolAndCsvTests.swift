import Foundation
import XCTest
@testable import GaiaFluxCore

final class GaiaProtocolAndCsvTests: XCTestCase {

    private func hexToData(_ hex: String) -> Data {
        var bytes: [UInt8] = []
        bytes.reserveCapacity(hex.count / 2)
        var idx = hex.startIndex
        while idx < hex.endIndex {
            let next = hex.index(idx, offsetBy: 2)
            let byte = UInt8(hex[idx..<next], radix: 16)!
            bytes.append(byte)
            idx = next
        }
        return Data(bytes)
    }

    private let goldenExt80Hex =
        "464701f0d4c3b2a17a3dfe652a0000000c000400801a276b000000001c02600044332211" +
        "9105410012a100006eb20000d626b9009a1000004b320000c107e4207dc83232301320009c183a019ea64ad4"

    private let goldenLeg20Hex = "464701f0d4c3b2a12a0000000c009c012000ebc6"

    func testCrc32AndCrc16StandardVectors() {
        let checkData = Data("123456789".utf8)
        XCTAssertEqual(GaiaCrc.crc32(checkData), 0xCBF4_3926)
        XCTAssertEqual(GaiaCrc.crc16Ccitt(checkData), 0x29B1)
    }

    func testUuid128LittleEndianRoundTripAndAllowlist() {
        let converted = GaiaBleSpec.uuidFrom128LE(GaiaBleSpec.serviceUUID128LE)
        XCTAssertEqual(converted, GaiaBleSpec.serviceUUID)
        XCTAssertEqual(GaiaBleSpec.uuidTo128LE(GaiaBleSpec.serviceUUID), GaiaBleSpec.serviceUUID128LE)

        XCTAssertEqual(GaiaBleSpec.readOnlyAllowedCharacteristicUUIDs.count, 15)
        XCTAssertTrue(GaiaBleSpec.isReadOnlyAllowed(GaiaBleSpec.charManifestUUID))
        XCTAssertTrue(GaiaBleSpec.isReadOnlyAllowed(GaiaBleSpec.charSummaryPageUUIDs[7]))
        XCTAssertTrue(GaiaBleSpec.isReadOnlyAllowed(GaiaBleSpec.charRawL0ChunkUUIDs[5]))
        XCTAssertFalse(GaiaBleSpec.isReadOnlyAllowed(UUID()))
    }

    /// Exact canonical 80-byte EXT80 & 20-byte LEG20 hex vectors generated directly by
    /// `hardware/gaia-flux-chamber-v1/firmware/include/gaia_flux/ble_telemetry.hpp` (C++17).
    func testDecodesAndRoundTripsExactCppFirmwareGoldenVectorsBitForBit() throws {
        let ext80 = hexToData(goldenExt80Hex)
        let f = try GaiaAdvDecoder.decodeExtendedFrame(ext80).get()

        XCTAssertEqual(f.nodeUid, 0xA1B2_C3D4)
        XCTAssertEqual(f.nodeId, "GAIA-Node-A1B2C3D4")
        XCTAssertEqual(f.stationId, "GAIA-FC-C3D4")
        XCTAssertTrue(f.fwChannelOfficial)
        XCTAssertFalse(f.fwDirty)
        XCTAssertFalse(f.isCustomSandbox)
        XCTAssertEqual(f.fwGitShaHex, "65fe3d7a")
        XCTAssertEqual(f.fwAppShaHex, "11223344")
        XCTAssertEqual(f.latestCycleSeq, 42)
        XCTAssertEqual(f.backlogCount, 12)
        XCTAssertEqual(f.rawL0Chunks, 4)
        XCTAssertEqual(f.tsStartUtc, 1_797_724_800)
        XCTAssertEqual(f.fco2LinUmolM2S, 4.1234, accuracy: 1e-4)
        XCTAssertEqual(f.fco2HmrUmolM2S, 4.5678, accuracy: 1e-4)
        XCTAssertEqual(f.fco2R2, 0.9942, accuracy: 1e-4)
        XCTAssertEqual(f.fch4DiffMgcM2D, 42.50, accuracy: 1e-2)
        XCTAssertEqual(f.fch4EbullMgcM2D, 128.75, accuracy: 1e-2)
        XCTAssertEqual(f.co2Grade, .gradeA)
        XCTAssertEqual(f.ch4Grade, .ebullitionEvent)
        XCTAssertEqual(f.ch4Regime, .ebullitive)
        XCTAssertEqual(f.chamberModeLabel, "floating_water")
        XCTAssertEqual(f.vbatMv, 12_850)

        // Round-trip re-encode from Swift must reproduce the EXACT 80 C++ bytes!
        XCTAssertEqual(GaiaAdvDecoder.encodeExtendedFrame(f), ext80)

        // Full 115-byte BLE 5.0 Extended Advertising PDU extraction round-trip
        let pdu = GaiaAdvDecoder.buildExtAdvPdu(f)
        XCTAssertEqual(pdu.count, GaiaBleSpec.extAdvPduBytes)
        XCTAssertEqual(GaiaAdvDecoder.parseLocalName(pdu), "GAIA-FC-C3D4")
        let extracted = try XCTUnwrap(GaiaAdvDecoder.extractExtAdvServiceData(pdu))
        XCTAssertEqual(extracted, ext80)

        // Decode & round-trip C++ 20-byte Legacy BLE 4.2 Beacon
        let leg20 = hexToData(goldenLeg20Hex)
        let lb = try GaiaAdvDecoder.decodeLegacyBeacon(leg20).get()
        XCTAssertEqual(lb.nodeUid, 0xA1B2_C3D4)
        XCTAssertEqual(lb.nodeId, "GAIA-Node-A1B2C3D4")
        XCTAssertEqual(lb.latestCycleSeq, 42)
        XCTAssertEqual(lb.backlogCount, 12)
        XCTAssertEqual(lb.fco2LinUmolM2S, 4.12, accuracy: 1e-2)

        // Round-trip re-encode of LEG20 matches C++ bytes bit-for-bit!
        XCTAssertEqual(GaiaAdvDecoder.encodeLegacyBeacon(f), leg20)

        let scanRsp = GaiaAdvDecoder.buildLegacyScanRspPdu(f)
        XCTAssertEqual(scanRsp.count, 24)
        XCTAssertEqual(GaiaAdvDecoder.extractLegacyScanRspBeacon(scanRsp), leg20)
    }

    func testRejectsSingleBitCorruptionTruncatedAndOutOfBoundsPayloads() throws {
        let ext80 = hexToData(goldenExt80Hex)

        // Flip 1 bit -> CRC-32 MUST fail
        var badCrc = ext80
        badCrc[40] ^= 0x01
        if case .failure(let err) = GaiaAdvDecoder.decodeExtendedFrame(badCrc) {
            XCTAssertEqual(err.error, .crcMismatch)
        } else {
            XCTFail("Expected CRC mismatch")
        }

        // Truncated -> wrongLength
        if case .failure(let err) = GaiaAdvDecoder.decodeExtendedFrame(ext80.prefix(40)) {
            XCTAssertEqual(err.error, .wrongLength)
        } else {
            XCTFail("Expected wrongLength")
        }

        // Negative offset guard
        if case .failure(let err) = GaiaAdvDecoder.decodeExtendedFrame(ext80, offset: -1) {
            XCTAssertEqual(err.error, .wrongLength)
        } else {
            XCTFail("Expected wrongLength on negative offset")
        }

        // Out-of-bounds temperature (120 C) with valid CRC -> outOfPhysicalBounds
        var impossible = try GaiaAdvDecoder.decodeExtendedFrame(ext80).get()
        impossible.tMeanC = 120.0
        let impossibleBytes = GaiaAdvDecoder.encodeExtendedFrame(impossible)
        if case .failure(let err) = GaiaAdvDecoder.decodeExtendedFrame(impossibleBytes) {
            XCTAssertEqual(err.error, .outOfPhysicalBounds)
        } else {
            XCTFail("Expected outOfPhysicalBounds")
        }

        // Level-0 raw chunk out-of-bounds temperature (120 C) rejected
        let badTempChunk = GaiaAdvDecoder.encodeRawL0Chunk(
            cycleSeq: 42,
            chunkIndex: 0,
            totalChunks: 1,
            samples: [
                Level0RawSample(
                    dtSeconds: 0.0,
                    co2WetPpm: 420.0,
                    tempC: 120.0,
                    rhPct: 50.0,
                    pressPa: 101_325.0,
                    tgsV0V: 0.6,
                    tgsV1V: 2.5,
                    lidClosed: true,
                    ch4Valid: true
                )
            ]
        )
        if case .failure(let err) = GaiaAdvDecoder.decodeRawL0Chunk(badTempChunk) {
            XCTAssertEqual(err.error, .outOfPhysicalBounds)
        } else {
            XCTFail("Expected outOfPhysicalBounds for raw chunk")
        }
    }

    func testCustomOrDirtyBuildRedactsForkShaAndForcesCustomQaFlag() throws {
        var base = try GaiaAdvDecoder.decodeExtendedFrame(hexToData(goldenExt80Hex)).get()
        base.fwChannelOfficial = true
        base.fwDirty = true
        base.fwGitShaHex = "deadbeef"

        let dirtyBytes = GaiaAdvDecoder.encodeExtendedFrame(base)
        let decoded = try GaiaAdvDecoder.decodeExtendedFrame(dirtyBytes).get()
        XCTAssertEqual(decoded.fwGitShaHex, "custom")
        XCTAssertEqual(decoded.fwAppShaHex, "00000000")
        XCTAssertTrue(decoded.isCustomSandbox)
        XCTAssertNotEqual(decoded.qaFlags & GaiaBleSpec.fluxQaCustomFirmware, 0)

        // CSV export also redacts fw_git_sha to "custom" and marks custom channel
        let csv = GaiaCsvExporter.exportCosoreCsv(frames: [(decoded, .bleAdvSummary)])
        XCTAssertTrue(csv.contains(",custom,1.0.0,custom,1,00000000,ble_adv_summary"))
    }

    func testCsvExporterOwaspNeutralizationCrLfQuotingAnd5hPaQuantization() throws {
        var uptakeFrame = try GaiaAdvDecoder.decodeExtendedFrame(hexToData(goldenExt80Hex)).get()
        uptakeFrame.fco2LinUmolM2S = -1.42
        uptakeFrame.pMeanPa = 101_325.0

        // All OWASP formula prefixes: =, +, -, @, \t, \r
        XCTAssertEqual(GaiaCsvExporter.sanitizeCsvToken("=CMD|' /C calc'!A0"), "\"'=CMD|' /C calc'!A0\"")
        XCTAssertEqual(GaiaCsvExporter.sanitizeCsvToken("+2+3"), "\"'+2+3\"")
        XCTAssertEqual(GaiaCsvExporter.sanitizeCsvToken("-2+3"), "\"'-2+3\"")
        XCTAssertEqual(GaiaCsvExporter.sanitizeCsvToken("@SUM(A1)"), "\"'@SUM(A1)\"")
        XCTAssertTrue(GaiaCsvExporter.sanitizeCsvToken("\tHYPERLINK").hasPrefix("\"'"))
        let crToken = GaiaCsvExporter.sanitizeCsvToken("\r=1+1\nSECOND")
        XCTAssertFalse(crToken.contains("\r"))
        XCTAssertFalse(crToken.contains("\n"))
        XCTAssertTrue(crToken.hasPrefix("\"'"))

        // RFC 4180 quote doubling
        XCTAssertEqual(GaiaCsvExporter.sanitizeCsvToken("Marsh \"North\", Plot 2"), "\"Marsh \"\"North\"\", Plot 2\"")

        // 5 hPa (500 Pa) pressure quantization
        XCTAssertEqual(GaiaCsvExporter.quantizePressure5hPa(101_325.0), 101_500.0)
        XCTAssertEqual(GaiaCsvExporter.quantizePressure5hPa(101_120.0), 101_000.0)

        let csv = GaiaCsvExporter.exportCosoreCsv(
            frames: [(uptakeFrame, .bleAdvSummary)],
            siteLabel: "=CMD|' /C calc'!A0",
            firmwareVersion: "@SUM(A1)"
        )
        XCTAssertTrue(csv.hasPrefix(GaiaCsvExporter.cosoreHeader))
        XCTAssertTrue(csv.contains("\"'=CMD"))
        XCTAssertTrue(csv.contains("\"'@SUM(A1)\""))
        XCTAssertTrue(csv.contains(",-1.4200,"))
        XCTAssertTrue(csv.contains(",101500,"))
        XCTAssertTrue(csv.contains(",ble_adv_summary"))
    }

    func testArchitectureBoundaryZeroUiKitOrCoreBluetoothImportsInCore() throws {
        let thisFile = URL(fileURLWithPath: #filePath)
        let sourcesDir = thisFile
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .appendingPathComponent("Sources/GaiaFluxCore")

        let fm = FileManager.default
        let enumerator = try XCTUnwrap(fm.enumerator(at: sourcesDir, includingPropertiesForKeys: nil))
        var swiftFilesChecked = 0
        for case let fileURL as URL in enumerator where fileURL.pathExtension == "swift" {
            let content = try String(contentsOf: fileURL, encoding: .utf8)
            XCTAssertFalse(content.contains("import UIKit"), "Forbidden UIKit import in \(fileURL.lastPathComponent)")
            XCTAssertFalse(content.contains("import SwiftUI"), "Forbidden SwiftUI import in \(fileURL.lastPathComponent)")
            XCTAssertFalse(content.contains("import CoreBluetooth"), "Forbidden CoreBluetooth import in \(fileURL.lastPathComponent)")
            swiftFilesChecked += 1
        }
        XCTAssertGreaterThanOrEqual(swiftFilesChecked, 10)
    }
}
