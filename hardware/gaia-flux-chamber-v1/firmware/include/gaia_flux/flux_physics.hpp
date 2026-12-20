#pragma once
// =============================================================================
// GAIA Open Flux Chamber v1 — Pure C++17 Vented-Chamber WPL Physics & MOX Math
// License: MIT
// Exact 1-to-1 alignment with:
//   - hardware/gaia-flux-chamber-v1/FLUX_PHYSICS_AND_CALIBRATION.md
//   - formal_verification/GaiaFormal/FluxChamber_Physics.lean
// =============================================================================

#include <algorithm>
#include <cmath>
#include <cstdint>

namespace gaia_flux {

// Exact 2019 SI gas constant & IUPAC molar conversion constants
constexpr double kGasConstantR      = 8.314462618;   // J / (mol K)
constexpr double kUmolToMgCPerDay   = 1037.7504;     // 12.011 * 86.4
constexpr double kUmolToGCo2PerDay  = 3.8024208;     // 44.0095 * 0.0864
constexpr double kUmolToMgCh4PerDay = 1386.072;      // 16.0425 * 86.4

// WMO CIMO-8 / Sonntag (1990) Magnus-Tetens constants over liquid water
constexpr double kMagnusA = 6.112;
constexpr double kMagnusB = 17.62;
constexpr double kMagnusC = 243.12;

// Tier-2 TGS2611-E00 2:1 ratiometric divider (4 x 4.99 kOhm 0.1%)
constexpr double kTgsLoadOhm = 9980.0;

inline double saturation_vapor_pressure_hpa(double temp_c) noexcept {
    if (temp_c <= -kMagnusC + 1.0) return 0.0;
    return kMagnusA * std::exp((kMagnusB * temp_c) / (temp_c + kMagnusC));
}

inline double vapor_pressure_hpa(double temp_c, double rh_pct) noexcept {
    const double rh = std::clamp(rh_pct, 0.0, 100.0);
    return (rh / 100.0) * saturation_vapor_pressure_hpa(temp_c);
}

inline double water_vapor_mole_fraction(double temp_c, double rh_pct, double press_pa) noexcept {
    if (press_pa < 50000.0 || press_pa > 110000.0) return 0.0;
    const double ev_pa = vapor_pressure_hpa(temp_c, rh_pct) * 100.0;
    return ev_pa / press_pa;
}

inline double dry_air_mole_fraction(double c_wet_ppm, double x_h2o) noexcept {
    const double denom = 1.0 - x_h2o;
    if (denom <= 0.5) return c_wet_ppm;
    return c_wet_ppm / denom;
}

inline double dew_point_c(double temp_c, double rh_pct) noexcept {
    const double rh_safe = std::clamp(rh_pct, 1e-3, 100.0);
    const double gamma = std::log(rh_safe / 100.0) + (kMagnusB * temp_c) / (temp_c + kMagnusC);
    const double denom = kMagnusB - gamma;
    if (denom <= 1e-9) return temp_c;
    return (kMagnusC * gamma) / denom;
}

/// Exact vented-chamber WPL conversion factor [mol_dry / m^2]:
///   F [umol m^-2 s^-1] = dry_air_molar_factor * (dx_dry / dt [ppm/s])
inline double dry_air_molar_factor(
    double press_pa,
    double temp_c,
    double x_h2o,
    double volume_m3,
    double area_m2) noexcept {
    const double temp_k = temp_c + 273.15;
    if (!(press_pa > 0.0) || !(temp_k > 150.0) || !(volume_m3 > 0.0) || !(area_m2 > 0.0)) return 0.0;
    const double dry_frac = std::clamp(1.0 - x_h2o, 0.5, 1.0);
    return (press_pa * dry_frac * volume_m3) / (kGasConstantR * temp_k * area_m2);
}

struct TgsCalibration {
    double r0_ref_ohm = 30000.0;
    double alpha_h2o  = 12.0;
    double alpha_t    = 0.0025;
    double beta       = 0.45;
    double m_ref_ppm  = 1.95;
    double x_ref      = 0.015;
    double t_ref_c    = 20.0;
};

struct TgsSample {
    double rs_ohm;
    double ch4_dry_ppm;
    bool valid;
    bool heater_fault;
};

/// Exact ratiometric 2:1 TGS2611 inversion + exponential humidity/temperature compensation
/// + dry-air dilution conversion.
inline TgsSample invert_tgs2611_chamber(
    double v0_v,
    double v1_v,
    double temp_c,
    double x_h2o,
    const TgsCalibration& cal) noexcept {
    TgsSample out{0.0, 0.0, false, false};
    const double vc = 2.0 * v1_v;
    out.heater_fault = (vc < 4.80 || vc > 5.20);
    if (v1_v <= 0.1 || v0_v <= 0.02 * v1_v || v0_v >= 0.98 * v1_v) return out;
    out.rs_ohm = kTgsLoadOhm * ((v1_v / v0_v) - 1.0);
    if (!(out.rs_ohm > 0.0) || !(cal.beta > 0.05) || !(cal.r0_ref_ohm > 0.0)) return out;
    const double r0 = cal.r0_ref_ohm *
                      std::exp(-cal.alpha_h2o * (x_h2o - cal.x_ref) - cal.alpha_t * (temp_c - cal.t_ref_c));
    const double m_wet = cal.m_ref_ppm * std::pow(out.rs_ohm / r0, -1.0 / cal.beta);
    out.ch4_dry_ppm = dry_air_mole_fraction(m_wet, x_h2o);
    out.valid = std::isfinite(out.ch4_dry_ppm) && !out.heater_fault;
    return out;
}

/// TGS2611 log-derivative humidity-confound guard (Section 4 of FLUX_PHYSICS_AND_CALIBRATION.md).
inline bool is_tgs_humidity_confounded(
    double rs_start,
    double rs_end,
    double xv_start,
    double xv_end,
    double t_start,
    double t_end,
    const TgsCalibration& cal,
    double k_conf = 1.0) noexcept {
    if (!(rs_start > 0.0) || !(rs_end > 0.0)) return true;
    const double dxv = xv_end - xv_start;
    const double dt  = t_end - t_start;
    if (std::fabs(dxv) > 0.015) return true;
    const double s_ch4 = std::fabs(std::log(rs_end / rs_start) + cal.alpha_h2o * dxv + cal.alpha_t * dt);
    const double h_conf = cal.alpha_h2o * std::fabs(dxv) + cal.alpha_t * std::fabs(dt);
    return s_ch4 < (k_conf * h_conf);
}

}  // namespace gaia_flux
