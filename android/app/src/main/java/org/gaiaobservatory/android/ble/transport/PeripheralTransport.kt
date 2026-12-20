package org.gaiaobservatory.android.ble.transport

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/**
 * Platform-agnostic, strictly READ-ONLY peripheral transport contract.
 * Implemented by AndroidGattTransport (production) and MockGattTransport (JVM tests & Demo mode).
 */
interface PeripheralTransport {
    val address: String
    suspend fun connectLe(): TransactionResult<Unit>
    suspend fun requestMtu(mtu: Int): TransactionResult<Int>
    suspend fun discoverServices(requiredServiceUuid: UUID): TransactionResult<Set<UUID>>
    /** Must return a deep-copied ByteArray (never a shared Binder buffer). */
    suspend fun readCharacteristic(serviceUuid: UUID, characteristicUuid: UUID): TransactionResult<ByteArray>
    suspend fun disconnectAndClose(): TransactionResult<Unit>
    fun forceCloseImmediate()
}

// ---- Atomic Read-Only GATT Transactions ----

class ConnectTransaction : BleTransaction<Unit> {
    override val name = "ConnectLe"
    override val timeoutMs = 8_000L
    override val validEntryStates = setOf(GattState.DISCONNECTED, GattState.CLOSED)
    override val inProgressState = GattState.CONNECTING
    override val successState = GattState.CONNECTED

    override suspend fun execute(
        transport: PeripheralTransport,
        strategy: BleQuirkStrategy
    ): TransactionResult<Unit> {
        var attempt = 0
        while (true) {
            val res = transport.connectLe()
            if (res is TransactionResult.Success) {
                if (strategy.postConnectDelayMs > 0L) delay(strategy.postConnectDelayMs)
                return res
            }
            val is133 = res is TransactionResult.Failure &&
                (res.reason == BleFailureReason.GATT_133_RADIO_BUSY || res.gattStatus == 133)
            if (is133 && attempt < strategy.connectGatt133MaxRetries) {
                // Bitgatt rule: ALWAYS release client_if via gatt.close() BEFORE backing off & retrying!
                transport.forceCloseImmediate()
                attempt++
                delay(strategy.gatt133RetryBackoffMs)
                continue
            }
            return res
        }
    }
}

class RequestMtuTransaction(private val desiredMtu: Int = 517) : BleTransaction<Int> {
    override val name = "RequestMtu"
    override val timeoutMs = 4_000L
    override val validEntryStates = setOf(GattState.CONNECTED)
    override val inProgressState = GattState.REQUESTING_MTU
    override val successState = GattState.CONNECTED

    override suspend fun execute(
        transport: PeripheralTransport,
        strategy: BleQuirkStrategy
    ): TransactionResult<Int> {
        if (strategy.mtuRequestPolicy == MtuRequestPolicy.USE_SYSTEM_AUTO_517) {
            return TransactionResult.Success(517)
        }
        val target = if (strategy.mtuRequestPolicy == MtuRequestPolicy.REQUEST_247) 247 else desiredMtu
        val res = transport.requestMtu(target)
        // Graceful fallback to default MTU 23 instead of aborting the whole read-only sync
        return when (res) {
            is TransactionResult.Success -> res
            is TransactionResult.Failure -> TransactionResult.Success(23)
            else -> res
        }
    }
}

class DiscoverServicesTransaction(private val requiredServiceUuid: UUID) : BleTransaction<Set<UUID>> {
    override val name = "DiscoverServices"
    override val timeoutMs = 6_000L
    override val validEntryStates = setOf(GattState.CONNECTED)
    override val inProgressState = GattState.DISCOVERING_SERVICES
    override val successState = GattState.IDLE

    override suspend fun execute(
        transport: PeripheralTransport,
        strategy: BleQuirkStrategy
    ): TransactionResult<Set<UUID>> = transport.discoverServices(requiredServiceUuid)
}

class ReadCharacteristicTransaction(
    private val serviceUuid: UUID,
    private val characteristicUuid: UUID
) : BleTransaction<ByteArray> {
    override val name = "ReadChar(${characteristicUuid.toString().takeLast(4)})"
    override val timeoutMs = 5_000L
    override val validEntryStates = setOf(GattState.IDLE)
    override val inProgressState = GattState.READING_CHARACTERISTIC
    override val successState = GattState.IDLE

    override suspend fun execute(
        transport: PeripheralTransport,
        strategy: BleQuirkStrategy
    ): TransactionResult<ByteArray> {
        val res = transport.readCharacteristic(serviceUuid, characteristicUuid)
        // Defensive deep copy so caller can never observe a mutated transport buffer
        return if (res is TransactionResult.Success) {
            TransactionResult.Success(res.value.copyOf())
        } else {
            res
        }
    }
}

class DisconnectAndCloseTransaction : BleTransaction<Unit> {
    override val name = "DisconnectAndClose"
    override val timeoutMs = 2_000L
    override val validEntryStates = GattState.entries.toSet()
    override val inProgressState = GattState.DISCONNECTING
    override val successState = GattState.CLOSED

    override suspend fun execute(
        transport: PeripheralTransport,
        strategy: BleQuirkStrategy
    ): TransactionResult<Unit> = try {
        transport.disconnectAndClose()
    } finally {
        transport.forceCloseImmediate()
    }
}

/**
 * Bitgatt-inspired single-threaded serialized FIFO transaction queue per peripheral.
 * Prevents Android's OS GATT queue (`client_if`) from saturating or leaking across disconnects.
 */
class PeripheralConnectionQueue(
    val transport: PeripheralTransport,
    private val strategy: BleQuirkStrategy,
    private val dispatcher: CoroutineDispatcher
) {
    val stateMachine = GattStateMachine()
    private val queueMutex = Mutex()
    private var inFlightDeferred: CompletableDeferred<TransactionResult<*>>? = null

    suspend fun <T> runTx(tx: BleTransaction<T>): TransactionResult<T> = withContext(dispatcher) {
        queueMutex.withLock {
            runTxUnlocked(tx)
        }
    }

    /**
     * Runs an ordered sequence of read-only transactions atomically on this peripheral's queue,
     * ALWAYS executing DisconnectAndCloseTransaction in `finally` to release Android's `client_if`.
     */
    suspend fun <R> runCompositeSession(
        block: suspend (txRunner: suspend (BleTransaction<*>) -> TransactionResult<*>) -> R
    ): R = withContext(dispatcher) {
        queueMutex.withLock {
            try {
                block { childTx -> runTxUnlocked(childTx) }
            } finally {
                if (stateMachine.current != GattState.CLOSED && stateMachine.current != GattState.DISCONNECTED) {
                    runTxUnlocked(DisconnectAndCloseTransaction())
                } else {
                    transport.forceCloseImmediate()
                }
            }
        }
    }

    private suspend fun <T> runTxUnlocked(tx: BleTransaction<T>): TransactionResult<T> {
        if (stateMachine.current == GattState.BT_OFF && tx !is DisconnectAndCloseTransaction) {
            return TransactionResult.Cancelled(CancellationReason.BLUETOOTH_DISABLED)
        }
        if (stateMachine.current !in tx.validEntryStates) {
            return TransactionResult.Failure(
                reason = BleFailureReason.INVALID_STATE_TRANSITION,
                detail = "Cannot run ${tx.name} from state ${stateMachine.current}"
            )
        }
        if (!stateMachine.transitionTo(tx.inProgressState)) {
            return TransactionResult.Failure(
                reason = BleFailureReason.INVALID_STATE_TRANSITION,
                detail = "Illegal transition ${stateMachine.current} -> ${tx.inProgressState}"
            )
        }

        val deferred = CompletableDeferred<TransactionResult<*>>()
        inFlightDeferred = deferred

        val result: TransactionResult<T> = try {
            withTimeout(tx.timeoutMs) {
                val r = tx.execute(transport, strategy)
                if (!deferred.isCompleted) deferred.complete(r)
                @Suppress("UNCHECKED_CAST")
                deferred.await() as TransactionResult<T>
            }
        } catch (_: TimeoutCancellationException) {
            TransactionResult.Timeout(tx.name, tx.timeoutMs)
        } finally {
            if (inFlightDeferred === deferred) inFlightDeferred = null
        }

        when (result) {
            is TransactionResult.Success -> stateMachine.transitionTo(tx.successState)
            is TransactionResult.Cancelled -> {
                if (result.reason == CancellationReason.BLUETOOTH_DISABLED) {
                    stateMachine.forceBtOff()
                } else {
                    stateMachine.transitionTo(GattState.CLOSED)
                }
                transport.forceCloseImmediate()
            }
            is TransactionResult.Failure, is TransactionResult.Timeout -> {
                if (tx is DisconnectAndCloseTransaction) {
                    stateMachine.transitionTo(GattState.CLOSED)
                } else if (stateMachine.current == GattState.READING_CHARACTERISTIC) {
                    stateMachine.transitionTo(GattState.IDLE)
                } else {
                    stateMachine.transitionTo(GattState.DISCONNECTED)
                }
            }
        }
        return result
    }

    fun cancelAll(reason: CancellationReason) {
        if (reason == CancellationReason.BLUETOOTH_DISABLED) {
            stateMachine.forceBtOff()
        }
        inFlightDeferred?.complete(TransactionResult.Cancelled(reason))
        transport.forceCloseImmediate()
    }

    fun onBluetoothTurnedOn() {
        stateMachine.resetAfterBtOn()
    }
}

/**
 * Coordinates per-peripheral queues and fans out Android BluetoothAdapter OFF/ON events
 * cleanly without ever toggling Bluetooth programmatically behind the user's back.
 */
class BleConnectionManager(
    private val strategy: BleQuirkStrategy,
    private val dispatcher: CoroutineDispatcher,
    private val transportFactory: (address: String) -> PeripheralTransport
) {
    private val queues = ConcurrentHashMap<String, PeripheralConnectionQueue>()
    private val globalConnectionSemaphore = Mutex()
    private val scope = CoroutineScope(SupervisorJob() + dispatcher)

    @Volatile
    var isBluetoothEnabled: Boolean = true
        private set

    fun getOrCreateQueue(address: String): PeripheralConnectionQueue =
        queues.computeIfAbsent(address) { addr ->
            PeripheralConnectionQueue(transportFactory(addr), strategy, dispatcher).also { q ->
                if (!isBluetoothEnabled) q.cancelAll(CancellationReason.BLUETOOTH_DISABLED)
            }
        }

    suspend fun <R> withExclusiveConnectionSlot(address: String, block: suspend (PeripheralConnectionQueue) -> R): R =
        globalConnectionSemaphore.withLock {
            val q = getOrCreateQueue(address)
            block(q)
        }

    fun onBluetoothStateChanged(enabled: Boolean) {
        isBluetoothEnabled = enabled
        if (!enabled) {
            queues.values.forEach { it.cancelAll(CancellationReason.BLUETOOTH_DISABLED) }
        } else {
            queues.values.forEach { it.onBluetoothTurnedOn() }
        }
    }

    fun shutdown() {
        queues.values.forEach { it.cancelAll(CancellationReason.QUEUE_SHUTDOWN) }
        queues.clear()
        scope.launch { /* clean drain hook */ }
    }
}
