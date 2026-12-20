package org.gaiaobservatory.android.ble.sync

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.runTest
import org.gaiaobservatory.android.ble.mock.MockChamberScenarios
import org.gaiaobservatory.android.ble.mock.MockGattTransport
import org.gaiaobservatory.android.ble.protocol.GaiaBleSpec
import org.gaiaobservatory.android.ble.transport.BleConnectionManager
import org.gaiaobservatory.android.ble.transport.BleQuirkStrategy
import org.gaiaobservatory.android.ble.transport.GaiaScanAdvertisement
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

@OptIn(ExperimentalCoroutinesApi::class)
class FieldSyncAndUploadTest {

    @Test
    fun scenario1_BroadcastFirstZeroConnectAndDeduplication() = runTest {
        val dispatcher = StandardTestDispatcher(testScheduler)
        val store = InMemoryFluxMuleStore()
        val (adv, mockTransport) = MockChamberScenarios.createDemoMarshChamber()
        val mgr = BleConnectionManager(BleQuirkStrategy(), dispatcher) { mockTransport }
        val coord = FieldSyncCoordinator(store, mgr)

        // First Extended Adv captures latest closure with ZERO GATT connection!
        assertTrue(coord.onAdvertisementObserved(adv))
        assertEquals(0, mockTransport.connectAttempts)
        assertEquals(1, store.getAllClosures().size)
        // Duplicate broadcast of same (stationId, seq) deduplicates cleanly
        assertTrue(coord.onAdvertisementObserved(adv))
        assertEquals(1, store.getAllClosures().size)
    }

    @Test
    fun scenario2And3_LegacyBeaconAndFull12ClosureBacklogPlusLevel0Pull() = runTest {
        val dispatcher = StandardTestDispatcher(testScheduler)
        val store = InMemoryFluxMuleStore()
        val (extAdv, mockTransport) = MockChamberScenarios.createDemoMarshChamber()
        val mgr = BleConnectionManager(BleQuirkStrategy(), dispatcher) { mockTransport }
        val coord = FieldSyncCoordinator(store, mgr)

        // Start from a legacy BLE 4.2 beacon (20 B SCAN_RSP)
        val frame = (org.gaiaobservatory.android.ble.protocol.GaiaAdvDecoder.decodeExtendedFrame(
            org.gaiaobservatory.android.ble.protocol.GaiaAdvDecoder.extractExtAdvServiceData(extAdv.rawScanRecordCopy)!!
        ) as org.gaiaobservatory.android.ble.protocol.DecodeResult.Ok).value
        val legAdv = extAdv.copy(
            isLegacy = true,
            rawScanRecordCopy = MockChamberScenarios.buildLegacyScanRspRecord(frame)
        )
        assertTrue(coord.onAdvertisementObserved(legAdv))
        assertTrue(coord.chambers.value[frame.stationId]!!.syncStatus is ChamberSyncStatus.HistoryWaiting)

        // Pull all 12 historical closures + 4 Level-0 raw chunks in 1 read-only GATT session!
        val result = coord.pullHistoryReadOnly(frame.stationId, includeLevel0Raw = true)
        assertTrue("Expected SyncComplete, got $result", result is ChamberSyncStatus.SyncComplete)
        assertEquals(12, store.getClosuresForStation(frame.stationId).size)
        assertEquals(4, store.getRawChunks(frame.stationId, frame.latestCycleSeq).size)
        assertTrue("gatt.close() called after session", mockTransport.closeCount >= 1)
    }

    @Test
    fun scenario4_Gatt133TransientErrorClosesAndRecoversOnSingleRetry() = runTest {
        val dispatcher = StandardTestDispatcher(testScheduler)
        val store = InMemoryFluxMuleStore()
        val (adv, mockTransport) = MockChamberScenarios.createDemoMarshChamber()
        mockTransport.failFirstConnectsWith133 = 1 // First connect fails with Android GATT 133!
        val mgr = BleConnectionManager(BleQuirkStrategy(connectGatt133MaxRetries = 1, gatt133RetryBackoffMs = 50L), dispatcher) { mockTransport }
        val coord = FieldSyncCoordinator(store, mgr)

        coord.onAdvertisementObserved(adv)
        val status = coord.pullHistoryReadOnly(adv.deviceName!!, includeLevel0Raw = false)
        assertTrue("Expected recovery on retry, got $status", status is ChamberSyncStatus.SyncComplete)
        assertEquals(2, mockTransport.connectAttempts)
        assertTrue("Must close gatt on 133 before retry", mockTransport.closeCount >= 2)
    }

    @Test
    fun scenario5_MidTransferDropCommitsPartialAndResumesWithoutRefetching() = runTest {
        val dispatcher = StandardTestDispatcher(testScheduler)
        val store = InMemoryFluxMuleStore()
        val (adv, mockTransport) = MockChamberScenarios.createDemoMarshChamber()
        // Allow Manifest + 2 summary pages + 2 raw chunks (5 reads), then drop link on raw chunk #2!
        mockTransport.dropAfterReadCount = 5
        val mgr = BleConnectionManager(BleQuirkStrategy(), dispatcher) { mockTransport }
        val coord = FieldSyncCoordinator(store, mgr)
        val stationId = adv.deviceName!!

        coord.onAdvertisementObserved(adv)
        val partial = coord.pullHistoryReadOnly(stationId, includeLevel0Raw = true)
        assertTrue("Expected PartialResumable, got $partial", partial is ChamberSyncStatus.PartialResumable)
        assertEquals(2, store.getRawChunks(stationId, 42L).size)

        // Walk closer -> link restored -> resume skips already-saved chunks 0 & 1!
        mockTransport.dropAfterReadCount = Int.MAX_VALUE
        mockTransport.readOrder.clear()
        val resumed = coord.pullHistoryReadOnly(stationId, includeLevel0Raw = true)
        assertTrue("Expected SyncComplete on resume, got $resumed", resumed is ChamberSyncStatus.SyncComplete)
        assertEquals(4, store.getRawChunks(stationId, 42L).size)
        assertFalse("Should not re-read raw chunk 0", GaiaBleSpec.CHAR_RAW_L0_CHUNK_UUIDS[0] in mockTransport.readOrder)
        assertTrue("Should read missing raw chunk 2", GaiaBleSpec.CHAR_RAW_L0_CHUNK_UUIDS[2] in mockTransport.readOrder)
        assertTrue("Should read missing raw chunk 3", GaiaBleSpec.CHAR_RAW_L0_CHUNK_UUIDS[3] in mockTransport.readOrder)
    }

    @Test
    fun scenario5b_MidSummaryPageDropResumesAndFetchesAll12Closures() = runTest {
        val dispatcher = StandardTestDispatcher(testScheduler)
        val store = InMemoryFluxMuleStore()
        val (adv, mockTransport) = MockChamberScenarios.createDemoMarshChamber()
        // Allow Manifest + Page 0 (2 reads), then drop on Page 1!
        mockTransport.dropAfterReadCount = 2
        val mgr = BleConnectionManager(BleQuirkStrategy(), dispatcher) { mockTransport }
        val coord = FieldSyncCoordinator(store, mgr)
        val stationId = adv.deviceName!!

        coord.onAdvertisementObserved(adv)
        val partial = coord.pullHistoryReadOnly(stationId, includeLevel0Raw = true)
        assertTrue("Expected PartialResumable, got $partial", partial is ChamberSyncStatus.PartialResumable)
        val pr = partial as ChamberSyncStatus.PartialResumable
        assertEquals(6, pr.saved)
        assertEquals(6, pr.remaining)
        assertEquals(6, store.getClosuresForStation(stationId).size)

        // Restore link and resume: must NOT stop after Page 0 — must fetch Page 1 for all 12!
        mockTransport.dropAfterReadCount = Int.MAX_VALUE
        val resumed = coord.pullHistoryReadOnly(stationId, includeLevel0Raw = true)
        assertTrue("Expected SyncComplete, got $resumed", resumed is ChamberSyncStatus.SyncComplete)
        assertEquals(12, (resumed as ChamberSyncStatus.SyncComplete).savedCount)
        assertEquals(12, store.getClosuresForStation(stationId).size)
        assertEquals(4, store.getRawChunks(stationId, 42L).size)
    }

    @Test
    fun scenario6And7_BtOffMidTransferCancelsCleanlyAndCorruptFloodRejected() = runTest {
        val dispatcher = StandardTestDispatcher(testScheduler)
        val store = InMemoryFluxMuleStore()
        val (adv, mockTransport) = MockChamberScenarios.createDemoMarshChamber()
        val mgr = BleConnectionManager(BleQuirkStrategy(), dispatcher) { mockTransport }
        val coord = FieldSyncCoordinator(store, mgr)

        // Corrupt advertisement flood -> rejected cleanly, store untouched!
        val corruptBytes = adv.rawScanRecordCopy.copyOf().apply { this[size - 5] = (this[size - 5].toInt() xor 0xFF).toByte() }
        assertFalse(coord.onAdvertisementObserved(adv.copy(rawScanRecordCopy = corruptBytes)))
        assertEquals(0, store.getAllClosures().size)
        assertEquals(1, coord.rejectedFrameCount.value)

        // Valid adv, then BT turns OFF mid-transfer -> cancels cleanly & releases gatt.close()
        coord.onAdvertisementObserved(adv)
        mockTransport.onBeforeReadHook = { uuid ->
            if (uuid == GaiaBleSpec.CHAR_SUMMARY_PAGE_UUIDS[0]) {
                mgr.onBluetoothStateChanged(false)
            }
        }
        val res = coord.pullHistoryReadOnly(adv.deviceName!!, includeLevel0Raw = false)
        assertTrue("Expected PartialResumable on BT off, got $res", res is ChamberSyncStatus.PartialResumable)
        assertTrue(mockTransport.closeCount >= 1)
    }

    @Test
    fun uploadQueueManagerExponentialBackoffAndIdempotentRetry() = runTest {
        val store = InMemoryFluxMuleStore()
        val (adv, mockTransport) = MockChamberScenarios.createDemoMarshChamber()
        val mgr = BleConnectionManager(BleQuirkStrategy(), StandardTestDispatcher(testScheduler)) { mockTransport }
        val coord = FieldSyncCoordinator(store, mgr)
        coord.onAdvertisementObserved(adv)

        var nextHttp = 503
        val queueMgr = UploadQueueManager(store, object : TelemetryUploader {
            override suspend fun uploadBatchCsv(csvPayload: String): Int = nextHttp
        })

        // 503 keeps pending & backs off 5s, then 10s
        val r1 = queueMgr.flushPending { "csv" }
        assertEquals(0, r1.uploadedCount)
        assertEquals(1, r1.remainingCount)
        assertEquals(5L, r1.nextRetryBackoffSec)
        val r2 = queueMgr.flushPending { "csv" }
        assertEquals(10L, r2.nextRetryBackoffSec)

        // 200 marks UPLOADED and resets backoff
        nextHttp = 200
        val r3 = queueMgr.flushPending { "csv" }
        assertEquals(1, r3.uploadedCount)
        assertEquals(0, r3.remainingCount)
        assertEquals(0L, r3.nextRetryBackoffSec)
        assertTrue(store.getPendingUploads().isEmpty())
    }

    /** Enforces clean 3-tier architecture: zero android.* imports in ble/protocol and ble/sync. */
    @Test
    fun architectureBoundary_ProtocolAndSyncHaveZeroAndroidImports() {
        val roots = listOf(
            File("src/main/java/org/gaiaobservatory/android/ble/protocol"),
            File("src/main/java/org/gaiaobservatory/android/ble/sync")
        )
        roots.forEach { dir ->
            assertTrue("Missing source dir: ${dir.absolutePath}", dir.exists())
            dir.walkTopDown().filter { it.extension == "kt" }.forEach { f ->
                val text = f.readText()
                assertFalse("Forbidden android.* import in ${f.name}", text.contains("import android."))
            }
        }
    }
}
