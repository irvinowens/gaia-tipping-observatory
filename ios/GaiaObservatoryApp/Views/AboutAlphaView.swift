import SwiftUI

/// About · Alpha Tab (`info.circle`) presenting epistemic scope, read-only privacy guarantees,
/// scientific papers, open-source verification links, and Keychain-backed openSenseMap upload setup.
public struct AboutAlphaView: View {
    private let tokenStore: KeychainTokenStore

    @State private var showEpistemicSheet = false
    @State private var senseBoxIdInput = ""
    @State private var accessTokenInput = ""
    @State private var hasStoredToken = false
    @State private var credentialFeedback: String?

    public init(tokenStore: KeychainTokenStore) {
        self.tokenStore = tokenStore
    }

    public var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                AlphaPreBenchCapsule {
                    showEpistemicSheet = true
                }

                // Read-Only Privacy Guarantee Card
                VStack(alignment: .leading, spacing: 10) {
                    Text("PRIVACY & HARDWARE SECURITY")
                        .font(GaiaTypography.eyebrow)
                        .foregroundStyle(GaiaPalette.emerald)

                    Text("Strictly Read-Only Bluetooth · Zero GPS")
                        .font(.headline)
                        .foregroundStyle(GaiaPalette.ink)

                    VStack(alignment: .leading, spacing: 8) {
                        GuaranteeLine("Strictly read-only Bluetooth listening — zero pairing, zero write commands, and zero over-the-air firmware writes.")
                        GuaranteeLine("Never requests CoreLocation or GPS permissions, and never persists or uploads hardware Bluetooth identifiers.")
                        GuaranteeLine("Offline-first SQLite queue with COSORE CSV export so field teams stay in control without cellular service.")
                        GuaranteeLine("Optional openSenseMap upload tokens are encrypted in device-only iOS Keychain and sent only over HTTPS with redirects disabled.")
                    }

                    Link(destination: URL(string: "https://github.com/irvinowens/gaia-tipping-observatory")!) {
                        Label("Inspect Open Source on GitHub", systemImage: "chevron.left.forwardslash.chevron.right")
                    }
                    .buttonStyle(GaiaSecondaryPillButtonStyle(accentColor: GaiaPalette.cerulean))
                    .padding(.top, 4)
                }
                .padding(18)
                .gaiaCard()

                // Optional openSenseMap Keychain Credentials Card
                VStack(alignment: .leading, spacing: 12) {
                    HStack {
                        Text("OPTIONAL OPENSENSEMAP UPLOAD")
                            .font(GaiaTypography.eyebrow)
                            .foregroundStyle(GaiaPalette.cerulean)
                        Spacer()
                        Text(hasStoredToken ? "Keychain Active" : "Offline Sandbox")
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(hasStoredToken ? GaiaPalette.emerald : GaiaPalette.amber)
                            .padding(.horizontal, 8)
                            .padding(.vertical, 4)
                            .background(
                                (hasStoredToken ? GaiaPalette.emeraldSoft : GaiaPalette.amberSoft),
                                in: Capsule(style: .continuous)
                            )
                    }

                    Text("Keep field data 100% offline via Share CSV, or optionally save your openSenseMap senseBox ID and access token in iOS Keychain for direct HTTPS uploads to api.opensensemap.org.")
                        .font(.footnote)
                        .foregroundStyle(GaiaPalette.inkSecondary)

                    VStack(alignment: .leading, spacing: 8) {
                        Text("senseBox ID (24-character hex)")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(GaiaPalette.inkMuted)
                        TextField("e.g. 64b8f1a2c3d4e5f60718293a", text: $senseBoxIdInput)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .font(.system(.subheadline, design: .monospaced))
                            .padding(12)
                            .frame(minHeight: 44)
                            .background(GaiaPalette.surfaceAlt, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                    }

                    VStack(alignment: .leading, spacing: 8) {
                        Text("openSenseMap Access Token")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(GaiaPalette.inkMuted)
                        SecureField("Stored only in iOS Keychain", text: $accessTokenInput)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .font(.system(.subheadline, design: .monospaced))
                            .padding(12)
                            .frame(minHeight: 44)
                            .background(GaiaPalette.surfaceAlt, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                    }

                    if let feedback = credentialFeedback {
                        Text(feedback)
                            .font(.footnote)
                            .foregroundStyle(GaiaPalette.emerald)
                    }

                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 10) {
                            saveCredentialsButton
                            if hasStoredToken {
                                clearCredentialsButton
                            }
                        }
                        VStack(spacing: 10) {
                            saveCredentialsButton
                            if hasStoredToken {
                                clearCredentialsButton
                            }
                        }
                    }
                }
                .padding(18)
                .gaiaCard()

                // Scientific Archive Papers
                VStack(alignment: .leading, spacing: 12) {
                    Text("SCIENTIFIC ARCHIVE")
                        .font(GaiaTypography.eyebrow)
                        .foregroundStyle(GaiaPalette.inkMuted)

                    PaperLinkCard(
                        title: "Paper I: GAIA-HSMC Tipping Hazard & Dispersion Model",
                        summary: "Hierarchical Semi-Markov & Langevin bifurcation framework with atmospheric plume dispersion, formally machine-checked in Lean 4 + Mathlib.",
                        url: URL(string: "https://gaiatippingobservatory.com/?view=papers")!
                    )

                    PaperLinkCard(
                        title: "Paper II: Biosphere Habitability Probability (44.9%)",
                        summary: "Bayesian counterfactual synthesis modeling biological and synthetic intelligence collaboration with transparent prior-regime sensitivity.",
                        url: URL(string: "https://gaiatippingobservatory.com/?view=papers")!
                    )
                }
                .padding(18)
                .gaiaCard()

                GaiaEditorialFooter()
            }
            .padding(16)
        }
        .background(GaiaPalette.canvas.ignoresSafeArea())
        .navigationTitle("About · Alpha")
        .navigationBarTitleDisplayMode(.large)
        .onAppear {
            loadExistingKeychainState()
        }
        .sheet(isPresented: $showEpistemicSheet) {
            EpistemicScopeSheet()
        }
    }

    private var saveCredentialsButton: some View {
        Button {
            saveCredentials()
        } label: {
            Text("Save to Keychain")
        }
        .buttonStyle(GaiaPrimaryPillButtonStyle())
    }

    private var clearCredentialsButton: some View {
        Button {
            clearCredentials()
        } label: {
            Text("Clear Token")
                .frame(maxWidth: .infinity)
        }
        .buttonStyle(GaiaSecondaryPillButtonStyle(accentColor: GaiaPalette.terracotta))
    }

    private func loadExistingKeychainState() {
        senseBoxIdInput = tokenStore.loadSenseBoxId() ?? ""
        hasStoredToken = tokenStore.hasAccessToken
    }

    private func saveCredentials() {
        let trimmedBox = senseBoxIdInput.trimmingCharacters(in: .whitespacesAndNewlines)
        if !trimmedBox.isEmpty && !GaiaApiClient.isValidSenseBoxId(trimmedBox) {
            credentialFeedback = "Please enter a valid 24-character hexadecimal senseBox ID."
            return
        }
        do {
            try tokenStore.saveSenseBoxId(trimmedBox)
            if !accessTokenInput.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                try tokenStore.saveAccessToken(accessTokenInput)
                accessTokenInput = ""
            }
            hasStoredToken = tokenStore.hasAccessToken
            credentialFeedback = hasStoredToken
                ? "Saved securely in device-only iOS Keychain."
                : "Updated senseBox ID. Add an access token to enable live HTTPS uploads."
            GaiaAccessibility.announce(credentialFeedback ?? "Credentials updated")
        } catch {
            credentialFeedback = "Could not save credentials to iOS Keychain."
        }
    }

    private func clearCredentials() {
        do {
            try tokenStore.deleteAccessToken()
            try tokenStore.deleteSenseBoxId()
            senseBoxIdInput = ""
            accessTokenInput = ""
            hasStoredToken = false
            credentialFeedback = "Cleared openSenseMap credentials from Keychain."
            GaiaAccessibility.announce("Cleared credentials from Keychain")
        } catch {
            credentialFeedback = "Could not clear credentials from Keychain."
        }
    }
}

private struct GuaranteeLine: View {
    let text: String

    init(_ text: String) {
        self.text = text
    }

    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            Image(systemName: "checkmark.circle.fill")
                .font(.caption)
                .foregroundStyle(GaiaPalette.emerald)
                .padding(.top, 2)
                .accessibilityHidden(true)
            Text(text)
                .font(.footnote)
                .foregroundStyle(GaiaPalette.inkSecondary)
        }
    }
}

private struct PaperLinkCard: View {
    let title: String
    let summary: String
    let url: URL

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(GaiaPalette.ink)
            Text(summary)
                .font(.footnote)
                .foregroundStyle(GaiaPalette.inkSecondary)
            Link(destination: url) {
                Label("Read on Observatory", systemImage: "arrow.up.right")
            }
            .buttonStyle(GaiaSecondaryPillButtonStyle(accentColor: GaiaPalette.cerulean))
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(GaiaPalette.surfaceAlt, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
}
