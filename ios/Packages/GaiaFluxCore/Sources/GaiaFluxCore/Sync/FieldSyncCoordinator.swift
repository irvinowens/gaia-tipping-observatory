import Foundation

/// Tier 3 Field Sync Coordinator (portable Swift 6 — zero UIKit / CoreBluetooth imports).
///
/// Implements Broadcast-First ingestion (0 s connect via BLE 5.0 Extended Adv) and
/// selective, strictly READ-ONLY GATT backlog + Level-0 raw chunk pulls with
/// immediate per-record commit, exact `saved + remaining == total` resume arithmetic,
/// and Maya-verified friendly non-technical copy.
public final class FieldSyncCoordinator: @unchecked Sendable {
    public let store: any FluxMuleStore
    public let transport: any GaiaBleTransport
    public let strategy: BleQuirkStrategy
    private let clockMs: @Sendable () -> Int64

    private let lock = NSLock()
    private var _chambers: [String: GaiaChamberSnapshot] = [:]
    private var _bluetoothAvailability: BluetoothAvailability = .poweredOn
    private var _isScanning: Bool = false
    private var _queuedUploadCount: Int = 0
    private var _rejectedFrameCount: Int = 0
    private var _activeQueues: [String: PeripheralConnectionQueue] = [:]
    private var _stateChangeHandler: (@Sendable () -> Void)?

    public init(
        store: any FluxMuleStore,
        transport: any GaiaBleTransport,
        strategy: BleQuirkStrategy = BleQuirkStrategy(),
        clockMs: @escaping @Sendable () -> Int64 = { Int64(Date().timeIntervalSince1970 * 1000.0) }
    ) {
        self.store = store
        self.transport = transport
        self.strategy = strategy
        self.clockMs = clockMs
        self._queuedUploadCount = store.getPendingUploads().count
    }

    // MARK: - Thread-Safe State Accessors

    public var chambers: [String: GaiaChamberSnapshot] {
        lock.lock()
        defer { lock.unlock() }
        return _chambers
    }

    public var orderedChambers: [GaiaChamberSnapshot] {
        lock.lock()
        defer { lock.unlock() }
        return _chambers.values.sorted {
            if $0.lastSeenMs != $1.lastSeenMs { return $0.lastSeenMs > $1.lastSeenMs }
            return $0.nodeId < $1.nodeId
        }
    }

    public var bluetoothAvailability: BluetoothAvailability {
        lock.lock()
        defer { lock.unlock() }
        return _bluetoothAvailability
    }

    public var isScanning: Bool {
        lock.lock()
        defer { lock.unlock() }
        return _isScanning
    }

    public var queuedUploadCount: Int {
        lock.lock()
        defer { lock.unlock() }
        return _queuedUploadCount
    }

    public var rejectedFrameCount: Int {
        lock.lock()
        defer { lock.unlock() }
        return _rejectedFrameCount
    }

    public func setStateChangeHandler(_ handler: (@Sendable () -> Void)?) {
        lock.lock()
        _stateChangeHandler = handler
        lock.unlock()
    }

    private func notifyStateChanged() {
        lock.lock()
        let handler = _stateChangeHandler
        lock.unlock()
        handler?()
    }

    // MARK: - Scan Lifecycle & Bluetooth State

    public func startScanning(isSimulated: Bool = false) async throws {
        let avail = await transport.availability
        setBluetoothAvailability(avail)
        guard avail == .poweredOn else {
            throw BleTransactionError(reason: .bluetoothDisabled, detail: "Bluetooth is \(avail.rawValue)")
        }
        try await transport.startScan { [weak self] adv in
            guard let self else { return }
            _ = self.onAdvertisementObserved(adv, isSimulated: isSimulated)
        }
        lock.withLock {
            _isScanning = true
        }
        notifyStateChanged()
    }

    public func stopScanning() async {
        await transport.stopScan()
        lock.withLock {
            _isScanning = false
        }
        notifyStateChanged()
    }

    public func updateBluetoothAvailability(_ availability: BluetoothAvailability) async {
        setBluetoothAvailability(availability)
        let queues: [PeripheralConnectionQueue] = lock.withLock {
            if availability != .poweredOn {
                _isScanning = false
            }
            return Array(_activeQueues.values)
        }
        for q in queues {
            await q.onBluetoothAvailabilityChanged(availability)
        }
        notifyStateChanged()
    }

    private func setBluetoothAvailability(_ availability: BluetoothAvailability) {
        lock.lock()
        _bluetoothAvailability = availability
        lock.unlock()
    }

    // MARK: - Broadcast-First Advertisement Ingestion (0 s Connect)

    /// Ingests a deep-copied BLE scan advertisement with ZERO GATT connection.
    /// Supports both 80-byte `EXT80` frames and 20-byte `LEG20` fallback beacons.
    @discardableResult
    public func onAdvertisementObserved(_ adv: GaiaScanAdvertisement, isSimulated: Bool = false) -> Bool {
        let nowMs = clockMs()

        switch GaiaAdvDecoder.decodeAdvertisement(adv.rawScanRecordCopy) {
        case .success(.extended(let frame)):
            let prevLastSeq = store.lastSyncedSeq(forNodeId: frame.nodeId)
            _ = try? store.saveClosure(
                GaiaClosureRecord(
                    nodeId: frame.nodeId,
                    stationId: frame.stationId,
                    cycleSeq: frame.latestCycleSeq,
                    frame: frame,
                    transport: .bleAdvSummary,
                    capturedAtMs: nowMs
                )
            )
            refreshPendingCountLockedOut()

            let missingHistory = computeMissingBacklog(
                nodeId: frame.nodeId,
                latestSeq: frame.latestCycleSeq,
                backlogCount: frame.backlogCount,
                prevLastSeq: prevLastSeq
            )

            lock.lock()
            let existing = _chambers[frame.nodeId]
            let nextStatus = computeNextStatusAfterAdv(
                existing: existing,
                latestSeq: frame.latestCycleSeq,
                missingHistory: missingHistory
            )
            _chambers[frame.nodeId] = GaiaChamberSnapshot(
                nodeId: frame.nodeId,
                stationId: frame.stationId,
                transportHandle: adv.transportHandle,
                rssiDbm: adv.rssiDbm,
                isLegacyBeacon: false,
                latestFrame: frame,
                latestSeq: frame.latestCycleSeq,
                backlogCount: frame.backlogCount,
                lastSeenMs: nowMs,
                isSimulated: isSimulated,
                syncStatus: nextStatus
            )
            lock.unlock()
            notifyStateChanged()
            return true

        case .success(.legacy(let beacon)):
            let needPull = !store.hasClosure(nodeId: beacon.nodeId, cycleSeq: beacon.latestCycleSeq) || beacon.backlogCount > 1

            lock.lock()
            let existing = _chambers[beacon.nodeId]
            let nextStatus: SyncBannerState
            if case .pulling = existing?.syncStatus {
                nextStatus = existing!.syncStatus
            } else if needPull {
                nextStatus = .historyWaiting(estimatedMissing: max(1, beacon.backlogCount))
            } else {
                nextStatus = .broadcastCaptured
            }
            _chambers[beacon.nodeId] = GaiaChamberSnapshot(
                nodeId: beacon.nodeId,
                stationId: beacon.stationId,
                transportHandle: adv.transportHandle,
                rssiDbm: adv.rssiDbm,
                isLegacyBeacon: true,
                latestFrame: existing?.latestFrame,
                latestSeq: beacon.latestCycleSeq,
                backlogCount: beacon.backlogCount,
                lastSeenMs: nowMs,
                isSimulated: isSimulated,
                syncStatus: nextStatus
            )
            lock.unlock()
            notifyStateChanged()
            return true

        case .failure:
            lock.lock()
            _rejectedFrameCount += 1
            lock.unlock()
            notifyStateChanged()
            return false
        }
    }

    // MARK: - Strictly Read-Only GATT Backlog & Level-0 Raw Pull

    /// Convenience overload resolving anonymous `nodeId` from display `stationId` (e.g. `GAIA-FC-C3D4`).
    public func pullHistoryReadOnly(stationId: String, includeLevel0Raw: Bool = true) async -> SyncBannerState {
        let match: String? = lock.withLock {
            _chambers.values.first { $0.stationId == stationId }?.nodeId
        }
        guard let nodeId = match else {
            return .partialResumable(saved: 0, remaining: 1, reason: "Chamber not in range")
        }
        return await pullHistoryReadOnly(nodeId: nodeId, includeLevel0Raw: includeLevel0Raw)
    }

    /// Runs a serialized, strictly READ-ONLY GATT session to pull missed summary pages
    /// and/or Level-0 raw 5 s closure chunks, committing every verified record immediately
    /// so mid-transfer drops resume cleanly with exact `saved + remaining == total` arithmetic.
    public func pullHistoryReadOnly(nodeId: String, includeLevel0Raw: Bool = true) async -> SyncBannerState {
        guard let chamber: GaiaChamberSnapshot = lock.withLock({ _chambers[nodeId] }) else {
            return .partialResumable(saved: 0, remaining: 1, reason: "Chamber not in range")
        }

        func savedClosuresCount() -> Int {
            store.getClosures(forNodeId: nodeId).count
        }

        let initialSaved = savedClosuresCount()
        let initialExpected = max(chamber.backlogCount, initialSaved, 1)
        updateChamberStatus(
            nodeId: nodeId,
            status: .pulling(completed: initialSaved, total: initialExpected, phaseLabel: "Connecting wirelessly…")
        )

        let session = await transport.openReadOnlySession(for: chamber.transportHandle)
        let queue = PeripheralConnectionQueue(session: session, strategy: strategy)
        registerActiveQueue(nodeId: nodeId, queue: queue)
        defer { unregisterActiveQueue(nodeId: nodeId) }

        // Determine already-saved Level-0 raw chunks for resume deduplication
        let existingSeq = chamber.latestSeq
        let alreadySavedChunks: Set<Int> = existingSeq > 0
            ? Set(store.getRawChunks(forNodeId: nodeId, cycleSeq: existingSeq).keys)
            : []

        let expectedHolder = LockedBox<Int>(initialExpected)
        let latestSeqHolder = LockedBox<UInt32>(existingSeq)

        let callbacks = BacklogReadCallbacks(
            onPhase: { [weak self] phaseLabel, completed, total in
                self?.updateChamberStatus(
                    nodeId: nodeId,
                    status: .pulling(completed: completed, total: max(1, total), phaseLabel: phaseLabel)
                )
            },
            onManifest: { [weak self] manifest in
                guard let self else { return }
                let latest = manifest.latestFrame
                let nowMs = self.clockMs()
                _ = try? self.store.saveClosure(
                    GaiaClosureRecord(
                        nodeId: latest.nodeId,
                        stationId: latest.stationId,
                        cycleSeq: latest.latestCycleSeq,
                        frame: latest,
                        transport: .bleGattSummary,
                        capturedAtMs: nowMs
                    )
                )
                let savedNow = self.store.getClosures(forNodeId: nodeId).count
                let totalNow = max(latest.backlogCount, savedNow, 1)
                expectedHolder.set(totalNow)
                latestSeqHolder.set(latest.latestCycleSeq)
                self.updateChamberLatestFrame(nodeId: nodeId, frame: latest)
                self.updateChamberStatus(
                    nodeId: nodeId,
                    status: .pulling(
                        completed: savedNow,
                        total: totalNow,
                        phaseLabel: "Syncing readings (\(savedNow)/\(totalNow))…"
                    )
                )
                try? self.store.saveResumeCursor(
                    ResumeCursor(
                        nodeId: nodeId,
                        targetSeq: latest.latestCycleSeq,
                        expectedTotal: totalNow,
                        savedClosures: savedNow,
                        savedRawChunks: self.store.getRawChunks(forNodeId: nodeId, cycleSeq: latest.latestCycleSeq).count,
                        updatedAtMs: nowMs
                    )
                )
                self.refreshPendingCountLockedOut()
            },
            onSummaryPage: { [weak self] frames in
                guard let self else { return false }
                let nowMs = self.clockMs()
                var allKnown = true
                for f in frames {
                    let inserted = (try? self.store.saveClosure(
                        GaiaClosureRecord(
                            nodeId: f.nodeId,
                            stationId: f.stationId,
                            cycleSeq: f.latestCycleSeq,
                            frame: f,
                            transport: .bleGattSummary,
                            capturedAtMs: nowMs
                        )
                    )) ?? false
                    if inserted {
                        allKnown = false
                    }
                }
                let savedNow = self.store.getClosures(forNodeId: nodeId).count
                let totalNow = max(expectedHolder.get(), savedNow, 1)
                expectedHolder.set(totalNow)
                self.updateChamberStatus(
                    nodeId: nodeId,
                    status: .pulling(
                        completed: savedNow,
                        total: totalNow,
                        phaseLabel: "Syncing readings (\(savedNow)/\(totalNow))…"
                    )
                )
                try? self.store.saveResumeCursor(
                    ResumeCursor(
                        nodeId: nodeId,
                        targetSeq: latestSeqHolder.get(),
                        expectedTotal: totalNow,
                        savedClosures: savedNow,
                        savedRawChunks: self.store.getRawChunks(forNodeId: nodeId, cycleSeq: latestSeqHolder.get()).count,
                        updatedAtMs: nowMs
                    )
                )
                self.refreshPendingCountLockedOut()
                return allKnown && savedNow >= totalNow
            },
            onRawChunk: { [weak self] chunk in
                guard let self else { return }
                try? self.store.saveRawChunk(nodeId: nodeId, chunk: chunk)
                let savedNow = self.store.getClosures(forNodeId: nodeId).count
                let chunksNow = self.store.getRawChunks(forNodeId: nodeId, cycleSeq: chunk.cycleSeq).count
                try? self.store.saveResumeCursor(
                    ResumeCursor(
                        nodeId: nodeId,
                        targetSeq: chunk.cycleSeq,
                        expectedTotal: expectedHolder.get(),
                        savedClosures: savedNow,
                        savedRawChunks: chunksNow,
                        updatedAtMs: self.clockMs()
                    )
                )
            },
            onDecodeRejected: { [weak self] _ in
                guard let self else { return }
                self.lock.withLock {
                    self._rejectedFrameCount += 1
                }
            }
        )

        let outcome = await queue.executeBacklogPull(
            includeLevel0Raw: includeLevel0Raw,
            alreadySavedRawChunkIndices: alreadySavedChunks,
            callbacks: callbacks
        )

        let finalSaved = savedClosuresCount()
        let finalTotal = max(expectedHolder.get(), finalSaved, 1)
        let finalStatus: SyncBannerState

        if let failure = outcome.failure {
            if failure.isTransientRadioBusy {
                finalStatus = .transientBusy(
                    saved: finalSaved,
                    cooldownSeconds: 3,
                    message: SyncBannerState.transientBusyDefaultMessage
                )
            } else {
                let remaining: Int
                if outcome.failedDuringRawChunks && outcome.expectedRawChunkCount > 0 {
                    let savedChunkIndices = store.getRawChunks(forNodeId: nodeId, cycleSeq: latestSeqHolder.get())
                    let missingChunks = (0..<outcome.expectedRawChunkCount).filter { savedChunkIndices[$0] == nil }.count
                    remaining = max(1, missingChunks)
                } else {
                    remaining = max(1, finalTotal - finalSaved)
                }
                finalStatus = .partialResumable(
                    saved: finalSaved,
                    remaining: remaining,
                    reason: friendlyFailureReason(failure, failedDuringRawChunks: outcome.failedDuringRawChunks)
                )
            }
        } else {
            try? store.clearResumeCursor(forNodeId: nodeId)
            finalStatus = .syncComplete(savedCount: finalSaved)
        }

        refreshPendingCountLockedOut()
        updateChamberStatus(nodeId: nodeId, status: finalStatus)
        return finalStatus
    }

    public func stopActivePull(nodeId: String) async {
        let queue: PeripheralConnectionQueue? = lock.withLock {
            _activeQueues[nodeId]
        }
        if let queue {
            await queue.cancelAll(reason: .cancelled)
        }
    }

    public func clearSimulatedChambers() {
        lock.lock()
        _chambers = _chambers.filter { !$0.value.isSimulated }
        lock.unlock()
        notifyStateChanged()
    }

    public func refreshPendingCount() {
        refreshPendingCountLockedOut()
        notifyStateChanged()
    }

    public func closures(forNodeId nodeId: String) -> [GaiaClosureRecord] {
        store.getClosures(forNodeId: nodeId)
    }

    public func exportCosoreCsv(
        siteLabel: String = "GAIA_FIELD",
        firmwareVersion: String = "1.0.0",
        nodeId: String? = nil,
        quantizePressure: Bool = true
    ) -> String {
        let records = nodeId.map { store.getClosures(forNodeId: $0) } ?? store.getAllClosures()
        return GaiaCsvExporter.exportCosoreCsv(
            records: records,
            siteLabel: siteLabel,
            firmwareVersion: firmwareVersion,
            quantizePressure: quantizePressure
        )
    }

    // MARK: - Private Helpers

    private func computeMissingBacklog(
        nodeId: String,
        latestSeq: UInt32,
        backlogCount: Int,
        prevLastSeq: UInt32?
    ) -> Int {
        if backlogCount <= 1 { return 0 }
        let storedCount = store.getClosures(forNodeId: nodeId).count
        if let prev = prevLastSeq, latestSeq > prev + 1 {
            return min(Int(latestSeq - prev - 1), backlogCount)
        }
        return max(0, backlogCount - storedCount)
    }

    private func computeNextStatusAfterAdv(
        existing: GaiaChamberSnapshot?,
        latestSeq: UInt32,
        missingHistory: Int
    ) -> SyncBannerState {
        if let existing {
            switch existing.syncStatus {
            case .pulling, .partialResumable, .transientBusy:
                return existing.syncStatus
            case .syncComplete where existing.latestSeq == latestSeq:
                return existing.syncStatus
            default:
                break
            }
        }
        return missingHistory > 0 ? .historyWaiting(estimatedMissing: missingHistory) : .broadcastCaptured
    }

    private func friendlyFailureReason(_ err: BleTransactionError, failedDuringRawChunks: Bool) -> String {
        switch err.reason {
        case .bluetoothDisabled:
            return "Bluetooth turned off"
        case .cancelled:
            return "Stopped by user"
        case .timeout:
            return "Transfer timed out — walk closer to resume"
        case .serviceNotFound:
            return "Chamber did not respond — step closer and retry."
        case .decodeFailed:
            return failedDuringRawChunks
                ? "Detailed log error — step closer to resume."
                : "Signal error — step closer and tap Resume."
        case .radioBusyTransient:
            return SyncBannerState.transientBusyDefaultMessage
        case .connectionDropped, .readFailed, .characteristicNotFound, .characteristicNotAllowed,
             .invalidStateTransition, .payloadTooLarge:
            return "Signal dropped — walk closer to resume"
        }
    }

    private func refreshPendingCountLockedOut() {
        let count = store.getPendingUploads().count
        lock.lock()
        _queuedUploadCount = count
        lock.unlock()
    }

    private func updateChamberStatus(nodeId: String, status: SyncBannerState) {
        lock.lock()
        if var cur = _chambers[nodeId] {
            cur.syncStatus = status
            _chambers[nodeId] = cur
        }
        lock.unlock()
        notifyStateChanged()
    }

    private func updateChamberLatestFrame(nodeId: String, frame: GaiaExtendedFrameV1) {
        lock.lock()
        if var cur = _chambers[nodeId] {
            cur.latestFrame = frame
            cur.latestSeq = frame.latestCycleSeq
            cur.backlogCount = frame.backlogCount
            _chambers[nodeId] = cur
        }
        lock.unlock()
        notifyStateChanged()
    }

    private func registerActiveQueue(nodeId: String, queue: PeripheralConnectionQueue) {
        lock.lock()
        _activeQueues[nodeId] = queue
        lock.unlock()
    }

    private func unregisterActiveQueue(nodeId: String) {
        lock.lock()
        _activeQueues.removeValue(forKey: nodeId)
        lock.unlock()
    }
}

private final class LockedBox<T>: @unchecked Sendable {
    private let lock = NSLock()
    private var value: T

    init(_ initial: T) {
        self.value = initial
    }

    func get() -> T {
        lock.lock()
        defer { lock.unlock() }
        return value
    }

    func set(_ newValue: T) {
        lock.lock()
        value = newValue
        lock.unlock()
    }
}
