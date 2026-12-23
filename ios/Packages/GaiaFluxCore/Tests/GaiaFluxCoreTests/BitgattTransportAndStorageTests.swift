import Foundation
import XCTest
@testable import GaiaFluxCore

// MARK: - In-Memory Mock Read-Only GATT Session & Transport for Unit Tests

private final class MockReadOnlyGattSession: ReadOnlyGattSession, @unchecked Sendable {
    let transportHandle: String
    private let lock = NSLock()

    var characteristics: [UUID: Data] = [:]
    var failFirstConnectsWith133: Int = 0
    var dropAfterReadCount: Int = Int.max
    var readDelayNs: UInt64 = 0
    var onBeforeRead: (@Sendable (UUID) async -> Void)?

    private(set) var connectAttempts: Int = 0
    private(set) var closeCount: Int = 0
    private(set) var readCount: Int = 0
    private(set) var readOrder: [UUID] = []
    private(set) var inFlightReads: Int = 0
    private(set) var maxObservedConcurrency: Int = 0

    init(transportHandle: String = "C6:A1:F0:32:C3:D4") {
        self.transportHandle = transportHandle
    }

    func resetReadTracking(dropAfter: Int = Int.max) {
        lock.lock()
        readCount = 0
        readOrder.removeAll()
        dropAfterReadCount = dropAfter
        lock.unlock()
    }

    func connectLe() async throws {
        let fail133: Bool = lock.withLock {
            connectAttempts += 1
            let shouldFail = failFirstConnectsWith133 > 0
            if shouldFail { failFirstConnectsWith133 -= 1 }
            readCount = 0
            return shouldFail
        }

        if fail133 {
            throw BleTransactionError(reason: .radioBusyTransient, wireStatus: 133, detail: "Simulated transient busy")
        }
    }

    func requestMtu(_ mtu: Int) async throws -> Int {
        min(max(mtu, 23), 517)
    }

    func discoverServices(requiredServiceUUID: UUID) async throws -> Set<UUID> {
        lock.withLock { Set(characteristics.keys) }
    }

    func readCharacteristic(serviceUUID: UUID, characteristicUUID: UUID) async throws -> Data {
        let (hook, delay): ((@Sendable (UUID) async -> Void)?, UInt64) = lock.withLock {
            inFlightReads += 1
            if inFlightReads > maxObservedConcurrency {
                maxObservedConcurrency = inFlightReads
            }
            return (onBeforeRead, readDelayNs)
        }

        defer {
            lock.withLock {
                inFlightReads -= 1
            }
        }

        if let hook {
            await hook(characteristicUUID)
        }
        if delay > 0 {
            try? await Task.sleep(nanoseconds: delay)
        }

        let (shouldDrop, data): (Bool, Data?) = lock.withLock {
            readCount += 1
            readOrder.append(characteristicUUID)
            return (readCount > dropAfterReadCount, characteristics[characteristicUUID])
        }

        if shouldDrop {
            throw BleTransactionError(reason: .connectionDropped, detail: "Simulated mid-transfer drop")
        }
        guard let data else {
            throw BleTransactionError(reason: .characteristicNotFound, detail: characteristicUUID.uuidString)
        }
        return data
    }

    func disconnectAndClose() async {
        lock.withLock { closeCount += 1 }
    }

    func forceCloseImmediate() async {
        lock.withLock { closeCount += 1 }
    }
}

private final class MockGaiaTransport: GaiaBleTransport, @unchecked Sendable {
    let session: MockReadOnlyGattSession
    var availabilityValue: BluetoothAvailability = .poweredOn

    init(session: MockReadOnlyGattSession) {
        self.session = session
    }

    var availability: BluetoothAvailability {
        get async { availabilityValue }
    }

    func startScan(onAdvertisement: @escaping @Sendable (GaiaScanAdvertisement) -> Void) async throws {}
    func stopScan() async {}

    func openReadOnlySession(for transportHandle: String) async -> any ReadOnlyGattSession {
        session
    }
}

private enum MockChamberFixture {
    static func buildDemoChamber(
        nodeUid: UInt32 = 0xA1B2_C3D4,
        latestSeq: UInt32 = 42,
        totalClosures: Int = 12
    ) -> (adv: GaiaScanAdvertisement, latestFrame: GaiaExtendedFrameV1, session: MockReadOnlyGattSession) {
        var frames: [GaiaExtendedFrameV1] = []
        for offset in 0..<totalClosures {
            let seq = latestSeq - UInt32(offset)
            let isBurst = (seq % 4 == 0)
            let f = GaiaExtendedFrameV1(
                nodeUid: nodeUid,
                fwChannelOfficial: true,
                fwDirty: false,
                slsaReproBuild: true,
                ch4Present: true,
                sdHealthy: true,
                rtcSynced: true,
                fwGitShaHex: "feba9e10",
                fwAppShaHex: "11223344",
                latestCycleSeq: seq,
                backlogCount: totalClosures,
                rawL0Chunks: 4,
                tsStartUtc: 1_797_724_800 + Int64(seq) * 1800,
                closureDurS: 540,
                nFitSamples: 96,
                co2DeltaPpm: 142.5,
                tDeltaC: 0.65,
                fco2LinUmolM2S: 3.25 + Double(offset) * 0.1,
                fco2HmrUmolM2S: 3.45 + Double(offset) * 0.1,
                fco2R2: 0.994,
                fco2RmsePpm: 1.8,
                fch4DiffMgcM2D: 24.5,
                fch4EbullMgcM2D: isBurst ? 95.0 : 0.0,
                tMeanC: 19.8,
                rhMeanPct: 84.0,
                pMeanPa: 101_325.0,
                vbatMv: 13_020,
                co2Grade: .gradeA,
                ch4Grade: isBurst ? .ebullitionEvent : .gradeA,
                ch4Regime: isBurst ? .ebullitive : .diffusive,
                chamberModeCode: 1,
                qaFlags: isBurst ? GaiaBleSpec.fluxQaEbullition : 0,
                volMl: 6300,
                areaCm2: 314,
                payloadCrc32: 0
            )
            frames.append(f)
        }

        let latest = frames[0]
        let session = MockReadOnlyGattSession()
        let manifest = GaiaManifest(latestFrame: latest, summaryPageCount: 2, rawChunkCount: 4, firmwareVersion: "1.0.0-mock")
        session.characteristics[GaiaBleSpec.charManifestUUID] = GaiaAdvDecoder.encodeManifest(manifest)
        session.characteristics[GaiaBleSpec.charSummaryPageUUIDs[0]] = GaiaAdvDecoder.encodeSummaryPage(Array(frames[0..<6]))
        session.characteristics[GaiaBleSpec.charSummaryPageUUIDs[1]] = GaiaAdvDecoder.encodeSummaryPage(Array(frames[6..<12]))

        // 4 Level-0 raw chunks (31 + 31 + 31 + 15 = 108 samples)
        for c in 0..<4 {
            let cnt = (c < 3) ? 31 : 15
            var samples: [Level0RawSample] = []
            samples.reserveCapacity(cnt)
            for i in 0..<cnt {
                let sampleIndex = c * 31 + i
                let dtSeconds = Double(sampleIndex * 5)
                let co2WetPpm = 420.0 + Double(sampleIndex) * 1.1
                samples.append(
                    Level0RawSample(
                        dtSeconds: dtSeconds,
                        co2WetPpm: co2WetPpm,
                        tempC: 19.5,
                        rhPct: 83.5,
                        pressPa: 101_325.0,
                        tgsV0V: 0.62,
                        tgsV1V: 2.50,
                        lidClosed: true,
                        ch4Valid: true
                    )
                )
            }
            session.characteristics[GaiaBleSpec.charRawL0ChunkUUIDs[c]] =
                GaiaAdvDecoder.encodeRawL0Chunk(cycleSeq: latest.latestCycleSeq, chunkIndex: c, totalChunks: 4, samples: samples)
        }

        let adv = GaiaScanAdvertisement(
            transportHandle: session.transportHandle,
            deviceName: latest.stationId,
            rssiDbm: -59,
            isLegacy: false,
            rawScanRecordCopy: GaiaAdvDecoder.buildExtAdvPdu(latest),
            observedAtMs: 1_797_724_800_000
        )
        return (adv, latest, session)
    }
}

final class BitgattTransportAndStorageTests: XCTestCase {

    func testGattStateMachineEnforcesReadOnlyLifecycleAndBtOff() {
        var sm = GattStateMachine()
        XCTAssertEqual(sm.current, .disconnected)
        XCTAssertFalse(sm.transition(to: .readingCharacteristic))
        XCTAssertTrue(sm.transition(to: .connecting))
        XCTAssertTrue(sm.transition(to: .connected))
        XCTAssertTrue(sm.transition(to: .requestingMtu))
        XCTAssertTrue(sm.transition(to: .connected))
        XCTAssertTrue(sm.transition(to: .discoveringServices))
        XCTAssertTrue(sm.transition(to: .idle))
        XCTAssertTrue(sm.transition(to: .readingCharacteristic))
        XCTAssertTrue(sm.transition(to: .idle))

        sm.forceBluetoothOff()
        XCTAssertEqual(sm.current, .bluetoothOff)
        XCTAssertFalse(sm.transition(to: .connecting))
        sm.resetAfterBluetoothOn()
        XCTAssertEqual(sm.current, .disconnected)
    }

    func testPeripheralQueueEnforcesStrictlyOneInFlightGattOpAndReadOnlyAllowlist() async throws {
        let session = MockReadOnlyGattSession()
        session.readDelayNs = 15_000_000  // 15 ms per read
        session.characteristics[GaiaBleSpec.charManifestUUID] = Data([0x01, 0x02, 0x03])

        let queue = PeripheralConnectionQueue(session: session)
        try await queue.connect()
        _ = try await queue.discoverServices()

        // Launch 8 concurrent reads — FIFO slot queue MUST guarantee maxObservedConcurrency == 1!
        let results = try await withThrowingTaskGroup(of: Data.self) { group in
            for _ in 0..<8 {
                group.addTask {
                    try await queue.readCharacteristic(characteristicUUID: GaiaBleSpec.charManifestUUID)
                }
            }
            var out: [Data] = []
            for try await item in group { out.append(item) }
            return out
        }

        XCTAssertEqual(results.count, 8)
        XCTAssertEqual(session.maxObservedConcurrency, 1, "Strictly max 1 GATT op in flight per peripheral")

        // Unlisted UUID MUST be rejected before reaching radio
        do {
            _ = try await queue.readCharacteristic(characteristicUUID: UUID())
            XCTFail("Expected characteristicNotAllowed")
        } catch let err as BleTransactionError {
            XCTAssertEqual(err.reason, .characteristicNotAllowed)
        }

        await queue.disconnectAndClose()
        let finalState = await queue.currentState
        XCTAssertEqual(finalState, .closed)
        XCTAssertGreaterThanOrEqual(session.closeCount, 1)
    }

    func testCompositeSessionAlwaysDisconnectsAndClosesOnError() async {
        let session = MockReadOnlyGattSession()
        session.characteristics[GaiaBleSpec.charManifestUUID] = Data([0xAA])
        session.dropAfterReadCount = 0

        let queue = PeripheralConnectionQueue(session: session)
        do {
            try await queue.runCompositeSession { scope in
                try await scope.connect()
                _ = try await scope.discoverServices()
                _ = try await scope.readCharacteristic(characteristicUUID: GaiaBleSpec.charManifestUUID)
            }
            XCTFail("Expected drop error")
        } catch let err as BleTransactionError {
            XCTAssertEqual(err.reason, .connectionDropped)
        } catch {
            XCTFail("Unexpected error \(error)")
        }

        let state = await queue.currentState
        XCTAssertEqual(state, .closed)
        XCTAssertGreaterThanOrEqual(session.closeCount, 1)
    }

    func testSqliteStoreWalModeAtomicCommitAndReopenResumeDurability() throws {
        let tmpPath = "/tmp/gaia_test_wal_\(UUID().uuidString).sqlite"
        defer {
            try? FileManager.default.removeItem(atPath: tmpPath)
            try? FileManager.default.removeItem(atPath: "\(tmpPath)-wal")
            try? FileManager.default.removeItem(atPath: "\(tmpPath)-shm")
        }

        let (_, latest, _) = MockChamberFixture.buildDemoChamber()
        let store1 = try SqliteFluxMuleStore(path: tmpPath)
        XCTAssertEqual(store1.journalMode.lowercased(), "wal")

        let rec = GaiaClosureRecord(
            cycleSeq: latest.latestCycleSeq,
            frame: latest,
            transport: .bleAdvSummary,
            capturedAtMs: 1_797_724_800_000
        )
        XCTAssertTrue(try store1.saveClosure(rec))
        XCTAssertFalse(try store1.saveClosure(rec), "Duplicate (nodeId, cycleSeq) must be ignored")

        let chunk0 = Level0RawChunk(
            cycleSeq: latest.latestCycleSeq,
            chunkIndex: 0,
            totalChunks: 4,
            samples: [
                Level0RawSample(dtSeconds: 0, co2WetPpm: 421.5, tempC: 19.5, rhPct: 83.0, pressPa: 101_325, tgsV0V: 0.62, tgsV1V: 2.5, lidClosed: true, ch4Valid: true)
            ],
            crc32: 0
        )
        try store1.saveRawChunk(nodeId: latest.nodeId, chunk: chunk0)
        try store1.saveResumeCursor(
            ResumeCursor(
                nodeId: latest.nodeId,
                targetSeq: latest.latestCycleSeq,
                expectedTotal: 12,
                savedClosures: 1,
                savedRawChunks: 1,
                updatedAtMs: 1_797_724_800_000
            )
        )
        store1.close()

        // Reopen fresh SQLite handle from disk -> exact data + cursor survive!
        let store2 = try SqliteFluxMuleStore(path: tmpPath)
        XCTAssertEqual(store2.getClosures(forNodeId: latest.nodeId).count, 1)
        XCTAssertEqual(store2.lastSyncedSeq(forNodeId: latest.nodeId), latest.latestCycleSeq)
        XCTAssertEqual(store2.getRawChunks(forNodeId: latest.nodeId, cycleSeq: latest.latestCycleSeq).count, 1)
        let cursor = try XCTUnwrap(store2.resumeCursor(forNodeId: latest.nodeId))
        XCTAssertEqual(cursor.nodeId, "GAIA-Node-A1B2C3D4")
        XCTAssertEqual(cursor.expectedTotal, 12)
        XCTAssertEqual(cursor.savedClosures, 1)

        try store2.markUploaded(nodeId: latest.nodeId, cycleSeq: latest.latestCycleSeq)
        XCTAssertTrue(store2.getPendingUploads().isEmpty)
        try store2.clearResumeCursor(forNodeId: latest.nodeId)
        XCTAssertNil(store2.resumeCursor(forNodeId: latest.nodeId))
        store2.close()
    }

    func testFieldSyncCoordinatorBroadcastLegacyGatt133AndMidTransferResume() async throws {
        let (adv, latest, session) = MockChamberFixture.buildDemoChamber()
        let store = InMemoryFluxMuleStore()
        let transport = MockGaiaTransport(session: session)
        let strategy = BleQuirkStrategy(connectTransientMaxRetries: 1, transientRetryBackoffMs: 10)
        let coord = FieldSyncCoordinator(store: store, transport: transport, strategy: strategy)

        // 1) Broadcast-first 0 s connect & deduplication
        XCTAssertTrue(coord.onAdvertisementObserved(adv))
        XCTAssertEqual(session.connectAttempts, 0)
        XCTAssertEqual(store.getAllClosures().count, 1)
        XCTAssertTrue(coord.onAdvertisementObserved(adv))
        XCTAssertEqual(store.getAllClosures().count, 1)

        // 2) Corrupt advertisement rejected without polluting store
        var corruptData = adv.rawScanRecordCopy
        corruptData[corruptData.count - 5] ^= 0xFF
        let corruptAdv = GaiaScanAdvertisement(
            transportHandle: adv.transportHandle,
            deviceName: adv.deviceName,
            rssiDbm: -60,
            isLegacy: false,
            rawScanRecordCopy: corruptData,
            observedAtMs: adv.observedAtMs
        )
        XCTAssertFalse(coord.onAdvertisementObserved(corruptAdv))
        XCTAssertEqual(coord.rejectedFrameCount, 1)

        // 3) Mid-summary-page drop (Manifest + Page 0 = 2 reads -> 6 saved, 6 remaining -> saved + remaining == 12!)
        session.dropAfterReadCount = 2
        let partial = await coord.pullHistoryReadOnly(nodeId: latest.nodeId, includeLevel0Raw: true)
        guard case .partialResumable(let saved, let remaining, _) = partial else {
            XCTFail("Expected partialResumable, got \(partial)")
            return
        }
        XCTAssertEqual(saved, 6)
        XCTAssertEqual(remaining, 6)
        XCTAssertEqual(saved + remaining, 12)
        XCTAssertEqual(partial.resumableTotal, 12)
        XCTAssertEqual(partial.actionButtonTitle, "Resume (6)")

        // 4) Restore link and resume -> completes all 12 closures + 4 raw chunks
        session.resetReadTracking(dropAfter: Int.max)
        let resumed = await coord.pullHistoryReadOnly(nodeId: latest.nodeId, includeLevel0Raw: true)
        guard case .syncComplete(let completeCount) = resumed else {
            XCTFail("Expected syncComplete, got \(resumed)")
            return
        }
        XCTAssertEqual(completeCount, 12)
        XCTAssertEqual(store.getClosures(forNodeId: latest.nodeId).count, 12)
        XCTAssertEqual(store.getRawChunks(forNodeId: latest.nodeId, cycleSeq: latest.latestCycleSeq).count, 4)

        // 5) Transient GATT 133: 1 failure recovers automatically; 2 failures show friendly transientBusy copy
        session.failFirstConnectsWith133 = 1
        let autoRecovered = await coord.pullHistoryReadOnly(nodeId: latest.nodeId, includeLevel0Raw: false)
        if case .syncComplete = autoRecovered {
            // pass
        } else {
            XCTFail("Expected automatic recovery on single 133, got \(autoRecovered)")
        }

        session.failFirstConnectsWith133 = 2
        let busyState = await coord.pullHistoryReadOnly(nodeId: latest.nodeId, includeLevel0Raw: false)
        guard case .transientBusy(let busySaved, _, let msg) = busyState else {
            XCTFail("Expected transientBusy after exhausting retries, got \(busyState)")
            return
        }
        XCTAssertEqual(busySaved, 12)
        XCTAssertEqual(msg, "Chamber is taking a reading — waiting a moment, then syncing automatically")
    }

    func testMayaVerifiedFriendlyCopyContainsZeroBleJargon() {
        let states: [SyncBannerState] = [
            .broadcastCaptured,
            .historyWaiting(estimatedMissing: 11),
            .pulling(completed: 6, total: 12, phaseLabel: "Syncing readings (6/12)…"),
            .syncComplete(savedCount: 12),
            .partialResumable(saved: 6, remaining: 6, reason: "Signal dropped — walk closer to resume"),
            .transientBusy(saved: 6, cooldownSeconds: 3, message: SyncBannerState.transientBusyDefaultMessage)
        ]

        let forbiddenTerms = ["GATT", "133", "PDU", "EXT80", "LEG20", "MTU", "ATT", "0x"]
        for state in states {
            let texts = [state.headline, state.subtitle, state.actionButtonTitle ?? ""]
            for text in texts {
                for term in forbiddenTerms {
                    XCTAssertFalse(
                        text.localizedCaseInsensitiveContains(term),
                        "Forbidden BLE jargon '\(term)' leaked into user-facing copy: '\(text)'"
                    )
                }
            }
        }
    }
}
