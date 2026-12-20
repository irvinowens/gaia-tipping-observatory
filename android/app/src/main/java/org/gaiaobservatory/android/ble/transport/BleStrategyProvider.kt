package org.gaiaobservatory.android.ble.transport

enum class MtuRequestPolicy {
    REQUEST_517,
    REQUEST_247,
    USE_SYSTEM_AUTO_517
}

data class DeviceProfile(
    val manufacturer: String,
    val brand: String,
    val model: String,
    val hardware: String,
    val sdkInt: Int
)

/**
 * Bitgatt Strategy Pattern: isolates OEM / Android OS version BLE quirks completely
 * out of core transport and protocol logic so workarounds can be tested and retired cleanly.
 */
data class BleQuirkStrategy(
    val connectGatt133MaxRetries: Int = 1,
    val gatt133RetryBackoffMs: Long = 600L,
    val postConnectDelayMs: Long = 0L,
    val mtuRequestPolicy: MtuRequestPolicy = MtuRequestPolicy.REQUEST_517,
    val useSoftwareUuidFiltering: Boolean = false,
    val allowExtendedAdvertising: Boolean = true,
    val maxConcurrentConnections: Int = 1,
    val gattSessionTimeoutMs: Long = 15_000L
)

object BleStrategyProvider {
    fun provide(profile: DeviceProfile): BleQuirkStrategy {
        val mfr = profile.manufacturer.lowercase()
        val hw = profile.hardware.lowercase()

        // MediaTek chipsets on budget Global South Android handsets frequently have buggy 128-bit HW ScanFilters
        val isMediaTek = hw.startsWith("mt") || mfr.contains("mediatek") ||
            mfr.contains("tecno") || mfr.contains("infinix") || mfr.contains("itel")
        val isOlderSamsung = mfr.contains("samsung") && profile.sdkInt in 26..30

        val mtuPolicy = when {
            profile.sdkInt >= 34 -> MtuRequestPolicy.USE_SYSTEM_AUTO_517
            isMediaTek -> MtuRequestPolicy.REQUEST_247
            else -> MtuRequestPolicy.REQUEST_517
        }

        val postConnectDelay = when {
            isMediaTek -> 200L
            isOlderSamsung -> 150L
            else -> 0L
        }

        return BleQuirkStrategy(
            connectGatt133MaxRetries = 1,
            gatt133RetryBackoffMs = 600L,
            postConnectDelayMs = postConnectDelay,
            mtuRequestPolicy = mtuPolicy,
            useSoftwareUuidFiltering = isMediaTek,
            allowExtendedAdvertising = true,
            maxConcurrentConnections = 1,
            gattSessionTimeoutMs = 15_000L
        )
    }
}
