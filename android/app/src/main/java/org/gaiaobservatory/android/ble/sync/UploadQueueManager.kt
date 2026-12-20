package org.gaiaobservatory.android.ble.sync

import kotlin.math.min

interface TelemetryUploader {
    /** Returns HTTP status code (200..299 = accepted), or -1 on network error. */
    suspend fun uploadBatchCsv(csvPayload: String): Int
}

data class UploadBatchResult(
    val uploadedCount: Int,
    val remainingCount: Int,
    val nextRetryBackoffSec: Long,
    val lastError: String? = null
)

/**
 * Pure-Kotlin offline-first HTTPS upload queue manager with bounded exponential backoff.
 */
class UploadQueueManager(
    private val store: FluxMuleStore,
    private val uploader: TelemetryUploader
) {
    private var consecutiveFailures: Int = 0

    fun computeBackoffSeconds(attempt: Int): Long {
        if (attempt <= 0) return 0L
        val shift = min(attempt - 1, 10)
        return min(5L shl shift, 3_600L)
    }

    suspend fun flushPending(csvBuilder: (List<StoredClosure>) -> String): UploadBatchResult {
        val pending = store.getPendingUploads()
        if (pending.isEmpty()) {
            consecutiveFailures = 0
            return UploadBatchResult(0, 0, 0L)
        }
        val payload = csvBuilder(pending)
        val status = uploader.uploadBatchCsv(payload)
        return if (status in 200..299) {
            pending.forEach { store.markUploaded(it.stationId, it.cycleSeq) }
            consecutiveFailures = 0
            UploadBatchResult(uploadedCount = pending.size, remainingCount = 0, nextRetryBackoffSec = 0L)
        } else {
            consecutiveFailures++
            val backoff = computeBackoffSeconds(consecutiveFailures)
            val err = if (status < 0) "Offline or network unreachable — data safely saved on phone"
            else "Server returned HTTP $status — will retry safely"
            UploadBatchResult(0, pending.size, backoff, err)
        }
    }
}
