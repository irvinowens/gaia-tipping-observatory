# Virtual BLE Core Spec 5.3 L2CAP-over-TCP Wire Protocol

This specification defines a lightweight, OS-independent, wire-faithful Bluetooth Low Energy L2CAP/ATT/GATT bridge over TCP (`127.0.0.1:9400`) plus a live fault-injection control socket (`127.0.0.1:9401`). It requires **zero kernel `vhci`/`uhid` privileges** and works inside unprivileged Linux containers and CI pods.

---

## 1. Data Socket Framing (`127.0.0.1:9400`)

Every message on the TCP data stream is framed as:

```text
+---------------+-------------------+----------------------------+
| LinkType (1B) | PayloadLen (2B LE)| Payload (PayloadLen bytes) |
+---------------+-------------------+----------------------------+
```

### LinkType Codes

| Code | Direction | Name | Payload Layout |
|---|---|---|---|
| `0x01` | Peripheral -> Phone | `BLE_ADV_IND` | `[1 B AdvMode: 0x00=Legacy 4.2, 0x01=Ext 5.0][1 B RSSI signed int8][6 B BD_ADDR][Raw AD / Service Data bytes]` |
| `0x02` | Phone -> Peripheral | `LE_ACL_CONNECT_REQ` | `[6 B Target BD_ADDR]` |
| `0x03` | Peripheral -> Phone | `LE_ACL_CONNECT_RSP` | `[1 B Status: 0x00=OK, 0x85=GATT_133_RADIO_BUSY, 0x08=CONN_TIMEOUT]` |
| `0x04` | Bidirectional | `L2CAP_PDU` | `[2 B L2CAP_Len LE][2 B CID LE (0x0004 = ATT)][ATT PDU bytes]` |
| `0x05` | Bidirectional | `LE_ACL_DISCONNECT` | `[1 B Reason: 0x13=Remote User, 0x08=Supervision Timeout]` |

---

## 2. Real Bluetooth Core Spec 5.3 ATT PDUs (CID `0x0004`)

Inside `LinkType = 0x04` with `CID = 0x0004` (`0x04 0x00` little-endian), exchange standard Bluetooth Core Spec 5.3 ATT PDUs:

| Opcode | Name | Request / Response Format |
|---|---|---|
| `0x01` | `ATT_ERROR_RSP` | `[0x01][ReqOpcode (1B)][Handle (2B LE)][ErrorCode (1B)]` — e.g. `0x03` (`WRITE_NOT_PERMITTED`), `0x07` (`INVALID_OFFSET`), `0x0A` (`ATTRIBUTE_NOT_FOUND`) |
| `0x02` / `0x03` | `ATT_EXCHANGE_MTU_REQ` / `RSP` | `[0x02/0x03][MTU (2B LE)]` — negotiate `min(clientMtu, serverMtu)` (typically `517` bytes) |
| `0x10` / `0x11` | `ATT_READ_BY_GROUP_TYPE_REQ` / `RSP` | Discover Primary Services (`UUID 0x2800`): returns `[0x11][EntryLen][StartHandle 2B][EndHandle 2B][ServiceUUID 16B LE]...` |
| `0x08` / `0x09` | `ATT_READ_BY_TYPE_REQ` / `RSP` | Discover Characteristics (`UUID 0x2803`): returns `[0x09][EntryLen][DeclHandle 2B][Props 1B (0x02=READ)][ValHandle 2B][CharUUID 16B LE]...` |
| `0x0A` / `0x0B` | `ATT_READ_REQ` / `RSP` | Read characteristic up to `MTU - 1` bytes: `[0x0A][Handle 2B LE]` -> `[0x0B][Value slice]` |
| `0x0C` / `0x0D` | `ATT_READ_BLOB_REQ` / `RSP` | Read long characteristic starting at `Offset`: `[0x0C][Handle 2B LE][Offset 2B LE]` -> `[0x0D][Value slice]` (loops while `chunk.size == MTU - 1`) |
| `0x12` / `0x52` | `ATT_WRITE_REQ` / `ATT_WRITE_CMD` | On strictly read-only peripherals, ALWAYS respond with `ATT_ERROR_RSP (0x01)` with `ErrorCode = 0x03 (WRITE_NOT_PERMITTED)` |

> **UUID Byte Order Reminder:** Bluetooth ATT transmits 128-bit UUIDs in **little-endian (reversed byte order)** on the wire! Verify both the peripheral server and Android debug client convert `java.util.UUID` <-> 16-byte LE identically.

---

## 3. Live Fault-Injection Control Plane (`127.0.0.1:9401`)

Expose a newline-delimited ASCII TCP socket on `:9401` so automated tests and CLI scripts can perturb the virtual radio dynamically without restarting the peripheral:

| Command | Effect | Example Response |
|---|---|---|
| `STATUS` | Returns live telemetry & wire counters | `OK uid=0xa1b2c3d4 seq=42 backlog=12 rssi=-58 mode=EXT50 adv_sent=85 gatt_sessions=12 att_pdus=123` |
| `RSSI <dBm>` | Updates advertised RSSI (e.g., `-58`, `-86`) | `OK rssi=-86` |
| `MODE EXT50\|LEGACY` | Switches between BLE 5.0 Extended Adv and BLE 4.2 Legacy fallback | `OK mode=LEGACY` |
| `FAULT GATT133 <n>` | Fails the next `<n>` `LE_ACL_CONNECT_REQ` calls with `0x85` (Android GATT 133) | `OK gatt133_remaining=2` |
| `FAULT DROP_AFTER_READ <n>` | Sends `LE_ACL_DISCONNECT (0x08)` and closes the socket after `<n>` ATT Read PDUs | `OK drop_after_read=2` |
| `FAULT CLEAR` | Clears all injected faults | `OK faults_cleared` |
| `NEW_RECORD` / `NEW_CLOSURE` | Appends a fresh telemetry record on the board to test live incremental sync | `OK seq=43` |

---

## 4. Production Codec Parity Rule

Never duplicate or simplify the binary packet format in a mock server. Always `#include` or link the **actual production firmware headers** (e.g., CRC-16/CCITT, extended advertising frame packer, paginated summary builder, read-only GATT slice copier) directly into the virtual peripheral binary, and compile with `-Wall -Wextra -Werror`.
