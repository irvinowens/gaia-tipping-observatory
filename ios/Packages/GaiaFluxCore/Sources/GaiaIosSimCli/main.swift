import Foundation
import GaiaFluxCore
#if canImport(Glibc)
import Glibc
#elseif canImport(Darwin)
import Darwin
#endif

#if DEBUG
private struct SimWalkthroughReport: Codable, Sendable {
    struct StepResult: Codable, Sendable {
        let step: Int
        let name: String
        let passed: Bool
        let summary: String
    }

    let host: String
    let blePort: UInt16
    let controlPort: UInt16
    let sqlitePath: String
    let sqliteJournalMode: String
    let nodeId: String
    let stationId: String
    let steps: [StepResult]
    let finalChamberSnapshot: GaiaChamberSnapshot?
    let persistedClosuresCount: Int
    let persistedRawChunksCount: Int
    let persistedRawSamplesCount: Int
    let attWriteRejectCodeHex: String
    let boardStatusAfterRun: String
    let allPassed: Bool
}

private final class OnceGate: @unchecked Sendable {
    private let lock = NSLock()
    private var resolved = false
    func tryAcquire() -> Bool {
        lock.withLock {
            if resolved { return false }
            resolved = true
            return true
        }
    }
}

private func waitForSingleAdvertisement(
    transport: VirtualL2capBleTransport,
    timeoutSeconds: Double = 5.0
) async throws -> GaiaScanAdvertisement {
    let gate = OnceGate()
    return try await withCheckedThrowingContinuation { cont in
        let finish: @Sendable (Result<GaiaScanAdvertisement, Error>) -> Void = { result in
            guard gate.tryAcquire() else { return }
            Task { await transport.stopScan() }
            switch result {
            case .success(let adv): cont.resume(returning: adv)
            case .failure(let err): cont.resume(throwing: err)
            }
        }

        Task {
            do {
                try await transport.startScan { adv in
                    finish(.success(adv))
                }
            } catch {
                finish(.failure(error))
            }
        }

        Task {
            try? await Task.sleep(nanoseconds: UInt64(timeoutSeconds * 1_000_000_000))
            finish(.failure(BleTransactionError(reason: .timeout, detail: "Timed out waiting for virtual BLE advertisement")))
        }
    }
}

private func runDebugWalkthrough() async -> Int32 {
    let args = CommandLine.arguments
    var host = VirtualBleL2capConfig.host
    var blePort = VirtualBleL2capConfig.blePort
    var ctrlPort = VirtualBleL2capConfig.controlPort
    var dbPath = "/tmp/gaia_ios_sim_\(ProcessInfo.processInfo.processIdentifier).sqlite"

    var i = 1
    while i + 1 < args.count {
        switch args[i] {
        case "--host": host = args[i + 1]
        case "--port": blePort = UInt16(args[i + 1]) ?? blePort
        case "--ctrl-port": ctrlPort = UInt16(args[i + 1]) ?? ctrlPort
        case "--db": dbPath = args[i + 1]
        default: break
        }
        i += 2
    }

    guard VirtualBleL2capConfig.isVirtualBridgeReachable(host: host, port: blePort, timeoutMs: 500) else {
        FileHandle.standardError.write(Data("ERROR: Virtual ESP32-S3 L2CAP bridge not reachable on \(host):\(blePort)\n".utf8))
        return 2
    }

    let ctrl = VirtualEsp32ControlClient(host: host, port: ctrlPort)
    let transport = VirtualL2capBleTransport(host: host, port: blePort)
    var steps: [SimWalkthroughReport.StepResult] = []

    do {
        _ = try ctrl.sendCommand("FAULT CLEAR")
        _ = try ctrl.sendCommand("MODE EXT50")

        // Remove stale DB if present
        try? FileManager.default.removeItem(atPath: dbPath)
        try? FileManager.default.removeItem(atPath: "\(dbPath)-wal")
        try? FileManager.default.removeItem(atPath: "\(dbPath)-shm")

        let store = try SqliteFluxMuleStore(path: dbPath)
        let strategy = BleQuirkStrategy(connectTransientMaxRetries: 1, transientRetryBackoffMs: 120)
        let coord = FieldSyncCoordinator(store: store, transport: transport, strategy: strategy)

        // Step 1: Passive BLE 5.0 Extended Advertising (EXT80, 0 s connect)
        let extAdv = try await waitForSingleAdvertisement(transport: transport)
        let extOk = coord.onAdvertisementObserved(extAdv, isSimulated: true)
        guard let snap1 = coord.orderedChambers.first else {
            throw BleTransactionError(reason: .decodeFailed, detail: "No chamber decoded from EXT80 adv")
        }
        let nodeId = snap1.nodeId
        let stationId = snap1.stationId
        steps.append(.init(
            step: 1,
            name: "BLE 5.0 Extended Adv Discovery (EXT80)",
            passed: extOk && !snap1.isLegacyBeacon && store.getClosures(forNodeId: nodeId).count == 1,
            summary: "Captured \(nodeId) (\(stationId)) seq=#\(snap1.latestSeq) with 0 s connect; 1 closure committed to SQLite (\(store.journalMode))"
        ))

        // Step 2: Full Read-Only L2CAP/ATT/GATT Backlog + Level-0 Raw Pull
        let pullStatus = await coord.pullHistoryReadOnly(nodeId: nodeId, includeLevel0Raw: true)
        let closuresCount = store.getClosures(forNodeId: nodeId).count
        let latestSeq = store.lastSyncedSeq(forNodeId: nodeId) ?? 0
        let rawChunks = store.getRawChunks(forNodeId: nodeId, cycleSeq: latestSeq)
        let rawSamplesCount = rawChunks.values.reduce(0) { $0 + $1.samples.count }
        let step2Ok: Bool
        if case .syncComplete(let saved) = pullStatus {
            step2Ok = saved >= 12 && closuresCount >= 12 && rawChunks.count == 4 && rawSamplesCount == 108
        } else {
            step2Ok = false
        }
        steps.append(.init(
            step: 2,
            name: "Read-Only L2CAP/ATT/GATT Backlog + Level-0 Raw Pull",
            passed: step2Ok,
            summary: "Pulled \(closuresCount) closures + \(rawChunks.count) Level-0 chunks (\(rawSamplesCount) samples) over L2CAP CID 0x0004"
        ))

        // Step 3: Live ATT Write Rejection Security Proof (0x12 -> 0x01 / 0x03)
        let secSession = VirtualL2capGattSession(transportHandle: extAdv.transportHandle, host: host, port: blePort)
        try await secSession.connectLe()
        _ = try await secSession.discoverServices(requiredServiceUUID: GaiaBleSpec.serviceUUID)
        let attErr = try await secSession.probeWriteRejected(characteristicUUID: GaiaBleSpec.charManifestUUID)
        await secSession.disconnectAndClose()
        steps.append(.init(
            step: 3,
            name: "ATT Write Rejection Security Proof",
            passed: attErr == VirtualBleL2capConfig.attErrWriteNotPermitted,
            summary: String(format: "ATT_WRITE_REQ rejected with 0x%02X (WRITE_NOT_PERMITTED)", attErr)
        ))

        // Step 4: BLE 4.2 Legacy Fallback (LEG20 SCAN_RSP)
        _ = try ctrl.sendCommand("MODE LEGACY")
        let legAdv = try await waitForSingleAdvertisement(transport: transport)
        let legDecoded = GaiaAdvDecoder.decodeAdvertisement(legAdv.rawScanRecordCopy)
        let step4Ok: Bool
        if case .success(.legacy(let beacon)) = legDecoded {
            step4Ok = beacon.nodeId == nodeId && beacon.backlogCount >= 12
        } else {
            step4Ok = false
        }
        _ = try ctrl.sendCommand("MODE EXT50")
        steps.append(.init(
            step: 4,
            name: "BLE 4.2 Legacy Beacon Fallback (LEG20)",
            passed: step4Ok,
            summary: "Decoded 20-byte CRC-16-CCITT LEG20 beacon over SCAN_RSP and restored EXT50 mode"
        ))

        // Step 5: Fault Injection — Transient GATT 133 Auto-Recovery
        _ = try ctrl.sendCommand("FAULT GATT133 1")
        let gatt133Status = await coord.pullHistoryReadOnly(nodeId: nodeId, includeLevel0Raw: false)
        let step5Ok: Bool
        if case .syncComplete = gatt133Status {
            step5Ok = true
        } else {
            step5Ok = false
        }
        steps.append(.init(
            step: 5,
            name: "Fault Injection: FAULT GATT133 Auto-Recovery",
            passed: step5Ok,
            summary: "Recovered cleanly from transient radio-busy connect failure via close + backoff retry"
        ))

        // Step 6: Fault Injection — Mid-Transfer Drop + SQLite WAL Reopen Resume Verification
        let resumeDbPath = "\(dbPath).resume.sqlite"
        try? FileManager.default.removeItem(atPath: resumeDbPath)
        try? FileManager.default.removeItem(atPath: "\(resumeDbPath)-wal")
        try? FileManager.default.removeItem(atPath: "\(resumeDbPath)-shm")

        let resumeStore1 = try SqliteFluxMuleStore(path: resumeDbPath)
        let resumeCoord1 = FieldSyncCoordinator(store: resumeStore1, transport: transport, strategy: strategy)
        _ = resumeCoord1.onAdvertisementObserved(extAdv, isSimulated: true)

        _ = try ctrl.sendCommand("FAULT DROP_AFTER_READ 2")
        let partialStatus = await resumeCoord1.pullHistoryReadOnly(nodeId: nodeId, includeLevel0Raw: true)
        var partialOk = false
        var partialDesc = "\(partialStatus)"
        if case .partialResumable(let saved, let remaining, _) = partialStatus {
            let total = saved + remaining
            partialOk = saved == 6 && remaining >= 6 && total == (saved + remaining) && resumeStore1.getClosures(forNodeId: nodeId).count == 6
            partialDesc = "Saved \(saved) of \(total) safely (Resume (\(remaining))); cursor persisted"
        }
        let cursorBeforeRestart = resumeStore1.resumeCursor(forNodeId: nodeId)
        resumeStore1.close()

        // Reopen SQLite from disk (simulating app kill / restart) and resume cleanly
        _ = try ctrl.sendCommand("FAULT CLEAR")
        let resumeStore2 = try SqliteFluxMuleStore(path: resumeDbPath)
        let resumeCoord2 = FieldSyncCoordinator(store: resumeStore2, transport: transport, strategy: strategy)
        _ = resumeCoord2.onAdvertisementObserved(extAdv, isSimulated: true)
        let resumedStatus = await resumeCoord2.pullHistoryReadOnly(nodeId: nodeId, includeLevel0Raw: true)
        let resumedClosures = resumeStore2.getClosures(forNodeId: nodeId).count
        let resumedChunks = resumeStore2.getRawChunks(forNodeId: nodeId, cycleSeq: latestSeq).count
        let step6Ok: Bool
        if case .syncComplete(let saved) = resumedStatus {
            step6Ok = partialOk && cursorBeforeRestart != nil && saved >= 12 && resumedClosures >= 12 && resumedChunks == 4 && resumeStore2.resumeCursor(forNodeId: nodeId) == nil
        } else {
            step6Ok = false
        }
        resumeStore2.close()
        try? FileManager.default.removeItem(atPath: resumeDbPath)
        try? FileManager.default.removeItem(atPath: "\(resumeDbPath)-wal")
        try? FileManager.default.removeItem(atPath: "\(resumeDbPath)-shm")

        steps.append(.init(
            step: 6,
            name: "Fault Injection: DROP_AFTER_READ + SQLite Resume",
            passed: step6Ok,
            summary: "\(partialDesc) -> reopened SQLite WAL DB and resumed to \(resumedClosures) closures + \(resumedChunks) raw chunks"
        ))

        // Step 7: COSORE CSV Export + Privacy / OWASP Check + Board Telemetry Audit
        let csv = coord.exportCosoreCsv(siteLabel: "=CMD|' /C calc'!A0", firmwareVersion: "1.0.0-virt", nodeId: nodeId)
        let boardStatus = try ctrl.sendCommand("STATUS")
        let step7Ok = csv.hasPrefix(GaiaCsvExporter.cosoreHeader)
            && csv.contains("\"'=CMD")
            && csv.contains(",101500,")
            && boardStatus.contains("att_pdus=")
        steps.append(.init(
            step: 7,
            name: "COSORE CSV Export + OWASP + 5 hPa Quantization + Board Audit",
            passed: step7Ok,
            summary: "Exported \(closuresCount) rows with OWASP formula guard & 5 hPa pressure quantization; \(boardStatus)"
        ))

        let report = SimWalkthroughReport(
            host: host,
            blePort: blePort,
            controlPort: ctrlPort,
            sqlitePath: dbPath,
            sqliteJournalMode: store.journalMode,
            nodeId: nodeId,
            stationId: stationId,
            steps: steps,
            finalChamberSnapshot: coord.chambers[nodeId],
            persistedClosuresCount: closuresCount,
            persistedRawChunksCount: rawChunks.count,
            persistedRawSamplesCount: rawSamplesCount,
            attWriteRejectCodeHex: String(format: "0x%02X", attErr),
            boardStatusAfterRun: boardStatus,
            allPassed: steps.allSatisfy(\.passed)
        )
        store.close()

        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        let jsonData = try encoder.encode(report)
        if let jsonStr = String(data: jsonData, encoding: .utf8) {
            print(jsonStr)
        }
        return report.allPassed ? 0 : 1
    } catch {
        FileHandle.standardError.write(Data("ERROR: \(error)\n".utf8))
        return 1
    }
}
#endif

@main
struct GaiaIosSimCliMain {
    static func main() async {
        #if DEBUG
        let exitCode = await runDebugWalkthrough()
        exit(exitCode)
        #else
        print("{\"status\":\"disabled_in_release\",\"message\":\"Virtual L2CAP-over-TCP simulator bridge is compiled out of Release builds.\"}")
        exit(0)
        #endif
    }
}
