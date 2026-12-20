#pragma once
// =============================================================================
// GAIA Open Flux Chamber v1 — Zero-Heap Level-0 Raw & COSORE/BAWLD-CH4 CSV
// License: MIT
// Guarantees:
//   - Level-0 raw 5-second CSV logs un-transformed co2_wet_ppm, tgs_v0_v,
//     tgs_v1_v alongside T/RH/P/lid_closed for 100% independent server-side
//     Lean-verified WPL/HMR/ebullition re-computation!
//   - COSORE summary emits sanitized build provenance (fw_channel, fw_ver,
//     fw_git_sha, fw_dirty, fw_app_sha256) and AUTOMATICALLY redacts
//     fw_git_sha -> "custom" whenever fw_channel != "official" || fw_dirty != 0
//     so public GitHub fork commit SHAs can NEVER deanonymize operator locations!
//   - Strict identifier allowlist prevents CSV/spreadsheet formula injection.
// =============================================================================

#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <cstring>

#include "gaia_flux/flux_regression.hpp"

namespace gaia_flux {

inline const char* qa_grade_str(QaGrade g) noexcept {
    switch (g) {
        case QaGrade::kGradeA:                   return "GRADE_A";
        case QaGrade::kGradeANearZero:           return "GRADE_A_NEAR_ZERO";
        case QaGrade::kGradeB:                   return "GRADE_B";
        case QaGrade::kEbullitionEvent:          return "EBULLITION_EVENT";
        case QaGrade::kRejectedNoise:            return "REJECTED_NOISE";
        case QaGrade::kRejectedLeak:             return "REJECTED_LEAK";
        case QaGrade::kRejectedHumidityConfound: return "REJECTED_HUMIDITY_CONFOUND";
    }
    return "UNKNOWN";
}

inline const char* ch4_regime_str(Ch4Regime r) noexcept {
    switch (r) {
        case Ch4Regime::kAbsent:     return "absent";
        case Ch4Regime::kBelowMdf:   return "below_mdf";
        case Ch4Regime::kDiffusive:  return "diffusive";
        case Ch4Regime::kEbullitive: return "ebullitive";
        case Ch4Regime::kMixed:      return "mixed";
        case Ch4Regime::kConfounded: return "confounded";
    }
    return "absent";
}

/// Strict CSV/formula-safe identifier validator: ^[A-Za-z0-9][A-Za-z0-9_.-]{0,22}$
/// Rejects empty strings, commas, quotes, newlines, tabs, and leading =, +, -, @.
inline bool is_safe_csv_ident(const char* s) noexcept {
    if (s == nullptr || s[0] == '\0') return false;
    auto is_alnum = [](char c) {
        return (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9');
    };
    if (!is_alnum(s[0])) return false;
    std::size_t len = 0U;
    for (; s[len] != '\0'; ++len) {
        if (len >= 23U) return false;
        const char c = s[len];
        if (!is_alnum(c) && c != '_' && c != '-' && c != '.') return false;
    }
    return len > 0U;
}

inline const char* safe_csv_token(const char* s, const char* fallback) noexcept {
    return is_safe_csv_ident(s) ? s : fallback;
}

/// Strict ISO-8601 UTC timestamp validator: YYYY-MM-DDTHH:MM:SSZ (20 chars).
inline bool is_safe_iso8601_utc(const char* s) noexcept {
    if (s == nullptr) return false;
    for (std::size_t i = 0; i < 20U; ++i) {
        if (s[i] == '\0') return false;
    }
    if (s[20] != '\0') return false;
    auto d = [](char c) { return c >= '0' && c <= '9'; };
    return d(s[0]) && d(s[1]) && d(s[2]) && d(s[3]) && s[4] == '-' &&
           d(s[5]) && d(s[6]) && s[7] == '-' &&
           d(s[8]) && d(s[9]) && s[10] == 'T' &&
           d(s[11]) && d(s[12]) && s[13] == ':' &&
           d(s[14]) && d(s[15]) && s[16] == ':' &&
           d(s[17]) && d(s[18]) && s[19] == 'Z';
}

struct FirmwareProvenance {
    const char* fw_channel    = "custom";  // "official" | "custom"
    const char* fw_ver        = "1.0.0";
    const char* fw_git_sha    = "custom";  // Redacted to "custom" whenever non-official or dirty!
    uint8_t fw_dirty          = 1U;
    const char* fw_app_sha256 = "0000000000000000";  // 16-hex deterministic app_elf_sha256 prefix
};

constexpr const char* kRawSampleCsvHeader =
    "t_s,co2_wet_ppm,co2_dry_ppm,temp_c,rh_pct,press_pa,x_h2o,tgs_v0_v,tgs_v1_v,tgs_rs_ohm,ch4_dry_ppm,ch4_valid,lid_closed\n";

inline std::size_t format_raw_sample_csv(
    char* buf,
    std::size_t cap,
    const FluxSample& s) noexcept {
    if (buf == nullptr || cap < 48U) return 0U;
    const int n = std::snprintf(
        buf, cap,
        "%.2f,%.2f,%.2f,%.2f,%.2f,%.1f,%.6f,%.5f,%.5f,%.1f,%.3f,%d,%d\n",
        s.t_s, s.co2_wet_ppm, s.co2_dry_ppm, s.temp_c, s.rh_pct, s.press_pa,
        s.x_h2o, s.tgs_v0_v, s.tgs_v1_v, s.tgs_rs_ohm, s.ch4_dry_ppm,
        s.ch4_valid ? 1 : 0, s.lid_closed ? 1 : 0);
    if (n <= 0 || static_cast<std::size_t>(n) >= cap) return 0U;
    return static_cast<std::size_t>(n);
}

constexpr const char* kCosoreSummaryHeader =
    "site_id,node_id,lat_pub,lon_pub,chamber_mode,collar_area_m2,headspace_vol_l,"
    "cycle_id,ts_start_utc,closure_dur_s,deadband_s,n_samples,t_mean_c,t_delta_c,"
    "rh_mean_pct,p_mean_pa,fco2_lin_umol_m2_s,fco2_hmr_umol_m2_s,fco2_mgc_m2_d,"
    "fco2_r2,fco2_rmse_ppm,fch4_total_mgc_m2_d,fch4_diff_mgc_m2_d,fch4_ebull_mgc_m2_d,"
    "ch4_regime,co2_grade,ch4_grade,qa_flags,fw_channel,firmware_ver,fw_git_sha,fw_dirty,fw_app_sha256\n";

inline std::size_t format_cosore_summary_row(
    char* buf,
    std::size_t cap,
    const char* site_id,
    const char* node_id,
    double lat_pub,
    double lon_pub,
    const char* mode_str,
    const ChamberConfig& cfg,
    uint32_t cycle_id,
    const char* ts_start_utc,
    const FluxClosureSummary& s,
    const FirmwareProvenance& prov) noexcept {
    if (buf == nullptr || cap < 96U) return 0U;
    const char* safe_site = safe_csv_token(site_id, "GAIA_SITE");
    const char* safe_node = safe_csv_token(node_id, "GAIA_FC");
    const char* safe_mode = safe_csv_token(mode_str, "soil");
    const char* safe_ts   = is_safe_iso8601_utc(ts_start_utc) ? ts_start_utc : "1970-01-01T00:00:00Z";
    const bool is_official = (prov.fw_dirty == 0U && prov.fw_channel != nullptr &&
                              std::strcmp(prov.fw_channel, "official") == 0);
    const char* safe_chan = is_official ? "official" : "custom";
    const char* safe_fw   = safe_csv_token(prov.fw_ver, "1.0.0");
    // Privacy guard: NEVER emit a tinkerer's public GitHub fork SHA in uploaded CSVs!
    const char* safe_sha  = is_official ? safe_csv_token(prov.fw_git_sha, "unknown") : "custom";
    const char* safe_app  = safe_csv_token(prov.fw_app_sha256, "0000000000000000");
    const uint16_t out_qa = is_official ? s.qa_flags : static_cast<uint16_t>(s.qa_flags | FLUX_QA_CUSTOM_FIRMWARE);

    const int n = std::snprintf(
        buf, cap,
        "%s,%s,%.4f,%.4f,%s,%.5f,%.3f,%lu,%s,%.1f,%.1f,%lu,%.2f,%.2f,%.1f,%.1f,"
        "%.4f,%.4f,%.2f,%.4f,%.2f,%.2f,%.2f,%.2f,%s,%s,%s,0x%04X,%s,%s,%s,%u,%s\n",
        safe_site, safe_node, lat_pub, lon_pub, safe_mode, cfg.area_m2, cfg.volume_m3 * 1000.0,
        static_cast<unsigned long>(cycle_id), safe_ts, s.closure_dur_s, cfg.deadband_s,
        static_cast<unsigned long>(s.n_fit_samples), s.t_mean_c, s.t_delta_c, s.rh_mean_pct, s.p_mean_pa,
        s.fco2_lin_umol_m2_s, s.fco2_hmr_umol_m2_s, s.fco2_mgc_m2_d, s.fco2_r2, s.fco2_rmse_ppm,
        s.fch4_total_mgc_m2_d, s.fch4_diff_mgc_m2_d, s.fch4_ebull_mgc_m2_d,
        ch4_regime_str(s.ch4_regime), qa_grade_str(s.co2_grade), qa_grade_str(s.ch4_grade),
        out_qa, safe_chan, safe_fw, safe_sha, is_official ? 0U : 1U, safe_app);
    if (n <= 0 || static_cast<std::size_t>(n) >= cap) return 0U;
    return static_cast<std::size_t>(n);
}

/// Backward-compatible convenience overload (marks build as custom provenance unless full struct passed).
inline std::size_t format_cosore_summary_row(
    char* buf,
    std::size_t cap,
    const char* site_id,
    const char* node_id,
    double lat_pub,
    double lon_pub,
    const char* mode_str,
    const ChamberConfig& cfg,
    uint32_t cycle_id,
    const char* ts_start_utc,
    const FluxClosureSummary& s,
    const char* fw_ver) noexcept {
    FirmwareProvenance prov{};
    prov.fw_ver = fw_ver;
    return format_cosore_summary_row(
        buf, cap, site_id, node_id, lat_pub, lon_pub, mode_str, cfg, cycle_id, ts_start_utc, s, prov);
}

}  // namespace gaia_flux
