package org.gaiaobservatory.android.ble.transport

import android.bluetooth.BluetoothAdapter
import android.content.Context

/** Release builds ship strictly native Android BLE only (zero localhost TCP lab transport). */
object PlatformBleFactory : BleBackendFactory {
    override fun createScannerDriver(context: Context): BleScannerDriver =
        AndroidBleScannerDriver(context)

    override fun createPeripheralTransport(
        context: Context,
        adapter: BluetoothAdapter?,
        address: String
    ): PeripheralTransport {
        val btAdapter = requireNotNull(adapter) { "BluetoothAdapter unavailable" }
        return AndroidGattTransport(context, btAdapter, address)
    }
}
