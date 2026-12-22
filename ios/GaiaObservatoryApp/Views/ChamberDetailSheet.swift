import GaiaFluxCore
import SwiftUI

/// Native `.sheet` presenting a chamber's CO₂ / CH₄ sparkline, saved readings,
/// native `ShareLink` COSORE CSV export, and manual re-sync action.
public struct ChamberDetailSheet: View {
    public let chamber: GaiaChamberSnapshot
    public let closures: [GaiaClosureRecord]
    public let csvFileURL: URL?
    public let onResync: () -> Void

    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    public init(
        chamber: GaiaChamberSnapshot,
        closures: [GaiaClosureRecord],
        csvFileURL: URL?,
        onResync: @escaping () -> Void
    ) {
        self.chamber = chamber
        self.closures = closures
        self.csvFileURL = csvFileURL
        self.onResync = onResync
    }

    private var chronologicalClosures: [GaiaClosureRecord] {
        closures.sorted { $0.cycleSeq < $1.cycleSeq }
    }

    private var newestFirstClosures: [GaiaClosureRecord] {
        closures.sorted { $0.cycleSeq > $1.cycleSeq }
    }

    public var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    // Header metadata
                    VStack(alignment: .leading, spacing: 4) {
                        Text(chamber.stationId)
                            .font(GaiaTypography.sheetTitle)
                            .foregroundStyle(GaiaPalette.ink)

                        if let latest = chamber.latestFrame {
                            let batteryPart = latest.batteryPercent.map { " · \($0)% battery" } ?? ""
                            let firmwarePart = latest.isCustomSandbox ? "Custom Sandbox" : "Verified GAIA Firmware"
                            Text("\(latest.friendlyChamberMode)\(batteryPart) · \(firmwarePart)")
                                .font(.footnote)
                                .foregroundStyle(GaiaPalette.inkSecondary)
                                .monospacedDigit()
                        }
                    }

                    Text("Each cycle briefly seals the chamber to measure CO₂ and methane (CH₄) rising from the wetland or soil. Amber dots mark sudden methane bubble bursts.")
                        .font(.footnote)
                        .foregroundStyle(GaiaPalette.inkSecondary)

                    // Dual-line CO2 + CH4 + Bubble Burst Sparkline
                    if chronologicalClosures.count >= 2 {
                        VStack(alignment: .leading, spacing: 8) {
                            ViewThatFits(in: .horizontal) {
                                HStack(spacing: 14) {
                                    legendItem(color: GaiaPalette.emerald, label: "CO₂ (Solid)")
                                    legendItem(color: GaiaPalette.cerulean, label: "CH₄ (Dashed)")
                                    legendItem(color: GaiaPalette.amber, label: "Bubble Burst")
                                }
                                VStack(alignment: .leading, spacing: 4) {
                                    legendItem(color: GaiaPalette.emerald, label: "CO₂ (Solid)")
                                    legendItem(color: GaiaPalette.cerulean, label: "CH₄ (Dashed)")
                                    legendItem(color: GaiaPalette.amber, label: "Bubble Burst")
                                }
                            }

                            FluxSparklineView(frames: chronologicalClosures.map(\.frame))
                                .frame(height: 140)
                                .padding(12)
                                .gaiaCard(background: GaiaPalette.surfaceAlt, cornerRadius: 12)

                            HStack {
                                if let first = chronologicalClosures.first {
                                    Text("Oldest (#\(first.cycleSeq))")
                                        .font(.caption2.monospacedDigit())
                                        .foregroundStyle(GaiaPalette.inkMuted)
                                }
                                Spacer()
                                if let last = chronologicalClosures.last {
                                    Text("Latest (#\(last.cycleSeq))")
                                        .font(.caption2.monospacedDigit())
                                        .foregroundStyle(GaiaPalette.inkMuted)
                                }
                            }
                        }
                    }

                    Divider().overlay(GaiaPalette.hairline)

                    // Saved readings list
                    VStack(alignment: .leading, spacing: 10) {
                        let shown = min(newestFirstClosures.count, 5)
                        Text("LATEST \(shown) OF \(newestFirstClosures.count) READINGS SAVED ON IPHONE")
                            .font(GaiaTypography.eyebrow)
                            .monospacedDigit()
                            .foregroundStyle(GaiaPalette.inkMuted)

                        if newestFirstClosures.isEmpty {
                            Text("No complete readings saved yet for this chamber.")
                                .font(.footnote)
                                .foregroundStyle(GaiaPalette.inkSecondary)
                        } else {
                            ForEach(newestFirstClosures.prefix(5), id: \.cycleSeq) { item in
                                ClosureRow(record: item)
                            }
                        }
                    }

                    if let latest = chamber.latestFrame {
                        let provenance = latest.isCustomSandbox
                            ? "Custom Sandbox Build"
                            : "Verified Release \(latest.fwGitShaHex)"
                        Text("Chamber volume \(latest.volMl) mL · \(provenance)")
                            .font(.caption2)
                            .monospacedDigit()
                            .foregroundStyle(GaiaPalette.inkMuted)
                    }

                    // Primary & Secondary actions (HIG 44pt+ / 50pt pill, AX3 adaptive)
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 10) {
                            shareCsvControl
                            resyncButton
                        }
                        VStack(spacing: 10) {
                            shareCsvControl
                            resyncButton
                        }
                    }
                    .padding(.top, 4)
                }
                .padding(16)
            }
            .background(GaiaPalette.canvas.ignoresSafeArea())
            .navigationTitle("Chamber Details")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button("Done") {
                        dismiss()
                    }
                    .frame(minWidth: 44, minHeight: 44)
                }
            }
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .transaction { tx in
            if reduceMotion {
                tx.animation = nil
            }
        }
    }

    @ViewBuilder
    private var shareCsvControl: some View {
        if let csvFileURL {
            ShareLink(
                item: csvFileURL,
                subject: Text("GAIA Flux Chamber Export (\(chamber.stationId))"),
                message: Text("COSORE-compatible CO₂ and methane flux measurements from \(chamber.stationId).")
            ) {
                Label("Export CSV", systemImage: "square.and.arrow.up")
                    .font(.headline)
                    .foregroundStyle(GaiaPalette.onEmerald)
                    .frame(maxWidth: .infinity, minHeight: 50)
                    .padding(.horizontal, 16)
                    .background(GaiaPalette.emerald, in: Capsule(style: .continuous))
            }
            .accessibilityLabel("Export COSORE CSV for \(chamber.stationId)")
        } else {
            Button {
                // Disabled when no closures exist to export yet
            } label: {
                Label("Export CSV", systemImage: "square.and.arrow.up")
            }
            .buttonStyle(GaiaPrimaryPillButtonStyle(backgroundColor: GaiaPalette.inkMuted))
            .disabled(true)
        }
    }

    private var resyncButton: some View {
        Button {
            dismiss()
            onResync()
        } label: {
            Label("Re-sync Chamber", systemImage: "arrow.triangle.2.circlepath")
                .frame(maxWidth: .infinity)
        }
        .buttonStyle(GaiaSecondaryPillButtonStyle(accentColor: GaiaPalette.cerulean, minHeight: 50))
        .accessibilityHint("Connects read-only over Bluetooth to check for any missed readings.")
    }

    private func legendItem(color: Color, label: String) -> some View {
        HStack(spacing: 5) {
            Circle()
                .fill(color)
                .frame(width: 8, height: 8)
                .accessibilityHidden(true)
            Text(label)
                .font(.caption.weight(.medium))
                .foregroundStyle(GaiaPalette.inkSecondary)
        }
    }
}

private struct ClosureRow: View {
    let record: GaiaClosureRecord

    var body: some View {
        let burstTag = record.frame.ch4Grade == .ebullitionEvent ? " · Burst" : ""
        let co2Text = String(format: "%+.2f", record.frame.fco2LinUmolM2S)
        let ch4Text = record.frame.ch4Present
            ? String(format: "%.1f", record.frame.fch4TotalMgcM2D)
            : "—"

        ViewThatFits(in: .horizontal) {
            HStack(spacing: 8) {
                Text("#\(record.cycleSeq)  CO₂ \(co2Text)  CH₄ \(ch4Text)\(burstTag)")
                    .font(.system(.caption, design: .monospaced).monospacedDigit())
                    .foregroundStyle(GaiaPalette.ink)
                    .lineLimit(1)
                Spacer()
                uploadBadge
            }
            VStack(alignment: .leading, spacing: 4) {
                Text("#\(record.cycleSeq)  CO₂ \(co2Text)  CH₄ \(ch4Text)\(burstTag)")
                    .font(.system(.caption, design: .monospaced).monospacedDigit())
                    .foregroundStyle(GaiaPalette.ink)
                uploadBadge
            }
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
        .accessibilityLabel(
            "Reading \(record.cycleSeq), carbon dioxide \(co2Text), methane \(ch4Text)\(burstTag), \(record.uploadStatus == .uploaded ? "uploaded" : "saved on iPhone")"
        )
    }

    private var uploadBadge: some View {
        Text(record.uploadStatus == .uploaded ? "Uploaded ✓" : "On iPhone")
            .font(.caption2.weight(.semibold))
            .foregroundStyle(record.uploadStatus == .uploaded ? GaiaPalette.emerald : GaiaPalette.amber)
    }
}

private struct FluxSparklineView: View {
    let frames: [GaiaExtendedFrameV1]

    var body: some View {
        Canvas { context, size in
            let gridColor = GaiaPalette.hairline
            for i in 0...2 {
                let y = size.height * (CGFloat(i) / 2.0)
                var grid = Path()
                grid.move(to: CGPoint(x: 0, y: y))
                grid.addLine(to: CGPoint(x: size.width, y: y))
                context.stroke(grid, with: .color(gridColor), lineWidth: 1)
            }

            guard frames.count >= 2 else { return }

            let co2Vals = frames.map(\.fco2LinUmolM2S)
            let ch4Vals = frames.map(\.fch4TotalMgcM2D)
            let co2Min = co2Vals.min() ?? 0.0
            let co2Max = max(co2Vals.max() ?? 1.0, co2Min + 0.5)
            let ch4Max = max(ch4Vals.max() ?? 1.0, 1.0)
            let dx = size.width / CGFloat(frames.count - 1)

            var co2Path = Path()
            var ch4Path = Path()

            for (index, frame) in frames.enumerated() {
                let x = CGFloat(index) * dx
                let co2Norm = (frame.fco2LinUmolM2S - co2Min) / (co2Max - co2Min)
                let ch4Norm = min(1.0, max(0.0, frame.fch4TotalMgcM2D / ch4Max))
                let yCo2 = size.height * (1.0 - CGFloat(co2Norm))
                let yCh4 = size.height * (1.0 - CGFloat(ch4Norm))

                if index == 0 {
                    co2Path.move(to: CGPoint(x: x, y: yCo2))
                    ch4Path.move(to: CGPoint(x: x, y: yCh4))
                } else {
                    co2Path.addLine(to: CGPoint(x: x, y: yCo2))
                    ch4Path.addLine(to: CGPoint(x: x, y: yCh4))
                }

                if frame.ch4Grade == .ebullitionEvent {
                    let dotRect = CGRect(x: x - 4.5, y: yCh4 - 4.5, width: 9, height: 9)
                    context.fill(Path(ellipseIn: dotRect), with: .color(GaiaPalette.amber))
                }
            }

            context.stroke(co2Path, with: .color(GaiaPalette.emerald), style: StrokeStyle(lineWidth: 2.5, lineCap: .round, lineJoin: .round))
            context.stroke(ch4Path, with: .color(GaiaPalette.cerulean), style: StrokeStyle(lineWidth: 2.0, lineCap: .round, lineJoin: .round, dash: [6, 4]))
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Gas flux history graph")
        .accessibilityValue(accessibilitySummary)
    }

    private var accessibilitySummary: String {
        guard let latest = frames.last else { return "No readings" }
        let bursts = frames.filter { $0.ch4Grade == .ebullitionEvent }.count
        let co2 = String(format: "%+.2f", latest.fco2LinUmolM2S)
        let ch4 = String(format: "%.1f", latest.fch4TotalMgcM2D)
        return "\(frames.count) readings plotted. Latest CO2 \(co2) micromoles per square meter per second, CH4 \(ch4) milligrams carbon per square meter per day, \(bursts) bubble burst events."
    }
}
