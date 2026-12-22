#if DEBUG
import Foundation
import XCTest
@testable import GaiaFluxCore

/// Live end-to-end integration test driving our portable Swift 6 BLE 5.0 Extended Advertising
/// + Bluetooth Core Spec 5.3 L2CAP (CID `0x0004`) + ATT/GATT Client over TCP against the
/// running C++17 Virtual Adafruit ESP32-S3 board (`/tmp/gaia_virtual_esp32s3` on `127.0.0.1:9400` / `:9401`).
private final class TestOnceGate: @unchecked Sendable {
    private let lock = NSLock()
    private var done = false
    func tryAcquire() -> Bool {
        lock.withLock {
            if done { return false }
            done = true
            return true
        }
    }
}

final class VirtualL2capEndToEndTests: XCTestCase {

    private func receiveOneAdv(transport: VirtualL2capBleTransport, timeoutSec: Double = 5.0) async throws -> GaiaScanAdvertisement {
        let gate = TestOnceGate()
        return try await withCheckedThrowingContinuation { cont in
            let complete: @Sendable (Result<GaiaScanAdvertisement, Error>) -> Void = { result in
                guard gate.tryAcquire() else { return }
                Task { await transport.stopScan() }
                switch result {
                case .success(let adv): cont.resume(returning: adv)
                case .failure(let err): cont.resume(throwing: err)
                }
            }
            Task {
                do {
                    try await transport.startScan { adv in complete(.success(adv)) }
                } catch {
                    complete(.failure(error))
                }
            }
            Task {
                try? await Task.sleep(nanoseconds: UInt64(timeoutSec * 1_000_000_000))
                complete(.failure(BleTransactionError(reason: .timeout, detail: "Timed out waiting for virtual adv")))
            }
        }
    }

    func testLiveVirtualEsp32S3Ext50LegacyAttWriteRejectFaultsAndSqliteResume() async throws {
        try XCTSkipUnless(
            VirtualBleL2capConfig.isVirtualBridgeReachable(timeoutMs: 300),
            "Virtual ESP32-S3 daemon not running on 127.0.0.1:9400"
        )

        let ctrl = VirtualEsp32ControlClient()
        let transport = VirtualL2capBleTransport()
        let strategy = BleQuirkStrategy(connectTransientMaxRetries: 1, transientRetryBackoffMs: 100)

        let dbPath = "/tmp/gaia_e2e_test_\(UUID().uuidString).sqlite"
        let resumeDbPath = "/tmp/gaia_e2e_resume_\(UUID().uuidString).sqlite"
        defer {
            _ = try? ctrl.sendCommand("FAULT CLEAR")
            _ = try? ctrl.sendCommand("MODE EXT50")
            for p in [dbPath, "\(dbPath)-wal", "\(dbPath)-shm", resumeDbPath, "\(resumeDbPath)-wal", "\(resumeDbPath)-shm"] {
                try? FileManager.default.removeItem(atPath: p)
            }
        }

        _ = try ctrl.sendCommand("FAULT CLEAR")
        _ = try ctrl.sendCommand("MODE EXT50")

        // 1) Passive BLE 5.0 Extended Advertising Discovery (EXT80, 0 s connect)
        let store = try SqliteFluxMuleStore(path: dbPath)
        XCTAssertEqual(store.journalMode.lowercased(), "wal")
        let coord = FieldSyncCoordinator(store: store, transport: transport, strategy: strategy)

        let extAdv = try await receiveOneAdv(transport: transport)
        XCTAssertFalse(extAdv.isLegacy)
        XCTAssertTrue(coord.onAdvertisementObserved(extAdv, isSimulated: true))
        let snap = try XCTUnwrap(coord.orderedChambers.first)
        XCTAssertEqual(snap.nodeId, "GAIA-Node-A1B2C3D4")
        XCTAssertEqual(snap.stationId, "GAIA-FC-C3D4")
        XCTAssertEqual(store.getAllClosures().count, 1)

        // 2) Full Read-Only L2CAP/ATT/GATT Pull (MTU 517 + Discovery + 12+ closures + 4 Level-0 raw chunks)
        let syncStatus = await coord.pullHistoryReadOnly(nodeId: snap.nodeId, includeLevel0Raw: true)
        guard case .syncComplete(let savedCount) = syncStatus else {
            XCTFail("Expected syncComplete, got \(syncStatus)")
            return
        }
        XCTAssertGreaterThanOrEqual(savedCount, 12)
        XCTAssertGreaterThanOrEqual(store.getClosures(forNodeId: snap.nodeId).count, 12)
        let latestSeq = try XCTUnwrap(store.lastSyncedSeq(forNodeId: snap.nodeId))
        let rawChunks = store.getRawChunks(forNodeId: snap.nodeId, cycleSeq: latestSeq)
        XCTAssertEqual(rawChunks.count, 4)
        XCTAssertEqual(rawChunks.values.reduce(0) { $0 + $1.samples.count }, 108)

        // 3) BLE 4.2 Legacy Fallback (LEG20 SCAN_RSP)
        _ = try ctrl.sendCommand("MODE LEGACY")
        let legAdv = try await receiveOneAdv(transport: transport)
        XCTAssertTrue(legAdv.isLegacy)
        let legSummary = try GaiaAdvDecoder.decodeAdvertisement(legAdv.rawScanRecordCopy).get()
        XCTAssertTrue(legSummary.isLegacy)
        XCTAssertEqual(legSummary.nodeId, "GAIA-Node-A1B2C3D4")
        XCTAssertGreaterThanOrEqual(legSummary.backlogCount, 12)
        _ = try ctrl.sendCommand("MODE EXT50")

        // 4) Live ATT Write Rejection Security Proof over L2CAP CID 0x0004 (0x12 -> 0x01 / 0x03)
        let secSession = VirtualL2capGattSession(transportHandle: extAdv.transportHandle)
        try await secSession.connectLe()
        _ = try await secSession.discoverServices(requiredServiceUUID: GaiaBleSpec.serviceUUID)
        let attErr = try await secSession.probeWriteRejected(characteristicUUID: GaiaBleSpec.charManifestUUID)
        await secSession.disconnectAndClose()
        XCTAssertEqual(attErr, 0x03, "Virtual ESP32-S3 MUST reject ATT_WRITE_REQ with 0x03 WRITE_NOT_PERMITTED")

        // 5) Live Fault Injection: FAULT GATT133 1 -> automatic close + single backoff retry succeeds!
        _ = try ctrl.sendCommand("FAULT GATT133 1")
        let recovered = await coord.pullHistoryReadOnly(nodeId: snap.nodeId, includeLevel0Raw: false)
        if case .syncComplete = recovered {
            // pass
        } else {
            XCTFail("Expected GATT 133 auto-recovery, got \(recovered)")
        }

        // 5b) FAULT GATT133 2 (exceeds 1 retry) -> friendly non-technical transientBusy copy!
        _ = try ctrl.sendCommand("FAULT GATT133 2")
        let busy = await coord.pullHistoryReadOnly(nodeId: snap.nodeId, includeLevel0Raw: false)
        guard case .transientBusy(_, _, let friendlyMsg) = busy else {
            XCTFail("Expected transientBusy, got \(busy)")
            return
        }
        XCTAssertEqual(friendlyMsg, "Chamber is taking a reading — waiting a moment, then syncing automatically")
        _ = try ctrl.sendCommand("FAULT CLEAR")

        // 6) Live Fault Injection: FAULT DROP_AFTER_READ 2 + SQLite WAL close/reopen + 100% Resume!
        let rStore1 = try SqliteFluxMuleStore(path: resumeDbPath)
        let rCoord1 = FieldSyncCoordinator(store: rStore1, transport: transport, strategy: strategy)
        XCTAssertTrue(rCoord1.onAdvertisementObserved(extAdv, isSimulated: true))

        _ = try ctrl.sendCommand("FAULT DROP_AFTER_READ 2")
        let partial = await rCoord1.pullHistoryReadOnly(nodeId: snap.nodeId, includeLevel0Raw: true)
        guard case .partialResumable(let pSaved, let pRemaining, _) = partial else {
            XCTFail("Expected partialResumable on DROP_AFTER_READ 2, got \(partial)")
            return
        }
        XCTAssertEqual(pSaved, 6)
        XCTAssertGreaterThanOrEqual(pRemaining, 6)
        XCTAssertEqual(partial.resumableTotal, pSaved + pRemaining)
        XCTAssertEqual(rStore1.getClosures(forNodeId: snap.nodeId).count, 6)
        XCTAssertNotNil(rStore1.resumeCursor(forNodeId: snap.nodeId))
        rStore1.close()

        // Clear fault, reopen SQLite WAL DB from disk, resume to 100% completion!
        _ = try ctrl.sendCommand("FAULT CLEAR")
        let rStore2 = try SqliteFluxMuleStore(path: resumeDbPath)
        let rCoord2 = FieldSyncCoordinator(store: rStore2, transport: transport, strategy: strategy)
        XCTAssertTrue(rCoord2.onAdvertisementObserved(extAdv, isSimulated: true))
        let resumed = await rCoord2.pullHistoryReadOnly(nodeId: snap.nodeId, includeLevel0Raw: true)
        guard case .syncComplete(let finalSaved) = resumed else {
            XCTFail("Expected syncComplete after SQLite resume, got \(resumed)")
            return
        }
        XCTAssertGreaterThanOrEqual(finalSaved, 12)
        XCTAssertGreaterThanOrEqual(rStore2.getClosures(forNodeId: snap.nodeId).count, 12)
        XCTAssertEqual(rStore2.getRawChunks(forNodeId: snap.nodeId, cycleSeq: latestSeq).count, 4)
        XCTAssertNil(rStore2.resumeCursor(forNodeId: snap.nodeId))
        rStore2.close()
        store.close()

        let statusLine = try ctrl.sendCommand("STATUS")
        XCTAssertTrue(statusLine.contains("att_pdus="), "Unexpected board status: \(statusLine)")
    }
}
#endif
