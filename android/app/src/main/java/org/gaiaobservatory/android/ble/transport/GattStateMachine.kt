package org.gaiaobservatory.android.ble.transport

/**
 * Strictly READ-ONLY GATT connection lifecycle modeled after Irvin Owens Jr.'s Bitgatt.
 * Zero write, zero CCCD notification-write, and zero bonding/pairing states.
 */
enum class GattState {
    DISCONNECTED,
    CONNECTING,
    CONNECTED,
    REQUESTING_MTU,
    DISCOVERING_SERVICES,
    IDLE,
    READING_CHARACTERISTIC,
    DISCONNECTING,
    CLOSED,
    BT_OFF
}

class GattStateMachine(initialState: GattState = GattState.DISCONNECTED) {
    @Volatile
    var current: GattState = initialState
        private set

    fun canTransition(to: GattState): Boolean {
        if (to == GattState.BT_OFF) return true
        return when (current) {
            GattState.DISCONNECTED -> to in setOf(GattState.CONNECTING, GattState.CLOSED)
            GattState.CONNECTING -> to in setOf(GattState.CONNECTED, GattState.DISCONNECTED, GattState.DISCONNECTING, GattState.CLOSED)
            GattState.CONNECTED -> to in setOf(GattState.REQUESTING_MTU, GattState.DISCOVERING_SERVICES, GattState.IDLE, GattState.DISCONNECTING, GattState.CLOSED)
            GattState.REQUESTING_MTU -> to in setOf(GattState.CONNECTED, GattState.DISCOVERING_SERVICES, GattState.IDLE, GattState.DISCONNECTING, GattState.CLOSED)
            GattState.DISCOVERING_SERVICES -> to in setOf(GattState.IDLE, GattState.DISCONNECTING, GattState.CLOSED)
            GattState.IDLE -> to in setOf(GattState.READING_CHARACTERISTIC, GattState.DISCONNECTING, GattState.CLOSED)
            GattState.READING_CHARACTERISTIC -> to in setOf(GattState.IDLE, GattState.DISCONNECTING, GattState.CLOSED)
            GattState.DISCONNECTING -> to in setOf(GattState.DISCONNECTED, GattState.CLOSED)
            GattState.CLOSED -> to in setOf(GattState.CONNECTING, GattState.DISCONNECTED)
            GattState.BT_OFF -> to == GattState.DISCONNECTED
        }
    }

    fun transitionTo(to: GattState): Boolean {
        if (!canTransition(to)) return false
        current = to
        return true
    }

    fun forceBtOff() {
        current = GattState.BT_OFF
    }

    fun resetAfterBtOn() {
        if (current == GattState.BT_OFF) {
            current = GattState.DISCONNECTED
        }
    }
}
