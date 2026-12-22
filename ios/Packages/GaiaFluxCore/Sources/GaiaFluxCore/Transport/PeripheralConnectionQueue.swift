import Foundation

/// Bitgatt-inspired strictly serialized FIFO transaction queue per peripheral.
///
/// Enforces **strictly 1 GATT operation in flight per peripheral** using an internal
/// non-reentrant async FIFO slot queue (preventing Swift actor reentrancy across `await`),
/// validates every state transition against `GattStateMachine`, enforces the read-only
/// characteristic allowlist, and guarantees `disconnectAndClose()` + `forceCloseImmediate()`
/// cleanup on every exit path.
public actor PeripheralConnectionQueue {
    public let session: any ReadOnlyGattSession
    public let strategy: BleQuirkStrategy

    private var stateMachine = GattStateMachine()
    private var isSlotOccupied: Bool = false
    private var slotWaiters: [CheckedContinuation<Void, Never>] = []
    private var cancelledReason: BleFailureReason? = nil

    public init(
        session: any ReadOnlyGattSession,
        strategy: BleQuirkStrategy = BleQuirkStrategy()
    ) {
        self.session = session
        self.strategy = strategy
    }

    public var currentState: GattState {
        stateMachine.current
    }

    // MARK: - Non-Reentrant FIFO Exclusive Slot

    private func acquireSlot() async {
        if !isSlotOccupied {
            isSlotOccupied = true
            return
        }
        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            slotWaiters.append(continuation)
        }
    }

    private func releaseSlot() {
        if !slotWaiters.isEmpty {
            let next = slotWaiters.removeFirst()
            next.resume()
        } else {
            isSlotOccupied = false
        }
    }

    // MARK: - Bluetooth Availability & Cancellation Controls

    public func cancelAll(reason: BleFailureReason = .cancelled) async {
        cancelledReason = reason
        if reason == .bluetoothDisabled {
            stateMachine.forceBluetoothOff()
        }
        await session.forceCloseImmediate()
    }

    public func onBluetoothAvailabilityChanged(_ availability: BluetoothAvailability) async {
        if availability == .poweredOn {
            cancelledReason = nil
            stateMachine.resetAfterBluetoothOn()
        } else if availability == .poweredOff || availability == .resetting {
            await cancelAll(reason: .bluetoothDisabled)
        }
    }

    // MARK: - Atomic Serialized Read-Only GATT Operations

    public func connect() async throws {
        await acquireSlot()
        defer { releaseSlot() }
        try await connectUnlocked()
    }

    public func requestMtu(_ mtu: Int? = nil) async throws -> Int {
        await acquireSlot()
        defer { releaseSlot() }
        return try await requestMtuUnlocked(mtu ?? strategy.desiredMtu)
    }

    public func discoverServices(requiredServiceUUID: UUID = GaiaBleSpec.serviceUUID) async throws -> Set<UUID> {
        await acquireSlot()
        defer { releaseSlot() }
        return try await discoverServicesUnlocked(requiredServiceUUID: requiredServiceUUID)
    }

    public func readCharacteristic(serviceUUID: UUID = GaiaBleSpec.serviceUUID, characteristicUUID: UUID) async throws -> Data {
        await acquireSlot()
        defer { releaseSlot() }
        return try await readCharacteristicUnlocked(serviceUUID: serviceUUID, characteristicUUID: characteristicUUID)
    }

    public func disconnectAndClose() async {
        await acquireSlot()
        defer { releaseSlot() }
        await disconnectAndCloseUnlocked()
    }

    /// Executes an ordered read-only composite session holding exclusive ownership of this peripheral
    /// and ALWAYS invoking `disconnectAndClose()` + `forceCloseImmediate()` before returning.
    public func runCompositeSession<R: Sendable>(
        _ body: @Sendable (PeripheralSessionScope) async throws -> R
    ) async throws -> R {
        await acquireSlot()
        defer { releaseSlot() }

        let scope = PeripheralSessionScope(queue: self)
        do {
            let result = try await body(scope)
            await cleanupAfterSessionUnlocked()
            return result
        } catch {
            await cleanupAfterSessionUnlocked()
            throw error
        }
    }

    /// Runs the complete GAIA read-only GATT backlog + Level-0 raw pull in a single serialized composite session.
    public func executeBacklogPull(
        includeLevel0Raw: Bool,
        alreadySavedRawChunkIndices: Set<Int>,
        callbacks: BacklogReadCallbacks
    ) async -> BacklogPullOutcome {
        await acquireSlot()
        defer { releaseSlot() }

        var totalBytesRead = 0
        var decodedManifest: GaiaManifest? = nil

        defer {
            // Note: Swift doesn't allow async in defer; explicit cleanup runs below before every return.
        }

        func finish(
            failure: BleTransactionError? = nil,
            failedDuringRawChunks: Bool = false,
            expectedRawChunkCount: Int = 0
        ) async -> BacklogPullOutcome {
            await cleanupAfterSessionUnlocked()
            return BacklogPullOutcome(
                manifest: decodedManifest,
                totalBytesRead: totalBytesRead,
                failure: failure,
                failedDuringRawChunks: failedDuringRawChunks,
                expectedRawChunkCount: expectedRawChunkCount
            )
        }

        // Step 1: Connect (with Bitgatt close + single backoff retry on transient GATT 133 / radio busy)
        do {
            try await connectUnlocked()
        } catch let err as BleTransactionError {
            return await finish(failure: err)
        } catch {
            return await finish(failure: BleTransactionError(reason: .connectionDropped, detail: "\(error)"))
        }

        // Step 2: Negotiate MTU (graceful fallback to 23 on error, never aborts sync)
        _ = try? await requestMtuUnlocked(strategy.desiredMtu)

        // Step 3: Discover GAIA Read-Only Service
        do {
            _ = try await discoverServicesUnlocked(requiredServiceUUID: GaiaBleSpec.serviceUUID)
        } catch let err as BleTransactionError {
            return await finish(failure: err)
        } catch {
            return await finish(failure: BleTransactionError(reason: .serviceNotFound, detail: "\(error)"))
        }

        // Step 4: Read Manifest (...0002)
        let manifestBytes: Data
        do {
            manifestBytes = try await readCharacteristicUnlocked(
                serviceUUID: GaiaBleSpec.serviceUUID,
                characteristicUUID: GaiaBleSpec.charManifestUUID
            )
        } catch let err as BleTransactionError {
            return await finish(failure: err)
        } catch {
            return await finish(failure: BleTransactionError(reason: .readFailed, detail: "\(error)"))
        }
        totalBytesRead += manifestBytes.count

        let manifest: GaiaManifest
        switch GaiaAdvDecoder.decodeManifest(manifestBytes) {
        case .success(let m):
            manifest = m
            decodedManifest = m
            await callbacks.onManifest(m)
        case .failure(let decodeErr):
            await callbacks.onDecodeRejected(decodeErr)
            return await finish(failure: BleTransactionError(reason: .decodeFailed, detail: decodeErr.description))
        }

        let pageCount = min(max(0, manifest.summaryPageCount), GaiaBleSpec.charSummaryPageUUIDs.count)
        let rawCount = includeLevel0Raw ? min(max(0, manifest.rawChunkCount), GaiaBleSpec.charRawL0ChunkUUIDs.count) : 0

        // Step 5: Read Summary Pages (newest first; commit each page immediately!)
        for p in 0..<pageCount {
            if totalBytesRead >= GaiaBleSpec.maxGattPullBytes { break }
            let pageBytes: Data
            do {
                pageBytes = try await readCharacteristicUnlocked(
                    serviceUUID: GaiaBleSpec.serviceUUID,
                    characteristicUUID: GaiaBleSpec.charSummaryPageUUIDs[p]
                )
            } catch let err as BleTransactionError {
                return await finish(failure: err)
            } catch {
                return await finish(failure: BleTransactionError(reason: .connectionDropped, detail: "\(error)"))
            }
            totalBytesRead += pageBytes.count

            switch GaiaAdvDecoder.decodeSummaryPage(pageBytes) {
            case .success(let frames):
                let canStopEarly = await callbacks.onSummaryPage(frames)
                if canStopEarly { break }
            case .failure(let decodeErr):
                await callbacks.onDecodeRejected(decodeErr)
                return await finish(failure: BleTransactionError(reason: .decodeFailed, detail: decodeErr.description))
            }
        }

        // Step 6: Resumable Level-0 Raw 5 s Closure Chunks (skip already-saved chunk indices!)
        if includeLevel0Raw && rawCount > 0 {
            for c in 0..<rawCount {
                if alreadySavedRawChunkIndices.contains(c) { continue }
                if totalBytesRead >= GaiaBleSpec.maxGattPullBytes { break }
                await callbacks.onPhase("Saving detailed log \(c + 1)/\(rawCount)…", c, rawCount)

                let chunkBytes: Data
                do {
                    chunkBytes = try await readCharacteristicUnlocked(
                        serviceUUID: GaiaBleSpec.serviceUUID,
                        characteristicUUID: GaiaBleSpec.charRawL0ChunkUUIDs[c]
                    )
                } catch let err as BleTransactionError {
                    return await finish(
                        failure: err,
                        failedDuringRawChunks: true,
                        expectedRawChunkCount: rawCount
                    )
                } catch {
                    return await finish(
                        failure: BleTransactionError(reason: .connectionDropped, detail: "\(error)"),
                        failedDuringRawChunks: true,
                        expectedRawChunkCount: rawCount
                    )
                }
                totalBytesRead += chunkBytes.count

                switch GaiaAdvDecoder.decodeRawL0Chunk(chunkBytes) {
                case .success(let chunk):
                    if chunk.cycleSeq == manifest.latestFrame.latestCycleSeq {
                        await callbacks.onRawChunk(chunk)
                    }
                case .failure(let decodeErr):
                    await callbacks.onDecodeRejected(decodeErr)
                    return await finish(
                        failure: BleTransactionError(reason: .decodeFailed, detail: decodeErr.description),
                        failedDuringRawChunks: true,
                        expectedRawChunkCount: rawCount
                    )
                }
            }
        }

        return await finish(failure: nil, failedDuringRawChunks: false, expectedRawChunkCount: rawCount)
    }

    // MARK: - Internal Unlocked Implementations (Called Only While Holding FIFO Slot)

    fileprivate func connectUnlocked() async throws {
        if let reason = cancelledReason {
            throw BleTransactionError(reason: reason, detail: "Queue cancelled")
        }
        if stateMachine.current == .bluetoothOff {
            throw BleTransactionError(reason: .bluetoothDisabled, detail: "Bluetooth is off")
        }
        guard stateMachine.current == .disconnected || stateMachine.current == .closed else {
            throw BleTransactionError(
                reason: .invalidStateTransition,
                detail: "Cannot connect from state \(stateMachine.current.rawValue)"
            )
        }
        guard stateMachine.transition(to: .connecting) else {
            throw BleTransactionError(reason: .invalidStateTransition, detail: "Illegal transition to connecting")
        }

        var attempt = 0
        while true {
            if let reason = cancelledReason {
                stateMachine.transition(to: .closed)
                await session.forceCloseImmediate()
                throw BleTransactionError(reason: reason, detail: "Cancelled during connect")
            }
            do {
                try await session.connectLe()
                if strategy.postConnectDelayMs > 0 {
                    try? await Task.sleep(nanoseconds: strategy.postConnectDelayMs * 1_000_000)
                }
                stateMachine.transition(to: .connected)
                return
            } catch let err as BleTransactionError {
                if err.isTransientRadioBusy && attempt < strategy.connectTransientMaxRetries {
                    // Bitgatt rule: ALWAYS release client handle BEFORE backing off & retrying!
                    await session.forceCloseImmediate()
                    attempt += 1
                    if strategy.transientRetryBackoffMs > 0 {
                        try? await Task.sleep(nanoseconds: strategy.transientRetryBackoffMs * 1_000_000)
                    }
                    continue
                }
                stateMachine.transition(to: .disconnected)
                await session.forceCloseImmediate()
                throw err
            } catch {
                stateMachine.transition(to: .disconnected)
                await session.forceCloseImmediate()
                throw BleTransactionError(reason: .connectionDropped, detail: "\(error)")
            }
        }
    }

    fileprivate func requestMtuUnlocked(_ desiredMtu: Int) async throws -> Int {
        guard stateMachine.current == .connected else {
            throw BleTransactionError(
                reason: .invalidStateTransition,
                detail: "Cannot request MTU from state \(stateMachine.current.rawValue)"
            )
        }
        stateMachine.transition(to: .requestingMtu)
        do {
            let mtu = try await session.requestMtu(desiredMtu)
            stateMachine.transition(to: .connected)
            return mtu
        } catch {
            // Graceful fallback to default BLE MTU 23 rather than aborting read-only sync
            stateMachine.transition(to: .connected)
            return 23
        }
    }

    fileprivate func discoverServicesUnlocked(requiredServiceUUID: UUID) async throws -> Set<UUID> {
        if let reason = cancelledReason {
            throw BleTransactionError(reason: reason, detail: "Cancelled before discovery")
        }
        guard stateMachine.current == .connected else {
            throw BleTransactionError(
                reason: .invalidStateTransition,
                detail: "Cannot discover services from state \(stateMachine.current.rawValue)"
            )
        }
        stateMachine.transition(to: .discoveringServices)
        do {
            let chars = try await session.discoverServices(requiredServiceUUID: requiredServiceUUID)
            stateMachine.transition(to: .idle)
            return chars
        } catch let err as BleTransactionError {
            stateMachine.transition(to: .disconnected)
            throw err
        } catch {
            stateMachine.transition(to: .disconnected)
            throw BleTransactionError(reason: .serviceNotFound, detail: "\(error)")
        }
    }

    fileprivate func readCharacteristicUnlocked(serviceUUID: UUID, characteristicUUID: UUID) async throws -> Data {
        if let reason = cancelledReason {
            throw BleTransactionError(reason: reason, detail: "Cancelled before read")
        }
        guard GaiaBleSpec.isReadOnlyAllowed(characteristicUUID) else {
            throw BleTransactionError(
                reason: .characteristicNotAllowed,
                detail: "Characteristic \(characteristicUUID.uuidString) is not in GAIA read-only allowlist"
            )
        }
        guard stateMachine.current == .idle else {
            throw BleTransactionError(
                reason: .invalidStateTransition,
                detail: "Cannot read characteristic from state \(stateMachine.current.rawValue)"
            )
        }
        stateMachine.transition(to: .readingCharacteristic)
        do {
            let data = try await session.readCharacteristic(serviceUUID: serviceUUID, characteristicUUID: characteristicUUID)
            if let reason = cancelledReason {
                if reason == .bluetoothDisabled {
                    stateMachine.forceBluetoothOff()
                } else {
                    stateMachine.transition(to: .closed)
                }
                await session.forceCloseImmediate()
                throw BleTransactionError(reason: reason, detail: "Cancelled during read")
            }
            stateMachine.transition(to: .idle)
            // Defensive value copy
            return Data(data)
        } catch let err as BleTransactionError {
            stateMachine.transition(to: .idle)
            throw err
        } catch {
            stateMachine.transition(to: .idle)
            throw BleTransactionError(reason: .readFailed, detail: "\(error)")
        }
    }

    fileprivate func disconnectAndCloseUnlocked() async {
        _ = stateMachine.transition(to: .disconnecting)
        await session.disconnectAndClose()
        await session.forceCloseImmediate()
        if stateMachine.current != .bluetoothOff {
            _ = stateMachine.transition(to: .closed)
        }
    }

    private func cleanupAfterSessionUnlocked() async {
        if stateMachine.current != .closed && stateMachine.current != .disconnected {
            await disconnectAndCloseUnlocked()
        } else {
            await session.forceCloseImmediate()
        }
    }
}

/// Scoped handle passed inside `PeripheralConnectionQueue.runCompositeSession` while the
/// peripheral's exclusive FIFO slot is held. Strictly read-only!
public struct PeripheralSessionScope: Sendable {
    private let queue: PeripheralConnectionQueue

    fileprivate init(queue: PeripheralConnectionQueue) {
        self.queue = queue
    }

    public func connect() async throws {
        try await queue.connectUnlocked()
    }

    public func requestMtu(_ mtu: Int = 517) async throws -> Int {
        try await queue.requestMtuUnlocked(mtu)
    }

    public func discoverServices(requiredServiceUUID: UUID = GaiaBleSpec.serviceUUID) async throws -> Set<UUID> {
        try await queue.discoverServicesUnlocked(requiredServiceUUID: requiredServiceUUID)
    }

    public func readCharacteristic(
        serviceUUID: UUID = GaiaBleSpec.serviceUUID,
        characteristicUUID: UUID
    ) async throws -> Data {
        try await queue.readCharacteristicUnlocked(serviceUUID: serviceUUID, characteristicUUID: characteristicUUID)
    }
}
