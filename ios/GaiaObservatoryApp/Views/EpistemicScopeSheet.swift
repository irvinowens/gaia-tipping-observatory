import SwiftUI

/// Tappable epistemic-scope sheet opened from the `REV 2.1 · ALPHA PRE-BENCH` amber capsule.
/// Transparently separates machine-checked Lean 4 mathematics from pending physical bench tests.
public struct EpistemicScopeSheet: View {
    @Environment(\.dismiss) private var dismiss

    public init() {}

    public var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    // Header badge
                    HStack(spacing: 8) {
                        Image(systemName: "flask.fill")
                            .foregroundStyle(GaiaPalette.amber)
                            .accessibilityHidden(true)
                        Text("REV 2.1 · ALPHA PRE-BENCH")
                            .font(.system(.caption, design: .monospaced).weight(.semibold))
                            .foregroundStyle(GaiaPalette.amber)
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 6)
                    .background(GaiaPalette.amberSoft, in: Capsule(style: .continuous))

                    Text("Epistemic Scope & Verification Status")
                        .font(GaiaTypography.sheetTitle)
                        .foregroundStyle(GaiaPalette.ink)

                    Text("GAIA Tipping Observatory strictly separates machine-checked mathematical theorems from physical hardware prototypes that have not yet completed multi-week wetland and soil bench testing.")
                        .font(.subheadline)
                        .foregroundStyle(GaiaPalette.inkSecondary)

                    // Verified vs Pending breakdown
                    VStack(alignment: .leading, spacing: 12) {
                        ScopeRow(
                            icon: "checkmark.seal.fill",
                            tint: GaiaPalette.emerald,
                            title: "Machine-Checked Mathematics (Verified)",
                            detail: "90 Lean 4 + Mathlib theorems verify flux regression algebra, IUPAC unit conversions, CRC-32/16 framing bounds, Rev 2.1 solar/EPDM/torque/float invariants, and GAIA-HSMC tipping-hazard inequalities with zero sorrys and zero custom axioms."
                        )

                        Divider().overlay(GaiaPalette.hairline)

                        ScopeRow(
                            icon: "wrench.and.screwdriver.fill",
                            tint: GaiaPalette.amber,
                            title: "Physical Hardware & Field Calibration (Pending Bench)",
                            detail: "Rev 2.1 chamber mechanics, NDIR/TGS methane sensor drift curves, solar LiFePO4 cold-weather runtime, and iPhone-to-ESP32-S3 walk-by range are Pre-Bench Alpha until physical prototypes complete controlled chamber trials."
                        )

                        Divider().overlay(GaiaPalette.hairline)

                        ScopeRow(
                            icon: "lock.shield.fill",
                            tint: GaiaPalette.cerulean,
                            title: "Read-Only Privacy & Offline Safety",
                            detail: "This iOS app communicates strictly read-only over Bluetooth without pairing or GPS location access. Global observatory alerts rely exclusively on official NOAA, NASA, and WMO datasets."
                        )
                    }
                    .padding(16)
                    .gaiaCard()

                    Button {
                        dismiss()
                    } label: {
                        Text("Understood")
                    }
                    .buttonStyle(GaiaPrimaryPillButtonStyle())
                    .padding(.top, 4)
                }
                .padding(16)
            }
            .background(GaiaPalette.canvas.ignoresSafeArea())
            .navigationTitle("Alpha Pre-Bench")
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
    }
}

private struct ScopeRow: View {
    let icon: String
    let tint: Color
    let title: String
    let detail: String

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: icon)
                .font(.title3)
                .foregroundStyle(tint)
                .frame(width: 24)
                .accessibilityHidden(true)

            VStack(alignment: .leading, spacing: 4) {
                Text(title)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(GaiaPalette.ink)
                Text(detail)
                    .font(.footnote)
                    .foregroundStyle(GaiaPalette.inkSecondary)
            }
        }
    }
}
