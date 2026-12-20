// =============================================================================
// GAIA Open Flux Chamber v1 — Read-Only BLE 5.0 Extended Adv & GATT Wire Codec
// License: MIT
//
// Security, Privacy & Reliability Properties (Red Team + Bitgatt Aligned):
//   - Pure C++17 header, zero dynamic allocation, zero third-party deps
//   - ZERO PII / ZERO GPS coordinates in BLE advertisements or GATT payloads
//   - Automatic fork-SHA redaction (fw_git_sha32 = 0) & FLUX_QA_CUSTOM_FIRMWARE
//     enforcement whenever fw_channel != official or fw_dirty != 0
//   - Complete 80-byte BleFluxAdvFrame fits in a single unchained 115-byte
//     BLE 5.0 AUX_ADV_IND PDU (AD Type 0x21 128-bit Service Data + IEEE CRC-32)
//   - Compact 20-byte BleLegacyBeacon (CRC-16-CCITT) fits in BLE 4.2 SCAN_RSP
//   - Strictly READ-ONLY indexed GATT pages (8 summary pages = 48 closures,
//     6 Level-0 raw chunks = up to 186 raw 5s samples preserving co2_wet_ppm,
//     tgs_v0_v, tgs_v1_v) with bounds-checked ATT_READ_BLOB_REQ slicing
// =============================================================================
#pragma once

#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstring>

#include "gaia_flux/flux_regression.hpp"

namespace gaia_flux {
namespace ble {

// GAIA Flux Read-Only Telemetry Service UUID:
//   6a1a0001-f10c-4a7e-9b2d-000000000001
// Stored in Bluetooth little-endian wire order for AD Type 0x21 / ESP-IDF GATT:
static constexpr std::array<uint8_t, 16> kServiceUuid128Le = {
    0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x2D, 0x9B,
    0x7E, 0x4A, 0x0C, 0xF1, 0x01, 0x00, 0x1A, 0x6A
};

// Characteristic UUIDs share the same 128-bit base with byte[0] identifying the slot:
//   0x02        : MANIFEST_AND_LATEST (PERM_READ, <= 192 B)
//   0x10..0x17  : SUMMARY_PAGE_0..7   (PERM_READ, <= 484 B each; 6 x 80 B + 4 B CRC32)
//   0x20..0x25  : RAW_L0_CHUNK_0..5   (PERM_READ, <= 512 B each; Level-0 5s raw closure)
static constexpr uint8_t kCharManifestId     = 0x02U;
static constexpr uint8_t kCharSummaryPage0Id = 0x10U;
static constexpr uint8_t kCharRawL0Chunk0Id  = 0x20U;

static constexpr uint16_t kAdvFrameMagic     = 0x4746U;  // "FG" little-endian
static constexpr uint8_t  kAdvFrameVersion   = 0x01U;
static constexpr std::size_t kAdvFrameBytes  = 80U;
static constexpr std::size_t kLegacyBeaconBytes = 20U;
static constexpr std::size_t kExtAdvPduBytes = 115U;     // 3 Flags + 14 Name + 18 SvcDataHdr + 80 Frame

static constexpr std::size_t kSummaryPagesCount    = 8U;
static constexpr std::size_t kFramesPerSummaryPage = 6U;
static constexpr std::size_t kSummaryRingCapacity  = kSummaryPagesCount * kFramesPerSummaryPage;  // 48 closures
static constexpr std::size_t kSummaryPageMaxBytes  = kFramesPerSummaryPage * kAdvFrameBytes + 4U; // 484 B <= 512 B

static constexpr std::size_t kRawL0MaxChunks       = 6U;
static constexpr std::size_t kRawL0SampleBytes     = 16U;
static constexpr std::size_t kRawL0ChunkHeaderBytes = 8U;
static constexpr std::size_t kRawL0ChunkMaxPayload = 496U; // 31 samples * 16 B = 496 B (8 + 496 + 4 = 508 B <= 512 B)
static constexpr std::size_t kRawL0ChunkMaxBytes   = kRawL0ChunkHeaderBytes + kRawL0ChunkMaxPayload + 4U; // 508 B
static constexpr std::size_t kRawL0MaxSamples      = kRawL0MaxChunks * (kRawL0ChunkMaxPayload / kRawL0SampleBytes); // 186

// Provenance flags byte bit assignments
static constexpr uint8_t kProvChannelMask    = 0x03U;  // 0=official, 1=beta, 2=dev, 3=custom
static constexpr uint8_t kProvChannelOfficial = 0x00U;
static constexpr uint8_t kProvChannelCustom  = 0x03U;
static constexpr uint8_t kProvFwDirty        = 1U << 2;
static constexpr uint8_t kProvCustomQaBit    = 1U << 3;
static constexpr uint8_t kProvSlsaRepro      = 1U << 4;
static constexpr uint8_t kProvCh4Present     = 1U << 5;
static constexpr uint8_t kProvSdHealthy      = 1U << 6;
static constexpr uint8_t kProvRtcSynced      = 1U << 7;

// ---- Explicit Little-Endian Byte Helpers (Zero Struct-Padding / Alignment UB) ----
inline void put_u16_le(uint8_t* dst, uint16_t v) {
    dst[0] = static_cast<uint8_t>(v & 0xFFU);
    dst[1] = static_cast<uint8_t>((v >> 8) & 0xFFU);
}
inline void put_i16_le(uint8_t* dst, int16_t v) {
    put_u16_le(dst, static_cast<uint16_t>(v));
}
inline void put_u32_le(uint8_t* dst, uint32_t v) {
    dst[0] = static_cast<uint8_t>(v & 0xFFU);
    dst[1] = static_cast<uint8_t>((v >> 8) & 0xFFU);
    dst[2] = static_cast<uint8_t>((v >> 16) & 0xFFU);
    dst[3] = static_cast<uint8_t>((v >> 24) & 0xFFU);
}
inline void put_i32_le(uint8_t* dst, int32_t v) {
    put_u32_le(dst, static_cast<uint32_t>(v));
}
inline void put_u64_le(uint8_t* dst, uint64_t v) {
    for (int i = 0; i < 8; ++i) {
        dst[i] = static_cast<uint8_t>((v >> (8 * i)) & 0xFFULL);
    }
}
inline void put_i64_le(uint8_t* dst, int64_t v) {
    put_u64_le(dst, static_cast<uint64_t>(v));
}

inline uint16_t get_u16_le(const uint8_t* src) {
    return static_cast<uint16_t>(src[0]) | (static_cast<uint16_t>(src[1]) << 8);
}
inline int16_t get_i16_le(const uint8_t* src) {
    return static_cast<int16_t>(get_u16_le(src));
}
inline uint32_t get_u32_le(const uint8_t* src) {
    return static_cast<uint32_t>(src[0]) |
           (static_cast<uint32_t>(src[1]) << 8) |
           (static_cast<uint32_t>(src[2]) << 16) |
           (static_cast<uint32_t>(src[3]) << 24);
}
inline int32_t get_i32_le(const uint8_t* src) {
    return static_cast<int32_t>(get_u32_le(src));
}
inline uint64_t get_u64_le(const uint8_t* src) {
    uint64_t v = 0ULL;
    for (int i = 0; i < 8; ++i) {
        v |= static_cast<uint64_t>(src[i]) << (8 * i);
    }
    return v;
}
inline int64_t get_i64_le(const uint8_t* src) {
    return static_cast<int64_t>(get_u64_le(src));
}

inline int16_t clamp_i16(double v) {
    if (!std::isfinite(v)) return 0;
    const double r = std::round(v);
    if (r < -32767.0) return -32767;
    if (r > 32767.0) return 32767;
    return static_cast<int16_t>(r);
}
inline uint16_t clamp_u16(double v) {
    if (!std::isfinite(v) || v <= 0.0) return 0U;
    const double r = std::round(v);
    if (r > 65535.0) return 65535U;
    return static_cast<uint16_t>(r);
}
inline int32_t clamp_i32(double v) {
    if (!std::isfinite(v)) return 0;
    const double r = std::round(v);
    if (r < -2147483647.0) return -2147483647;
    if (r > 2147483647.0) return 2147483647;
    return static_cast<int32_t>(r);
}

// ---- IEEE-802.3 CRC-32 (reflected polynomial 0xEDB88320) ----
inline uint32_t crc32_ieee(const uint8_t* data, std::size_t len) {
    uint32_t crc = 0xFFFFFFFFU;
    for (std::size_t i = 0; i < len; ++i) {
        crc ^= static_cast<uint32_t>(data[i]);
        for (int b = 0; b < 8; ++b) {
            const uint32_t mask = static_cast<uint32_t>(-(static_cast<int32_t>(crc & 1U)));
            crc = (crc >> 1) ^ (0xEDB88320U & mask);
        }
    }
    return ~crc;
}

// ---- CRC-16-CCITT (FALSE, poly 0x1021, init 0xFFFF) ----
inline uint16_t crc16_ccitt(const uint8_t* data, std::size_t len) {
    uint16_t crc = 0xFFFFU;
    for (std::size_t i = 0; i < len; ++i) {
        crc ^= static_cast<uint16_t>(data[i]) << 8;
        for (int b = 0; b < 8; ++b) {
            crc = (crc & 0x8000U) ? static_cast<uint16_t>((crc << 1) ^ 0x1021U)
                                  : static_cast<uint16_t>(crc << 1);
        }
    }
    return crc;
}

// ---- Parse leading 8 hex characters into uint32_t (0 on invalid/redacted) ----
inline uint32_t parse_hex8_u32(const char* hex) {
    if (hex == nullptr) return 0U;
    uint32_t out = 0U;
    for (int i = 0; i < 8; ++i) {
        const char c = hex[i];
        uint32_t nib = 0U;
        if (c >= '0' && c <= '9') nib = static_cast<uint32_t>(c - '0');
        else if (c >= 'a' && c <= 'f') nib = static_cast<uint32_t>(10 + (c - 'a'));
        else if (c >= 'A' && c <= 'F') nib = static_cast<uint32_t>(10 + (c - 'A'));
        else return 0U;
        out = (out << 4) | nib;
    }
    return out;
}

// ---- Exact 80-byte Zero-PII BLE 5.0 Extended Advertising Frame ----
struct BleFluxAdvFrame {
    uint16_t magic           = kAdvFrameMagic;
    uint8_t  frame_ver       = kAdvFrameVersion;
    uint8_t  prov_flags      = kProvChannelCustom | kProvFwDirty | kProvCustomQaBit;
    uint32_t node_uid        = 0U;     // 32-bit NVS-persisted TRNG ID (zero MAC leakage)
    uint32_t fw_git_sha32    = 0U;     // 0x00000000 (redacted) on custom or dirty builds!
    uint32_t latest_cycle_seq = 0U;    // Monotonic closure counter
    uint16_t backlog_count   = 0U;     // Summaries currently in GATT ring (0..48)
    uint16_t raw_l0_chunks   = 0U;     // Level-0 raw chunks ready for latest_cycle_seq (0..6)
    int64_t  ts_start_utc    = 0LL;    // DS3231 UTC epoch seconds (0 if unset)
    uint16_t closure_dur_s   = 0U;     // Active closure duration [s]
    uint16_t n_fit_samples   = 0U;     // Valid post-deadband 5 s samples
    uint32_t fw_app_sha32    = 0U;     // Leading 32 bits of ESP-IDF app_elf_sha256 (ZERO GPS!)
    int16_t  co2_delta_e1    = 0;      // Delta CO2 * 10 [ppm]
    int16_t  t_delta_e2      = 0;      // Delta T * 100 [degC]
    int32_t  fco2_lin_e4     = 0;      // Linear OLS F_CO2 * 1e4 [umol m-2 s-1]
    int32_t  fco2_hmr_e4     = 0;      // HMR F_CO2 * 1e4 [umol m-2 s-1]
    uint16_t fco2_r2_e4      = 0U;     // R^2 * 10000 (0..10000)
    uint16_t fco2_rmse_e2    = 0U;     // RMSE * 100 [ppm]
    int32_t  fch4_diff_e2    = 0;      // Diffusive F_CH4 * 100 [mg C m-2 d-1]
    int32_t  fch4_ebull_e2   = 0;      // Ebullitive F_CH4 * 100 [mg C m-2 d-1]
    int16_t  t_mean_c_e2     = 0;      // Mean T * 100 [degC]
    uint16_t rh_mean_e2      = 0U;     // Mean RH * 100 [%]
    uint16_t p_mean_pa_off   = 0U;     // round(P_mean_Pa - 50000)
    uint16_t vbat_mv         = 0U;     // Battery voltage [mV] (0 if unmonitored)
    uint8_t  grades_packed   = 0U;     // [3:0]=co2_grade, [7:4]=ch4_grade
    uint8_t  regime_mode     = 0U;     // [3:0]=ch4_regime, [7:4]=chamber_mode (0=soil,1=wetland)
    uint16_t qa_flags        = 0U;     // Exact flux_regression.hpp qa_flags bitmask
    uint16_t vol_ml          = 0U;     // Effective headspace volume [mL]
    uint16_t area_cm2        = 0U;     // Collar area [cm^2]
    uint32_t crc32           = 0U;     // IEEE-802.3 CRC-32 over bytes [0..75]
};

inline BleFluxAdvFrame build_adv_frame_from_summary(
    uint32_t node_uid,
    uint32_t cycle_seq,
    uint16_t backlog_count,
    uint16_t raw_l0_chunks,
    int64_t ts_start_utc,
    const ChamberConfig& ccfg,
    const FluxClosureSummary& sum,
    uint8_t chamber_mode,
    uint16_t vbat_mv,
    const char* fw_channel,
    uint8_t fw_dirty,
    const char* fw_git_sha,
    const char* fw_app_sha16,
    bool sd_healthy,
    bool rtc_synced) {

    BleFluxAdvFrame f{};
    const bool is_official =
        (fw_channel != nullptr && std::strcmp(fw_channel, "official") == 0 && fw_dirty == 0U);

    uint8_t pf = is_official ? (kProvChannelOfficial | kProvSlsaRepro) : kProvChannelCustom;
    if (fw_dirty != 0U) pf |= kProvFwDirty;
    if (!is_official)   pf |= kProvCustomQaBit;
    if (sum.ch4_regime != Ch4Regime::kAbsent) pf |= kProvCh4Present;
    if (sd_healthy)      pf |= kProvSdHealthy;
    if (rtc_synced)      pf |= kProvRtcSynced;

    f.magic            = kAdvFrameMagic;
    f.frame_ver        = kAdvFrameVersion;
    f.prov_flags       = pf;
    f.node_uid         = node_uid;
    // Privacy redaction: NEVER broadcast a custom/dirty fork commit SHA!
    f.fw_git_sha32     = is_official ? parse_hex8_u32(fw_git_sha) : 0U;
    f.latest_cycle_seq = cycle_seq;
    f.backlog_count    = backlog_count;
    f.raw_l0_chunks    = raw_l0_chunks;
    f.ts_start_utc     = ts_start_utc;
    f.closure_dur_s    = clamp_u16(sum.closure_dur_s);
    f.n_fit_samples    = static_cast<uint16_t>(std::min<std::size_t>(sum.n_fit_samples, 65535U));
    // Privacy redaction: NEVER broadcast unique custom-build ELF hash in unencrypted BLE!
    f.fw_app_sha32     = is_official ? parse_hex8_u32(fw_app_sha16) : 0U;
    f.co2_delta_e1     = clamp_i16(sum.co2_delta_ppm * 10.0);
    f.t_delta_e2       = clamp_i16(sum.t_delta_c * 100.0);
    f.fco2_lin_e4      = clamp_i32(sum.fco2_lin_umol_m2_s * 10000.0);
    f.fco2_hmr_e4      = clamp_i32(sum.fco2_hmr_umol_m2_s * 10000.0);
    f.fco2_r2_e4       = clamp_u16(std::clamp(sum.fco2_r2, 0.0, 1.0) * 10000.0);
    f.fco2_rmse_e2     = clamp_u16(sum.fco2_rmse_ppm * 100.0);
    f.fch4_diff_e2     = clamp_i32(sum.fch4_diff_mgc_m2_d * 100.0);
    f.fch4_ebull_e2    = clamp_i32(sum.fch4_ebull_mgc_m2_d * 100.0);
    f.t_mean_c_e2      = clamp_i16(sum.t_mean_c * 100.0);
    f.rh_mean_e2       = clamp_u16(std::clamp(sum.rh_mean_pct, 0.0, 100.0) * 100.0);
    f.p_mean_pa_off    = clamp_u16(sum.p_mean_pa - 50000.0);
    f.vbat_mv          = vbat_mv;
    f.grades_packed    = static_cast<uint8_t>((static_cast<uint8_t>(sum.co2_grade) & 0x0FU) |
                                              ((static_cast<uint8_t>(sum.ch4_grade) & 0x0FU) << 4));
    f.regime_mode      = static_cast<uint8_t>((static_cast<uint8_t>(sum.ch4_regime) & 0x0FU) |
                                              ((chamber_mode & 0x0FU) << 4));
    uint16_t qa = static_cast<uint16_t>(sum.qa_flags & 0xFFFFU);
    if (!is_official) qa |= static_cast<uint16_t>(FLUX_QA_CUSTOM_FIRMWARE);
    f.qa_flags         = qa;
    f.vol_ml           = clamp_u16(ccfg.volume_m3 * 1e6);
    f.area_cm2         = clamp_u16(ccfg.area_m2 * 1e4);
    return f;
}

inline std::size_t encode_ble_flux_adv_frame(const BleFluxAdvFrame& in, uint8_t* out, std::size_t cap) {
    if (out == nullptr || cap < kAdvFrameBytes) return 0U;

    // Enforce privacy + QA invariants at the wire boundary too
    BleFluxAdvFrame f = in;
    const bool is_official =
        ((f.prov_flags & kProvChannelMask) == kProvChannelOfficial) &&
        ((f.prov_flags & kProvFwDirty) == 0U);
    if (!is_official) {
        f.fw_git_sha32 = 0U;
        f.fw_app_sha32 = 0U;
        f.prov_flags |= kProvCustomQaBit;
        f.qa_flags |= static_cast<uint16_t>(FLUX_QA_CUSTOM_FIRMWARE);
    }

    put_u16_le(out + 0,  f.magic);
    out[2] = f.frame_ver;
    out[3] = f.prov_flags;
    put_u32_le(out + 4,  f.node_uid);
    put_u32_le(out + 8,  f.fw_git_sha32);
    put_u32_le(out + 12, f.latest_cycle_seq);
    put_u16_le(out + 16, f.backlog_count);
    put_u16_le(out + 18, f.raw_l0_chunks);
    put_i64_le(out + 20, f.ts_start_utc);
    put_u16_le(out + 28, f.closure_dur_s);
    put_u16_le(out + 30, f.n_fit_samples);
    put_u32_le(out + 32, f.fw_app_sha32);
    put_i16_le(out + 36, f.co2_delta_e1);
    put_i16_le(out + 38, f.t_delta_e2);
    put_i32_le(out + 40, f.fco2_lin_e4);
    put_i32_le(out + 44, f.fco2_hmr_e4);
    put_u16_le(out + 48, f.fco2_r2_e4);
    put_u16_le(out + 50, f.fco2_rmse_e2);
    put_i32_le(out + 52, f.fch4_diff_e2);
    put_i32_le(out + 56, f.fch4_ebull_e2);
    put_i16_le(out + 60, f.t_mean_c_e2);
    put_u16_le(out + 62, f.rh_mean_e2);
    put_u16_le(out + 64, f.p_mean_pa_off);
    put_u16_le(out + 66, f.vbat_mv);
    out[68] = f.grades_packed;
    out[69] = f.regime_mode;
    put_u16_le(out + 70, f.qa_flags);
    put_u16_le(out + 72, f.vol_ml);
    put_u16_le(out + 74, f.area_cm2);
    const uint32_t crc = crc32_ieee(out, 76U);
    put_u32_le(out + 76, crc);
    return kAdvFrameBytes;
}

inline bool decode_ble_flux_adv_frame(const uint8_t* buf, std::size_t len, BleFluxAdvFrame& out) {
    if (buf == nullptr || len != kAdvFrameBytes) return false;
    if (get_u16_le(buf + 0) != kAdvFrameMagic) return false;
    if (buf[2] != kAdvFrameVersion) return false;
    const uint32_t expected_crc = crc32_ieee(buf, 76U);
    const uint32_t wire_crc     = get_u32_le(buf + 76);
    if (expected_crc != wire_crc) return false;

    out.magic            = get_u16_le(buf + 0);
    out.frame_ver        = buf[2];
    out.prov_flags       = buf[3];
    out.node_uid         = get_u32_le(buf + 4);
    out.fw_git_sha32     = get_u32_le(buf + 8);
    out.latest_cycle_seq = get_u32_le(buf + 12);
    out.backlog_count    = get_u16_le(buf + 16);
    out.raw_l0_chunks    = get_u16_le(buf + 18);
    out.ts_start_utc     = get_i64_le(buf + 20);
    out.closure_dur_s    = get_u16_le(buf + 28);
    out.n_fit_samples    = get_u16_le(buf + 30);
    out.fw_app_sha32     = get_u32_le(buf + 32);
    out.co2_delta_e1     = get_i16_le(buf + 36);
    out.t_delta_e2       = get_i16_le(buf + 38);
    out.fco2_lin_e4      = get_i32_le(buf + 40);
    out.fco2_hmr_e4      = get_i32_le(buf + 44);
    out.fco2_r2_e4       = get_u16_le(buf + 48);
    out.fco2_rmse_e2     = get_u16_le(buf + 50);
    out.fch4_diff_e2     = get_i32_le(buf + 52);
    out.fch4_ebull_e2    = get_i32_le(buf + 56);
    out.t_mean_c_e2      = get_i16_le(buf + 60);
    out.rh_mean_e2       = get_u16_le(buf + 62);
    out.p_mean_pa_off    = get_u16_le(buf + 64);
    out.vbat_mv          = get_u16_le(buf + 66);
    out.grades_packed    = buf[68];
    out.regime_mode      = buf[69];
    out.qa_flags         = get_u16_le(buf + 70);
    out.vol_ml           = get_u16_le(buf + 72);
    out.area_cm2         = get_u16_le(buf + 74);
    out.crc32            = wire_crc;
    return true;
}

// ---- Build Complete 115-Byte BLE 5.0 Extended Advertising PDU ----
// AD[0]: Flags (3 B) | AD[1]: Complete Local Name "GAIA-FC-XXXX" (14 B)
// AD[2]: Service Data 128-bit UUID 0x21 (18 B hdr + 80 B BleFluxAdvFrame = 98 B)
inline std::size_t build_ext_adv_pdu(const BleFluxAdvFrame& frame, uint8_t* out, std::size_t cap) {
    if (out == nullptr || cap < kExtAdvPduBytes) return 0U;
    std::size_t pos = 0U;

    // 1) Flags: LE General Discoverable + BR/EDR Not Supported
    out[pos++] = 0x02U;
    out[pos++] = 0x01U;
    out[pos++] = 0x06U;

    // 2) Complete Local Name: "GAIA-FC-XXXX" (12 ASCII chars -> 14 B AD element)
    static constexpr char kHex[] = "0123456789ABCDEF";
    out[pos++] = 13U;
    out[pos++] = 0x09U;  // Complete Local Name
    const char prefix[8] = {'G', 'A', 'I', 'A', '-', 'F', 'C', '-'};
    std::memcpy(out + pos, prefix, 8U);
    pos += 8U;
    const uint16_t suffix = static_cast<uint16_t>(frame.node_uid & 0xFFFFU);
    out[pos++] = static_cast<uint8_t>(kHex[(suffix >> 12) & 0x0FU]);
    out[pos++] = static_cast<uint8_t>(kHex[(suffix >> 8) & 0x0FU]);
    out[pos++] = static_cast<uint8_t>(kHex[(suffix >> 4) & 0x0FU]);
    out[pos++] = static_cast<uint8_t>(kHex[suffix & 0x0FU]);

    // 3) AD Type 0x21: Service Data - 128-bit UUID (1 type + 16 UUID + 80 payload = 97)
    out[pos++] = static_cast<uint8_t>(1U + 16U + kAdvFrameBytes);
    out[pos++] = 0x21U;
    std::memcpy(out + pos, kServiceUuid128Le.data(), 16U);
    pos += 16U;
    if (encode_ble_flux_adv_frame(frame, out + pos, cap - pos) != kAdvFrameBytes) return 0U;
    pos += kAdvFrameBytes;
    return pos;
}

// ---- Exact 20-byte Legacy BLE 4.2 Compact Beacon (for SCAN_RSP) ----
struct BleLegacyBeacon {
    uint16_t magic            = kAdvFrameMagic;
    uint8_t  frame_ver        = kAdvFrameVersion;
    uint8_t  prov_flags       = kProvChannelCustom | kProvFwDirty | kProvCustomQaBit;
    uint32_t node_uid         = 0U;
    uint32_t latest_cycle_seq = 0U;
    uint16_t backlog_count    = 0U;
    int16_t  fco2_lin_e2      = 0;   // F_CO2 * 100 [umol m-2 s-1] (range +/-327.67)
    uint16_t qa_flags         = 0U;
    uint16_t crc16            = 0U;  // CRC-16-CCITT over bytes [0..17]
};

inline std::size_t encode_ble_legacy_beacon(const BleFluxAdvFrame& f, uint8_t* out, std::size_t cap) {
    if (out == nullptr || cap < kLegacyBeaconBytes) return 0U;
    put_u16_le(out + 0,  f.magic);
    out[2] = f.frame_ver;
    out[3] = f.prov_flags;
    put_u32_le(out + 4,  f.node_uid);
    put_u32_le(out + 8,  f.latest_cycle_seq);
    put_u16_le(out + 12, f.backlog_count);
    const int16_t fco2_e2 = clamp_i16(static_cast<double>(f.fco2_lin_e4) / 100.0);
    put_i16_le(out + 14, fco2_e2);
    put_u16_le(out + 16, f.qa_flags);
    const uint16_t crc = crc16_ccitt(out, 18U);
    put_u16_le(out + 18, crc);
    return kLegacyBeaconBytes;
}

inline bool decode_ble_legacy_beacon(const uint8_t* buf, std::size_t len, BleLegacyBeacon& out) {
    if (buf == nullptr || len != kLegacyBeaconBytes) return false;
    if (get_u16_le(buf + 0) != kAdvFrameMagic || buf[2] != kAdvFrameVersion) return false;
    const uint16_t crc = crc16_ccitt(buf, 18U);
    if (crc != get_u16_le(buf + 18)) return false;
    out.magic            = get_u16_le(buf + 0);
    out.frame_ver        = buf[2];
    out.prov_flags       = buf[3];
    out.node_uid         = get_u32_le(buf + 4);
    out.latest_cycle_seq = get_u32_le(buf + 8);
    out.backlog_count    = get_u16_le(buf + 12);
    out.fco2_lin_e2      = get_i16_le(buf + 14);
    out.qa_flags         = get_u16_le(buf + 16);
    out.crc16            = crc;
    return true;
}

// ---- Strictly Read-Only GATT Ring Snapshot (48 Recent Closures across 8 Pages) ----
class SummaryRingStore {
  public:
    void push(const BleFluxAdvFrame& frame) {
        const std::size_t idx = write_pos_ % kSummaryRingCapacity;
        ring_[idx] = frame;
        write_pos_++;
        if (count_ < kSummaryRingCapacity) count_++;
    }

    uint16_t count() const { return static_cast<uint16_t>(count_); }

    uint8_t active_page_count() const {
        if (count_ == 0U) return 0U;
        return static_cast<uint8_t>((count_ + kFramesPerSummaryPage - 1U) / kFramesPerSummaryPage);
    }

    // Builds page `page_idx` (0 = most recent 6 closures, 1 = next 6, ...) + trailing CRC-32.
    std::size_t encode_page(std::size_t page_idx, uint8_t* out, std::size_t cap) const {
        if (out == nullptr || page_idx >= kSummaryPagesCount) return 0U;
        const std::size_t start_offset = page_idx * kFramesPerSummaryPage;
        if (start_offset >= count_) return 0U;
        const std::size_t n_frames = std::min(kFramesPerSummaryPage, count_ - start_offset);
        const std::size_t total_len = n_frames * kAdvFrameBytes + 4U;
        if (cap < total_len) return 0U;

        for (std::size_t i = 0; i < n_frames; ++i) {
            const std::size_t rev = start_offset + i;  // 0 = newest
            const std::size_t slot = (write_pos_ - 1U - rev) % kSummaryRingCapacity;
            if (encode_ble_flux_adv_frame(ring_[slot], out + i * kAdvFrameBytes, kAdvFrameBytes) != kAdvFrameBytes) {
                return 0U;
            }
        }
        const uint32_t page_crc = crc32_ieee(out, n_frames * kAdvFrameBytes);
        put_u32_le(out + n_frames * kAdvFrameBytes, page_crc);
        return total_len;
    }

  private:
    std::array<BleFluxAdvFrame, kSummaryRingCapacity> ring_{};
    std::size_t write_pos_ = 0U;
    std::size_t count_     = 0U;
};

// ---- Level-0 Raw 5 s Closure Chunk Snapshot (Up to 6 x 508 B Chunks, Read-Only) ----
// Each 16-byte sample preserves exact un-transformed raw measurands:
//   [0..1]   dt_ds        (uint16): t_s * 10
//   [2..3]   co2_wet_e1   (uint16): co2_wet_ppm * 10 (0..6553.5 ppm; clamped)
//   [4..5]   temp_c_e2    (int16):  temp_c * 100
//   [6..7]   rh_pct_e2    (uint16): rh_pct * 100
//   [8..9]   press_pa_off (uint16): round(press_pa - 50000)
//   [10..11] tgs_v0_mv_e1 (uint16): tgs_v0_v * 10000 (0.1 mV resolution)
//   [12..13] tgs_v1_mv_e1 (uint16): tgs_v1_v * 10000 (0.1 mV resolution)
//   [14]     flags        (uint8):  bit0=lid_closed, bit1=ch4_valid
//   [15]     reserved     (uint8):  0
class RawL0ChunkStore {
  public:
    void capture(uint32_t cycle_seq, const FluxSample* samples, std::size_t n_samples) {
        cycle_seq_ = cycle_seq;
        chunk_count_ = 0U;
        for (auto& l : chunk_lens_) l = 0U;
        if (samples == nullptr || n_samples == 0U) return;

        const std::size_t capped = std::min(n_samples, kRawL0MaxSamples);
        const std::size_t per_chunk = kRawL0ChunkMaxPayload / kRawL0SampleBytes;  // 31
        const std::size_t total_chunks = (capped + per_chunk - 1U) / per_chunk;
        chunk_count_ = static_cast<uint8_t>(std::min(total_chunks, kRawL0MaxChunks));

        for (std::size_t c = 0; c < chunk_count_; ++c) {
            const std::size_t s0 = c * per_chunk;
            const std::size_t cnt = std::min(per_chunk, capped - s0);
            const std::size_t payload_len = cnt * kRawL0SampleBytes;
            uint8_t* buf = chunks_[c].data();
            put_u32_le(buf + 0, cycle_seq_);
            buf[4] = static_cast<uint8_t>(c);
            buf[5] = chunk_count_;
            put_u16_le(buf + 6, static_cast<uint16_t>(payload_len));

            for (std::size_t i = 0; i < cnt; ++i) {
                const FluxSample& s = samples[s0 + i];
                uint8_t* p = buf + kRawL0ChunkHeaderBytes + i * kRawL0SampleBytes;
                put_u16_le(p + 0,  clamp_u16(s.t_s * 10.0));
                put_u16_le(p + 2,  clamp_u16(s.co2_wet_ppm * 10.0));
                put_i16_le(p + 4,  clamp_i16(s.temp_c * 100.0));
                put_u16_le(p + 6,  clamp_u16(std::clamp(s.rh_pct, 0.0, 100.0) * 100.0));
                put_u16_le(p + 8,  clamp_u16(s.press_pa - 50000.0));
                put_u16_le(p + 10, clamp_u16(s.tgs_v0_v * 10000.0));
                put_u16_le(p + 12, clamp_u16(s.tgs_v1_v * 10000.0));
                p[14] = static_cast<uint8_t>((s.lid_closed ? 1U : 0U) | (s.ch4_valid ? 2U : 0U));
                p[15] = 0U;
            }
            const std::size_t crc_off = kRawL0ChunkHeaderBytes + payload_len;
            const uint32_t crc = crc32_ieee(buf, crc_off);
            put_u32_le(buf + crc_off, crc);
            chunk_lens_[c] = crc_off + 4U;
        }
    }

    uint8_t chunk_count() const { return chunk_count_; }
    uint32_t cycle_seq() const { return cycle_seq_; }
    const uint8_t* chunk_data(std::size_t idx, std::size_t& out_len) const {
        if (idx >= chunk_count_) {
            out_len = 0U;
            return nullptr;
        }
        out_len = chunk_lens_[idx];
        return chunks_[idx].data();
    }

  private:
    uint32_t cycle_seq_ = 0U;
    uint8_t  chunk_count_ = 0U;
    std::array<std::array<uint8_t, kRawL0ChunkMaxBytes>, kRawL0MaxChunks> chunks_{};
    std::array<std::size_t, kRawL0MaxChunks> chunk_lens_{};
};

// ---- Red Team Mandatory Bounds-Checked ATT_READ_BLOB_REQ Slicer ----
// Guarantees an attacker-supplied offset can NEVER trigger an OOB RAM read.
inline std::size_t copy_readonly_gatt_slice(
    const uint8_t* snap,
    std::size_t snap_len,
    uint16_t offset,
    uint8_t* out,
    std::size_t out_cap) {
    if (snap == nullptr || out == nullptr || out_cap == 0U || offset >= snap_len) {
        return 0U;
    }
    const std::size_t avail = snap_len - static_cast<std::size_t>(offset);
    const std::size_t n = std::min(avail, out_cap);
    std::memcpy(out, snap + offset, n);
    return n;
}

}  // namespace ble
}  // namespace gaia_flux
