package org.gaiaobservatory.android.ble.transport

interface MonotonicClock {
    fun elapsedRealtimeMs(): Long
    fun currentTimeMillis(): Long
}

object SystemMonotonicClock : MonotonicClock {
    override fun elapsedRealtimeMs(): Long = System.nanoTime() / 1_000_000L
    override fun currentTimeMillis(): Long = System.currentTimeMillis()
}

enum class BleFailureReason {
    GATT_133_RADIO_BUSY,
    CONNECTION_DROPPED,
    SERVICE_NOT_FOUND,
    CHARACTERISTIC_NOT_FOUND,
    READ_FAILED,
    INVALID_STATE_TRANSITION,
    BLUETOOTH_DISABLED,
    PAYLOAD_TOO_LARGE,
    DECODE_FAILED,
    TIMEOUT
}

enum class CancellationReason {
    USER_STOPPED,
    BLUETOOTH_DISABLED,
    QUEUE_SHUTDOWN
}

sealed interface TransactionResult<out T> {
    data class Success<T>(val value: T) : TransactionResult<T>
    data class Failure(
        val reason: BleFailureReason,
        val gattStatus: Int? = null,
        val detail: String = ""
    ) : TransactionResult<Nothing>

    data class Timeout(val transactionName: String, val timeoutMs: Long) : TransactionResult<Nothing>
    data class Cancelled(val reason: CancellationReason) : TransactionResult<Nothing>
}

interface BleTransaction<T> {
    val name: String
    val timeoutMs: Long
    val validEntryStates: Set<GattState>
    val inProgressState: GattState
    val successState: GattState

    suspend fun execute(
        transport: PeripheralTransport,
        strategy: BleQuirkStrategy
    ): TransactionResult<T>
}
