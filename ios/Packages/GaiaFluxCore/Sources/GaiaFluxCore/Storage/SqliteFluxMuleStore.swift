import Foundation
#if canImport(SQLite3)
import SQLite3
#else
import CSQLite
#endif

public enum SqliteStoreError: Error, Equatable, Sendable, CustomStringConvertible {
    case openFailed(code: Int32, message: String)
    case prepareFailed(code: Int32, message: String)
    case stepFailed(code: Int32, message: String)
    case execFailed(code: Int32, message: String)

    public var description: String {
        switch self {
        case .openFailed(let c, let m): return "SQLite open failed (\(c)): \(m)"
        case .prepareFailed(let c, let m): return "SQLite prepare failed (\(c)): \(m)"
        case .stepFailed(let c, let m): return "SQLite step failed (\(c)): \(m)"
        case .execFailed(let c, let m): return "SQLite exec failed (\(c)): \(m)"
        }
    }
}

private let gaiaSqliteTransient = unsafeBitCast(-1, to: sqlite3_destructor_type.self)

/// Zero-dependency WAL-mode SQLite3 offline Data-Mule store using system `libsqlite3`.
///
/// Security & durability guarantees:
///   - WAL journal mode (`PRAGMA journal_mode=WAL`) with immediate atomic per-record / per-chunk commit
///   - Exact resume cursor persistence across app crashes / field battery loss
///   - Strictly keyed by anonymous TRNG `nodeId` (`GAIA-Node-XXXXXXXX`); NEVER persists `CBPeripheral.identifier`
///   - On Apple platforms (`#if canImport(Darwin)`): applies `NSFileProtectionCompleteUnlessOpen`
///     (iOS) and `isExcludedFromBackup = true` so field telemetry never leaks to iCloud backups
public final class SqliteFluxMuleStore: FluxMuleStore, @unchecked Sendable {
    public let databasePath: String
    public private(set) var journalMode: String = ""

    private let lock = NSLock()
    private var db: OpaquePointer?

    public init(path: String) throws {
        self.databasePath = path

        if path != ":memory:" {
            let parentURL = URL(fileURLWithPath: path).deletingLastPathComponent()
            try FileManager.default.createDirectory(at: parentURL, withIntermediateDirectories: true)
        }

        var handle: OpaquePointer?
        let flags = SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_FULLMUTEX
        let rc = sqlite3_open_v2(path, &handle, flags, nil)
        guard rc == SQLITE_OK, let opened = handle else {
            let msg = handle.flatMap { String(cString: sqlite3_errmsg($0)) } ?? "unknown"
            if let handle { sqlite3_close(handle) }
            throw SqliteStoreError.openFailed(code: rc, message: msg)
        }
        self.db = opened

        do {
            try configureDatabaseUnlocked()
            try createSchemaUnlocked()
            applyAppleFileProtectionIfNeeded()
        } catch {
            sqlite3_close(opened)
            self.db = nil
            throw error
        }
    }

    deinit {
        close()
    }

    public func close() {
        lock.lock()
        defer { lock.unlock() }
        if let db {
            sqlite3_close_v2(db)
            self.db = nil
        }
    }

    // MARK: - Setup & Apple File Protection

    private func configureDatabaseUnlocked() throws {
        try execUnlocked("PRAGMA busy_timeout = 5000;")
        try execUnlocked("PRAGMA synchronous = NORMAL;")
        try execUnlocked("PRAGMA foreign_keys = ON;")

        // Query & set WAL mode (returns "wal" for file-backed DBs, "memory" for :memory:)
        var stmt: OpaquePointer?
        let rc = sqlite3_prepare_v2(db, "PRAGMA journal_mode = WAL;", -1, &stmt, nil)
        guard rc == SQLITE_OK, let stmt else {
            throw SqliteStoreError.prepareFailed(code: rc, message: lastErrorMessageUnlocked())
        }
        defer { sqlite3_finalize(stmt) }
        if sqlite3_step(stmt) == SQLITE_ROW, let cStr = sqlite3_column_text(stmt, 0) {
            self.journalMode = String(cString: cStr)
        }
    }

    private func createSchemaUnlocked() throws {
        try execUnlocked(
            """
            CREATE TABLE IF NOT EXISTS flux_closures (
                node_id TEXT NOT NULL,
                station_id TEXT NOT NULL,
                cycle_seq INTEGER NOT NULL,
                frame_bytes BLOB NOT NULL,
                transport TEXT NOT NULL,
                captured_at_ms INTEGER NOT NULL,
                upload_status TEXT NOT NULL,
                PRIMARY KEY (node_id, cycle_seq)
            );
            """
        )
        try execUnlocked(
            """
            CREATE TABLE IF NOT EXISTS level0_raw_chunks (
                node_id TEXT NOT NULL,
                cycle_seq INTEGER NOT NULL,
                chunk_idx INTEGER NOT NULL,
                chunk_bytes BLOB NOT NULL,
                PRIMARY KEY (node_id, cycle_seq, chunk_idx)
            );
            """
        )
        try execUnlocked(
            """
            CREATE TABLE IF NOT EXISTS sync_resume_cursors (
                node_id TEXT PRIMARY KEY,
                target_seq INTEGER NOT NULL,
                expected_total INTEGER NOT NULL,
                saved_closures INTEGER NOT NULL,
                saved_raw_chunks INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL
            );
            """
        )
    }

    private func applyAppleFileProtectionIfNeeded() {
        #if canImport(Darwin)
        guard databasePath != ":memory:" else { return }
        let paths = [databasePath, "\(databasePath)-wal", "\(databasePath)-shm"]
        for p in paths {
            guard FileManager.default.fileExists(atPath: p) else { continue }
            #if os(iOS) || os(tvOS) || os(watchOS)
            try? FileManager.default.setAttributes(
                [.protectionKey: FileProtectionType.completeUnlessOpen],
                ofItemAtPath: p
            )
            #endif
            var url = URL(fileURLWithPath: p)
            var values = URLResourceValues()
            values.isExcludedFromBackup = true
            try? url.setResourceValues(values)
        }
        #endif
    }

    // MARK: - FluxMuleStore Implementation

    @discardableResult
    public func saveClosure(_ closure: GaiaClosureRecord) throws -> Bool {
        lock.lock()
        defer { lock.unlock() }
        guard db != nil else { return false }

        if hasClosureUnlocked(nodeId: closure.nodeId, cycleSeq: closure.cycleSeq) {
            return false
        }

        // Enforce Red Team local DoS caps
        let totalClosures = queryIntUnlocked("SELECT COUNT(*) FROM flux_closures;")
        if totalClosures >= FluxMuleLimits.maxStoredClosuresCap {
            return false
        }
        let hasNode = queryIntUnlocked(
            "SELECT COUNT(1) FROM flux_closures WHERE node_id = ? LIMIT 1;",
            bindText1: closure.nodeId
        ) > 0
        if !hasNode {
            let distinctNodes = queryIntUnlocked("SELECT COUNT(DISTINCT node_id) FROM flux_closures;")
            if distinctNodes >= FluxMuleLimits.maxStationsCap {
                return false
            }
        }

        let sql = """
            INSERT OR IGNORE INTO flux_closures
            (node_id, station_id, cycle_seq, frame_bytes, transport, captured_at_ms, upload_status)
            VALUES (?, ?, ?, ?, ?, ?, ?);
            """
        var stmt: OpaquePointer?
        let rc = sqlite3_prepare_v2(db, sql, -1, &stmt, nil)
        guard rc == SQLITE_OK, let stmt else {
            throw SqliteStoreError.prepareFailed(code: rc, message: lastErrorMessageUnlocked())
        }
        defer { sqlite3_finalize(stmt) }

        let encodedFrame = GaiaAdvDecoder.encodeExtendedFrame(closure.frame)
        bindText(stmt, 1, closure.nodeId)
        bindText(stmt, 2, closure.stationId)
        sqlite3_bind_int64(stmt, 3, Int64(closure.cycleSeq))
        bindBlob(stmt, 4, encodedFrame)
        bindText(stmt, 5, closure.transport.rawValue)
        sqlite3_bind_int64(stmt, 6, closure.capturedAtMs)
        bindText(stmt, 7, closure.uploadStatus.rawValue)

        let stepRc = sqlite3_step(stmt)
        guard stepRc == SQLITE_DONE else {
            throw SqliteStoreError.stepFailed(code: stepRc, message: lastErrorMessageUnlocked())
        }
        let changed = sqlite3_changes(db) > 0
        if changed {
            applyAppleFileProtectionIfNeeded()
        }
        return changed
    }

    public func hasClosure(nodeId: String, cycleSeq: UInt32) -> Bool {
        lock.lock()
        defer { lock.unlock() }
        return hasClosureUnlocked(nodeId: nodeId, cycleSeq: cycleSeq)
    }

    public func getClosures(forNodeId nodeId: String) -> [GaiaClosureRecord] {
        lock.lock()
        defer { lock.unlock() }
        return queryClosuresUnlocked(
            sql: """
                SELECT node_id, station_id, cycle_seq, frame_bytes, transport, captured_at_ms, upload_status
                FROM flux_closures
                WHERE node_id = ?
                ORDER BY cycle_seq DESC;
                """,
            bindText1: nodeId
        )
    }

    public func getAllClosures() -> [GaiaClosureRecord] {
        lock.lock()
        defer { lock.unlock() }
        return queryClosuresUnlocked(
            sql: """
                SELECT node_id, station_id, cycle_seq, frame_bytes, transport, captured_at_ms, upload_status
                FROM flux_closures
                ORDER BY captured_at_ms DESC, cycle_seq DESC;
                """,
            bindText1: nil
        )
    }

    public func getPendingUploads() -> [GaiaClosureRecord] {
        lock.lock()
        defer { lock.unlock() }
        return queryClosuresUnlocked(
            sql: """
                SELECT node_id, station_id, cycle_seq, frame_bytes, transport, captured_at_ms, upload_status
                FROM flux_closures
                WHERE upload_status = 'PENDING'
                ORDER BY captured_at_ms ASC, cycle_seq ASC;
                """,
            bindText1: nil
        )
    }

    public func markUploaded(nodeId: String, cycleSeq: UInt32) throws {
        lock.lock()
        defer { lock.unlock() }
        guard db != nil else { return }
        let sql = "UPDATE flux_closures SET upload_status = 'UPLOADED' WHERE node_id = ? AND cycle_seq = ?;"
        var stmt: OpaquePointer?
        let rc = sqlite3_prepare_v2(db, sql, -1, &stmt, nil)
        guard rc == SQLITE_OK, let stmt else {
            throw SqliteStoreError.prepareFailed(code: rc, message: lastErrorMessageUnlocked())
        }
        defer { sqlite3_finalize(stmt) }
        bindText(stmt, 1, nodeId)
        sqlite3_bind_int64(stmt, 2, Int64(cycleSeq))
        let stepRc = sqlite3_step(stmt)
        guard stepRc == SQLITE_DONE else {
            throw SqliteStoreError.stepFailed(code: stepRc, message: lastErrorMessageUnlocked())
        }
    }

    public func lastSyncedSeq(forNodeId nodeId: String) -> UInt32? {
        lock.lock()
        defer { lock.unlock() }
        guard db != nil else { return nil }
        let sql = "SELECT MAX(cycle_seq) FROM flux_closures WHERE node_id = ?;"
        var stmt: OpaquePointer?
        guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK, let stmt else { return nil }
        defer { sqlite3_finalize(stmt) }
        bindText(stmt, 1, nodeId)
        if sqlite3_step(stmt) == SQLITE_ROW, sqlite3_column_type(stmt, 0) != SQLITE_NULL {
            return UInt32(clamping: sqlite3_column_int64(stmt, 0))
        }
        return nil
    }

    public func saveRawChunk(nodeId: String, chunk: Level0RawChunk) throws {
        lock.lock()
        defer { lock.unlock() }
        guard db != nil else { return }
        let sql = """
            INSERT OR REPLACE INTO level0_raw_chunks (node_id, cycle_seq, chunk_idx, chunk_bytes)
            VALUES (?, ?, ?, ?);
            """
        var stmt: OpaquePointer?
        let rc = sqlite3_prepare_v2(db, sql, -1, &stmt, nil)
        guard rc == SQLITE_OK, let stmt else {
            throw SqliteStoreError.prepareFailed(code: rc, message: lastErrorMessageUnlocked())
        }
        defer { sqlite3_finalize(stmt) }

        let encoded = GaiaAdvDecoder.encodeRawL0Chunk(
            cycleSeq: chunk.cycleSeq,
            chunkIndex: chunk.chunkIndex,
            totalChunks: chunk.totalChunks,
            samples: chunk.samples
        )
        bindText(stmt, 1, nodeId)
        sqlite3_bind_int64(stmt, 2, Int64(chunk.cycleSeq))
        sqlite3_bind_int(stmt, 3, Int32(chunk.chunkIndex))
        bindBlob(stmt, 4, encoded)

        let stepRc = sqlite3_step(stmt)
        guard stepRc == SQLITE_DONE else {
            throw SqliteStoreError.stepFailed(code: stepRc, message: lastErrorMessageUnlocked())
        }
    }

    public func getRawChunks(forNodeId nodeId: String, cycleSeq: UInt32) -> [Int: Level0RawChunk] {
        lock.lock()
        defer { lock.unlock() }
        guard db != nil else { return [:] }
        var result: [Int: Level0RawChunk] = [:]
        let sql = "SELECT chunk_idx, chunk_bytes FROM level0_raw_chunks WHERE node_id = ? AND cycle_seq = ? ORDER BY chunk_idx ASC;"
        var stmt: OpaquePointer?
        guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK, let stmt else { return [:] }
        defer { sqlite3_finalize(stmt) }
        bindText(stmt, 1, nodeId)
        sqlite3_bind_int64(stmt, 2, Int64(cycleSeq))
        while sqlite3_step(stmt) == SQLITE_ROW {
            let idx = Int(sqlite3_column_int(stmt, 0))
            if let blob = readBlob(stmt, 1), case .success(let chunk) = GaiaAdvDecoder.decodeRawL0Chunk(blob) {
                result[idx] = chunk
            }
        }
        return result
    }

    public func saveResumeCursor(_ cursor: ResumeCursor) throws {
        lock.lock()
        defer { lock.unlock() }
        guard db != nil else { return }
        let sql = """
            INSERT OR REPLACE INTO sync_resume_cursors
            (node_id, target_seq, expected_total, saved_closures, saved_raw_chunks, updated_at_ms)
            VALUES (?, ?, ?, ?, ?, ?);
            """
        var stmt: OpaquePointer?
        let rc = sqlite3_prepare_v2(db, sql, -1, &stmt, nil)
        guard rc == SQLITE_OK, let stmt else {
            throw SqliteStoreError.prepareFailed(code: rc, message: lastErrorMessageUnlocked())
        }
        defer { sqlite3_finalize(stmt) }
        bindText(stmt, 1, cursor.nodeId)
        sqlite3_bind_int64(stmt, 2, Int64(cursor.targetSeq))
        sqlite3_bind_int(stmt, 3, Int32(cursor.expectedTotal))
        sqlite3_bind_int(stmt, 4, Int32(cursor.savedClosures))
        sqlite3_bind_int(stmt, 5, Int32(cursor.savedRawChunks))
        sqlite3_bind_int64(stmt, 6, cursor.updatedAtMs)
        let stepRc = sqlite3_step(stmt)
        guard stepRc == SQLITE_DONE else {
            throw SqliteStoreError.stepFailed(code: stepRc, message: lastErrorMessageUnlocked())
        }
    }

    public func resumeCursor(forNodeId nodeId: String) -> ResumeCursor? {
        lock.lock()
        defer { lock.unlock() }
        guard db != nil else { return nil }
        let sql = """
            SELECT node_id, target_seq, expected_total, saved_closures, saved_raw_chunks, updated_at_ms
            FROM sync_resume_cursors WHERE node_id = ? LIMIT 1;
            """
        var stmt: OpaquePointer?
        guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK, let stmt else { return nil }
        defer { sqlite3_finalize(stmt) }
        bindText(stmt, 1, nodeId)
        guard sqlite3_step(stmt) == SQLITE_ROW else { return nil }
        return ResumeCursor(
            nodeId: readText(stmt, 0) ?? nodeId,
            targetSeq: UInt32(clamping: sqlite3_column_int64(stmt, 1)),
            expectedTotal: Int(sqlite3_column_int(stmt, 2)),
            savedClosures: Int(sqlite3_column_int(stmt, 3)),
            savedRawChunks: Int(sqlite3_column_int(stmt, 4)),
            updatedAtMs: sqlite3_column_int64(stmt, 5)
        )
    }

    public func clearResumeCursor(forNodeId nodeId: String) throws {
        lock.lock()
        defer { lock.unlock() }
        guard db != nil else { return }
        let sql = "DELETE FROM sync_resume_cursors WHERE node_id = ?;"
        var stmt: OpaquePointer?
        let rc = sqlite3_prepare_v2(db, sql, -1, &stmt, nil)
        guard rc == SQLITE_OK, let stmt else {
            throw SqliteStoreError.prepareFailed(code: rc, message: lastErrorMessageUnlocked())
        }
        defer { sqlite3_finalize(stmt) }
        bindText(stmt, 1, nodeId)
        let stepRc = sqlite3_step(stmt)
        guard stepRc == SQLITE_DONE else {
            throw SqliteStoreError.stepFailed(code: stepRc, message: lastErrorMessageUnlocked())
        }
    }

    // MARK: - Private SQLite Helpers

    private func hasClosureUnlocked(nodeId: String, cycleSeq: UInt32) -> Bool {
        guard db != nil else { return false }
        let sql = "SELECT 1 FROM flux_closures WHERE node_id = ? AND cycle_seq = ? LIMIT 1;"
        var stmt: OpaquePointer?
        guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK, let stmt else { return false }
        defer { sqlite3_finalize(stmt) }
        bindText(stmt, 1, nodeId)
        sqlite3_bind_int64(stmt, 2, Int64(cycleSeq))
        return sqlite3_step(stmt) == SQLITE_ROW
    }

    private func queryClosuresUnlocked(sql: String, bindText1: String?) -> [GaiaClosureRecord] {
        guard db != nil else { return [] }
        var stmt: OpaquePointer?
        guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK, let stmt else { return [] }
        defer { sqlite3_finalize(stmt) }
        if let bindText1 {
            bindText(stmt, 1, bindText1)
        }
        var results: [GaiaClosureRecord] = []
        while sqlite3_step(stmt) == SQLITE_ROW {
            guard
                let nodeId = readText(stmt, 0),
                let stationId = readText(stmt, 1),
                let blob = readBlob(stmt, 3),
                case .success(let frame) = GaiaAdvDecoder.decodeExtendedFrame(blob)
            else { continue }
            let cycleSeq = UInt32(clamping: sqlite3_column_int64(stmt, 2))
            let transportRaw = readText(stmt, 4) ?? IngestTransport.bleAdvSummary.rawValue
            let transport = IngestTransport(rawValue: transportRaw) ?? .bleAdvSummary
            let capturedAtMs = sqlite3_column_int64(stmt, 5)
            let uploadRaw = readText(stmt, 6) ?? UploadStatus.pending.rawValue
            let uploadStatus = UploadStatus(rawValue: uploadRaw) ?? .pending

            results.append(
                GaiaClosureRecord(
                    nodeId: nodeId,
                    stationId: stationId,
                    cycleSeq: cycleSeq,
                    frame: frame,
                    transport: transport,
                    capturedAtMs: capturedAtMs,
                    uploadStatus: uploadStatus
                )
            )
        }
        return results
    }

    private func queryIntUnlocked(_ sql: String, bindText1: String? = nil) -> Int {
        guard db != nil else { return 0 }
        var stmt: OpaquePointer?
        guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK, let stmt else { return 0 }
        defer { sqlite3_finalize(stmt) }
        if let bindText1 {
            bindText(stmt, 1, bindText1)
        }
        return sqlite3_step(stmt) == SQLITE_ROW ? Int(sqlite3_column_int64(stmt, 0)) : 0
    }

    private func execUnlocked(_ sql: String) throws {
        var errMsg: UnsafeMutablePointer<CChar>?
        let rc = sqlite3_exec(db, sql, nil, nil, &errMsg)
        if rc != SQLITE_OK {
            let msg = errMsg.map { String(cString: $0) } ?? lastErrorMessageUnlocked()
            if let errMsg { sqlite3_free(errMsg) }
            throw SqliteStoreError.execFailed(code: rc, message: msg)
        }
    }

    private func lastErrorMessageUnlocked() -> String {
        guard let db else { return "database closed" }
        return String(cString: sqlite3_errmsg(db))
    }

    private func bindText(_ stmt: OpaquePointer, _ index: Int32, _ value: String) {
        value.withCString { cstr in
            _ = sqlite3_bind_text(stmt, index, cstr, -1, gaiaSqliteTransient)
        }
    }

    private func bindBlob(_ stmt: OpaquePointer, _ index: Int32, _ data: Data) {
        data.withUnsafeBytes { raw in
            _ = sqlite3_bind_blob(stmt, index, raw.baseAddress, Int32(raw.count), gaiaSqliteTransient)
        }
    }

    private func readText(_ stmt: OpaquePointer, _ col: Int32) -> String? {
        guard let ptr = sqlite3_column_text(stmt, col) else { return nil }
        return String(cString: ptr)
    }

    private func readBlob(_ stmt: OpaquePointer, _ col: Int32) -> Data? {
        guard let ptr = sqlite3_column_blob(stmt, col) else { return nil }
        let len = Int(sqlite3_column_bytes(stmt, col))
        guard len >= 0 else { return nil }
        return Data(bytes: ptr, count: len)
    }
}
