#pragma once
// =============================================================================
// GAIA Open GHG Ground Node v1 — Pure C++17 Sensirion CRC-8 & Counterfeit Guard
// License: MIT
// Polynomial: 0x31 (x^8 + x^5 + x^4 + 1), Init: 0xFF, Final XOR: 0x00
// Matches Sensirion SCD4x & SHT4x datasheets identically.
// =============================================================================

#include <cstddef>
#include <cstdint>

namespace gaia {

constexpr uint8_t kSensirionCrcPoly = 0x31;
constexpr uint8_t kSensirionCrcInit = 0xFF;

inline uint8_t sensirion_crc8(const uint8_t* data, std::size_t len) noexcept {
    uint8_t crc = kSensirionCrcInit;
    for (std::size_t i = 0; i < len; ++i) {
        crc ^= data[i];
        for (int bit = 0; bit < 8; ++bit) {
            if (crc & 0x80U) {
                crc = static_cast<uint8_t>((crc << 1U) ^ kSensirionCrcPoly);
            } else {
                crc = static_cast<uint8_t>(crc << 1U);
            }
        }
    }
    return crc;
}

inline bool sensirion_check_word_crc(uint8_t msb, uint8_t lsb, uint8_t crc) noexcept {
    const uint8_t buf[2] = {msb, lsb};
    return sensirion_crc8(buf, 2) == crc;
}

/// Rejects trivially forged serial numbers (all-0x00, all-0xFF, or repeating 16-bit word).
inline bool is_plausible_sensirion_serial48(uint16_t w0, uint16_t w1, uint16_t w2) noexcept {
    if (w0 == 0x0000U && w1 == 0x0000U && w2 == 0x0000U) return false;
    if (w0 == 0xFFFFU && w1 == 0xFFFFU && w2 == 0xFFFFU) return false;
    if (w0 == w1 && w1 == w2) return false;
    return true;
}

inline bool is_plausible_sensirion_serial32(uint16_t w0, uint16_t w1) noexcept {
    if (w0 == 0x0000U && w1 == 0x0000U) return false;
    if (w0 == 0xFFFFU && w1 == 0xFFFFU) return false;
    return true;
}

/// Detects remarked 12-bit ADS1015 sold as 16-bit ADS1115 (low 4 bits identically zero across 16 samples).
inline bool detect_counterfeit_ads1015(const int16_t* samples, std::size_t count) noexcept {
    if (samples == nullptr || count < 8) return false;
    for (std::size_t i = 0; i < count; ++i) {
        if ((static_cast<uint16_t>(samples[i]) & 0x000FU) != 0U) {
            return false;  // Genuine 16-bit LSB noise observed
        }
    }
    return true;  // All samples have 4 trailing zero bits -> likely ADS1015 clone
}

/// IEEE 802.3 CRC-32 for LittleFS 64-byte telemetry ring-buffer record integrity.
inline uint32_t crc32_ieee(const uint8_t* data, std::size_t len) noexcept {
    uint32_t crc = 0xFFFFFFFFUL;
    for (std::size_t i = 0; i < len; ++i) {
        crc ^= static_cast<uint32_t>(data[i]);
        for (int bit = 0; bit < 8; ++bit) {
            const uint32_t mask = static_cast<uint32_t>(-(static_cast<int32_t>(crc & 1UL)));
            crc = (crc >> 1U) ^ (0xEDB88320UL & mask);
        }
    }
    return ~crc;
}

}  // namespace gaia
