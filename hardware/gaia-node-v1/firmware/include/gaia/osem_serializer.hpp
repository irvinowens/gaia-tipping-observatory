#pragma once
// =============================================================================
// GAIA Open GHG Ground Node v1 — Pure C++17 Zero-Heap openSenseMap JSON Array
// Serializer, Strict Input Validator & Truncated Exponential Backoff
// License: MIT
// Zero Arduino String allocations; prevents JSON / HTTP header injection.
// =============================================================================

#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <cstring>

#include "gaia/qaqc.hpp"
#include "gaia/ring_buffer.hpp"

namespace gaia {

/// Validates openSenseMap 24-character lowercase/uppercase hex IDs (rejects injection chars).
inline bool is_valid_osem_id(const char* s) noexcept {
    if (s == nullptr) return false;
    std::size_t n = 0;
    for (; s[n] != '\0'; ++n) {
        const char c = s[n];
        const bool is_hex = (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
        if (!is_hex) return false;
    }
    return n == 24U;
}

/// Validates HTTP Authorization token (ASCII printable 0x21..0x7E, zero CR/LF/whitespace, <=128 chars).
inline bool is_safe_http_token(const char* s) noexcept {
    if (s == nullptr) return false;
    std::size_t n = 0;
    for (; s[n] != '\0'; ++n) {
        const unsigned char c = static_cast<unsigned char>(s[n]);
        if (c < 0x21U || c > 0x7EU || c == '"' || c == '\\') return false;
        if (n >= 128U) return false;
    }
    return true;
}

/// Formats UTC epoch seconds into RFC 3339 "YYYY-MM-DDTHH:MM:SSZ" using Howard Hinnant's
/// civil-from-days algorithm (zero TZ/localtime/heap dependency, works identically on host & MCU).
inline bool format_rfc3339_utc(int64_t epoch_s, char* out, std::size_t out_len) noexcept {
    if (out == nullptr || out_len < 21U || epoch_s < 0) return false;
    const int64_t days = epoch_s / 86400LL;
    const int64_t rem = epoch_s % 86400LL;
    const int hour = static_cast<int>(rem / 3600LL);
    const int minute = static_cast<int>((rem % 3600LL) / 60LL);
    const int second = static_cast<int>(rem % 60LL);

    const int64_t z = days + 719468LL;
    const int64_t era = (z >= 0 ? z : z - 146096LL) / 146097LL;
    const unsigned doe = static_cast<unsigned>(z - era * 146097LL);
    const unsigned yoe = (doe - doe / 1460U + doe / 36524U - doe / 146096U) / 365U;
    int64_t y = static_cast<int64_t>(yoe) + era * 400LL;
    const unsigned doy = doe - (365U * yoe + yoe / 4U - yoe / 100U);
    const unsigned mp = (5U * doy + 2U) / 153U;
    const unsigned d = doy - (153U * mp + 2U) / 5U + 1U;
    const unsigned m = (mp < 10U) ? (mp + 3U) : (mp - 9U);
    y += (m <= 2U) ? 1LL : 0LL;

    const int written = std::snprintf(
        out, out_len, "%04lld-%02u-%02uT%02d:%02d:%02dZ",
        static_cast<long long>(y), m, d, hour, minute, second);
    return written == 20;
}

struct OsemSensorIds {
    char xco2[25];
    char co2_raw[25];
    char temp[25];
    char rh[25];
    char press[25];
    char qa_flags[25];
    char ch4_proxy[25];  // Empty string if Tier-2 absent
};

/// Appends one openSenseMap JSON array entry into fixed buffer `buf`.
inline bool append_osem_entry(
    char* buf,
    std::size_t cap,
    std::size_t& pos,
    bool& first,
    const char* sensor_id,
    double value,
    int decimals,
    const char* created_at_utc) noexcept {
    if (!is_valid_osem_id(sensor_id) || !std::isfinite(value)) return true;  // Skip unconfigured optional slot
    char val_str[32];
    const int vn = std::snprintf(val_str, sizeof(val_str), "%.*f", decimals, value);
    if (vn <= 0 || static_cast<std::size_t>(vn) >= sizeof(val_str)) return false;

    const int n = std::snprintf(
        buf + pos,
        cap - pos,
        "%s{\"sensor\":\"%s\",\"value\":\"%s\",\"createdAt\":\"%s\"}",
        first ? "" : ",",
        sensor_id,
        val_str,
        created_at_utc);
    if (n <= 0 || pos + static_cast<std::size_t>(n) >= cap) return false;
    pos += static_cast<std::size_t>(n);
    first = false;
    return true;
}

/// Serializes up to `count` telemetry records into openSenseMap's batch JSON array format
/// for `POST https://api.opensensemap.org/boxes/{boxId}/data`.
/// Returns number of bytes written (excluding NUL), or 0 on error/empty.
inline std::size_t serialize_osem_batch(
    const TelemetryRecord* records,
    std::size_t count,
    const OsemSensorIds& ids,
    uint32_t current_boot_id,
    int64_t boot_wall_epoch_s,
    char* out_buf,
    std::size_t out_cap) noexcept {
    if (records == nullptr || out_buf == nullptr || out_cap < 16U || count == 0U) return 0U;

    std::size_t pos = 0U;
    out_buf[pos++] = '[';
    bool first = true;

    for (std::size_t i = 0; i < count; ++i) {
        const int64_t ts = resolve_record_epoch(records[i], current_boot_id, boot_wall_epoch_s);
        if (ts == 0) continue;  // Never fabricate timestamps for orphaned prior-boot records

        char iso[24];
        if (!format_rfc3339_utc(ts, iso, sizeof(iso))) return 0U;

        if (!append_osem_entry(out_buf, out_cap, pos, first, ids.xco2, records[i].xco2_ppm, 2, iso)) return 0U;
        if (!append_osem_entry(out_buf, out_cap, pos, first, ids.co2_raw, records[i].co2_raw_ppm, 1, iso)) return 0U;
        if (!append_osem_entry(out_buf, out_cap, pos, first, ids.temp, records[i].temp_c, 2, iso)) return 0U;
        if (!append_osem_entry(out_buf, out_cap, pos, first, ids.rh, records[i].rh_pct, 2, iso)) return 0U;
        // Privacy control P1: quantize public pressure to 5 hPa (~40 m) to prevent elevation triangulation;
        // full 0.01 hPa precision is retained locally on-device for exact xCO2 & SCD41 compensation.
        const double pub_press_hpa = std::round(static_cast<double>(records[i].press_hpa) / 5.0) * 5.0;
        if (!append_osem_entry(out_buf, out_cap, pos, first, ids.press, pub_press_hpa, 0, iso)) return 0U;
        if (!append_osem_entry(out_buf, out_cap, pos, first, ids.qa_flags, static_cast<double>(records[i].qa_flags), 0, iso)) return 0U;
        if ((records[i].qa_flags & QA_CH4_PRESENT) != 0U && ids.ch4_proxy[0] != '\0') {
            if (!append_osem_entry(out_buf, out_cap, pos, first, ids.ch4_proxy, records[i].ch4_proxy, 4, iso)) return 0U;
        }
    }

    if (first || pos + 2U > out_cap) return 0U;
    out_buf[pos++] = ']';
    out_buf[pos] = '\0';
    return pos;
}

/// Truncated exponential backoff with deterministic jitter hook (prevents fleet thundering-herd).
class BackoffState {
public:
    uint32_t next_delay_s(int http_status, uint32_t retry_after_s, int32_t jitter_pct_signed) noexcept {
        if (http_status >= 200 && http_status < 300) {
            failures_ = 0U;
            return 0U;
        }
        if (failures_ < 10U) ++failures_;
        uint32_t base = 30U;
        if (http_status >= 400 && http_status < 500 && http_status != 429) {
            base = 1800U;  // Cap config/auth errors to 30 min so we don't hammer openSenseMap
        } else {
            const uint32_t shift = (failures_ > 5U) ? 5U : (failures_ - 1U);
            base = 30U << shift;  // 30, 60, 120, 240, 480, 960 -> capped at 900s
            if (base > 900U) base = 900U;
        }
        if (http_status == 429 && retry_after_s > base) {
            base = (retry_after_s > 3600U) ? 3600U : retry_after_s;
        }
        const int32_t clamped_j = (jitter_pct_signed < -15) ? -15 : ((jitter_pct_signed > 15) ? 15 : jitter_pct_signed);
        const int64_t adjusted = static_cast<int64_t>(base) + (static_cast<int64_t>(base) * clamped_j) / 100LL;
        return (adjusted < 10LL) ? 10U : static_cast<uint32_t>(adjusted);
    }

    void reset() noexcept { failures_ = 0U; }

private:
    uint8_t failures_ = 0U;
};

}  // namespace gaia
