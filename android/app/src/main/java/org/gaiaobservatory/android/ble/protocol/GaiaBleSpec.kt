package org.gaiaobservatory.android.ble.protocol

import java.util.UUID

/**
 * Single source of truth for GAIA Open Flux Chamber v1 BLE 5.0 Extended Advertising
 * and Strictly READ-ONLY GATT Service UUIDs and wire constants.
 *
 * Mirrors hardware/gaia-flux-chamber-v1/firmware/include/gaia_flux/ble_telemetry.hpp
 * bit-for-bit. Zero android.* imports by architectural invariant.
 */
object GaiaBleSpec {
    // 6a1a0001-f10c-4a7e-9b2d-000000000001
    val SERVICE_UUID: UUID = UUID.fromString("6a1a0001-f10c-4a7e-9b2d-000000000001")
    val CHAR_MANIFEST_UUID: UUID = UUID.fromString("6a1a0001-f10c-4a7e-9b2d-000000000002")

    // 8 read-only summary pages (0..7) x 6 frames = 48 recent closures (24–48 hours)
    val CHAR_SUMMARY_PAGE_UUIDS: List<UUID> = (0 until 8).map { i ->
        UUID.fromString(String.format("6a1a0001-f10c-4a7e-9b2d-0000000000%02x", 0x10 + i))
    }

    // 6 read-only Level-0 raw 5 s closure chunks (0..5) <= 508 B each (up to 186 raw samples)
    val CHAR_RAW_L0_CHUNK_UUIDS: List<UUID> = (0 until 6).map { i ->
        UUID.fromString(String.format("6a1a0001-f10c-4a7e-9b2d-0000000000%02x", 0x20 + i))
    }

    // 16-bit Service Data UUID used inside BLE 4.2 Legacy SCAN_RSP (AD type 0x16)
    const val LEGACY_SERVICE_DATA_UUID_16: Int = 0x6A1A

    // Wire framing constants
    const val ADV_FRAME_MAGIC: Int = 0x4746          // "FG" little-endian
    const val ADV_FRAME_VERSION: Int = 0x01
    const val ADV_FRAME_BYTES: Int = 80
    const val LEGACY_BEACON_BYTES: Int = 20
    const val RAW_L0_SAMPLE_BYTES: Int = 16
    const val RAW_L0_HEADER_BYTES: Int = 8
    const val MAX_GATT_PULL_BYTES: Int = 65_536      // Red Team local DoS cap

    // Provenance flags byte bit assignments
    const val PROV_CHANNEL_MASK: Int = 0x03
    const val PROV_CHANNEL_OFFICIAL: Int = 0x00
    const val PROV_CHANNEL_CUSTOM: Int = 0x03
    const val PROV_FW_DIRTY: Int = 1 shl 2
    const val PROV_CUSTOM_QA_BIT: Int = 1 shl 3
    const val PROV_SLSA_REPRO: Int = 1 shl 4
    const val PROV_CH4_PRESENT: Int = 1 shl 5
    const val PROV_SD_HEALTHY: Int = 1 shl 6
    const val PROV_RTC_SYNCED: Int = 1 shl 7

    // QA bitmask flags (matching flux_regression.hpp)
    const val FLUX_QA_LID_BREACH: Int = 1 shl 0
    const val FLUX_QA_VENT_OVERPRESSURE: Int = 1 shl 1
    const val FLUX_QA_SEAL_LEAK_DROP: Int = 1 shl 2
    const val FLUX_QA_THERMAL_EXCURSION: Int = 1 shl 3
    const val FLUX_QA_HUMIDITY_CONFOUND: Int = 1 shl 4
    const val FLUX_QA_EBULLITION: Int = 1 shl 5
    const val FLUX_QA_HMR_NONLINEAR: Int = 1 shl 6
    const val FLUX_QA_COLLAR_SPINUP: Int = 1 shl 7
    const val FLUX_QA_FAN_ACOUSTIC_FB: Int = 1 shl 8
    const val FLUX_QA_SPIKE_TRIMMED: Int = 1 shl 9
    const val FLUX_QA_CUSTOM_FIRMWARE: Int = 1 shl 13

    // Red Team physical plausibility bounds (Zero-Trust BLE decoding)
    const val MIN_TEMP_C: Double = -60.0
    const val MAX_TEMP_C: Double = 80.0
    const val MIN_PRESS_PA: Double = 50_000.0
    const val MAX_PRESS_PA: Double = 115_535.0
    const val MIN_UTC_EPOCH: Long = 1_735_689_600L   // 2025-01-01T00:00:00Z (or 0 if RTC unset)
    const val MAX_UTC_EPOCH: Long = 4_102_444_800L   // 2099-12-31T23:59:59Z

    // Bluetooth little-endian 16-byte wire representation of SERVICE_UUID (AD Type 0x21)
    val SERVICE_UUID_128_LE: ByteArray = byteArrayOf(
        0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x2D, 0x9B.toByte(),
        0x7E, 0x4A, 0x0C, 0xF1.toByte(), 0x01, 0x00, 0x1A, 0x6A
    )
}
