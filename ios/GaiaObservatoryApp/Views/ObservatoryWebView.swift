import SwiftUI
import UIKit
import WebKit

/// Red Team Control #7:
/// Hardened `WKWebView` wrapper for the GAIA Tipping Observatory:
/// - `WKWebsiteDataStore.nonPersistent()` (zero persistent cookies/cache/localStorage leakage)
/// - `javaScriptCanOpenWindowsAutomatically = false`
/// - `allowsLinkPreview = false`
/// - ZERO `WKScriptMessageHandler` / JS-to-native bridges
/// - Strict `WKNavigationDelegate` allowlisting ONLY:
///   `https://gaiatippingobservatory.com`, `https://www.gaiatippingobservatory.com`,
///   and `https://gaiatippingobservatory.org`.
/// - Unconditionally blocks `file://`, `javascript:`, `data:`, and all non-HTTPS schemes.
public struct ObservatoryWebView: UIViewRepresentable {
    public static let allowedHosts: Set<String> = [
        "gaiatippingobservatory.com",
        "www.gaiatippingobservatory.com",
        "gaiatippingobservatory.org"
    ]

    public let initialURL: URL
    public let reloadToken: Int
    @Binding public var isLoading: Bool
    @Binding public var loadFailed: Bool

    public init(
        initialURL: URL,
        reloadToken: Int,
        isLoading: Binding<Bool>,
        loadFailed: Binding<Bool>
    ) {
        self.initialURL = initialURL
        self.reloadToken = reloadToken
        self._isLoading = isLoading
        self._loadFailed = loadFailed
    }

    public static func isAllowedNavigationURL(_ url: URL) -> Bool {
        guard let components = URLComponents(url: url, resolvingAgainstBaseURL: false) else {
            return false
        }
        guard components.scheme?.lowercased() == "https" else {
            return false
        }
        guard let host = components.host?.lowercased(), allowedHosts.contains(host) else {
            return false
        }
        return true
    }

    public func makeCoordinator() -> Coordinator {
        Coordinator(isLoading: $isLoading, loadFailed: $loadFailed)
    }

    public func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        config.allowsInlineMediaPlayback = true

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.allowsLinkPreview = false
        webView.isOpaque = false
        webView.backgroundColor = UIColor(red: 5.0 / 255.0, green: 9.0 / 255.0, blue: 17.0 / 255.0, alpha: 1.0)
        webView.scrollView.backgroundColor = webView.backgroundColor

        context.coordinator.lastReloadToken = reloadToken
        if Self.isAllowedNavigationURL(initialURL) {
            webView.load(URLRequest(url: initialURL, cachePolicy: .reloadIgnoringLocalCacheData))
        }
        return webView
    }

    public func updateUIView(_ webView: WKWebView, context: Context) {
        if context.coordinator.lastReloadToken != reloadToken {
            context.coordinator.lastReloadToken = reloadToken
            if Self.isAllowedNavigationURL(initialURL) {
                webView.load(URLRequest(url: initialURL, cachePolicy: .reloadIgnoringLocalCacheData))
            }
        }
    }

    @MainActor
    public final class Coordinator: NSObject, WKNavigationDelegate {
        @Binding private var isLoading: Bool
        @Binding private var loadFailed: Bool
        var lastReloadToken: Int = 0

        init(isLoading: Binding<Bool>, loadFailed: Binding<Bool>) {
            self._isLoading = isLoading
            self._loadFailed = loadFailed
        }

        public func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction,
            decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
        ) {
            guard let url = navigationAction.request.url else {
                decisionHandler(.cancel)
                return
            }

            if ObservatoryWebView.isAllowedNavigationURL(url) {
                decisionHandler(.allow)
                return
            }

            // Explicitly block arbitrary schemes (file://, javascript:, data:, etc.)
            // and never navigate the in-app WebView to unallowlisted hosts.
            decisionHandler(.cancel)
        }

        public func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
            isLoading = true
            loadFailed = false
        }

        public func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            isLoading = false
            loadFailed = false
        }

        public func webView(
            _ webView: WKWebView,
            didFailProvisionalNavigation navigation: WKNavigation!,
            withError error: Error
        ) {
            let nsError = error as NSError
            if nsError.code == NSURLErrorCancelled {
                return
            }
            isLoading = false
            loadFailed = true
        }

        public func webView(
            _ webView: WKWebView,
            didFail navigation: WKNavigation!,
            withError error: Error
        ) {
            let nsError = error as NSError
            if nsError.code == NSURLErrorCancelled {
                return
            }
            isLoading = false
            loadFailed = true
        }
    }
}
