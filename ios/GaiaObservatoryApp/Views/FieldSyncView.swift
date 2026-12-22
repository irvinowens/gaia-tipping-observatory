import GaiaFluxCore
import SwiftUI

/// Primary Field Sync Tab (`sensor.tag.radiowaves.forward`) implementing the 10-point Apple HIG + UX spec:
/// - Tappable `REV 2.1 · ALPHA PRE-BENCH` amber capsule opening epistemic-scope sheet
/// - Zero-GPS Bluetooth privacy pre-prompt before `CBCentralManager` init (`Enable Bluetooth & Scan`)
/// - Amber recovery card for Bluetooth Off / Unauthorized with 1-tap `Open Settings`
/// - Single unambiguous primary CTA (`Scan Nearby` -> `Sync Readings` -> `Resume (N)`)
///   with exact `Saved X of Y · Z remaining` arithmetic
/// - Native `ShareLink(item: csvURL)` for COSORE CSV export & `.sensoryFeedback(.success, ...)`
/// - Dynamic Type AX3 (`ViewThatFits`), VoiceOver labels/values, Reduce Motion, and ZERO BLE jargon.
public struct FieldSyncView: View {
    @ObservedObject private var viewModel: FieldSyncViewModel
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @State private var selectedChamberId: String?
    @State private var showEpistemicSheet = false

    public init(viewModel: FieldSyncViewModel) {
        self.viewModel = viewModel
    }

    private var selectedChamber: GaiaChamberSnapshot? {
        guard let selectedChamberId else { return nil }
        return viewModel.chambers.first { $0.nodeId == selectedChamberId }
    }

    private var allVisibleChambersSynced: Bool {
        guard !viewModel.chambers.isEmpty else { return false }
        return viewModel.chambers.allSatisfy { chamber in
            switch chamber.syncStatus {
            case .syncComplete, .broadcastCaptured:
                return true
            default:
                return false
            }
        }
    }

    public var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                // Header Row: Alpha Pre-Bench Capsule + User Control Toggles
                headerControlBar

                // Section A: Pinned Offline Storage, Share CSV & Upload Queue Banner
                if viewModel.queuedUploadCount > 0 || viewModel.uploadStatusMessage != nil {
                    offlineQueueBanner
                }

                // Section B: Zero-GPS Bluetooth Privacy Pre-Prompt (BEFORE CBCentralManager init)
                if !viewModel.hasCompletedPrivacyPrePrompt && !viewModel.demoModeActive {
                    bluetoothPrivacyPrePromptCard
                }

                // Section C: Bluetooth Off / Unauthorized Amber Recovery Card (1-tap Open Settings)
                if !viewModel.demoModeActive && viewModel.hasCompletedPrivacyPrePrompt {
                    if viewModel.bluetoothAvailability == .poweredOff || viewModel.bluetoothAvailability == .unauthorized {
                        bluetoothRecoveryCard
                    } else if viewModel.bluetoothAvailability == .unsupported {
                        bluetoothUnsupportedCard
                    }
                }

                // Section D: Calm Walk-By Scan Control Card
                if viewModel.hasCompletedPrivacyPrePrompt || viewModel.demoModeActive {
                    scanControlCard
                }

                // Section E: Calm Empty State with 1-tap Demo Chamber CTA
                if viewModel.chambers.isEmpty {
                    emptyStateCard
                } else {
                    // Section F: Nearby Chamber Cards
                    LazyVStack(spacing: 12) {
                        ForEach(viewModel.chambers) { chamber in
                            NearbyChamberCard(
                                chamber: chamber,
                                onOpenDetails: { selectedChamberId = chamber.nodeId },
                                onSync: { viewModel.pullHistory(forNodeId: chamber.nodeId, includeLevel0Raw: true) },
                                onStop: { viewModel.stopPull(forNodeId: chamber.nodeId) }
                            )
                        }
                    }
                }

                GaiaEditorialFooter(compact: true)
            }
            .padding(16)
        }
        .background(GaiaPalette.canvas.ignoresSafeArea())
        .navigationTitle("Field Sync")
        .navigationBarTitleDisplayMode(.large)
        .gaiaSuccessFeedback(trigger: viewModel.syncSuccessCounter)
        .gaiaWarningFeedback(trigger: viewModel.warningFeedbackCounter)
        .sheet(isPresented: $showEpistemicSheet) {
            EpistemicScopeSheet()
        }
        .sheet(
            isPresented: Binding(
                get: { selectedChamber != nil },
                set: { isPresented in
                    if !isPresented {
                        selectedChamberId = nil
                    }
                }
            )
        ) {
            if let chamber = selectedChamber {
                ChamberDetailSheet(
                    chamber: chamber,
                    closures: viewModel.closures(forNodeId: chamber.nodeId),
                    csvFileURL: viewModel.csvFileURL(forNodeId: chamber.nodeId),
                    onResync: {
                        viewModel.pullHistory(forNodeId: chamber.nodeId, includeLevel0Raw: true)
                    }
                )
            }
        }
        .transaction { tx in
            if reduceMotion {
                tx.animation = nil
            }
        }
    }

    // MARK: - Subviews

    private var headerControlBar: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 10) {
                AlphaPreBenchCapsule { showEpistemicSheet = true }
                Spacer(minLength: 4)
                autoSyncChip
                demoChip
            }
            VStack(alignment: .leading, spacing: 8) {
                AlphaPreBenchCapsule { showEpistemicSheet = true }
                HStack(spacing: 8) {
                    autoSyncChip
                    demoChip
                }
            }
        }
    }

    private var autoSyncChip: some View {
        Button {
            viewModel.autoSyncEnabled.toggle()
            GaiaAccessibility.announce(viewModel.autoSyncEnabled ? "Auto-sync enabled" : "Auto-sync off")
        } label: {
            Text(viewModel.autoSyncEnabled ? "Auto-sync: On" : "Auto-sync: Off")
                .font(.caption.weight(.semibold))
                .foregroundStyle(viewModel.autoSyncEnabled ? GaiaPalette.emerald : GaiaPalette.inkSecondary)
                .padding(.horizontal, 12)
                .frame(minHeight: 44)
                .background(
                    viewModel.autoSyncEnabled ? GaiaPalette.emeraldSoft : GaiaPalette.card,
                    in: Capsule(style: .continuous)
                )
                .overlay(
                    Capsule(style: .continuous)
                        .strokeBorder(
                            viewModel.autoSyncEnabled ? GaiaPalette.emerald.opacity(0.45) : GaiaPalette.hairline,
                            lineWidth: 1
                        )
                )
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Auto-sync")
        .accessibilityValue(viewModel.autoSyncEnabled ? "On" : "Off")
    }

    private var demoChip: some View {
        Button {
            viewModel.toggleDemoMode()
        } label: {
            HStack(spacing: 5) {
                Image(systemName: "flask")
                    .font(.caption)
                    .accessibilityHidden(true)
                Text("Demo")
                    .font(.caption.weight(.semibold))
            }
            .foregroundStyle(viewModel.demoModeActive ? GaiaPalette.cerulean : GaiaPalette.inkSecondary)
            .padding(.horizontal, 12)
            .frame(minHeight: 44)
            .background(
                viewModel.demoModeActive ? GaiaPalette.ceruleanSoft : GaiaPalette.card,
                in: Capsule(style: .continuous)
            )
            .overlay(
                Capsule(style: .continuous)
                    .strokeBorder(
                        viewModel.demoModeActive ? GaiaPalette.cerulean.opacity(0.5) : GaiaPalette.hairline,
                        lineWidth: 1
                    )
            )
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Demo chamber mode")
        .accessibilityValue(viewModel.demoModeActive ? "Active" : "Off")
    }

    private var offlineQueueBanner: some View {
        let uploadedMsg = viewModel.uploadStatusMessage?.localizedCaseInsensitiveContains("Uploaded") == true
        let showCalmGreen = uploadedMsg || allVisibleChambersSynced

        return VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                Text(queueHeadline)
                    .font(.subheadline.weight(.semibold).monospacedDigit())
                    .foregroundStyle(GaiaPalette.ink)

                Text(
                    viewModel.uploadStatusMessage ?? (
                        allVisibleChambersSynced
                            ? "Safe to leave the marsh — share CSV or tap Upload whenever you have internet."
                            : "Offline-safe — export COSORE CSV or tap Upload when you have internet."
                    )
                )
                .font(.footnote)
                .foregroundStyle(GaiaPalette.inkSecondary)
            }

            ViewThatFits(in: .horizontal) {
                HStack(spacing: 10) {
                    if let csvURL = viewModel.allCsvExportURL {
                        shareAllCsvLink(csvURL: csvURL)
                    }
                    if viewModel.queuedUploadCount > 0 {
                        uploadNowButton
                    }
                }
                VStack(spacing: 10) {
                    if let csvURL = viewModel.allCsvExportURL {
                        shareAllCsvLink(csvURL: csvURL)
                    }
                    if viewModel.queuedUploadCount > 0 {
                        uploadNowButton
                    }
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .gaiaCard(
            background: showCalmGreen ? GaiaPalette.emeraldSoft : GaiaPalette.amberSoft,
            border: (showCalmGreen ? GaiaPalette.emerald : GaiaPalette.amber).opacity(0.35),
            cornerRadius: 14
        )
    }

    private var queueHeadline: String {
        switch viewModel.queuedUploadCount {
        case 0:
            return "All readings uploaded ✓"
        case 1:
            return "1 reading saved on iPhone"
        default:
            return "\(viewModel.queuedUploadCount) readings saved on iPhone"
        }
    }

    private func shareAllCsvLink(csvURL: URL) -> some View {
        ShareLink(
            item: csvURL,
            subject: Text("GAIA Observatory COSORE Field Export"),
            message: Text("Offline-captured CO₂ and methane flux readings exported from GAIA Observatory.")
        ) {
            Label("Share CSV", systemImage: "square.and.arrow.up")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(GaiaPalette.ink)
                .frame(maxWidth: .infinity, minHeight: 44)
                .padding(.horizontal, 14)
                .background(GaiaPalette.card, in: Capsule(style: .continuous))
                .overlay(
                    Capsule(style: .continuous)
                        .strokeBorder(GaiaPalette.ink.opacity(0.3), lineWidth: 1)
                )
        }
        .accessibilityLabel("Share COSORE CSV file")
    }

    private var hasActiveChamberPrimaryCta: Bool {
        viewModel.chambers.contains { chamber in
            switch chamber.syncStatus {
            case .historyWaiting, .partialResumable:
                return true
            default:
                return false
            }
        }
    }

    @ViewBuilder
    private var uploadNowButton: some View {
        let buttonLabel = HStack(spacing: 6) {
            if viewModel.isUploading {
                ProgressView()
                    .tint(hasActiveChamberPrimaryCta ? GaiaPalette.emerald : GaiaPalette.onAccent)
            } else {
                Image(systemName: "icloud.and.arrow.up")
                    .accessibilityHidden(true)
            }
            Text(viewModel.isUploading ? "Uploading…" : "Upload")
        }
        .frame(maxWidth: .infinity)

        if hasActiveChamberPrimaryCta {
            Button {
                viewModel.uploadPendingReadings()
            } label: {
                buttonLabel
            }
            .buttonStyle(GaiaSecondaryPillButtonStyle(accentColor: GaiaPalette.emerald))
            .disabled(viewModel.isUploading)
        } else {
            Button {
                viewModel.uploadPendingReadings()
            } label: {
                buttonLabel
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(GaiaPalette.onAccent)
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .padding(.horizontal, 14)
                    .background(GaiaPalette.emerald, in: Capsule(style: .continuous))
            }
            .buttonStyle(.plain)
            .disabled(viewModel.isUploading)
        }
    }

    private var bluetoothPrivacyPrePromptCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("ZERO-TRACKING PRIVACY · REQUIRED ONCE")
                .font(GaiaTypography.eyebrow)
                .foregroundStyle(GaiaPalette.cerulean)
                .padding(.horizontal, 10)
                .padding(.vertical, 4)
                .background(GaiaPalette.ceruleanSoft, in: Capsule(style: .continuous))

            HStack(spacing: 10) {
                Image(systemName: "lock.shield.fill")
                    .font(.title3)
                    .foregroundStyle(GaiaPalette.cerulean)
                    .accessibilityHidden(true)
                Text("Uses Bluetooth only — NEVER asks for GPS or Location")
                    .font(.headline)
                    .foregroundStyle(GaiaPalette.ink)
            }

            Text("GAIA Observatory listens in strictly read-only mode to save CO₂ and methane readings from nearby Flux Chambers. It never pairs with chambers, never sends commands, and never requests Location access.")
                .font(.subheadline)
                .foregroundStyle(GaiaPalette.inkSecondary)

            Button {
                viewModel.acceptPrivacyPrePromptAndScan()
            } label: {
                Label("Enable Bluetooth & Scan", systemImage: "dot.radiowaves.left.and.right")
            }
            .buttonStyle(GaiaPrimaryPillButtonStyle())
            .padding(.top, 2)
        }
        .padding(16)
        .gaiaCard(border: GaiaPalette.cerulean.opacity(0.5))
    }

    private var bluetoothRecoveryCard: some View {
        let isDenied = viewModel.bluetoothAvailability == .unauthorized
        return VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top, spacing: 10) {
                Image(systemName: isDenied ? "hand.raised.fill" : "bolt.slash.fill")
                    .font(.title3)
                    .foregroundStyle(GaiaPalette.amber)
                    .accessibilityHidden(true)

                VStack(alignment: .leading, spacing: 4) {
                    Text(isDenied ? "Bluetooth access is off" : "Bluetooth is turned off")
                        .font(.headline)
                        .foregroundStyle(GaiaPalette.ink)
                    Text(
                        isDenied
                            ? "Allow Bluetooth in Settings so your iPhone can listen read-only for nearby GAIA chambers. Location is never requested."
                            : "Turn on Bluetooth in Settings or Control Center to hear nearby GAIA chambers. Saved readings stay safe on your iPhone."
                    )
                    .font(.footnote)
                    .foregroundStyle(GaiaPalette.inkSecondary)
                }
            }

            Button {
                viewModel.openSystemSettings()
            } label: {
                Label("Open Settings", systemImage: "gear")
            }
            .buttonStyle(GaiaPrimaryPillButtonStyle(backgroundColor: GaiaPalette.amber, foregroundColor: GaiaPalette.onAccent))
        }
        .padding(16)
        .gaiaCard(background: GaiaPalette.amberSoft, border: GaiaPalette.amber.opacity(0.45))
    }

    private var bluetoothUnsupportedCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Bluetooth unavailable on this device")
                .font(.headline)
                .foregroundStyle(GaiaPalette.ink)
            Text("You can still explore the Observatory or practice field workflows using Demo Chamber mode.")
                .font(.footnote)
                .foregroundStyle(GaiaPalette.inkSecondary)
        }
        .padding(16)
        .gaiaCard(background: GaiaPalette.amberSoft, border: GaiaPalette.amber.opacity(0.45))
    }

    private var scanControlCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 10) {
                Circle()
                    .fill(statusDotColor)
                    .frame(width: 11, height: 11)
                    .accessibilityHidden(true)

                VStack(alignment: .leading, spacing: 2) {
                    Text(scanHeadline)
                        .font(.headline)
                        .monospacedDigit()
                        .foregroundStyle(GaiaPalette.ink)
                    Text(
                        viewModel.isScanning
                            ? "Listening wirelessly · Read-only & automatic (no pairing)"
                            : "Automatic walk-by capture · No Bluetooth pairing"
                    )
                    .font(.footnote)
                    .foregroundStyle(GaiaPalette.inkMuted)
                }
            }

            if viewModel.isScanning {
                Button {
                    viewModel.stopScanning()
                } label: {
                    Label("Pause Listening", systemImage: "pause.fill")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(GaiaSecondaryPillButtonStyle(accentColor: GaiaPalette.ink))
            } else {
                Button {
                    viewModel.startScanning()
                } label: {
                    Label("Scan Nearby", systemImage: "sensor.tag.radiowaves.forward")
                }
                .buttonStyle(GaiaPrimaryPillButtonStyle())
            }

            if viewModel.demoModeActive {
                HStack(spacing: 10) {
                    Text("Demo marsh chamber active — practice syncing with no hardware.")
                        .font(.footnote)
                        .foregroundStyle(GaiaPalette.cerulean)
                    Spacer()
                    Button("Exit") {
                        viewModel.toggleDemoMode()
                    }
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(GaiaPalette.cerulean)
                    .frame(minWidth: 44, minHeight: 44)
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(GaiaPalette.ceruleanSoft, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
            }
        }
        .padding(16)
        .gaiaCard()
    }

    private var statusDotColor: Color {
        if viewModel.isScanning { return GaiaPalette.emerald }
        if viewModel.bluetoothAvailability == .poweredOff || viewModel.bluetoothAvailability == .unauthorized {
            return GaiaPalette.terracotta
        }
        return GaiaPalette.inkMuted
    }

    private var scanHeadline: String {
        if viewModel.isScanning {
            switch viewModel.chambers.count {
            case 0: return "Listening for nearby chambers…"
            case 1: return "1 chamber nearby"
            default: return "\(viewModel.chambers.count) chambers nearby"
            }
        }
        return "Ready to sync nearby chambers"
    }

    private var emptyStateCard: some View {
        VStack(spacing: 12) {
            Image(systemName: "sensor.tag.radiowaves.forward")
                .font(.largeTitle)
                .foregroundStyle(GaiaPalette.emerald)
                .accessibilityHidden(true)

            Text("No GAIA chambers heard yet")
                .font(.headline)
                .foregroundStyle(GaiaPalette.ink)
                .multilineTextAlignment(.center)

            Text("Walk within 10 m (30 ft) of a powered GAIA Flux Chamber. Your iPhone saves readings automatically—no Bluetooth pairing needed.")
                .font(.subheadline)
                .foregroundStyle(GaiaPalette.inkSecondary)
                .multilineTextAlignment(.center)

            Button {
                viewModel.toggleDemoMode()
            } label: {
                Label("Try Demo Chamber", systemImage: "flask")
            }
            .buttonStyle(GaiaSecondaryPillButtonStyle(accentColor: GaiaPalette.cerulean))
            .padding(.top, 2)

            Text("No hardware needed — practice with a simulated marsh chamber.")
                .font(.caption)
                .foregroundStyle(GaiaPalette.inkMuted)
                .multilineTextAlignment(.center)
        }
        .padding(20)
        .frame(maxWidth: .infinity)
        .gaiaCard()
    }
}

// MARK: - Nearby Chamber Card

private struct NearbyChamberCard: View {
    let chamber: GaiaChamberSnapshot
    let onOpenDetails: () -> Void
    let onSync: () -> Void
    let onStop: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            // Card Header
            Button(action: onOpenDetails) {
                VStack(alignment: .leading, spacing: 6) {
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text(chamber.stationId)
                            .font(.headline)
                            .foregroundStyle(GaiaPalette.ink)
                            .lineLimit(1)
                        Spacer()
                        signalAndBatteryText
                    }

                    HStack(spacing: 8) {
                        provenancePill
                        if let frame = chamber.latestFrame {
                            Text(frame.friendlyChamberMode)
                                .font(.footnote)
                                .foregroundStyle(GaiaPalette.inkMuted)
                                .lineLimit(1)
                        }
                        Spacer()
                        Image(systemName: "chevron.right")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(GaiaPalette.inkMuted)
                            .accessibilityHidden(true)
                    }
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("\(chamber.stationId) details")
            .accessibilityHint("Opens full gas graph and CSV export sheet.")

            // Live Broadcast Telemetry Strip (adaptive for AX3)
            if let frame = chamber.latestFrame {
                telemetryStrip(frame: frame)
            }

            // Adaptive Single-Primary-CTA Sync Footer
            syncStatusFooter
        }
        .padding(16)
        .gaiaCard()
    }

    private var signalAndBatteryText: some View {
        let batterySuffix = chamber.latestFrame?.batteryPercent.map { " · \($0)% bat" } ?? ""
        let isSignalLost: Bool = {
            if case .partialResumable = chamber.syncStatus { return true }
            return false
        }()
        let lowBattery = (chamber.latestFrame?.batteryPercent ?? 100) < 20
        let color: Color = (isSignalLost || lowBattery) ? GaiaPalette.terracotta : GaiaPalette.inkSecondary

        return Text("\(chamber.signalStrengthLabel)\(batterySuffix)")
            .font(.caption.weight(.medium).monospacedDigit())
            .foregroundStyle(color)
            .lineLimit(1)
    }

    private var provenancePill: some View {
        let isOfficial = chamber.latestFrame?.isCustomSandbox == false
        let label: String
        let fg: Color
        let bg: Color

        if chamber.isSimulated {
            label = "SIMULATED"
            fg = GaiaPalette.cerulean
            bg = GaiaPalette.ceruleanSoft
        } else if isOfficial {
            label = "✓ Verified GAIA"
            fg = GaiaPalette.emerald
            bg = GaiaPalette.emeraldSoft
        } else {
            label = "Custom Sandbox"
            fg = GaiaPalette.amber
            bg = GaiaPalette.amberSoft
        }

        return Text(label)
            .font(.caption2.weight(.semibold))
            .foregroundStyle(fg)
            .padding(.horizontal, 9)
            .padding(.vertical, 4)
            .background(bg, in: Capsule(style: .continuous))
    }

    private func telemetryStrip(frame: GaiaExtendedFrameV1) -> some View {
        let co2Str = String(format: "%+.2f", frame.fco2LinUmolM2S)
        let ch4Str = frame.ch4Present ? String(format: "%.1f", frame.fch4TotalMgcM2D) : "—"
        let statusPair: (String, Color) = {
            if frame.ch4Grade == .ebullitionEvent {
                return ("Gas Burst", GaiaPalette.amber)
            }
            if frame.co2Grade == .gradeA || frame.co2Grade == .gradeANearZero {
                return ("Grade A", GaiaPalette.emerald)
            }
            if frame.co2Grade == .gradeB {
                return ("Grade B", GaiaPalette.amber)
            }
            return ("Check Seal", GaiaPalette.terracotta)
        }()

        return ViewThatFits(in: .horizontal) {
            HStack(spacing: 8) {
                TelemetryMicroCell(label: "CO₂ Flux", value: co2Str, unit: "µmol/m²s", valueColor: GaiaPalette.ink)
                TelemetryMicroCell(label: "CH₄ Flux", value: ch4Str, unit: "mg C/m²d", valueColor: GaiaPalette.cerulean)
                TelemetryMicroCell(label: "Status", value: statusPair.0, unit: "Reading #\(frame.latestCycleSeq)", valueColor: statusPair.1)
            }
            VStack(spacing: 8) {
                TelemetryMicroCell(label: "CO₂ Flux", value: co2Str, unit: "µmol/m²s", valueColor: GaiaPalette.ink)
                TelemetryMicroCell(label: "CH₄ Flux", value: ch4Str, unit: "mg C/m²d", valueColor: GaiaPalette.cerulean)
                TelemetryMicroCell(label: "Status", value: statusPair.0, unit: "Reading #\(frame.latestCycleSeq)", valueColor: statusPair.1)
            }
        }
    }

    @ViewBuilder
    private var syncStatusFooter: some View {
        switch chamber.syncStatus {
        case .broadcastCaptured:
            Button(action: onOpenDetails) {
                HStack(spacing: 8) {
                    Image(systemName: "checkmark.circle.fill")
                        .foregroundStyle(GaiaPalette.emerald)
                        .accessibilityHidden(true)
                    Text("Latest reading saved automatically")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(GaiaPalette.emerald)
                    Spacer()
                    Text("Details ›")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(GaiaPalette.emerald)
                }
                .padding(.horizontal, 12)
                .frame(minHeight: 44)
                .background(GaiaPalette.emeraldSoft, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
            }
            .buttonStyle(.plain)

        case .historyWaiting(let missing):
            VStack(alignment: .leading, spacing: 10) {
                Text(
                    missing == 1
                        ? "1 new reading waiting on chamber"
                        : "\(missing) new readings waiting on chamber"
                )
                .font(.footnote.weight(.medium).monospacedDigit())
                .foregroundStyle(GaiaPalette.inkSecondary)

                Button(action: onSync) {
                    Label("Sync Readings", systemImage: "arrow.down.circle.fill")
                }
                .buttonStyle(GaiaPrimaryPillButtonStyle())
            }

        case .pulling(let completed, let total, let phaseLabel):
            let safeTotal = max(1, total)
            let progress = min(1.0, max(0.0, Double(completed) / Double(safeTotal)))
            VStack(alignment: .leading, spacing: 8) {
                ProgressView(value: progress)
                    .tint(GaiaPalette.emerald)
                HStack(alignment: .center, spacing: 10) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(phaseLabel)
                            .font(.footnote.weight(.semibold).monospacedDigit())
                            .foregroundStyle(GaiaPalette.ink)
                        Text("Stay within ~5 m (15 ft) · Saving each reading as it arrives")
                            .font(.caption)
                            .foregroundStyle(GaiaPalette.inkMuted)
                    }
                    Spacer()
                    Button(action: onStop) {
                        Text("Stop")
                    }
                    .buttonStyle(GaiaSecondaryPillButtonStyle(accentColor: GaiaPalette.terracotta))
                }
            }

        case .syncComplete(let savedCount):
            Button(action: onOpenDetails) {
                HStack(spacing: 10) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("✓ All \(savedCount) readings saved safely")
                            .font(.footnote.weight(.semibold).monospacedDigit())
                            .foregroundStyle(GaiaPalette.emerald)
                        Text("Tap to view gas graph or share COSORE CSV.")
                            .font(.caption)
                            .foregroundStyle(GaiaPalette.inkSecondary)
                    }
                    Spacer()
                    Text("Details ›")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(GaiaPalette.emerald)
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 10)
                .frame(minHeight: 44)
                .background(GaiaPalette.emeraldSoft, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
            }
            .buttonStyle(.plain)

        case .partialResumable(let saved, let remaining, let reason):
            let total = saved + remaining
            VStack(alignment: .leading, spacing: 10) {
                VStack(alignment: .leading, spacing: 3) {
                    Text("Saved \(saved) of \(total) · \(remaining) remaining")
                        .font(.subheadline.weight(.semibold).monospacedDigit())
                        .foregroundStyle(GaiaPalette.terracotta)
                    Text("\(reason) — nothing lost.")
                        .font(.footnote)
                        .foregroundStyle(GaiaPalette.inkSecondary)
                }

                Button(action: onSync) {
                    Text("Resume (\(remaining))")
                        .monospacedDigit()
                }
                .buttonStyle(GaiaPrimaryPillButtonStyle(backgroundColor: GaiaPalette.terracotta, foregroundColor: GaiaPalette.onAccent))
            }
            .padding(12)
            .background(GaiaPalette.terracottaSoft, in: RoundedRectangle(cornerRadius: 12, style: .continuous))

        case .transientBusy(let saved, let cooldownSeconds, let message):
            TransientBusyFooter(
                saved: saved,
                cooldownSeconds: cooldownSeconds,
                message: message,
                onRetry: onSync
            )
        }
    }
}

private struct TransientBusyFooter: View {
    let saved: Int
    let cooldownSeconds: Int
    let message: String
    let onRetry: () -> Void

    @State private var remainingSeconds: Int = 0

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            VStack(alignment: .leading, spacing: 3) {
                Text("Chamber is briefly busy")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(GaiaPalette.amber)
                Text(
                    saved > 0
                        ? "Your \(saved) saved reading\(saved == 1 ? "" : "s") are safe. \(message)"
                        : message
                )
                .font(.footnote.monospacedDigit())
                .foregroundStyle(GaiaPalette.inkSecondary)
            }

            Button(action: onRetry) {
                Text(remainingSeconds > 0 ? "Wait \(remainingSeconds)s" : "Retry Sync")
                    .monospacedDigit()
            }
            .buttonStyle(GaiaPrimaryPillButtonStyle(backgroundColor: GaiaPalette.ink, foregroundColor: GaiaPalette.canvas))
            .disabled(remainingSeconds > 0)
            .opacity(remainingSeconds > 0 ? 0.65 : 1.0)
        }
        .padding(12)
        .background(GaiaPalette.amberSoft, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        .task(id: cooldownSeconds) {
            remainingSeconds = max(0, cooldownSeconds)
            while remainingSeconds > 0 {
                try? await Task.sleep(nanoseconds: 1_000_000_000)
                if Task.isCancelled { break }
                remainingSeconds -= 1
            }
        }
    }
}

private struct TelemetryMicroCell: View {
    let label: String
    let value: String
    let unit: String
    let valueColor: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(label)
                .font(.caption2.weight(.medium))
                .foregroundStyle(GaiaPalette.inkMuted)
                .lineLimit(1)
            Text(value)
                .font(.system(.subheadline, design: .monospaced).weight(.semibold).monospacedDigit())
                .foregroundStyle(valueColor)
                .lineLimit(1)
                .minimumScaleFactor(0.85)
            Text(unit)
                .font(.caption2.monospacedDigit())
                .foregroundStyle(GaiaPalette.inkMuted)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 10)
        .padding(.vertical, 9)
        .background(GaiaPalette.surfaceAlt, in: RoundedRectangle(cornerRadius: 9, style: .continuous))
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(label), \(value) \(unit)")
    }
}
