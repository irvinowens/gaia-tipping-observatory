// =============================================================================
// GAIA Open Flux Chamber v1 — Virtual Adafruit ESP32-S3 Board Simulator
// with Real BLE 5.0 Extended Advertising & L2CAP/ATT/Read-Only GATT over TCP
// License: MIT
//
// Runs the EXACT production C++17 firmware physics, regression, HMR, ebullition,
// and ble_telemetry.hpp wire codecs on virtual SCD41/SHT45/BMP581/ADS1115/DS3231
// hardware, exposing a real Bluetooth Core Spec 5.3 L2CAP (CID 0x0004) + ATT/GATT
// peripheral over TCP (:9400) plus a live fault-injection control port (:9401).
//
// Build:
//   g++ -std=c++17 -O2 -Wall -Wextra -Werror -pthread -I../firmware/include gaia_virtual_esp32s3.cpp -o /tmp/gaia_virtual_esp32s3
// =============================================================================

#include <arpa/inet.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <poll.h>
#include <sys/socket.h>
#include <unistd.h>

#include <algorithm>
#include <array>
#include <atomic>
#include <chrono>
#include <cmath>
#include <csignal>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <mutex>
#include <sstream>
#include <string>
#include <thread>
#include <vector>

#include "gaia_flux/ble_telemetry.hpp"
#include "gaia_flux/chamber_fsm.hpp"
#include "gaia_flux/cosore_csv.hpp"
#include "gaia_flux/flux_physics.hpp"
#include "gaia_flux/flux_regression.hpp"

namespace {

using namespace gaia_flux;
using namespace gaia_flux::ble;

// ---- Virtual BLE-over-TCP Link-Layer Envelope ----
// Frame format: [1 B link_type][2 B length LE][payload...]
constexpr uint8_t kLinkAdvPdu     = 0x01U;  // Virtual radio advertising broadcast
constexpr uint8_t kLinkConnReq    = 0x02U;  // LE-ACL Connect Request (6 B peer/target addr)
constexpr uint8_t kLinkConnRsp    = 0x03U;  // LE-ACL Connect Response (1 B status: 0=OK, 0x85=133, 0x08=timeout)
constexpr uint8_t kLinkL2capPdu   = 0x04U;  // Real Bluetooth L2CAP PDU: [2 B len][2 B CID=0x0004][ATT PDU...]
constexpr uint8_t kLinkDisconnect = 0x05U;  // LE-ACL Disconnect (1 B reason)

// ---- Real Bluetooth Core Spec 5.3 L2CAP & ATT Constants ----
constexpr uint16_t kL2capCidAtt               = 0x0004U;
constexpr uint8_t  kAttErrorRsp               = 0x01U;
constexpr uint8_t  kAttExchangeMtuReq         = 0x02U;
constexpr uint8_t  kAttExchangeMtuRsp         = 0x03U;
constexpr uint8_t  kAttReadByTypeReq          = 0x08U;
constexpr uint8_t  kAttReadByTypeRsp          = 0x09U;
constexpr uint8_t  kAttReadReq                = 0x0AU;
constexpr uint8_t  kAttReadRsp                = 0x0BU;
constexpr uint8_t  kAttReadBlobReq            = 0x0CU;
constexpr uint8_t  kAttReadBlobRsp            = 0x0DU;
constexpr uint8_t  kAttReadByGroupTypeReq     = 0x10U;
constexpr uint8_t  kAttReadByGroupTypeRsp     = 0x11U;
constexpr uint8_t  kAttWriteReq               = 0x12U;
constexpr uint8_t  kAttWriteCmd               = 0x52U;

constexpr uint8_t  kAttErrInvalidHandle       = 0x01U;
constexpr uint8_t  kAttErrWriteNotPermitted   = 0x03U;
constexpr uint8_t  kAttErrRequestNotSupported = 0x06U;
constexpr uint8_t  kAttErrInvalidOffset       = 0x07U;
constexpr uint8_t  kAttErrAttributeNotFound   = 0x0AU;

constexpr uint16_t kUuidPrimaryService        = 0x2800U;
constexpr uint16_t kUuidCharDeclaration       = 0x2803U;
constexpr uint8_t  kGattPropReadOnly          = 0x02U;

std::atomic<bool> g_running{true};

void handle_sig(int) { g_running.store(false); }

bool write_all(int fd, const uint8_t* data, std::size_t len) {
    std::size_t sent = 0U;
    while (sent < len) {
        const ssize_t n = ::send(fd, data + sent, len - sent, MSG_NOSIGNAL);
        if (n <= 0) return false;
        sent += static_cast<std::size_t>(n);
    }
    return true;
}

bool read_exact(int fd, uint8_t* dst, std::size_t len) {
    std::size_t got = 0U;
    while (got < len) {
        const ssize_t n = ::recv(fd, dst + got, len - got, 0);
        if (n <= 0) return false;
        got += static_cast<std::size_t>(n);
    }
    return true;
}

bool send_link_frame(int fd, uint8_t link_type, const uint8_t* payload, std::size_t len) {
    if (len > 65535U) return false;
    uint8_t hdr[3] = {
        link_type,
        static_cast<uint8_t>(len & 0xFFU),
        static_cast<uint8_t>((len >> 8) & 0xFFU)
    };
    return write_all(fd, hdr, 3U) && (len == 0U || write_all(fd, payload, len));
}

bool send_att_over_l2cap(int fd, const std::vector<uint8_t>& att_pdu) {
    std::vector<uint8_t> l2cap(4U + att_pdu.size());
    put_u16_le(l2cap.data() + 0, static_cast<uint16_t>(att_pdu.size()));
    put_u16_le(l2cap.data() + 2, kL2capCidAtt);
    std::memcpy(l2cap.data() + 4, att_pdu.data(), att_pdu.size());
    return send_link_frame(fd, kLinkL2capPdu, l2cap.data(), l2cap.size());
}

std::vector<uint8_t> make_att_error(uint8_t req_op, uint16_t handle, uint8_t err_code) {
    std::vector<uint8_t> rsp(5U);
    rsp[0] = kAttErrorRsp;
    rsp[1] = req_op;
    put_u16_le(rsp.data() + 2, handle);
    rsp[4] = err_code;
    return rsp;
}

struct VirtualCharEntry {
    uint16_t decl_handle;
    uint16_t val_handle;
    std::array<uint8_t, 16> uuid128_le;
};

class VirtualEsp32S3Board {
  public:
    VirtualEsp32S3Board() {
        // NVS-persisted TRNG node UID & BLE Static Random Address (MSB=11; zero factory MAC!)
        node_uid_ = 0xA1B2C3D4U;
        rand_addr_ = {0xC6, 0xA1, 0xF0, 0x32, 0xC3, 0xD4};
        ccfg_.volume_m3 = 0.0063;
        ccfg_.area_m2 = 0.0314159;
        ccfg_.collar_age_hr = 72.0;

        // Build strictly READ-ONLY GATT attribute table (handles 0x0001..0x001F)
        //   0x0001: Primary Service (GAIA Flux Read-Only Telemetry)
        //   0x0002/0x0003: MANIFEST_AND_LATEST (...0002)
        //   0x0004..0x0013: SUMMARY_PAGE_0..7 (...0010..0017)
        //   0x0014..0x001F: RAW_L0_CHUNK_0..5 (...0020..0025)
        uint16_t h = 0x0002U;
        auto add_char = [&](uint8_t id_byte) {
            std::array<uint8_t, 16> u = kServiceUuid128Le;
            u[0] = id_byte;
            chars_.push_back(VirtualCharEntry{h, static_cast<uint16_t>(h + 1U), u});
            h = static_cast<uint16_t>(h + 2U);
        };
        add_char(kCharManifestId);
        for (uint8_t p = 0; p < kSummaryPagesCount; ++p) add_char(static_cast<uint8_t>(kCharSummaryPage0Id + p));
        for (uint8_t c = 0; c < kRawL0MaxChunks; ++c) add_char(static_cast<uint8_t>(kCharRawL0Chunk0Id + c));

        // Seed 12 realistic marsh closures through the REAL C++17 analyze_flux_closure() solver!
        for (int i = 1; i <= 12; ++i) {
            run_simulated_closure(i == 4 || i == 9 || i == 12);
        }
    }

    // Runs a real 540 s synthetic marsh closure through production analyze_flux_closure()!
    void run_simulated_closure(bool with_ebullition) {
        std::lock_guard<std::mutex> lk(mu_);
        ++closure_seq_;
        const int64_t ts_utc = 1797724800LL + static_cast<int64_t>(closure_seq_) * 1800LL;
        const std::size_t n_samples = 108U;  // 540 s @ 5 s cadence
        std::vector<FluxSample> samples(n_samples);

        const double co2_slope_ppm_s = 0.24 + 0.015 * static_cast<double>(closure_seq_ % 7U);
        const double ch4_base_slope = 0.0045;
        for (std::size_t i = 0; i < n_samples; ++i) {
            const double t = 5.0 * static_cast<double>(i);
            const double temp_c = 19.2 + 0.0011 * t;
            const double rh_pct = 83.5;
            const double press_pa = 101325.0;
            const double xv = water_vapor_mole_fraction(temp_c, rh_pct, press_pa);
            const double co2_dry = 425.0 + co2_slope_ppm_s * t;
            const double co2_wet = co2_dry * (1.0 - xv);
            double ch4_dry = 2.0 + ch4_base_slope * t;
            if (with_ebullition && t >= 300.0) {
                ch4_dry += 14.5;  // Persistent methane bubble step-jump!
            }
            FluxSample s{};
            s.t_s = t;
            s.co2_wet_ppm = co2_wet;
            s.co2_dry_ppm = co2_dry;
            s.ch4_dry_ppm = ch4_dry;
            s.tgs_v0_v = 0.610 + 0.0045 * (ch4_dry - 2.0);
            s.tgs_v1_v = 2.500;
            s.tgs_rs_ohm = 9980.0 * ((2.0 * s.tgs_v1_v / s.tgs_v0_v) - 1.0);
            s.temp_c = temp_c;
            s.rh_pct = rh_pct;
            s.x_h2o = xv;
            s.press_pa = press_pa;
            s.ch4_valid = true;
            s.lid_closed = true;
            samples[i] = s;
        }

        FluxClosureSummary sum = analyze_flux_closure(samples.data(), samples.size(), ccfg_);
        BleFluxAdvFrame frame = build_adv_frame_from_summary(
            node_uid_, closure_seq_, 0U, 0U, ts_utc, ccfg_, sum,
            1U /* floating wetland */, 13020U /* 13.02 V 4S LiFePO4 */,
            "official", 0U, "feba9e10", "1122334455667788", true, true);

        summary_ring_.push(frame);
        raw_store_.capture(closure_seq_, samples.data(), samples.size());
        frame.backlog_count = summary_ring_.count();
        frame.raw_l0_chunks = raw_store_.chunk_count();
        latest_frame_ = frame;

        for (std::size_t p = 0; p < kSummaryPagesCount; ++p) {
            summary_page_lens_[p] = summary_ring_.encode_page(p, summary_pages_[p].data(), summary_pages_[p].size());
        }

        std::size_t mpos = encode_ble_flux_adv_frame(latest_frame_, manifest_buf_.data(), manifest_buf_.size());
        const char* ver = "1.0.0-virt";
        manifest_buf_[mpos++] = summary_ring_.active_page_count();
        manifest_buf_[mpos++] = raw_store_.chunk_count();
        manifest_buf_[mpos++] = static_cast<uint8_t>(std::strlen(ver));
        std::memcpy(manifest_buf_.data() + mpos, ver, std::strlen(ver));
        manifest_len_ = mpos + std::strlen(ver);
    }

    std::vector<uint8_t> build_radio_adv_packet(bool legacy_override) {
        std::lock_guard<std::mutex> lk(mu_);
        const bool send_legacy = legacy_override || legacy_only_mode_;
        std::vector<uint8_t> pkt;
        pkt.reserve(10U + kExtAdvPduBytes);
        pkt.insert(pkt.end(), rand_addr_.begin(), rand_addr_.end());
        pkt.push_back(static_cast<uint8_t>(rssi_dbm_));
        pkt.push_back(send_legacy ? 0x03U : 0x02U);  // bit0=legacy, bit1=connectable-peer-available
        pkt.push_back(1U);  // primary PHY = 1M
        pkt.push_back(send_legacy ? 0U : 1U);  // secondary PHY = 1M
        if (!send_legacy) {
            uint8_t ext_pdu[kExtAdvPduBytes]{};
            const std::size_t n = build_ext_adv_pdu(latest_frame_, ext_pdu, sizeof(ext_pdu));
            pkt.insert(pkt.end(), ext_pdu, ext_pdu + n);
        } else {
            uint8_t scan_rsp[24]{};
            scan_rsp[0] = static_cast<uint8_t>(1U + 2U + kLegacyBeaconBytes);
            scan_rsp[1] = 0x16U;
            scan_rsp[2] = 0x1AU;
            scan_rsp[3] = 0x6AU;
            encode_ble_legacy_beacon(latest_frame_, scan_rsp + 4, kLegacyBeaconBytes);
            pkt.insert(pkt.end(), scan_rsp, scan_rsp + sizeof(scan_rsp));
        }
        ++adv_sent_count_;
        return pkt;
    }

    // Processes one real Bluetooth Core Spec ATT PDU received over L2CAP CID 0x0004!
    std::vector<uint8_t> handle_att_pdu(const uint8_t* pdu, std::size_t len, uint16_t& negotiated_mtu, bool& should_drop) {
        std::lock_guard<std::mutex> lk(mu_);
        should_drop = false;
        if (len == 0U) return make_att_error(0x00U, 0x0000U, kAttErrRequestNotSupported);
        ++att_pdus_served_;
        const uint8_t op = pdu[0];

        switch (op) {
            case kAttExchangeMtuReq: {
                if (len < 3U) return make_att_error(op, 0U, kAttErrRequestNotSupported);
                const uint16_t client_mtu = get_u16_le(pdu + 1);
                negotiated_mtu = static_cast<uint16_t>(std::clamp<int>(client_mtu, 23, 517));
                std::vector<uint8_t> rsp(3U);
                rsp[0] = kAttExchangeMtuRsp;
                put_u16_le(rsp.data() + 1, negotiated_mtu);
                return rsp;
            }
            case kAttReadByGroupTypeReq: {
                if (len < 7U) return make_att_error(op, 0U, kAttErrRequestNotSupported);
                const uint16_t start_h = get_u16_le(pdu + 1);
                const uint16_t end_h = get_u16_le(pdu + 3);
                const uint16_t uuid16 = get_u16_le(pdu + 5);
                if (uuid16 == kUuidPrimaryService && start_h <= 0x0001U && end_h >= 0x0001U) {
                    // Entry len = 2 (start) + 2 (end) + 16 (128-bit UUID) = 20 B
                    std::vector<uint8_t> rsp(2U + 20U);
                    rsp[0] = kAttReadByGroupTypeRsp;
                    rsp[1] = 20U;
                    put_u16_le(rsp.data() + 2, 0x0001U);
                    put_u16_le(rsp.data() + 4, 0x001FU);
                    std::memcpy(rsp.data() + 6, kServiceUuid128Le.data(), 16U);
                    return rsp;
                }
                return make_att_error(op, start_h, kAttErrAttributeNotFound);
            }
            case kAttReadByTypeReq: {
                if (len < 7U) return make_att_error(op, 0U, kAttErrRequestNotSupported);
                const uint16_t start_h = get_u16_le(pdu + 1);
                const uint16_t end_h = get_u16_le(pdu + 3);
                const uint16_t uuid16 = get_u16_le(pdu + 5);
                if (uuid16 != kUuidCharDeclaration) {
                    return make_att_error(op, start_h, kAttErrAttributeNotFound);
                }
                // Entry: 2 B decl_handle + 1 B prop(0x02 READ) + 2 B val_handle + 16 B UUID128 = 21 B
                constexpr std::size_t kEntryLen = 21U;
                std::vector<uint8_t> rsp;
                rsp.push_back(kAttReadByTypeRsp);
                rsp.push_back(static_cast<uint8_t>(kEntryLen));
                for (const auto& c : chars_) {
                    if (c.decl_handle < start_h || c.decl_handle > end_h) continue;
                    if (rsp.size() + kEntryLen > negotiated_mtu) break;
                    const std::size_t off = rsp.size();
                    rsp.resize(off + kEntryLen);
                    put_u16_le(rsp.data() + off, c.decl_handle);
                    rsp[off + 2] = kGattPropReadOnly;
                    put_u16_le(rsp.data() + off + 3, c.val_handle);
                    std::memcpy(rsp.data() + off + 5, c.uuid128_le.data(), 16U);
                }
                if (rsp.size() == 2U) return make_att_error(op, start_h, kAttErrAttributeNotFound);
                return rsp;
            }
            case kAttReadReq:
            case kAttReadBlobReq: {
                const bool is_blob = (op == kAttReadBlobReq);
                if (len < (is_blob ? 5U : 3U)) return make_att_error(op, 0U, kAttErrRequestNotSupported);
                const uint16_t handle = get_u16_le(pdu + 1);
                const uint16_t offset = is_blob ? get_u16_le(pdu + 3) : 0U;

                // Optional fault injection: drop link after N reads (simulating walking out of range)
                if (drop_after_reads_ >= 0) {
                    ++reads_in_session_;
                    if (reads_in_session_ > drop_after_reads_) {
                        should_drop = true;
                        return {};
                    }
                }

                std::size_t snap_len = 0U;
                const uint8_t* snap = resolve_val_handle(handle, snap_len);
                if (snap == nullptr) return make_att_error(op, handle, kAttErrInvalidHandle);
                if (offset > snap_len || (offset == snap_len && is_blob)) {
                    return make_att_error(op, handle, kAttErrInvalidOffset);
                }
                const std::size_t max_chunk = static_cast<std::size_t>(negotiated_mtu - 1U);
                std::vector<uint8_t> rsp(1U + max_chunk);
                rsp[0] = is_blob ? kAttReadBlobRsp : kAttReadRsp;
                const std::size_t copied = copy_readonly_gatt_slice(snap, snap_len, offset, rsp.data() + 1, max_chunk);
                rsp.resize(1U + copied);
                return rsp;
            }
            case kAttWriteReq:
            case kAttWriteCmd: {
                const uint16_t handle = (len >= 3U) ? get_u16_le(pdu + 1) : 0U;
                return make_att_error(op, handle, kAttErrWriteNotPermitted);
            }
            default:
                return make_att_error(op, 0U, kAttErrRequestNotSupported);
        }
    }

    uint8_t on_connect_request() {
        std::lock_guard<std::mutex> lk(mu_);
        reads_in_session_ = 0;
        if (fail_next_connects_133_ > 0) {
            --fail_next_connects_133_;
            return 0x85U;  // GATT 133 transient radio busy
        }
        ++gatt_sessions_count_;
        return 0x00U;
    }

    std::string handle_control_cmd(const std::string& line) {
        std::istringstream iss(line);
        std::string cmd;
        iss >> cmd;
        if (cmd == "STATUS") {
            std::lock_guard<std::mutex> lk(mu_);
            std::ostringstream oss;
            oss << "OK uid=0x" << std::hex << node_uid_ << std::dec
                << " seq=" << closure_seq_
                << " backlog=" << summary_ring_.count()
                << " raw_chunks=" << static_cast<int>(raw_store_.chunk_count())
                << " rssi=" << static_cast<int>(rssi_dbm_)
                << " mode=" << (legacy_only_mode_ ? "LEGACY42" : "EXT50")
                << " adv_sent=" << adv_sent_count_
                << " gatt_sessions=" << gatt_sessions_count_
                << " att_pdus=" << att_pdus_served_ << "\n";
            return oss.str();
        }
        if (cmd == "NEW_CLOSURE") {
            std::string arg;
            iss >> arg;
            run_simulated_closure(arg == "EBULLITION");
            return "OK new_closure_committed\n";
        }
        if (cmd == "RSSI") {
            int val = -60;
            iss >> val;
            std::lock_guard<std::mutex> lk(mu_);
            rssi_dbm_ = static_cast<int8_t>(std::clamp(val, -110, -25));
            return "OK rssi_updated\n";
        }
        if (cmd == "MODE") {
            std::string m;
            iss >> m;
            std::lock_guard<std::mutex> lk(mu_);
            legacy_only_mode_ = (m == "LEGACY");
            return std::string("OK mode=") + (legacy_only_mode_ ? "LEGACY\n" : "EXT50\n");
        }
        if (cmd == "FAULT") {
            std::string kind;
            iss >> kind;
            std::lock_guard<std::mutex> lk(mu_);
            if (kind == "GATT133") {
                int n = 1;
                iss >> n;
                fail_next_connects_133_ = std::max(0, n);
                return "OK fault_gatt133_armed\n";
            }
            if (kind == "DROP_AFTER_READ") {
                int n = 3;
                iss >> n;
                drop_after_reads_ = n;
                return "OK fault_drop_armed\n";
            }
            if (kind == "CLEAR") {
                fail_next_connects_133_ = 0;
                drop_after_reads_ = -1;
                return "OK faults_cleared\n";
            }
        }
        return "ERR unknown_command\n";
    }

  private:
    const uint8_t* resolve_val_handle(uint16_t val_handle, std::size_t& out_len) const {
        if (val_handle == chars_[0].val_handle) {
            out_len = manifest_len_;
            return manifest_buf_.data();
        }
        for (std::size_t p = 0; p < kSummaryPagesCount; ++p) {
            if (val_handle == chars_[1U + p].val_handle) {
                out_len = summary_page_lens_[p];
                return summary_pages_[p].data();
            }
        }
        for (std::size_t c = 0; c < kRawL0MaxChunks; ++c) {
            if (val_handle == chars_[1U + kSummaryPagesCount + c].val_handle) {
                return raw_store_.chunk_data(c, out_len);
            }
        }
        out_len = 0U;
        return nullptr;
    }

    std::mutex mu_;
    uint32_t node_uid_ = 0U;
    std::array<uint8_t, 6> rand_addr_{};
    ChamberConfig ccfg_{};
    uint32_t closure_seq_ = 30U;
    BleFluxAdvFrame latest_frame_{};
    SummaryRingStore summary_ring_{};
    RawL0ChunkStore raw_store_{};
    std::array<uint8_t, 160> manifest_buf_{};
    std::size_t manifest_len_ = 0U;
    std::array<std::array<uint8_t, kSummaryPageMaxBytes>, kSummaryPagesCount> summary_pages_{};
    std::array<std::size_t, kSummaryPagesCount> summary_page_lens_{};
    std::vector<VirtualCharEntry> chars_;

    int8_t rssi_dbm_ = -59;
    bool legacy_only_mode_ = false;
    int fail_next_connects_133_ = 0;
    int drop_after_reads_ = -1;
    int reads_in_session_ = 0;
    uint64_t adv_sent_count_ = 0ULL;
    uint64_t gatt_sessions_count_ = 0ULL;
    uint64_t att_pdus_served_ = 0ULL;
};

int bind_listen_tcp(uint16_t port) {
    int fd = ::socket(AF_INET, SOCK_STREAM, 0);
    if (fd < 0) return -1;
    int yes = 1;
    ::setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &yes, sizeof(yes));
    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    addr.sin_port = htons(port);
    if (::bind(fd, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) != 0) {
        ::close(fd);
        return -1;
    }
    if (::listen(fd, 8) != 0) {
        ::close(fd);
        return -1;
    }
    return fd;
}

void serve_ble_client(int cfd, VirtualEsp32S3Board& board, int adv_interval_ms) {
    int yes = 1;
    ::setsockopt(cfd, IPPROTO_TCP, TCP_NODELAY, &yes, sizeof(yes));
    bool connected = false;
    uint16_t mtu = 23U;
    auto last_adv = std::chrono::steady_clock::now() - std::chrono::milliseconds(adv_interval_ms);

    while (g_running.load()) {
        // When not connected, emit BLE 5.0 Extended Advertising PDUs on the configured cycle!
        if (!connected) {
            const auto now = std::chrono::steady_clock::now();
            if (std::chrono::duration_cast<std::chrono::milliseconds>(now - last_adv).count() >= adv_interval_ms) {
                const auto pkt = board.build_radio_adv_packet(false);
                if (!send_link_frame(cfd, kLinkAdvPdu, pkt.data(), pkt.size())) break;
                last_adv = now;
            }
        }

        pollfd pfd{cfd, POLLIN, 0};
        const int pr = ::poll(&pfd, 1, 100);
        if (pr < 0) break;
        if (pr == 0) continue;

        uint8_t hdr[3]{};
        if (!read_exact(cfd, hdr, 3U)) break;
        const uint8_t ltype = hdr[0];
        const uint16_t plen = get_u16_le(hdr + 1);
        std::vector<uint8_t> payload(plen);
        if (plen > 0U && !read_exact(cfd, payload.data(), plen)) break;

        if (ltype == kLinkConnReq) {
            const uint8_t st = board.on_connect_request();
            mtu = 23U;
            connected = (st == 0x00U);
            if (!send_link_frame(cfd, kLinkConnRsp, &st, 1U)) break;
        } else if (ltype == kLinkDisconnect) {
            connected = false;
            mtu = 23U;
        } else if (ltype == kLinkL2capPdu && connected && plen >= 4U) {
            const uint16_t l2_len = get_u16_le(payload.data());
            const uint16_t cid = get_u16_le(payload.data() + 2);
            if (cid == kL2capCidAtt && static_cast<std::size_t>(4U + l2_len) <= payload.size()) {
                bool should_drop = false;
                const auto att_rsp = board.handle_att_pdu(payload.data() + 4, l2_len, mtu, should_drop);
                if (should_drop) {
                    const uint8_t reason = 0x08U;  // Connection Supervision Timeout
                    send_link_frame(cfd, kLinkDisconnect, &reason, 1U);
                    connected = false;
                    mtu = 23U;
                } else if (!att_rsp.empty()) {
                    if (!send_att_over_l2cap(cfd, att_rsp)) break;
                }
            }
        }
    }
    ::close(cfd);
}

void run_control_server(int ctrl_fd, VirtualEsp32S3Board& board) {
    while (g_running.load()) {
        pollfd pfd{ctrl_fd, POLLIN, 0};
        if (::poll(&pfd, 1, 250) <= 0) continue;
        int cfd = ::accept(ctrl_fd, nullptr, nullptr);
        if (cfd < 0) continue;
        char buf[512]{};
        const ssize_t n = ::recv(cfd, buf, sizeof(buf) - 1U, 0);
        if (n > 0) {
            std::string line(buf, static_cast<std::size_t>(n));
            while (!line.empty() && (line.back() == '\n' || line.back() == '\r')) line.pop_back();
            const std::string rsp = board.handle_control_cmd(line);
            write_all(cfd, reinterpret_cast<const uint8_t*>(rsp.data()), rsp.size());
        }
        ::close(cfd);
    }
}

}  // namespace

int main(int argc, char** argv) {
    std::signal(SIGINT, handle_sig);
    std::signal(SIGTERM, handle_sig);

    uint16_t ble_port = 9400U;
    uint16_t ctrl_port = 9401U;
    int adv_interval_ms = 1200;  // Fast enough for interactive lab testing (production default = 4000 ms)
    for (int i = 1; i + 1 < argc; i += 2) {
        if (std::strcmp(argv[i], "--port") == 0) ble_port = static_cast<uint16_t>(std::atoi(argv[i + 1]));
        if (std::strcmp(argv[i], "--ctrl-port") == 0) ctrl_port = static_cast<uint16_t>(std::atoi(argv[i + 1]));
        if (std::strcmp(argv[i], "--adv-ms") == 0) adv_interval_ms = std::max(200, std::atoi(argv[i + 1]));
    }

    VirtualEsp32S3Board board;
    const int ble_fd = bind_listen_tcp(ble_port);
    const int ctrl_fd = bind_listen_tcp(ctrl_port);
    if (ble_fd < 0 || ctrl_fd < 0) {
        std::fprintf(stderr, "ERROR: Failed to bind BLE L2CAP TCP ports %u / %u\n", ble_port, ctrl_port);
        return 1;
    }

    std::printf("[GAIA-VIRT-ESP32S3] Virtual Adafruit ESP32-S3 Flux Chamber ready on 127.0.0.1:%u (ctrl :%u, adv %d ms)\n",
                ble_port, ctrl_port, adv_interval_ms);
    std::fflush(stdout);

    std::thread ctrl_thread(run_control_server, ctrl_fd, std::ref(board));

    while (g_running.load()) {
        pollfd pfd{ble_fd, POLLIN, 0};
        if (::poll(&pfd, 1, 250) <= 0) continue;
        int cfd = ::accept(ble_fd, nullptr, nullptr);
        if (cfd < 0) continue;
        std::thread([cfd, &board, adv_interval_ms]() {
            serve_ble_client(cfd, board, adv_interval_ms);
        }).detach();
    }

    ::close(ble_fd);
    ::close(ctrl_fd);
    if (ctrl_thread.joinable()) ctrl_thread.join();
    return 0;
}
