package org.gaiaobservatory.android.ble.protocol

enum class QaGrade(val wireCode: Int, val label: String) {
    GRADE_A(0, "GRADE_A"),
    GRADE_A_NEAR_ZERO(1, "GRADE_A_NEAR_ZERO"),
    GRADE_B(2, "GRADE_B"),
    EBULLITION_EVENT(3, "EBULLITION_EVENT"),
    REJECTED_NOISE(4, "REJECTED_NOISE"),
    REJECTED_LEAK(5, "REJECTED_LEAK"),
    REJECTED_HUMIDITY_CONFOUND(6, "REJECTED_HUMIDITY_CONFOUND");

    companion object {
        fun fromCode(code: Int): QaGrade = entries.firstOrNull { it.wireCode == code } ?: REJECTED_NOISE
    }
}

enum class Ch4Regime(val wireCode: Int, val label: String) {
    ABSENT(0, "ABSENT"),
    BELOW_MDF(1, "BELOW_MDF"),
    DIFFUSIVE(2, "DIFFUSIVE"),
    EBULLITIVE(3, "EBULLITIVE"),
    MIXED(4, "MIXED"),
    CONFOUNDED(5, "CONFOUNDED");

    companion object {
        fun fromCode(code: Int): Ch4Regime = entries.firstOrNull { it.wireCode == code } ?: ABSENT
    }
}

enum class IngestTransport(val wireTag: String) {
    BLE_ADV_SUMMARY("ble_adv_summary"),
    BLE_GATT_SUMMARY("ble_gatt_summary"),
    BLE_GATT_RAW("ble_gatt_raw")
}

/**
 * Decoded zero-PII 80-byte GAIA BLE 5.0 Extended Advertising flux summary frame.
 * Contains ZERO GPS coordinates, ZERO Wi-Fi credentials, and ZERO custom fork commit SHAs.
 */
data class GaiaExtendedFrameV1(
    val nodeUid: Long,
    val fwChannelOfficial: Boolean,
    val fwDirty: Boolean,
    val slsaReproBuild: Boolean,
    val ch4Present: Boolean,
    val sdHealthy: Boolean,
    val rtcSynced: Boolean,
    val fwGitShaHex: String,          // "custom" whenever non-official or dirty
    val fwAppShaHex: String,          // 8-hex leading ESP-IDF app_elf_sha256
    val latestCycleSeq: Long,
    val backlogCount: Int,
    val rawL0Chunks: Int,
    val tsStartUtc: Long,
    val closureDurS: Int,
    val nFitSamples: Int,
    val co2DeltaPpm: Double,
    val tDeltaC: Double,
    val fco2LinUmolM2S: Double,
    val fco2HmrUmolM2S: Double,
    val fco2R2: Double,
    val fco2RmsePpm: Double,
    val fch4DiffMgcM2D: Double,
    val fch4EbullMgcM2D: Double,
    val tMeanC: Double,
    val rhMeanPct: Double,
    val pMeanPa: Double,
    val vbatMv: Int,
    val co2Grade: QaGrade,
    val ch4Grade: QaGrade,
    val ch4Regime: Ch4Regime,
    val chamberModeCode: Int,         // 0=soil, 1=floating_water
    val qaFlags: Int,
    val volMl: Int,
    val areaCm2: Int,
    val payloadCrc32: Long
) {
    val stationId: String
        get() = String.format("GAIA-FC-%04X", (nodeUid and 0xFFFFL).toInt())

    val chamberModeLabel: String
        get() = if (chamberModeCode == 1) "floating_water" else "soil"

    val isCustomSandbox: Boolean
        get() = !fwChannelOfficial || fwDirty || ((qaFlags and GaiaBleSpec.FLUX_QA_CUSTOM_FIRMWARE) != 0)

    val fch4TotalMgcM2D: Double
        get() = fch4DiffMgcM2D + fch4EbullMgcM2D

    /** Approximate battery % for 12.8 V 4S LiFePO4 / 12 V AGM rail (0 if unmonitored). */
    val batteryPercent: Int?
        get() = if (vbatMv <= 0) null else (((vbatMv - 11_600) * 100) / (13_400 - 11_600)).coerceIn(0, 100)
}

/** Decoded 20-byte Legacy BLE 4.2 SCAN_RSP beacon for budget Android handsets. */
data class GaiaLegacyBeaconV1(
    val nodeUid: Long,
    val fwChannelOfficial: Boolean,
    val fwDirty: Boolean,
    val latestCycleSeq: Long,
    val backlogCount: Int,
    val fco2LinUmolM2S: Double,
    val qaFlags: Int,
    val crc16: Int
) {
    val stationId: String
        get() = String.format("GAIA-FC-%04X", (nodeUid and 0xFFFFL).toInt())
}

/** Single 5-second Level-0 raw un-transformed measurand record for Tier-1 server recomputation. */
data class Level0RawSample(
    val dtSeconds: Double,
    val co2WetPpm: Double,
    val tempC: Double,
    val rhPct: Double,
    val pressPa: Double,
    val tgsV0V: Double,
    val tgsV1V: Double,
    val lidClosed: Boolean,
    val ch4Valid: Boolean
)

/** Verified Level-0 raw GATT chunk (up to 31 samples, CRC-32 checked). */
data class Level0RawChunk(
    val cycleSeq: Long,
    val chunkIndex: Int,
    val totalChunks: Int,
    val samples: List<Level0RawSample>,
    val crc32: Long
)

/** Manifest read from strictly read-only GATT characteristic ...0002. */
data class GaiaManifest(
    val latestFrame: GaiaExtendedFrameV1,
    val summaryPageCount: Int,
    val rawChunkCount: Int,
    val firmwareVersion: String
)

enum class DecodeError {
    WRONG_LENGTH,
    BAD_MAGIC_OR_VERSION,
    CRC_MISMATCH,
    OUT_OF_PHYSICAL_BOUNDS
}

sealed interface DecodeResult<out T> {
    data class Ok<T>(val value: T) : DecodeResult<T>
    data class Err(val error: DecodeError, val detail: String) : DecodeResult<Nothing>
}
