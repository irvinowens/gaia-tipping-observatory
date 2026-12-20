package org.gaiaobservatory.android.ble.transport

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.runTest
import org.gaiaobservatory.android.ble.mock.MockBleScannerDriver
import org.gaiaobservatory.android.ble.mock.MockGattTransport
import org.gaiaobservatory.android.ble.protocol.GaiaBleSpec
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.UUID
import java.util.concurrent.atomic.AtomicInteger

private class FakeMonotonicClock(var elapsedMs: Long = 1000L, var wallMs: Long = 1_797_724_800_000L) : MonotonicClock {
    override fun elapsedRealtimeMs(): Long = elapsedMs
    override fun currentTimeMillis(): Long = wallMs
}

@OptIn(ExperimentalCoroutinesApi::class)
class BitgattTransportTest {

    @Test
    fun stateMachineEnforcesStrictReadOnlyLifecycleAndBtOff() {
        val sm = GattStateMachine()
        assertEquals(GattState.DISCONNECTED, sm.current)
        // Illegal jump directly to READING_CHARACTERISTIC must be rejected
        assertFalse(sm.transitionTo(GattState.READING_CHARACTERISTIC))
        assertTrue(sm.transitionTo(GattState.CONNECTING))
        assertTrue(sm.transitionTo(GattState.CONNECTED))
        assertTrue(sm.transitionTo(GattState.REQUESTING_MTU))
        assertTrue(sm.transitionTo(GattState.CONNECTED))
        assertTrue(sm.transitionTo(GattState.DISCOVERING_SERVICES))
        assertTrue(sm.transitionTo(GattState.IDLE))
        assertTrue(sm.transitionTo(GattState.READING_CHARACTERISTIC))
        assertTrue(sm.transitionTo(GattState.IDLE))
        // BT_OFF reachable from any state and blocks further transitions until reset
        sm.forceBtOff()
        assertEquals(GattState.BT_OFF, sm.current)
        assertFalse(sm.transitionTo(GattState.CONNECTING))
        sm.resetAfterBtOn()
        assertEquals(GattState.DISCONNECTED, sm.current)
    }

    @Test
    fun peripheralQueueSerializesConcurrentReadsAndGuaranteesGattClose() = runTest {
        val dispatcher = StandardTestDispatcher(testScheduler)
        val inFlight = AtomicInteger(0)
        val maxObservedConcurrency = AtomicInteger(0)

        val charUuid = GaiaBleSpec.CHAR_MANIFEST_UUID
        val baseTransport = object : PeripheralTransport {
            override val address = "AA:BB:CC:DD:EE:01"
            var closeCalls = 0
            override suspend fun connectLe() = TransactionResult.Success(Unit)
            override suspend fun requestMtu(mtu: Int) = TransactionResult.Success(mtu)
            override suspend fun discoverServices(requiredServiceUuid: UUID) = TransactionResult.Success(setOf(charUuid))
            override suspend fun readCharacteristic(serviceUuid: UUID, characteristicUuid: UUID): TransactionResult<ByteArray> {
                val cur = inFlight.incrementAndGet()
                maxObservedConcurrency.updateAndGet { maxOf(it, cur) }
                delay(50)
                inFlight.decrementAndGet()
                return TransactionResult.Success(byteArrayOf(1, 2, 3))
            }
            override suspend fun disconnectAndClose(): TransactionResult<Unit> {
                closeCalls++
                return TransactionResult.Success(Unit)
            }
            override fun forceCloseImmediate() {
                closeCalls++
            }
        }

        val queue = PeripheralConnectionQueue(baseTransport, BleQuirkStrategy(), dispatcher)
        assertTrue(queue.runTx(ConnectTransaction()) is TransactionResult.Success)
        assertTrue(queue.runTx(DiscoverServicesTransaction(GaiaBleSpec.SERVICE_UUID)) is TransactionResult.Success)

        // Launch 5 concurrent read transactions; Bitgatt queue MUST keep max concurrency == 1!
        val results = (1..5).map {
            async(dispatcher) { queue.runTx(ReadCharacteristicTransaction(GaiaBleSpec.SERVICE_UUID, charUuid)) }
        }.awaitAll()
        assertTrue(results.all { it is TransactionResult.Success })
        assertEquals(1, maxObservedConcurrency.get())

        // Composite session with mid-sequence failure MUST still invoke gatt.close()
        val failTransport = MockGattTransport("AA:BB:CC:DD:EE:02", dropAfterReadCount = 0)
        failTransport.characteristics[charUuid] = byteArrayOf(9, 9)
        val failQueue = PeripheralConnectionQueue(failTransport, BleQuirkStrategy(), dispatcher)
        failQueue.runCompositeSession { runChild ->
            runChild(ConnectTransaction())
            runChild(DiscoverServicesTransaction(GaiaBleSpec.SERVICE_UUID))
            val r = runChild(ReadCharacteristicTransaction(GaiaBleSpec.SERVICE_UUID, charUuid))
            assertTrue(r is TransactionResult.Failure)
        }
        assertTrue("gatt.close() must always run in finally", failTransport.closeCount >= 1)
        assertEquals(GattState.CLOSED, failQueue.stateMachine.current)
    }

    @Test
    fun scannerEnforces4StartsPer30sThrottleAndExtAdvFallbackAndDeepCopy() = runTest {
        val clock = FakeMonotonicClock(elapsedMs = 10_000L)
        val driver = MockBleScannerDriver(btEnabled = true, extAdvSupported = true)
        val controller = BleScannerController(driver, BleQuirkStrategy(), clock)

        // 4 starts within 30 s succeed
        repeat(4) {
            val s = controller.startScanning()
            assertTrue(s is ScanState.Scanning && s.extendedAdvActive)
            controller.stopScanning()
            clock.elapsedMs += 2_000L
        }
        // 5th start within 30 s MUST throttle cleanly instead of triggering Android's silent failure!
        val throttled = controller.startScanning()
        assertTrue("Expected Throttled, got $throttled", throttled is ScanState.Throttled)

        // Advance past 30 s window -> recovers cleanly
        clock.elapsedMs += 31_000L
        assertTrue(controller.startScanning() is ScanState.Scanning)

        // Verify deep-copy off callback thread: mutating source array MUST NOT corrupt emitted adv
        var received: GaiaScanAdvertisement? = null
        val job = launch { controller.advertisements.collect { received = it } }
        testScheduler.advanceUntilIdle()
        val mutableBuf = byteArrayOf(0x01, 0x02, 0x03, 0x04)
        driver.emit(GaiaScanAdvertisement("11:22:33:44:55:66", "GAIA-FC", -60, false, 1, 1, mutableBuf, 100L))
        mutableBuf[0] = 0x7F
        testScheduler.advanceUntilIdle()
        assertEquals(0x01.toByte(), received!!.rawScanRecordCopy[0])
        job.cancel()

        // Budget phone without BLE 5.0 Extended Advertising automatically falls back to Legacy 4.2
        val legDriver = MockBleScannerDriver(btEnabled = true, extAdvSupported = false)
        val legCtrl = BleScannerController(legDriver, BleQuirkStrategy(), clock)
        val legState = legCtrl.startScanning()
        assertTrue(legState is ScanState.Scanning && !legState.extendedAdvActive)
        assertFalse(legCtrl.lastUsedConfig!!.requestExtendedAdvertising)
    }

    @Test
    fun strategyProviderRoutesOemAndAndroid14QuirksCleanly() {
        val api35 = BleStrategyProvider.provide(DeviceProfile("Google", "google", "Pixel 9", "tensor", 35))
        assertEquals(MtuRequestPolicy.USE_SYSTEM_AUTO_517, api35.mtuRequestPolicy)
        assertFalse(api35.useSoftwareUuidFiltering)
        assertEquals(0L, api35.postConnectDelayMs)

        val mtk = BleStrategyProvider.provide(DeviceProfile("TECNO", "tecno", "Spark 10", "mt6765", 33))
        assertTrue(mtk.useSoftwareUuidFiltering)
        assertEquals(200L, mtk.postConnectDelayMs)
        assertEquals(MtuRequestPolicy.REQUEST_247, mtk.mtuRequestPolicy)

        val samsungOld = BleStrategyProvider.provide(DeviceProfile("samsung", "samsung", "SM-G973U", "qcom", 29))
        assertEquals(150L, samsungOld.postConnectDelayMs)
    }
}
