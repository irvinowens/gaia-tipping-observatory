#pragma once
// =============================================================================
// GAIA Open GHG Ground Node v1 — Pure C++17 Atmospheric Physics & Tier-2 MOX
// License: MIT
// Exact 1-to-1 alignment with:
//   - hardware/gaia-node-v1/DESIGN_AND_BOM.md
//   - formal_verification/GaiaFormal/Sensor_Physics_And_Cost.lean
// =============================================================================

#include <algorithm>
#include <cmath>
#include <cstdint>

namespace gaia {

// WMO CIMO-8 / Sonntag (1990) Magnus-Tetens constants over liquid water
constexpr double kMagnusA = 6.112;   // hPa
constexpr double kMagnusB = 17.62;   // dimensionless
constexpr double kMagnusC = 243.12;  // deg C

// Certified operational envelope
constexpr double kTempMinC = -40.0;
constexpr double kTempMaxC = 60.0;
constexpr double kPressMinHpa = 500.0;
constexpr double kPressMaxHpa = 1100.0;
constexpr double kScd41MinRegHpa = 700.0;
constexpr double kScd41MaxRegHpa = 1200.0;

// Tier-2 TGS2611-E00 2:1 ratiometric divider constants (2 x 4.99 kOhm 0.1%)
constexpr double kTgsLoadResistorOhm = 9980.0;
constexpr double kTgsHeaterMinV = 4.80;
constexpr double kTgsHeaterMaxV = 5.20;

/// Saturation vapor pressure e_s(T) [hPa] via WMO CIMO-8 Magnus-Tetens.
inline double saturation_vapor_pressure_hpa(double temp_c) noexcept {
    if (temp_c <= -kMagnusC + 1.0) return 0.0;
    return kMagnusA * std::exp((kMagnusB * temp_c) / (temp_c + kMagnusC));
}

/// Actual water vapor partial pressure e_v(T, RH) [hPa].
inline double vapor_pressure_hpa(double temp_c, double rh_pct) noexcept {
    const double rh_clamped = std::clamp(rh_pct, 0.0, 100.0);
    return (rh_clamped / 100.0) * saturation_vapor_pressure_hpa(temp_c);
}

/// Water vapor mole fraction x_H2O = e_v / P [mol/mol].
inline double water_vapor_mole_fraction(double temp_c, double rh_pct, double press_hpa) noexcept {
    if (press_hpa < kPressMinHpa || press_hpa > kPressMaxHpa) return 0.0;
    return vapor_pressure_hpa(temp_c, rh_pct) / press_hpa;
}

/// Dry-air CO2 mole fraction xCO2 = c_wet / (1 - e_v / P) [ppm dry].
/// Returns c_wet unchanged if inputs fall outside the certified physical domain.
inline double dry_air_xco2_ppm(double co2_wet_ppm, double temp_c, double rh_pct, double press_hpa) noexcept {
    if (!(co2_wet_ppm > 0.0) || press_hpa < kPressMinHpa || press_hpa > kPressMaxHpa) {
        return co2_wet_ppm;
    }
    const double x_h2o = water_vapor_mole_fraction(temp_c, rh_pct, press_hpa);
    const double denom = 1.0 - x_h2o;
    if (denom <= 0.5) return co2_wet_ppm;  // Safety guard (Lean proves > 0.598 on certified envelope)
    return co2_wet_ppm / denom;
}

/// High-altitude residual ideal-gas pressure correction ONLY when P < 700 hPa
/// (for P in [700, 1100] hPa, SCD41 set_ambient_pressure handles pressure internally -> ZERO double compensation).
inline double high_altitude_residual_co2(double scd_co2_ppm, double press_hpa, bool& extrapolated_flag) noexcept {
    if (press_hpa >= kScd41MinRegHpa) {
        extrapolated_flag = false;
        return scd_co2_ppm;
    }
    if (press_hpa < kPressMinHpa) {
        extrapolated_flag = true;
        return scd_co2_ppm;
    }
    extrapolated_flag = true;
    return scd_co2_ppm * (kScd41MinRegHpa / press_hpa);
}

/// Clamped integer hPa register value for SCD41 command 0xE000 (set_ambient_pressure).
inline uint16_t scd41_pressure_register_hpa(double press_hpa) noexcept {
    const double clamped = std::clamp(press_hpa, kScd41MinRegHpa, kScd41MaxRegHpa);
    return static_cast<uint16_t>(std::llround(clamped));
}

/// Exact Magnus-Tetens dew-point temperature T_d(T, RH) [deg C].
inline double dew_point_c(double temp_c, double rh_pct) noexcept {
    const double rh_safe = std::clamp(rh_pct, 1e-3, 100.0);
    const double gamma = std::log(rh_safe / 100.0) + (kMagnusB * temp_c) / (temp_c + kMagnusC);
    const double denom = kMagnusB - gamma;
    if (denom <= 1e-9) return temp_c;
    return (kMagnusC * gamma) / denom;
}

/// Condensation risk predicate: (T - T_d < 1.5 C) OR (RH > 95%).
inline bool is_condensation_risk(double temp_c, double rh_pct) noexcept {
    if (rh_pct > 95.0) return true;
    const double td = dew_point_c(temp_c, rh_pct);
    return (temp_c - td) < 1.5;
}

/// Tier-2 TGS2611-E00 exact ratiometric resistance inversion:
///   V0 = AIN0 (middle of 2 x 4.99 kOhm load divider)
///   V1 = AIN1 (middle of 2 x 4.99 kOhm Vc/2 reference divider)
///   Rs = R_L * (V1 / V0 - 1), cancelling Vc drift and ADC gain identically.
struct Tgs2611Reading {
    double rs_ohm;
    double vc_est_v;
    double plume_proxy_index;  // Relative conductance proxy R0_ref / Rs (uncalibrated dimensionless index)
    bool heater_out_of_spec;
    bool open_fault;
    bool saturated;
    bool valid;
};

inline Tgs2611Reading compute_tgs2611_ratiometric(
    double v0_volt,
    double v1_volt,
    double temp_c,
    double rh_pct,
    double press_hpa,
    double r0_ref_ohm = 30000.0,
    double alpha_h2o = 12.0,
    double alpha_t = 0.0025) noexcept {
    Tgs2611Reading out{0.0, 2.0 * v1_volt, 0.0, false, false, false, false};
    if (v1_volt <= 0.1 || v0_volt <= 0.0) {
        out.open_fault = true;
        return out;
    }
    out.heater_out_of_spec = (out.vc_est_v < kTgsHeaterMinV || out.vc_est_v > kTgsHeaterMaxV);
    if (v0_volt <= 0.02 * v1_volt) {
        out.open_fault = true;
        return out;
    }
    if (v0_volt >= 0.98 * v1_volt) {
        out.saturated = true;
        return out;
    }
    out.rs_ohm = kTgsLoadResistorOhm * ((v1_volt / v0_volt) - 1.0);
    if (!(out.rs_ohm > 0.0)) {
        out.saturated = true;
        return out;
    }
    // Exponential humidity/temperature-compensated baseline R0(x_H2O, T)
    const double x_h2o = water_vapor_mole_fraction(temp_c, rh_pct, press_hpa);
    const double r0_comp = r0_ref_ohm * std::exp(-alpha_h2o * (x_h2o - 0.015) - alpha_t * (temp_c - 20.0));
    // Dimensionless plume enhancement proxy: >1.0 indicates lower resistance than clean-air baseline
    out.plume_proxy_index = (out.rs_ohm > 1.0) ? (r0_comp / out.rs_ohm) : 0.0;
    out.valid = true;
    return out;
}

}  // namespace gaia
