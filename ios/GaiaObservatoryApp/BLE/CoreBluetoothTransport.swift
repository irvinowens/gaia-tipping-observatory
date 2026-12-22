@preconcurrency import CoreBluetooth
import Foundation
import GaiaFluxCore
import OSLog

/// Red Team Control #1 & Apple HIG Point #6/#8:
/// Strictly READ-ONLY CoreBluetooth transport executing on a dedicated serial `DispatchQueue`.
///
/// Security & Privacy invariants:
/// - Lazy `CBCentralManager` instantiation: NEVER initializes before the user completes
///   the zero-GPS Bluetooth privacy pre-prompt.
/// - Strictly READ-ONLY: ONLY calls `peripheral.readValue(for:)` on allowlisted GAIA UUIDs.
///   ZERO `writeValue`, ZERO `setNotifyValue(true)` (no CCCD writes), ZERO pairing/bonding, ZERO BLE OTA.
/// - ZERO `CoreLocation` imports or GPS queries.
/// - Max 1 active peripheral connection at any time, guarded by the dedicated serial queue.
/// - Strict byte-length bounds (`<= 512` B per read, `<= GaiaBleSpec.maxGattPullBytes` per session).
/// - Ephemeral in-memory peer handles (`cb-peer-N`): NEVER persists, logs, or uploads `CBPeripheral.identifier`.
public final class CoreBluetoothTransport: NSObject, GaiaBleTransport, @unchecked Sendable {
    private static var gaiaServiceCBUUID: CBUUID {
        CBUUID(nsuuid: GaiaBleSpec.serviceUUID)
    }
    private static var legacyServiceDataCBUUID: CBUUID {
        CBUUID(string: "6A1A")
    }
    private static var allowedCharacteristicCBUUIDs: [CBUUID] {
        var list = [CBUUID(nsuuid: GaiaBleSpec.charManifestUUID)]
        list.append(contentsOf: GaiaBleSpec.charSummaryPageUUIDs.map { CBUUID(nsuuid: $0) })
        list.append(contentsOf: GaiaBleSpec.charRawL0ChunkUUIDs.map { CBUUID(nsuuid: $0) })
        return list
    }
    private static let maxSingleCharacteristicReadBytes = 512

    private let bleQueue = DispatchQueue(label: "org.gaiaobservatory.ios.corebluetooth", qos: .userInitiated)
    private let logger = Logger(subsystem: "org.gaiaobservatory.ios", category: "CoreBluetoothTransport")

    private var centralManager: CBCentralManager?
    private var currentAvailability: BluetoothAvailability = .unknown
    private var wantsScan = false
    private var advertisementHandler: (@Sendable (GaiaScanAdvertisement) -> Void)?
    private var availabilityHandler: (@Sendable (BluetoothAvailability) -> Void)?

    // Ephemeral session-only mapping so CBPeripheral.identifier is never serialized or persisted.
    private var nextPeerOrdinal: Int = 1
    private var handleByPeripheralObject: [ObjectIdentifier: String] = [:]
    private var peripheralByHandle: [String: CBPeripheral] = [:]

    // Enforces max 1 active peripheral connection at a time on `bleQueue`.
    private var activeHandle: String?
    private var activePeripheral: CBPeripheral?
    private var discoveredCharacteristics: [UUID: CBCharacteristic] = [:]

    // Active serialized continuations (at most one per lifecycle step on `bleQueue`).
    private var pendingConnect: CheckedContinuation<Void, Error>?
    private var pendingDiscover: CheckedContinuation<Set<UUID>, Error>?
    private var pendingRead: (uuid: UUID, continuation: CheckedContinuation<Data, Error>)?

    public init(onAvailabilityChanged: (@Sendable (BluetoothAvailability) -> Void)? = nil) {
        self.availabilityHandler = onAvailabilityChanged
        super.init()
    }

    /// Reads iOS Bluetooth authorization status WITHOUT instantiating `CBCentralManager`
    /// or triggering the system permission alert.
    public static func currentAuthorizationStatus() -> CBManagerAuthorization {
        CBCentralManager.authorization
    }

    public func setAvailabilityObserver(_ observer: @escaping @Sendable (BluetoothAvailability) -> Void) {
        bleQueue.async { [weak self] in
            guard let self else { return }
            self.availabilityHandler = observer
            observer(self.currentAvailability)
        }
    }

    /// Initializes `CBCentralManager` lazily ONLY after the user taps `Enable Bluetooth & Scan`.
    public func initializeBluetoothIfNeeded() {
        bleQueue.async { [weak self] in
            self?.ensureCentralManagerLocked()
        }
    }

    // MARK: - GaiaBleTransport Conformance

    public var availability: BluetoothAvailability {
        get async {
            await withCheckedContinuation { continuation in
                bleQueue.async { [weak self] in
                    continuation.resume(returning: self?.currentAvailability ?? .unknown)
                }
            }
        }
    }

    public func startScan(onAdvertisement: @escaping @Sendable (GaiaScanAdvertisement) -> Void) async throws {
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
            bleQueue.async { [weak self] in
                guard let self else {
                    continuation.resume(throwing: BleTransactionError(reason: .cancelled, detail: "Transport released"))
                    return
                }
                self.advertisementHandler = onAdvertisement
                self.wantsScan = true
                self.ensureCentralManagerLocked()

                switch self.currentAvailability {
                case .poweredOn:
                    self.beginScanLocked()
                    continuation.resume()
                case .unknown, .resetting:
                    // Central manager is initializing; `centralManagerDidUpdateState` will start scanning once `.poweredOn`.
                    continuation.resume()
                case .poweredOff:
                    continuation.resume(throwing: BleTransactionError(reason: .bluetoothDisabled, detail: "Bluetooth is powered off"))
                case .unauthorized:
                    continuation.resume(throwing: BleTransactionError(reason: .bluetoothDisabled, detail: "Bluetooth permission denied"))
                case .unsupported:
                    continuation.resume(throwing: BleTransactionError(reason: .bluetoothDisabled, detail: "Bluetooth LE unsupported"))
                }
            }
        }
    }

    public func stopScan() async {
        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            bleQueue.async { [weak self] in
                guard let self else {
                    continuation.resume()
                    return
                }
                self.wantsScan = false
                self.centralManager?.stopScan()
                continuation.resume()
            }
        }
    }

    public func openReadOnlySession(for transportHandle: String) async -> any ReadOnlyGattSession {
        CoreBluetoothReadOnlySession(transportHandle: transportHandle, transport: self)
    }

    // MARK: - Internal Serialized Read-Only Operations (Invoked by CoreBluetoothReadOnlySession)

    fileprivate func connect(handle: String) async throws {
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
            bleQueue.async { [weak self] in
                guard let self else {
                    continuation.resume(throwing: BleTransactionError(reason: .cancelled, detail: "Transport released"))
                    return
                }
                guard let manager = self.centralManager, self.currentAvailability == .poweredOn else {
                    continuation.resume(throwing: BleTransactionError(reason: .bluetoothDisabled, detail: "Bluetooth unavailable"))
                    return
                }
                guard let peripheral = self.peripheralByHandle[handle] else {
                    continuation.resume(throwing: BleTransactionError(reason: .connectionDropped, detail: "Peer out of range"))
                    return
                }

                // Enforce max 1 active peripheral connection at a time.
                if let existing = self.activePeripheral, self.activeHandle != handle {
                    manager.cancelPeripheralConnection(existing)
                    self.clearActiveConnectionStateLocked(
                        error: BleTransactionError(reason: .cancelled, detail: "Replaced by newer connection")
                    )
                }

                if self.pendingConnect != nil {
                    continuation.resume(throwing: BleTransactionError(reason: .radioBusyTransient, detail: "Connection already in progress"))
                    return
                }

                self.activeHandle = handle
                self.activePeripheral = peripheral
                self.discoveredCharacteristics.removeAll()
                peripheral.delegate = self
                self.pendingConnect = continuation
                manager.connect(peripheral, options: nil)
            }
        }
    }

    fileprivate func negotiatedMtu(handle: String, desired: Int) async throws -> Int {
        // CoreBluetooth negotiates ATT MTU automatically on connection and handles long reads transparently.
        await withCheckedContinuation { continuation in
            bleQueue.async { [weak self] in
                guard let self, self.activeHandle == handle, self.activePeripheral != nil else {
                    continuation.resume(returning: 23)
                    return
                }
                continuation.resume(returning: min(desired, 517))
            }
        }
    }

    fileprivate func discoverReadOnlyService(handle: String, serviceUUID: UUID) async throws -> Set<UUID> {
        guard serviceUUID == GaiaBleSpec.serviceUUID else {
            throw BleTransactionError(reason: .serviceNotFound, detail: "Unallowlisted service UUID")
        }

        return try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Set<UUID>, Error>) in
            bleQueue.async { [weak self] in
                guard let self else {
                    continuation.resume(throwing: BleTransactionError(reason: .cancelled, detail: "Transport released"))
                    return
                }
                guard self.currentAvailability == .poweredOn else {
                    continuation.resume(throwing: BleTransactionError(reason: .bluetoothDisabled, detail: "Bluetooth unavailable"))
                    return
                }
                guard self.activeHandle == handle, let peripheral = self.activePeripheral else {
                    continuation.resume(throwing: BleTransactionError(reason: .connectionDropped, detail: "Peripheral not connected"))
                    return
                }
                guard self.pendingDiscover == nil else {
                    continuation.resume(throwing: BleTransactionError(reason: .radioBusyTransient, detail: "Discovery already running"))
                    return
                }

                self.discoveredCharacteristics.removeAll()
                self.pendingDiscover = continuation
                peripheral.discoverServices([Self.gaiaServiceCBUUID])
            }
        }
    }

    fileprivate func readAllowedCharacteristic(handle: String, serviceUUID: UUID, characteristicUUID: UUID) async throws -> Data {
        guard serviceUUID == GaiaBleSpec.serviceUUID,
              GaiaBleSpec.isReadOnlyAllowed(characteristicUUID) else {
            throw BleTransactionError(
                reason: .characteristicNotAllowed,
                detail: "Characteristic not on strictly read-only GAIA allowlist"
            )
        }

        return try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Data, Error>) in
            bleQueue.async { [weak self] in
                guard let self else {
                    continuation.resume(throwing: BleTransactionError(reason: .cancelled, detail: "Transport released"))
                    return
                }
                guard self.currentAvailability == .poweredOn else {
                    continuation.resume(throwing: BleTransactionError(reason: .bluetoothDisabled, detail: "Bluetooth unavailable"))
                    return
                }
                guard self.activeHandle == handle, let peripheral = self.activePeripheral else {
                    continuation.resume(throwing: BleTransactionError(reason: .connectionDropped, detail: "Peripheral disconnected"))
                    return
                }
                guard let characteristic = self.discoveredCharacteristics[characteristicUUID] else {
                    continuation.resume(throwing: BleTransactionError(reason: .characteristicNotFound, detail: "Characteristic missing"))
                    return
                }
                guard self.pendingRead == nil else {
                    continuation.resume(throwing: BleTransactionError(reason: .radioBusyTransient, detail: "Read already in flight"))
                    return
                }

                self.pendingRead = (uuid: characteristicUUID, continuation: continuation)
                peripheral.readValue(for: characteristic)
            }
        }
    }

    fileprivate func disconnect(handle: String) async {
        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            bleQueue.async { [weak self] in
                guard let self else {
                    continuation.resume()
                    return
                }
                if self.activeHandle == handle, let peripheral = self.activePeripheral {
                    self.centralManager?.cancelPeripheralConnection(peripheral)
                    self.clearActiveConnectionStateLocked(
                        error: BleTransactionError(reason: .cancelled, detail: "Disconnected")
                    )
                }
                continuation.resume()
            }
        }
    }

    // MARK: - Private Serial Queue Helpers

    private func ensureCentralManagerLocked() {
        guard centralManager == nil else { return }
        let manager = CBCentralManager(
            delegate: self,
            queue: bleQueue,
            options: [CBCentralManagerOptionShowPowerAlertKey: false]
        )
        self.centralManager = manager
        updateAvailabilityLocked(from: manager.state)
    }

    private func beginScanLocked() {
        guard let manager = centralManager, currentAvailability == .poweredOn else { return }
        manager.scanForPeripherals(
            withServices: [Self.gaiaServiceCBUUID, Self.legacyServiceDataCBUUID],
            options: [CBCentralManagerScanOptionAllowDuplicatesKey: true]
        )
    }

    private func ephemeralHandleLocked(for peripheral: CBPeripheral) -> String {
        let objectId = ObjectIdentifier(peripheral)
        if let existing = handleByPeripheralObject[objectId] {
            return existing
        }
        let handle = "cb-peer-\(nextPeerOrdinal)"
        nextPeerOrdinal += 1
        handleByPeripheralObject[objectId] = handle
        peripheralByHandle[handle] = peripheral
        return handle
    }

    private func updateAvailabilityLocked(from state: CBManagerState) {
        let mapped: BluetoothAvailability
        switch state {
        case .poweredOn:
            mapped = .poweredOn
        case .poweredOff:
            mapped = .poweredOff
        case .unauthorized:
            mapped = .unauthorized
        case .unsupported:
            mapped = .unsupported
        case .resetting:
            mapped = .resetting
        case .unknown:
            mapped = .unknown
        @unknown default:
            mapped = .unknown
        }

        currentAvailability = mapped
        availabilityHandler?(mapped)

        if mapped == .poweredOn {
            if wantsScan {
                beginScanLocked()
            }
        } else {
            centralManager?.stopScan()
            if let peripheral = activePeripheral {
                centralManager?.cancelPeripheralConnection(peripheral)
            }
            clearActiveConnectionStateLocked(
                error: BleTransactionError(reason: .bluetoothDisabled, detail: "Bluetooth state changed to \(mapped.rawValue)")
            )
            if mapped == .resetting {
                handleByPeripheralObject.removeAll()
                peripheralByHandle.removeAll()
            }
        }
    }

    private func clearActiveConnectionStateLocked(error: Error) {
        if let connectCont = pendingConnect {
            pendingConnect = nil
            connectCont.resume(throwing: error)
        }
        if let discoverCont = pendingDiscover {
            pendingDiscover = nil
            discoverCont.resume(throwing: error)
        }
        if let readTuple = pendingRead {
            pendingRead = nil
            readTuple.continuation.resume(throwing: error)
        }
        activePeripheral?.delegate = nil
        activePeripheral = nil
        activeHandle = nil
        discoveredCharacteristics.removeAll()
    }

    /// Wraps CoreBluetooth-unwrapped Service Data into canonical BLE AD framing so
    /// `GaiaAdvDecoder` verifies magic, CRC, and physical bounds identically across platforms.
    private static func wrapServiceDataAsScanRecord(
        serviceData: [CBUUID: Data]
    ) -> (payload: Data, isLegacy: Bool)? {
        if let extPayload = serviceData[gaiaServiceCBUUID],
           extPayload.count == GaiaBleSpec.advFrameBytes {
            var framed = [UInt8]()
            framed.reserveCapacity(2 + 16 + GaiaBleSpec.advFrameBytes)
            framed.append(UInt8(1 + 16 + GaiaBleSpec.advFrameBytes))
            framed.append(0x21)
            framed.append(contentsOf: GaiaBleSpec.serviceUUID128LE)
            framed.append(contentsOf: extPayload)
            return (Data(framed), false)
        }
        if let legPayload = serviceData[legacyServiceDataCBUUID],
           legPayload.count == GaiaBleSpec.legacyBeaconBytes {
            var framed = [UInt8]()
            framed.reserveCapacity(2 + 2 + GaiaBleSpec.legacyBeaconBytes)
            framed.append(UInt8(1 + 2 + GaiaBleSpec.legacyBeaconBytes))
            framed.append(0x16)
            framed.append(UInt8(GaiaBleSpec.legacyServiceDataUUID16 & 0xFF))
            framed.append(UInt8((GaiaBleSpec.legacyServiceDataUUID16 >> 8) & 0xFF))
            framed.append(contentsOf: legPayload)
            return (Data(framed), true)
        }
        return nil
    }
}

// MARK: - CBCentralManagerDelegate

extension CoreBluetoothTransport: CBCentralManagerDelegate {
    public func centralManagerDidUpdateState(_ central: CBCentralManager) {
        updateAvailabilityLocked(from: central.state)
    }

    public func centralManager(
        _ central: CBCentralManager,
        didDiscover peripheral: CBPeripheral,
        advertisementData: [String: Any],
        rssi RSSI: NSNumber
    ) {
        guard let serviceData = advertisementData[CBAdvertisementDataServiceDataKey] as? [CBUUID: Data],
              let wrapped = Self.wrapServiceDataAsScanRecord(serviceData: serviceData) else {
            return
        }

        let rssiInt = RSSI.intValue
        guard rssiInt != 127 else { return }

        let handle = ephemeralHandleLocked(for: peripheral)
        let localName = advertisementData[CBAdvertisementDataLocalNameKey] as? String
        let nowMs = Int64(Date().timeIntervalSince1970 * 1_000.0)
        let adv = GaiaScanAdvertisement(
            transportHandle: handle,
            deviceName: localName,
            rssiDbm: rssiInt,
            isLegacy: wrapped.isLegacy,
            rawScanRecordCopy: wrapped.payload,
            observedAtMs: nowMs
        )
        advertisementHandler?(adv)
    }

    public func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        guard peripheral === activePeripheral else { return }
        if let connectCont = pendingConnect {
            pendingConnect = nil
            connectCont.resume()
        }
    }

    public func centralManager(
        _ central: CBCentralManager,
        didFailToConnect peripheral: CBPeripheral,
        error: Error?
    ) {
        guard peripheral === activePeripheral else { return }
        logger.notice("Read-only peripheral connection attempt failed")
        clearActiveConnectionStateLocked(
            error: BleTransactionError(reason: .radioBusyTransient, detail: "Peripheral connect failed")
        )
    }

    public func centralManager(
        _ central: CBCentralManager,
        didDisconnectPeripheral peripheral: CBPeripheral,
        error: Error?
    ) {
        guard peripheral === activePeripheral else { return }
        clearActiveConnectionStateLocked(
            error: BleTransactionError(reason: .connectionDropped, detail: "Peripheral disconnected")
        )
    }
}

// MARK: - CBPeripheralDelegate (Strictly Read-Only)

extension CoreBluetoothTransport: CBPeripheralDelegate {
    public func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        guard peripheral === activePeripheral else { return }
        if error != nil {
            if let cont = pendingDiscover {
                pendingDiscover = nil
                cont.resume(throwing: BleTransactionError(reason: .serviceNotFound, detail: "Service discovery error"))
            }
            return
        }

        guard let service = peripheral.services?.first(where: { $0.uuid == Self.gaiaServiceCBUUID }) else {
            if let cont = pendingDiscover {
                pendingDiscover = nil
                cont.resume(throwing: BleTransactionError(reason: .serviceNotFound, detail: "GAIA read-only service absent"))
            }
            return
        }

        peripheral.discoverCharacteristics(Self.allowedCharacteristicCBUUIDs, for: service)
    }

    public func peripheral(
        _ peripheral: CBPeripheral,
        didDiscoverCharacteristicsFor service: CBService,
        error: Error?
    ) {
        guard peripheral === activePeripheral, service.uuid == Self.gaiaServiceCBUUID else { return }
        guard let cont = pendingDiscover else { return }
        pendingDiscover = nil

        if error != nil {
            cont.resume(throwing: BleTransactionError(reason: .characteristicNotFound, detail: "Characteristic discovery error"))
            return
        }

        var discoveredSet = Set<UUID>()
        for char in service.characteristics ?? [] {
            guard let uuid = UUID(uuidString: char.uuid.uuidString),
                  GaiaBleSpec.isReadOnlyAllowed(uuid) else {
                continue
            }
            discoveredCharacteristics[uuid] = char
            discoveredSet.insert(uuid)
        }
        cont.resume(returning: discoveredSet)
    }

    public func peripheral(
        _ peripheral: CBPeripheral,
        didUpdateValueFor characteristic: CBCharacteristic,
        error: Error?
    ) {
        guard peripheral === activePeripheral, let readTuple = pendingRead else { return }
        guard let uuid = UUID(uuidString: characteristic.uuid.uuidString),
              uuid == readTuple.uuid else {
            return
        }
        pendingRead = nil

        if error != nil {
            readTuple.continuation.resume(
                throwing: BleTransactionError(reason: .readFailed, detail: "Characteristic read failed")
            )
            return
        }

        guard let rawValue = characteristic.value else {
            readTuple.continuation.resume(
                throwing: BleTransactionError(reason: .readFailed, detail: "Empty characteristic payload")
            )
            return
        }

        guard rawValue.count <= Self.maxSingleCharacteristicReadBytes else {
            readTuple.continuation.resume(
                throwing: BleTransactionError(reason: .payloadTooLarge, detail: "Read exceeded 512-byte bound")
            )
            return
        }

        // Immediate immutable value copy off the CoreBluetooth delegate buffer.
        readTuple.continuation.resume(returning: Data(rawValue))
    }
}

// MARK: - ReadOnlyGattSession Adapter

private final class CoreBluetoothReadOnlySession: ReadOnlyGattSession, @unchecked Sendable {
    let transportHandle: String
    private weak var transport: CoreBluetoothTransport?

    init(transportHandle: String, transport: CoreBluetoothTransport) {
        self.transportHandle = transportHandle
        self.transport = transport
    }

    func connectLe() async throws {
        guard let transport else {
            throw BleTransactionError(reason: .cancelled, detail: "Transport released")
        }
        try await transport.connect(handle: transportHandle)
    }

    func requestMtu(_ mtu: Int) async throws -> Int {
        guard let transport else { return 23 }
        return try await transport.negotiatedMtu(handle: transportHandle, desired: mtu)
    }

    func discoverServices(requiredServiceUUID: UUID) async throws -> Set<UUID> {
        guard let transport else {
            throw BleTransactionError(reason: .cancelled, detail: "Transport released")
        }
        return try await transport.discoverReadOnlyService(handle: transportHandle, serviceUUID: requiredServiceUUID)
    }

    func readCharacteristic(serviceUUID: UUID, characteristicUUID: UUID) async throws -> Data {
        guard let transport else {
            throw BleTransactionError(reason: .cancelled, detail: "Transport released")
        }
        return try await transport.readAllowedCharacteristic(
            handle: transportHandle,
            serviceUUID: serviceUUID,
            characteristicUUID: characteristicUUID
        )
    }

    func disconnectAndClose() async {
        await transport?.disconnect(handle: transportHandle)
    }

    func forceCloseImmediate() async {
        await transport?.disconnect(handle: transportHandle)
    }
}

// MARK: - DEBUG-Only Virtual Simulator Bridge Hook (ZERO Code Compiled Into Release)

#if DEBUG
/// Debug-only launch-argument hook allowing local virtual peripheral loopback testing
/// without ever compiling `127.0.0.1` or socket code into Release archives.
public enum DebugVirtualBridgeConfig: Sendable {
    public static var virtualBridgeHost: String? {
        guard ProcessInfo.processInfo.arguments.contains("--gaia-debug-virtual-bridge") else {
            return nil
        }
        return "127.0.0.1"
    }

    public static var virtualBridgePort: UInt16 {
        9400
    }
}
#endif
