package org.gaiaobservatory.android.ble.sync

import org.gaiaobservatory.android.ble.protocol.GaiaExtendedFrameV1
import org.gaiaobservatory.android.ble.protocol.IngestTransport
import org.gaiaobservatory.android.ble.protocol.Level0RawChunk
import java.util.concurrent.ConcurrentHashMap

enum class UploadStatus { PENDING, UPLOADED }

data class StoredClosure(
    val stationId: String,
    val cycleSeq: Long,
    val frame: GaiaExtendedFrameV1,
    val transport: IngestTransport,
    val capturedAtMs: Long,
    val uploadStatus: UploadStatus = UploadStatus.PENDING
)

/**
 * Offline Data-Mule durable storage contract (zero android.* imports).
 * Deduplicates by (stationId, cycleSeq, payloadCrc32) and enforces Red Team local DoS caps.
 */
interface FluxMuleStore {
    companion object {
        const val MAX_STATIONS_CAP: Int = 100
        const val MAX_STORED_CLOSURES_CAP: Int = 2_000
    }

    /** Returns true if inserted (new record), false if duplicate or rejected by DoS cap. */
    fun saveClosure(closure: StoredClosure): Boolean
    fun hasClosure(stationId: String, cycleSeq: Long): Boolean
    fun getClosuresForStation(stationId: String): List<StoredClosure>
    fun getAllClosures(): List<StoredClosure>
    fun getPendingUploads(): List<StoredClosure>
    fun markUploaded(stationId: String, cycleSeq: Long)
    fun lastSyncedSeq(stationId: String): Long?

    /** Commits each verified Level-0 raw chunk immediately for mid-transfer partial resume. */
    fun saveRawChunk(stationId: String, chunk: Level0RawChunk)
    fun getRawChunks(stationId: String, cycleSeq: Long): Map<Int, Level0RawChunk>
}

class InMemoryFluxMuleStore : FluxMuleStore {
    private val closures = ConcurrentHashMap<Pair<String, Long>, StoredClosure>()
    private val rawChunks = ConcurrentHashMap<Pair<String, Long>, MutableMap<Int, Level0RawChunk>>()
    private val knownStations = ConcurrentHashMap.newKeySet<String>()

    override fun saveClosure(closure: StoredClosure): Boolean {
        val key = closure.stationId to closure.cycleSeq
        if (closures.containsKey(key)) return false
        if (!knownStations.contains(closure.stationId) && knownStations.size >= FluxMuleStore.MAX_STATIONS_CAP) {
            return false
        }
        if (closures.size >= FluxMuleStore.MAX_STORED_CLOSURES_CAP) {
            return false
        }
        knownStations.add(closure.stationId)
        closures[key] = closure
        return true
    }

    override fun hasClosure(stationId: String, cycleSeq: Long): Boolean =
        closures.containsKey(stationId to cycleSeq)

    override fun getClosuresForStation(stationId: String): List<StoredClosure> =
        closures.values.filter { it.stationId == stationId }.sortedByDescending { it.cycleSeq }

    override fun getAllClosures(): List<StoredClosure> =
        closures.values.sortedByDescending { it.capturedAtMs }

    override fun getPendingUploads(): List<StoredClosure> =
        closures.values.filter { it.uploadStatus == UploadStatus.PENDING }.sortedBy { it.capturedAtMs }

    override fun markUploaded(stationId: String, cycleSeq: Long) {
        val key = stationId to cycleSeq
        closures[key]?.let { closures[key] = it.copy(uploadStatus = UploadStatus.UPLOADED) }
    }

    override fun lastSyncedSeq(stationId: String): Long? =
        closures.values.filter { it.stationId == stationId }.maxOfOrNull { it.cycleSeq }

    override fun saveRawChunk(stationId: String, chunk: Level0RawChunk) {
        val map = rawChunks.computeIfAbsent(stationId to chunk.cycleSeq) { ConcurrentHashMap() }
        map[chunk.chunkIndex] = chunk
    }

    override fun getRawChunks(stationId: String, cycleSeq: Long): Map<Int, Level0RawChunk> =
        rawChunks[stationId to cycleSeq]?.toMap() ?: emptyMap()
}
