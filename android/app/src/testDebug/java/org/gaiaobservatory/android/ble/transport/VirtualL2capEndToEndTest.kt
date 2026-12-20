package org.gaiaobservatory.android.ble.transport

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.gaiaobservatory.android.ble.protocol.GaiaBleSpec
import org.gaiaobservatory.android.ble.sync.ChamberSyncStatus
import org.gaiaobservatory.android.ble.sync.FieldSyncCoordinator
import org.gaiaobservatory.android.ble.sync.InMemoryFluxMuleStore
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.Socket

/**
 * Live end-to-end integration test driving our real Kotlin BLE 5.0 Extended Advertising
 * + Bluetooth Core Spec 5.3 L2CAP (CID 0x0004) + ATT/GATT Client over TCP against the
 * running C++17 Virtual Adafruit ESP32-S3 board (`gaia_virtual_esp32s3` on 127.0.0.1:9400).
 */
class VirtualL2capEndToEndTest {

    private fun sendControl(cmd: String): String =
        Socket("127.0.0.1", 9401).use { s ->
            s.soTimeout = 2_000
            s.getOutputStream().write("$cmd\n".toByteArray())
            s.getOutputStream().flush()
            BufferedReader(InputStreamReader(s.getInputStream())).readLine() ?: ""
        }

    @Test
    fun liveVirtualEsp32S3DiscoveryConnectGattPullAndReadOnlySecurity() = runBlocking {
        assumeTrue("Virtual ESP32-S3 daemon not running on :9400", VirtualBleL2capConfig.isVirtualBridgeReachable())
        sendControl("FAULT CLEAR")
        sendControl("MODE EXT50")

        val store = InMemoryFluxMuleStore()
        val strategy = BleQuirkStrategy(connectGatt133MaxRetries = 1, gatt133RetryBackoffMs = 100L)
        val scanner = BleScannerController(VirtualL2capScannerDriver(), strategy)
        val mgr = BleConnectionManager(strategy, Dispatchers.IO) { addr -> VirtualL2capGattTransport(addr) }
        val coord = FieldSyncCoordinator(store, mgr)

        // 1) Passive BLE 5.0 Extended Advertising Discovery over TCP :9400 (0 s connect!)
        val scanState = scanner.startScanning()
        assertTrue("Expected Scanning, got $scanState", scanState is ScanState.Scanning && scanState.extendedAdvActive)
        val adv = withTimeout(5_000L) { scanner.advertisements.first() }
        scanner.stopScanning()

        assertTrue("Valid 80 B ExtAdv frame should ingest", coord.onAdvertisementObserved(adv))
        val stationId = coord.chambers.value.keys.first()
        assertEquals("GAIA-FC-C3D4", stationId)
        assertEquals(1, store.getAllClosures().size)

        // 2) Full Read-Only L2CAP/ATT GATT Sync (MTU 517 + Service/Char Discovery + 12 closures + 4 Level-0 raw chunks)
        val syncRes = coord.pullHistoryReadOnly(stationId, includeLevel0Raw = true)
        assertTrue("Expected SyncComplete, got $syncRes", syncRes is ChamberSyncStatus.SyncComplete)
        assertTrue("Should pull >= 12 closures", store.getClosuresForStation(stationId).size >= 12)
        val latestSeq = store.lastSyncedSeq(stationId)!!
        assertEquals("Should pull all 4 Level-0 raw chunks", 4, store.getRawChunks(stationId, latestSeq).size)

        // 3) Security Proof over Live L2CAP CID 0x0004: ATT_WRITE_REQ MUST return 0x03 WRITE_NOT_PERMITTED!
        val secTransport = VirtualL2capGattTransport(adv.address)
        try {
            assertTrue(secTransport.connectLe() is TransactionResult.Success)
            assertTrue(secTransport.discoverServices(GaiaBleSpec.SERVICE_UUID) is TransactionResult.Success)
            val attErr = secTransport.probeWriteRejected(GaiaBleSpec.CHAR_MANIFEST_UUID)
            assertEquals("Virtual ESP32-S3 MUST reject writes with ATT 0x03", 0x03, attErr)
        } finally {
            secTransport.disconnectAndClose()
        }

        // 4) Fault Injection over Live TCP: Transient GATT 133 -> automatic close + single backoff retry succeeds!
        sendControl("FAULT GATT133 1")
        val retryRes = coord.pullHistoryReadOnly(stationId, includeLevel0Raw = false)
        assertTrue("Expected GATT 133 auto-recovery, got $retryRes", retryRes is ChamberSyncStatus.SyncComplete)

        val ctrlStatus = sendControl("STATUS")
        assertTrue("Virtual ESP32-S3 should log real ATT PDUs served: $ctrlStatus", ctrlStatus.contains("att_pdus="))
    }
}
