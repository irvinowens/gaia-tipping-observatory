#pragma once
// =============================================================================
// GAIA Open GHG Ground Node v1 — Board Pin & Power-Rail HAL
// License: MIT
// Handles exact board-specific STEMMA QT / Qwiic bus assignments, power rail
// enables (Feather S3 PIN_I2C_POWER & NEOPIXEL_POWER), BOOT buttons
// (XIAO C3 = GPIO9!), ESP32-C3 single-I2C guard (SOC_I2C_NUM == 1),
// I2C recovery, and Arduino-ESP32 3.x rgbLedWrite() status indicator.
// =============================================================================

#include <Arduino.h>
#include <Wire.h>
#include <soc/soc_caps.h>

namespace gaia::hal {

struct BoardConfig {
    const char* name;
    int sda_pin;
    int scl_pin;
    bool use_wire1;
    int boot_pin;
    int i2c_power_pin;      // -1 if always powered
    int neopixel_power_pin; // -1 if shared or always powered
    int neopixel_pin;       // -1 if mono LED only
    int mono_led_pin;       // -1 if NeoPixel only
    bool mono_led_active_low;
};

inline BoardConfig get_board_config() {
#if defined(GAIA_BOARD_QTPY_S3)
    // Adafruit QT Py ESP32-S3: STEMMA QT is on Wire1 (SDA=41, SCL=40)!
    return BoardConfig{"adafruit_qtpy_esp32s3", 41, 40, true, 0,
                       -1,
#ifdef NEOPIXEL_POWER
                       NEOPIXEL_POWER,
#else
                       38,
#endif
#ifdef PIN_NEOPIXEL
                       PIN_NEOPIXEL,
#else
                       39,
#endif
                       -1, false};
#elif defined(GAIA_BOARD_FEATHER_S3)
    // Adafruit Feather ESP32-S3: pull BOTH I2C power rail and NeoPixel power rail HIGH!
    return BoardConfig{"adafruit_feather_esp32s3", SDA, SCL, false, 0,
#if defined(NEOPIXEL_I2C_POWER)
                       NEOPIXEL_I2C_POWER,
#elif defined(PIN_I2C_POWER)
                       PIN_I2C_POWER,
#else
                       7,
#endif
#if defined(NEOPIXEL_POWER)
                       NEOPIXEL_POWER,
#else
                       -1,
#endif
#ifdef PIN_NEOPIXEL
                       PIN_NEOPIXEL,
#else
                       33,
#endif
                       LED_BUILTIN, false};
#elif defined(GAIA_BOARD_XIAO_S3)
    return BoardConfig{"seeed_xiao_esp32s3", 5, 6, false, 0, -1, -1, -1, 21, true};
#elif defined(GAIA_BOARD_XIAO_C3)
    // Seeed XIAO ESP32-C3: SOC_I2C_NUM == 1 (Wire only); BOOT button is GPIO9!
    return BoardConfig{"seeed_xiao_esp32c3", 6, 7, false, 9, -1, -1, -1, -1, false};
#else
    // ESP32-S3-DevKitC-1: literal GPIO48 (avoid RGB_BUILTIN offset in Arduino-ESP32 3.x)
    return BoardConfig{"esp32_s3_devkitc", 8, 9, false, 0, -1, -1, 48, -1, false};
#endif
}

inline TwoWire& get_sensor_wire(const BoardConfig& cfg) {
#if defined(SOC_I2C_NUM) && (SOC_I2C_NUM > 1)
    return cfg.use_wire1 ? Wire1 : Wire;
#else
    (void)cfg;
    return Wire;
#endif
}

/// 9-clock SCL bus recovery in case a sensor was interrupted mid-transaction by brownout.
/// Caller MUST rebind hardware I2C via Wire.end() before and Wire.begin() after!
inline void i2c_bus_recover(int sda_pin, int scl_pin) {
    pinMode(sda_pin, INPUT_PULLUP);
    pinMode(scl_pin, OUTPUT_OPEN_DRAIN);
    digitalWrite(scl_pin, HIGH);
    delayMicroseconds(10);
    for (int i = 0; i < 9; ++i) {
        if (digitalRead(sda_pin) == HIGH) break;
        digitalWrite(scl_pin, LOW);
        delayMicroseconds(10);
        digitalWrite(scl_pin, HIGH);
        delayMicroseconds(10);
    }
    pinMode(sda_pin, OUTPUT_OPEN_DRAIN);
    digitalWrite(sda_pin, LOW);
    delayMicroseconds(10);
    digitalWrite(scl_pin, HIGH);
    delayMicroseconds(10);
    digitalWrite(sda_pin, HIGH);
    delayMicroseconds(10);
}

enum class LedState {
    kBootOk,
    kSetupMode,
    kWarmup,
    kOnlineHealthy,
    kOfflineBuffering,
    kFault
};

/// Colorblind-safe + mono-LED-compatible indicator (dimmed to 15% outdoors to avoid light pollution).
inline void set_status_led(const BoardConfig& cfg, LedState st, bool pulse_on) {
    uint8_t r = 0, g = 0, b = 0;
    if (pulse_on) {
        switch (st) {
            case LedState::kBootOk:           r = 24; g = 32; b = 24; break;
            case LedState::kSetupMode:        r = 0;  g = 12; b = 36; break;
            case LedState::kWarmup:           r = 36; g = 20; b = 0;  break;
            case LedState::kOnlineHealthy:    r = 0;  g = 34; b = 12; break;
            case LedState::kOfflineBuffering: r = 18; g = 0;  b = 34; break;
            case LedState::kFault:            r = 40; g = 0;  b = 0;  break;
        }
    }
    if (cfg.neopixel_pin >= 0) {
        rgbLedWrite(cfg.neopixel_pin, r, g, b);
    }
    if (cfg.mono_led_pin >= 0) {
        const bool level = cfg.mono_led_active_low ? !pulse_on : pulse_on;
        digitalWrite(cfg.mono_led_pin, level ? HIGH : LOW);
    }
}

}  // namespace gaia::hal
