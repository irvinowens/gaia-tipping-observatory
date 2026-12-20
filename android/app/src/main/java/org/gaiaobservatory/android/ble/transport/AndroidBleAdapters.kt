package org.gaiaobservatory.android.ble.transport

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.ParcelUuid
import kotlinx.coroutines.CompletableDeferred
import org.gaiaobservatory.android.ble.protocol.GaiaBleSpec
import java.util.UUID

/**
 * Production Android BluetoothGatt transport implementing strictly READ-ONLY operations.
 * Deep-copies all characteristic bytes synchronously inside Binder callbacks (API 26–35 safe)
 * and unconditionally invokes gatt.close() to prevent client_if handle exhaustion.
 */
class AndroidGattTransport(
    private val context: Context,
    private val adapter: BluetoothAdapter,
    override val address: String
) : PeripheralTransport {

    @Volatile
    private var gatt: BluetoothGatt? = null

    @Volatile
    private var connectWaiter: CompletableDeferred<TransactionResult<Unit>>? = null

    @Volatile
    private var mtuWaiter: CompletableDeferred<TransactionResult<Int>>? = null

    @Volatile
    private var discoverWaiter: CompletableDeferred<TransactionResult<Set<UUID>>>? = null

    @Volatile
    private var readWaiter: CompletableDeferred<TransactionResult<ByteArray>>? = null

    @Volatile
    private var disconnectWaiter: CompletableDeferred<TransactionResult<Unit>>? = null

    @Volatile
    private var expectedServiceUuid: UUID? = null

    private val callback = object : BluetoothGattCallback() {
        override fun onConnectionStateChange(g: BluetoothGatt, status: Int, newState: Int) {
            if (status == 133 && newState != BluetoothProfile.STATE_CONNECTED) {
                connectWaiter?.complete(
                    TransactionResult.Failure(BleFailureReason.GATT_133_RADIO_BUSY, 133, "Android GATT_ERROR 133")
                )
                return
            }
            when (newState) {
                BluetoothProfile.STATE_CONNECTED -> {
                    if (status == BluetoothGatt.GATT_SUCCESS) {
                        connectWaiter?.complete(TransactionResult.Success(Unit))
                    } else {
                        connectWaiter?.complete(
                            TransactionResult.Failure(BleFailureReason.CONNECTION_DROPPED, status, "Connect status=$status")
                        )
                    }
                }
                BluetoothProfile.STATE_DISCONNECTED -> {
                    val drop = TransactionResult.Failure(BleFailureReason.CONNECTION_DROPPED, status, "Link dropped ($status)")
                    connectWaiter?.complete(drop)
                    discoverWaiter?.complete(drop)
                    readWaiter?.complete(drop)
                    disconnectWaiter?.complete(TransactionResult.Success(Unit))
                }
            }
        }

        override fun onMtuChanged(g: BluetoothGatt, mtu: Int, status: Int) {
            if (status == BluetoothGatt.GATT_SUCCESS) {
                mtuWaiter?.complete(TransactionResult.Success(mtu))
            } else {
                mtuWaiter?.complete(TransactionResult.Failure(BleFailureReason.READ_FAILED, status, "MTU status=$status"))
            }
        }

        override fun onServicesDiscovered(g: BluetoothGatt, status: Int) {
            if (status != BluetoothGatt.GATT_SUCCESS) {
                discoverWaiter?.complete(TransactionResult.Failure(BleFailureReason.SERVICE_NOT_FOUND, status))
                return
            }
            val req = expectedServiceUuid
            val svc = req?.let { g.getService(it) }
            if (svc == null) {
                discoverWaiter?.complete(TransactionResult.Failure(BleFailureReason.SERVICE_NOT_FOUND, status, "GAIA service missing"))
                return
            }
            val uuids = svc.characteristics.map { it.uuid }.toSet()
            discoverWaiter?.complete(TransactionResult.Success(uuids))
        }

        // API 33+ non-deprecated callback with immutable value array
        override fun onCharacteristicRead(
            g: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic,
            value: ByteArray,
            status: Int
        ) {
            handleReadCallback(value.copyOf(), status)
        }

        // API 26–32 callback: synchronously deep-copy off Binder buffer!
        @Suppress("DEPRECATION")
        @Deprecated("Deprecated in API 33")
        override fun onCharacteristicRead(
            g: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic,
            status: Int
        ) {
            val copy = characteristic.value?.copyOf() ?: ByteArray(0)
            handleReadCallback(copy, status)
        }

        private fun handleReadCallback(bytesCopy: ByteArray, status: Int) {
            if (status == BluetoothGatt.GATT_SUCCESS) {
                readWaiter?.complete(TransactionResult.Success(bytesCopy))
            } else {
                readWaiter?.complete(TransactionResult.Failure(BleFailureReason.READ_FAILED, status, "Read status=$status"))
            }
        }
    }

    @SuppressLint("MissingPermission")
    override suspend fun connectLe(): TransactionResult<Unit> {
        if (!adapter.isEnabled) {
            return TransactionResult.Failure(BleFailureReason.BLUETOOTH_DISABLED)
        }
        val device = try {
            adapter.getRemoteDevice(address)
        } catch (_: IllegalArgumentException) {
            return TransactionResult.Failure(BleFailureReason.CONNECTION_DROPPED, detail = "Invalid BLE address")
        }
        val waiter = CompletableDeferred<TransactionResult<Unit>>()
        connectWaiter = waiter
        gatt = device.connectGatt(context.applicationContext, false, callback, BluetoothDevice.TRANSPORT_LE)
            ?: return TransactionResult.Failure(BleFailureReason.GATT_133_RADIO_BUSY, detail = "connectGatt returned null")
        return waiter.await()
    }

    @SuppressLint("MissingPermission")
    override suspend fun requestMtu(mtu: Int): TransactionResult<Int> {
        val g = gatt ?: return TransactionResult.Failure(BleFailureReason.CONNECTION_DROPPED)
        val waiter = CompletableDeferred<TransactionResult<Int>>()
        mtuWaiter = waiter
        if (!g.requestMtu(mtu)) {
            return TransactionResult.Failure(BleFailureReason.READ_FAILED, detail = "requestMtu returned false")
        }
        return waiter.await()
    }

    @SuppressLint("MissingPermission")
    override suspend fun discoverServices(requiredServiceUuid: UUID): TransactionResult<Set<UUID>> {
        val g = gatt ?: return TransactionResult.Failure(BleFailureReason.CONNECTION_DROPPED)
        expectedServiceUuid = requiredServiceUuid
        val waiter = CompletableDeferred<TransactionResult<Set<UUID>>>()
        discoverWaiter = waiter
        if (!g.discoverServices()) {
            return TransactionResult.Failure(BleFailureReason.SERVICE_NOT_FOUND, detail = "discoverServices returned false")
        }
        return waiter.await()
    }

    @SuppressLint("MissingPermission")
    override suspend fun readCharacteristic(serviceUuid: UUID, characteristicUuid: UUID): TransactionResult<ByteArray> {
        val g = gatt ?: return TransactionResult.Failure(BleFailureReason.CONNECTION_DROPPED)
        // Bitgatt rule: NEVER construct synthetic BluetoothGattCharacteristic objects — resolve from live GATT DB!
        val svc = g.getService(serviceUuid)
            ?: return TransactionResult.Failure(BleFailureReason.SERVICE_NOT_FOUND)
        val ch = svc.getCharacteristic(characteristicUuid)
            ?: return TransactionResult.Failure(BleFailureReason.CHARACTERISTIC_NOT_FOUND)
        val waiter = CompletableDeferred<TransactionResult<ByteArray>>()
        readWaiter = waiter
        if (!g.readCharacteristic(ch)) {
            return TransactionResult.Failure(BleFailureReason.READ_FAILED, detail = "readCharacteristic returned false")
        }
        return waiter.await()
    }

    @SuppressLint("MissingPermission")
    override suspend fun disconnectAndClose(): TransactionResult<Unit> {
        val g = gatt ?: return TransactionResult.Success(Unit)
        val waiter = CompletableDeferred<TransactionResult<Unit>>()
        disconnectWaiter = waiter
        try {
            g.disconnect()
            waiter.await()
        } finally {
            forceCloseImmediate()
        }
        return TransactionResult.Success(Unit)
    }

    @SuppressLint("MissingPermission")
    override fun forceCloseImmediate() {
        val g = gatt
        gatt = null
        try {
            g?.close()
        } catch (_: Throwable) {
            // Best-effort client_if release
        }
    }
}

/** Production Android BLE 5.0 Extended Advertising + Legacy 4.2 Fallback Scanner Driver. */
class AndroidBleScannerDriver(private val context: Context) : BleScannerDriver {
    private val btManager: BluetoothManager? =
        context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
    private val adapter: BluetoothAdapter?
        get() = btManager?.adapter

    private var activeCallback: ScanCallback? = null

    override fun isBluetoothEnabled(): Boolean = adapter?.isEnabled == true

    override fun isExtendedAdvertisingSupported(): Boolean =
        adapter?.isLeExtendedAdvertisingSupported == true

    @SuppressLint("MissingPermission")
    override fun startScan(config: ScanStartConfig, onResult: (GaiaScanAdvertisement) -> Unit): Boolean {
        val scanner = adapter?.bluetoothLeScanner ?: return false
        val settingsBuilder = ScanSettings.Builder()
            .setScanMode(ScanSettings.SCAN_MODE_BALANCED)
            .setLegacy(!config.requestExtendedAdvertising)
        if (config.requestExtendedAdvertising) {
            settingsBuilder.setPhy(ScanSettings.PHY_LE_ALL_SUPPORTED)
        }
        val filters: List<ScanFilter> = if (config.useSoftwareUuidFiltering) {
            emptyList()
        } else {
            listOf(
                ScanFilter.Builder().setServiceUuid(ParcelUuid(GaiaBleSpec.SERVICE_UUID)).build(),
                ScanFilter.Builder().setServiceData(ParcelUuid(GaiaBleSpec.SERVICE_UUID), byteArrayOf()).build()
            )
        }
        val cb = object : ScanCallback() {
            override fun onScanResult(callbackType: Int, result: ScanResult) {
                val raw = result.scanRecord?.bytes?.copyOf() ?: return
                val isLegacy = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) result.isLegacy else true
                val primaryPhy = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) result.primaryPhy else 1
                val secondaryPhy = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) result.secondaryPhy else 0
                onResult(
                    GaiaScanAdvertisement(
                        address = result.device?.address ?: "00:00:00:00:00:00",
                        deviceName = result.scanRecord?.deviceName,
                        rssiDbm = result.rssi,
                        isLegacy = isLegacy,
                        primaryPhy = primaryPhy,
                        secondaryPhy = secondaryPhy,
                        rawScanRecordCopy = raw,
                        observedAtMs = System.currentTimeMillis()
                    )
                )
            }
        }
        activeCallback = cb
        return try {
            scanner.startScan(filters, settingsBuilder.build(), cb)
            true
        } catch (_: SecurityException) {
            activeCallback = null
            false
        } catch (_: IllegalStateException) {
            activeCallback = null
            false
        }
    }

    @SuppressLint("MissingPermission")
    override fun stopScan() {
        val cb = activeCallback ?: return
        activeCallback = null
        try {
            adapter?.bluetoothLeScanner?.stopScan(cb)
        } catch (_: Throwable) {
            // Safe ignore if BT already turned off
        }
    }
}

/**
 * Observes Android BluetoothAdapter ACTION_STATE_CHANGED cleanly.
 * Never toggles Bluetooth programmatically behind the user's back (Bitgatt principle).
 */
class BluetoothStateMonitor(
    private val context: Context,
    private val onStateChanged: (enabled: Boolean) -> Unit
) {
    private var registered = false

    private val receiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context?, intent: Intent?) {
            if (intent?.action != BluetoothAdapter.ACTION_STATE_CHANGED) return
            val state = intent.getIntExtra(BluetoothAdapter.EXTRA_STATE, BluetoothAdapter.ERROR)
            when (state) {
                BluetoothAdapter.STATE_OFF, BluetoothAdapter.STATE_TURNING_OFF -> onStateChanged(false)
                BluetoothAdapter.STATE_ON -> onStateChanged(true)
            }
        }
    }

    fun start() {
        if (registered) return
        context.registerReceiver(receiver, IntentFilter(BluetoothAdapter.ACTION_STATE_CHANGED))
        registered = true
    }

    fun stop() {
        if (!registered) return
        try {
            context.unregisterReceiver(receiver)
        } catch (_: IllegalArgumentException) {
            // Already unregistered
        }
        registered = false
    }
}
