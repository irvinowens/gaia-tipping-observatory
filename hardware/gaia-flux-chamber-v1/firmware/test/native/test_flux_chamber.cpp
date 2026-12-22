// =============================================================================
// GAIA Open Flux Chamber v1 — Native Host C++17 Unit Test Suite
// Compile & run:
//   g++ -std=c++17 -Wall -Wextra -Werror -Werror=date-time -O2
//       -fsanitize=address,undefined -Iinclude test/native/test_flux_chamber.cpp
//       -o /tmp/test_flux_chamber && /tmp/test_flux_chamber
// =============================================================================

#include <cassert>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <vector>

#include "gaia_flux/ble_telemetry.hpp"
#include "gaia_flux/chamber_fsm.hpp"
#include "gaia_flux/cosore_csv.hpp"
#include "gaia_flux/flux_physics.hpp"
#include "gaia_flux/flux_regression.hpp"

using namespace gaia_flux;

static bool approx(double a, double b, double tol) { return std::fabs(a - b) <= tol; }

static void test_ols_drift_cancellation_and_wpl_physics() {
    // Exact IUPAC multipliers (matching Lean Theorem F1.2)
    assert(approx(kUmolToMgCPerDay, 12.011 * 86.4, 1e-9));
    assert(approx(kUmolToGCo2PerDay, 44.0095 * 0.0864, 1e-9));
    assert(approx(kUmolToMgCh4PerDay, 16.0425 * 86.4, 1e-9));

    // Prove +/- 40 ppm SCD41 static offset cancels identically in OLS slope (Lean Theorem F3.1!)
    double t[60], y1[60], y2[60];
    for (int i = 0; i < 60; ++i) {
        t[i] = i * 5.0;
        y1[i] = 430.0 + 0.15 * t[i];
        y2[i] = y1[i] + 47.5;  // +47.5 ppm sensor static offset!
    }
    const OlsResult r1 = compute_centered_ols(t, y1, 60);
    const OlsResult r2 = compute_centered_ols(t, y2, 60);
    assert(r1.valid && r2.valid);
    assert(approx(r1.slope, 0.15, 1e-12));
    assert(approx(r2.slope, r1.slope, 1e-12));
    assert(r1.r2 >= 0.999999 && r1.r2 <= 1.0);
}

static void test_clean_soil_co2_and_hmr_saturation() {
    ChamberConfig cfg{};
    cfg.deadband_s = 90.0;
    cfg.collar_age_hr = 48.0;

    // 1) Synthetic watered soil linear CO2 efflux (+0.25 ppm/s ~ +2.0 umol m^-2 s^-1)
    //    with an isolated single-sample acoustic spike (+120 ppm) that Hampel MUST trim!
    std::vector<FluxSample> samples;
    for (int i = 0; i < 96; ++i) {
        FluxSample s{};
        s.t_s = i * 5.0;
        s.temp_c = 20.0 + 0.002 * s.t_s;
        s.rh_pct = 65.0;
        s.press_pa = 101325.0;
        s.x_h2o = water_vapor_mole_fraction(s.temp_c, s.rh_pct, s.press_pa);
        s.co2_dry_ppm = 430.0 + 0.25 * s.t_s;
        if (i == 40) s.co2_dry_ppm += 120.0;  // Isolated acoustic spike!
        s.lid_closed = true;
        samples.push_back(s);
    }
    const FluxClosureSummary res = analyze_flux_closure(samples.data(), samples.size(), cfg);
    assert(res.co2_grade == QaGrade::kGradeA);
    assert((res.qa_flags & FLUX_QA_SPIKE_TRIMMED) != 0U);
    assert(res.fco2_r2 > 0.99);
    assert(res.fco2_lin_umol_m2_s > 1.8 && res.fco2_lin_umol_m2_s < 2.3);

    // 2) Synthetic compost concave HMR exponential saturation: C(t) = 2500 - 2000 * exp(-0.002 * t)
    //    True initial slope at deadband start t=90s: 0.002 * (2500 - C(90)) = 3.34 ppm/s
    std::vector<FluxSample> hmr_samples;
    for (int i = 0; i < 96; ++i) {
        FluxSample s{};
        s.t_s = i * 5.0;
        s.temp_c = 22.0;
        s.rh_pct = 75.0;
        s.press_pa = 101325.0;
        s.x_h2o = water_vapor_mole_fraction(s.temp_c, s.rh_pct, s.press_pa);
        s.co2_dry_ppm = 2500.0 - 2000.0 * std::exp(-0.002 * s.t_s);
        s.lid_closed = true;
        hmr_samples.push_back(s);
    }
    const FluxClosureSummary hmr_res = analyze_flux_closure(hmr_samples.data(), hmr_samples.size(), cfg);
    assert((hmr_res.qa_flags & FLUX_QA_HMR_NONLINEAR) != 0U);
    assert(hmr_res.fco2_hmr_umol_m2_s > 1.25 * hmr_res.fco2_lin_umol_m2_s);
}

static void test_ebullition_partition_and_near_zero_and_confound() {
    ChamberConfig cfg{};
    cfg.deadband_s = 90.0;
    cfg.collar_age_hr = 72.0;

    // 1) Wetland CH4 ebullition burst (+35 ppm step jump mid-closure) while CO2 stays smooth!
    std::vector<FluxSample> wet;
    for (int i = 0; i < 100; ++i) {
        FluxSample s{};
        s.t_s = i * 5.0;
        s.temp_c = 18.0;
        s.rh_pct = 82.0;
        s.press_pa = 101325.0;
        s.x_h2o = water_vapor_mole_fraction(s.temp_c, s.rh_pct, s.press_pa);
        s.co2_dry_ppm = 440.0 + 0.18 * s.t_s;
        // Steady diffusive CH4 (+0.01 ppm/s) + sudden +35 ppm bubble at i = 55!
        s.ch4_dry_ppm = 2.0 + 0.01 * s.t_s + ((i >= 55) ? 35.0 : 0.0);
        s.tgs_rs_ohm = 30000.0 * std::pow(s.ch4_dry_ppm / 1.95, -0.45);
        s.ch4_valid = true;
        s.lid_closed = true;
        wet.push_back(s);
    }
    const FluxClosureSummary wres = analyze_flux_closure(wet.data(), wet.size(), cfg);
    assert(wres.co2_grade == QaGrade::kGradeA);
    assert(wres.ch4_grade == QaGrade::kEbullitionEvent);
    assert((wres.qa_flags & FLUX_QA_EBULLITION) != 0U);
    assert(wres.fch4_ebull_mgc_m2_d > 0.5 * wres.fch4_total_mgc_m2_d);
    assert(approx(wres.fch4_diff_mgc_m2_d + wres.fch4_ebull_mgc_m2_d, wres.fch4_total_mgc_m2_d, 1e-6));

    // 2) Parkin et al. (2012) valid near-zero CO2 flux -> GRADE_A_NEAR_ZERO (NOT rejected!)
    std::vector<FluxSample> zero_flux;
    for (int i = 0; i < 80; ++i) {
        FluxSample s{};
        s.t_s = i * 5.0;
        s.temp_c = 15.0;
        s.rh_pct = 60.0;
        s.press_pa = 101325.0;
        s.x_h2o = water_vapor_mole_fraction(s.temp_c, s.rh_pct, s.press_pa);
        s.co2_dry_ppm = 428.0 + ((i % 2 == 0) ? 1.5 : -1.5);
        s.lid_closed = true;
        zero_flux.push_back(s);
    }
    const FluxClosureSummary zres = analyze_flux_closure(zero_flux.data(), zero_flux.size(), cfg);
    assert(zres.co2_grade == QaGrade::kGradeANearZero);

    // 3) Sterile wet sand: rising humidity (60% -> 98% RH) faking TGS2611 drop -> REJECTED_HUMIDITY_CONFOUND!
    std::vector<FluxSample> sterile;
    for (int i = 0; i < 80; ++i) {
        FluxSample s{};
        s.t_s = i * 5.0;
        s.temp_c = 25.0;
        s.rh_pct = 60.0 + 0.48 * i;  // climbs to 98% RH!
        s.press_pa = 101325.0;
        s.x_h2o = water_vapor_mole_fraction(s.temp_c, s.rh_pct, s.press_pa);
        s.co2_dry_ppm = 430.0 + 0.15 * s.t_s;
        s.tgs_rs_ohm = 30000.0 * std::exp(-12.0 * (s.x_h2o - 0.015));  // PURE humidity response, ZERO CH4!
        s.ch4_dry_ppm = 1.95;
        s.ch4_valid = true;
        s.lid_closed = true;
        sterile.push_back(s);
    }
    const FluxClosureSummary sres = analyze_flux_closure(sterile.data(), sterile.size(), cfg);
    assert(sres.ch4_grade == QaGrade::kRejectedHumidityConfound);
    assert((sres.qa_flags & FLUX_QA_HUMIDITY_CONFOUND) != 0U);

    // 4) Condensing 99% RH + noisy low-R^2 +4 ppm CH4 MUST fail Priority-1 REJECTED_HUMIDITY_CONFOUND (NOT EBULLITION_EVENT!)
    std::vector<FluxSample> cond_ch4;
    for (int i = 0; i < 80; ++i) {
        FluxSample s{};
        s.t_s = i * 5.0;
        s.temp_c = 22.0;
        s.rh_pct = 99.0;
        s.press_pa = 101325.0;
        s.x_h2o = water_vapor_mole_fraction(s.temp_c, s.rh_pct, s.press_pa);
        s.co2_dry_ppm = 430.0 + 0.15 * s.t_s;
        s.ch4_dry_ppm = 2.0 + 0.012 * s.t_s + ((i % 3 == 0) ? 2.5 : -2.0);
        s.tgs_rs_ohm = 30000.0 * std::pow(std::max(0.5, s.ch4_dry_ppm) / 1.95, -0.45);
        s.ch4_valid = true;
        s.lid_closed = true;
        cond_ch4.push_back(s);
    }
    const FluxClosureSummary cres = analyze_flux_closure(cond_ch4.data(), cond_ch4.size(), cfg);
    assert(cres.ch4_grade == QaGrade::kRejectedHumidityConfound);

    // 5) Dry low-R^2 +4 ppm CH4 noise with NO persistent step MUST land in REJECTED_NOISE (NOT EBULLITION_EVENT!)
    std::vector<FluxSample> noisy_ch4;
    for (int i = 0; i < 80; ++i) {
        FluxSample s{};
        s.t_s = i * 5.0;
        s.temp_c = 20.0;
        s.rh_pct = 55.0;
        s.press_pa = 101325.0;
        s.x_h2o = water_vapor_mole_fraction(s.temp_c, s.rh_pct, s.press_pa);
        s.co2_dry_ppm = 430.0 + 0.15 * s.t_s;
        // Oscillating noise (+4.5 ppm overall delta, low R^2, no persistent >5 ppm step)
        const double wave = ((i % 4 == 0) ? 2.2 : ((i % 4 == 2) ? -2.2 : 0.0));
        s.ch4_dry_ppm = 2.0 + 0.015 * s.t_s + wave;
        s.tgs_rs_ohm = 30000.0 * std::pow(std::max(0.5, s.ch4_dry_ppm) / 1.95, -0.45);
        s.ch4_valid = true;
        s.lid_closed = true;
        noisy_ch4.push_back(s);
    }
    const FluxClosureSummary nres = analyze_flux_closure(noisy_ch4.data(), noisy_ch4.size(), cfg);
    assert(nres.ch4_grade == QaGrade::kRejectedNoise);

    // 6) Sustained >3 Pa vent overpressure, >40 ppm CO2 drop, and >2.5 C thermal excursion -> REJECTED_LEAK
    {
        std::vector<FluxSample> overp = zero_flux;
        for (int i = 25; i < 40; ++i) overp[i].press_pa = 101332.0;  // +7 Pa > 3 Pa for 75 s
        const FluxClosureSummary r = analyze_flux_closure(overp.data(), overp.size(), cfg);
        assert(r.co2_grade == QaGrade::kRejectedLeak);
        assert((r.qa_flags & FLUX_QA_VENT_OVERPRESSURE) != 0U);
    }
    {
        std::vector<FluxSample> leak = zero_flux;
        for (int i = 20; i < 50; ++i) leak[i].co2_dry_ppm = 520.0;
        for (int i = 50; i < 80; ++i) leak[i].co2_dry_ppm = 450.0;  // persistent -70 ppm drop!
        const FluxClosureSummary r = analyze_flux_closure(leak.data(), leak.size(), cfg);
        assert(r.co2_grade == QaGrade::kRejectedLeak);
        assert((r.qa_flags & FLUX_QA_SEAL_LEAK_DROP) != 0U);
    }
    {
        std::vector<FluxSample> hot = zero_flux;
        for (int i = 0; i < 80; ++i) hot[i].temp_c = 15.0 + 0.05 * i;  // +3.0 C post-deadband > 2.5 C!
        const FluxClosureSummary r = analyze_flux_closure(hot.data(), hot.size(), cfg);
        assert(r.co2_grade == QaGrade::kRejectedLeak);
        assert((r.qa_flags & FLUX_QA_THERMAL_EXCURSION) != 0U);
    }

    // 7) Fresh collar (<24 h) downgrades valid near-zero flux from GRADE_A_NEAR_ZERO -> GRADE_B!
    {
        ChamberConfig fresh_cfg = cfg;
        fresh_cfg.collar_age_hr = 6.0;
        const FluxClosureSummary r = analyze_flux_closure(zero_flux.data(), zero_flux.size(), fresh_cfg);
        assert(r.co2_grade == QaGrade::kGradeB);
        assert((r.qa_flags & FLUX_QA_COLLAR_SPINUP) != 0U);
    }

    // 8) COSORE CSV + Level-0 raw CSV + provenance & fork-SHA privacy redaction tests
    char csv[512];
    FirmwareProvenance off_prov{"official", "1.0.0", "65fe3d7", 0U, "a1b2c3d4e5f60718"};
    const std::size_t n_csv = format_cosore_summary_row(
        csv, sizeof(csv), "ALAMEDA_MARSH_01", "GAIA-Flux-01", 37.76, -122.24, "floating_water",
        cfg, 42U, "2026-12-20T03:00:00Z", wres, off_prov);
    assert(n_csv > 80U && std::strstr(csv, "EBULLITION_EVENT") != nullptr);
    assert(std::strstr(csv, ",official,1.0.0,65fe3d7,0,a1b2c3d4e5f60718") != nullptr);

    // Custom / dirty fork MUST redact public GitHub commit SHA -> "custom" AND force FLUX_QA_CUSTOM_FIRMWARE!
    char dirty_csv[512];
    FirmwareProvenance dirty_prov{"official", "1.0.0", "deadbeef1234", 1U, "1122334455667788"};
    const std::size_t n_dirty = format_cosore_summary_row(
        dirty_csv, sizeof(dirty_csv), "ALAMEDA_MARSH_01", "GAIA-Flux-01", 37.76, -122.24, "soil",
        cfg, 44U, "2026-12-20T03:30:00Z", wres, dirty_prov);
    assert(n_dirty > 80U);
    assert(std::strstr(dirty_csv, "deadbeef1234") == nullptr);  // Fork SHA redacted!
    assert(std::strstr(dirty_csv, ",custom,1.0.0,custom,1,1122334455667788") != nullptr);
    assert(std::strstr(dirty_csv, "0x20") != nullptr);  // FLUX_QA_CUSTOM_FIRMWARE (1 << 13 = 0x2000) forced!

    // Malicious spreadsheet formula & delimiter injection MUST be replaced by safe fallback tokens!
    char safe_csv[512];
    const std::size_t n_safe = format_cosore_summary_row(
        safe_csv, sizeof(safe_csv), "=CMD|' /C calc'!A0", "bad,node\n", 37.76, -122.24, "@evil",
        cfg, 43U, "bad_ts", wres, "+1.0");
    assert(n_safe > 80U);
    assert(std::strstr(safe_csv, "=CMD") == nullptr);
    assert(std::strstr(safe_csv, "GAIA_SITE,GAIA_FC") != nullptr);

    // Level-0 raw CSV must emit un-transformed co2_wet_ppm, tgs_v0_v, and tgs_v1_v!
    FluxSample raw_s = wet[20];
    raw_s.co2_wet_ppm = 450.25;
    raw_s.tgs_v0_v = 0.62500;
    raw_s.tgs_v1_v = 2.50000;
    char raw_csv[256];
    assert(format_raw_sample_csv(raw_csv, sizeof(raw_csv), raw_s) > 40U);
    assert(std::strstr(raw_csv, "450.25") != nullptr);
    assert(std::strstr(raw_csv, "0.62500,2.50000") != nullptr);
}

static void test_fsm_failsafes_and_fan_acoustic_fallback() {
    // 1) Boot recovery: brownout left lid closed -> FSM immediately drives servo open!
    FsmTiming tm{10U, 5U, 4U, 10U, 30U, 3U};
    ChamberFsm fsm(tm);
    FsmOutputs o = fsm.tick(FsmInputs{0, true, 430.0, 20.0, 20.0});
    assert(o.servo_mosfet_on && o.command_open_lid);
    // Lid finishes opening -> MOSFET immediately OFF -> enters IDLE_OPEN
    o = fsm.tick(FsmInputs{2, false, 430.0, 20.0, 20.0});
    assert(!o.servo_mosfet_on && fsm.state() == ChamberState::kIdleOpen);

    // 2) Full cycle -> Twig jam during closing triggers hard 4.0 s stall cutoff AND STILL drives OPEN >= 3 s
    //    (so the 2.5 s smooth stepped servo open ramp reaches the 110-deg gravity backstop!)
    fsm.tick(FsmInputs{12, false, 430.0, 20.0, 20.0});  // -> PRE_FLUSH
    fsm.tick(FsmInputs{17, false, 430.0, 20.0, 20.0});  // -> CLOSING
    o = fsm.tick(FsmInputs{19, false, 430.0, 20.0, 20.0});
    assert(o.servo_mosfet_on && o.command_close_lid);
    o = fsm.tick(FsmInputs{22, false, 430.0, 20.0, 20.0});  // >= 4 s timeout -> jam abort!
    assert(!o.servo_mosfet_on && o.abort_reason == AbortReason::kLidJam);
    assert(fsm.state() == ChamberState::kOpeningAndLog);
    // Even though lid_closed_switch is FALSE (half-closed on twig), MUST still drive open for >= 3 s!
    o = fsm.tick(FsmInputs{23, false, 430.0, 20.0, 20.0});
    assert(o.servo_mosfet_on && o.command_open_lid && !o.commit_log_now);
    o = fsm.tick(FsmInputs{24, false, 430.0, 20.0, 20.0});
    assert(o.servo_mosfet_on && o.command_open_lid && !o.commit_log_now);
    o = fsm.tick(FsmInputs{25, false, 430.0, 20.0, 20.0});
    assert(!o.servo_mosfet_on && o.commit_log_now);

    // 3) Automated Fan-ON vs Fan-OFF acoustic noise self-test & exact stddev reporting
    const double quiet[5] = {425.0, 426.0, 425.5, 426.2, 425.8};
    const double noisy[5] = {425.0, 465.0, 405.0, 480.0, 412.0};
    assert(compute_sample_stddev(quiet, 5) < 1.0);
    assert(compute_sample_stddev(noisy, 5) > 25.0);
    assert(should_enable_quiet_interleave(quiet, 5, noisy, 5));
    assert(!should_enable_quiet_interleave(quiet, 5, quiet, 5));

    // 4) Exact dome-only + collar volume math (zero +27.4% double-counting!) & TGS2611 24 h warmup QA bit
    const double v_sch40_l = total_chamber_volume_m3(kDomeNetVolUs8Sch40L, 5.0, kCollarAreaUs8Sch40M2) * 1000.0;
    const double v_sdr35_l = total_chamber_volume_m3(kDomeNetVolUs8Sdr35L, 5.0, kCollarAreaUs8Sdr35M2) * 1000.0;
    const double v_eu200_l = total_chamber_volume_m3(kDomeNetVolEuDn200L,  5.0, kCollarAreaEuDn200M2)  * 1000.0;
    assert(v_sch40_l >= 5.4 && v_sch40_l <= 5.6);
    assert(approx(v_sch40_l, 5.5065, 0.002));
    assert(v_sdr35_l >= 5.4 && v_sdr35_l <= 5.6);
    assert(approx(v_eu200_l, 4.7916, 0.002));
    assert(FLUX_QA_TGS_WARMUP == (1U << 14));
    assert(kTgsWarmupSec == 86400ULL);
}

static void test_ble_50_ext_adv_and_readonly_gatt() {
    using namespace gaia_flux::ble;

    ChamberConfig cfg{};
    cfg.volume_m3 = 0.0063;
    cfg.area_m2 = 0.0314159;
    cfg.collar_age_hr = 48.0;
    FluxClosureSummary sum{};
    sum.closure_dur_s = 540.0;
    sum.n_fit_samples = 96U;
    sum.co2_delta_ppm = 142.5;
    sum.t_delta_c = 0.65;
    sum.fco2_lin_umol_m2_s = 4.1234;
    sum.fco2_hmr_umol_m2_s = 4.5678;
    sum.fco2_r2 = 0.9942;
    sum.fco2_rmse_ppm = 1.85;
    sum.fch4_diff_mgc_m2_d = 42.50;
    sum.fch4_ebull_mgc_m2_d = 128.75;
    sum.t_mean_c = 19.85;
    sum.rh_mean_pct = 84.20;
    sum.p_mean_pa = 101325.0;
    sum.co2_grade = QaGrade::kGradeA;
    sum.ch4_grade = QaGrade::kEbullitionEvent;
    sum.ch4_regime = Ch4Regime::kEbullitive;
    sum.qa_flags = FLUX_QA_EBULLITION;

    // 1) Official clean build -> encodes exact 80 B frame with real git SHA prefix & SLSA flag
    const BleFluxAdvFrame off_f = build_adv_frame_from_summary(
        0xA1B2C3D4U, 42U, 12U, 4U, 1797724800LL, cfg, sum,
        1U /*wetland*/, 12850U, "official", 0U, "65fe3d7a", "1122334455667788", true, true);
    uint8_t wire[kAdvFrameBytes]{};
    assert(encode_ble_flux_adv_frame(off_f, wire, sizeof(wire)) == kAdvFrameBytes);

    BleFluxAdvFrame dec{};
    assert(decode_ble_flux_adv_frame(wire, sizeof(wire), dec));
    assert(dec.node_uid == 0xA1B2C3D4U);
    assert(dec.fw_git_sha32 == 0x65FE3D7AU);
    assert(dec.fw_app_sha32 == 0x11223344U);
    assert(dec.latest_cycle_seq == 42U);
    assert(dec.backlog_count == 12U);
    assert(dec.raw_l0_chunks == 4U);
    assert(dec.ts_start_utc == 1797724800LL);
    assert(dec.fco2_lin_e4 == 41234);
    assert(dec.fco2_hmr_e4 == 45678);
    assert(dec.fch4_diff_e2 == 4250);
    assert(dec.fch4_ebull_e2 == 12875);
    assert((dec.prov_flags & kProvChannelMask) == kProvChannelOfficial);
    assert((dec.prov_flags & kProvSlsaRepro) != 0U);
    assert((dec.qa_flags & FLUX_QA_CUSTOM_FIRMWARE) == 0U);

    // 2) Single-bit corruption MUST fail IEEE CRC-32 check!
    uint8_t corrupt[kAdvFrameBytes];
    std::memcpy(corrupt, wire, sizeof(wire));
    corrupt[40] ^= 0x01U;
    assert(!decode_ble_flux_adv_frame(corrupt, sizeof(corrupt), dec));

    // 3) Custom / dirty fork MUST redact fw_git_sha32 -> 0 AND force FLUX_QA_CUSTOM_FIRMWARE!
    const BleFluxAdvFrame custom_f = build_adv_frame_from_summary(
        0xA1B2C3D4U, 43U, 13U, 4U, 1797726600LL, cfg, sum,
        0U, 12800U, "official", 1U /*dirty!*/, "deadbeef", "99aabbccddeeff00", true, true);
    uint8_t custom_wire[kAdvFrameBytes]{};
    assert(encode_ble_flux_adv_frame(custom_f, custom_wire, sizeof(custom_wire)) == kAdvFrameBytes);
    BleFluxAdvFrame custom_dec{};
    assert(decode_ble_flux_adv_frame(custom_wire, sizeof(custom_wire), custom_dec));
    assert(custom_dec.fw_git_sha32 == 0U);  // Fork SHA redacted!
    assert(custom_dec.fw_app_sha32 == 0U);  // Custom ELF hash redacted!
    assert((custom_dec.prov_flags & kProvChannelMask) == kProvChannelCustom);
    assert((custom_dec.prov_flags & kProvFwDirty) != 0U);
    assert((custom_dec.qa_flags & FLUX_QA_CUSTOM_FIRMWARE) != 0U);

    // 4) Full 115-byte BLE 5.0 Extended Adv PDU framing check (single unchained AUX_ADV_IND!)
    uint8_t ext_pdu[kExtAdvPduBytes]{};
    assert(build_ext_adv_pdu(off_f, ext_pdu, sizeof(ext_pdu)) == kExtAdvPduBytes);
    assert(ext_pdu[0] == 0x02U && ext_pdu[1] == 0x01U && ext_pdu[2] == 0x06U);
    assert(ext_pdu[4] == 0x09U && std::memcmp(ext_pdu + 5, "GAIA-FC-C3D4", 12U) == 0);
    assert(ext_pdu[18] == 0x21U);  // AD Type 0x21 128-bit Service Data
    assert(decode_ble_flux_adv_frame(ext_pdu + 35, kAdvFrameBytes, dec));

    // 5) 20-byte Legacy BLE 4.2 Beacon check (CRC-16-CCITT)
    uint8_t leg[kLegacyBeaconBytes]{};
    assert(encode_ble_legacy_beacon(off_f, leg, sizeof(leg)) == kLegacyBeaconBytes);
    BleLegacyBeacon ldec{};
    assert(decode_ble_legacy_beacon(leg, sizeof(leg), ldec));
    assert(ldec.node_uid == 0xA1B2C3D4U && ldec.latest_cycle_seq == 42U && ldec.fco2_lin_e2 == 412);
    leg[10] ^= 0x80U;
    assert(!decode_ble_legacy_beacon(leg, sizeof(leg), ldec));

    // 6) Read-Only 48-Closure Summary Ring & Level-0 Raw Chunk Store + OOB Slice Guard
    SummaryRingStore ring;
    for (uint32_t s = 1U; s <= 10U; ++s) {
        BleFluxAdvFrame rf = off_f;
        rf.latest_cycle_seq = s;
        ring.push(rf);
    }
    assert(ring.count() == 10U && ring.active_page_count() == 2U);
    uint8_t p0[kSummaryPageMaxBytes]{};
    const std::size_t p0_len = ring.encode_page(0U, p0, sizeof(p0));
    assert(p0_len == 6U * kAdvFrameBytes + 4U);
    assert(crc32_ieee(p0, 6U * kAdvFrameBytes) == get_u32_le(p0 + 6U * kAdvFrameBytes));
    assert(decode_ble_flux_adv_frame(p0, kAdvFrameBytes, dec) && dec.latest_cycle_seq == 10U);  // newest first!

    std::vector<FluxSample> raw(100);
    for (std::size_t i = 0; i < raw.size(); ++i) {
        raw[i].t_s = 5.0 * static_cast<double>(i);
        raw[i].co2_wet_ppm = 420.0 + 1.5 * static_cast<double>(i);
        raw[i].temp_c = 20.1;
        raw[i].rh_pct = 82.0;
        raw[i].press_pa = 101325.0;
        raw[i].tgs_v0_v = 0.625;
        raw[i].tgs_v1_v = 2.500;
        raw[i].lid_closed = true;
        raw[i].ch4_valid = true;
    }
    RawL0ChunkStore raw_store;
    raw_store.capture(42U, raw.data(), raw.size());
    assert(raw_store.chunk_count() == 4U);  // ceil(100 / 31) = 4 chunks <= 508 B each
    std::size_t c0_len = 0U;
    const uint8_t* c0 = raw_store.chunk_data(0U, c0_len);
    assert(c0 != nullptr && c0_len == kRawL0ChunkMaxBytes);
    assert(get_u32_le(c0) == 42U && c0[4] == 0U && c0[5] == 4U);
    assert(crc32_ieee(c0, c0_len - 4U) == get_u32_le(c0 + c0_len - 4U));

    // Red Team Mandatory OOB ATT_READ_BLOB_REQ Slice Guard
    uint8_t slice[64]{};
    assert(copy_readonly_gatt_slice(c0, c0_len, static_cast<uint16_t>(c0_len), slice, sizeof(slice)) == 0U);
    assert(copy_readonly_gatt_slice(c0, c0_len, 65000U, slice, sizeof(slice)) == 0U);
    assert(copy_readonly_gatt_slice(c0, c0_len, static_cast<uint16_t>(c0_len - 10U), slice, sizeof(slice)) == 10U);
}

int main() {
    test_ols_drift_cancellation_and_wpl_physics();
    test_clean_soil_co2_and_hmr_saturation();
    test_ebullition_partition_and_near_zero_and_confound();
    test_fsm_failsafes_and_fan_acoustic_fallback();
    test_ble_50_ext_adv_and_readonly_gatt();
    std::printf("ALL GAIA FLUX CHAMBER v1 NATIVE C++17 TESTS PASSED!\n");
    return 0;
}
