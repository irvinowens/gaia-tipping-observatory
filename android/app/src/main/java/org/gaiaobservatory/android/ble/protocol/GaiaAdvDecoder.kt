package org.gaiaobservatory.android.ble.protocol

/**
 * Zero-Trust binary decoder & encoder for GAIA BLE 5.0 Extended Advertising frames,
 * BLE 4.2 Legacy Beacons, Read-Only GATT Manifests, Summary Pages, and Level-0 Raw Chunks.
 *
 * Pure Kotlin — zero android.* dependencies.
 */
object GaiaAdvDecoder {

    private fun u16Le(b: ByteArray, o: Int): Int =
        (b[o].toInt() and 0xFF) or ((b[o + 1].toInt() and 0xFF) shl 8)

    private fun i16Le(b: ByteArray, o: Int): Int = u16Le(b, o).toShort().toInt()

    private fun u32Le(b: ByteArray, o: Int): Long =
        (b[o].toLong() and 0xFFL) or
            ((b[o + 1].toLong() and 0xFFL) shl 8) or
            ((b[o + 2].toLong() and 0xFFL) shl 16) or
            ((b[o + 3].toLong() and 0xFFL) shl 24)

    private fun i32Le(b: ByteArray, o: Int): Int = u32Le(b, o).toInt()

    private fun i64Le(b: ByteArray, o: Int): Long {
        var v = 0L
        for (i in 0 until 8) {
            v = v or ((b[o + i].toLong() and 0xFFL) shl (8 * i))
        }
        return v
    }

    private fun putU16Le(dst: ByteArray, o: Int, v: Int) {
        dst[o] = (v and 0xFF).toByte()
        dst[o + 1] = ((v ushr 8) and 0xFF).toByte()
    }

    private fun putU32Le(dst: ByteArray, o: Int, v: Long) {
        dst[o] = (v and 0xFFL).toByte()
        dst[o + 1] = ((v ushr 8) and 0xFFL).toByte()
        dst[o + 2] = ((v ushr 16) and 0xFFL).toByte()
        dst[o + 3] = ((v ushr 24) and 0xFFL).toByte()
    }

    private fun putI64Le(dst: ByteArray, o: Int, v: Long) {
        for (i in 0 until 8) {
            dst[o + i] = ((v ushr (8 * i)) and 0xFFL).toByte()
        }
    }

    /** Extract raw 80-byte BleFluxAdvFrame from full BLE 5.0 Extended AdvData (AD Type 0x21). */
    fun extractExtAdvServiceData(rawScanRecord: ByteArray): ByteArray? {
        var pos = 0
        while (pos < rawScanRecord.size) {
            val len = rawScanRecord[pos].toInt() and 0xFF
            if (len == 0) break
            val nextPos = pos + 1 + len
            if (nextPos > rawScanRecord.size) return null
            val adType = rawScanRecord[pos + 1].toInt() and 0xFF
            if (adType == 0x21 && len == 1 + 16 + GaiaBleSpec.ADV_FRAME_BYTES) {
                var uuidMatch = true
                for (i in 0 until 16) {
                    if (rawScanRecord[pos + 2 + i] != GaiaBleSpec.SERVICE_UUID_128_LE[i]) {
                        uuidMatch = false
                        break
                    }
                }
                if (uuidMatch) {
                    return rawScanRecord.copyOfRange(pos + 18, pos + 18 + GaiaBleSpec.ADV_FRAME_BYTES)
                }
            }
            pos = nextPos
        }
        return null
    }

    /** Extract raw 20-byte BleLegacyBeacon from BLE 4.2 SCAN_RSP (AD Type 0x16, UUID 0x6A1A). */
    fun extractLegacyScanRspBeacon(rawScanRecord: ByteArray): ByteArray? {
        var pos = 0
        while (pos < rawScanRecord.size) {
            val len = rawScanRecord[pos].toInt() and 0xFF
            if (len == 0) break
            val nextPos = pos + 1 + len
            if (nextPos > rawScanRecord.size) return null
            val adType = rawScanRecord[pos + 1].toInt() and 0xFF
            if (adType == 0x16 && len == 1 + 2 + GaiaBleSpec.LEGACY_BEACON_BYTES) {
                val uuid16 = u16Le(rawScanRecord, pos + 2)
                if (uuid16 == GaiaBleSpec.LEGACY_SERVICE_DATA_UUID_16) {
                    return rawScanRecord.copyOfRange(pos + 4, pos + 4 + GaiaBleSpec.LEGACY_BEACON_BYTES)
                }
            }
            pos = nextPos
        }
        return null
    }

    /** Decode and strictly verify an 80-byte GAIA BLE 5.0 Extended Advertising frame. */
    fun decodeExtendedFrame(bytes: ByteArray, offset: Int = 0): DecodeResult<GaiaExtendedFrameV1> {
        if (offset < 0 || offset > bytes.size || bytes.size - offset < GaiaBleSpec.ADV_FRAME_BYTES) {
            return DecodeResult.Err(DecodeError.WRONG_LENGTH, "Expected 80 bytes at offset=$offset, size=${bytes.size}")
        }
        val magic = u16Le(bytes, offset)
        val ver = bytes[offset + 2].toInt() and 0xFF
        if (magic != GaiaBleSpec.ADV_FRAME_MAGIC || ver != GaiaBleSpec.ADV_FRAME_VERSION) {
            return DecodeResult.Err(DecodeError.BAD_MAGIC_OR_VERSION, "magic=0x${magic.toString(16)} ver=$ver")
        }
        val expectedCrc = GaiaCrc.crc32Ieee(bytes, offset, 76)
        val wireCrc = u32Le(bytes, offset + 76)
        if (expectedCrc != wireCrc) {
            return DecodeResult.Err(DecodeError.CRC_MISMATCH, "expected=$expectedCrc wire=$wireCrc")
        }

        val prov = bytes[offset + 3].toInt() and 0xFF
        val fwDirty = (prov and GaiaBleSpec.PROV_FW_DIRTY) != 0
        val fwOfficial = ((prov and GaiaBleSpec.PROV_CHANNEL_MASK) == GaiaBleSpec.PROV_CHANNEL_OFFICIAL) && !fwDirty
        val nodeUid = u32Le(bytes, offset + 4)
        val gitSha32 = u32Le(bytes, offset + 8)
        val seq = u32Le(bytes, offset + 12)
        val backlog = u16Le(bytes, offset + 16)
        val rawChunks = u16Le(bytes, offset + 18)
        val tsUtc = i64Le(bytes, offset + 20)
        val durS = u16Le(bytes, offset + 28)
        val nFit = u16Le(bytes, offset + 30)
        val appSha32 = u32Le(bytes, offset + 32)
        val co2Delta = i16Le(bytes, offset + 36) / 10.0
        val tDelta = i16Le(bytes, offset + 38) / 100.0
        val fco2Lin = i32Le(bytes, offset + 40) / 10_000.0
        val fco2Hmr = i32Le(bytes, offset + 44) / 10_000.0
        val r2 = u16Le(bytes, offset + 48) / 10_000.0
        val rmse = u16Le(bytes, offset + 50) / 100.0
        val fch4Diff = i32Le(bytes, offset + 52) / 100.0
        val fch4Ebull = i32Le(bytes, offset + 56) / 100.0
        val tMean = i16Le(bytes, offset + 60) / 100.0
        val rhMean = u16Le(bytes, offset + 62) / 100.0
        val pMean = u16Le(bytes, offset + 64) + 50_000.0
        val vbatMv = u16Le(bytes, offset + 66)
        val gradesPacked = bytes[offset + 68].toInt() and 0xFF
        val regimeMode = bytes[offset + 69].toInt() and 0xFF
        var qaFlags = u16Le(bytes, offset + 70)
        val volMl = u16Le(bytes, offset + 72)
        val areaCm2 = u16Le(bytes, offset + 74)

        // Zero-Trust physical bounds checks (Red Team Control #4)
        if (tMean < GaiaBleSpec.MIN_TEMP_C || tMean > GaiaBleSpec.MAX_TEMP_C ||
            rhMean < 0.0 || rhMean > 100.0 ||
            pMean < GaiaBleSpec.MIN_PRESS_PA || pMean > GaiaBleSpec.MAX_PRESS_PA ||
            r2 < 0.0 || r2 > 1.0 ||
            (tsUtc != 0L && (tsUtc < GaiaBleSpec.MIN_UTC_EPOCH || tsUtc > GaiaBleSpec.MAX_UTC_EPOCH))
        ) {
            return DecodeResult.Err(DecodeError.OUT_OF_PHYSICAL_BOUNDS, "T=$tMean RH=$rhMean P=$pMean ts=$tsUtc")
        }

        if (!fwOfficial) {
            qaFlags = qaFlags or GaiaBleSpec.FLUX_QA_CUSTOM_FIRMWARE
        }

        return DecodeResult.Ok(
            GaiaExtendedFrameV1(
                nodeUid = nodeUid,
                fwChannelOfficial = fwOfficial,
                fwDirty = fwDirty,
                slsaReproBuild = fwOfficial && ((prov and GaiaBleSpec.PROV_SLSA_REPRO) != 0),
                ch4Present = (prov and GaiaBleSpec.PROV_CH4_PRESENT) != 0,
                sdHealthy = (prov and GaiaBleSpec.PROV_SD_HEALTHY) != 0,
                rtcSynced = (prov and GaiaBleSpec.PROV_RTC_SYNCED) != 0,
                fwGitShaHex = if (fwOfficial && gitSha32 != 0L) String.format("%08x", gitSha32) else "custom",
                fwAppShaHex = if (fwOfficial && appSha32 != 0L) String.format("%08x", appSha32) else "00000000",
                latestCycleSeq = seq,
                backlogCount = backlog,
                rawL0Chunks = rawChunks,
                tsStartUtc = tsUtc,
                closureDurS = durS,
                nFitSamples = nFit,
                co2DeltaPpm = co2Delta,
                tDeltaC = tDelta,
                fco2LinUmolM2S = fco2Lin,
                fco2HmrUmolM2S = fco2Hmr,
                fco2R2 = r2,
                fco2RmsePpm = rmse,
                fch4DiffMgcM2D = fch4Diff,
                fch4EbullMgcM2D = fch4Ebull,
                tMeanC = tMean,
                rhMeanPct = rhMean,
                pMeanPa = pMean,
                vbatMv = vbatMv,
                co2Grade = QaGrade.fromCode(gradesPacked and 0x0F),
                ch4Grade = QaGrade.fromCode((gradesPacked ushr 4) and 0x0F),
                ch4Regime = Ch4Regime.fromCode(regimeMode and 0x0F),
                chamberModeCode = (regimeMode ushr 4) and 0x0F,
                qaFlags = qaFlags,
                volMl = volMl,
                areaCm2 = areaCm2,
                payloadCrc32 = wireCrc
            )
        )
    }

    /** Encode an 80-byte frame (used by runtime mock simulator & cross-codec unit tests). */
    fun encodeExtendedFrame(f: GaiaExtendedFrameV1): ByteArray {
        val out = ByteArray(GaiaBleSpec.ADV_FRAME_BYTES)
        val isOfficial = f.fwChannelOfficial && !f.fwDirty
        var pf = if (isOfficial) (GaiaBleSpec.PROV_CHANNEL_OFFICIAL or GaiaBleSpec.PROV_SLSA_REPRO) else GaiaBleSpec.PROV_CHANNEL_CUSTOM
        if (f.fwDirty) pf = pf or GaiaBleSpec.PROV_FW_DIRTY
        if (!isOfficial) pf = pf or GaiaBleSpec.PROV_CUSTOM_QA_BIT
        if (f.ch4Present) pf = pf or GaiaBleSpec.PROV_CH4_PRESENT
        if (f.sdHealthy) pf = pf or GaiaBleSpec.PROV_SD_HEALTHY
        if (f.rtcSynced) pf = pf or GaiaBleSpec.PROV_RTC_SYNCED

        val gitSha = if (isOfficial) f.fwGitShaHex.toLongOrNull(16) ?: 0L else 0L
        val appSha = if (isOfficial) f.fwAppShaHex.toLongOrNull(16) ?: 0L else 0L
        val qa = if (isOfficial) f.qaFlags else (f.qaFlags or GaiaBleSpec.FLUX_QA_CUSTOM_FIRMWARE)

        putU16Le(out, 0, GaiaBleSpec.ADV_FRAME_MAGIC)
        out[2] = GaiaBleSpec.ADV_FRAME_VERSION.toByte()
        out[3] = pf.toByte()
        putU32Le(out, 4, f.nodeUid)
        putU32Le(out, 8, gitSha)
        putU32Le(out, 12, f.latestCycleSeq)
        putU16Le(out, 16, f.backlogCount)
        putU16Le(out, 18, f.rawL0Chunks)
        putI64Le(out, 20, f.tsStartUtc)
        putU16Le(out, 28, f.closureDurS)
        putU16Le(out, 30, f.nFitSamples)
        putU32Le(out, 32, appSha)
        putU16Le(out, 36, Math.round(f.co2DeltaPpm * 10.0).toInt())
        putU16Le(out, 38, Math.round(f.tDeltaC * 100.0).toInt())
        putU32Le(out, 40, Math.round(f.fco2LinUmolM2S * 10_000.0))
        putU32Le(out, 44, Math.round(f.fco2HmrUmolM2S * 10_000.0))
        putU16Le(out, 48, Math.round(f.fco2R2 * 10_000.0).toInt())
        putU16Le(out, 50, Math.round(f.fco2RmsePpm * 100.0).toInt())
        putU32Le(out, 52, Math.round(f.fch4DiffMgcM2D * 100.0))
        putU32Le(out, 56, Math.round(f.fch4EbullMgcM2D * 100.0))
        putU16Le(out, 60, Math.round(f.tMeanC * 100.0).toInt())
        putU16Le(out, 62, Math.round(f.rhMeanPct * 100.0).toInt())
        putU16Le(out, 64, Math.round(f.pMeanPa - 50_000.0).toInt())
        putU16Le(out, 66, f.vbatMv)
        out[68] = ((f.co2Grade.wireCode and 0x0F) or ((f.ch4Grade.wireCode and 0x0F) shl 4)).toByte()
        out[69] = ((f.ch4Regime.wireCode and 0x0F) or ((f.chamberModeCode and 0x0F) shl 4)).toByte()
        putU16Le(out, 70, qa)
        putU16Le(out, 72, f.volMl)
        putU16Le(out, 74, f.areaCm2)
        val crc = GaiaCrc.crc32Ieee(out, 0, 76)
        putU32Le(out, 76, crc)
        return out
    }

    /** Decode a 20-byte BLE 4.2 Legacy Beacon (CRC-16-CCITT checked). */
    fun decodeLegacyBeacon(bytes: ByteArray, offset: Int = 0): DecodeResult<GaiaLegacyBeaconV1> {
        if (offset < 0 || offset > bytes.size || bytes.size - offset < GaiaBleSpec.LEGACY_BEACON_BYTES) {
            return DecodeResult.Err(DecodeError.WRONG_LENGTH, "Expected 20 bytes")
        }
        val magic = u16Le(bytes, offset)
        val ver = bytes[offset + 2].toInt() and 0xFF
        if (magic != GaiaBleSpec.ADV_FRAME_MAGIC || ver != GaiaBleSpec.ADV_FRAME_VERSION) {
            return DecodeResult.Err(DecodeError.BAD_MAGIC_OR_VERSION, "bad legacy magic/ver")
        }
        val expected = GaiaCrc.crc16Ccitt(bytes, offset, 18)
        val wire = u16Le(bytes, offset + 18)
        if (expected != wire) {
            return DecodeResult.Err(DecodeError.CRC_MISMATCH, "legacy crc16 mismatch")
        }
        val prov = bytes[offset + 3].toInt() and 0xFF
        val dirty = (prov and GaiaBleSpec.PROV_FW_DIRTY) != 0
        val official = ((prov and GaiaBleSpec.PROV_CHANNEL_MASK) == GaiaBleSpec.PROV_CHANNEL_OFFICIAL) && !dirty
        return DecodeResult.Ok(
            GaiaLegacyBeaconV1(
                nodeUid = u32Le(bytes, offset + 4),
                fwChannelOfficial = official,
                fwDirty = dirty,
                latestCycleSeq = u32Le(bytes, offset + 8),
                backlogCount = u16Le(bytes, offset + 12),
                fco2LinUmolM2S = i16Le(bytes, offset + 14) / 100.0,
                qaFlags = u16Le(bytes, offset + 16),
                crc16 = wire
            )
        )
    }

    /** Decode read-only GATT Manifest characteristic (...0002). */
    fun decodeManifest(bytes: ByteArray): DecodeResult<GaiaManifest> {
        if (bytes.size < GaiaBleSpec.ADV_FRAME_BYTES + 3) {
            return DecodeResult.Err(DecodeError.WRONG_LENGTH, "Manifest too short: ${bytes.size}")
        }
        val frameRes = decodeExtendedFrame(bytes, 0)
        if (frameRes is DecodeResult.Err) return frameRes
        val pageCount = bytes[80].toInt() and 0xFF
        val rawCount = bytes[81].toInt() and 0xFF
        val vLen = (bytes[82].toInt() and 0xFF).coerceAtMost(bytes.size - 83)
        val ver = String(bytes, 83, vLen, Charsets.US_ASCII)
        return DecodeResult.Ok(GaiaManifest((frameRes as DecodeResult.Ok).value, pageCount, rawCount, ver))
    }

    /** Decode a read-only GATT Summary Page (1..6 x 80 B frames + 4 B page CRC-32). */
    fun decodeSummaryPage(bytes: ByteArray): DecodeResult<List<GaiaExtendedFrameV1>> {
        if (bytes.size < GaiaBleSpec.ADV_FRAME_BYTES + 4 || (bytes.size - 4) % GaiaBleSpec.ADV_FRAME_BYTES != 0) {
            return DecodeResult.Err(DecodeError.WRONG_LENGTH, "Bad summary page length: ${bytes.size}")
        }
        val payloadLen = bytes.size - 4
        val expected = GaiaCrc.crc32Ieee(bytes, 0, payloadLen)
        val wire = u32Le(bytes, payloadLen)
        if (expected != wire) {
            return DecodeResult.Err(DecodeError.CRC_MISMATCH, "Summary page CRC-32 mismatch")
        }
        val count = payloadLen / GaiaBleSpec.ADV_FRAME_BYTES
        val frames = ArrayList<GaiaExtendedFrameV1>(count)
        for (i in 0 until count) {
            when (val r = decodeExtendedFrame(bytes, i * GaiaBleSpec.ADV_FRAME_BYTES)) {
                is DecodeResult.Ok -> frames.add(r.value)
                is DecodeResult.Err -> return r
            }
        }
        return DecodeResult.Ok(frames)
    }

    /** Decode a read-only GATT Level-0 raw 5 s closure chunk (CRC-32 + physical bounds checked). */
    fun decodeRawL0Chunk(bytes: ByteArray): DecodeResult<Level0RawChunk> {
        if (bytes.size < GaiaBleSpec.RAW_L0_HEADER_BYTES + 4) {
            return DecodeResult.Err(DecodeError.WRONG_LENGTH, "Raw chunk too short: ${bytes.size}")
        }
        val cycleSeq = u32Le(bytes, 0)
        val chunkIdx = bytes[4].toInt() and 0xFF
        val totalChunks = bytes[5].toInt() and 0xFF
        val payloadLen = u16Le(bytes, 6)
        if (totalChunks !in 1..GaiaBleSpec.CHAR_RAW_L0_CHUNK_UUIDS.size || chunkIdx >= totalChunks) {
            return DecodeResult.Err(DecodeError.OUT_OF_PHYSICAL_BOUNDS, "Invalid chunkIdx=$chunkIdx total=$totalChunks")
        }
        if (payloadLen % GaiaBleSpec.RAW_L0_SAMPLE_BYTES != 0 ||
            bytes.size != GaiaBleSpec.RAW_L0_HEADER_BYTES + payloadLen + 4
        ) {
            return DecodeResult.Err(DecodeError.WRONG_LENGTH, "Chunk payloadLen=$payloadLen size=${bytes.size}")
        }
        val crcOff = GaiaBleSpec.RAW_L0_HEADER_BYTES + payloadLen
        val expected = GaiaCrc.crc32Ieee(bytes, 0, crcOff)
        val wire = u32Le(bytes, crcOff)
        if (expected != wire) {
            return DecodeResult.Err(DecodeError.CRC_MISMATCH, "Raw chunk CRC-32 mismatch")
        }
        val nSamples = payloadLen / GaiaBleSpec.RAW_L0_SAMPLE_BYTES
        val samples = ArrayList<Level0RawSample>(nSamples)
        for (i in 0 until nSamples) {
            val o = GaiaBleSpec.RAW_L0_HEADER_BYTES + i * GaiaBleSpec.RAW_L0_SAMPLE_BYTES
            val co2Wet = u16Le(bytes, o + 2) / 10.0
            val tempC = i16Le(bytes, o + 4) / 100.0
            val rhPct = u16Le(bytes, o + 6) / 100.0
            val pressPa = u16Le(bytes, o + 8) + 50_000.0
            if (co2Wet < 0.0 || co2Wet > 40_000.0 ||
                tempC < GaiaBleSpec.MIN_TEMP_C || tempC > GaiaBleSpec.MAX_TEMP_C ||
                rhPct < 0.0 || rhPct > 100.0 ||
                pressPa < GaiaBleSpec.MIN_PRESS_PA || pressPa > GaiaBleSpec.MAX_PRESS_PA
            ) {
                return DecodeResult.Err(DecodeError.OUT_OF_PHYSICAL_BOUNDS, "Raw sample #$i out of bounds")
            }
            val flags = bytes[o + 14].toInt() and 0xFF
            samples.add(
                Level0RawSample(
                    dtSeconds = u16Le(bytes, o) / 10.0,
                    co2WetPpm = co2Wet,
                    tempC = tempC,
                    rhPct = rhPct,
                    pressPa = pressPa,
                    tgsV0V = u16Le(bytes, o + 10) / 10_000.0,
                    tgsV1V = u16Le(bytes, o + 12) / 10_000.0,
                    lidClosed = (flags and 1) != 0,
                    ch4Valid = (flags and 2) != 0
                )
            )
        }
        return DecodeResult.Ok(Level0RawChunk(cycleSeq, chunkIdx, totalChunks, samples, wire))
    }

    /** Encode a read-only GATT Summary Page (for runtime mocking & tests). */
    fun encodeSummaryPage(frames: List<GaiaExtendedFrameV1>): ByteArray {
        val capped = frames.take(6)
        val out = ByteArray(capped.size * GaiaBleSpec.ADV_FRAME_BYTES + 4)
        capped.forEachIndexed { idx, f ->
            val enc = encodeExtendedFrame(f)
            System.arraycopy(enc, 0, out, idx * GaiaBleSpec.ADV_FRAME_BYTES, GaiaBleSpec.ADV_FRAME_BYTES)
        }
        val crc = GaiaCrc.crc32Ieee(out, 0, capped.size * GaiaBleSpec.ADV_FRAME_BYTES)
        putU32Le(out, capped.size * GaiaBleSpec.ADV_FRAME_BYTES, crc)
        return out
    }

    /** Encode a Level-0 raw chunk (for runtime mocking & tests). */
    fun encodeRawL0Chunk(cycleSeq: Long, chunkIndex: Int, totalChunks: Int, samples: List<Level0RawSample>): ByteArray {
        val capped = samples.take(31)
        val payloadLen = capped.size * GaiaBleSpec.RAW_L0_SAMPLE_BYTES
        val out = ByteArray(GaiaBleSpec.RAW_L0_HEADER_BYTES + payloadLen + 4)
        putU32Le(out, 0, cycleSeq)
        out[4] = chunkIndex.toByte()
        out[5] = totalChunks.toByte()
        putU16Le(out, 6, payloadLen)
        capped.forEachIndexed { i, s ->
            val o = GaiaBleSpec.RAW_L0_HEADER_BYTES + i * GaiaBleSpec.RAW_L0_SAMPLE_BYTES
            putU16Le(out, o, Math.round(s.dtSeconds * 10.0).toInt())
            putU16Le(out, o + 2, Math.round(s.co2WetPpm * 10.0).toInt())
            putU16Le(out, o + 4, Math.round(s.tempC * 100.0).toInt())
            putU16Le(out, o + 6, Math.round(s.rhPct * 100.0).toInt())
            putU16Le(out, o + 8, Math.round(s.pressPa - 50_000.0).toInt())
            putU16Le(out, o + 10, Math.round(s.tgsV0V * 10_000.0).toInt())
            putU16Le(out, o + 12, Math.round(s.tgsV1V * 10_000.0).toInt())
            out[o + 14] = ((if (s.lidClosed) 1 else 0) or (if (s.ch4Valid) 2 else 0)).toByte()
            out[o + 15] = 0
        }
        val crcOff = GaiaBleSpec.RAW_L0_HEADER_BYTES + payloadLen
        putU32Le(out, crcOff, GaiaCrc.crc32Ieee(out, 0, crcOff))
        return out
    }
}
