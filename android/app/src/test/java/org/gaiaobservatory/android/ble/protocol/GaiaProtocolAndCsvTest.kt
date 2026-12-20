package org.gaiaobservatory.android.ble.protocol

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class GaiaProtocolAndCsvTest {

    private fun hexToBytes(hex: String): ByteArray =
        ByteArray(hex.length / 2) { i -> hex.substring(i * 2, i * 2 + 2).toInt(16).toByte() }

    /**
     * Exact canonical 80-byte EXT80 & 20-byte LEG20 hex vectors generated directly by
     * hardware/gaia-flux-chamber-v1/firmware/include/gaia_flux/ble_telemetry.hpp (C++17).
     * Proves 100% bit-for-bit ESP32-S3 <-> Android wire interoperability!
     */
    @Test
    fun decodesExactCppFirmwareGoldenVectorsBitForBit() {
        val ext80 = hexToBytes(
            "464701f0d4c3b2a17a3dfe652a0000000c000400801a276b000000001c02600044332211" +
                "9105410012a100006eb20000d626b9009a1000004b320000c107e4207dc83232301320009c183a019ea64ad4"
        )
        val res = GaiaAdvDecoder.decodeExtendedFrame(ext80)
        assertTrue("Expected Ok, got $res", res is DecodeResult.Ok)
        val f = (res as DecodeResult.Ok).value

        assertEquals(0xA1B2C3D4L, f.nodeUid)
        assertEquals("GAIA-FC-C3D4", f.stationId)
        assertTrue(f.fwChannelOfficial)
        assertFalse(f.fwDirty)
        assertFalse(f.isCustomSandbox)
        assertEquals("65fe3d7a", f.fwGitShaHex)
        assertEquals("11223344", f.fwAppShaHex)
        assertEquals(42L, f.latestCycleSeq)
        assertEquals(12, f.backlogCount)
        assertEquals(4, f.rawL0Chunks)
        assertEquals(1_797_724_800L, f.tsStartUtc)
        assertEquals(4.1234, f.fco2LinUmolM2S, 1e-4)
        assertEquals(4.5678, f.fco2HmrUmolM2S, 1e-4)
        assertEquals(0.9942, f.fco2R2, 1e-4)
        assertEquals(42.50, f.fch4DiffMgcM2D, 1e-2)
        assertEquals(128.75, f.fch4EbullMgcM2D, 1e-2)
        assertEquals(QaGrade.GRADE_A, f.co2Grade)
        assertEquals(QaGrade.EBULLITION_EVENT, f.ch4Grade)
        assertEquals(Ch4Regime.EBULLITIVE, f.ch4Regime)
        assertEquals("floating_water", f.chamberModeLabel)
        assertEquals(12_850, f.vbatMv)

        // Round-trip re-encode from Kotlin must reproduce the exact 80 C++ bytes!
        assertTrue(ext80.contentEquals(GaiaAdvDecoder.encodeExtendedFrame(f)))

        // Decode C++ 20-byte Legacy BLE 4.2 Beacon
        val leg20 = hexToBytes("464701f0d4c3b2a12a0000000c009c012000ebc6")
        val lRes = GaiaAdvDecoder.decodeLegacyBeacon(leg20)
        assertTrue(lRes is DecodeResult.Ok)
        val lb = (lRes as DecodeResult.Ok).value
        assertEquals(0xA1B2C3D4L, lb.nodeUid)
        assertEquals(42L, lb.latestCycleSeq)
        assertEquals(12, lb.backlogCount)
        assertEquals(4.12, lb.fco2LinUmolM2S, 1e-2)
    }

    @Test
    fun rejectsSingleBitCorruptionAndTruncatedAndOutOfBoundsPayloads() {
        val ext80 = hexToBytes(
            "464701f0d4c3b2a17a3dfe652a0000000c000400801a276b000000001c02600044332211" +
                "9105410012a100006eb20000d626b9009a1000004b320000c107e4207dc83232301320009c183a019ea64ad4"
        )
        // Flip 1 bit -> CRC-32 MUST fail
        val badCrc = ext80.copyOf().apply { this[40] = (this[40].toInt() xor 0x01).toByte() }
        val r1 = GaiaAdvDecoder.decodeExtendedFrame(badCrc)
        assertTrue(r1 is DecodeResult.Err && r1.error == DecodeError.CRC_MISMATCH)

        // Truncated -> WRONG_LENGTH
        val r2 = GaiaAdvDecoder.decodeExtendedFrame(ext80.copyOf(40))
        assertTrue(r2 is DecodeResult.Err && r2.error == DecodeError.WRONG_LENGTH)

        // Out-of-bounds temperature (120 C) with valid CRC -> OUT_OF_PHYSICAL_BOUNDS
        val valid = (GaiaAdvDecoder.decodeExtendedFrame(ext80) as DecodeResult.Ok).value
        val impossibleTemp = GaiaAdvDecoder.encodeExtendedFrame(valid.copy(tMeanC = 120.0))
        val r3 = GaiaAdvDecoder.decodeExtendedFrame(impossibleTemp)
        assertTrue(r3 is DecodeResult.Err && r3.error == DecodeError.OUT_OF_PHYSICAL_BOUNDS)
    }

    @Test
    fun customOrDirtyBuildRedactsForkShaAndForcesCustomQaFlag() {
        val ext80 = hexToBytes(
            "464701f0d4c3b2a17a3dfe652a0000000c000400801a276b000000001c02600044332211" +
                "9105410012a100006eb20000d626b9009a1000004b320000c107e4207dc83232301320009c183a019ea64ad4"
        )
        val base = (GaiaAdvDecoder.decodeExtendedFrame(ext80) as DecodeResult.Ok).value
        val dirtyBytes = GaiaAdvDecoder.encodeExtendedFrame(
            base.copy(fwChannelOfficial = true, fwDirty = true, fwGitShaHex = "deadbeef")
        )
        val decoded = (GaiaAdvDecoder.decodeExtendedFrame(dirtyBytes) as DecodeResult.Ok).value
        assertEquals("custom", decoded.fwGitShaHex)
        assertEquals("00000000", decoded.fwAppShaHex)
        assertTrue(decoded.isCustomSandbox)
        assertTrue((decoded.qaFlags and GaiaBleSpec.FLUX_QA_CUSTOM_FIRMWARE) != 0)

        // Negative offset guard
        assertTrue(GaiaAdvDecoder.decodeExtendedFrame(dirtyBytes, offset = -1) is DecodeResult.Err)

        // Level-0 raw chunk out-of-bounds temperature (120 C) & bad totalChunks rejected
        val badTempChunk = GaiaAdvDecoder.encodeRawL0Chunk(
            42L, 0, 1,
            listOf(Level0RawSample(0.0, 420.0, 120.0, 50.0, 101_325.0, 0.6, 2.5, true, true))
        )
        val rawRes = GaiaAdvDecoder.decodeRawL0Chunk(badTempChunk)
        assertTrue(rawRes is DecodeResult.Err && rawRes.error == DecodeError.OUT_OF_PHYSICAL_BOUNDS)
    }

    @Test
    fun csvExporterNeutralizesFormulaInjectionWhilePreservingNegativeNumericFluxes() {
        val ext80 = hexToBytes(
            "464701f0d4c3b2a17a3dfe652a0000000c000400801a276b000000001c02600044332211" +
                "9105410012a100006eb20000d626b9009a1000004b320000c107e4207dc83232301320009c183a019ea64ad4"
        )
        val uptakeFrame = (GaiaAdvDecoder.decodeExtendedFrame(ext80) as DecodeResult.Ok).value
            .copy(fco2LinUmolM2S = -1.42)

        val csv = GaiaCsvExporter.exportCosoreCsv(
            records = listOf(uptakeFrame to IngestTransport.BLE_ADV_SUMMARY),
            siteLabel = "=CMD|' /C calc'!A0",
            firmwareVersion = "@SUM(A1)"
        )
        assertTrue(csv.startsWith(GaiaCsvExporter.COSORE_HEADER))
        assertTrue("Expected formula neutralization", csv.contains("\"'=CMD"))
        assertTrue("Expected @ neutralization", csv.contains("\"'@SUM(A1)\""))
        assertTrue("Expected valid negative CO2 uptake preserved", csv.contains(",-1.4200,"))
        assertTrue("Expected transport provenance tag", csv.contains(",ble_adv_summary"))
    }
}
