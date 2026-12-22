import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

/// Native iOS 16+ SwiftUI entry point for the GAIA Tipping Observatory app.
/// Implements the 3-tab `TabView` (`Field Sync`, `Observatory`, `About · Alpha`),
/// each embedded in its own `NavigationStack` with `.navigationBarTitleDisplayMode(.large)`
/// and Editorial Daylight / Orbital Night serif large title styling.
@main
public struct GaiaObservatoryApp: App {
    public enum Tab: Hashable {
        case fieldSync
        case observatory
        case aboutAlpha
    }

    @StateObject private var fieldSyncViewModel = FieldSyncViewModel()
    @State private var selectedTab: Tab = .fieldSync

    public init() {
        Self.configureEditorialNavigationAppearance()
    }

    public var body: some Scene {
        WindowGroup {
            TabView(selection: $selectedTab) {
                NavigationStack {
                    FieldSyncView(viewModel: fieldSyncViewModel)
                }
                .tabItem {
                    Label("Field Sync", systemImage: "sensor.tag.radiowaves.forward")
                }
                .tag(Tab.fieldSync)

                NavigationStack {
                    ObservatoryTabView(
                        queuedClosures: fieldSyncViewModel.queuedUploadCount,
                        onJumpToFieldSync: { selectedTab = .fieldSync }
                    )
                }
                .tabItem {
                    Label("Observatory", systemImage: "globe.americas")
                }
                .tag(Tab.observatory)

                NavigationStack {
                    AboutAlphaView(tokenStore: fieldSyncViewModel.tokenStore)
                }
                .tabItem {
                    Label("About · Alpha", systemImage: "info.circle")
                }
                .tag(Tab.aboutAlpha)
            }
            .tint(GaiaPalette.emerald)
        }
    }

    @MainActor
    private static func configureEditorialNavigationAppearance() {
        #if canImport(UIKit)
        let appearance = UINavigationBarAppearance()
        appearance.configureWithDefaultBackground()

        if let serifLarge = UIFontDescriptor.preferredFontDescriptor(withTextStyle: .largeTitle).withDesign(.serif) {
            appearance.largeTitleTextAttributes = [
                .font: UIFont(descriptor: serifLarge, size: 0)
            ]
        }
        if let serifInline = UIFontDescriptor.preferredFontDescriptor(withTextStyle: .headline).withDesign(.serif) {
            appearance.titleTextAttributes = [
                .font: UIFont(descriptor: serifInline, size: 0)
            ]
        }

        UINavigationBar.appearance().standardAppearance = appearance
        UINavigationBar.appearance().scrollEdgeAppearance = appearance
        UINavigationBar.appearance().compactAppearance = appearance
        #endif
    }
}
