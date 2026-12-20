package org.gaiaobservatory.android

import android.app.Application
import android.bluetooth.BluetoothManager
import android.content.Context
import android.os.Build
import kotlinx.coroutines.asCoroutineDispatcher
import org.gaiaobservatory.android.ble.mock.MockBleScannerDriver
import org.gaiaobservatory.android.ble.mock.MockGattTransport
import org.gaiaobservatory.android.ble.sync.FieldSyncCoordinator
import org.gaiaobservatory.android.ble.sync.UploadQueueManager
import org.gaiaobservatory.android.ble.transport.AndroidBleScannerDriver
import org.gaiaobservatory.android.ble.transport.AndroidGattTransport
import org.gaiaobservatory.android.ble.transport.BleConnectionManager
import org.gaiaobservatory.android.ble.transport.BleScannerController
import org.gaiaobservatory.android.ble.transport.BleStrategyProvider
import org.gaiaobservatory.android.ble.transport.BluetoothStateMonitor
import org.gaiaobservatory.android.ble.transport.DeviceProfile
import org.gaiaobservatory.android.data.GaiaApiClient
import org.gaiaobservatory.android.data.SqliteFluxMuleStore
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/**
 * Manual DI container (zero Hilt/KSP build overhead).
 * Wires Bitgatt-inspired single-threaded BLE transport, SQLite offline mule store,
 * strict TLS uploader, and optional in-app Demo Chamber mock transports.
 */
class GaiaApp : Application() {
    lateinit var store: SqliteFluxMuleStore
        private set
    lateinit var scannerController: BleScannerController
        private set
    lateinit var connectionManager: BleConnectionManager
        private set
    lateinit var coordinator: FieldSyncCoordinator
        private set
    lateinit var uploadQueueManager: UploadQueueManager
        private set
    lateinit var btStateMonitor: BluetoothStateMonitor
        private set

    val mockTransports: ConcurrentHashMap<String, MockGattTransport> = ConcurrentHashMap()
    val mockScannerDriver: MockBleScannerDriver = MockBleScannerDriver()

    override fun onCreate() {
        super.onCreate()
        val deviceProfile = DeviceProfile(
            manufacturer = Build.MANUFACTURER ?: "",
            brand = Build.BRAND ?: "",
            model = Build.MODEL ?: "",
            hardware = Build.HARDWARE ?: "",
            sdkInt = Build.VERSION.SDK_INT
        )
        val strategy = BleStrategyProvider.provide(deviceProfile)
        val singleThreadBleDispatcher = Executors.newSingleThreadExecutor { r ->
            Thread(r, "gaia-ble-transport").apply { isDaemon = true }
        }.asCoroutineDispatcher()

        store = SqliteFluxMuleStore(this)
        val btAdapter = (getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter

        connectionManager = BleConnectionManager(
            strategy = strategy,
            dispatcher = singleThreadBleDispatcher
        ) { address ->
            mockTransports[address] ?: run {
                val adapter = requireNotNull(btAdapter) { "BluetoothAdapter unavailable" }
                AndroidGattTransport(this, adapter, address)
            }
        }

        scannerController = BleScannerController(
            driver = AndroidBleScannerDriver(this),
            strategy = strategy
        )

        coordinator = FieldSyncCoordinator(store, connectionManager)
        uploadQueueManager = UploadQueueManager(store, GaiaApiClient())

        btStateMonitor = BluetoothStateMonitor(this) { enabled ->
            connectionManager.onBluetoothStateChanged(enabled)
            scannerController.onBluetoothStateChanged(enabled)
        }
        btStateMonitor.start()
    }

    override fun onTerminate() {
        btStateMonitor.stop()
        connectionManager.shutdown()
        super.onTerminate()
    }
}
