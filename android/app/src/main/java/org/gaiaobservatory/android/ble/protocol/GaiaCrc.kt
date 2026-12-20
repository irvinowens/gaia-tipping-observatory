package org.gaiaobservatory.android.ble.protocol

/**
 * Pure-Kotlin IEEE-802.3 CRC-32 (0xEDB88320) and CRC-16-CCITT (0x1021 / init 0xFFFF)
 * matching gaia_flux::ble::crc32_ieee and crc16_ccitt bit-for-bit.
 */
object GaiaCrc {
    fun crc32Ieee(data: ByteArray, offset: Int = 0, length: Int = data.size - offset): Long {
        var crc = 0xFFFFFFFFL
        val end = offset + length
        for (i in offset until end) {
            crc = crc xor (data[i].toLong() and 0xFFL)
            for (b in 0 until 8) {
                crc = if ((crc and 1L) != 0L) {
                    (crc ushr 1) xor 0xEDB88320L
                } else {
                    crc ushr 1
                }
            }
        }
        return (crc xor 0xFFFFFFFFL) and 0xFFFFFFFFL
    }

    fun crc16Ccitt(data: ByteArray, offset: Int = 0, length: Int = data.size - offset): Int {
        var crc = 0xFFFF
        val end = offset + length
        for (i in offset until end) {
            crc = crc xor ((data[i].toInt() and 0xFF) shl 8)
            for (b in 0 until 8) {
                crc = if ((crc and 0x8000) != 0) {
                    ((crc shl 1) xor 0x1021) and 0xFFFF
                } else {
                    (crc shl 1) and 0xFFFF
                }
            }
        }
        return crc and 0xFFFF
    }
}
