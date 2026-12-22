import Foundation

/// Pure-Swift IEEE-802.3 CRC-32 (`0xEDB88320`) and CRC-16-CCITT FALSE (`0x1021`, init `0xFFFF`)
/// matching `gaia_flux::ble::crc32_ieee` and `crc16_ccitt` bit-for-bit.
///
/// Zero UIKit / CoreBluetooth / third-party dependencies.
public enum GaiaCrc: Sendable {

    /// Computes IEEE-802.3 CRC-32 over the entire `Data` buffer.
    public static func crc32(_ data: Data) -> UInt32 {
        data.withUnsafeBytes { raw in
            guard let ptr = raw.bindMemory(to: UInt8.self).baseAddress else {
                return 0x0000_0000
            }
            return crc32(buffer: UnsafeBufferPointer(start: ptr, count: raw.count))
        }
    }

    /// Computes IEEE-802.3 CRC-32 over a byte array slice `[offset ..< offset + length]`.
    public static func crc32(_ bytes: [UInt8], offset: Int = 0, length: Int? = nil) -> UInt32 {
        let len = length ?? (bytes.count - offset)
        guard offset >= 0, len >= 0, offset + len <= bytes.count else {
            return 0x0000_0000
        }
        return bytes.withUnsafeBufferPointer { buf in
            guard let base = buf.baseAddress else { return 0x0000_0000 }
            return crc32(buffer: UnsafeBufferPointer(start: base + offset, count: len))
        }
    }

    private static func crc32(buffer: UnsafeBufferPointer<UInt8>) -> UInt32 {
        var crc: UInt32 = 0xFFFF_FFFF
        for byte in buffer {
            crc ^= UInt32(byte)
            for _ in 0..<8 {
                if (crc & 1) != 0 {
                    crc = (crc >> 1) ^ 0xEDB8_8320
                } else {
                    crc >>= 1
                }
            }
        }
        return ~crc
    }

    /// Computes CRC-16-CCITT FALSE (poly `0x1021`, init `0xFFFF`) over the entire `Data` buffer.
    public static func crc16Ccitt(_ data: Data) -> UInt16 {
        data.withUnsafeBytes { raw in
            guard let ptr = raw.bindMemory(to: UInt8.self).baseAddress else {
                return 0xFFFF
            }
            return crc16Ccitt(buffer: UnsafeBufferPointer(start: ptr, count: raw.count))
        }
    }

    /// Computes CRC-16-CCITT FALSE over a byte array slice `[offset ..< offset + length]`.
    public static func crc16Ccitt(_ bytes: [UInt8], offset: Int = 0, length: Int? = nil) -> UInt16 {
        let len = length ?? (bytes.count - offset)
        guard offset >= 0, len >= 0, offset + len <= bytes.count else {
            return 0xFFFF
        }
        return bytes.withUnsafeBufferPointer { buf in
            guard let base = buf.baseAddress else { return 0xFFFF }
            return crc16Ccitt(buffer: UnsafeBufferPointer(start: base + offset, count: len))
        }
    }

    private static func crc16Ccitt(buffer: UnsafeBufferPointer<UInt8>) -> UInt16 {
        var crc: UInt16 = 0xFFFF
        for byte in buffer {
            crc ^= UInt16(byte) << 8
            for _ in 0..<8 {
                if (crc & 0x8000) != 0 {
                    crc = (crc &<< 1) ^ 0x1021
                } else {
                    crc = crc &<< 1
                }
            }
        }
        return crc
    }
}
