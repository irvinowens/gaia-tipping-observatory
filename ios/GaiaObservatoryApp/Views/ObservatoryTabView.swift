import SwiftUI

/// Observatory Tab (`globe.americas`) combining Editorial Daylight dispatch metrics
/// with an optional Orbital Night hardened `WKWebView` for the 3D Earth Observatory.
public struct ObservatoryTabView: View {
    public enum ObservatoryMode: String, CaseIterable, Identifiable {
        case dispatch = "Dispatch"
        case globe = "3D Earth"

        public var id: String { rawValue }
    }

    let queuedClosures: Int
    let onJumpToFieldSync: () -> Void

    @State private var mode: ObservatoryMode = .dispatch
    @State private var showEpistemicSheet = false
    @State private var webLoading = false
    @State private var webFailed = false
    @State private var webReloadToken = 0

    private static let globeURL = URL(string: "https://gaiatippingobservatory.com/?view=globe")!

    public init(queuedClosures: Int, onJumpToFieldSync: @escaping () -> Void) {
        self.queuedClosures = queuedClosures
        self.onJumpToFieldSync = onJumpToFieldSync
    }

    public var body: some View {
        Group {
            switch mode {
            case .dispatch:
                dispatchScrollView
            case .globe:
                orbitalGlobeView
            }
        }
        .navigationTitle("Observatory")
        .navigationBarTitleDisplayMode(.large)
        .toolbar {
            ToolbarItem(placement: .principal) {
                Picker("Observatory View", selection: $mode) {
                    ForEach(ObservatoryMode.allCases) { item in
                        Text(item.rawValue).tag(item)
                    }
                }
                .pickerStyle(.segmented)
                .frame(maxWidth: 210)
                .accessibilityLabel("Switch between Editorial Dispatch and 3D Earth Observatory")
            }
        }
        .sheet(isPresented: $showEpistemicSheet) {
            EpistemicScopeSheet()
        }
    }

    @ScaledMetric(relativeTo: .largeTitle) private var heroNumberSize: CGFloat = 56

    private var dispatchScrollView: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                AlphaPreBenchCapsule {
                    showEpistemicSheet = true
                }

                // Signature 44.9% Biosphere Habitability Hero Card
                VStack(alignment: .leading, spacing: 12) {
                    Text("BIOSPHERE HABITABILITY INDEX")
                        .font(GaiaTypography.eyebrow)
                        .foregroundStyle(GaiaPalette.emerald)

                    Text("44.9%")
                        .font(.system(size: heroNumberSize, weight: .regular, design: .serif))
                        .monospacedDigit()
                        .foregroundStyle(GaiaPalette.emerald)
                        .accessibilityLabel("44.9 percent Biosphere Habitability Index")

                    Text("Likely range: 29–60%")
                        .font(.system(.caption, design: .monospaced).weight(.semibold).monospacedDigit())
                        .foregroundStyle(GaiaPalette.emerald)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 5)
                        .background(GaiaPalette.emeraldSoft, in: Capsule(style: .continuous))

                    Text("Current estimate that humans and AI together keep Earth's biosphere thriving this century—a hopeful signal that clean energy, biome restoration, and open science still tip the odds in our favor.")
                        .font(.subheadline)
                        .foregroundStyle(GaiaPalette.inkSecondary)

                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 10) {
                            exploreGlobeButton
                            fieldSyncJumpButton
                        }
                        VStack(spacing: 10) {
                            exploreGlobeButton
                            fieldSyncJumpButton
                        }
                    }
                    .padding(.top, 4)
                }
                .padding(18)
                .gaiaCard()

                // Official NOAA / NASA Global Signals Ribbon
                VStack(alignment: .leading, spacing: 12) {
                    Text("GLOBAL CLIMATE SIGNALS (NOAA & NASA)")
                        .font(GaiaTypography.eyebrow)
                        .foregroundStyle(GaiaPalette.inkMuted)

                    LazyVGrid(
                        columns: [
                            GridItem(.flexible(), spacing: 10),
                            GridItem(.flexible(), spacing: 10)
                        ],
                        spacing: 10
                    ) {
                        SignalMetricTile(label: "CO₂ (NOAA)", value: "429.6 ppm")
                        SignalMetricTile(label: "CH₄ (NOAA)", value: "1938 ppb")
                        SignalMetricTile(label: "N₂O (NOAA)", value: "338.1 ppb")
                        SignalMetricTile(label: "Warming (NASA)", value: "+1.48 °C")
                    }

                    HStack(spacing: 6) {
                        Image(systemName: "checkmark.seal.fill")
                            .font(.caption)
                            .foregroundStyle(GaiaPalette.emerald)
                            .accessibilityHidden(true)
                        Text("Math machine-checked · 90 Lean 4 proofs")
                            .font(.caption.weight(.semibold).monospacedDigit())
                            .foregroundStyle(GaiaPalette.emerald)
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(GaiaPalette.emeraldSoft, in: Capsule(style: .continuous))

                    Text("Global climate alerts rely strictly on official NOAA, NASA, and WMO records. Volunteer field chambers add open local wetland and soil gas measurements.")
                        .font(.footnote)
                        .foregroundStyle(GaiaPalette.inkMuted)
                }
                .padding(18)
                .gaiaCard()

                // Walk-By Chamber Integration Callout
                VStack(alignment: .leading, spacing: 10) {
                    Text("Walk-By Chamber Sync")
                        .font(.headline)
                        .foregroundStyle(GaiaPalette.ink)
                    Text("Walk within 10 m (30 ft) of any GAIA Flux Chamber to save CO₂ and methane readings wirelessly—no Bluetooth pairing, read-only, and zero location tracking.")
                        .font(.subheadline)
                        .foregroundStyle(GaiaPalette.inkSecondary)

                    Link(destination: URL(string: "https://gaiatippingobservatory.com")!) {
                        Label("Open Full Web Observatory", systemImage: "arrow.up.right.square")
                    }
                    .buttonStyle(GaiaSecondaryPillButtonStyle(accentColor: GaiaPalette.cerulean))
                }
                .padding(18)
                .gaiaCard(
                    background: GaiaPalette.surfaceTint,
                    border: GaiaPalette.emerald.opacity(0.28)
                )

                GaiaEditorialFooter()
            }
            .padding(16)
        }
        .background(GaiaPalette.canvas.ignoresSafeArea())
    }

    private var exploreGlobeButton: some View {
        Button {
            mode = .globe
        } label: {
            Label("Explore 3D Earth", systemImage: "globe.americas.fill")
        }
        .buttonStyle(GaiaPrimaryPillButtonStyle(backgroundColor: GaiaPalette.ink, foregroundColor: GaiaPalette.canvas))
    }

    private var fieldSyncJumpButton: some View {
        Button {
            onJumpToFieldSync()
        } label: {
            Text(queuedClosures > 0 ? "Field Sync (\(queuedClosures))" : "Field Sync")
                .monospacedDigit()
                .frame(maxWidth: .infinity)
        }
        .buttonStyle(GaiaSecondaryPillButtonStyle(accentColor: GaiaPalette.emerald))
    }

    private var orbitalGlobeView: some View {
        ZStack {
            GaiaPalette.orbCanvas.ignoresSafeArea()

            if webFailed {
                VStack(spacing: 14) {
                    Image(systemName: "wifi.slash")
                        .font(.largeTitle)
                        .foregroundStyle(GaiaPalette.orbAccent)
                        .accessibilityHidden(true)

                    Text("3D Earth Observatory Offline")
                        .font(GaiaTypography.sectionTitle)
                        .foregroundStyle(GaiaPalette.orbText)
                        .multilineTextAlignment(.center)

                    Text("No internet connection right now. Your Field Sync tab works 100% offline in remote marshes and permafrost sites—captured flux readings remain safely saved on your iPhone.")
                        .font(.subheadline)
                        .foregroundStyle(GaiaPalette.orbTextSecondary)
                        .multilineTextAlignment(.center)

                    Button {
                        webFailed = false
                        webReloadToken += 1
                    } label: {
                        Text("Retry 3D Earth")
                    }
                    .buttonStyle(
                        GaiaPrimaryPillButtonStyle(
                            backgroundColor: GaiaPalette.orbAccent,
                            foregroundColor: GaiaPalette.orbCanvas
                        )
                    )
                    .padding(.top, 4)

                    Button {
                        mode = .dispatch
                    } label: {
                        Text("Back to Dispatch")
                    }
                    .buttonStyle(GaiaSecondaryPillButtonStyle(accentColor: GaiaPalette.orbTextSecondary))
                }
                .padding(24)
            } else {
                ObservatoryWebView(
                    initialURL: Self.globeURL,
                    reloadToken: webReloadToken,
                    isLoading: $webLoading,
                    loadFailed: $webFailed
                )
                .ignoresSafeArea(edges: .bottom)

                if webLoading {
                    VStack(spacing: 10) {
                        ProgressView()
                            .tint(GaiaPalette.orbAccent)
                        Text("Loading Orbital Night Observatory…")
                            .font(.footnote)
                            .foregroundStyle(GaiaPalette.orbTextSecondary)
                    }
                    .padding(16)
                    .background(GaiaPalette.orbCard.opacity(0.92), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 14, style: .continuous)
                            .strokeBorder(GaiaPalette.orbBorder, lineWidth: 1)
                    )
                }
            }
        }
    }
}

private struct SignalMetricTile: View {
    let label: String
    let value: String

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label)
                .font(.caption2.weight(.semibold))
                .foregroundStyle(GaiaPalette.inkMuted)
                .lineLimit(1)
            Text(value)
                .font(GaiaTypography.numericMetric)
                .foregroundStyle(GaiaPalette.ink)
                .lineLimit(1)
                .minimumScaleFactor(0.85)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(GaiaPalette.surfaceAlt, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}
