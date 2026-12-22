import Foundation
import OSLog

/// Red Team Control #6:
/// Hardened HTTPS-only uploader using `URLSessionConfiguration.ephemeral` (`urlCache = nil`),
/// strict `https://api.opensensemap.org` host allowlist, zero automatic HTTP redirects,
/// zero PII, and Alpha Pre-Bench sandbox/dry-run awareness.
public final class GaiaApiClient: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
    public enum UploadOutcome: Equatable, Sendable {
        case uploaded(httpStatus: Int, recordCount: Int)
        case sandboxDryRun(recordCount: Int, reason: String)
        case rejectedPolicy(String)
        case networkFailure(String)
    }

    /// Strict HTTPS-only host allowlist for field telemetry uploads.
    public static let allowedHosts: Set<String> = [
        "api.opensensemap.org"
    ]

    private let tokenStore: KeychainTokenStore
    private let logger = Logger(subsystem: "org.gaiaobservatory.ios", category: "GaiaApiClient")
    private lazy var session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil
        config.httpCookieStorage = nil
        config.httpShouldSetCookies = false
        config.requestCachePolicy = .reloadIgnoringLocalAndRemoteCacheData
        config.waitsForConnectivity = false
        config.timeoutIntervalForRequest = 15
        config.timeoutIntervalForResource = 30
        return URLSession(configuration: config, delegate: self, delegateQueue: nil)
    }()

    public init(tokenStore: KeychainTokenStore) {
        self.tokenStore = tokenStore
        super.init()
    }

    deinit {
        session.invalidateAndCancel()
    }

    /// Validates that a destination URL satisfies strict HTTPS-only, allowlisted host,
    /// standard TLS port, and zero embedded credentials.
    public static func isAllowedUploadURL(_ url: URL) -> Bool {
        guard let components = URLComponents(url: url, resolvingAgainstBaseURL: false) else {
            return false
        }
        guard components.scheme?.lowercased() == "https" else {
            return false
        }
        guard let host = components.host?.lowercased(), allowedHosts.contains(host) else {
            return false
        }
        guard components.user == nil, components.password == nil else {
            return false
        }
        if let port = components.port, port != 443 {
            return false
        }
        return true
    }

    /// Uploads a COSORE-compatible CSV batch to the user's configured openSenseMap senseBox.
    /// In Alpha Pre-Bench or Demo mode (or when no senseBox credentials are stored in Keychain),
    /// performs a local dry-run without sending synthetic/unconfigured data over the network.
    public func uploadBatchCsv(
        _ csvPayload: String,
        recordCount: Int,
        containsSimulatedData: Bool = false
    ) async -> UploadOutcome {
        guard recordCount > 0, !csvPayload.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            return .rejectedPolicy("No readings waiting to upload.")
        }

        if containsSimulatedData {
            return .sandboxDryRun(
                recordCount: recordCount,
                reason: "Demo readings stay offline in Alpha sandbox mode. Use Save CSV to inspect the exact COSORE export."
            )
        }

        guard let rawBoxId = tokenStore.loadSenseBoxId(),
              let token = tokenStore.loadAccessToken(),
              Self.isValidSenseBoxId(rawBoxId) else {
            return .sandboxDryRun(
                recordCount: recordCount,
                reason: "Alpha Pre-Bench offline mode: add an openSenseMap senseBox ID & token in About · Alpha, or share the COSORE CSV directly."
            )
        }

        guard let url = URL(string: "https://api.opensensemap.org/boxes/\(rawBoxId)/data"),
              Self.isAllowedUploadURL(url) else {
            return .rejectedPolicy("Upload destination blocked by strict HTTPS allowlist.")
        }

        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.cachePolicy = .reloadIgnoringLocalAndRemoteCacheData
        request.setValue("text/csv; charset=utf-8", forHTTPHeaderField: "Content-Type")
        request.setValue(token, forHTTPHeaderField: "Authorization")
        request.setValue("GAIA-Observatory-iOS/0.2.1-alpha", forHTTPHeaderField: "User-Agent")
        request.httpBody = Data(csvPayload.utf8)

        do {
            let (_, response) = try await session.data(for: request)
            guard let http = response as? HTTPURLResponse else {
                return .networkFailure("Unexpected server response — your readings remain safely saved on iPhone.")
            }
            if (200...299).contains(http.statusCode) {
                logger.info("Uploaded \(recordCount, privacy: .public) field readings (HTTP \(http.statusCode, privacy: .public))")
                return .uploaded(httpStatus: http.statusCode, recordCount: recordCount)
            } else if (300...399).contains(http.statusCode) {
                logger.warning("Blocked HTTP redirect status \(http.statusCode, privacy: .public)")
                return .rejectedPolicy("Server redirect blocked for security — readings remain safely saved on iPhone.")
            } else if http.statusCode == 401 || http.statusCode == 403 {
                return .networkFailure("Upload token was declined — check your openSenseMap token in About · Alpha.")
            } else {
                return .networkFailure("Server temporarily unavailable (HTTP \(http.statusCode)) — readings remain safely saved on iPhone.")
            }
        } catch {
            logger.notice("Upload deferred while offline or unreachable")
            return .networkFailure("No internet connection — your readings remain safely saved on iPhone.")
        }
    }

    /// Strict 24-hex Mongo ObjectId validation for openSenseMap senseBox identifiers to prevent path traversal.
    public static func isValidSenseBoxId(_ candidate: String) -> Bool {
        let trimmed = candidate.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.count == 24 else { return false }
        return trimmed.unicodeScalars.allSatisfy { scalar in
            (scalar.value >= 48 && scalar.value <= 57) ||
            (scalar.value >= 65 && scalar.value <= 70) ||
            (scalar.value >= 97 && scalar.value <= 102)
        }
    }

    // MARK: - URLSessionTaskDelegate (Red Team Control #6: Block ALL Redirects)

    public func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }
}
