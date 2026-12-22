#pragma once
// =============================================================================
// GAIA Open Flux Chamber v1 — Board Pin, Servo/Fan Actuator & MicroSD HAL
// License: MIT
// Hardware safety invariants (Rev 2.1 Alpha):
//   - Servo power switched ONLY via 3.3 V-native high-side solid-state switch:
//     Pololu #2809 SV (4.5-40 V, <10 uA OFF) wired to CTRL pin with external 100 kOhm
//     pull-down to Star GND (ON/OFF unconnected) -> genuine hardware fail-safe OFF on
//     reset, brownout, or hi-Z sleep! (Upstream of Pololu #4092 50 V 6 V buck.)
//   - ALWAYS drive SERVO_PWM = LOW 10 ms BEFORE driving SERVO_PWR (CTRL) LOW
//   - Hard 4.0 s servo stall cutoff enforced by ChamberFsm + hardware watchdog
//   - Magnetic reed switch (LID_REED_PIN) INPUT_PULLUP (LOW = lid sealed; 4x2 mm N35 magnet)
//   - Mixing fan (Sunon MF30070V3 / Noctua 5V, full 5.0 V) via DFR0457 low-side N-FET (2-wire fan ONLY!)
//   - Guarded Wire1 (SOC_I2C_NUM > 1), Feather Rev B/C STEMMA QT power (GPIO 7 & 21 ALWAYS HIGH),
//     and Arduino-ESP32 3.x rgbLedWrite()
// =============================================================================

#include <Arduino.h>
#include <Wire.h>
#include <soc/soc_caps.h>

namespace gaia_flux::hal {

struct ChamberBoardConfig {
    const char* name;
    int sda_pin;
    int scl_pin;
    bool use_wire1;
    int i2c_power_pin;      // -1 if always powered (Rev C Feather S3 = GPIO 21)
    int i2c_power_pin_alt;  // -1 if none (Rev B Feather S3 = GPIO 7)
    int neopixel_power_pin; // -1 if shared with I2C LDO (NEVER gate shared STEMMA QT rail!)
    int neopixel_pin;       // -1 if none
    int boot_pin;
    // Flux chamber actuator & storage pins
    int servo_pwr_pin;      // Pololu #2809 CTRL pin (HIGH = Rail B ON, LOW + 100 kOhm PD = fail-safe OFF)
    int servo_pwm_pin;      // 50 Hz servo signal via 220 Ohm inline series resistor
    int fan_ctrl_pin;       // DFR0457 low-side N-FET gate (HIGH = Fan ON, LOW = OFF; 2-wire fan ONLY)
    int lid_reed_pin;       // Waterproof reed switch (INPUT_PULLUP, LOW = SEALED)
    int sd_cs_pin;          // MicroSD SPI CS pin
    int sd_sck_pin;         // MicroSD SPI SCK pin
    int sd_miso_pin;        // MicroSD SPI MISO pin
    int sd_mosi_pin;        // MicroSD SPI MOSI pin
};

inline ChamberBoardConfig get_board_config() {
#if defined(GAIA_BOARD_QTPY_S3)
    // Adafruit QT Py ESP32-S3 + MicroSD BFF (STEMMA QT on Wire1 SDA=41, SCL=40)
    return ChamberBoardConfig{
        "adafruit_qtpy_esp32s3",
        41, 40, true,
        -1, -1,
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
        0,
        18,  // A0: SERVO_PWR -> Pololu #2809 CTRL (+ 100 kOhm pull-down to GND)
        17,  // A1: SERVO_PWM -> 220 Ohm -> DS3218MG signal
        9,   // A2: FAN_CTRL  -> DFR0457 gate
        8,   // A3: LID_REED  -> waterproof reed switch to GND
        5,   // TX: SD_CS     -> Adafruit MicroSD BFF CS
        36,  // SCK: SD_SCK   -> QT Py ESP32-S3 default SPI SCK
        37,  // MI:  SD_MISO  -> QT Py ESP32-S3 default SPI MISO
        35   // MO:  SD_MOSI  -> QT Py ESP32-S3 default SPI MOSI
    };
#elif defined(GAIA_BOARD_FEATHER_S3)
    // Primary Solar MCU: Adafruit Feather ESP32-S3 (PID 5477) + Terminal Block FeatherWing (PID 2926)
    // Built-in STEMMA QT on Wire SDA=3, SCL=4; drive BOTH GPIO 21 (Rev C) & GPIO 7 (Rev B) HIGH!
    // NEVER power-gate GPIO 21 via neopixel_power_pin (shared STEMMA QT LDO -> set -1!).
    // Uses Feather's native hardware SPI terminals SCK(36)/MO(35)/MI(37) + CS=D10(10) (avoids D13 LED_BUILTIN!).
    return ChamberBoardConfig{
        "adafruit_feather_esp32s3",
        SDA, SCL, false,
        21,  // Rev C NEOPIXEL_I2C_POWER (ALWAYS HIGH -> keeps STEMMA QT powered!)
        7,   // Rev B PIN_I2C_POWER (ALWAYS HIGH for hardware revision compatibility)
        -1,  // Shared with STEMMA QT LDO: turn NeoPixel off via rgbLedWrite(0,0,0) only!
#ifdef PIN_NEOPIXEL
        PIN_NEOPIXEL,
#else
        33,
#endif
        0,
        5,   // D5 (GPIO 5):   SERVO_PWR -> Pololu #2809 CTRL (+ 100 kOhm pull-down to GND)
        18,  // A0 (GPIO 18):  SERVO_PWM -> 220 Ohm -> DS3218MG signal
        9,   // D9 (GPIO 9):   FAN_CTRL  -> DFR0457 D (2-wire fan ONLY)
        14,  // A4 (GPIO 14):  LID_REED  -> waterproof reed switch to GND
        10,  // D10 (GPIO 10): SD_CS     -> Adafruit PID 4682 CS
        36,  // SCK (GPIO 36): SD_SCK    -> Adafruit PID 4682 CLK (PID 2926 SCK terminal)
        37,  // MI  (GPIO 37): SD_MISO   -> Adafruit PID 4682 DO  (PID 2926 MI terminal)
        35   // MO  (GPIO 35): SD_MOSI   -> Adafruit PID 4682 DI  (PID 2926 MO terminal)
    };
#else
    // Budget Alt: ESP32-S3-DevKitC-1 + Screw-Terminal Breakout Shield (STEMMA QT via PID 4209 -> 3V3 ONLY!)
    return ChamberBoardConfig{
        "esp32_s3_devkitc",
        8, 9, false,
        -1, -1, -1, 48, 0,
        5,   // GPIO 5:  SERVO_PWR -> Pololu #2809 CTRL (+ 100 kOhm pull-down to GND)
        4,   // GPIO 4:  SERVO_PWM -> 220 Ohm -> DS3218MG signal
        7,   // GPIO 7:  FAN_CTRL  -> DFR0457 D (2-wire fan ONLY)
        14,  // GPIO 14: LID_REED  -> waterproof reed switch to GND
        10,  // GPIO 10: SD_CS     -> Adafruit PID 4682 CS
        12,  // GPIO 12: SD_SCK    -> Adafruit PID 4682 CLK
        13,  // GPIO 13: SD_MISO   -> Adafruit PID 4682 DO
        11   // GPIO 11: SD_MOSI   -> Adafruit PID 4682 DI
    };
#endif
}

inline TwoWire& get_sensor_wire(const ChamberBoardConfig& cfg) {
#if defined(SOC_I2C_NUM) && (SOC_I2C_NUM > 1)
    return cfg.use_wire1 ? Wire1 : Wire;
#else
    (void)cfg;
    return Wire;
#endif
}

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

#ifndef SERVO_PWR_ACTIVE_LOW
#define SERVO_PWR_ACTIVE_LOW 0
#endif

#ifdef ARDUINO_ARCH_ESP32
#include <esp_task_wdt.h>
#endif

inline bool g_servo_pwm_attached = false;
inline uint16_t g_servo_current_pulse_us = 2100U;

inline uint8_t servo_pwr_level(bool on) {
#if SERVO_PWR_ACTIVE_LOW
    return on ? LOW : HIGH;
#else
    return on ? HIGH : LOW;
#endif
}

inline uint16_t clamp_servo_pulse_us(uint16_t pulse_us) {
    if (pulse_us < 500U) return 500U;
    if (pulse_us > 2500U) return 2500U;
    return pulse_us;
}

/// Safe servo power-down sequence: ALWAYS pull SERVO_PWM LOW 10 ms BEFORE driving CTRL LOW!
/// Prevents ESP32 3.3 V GPIO from back-powering the DS3218MG MCU through ESD clamp diodes.
inline void servo_safe_power_off(const ChamberBoardConfig& cfg) {
    if (g_servo_pwm_attached) {
        ledcDetach(cfg.servo_pwm_pin);
        g_servo_pwm_attached = false;
    }
    pinMode(cfg.servo_pwm_pin, OUTPUT);
    digitalWrite(cfg.servo_pwm_pin, LOW);
    delay(10);
    // Pololu #2809 CTRL level control (+ external 100 kOhm pull-down to GND): LOW = fail-safe OFF (<10 uA)
    pinMode(cfg.servo_pwr_pin, OUTPUT);
    digitalWrite(cfg.servo_pwr_pin, servo_pwr_level(false));
}

/// Safe servo power-on + 50 Hz LEDC move to target pulse width (us: 500..2500).
/// Tracks g_servo_pwm_attached so repeated calls write duty via ledcWrite() directly
/// without re-calling ledcAttach() (Arduino-ESP32 3.x safety).
inline void servo_move_pulse_us(const ChamberBoardConfig& cfg, uint16_t pulse_us) {
    const uint16_t clamped = clamp_servo_pulse_us(pulse_us);
    if (!g_servo_pwm_attached) {
        pinMode(cfg.servo_pwr_pin, OUTPUT);
        digitalWrite(cfg.servo_pwr_pin, servo_pwr_level(true));
        delay(50);  // Wait for Pololu #2809 CTRL + Pololu #4092 (6 V buck) soft-start to settle
        ledcAttach(cfg.servo_pwm_pin, 50U, 14U);  // 50 Hz, 14-bit (16384 ticks / 20000 us)
        g_servo_pwm_attached = true;
    }
    const uint32_t duty = static_cast<uint32_t>((static_cast<uint64_t>(clamped) * 16384ULL) / 20000ULL);
    ledcWrite(cfg.servo_pwm_pin, duty);
    g_servo_current_pulse_us = clamped;
}

/// Non-blocking single-step smooth servo ramp (call every ~50 ms in loop()):
/// step_us = 24 us per 50 ms advances 1200 us (900 <-> 2100 us) over ~2.50 s so
/// floating wetland collars never rock! Returns true once target_pulse_us is reached.
inline bool servo_step_toward_pulse_us(
    const ChamberBoardConfig& cfg, uint16_t target_pulse_us, uint16_t step_us = 24U) {
    const uint16_t target = clamp_servo_pulse_us(target_pulse_us);
    if (step_us == 0U) step_us = 24U;
    uint16_t next = target;
    if (g_servo_current_pulse_us < target) {
        const uint16_t diff = static_cast<uint16_t>(target - g_servo_current_pulse_us);
        next = (diff > step_us) ? static_cast<uint16_t>(g_servo_current_pulse_us + step_us) : target;
    } else if (g_servo_current_pulse_us > target) {
        const uint16_t diff = static_cast<uint16_t>(g_servo_current_pulse_us - target);
        next = (diff > step_us) ? static_cast<uint16_t>(g_servo_current_pulse_us - step_us) : target;
    }
    servo_move_pulse_us(cfg, next);
    return next == target;
}

/// Blocking smooth stepped servo ramp (~2.5 s default) for boot recovery & CLI bench tests.
/// When delta_us == 0 (e.g. boot recovery after a brownout while lid was physically closed),
/// holds target pulse for the full ramp_ms in WDT-fed 250 ms chunks so the lid completes 110 deg!
inline void servo_ramp_to_pulse_us(
    const ChamberBoardConfig& cfg, uint16_t target_pulse_us, uint16_t ramp_ms = 2500U) {
    const uint16_t target = clamp_servo_pulse_us(target_pulse_us);
    const uint16_t step_ms = 50U;
    const uint16_t steps = (ramp_ms >= step_ms) ? static_cast<uint16_t>(ramp_ms / step_ms) : 1U;
    const int32_t start_us = static_cast<int32_t>(g_servo_current_pulse_us);
    const int32_t delta_us = static_cast<int32_t>(target) - start_us;
    if (delta_us == 0) {
        servo_move_pulse_us(cfg, target);
        const uint16_t hold_ms = (ramp_ms >= 250U) ? ramp_ms : 250U;
        for (uint16_t elapsed = 0U; elapsed < hold_ms; elapsed = static_cast<uint16_t>(elapsed + 250U)) {
#ifdef ARDUINO_ARCH_ESP32
            esp_task_wdt_reset();
#endif
            const uint16_t chunk = (hold_ms - elapsed >= 250U) ? 250U : static_cast<uint16_t>(hold_ms - elapsed);
            delay(chunk);
        }
        return;
    }
    for (uint16_t i = 1U; i <= steps; ++i) {
        const int32_t p = start_us + (delta_us * static_cast<int32_t>(i)) / static_cast<int32_t>(steps);
        servo_move_pulse_us(cfg, static_cast<uint16_t>(p));
#ifdef ARDUINO_ARCH_ESP32
        esp_task_wdt_reset();
#endif
        delay(step_ms);
    }
    delay(250);  // Brief mechanical settle at end-stop before cutting servo rail
}

/// Mixing fan control: full 5.0 V DC ON/OFF for ultra-quiet Sunon MF30070V3 (15.5 dBA)
/// or Noctua NF-A4x10 5V via DFR0457 low-side N-FET (zero series-resistor cold-start stall risk!).
inline void set_mixing_fan(const ChamberBoardConfig& cfg, bool on) {
    pinMode(cfg.fan_ctrl_pin, OUTPUT);
    digitalWrite(cfg.fan_ctrl_pin, on ? HIGH : LOW);
}

/// Debounced waterproof magnetic reed switch read (true = lid tightly sealed on EPDM gasket).
inline bool is_lid_sealed(const ChamberBoardConfig& cfg) {
    int low_count = 0;
    for (int i = 0; i < 5; ++i) {
        if (digitalRead(cfg.lid_reed_pin) == LOW) ++low_count;
        delay(2);
    }
    return low_count >= 4;
}

enum class ChamberLedState {
    kOpenFlush,
    kActuating,
    kMeasuring,
    kSavingOk,
    kFault
};

inline void set_status_led(const ChamberBoardConfig& cfg, ChamberLedState st, bool on) {
    if (cfg.neopixel_pin < 0) return;
    const bool has_dedicated_pwr =
        (cfg.neopixel_power_pin >= 0 && cfg.neopixel_power_pin != cfg.i2c_power_pin);
    if (!on) {
        rgbLedWrite(cfg.neopixel_pin, 0, 0, 0);
        if (has_dedicated_pwr) {
            digitalWrite(cfg.neopixel_power_pin, LOW);
        }
        return;
    }
    if (has_dedicated_pwr) {
        digitalWrite(cfg.neopixel_power_pin, HIGH);
    }
    uint8_t r = 0, g = 0, b = 0;
    switch (st) {
        case ChamberLedState::kOpenFlush: r = 0;  g = 28; b = 16; break;
        case ChamberLedState::kActuating: r = 32; g = 22; b = 0;  break;
        case ChamberLedState::kMeasuring: r = 0;  g = 16; b = 36; break;
        case ChamberLedState::kSavingOk:  r = 20; g = 34; b = 20; break;
        case ChamberLedState::kFault:     r = 40; g = 0;  b = 0;  break;
    }
    rgbLedWrite(cfg.neopixel_pin, r, g, b);
}

}  // namespace gaia_flux::hal
