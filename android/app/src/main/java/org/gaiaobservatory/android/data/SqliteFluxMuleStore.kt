package org.gaiaobservatory.android.data

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import org.gaiaobservatory.android.ble.protocol.DecodeResult
import org.gaiaobservatory.android.ble.protocol.GaiaAdvDecoder
import org.gaiaobservatory.android.ble.protocol.IngestTransport
import org.gaiaobservatory.android.ble.protocol.Level0RawChunk
import org.gaiaobservatory.android.ble.sync.FluxMuleStore
import org.gaiaobservatory.android.ble.sync.StoredClosure
import org.gaiaobservatory.android.ble.sync.UploadStatus

/**
 * Zero-bloat WAL-mode SQLite offline data-mule store (no Room/KSP/Kapt required).
 * Persists exact 80-byte raw frames + verified Level-0 raw chunks so power loss or app kill
 * never loses field data captured in remote marshes or permafrost sites.
 */
class SqliteFluxMuleStore(context: Context) :
    SQLiteOpenHelper(context.applicationContext, "gaia_flux_mule.db", null, 1),
    FluxMuleStore {

    override fun onConfigure(db: SQLiteDatabase) {
        super.onConfigure(db)
        db.enableWriteAheadLogging()
    }

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE flux_closures (
                station_id TEXT NOT NULL,
                cycle_seq INTEGER NOT NULL,
                frame_bytes BLOB NOT NULL,
                transport TEXT NOT NULL,
                captured_at_ms INTEGER NOT NULL,
                upload_status TEXT NOT NULL,
                PRIMARY KEY (station_id, cycle_seq)
            )
            """.trimIndent()
        )
        db.execSQL(
            """
            CREATE TABLE level0_raw_chunks (
                station_id TEXT NOT NULL,
                cycle_seq INTEGER NOT NULL,
                chunk_idx INTEGER NOT NULL,
                chunk_bytes BLOB NOT NULL,
                PRIMARY KEY (station_id, cycle_seq, chunk_idx)
            )
            """.trimIndent()
        )
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit

    @Synchronized
    override fun saveClosure(closure: StoredClosure): Boolean {
        if (hasClosure(closure.stationId, closure.cycleSeq)) return false
        val db = writableDatabase
        val countCursor = db.rawQuery("SELECT COUNT(*) FROM flux_closures", null)
        val total = countCursor.use { if (it.moveToFirst()) it.getInt(0) else 0 }
        if (total >= FluxMuleStore.MAX_STORED_CLOSURES_CAP) return false

        val cv = ContentValues().apply {
            put("station_id", closure.stationId)
            put("cycle_seq", closure.cycleSeq)
            put("frame_bytes", GaiaAdvDecoder.encodeExtendedFrame(closure.frame))
            put("transport", closure.transport.name)
            put("captured_at_ms", closure.capturedAtMs)
            put("upload_status", closure.uploadStatus.name)
        }
        return db.insertWithOnConflict("flux_closures", null, cv, SQLiteDatabase.CONFLICT_IGNORE) != -1L
    }

    @Synchronized
    override fun hasClosure(stationId: String, cycleSeq: Long): Boolean {
        val c = readableDatabase.rawQuery(
            "SELECT 1 FROM flux_closures WHERE station_id=? AND cycle_seq=? LIMIT 1",
            arrayOf(stationId, cycleSeq.toString())
        )
        return c.use { it.moveToFirst() }
    }

    @Synchronized
    override fun getClosuresForStation(stationId: String): List<StoredClosure> =
        queryClosures("SELECT station_id, cycle_seq, frame_bytes, transport, captured_at_ms, upload_status FROM flux_closures WHERE station_id=? ORDER BY cycle_seq DESC", arrayOf(stationId))

    @Synchronized
    override fun getAllClosures(): List<StoredClosure> =
        queryClosures("SELECT station_id, cycle_seq, frame_bytes, transport, captured_at_ms, upload_status FROM flux_closures ORDER BY captured_at_ms DESC", null)

    @Synchronized
    override fun getPendingUploads(): List<StoredClosure> =
        queryClosures("SELECT station_id, cycle_seq, frame_bytes, transport, captured_at_ms, upload_status FROM flux_closures WHERE upload_status='PENDING' ORDER BY captured_at_ms ASC", null)

    @Synchronized
    override fun markUploaded(stationId: String, cycleSeq: Long) {
        val cv = ContentValues().apply { put("upload_status", UploadStatus.UPLOADED.name) }
        writableDatabase.update("flux_closures", cv, "station_id=? AND cycle_seq=?", arrayOf(stationId, cycleSeq.toString()))
    }

    @Synchronized
    override fun lastSyncedSeq(stationId: String): Long? {
        val c = readableDatabase.rawQuery(
            "SELECT MAX(cycle_seq) FROM flux_closures WHERE station_id=?",
            arrayOf(stationId)
        )
        return c.use { if (it.moveToFirst() && !it.isNull(0)) it.getLong(0) else null }
    }

    @Synchronized
    override fun saveRawChunk(stationId: String, chunk: Level0RawChunk) {
        val bytes = GaiaAdvDecoder.encodeRawL0Chunk(chunk.cycleSeq, chunk.chunkIndex, chunk.totalChunks, chunk.samples)
        val cv = ContentValues().apply {
            put("station_id", stationId)
            put("cycle_seq", chunk.cycleSeq)
            put("chunk_idx", chunk.chunkIndex)
            put("chunk_bytes", bytes)
        }
        writableDatabase.insertWithOnConflict("level0_raw_chunks", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
    }

    @Synchronized
    override fun getRawChunks(stationId: String, cycleSeq: Long): Map<Int, Level0RawChunk> {
        val result = linkedMapOf<Int, Level0RawChunk>()
        val c = readableDatabase.rawQuery(
            "SELECT chunk_idx, chunk_bytes FROM level0_raw_chunks WHERE station_id=? AND cycle_seq=?",
            arrayOf(stationId, cycleSeq.toString())
        )
        c.use {
            while (it.moveToNext()) {
                val idx = it.getInt(0)
                val blob = it.getBlob(1)
                val dec = GaiaAdvDecoder.decodeRawL0Chunk(blob)
                if (dec is DecodeResult.Ok) result[idx] = dec.value
            }
        }
        return result
    }

    private fun queryClosures(sql: String, args: Array<String>?): List<StoredClosure> {
        val list = mutableListOf<StoredClosure>()
        val c = readableDatabase.rawQuery(sql, args)
        c.use {
            while (it.moveToNext()) {
                val blob = it.getBlob(2)
                val dec = GaiaAdvDecoder.decodeExtendedFrame(blob)
                if (dec is DecodeResult.Ok) {
                    list.add(
                        StoredClosure(
                            stationId = it.getString(0),
                            cycleSeq = it.getLong(1),
                            frame = dec.value,
                            transport = runCatching { IngestTransport.valueOf(it.getString(3)) }.getOrDefault(IngestTransport.BLE_ADV_SUMMARY),
                            capturedAtMs = it.getLong(4),
                            uploadStatus = runCatching { UploadStatus.valueOf(it.getString(5)) }.getOrDefault(UploadStatus.PENDING)
                        )
                    )
                }
            }
        }
        return list
    }
}
