package org.gaiaobservatory.android.ble.mock

import org.gaiaobservatory.android.ble.protocol.Ch4Regime
import org.gaiaobservatory.android.ble.protocol.GaiaAdvDecoder
import org.gaiaobservatory.android.ble.protocol.GaiaBleSpec
import org.gaiaobservatory.android.ble.protocol.GaiaCrc
import org.gaiaobservatory.android.ble.protocol.GaiaExtendedFrameV1
import org.gaiaobservatory.android.ble.protocol.Level0RawSample
import org.gaiaobservatory.android.ble.protocol.QaGrade
import org.gaiaobservatory.android.ble.transport.BleFailureReason
import org.gaiaobservatory.android.ble.transport.BleScannerDriver
import org.gaiaobservatory.android.ble.transport.GaiaScanAdvertisement
import org.gaiaobservatory.android.ble.transport.PeripheralTransport
import org.gaiaobservatory.android.ble.transport.ScanStartConfig
import org.gaiaobservatory.android.ble.transport.TransactionResult
import java.util.UUID

/**
 * Bitgatt-inspired runtime mock BLE scanner & read-only GATT peripheral transport.
 * Powers BOTH deterministic JVM unit tests (fault injection: GATT 133, mid-transfer drop,
 * BT-off, corrupt CRC) AND the in-app "Try Demo Chamber" experience with zero hardware!
 */
class MockBleScannerDriver(
    var btEnabled: Boolean = true,
    var extAdvSupported: Boolean = true
) : BleScannerDriver {
    var activeCallback: ((GaiaScanAdvertisement) -> Unit)? = null
    var startCount: Int = 0
    var stopCount: Int = 0

    override fun isBluetoothEnabled(): Boolean = btEnabled
    override fun isExtendedAdvertisingSupported(): Boolean = extAdvSupported

    override fun startScan(config: ScanStartConfig, onResult: (GaiaScanAdvertisement) -> Unit): Boolean {
        startCount++
        activeCallback = onResult
        return true
    }

    override fun stopScan() {
        stopCount++
        activeCallback = null
    }

    fun emit(adv: GaiaScanAdvertisement) {
        activeCallback?.invoke(adv)
    }
}

class MockGattTransport(
    override val address: String,
    val characteristics: MutableMap<UUID, ByteArray> = linkedMapOf(),
    var failFirstConnectsWith133: Int = 0,
    var dropAfterReadCount: Int = Int.MAX_VALUE,
    var onBeforeReadHook: ((UUID) -> Unit)? = null
) : PeripheralTransport {
    var connectAttempts: Int = 0
    var closeCount: Int = 0
    var readCount: Int = 0
    var mtuRequested: Int? = null
    val readOrder: MutableList<UUID> = mutableListOf()

    override suspend fun connectLe(): TransactionResult<Unit> {
        connectAttempts++
        if (failFirstConnectsWith133 > 0) {
            failFirstConnectsWith133--
            return TransactionResult.Failure(BleFailureReason.GATT_133_RADIO_BUSY, 133, "Simulated GATT 133")
        }
        return TransactionResult.Success(Unit)
    }

    override suspend fun requestMtu(mtu: Int): TransactionResult<Int> {
        mtuRequested = mtu
        return TransactionResult.Success(mtu)
    }

    override suspend fun discoverServices(requiredServiceUuid: UUID): TransactionResult<Set<UUID>> {
        return if (requiredServiceUuid == GaiaBleSpec.SERVICE_UUID && characteristics.isNotEmpty()) {
            TransactionResult.Success(characteristics.keys.toSet())
        } else {
            TransactionResult.Failure(BleFailureReason.SERVICE_NOT_FOUND)
        }
    }

    override suspend fun readCharacteristic(serviceUuid: UUID, characteristicUuid: UUID): TransactionResult<ByteArray> {
        onBeforeReadHook?.invoke(characteristicUuid)
        readCount++
        readOrder.add(characteristicUuid)
        if (readCount > dropAfterReadCount) {
            return TransactionResult.Failure(BleFailureReason.CONNECTION_DROPPED, 8, "Simulated link supervision timeout")
        }
        val bytes = characteristics[characteristicUuid]
            ?: return TransactionResult.Failure(BleFailureReason.CHARACTERISTIC_NOT_FOUND)
        return TransactionResult.Success(bytes.copyOf())
    }

    override suspend fun disconnectAndClose(): TransactionResult<Unit> {
        closeCount++
        return TransactionResult.Success(Unit)
    }

    override fun forceCloseImmediate() {
        closeCount++
    }
}

object MockChamberScenarios {

    fun buildExtAdvRecord(frame: GaiaExtendedFrameV1): ByteArray {
        val encoded = GaiaAdvDecoder.encodeExtendedFrame(frame)
        val name = frame.stationId.toByteArray(Charsets.US_ASCII)
        val out = ByteArray(3 + 2 + name.size + 2 + 16 + encoded.size)
        var p = 0
        out[p++] = 0x02; out[p++] = 0x01; out[p++] = 0x06
        out[p++] = (1 + name.size).toByte(); out[p++] = 0x09
        System.arraycopy(name, 0, out, p, name.size); p += name.size
        out[p++] = (1 + 16 + encoded.size).toByte(); out[p++] = 0x21
        System.arraycopy(GaiaBleSpec.SERVICE_UUID_128_LE, 0, out, p, 16); p += 16
        System.arraycopy(encoded, 0, out, p, encoded.size)
        return out
    }

    fun buildLegacyScanRspRecord(frame: GaiaExtendedFrameV1): ByteArray {
        val leg = ByteArray(20)
        leg[0] = (GaiaBleSpec.ADV_FRAME_MAGIC and 0xFF).toByte()
        leg[1] = ((GaiaBleSpec.ADV_FRAME_MAGIC ushr 8) and 0xFF).toByte()
        leg[2] = GaiaBleSpec.ADV_FRAME_VERSION.toByte()
        leg[3] = if (frame.fwChannelOfficial && !frame.fwDirty) 0xF0.toByte() else 0xEF.toByte()
        for (i in 0 until 4) leg[4 + i] = ((frame.nodeUid ushr (8 * i)) and 0xFFL).toByte()
        for (i in 0 until 4) leg[8 + i] = ((frame.latestCycleSeq ushr (8 * i)) and 0xFFL).toByte()
        leg[12] = (frame.backlogCount and 0xFF).toByte()
        leg[13] = ((frame.backlogCount ushr 8) and 0xFF).toByte()
        val fco2e2 = Math.round(frame.fco2LinUmolM2S * 100.0).toInt()
        leg[14] = (fco2e2 and 0xFF).toByte()
        leg[15] = ((fco2e2 ushr 8) and 0xFF).toByte()
        leg[16] = (frame.qaFlags and 0xFF).toByte()
        leg[17] = ((frame.qaFlags ushr 8) and 0xFF).toByte()
        val crc16 = GaiaCrc.crc16Ccitt(leg, 0, 18)
        leg[18] = (crc16 and 0xFF).toByte()
        leg[19] = ((crc16 ushr 8) and 0xFF).toByte()
        val out = ByteArray(24)
        out[0] = 23; out[1] = 0x16; out[2] = 0x1A; out[3] = 0x6A
        System.arraycopy(leg, 0, out, 4, 20)
        return out
    }

    fun buildManifestBytes(latest: GaiaExtendedFrameV1, pages: Int, rawChunks: Int, fwVer: String = "1.0.0"): ByteArray {
        val f = GaiaAdvDecoder.encodeExtendedFrame(latest)
        val v = fwVer.toByteArray(Charsets.US_ASCII)
        val out = ByteArray(f.size + 3 + v.size)
        System.arraycopy(f, 0, out, 0, f.size)
        out[80] = pages.toByte()
        out[81] = rawChunks.toByte()
        out[82] = v.size.toByte()
        System.arraycopy(v, 0, out, 83, v.size)
        return out
    }

    /** Realistic simulated Coyote Hills Freshwater Marsh chamber with 12 historical closures + 4 Level-0 raw chunks! */
    fun createDemoMarshChamber(
        address: String = "FA:KE:6A:1A:C3:D4",
        nodeUid: Long = 0xA1B2C3D4L,
        isOfficial: Boolean = true
    ): Pair<GaiaScanAdvertisement, MockGattTransport> {
        val baseEpoch = 1_797_724_800L
        val history = (1..12).map { idx ->
            val ebull = (idx == 4 || idx == 9 || idx == 12)
            GaiaExtendedFrameV1(
                nodeUid = nodeUid,
                fwChannelOfficial = isOfficial,
                fwDirty = !isOfficial,
                slsaReproBuild = isOfficial,
                ch4Present = true,
                sdHealthy = true,
                rtcSynced = true,
                fwGitShaHex = if (isOfficial) "d72d9500" else "custom",
                fwAppShaHex = "11223344",
                latestCycleSeq = 30L + idx,
                backlogCount = 12,
                rawL0Chunks = 4,
                tsStartUtc = baseEpoch + idx * 1800L,
                closureDurS = 540,
                nFitSamples = 96,
                co2DeltaPpm = 115.0 + idx * 4.5,
                tDeltaC = 0.62,
                fco2LinUmolM2S = 3.45 + idx * 0.11,
                fco2HmrUmolM2S = 3.72 + idx * 0.12,
                fco2R2 = 0.993,
                fco2RmsePpm = 1.65,
                fch4DiffMgcM2D = 38.0 + idx * 1.8,
                fch4EbullMgcM2D = if (ebull) 134.5 else 0.0,
                tMeanC = 18.6 + (idx % 4) * 0.4,
                rhMeanPct = 83.5,
                pMeanPa = 101_325.0,
                vbatMv = 13_020,
                co2Grade = QaGrade.GRADE_A,
                ch4Grade = if (ebull) QaGrade.EBULLITION_EVENT else QaGrade.GRADE_A,
                ch4Regime = if (ebull) Ch4Regime.EBULLITIVE else Ch4Regime.DIFFUSIVE,
                chamberModeCode = 1,
                qaFlags = (if (ebull) GaiaBleSpec.FLUX_QA_EBULLITION else 0) or
                    (if (!isOfficial) GaiaBleSpec.FLUX_QA_CUSTOM_FIRMWARE else 0),
                volMl = 6300,
                areaCm2 = 314,
                payloadCrc32 = 0L
            )
        }
        val latest = history.last()
        val p0 = GaiaAdvDecoder.encodeSummaryPage(history.reversed().subList(0, 6))
        val p1 = GaiaAdvDecoder.encodeSummaryPage(history.reversed().subList(6, 12))
        val rawSamples = (0 until 100).map { i ->
            Level0RawSample(
                dtSeconds = i * 5.0,
                co2WetPpm = 425.0 + i * 1.45,
                tempC = 19.2,
                rhPct = 84.0,
                pressPa = 101_325.0,
                tgsV0V = 0.61 + i * 0.0008,
                tgsV1V = 2.50,
                lidClosed = true,
                ch4Valid = true
            )
        }
        val transport = MockGattTransport(address).apply {
            characteristics[GaiaBleSpec.CHAR_MANIFEST_UUID] = buildManifestBytes(latest, pages = 2, rawChunks = 4)
            characteristics[GaiaBleSpec.CHAR_SUMMARY_PAGE_UUIDS[0]] = p0
            characteristics[GaiaBleSpec.CHAR_SUMMARY_PAGE_UUIDS[1]] = p1
            for (c in 0 until 4) {
                val slice = rawSamples.subList(c * 31, minOf((c + 1) * 31, rawSamples.size))
                characteristics[GaiaBleSpec.CHAR_RAW_L0_CHUNK_UUIDS[c]] =
                    GaiaAdvDecoder.encodeRawL0Chunk(latest.latestCycleSeq, c, 4, slice)
            }
        }
        val adv = GaiaScanAdvertisement(
            address = address,
            deviceName = latest.stationId,
            rssiDbm = -61,
            isLegacy = false,
            primaryPhy = 1,
            secondaryPhy = 1,
            rawScanRecordCopy = buildExtAdvRecord(latest),
            observedAtMs = System.currentTimeMillis()
        )
        return adv to transport
    }
}
