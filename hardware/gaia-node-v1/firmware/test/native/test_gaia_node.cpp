// =============================================================================
// GAIA Open GHG Ground Node v1 — Native Host C++17 Unit Test Suite
// Compile & run:
//   g++ -std=c++17 -Wall -Wextra -Werror -Werror=date-time -O2
//       -fsanitize=address,undefined -Iinclude test/native/test_gaia_node.cpp
//       -o /tmp/test_gaia_node && /tmp/test_gaia_node
// =============================================================================

#include <cassert>
#include <cmath>
#include <cstdio>
#include <cstring>

#include "gaia/osem_serializer.hpp"
#include "gaia/physics.hpp"
#include "gaia/privacy_grid.hpp"
#include "gaia/qaqc.hpp"
#include "gaia/ring_buffer.hpp"
#include "gaia/sensirion_crc.hpp"
#include "gaia/tls_roots.hpp"

using namespace gaia;

static bool approx(double a, double b, double tol) {
    return std::fabs(a - b) <= tol;
}

static void test_sensirion_crc_and_counterfeits() {
    // Official Sensirion datasheet test vector: 0xBE, 0xEF -> CRC8 = 0x92
    const uint8_t vec[2] = {0xBE, 0xEF};
    assert(sensirion_crc8(vec, 2) == 0x92U);
    assert(sensirion_check_word_crc(0xBE, 0xEF, 0x92));
    assert(!sensirion_check_word_crc(0xBE, 0xEF, 0x93));

    // Serial plausibility checks
    assert(!is_plausible_sensirion_serial48(0x0000, 0x0000, 0x0000));
    assert(!is_plausible_sensirion_serial48(0xFFFF, 0xFFFF, 0xFFFF));
    assert(!is_plausible_sensirion_serial48(0x1234, 0x1234, 0x1234));
    assert(is_plausible_sensirion_serial48(0x1234, 0x5678, 0x9ABC));

    // Counterfeit ADS1015 (12-bit shifted left by 4 -> trailing nibble always 0)
    const int16_t fake_ads[16] = {16, 32, 48, 64, 80, 96, 112, 128, 144, 160, 176, 192, 208, 224, 240, 256};
    const int16_t real_ads[16] = {16, 32, 49, 64, 80, 96, 112, 128, 144, 160, 176, 192, 208, 224, 240, 256};
    assert(detect_counterfeit_ads1015(fake_ads, 16));
    assert(!detect_counterfeit_ads1015(real_ads, 16));
}

static void test_atmospheric_physics_matches_lean() {
    // WMO CIMO-8 Magnus-Tetens humid tropical benchmark (30 C, 80% RH, 1013.25 hPa, 425 ppm)
    const double es30 = saturation_vapor_pressure_hpa(30.0);
    assert(approx(es30, 42.337, 0.05));
    const double ev = vapor_pressure_hpa(30.0, 80.0);
    assert(approx(ev, 33.870, 0.05));
    const double xco2 = dry_air_xco2_ppm(425.0, 30.0, 80.0, 1013.25);
    const double bias = xco2 - 425.0;
    assert(bias > 14.5 && bias < 15.0);  // Matches Lean 4 Theorem S1.6!

    // Extreme envelope division-by-zero safety: T=60 C, RH=100%, P=500 hPa
    const double x_extreme = water_vapor_mole_fraction(60.0, 100.0, 500.0);
    assert(x_extreme >= 0.0 && x_extreme < 0.402);  // Matches Lean 4 Theorem S1.4!
    assert(1.0 - x_extreme > 0.598);

    // Dew-point inversion & RH > 95% subsumption across [-40, 60] C
    for (int t = -40; t <= 60; t += 10) {
        const double td50 = dew_point_c(static_cast<double>(t), 50.0);
        assert(td50 < static_cast<double>(t));
        assert(approx(saturation_vapor_pressure_hpa(td50), vapor_pressure_hpa(static_cast<double>(t), 50.0), 1e-6));
        // RH = 95.1% must ALWAYS trigger T - T_d < 1.5 C (Lean Theorem S3.4)
        const double td95 = dew_point_c(static_cast<double>(t), 95.1);
        assert((static_cast<double>(t) - td95) < 1.5);
        assert(is_condensation_risk(static_cast<double>(t), 95.1));
    }
    assert(!is_condensation_risk(22.0, 50.0));

    // Zero double-compensation check: P >= 700 hPa must NOT scale; P < 700 hPa scales 700/P
    bool extrap = true;
    assert(approx(high_altitude_residual_co2(425.0, 1013.25, extrap), 425.0, 1e-9));
    assert(!extrap);
    assert(scd41_pressure_register_hpa(1013.4) == 1013U);
    assert(scd41_pressure_register_hpa(620.0) == 700U);
    assert(approx(high_altitude_residual_co2(380.0, 600.0, extrap), 380.0 * (700.0 / 600.0), 1e-9));
    assert(extrap);
}

static void test_tgs2611_ratiometric_frontend() {
    // Exact ratiometric inversion cancels Vc drift (test at Vc=4.90V and Vc=5.15V)
    const double true_rs = 24500.0;
    const double r_half = kTgsLoadResistorOhm / 2.0;
    for (double vc : {4.90, 5.00, 5.15}) {
        const double v0 = vc * (r_half / (true_rs + 2.0 * r_half));
        const double v1 = vc / 2.0;
        assert(v0 < 3.3 && v1 < 3.3);  // Overvoltage-proof for 3.3 V ADS1115
        const Tgs2611Reading r = compute_tgs2611_ratiometric(v0, v1, 20.0, 50.0, 1013.25);
        assert(r.valid && !r.heater_out_of_spec && !r.open_fault && !r.saturated);
        assert(approx(r.rs_ohm, true_rs, 1e-6));
        assert(approx(r.vc_est_v, vc, 1e-9));
    }
    // Out-of-spec heater voltage check (4.5 V)
    const Tgs2611Reading low_v = compute_tgs2611_ratiometric(0.4, 2.25, 20.0, 50.0, 1013.25);
    assert(low_v.heater_out_of_spec);
}

static void test_qaqc_and_indoor_classifier() {
    // 7-sample median rejects photoacoustic raindrop spike (1450 ppm)
    const double burst_with_spike[7] = {426.0, 428.0, 1450.0, 427.0, 429.0, 425.0, 427.5};
    const BurstFilterResult r1 = filter_co2_burst(burst_with_spike, 7);
    assert(r1.valid && r1.spike_filtered);
    assert(approx(r1.median_ppm, 427.5, 1e-9));

    // Clean burst should NOT flag spike_filtered
    const double clean_burst[7] = {426.0, 428.0, 427.0, 429.0, 425.0, 427.5, 426.5};
    const BurstFilterResult r2 = filter_co2_burst(clean_burst, 7);
    assert(r2.valid && !r2.spike_filtered);

    // Stuck sensor triggers on 6th identical consecutive window
    StuckSensorTracker stuck;
    for (int i = 0; i < 5; ++i) assert(!stuck.update(431U));
    assert(stuck.update(431U));
    assert(!stuck.update(432U));

    // Indoor classifier triggers on sustained >650 ppm (6 windows) OR sharp +45 ppm human entry
    IndoorPlacementClassifier indoor;
    assert(!indoor.update(430.0, 21.0));
    assert(!indoor.update(432.0, 21.1));
    assert(indoor.update(560.0, 21.2));  // Steep +130 ppm entry above 520 ppm -> indoor suspect!

    IndoorPlacementClassifier hvac;
    for (int i = 0; i < 287; ++i) {
        assert(!hvac.update(440.0, 21.5 + 0.5 * std::sin(i * 0.05)));
    }
    assert(hvac.update(440.0, 21.5));  // 24h span ~1.0 C inside [17, 26] C -> HVAC flatline!
}

static void test_privacy_grid_matches_lean() {
    // Standard mid-latitude (Alameda, CA: 37.7652, -122.2416)
    const SnappedCoordinates mid = snap_privacy_coordinates(37.7652, -122.2416, 0.02, 0.0, 0.0);
    assert(std::fabs(mid.lat_deg - 37.7652) <= 0.01 + 1e-12);
    assert(mid.lon_step_deg >= 0.02 && mid.lon_step_deg <= 0.08);
    assert(std::fabs(mid.lon_deg - (-122.2416)) <= mid.lon_step_deg / 2.0 + 1e-12);

    // High-latitude Arctic permafrost (70.0 N): lon step widens to prevent cell shrinkage!
    const double arctic_step = lat_normalized_lon_step(70.0, 0.02);
    assert(arctic_step > 0.055 && arctic_step <= 0.08);
    const double pole_step = lat_normalized_lon_step(89.0, 0.02);
    assert(approx(pole_step, 0.08, 1e-9));
}

static void test_ring_buffer_and_osem_serializer() {
    TelemetryRingBuffer<4> rb;
    for (uint32_t i = 1; i <= 6; ++i) {
        TelemetryRecord rec{};
        rec.seq_id = i;
        rec.epoch_s = 0;  // Offline prior to NTP sync
        rec.boot_uptime_s = i * 300U;
        rec.boot_id = 7U;
        rec.xco2_ppm = 435.5f + static_cast<float>(i);
        rec.co2_raw_ppm = 425.0f + static_cast<float>(i);
        rec.temp_c = 22.5f;
        rec.rh_pct = 55.0f;
        rec.press_hpa = 1012.4f;
        rec.qa_flags = QA_CRC_OK | QA_ABC_DISABLED | QA_PRESSURE_COMP;
        rb.push(rec);
    }
    assert(rb.size() == 4U);
    assert(rb.dropped_oldest() == 2U);

    TelemetryRecord first{};
    assert(rb.peek(0, first));
    assert(first.seq_id == 3U);

    // Same-boot retroactive timestamp reconstruction
    const int64_t boot_wall = 1797724800LL;  // 2026-12-20T00:00:00Z
    assert(resolve_record_epoch(first, 7U, boot_wall) == boot_wall + 900LL);
    // Prior-boot orphan must NOT fabricate timestamp!
    assert(resolve_record_epoch(first, 8U, boot_wall) == 0LL);

    // RFC 3339 formatting verification
    char iso[24];
    assert(format_rfc3339_utc(1797724800LL, iso, sizeof(iso)));
    assert(std::strcmp(iso, "2026-12-20T00:00:00Z") == 0);

    // openSenseMap ID & token injection protection
    assert(is_valid_osem_id("5a8d1c25bc2d41001927a265"));
    assert(!is_valid_osem_id("5a8d1c25bc2d41001927a26z"));
    assert(!is_valid_osem_id("5a8d1c25\"injected"));
    assert(is_safe_http_token("abcDEF0123456789-_."));
    assert(!is_safe_http_token("bad\r\nX-Injected: 1"));

    // Batch JSON array serialization
    OsemSensorIds ids{};
    std::strcpy(ids.xco2, "aaaaaaaaaaaaaaaaaaaaaaaa");
    std::strcpy(ids.co2_raw, "bbbbbbbbbbbbbbbbbbbbbbbb");
    std::strcpy(ids.temp, "cccccccccccccccccccccccc");
    std::strcpy(ids.rh, "dddddddddddddddddddddddd");
    std::strcpy(ids.press, "eeeeeeeeeeeeeeeeeeeeeeee");
    std::strcpy(ids.qa_flags, "ffffffffffffffffffffffff");
    ids.ch4_proxy[0] = '\0';

    char json[2048];
    const std::size_t n = serialize_osem_batch(&first, 1, ids, 7U, boot_wall, json, sizeof(json));
    assert(n > 100U && json[0] == '[' && json[n - 1] == ']');
    assert(std::strstr(json, "\"sensor\":\"aaaaaaaaaaaaaaaaaaaaaaaa\"") != nullptr);
    assert(std::strstr(json, "\"createdAt\":\"2026-12-20T00:15:00Z\"") != nullptr);

    // Backoff state machine & TLS PEM bundle presence
    BackoffState bo;
    assert(bo.next_delay_s(503, 0, 0) == 30U);
    assert(bo.next_delay_s(503, 0, 0) == 60U);
    assert(bo.next_delay_s(429, 300, 0) == 300U);
    assert(bo.next_delay_s(201, 0, 0) == 0U);
    assert(std::strstr(kIsrgRootCaBundlePem, "BEGIN CERTIFICATE") != nullptr);
    assert(std::strstr(kIsrgRootCaBundlePem, "MIICGzCCAaGg") != nullptr);  // ISRG Root X2 present
}

int main() {
    test_sensirion_crc_and_counterfeits();
    test_atmospheric_physics_matches_lean();
    test_tgs2611_ratiometric_frontend();
    test_qaqc_and_indoor_classifier();
    test_privacy_grid_matches_lean();
    test_ring_buffer_and_osem_serializer();
    std::printf("ALL GAIA NODE v1 NATIVE C++17 TESTS PASSED!\n");
    return 0;
}
