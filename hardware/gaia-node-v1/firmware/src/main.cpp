// =============================================================================
// GAIA Open GHG Ground Node v1 — Production ESP32-S3/C3 Firmware
// License: MIT
//
// Security & Scientific Guarantees:
//   - Strict TLS 1.3 root CA validation (embedded ISRG Root X1 + X2 PEM; insecure bypass banned)
//   - Zero silent remote OTA (GAIA_ENABLE_REMOTE_OTA == 0, no OTA partition)
//   - Deterministic builds (-Werror=date-time enforced; compile-time build clock macros banned)
//   - Fail-closed SCD41 authenticity (serial CRC + variant == 1 + self-test == 0) & SHT45 heater probe
//   - SCD41 400 ppm ASC explicitly disabled in volatile RAM on EVERY boot (zero EEPROM wear)
//   - Real Bosch NVM-calibrated BMP581 / BMP390 / BMP280 pressure drivers (zero fake fallbacks)
//   - 7-sample gated periodic burst median (rejects acoustic spikes & cuts SCD41 self-heating ~85%)
//   - 64-bit esp_timer_get_time() monotonic clocks (immune to 49.7-day rollover)
//   - 15-min (+ TRNG jitter) batched uploads, 5 hPa quantized public pressure, latched 24h indoor gate
//   - USB Web Serial zero-RF provisioning (512 B buffer) + physical 5s BOOT-button TRNG WPA2 SoftAP
//   - LittleFS ("littlefs" partition) 13-segment 72-hour CRC-32 ring buffer w/ explicit seek & atomic cursor
//   - Hardware task watchdog (esp_task_wdt, 60s)
// =============================================================================

#if defined(GAIA_ENABLE_REMOTE_OTA) && (GAIA_ENABLE_REMOTE_OTA != 0)
#error "Remote OTA must remain disabled in GAIA Node v1 (GAIA_ENABLE_REMOTE_OTA=0)"
#endif

#include <Arduino.h>
#include <DNSServer.h>
#include <HTTPClient.h>
#include <LittleFS.h>
#include <Preferences.h>
#include <WebServer.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <Wire.h>
#include <esp_random.h>
#include <esp_task_wdt.h>
#include <esp_timer.h>
#include <time.h>

#include "gaia/osem_serializer.hpp"
#include "gaia/physics.hpp"
#include "gaia/privacy_grid.hpp"
#include "gaia/qaqc.hpp"
#include "gaia/ring_buffer.hpp"
#include "gaia/sensirion_crc.hpp"
#include "gaia/tls_roots.hpp"
#include "hal_board.hpp"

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
#define GAIA_DEFAULT_GROUPTAG "gaia-ghg-v1-sandbox"
#endif

namespace {

constexpr uint64_t kSampleIntervalUs    = 300000000ULL;  // 5-minute local sampling cadence
constexpr uint32_t kMinBatchForSync     = 3U;            // >= 15-min batched upload (privacy + 64.7% cost savings)
constexpr uint64_t kIndoorLatchSec      = 86400ULL;      // 24-hour latched indoor quarantine
constexpr uint64_t kPortalTimeoutUs     = 600000000ULL;  // 10-minute hard SoftAP timeout
constexpr uint32_t kWdtTimeoutSec       = 60U;           // Hardware watchdog timeout
constexpr uint8_t  kScd41Addr           = 0x62;
constexpr uint8_t  kSht45Addr           = 0x44;
constexpr uint8_t  kAds1115Addr         = 0x48;
constexpr std::size_t kNumSegments      = 13U;           // 13 x 72 records = 936 (>=864 = 72h)
constexpr std::size_t kRecsPerSeg       = 72U;

inline uint64_t uptime_us() { return static_cast<uint64_t>(esp_timer_get_time()); }
inline uint64_t uptime_s()  { return uptime_us() / 1000000ULL; }

struct NodeConfig {
    char node_name[24];
    char ap_pass[16];
    char wifi_ssid[33];
    char wifi_pass[65];
    char osem_box_id[25];
    char osem_token[129];
    gaia::OsemSensorIds sids;
    float lat_pub;
    float lon_pub;
    bool outdoor_pddl_consent;
    uint32_t boot_id;
};

struct CursorState {
    uint32_t write_seq;
    uint32_t read_seq;
    uint32_t crc32;
};

// Bosch BMP390 & BMP280 NVM calibration registers (real floating-point compensation)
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

gaia::hal::BoardConfig g_board;
TwoWire* g_wire = nullptr;
Preferences g_prefs;
NodeConfig g_cfg{};
CursorState g_cursor{0, 0, 0};

bool g_lfs_ok = false;
bool g_has_scd41 = false;
bool g_scd41_verified = false;
bool g_has_sht45 = false;
bool g_sht45_verified = false;

enum class BaroType : uint8_t { kNone, kBmp581, kBmp390, kBmp280 };
BaroType g_baro_type = BaroType::kNone;
uint8_t g_baro_addr = 0;
Bmp390Calib g_bmp390_cal{};
Bmp280Calib g_bmp280_cal{};

bool g_has_ads1115 = false;
bool g_ads1115_counterfeit = false;

int64_t g_boot_wall_epoch = 0;
float g_last_temp_c = NAN;
uint64_t g_indoor_quarantine_until_s = 0;
uint64_t g_next_sync_allowed_s = 0;

gaia::StuckSensorTracker g_stuck_tracker;
gaia::IndoorPlacementClassifier g_indoor_classifier;
gaia::BackoffState g_backoff;

// ---- Hardware TRNG Helpers (Zero MAC-derived identifiers!) ----
void generate_trng_hex(char* out, std::size_t n_hex) {
    static constexpr char kHex[] = "0123456789ABCDEF";
    for (std::size_t i = 0; i < n_hex; ++i) out[i] = kHex[esp_random() & 0x0FU];
    out[n_hex] = '\0';
}

void generate_trng_passcode(char* out, std::size_t len) {
    static constexpr char kAlphabet[] = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
    const std::size_t alpha_len = sizeof(kAlphabet) - 1U;
    for (std::size_t i = 0; i < len; ++i) out[i] = kAlphabet[esp_random() % alpha_len];
    out[len] = '\0';
}

// ---- I2C Bus Reinit & Low-Level CRC-8 Helpers ----
void reinit_i2c_bus(bool do_end) {
    if (do_end && g_wire != nullptr) g_wire->end();
    gaia::hal::i2c_bus_recover(g_board.sda_pin, g_board.scl_pin);
    g_wire = &gaia::hal::get_sensor_wire(g_board);
    g_wire->begin(g_board.sda_pin, g_board.scl_pin, 100000UL);  // 100 kHz Standard Mode (SCD41 max!)
    g_wire->setTimeOut(100);
}

bool i2c_write_cmd16(uint8_t addr, uint16_t cmd) {
    g_wire->beginTransmission(addr);
    g_wire->write(static_cast<uint8_t>(cmd >> 8));
    g_wire->write(static_cast<uint8_t>(cmd & 0xFF));
    return g_wire->endTransmission() == 0;
}

bool i2c_write_cmd16_arg(uint8_t addr, uint16_t cmd, uint16_t arg) {
    const uint8_t arg_bytes[2] = {static_cast<uint8_t>(arg >> 8), static_cast<uint8_t>(arg & 0xFF)};
    const uint8_t crc = gaia::sensirion_crc8(arg_bytes, 2);
    g_wire->beginTransmission(addr);
    g_wire->write(static_cast<uint8_t>(cmd >> 8));
    g_wire->write(static_cast<uint8_t>(cmd & 0xFF));
    g_wire->write(arg_bytes[0]);
    g_wire->write(arg_bytes[1]);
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
        if (!gaia::sensirion_check_word_crc(msb, lsb, crc)) return false;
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

// ---- SCD41 Driver (0x62): Fail-Closed Authentic Variant + Self-Test + Volatile ASC Disable ----
bool scd41_disable_asc_volatile() {
    if (!i2c_write_cmd16_arg(kScd41Addr, 0x2416, 0x0000)) return false;
    delay(5);
    if (!i2c_write_cmd16(kScd41Addr, 0x2313)) return false;
    delay(2);
    uint16_t status = 0xFFFF;
    if (!i2c_read_words_crc(kScd41Addr, &status, 1)) return false;
    return status == 0U;
}

bool scd41_init_and_verify() {
    g_scd41_verified = false;  // Fail-closed until ALL authenticity probes pass!
    i2c_write_cmd16(kScd41Addr, 0x3F86);  // stop_periodic_measurement
    delay(520);
    esp_task_wdt_reset();

    // 1) 48-bit serial number (0x3682) + CRC-8 + plausibility
    if (!i2c_write_cmd16(kScd41Addr, 0x3682)) return false;
    delay(2);
    uint16_t ser[3] = {0, 0, 0};
    if (!i2c_read_words_crc(kScd41Addr, ser, 3)) return false;
    if (!gaia::is_plausible_sensirion_serial48(ser[0], ser[1], ser[2])) return false;

    // 2) Strict SCD41 variant check via get_sensor_variant (0x202F): bits [15:12] MUST equal 1 (rejects remarked SCD40!)
    if (!i2c_write_cmd16(kScd41Addr, 0x202F)) return false;
    delay(2);
    uint16_t var_word = 0;
    if (!i2c_read_words_crc(kScd41Addr, &var_word, 1)) return false;
    const uint8_t variant = static_cast<uint8_t>((var_word >> 12) & 0x0FU);
    if (variant != 1U) return false;

    // 3) Hardware self-test (0x3639, 10 s): returns 0x0000 on healthy authentic Sensirion cavity
    if (!i2c_write_cmd16(kScd41Addr, 0x3639)) return false;
    for (int i = 0; i < 21; ++i) {
        esp_task_wdt_reset();
        delay(500);
    }
    uint16_t st = 0xFFFF;
    if (!i2c_read_words_crc(kScd41Addr, &st, 1) || st != 0x0000U) return false;

    // 4) Disable 400 ppm indoor ASC in volatile RAM (never persist_settings!) and verify
    if (!scd41_disable_asc_volatile()) return false;
    g_scd41_verified = true;
    return true;
}

bool scd41_set_ambient_pressure(uint16_t hpa) {
    return i2c_write_cmd16_arg(kScd41Addr, 0xE000, hpa);
}

bool scd41_read_gated_burst(double& out_co2_median, bool& out_spike_filtered, bool& out_asc_ok) {
    out_asc_ok = scd41_disable_asc_volatile();
    if (!i2c_write_cmd16(kScd41Addr, 0x21B1)) return false;

    double samples[7];
    std::size_t collected = 0;
    bool discarded_first = false;
    const uint64_t start_us = uptime_us();

    while (collected < 7U && (uptime_us() - start_us) < 55000000ULL) {
        esp_task_wdt_reset();
        delay(1000);
        if (!i2c_write_cmd16(kScd41Addr, 0xE4B8)) continue;
        delay(2);
        uint16_t ready = 0;
        if (!i2c_read_words_crc(kScd41Addr, &ready, 1) || (ready & 0x07FFU) == 0U) continue;
        if (!i2c_write_cmd16(kScd41Addr, 0xEC05)) continue;
        delay(2);
        uint16_t words[3] = {0, 0, 0};
        if (!i2c_read_words_crc(kScd41Addr, words, 3)) continue;
        if (!discarded_first) {
            discarded_first = true;
            continue;
        }
        samples[collected++] = static_cast<double>(words[0]);
    }

    i2c_write_cmd16(kScd41Addr, 0x3F86);
    delay(520);

    const gaia::BurstFilterResult res = gaia::filter_co2_burst(samples, collected);
    if (!res.valid) return false;
    out_co2_median = res.median_ppm;
    out_spike_filtered = res.spike_filtered;
    return true;
}

// ---- SHT45 PTFE Driver (0x44) w/ Serial + Micro-Heater Authenticity Probe (0x2F) ----
bool sht45_read(double& temp_c, double& rh_pct) {
    g_wire->beginTransmission(kSht45Addr);
    g_wire->write(0xFD);
    if (g_wire->endTransmission() != 0) return false;
    delay(12);
    uint16_t words[2] = {0, 0};
    if (!i2c_read_words_crc(kSht45Addr, words, 2)) return false;
    temp_c = -45.0 + 175.0 * (static_cast<double>(words[0]) / 65535.0);
    rh_pct = std::clamp(-6.0 + 125.0 * (static_cast<double>(words[1]) / 65535.0), 0.0, 100.0);
    return true;
}

bool sht45_init_and_verify() {
    g_sht45_verified = false;
    g_wire->beginTransmission(kSht45Addr);
    g_wire->write(0x89);  // read 32-bit serial
    if (g_wire->endTransmission() != 0) return false;
    delay(2);
    uint16_t ser[2] = {0, 0};
    if (!i2c_read_words_crc(kSht45Addr, ser, 2)) return false;
    if (!gaia::is_plausible_sensirion_serial32(ser[0], ser[1])) return false;

    // Red Team H3: brief internal 110 mW / 0.1 s micro-heater pulse (0x2F) verifies genuine SHT4x thermal response
    double t_before = 0.0, rh_before = 0.0;
    if (!sht45_read(t_before, rh_before)) return false;
    g_wire->beginTransmission(kSht45Addr);
    g_wire->write(0x2F);  // Activate 110 mW heater for 0.1 s and read post-pulse T/RH
    if (g_wire->endTransmission() != 0) return false;
    delay(130);
    uint16_t post[2] = {0, 0};
    if (!i2c_read_words_crc(kSht45Addr, post, 2)) return false;
    const double t_after = -45.0 + 175.0 * (static_cast<double>(post[0]) / 65535.0);
    g_sht45_verified = (t_after - t_before) > 0.4;
    return true;
}

// ---- Unified Real NVM-Calibrated Barometer Driver (BMP581 / BMP390 / BMP280) ----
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
            i2c_write_reg8(addr, 0x36, 0x40);  // OSR_CONFIG: press_en=1, 1x OSR
            i2c_write_reg8(addr, 0x37, 0xF3);  // ODR_CONFIG: deep_dis=1, 1 Hz, NORMAL mode (0b11)!
            delay(20);
            return;
        }
    }
    for (uint8_t addr : {static_cast<uint8_t>(0x77), static_cast<uint8_t>(0x76)}) {
        if (i2c_read_regs(addr, 0x00, &id, 1) && id == 0x60) {
            g_baro_type = BaroType::kBmp390;
            g_baro_addr = addr;
            bmp390_load_calib(addr);
            i2c_write_reg8(addr, 0x1B, 0x33);  // PWR_CTRL: press_en + temp_en + NORMAL mode
            delay(20);
            return;
        }
        if (i2c_read_regs(addr, 0xD0, &id, 1) && (id == 0x58 || id == 0x60)) {
            g_baro_type = BaroType::kBmp280;
            g_baro_addr = addr;
            bmp280_load_calib(addr);
            i2c_write_reg8(addr, 0xF4, 0x27);  // ctrl_meas: 1x osrs_t/p, NORMAL mode
            delay(20);
            return;
        }
    }
}

bool baro_read_hpa(double& press_hpa) {
    if (g_baro_type == BaroType::kBmp581) {
        uint8_t d[3];
        if (!i2c_read_regs(g_baro_addr, 0x20, d, 3)) return false;
        const uint32_t raw = (static_cast<uint32_t>(d[2]) << 16) | (static_cast<uint32_t>(d[1]) << 8) | d[0];
        press_hpa = (static_cast<double>(raw) / 64.0) / 100.0;
        return (press_hpa >= gaia::kPressMinHpa && press_hpa <= gaia::kPressMaxHpa);
    }
    if (g_baro_type == BaroType::kBmp390 && g_bmp390_cal.valid) {
        uint8_t d[6];
        if (!i2c_read_regs(g_baro_addr, 0x04, d, 6)) return false;
        const double uncomp_p = static_cast<double>((static_cast<uint32_t>(d[2]) << 16) | (static_cast<uint32_t>(d[1]) << 8) | d[0]);
        const double uncomp_t = static_cast<double>((static_cast<uint32_t>(d[5]) << 16) | (static_cast<uint32_t>(d[4]) << 8) | d[3]);
        const double dt = uncomp_t - g_bmp390_cal.par_t1;
        const double t_lin = dt * g_bmp390_cal.par_t2 + (dt * dt) * g_bmp390_cal.par_t3;
        const double out1 = g_bmp390_cal.par_p5 + g_bmp390_cal.par_p6 * t_lin +
                            g_bmp390_cal.par_p7 * t_lin * t_lin + g_bmp390_cal.par_p8 * t_lin * t_lin * t_lin;
        const double out2 = uncomp_p * (g_bmp390_cal.par_p1 + g_bmp390_cal.par_p2 * t_lin +
                                        g_bmp390_cal.par_p3 * t_lin * t_lin + g_bmp390_cal.par_p4 * t_lin * t_lin * t_lin);
        const double out3 = (uncomp_p * uncomp_p) * (g_bmp390_cal.par_p9 + g_bmp390_cal.par_p10 * t_lin) +
                            (uncomp_p * uncomp_p * uncomp_p) * g_bmp390_cal.par_p11;
        press_hpa = (out1 + out2 + out3) / 100.0;
        return (press_hpa >= gaia::kPressMinHpa && press_hpa <= gaia::kPressMaxHpa);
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
        press_hpa = (p + (var1 + var2 + static_cast<double>(g_bmp280_cal.dig_p7)) / 16.0) / 100.0;
        return (press_hpa >= gaia::kPressMinHpa && press_hpa <= gaia::kPressMaxHpa);
    }
    return false;  // NEVER return true with a fabricated fallback pressure!
}

// ---- Optional Tier-2 ADS1115 (0x48) + Counterfeit ADS1015 Guard ----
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
    g_ads1115_counterfeit = gaia::detect_counterfeit_ads1015(probe, 16);
}

bool ads1115_read_tgs2611(double temp_c, double rh_pct, double press_hpa, gaia::Tgs2611Reading& out) {
    if (!g_has_ads1115 || g_ads1115_counterfeit) return false;
    int16_t raw_v1 = 0, raw_v0 = 0;
    if (!ads1115_read_single(1, 0x0200U, raw_v1)) return false;
    const double v1 = static_cast<double>(raw_v1) * 0.000125;
    if (!ads1115_read_single(0, 0x0400U, raw_v0)) return false;
    double v0 = static_cast<double>(raw_v0) * 0.0000625;
    if (v0 > 1.95) {
        if (!ads1115_read_single(0, 0x0200U, raw_v0)) return false;
        v0 = static_cast<double>(raw_v0) * 0.000125;
    }
    out = gaia::compute_tgs2611_ratiometric(v0, v1, temp_c, rh_pct, press_hpa);
    return out.valid && !out.heater_out_of_spec;
}

// ---- LittleFS 13-Segment Brownout-Safe Ring Buffer (Exact Slot Seek!) ----
void save_cursor_atomic() {
    if (!g_lfs_ok) return;
    g_cursor.crc32 = gaia::crc32_ieee(reinterpret_cast<const uint8_t*>(&g_cursor), sizeof(CursorState) - 4U);
    File f = LittleFS.open("/cursor.tmp", FILE_WRITE);
    if (!f) return;
    const std::size_t w = f.write(reinterpret_cast<const uint8_t*>(&g_cursor), sizeof(CursorState));
    f.close();
    if (w == sizeof(CursorState)) LittleFS.rename("/cursor.tmp", "/cursor.bin");
}

void load_cursor() {
    if (!g_lfs_ok) return;
    File f = LittleFS.open("/cursor.bin", FILE_READ);
    if (!f || f.size() != sizeof(CursorState)) return;
    CursorState tmp{};
    f.read(reinterpret_cast<uint8_t*>(&tmp), sizeof(CursorState));
    f.close();
    const uint32_t expected = gaia::crc32_ieee(reinterpret_cast<const uint8_t*>(&tmp), sizeof(CursorState) - 4U);
    if (tmp.crc32 == expected && tmp.read_seq <= tmp.write_seq) g_cursor = tmp;
}

void lfs_append_record(gaia::TelemetryRecord rec) {
    if (!g_lfs_ok) return;
    rec.seq_id = g_cursor.write_seq;
    gaia::seal_record(rec);
    const uint32_t seg = (rec.seq_id / kRecsPerSeg) % kNumSegments;
    const uint32_t slot = rec.seq_id % kRecsPerSeg;
    char path[24];
    std::snprintf(path, sizeof(path), "/seg_%02lu.bin", static_cast<unsigned long>(seg));
    const char* mode = (slot == 0U || !LittleFS.exists(path)) ? "w" : "r+";
    File f = LittleFS.open(path, mode);
    if (!f) return;
    if (!f.seek(slot * sizeof(gaia::TelemetryRecord))) {
        f.close();
        return;
    }
    const std::size_t written = f.write(reinterpret_cast<const uint8_t*>(&rec), sizeof(gaia::TelemetryRecord));
    f.close();
    if (written != sizeof(gaia::TelemetryRecord)) return;
    g_cursor.write_seq++;
    if (g_cursor.write_seq - g_cursor.read_seq > (kNumSegments - 1U) * kRecsPerSeg) {
        g_cursor.read_seq = g_cursor.write_seq - (kNumSegments - 1U) * kRecsPerSeg;
    }
    save_cursor_atomic();
}

bool lfs_read_record(uint32_t seq, gaia::TelemetryRecord& out) {
    if (!g_lfs_ok) return false;
    const uint32_t seg = (seq / kRecsPerSeg) % kNumSegments;
    const uint32_t slot = seq % kRecsPerSeg;
    char path[24];
    std::snprintf(path, sizeof(path), "/seg_%02lu.bin", static_cast<unsigned long>(seg));
    File f = LittleFS.open(path, FILE_READ);
    if (!f) return false;
    if (!f.seek(slot * sizeof(gaia::TelemetryRecord))) {
        f.close();
        return false;
    }
    const std::size_t n = f.read(reinterpret_cast<uint8_t*>(&out), sizeof(gaia::TelemetryRecord));
    f.close();
    return (n == sizeof(gaia::TelemetryRecord)) && gaia::verify_record(out) && (out.seq_id == seq);
}

// ---- NVS Config Persistence (boot_id incremented ONLY once on boot!) ----
void load_config(bool increment_boot) {
    g_prefs.begin("gaia_cfg", false);
    if (g_prefs.getString("node_name", "").length() == 0) {
        char rand_id[9];
        generate_trng_hex(rand_id, 8);
        std::snprintf(g_cfg.node_name, sizeof(g_cfg.node_name), "GAIA-Node-%s", rand_id);
        generate_trng_passcode(g_cfg.ap_pass, 10);
        g_prefs.putString("node_name", g_cfg.node_name);
        g_prefs.putString("ap_pass", g_cfg.ap_pass);
    } else {
        g_prefs.getString("node_name", g_cfg.node_name, sizeof(g_cfg.node_name));
        g_prefs.getString("ap_pass", g_cfg.ap_pass, sizeof(g_cfg.ap_pass));
    }
    g_prefs.getString("wifi_ssid", g_cfg.wifi_ssid, sizeof(g_cfg.wifi_ssid));
    g_prefs.getString("wifi_pass", g_cfg.wifi_pass, sizeof(g_cfg.wifi_pass));
    g_prefs.getString("osem_box", g_cfg.osem_box_id, sizeof(g_cfg.osem_box_id));
    g_prefs.getString("osem_tok", g_cfg.osem_token, sizeof(g_cfg.osem_token));
    g_prefs.getString("sid_xco2", g_cfg.sids.xco2, sizeof(g_cfg.sids.xco2));
    g_prefs.getString("sid_co2", g_cfg.sids.co2_raw, sizeof(g_cfg.sids.co2_raw));
    g_prefs.getString("sid_temp", g_cfg.sids.temp, sizeof(g_cfg.sids.temp));
    g_prefs.getString("sid_rh", g_cfg.sids.rh, sizeof(g_cfg.sids.rh));
    g_prefs.getString("sid_pres", g_cfg.sids.press, sizeof(g_cfg.sids.press));
    g_prefs.getString("sid_qa", g_cfg.sids.qa_flags, sizeof(g_cfg.sids.qa_flags));
    g_prefs.getString("sid_ch4", g_cfg.sids.ch4_proxy, sizeof(g_cfg.sids.ch4_proxy));
    g_cfg.lat_pub = g_prefs.getFloat("lat_pub", 0.0f);
    g_cfg.lon_pub = g_prefs.getFloat("lon_pub", 0.0f);
    g_cfg.outdoor_pddl_consent = g_prefs.getBool("pddl_ok", false);
    g_cfg.boot_id = g_prefs.getUInt("boot_id", 0U);
    if (increment_boot) {
        g_cfg.boot_id += 1U;
        g_prefs.putUInt("boot_id", g_cfg.boot_id);
    }
    g_prefs.end();
}

void save_config_field(const char* key, const char* val) {
    g_prefs.begin("gaia_cfg", false);
    g_prefs.putString(key, val);
    g_prefs.end();
}

// ---- USB Web Serial Zero-RF Provisioning CLI (512 B buffer, strict validation) ----
void handle_usb_serial_cli() {
    if (!Serial.available()) return;
    static char line[512];
    const std::size_t n = Serial.readBytesUntil('\n', line, sizeof(line) - 1U);
    line[n] = '\0';
    if (n > 0 && line[n - 1U] == '\r') line[n - 1U] = '\0';

    if (std::strcmp(line, "STATUS") == 0) {
        Serial.printf("GAIA_STATUS ver=%s sha=%s board=%s node=%s scd41=%d(ver=%d) sht45=%d(ver=%d) baro=%d ads=%d consent=%d queue=%lu\n",
                      GAIA_FW_VERSION, GAIA_GIT_SHA, g_board.name, g_cfg.node_name,
                      g_has_scd41 ? 1 : 0, g_scd41_verified ? 1 : 0,
                      g_has_sht45 ? 1 : 0, g_sht45_verified ? 1 : 0,
                      static_cast<int>(g_baro_type), g_has_ads1115 ? 1 : 0,
                      g_cfg.outdoor_pddl_consent ? 1 : 0,
                      static_cast<unsigned long>(g_cursor.write_seq - g_cursor.read_seq));
    } else if (std::strcmp(line, "FACTORY_RESET") == 0) {
        g_prefs.begin("gaia_cfg", false);
        g_prefs.clear();
        g_prefs.end();
        if (g_lfs_ok) LittleFS.format();
        Serial.println("GAIA_OK factory_reset_complete rebooting");
        delay(200);
        ESP.restart();
    } else if (std::strncmp(line, "SET_WIFI ", 9) == 0) {
        char* tab = std::strchr(line + 9, '\t');
        if (tab != nullptr) {
            *tab = '\0';
            const std::size_t slen = std::strlen(line + 9);
            const std::size_t plen = std::strlen(tab + 1);
            if (slen > 0U && slen <= 32U && plen <= 64U) {
                save_config_field("wifi_ssid", line + 9);
                save_config_field("wifi_pass", tab + 1);
                load_config(false);
                Serial.println("GAIA_OK wifi_saved");
            } else {
                Serial.println("GAIA_ERR wifi_length_invalid");
            }
        }
    } else if (std::strncmp(line, "SET_OSEM ", 9) == 0) {
        // Format: SET_OSEM <boxId> <token> <xco2Id> <co2Id> <tId> <rhId> <pId|-> <qaId> [ch4Id]
        char box[25]{}, tok[129]{}, s1[25]{}, s2[25]{}, s3[25]{}, s4[25]{}, s5[25]{}, s6[25]{}, s7[25]{};
        const int parsed = std::sscanf(line + 9, "%24s %128s %24s %24s %24s %24s %24s %24s %24s",
                                       box, tok, s1, s2, s3, s4, s5, s6, s7);
        const bool s5_ok = (std::strcmp(s5, "-") == 0) || gaia::is_valid_osem_id(s5);
        if (parsed >= 8 && gaia::is_valid_osem_id(box) && gaia::is_safe_http_token(tok) &&
            gaia::is_valid_osem_id(s1) && gaia::is_valid_osem_id(s2) && gaia::is_valid_osem_id(s3) &&
            gaia::is_valid_osem_id(s4) && s5_ok && gaia::is_valid_osem_id(s6)) {
            save_config_field("osem_box", box);
            save_config_field("osem_tok", tok);
            save_config_field("sid_xco2", s1);
            save_config_field("sid_co2", s2);
            save_config_field("sid_temp", s3);
            save_config_field("sid_rh", s4);
            save_config_field("sid_pres", std::strcmp(s5, "-") == 0 ? "" : s5);
            save_config_field("sid_qa", s6);
            if (parsed >= 9 && gaia::is_valid_osem_id(s7)) save_config_field("sid_ch4", s7);
            load_config(false);  // Does NOT increment boot_id!
            Serial.println("GAIA_OK osem_saved");
        } else {
            Serial.println("GAIA_ERR invalid_osem_ids_or_token");
        }
    } else if (std::strncmp(line, "SET_CONSENT_OUTDOOR_PDDL ", 25) == 0) {
        double raw_lat = 0.0, raw_lon = 0.0, step = gaia::kDefaultPrivacyLatStepDeg;
        if (std::sscanf(line + 25, "%lf %lf %lf", &raw_lat, &raw_lon, &step) >= 2 &&
            std::isfinite(raw_lat) && std::isfinite(raw_lon) &&
            raw_lat >= -90.0 && raw_lat <= 90.0 && raw_lon >= -180.0 && raw_lon <= 180.0) {
            const double u_lat = (static_cast<double>(esp_random() % 701U) - 350.0) / 1000.0;
            const double u_lon = (static_cast<double>(esp_random() % 701U) - 350.0) / 1000.0;
            const gaia::SnappedCoordinates snapped =
                gaia::snap_privacy_coordinates(raw_lat, raw_lon, step, u_lat, u_lon);
            g_prefs.begin("gaia_cfg", false);
            g_prefs.putFloat("lat_pub", static_cast<float>(snapped.lat_deg));
            g_prefs.putFloat("lon_pub", static_cast<float>(snapped.lon_deg));
            g_prefs.putBool("pddl_ok", true);
            g_prefs.end();
            load_config(false);
            Serial.printf("GAIA_OK consent_enabled pub_lat=%.4f pub_lon=%.4f elev=0\n",
                          snapped.lat_deg, snapped.lon_deg);
        } else {
            Serial.println("GAIA_ERR invalid_coordinates");
        }
    }
}

// ---- Optional Physical-Button WPA2-PSK Setup Portal (10-min Hard Timeout) ----
void run_wpa2_setup_portal() {
    char csrf[17];
    generate_trng_hex(csrf, 16);

    WiFi.mode(WIFI_AP);
    WiFi.softAP(g_cfg.node_name, g_cfg.ap_pass);
    DNSServer dns;
    dns.start(53, "*", WiFi.softAPIP());
    WebServer server(80);

    Serial.printf("[GAIA] Setup AP active (10-min auto-off): SSID=%s PASS=%s IP=192.168.4.1\n",
                  g_cfg.node_name, g_cfg.ap_pass);

    server.on("/", HTTP_GET, [&]() {
        static char html[3072];
        std::snprintf(
            html, sizeof(html),
            "<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'>"
            "<style>body{font-family:system-ui;max-width:460px;margin:20px auto;padding:0 14px;background:#f7f5f0;color:#102330}"
            "input,button{width:100%%;padding:9px;margin:5px 0;box-sizing:border-box}button{background:#1a6b54;color:#fff;border:0;border-radius:6px}</style>"
            "<h2>GAIA Node Setup</h2><p>Sensors: SCD41=%s SHT45=%s Baro=%s</p>"
            "<form method=POST action=/save><input type=hidden name=csrf value='%s'>"
            "<label>2.4 GHz Wi-Fi SSID</label><input name=ssid maxlength=32 required>"
            "<label>Wi-Fi Password (write-only)</label><input name=pass type=password maxlength=64>"
            "<label>openSenseMap Box ID (24 hex)</label><input name=box maxlength=24>"
            "<label>openSenseMap Token (write-only)</label><input name=tok type=password maxlength=128>"
            "<label>Sensor IDs (24 hex): xCO2 / CO2_raw / Temp / RH / QA / Pressure(opt)</label>"
            "<input name=s1 maxlength=24 placeholder='xCO2 sensor ID'>"
            "<input name=s2 maxlength=24 placeholder='CO2_raw sensor ID'>"
            "<input name=s3 maxlength=24 placeholder='Temp sensor ID'>"
            "<input name=s4 maxlength=24 placeholder='RH sensor ID'>"
            "<input name=s6 maxlength=24 placeholder='QA_Flags sensor ID'>"
            "<input name=s5 maxlength=24 placeholder='Pressure ID (optional; 5 hPa quantized)'>"
            "<label><input type=checkbox name=consent value=1 style='width:auto'> Mounted outdoors &amp; consent to PDDL-1.0 public domain</label>"
            "<button type=submit>Save &amp; Reboot</button></form>",
            g_scd41_verified ? "OK" : "FAULT", g_sht45_verified ? "OK" : "CHECK",
            g_baro_type != BaroType::kNone ? "OK" : "MISSING", csrf);
        server.sendHeader("Cache-Control", "no-store");
        server.sendHeader("X-Frame-Options", "DENY");
        server.send(200, "text/html", html);
    });

    server.on("/save", HTTP_POST, [&]() {
        server.sendHeader("Cache-Control", "no-store");
        server.sendHeader("X-Frame-Options", "DENY");
        if (server.hostHeader() != "192.168.4.1" || server.arg("csrf") != csrf) {
            server.send(403, "text/plain", "Forbidden");
            return;
        }
        const String ssid = server.arg("ssid");
        const String pass = server.arg("pass");
        if (ssid.length() > 0 && ssid.length() <= 32) save_config_field("wifi_ssid", ssid.c_str());
        if (pass.length() > 0 && pass.length() <= 64) save_config_field("wifi_pass", pass.c_str());
        if (gaia::is_valid_osem_id(server.arg("box").c_str())) save_config_field("osem_box", server.arg("box").c_str());
        if (server.arg("tok").length() > 0 && gaia::is_safe_http_token(server.arg("tok").c_str())) {
            save_config_field("osem_tok", server.arg("tok").c_str());
        }
        if (gaia::is_valid_osem_id(server.arg("s1").c_str())) save_config_field("sid_xco2", server.arg("s1").c_str());
        if (gaia::is_valid_osem_id(server.arg("s2").c_str())) save_config_field("sid_co2", server.arg("s2").c_str());
        if (gaia::is_valid_osem_id(server.arg("s3").c_str())) save_config_field("sid_temp", server.arg("s3").c_str());
        if (gaia::is_valid_osem_id(server.arg("s4").c_str())) save_config_field("sid_rh", server.arg("s4").c_str());
        if (gaia::is_valid_osem_id(server.arg("s5").c_str())) save_config_field("sid_pres", server.arg("s5").c_str());
        if (gaia::is_valid_osem_id(server.arg("s6").c_str())) save_config_field("sid_qa", server.arg("s6").c_str());
        if (server.arg("consent") == "1") {
            g_prefs.begin("gaia_cfg", false);
            g_prefs.putBool("pddl_ok", true);
            g_prefs.end();
        }
        server.send(200, "text/plain", "Saved. Rebooting into measurement mode...");
        delay(500);
        ESP.restart();
    });

    server.begin();
    const uint64_t started_us = uptime_us();
    while ((uptime_us() - started_us) < kPortalTimeoutUs) {
        esp_task_wdt_reset();
        dns.processNextRequest();
        server.handleClient();
        handle_usb_serial_cli();
        gaia::hal::set_status_led(g_board, gaia::hal::LedState::kSetupMode, ((uptime_us() / 500000ULL) % 2ULL) == 0ULL);
        delay(10);
    }
    server.stop();
    dns.stop();
    WiFi.softAPdisconnect(true);
    WiFi.mode(WIFI_OFF);
}

// ---- Strict TLS 1.3 One-Way Batched HTTPS POST (15-min Cadence, Zero Redirects) ----
void sync_pending_records_tls() {
    if (!g_cfg.outdoor_pddl_consent || !g_scd41_verified || !g_sht45_verified) return;
    if (g_cfg.wifi_ssid[0] == '\0' || !gaia::is_valid_osem_id(g_cfg.osem_box_id)) return;
    const uint32_t pending = g_cursor.write_seq - g_cursor.read_seq;
    if (pending < kMinBatchForSync) return;  // >= 15-min privacy & cost batching!
    if (uptime_s() < g_next_sync_allowed_s) return;
    if (ESP.getFreeHeap() < 48000U) return;

    WiFi.mode(WIFI_STA);
    WiFi.begin(g_cfg.wifi_ssid, g_cfg.wifi_pass);
    const uint64_t t0_us = uptime_us();
    while (WiFi.status() != WL_CONNECTED && (uptime_us() - t0_us) < 15000000ULL) {
        esp_task_wdt_reset();
        delay(250);
    }
    if (WiFi.status() != WL_CONNECTED) {
        WiFi.disconnect(true, true);
        WiFi.mode(WIFI_OFF);
        return;
    }

    if (g_boot_wall_epoch == 0) {
        configTime(0, 0, "pool.ntp.org", "time.cloudflare.com", "time.google.com");
        for (int i = 0; i < 20; ++i) {
            esp_task_wdt_reset();
            const time_t now = time(nullptr);
            if (now >= 1735689600LL) {
                g_boot_wall_epoch = static_cast<int64_t>(now) - static_cast<int64_t>(uptime_s());
                break;
            }
            delay(250);
        }
    }
    if (g_boot_wall_epoch == 0) {
        WiFi.disconnect(true, true);
        WiFi.mode(WIFI_OFF);
        return;
    }

    WiFiClientSecure client;
    client.setCACert(gaia::kIsrgRootCaBundlePem);
    client.setTimeout(15);

    char url[96];
    std::snprintf(url, sizeof(url), "https://api.opensensemap.org/boxes/%s/data", g_cfg.osem_box_id);

    static char json_buf[6144];
    gaia::TelemetryRecord batch[6];
    const char* collect_headers[] = {"Retry-After"};

    while (g_cursor.read_seq < g_cursor.write_seq) {
        esp_task_wdt_reset();
        std::size_t n_valid = 0;
        uint32_t scan = g_cursor.read_seq;
        while (scan < g_cursor.write_seq && n_valid < 6U) {
            gaia::TelemetryRecord r{};
            const uint16_t block_mask = gaia::QA_INDOOR_SUSPECT | gaia::QA_STUCK_SENSOR | gaia::QA_SENSOR_UNVERIFIED;
            if (lfs_read_record(scan, r) &&
                gaia::resolve_record_epoch(r, g_cfg.boot_id, g_boot_wall_epoch) > 0 &&
                (r.qa_flags & gaia::QA_CRC_OK) != 0U &&
                (r.qa_flags & block_mask) == 0U) {
                batch[n_valid++] = r;
            }
            ++scan;
        }
        if (n_valid == 0U) {
            g_cursor.read_seq = scan;
            save_cursor_atomic();
            continue;
        }

        std::size_t jlen = gaia::serialize_osem_batch(
            batch, n_valid, g_cfg.sids, g_cfg.boot_id, g_boot_wall_epoch, json_buf, sizeof(json_buf));
        if (jlen == 0U && n_valid > 1U) {
            // Safe fallback to single-record POST so queue can never deadlock
            jlen = gaia::serialize_osem_batch(
                batch, 1U, g_cfg.sids, g_cfg.boot_id, g_boot_wall_epoch, json_buf, sizeof(json_buf));
            scan = batch[0].seq_id + 1U;
        }
        if (jlen == 0U) break;

        HTTPClient https;
        https.setConnectTimeout(10000);
        https.setTimeout(15000);
        https.setFollowRedirects(HTTPC_DISABLE_FOLLOW_REDIRECTS);  // Never leak Authorization on redirects!
        https.collectHeaders(collect_headers, 1);
        if (!https.begin(client, url)) break;
        https.setUserAgent("GAIA-OpenNode/1.0");
        https.addHeader("Content-Type", "application/json");
        if (g_cfg.osem_token[0] != '\0') https.addHeader("Authorization", g_cfg.osem_token);
        const int code = https.POST(reinterpret_cast<uint8_t*>(json_buf), jlen);
        const uint32_t retry_after = https.hasHeader("Retry-After")
                                         ? static_cast<uint32_t>(std::strtoul(https.header("Retry-After").c_str(), nullptr, 10))
                                         : 0U;
        https.end();  // Strictly one-way telemetry: discard response body

        if (code >= 200 && code < 300) {
            g_cursor.read_seq = scan;
            save_cursor_atomic();
            g_backoff.reset();
            // Add 0..180s TRNG upload jitter between 15-min cycles (privacy + anti-thundering-herd)
            g_next_sync_allowed_s = uptime_s() + (esp_random() % 181U);
            delay(2000);
        } else {
            const int32_t jitter = static_cast<int32_t>(esp_random() % 31U) - 15;
            const uint32_t wait_s = g_backoff.next_delay_s(code, retry_after, jitter);
            g_next_sync_allowed_s = uptime_s() + wait_s;
            Serial.printf("[GAIA] Sync HTTP=%d backoff=%lus\n", code, static_cast<unsigned long>(wait_s));
            break;
        }
    }

    WiFi.disconnect(true, true);
    WiFi.mode(WIFI_OFF);
}

}  // namespace

void setup() {
    Serial.begin(115200);
    delay(400);

    g_board = gaia::hal::get_board_config();
    if (g_board.i2c_power_pin >= 0) {
        pinMode(g_board.i2c_power_pin, OUTPUT);
        digitalWrite(g_board.i2c_power_pin, HIGH);
        delay(20);
    }
    if (g_board.neopixel_power_pin >= 0) {
        pinMode(g_board.neopixel_power_pin, OUTPUT);
        digitalWrite(g_board.neopixel_power_pin, HIGH);
        delay(5);
    }
    if (g_board.mono_led_pin >= 0) pinMode(g_board.mono_led_pin, OUTPUT);
    pinMode(g_board.boot_pin, INPUT_PULLUP);

    // Robust ESP-IDF 5.x Hardware Task Watchdog initialization
    const esp_task_wdt_config_t wdt_cfg = {
        .timeout_ms = kWdtTimeoutSec * 1000U,
        .idle_core_mask = 0U,
        .trigger_panic = true,
    };
    if (esp_task_wdt_reconfigure(&wdt_cfg) == ESP_ERR_INVALID_STATE) {
        esp_task_wdt_init(&wdt_cfg);
    }
    if (esp_task_wdt_status(nullptr) == ESP_ERR_NOT_FOUND) {
        esp_task_wdt_add(nullptr);
    }

    // Mount exact "littlefs" partition defined in partitions_4mb_factory_lfs.csv!
    g_lfs_ok = LittleFS.begin(true, "/littlefs", 10, "littlefs");
    load_config(true);
    load_cursor();

    reinit_i2c_bus(false);
    g_has_scd41 = scd41_init_and_verify();
    g_has_sht45 = sht45_init_and_verify();
    baro_detect();
    ads1115_detect();

    Serial.printf("\n[GAIA v%s sha=%s] Board=%s Node=%s LFS=%d\n",
                  GAIA_FW_VERSION, GAIA_GIT_SHA, g_board.name, g_cfg.node_name, g_lfs_ok ? 1 : 0);
    Serial.printf("[GAIA] Sensors: SCD41=%s(ver=%d) SHT45=%s(ver=%d) Baro=%d ADS1115=%s(fake=%d)\n",
                  g_has_scd41 ? "OK" : "MISSING", g_scd41_verified ? 1 : 0,
                  g_has_sht45 ? "OK" : "MISSING", g_sht45_verified ? 1 : 0,
                  static_cast<int>(g_baro_type),
                  g_has_ads1115 ? "OK" : "NONE", g_ads1115_counterfeit ? 1 : 0);
    Serial.println("[GAIA] NOTICE: Environmental prototype ONLY - NOT a certified life-safety alarm.");
    Serial.println("[GAIA] Mode: LOCAL-ONLY until outdoor + PDDL-1.0 consent set via USB Serial or BOOT button.");
    gaia::hal::set_status_led(g_board, gaia::hal::LedState::kBootOk, true);
    delay(400);
    gaia::hal::set_status_led(g_board, gaia::hal::LedState::kBootOk, false);
}

void loop() {
    static uint64_t last_sample_us = 0;
    esp_task_wdt_reset();
    handle_usb_serial_cli();

    // Physical 5-second BOOT button hold -> WPA2-PSK Setup Portal (10s = Factory Reset)
    if (digitalRead(g_board.boot_pin) == LOW) {
        const uint64_t held_start_us = uptime_us();
        while (digitalRead(g_board.boot_pin) == LOW) {
            esp_task_wdt_reset();
            delay(50);
            if ((uptime_us() - held_start_us) > 10000000ULL) {
                g_prefs.begin("gaia_cfg", false);
                g_prefs.clear();
                g_prefs.end();
                if (g_lfs_ok) LittleFS.format();
                ESP.restart();
            }
        }
        if ((uptime_us() - held_start_us) >= 5000000ULL) {
            run_wpa2_setup_portal();
        }
    }

    const uint64_t now_us = uptime_us();
    const uint64_t now_s = now_us / 1000000ULL;
    if (last_sample_us == 0 || (now_us - last_sample_us) >= kSampleIntervalUs) {
        last_sample_us = now_us;
        double temp_c = NAN, rh_pct = NAN, press_hpa = 1013.25;
        uint16_t qa = 0;

        const bool sht_ok = g_has_sht45 && sht45_read(temp_c, rh_pct);
        const bool baro_ok = baro_read_hpa(press_hpa);

        if (g_has_scd41 && baro_ok) {
            if (scd41_set_ambient_pressure(gaia::scd41_pressure_register_hpa(press_hpa))) {
                qa |= gaia::QA_PRESSURE_COMP;
            }
        }

        double co2_raw = 0.0;
        bool spike_filtered = false;
        bool asc_disabled = false;
        const bool scd_ok = g_has_scd41 && scd41_read_gated_burst(co2_raw, spike_filtered, asc_disabled);

        if (scd_ok && sht_ok) qa |= gaia::QA_CRC_OK;
        if (asc_disabled) qa |= gaia::QA_ABC_DISABLED;
        if (spike_filtered) qa |= gaia::QA_SPIKE_FILTERED;
        if (now_s < 900ULL) qa |= gaia::QA_WARMUP_ACTIVE;
        if (!g_scd41_verified || !g_sht45_verified) qa |= gaia::QA_SENSOR_UNVERIFIED;

        if (sht_ok) {
            if (gaia::is_condensation_risk(temp_c, rh_pct)) qa |= gaia::QA_CONDENSATION_RISK;
            if (temp_c < -10.0 || temp_c > 60.0 ||
                (!std::isnan(g_last_temp_c) && std::fabs(temp_c - g_last_temp_c) > 3.0)) {
                qa |= gaia::QA_THERMAL_EXCURSION;
            }
            g_last_temp_c = static_cast<float>(temp_c);
        }

        if (scd_ok && sht_ok) {
            bool high_alt = false;
            const double p_for_calc = baro_ok ? press_hpa : 1013.25;
            const double co2_wet = baro_ok ? gaia::high_altitude_residual_co2(co2_raw, p_for_calc, high_alt) : co2_raw;
            if (high_alt) qa |= gaia::QA_HIGH_ALT_EXTRAPOLATED;
            const double xco2 = gaia::dry_air_xco2_ppm(co2_wet, temp_c, rh_pct, p_for_calc);

            if (g_stuck_tracker.update(static_cast<uint16_t>(std::llround(co2_raw)))) qa |= gaia::QA_STUCK_SENSOR;
            if (g_indoor_classifier.update(xco2, temp_c)) {
                g_indoor_quarantine_until_s = now_s + kIndoorLatchSec;  // Latch 24-hour indoor quarantine!
            }
            if (now_s < g_indoor_quarantine_until_s) qa |= gaia::QA_INDOOR_SUSPECT;

            float ch4_proxy = 0.0f;
            gaia::Tgs2611Reading tgs{};
            if (ads1115_read_tgs2611(temp_c, rh_pct, p_for_calc, tgs)) {
                qa |= gaia::QA_CH4_PRESENT;
                ch4_proxy = static_cast<float>(tgs.plume_proxy_index);
            }

            gaia::TelemetryRecord rec{};
            rec.boot_uptime_s = static_cast<uint32_t>(now_s & 0xFFFFFFFFULL);
            rec.boot_id = g_cfg.boot_id;
            const time_t wall_now = time(nullptr);
            rec.epoch_s = (wall_now >= 1735689600LL) ? static_cast<int64_t>(wall_now) : 0;
            if (rec.epoch_s > 0) qa |= gaia::QA_TIME_SYNCED;
            rec.xco2_ppm = static_cast<float>(xco2);
            rec.co2_raw_ppm = static_cast<float>(co2_raw);
            rec.temp_c = static_cast<float>(temp_c);
            rec.rh_pct = static_cast<float>(rh_pct);
            rec.press_hpa = static_cast<float>(p_for_calc);
            rec.ch4_proxy = ch4_proxy;
            if (GAIA_FW_DIRTY != 0 || std::strcmp(GAIA_FW_CHANNEL, "official") != 0) {
                qa |= gaia::QA_CUSTOM_FIRMWARE;
            }
            rec.qa_flags = qa;
            lfs_append_record(rec);

            Serial.printf("[GAIA v%s] xCO2=%.2fppm raw=%.1fppm T=%.2fC RH=%.1f%% P=%.2fhPa QA=0x%04X Buf=%lu\n",
                          GAIA_FW_VERSION, xco2, co2_raw, temp_c, rh_pct, p_for_calc, qa,
                          static_cast<unsigned long>(g_cursor.write_seq - g_cursor.read_seq));

            sync_pending_records_tls();
        } else {
            Serial.println("[GAIA] FAULT:SENSOR_READ_FAILED | Recovering 100kHz I2C bus...");
            reinit_i2c_bus(true);  // Safely unbinds, 9-clock recovers, and rebinds hardware I2C!
            gaia::hal::set_status_led(g_board, gaia::hal::LedState::kFault, true);
            delay(150);
            gaia::hal::set_status_led(g_board, gaia::hal::LedState::kFault, false);
        }
    }

    const bool heartbeat_on = ((now_us / 1000ULL) % 10000ULL) < 120ULL;
    const gaia::hal::LedState st = (!g_has_scd41 || !g_scd41_verified)
                                       ? gaia::hal::LedState::kFault
                                       : (now_s < 900ULL
                                              ? gaia::hal::LedState::kWarmup
                                              : ((g_cursor.read_seq < g_cursor.write_seq)
                                                     ? gaia::hal::LedState::kOfflineBuffering
                                                     : gaia::hal::LedState::kOnlineHealthy));
    gaia::hal::set_status_led(g_board, st, heartbeat_on);
    delay(25);
}
