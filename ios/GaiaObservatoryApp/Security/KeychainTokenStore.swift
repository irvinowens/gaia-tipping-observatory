import Foundation
import OSLog
import Security

/// Red Team Control #5:
/// Stores the optional openSenseMap `access_token` (and optional `senseBoxId`) strictly
/// in the iOS Keychain using `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`.
/// Never touches `UserDefaults` or SQLite for credentials, and never logs secret values.
public final class KeychainTokenStore: Sendable {
    public enum KeychainError: Error, Equatable {
        case encodingFailed
        case unexpectedStatus(OSStatus)
    }

    private let service: String
    private let logger = Logger(subsystem: "org.gaiaobservatory.ios", category: "KeychainTokenStore")

    private static let accessTokenAccount = "opensensemap.access_token"
    private static let senseBoxIdAccount = "opensensemap.sensebox_id"

    public init(service: String = "org.gaiaobservatory.ios.credentials") {
        self.service = service
    }

    // MARK: - openSenseMap Access Token

    public func saveAccessToken(_ token: String) throws {
        let trimmed = token.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            try deleteAccessToken()
            return
        }
        try upsert(value: trimmed, account: Self.accessTokenAccount)
        logger.info("Stored openSenseMap access token in device-only Keychain (length: \(trimmed.count, privacy: .private))")
    }

    public func loadAccessToken() -> String? {
        load(account: Self.accessTokenAccount)
    }

    public func deleteAccessToken() throws {
        try delete(account: Self.accessTokenAccount)
        logger.info("Cleared openSenseMap access token from Keychain")
    }

    public var hasAccessToken: Bool {
        loadAccessToken() != nil
    }

    // MARK: - Optional senseBox ID

    public func saveSenseBoxId(_ boxId: String) throws {
        let trimmed = boxId.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            try deleteSenseBoxId()
            return
        }
        try upsert(value: trimmed, account: Self.senseBoxIdAccount)
    }

    public func loadSenseBoxId() -> String? {
        load(account: Self.senseBoxIdAccount)
    }

    public func deleteSenseBoxId() throws {
        try delete(account: Self.senseBoxIdAccount)
    }

    // MARK: - Private Keychain Primitives

    private func upsert(value: String, account: String) throws {
        guard let data = value.data(using: .utf8) else {
            throw KeychainError.encodingFailed
        }

        // Remove any existing item before inserting to guarantee accessibility attributes are refreshed.
        try? delete(account: account)

        let query: [CFString: Any] = [
            kSecClass: kSecClassGenericPassword,
            kSecAttrService: service,
            kSecAttrAccount: account,
            kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
            kSecValueData: data
        ]

        let status = SecItemAdd(query as CFDictionary, nil)
        guard status == errSecSuccess else {
            logger.error("Keychain write failed with status \(status, privacy: .public)")
            throw KeychainError.unexpectedStatus(status)
        }
    }

    private func load(account: String) -> String? {
        let query: [CFString: Any] = [
            kSecClass: kSecClassGenericPassword,
            kSecAttrService: service,
            kSecAttrAccount: account,
            kSecMatchLimit: kSecMatchLimitOne,
            kSecReturnData: true
        ]

        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess,
              let data = item as? Data,
              let secret = String(data: data, encoding: .utf8),
              !secret.isEmpty else {
            return nil
        }
        return secret
    }

    private func delete(account: String) throws {
        let query: [CFString: Any] = [
            kSecClass: kSecClassGenericPassword,
            kSecAttrService: service,
            kSecAttrAccount: account
        ]

        let status = SecItemDelete(query as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else {
            logger.error("Keychain delete failed with status \(status, privacy: .public)")
            throw KeychainError.unexpectedStatus(status)
        }
    }
}
