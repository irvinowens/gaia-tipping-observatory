#pragma once
// =============================================================================
// GAIA Open Flux Chamber v1 — Pure C++17 Regression, HMR Non-Linear Estimator,
// Ebullition Mass Partitioning & Publication-Grade QA/QC Grader
// License: MIT
// Implements:
//   - 90-second SCD41 diffusive deadband
//   - 3-point Hampel isolated acoustic spike filter
//   - Centered OLS slope, R^2, RMSE, SE (exact drift cancellation!)
//   - Closed-form 3-point Hutchinson-Mosier (HMR) initial slope (capped <= 2.0x)
//   - Robust Theil-Sen diffusive slope + persistent step-jump EBULLITION_EVENT
//     mass partitioning (F_total = F_diff + F_ebull; NEVER discards bubbles!)
//   - Parkin et al. (2012) GRADE_A_NEAR_ZERO (prevents upward R^2 budget bias!)
//   - BMP581 active +/-3 Pa vent-health check & solar heating guard
// =============================================================================

#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>

#include "gaia_flux/flux_physics.hpp"

namespace gaia_flux {

constexpr std::size_t kMaxClosureSamples = 192U;  // Up to 16 min @ 5 s cadence

// Deterministic quality grade matching FLUX_PHYSICS_AND_CALIBRATION.md Section 5
enum class QaGrade : uint8_t {
    kGradeA                  = 0,
    kGradeANearZero          = 1,
    kGradeB                  = 2,
    kEbullitionEvent         = 3,
    kRejectedNoise           = 4,
    kRejectedLeak            = 5,
    kRejectedHumidityConfound = 6
};

enum class Ch4Regime : uint8_t {
    kAbsent      = 0,
    kBelowMdf    = 1,
    kDiffusive   = 2,
    kEbullitive  = 3,
    kMixed       = 4,
    kConfounded  = 5
};

// Detailed QA bitmask
constexpr uint16_t FLUX_QA_LID_BREACH        = 1U << 0;
constexpr uint16_t FLUX_QA_VENT_OVERPRESSURE = 1U << 1;
constexpr uint16_t FLUX_QA_SEAL_LEAK_DROP    = 1U << 2;
constexpr uint16_t FLUX_QA_THERMAL_EXCURSION = 1U << 3;
constexpr uint16_t FLUX_QA_HUMIDITY_CONFOUND = 1U << 4;
constexpr uint16_t FLUX_QA_EBULLITION        = 1U << 5;
constexpr uint16_t FLUX_QA_HMR_NONLINEAR     = 1U << 6;
constexpr uint16_t FLUX_QA_COLLAR_SPINUP     = 1U << 7;
constexpr uint16_t FLUX_QA_FAN_ACOUSTIC_FB   = 1U << 8;
constexpr uint16_t FLUX_QA_SPIKE_TRIMMED     = 1U << 9;
constexpr uint16_t FLUX_QA_CUSTOM_FIRMWARE   = 1U << 13;  // Local/custom or dirty-tree build (sandbox quarantine!)
// Note: FLUX_QA_TGS_WARMUP = (1U << 14) is defined in gaia_flux/flux_physics.hpp (24 h SnO2 burn-in flag)

struct FluxSample {
    double t_s = 0.0;
    double co2_wet_ppm = 0.0;  // Level-0 raw SCD41 CO2 before dry-air WPL conversion!
    double co2_dry_ppm = 0.0;
    double ch4_dry_ppm = 0.0;
    double tgs_v0_v = 0.0;     // Level-0 raw ADS1115 AIN0 divider voltage [V]
    double tgs_v1_v = 0.0;     // Level-0 raw ADS1115 AIN1 ratiometric Vc/2 [V]
    double tgs_rs_ohm = 0.0;
    double temp_c = 0.0;
    double rh_pct = 0.0;
    double x_h2o = 0.0;
    double press_pa = 0.0;
    bool ch4_valid = false;
    bool lid_closed = false;
};

struct OlsResult {
    double slope;
    double intercept;
    double r2;
    double rmse;
    double slope_se;
    double delta_y;
    bool valid;
};

struct ChamberConfig {
    double volume_m3        = 0.0063;   // 6.3 L nominal effective headspace
    double area_m2          = 0.03142;  // DN200 collar footprint
    double deadband_s       = 90.0;     // 90 s SCD41 diffusive lag deadband
    double collar_age_hr    = 48.0;     // >= 24 h required for GRADE_A
    double co2_mdf_ppm      = 30.0;     // Minimum detectable CO2 change
    double ch4_mdf_ppm      = 3.0;      // Minimum detectable CH4 change
    double co2_sigma_ppm    = 12.0;     // SCD41 burst RMSE floor for GRADE_A_NEAR_ZERO
    double ch4_sigma_ppm    = 1.2;
    double k_conf           = 1.0;      // TGS2611 humidity-confound ratio
    TgsCalibration tgs_cal{};
};

struct FluxClosureSummary {
    std::size_t n_fit_samples;
    double closure_dur_s;
    double t_mean_c;
    double t_delta_c;
    double rh_mean_pct;
    double p_mean_pa;
    double dp_max_pa;
    // CO2 fluxes
    double fco2_lin_umol_m2_s;
    double fco2_hmr_umol_m2_s;
    double fco2_best_umol_m2_s;
    double fco2_mgc_m2_d;
    double fco2_r2;
    double fco2_rmse_ppm;
    double co2_delta_ppm;
    // CH4 fluxes (diffusive + ebullitive mass-conserving partition)
    double fch4_total_mgc_m2_d;
    double fch4_diff_mgc_m2_d;
    double fch4_ebull_mgc_m2_d;
    double ch4_r2_lin;
    double ch4_delta_ppm;
    double ch4_max_step_ppm;
    Ch4Regime ch4_regime;
    QaGrade co2_grade;
    QaGrade ch4_grade;
    uint16_t qa_flags;
};

/// 3-point Hampel filter: trims isolated 1-sample acoustic spikes (up then immediately back down)
/// while preserving persistent step-jumps (ebullition bubbles)!
inline bool hampel_trim_isolated_spikes(double* y, std::size_t n, double spike_thresh) noexcept {
    if (n < 5U) return false;
    std::array<double, kMaxClosureSamples> orig{};
    for (std::size_t i = 0; i < n; ++i) orig[i] = y[i];
    bool trimmed = false;
    for (std::size_t i = 1; i + 1 < n; ++i) {
        const double prev = orig[i - 1];
        const double next = orig[i + 1];
        const double neighbor_mid = 0.5 * (prev + next);
        const double neighbor_span = std::fabs(next - prev);
        if (std::fabs(orig[i] - neighbor_mid) > std::max(spike_thresh, 3.0 * neighbor_span) &&
            neighbor_span < spike_thresh) {
            y[i] = neighbor_mid;
            trimmed = true;
        }
    }
    return trimmed;
}

/// Centered OLS regression (exact offset invariance & Cauchy-Schwarz R^2 in [0, 1]).
inline OlsResult compute_centered_ols(const double* t, const double* y, std::size_t n) noexcept {
    OlsResult r{0.0, 0.0, 0.0, 0.0, 0.0, 0.0, false};
    if (n < 3U) return r;
    double t_sum = 0.0, y_sum = 0.0;
    for (std::size_t i = 0; i < n; ++i) {
        t_sum += t[i];
        y_sum += y[i];
    }
    const double t_mean = t_sum / static_cast<double>(n);
    const double y_mean = y_sum / static_cast<double>(n);

    double stt = 0.0, sty = 0.0, syy = 0.0;
    for (std::size_t i = 0; i < n; ++i) {
        const double dt = t[i] - t_mean;
        const double dy = y[i] - y_mean;
        stt += dt * dt;
        sty += dt * dy;
        syy += dy * dy;
    }
    if (!(stt > 1e-12)) return r;

    r.slope = sty / stt;
    r.intercept = y_mean - r.slope * t_mean;
    r.r2 = (syy > 1e-12) ? std::clamp((sty * sty) / (stt * syy), 0.0, 1.0) : 0.0;
    double sse = 0.0;
    for (std::size_t i = 0; i < n; ++i) {
        const double resid = y[i] - (r.intercept + r.slope * t[i]);
        sse += resid * resid;
    }
    r.rmse = std::sqrt(sse / static_cast<double>(n));
    const double s2 = (n > 2U) ? (sse / static_cast<double>(n - 2U)) : 0.0;
    r.slope_se = std::sqrt(s2 / stt);
    r.delta_y = r.slope * (t[n - 1] - t[0]);
    r.valid = true;
    return r;
}

/// Exact closed-form 3-point Hutchinson-Mosier (HMR) initial slope estimator
/// (capped at <= 2.0x OLS slope to prevent noise blow-up per Pedersen/Huppi practice).
inline double compute_hmr_initial_slope(
    const double* t,
    const double* y,
    std::size_t n,
    double ols_slope,
    bool& hmr_selected) noexcept {
    hmr_selected = false;
    if (n < 9U || !(ols_slope > 0.0)) return ols_slope;
    // Denoised 3-point endpoint means are centered at t[1] and t[n - 2] -> exact span T_eff!
    const double T_eff = t[n - 2U] - t[1];
    if (!(T_eff > 30.0)) return ols_slope;

    const double t_mid_target = 0.5 * (t[1] + t[n - 2U]);
    std::size_t m = n / 2U;
    double best_dist = std::fabs(t[m] - t_mid_target);
    for (std::size_t i = 2U; i + 2U < n; ++i) {
        const double dist = std::fabs(t[i] - t_mid_target);
        if (dist < best_dist) {
            best_dist = dist;
            m = i;
        }
    }
    const double c0 = (y[0] + y[1] + y[2]) / 3.0;
    const double c1 = (y[m - 1] + y[m] + y[m + 1]) / 3.0;
    const double c2 = (y[n - 3] + y[n - 2] + y[n - 1]) / 3.0;
    const double d1 = c1 - c0;
    const double d2 = c2 - c1;
    if (!(d1 > 5.0) || !(d2 > 0.0) || !(d2 < 0.90 * d1)) return ols_slope;

    const double r = d2 / d1;
    const double hm_slope = (d1 / (0.5 * T_eff)) * (std::log(1.0 / r) / (1.0 - r));
    if (!std::isfinite(hm_slope) || hm_slope <= ols_slope) return ols_slope;

    const double capped = std::min(hm_slope, 2.0 * ols_slope);
    if (capped > 1.15 * ols_slope) hmr_selected = true;
    return capped;
}

/// Robust local-lag median slope for diffusive background flux estimation.
/// Unlike global all-pairs Theil-Sen (where a midpoint step function contaminates >50% of pairs),
/// a short-lag (k=3..4 samples, ~15-20 s) median slope is contaminated on <5% of pairs even during
/// multi-bubble wetland ebullition bursts, cleanly isolating steady diffusive flux!
inline double compute_theil_sen_slope(const double* t, const double* y, std::size_t n) noexcept {
    if (n < 4U) return 0.0;
    std::array<double, kMaxClosureSamples> slopes{};
    std::size_t count = 0U;
    const std::size_t lag = (n >= 12U) ? 3U : 1U;
    for (std::size_t i = 0; i + lag < n && count < slopes.size(); ++i) {
        const double dt = t[i + lag] - t[i];
        if (dt > 1.0) slopes[count++] = (y[i + lag] - y[i]) / dt;
    }
    if (count == 0U) return 0.0;
    std::sort(slopes.begin(), slopes.begin() + static_cast<std::ptrdiff_t>(count));
    return slopes[count / 2U];
}

/// Evaluates a complete closed-chamber time series and produces publication-grade CO2 & CH4 fluxes.
inline FluxClosureSummary analyze_flux_closure(
    const FluxSample* raw,
    std::size_t n_raw,
    const ChamberConfig& cfg) noexcept {
    FluxClosureSummary out{};
    out.co2_grade = QaGrade::kRejectedNoise;
    out.ch4_grade = QaGrade::kRejectedNoise;
    out.ch4_regime = Ch4Regime::kAbsent;
    if (raw == nullptr || n_raw < 10U) return out;

    const double t0_all = raw[0].t_s;
    const double p0_all = raw[0].press_pa;

    // Extract post-deadband window + verify lid seal, pressure vent, and greenhouse heating
    std::array<double, kMaxClosureSamples> t_fit{};
    std::array<double, kMaxClosureSamples> co2_fit{};
    std::array<double, kMaxClosureSamples> ch4_fit{};
    std::array<double, kMaxClosureSamples> xv_fit{};
    std::array<double, kMaxClosureSamples> p_fit{};
    std::size_t n = 0U;
    std::size_t n_ch4 = 0U;

    double t_min = 1e9, t_max = -1e9, t_sum = 0.0, rh_sum = 0.0, p_sum = 0.0, xv_sum = 0.0;
    double rh_max = 0.0, min_dew_spread = 1e9;
    std::size_t overpress_streak = 0U;
    double dp_max = 0.0;
    double co2_peak = -1e9;
    std::size_t first_fit_idx = 0U, last_fit_idx = 0U;

    for (std::size_t i = 0; i < n_raw; ++i) {
        const FluxSample& s = raw[i];
        if (!s.lid_closed) out.qa_flags |= FLUX_QA_LID_BREACH;
        const double dp = std::fabs(s.press_pa - p0_all);
        if (dp > dp_max) dp_max = dp;

        if ((s.t_s - t0_all) < cfg.deadband_s) continue;
        // Cap cleanly BEFORE accumulating sums or updating last_fit_idx so means never desync from n!
        if (n >= kMaxClosureSamples) break;
        if (n == 0U) first_fit_idx = i;
        last_fit_idx = i;

        if (dp > 3.0) {
            ++overpress_streak;
            if (overpress_streak >= 6U) out.qa_flags |= FLUX_QA_VENT_OVERPRESSURE;  // >30 s sustained
        } else {
            overpress_streak = 0U;
        }
        if (s.temp_c < t_min) t_min = s.temp_c;
        if (s.temp_c > t_max) t_max = s.temp_c;
        if (s.rh_pct > rh_max) rh_max = s.rh_pct;
        const double spread = s.temp_c - dew_point_c(s.temp_c, s.rh_pct);
        if (spread < min_dew_spread) min_dew_spread = spread;

        t_sum += s.temp_c;
        rh_sum += s.rh_pct;
        p_sum += s.press_pa;
        xv_sum += s.x_h2o;

        t_fit[n] = s.t_s - raw[first_fit_idx].t_s;
        co2_fit[n] = s.co2_dry_ppm;
        xv_fit[n] = s.x_h2o;
        p_fit[n] = s.press_pa;
        if (s.ch4_valid) {
            ch4_fit[n] = s.ch4_dry_ppm;
            ++n_ch4;
        }
        ++n;
    }

    out.n_fit_samples = n;
    out.dp_max_pa = dp_max;
    if (n < 6U) return out;

    out.closure_dur_s = t_fit[n - 1] - t_fit[0];
    out.t_mean_c = t_sum / static_cast<double>(n);
    out.t_delta_c = t_max - t_min;
    out.rh_mean_pct = rh_sum / static_cast<double>(n);
    out.p_mean_pa = p_sum / static_cast<double>(n);
    const double xv_mean = xv_sum / static_cast<double>(n);
    const double molar_factor = dry_air_molar_factor(out.p_mean_pa, out.t_mean_c, xv_mean, cfg.volume_m3, cfg.area_m2);

    if (out.t_delta_c > 2.5) out.qa_flags |= FLUX_QA_THERMAL_EXCURSION;
    if (cfg.collar_age_hr < 24.0) out.qa_flags |= FLUX_QA_COLLAR_SPINUP;

    // 3-point Hampel isolated acoustic spike trim on CO2 BEFORE checking sustained gasket leak drop
    if (hampel_trim_isolated_spikes(co2_fit.data(), n, 35.0)) {
        out.qa_flags |= FLUX_QA_SPIKE_TRIMMED;
    }
    for (std::size_t i = 0; i < n; ++i) {
        if (co2_fit[i] > co2_peak) co2_peak = co2_fit[i];
        if ((co2_peak - co2_fit[i]) > 40.0) out.qa_flags |= FLUX_QA_SEAL_LEAK_DROP;
    }

    // ---- CO2 Flux Regression & Grading ----
    const OlsResult co2_ols = compute_centered_ols(t_fit.data(), co2_fit.data(), n);
    bool hmr_sel = false;
    const double co2_hmr_slope = compute_hmr_initial_slope(t_fit.data(), co2_fit.data(), n, co2_ols.slope, hmr_sel);
    if (hmr_sel) out.qa_flags |= FLUX_QA_HMR_NONLINEAR;

    out.fco2_lin_umol_m2_s = molar_factor * co2_ols.slope;
    out.fco2_hmr_umol_m2_s = molar_factor * co2_hmr_slope;
    out.fco2_best_umol_m2_s = hmr_sel ? out.fco2_hmr_umol_m2_s : out.fco2_lin_umol_m2_s;
    out.fco2_mgc_m2_d = out.fco2_best_umol_m2_s * kUmolToMgCPerDay;
    out.fco2_r2 = co2_ols.r2;
    out.fco2_rmse_ppm = co2_ols.rmse;
    out.co2_delta_ppm = co2_ols.delta_y;

    const bool leak_or_thermal_fail =
        (out.qa_flags & (FLUX_QA_LID_BREACH | FLUX_QA_VENT_OVERPRESSURE | FLUX_QA_SEAL_LEAK_DROP | FLUX_QA_THERMAL_EXCURSION)) != 0U;
    const bool grade_a_env_ok = (out.t_delta_c <= 1.5 && cfg.collar_age_hr >= 24.0);

    if (leak_or_thermal_fail) {
        out.co2_grade = QaGrade::kRejectedLeak;
    } else if (std::fabs(out.co2_delta_ppm) < cfg.co2_mdf_ppm) {
        // Parkin et al. (2012) low-flux fairness rule: valid near-zero flux passes when RMSE is low;
        // still requires collar_age >= 24 h and |ΔT| <= 1.5 C for Grade A (otherwise Grade B)!
        if (out.fco2_rmse_ppm <= cfg.co2_sigma_ppm) {
            out.co2_grade = grade_a_env_ok ? QaGrade::kGradeANearZero : QaGrade::kGradeB;
        } else {
            out.co2_grade = QaGrade::kRejectedNoise;
        }
    } else if (out.fco2_r2 >= 0.95 && grade_a_env_ok) {
        out.co2_grade = QaGrade::kGradeA;
    } else if (out.fco2_r2 >= 0.85) {
        out.co2_grade = QaGrade::kGradeB;
    } else {
        out.co2_grade = QaGrade::kRejectedNoise;
    }

    // ---- Optional CH4 Ebullition + Diffusion Partitioning & Priority-1 Humidity-Confound Gate ----
    if (n_ch4 == n) {
        const FluxSample& sf0 = raw[first_fit_idx];
        const FluxSample& sf1 = raw[last_fit_idx];
        const bool hum_conf = (rh_max > 97.0) || (min_dew_spread < 0.8) ||
                              (std::fabs(sf1.x_h2o - sf0.x_h2o) > 0.015) ||
                              is_tgs_humidity_confounded(
                                  sf0.tgs_rs_ohm, sf1.tgs_rs_ohm, sf0.x_h2o, sf1.x_h2o,
                                  sf0.temp_c, sf1.temp_c, cfg.tgs_cal, cfg.k_conf);

        // Mass-conserving total CH4 flux from 3-pt start/end means centered at t[1] and t[n - 2]
        const double ch4_start = (ch4_fit[0] + ch4_fit[1] + ch4_fit[2]) / 3.0;
        const double ch4_end = (ch4_fit[n - 3] + ch4_fit[n - 2] + ch4_fit[n - 1]) / 3.0;
        out.ch4_delta_ppm = ch4_end - ch4_start;
        const double ch4_t_eff = t_fit[n - 2U] - t_fit[1];
        const double ch4_total_slope = (ch4_t_eff > 1.0) ? (out.ch4_delta_ppm / ch4_t_eff) : 0.0;
        const OlsResult ch4_ols = compute_centered_ols(t_fit.data(), ch4_fit.data(), n);
        out.ch4_r2_lin = ch4_ols.r2;

        // Verified persistent 15-second step-jump ebullition detector
        // Requires simultaneous step-window |Δx_v| < 0.002 and |ΔP| < 2.0 Pa so vapor/pressure artifacts never mimic bubbles!
        std::array<double, kMaxClosureSamples> d15{};
        std::size_t nd = 0U;
        double max_persistent_step = 0.0;
        for (std::size_t i = 0; i + 5 < n; ++i) {
            const double jump = ch4_fit[i + 3] - ch4_fit[i];
            d15[nd++] = jump;
            const double post_mean = (ch4_fit[i + 3] + ch4_fit[i + 4] + ch4_fit[i + 5]) / 3.0;
            const double pre_mean  = (i >= 2U) ? ((ch4_fit[i - 2] + ch4_fit[i - 1] + ch4_fit[i]) / 3.0) : ch4_fit[i];
            const double step_dxv  = std::fabs(xv_fit[i + 3] - xv_fit[i]);
            const double step_dp   = std::fabs(p_fit[i + 3] - p_fit[i]);
            if (jump > 0.0 && (post_mean - pre_mean) > 0.6 * jump &&
                step_dxv < 0.002 && step_dp < 2.0 && jump > max_persistent_step) {
                max_persistent_step = jump;
            }
        }
        double mad15 = 0.0;
        if (nd >= 4U) {
            std::array<double, kMaxClosureSamples> s = d15;
            std::sort(s.begin(), s.begin() + static_cast<std::ptrdiff_t>(nd));
            const double med = s[nd / 2U];
            for (std::size_t i = 0; i < nd; ++i) s[i] = std::fabs(d15[i] - med);
            std::sort(s.begin(), s.begin() + static_cast<std::ptrdiff_t>(nd));
            mad15 = 1.4826 * s[nd / 2U];
        }
        out.ch4_max_step_ppm = max_persistent_step;

        const double diff_slope = std::max(0.0, compute_theil_sen_slope(t_fit.data(), ch4_fit.data(), n));
        out.fch4_total_mgc_m2_d = molar_factor * ch4_total_slope * kUmolToMgCPerDay;
        out.fch4_diff_mgc_m2_d  = std::min(out.fch4_total_mgc_m2_d, molar_factor * diff_slope * kUmolToMgCPerDay);
        out.fch4_ebull_mgc_m2_d = std::max(0.0, out.fch4_total_mgc_m2_d - out.fch4_diff_mgc_m2_d);

        // Verified persistent step-jump ONLY (no low-R^2 catch-all that swallows noisy drift!)
        const bool is_ebull = (max_persistent_step > std::max(5.0, 6.0 * mad15));

        if (hum_conf) {
            // Priority 1: NEVER bypassed by ebullition or low-R^2 drift!
            out.qa_flags |= FLUX_QA_HUMIDITY_CONFOUND;
            out.ch4_grade = QaGrade::kRejectedHumidityConfound;
            out.ch4_regime = Ch4Regime::kConfounded;
        } else if (leak_or_thermal_fail) {
            out.ch4_grade = QaGrade::kRejectedLeak;
        } else if (is_ebull) {
            out.qa_flags |= FLUX_QA_EBULLITION;
            out.ch4_grade = QaGrade::kEbullitionEvent;
            out.ch4_regime = (out.fch4_diff_mgc_m2_d > 0.25 * out.fch4_total_mgc_m2_d)
                                 ? Ch4Regime::kMixed
                                 : Ch4Regime::kEbullitive;
        } else if (std::fabs(out.ch4_delta_ppm) < cfg.ch4_mdf_ppm) {
            if (ch4_ols.rmse <= cfg.ch4_sigma_ppm) {
                out.ch4_grade = grade_a_env_ok ? QaGrade::kGradeANearZero : QaGrade::kGradeB;
            } else {
                out.ch4_grade = QaGrade::kRejectedNoise;
            }
            out.ch4_regime = Ch4Regime::kBelowMdf;
        } else if (out.ch4_r2_lin >= 0.95 && grade_a_env_ok) {
            out.ch4_grade = QaGrade::kGradeA;
            out.ch4_regime = Ch4Regime::kDiffusive;
        } else if (out.ch4_r2_lin >= 0.85) {
            out.ch4_grade = QaGrade::kGradeB;
            out.ch4_regime = Ch4Regime::kDiffusive;
        } else {
            out.ch4_grade = QaGrade::kRejectedNoise;
        }
    }

    return out;
}

}  // namespace gaia_flux
