#pragma once
// =============================================================================
// GAIA Open Flux Chamber v1 — Board Pin, Servo/Fan Actuator & MicroSD HAL
// License: MIT
// Hardware safety invariants:
//   - Servo power switched ONLY via level-shifted high-side load switch (Pololu #2808)
//   - ALWAYS drive SERVO_PWM = LOW 10 ms BEFORE cutting SERVO_PWR = LOW
//   - Hard 4.0 s servo stall cutoff enforced by ChamberFsm + hardware watchdog
//   - Magnetic reed switch (LID_REED_PIN) INPUT_PULLUP (LOW = lid sealed)
//   - Mixing fan driven via low-side N-FET (DC-throttled via 39-47 ohm or 25 kHz PWM)
//   - Guarded Wire1 (SOC_I2C_NUM > 1) and Arduino-ESP32 3.x rgbLedWrite()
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
    int i2c_power_pin;      // -1 if always powered
    int neopixel_power_pin; // -1 if always powered
    int neopixel_pin;       // -1 if none
    int boot_pin;
    // Flux chamber actuator & storage pins
    int servo_pwr_pin;      // Drives Pololu #2808 ON pin (HIGH = 6V servo rail ON)
    int servo_pwm_pin;      // 50 Hz servo signal via 1 kOhm series resistor
    int fan_ctrl_pin;       // Low-side N-FET gate (25 kHz PWM or ON/OFF w/ 39-47 Ohm DC drop)
    int lid_reed_pin;       // Waterproof reed switch (INPUT_PULLUP, LOW = SEALED)
    int sd_cs_pin;          // MicroSD SPI CS pin (Adafruit MicroSD BFF = A2 / TX)
};

inline ChamberBoardConfig get_board_config() {
#if defined(GAIA_BOARD_QTPY_S3)
    // Adafruit QT Py ESP32-S3 + MicroSD BFF (STEMMA QT on Wire1 SDA=41, SCL=40)
    // QT Py pins: A0=18 (SERVO_PWR), A1=17 (SERVO_PWM), A2=9 (FAN_CTRL), A3=8 (LID_REED), TX=5 (SD_CS)
    return ChamberBoardConfig{
        "adafruit_qtpy_esp32s3",
        41, 40, true,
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
        0,
        18,  // A0: SERVO_PWR -> Pololu #2808 ON
        17,  // A1: SERVO_PWM -> 1 kOhm -> DS3218MG signal
        9,   // A2: FAN_CTRL  -> 2N7002/IRLML2502 gate
        8,   // A3: LID_REED  -> waterproof reed switch to GND
        5    // TX: SD_CS     -> Adafruit MicroSD BFF CS (default TX pad)
    };
#elif defined(GAIA_BOARD_FEATHER_S3)
    // Adafruit Feather ESP32-S3 (STEMMA QT on Wire SDA/SCL)
    return ChamberBoardConfig{
        "adafruit_feather_esp32s3",
        SDA, SCL, false,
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
        0,
        5,   // D5: SERVO_PWR
        6,   // D6: SERVO_PWM
        9,   // D9:  FAN_CTRL
        11,  // D11: LID_REED (free GPIO; avoids Adalogger FeatherWing D10 SD_CS!)
        10   // D10: SD_CS    (hardwired D10 on Adafruit Adalogger FeatherWing PID 2922)
    };
#else
    // ESP32-S3-DevKitC-1
    return ChamberBoardConfig{
        "esp32_s3_devkitc",
        8, 9, false,
        -1, -1, 48, 0,
        4,   // GPIO4: SERVO_PWR
        5,   // GPIO5: SERVO_PWM
        6,   // GPIO6: FAN_CTRL
        7,   // GPIO7: LID_REED
        10   // GPIO10: SD_CS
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

/// Safe servo power-down sequence: ALWAYS pull SERVO_PWM LOW 10 ms BEFORE cutting SERVO_PWR!
/// Prevents ESP32 3.3 V GPIO from back-powering the DS3218MG MCU through ESD clamp diodes.
inline void servo_safe_power_off(const ChamberBoardConfig& cfg) {
    ledcDetach(cfg.servo_pwm_pin);
    pinMode(cfg.servo_pwm_pin, OUTPUT);
    digitalWrite(cfg.servo_pwm_pin, LOW);
    delay(10);
    digitalWrite(cfg.servo_pwr_pin, LOW);
}

/// Safe servo power-on + 50 Hz LEDC move to target pulse width (us: 500..2500).
inline void servo_move_pulse_us(const ChamberBoardConfig& cfg, uint16_t pulse_us) {
    pinMode(cfg.servo_pwr_pin, OUTPUT);
    digitalWrite(cfg.servo_pwr_pin, HIGH);
    delay(50);  // Wait for Pololu #2808 or opto-relay + 6 V IP67 buck & 2200 uF cap to settle
    ledcAttach(cfg.servo_pwm_pin, 50U, 14U);  // 50 Hz, 14-bit (16384 ticks / 20000 us)
    const uint32_t duty = static_cast<uint32_t>((static_cast<uint64_t>(pulse_us) * 16384ULL) / 20000ULL);
    ledcWrite(cfg.servo_pwm_pin, duty);
}

/// Mixing fan control: ON/OFF DC-throttled via 39-47 ohm resistor (zero audible PWM whine)
/// or ultrasonic 25 kHz PWM above SCD41 photoacoustic microphone sensitivity.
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
    uint8_t r = 0, g = 0, b = 0;
    if (on) {
        switch (st) {
            case ChamberLedState::kOpenFlush: r = 0;  g = 28; b = 16; break;
            case ChamberLedState::kActuating: r = 32; g = 22; b = 0;  break;
            case ChamberLedState::kMeasuring: r = 0;  g = 16; b = 36; break;
            case ChamberLedState::kSavingOk:  r = 20; g = 34; b = 20; break;
            case ChamberLedState::kFault:     r = 40; g = 0;  b = 0;  break;
        }
    }
    rgbLedWrite(cfg.neopixel_pin, r, g, b);
}

}  // namespace gaia_flux::hal
