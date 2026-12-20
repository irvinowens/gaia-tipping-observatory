// =============================================================================
// GAIA Open Flux Chamber v1 — ESP32-S3 Native BLE 5.0 ExtAdv + Read-Only GATT
// License: MIT
//
// Red Team & Firmware Hardening Guarantees:
//   - Native ESP-IDF 5.3 Bluedroid BLE 5.0 APIs (ZERO third-party lib_deps!)
//   - Strictly READ-ONLY GATT profile (ESP_GATT_PERM_READ ONLY — zero WRITE,
//     zero WRITE_NR, zero CCCD writes, zero pairing/bonding, zero BLE OTA)
//   - Zero actuator / NVS / Wi-Fi credential access inside any BLE callback
//   - TRNG Static Random BLE address persisted in NVS (never factory IEEE MAC)
//   - Dual Advertising Sets (4.0 s cycle, 0 dBm):
//       * Instance 0: BLE 5.0 Extended Adv (115 B unchained AUX_ADV_IND, 1M PHY)
//       * Instance 1: BLE 4.2 Legacy Fallback (connectable ADV_IND + 20 B SCAN_RSP)
//   - Max 1 concurrent GATT client + hard 15-second session disconnect guard
//   - pause() / resume() silence BLE during closure sampling, servo strokes,
//     and optional Wi-Fi sync so RF bursts never perturb SCD41/ADS1115!
// =============================================================================
#pragma once

#include <Arduino.h>
#include <esp_bt.h>
#include <esp_bt_defs.h>
#include <esp_bt_main.h>
#include <esp_gap_ble_api.h>
#include <esp_gatts_api.h>
#include <esp_random.h>
#include <esp_timer.h>

#include <array>
#include <cstddef>
#include <cstdint>
#include <cstring>

#include "gaia_flux/ble_telemetry.hpp"

namespace gaia_flux {
namespace ble_hal {

static constexpr uint8_t  kAdvInstExt    = 0U;
static constexpr uint8_t  kAdvInstLegacy = 1U;
static constexpr uint16_t kGattAppId     = 0x6A1AU;
static constexpr uint64_t kMaxSessionUs  = 15000000ULL;  // Hard 15 s GATT session timeout

// 4.0 s advertising interval in 0.625 ms BLE units (6400 * 0.625 ms = 4000 ms)
static constexpr uint32_t kAdvIntervalMin = 6400U;
static constexpr uint32_t kAdvIntervalMax = 6560U;  // 4.0–4.1 s jitter

enum AttrIdx : uint8_t {
    IDX_SVC = 0,
    IDX_CHAR_MANIFEST_DECL,
    IDX_CHAR_MANIFEST_VAL,
    IDX_CHAR_SUM0_DECL, IDX_CHAR_SUM0_VAL,
    IDX_CHAR_SUM1_DECL, IDX_CHAR_SUM1_VAL,
    IDX_CHAR_SUM2_DECL, IDX_CHAR_SUM2_VAL,
    IDX_CHAR_SUM3_DECL, IDX_CHAR_SUM3_VAL,
    IDX_CHAR_SUM4_DECL, IDX_CHAR_SUM4_VAL,
    IDX_CHAR_SUM5_DECL, IDX_CHAR_SUM5_VAL,
    IDX_CHAR_SUM6_DECL, IDX_CHAR_SUM6_VAL,
    IDX_CHAR_SUM7_DECL, IDX_CHAR_SUM7_VAL,
    IDX_CHAR_RAW0_DECL, IDX_CHAR_RAW0_VAL,
    IDX_CHAR_RAW1_DECL, IDX_CHAR_RAW1_VAL,
    IDX_CHAR_RAW2_DECL, IDX_CHAR_RAW2_VAL,
    IDX_CHAR_RAW3_DECL, IDX_CHAR_RAW3_VAL,
    IDX_CHAR_RAW4_DECL, IDX_CHAR_RAW4_VAL,
    IDX_CHAR_RAW5_DECL, IDX_CHAR_RAW5_VAL,
    IDX_NB
};

class BleFluxService {
  public:
    bool begin(uint32_t node_uid, const uint8_t static_rand_addr[6], bool enabled) {
        enabled_ = enabled;
        node_uid_ = node_uid;
        std::memcpy(rand_addr_, static_rand_addr, 6U);
        // Ensure Bluetooth Static Random Address top two MSBs == 0b11
        rand_addr_[0] |= 0xC0U;
        if (!enabled_) return true;
        if (initialized_) return true;

        esp_bt_controller_mem_release(ESP_BT_MODE_CLASSIC_BT);
        esp_bt_controller_config_t bt_cfg = BT_CONTROLLER_INIT_CONFIG_DEFAULT();
        if (esp_bt_controller_init(&bt_cfg) != ESP_OK) return false;
        if (esp_bt_controller_enable(ESP_BT_MODE_BLE) != ESP_OK) return false;
        if (esp_bluedroid_init() != ESP_OK) return false;
        if (esp_bluedroid_enable() != ESP_OK) return false;

        // Disable pairing & bonding completely (Red Team Control #9)
        esp_ble_auth_req_t auth_req = ESP_LE_AUTH_NO_BOND;
        esp_ble_io_cap_t iocap = ESP_IO_CAP_NONE;
        esp_ble_gap_set_security_param(ESP_BLE_SM_AUTHEN_REQ_MODE, &auth_req, sizeof(auth_req));
        esp_ble_gap_set_security_param(ESP_BLE_SM_IOCAP_MODE, &iocap, sizeof(iocap));

        esp_ble_tx_power_set(ESP_BLE_PWR_TYPE_ADV, ESP_PWR_LVL_N0);
        esp_ble_tx_power_set(ESP_BLE_PWR_TYPE_DEFAULT, ESP_PWR_LVL_N0);

        instance_ = this;
        esp_ble_gap_register_callback(&BleFluxService::gap_cb);
        esp_ble_gatts_register_callback(&BleFluxService::gatts_cb);
        esp_ble_gatts_app_register(kGattAppId);

        configure_adv_sets();
        initialized_ = true;
        return true;
    }

    // Called ONLY outside sampling/servo/Wi-Fi windows after a new closure commits
    void publish_closure(
        const ble::BleFluxAdvFrame& frame,
        const FluxSample* raw_samples,
        std::size_t n_raw_samples,
        const char* fw_version) {
        // Freeze static snapshots BEFORE exposing over BLE
        latest_frame_ = frame;
        summary_ring_.push(frame);
        raw_store_.capture(frame.latest_cycle_seq, raw_samples, n_raw_samples);

        latest_frame_.backlog_count = summary_ring_.count();
        latest_frame_.raw_l0_chunks = raw_store_.chunk_count();

        // Refresh static summary pages
        for (std::size_t p = 0; p < ble::kSummaryPagesCount; ++p) {
            summary_page_lens_[p] = summary_ring_.encode_page(
                p, summary_pages_[p].data(), summary_pages_[p].size());
        }

        // Refresh manifest snapshot (80 B latest frame + fw_version + page/chunk counts; ZERO PII/GPS!)
        std::size_t mpos = ble::encode_ble_flux_adv_frame(latest_frame_, manifest_buf_.data(), manifest_buf_.size());
        if (mpos == ble::kAdvFrameBytes) {
            manifest_buf_[mpos++] = summary_ring_.active_page_count();
            manifest_buf_[mpos++] = raw_store_.chunk_count();
            const std::size_t vlen = (fw_version != nullptr)
                                         ? std::min<std::size_t>(std::strlen(fw_version), 24U)
                                         : 0U;
            manifest_buf_[mpos++] = static_cast<uint8_t>(vlen);
            if (vlen > 0U) {
                std::memcpy(manifest_buf_.data() + mpos, fw_version, vlen);
                mpos += vlen;
            }
            manifest_len_ = mpos;
        }

        if (initialized_ && enabled_) {
            update_adv_payloads();
        }
    }

    void pause_radio() {
        paused_ = true;
        if (!initialized_) return;
        if (client_connected_) {
            esp_ble_gap_disconnect(client_bda_);
            client_connected_ = false;
        }
        const uint8_t insts[2] = {kAdvInstExt, kAdvInstLegacy};
        esp_ble_gap_ext_adv_stop(2U, insts);
        advertising_ = false;
    }

    void resume_radio() {
        paused_ = false;
        if (!initialized_ || !enabled_) return;
        if (!client_connected_ && !advertising_) {
            start_adv_sets();
        }
    }

    // Called from main loop() to enforce the hard 15 s GATT session timeout
    void poll_timeout() {
        if (!initialized_ || !client_connected_) return;
        const uint64_t now = static_cast<uint64_t>(esp_timer_get_time());
        if ((now - client_conn_us_) >= kMaxSessionUs) {
            esp_ble_gap_disconnect(client_bda_);
            client_connected_ = false;
            if (!paused_ && enabled_) start_adv_sets();
        }
    }

    bool is_enabled() const { return enabled_; }
    bool is_advertising() const { return advertising_; }

  private:
    static BleFluxService* instance_;

    bool initialized_      = false;
    bool enabled_          = false;
    bool paused_           = false;
    bool advertising_      = false;
    bool client_connected_ = false;
    uint32_t node_uid_     = 0U;
    uint8_t rand_addr_[6]{};
    esp_bd_addr_t client_bda_{};
    uint64_t client_conn_us_ = 0ULL;
    esp_gatt_if_t gatts_if_  = ESP_GATT_IF_NONE;
    uint16_t handles_[IDX_NB]{};

    ble::BleFluxAdvFrame latest_frame_{};
    ble::SummaryRingStore summary_ring_{};
    ble::RawL0ChunkStore raw_store_{};

    std::array<uint8_t, 128> manifest_buf_{};
    std::size_t manifest_len_ = 0U;
    std::array<std::array<uint8_t, ble::kSummaryPageMaxBytes>, ble::kSummaryPagesCount> summary_pages_{};
    std::array<std::size_t, ble::kSummaryPagesCount> summary_page_lens_{};

    void configure_adv_sets() {
        // Instance 0: BLE 5.0 Extended Advertising (non-connectable, 1M PHY, 4.0 s cycle)
        esp_ble_gap_ext_adv_params_t ext_params{};
        ext_params.type           = ESP_BLE_GAP_SET_EXT_ADV_PROP_NONCONN_NONSCANNABLE_UNDIRECTED;
        ext_params.interval_min   = kAdvIntervalMin;
        ext_params.interval_max   = kAdvIntervalMax;
        ext_params.channel_map    = ADV_CHNL_ALL;
        ext_params.own_addr_type  = BLE_ADDR_TYPE_RANDOM;
        ext_params.filter_policy  = ADV_FILTER_ALLOW_SCAN_ANY_CON_ANY;
        ext_params.tx_power       = 0;
        ext_params.primary_phy    = ESP_BLE_GAP_PHY_1M;
        ext_params.max_skip       = 0;
        ext_params.secondary_phy  = ESP_BLE_GAP_PHY_1M;
        ext_params.sid            = 0;
        ext_params.scan_req_notif = false;
        esp_ble_gap_ext_adv_set_params(kAdvInstExt, &ext_params);
        esp_ble_gap_ext_adv_set_rand_addr(kAdvInstExt, rand_addr_);

        // Instance 1: BLE 4.2 Legacy Fallback (connectable ADV_IND + 20 B SCAN_RSP)
        esp_ble_gap_ext_adv_params_t leg_params = ext_params;
        leg_params.type = ESP_BLE_GAP_SET_EXT_ADV_PROP_LEGACY_IND;
        leg_params.sid  = 1;
        esp_ble_gap_ext_adv_set_params(kAdvInstLegacy, &leg_params);
        esp_ble_gap_ext_adv_set_rand_addr(kAdvInstLegacy, rand_addr_);

        update_adv_payloads();
    }

    void update_adv_payloads() {
        uint8_t ext_pdu[ble::kExtAdvPduBytes]{};
        const std::size_t ext_len = ble::build_ext_adv_pdu(latest_frame_, ext_pdu, sizeof(ext_pdu));
        if (ext_len > 0U) {
            esp_ble_gap_config_ext_adv_data_raw(kAdvInstExt, static_cast<uint16_t>(ext_len), ext_pdu);
        }

        // Legacy 31 B ADV_IND: Flags (3 B) + 128-bit GAIA Service UUID (18 B) + Short Name "GAIA-FC1" (10 B)
        uint8_t leg_adv[31]{};
        std::size_t p = 0U;
        leg_adv[p++] = 0x02U; leg_adv[p++] = 0x01U; leg_adv[p++] = 0x06U;
        leg_adv[p++] = 17U;   leg_adv[p++] = 0x07U;  // Complete List of 128-bit Service UUIDs
        std::memcpy(leg_adv + p, ble::kServiceUuid128Le.data(), 16U); p += 16U;
        leg_adv[p++] = 9U;    leg_adv[p++] = 0x08U;  // Shortened Local Name
        std::memcpy(leg_adv + p, "GAIA-FC1", 8U); p += 8U;
        esp_ble_gap_config_ext_adv_data_raw(kAdvInstLegacy, static_cast<uint16_t>(p), leg_adv);

        // Legacy SCAN_RSP: 20 B BleLegacyBeacon inside AD Type 0x16 (16-bit Service Data 0x6A1A)
        uint8_t scan_rsp[24]{};
        scan_rsp[0] = static_cast<uint8_t>(1U + 2U + ble::kLegacyBeaconBytes);
        scan_rsp[1] = 0x16U;
        scan_rsp[2] = 0x1AU;
        scan_rsp[3] = 0x6AU;
        ble::encode_ble_legacy_beacon(latest_frame_, scan_rsp + 4, ble::kLegacyBeaconBytes);
        esp_ble_gap_config_ext_scan_rsp_data_raw(kAdvInstLegacy, 24U, scan_rsp);
    }

    void start_adv_sets() {
        if (!initialized_ || !enabled_ || paused_) return;
        esp_ble_gap_ext_adv_t sets[2] = {
            {kAdvInstExt, 0U, 0U},
            {kAdvInstLegacy, 0U, 0U},
        };
        if (esp_ble_gap_ext_adv_start(2U, sets) == ESP_OK) {
            advertising_ = true;
        }
    }

    const uint8_t* resolve_readonly_attr(uint16_t handle, std::size_t& out_len) const {
        if (handle == handles_[IDX_CHAR_MANIFEST_VAL]) {
            out_len = manifest_len_;
            return manifest_buf_.data();
        }
        for (std::size_t p = 0; p < ble::kSummaryPagesCount; ++p) {
            if (handle == handles_[IDX_CHAR_SUM0_VAL + 2U * p]) {
                out_len = summary_page_lens_[p];
                return summary_pages_[p].data();
            }
        }
        for (std::size_t c = 0; c < ble::kRawL0MaxChunks; ++c) {
            if (handle == handles_[IDX_CHAR_RAW0_VAL + 2U * c]) {
                return raw_store_.chunk_data(c, out_len);
            }
        }
        out_len = 0U;
        return nullptr;
    }

    static void gap_cb(esp_gap_ble_cb_event_t event, esp_ble_gap_cb_param_t* param) {
        (void)param;
        if (instance_ == nullptr) return;
        if (event == ESP_GAP_BLE_EXT_ADV_DATA_SET_COMPLETE_EVT && !instance_->paused_ && !instance_->client_connected_) {
            instance_->start_adv_sets();
        }
    }

    static void gatts_cb(esp_gatts_cb_event_t event, esp_gatt_if_t gatts_if, esp_ble_gatts_cb_param_t* param) {
        if (instance_ == nullptr) return;
        switch (event) {
            case ESP_GATTS_REG_EVT: {
                instance_->gatts_if_ = gatts_if;
                static uint16_t primary_svc_uuid = ESP_GATT_UUID_PRI_SERVICE;
                static uint16_t char_decl_uuid   = ESP_GATT_UUID_CHAR_DECLARE;
                static uint8_t  char_prop_read   = ESP_GATT_CHAR_PROP_BIT_READ;  // STRICTLY READ-ONLY!

                static std::array<std::array<uint8_t, 16>, 15> char_uuids{};
                for (std::size_t i = 0; i < char_uuids.size(); ++i) {
                    char_uuids[i] = ble::kServiceUuid128Le;
                }
                char_uuids[0][0] = ble::kCharManifestId;
                for (std::size_t p = 0; p < 8U; ++p) char_uuids[1U + p][0] = static_cast<uint8_t>(ble::kCharSummaryPage0Id + p);
                for (std::size_t c = 0; c < 6U; ++c) char_uuids[9U + c][0] = static_cast<uint8_t>(ble::kCharRawL0Chunk0Id + c);

                static esp_gatts_attr_db_t db[IDX_NB]{};
                db[IDX_SVC] = {{ESP_GATT_AUTO_RSP},
                               {ESP_UUID_LEN_16, reinterpret_cast<uint8_t*>(&primary_svc_uuid), ESP_GATT_PERM_READ,
                                16U, 16U, const_cast<uint8_t*>(ble::kServiceUuid128Le.data())}};

                for (std::size_t i = 0; i < 15U; ++i) {
                    const std::size_t d_idx = 1U + 2U * i;
                    const std::size_t v_idx = d_idx + 1U;
                    db[d_idx] = {{ESP_GATT_AUTO_RSP},
                                 {ESP_UUID_LEN_16, reinterpret_cast<uint8_t*>(&char_decl_uuid), ESP_GATT_PERM_READ,
                                  1U, 1U, &char_prop_read}};
                    db[v_idx] = {{ESP_GATT_RSP_BY_APP},
                                 {ESP_UUID_LEN_128, char_uuids[i].data(), ESP_GATT_PERM_READ,
                                  512U, 0U, nullptr}};
                }
                esp_ble_gatts_create_attr_tab(db, gatts_if, IDX_NB, 0U);
                break;
            }
            case ESP_GATTS_CREAT_ATTR_TAB_EVT:
                if (param->add_attr_tab.status == ESP_GATT_OK && param->add_attr_tab.num_handle == IDX_NB) {
                    std::memcpy(instance_->handles_, param->add_attr_tab.handles, sizeof(instance_->handles_));
                    esp_ble_gatts_start_service(instance_->handles_[IDX_SVC]);
                }
                break;
            case ESP_GATTS_CONNECT_EVT:
                // Cap to 1 concurrent GATT client; record timestamp for hard 15 s disconnect
                if (instance_->client_connected_ || instance_->paused_) {
                    esp_ble_gap_disconnect(param->connect.remote_bda);
                    break;
                }
                instance_->client_connected_ = true;
                instance_->advertising_ = false;
                std::memcpy(instance_->client_bda_, param->connect.remote_bda, sizeof(esp_bd_addr_t));
                instance_->client_conn_us_ = static_cast<uint64_t>(esp_timer_get_time());
                break;
            case ESP_GATTS_DISCONNECT_EVT:
                instance_->client_connected_ = false;
                if (!instance_->paused_ && instance_->enabled_) {
                    instance_->start_adv_sets();
                }
                break;
            case ESP_GATTS_READ_EVT: {
                // Strictly bounds-checked read-only slice from dedicated static snapshot!
                esp_gatt_rsp_t rsp{};
                rsp.attr_value.handle = param->read.handle;
                rsp.attr_value.offset = param->read.offset;
                std::size_t snap_len = 0U;
                const uint8_t* snap = instance_->resolve_readonly_attr(param->read.handle, snap_len);
                if (snap == nullptr || snap_len == 0U) {
                    esp_ble_gatts_send_response(gatts_if, param->read.conn_id, param->read.trans_id,
                                                ESP_GATT_OK, &rsp);
                    break;
                }
                if (param->read.offset >= snap_len) {
                    esp_ble_gatts_send_response(gatts_if, param->read.conn_id, param->read.trans_id,
                                                ESP_GATT_INVALID_OFFSET, nullptr);
                    break;
                }
                const std::size_t copied = ble::copy_readonly_gatt_slice(
                    snap, snap_len, param->read.offset,
                    rsp.attr_value.value, sizeof(rsp.attr_value.value));
                rsp.attr_value.len = static_cast<uint16_t>(copied);
                esp_ble_gatts_send_response(gatts_if, param->read.conn_id, param->read.trans_id,
                                            ESP_GATT_OK, &rsp);
                break;
            }
            case ESP_GATTS_WRITE_EVT:
                // Defense-in-depth: reject any write attempt even though no attr has PERM_WRITE
                if (param->write.need_rsp) {
                    esp_ble_gatts_send_response(gatts_if, param->write.conn_id, param->write.trans_id,
                                                ESP_GATT_WRITE_NOT_PERMIT, nullptr);
                }
                break;
            default:
                break;
        }
    }
};

inline BleFluxService* BleFluxService::instance_ = nullptr;

}  // namespace ble_hal
}  // namespace gaia_flux
