#pragma once
// =============================================================================
// GAIA Open GHG Ground Node v1 — Pure C++17 QA/QC, Acoustic Spike Rejection,
// Stuck-Sensor Guard & Multi-Signal Indoor-Placement Classifier
// License: MIT
// =============================================================================

#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>

namespace gaia {

// QA/QC Bitmask Flags (transmitted alongside every reading so scientists filter transparently)
constexpr uint16_t QA_CRC_OK                 = 1U << 0;   // All I2C Sensirion CRC-8 checks passed
constexpr uint16_t QA_ABC_DISABLED           = 1U << 1;   // SCD41 400 ppm ASC confirmed disabled
constexpr uint16_t QA_PRESSURE_COMP          = 1U << 2;   // Live barometric pressure fed to SCD41
constexpr uint16_t QA_WARMUP_ACTIVE          = 1U << 3;   // Uptime < 15 min (900 s)
constexpr uint16_t QA_CONDENSATION_RISK      = 1U << 4;   // RH > 95% OR (T - T_d < 1.5 C)
constexpr uint16_t QA_SPIKE_FILTERED         = 1U << 5;   // Acoustic/transient CO2 spike rejected by median
constexpr uint16_t QA_STUCK_SENSOR           = 1U << 6;   // Identical raw CO2 across 6 consecutive windows
constexpr uint16_t QA_THERMAL_EXCURSION      = 1U << 7;   // T outside [-10, 60] C or |dT| > 3.0 C / 5 min
constexpr uint16_t QA_CH4_PRESENT            = 1U << 8;   // Optional Tier-2 ADS1115 + TGS2611 valid
constexpr uint16_t QA_TIME_SYNCED            = 1U << 9;   // Valid SNTP UTC timestamp
constexpr uint16_t QA_HIGH_ALT_EXTRAPOLATED  = 1U << 10;  // P < 700 hPa residual ideal-gas scaling applied
constexpr uint16_t QA_INDOOR_SUSPECT         = 1U << 11;  // Multi-signal indoor placement signature detected
constexpr uint16_t QA_SENSOR_UNVERIFIED      = 1U << 12;  // Failed Sensirion variant/serial/self-test check
constexpr uint16_t QA_CUSTOM_FIRMWARE        = 1U << 13;  // Local/custom or dirty-tree build (sandbox quarantine!)

struct BurstFilterResult {
    double median_ppm;
    bool valid;
    bool spike_filtered;
};

/// Computes exact median of 5..7 CRC-valid CO2 samples to reject SCD41 photoacoustic spikes
/// (raindrops, thunder, traffic). Flags spike_filtered if any sample deviates by > max(25 ppm, 5%).
inline BurstFilterResult filter_co2_burst(const double* samples, std::size_t count) noexcept {
    BurstFilterResult res{0.0, false, false};
    if (samples == nullptr || count < 5 || count > 16) return res;

    std::array<double, 16> sorted{};
    for (std::size_t i = 0; i < count; ++i) {
        if (!std::isfinite(samples[i]) || samples[i] < 200.0 || samples[i] > 10000.0) {
            return res;
        }
        sorted[i] = samples[i];
    }
    std::sort(sorted.begin(), sorted.begin() + static_cast<std::ptrdiff_t>(count));
    if (count % 2 == 1) {
        res.median_ppm = sorted[count / 2];
    } else {
        res.median_ppm = 0.5 * (sorted[count / 2 - 1] + sorted[count / 2]);
    }
    const double thresh = std::max(25.0, 0.05 * res.median_ppm);
    for (std::size_t i = 0; i < count; ++i) {
        if (std::fabs(samples[i] - res.median_ppm) > thresh) {
            res.spike_filtered = true;
            break;
        }
    }
    res.valid = true;
    return res;
}

/// Tracks stuck-sensor condition across 6 consecutive 5-minute windows (30 min).
class StuckSensorTracker {
public:
    bool update(uint16_t raw_co2_ppm) noexcept {
        if (!initialized_) {
            initialized_ = true;
            last_raw_ = raw_co2_ppm;
            repeat_count_ = 1;
            return false;
        }
        if (raw_co2_ppm == last_raw_) {
            if (repeat_count_ < 255U) ++repeat_count_;
        } else {
            last_raw_ = raw_co2_ppm;
            repeat_count_ = 1;
        }
        return repeat_count_ >= 6U;
    }

    void reset() noexcept {
        initialized_ = false;
        last_raw_ = 0;
        repeat_count_ = 0;
    }

private:
    bool initialized_ = false;
    uint16_t last_raw_ = 0;
    uint8_t repeat_count_ = 0;
};

/// Multi-signal indoor-placement classifier (Red Team P2 privacy control).
/// Prevents residential occupancy leakage by flagging indoor CO2 & HVAC thermal flatlines:
///   1) Sustained CO2 > 650 ppm for > 30 min (6 consecutive 5-min windows), OR
///   2) Sharp human-entry slope dCO2 > +40 ppm within 10 min (2 windows), OR
///   3) 24-hour HVAC thermal flatline: T_max - T_min < 3.5 C while T_min >= 17 C and T_max <= 26 C.
class IndoorPlacementClassifier {
public:
    bool update(double xco2_ppm, double temp_c) noexcept {
        // 1) Sustained > 650 ppm (> 30 min = 6 x 5-min windows)
        if (xco2_ppm > 650.0) {
            if (high_co2_streak_ < 255U) ++high_co2_streak_;
        } else {
            high_co2_streak_ = 0;
        }

        // 2) Sharp human-entry slope (+40 ppm over 10 min = 2 windows)
        bool steep_slope = false;
        if (sample_count_ >= 2U) {
            const double prev2 = co2_hist_[(co2_idx_ + 2U - 2U) % 2U];
            if ((xco2_ppm - prev2) > 40.0 && xco2_ppm > 520.0) {
                steep_slope = true;
            }
        }
        co2_hist_[co2_idx_ % 2U] = xco2_ppm;
        co2_idx_ = (co2_idx_ + 1U) % 2U;

        // 3) 24-hour rolling temperature span (288 x 5-min windows)
        temp_ring_[temp_idx_] = static_cast<float>(temp_c);
        temp_idx_ = (temp_idx_ + 1U) % kDaySamples;
        if (sample_count_ < kDaySamples) ++sample_count_;

        bool hvac_flatline = false;
        if (sample_count_ >= kDaySamples) {
            float t_min = temp_ring_[0];
            float t_max = temp_ring_[0];
            for (std::size_t i = 1; i < kDaySamples; ++i) {
                if (temp_ring_[i] < t_min) t_min = temp_ring_[i];
                if (temp_ring_[i] > t_max) t_max = temp_ring_[i];
            }
            if ((t_max - t_min) < 3.5f && t_min >= 17.0f && t_max <= 26.0f) {
                hvac_flatline = true;
            }
        }

        return (high_co2_streak_ >= 6U) || steep_slope || hvac_flatline;
    }

    void reset() noexcept {
        high_co2_streak_ = 0;
        co2_idx_ = 0;
        temp_idx_ = 0;
        sample_count_ = 0;
    }

private:
    static constexpr std::size_t kDaySamples = 288U;
    uint8_t high_co2_streak_ = 0;
    double co2_hist_[2] = {0.0, 0.0};
    std::size_t co2_idx_ = 0;
    std::array<float, kDaySamples> temp_ring_{};
    std::size_t temp_idx_ = 0;
    std::size_t sample_count_ = 0;
};

}  // namespace gaia
