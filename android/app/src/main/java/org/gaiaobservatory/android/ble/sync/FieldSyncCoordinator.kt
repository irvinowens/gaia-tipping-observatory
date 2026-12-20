package org.gaiaobservatory.android.ble.sync

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import org.gaiaobservatory.android.ble.protocol.DecodeResult
import org.gaiaobservatory.android.ble.protocol.GaiaAdvDecoder
import org.gaiaobservatory.android.ble.protocol.GaiaBleSpec
import org.gaiaobservatory.android.ble.protocol.GaiaExtendedFrameV1
import org.gaiaobservatory.android.ble.protocol.IngestTransport
import org.gaiaobservatory.android.ble.transport.BleConnectionManager
import org.gaiaobservatory.android.ble.transport.BleFailureReason
import org.gaiaobservatory.android.ble.transport.CancellationReason
import org.gaiaobservatory.android.ble.transport.ConnectTransaction
import org.gaiaobservatory.android.ble.transport.DiscoverServicesTransaction
import org.gaiaobservatory.android.ble.transport.GaiaScanAdvertisement
import org.gaiaobservatory.android.ble.transport.MonotonicClock
import org.gaiaobservatory.android.ble.transport.ReadCharacteristicTransaction
import org.gaiaobservatory.android.ble.transport.RequestMtuTransaction
import org.gaiaobservatory.android.ble.transport.SystemMonotonicClock
import org.gaiaobservatory.android.ble.transport.TransactionResult

sealed interface ChamberSyncStatus {
    data object BroadcastCaptured : ChamberSyncStatus
    data class HistoryWaiting(val estimatedMissing: Int) : ChamberSyncStatus
    data class Pulling(val completed: Int, val total: Int, val phaseLabel: String) : ChamberSyncStatus
    data class SyncComplete(val savedCount: Int) : ChamberSyncStatus
    data class PartialResumable(val saved: Int, val remaining: Int, val reason: String) : ChamberSyncStatus
    data class RadioBusyGatt133(val saved: Int, val cooldownSeconds: Int = 3) : ChamberSyncStatus
}

data class NearbyChamberUi(
    val stationId: String,
    val address: String,
    val rssiDbm: Int,
    val isLegacyPhoneBeacon: Boolean,
    val latestFrame: GaiaExtendedFrameV1?,
    val latestSeq: Long,
    val backlogCount: Int,
    val lastSeenMs: Long,
    val isSimulated: Boolean = false,
    val syncStatus: ChamberSyncStatus = ChamberSyncStatus.BroadcastCaptured
)

/**
 * Tier 3 Field Sync Coordinator (pure Kotlin, zero android.* imports).
 *
 * Implements Broadcast-First ingestion (0 s connect via BLE 5.0 Extended Adv) and
 * selective, strictly READ-ONLY GATT backlog + Level-0 raw chunk pulls with
 * immediate per-record commit and partial-transfer resume.
 */
class FieldSyncCoordinator(
    private val store: FluxMuleStore,
    private val connectionManager: BleConnectionManager,
    private val clock: MonotonicClock = SystemMonotonicClock
) {
    private val _chambers = MutableStateFlow<Map<String, NearbyChamberUi>>(emptyMap())
    val chambers: StateFlow<Map<String, NearbyChamberUi>> = _chambers.asStateFlow()

    private val _queuedUploadCount = MutableStateFlow(store.getPendingUploads().size)
    val queuedUploadCount: StateFlow<Int> = _queuedUploadCount.asStateFlow()

    private val _rejectedFrameCount = MutableStateFlow(0)
    val rejectedFrameCount: StateFlow<Int> = _rejectedFrameCount.asStateFlow()

    /**
     * Ingests a deep-copied BLE scan advertisement with ZERO connection.
     * Supports both 80-byte BLE 5.0 Extended Advertising frames and 20-byte Legacy BLE 4.2 beacons.
     */
    fun onAdvertisementObserved(adv: GaiaScanAdvertisement, isSimulated: Boolean = false): Boolean {
        val nowMs = clock.currentTimeMillis()

        // 1) Try BLE 5.0 Extended Advertising 80-byte Service Data frame first (0 s connect!)
        val extBytes = GaiaAdvDecoder.extractExtAdvServiceData(adv.rawScanRecordCopy)
        if (extBytes != null) {
            when (val decoded = GaiaAdvDecoder.decodeExtendedFrame(extBytes)) {
                is DecodeResult.Ok -> {
                    val frame = decoded.value
                    val prevLastSeq = store.lastSyncedSeq(frame.stationId)
                    store.saveClosure(
                        StoredClosure(
                            stationId = frame.stationId,
                            cycleSeq = frame.latestCycleSeq,
                            frame = frame,
                            transport = IngestTransport.BLE_ADV_SUMMARY,
                            capturedAtMs = nowMs
                        )
                    )
                    refreshPendingCount()

                    val missingHistory = computeMissingBacklog(frame.stationId, frame.latestCycleSeq, frame.backlogCount, prevLastSeq)
                    val existing = _chambers.value[frame.stationId]
                    val nextStatus = when {
                        existing?.syncStatus is ChamberSyncStatus.Pulling -> existing.syncStatus
                        existing?.syncStatus is ChamberSyncStatus.PartialResumable -> existing.syncStatus
                        existing?.syncStatus is ChamberSyncStatus.RadioBusyGatt133 -> existing.syncStatus
                        existing?.syncStatus is ChamberSyncStatus.SyncComplete && existing.latestSeq == frame.latestCycleSeq -> existing.syncStatus
                        missingHistory > 0 -> ChamberSyncStatus.HistoryWaiting(missingHistory)
                        else -> ChamberSyncStatus.BroadcastCaptured
                    }
                    _chambers.update { map ->
                        map + (frame.stationId to NearbyChamberUi(
                            stationId = frame.stationId,
                            address = adv.address,
                            rssiDbm = adv.rssiDbm,
                            isLegacyPhoneBeacon = false,
                            latestFrame = frame,
                            latestSeq = frame.latestCycleSeq,
                            backlogCount = frame.backlogCount,
                            lastSeenMs = nowMs,
                            isSimulated = isSimulated,
                            syncStatus = nextStatus
                        ))
                    }
                    return true
                }
                is DecodeResult.Err -> {
                    _rejectedFrameCount.update { it + 1 }
                    return false
                }
            }
        }

        // 2) Fallback: BLE 4.2 Legacy 20-byte SCAN_RSP beacon (flags HistoryWaiting so phone can GATT pull)
        val legBytes = GaiaAdvDecoder.extractLegacyScanRspBeacon(adv.rawScanRecordCopy)
        if (legBytes != null) {
            when (val decoded = GaiaAdvDecoder.decodeLegacyBeacon(legBytes)) {
                is DecodeResult.Ok -> {
                    val b = decoded.value
                    val needPull = !store.hasClosure(b.stationId, b.latestCycleSeq) || b.backlogCount > 1
                    val existing = _chambers.value[b.stationId]
                    val nextStatus = when {
                        existing?.syncStatus is ChamberSyncStatus.Pulling -> existing.syncStatus
                        needPull -> ChamberSyncStatus.HistoryWaiting(b.backlogCount.coerceAtLeast(1))
                        else -> ChamberSyncStatus.BroadcastCaptured
                    }
                    _chambers.update { map ->
                        map + (b.stationId to NearbyChamberUi(
                            stationId = b.stationId,
                            address = adv.address,
                            rssiDbm = adv.rssiDbm,
                            isLegacyPhoneBeacon = true,
                            latestFrame = existing?.latestFrame,
                            latestSeq = b.latestCycleSeq,
                            backlogCount = b.backlogCount,
                            lastSeenMs = nowMs,
                            isSimulated = isSimulated,
                            syncStatus = nextStatus
                        ))
                    }
                    return true
                }
                is DecodeResult.Err -> {
                    _rejectedFrameCount.update { it + 1 }
                    return false
                }
            }
        }
        return false
    }

    /**
     * Runs a single serialized, strictly READ-ONLY GATT composite session to pull
     * missed summary pages and/or Level-0 raw 5 s closure chunks, committing every
     * verified record immediately so mid-transfer drops resume cleanly.
     */
    suspend fun pullHistoryReadOnly(stationId: String, includeLevel0Raw: Boolean = true): ChamberSyncStatus {
        val chamber = _chambers.value[stationId]
            ?: return ChamberSyncStatus.PartialResumable(0, 0, "Chamber not in range")

        fun savedTotal(): Int = store.getClosuresForStation(stationId).size
        fun remainingFor(expected: Int): Int = (expected - savedTotal()).coerceAtLeast(1)

        var totalExpected = chamber.backlogCount.coerceAtLeast(savedTotal()).coerceAtLeast(1)
        updateChamberStatus(stationId, ChamberSyncStatus.Pulling(savedTotal(), totalExpected, "Connecting wirelessly…"))

        var totalBytesRead = 0

        val finalStatus = connectionManager.withExclusiveConnectionSlot(chamber.address) { queue ->
            queue.runCompositeSession { runChild ->
                // Step 1: Connect (with Bitgatt GATT 133 close + single backoff retry)
                when (val cRes = runChild(ConnectTransaction())) {
                    is TransactionResult.Success -> Unit
                    is TransactionResult.Cancelled -> return@runCompositeSession ChamberSyncStatus.PartialResumable(
                        savedTotal(), remainingFor(totalExpected), "Stopped (${cRes.reason.name.lowercase()})"
                    )
                    is TransactionResult.Failure -> {
                        return@runCompositeSession if (cRes.reason == BleFailureReason.GATT_133_RADIO_BUSY || cRes.gattStatus == 133) {
                            ChamberSyncStatus.RadioBusyGatt133(savedTotal(), 3)
                        } else {
                            ChamberSyncStatus.PartialResumable(savedTotal(), remainingFor(totalExpected), "Could not connect — step closer and try again.")
                        }
                    }
                    is TransactionResult.Timeout -> return@runCompositeSession ChamberSyncStatus.PartialResumable(
                        savedTotal(), remainingFor(totalExpected), "Connection timed out — step closer and try again."
                    )
                }

                // Step 2: MTU negotiation (respects Android 14+ auto-517 strategy)
                runChild(RequestMtuTransaction(517))

                // Step 3: Discover GAIA Read-Only Service
                val discRes = runChild(DiscoverServicesTransaction(GaiaBleSpec.SERVICE_UUID))
                if (discRes !is TransactionResult.Success) {
                    return@runCompositeSession ChamberSyncStatus.PartialResumable(
                        savedTotal(), remainingFor(totalExpected), "Chamber did not respond — step closer and retry."
                    )
                }

                // Step 4: Read Manifest (...0002)
                val manRes = runChild(ReadCharacteristicTransaction(GaiaBleSpec.SERVICE_UUID, GaiaBleSpec.CHAR_MANIFEST_UUID))
                if (manRes !is TransactionResult.Success) {
                    return@runCompositeSession mapReadFailure(manRes, savedTotal(), remainingFor(totalExpected))
                }
                val manBytes = manRes.value as ByteArray
                totalBytesRead += manBytes.size
                val manifest = when (val dec = GaiaAdvDecoder.decodeManifest(manBytes)) {
                    is DecodeResult.Ok -> dec.value
                    is DecodeResult.Err -> return@runCompositeSession ChamberSyncStatus.PartialResumable(
                        savedTotal(), remainingFor(totalExpected), "Reading check failed — step closer and retry."
                    )
                }

                val latest = manifest.latestFrame
                store.saveClosure(
                    StoredClosure(latest.stationId, latest.latestCycleSeq, latest, IngestTransport.BLE_GATT_SUMMARY, clock.currentTimeMillis())
                )
                updateChamberLatestFrame(stationId, latest)

                val pageCount = manifest.summaryPageCount.coerceIn(0, GaiaBleSpec.CHAR_SUMMARY_PAGE_UUIDS.size)
                val rawCount = if (includeLevel0Raw) manifest.rawChunkCount.coerceIn(0, GaiaBleSpec.CHAR_RAW_L0_CHUNK_UUIDS.size) else 0
                totalExpected = latest.backlogCount.coerceAtLeast(savedTotal()).coerceAtLeast(1)

                // Step 5: Read Summary Pages (newest first; only break early if full backlog is already stored!)
                for (p in 0 until pageCount) {
                    if (totalBytesRead >= GaiaBleSpec.MAX_GATT_PULL_BYTES) break
                    updateChamberStatus(
                        stationId,
                        ChamberSyncStatus.Pulling(savedTotal(), totalExpected, "Syncing readings (${savedTotal()}/$totalExpected)…")
                    )
                    val pRes = runChild(ReadCharacteristicTransaction(GaiaBleSpec.SERVICE_UUID, GaiaBleSpec.CHAR_SUMMARY_PAGE_UUIDS[p]))
                    if (pRes !is TransactionResult.Success) {
                        refreshPendingCount()
                        return@runCompositeSession mapReadFailure(pRes, savedTotal(), remainingFor(totalExpected))
                    }
                    val pBytes = pRes.value as ByteArray
                    totalBytesRead += pBytes.size
                    when (val pDec = GaiaAdvDecoder.decodeSummaryPage(pBytes)) {
                        is DecodeResult.Ok -> {
                            var allKnown = true
                            for (f in pDec.value) {
                                val inserted = store.saveClosure(
                                    StoredClosure(f.stationId, f.latestCycleSeq, f, IngestTransport.BLE_GATT_SUMMARY, clock.currentTimeMillis())
                                )
                                if (inserted) {
                                    allKnown = false
                                }
                            }
                            refreshPendingCount()
                            if (allKnown && savedTotal() >= totalExpected) break
                        }
                        is DecodeResult.Err -> {
                            _rejectedFrameCount.update { it + 1 }
                            return@runCompositeSession ChamberSyncStatus.PartialResumable(
                                savedTotal(), remainingFor(totalExpected), "Signal error — step closer and tap Resume."
                            )
                        }
                    }
                }

                // Step 6: Resumable Level-0 Raw 5 s Closure Chunks (skip already-saved chunk indices!)
                if (includeLevel0Raw && rawCount > 0) {
                    val alreadyHave = store.getRawChunks(stationId, latest.latestCycleSeq)
                    for (c in 0 until rawCount) {
                        if (alreadyHave.containsKey(c)) continue
                        if (totalBytesRead >= GaiaBleSpec.MAX_GATT_PULL_BYTES) break
                        updateChamberStatus(
                            stationId,
                            ChamberSyncStatus.Pulling(c, rawCount, "Saving detailed log ${c + 1}/$rawCount…")
                        )
                        val cRes = runChild(ReadCharacteristicTransaction(GaiaBleSpec.SERVICE_UUID, GaiaBleSpec.CHAR_RAW_L0_CHUNK_UUIDS[c]))
                        if (cRes !is TransactionResult.Success) {
                            val remainingChunks = (0 until rawCount).count { !store.getRawChunks(stationId, latest.latestCycleSeq).containsKey(it) }
                            return@runCompositeSession mapReadFailure(cRes, savedTotal(), remainingChunks.coerceAtLeast(1))
                        }
                        val cBytes = cRes.value as ByteArray
                        totalBytesRead += cBytes.size
                        when (val cDec = GaiaAdvDecoder.decodeRawL0Chunk(cBytes)) {
                            is DecodeResult.Ok -> {
                                if (cDec.value.cycleSeq == latest.latestCycleSeq) {
                                    store.saveRawChunk(stationId, cDec.value)
                                }
                            }
                            is DecodeResult.Err -> {
                                _rejectedFrameCount.update { it + 1 }
                                val remainingChunks = (0 until rawCount).count { !store.getRawChunks(stationId, latest.latestCycleSeq).containsKey(it) }
                                return@runCompositeSession ChamberSyncStatus.PartialResumable(
                                    savedTotal(), remainingChunks.coerceAtLeast(1), "Detailed log error — step closer to resume."
                                )
                            }
                        }
                    }
                }

                refreshPendingCount()
                ChamberSyncStatus.SyncComplete(savedTotal())
            }
        }

        updateChamberStatus(stationId, finalStatus)
        return finalStatus
    }

    fun stopActivePull(stationId: String) {
        val chamber = _chambers.value[stationId] ?: return
        connectionManager.getOrCreateQueue(chamber.address).cancelAll(CancellationReason.USER_STOPPED)
    }

    fun clearSimulatedChambers() {
        _chambers.update { map -> map.filterValues { !it.isSimulated } }
    }

    fun refreshPendingCount() {
        _queuedUploadCount.value = store.getPendingUploads().size
    }

    private fun computeMissingBacklog(stationId: String, latestSeq: Long, backlogCount: Int, prevLastSeq: Long?): Int {
        if (backlogCount <= 1) return 0
        val storedCount = store.getClosuresForStation(stationId).size
        if (prevLastSeq != null && latestSeq > prevLastSeq + 1L) {
            return (latestSeq - prevLastSeq - 1L).toInt().coerceAtMost(backlogCount)
        }
        return (backlogCount - storedCount).coerceAtLeast(0)
    }

    private fun updateChamberStatus(stationId: String, status: ChamberSyncStatus) {
        _chambers.update { map ->
            val cur = map[stationId] ?: return@update map
            map + (stationId to cur.copy(syncStatus = status))
        }
    }

    private fun updateChamberLatestFrame(stationId: String, frame: GaiaExtendedFrameV1) {
        _chambers.update { map ->
            val cur = map[stationId] ?: return@update map
            map + (stationId to cur.copy(latestFrame = frame, latestSeq = frame.latestCycleSeq, backlogCount = frame.backlogCount))
        }
    }

    private fun mapReadFailure(res: TransactionResult<*>, saved: Int, remaining: Int): ChamberSyncStatus =
        when (res) {
            is TransactionResult.Cancelled -> ChamberSyncStatus.PartialResumable(
                saved, remaining, if (res.reason == CancellationReason.BLUETOOTH_DISABLED) "Bluetooth turned off" else "Stopped by user"
            )
            is TransactionResult.Failure -> if (res.reason == BleFailureReason.GATT_133_RADIO_BUSY || res.gattStatus == 133) {
                ChamberSyncStatus.RadioBusyGatt133(saved, 3)
            } else {
                ChamberSyncStatus.PartialResumable(saved, remaining, "Signal dropped — walk closer to resume")
            }
            is TransactionResult.Timeout -> ChamberSyncStatus.PartialResumable(saved, remaining, "Transfer timed out — walk closer to resume")
            is TransactionResult.Success -> ChamberSyncStatus.SyncComplete(saved)
        }
}
