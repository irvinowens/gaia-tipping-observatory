#pragma once
// =============================================================================
// GAIA Open Flux Chamber v1 — Sensirion CRC-8, Counterfeit Guards & CRC-32
// License: MIT
// =============================================================================

#include <cstddef>
#include <cstdint>

namespace gaia_flux {

inline uint8_t sensirion_crc8(const uint8_t* data, std::size_t len) noexcept {
    uint8_t crc = 0xFF;
    for (std::size_t i = 0; i < len; ++i) {
        crc ^= data[i];
        for (int bit = 0; bit < 8; ++bit) {
            crc = (crc & 0x80U) ? static_cast<uint8_t>((crc << 1U) ^ 0x31U)
                                : static_cast<uint8_t>(crc << 1U);
        }
    }
    return crc;
}

inline bool sensirion_check_word_crc(uint8_t msb, uint8_t lsb, uint8_t crc) noexcept {
    const uint8_t buf[2] = {msb, lsb};
    return sensirion_crc8(buf, 2) == crc;
}

inline bool is_plausible_sensirion_serial48(uint16_t w0, uint16_t w1, uint16_t w2) noexcept {
    const bool all_zero = (w0 == 0U && w1 == 0U && w2 == 0U);
    const bool all_ff   = (w0 == 0xFFFFU && w1 == 0xFFFFU && w2 == 0xFFFFU);
    return !all_zero && !all_ff;
}

inline bool is_plausible_sensirion_serial32(uint16_t w0, uint16_t w1) noexcept {
    const bool all_zero = (w0 == 0U && w1 == 0U);
    const bool all_ff   = (w0 == 0xFFFFU && w1 == 0xFFFFU);
    return !all_zero && !all_ff;
}

/// Detects remarked 12-bit ADS1015 sold as 16-bit ADS1115 (low 4 bits permanently zero).
inline bool detect_counterfeit_ads1015(const int16_t* samples, std::size_t n) noexcept {
    if (samples == nullptr || n < 8U) return false;
    bool any_nonzero = false;
    for (std::size_t i = 0; i < n; ++i) {
        if (samples[i] != 0) any_nonzero = true;
        if ((static_cast<uint16_t>(samples[i]) & 0x000FU) != 0U) return false;
    }
    return any_nonzero;
}

}  // namespace gaia_flux
