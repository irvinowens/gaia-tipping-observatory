package org.gaiaobservatory.android.ble.transport

import android.bluetooth.BluetoothAdapter
import android.content.Context

interface BleBackendFactory {
    fun createScannerDriver(context: Context): BleScannerDriver
    fun createPeripheralTransport(
        context: Context,
        adapter: BluetoothAdapter?,
        address: String
    ): PeripheralTransport
}
