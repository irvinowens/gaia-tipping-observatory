#pragma once
// =============================================================================
// GAIA Open GHG Ground Node v1 — Pure C++17 Latitude-Normalized Privacy Grid
// License: MIT
// Red Team Control P1: Prevents residential doxxing & high-latitude cell shrinkage.
// Exact 1-to-1 alignment with Lean 4 theorems `privacy_grid_snap_bound` and
// `latNormLonStep_bounds` in `Sensor_Physics_And_Cost.lean`.
// =============================================================================

#include <algorithm>
#include <cmath>
#include <cstdint>

namespace gaia {

constexpr double kDefaultPrivacyLatStepDeg = 0.02;  // ~2.22 km latitude cell
constexpr double kPi = 3.14159265358979323846;

struct SnappedCoordinates {
    double lat_deg;
    double lon_deg;
    double lat_step_deg;
    double lon_step_deg;
};

/// Nearest-grid coordinate snapper: Δ * floor(x / Δ + 0.5).
/// Lean 4 proves |snap_grid(Δ, x) - x| <= Δ / 2 for all Δ > 0.
inline double snap_grid(double step_deg, double value_deg) noexcept {
    if (!(step_deg > 0.0)) return value_deg;
    return step_deg * std::floor((value_deg / step_deg) + 0.5);
}

/// Latitude-normalized longitude grid spacing: Δ_lat / max(cos(lat_rad), 0.25).
/// Lean 4 proves for Δ_lat = 0.02 deg, Δ_lon ∈ [0.02°, 0.08°].
inline double lat_normalized_lon_step(double lat_deg, double lat_step_deg = kDefaultPrivacyLatStepDeg) noexcept {
    const double lat_rad = std::clamp(lat_deg, -90.0, 90.0) * (kPi / 180.0);
    const double cos_clamped = std::max(std::cos(lat_rad), 0.25);
    return lat_step_deg / cos_clamped;
}

/// Snaps (lat, lon) onto the latitude-normalized privacy grid, optionally adding a
/// ONE-TIME persisted hardware-TRNG jitter u_lat, u_lon ∈ [-0.35, +0.35] of the cell width
/// (never fresh per-upload random jitter, which averages back to exact home coordinates!).
inline SnappedCoordinates snap_privacy_coordinates(
    double raw_lat_deg,
    double raw_lon_deg,
    double lat_step_deg = kDefaultPrivacyLatStepDeg,
    double persisted_u_lat = 0.0,
    double persisted_u_lon = 0.0) noexcept {
    const double clamped_lat = std::clamp(raw_lat_deg, -90.0, 90.0);
    const double clamped_lon = std::clamp(raw_lon_deg, -180.0, 180.0);
    const double step_lat = std::clamp(lat_step_deg, 0.01, 0.25);
    const double step_lon = lat_normalized_lon_step(clamped_lat, step_lat);

    const double u_lat = std::clamp(persisted_u_lat, -0.35, 0.35);
    const double u_lon = std::clamp(persisted_u_lon, -0.35, 0.35);

    const double pub_lat = std::clamp(snap_grid(step_lat, clamped_lat) + u_lat * step_lat, -90.0, 90.0);
    double pub_lon = snap_grid(step_lon, clamped_lon) + u_lon * step_lon;
    if (pub_lon > 180.0) pub_lon -= 360.0;
    if (pub_lon < -180.0) pub_lon += 360.0;

    return SnappedCoordinates{pub_lat, pub_lon, step_lat, step_lon};
}

}  // namespace gaia
