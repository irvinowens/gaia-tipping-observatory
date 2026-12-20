#pragma once
// =============================================================================
// GAIA Open GHG Ground Node v1 — Pure C++17 64-Byte Telemetry Record &
// 72-Hour Offline Store-and-Forward Ring Buffer (CRC-32 Brownout Protected)
// License: MIT
// =============================================================================

#include <cstddef>
#include <cstdint>
#include <cstring>

#include "gaia/sensirion_crc.hpp"

namespace gaia {

constexpr uint16_t kRecordMagic = 0x4741U;  // 'GA'
constexpr uint16_t kRecordVersion = 1U;
constexpr std::size_t kRingCapacity72h = 864U;  // 72 hours @ 5-min cadence

struct alignas(4) TelemetryRecord {
    uint16_t magic;
    uint16_t version;
    uint32_t seq_id;
    int64_t epoch_s;         // 0 if offline prior to first SNTP sync
    uint32_t boot_uptime_s;  // Monotonic uptime for same-boot retroactive timestamping
    uint32_t boot_id;        // Incremented in NVS on every reboot
    float xco2_ppm;          // Dry-air CO2 mole fraction [ppm]
    float co2_raw_ppm;       // Pressure-compensated wet CO2 [ppm]
    float temp_c;            // SHT45 temperature [deg C]
    float rh_pct;            // SHT45 relative humidity [%]
    float press_hpa;         // BMP581/390/280 pressure [hPa]
    float ch4_proxy;         // Optional Tier-2 TGS2611 plume proxy (0 if absent)
    uint16_t qa_flags;       // QA/QC bitmask
    uint16_t reserved;
    uint32_t reserved2;      // Reserved for future calibration offset / RTC flags
    uint32_t reserved3;
    uint32_t crc32;          // IEEE CRC-32 over bytes [0..59]
};

static_assert(sizeof(TelemetryRecord) == 64U, "TelemetryRecord must be exactly 64 bytes");

inline void seal_record(TelemetryRecord& rec) noexcept {
    rec.magic = kRecordMagic;
    rec.version = kRecordVersion;
    rec.reserved = 0U;
    rec.reserved2 = 0U;
    rec.reserved3 = 0U;
    rec.crc32 = crc32_ieee(reinterpret_cast<const uint8_t*>(&rec), sizeof(TelemetryRecord) - sizeof(uint32_t));
}

inline bool verify_record(const TelemetryRecord& rec) noexcept {
    if (rec.magic != kRecordMagic || rec.version != kRecordVersion) return false;
    const uint32_t expected =
        crc32_ieee(reinterpret_cast<const uint8_t*>(&rec), sizeof(TelemetryRecord) - sizeof(uint32_t));
    return rec.crc32 == expected;
}

/// Retroactively reconstructs exact UTC epoch for offline same-boot records once SNTP syncs.
/// NEVER fabricates timestamps for stale records from a prior power-lost boot!
inline int64_t resolve_record_epoch(
    const TelemetryRecord& rec,
    uint32_t current_boot_id,
    int64_t boot_wall_epoch_s) noexcept {
    if (rec.epoch_s >= 1735689600LL) return rec.epoch_s;  // Already valid UTC (>= 2025-01-01)
    if (rec.boot_id == current_boot_id && boot_wall_epoch_s >= 1735689600LL) {
        return boot_wall_epoch_s + static_cast<int64_t>(rec.boot_uptime_s);
    }
    return 0;  // Un-timestampable orphan from prior boot -> skip without fabricating time
}

/// Fixed-capacity in-memory ring buffer (exact semantics mirrored by LittleFS 13-segment store).
template <std::size_t Capacity = kRingCapacity72h>
class TelemetryRingBuffer {
public:
    bool push(TelemetryRecord rec) noexcept {
        seal_record(rec);
        buf_[tail_] = rec;
        tail_ = (tail_ + 1U) % Capacity;
        if (count_ == Capacity) {
            head_ = (head_ + 1U) % Capacity;  // Overwrite oldest record cleanly on >72h outage
            ++dropped_oldest_;
        } else {
            ++count_;
        }
        return true;
    }

    bool peek(std::size_t offset, TelemetryRecord& out) const noexcept {
        if (offset >= count_) return false;
        const TelemetryRecord& rec = buf_[(head_ + offset) % Capacity];
        if (!verify_record(rec)) return false;
        out = rec;
        return true;
    }

    void pop_front(std::size_t n) noexcept {
        const std::size_t k = (n > count_) ? count_ : n;
        head_ = (head_ + k) % Capacity;
        count_ -= k;
    }

    std::size_t size() const noexcept { return count_; }
    bool empty() const noexcept { return count_ == 0U; }
    uint32_t dropped_oldest() const noexcept { return dropped_oldest_; }

private:
    TelemetryRecord buf_[Capacity]{};
    std::size_t head_ = 0U;
    std::size_t tail_ = 0U;
    std::size_t count_ = 0U;
    uint32_t dropped_oldest_ = 0U;
};

}  // namespace gaia
