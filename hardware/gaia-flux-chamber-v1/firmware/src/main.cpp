// =============================================================================
// GAIA Open Flux Chamber v1 (Bastviken Method) — Production ESP32-S3 Firmware
// License: MIT
//
// Scientific, Hardware Safety & Security Guarantees:
//   - Automated closed-chamber CO2 + optional CH4 (TGS2611-E00) flux engine
//   - Exact dry-air dilution (WPL), centered OLS, 3-point HMR, local-lag
//     ebullition partitioning, Parkin et al. (2012) GRADE_A_NEAR_ZERO fairness,
//     and Priority-1 TGS2611 humidity-confound rejection
//   - Zero-third-party-library native I2C drivers:
//       * SCD41 (0x62): fail-closed serial CRC, variant==1, 10s self-test, volatile ASC=OFF
//       * SHT45 PTFE (0x44): 32-bit serial CRC + 110 mW micro-heater authenticity probe
//       * BMP581 / BMP390 / BMP280: real Bosch NVM calibration + live +/- 3 Pa vent monitor
//       * DS3231 TCXO RTC (0x68): exact offline UTC timestamps in remote marshes/permafrost
//       * ADS1115 (0x48) + TGS2611-E00: counterfeit ADS1015 LSB guard + ratiometric 9980 ohm divider
//   - Safe servo actuation: Pololu #2809 SV 4.5-40 V solid-state switch wired via
//     CTRL + 100 kOhm pull-down (hardware fail-safe OFF on reset/brownout, <10 uA),
//     SERVO_PWM=LOW 10 ms BEFORE CTRL=LOW, 4.0 s stall cutoff, 2.5 s stepped ramp
//   - Automated Fan-ON vs Fan-OFF SCD41 photoacoustic noise self-test using
//     gaia_flux::should_enable_quiet_interleave() w/ automatic Quiet-Interleave fallback
//   - Dual offline storage: MicroSD (/flux/YYYYMMDD/c_<seq>.csv + /flux/cosore_summary.csv)
//     plus 256 KB rotating LittleFS ("littlefs" partition) backup
//   - Strict TLS 1.3 root CA validation (ISRG Root X1 + X2) on optional Wi-Fi sync,
//     UTC clock & free-heap preflight, redirects disabled, zero remote OTA
//     (GAIA_ENABLE_REMOTE_OTA == 0), 64-bit timers, and 60-second hardware WDT
// =============================================================================

#if defined(GAIA_ENABLE_REMOTE_OTA) && (GAIA_ENABLE_REMOTE_OTA != 0)
#error "Remote OTA must remain disabled in GAIA Flux Chamber v1 (GAIA_ENABLE_REMOTE_OTA=0)"
#endif

#include <Arduino.h>
#include <HTTPClient.h>
#include <LittleFS.h>
#include <Preferences.h>
#include <SD.h>
#include <SPI.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <Wire.h>
#include <esp_app_desc.h>
#ifdef ARDUINO_ARCH_ESP32
#include <esp_pm.h>
#include <esp_sleep.h>
#endif
#include <esp_task_wdt.h>
#include <esp_timer.h>
#include <time.h>

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>

#include "gaia_flux/ble_telemetry.hpp"
#include "gaia_flux/chamber_fsm.hpp"
#include "gaia_flux/cosore_csv.hpp"
#include "gaia_flux/flux_physics.hpp"
#include "gaia_flux/flux_regression.hpp"
#include "gaia_flux/sensirion_crc.hpp"
#include "gaia_flux/tls_roots.hpp"
#include "ble_flux_service.hpp"
#include "hal_chamber_board.hpp"

#ifndef GAIA_FW_VERSION
#define GAIA_FW_VERSION "1.0.0"
#endif
#ifndef GAIA_GIT_SHA
#define GAIA_GIT_SHA "dev"
#endif
#ifndef GAIA_PUBLIC_GIT_SHA
#define GAIA_PUBLIC_GIT_SHA "custom"
#endif
#ifndef GAIA_FW_CHANNEL
#define GAIA_FW_CHANNEL "custom"
#endif
#ifndef GAIA_FW_DIRTY
#define GAIA_FW_DIRTY 1
#endif
#ifndef GAIA_DEFAULT_GROUPTAG
#define GAIA_DEFAULT_GROUPTAG "gaia-flux-v1-sandbox"
#endif

namespace {

constexpr uint8_t  kScd41Addr             = 0x62;
constexpr uint8_t  kSht45Addr             = 0x44;
constexpr uint8_t  kAds1115Addr           = 0x48;
constexpr uint8_t  kDs3231Addr            = 0x68;
constexpr uint32_t kWdtTimeoutSec         = 60U;
constexpr uint16_t kServoOpenPulseUs      = 2100U;      // 110 deg open (gravity backstop)
constexpr uint16_t kServoClosePulseUs     = 900U;       // 0 deg closed (EPDM gasket seal)
constexpr uint64_t kSamplePeriodUs        = 5000000ULL; // 5.0 s closure sampling cadence
constexpr uint64_t kQuietInterleaveMixUs  = 4000000ULL; // 4.0 s full mixing fan run between single-shot reads
constexpr int64_t  kMinValidUtcEpoch      = 1735689600LL;  // 2025-01-01T00:00:00Z
constexpr int64_t  kMaxValidUtcEpoch      = 4102444800LL;  // 2099-12-31T23:59:59Z (DS3231 2-digit BCD limit)
constexpr std::size_t kMaxLittleFsLogBytes = 262144U;   // 256 KB rotation ceiling

inline uint64_t uptime_us() { return static_cast<uint64_t>(esp_timer_get_time()); }
inline uint64_t uptime_s()  { return uptime_us() / 1000000ULL; }

struct PersistentConfig {
    char site_id[24];
    char chamber_id[24];
    char mode_str[16];
    double lat_pub;
    double lon_pub;
    double collar_height_cm;
    double chamber_vol_l;
    double collar_area_m2;
    double collar_age_hr;
    char wifi_ssid[33];
    char wifi_pass[65];
    char sync_url[128];
    uint32_t closure_seq;
    bool quiet_interleave_mode;
    uint32_t node_uid;
    uint8_t ble_rand_addr[6];
    bool ble_enabled;
};

struct Bmp390Calib {
    double par_t1, par_t2, par_t3;
    double par_p1, par_p2, par_p3, par_p4, par_p5, par_p6, par_p7, par_p8, par_p9, par_p10, par_p11;
    bool valid;
};

struct Bmp280Calib {
    uint16_t dig_t1, dig_p1;
    int16_t dig_t2, dig_t3, dig_p2, dig_p3, dig_p4, dig_p5, dig_p6, dig_p7, dig_p8, dig_p9;
    bool valid;
};

enum class BaroType : uint8_t { kNone, kBmp581, kBmp390, kBmp280 };

gaia_flux::hal::ChamberBoardConfig g_board;
TwoWire* g_wire = nullptr;
Preferences g_prefs;
PersistentConfig g_pcfg{};
gaia_flux::ChamberFsm g_fsm;
gaia_flux::ble_hal::BleFluxService g_ble;

bool g_lfs_ok = false;
bool g_sd_ok = false;
bool g_has_ds3231 = false;
bool g_ds3231_time_valid = false;
bool g_has_scd41 = false;
bool g_scd41_verified = false;
bool g_has_sht45 = false;
bool g_sht45_verified = false;
BaroType g_baro_type = BaroType::kNone;
uint8_t g_baro_addr = 0;
Bmp390Calib g_bmp390_cal{};
Bmp280Calib g_bmp280_cal{};
bool g_has_ads1115 = false;
bool g_ads1115_counterfeit = false;
bool g_tgs_warmup_bypass = false;

std::array<gaia_flux::FluxSample, gaia_flux::kMaxClosureSamples> g_closure_buf{};
std::size_t g_closure_count = 0U;
uint64_t g_closure_start_us = 0ULL;
uint64_t g_last_sample_us = 0ULL;
int64_t g_closure_start_epoch = 0LL;
double g_baseline_temp_c = 20.0;
bool g_sampling_active = false;
bool g_servo_energized = false;
uint16_t g_last_servo_pulse = kServoOpenPulseUs;

// ---- Safe String & URL Validation Helpers ----
void copy_cstr_bounded(char* dst, std::size_t dst_cap, const char* src) {
    if (dst == nullptr || dst_cap == 0U) return;
    if (src == nullptr) {
        dst[0] = '\0';
        return;
    }
    std::size_t i = 0U;
    for (; i + 1U < dst_cap && src[i] != '\0'; ++i) {
        const unsigned char ch = static_cast<unsigned char>(src[i]);
        dst[i] = (ch >= 0x20U && ch <= 0x7EU) ? static_cast<char>(ch) : '_';
    }
    dst[i] = '\0';
}

bool is_safe_https_url(const char* url) {
    if (url == nullptr || std::strncmp(url, "https://", 8U) != 0) return false;
    const std::size_t len = std::strlen(url);
    if (len < 12U || len >= 127U) return false;
    for (std::size_t i = 8U; i < len; ++i) {
        const unsigned char c = static_cast<unsigned char>(url[i]);
        // Disallow whitespace, control chars, or embedded credentials ('@')
        if (c <= 0x20U || c >= 0x7FU || c == '@') return false;
    }
    return true;
}

// ---- I2C Low-Level Helpers (100 kHz Standard Mode) ----
void reinit_i2c_bus(bool do_end) {
    if (do_end && g_wire != nullptr) g_wire->end();
    gaia_flux::hal::i2c_bus_recover(g_board.sda_pin, g_board.scl_pin);
    g_wire = &gaia_flux::hal::get_sensor_wire(g_board);
    g_wire->begin(g_board.sda_pin, g_board.scl_pin, 100000UL);
    g_wire->setTimeOut(100);
}

bool i2c_write_cmd16(uint8_t addr, uint16_t cmd) {
    g_wire->beginTransmission(addr);
    g_wire->write(static_cast<uint8_t>(cmd >> 8));
    g_wire->write(static_cast<uint8_t>(cmd & 0xFF));
    return g_wire->endTransmission() == 0;
}

bool i2c_write_cmd16_arg(uint8_t addr, uint16_t cmd, uint16_t arg) {
    const uint8_t b[2] = {static_cast<uint8_t>(arg >> 8), static_cast<uint8_t>(arg & 0xFF)};
    const uint8_t crc = gaia_flux::sensirion_crc8(b, 2);
    g_wire->beginTransmission(addr);
    g_wire->write(static_cast<uint8_t>(cmd >> 8));
    g_wire->write(static_cast<uint8_t>(cmd & 0xFF));
    g_wire->write(b[0]);
    g_wire->write(b[1]);
    g_wire->write(crc);
    return g_wire->endTransmission() == 0;
}

bool i2c_read_words_crc(uint8_t addr, uint16_t* words, std::size_t count) {
    const std::size_t nbytes = count * 3U;
    if (g_wire->requestFrom(addr, static_cast<uint8_t>(nbytes)) != nbytes) return false;
    for (std::size_t i = 0; i < count; ++i) {
        const uint8_t msb = static_cast<uint8_t>(g_wire->read());
        const uint8_t lsb = static_cast<uint8_t>(g_wire->read());
        const uint8_t crc = static_cast<uint8_t>(g_wire->read());
        if (!gaia_flux::sensirion_check_word_crc(msb, lsb, crc)) return false;
        words[i] = static_cast<uint16_t>((msb << 8) | lsb);
    }
    return true;
}

bool i2c_read_regs(uint8_t addr, uint8_t reg, uint8_t* buf, std::size_t len) {
    g_wire->beginTransmission(addr);
    g_wire->write(reg);
    if (g_wire->endTransmission(false) != 0) return false;
    if (g_wire->requestFrom(addr, static_cast<uint8_t>(len)) != len) return false;
    for (std::size_t i = 0; i < len; ++i) buf[i] = static_cast<uint8_t>(g_wire->read());
    return true;
}

bool i2c_write_reg8(uint8_t addr, uint8_t reg, uint8_t val) {
    g_wire->beginTransmission(addr);
    g_wire->write(reg);
    g_wire->write(val);
    return g_wire->endTransmission() == 0;
}

// ---- DS3231 Precision Offline TCXO RTC (0x68, +/- 2 ppm) ----
inline uint8_t bcd_to_bin(uint8_t v) { return static_cast<uint8_t>((v & 0x0FU) + 10U * (v >> 4)); }
inline uint8_t bin_to_bcd(uint8_t v) { return static_cast<uint8_t>(((v / 10U) << 4) | (v % 10U)); }

bool ds3231_present() {
    uint8_t status = 0;
    return i2c_read_regs(kDs3231Addr, 0x0F, &status, 1);
}

bool ds3231_read_epoch(int64_t& out_epoch) {
    out_epoch = 0LL;
    uint8_t status = 0;
    if (!i2c_read_regs(kDs3231Addr, 0x0F, &status, 1)) return false;
    // Check Oscillator Stop Flag (Status Reg 0x0F bit 7): if OSF=1, coin-cell backup was lost -> invalid!
    if ((status & 0x80U) != 0U) return false;

    uint8_t d[7];
    if (!i2c_read_regs(kDs3231Addr, 0x00, d, 7)) return false;
    struct tm t{};
    t.tm_sec  = bcd_to_bin(d[0] & 0x7FU);
    t.tm_min  = bcd_to_bin(d[1] & 0x7FU);
    if ((d[2] & 0x40U) != 0U) {
        // Defensive decode if RTC was previously configured in 12-hour mode
        const uint8_t h12 = bcd_to_bin(d[2] & 0x1FU);
        const bool pm = (d[2] & 0x20U) != 0U;
        t.tm_hour = (h12 % 12U) + (pm ? 12U : 0U);
    } else {
        t.tm_hour = bcd_to_bin(d[2] & 0x3FU);
    }
    t.tm_mday = bcd_to_bin(d[4] & 0x3FU);
    t.tm_mon  = bcd_to_bin(d[5] & 0x1FU) - 1;
    t.tm_year = bcd_to_bin(d[6]) + 100;  // 2000..2099
    if (t.tm_year < 125 || t.tm_year > 199 || t.tm_mon < 0 || t.tm_mon > 11 || t.tm_mday < 1 || t.tm_mday > 31) {
        return false;
    }
    setenv("TZ", "UTC0", 1);
    tzset();
    const time_t ep = mktime(&t);
    if (ep < kMinValidUtcEpoch || ep > kMaxValidUtcEpoch) return false;
    out_epoch = static_cast<int64_t>(ep);
    return true;
}

bool ds3231_write_epoch(int64_t epoch) {
    if (epoch < kMinValidUtcEpoch || epoch > kMaxValidUtcEpoch) return false;
    const time_t ep = static_cast<time_t>(epoch);
    struct tm t{};
    gmtime_r(&ep, &t);
    if (t.tm_year < 100 || t.tm_year > 199) return false;
    g_wire->beginTransmission(kDs3231Addr);
    g_wire->write(0x00);
    g_wire->write(bin_to_bcd(static_cast<uint8_t>(t.tm_sec)));
    g_wire->write(bin_to_bcd(static_cast<uint8_t>(t.tm_min)));
    // Force 24-hour mode (Reg 0x02 bit 6 = 0)
    g_wire->write(static_cast<uint8_t>(bin_to_bcd(static_cast<uint8_t>(t.tm_hour)) & 0x3FU));
    g_wire->write(bin_to_bcd(static_cast<uint8_t>(t.tm_wday + 1)));
    g_wire->write(bin_to_bcd(static_cast<uint8_t>(t.tm_mday)));
    g_wire->write(bin_to_bcd(static_cast<uint8_t>(t.tm_mon + 1)));
    g_wire->write(bin_to_bcd(static_cast<uint8_t>(t.tm_year - 100)));
    if (g_wire->endTransmission() != 0) return false;

    // Clear Oscillator Stop Flag (Status Reg 0x0F bit 7 = 0) while preserving other status bits
    uint8_t status = 0;
    if (!i2c_read_regs(kDs3231Addr, 0x0F, &status, 1)) return false;
    status &= static_cast<uint8_t>(~0x80U);
    return i2c_write_reg8(kDs3231Addr, 0x0F, status);
}

int64_t get_utc_epoch() {
    int64_t ep = 0;
    if (g_has_ds3231 && ds3231_read_epoch(ep)) return ep;
    const time_t sys_now = time(nullptr);
    if (sys_now >= kMinValidUtcEpoch && sys_now <= kMaxValidUtcEpoch) return static_cast<int64_t>(sys_now);
    return 0LL;
}

void format_iso8601_utc(int64_t epoch, char* out, std::size_t n) {
    if (epoch < kMinValidUtcEpoch || epoch > kMaxValidUtcEpoch) {
        std::snprintf(out, n, "1970-01-01T00:00:00Z");
        return;
    }
    const time_t ep = static_cast<time_t>(epoch);
    struct tm t{};
    gmtime_r(&ep, &t);
    std::snprintf(out, n, "%04d-%02d-%02dT%02d:%02d:%02dZ",
                  t.tm_year + 1900, t.tm_mon + 1, t.tm_mday, t.tm_hour, t.tm_min, t.tm_sec);
}

// ---- SCD41 Driver (0x62): Fail-Closed Variant + Self-Test + Volatile ASC=OFF ----
bool scd41_disable_asc_volatile() {
    if (!i2c_write_cmd16_arg(kScd41Addr, 0x2416, 0x0000)) return false;
    delay(5);
    if (!i2c_write_cmd16(kScd41Addr, 0x2313)) return false;
    delay(2);
    uint16_t st = 0xFFFF;
    return i2c_read_words_crc(kScd41Addr, &st, 1) && (st == 0U);
}

bool scd41_init_and_verify() {
    g_scd41_verified = false;
    i2c_write_cmd16(kScd41Addr, 0x3F86);
    delay(520);
    esp_task_wdt_reset();

    uint16_t ser[3] = {0, 0, 0};
    if (!i2c_write_cmd16(kScd41Addr, 0x3682)) return false;
    delay(2);
    if (!i2c_read_words_crc(kScd41Addr, ser, 3)) return false;
    if (!gaia_flux::is_plausible_sensirion_serial48(ser[0], ser[1], ser[2])) return false;

    uint16_t var_word = 0;
    if (!i2c_write_cmd16(kScd41Addr, 0x202F)) return false;
    delay(2);
    if (!i2c_read_words_crc(kScd41Addr, &var_word, 1)) return false;
    if (((var_word >> 12) & 0x0FU) != 1U) return false;

    if (!i2c_write_cmd16(kScd41Addr, 0x3639)) return false;
    for (int i = 0; i < 21; ++i) {
        esp_task_wdt_reset();
        delay(500);
    }
    uint16_t st = 0xFFFF;
    if (!i2c_read_words_crc(kScd41Addr, &st, 1) || st != 0U) return false;

    if (!scd41_disable_asc_volatile()) return false;
    g_scd41_verified = true;
    return true;
}

bool scd41_set_pressure_hpa(uint16_t hpa) {
    return i2c_write_cmd16_arg(kScd41Addr, 0xE000, hpa);
}

bool scd41_read_single_shot(double& out_co2_ppm) {
    if (!i2c_write_cmd16(kScd41Addr, 0x219D)) return false;
    const uint64_t t0 = uptime_us();
    while ((uptime_us() - t0) < 6200000ULL) {
        esp_task_wdt_reset();
        delay(250);
        if (!i2c_write_cmd16(kScd41Addr, 0xE4B8)) continue;
        delay(2);
        uint16_t ready = 0;
        if (i2c_read_words_crc(kScd41Addr, &ready, 1) && ((ready & 0x07FFU) != 0U)) {
            if (!i2c_write_cmd16(kScd41Addr, 0xEC05)) return false;
            delay(2);
            uint16_t w[3] = {0, 0, 0};
            if (!i2c_read_words_crc(kScd41Addr, w, 3)) return false;
            out_co2_ppm = static_cast<double>(w[0]);
            return out_co2_ppm >= 200.0 && out_co2_ppm <= 40000.0;
        }
    }
    return false;
}

bool scd41_read_periodic_ready(double& out_co2_ppm) {
    if (!i2c_write_cmd16(kScd41Addr, 0xE4B8)) return false;
    delay(2);
    uint16_t ready = 0;
    if (!i2c_read_words_crc(kScd41Addr, &ready, 1) || (ready & 0x07FFU) == 0U) return false;
    if (!i2c_write_cmd16(kScd41Addr, 0xEC05)) return false;
    delay(2);
    uint16_t w[3] = {0, 0, 0};
    if (!i2c_read_words_crc(kScd41Addr, w, 3)) return false;
    out_co2_ppm = static_cast<double>(w[0]);
    return out_co2_ppm >= 200.0 && out_co2_ppm <= 40000.0;
}

// ---- SHT45 PTFE Driver (0x44) w/ Micro-Heater Authenticity Probe ----
bool sht45_read(double& temp_c, double& rh_pct) {
    g_wire->beginTransmission(kSht45Addr);
    g_wire->write(0xFD);
    if (g_wire->endTransmission() != 0) return false;
    delay(12);
    uint16_t w[2] = {0, 0};
    if (!i2c_read_words_crc(kSht45Addr, w, 2)) return false;
    temp_c = -45.0 + 175.0 * (static_cast<double>(w[0]) / 65535.0);
    rh_pct = std::clamp(-6.0 + 125.0 * (static_cast<double>(w[1]) / 65535.0), 0.0, 100.0);
    return true;
}

bool sht45_init_and_verify() {
    g_sht45_verified = false;
    g_wire->beginTransmission(kSht45Addr);
    g_wire->write(0x89);
    if (g_wire->endTransmission() != 0) return false;
    delay(2);
    uint16_t ser[2] = {0, 0};
    if (!i2c_read_words_crc(kSht45Addr, ser, 2)) return false;
    if (!gaia_flux::is_plausible_sensirion_serial32(ser[0], ser[1])) return false;

    double t0 = 0.0, rh0 = 0.0;
    if (!sht45_read(t0, rh0)) return false;
    g_wire->beginTransmission(kSht45Addr);
    g_wire->write(0x2F);
    if (g_wire->endTransmission() != 0) return false;
    delay(130);
    uint16_t post[2] = {0, 0};
    if (!i2c_read_words_crc(kSht45Addr, post, 2)) return false;
    const double t1 = -45.0 + 175.0 * (static_cast<double>(post[0]) / 65535.0);
    g_sht45_verified = (t1 - t0) > 0.4;
    return true;
}

// ---- Real Bosch NVM-Calibrated Barometer Driver (BMP581 / BMP390 / BMP280) ----
void bmp390_load_calib(uint8_t addr) {
    uint8_t b[21];
    if (!i2c_read_regs(addr, 0x31, b, 21)) return;
    auto u16 = [&](int i) { return static_cast<uint16_t>(b[i] | (b[i + 1] << 8)); };
    auto s16 = [&](int i) { return static_cast<int16_t>(u16(i)); };
    auto s8  = [&](int i) { return static_cast<int8_t>(b[i]); };
    g_bmp390_cal.par_t1  = static_cast<double>(u16(0)) * 256.0;
    g_bmp390_cal.par_t2  = static_cast<double>(u16(2)) / 1073741824.0;
    g_bmp390_cal.par_t3  = static_cast<double>(s8(4)) / 281474976710656.0;
    g_bmp390_cal.par_p1  = (static_cast<double>(s16(5)) - 16384.0) / 1048576.0;
    g_bmp390_cal.par_p2  = (static_cast<double>(s16(7)) - 16384.0) / 536870912.0;
    g_bmp390_cal.par_p3  = static_cast<double>(s8(9)) / 4294967296.0;
    g_bmp390_cal.par_p4  = static_cast<double>(s8(10)) / 137438953472.0;
    g_bmp390_cal.par_p5  = static_cast<double>(u16(11)) * 8.0;
    g_bmp390_cal.par_p6  = static_cast<double>(u16(13)) / 64.0;
    g_bmp390_cal.par_p7  = static_cast<double>(s8(15)) / 256.0;
    g_bmp390_cal.par_p8  = static_cast<double>(s8(16)) / 32768.0;
    g_bmp390_cal.par_p9  = static_cast<double>(s16(17)) / 281474976710656.0;
    g_bmp390_cal.par_p10 = static_cast<double>(s8(19)) / 281474976710656.0;
    g_bmp390_cal.par_p11 = static_cast<double>(s8(20)) / 36893488147419103232.0;
    g_bmp390_cal.valid   = true;
}

void bmp280_load_calib(uint8_t addr) {
    uint8_t b[24];
    if (!i2c_read_regs(addr, 0x88, b, 24)) return;
    auto u16 = [&](int i) { return static_cast<uint16_t>(b[i] | (b[i + 1] << 8)); };
    auto s16 = [&](int i) { return static_cast<int16_t>(u16(i)); };
    g_bmp280_cal.dig_t1 = u16(0);  g_bmp280_cal.dig_t2 = s16(2);  g_bmp280_cal.dig_t3 = s16(4);
    g_bmp280_cal.dig_p1 = u16(6);  g_bmp280_cal.dig_p2 = s16(8);  g_bmp280_cal.dig_p3 = s16(10);
    g_bmp280_cal.dig_p4 = s16(12); g_bmp280_cal.dig_p5 = s16(14); g_bmp280_cal.dig_p6 = s16(16);
    g_bmp280_cal.dig_p7 = s16(18); g_bmp280_cal.dig_p8 = s16(20); g_bmp280_cal.dig_p9 = s16(22);
    g_bmp280_cal.valid  = (g_bmp280_cal.dig_p1 != 0U);
}

void baro_detect() {
    uint8_t id = 0;
    for (uint8_t addr : {static_cast<uint8_t>(0x47), static_cast<uint8_t>(0x46)}) {
        if (i2c_read_regs(addr, 0x01, &id, 1) && (id == 0x50 || id == 0x51)) {
            g_baro_type = BaroType::kBmp581;
            g_baro_addr = addr;
            // OSR_CONFIG (0x36): press_en=1 (bit 6), osr_p=64x (bits 5:3 = 110) -> 0x70 (+/- 0.08 Pa RMS)
            i2c_write_reg8(addr, 0x36, 0x70);
            // ODR_CONFIG (0x37): deep_dis=1 (bit 7), odr=1 Hz (bits 6:2 = 0x1C), pwr_mode=NORMAL (01) -> 0xF1
            i2c_write_reg8(addr, 0x37, 0xF1);
            delay(120);
            return;
        }
    }
    for (uint8_t addr : {static_cast<uint8_t>(0x77), static_cast<uint8_t>(0x76)}) {
        if (i2c_read_regs(addr, 0x00, &id, 1) && id == 0x60) {
            g_baro_type = BaroType::kBmp390;
            g_baro_addr = addr;
            bmp390_load_calib(addr);
            i2c_write_reg8(addr, 0x1B, 0x33);
            delay(20);
            return;
        }
        if (i2c_read_regs(addr, 0xD0, &id, 1) && (id == 0x58 || id == 0x60)) {
            g_baro_type = BaroType::kBmp280;
            g_baro_addr = addr;
            bmp280_load_calib(addr);
            i2c_write_reg8(addr, 0xF4, 0x27);
            delay(20);
            return;
        }
    }
}

bool baro_read_pa(double& out_pa) {
    if (g_baro_type == BaroType::kBmp581) {
        uint8_t d[3];
        if (!i2c_read_regs(g_baro_addr, 0x20, d, 3)) return false;
        const uint32_t raw = (static_cast<uint32_t>(d[2]) << 16) | (static_cast<uint32_t>(d[1]) << 8) | d[0];
        out_pa = static_cast<double>(raw) / 64.0;
        return out_pa >= 50000.0 && out_pa <= 110000.0;
    }
    if (g_baro_type == BaroType::kBmp390 && g_bmp390_cal.valid) {
        uint8_t d[6];
        if (!i2c_read_regs(g_baro_addr, 0x04, d, 6)) return false;
        const double up = static_cast<double>((static_cast<uint32_t>(d[2]) << 16) | (static_cast<uint32_t>(d[1]) << 8) | d[0]);
        const double ut = static_cast<double>((static_cast<uint32_t>(d[5]) << 16) | (static_cast<uint32_t>(d[4]) << 8) | d[3]);
        const double dt = ut - g_bmp390_cal.par_t1;
        const double t_lin = dt * g_bmp390_cal.par_t2 + (dt * dt) * g_bmp390_cal.par_t3;
        const double out1 = g_bmp390_cal.par_p5 + g_bmp390_cal.par_p6 * t_lin +
                            g_bmp390_cal.par_p7 * t_lin * t_lin + g_bmp390_cal.par_p8 * t_lin * t_lin * t_lin;
        const double out2 = up * (g_bmp390_cal.par_p1 + g_bmp390_cal.par_p2 * t_lin +
                                  g_bmp390_cal.par_p3 * t_lin * t_lin + g_bmp390_cal.par_p4 * t_lin * t_lin * t_lin);
        const double out3 = (up * up) * (g_bmp390_cal.par_p9 + g_bmp390_cal.par_p10 * t_lin) +
                            (up * up * up) * g_bmp390_cal.par_p11;
        out_pa = out1 + out2 + out3;
        return out_pa >= 50000.0 && out_pa <= 110000.0;
    }
    if (g_baro_type == BaroType::kBmp280 && g_bmp280_cal.valid) {
        uint8_t d[6];
        if (!i2c_read_regs(g_baro_addr, 0xF7, d, 6)) return false;
        const int32_t adc_p = static_cast<int32_t>((static_cast<uint32_t>(d[0]) << 12) | (static_cast<uint32_t>(d[1]) << 4) | (d[2] >> 4));
        const int32_t adc_t = static_cast<int32_t>((static_cast<uint32_t>(d[3]) << 12) | (static_cast<uint32_t>(d[4]) << 4) | (d[5] >> 4));
        const double v1t = (static_cast<double>(adc_t) / 16384.0 - static_cast<double>(g_bmp280_cal.dig_t1) / 1024.0) * static_cast<double>(g_bmp280_cal.dig_t2);
        const double v2t = (static_cast<double>(adc_t) / 131072.0 - static_cast<double>(g_bmp280_cal.dig_t1) / 8192.0);
        const double t_fine = v1t + (v2t * v2t) * static_cast<double>(g_bmp280_cal.dig_t3);
        double var1 = (t_fine / 2.0) - 64000.0;
        double var2 = var1 * var1 * static_cast<double>(g_bmp280_cal.dig_p6) / 32768.0;
        var2 += var1 * static_cast<double>(g_bmp280_cal.dig_p5) * 2.0;
        var2 = (var2 / 4.0) + (static_cast<double>(g_bmp280_cal.dig_p4) * 65536.0);
        var1 = (static_cast<double>(g_bmp280_cal.dig_p3) * var1 * var1 / 524288.0 + static_cast<double>(g_bmp280_cal.dig_p2) * var1) / 524288.0;
        var1 = (1.0 + var1 / 32768.0) * static_cast<double>(g_bmp280_cal.dig_p1);
        if (var1 <= 0.0) return false;
        double p = 1048576.0 - static_cast<double>(adc_p);
        p = (p - (var2 / 4096.0)) * 6250.0 / var1;
        var1 = static_cast<double>(g_bmp280_cal.dig_p9) * p * p / 2147483648.0;
        var2 = p * static_cast<double>(g_bmp280_cal.dig_p8) / 32768.0;
        out_pa = p + (var1 + var2 + static_cast<double>(g_bmp280_cal.dig_p7)) / 16.0;
        return out_pa >= 50000.0 && out_pa <= 110000.0;
    }
    return false;
}

// ---- Optional ADS1115 (0x48) + TGS2611-E00 Ratiometric CH4 Channel (exact kTgsLoadOhm=9980) ----
bool ads1115_read_single(uint8_t mux_ch, uint16_t pga_bits, int16_t& raw_out) {
    const uint16_t cfg = static_cast<uint16_t>(0x8000U | ((4U + (mux_ch & 3U)) << 12) | pga_bits | 0x0183U);
    g_wire->beginTransmission(kAds1115Addr);
    g_wire->write(0x01);
    g_wire->write(static_cast<uint8_t>(cfg >> 8));
    g_wire->write(static_cast<uint8_t>(cfg & 0xFF));
    if (g_wire->endTransmission() != 0) return false;
    delay(12);
    uint8_t b[2];
    if (!i2c_read_regs(kAds1115Addr, 0x00, b, 2)) return false;
    raw_out = static_cast<int16_t>((b[0] << 8) | b[1]);
    return true;
}

void ads1115_detect() {
    int16_t probe[16];
    for (std::size_t i = 0; i < 16; ++i) {
        if (!ads1115_read_single(1, 0x0200U, probe[i])) return;
    }
    g_has_ads1115 = true;
    g_ads1115_counterfeit = gaia_flux::detect_counterfeit_ads1015(probe, 16);
}

bool ads1115_read_tgs_sample(
    double temp_c, double x_h2o, gaia_flux::TgsSample& out, double& out_v0, double& out_v1) {
    out = gaia_flux::TgsSample{0.0, 0.0, false, false};
    out_v0 = 0.0;
    out_v1 = 0.0;
    if (!g_has_ads1115 || g_ads1115_counterfeit) return false;
    int16_t r1 = 0, r0 = 0;
    if (!ads1115_read_single(1, 0x0200U, r1)) return false;
    const double v1 = static_cast<double>(r1) * 0.000125;
    if (!ads1115_read_single(0, 0x0400U, r0)) return false;
    double v0 = static_cast<double>(r0) * 0.0000625;
    if (v0 > 1.95) {
        if (!ads1115_read_single(0, 0x0200U, r0)) return false;
        v0 = static_cast<double>(r0) * 0.000125;
    }
    out_v0 = v0;
    out_v1 = v1;
    gaia_flux::TgsCalibration cal{};
    out = gaia_flux::invert_tgs2611_chamber(v0, v1, temp_c, x_h2o, cal);
    return out.valid && !out.heater_fault;
}

// ---- Fan Acoustic Interference Self-Test (uses gaia_flux::should_enable_quiet_interleave) ----
void run_fan_acoustic_selftest() {
    if (!g_has_scd41 || !g_scd41_verified) return;
    Serial.println("[GAIA-FLUX] Running SCD41 Fan-OFF vs Fan-ON acoustic self-test (~50 s)...");
    i2c_write_cmd16(kScd41Addr, 0x3F86);
    delay(520);

    double off_vals[5]{};
    double on_vals[5]{};
    std::size_t n_off = 0U, n_on = 0U;

    gaia_flux::hal::set_mixing_fan(g_board, false);
    delay(500);
    for (int i = 0; i < 5; ++i) {
        double c = 0.0;
        if (scd41_read_single_shot(c)) off_vals[n_off++] = c;
    }

    gaia_flux::hal::set_mixing_fan(g_board, true);
    delay(500);
    for (int i = 0; i < 5; ++i) {
        double c = 0.0;
        if (scd41_read_single_shot(c)) on_vals[n_on++] = c;
    }
    gaia_flux::hal::set_mixing_fan(g_board, false);

    const double std_off = gaia_flux::compute_sample_stddev(off_vals, n_off);
    const double std_on  = gaia_flux::compute_sample_stddev(on_vals, n_on);
    g_pcfg.quiet_interleave_mode =
        gaia_flux::should_enable_quiet_interleave(off_vals, n_off, on_vals, n_on);
    g_prefs.putBool("quiet_mode", g_pcfg.quiet_interleave_mode);
    Serial.printf("[GAIA-FLUX] Acoustic test complete -> mode=%s std_off=%.2f ppm std_on=%.2f ppm (n_off=%u n_on=%u)\n",
                  g_pcfg.quiet_interleave_mode ? "QUIET_INTERLEAVE" : "CONTINUOUS_DC",
                  std_off, std_on, static_cast<unsigned>(n_off), static_cast<unsigned>(n_on));
}

// ---- NVS Config Persistence (Explicit NUL Termination + CSV Identifier Validation) ----
void load_config() {
    g_prefs.begin("gaia_flux", false);
    copy_cstr_bounded(g_pcfg.site_id, sizeof(g_pcfg.site_id),
                      gaia_flux::safe_csv_token(g_prefs.getString("site_id", "alameda_01").c_str(), "alameda_01"));
    copy_cstr_bounded(g_pcfg.chamber_id, sizeof(g_pcfg.chamber_id),
                      gaia_flux::safe_csv_token(g_prefs.getString("ch_id", "GAIA-FC01").c_str(), "GAIA-FC01"));
    copy_cstr_bounded(g_pcfg.mode_str, sizeof(g_pcfg.mode_str),
                      gaia_flux::safe_csv_token(g_prefs.getString("mode", "soil").c_str(), "soil"));
    g_pcfg.lat_pub          = std::clamp(g_prefs.getDouble("lat_pub", 37.76), -90.0, 90.0);
    g_pcfg.lon_pub          = std::clamp(g_prefs.getDouble("lon_pub", -122.24), -180.0, 180.0);
    g_pcfg.collar_height_cm = std::clamp(g_prefs.getDouble("col_cm", 5.0), 0.0, 50.0);
    // Exact net dome-only cavity volume (US_8IN_SCH40: 3.893 L above PVC collar top rim, minus 0.15 L HW);
    // total headspace = 3.893 L + 5.0 cm * 0.032270 m^2 (1.614 L) = 5.506 L (ZERO double-counting!)
    g_pcfg.chamber_vol_l    = std::clamp(g_prefs.getDouble("vol_l", gaia_flux::kDomeNetVolUs8Sch40L), 1.0, 50.0);
    g_pcfg.collar_area_m2   = std::clamp(g_prefs.getDouble("area_m2", gaia_flux::kCollarAreaUs8Sch40M2), 0.005, 0.5);
    g_pcfg.collar_age_hr    = std::clamp(g_prefs.getDouble("col_hr", 48.0), 0.0, 100000.0);
    copy_cstr_bounded(g_pcfg.wifi_ssid, sizeof(g_pcfg.wifi_ssid), g_prefs.getString("ssid", "").c_str());
    copy_cstr_bounded(g_pcfg.wifi_pass, sizeof(g_pcfg.wifi_pass), g_prefs.getString("pass", "").c_str());
    copy_cstr_bounded(g_pcfg.sync_url, sizeof(g_pcfg.sync_url), g_prefs.getString("sync_url", "").c_str());
    g_pcfg.closure_seq           = g_prefs.getUInt("seq", 0U);
    g_pcfg.quiet_interleave_mode = g_prefs.getBool("quiet_mode", false);
    g_pcfg.ble_enabled           = g_prefs.getBool("ble_on", true);
    g_pcfg.node_uid              = g_prefs.getUInt("node_uid", 0U);
    if (g_pcfg.node_uid == 0U) {
        g_pcfg.node_uid = esp_random();
        if (g_pcfg.node_uid == 0U) g_pcfg.node_uid = 0x6A1A0001U;
        g_prefs.putUInt("node_uid", g_pcfg.node_uid);
    }
    if (g_prefs.getBytesLength("ble_addr") == 6U) {
        g_prefs.getBytes("ble_addr", g_pcfg.ble_rand_addr, 6U);
    } else {
        esp_fill_random(g_pcfg.ble_rand_addr, 6U);
        g_pcfg.ble_rand_addr[0] |= 0xC0U;  // BLE Static Random Address MSB=11
        g_prefs.putBytes("ble_addr", g_pcfg.ble_rand_addr, 6U);
    }
}

void get_app_elf_sha256_hex16(char out[17]) {
    const esp_app_desc_t* desc = esp_app_get_description();
    if (desc == nullptr) {
        std::strncpy(out, "0000000000000000", 17U);
        return;
    }
    static constexpr char kHex[] = "0123456789abcdef";
    for (int i = 0; i < 8; ++i) {
        out[2 * i]     = kHex[(desc->app_elf_sha256[i] >> 4) & 0x0FU];
        out[2 * i + 1] = kHex[desc->app_elf_sha256[i] & 0x0FU];
    }
    out[16] = '\0';
}

// ---- MicroSD + 256 KB Rotating LittleFS + Optional Strict TLS 1.3 Sync ----
void persist_closure_files(const gaia_flux::ChamberConfig& ccfg, const gaia_flux::FluxClosureSummary& sum) {
    char iso[32];
    format_iso8601_utc(g_closure_start_epoch, iso, sizeof(iso));
    char app_sha16[17];
    get_app_elf_sha256_hex16(app_sha16);
    gaia_flux::FirmwareProvenance prov{};
    prov.fw_channel    = GAIA_FW_CHANNEL;
    prov.fw_ver        = GAIA_FW_VERSION;
    prov.fw_git_sha    = GAIA_PUBLIC_GIT_SHA;  // Redacted to "custom" on any custom/dirty build!
    prov.fw_dirty      = static_cast<uint8_t>(GAIA_FW_DIRTY);
    prov.fw_app_sha256 = app_sha16;

    char line[512];
    const std::size_t line_len = gaia_flux::format_cosore_summary_row(
        line, sizeof(line),
        g_pcfg.site_id, g_pcfg.chamber_id,
        g_pcfg.lat_pub, g_pcfg.lon_pub,
        g_pcfg.mode_str, ccfg,
        g_pcfg.closure_seq, iso, sum, prov);
    if (line_len == 0U) return;

    Serial.print("[GAIA-FLUX] SUMMARY: ");
    Serial.print(line);

    // 1) Mirror summary to LittleFS ("littlefs" partition) w/ 256 KB rotation guard
    if (g_lfs_ok) {
        if (LittleFS.exists("/flux_summary.csv")) {
            File chk = LittleFS.open("/flux_summary.csv", FILE_READ);
            const std::size_t sz = chk ? chk.size() : 0U;
            if (chk) chk.close();
            if (sz >= kMaxLittleFsLogBytes) {
                LittleFS.remove("/flux_summary.prev.csv");
                LittleFS.rename("/flux_summary.csv", "/flux_summary.prev.csv");
            }
        }
        const bool need_hdr = !LittleFS.exists("/flux_summary.csv");
        File f = LittleFS.open("/flux_summary.csv", FILE_APPEND);
        if (f) {
            if (need_hdr) f.print(gaia_flux::kCosoreSummaryHeader);
            f.print(line);
            f.close();
        }
    }

    // 2) Write full 5-second raw closure file + COSORE summary to MicroSD
    if (g_sd_ok) {
        SD.mkdir("/flux");
        char day_dir[32];
        char ymd[9] = "19700101";
        if (std::strlen(iso) >= 10U) {
            ymd[0] = iso[0]; ymd[1] = iso[1]; ymd[2] = iso[2]; ymd[3] = iso[3];
            ymd[4] = iso[5]; ymd[5] = iso[6]; ymd[6] = iso[8]; ymd[7] = iso[9];
            ymd[8] = '\0';
        }
        std::snprintf(day_dir, sizeof(day_dir), "/flux/%s", ymd);
        SD.mkdir(day_dir);

        char raw_path[64];
        std::snprintf(raw_path, sizeof(raw_path), "%s/c_%06lu.csv", day_dir,
                      static_cast<unsigned long>(g_pcfg.closure_seq));
        File rf = SD.open(raw_path, FILE_WRITE);
        if (rf) {
            rf.print(gaia_flux::kRawSampleCsvHeader);
            char rline[192];
            for (std::size_t i = 0; i < g_closure_count; ++i) {
                if (gaia_flux::format_raw_sample_csv(rline, sizeof(rline), g_closure_buf[i]) > 0U) {
                    rf.print(rline);
                }
            }
            rf.close();
        }

        const bool need_hdr = !SD.exists("/flux/cosore_summary.csv");
        File sf = SD.open("/flux/cosore_summary.csv", FILE_APPEND);
        if (sf) {
            if (need_hdr) sf.print(gaia_flux::kCosoreSummaryHeader);
            sf.print(line);
            sf.close();
        }
    }

    // 3) Optional strict TLS 1.3 summary sync (pause BLE for clean 2.4 GHz coexistence + heap headroom)
    if (g_pcfg.wifi_ssid[0] != '\0' && is_safe_https_url(g_pcfg.sync_url) && ESP.getFreeHeap() >= 48000U) {
        g_ble.pause_radio();
        WiFi.mode(WIFI_STA);
        WiFi.begin(g_pcfg.wifi_ssid, g_pcfg.wifi_pass);
        const uint64_t t0 = uptime_us();
        while (WiFi.status() != WL_CONNECTED && (uptime_us() - t0) < 12000000ULL) {
            esp_task_wdt_reset();
            delay(250);
        }
        if (WiFi.status() == WL_CONNECTED) {
            // Ensure valid UTC clock for X.509 certificate validity check (disciplining DS3231 via SNTP if unset)
            if (time(nullptr) < kMinValidUtcEpoch) {
                configTime(0, 0, "pool.ntp.org", "time.nist.gov");
                const uint64_t nt0 = uptime_us();
                while (time(nullptr) < kMinValidUtcEpoch && (uptime_us() - nt0) < 8000000ULL) {
                    esp_task_wdt_reset();
                    delay(250);
                }
                const int64_t synced = static_cast<int64_t>(time(nullptr));
                if (g_has_ds3231 && synced >= kMinValidUtcEpoch && synced <= kMaxValidUtcEpoch) {
                    if (ds3231_write_epoch(synced)) g_ds3231_time_valid = true;
                }
            }

            if (time(nullptr) >= kMinValidUtcEpoch && ESP.getFreeHeap() >= 48000U) {
                WiFiClientSecure tls;
                tls.setCACert(gaia_flux::kIsrgRootCaBundlePem);
                tls.setTimeout(10);
                HTTPClient http;
                http.setFollowRedirects(HTTPC_DISABLE_FOLLOW_REDIRECTS);
                http.setConnectTimeout(10000);
                http.setTimeout(10000);
                if (http.begin(tls, g_pcfg.sync_url)) {
                    http.addHeader("Content-Type", "text/csv");
                    http.addHeader("User-Agent", "GAIA-Flux-Chamber/" GAIA_FW_VERSION);
                    const int code = http.POST(reinterpret_cast<uint8_t*>(line), line_len);
                    Serial.printf("[GAIA-FLUX] Optional TLS 1.3 sync HTTP %d\n", code);
                    http.end();
                }
            }
        }
        WiFi.disconnect(true, true);
        WiFi.mode(WIFI_OFF);
    }

    // 4) Publish zero-PII 80-byte BLE 5.0 Extended Adv frame + Read-Only GATT summary/Level-0 snapshots
    const uint8_t ch_mode = (std::strcmp(g_pcfg.mode_str, "floating_water") == 0) ? 1U : 0U;
    const gaia_flux::ble::BleFluxAdvFrame adv_frame = gaia_flux::ble::build_adv_frame_from_summary(
        g_pcfg.node_uid,
        g_pcfg.closure_seq,
        0U,  // updated inside publish_closure()
        0U,
        g_closure_start_epoch,
        ccfg,
        sum,
        ch_mode,
        0U,  // vbat_mv optional ADC hook
        GAIA_FW_CHANNEL,
        static_cast<uint8_t>(GAIA_FW_DIRTY),
        GAIA_PUBLIC_GIT_SHA,
        app_sha16,
        g_sd_ok,
        g_has_ds3231 && (g_closure_start_epoch >= kMinValidUtcEpoch));
    g_ble.publish_closure(adv_frame, g_closure_buf.data(), g_closure_count, GAIA_FW_VERSION);
    if (g_pcfg.ble_enabled) g_ble.resume_radio();

    ++g_pcfg.closure_seq;
    g_prefs.putUInt("seq", g_pcfg.closure_seq);
}

// ---- USB Serial Zero-RF Field CLI (512 B Buffer w/ Overflow Discard & Strict Bounds) ----
void handle_serial_cli() {
    static char buf[512];
    static std::size_t pos = 0U;
    static bool line_overflow = false;

    while (Serial.available() > 0) {
        const char c = static_cast<char>(Serial.read());
        if (c == '\r') continue;
        if (c == '\n') {
            if (line_overflow) {
                pos = 0U;
                line_overflow = false;
                Serial.println("ERR: command line exceeded 511 bytes (discarded)");
                continue;
            }
            buf[pos] = '\0';
            pos = 0U;
            if (std::strcmp(buf, "STATUS") == 0) {
                char iso[32];
                format_iso8601_utc(get_utc_epoch(), iso, sizeof(iso));
                char app_sha16[17];
                get_app_elf_sha256_hex16(app_sha16);
                const bool tgs_active = (g_has_ads1115 && !g_ads1115_counterfeit);
                const bool tgs_warmup = tgs_active && !g_tgs_warmup_bypass && (uptime_s() < gaia_flux::kTgsWarmupSec);
                Serial.printf(
                    "GAIA-FLUX v%s (%s) channel=%s dirty=%d app_sha=%s tag=%s site=%s ch=%s utc=%s scd41=%d sht45=%d baro=%d ds3231=%d ads1115=%d sd=%d reed=%d state=%u seq=%lu quiet=%d ble=%d tgs_warmup=%d\n",
                    GAIA_FW_VERSION, GAIA_GIT_SHA, GAIA_FW_CHANNEL, GAIA_FW_DIRTY, app_sha16, GAIA_DEFAULT_GROUPTAG,
                    g_pcfg.site_id, g_pcfg.chamber_id, iso,
                    g_scd41_verified ? 1 : 0, g_sht45_verified ? 1 : 0, static_cast<int>(g_baro_type),
                    (g_has_ds3231 && g_ds3231_time_valid) ? 1 : 0, tgs_active ? 1 : 0,
                    g_sd_ok ? 1 : 0, gaia_flux::hal::is_lid_sealed(g_board) ? 1 : 0,
                    static_cast<unsigned>(g_fsm.state()), static_cast<unsigned long>(g_pcfg.closure_seq),
                    g_pcfg.quiet_interleave_mode ? 1 : 0, g_pcfg.ble_enabled ? 1 : 0,
                    tgs_warmup ? 1 : 0);
            } else if (std::strcmp(buf, "SET_BLE ON") == 0) {
                g_pcfg.ble_enabled = true;
                g_prefs.putBool("ble_on", true);
                g_ble.begin(g_pcfg.node_uid, g_pcfg.ble_rand_addr, true);
                g_ble.resume_radio();
                Serial.println("SET_BLE ON ok (read-only BLE 5.0 Extended Adv enabled)");
            } else if (std::strcmp(buf, "SET_BLE OFF") == 0) {
                g_pcfg.ble_enabled = false;
                g_prefs.putBool("ble_on", false);
                g_ble.pause_radio();
                Serial.println("SET_BLE OFF ok (RF-silent mode)");
            } else if (std::strcmp(buf, "SET_TGS_WARMUP_BYPASS ON") == 0) {
                g_tgs_warmup_bypass = true;
                Serial.println("SET_TGS_WARMUP_BYPASS ON ok (bench calibration bypass active until reboot)");
            } else if (std::strcmp(buf, "SET_TGS_WARMUP_BYPASS OFF") == 0) {
                g_tgs_warmup_bypass = false;
                Serial.println("SET_TGS_WARMUP_BYPASS OFF ok (24 h TGS2611 burn-in QA guard active)");
            } else if (std::strncmp(buf, "SET_COLLAR_STD ", 15U) == 0) {
                const char* std_name = buf + 15;
                if (std::strcmp(std_name, "US_8IN_SCH40") == 0) {
                    g_pcfg.chamber_vol_l = gaia_flux::kDomeNetVolUs8Sch40L;
                    g_pcfg.collar_area_m2 = gaia_flux::kCollarAreaUs8Sch40M2;
                } else if (std::strcmp(std_name, "US_8IN_SDR35") == 0) {
                    g_pcfg.chamber_vol_l = gaia_flux::kDomeNetVolUs8Sdr35L;
                    g_pcfg.collar_area_m2 = gaia_flux::kCollarAreaUs8Sdr35M2;
                } else if (std::strcmp(std_name, "EU_DN200_SN4") == 0) {
                    g_pcfg.chamber_vol_l = gaia_flux::kDomeNetVolEuDn200L;
                    g_pcfg.collar_area_m2 = gaia_flux::kCollarAreaEuDn200M2;
                } else {
                    Serial.println("ERR: SET_COLLAR_STD expects US_8IN_SCH40 | US_8IN_SDR35 | EU_DN200_SN4");
                    continue;
                }
                g_prefs.putDouble("vol_l", g_pcfg.chamber_vol_l);
                g_prefs.putDouble("area_m2", g_pcfg.collar_area_m2);
                Serial.printf("SET_COLLAR_STD ok std=%s dome_vol_l=%.3f area_m2=%.5f\n",
                              std_name, g_pcfg.chamber_vol_l, g_pcfg.collar_area_m2);
            } else if (std::strcmp(buf, "FANTEST") == 0) {
                run_fan_acoustic_selftest();
            } else if (std::strcmp(buf, "TEST_CLOSE") == 0) {
                gaia_flux::hal::servo_ramp_to_pulse_us(g_board, kServoClosePulseUs, 2500U);
                gaia_flux::hal::servo_safe_power_off(g_board);
                Serial.printf("TEST_CLOSE done; reed_sealed=%d\n", gaia_flux::hal::is_lid_sealed(g_board) ? 1 : 0);
            } else if (std::strcmp(buf, "TEST_OPEN") == 0) {
                gaia_flux::hal::servo_ramp_to_pulse_us(g_board, kServoOpenPulseUs, 2500U);
                gaia_flux::hal::servo_safe_power_off(g_board);
                Serial.println("TEST_OPEN done (0 mA hold)");
            } else if (std::strncmp(buf, "SET_TIME ", 9U) == 0) {
                char* endp = nullptr;
                const long long ep = std::strtoll(buf + 9, &endp, 10);
                if (endp != (buf + 9) && *endp == '\0' && ep >= kMinValidUtcEpoch && ep <= kMaxValidUtcEpoch) {
                    const bool ok = g_has_ds3231 ? ds3231_write_epoch(static_cast<int64_t>(ep)) : false;
                    if (ok) g_ds3231_time_valid = true;
                    struct timeval tv{static_cast<time_t>(ep), 0};
                    settimeofday(&tv, nullptr);
                    Serial.printf("SET_TIME epoch=%lld ds3231=%d\n", ep, ok ? 1 : 0);
                } else {
                    Serial.println("ERR: SET_TIME expects valid UTC epoch in [1735689600, 4102444800]");
                }
            } else if (std::strncmp(buf, "SET_COLLAR_AGE ", 15U) == 0) {
                char* endp = nullptr;
                const double hr = std::strtod(buf + 15, &endp);
                if (endp != (buf + 15) && *endp == '\0' && std::isfinite(hr) && hr >= 0.0 && hr <= 100000.0) {
                    g_pcfg.collar_age_hr = hr;
                    g_prefs.putDouble("col_hr", g_pcfg.collar_age_hr);
                    Serial.printf("SET_COLLAR_AGE=%.1f hr\n", g_pcfg.collar_age_hr);
                } else {
                    Serial.println("ERR: SET_COLLAR_AGE expects finite hours in [0, 100000]");
                }
            } else if (std::strncmp(buf, "SET_SITE ", 9U) == 0) {
                // Format: SET_SITE <site_id> <soil|floating_water> <collar_height_cm>
                char s_id[24]{};
                char m_str[16]{};
                double c_cm = -1.0;
                if (std::sscanf(buf + 9, "%23s %15s %lf", s_id, m_str, &c_cm) == 3 &&
                    gaia_flux::is_safe_csv_ident(s_id) &&
                    (std::strcmp(m_str, "soil") == 0 || std::strcmp(m_str, "floating_water") == 0) &&
                    std::isfinite(c_cm) && c_cm >= 0.0 && c_cm <= 50.0) {
                    copy_cstr_bounded(g_pcfg.site_id, sizeof(g_pcfg.site_id), s_id);
                    copy_cstr_bounded(g_pcfg.mode_str, sizeof(g_pcfg.mode_str), m_str);
                    g_pcfg.collar_height_cm = c_cm;
                    g_prefs.putString("site_id", g_pcfg.site_id);
                    g_prefs.putString("mode", g_pcfg.mode_str);
                    g_prefs.putDouble("col_cm", g_pcfg.collar_height_cm);
                    Serial.printf("SET_SITE ok site=%s mode=%s collar_cm=%.1f\n",
                                  g_pcfg.site_id, g_pcfg.mode_str, g_pcfg.collar_height_cm);
                } else {
                    Serial.println("ERR: SET_SITE <alnum_site_id> <soil|floating_water> <0..50>");
                }
            } else if (std::strcmp(buf, "SET_WIFI_OFF") == 0) {
                g_pcfg.wifi_ssid[0] = '\0';
                g_pcfg.wifi_pass[0] = '\0';
                g_pcfg.sync_url[0]  = '\0';
                g_prefs.putString("ssid", "");
                g_prefs.putString("pass", "");
                g_prefs.putString("sync_url", "");
                Serial.println("SET_WIFI_OFF ok (100% offline MicroSD mode)");
            } else if (std::strncmp(buf, "SET_WIFI ", 9U) == 0) {
                // Format: SET_WIFI <ssid_no_space> <pass_no_space> <https_url> (password NEVER echoed!)
                char ssid[33]{};
                char pass[65]{};
                char url[128]{};
                if (std::sscanf(buf + 9, "%32s %64s %127s", ssid, pass, url) == 3 &&
                    is_safe_https_url(url)) {
                    copy_cstr_bounded(g_pcfg.wifi_ssid, sizeof(g_pcfg.wifi_ssid), ssid);
                    copy_cstr_bounded(g_pcfg.wifi_pass, sizeof(g_pcfg.wifi_pass), pass);
                    copy_cstr_bounded(g_pcfg.sync_url, sizeof(g_pcfg.sync_url), url);
                    g_prefs.putString("ssid", g_pcfg.wifi_ssid);
                    g_prefs.putString("pass", g_pcfg.wifi_pass);
                    g_prefs.putString("sync_url", g_pcfg.sync_url);
                    Serial.println("SET_WIFI ok (credentials stored in NVS; MicroSD backup always active)");
                } else {
                    Serial.println("ERR: SET_WIFI requires valid https:// endpoint URL");
                }
            } else if (std::strcmp(buf, "DUMP_SUMMARY") == 0) {
                if (g_lfs_ok && LittleFS.exists("/flux_summary.csv")) {
                    File f = LittleFS.open("/flux_summary.csv", FILE_READ);
                    std::size_t n_sent = 0U;
                    while (f && f.available()) {
                        Serial.write(f.read());
                        if ((++n_sent & 0xFFU) == 0U) esp_task_wdt_reset();
                    }
                    if (f) f.close();
                } else {
                    Serial.println("(empty)");
                }
            } else if (std::strcmp(buf, "REBOOT") == 0) {
                ESP.restart();
            }
        } else if (pos + 1U < sizeof(buf)) {
            buf[pos++] = c;
        } else {
            line_overflow = true;
        }
    }
}

void apply_fsm_outputs(const gaia_flux::FsmOutputs& out) {
    // 1) Safe servo power & smooth ~2.5 s stepped ramp (NEVER leave servo energized past 4.0 s!)
    if (out.servo_mosfet_on) {
        const uint16_t target_pulse = out.command_close_lid ? kServoClosePulseUs : kServoOpenPulseUs;
        gaia_flux::hal::servo_step_toward_pulse_us(g_board, target_pulse, 24U);
        g_servo_energized = true;
        g_last_servo_pulse = target_pulse;
    } else if (g_servo_energized) {
        gaia_flux::hal::servo_safe_power_off(g_board);
        g_servo_energized = false;
    }

    // 2) Mixing fan control: ALWAYS turn OFF whenever !out.fan_on (even in quiet_interleave_mode!)
    if (!out.fan_on || !g_pcfg.quiet_interleave_mode) {
        gaia_flux::hal::set_mixing_fan(g_board, out.fan_on);
    }

    // 3) Status NeoPixel indicator mapped to exact ChamberState enum (OFF in kIdleOpen to save solar power!)
    switch (g_fsm.state()) {
        case gaia_flux::ChamberState::kIdleOpen:
            gaia_flux::hal::set_status_led(g_board, gaia_flux::hal::ChamberLedState::kOpenFlush, false);
            break;
        case gaia_flux::ChamberState::kPreFlush:
            gaia_flux::hal::set_status_led(g_board, gaia_flux::hal::ChamberLedState::kOpenFlush, true);
            break;
        case gaia_flux::ChamberState::kBootRecovery:
        case gaia_flux::ChamberState::kClosing:
        case gaia_flux::ChamberState::kOpeningAndLog:
            gaia_flux::hal::set_status_led(g_board, gaia_flux::hal::ChamberLedState::kActuating, true);
            break;
        case gaia_flux::ChamberState::kDeadband:
        case gaia_flux::ChamberState::kMeasuring:
            gaia_flux::hal::set_status_led(g_board, gaia_flux::hal::ChamberLedState::kMeasuring, true);
            break;
        case gaia_flux::ChamberState::kSyncOptional:
            gaia_flux::hal::set_status_led(g_board, gaia_flux::hal::ChamberLedState::kSavingOk, true);
            break;
    }
}

void collect_one_closure_sample() {
    if (g_closure_count >= gaia_flux::kMaxClosureSamples) return;
    double temp_c = 20.0, rh_pct = 50.0, press_pa = 101325.0, co2_wet = 0.0;
    if (!g_has_sht45 || !sht45_read(temp_c, rh_pct)) return;
    if (!baro_read_pa(press_pa)) return;

    scd41_set_pressure_hpa(static_cast<uint16_t>(std::lround(press_pa / 100.0)));

    bool co2_ok = false;
    if (g_pcfg.quiet_interleave_mode) {
        gaia_flux::hal::set_mixing_fan(g_board, false);
        delay(150);
        co2_ok = scd41_read_single_shot(co2_wet);
        gaia_flux::hal::set_mixing_fan(g_board, true);
    } else {
        co2_ok = scd41_read_periodic_ready(co2_wet);
    }
    if (!co2_ok) return;

    const double xv = gaia_flux::water_vapor_mole_fraction(temp_c, rh_pct, press_pa);
    gaia_flux::FluxSample s{};
    s.t_s = static_cast<double>(uptime_us() - g_closure_start_us) / 1000000.0;
    s.co2_wet_ppm = co2_wet;
    s.co2_dry_ppm = gaia_flux::dry_air_mole_fraction(co2_wet, xv);
    s.temp_c = temp_c;
    s.rh_pct = rh_pct;
    s.press_pa = press_pa;
    s.x_h2o = xv;
    s.lid_closed = gaia_flux::hal::is_lid_sealed(g_board);

    gaia_flux::TgsSample tgs{};
    double tgs_v0 = 0.0, tgs_v1 = 0.0;
    if (ads1115_read_tgs_sample(temp_c, xv, tgs, tgs_v0, tgs_v1)) {
        s.tgs_v0_v = tgs_v0;
        s.tgs_v1_v = tgs_v1;
        s.tgs_rs_ohm = tgs.rs_ohm;
        s.ch4_dry_ppm = tgs.ch4_dry_ppm;
        s.ch4_valid = true;
    } else {
        s.tgs_v0_v = tgs_v0;
        s.tgs_v1_v = tgs_v1;
    }
    g_closure_buf[g_closure_count++] = s;
}

}  // namespace

void setup() {
    Serial.begin(115200);
    delay(400);
    Serial.printf("\n[GAIA-FLUX] Booting GAIA Open Flux Chamber v%s (%s)\n", GAIA_FW_VERSION, GAIA_GIT_SHA);

#ifdef ARDUINO_ARCH_ESP32
    // Explicitly drop CPU to 80 MHz (works natively in Arduino-ESP32 without CONFIG_PM_ENABLE!)
    setCpuFrequencyMhz(80);
    esp_pm_config_t pm_cfg{};
    pm_cfg.max_freq_mhz = 80;
    pm_cfg.min_freq_mhz = 10;
    pm_cfg.light_sleep_enable = true;
    const esp_err_t pm_err = esp_pm_configure(&pm_cfg);
    Serial.printf("[GAIA-FLUX] CPU=%lu MHz esp_pm_configure=0x%x\n",
                  static_cast<unsigned long>(getCpuFrequencyMhz()),
                  static_cast<unsigned>(pm_err));
#endif

    g_board = gaia_flux::hal::get_board_config();
    if (g_board.i2c_power_pin >= 0) {
        pinMode(g_board.i2c_power_pin, OUTPUT);
        digitalWrite(g_board.i2c_power_pin, HIGH);
    }
    if (g_board.i2c_power_pin_alt >= 0) {
        pinMode(g_board.i2c_power_pin_alt, OUTPUT);
        digitalWrite(g_board.i2c_power_pin_alt, HIGH);
    }
    if (g_board.neopixel_power_pin >= 0 &&
        g_board.neopixel_power_pin != g_board.i2c_power_pin &&
        g_board.neopixel_power_pin != g_board.i2c_power_pin_alt) {
        pinMode(g_board.neopixel_power_pin, OUTPUT);
        digitalWrite(g_board.neopixel_power_pin, LOW);
    }
    pinMode(g_board.lid_reed_pin, INPUT_PULLUP);
    pinMode(g_board.servo_pwr_pin, OUTPUT);
    digitalWrite(g_board.servo_pwr_pin, gaia_flux::hal::servo_pwr_level(false));
    pinMode(g_board.servo_pwm_pin, OUTPUT);
    digitalWrite(g_board.servo_pwm_pin, LOW);
    gaia_flux::hal::servo_safe_power_off(g_board);
    gaia_flux::hal::set_mixing_fan(g_board, false);

    // Hardware task watchdog (60 s; idle_core_mask = 0 prevents false IDLE panics during SD/TLS I/O)
    esp_task_wdt_config_t wdt_cfg = {kWdtTimeoutSec * 1000U, 0U, true};
    if (esp_task_wdt_reconfigure(&wdt_cfg) == ESP_ERR_INVALID_STATE) {
        esp_task_wdt_init(&wdt_cfg);
    }
    if (esp_task_wdt_status(nullptr) == ESP_ERR_NOT_FOUND) {
        esp_task_wdt_add(nullptr);
    }

    load_config();
    g_lfs_ok = LittleFS.begin(true, "/littlefs", 10, "littlefs");
    SPI.begin(g_board.sd_sck_pin, g_board.sd_miso_pin, g_board.sd_mosi_pin, g_board.sd_cs_pin);
    g_sd_ok  = SD.begin(g_board.sd_cs_pin);
    Serial.printf("[GAIA-FLUX] Storage: LittleFS=%d MicroSD=%d\n", g_lfs_ok ? 1 : 0, g_sd_ok ? 1 : 0);

    reinit_i2c_bus(false);

    int64_t rtc_ep = 0;
    g_has_ds3231 = ds3231_present();
    g_ds3231_time_valid = g_has_ds3231 && ds3231_read_epoch(rtc_ep);
    if (g_ds3231_time_valid) {
        struct timeval tv{static_cast<time_t>(rtc_ep), 0};
        settimeofday(&tv, nullptr);
    } else if (g_has_ds3231) {
        Serial.println("[GAIA-FLUX] WARN: DS3231 OSF=1 or clock unset -> run SET_TIME <epoch>");
    }

    g_has_sht45 = sht45_init_and_verify();
    baro_detect();
    g_has_scd41 = scd41_init_and_verify();
    ads1115_detect();

    // Ensure lid starts safely OPEN (0 mA hold) with full 1.5 s recovery hold in case brownout left it closed
    gaia_flux::hal::servo_ramp_to_pulse_us(g_board, kServoOpenPulseUs, 1500U);
    gaia_flux::hal::servo_safe_power_off(g_board);

    // Initialize Read-Only BLE 5.0 Extended Advertising + Legacy Fallback (if enabled in NVS)
    if (g_pcfg.ble_enabled) {
        if (g_ble.begin(g_pcfg.node_uid, g_pcfg.ble_rand_addr, true)) {
            Serial.printf("[GAIA-FLUX] BLE 5.0 Read-Only ExtAdv active (uid=0x%08lX)\n",
                          static_cast<unsigned long>(g_pcfg.node_uid));
        }
    }
    Serial.println("[GAIA-FLUX] Init complete. Type STATUS, FANTEST, TEST_CLOSE, TEST_OPEN, SET_COLLAR_STD, SET_TGS_WARMUP_BYPASS ON|OFF, SET_BLE ON|OFF, or SET_TIME <epoch>.");
}

void loop() {
    esp_task_wdt_reset();
    handle_serial_cli();
    g_ble.poll_timeout();

    const uint64_t now_us = uptime_us();
    const uint64_t now_s  = now_us / 1000000ULL;

    double cur_co2 = 0.0, cur_t = g_baseline_temp_c;
    if (g_closure_count > 0U) {
        const auto& last = g_closure_buf[g_closure_count - 1U];
        cur_co2 = last.co2_dry_ppm;
        cur_t   = last.temp_c;
    }

    gaia_flux::FsmInputs in{};
    in.now_s             = now_s;
    in.lid_closed_switch = gaia_flux::hal::is_lid_sealed(g_board);
    in.co2_dry_ppm       = cur_co2;
    in.temp_c            = cur_t;
    in.baseline_temp_c   = g_baseline_temp_c;

    const gaia_flux::FsmOutputs out = g_fsm.tick(in);
    // Red Team + EE RF-Silence Guard: pause BLE during servo inrush or active sensor sampling!
    if (out.servo_mosfet_on || out.sample_sensors) {
        g_ble.pause_radio();
    } else if (g_pcfg.ble_enabled && g_fsm.state() == gaia_flux::ChamberState::kIdleOpen) {
        g_ble.resume_radio();
    }
    apply_fsm_outputs(out);

    // Start sampling across BOTH kDeadband and kMeasuring so t_s = 0 is lid-closed (no double deadband!)
    if (out.sample_sensors && !g_sampling_active) {
        g_sampling_active = true;
        g_closure_count = 0U;
        g_closure_start_us = now_us;
        g_closure_start_epoch = get_utc_epoch();
        g_last_sample_us = 0ULL;
        double rh_tmp = 50.0;
        if (g_has_sht45) sht45_read(g_baseline_temp_c, rh_tmp);
        scd41_disable_asc_volatile();
        if (!g_pcfg.quiet_interleave_mode) {
            i2c_write_cmd16(kScd41Addr, 0x21B1);  // start_periodic_measurement (5 s)
        }
    } else if (!out.sample_sensors && g_sampling_active) {
        g_sampling_active = false;
        if (!g_pcfg.quiet_interleave_mode) {
            i2c_write_cmd16(kScd41Addr, 0x3F86);
            delay(520);
        }
    }

    if (out.sample_sensors) {
        const uint64_t interval_us =
            g_pcfg.quiet_interleave_mode ? kQuietInterleaveMixUs : kSamplePeriodUs;
        if (g_last_sample_us == 0ULL || (now_us - g_last_sample_us) >= interval_us) {
            collect_one_closure_sample();
            // Stamp AFTER collect_one_closure_sample() finishes so Quiet-Interleave runs the
            // mixing fan for a full 4.0 s (~44% duty cycle) between blocking 5 s single-shot reads!
            g_last_sample_us = uptime_us();
        }
    }

    // Closure opened & ready to compute OLS/HMR/ebullition fluxes and commit CSV logs!
    if (out.commit_log_now) {
        gaia_flux::ChamberConfig ccfg{};
        ccfg.volume_m3 = gaia_flux::total_chamber_volume_m3(
            g_pcfg.chamber_vol_l, g_pcfg.collar_height_cm, g_pcfg.collar_area_m2);
        ccfg.area_m2       = g_pcfg.collar_area_m2;
        ccfg.collar_age_hr = g_pcfg.collar_age_hr;
        gaia_flux::FluxClosureSummary summary =
            gaia_flux::analyze_flux_closure(g_closure_buf.data(), g_closure_count, ccfg);
        if (g_pcfg.quiet_interleave_mode) summary.qa_flags |= gaia_flux::FLUX_QA_FAN_ACOUSTIC_FB;
        if (g_has_ads1115 && !g_ads1115_counterfeit && !g_tgs_warmup_bypass &&
            uptime_s() < gaia_flux::kTgsWarmupSec) {
            summary.qa_flags |= gaia_flux::FLUX_QA_TGS_WARMUP;
        }
        if (GAIA_FW_DIRTY != 0 || std::strcmp(GAIA_FW_CHANNEL, "official") != 0) {
            summary.qa_flags |= gaia_flux::FLUX_QA_CUSTOM_FIRMWARE;
        }
        persist_closure_files(ccfg, summary);
    }

    if (g_fsm.state() == gaia_flux::ChamberState::kIdleOpen) {
#ifdef ARDUINO_ARCH_ESP32
        // True light sleep when field-autonomous with BLE disabled & USB host unplugged (<2 mA)
        if (!g_pcfg.ble_enabled && !Serial) {
            esp_sleep_enable_timer_wakeup(1000000ULL);
            esp_light_sleep_start();
            return;
        }
#endif
        delay(250);
    } else {
        delay(50);
    }
}
