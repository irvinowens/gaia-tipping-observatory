package org.gaiaobservatory.android.ble.transport

import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow

data class GaiaScanAdvertisement(
    val address: String,
    val deviceName: String?,
    val rssiDbm: Int,
    val isLegacy: Boolean,
    val primaryPhy: Int,
    val secondaryPhy: Int,
    val rawScanRecordCopy: ByteArray,
    val observedAtMs: Long
)

data class ScanStartConfig(
    val requestExtendedAdvertising: Boolean,
    val useSoftwareUuidFiltering: Boolean
)

interface BleScannerDriver {
    fun isBluetoothEnabled(): Boolean
    fun isExtendedAdvertisingSupported(): Boolean
    fun startScan(config: ScanStartConfig, onResult: (GaiaScanAdvertisement) -> Unit): Boolean
    fun stopScan()
}

sealed interface ScanState {
    data object Idle : ScanState
    data class Scanning(val extendedAdvActive: Boolean) : ScanState
    data class Throttled(val retryAfterMs: Long) : ScanState
    data object BluetoothOff : ScanState
    data class Error(val message: String) : ScanState
}

/**
 * Shared BLE Scanner resource manager with Android 5-starts-per-30s throttle protection
 * (capped cleanly at 4 starts per 30 s) and automatic BLE 5.0 Extended Adv -> BLE 4.2 Legacy fallback.
 */
class BleScannerController(
    private val driver: BleScannerDriver,
    private val strategy: BleQuirkStrategy,
    private val clock: MonotonicClock = SystemMonotonicClock
) {
    companion object {
        const val MAX_STARTS_PER_WINDOW: Int = 4       // 1-slot buffer below Android's silent 5/30s cutoff
        const val THROTTLE_WINDOW_MS: Long = 30_000L
    }

    private val startTimestamps = ArrayDeque<Long>()
    private val _scanState = MutableStateFlow<ScanState>(ScanState.Idle)
    val scanState: StateFlow<ScanState> = _scanState.asStateFlow()

    private val _advertisements = MutableSharedFlow<GaiaScanAdvertisement>(extraBufferCapacity = 64)
    val advertisements: SharedFlow<GaiaScanAdvertisement> = _advertisements.asSharedFlow()

    var lastUsedConfig: ScanStartConfig? = null
        private set

    fun startScanning(): ScanState {
        if (!driver.isBluetoothEnabled()) {
            _scanState.value = ScanState.BluetoothOff
            return _scanState.value
        }
        if (_scanState.value is ScanState.Scanning) return _scanState.value

        val now = clock.elapsedRealtimeMs()
        while (startTimestamps.isNotEmpty() && now - startTimestamps.first() >= THROTTLE_WINDOW_MS) {
            startTimestamps.removeFirst()
        }
        if (startTimestamps.size >= MAX_STARTS_PER_WINDOW) {
            val retryAfter = (THROTTLE_WINDOW_MS - (now - startTimestamps.first())).coerceAtLeast(1_000L)
            _scanState.value = ScanState.Throttled(retryAfter)
            return _scanState.value
        }

        val useExt = driver.isExtendedAdvertisingSupported() && strategy.allowExtendedAdvertising
        val config = ScanStartConfig(
            requestExtendedAdvertising = useExt,
            useSoftwareUuidFiltering = strategy.useSoftwareUuidFiltering
        )
        lastUsedConfig = config

        val started = driver.startScan(config) { rawAdv ->
            // Deep copy raw scan record immediately off callback thread
            val safeAdv = rawAdv.copy(rawScanRecordCopy = rawAdv.rawScanRecordCopy.copyOf())
            _advertisements.tryEmit(safeAdv)
        }
        if (started) {
            startTimestamps.addLast(now)
            _scanState.value = ScanState.Scanning(extendedAdvActive = useExt)
        } else {
            _scanState.value = ScanState.Error("Android BLE scanner could not start")
        }
        return _scanState.value
    }

    fun stopScanning() {
        driver.stopScan()
        if (_scanState.value is ScanState.Scanning || _scanState.value is ScanState.Throttled) {
            _scanState.value = ScanState.Idle
        }
    }

    fun onBluetoothStateChanged(enabled: Boolean) {
        if (!enabled) {
            driver.stopScan()
            _scanState.value = ScanState.BluetoothOff
        } else if (_scanState.value is ScanState.BluetoothOff) {
            _scanState.value = ScanState.Idle
        }
    }
}
