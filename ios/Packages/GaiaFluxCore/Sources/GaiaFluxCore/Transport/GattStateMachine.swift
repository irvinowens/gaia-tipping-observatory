import Foundation

/// Strictly READ-ONLY GATT connection lifecycle modeled after Irvin Owens Jr.'s Bitgatt.
/// Zero write states, zero CCCD notification-write states, and zero bonding/pairing states.
public enum GattState: String, CaseIterable, Codable, Hashable, Sendable {
    case disconnected
    case connecting
    case connected
    case requestingMtu
    case discoveringServices
    case idle
    case readingCharacteristic
    case disconnecting
    case closed
    case bluetoothOff
}

/// Strictly READ-ONLY GATT state machine enforcing legal Bitgatt lifecycle transitions.
public struct GattStateMachine: Sendable {
    public private(set) var current: GattState

    public init(initialState: GattState = .disconnected) {
        self.current = initialState
    }

    public func canTransition(to next: GattState) -> Bool {
        if next == .bluetoothOff { return true }
        switch current {
        case .disconnected:
            return next == .connecting || next == .closed
        case .connecting:
            return next == .connected || next == .disconnected || next == .disconnecting || next == .closed
        case .connected:
            return next == .requestingMtu || next == .discoveringServices || next == .idle || next == .disconnecting || next == .closed
        case .requestingMtu:
            return next == .connected || next == .discoveringServices || next == .idle || next == .disconnecting || next == .closed
        case .discoveringServices:
            return next == .idle || next == .disconnecting || next == .closed
        case .idle:
            return next == .readingCharacteristic || next == .disconnecting || next == .closed
        case .readingCharacteristic:
            return next == .idle || next == .disconnecting || next == .closed
        case .disconnecting:
            return next == .disconnected || next == .closed
        case .closed:
            return next == .connecting || next == .disconnected
        case .bluetoothOff:
            return next == .disconnected
        }
    }

    @discardableResult
    public mutating func transition(to next: GattState) -> Bool {
        guard canTransition(to: next) else { return false }
        current = next
        return true
    }

    public mutating func forceBluetoothOff() {
        current = .bluetoothOff
    }

    public mutating func resetAfterBluetoothOn() {
        if current == .bluetoothOff {
            current = .disconnected
        }
    }
}
