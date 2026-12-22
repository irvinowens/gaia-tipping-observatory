import Foundation
import GaiaFluxCore
import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

/// Main-actor SwiftUI ViewModel orchestrating read-only walk-by BLE sync,
/// privacy pre-prompt gating before `CBCentralManager` initialization,
/// offline COSORE CSV export files for native `ShareLink`, optional Keychain-authenticated
/// HTTPS uploads, and an isolated Demo marsh chamber for hardware-free practice.
@MainActor
public final class FieldSyncViewModel: ObservableObject {
    private static let privacyPromptDoneKey = "gaia.ui.bluetoothPrivacyPrePromptCompleted"
    private static let autoSyncPreferenceKey = "gaia.ui.autoSyncEnabled"

    @Published public private(set) var hasCompletedPrivacyPrePrompt: Bool
    @Published public private(set) var bluetoothAvailability: BluetoothAvailability = .unknown
    @Published public private(set) var isScanning: Bool = false
    @Published public private(set) var demoModeActive: Bool = false
    @Published public var autoSyncEnabled: Bool {
        didSet {
            UserDefaults.standard.set(autoSyncEnabled, forKey: Self.autoSyncPreferenceKey)
        }
    }

    @Published public private(set) var chambers: [GaiaChamberSnapshot] = []
    @Published public private(set) var queuedUploadCount: Int = 0
    @Published public private(set) var uploadStatusMessage: String?
    @Published public private(set) var isUploading: Bool = false
    @Published public private(set) var allCsvExportURL: URL?
    @Published public private(set) var syncSuccessCounter: Int = 0
    @Published public private(set) var warningFeedbackCounter: Int = 0

    public let tokenStore: KeychainTokenStore
    private let apiClient: GaiaApiClient
    private let liveTransport: CoreBluetoothTransport
    private let liveCoordinator: FieldSyncCoordinator

    private var demoCoordinator: FieldSyncCoordinator?
    private var activePullTasks: [String: Task<Void, Never>] = [:]
    private var pendingScanAfterPowerOn: Bool = false

    public init(tokenStore: KeychainTokenStore = KeychainTokenStore()) {
        self.tokenStore = tokenStore
        self.apiClient = GaiaApiClient(tokenStore: tokenStore)

        let defaults = UserDefaults.standard
        let priorPromptDone = defaults.bool(forKey: Self.privacyPromptDoneKey)
        self.hasCompletedPrivacyPrePrompt = priorPromptDone
        self.autoSyncEnabled = defaults.bool(forKey: Self.autoSyncPreferenceKey)

        let store = Self.openDurableFieldStore()
        let transport = CoreBluetoothTransport()
        self.liveTransport = transport
        self.liveCoordinator = FieldSyncCoordinator(store: store, transport: transport)

        self.liveCoordinator.setStateChangeHandler { [weak self] in
            Task { @MainActor [weak self] in
                self?.refreshFromActiveCoordinator()
            }
        }

        self.liveTransport.setAvailabilityObserver { [weak self] availability in
            Task { @MainActor [weak self] in
                await self?.handleBluetoothAvailabilityChange(availability)
            }
        }

        // Only query prior state lazily if the user already completed the privacy pre-prompt
        // in an earlier session; never initialize CBCentralManager before explicit consent.
        if priorPromptDone {
            self.liveTransport.initializeBluetoothIfNeeded()
        }

        refreshFromActiveCoordinator()
    }

    private var activeCoordinator: FieldSyncCoordinator {
        if demoModeActive, let demoCoordinator {
            return demoCoordinator
        }
        return liveCoordinator
    }

    // MARK: - Privacy Pre-Prompt & Bluetooth Lifecycle

    /// Invoked by the single primary CTA (`Enable Bluetooth & Scan`) on the zero-GPS privacy card.
    public func acceptPrivacyPrePromptAndScan() {
        hasCompletedPrivacyPrePrompt = true
        UserDefaults.standard.set(true, forKey: Self.privacyPromptDoneKey)
        pendingScanAfterPowerOn = true
        liveTransport.initializeBluetoothIfNeeded()

        if bluetoothAvailability == .poweredOn {
            pendingScanAfterPowerOn = false
            startScanning()
        } else {
            GaiaAccessibility.announce("Enabling read-only Bluetooth listening")
        }
    }

    public func startScanning() {
        if demoModeActive {
            Task {
                try? await activeCoordinator.startScanning(isSimulated: true)
                refreshFromActiveCoordinator()
                GaiaAccessibility.announce("Demo marsh chamber active")
            }
            return
        }

        guard hasCompletedPrivacyPrePrompt else {
            return
        }

        liveTransport.initializeBluetoothIfNeeded()
        if bluetoothAvailability != .poweredOn {
            pendingScanAfterPowerOn = true
            return
        }

        Task {
            do {
                try await liveCoordinator.startScanning(isSimulated: false)
                refreshFromActiveCoordinator()
                GaiaAccessibility.announce("Listening nearby for GAIA Flux Chambers")
            } catch {
                warningFeedbackCounter += 1
                refreshFromActiveCoordinator()
            }
        }
    }

    public func stopScanning() {
        pendingScanAfterPowerOn = false
        Task {
            await activeCoordinator.stopScanning()
            refreshFromActiveCoordinator()
            GaiaAccessibility.announce("Bluetooth listening paused")
        }
    }

    public func openSystemSettings() {
        #if canImport(UIKit)
        guard let url = URL(string: UIApplication.openSettingsURLString) else { return }
        UIApplication.shared.open(url)
        #endif
    }

    // MARK: - Chamber Read-Only Sync & Cancellation

    public func pullHistory(forNodeId nodeId: String, includeLevel0Raw: Bool = true) {
        activePullTasks[nodeId]?.cancel()
        let coordinator = activeCoordinator
        let task = Task { [weak self] in
            let finalStatus = await coordinator.pullHistoryReadOnly(
                nodeId: nodeId,
                includeLevel0Raw: includeLevel0Raw
            )
            guard let self else { return }
            self.activePullTasks.removeValue(forKey: nodeId)
            self.refreshFromActiveCoordinator()
            switch finalStatus {
            case .syncComplete(let savedCount):
                self.syncSuccessCounter += 1
                GaiaAccessibility.announce("All \(savedCount) readings saved safely on iPhone")
            case .partialResumable(let saved, let remaining, _):
                self.warningFeedbackCounter += 1
                let total = saved + remaining
                GaiaAccessibility.announce("Saved \(saved) of \(total), \(remaining) remaining. Walk closer to resume.")
            case .transientBusy:
                self.warningFeedbackCounter += 1
                GaiaAccessibility.announce("Chamber is briefly busy. Saved readings are safe.")
            default:
                break
            }
        }
        activePullTasks[nodeId] = task
    }

    public func stopPull(forNodeId nodeId: String) {
        activePullTasks[nodeId]?.cancel()
        activePullTasks.removeValue(forKey: nodeId)
        let coordinator = activeCoordinator
        Task {
            await coordinator.stopActivePull(nodeId: nodeId)
            refreshFromActiveCoordinator()
            GaiaAccessibility.announce("Sync paused. Previously saved readings remain safe.")
        }
    }

    public func closures(forNodeId nodeId: String) -> [GaiaClosureRecord] {
        activeCoordinator.closures(forNodeId: nodeId)
    }

    // MARK: - Offline Demo Chamber (Isolated In-Memory Store)

    public func toggleDemoMode() {
        if demoModeActive {
            exitDemoMode()
        } else {
            enterDemoMode()
        }
    }

    private func enterDemoMode() {
        Task {
            await liveCoordinator.stopScanning()
            let demoStore = InMemoryFluxMuleStore()
            let demoTransport = DemoMarshChamberTransport()
            let coordinator = FieldSyncCoordinator(store: demoStore, transport: demoTransport)
            coordinator.setStateChangeHandler { [weak self] in
                Task { @MainActor [weak self] in
                    self?.refreshFromActiveCoordinator()
                }
            }
            self.demoCoordinator = coordinator
            self.demoModeActive = true
            self.uploadStatusMessage = nil

            try? await coordinator.startScanning(isSimulated: true)
            refreshFromActiveCoordinator()
            GaiaAccessibility.announce("Demo marsh chamber ready to practice syncing")
        }
    }

    private func exitDemoMode() {
        let existingDemo = demoCoordinator
        demoModeActive = false
        demoCoordinator = nil
        uploadStatusMessage = nil
        Task {
            await existingDemo?.stopScanning()
            refreshFromActiveCoordinator()
            GaiaAccessibility.announce("Exited demo chamber")
        }
    }

    // MARK: - COSORE CSV Export (ShareLink) & Hardened HTTPS Upload

    public func csvFileURL(forNodeId nodeId: String?) -> URL? {
        let coordinator = activeCoordinator
        let records = nodeId.map { coordinator.store.getClosures(forNodeId: $0) } ?? coordinator.store.getAllClosures()
        guard !records.isEmpty else { return nil }

        let csv = coordinator.exportCosoreCsv(
            siteLabel: demoModeActive ? "GAIA_DEMO_MARSH" : "GAIA_FIELD",
            firmwareVersion: "2.1.0-alpha",
            nodeId: nodeId,
            quantizePressure: true
        )
        let rawStem = nodeId ?? "all_chambers"
        let safeStem = String(rawStem.map { ch in
            (ch.isASCII && (ch.isLetter || ch.isNumber || ch == "_" || ch == "-")) ? ch : "_"
        })
        let fileName = "gaia_flux_\(safeStem).csv"
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(fileName)
        do {
            try Data(csv.utf8).write(to: url, options: [.atomic, .completeFileProtectionUnlessOpen])
            return url
        } catch {
            return nil
        }
    }

    public func uploadPendingReadings() {
        guard !isUploading else { return }
        let coordinator = activeCoordinator
        let pending = coordinator.store.getPendingUploads()
        guard !pending.isEmpty else {
            uploadStatusMessage = "All readings are already uploaded."
            return
        }

        let csvPayload = GaiaCsvExporter.exportCosoreCsv(
            records: pending,
            siteLabel: demoModeActive ? "GAIA_DEMO_MARSH" : "GAIA_FIELD",
            firmwareVersion: "2.1.0-alpha",
            quantizePressure: true
        )
        let isSimulated = demoModeActive

        isUploading = true
        Task { [weak self] in
            guard let self else { return }
            let outcome = await self.apiClient.uploadBatchCsv(
                csvPayload,
                recordCount: pending.count,
                containsSimulatedData: isSimulated
            )

            self.isUploading = false
            switch outcome {
            case .uploaded(_, let count):
                for record in pending {
                    try? coordinator.store.markUploaded(nodeId: record.nodeId, cycleSeq: record.cycleSeq)
                }
                coordinator.refreshPendingCount()
                self.uploadStatusMessage = "Uploaded \(count) reading\(count == 1 ? "" : "s") securely ✓"
                self.syncSuccessCounter += 1
                self.refreshFromActiveCoordinator()
                GaiaAccessibility.announce(self.uploadStatusMessage ?? "Upload complete")
            case .sandboxDryRun(_, let reason):
                self.uploadStatusMessage = reason
                GaiaAccessibility.announce(reason)
            case .rejectedPolicy(let reason), .networkFailure(let reason):
                self.uploadStatusMessage = reason
                self.warningFeedbackCounter += 1
                GaiaAccessibility.announce(reason)
            }
        }
    }

    // MARK: - Internal State Synchronization

    private func handleBluetoothAvailabilityChange(_ availability: BluetoothAvailability) async {
        bluetoothAvailability = availability
        await liveCoordinator.updateBluetoothAvailability(availability)
        if availability == .poweredOn && pendingScanAfterPowerOn && !demoModeActive {
            pendingScanAfterPowerOn = false
            try? await liveCoordinator.startScanning(isSimulated: false)
        }
        refreshFromActiveCoordinator()
    }

    private func refreshFromActiveCoordinator() {
        let coordinator = activeCoordinator
        chambers = coordinator.orderedChambers
        isScanning = coordinator.isScanning
        queuedUploadCount = coordinator.queuedUploadCount
        allCsvExportURL = csvFileURL(forNodeId: nil)

        // Optional user-controlled Auto-sync (defaults Off)
        if autoSyncEnabled {
            for chamber in chambers {
                if case .historyWaiting = chamber.syncStatus, activePullTasks[chamber.nodeId] == nil {
                    pullHistory(forNodeId: chamber.nodeId, includeLevel0Raw: true)
                    break
                }
            }
        }
    }

    private static func openDurableFieldStore() -> any FluxMuleStore {
        let baseDir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? FileManager.default.temporaryDirectory
        var appDir = baseDir.appendingPathComponent("GaiaObservatory", isDirectory: true)
        try? FileManager.default.createDirectory(at: appDir, withIntermediateDirectories: true)
        var resourceValues = URLResourceValues()
        resourceValues.isExcludedFromBackup = true
        try? appDir.setResourceValues(resourceValues)
        let dbURL = appDir.appendingPathComponent("flux_mule.sqlite3")
        if let sqlite = try? SqliteFluxMuleStore(path: dbURL.path) {
            return sqlite
        }
        return InMemoryFluxMuleStore()
    }
}

// MARK: - Self-Contained In-Memory Demo Marsh Chamber Transport (Zero Sockets, Zero Network)

private final class DemoMarshChamberTransport: GaiaBleTransport, @unchecked Sendable {
    private let demoFrames: [GaiaExtendedFrameV1]

    init() {
        let baseEpoch: Int64 = 1_767_225_600 // 2026-01-01T00:00:00Z
        var built: [GaiaExtendedFrameV1] = []
        for idx in 1...8 {
            let isBurst = (idx == 6)
            let frame = GaiaExtendedFrameV1(
                nodeUid: 0x1A2B_D301,
                fwChannelOfficial: true,
                fwDirty: false,
                slsaReproBuild: true,
                ch4Present: true,
                sdHealthy: true,
                rtcSynced: true,
                fwGitShaHex: "a41c9e20",
                fwAppShaHex: "90f3b112",
                latestCycleSeq: UInt32(40 + idx),
                backlogCount: 8,
                rawL0Chunks: 0,
                tsStartUtc: baseEpoch + Int64(idx * 1_800),
                closureDurS: 180,
                nFitSamples: 34,
                co2DeltaPpm: 42.5 + Double(idx) * 2.1,
                tDeltaC: 0.14,
                fco2LinUmolM2S: 2.35 + Double(idx) * 0.18,
                fco2HmrUmolM2S: 2.48 + Double(idx) * 0.19,
                fco2R2: 0.994,
                fco2RmsePpm: 0.82,
                fch4DiffMgcM2D: 28.4 + Double(idx) * 1.6,
                fch4EbullMgcM2D: isBurst ? 64.0 : 0.0,
                tMeanC: 16.8,
                rhMeanPct: 82.4,
                pMeanPa: 101_325.0,
                vbatMv: 13_180,
                co2Grade: .gradeA,
                ch4Grade: isBurst ? .ebullitionEvent : .gradeA,
                ch4Regime: isBurst ? .ebullitive : .diffusive,
                chamberModeCode: 1,
                qaFlags: isBurst ? GaiaBleSpec.fluxQaEbullition : 0,
                volMl: 4_200,
                areaCm2: 314,
                payloadCrc32: 0
            )
            // Round-trip through encoder/decoder so CRC-32 is authentic.
            let wire = GaiaAdvDecoder.encodeExtendedFrame(frame)
            if case .success(let verified) = GaiaAdvDecoder.decodeExtendedFrame(wire) {
                built.append(verified)
            }
        }
        self.demoFrames = built
    }

    var availability: BluetoothAvailability {
        get async { .poweredOn }
    }

    func startScan(onAdvertisement: @escaping @Sendable (GaiaScanAdvertisement) -> Void) async throws {
        guard let latest = demoFrames.last else { return }
        let pdu = GaiaAdvDecoder.buildExtAdvPdu(latest)
        let adv = GaiaScanAdvertisement(
            transportHandle: "demo-marsh-chamber",
            deviceName: latest.stationId,
            rssiDbm: -61,
            isLegacy: false,
            rawScanRecordCopy: pdu,
            observedAtMs: Int64(Date().timeIntervalSince1970 * 1_000.0)
        )
        onAdvertisement(adv)
    }

    func stopScan() async {}

    func openReadOnlySession(for transportHandle: String) async -> any ReadOnlyGattSession {
        DemoMarshReadOnlySession(transportHandle: transportHandle, frames: demoFrames)
    }
}

private final class DemoMarshReadOnlySession: ReadOnlyGattSession, @unchecked Sendable {
    let transportHandle: String
    private let frames: [GaiaExtendedFrameV1]

    init(transportHandle: String, frames: [GaiaExtendedFrameV1]) {
        self.transportHandle = transportHandle
        self.frames = frames
    }

    func connectLe() async throws {
        try? await Task.sleep(nanoseconds: 180_000_000)
    }

    func requestMtu(_ mtu: Int) async throws -> Int {
        517
    }

    func discoverServices(requiredServiceUUID: UUID) async throws -> Set<UUID> {
        [
            GaiaBleSpec.charManifestUUID,
            GaiaBleSpec.charSummaryPageUUIDs[0],
            GaiaBleSpec.charSummaryPageUUIDs[1]
        ]
    }

    func readCharacteristic(serviceUUID: UUID, characteristicUUID: UUID) async throws -> Data {
        try? await Task.sleep(nanoseconds: 220_000_000)
        let newestFirst = Array(frames.reversed())
        if characteristicUUID == GaiaBleSpec.charManifestUUID, let latest = newestFirst.first {
            let manifest = GaiaManifest(
                latestFrame: latest,
                summaryPageCount: 2,
                rawChunkCount: 0,
                firmwareVersion: "2.1.0-alpha"
            )
            return GaiaAdvDecoder.encodeManifest(manifest)
        }
        if characteristicUUID == GaiaBleSpec.charSummaryPageUUIDs[0] {
            return GaiaAdvDecoder.encodeSummaryPage(Array(newestFirst.prefix(6)))
        }
        if characteristicUUID == GaiaBleSpec.charSummaryPageUUIDs[1] {
            return GaiaAdvDecoder.encodeSummaryPage(Array(newestFirst.dropFirst(6)))
        }
        throw BleTransactionError(reason: .characteristicNotFound, detail: "Unused demo page")
    }

    func disconnectAndClose() async {}
    func forceCloseImmediate() async {}
}
