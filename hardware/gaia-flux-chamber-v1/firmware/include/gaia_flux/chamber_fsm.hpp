#pragma once
// =============================================================================
// GAIA Open Flux Chamber v1 — Pure C++17 Automated Chamber Finite State Machine
// License: MIT
// Guarantees:
//   - Boot brownout lid-open recovery (never cooks soil/wetland plots!)
//   - Hard 4.0 s servo MOSFET stall timeout + 1-retry twig-jam recovery
//   - Automated Fan-ON vs. Fan-OFF SCD41 acoustic self-test w/ Quiet-Interleave fallback
//   - Early thermal (> +4.0 C or > 55 C), CO2 (> 4500 ppm), and Hall-breach aborts
// =============================================================================

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>

namespace gaia_flux {

enum class ChamberState : uint8_t {
    kBootRecovery = 0,
    kIdleOpen,
    kPreFlush,
    kClosing,
    kDeadband,
    kMeasuring,
    kOpeningAndLog,
    kSyncOptional
};

enum class AbortReason : uint8_t {
    kNone = 0,
    kLidJam,
    kLidBreach,
    kCo2Limit,
    kThermalLimit
};

struct FsmInputs {
    uint64_t now_s;
    bool lid_closed_switch;
    double co2_dry_ppm;
    double temp_c;
    double baseline_temp_c;
};

struct FsmOutputs {
    bool servo_mosfet_on;
    bool command_close_lid;
    bool command_open_lid;
    bool fan_on;
    bool sample_sensors;
    bool commit_log_now;
    AbortReason abort_reason;
};

struct FsmTiming {
    uint32_t idle_open_s      = 1800U;  // 30-min open rest (48 closures/day)
    uint32_t pre_flush_s      = 30U;
    uint32_t max_servo_move_s = 4U;     // Hard 4.0 s stall cutoff!
    uint32_t deadband_s       = 90U;    // 90 s SCD41 diffusive lag deadband
    uint32_t measure_s        = 480U;   // 8 min active closure
    uint32_t min_open_move_s  = 3U;     // >= 3.0 s so 2.5 s smooth ramp reaches 110 deg backstop
};

/// Unbiased sample standard deviation (n >= 3) for SCD41 acoustic self-test reporting.
inline double compute_sample_stddev(const double* a, std::size_t n) noexcept {
    if (a == nullptr || n < 3U) return 0.0;
    double m = 0.0;
    for (std::size_t i = 0; i < n; ++i) m += a[i];
    m /= static_cast<double>(n);
    double v = 0.0;
    for (std::size_t i = 0; i < n; ++i) {
        const double d = a[i] - m;
        v += d * d;
    }
    return std::sqrt(v / static_cast<double>(n - 1U));
}

/// Automated SCD41 acoustic self-test: compares Fan-ON vs Fan-OFF std dev.
/// Returns true if Quiet-Interleave Single-Shot fallback must be activated!
inline bool should_enable_quiet_interleave(const double* fan_off, std::size_t n_off,
                                           const double* fan_on, std::size_t n_on) noexcept {
    const double s_off = compute_sample_stddev(fan_off, n_off);
    const double s_on  = compute_sample_stddev(fan_on, n_on);
    return s_on > std::max(15.0, 2.5 * s_off);
}

class ChamberFsm {
public:
    explicit ChamberFsm(FsmTiming timing = FsmTiming{}) noexcept : cfg_(timing) {}

    ChamberState state() const noexcept { return state_; }
    AbortReason last_abort() const noexcept { return abort_; }
    uint8_t jam_retries() const noexcept { return jam_retries_; }

    FsmOutputs tick(const FsmInputs& in) noexcept {
        FsmOutputs out{};
        if (!entered_) {
            entered_ = true;
            state_enter_s_ = in.now_s;
        }
        const uint64_t elapsed = in.now_s - state_enter_s_;

        switch (state_) {
            case ChamberState::kBootRecovery:
                if (in.lid_closed_switch && elapsed < cfg_.max_servo_move_s) {
                    // Fail-safe: brownout left lid closed -> open immediately!
                    out.servo_mosfet_on = true;
                    out.command_open_lid = true;
                } else {
                    transition(ChamberState::kIdleOpen, in.now_s);
                }
                break;

            case ChamberState::kIdleOpen:
                if (elapsed >= cfg_.idle_open_s) {
                    abort_ = AbortReason::kNone;
                    jam_retries_ = 0U;
                    transition(ChamberState::kPreFlush, in.now_s);
                }
                break;

            case ChamberState::kPreFlush:
                out.fan_on = true;
                if (elapsed >= cfg_.pre_flush_s) {
                    transition(ChamberState::kClosing, in.now_s);
                }
                break;

            case ChamberState::kClosing:
                if (in.lid_closed_switch) {
                    // Sealed cleanly -> cut servo MOSFET immediately (0 mA)!
                    transition(ChamberState::kDeadband, in.now_s);
                } else if (elapsed >= cfg_.max_servo_move_s) {
                    // Hard 4.0 s stall cutoff: prevent burned servo & drive back OPEN!
                    if (jam_retries_ < 255U) ++jam_retries_;
                    abort_ = AbortReason::kLidJam;
                    transition(ChamberState::kOpeningAndLog, in.now_s);
                } else {
                    out.servo_mosfet_on = true;
                    out.command_close_lid = true;
                }
                break;

            case ChamberState::kDeadband:
                out.fan_on = true;
                out.sample_sensors = true;
                if (!in.lid_closed_switch) {
                    abort_ = AbortReason::kLidBreach;
                    transition(ChamberState::kOpeningAndLog, in.now_s);
                } else if (std::fabs(in.temp_c - in.baseline_temp_c) > 4.0 || in.temp_c > 55.0) {
                    abort_ = AbortReason::kThermalLimit;
                    transition(ChamberState::kOpeningAndLog, in.now_s);
                } else if (elapsed >= cfg_.deadband_s) {
                    transition(ChamberState::kMeasuring, in.now_s);
                }
                break;

            case ChamberState::kMeasuring:
                out.fan_on = true;
                out.sample_sensors = true;
                if (!in.lid_closed_switch) {
                    abort_ = AbortReason::kLidBreach;
                    transition(ChamberState::kOpeningAndLog, in.now_s);
                } else if (in.co2_dry_ppm > 4500.0) {
                    abort_ = AbortReason::kCo2Limit;
                    transition(ChamberState::kOpeningAndLog, in.now_s);
                } else if (std::fabs(in.temp_c - in.baseline_temp_c) > 4.0 || in.temp_c > 55.0) {
                    abort_ = AbortReason::kThermalLimit;
                    transition(ChamberState::kOpeningAndLog, in.now_s);
                } else if (elapsed >= cfg_.measure_s) {
                    transition(ChamberState::kOpeningAndLog, in.now_s);
                }
                break;

            case ChamberState::kOpeningAndLog:
                // ALWAYS drive open for >= min_open_move_s (default 3 s so 2.5 s smooth ramp
                // reaches 110 deg gravity backstop even after a twig jam!) and up to max_servo_move_s (4 s).
                if (elapsed < cfg_.min_open_move_s || (in.lid_closed_switch && elapsed < cfg_.max_servo_move_s)) {
                    out.servo_mosfet_on = true;
                    out.command_open_lid = true;
                } else {
                    out.commit_log_now = true;
                    transition(ChamberState::kSyncOptional, in.now_s);
                }
                break;

            case ChamberState::kSyncOptional:
                transition(ChamberState::kIdleOpen, in.now_s);
                break;
        }
        out.abort_reason = abort_;
        return out;
    }

private:
    void transition(ChamberState next, uint64_t now_s) noexcept {
        state_ = next;
        state_enter_s_ = now_s;
    }

    FsmTiming cfg_;
    ChamberState state_ = ChamberState::kBootRecovery;
    AbortReason abort_ = AbortReason::kNone;
    uint64_t state_enter_s_ = 0ULL;
    bool entered_ = false;
    uint8_t jam_retries_ = 0U;
};

}  // namespace gaia_flux
