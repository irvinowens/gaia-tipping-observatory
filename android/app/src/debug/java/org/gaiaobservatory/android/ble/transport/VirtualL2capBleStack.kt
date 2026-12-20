package org.gaiaobservatory.android.ble.transport

import android.bluetooth.BluetoothAdapter
import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.OutputStream
import java.net.InetSocketAddress
import java.net.Socket
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Debug/Virtual-Lab Real Bluetooth Core Spec 5.3 L2CAP (CID 0x0004) + ATT/GATT Client over TCP.
 *
 * Connects the virtualized AOSP Android instance (via `adb reverse tcp:9400 tcp:9400`) to the
 * virtualized Adafruit ESP32-S3 Flux Chamber board (`gaia_virtual_esp32s3.cpp`) over real
 * L2CAP/ATT PDUs:
 *   - Virtual Radio Extended Advertising PDU reception (LinkType 0x01)
 *   - LE-ACL Connect / Disconnect (LinkType 0x02 / 0x03 / 0x05)
 *   - L2CAP Fixed Channel CID 0x0004 (ATT) framing: [2 B Len LE][2 B CID=0x0004 LE][ATT PDU]
 *   - Real ATT opcodes:
 *       * 0x02/0x03 ATT_EXCHANGE_MTU_REQ/RSP
 *       * 0x10/0x11 ATT_READ_BY_GROUP_TYPE_REQ/RSP (Primary Service Discovery)
 *       * 0x08/0x09 ATT_READ_BY_TYPE_REQ/RSP (Characteristic Discovery pagination)
 *       * 0x0A/0x0B ATT_READ_REQ/RSP & 0x0C/0x0D ATT_READ_BLOB_REQ/RSP (Long Read pagination)
 *
 * Compiled ONLY into `src/debug/` — completely absent from release APKs!
 */
object VirtualBleL2capConfig {
    const val HOST: String = "127.0.0.1"
    const val PORT: Int = 9400

    const val LINK_ADV_PDU: Int = 0x01
    const val LINK_CONN_REQ: Int = 0x02
    const val LINK_CONN_RSP: Int = 0x03
    const val LINK_L2CAP_PDU: Int = 0x04
    const val LINK_DISCONNECT: Int = 0x05

    const val L2CAP_CID_ATT: Int = 0x0004
    const val ATT_ERROR_RSP: Int = 0x01
    const val ATT_EXCHANGE_MTU_REQ: Int = 0x02
    const val ATT_EXCHANGE_MTU_RSP: Int = 0x03
    const val ATT_READ_BY_TYPE_REQ: Int = 0x08
    const val ATT_READ_BY_TYPE_RSP: Int = 0x09
    const val ATT_READ_REQ: Int = 0x0A
    const val ATT_READ_RSP: Int = 0x0B
    const val ATT_READ_BLOB_REQ: Int = 0x0C
    const val ATT_READ_BLOB_RSP: Int = 0x0D
    const val ATT_READ_BY_GROUP_TYPE_REQ: Int = 0x10
    const val ATT_READ_BY_GROUP_TYPE_RSP: Int = 0x11
    const val ATT_WRITE_REQ: Int = 0x12

    fun uuidFrom128Le(bytes: ByteArray, offset: Int): UUID {
        // Convert Bluetooth 128-bit little-endian wire UUID to standard big-endian java.util.UUID
        val be = ByteArray(16)
        for (i in 0 until 16) be[i] = bytes[offset + 15 - i]
        val bb = ByteBuffer.wrap(be).order(ByteOrder.BIG_ENDIAN)
        return UUID(bb.long, bb.long)
    }

    fun formatMac(bytes: ByteArray, offset: Int): String =
        (0 until 6).joinToString(":") { i -> String.format("%02X", bytes[offset + i].toInt() and 0xFF) }

    fun parseMac(address: String): ByteArray {
        val parts = address.split(":")
        if (parts.size != 6) return ByteArray(6)
        return ByteArray(6) { i -> parts[i].toInt(16).toByte() }
    }

    fun isVirtualBridgeReachable(host: String = HOST, port: Int = PORT, timeoutMs: Int = 250): Boolean =
        try {
            Socket().use { s ->
                s.connect(InetSocketAddress(host, port), timeoutMs)
                true
            }
        } catch (_: Throwable) {
            false
        }
}

private data class LinkFrame(val linkType: Int, val payload: ByteArray)

private object L2capWireIo {
    fun sendLinkFrame(out: OutputStream, linkType: Int, payload: ByteArray) {
        val hdr = byteArrayOf(
            linkType.toByte(),
            (payload.size and 0xFF).toByte(),
            ((payload.size ushr 8) and 0xFF).toByte()
        )
        out.write(hdr)
        if (payload.isNotEmpty()) out.write(payload)
        out.flush()
    }

    fun readLinkFrame(input: DataInputStream): LinkFrame {
        val ltype = input.readUnsignedByte()
        val lo = input.readUnsignedByte()
        val hi = input.readUnsignedByte()
        val len = lo or (hi shl 8)
        val payload = ByteArray(len)
        if (len > 0) input.readFully(payload)
        return LinkFrame(ltype, payload)
    }

    fun sendAttOverL2cap(out: OutputStream, attPdu: ByteArray) {
        val l2cap = ByteArray(4 + attPdu.size)
        l2cap[0] = (attPdu.size and 0xFF).toByte()
        l2cap[1] = ((attPdu.size ushr 8) and 0xFF).toByte()
        l2cap[2] = (VirtualBleL2capConfig.L2CAP_CID_ATT and 0xFF).toByte()
        l2cap[3] = ((VirtualBleL2capConfig.L2CAP_CID_ATT ushr 8) and 0xFF).toByte()
        System.arraycopy(attPdu, 0, l2cap, 4, attPdu.size)
        sendLinkFrame(out, VirtualBleL2capConfig.LINK_L2CAP_PDU, l2cap)
    }

    /** Reads next L2CAP CID 0x0004 ATT PDU, ignoring stray radio adv frames and detecting disconnects. */
    fun readAttOverL2cap(input: DataInputStream): Pair<Int, ByteArray?> {
        while (true) {
            val frame = readLinkFrame(input)
            when (frame.linkType) {
                VirtualBleL2capConfig.LINK_ADV_PDU -> continue
                VirtualBleL2capConfig.LINK_DISCONNECT -> {
                    val reason = if (frame.payload.isNotEmpty()) frame.payload[0].toInt() and 0xFF else 0x08
                    return reason to null
                }
                VirtualBleL2capConfig.LINK_L2CAP_PDU -> {
                    if (frame.payload.size < 4) continue
                    val l2Len = (frame.payload[0].toInt() and 0xFF) or ((frame.payload[1].toInt() and 0xFF) shl 8)
                    val cid = (frame.payload[2].toInt() and 0xFF) or ((frame.payload[3].toInt() and 0xFF) shl 8)
                    if (cid == VirtualBleL2capConfig.L2CAP_CID_ATT && 4 + l2Len <= frame.payload.size) {
                        return 0 to frame.payload.copyOfRange(4, 4 + l2Len)
                    }
                }
            }
        }
    }
}

/**
 * Virtual BLE 5.0 Extended Advertising Scanner receiving real radio PDUs over TCP :9400.
 */
class VirtualL2capScannerDriver(
    private val host: String = VirtualBleL2capConfig.HOST,
    private val port: Int = VirtualBleL2capConfig.PORT
) : BleScannerDriver {
    private val scanning = AtomicBoolean(false)
    @Volatile
    private var socket: Socket? = null
    @Volatile
    private var readerThread: Thread? = null

    override fun isBluetoothEnabled(): Boolean = true
    override fun isExtendedAdvertisingSupported(): Boolean = true

    override fun startScan(config: ScanStartConfig, onResult: (GaiaScanAdvertisement) -> Unit): Boolean {
        if (scanning.getAndSet(true)) return true
        val t = Thread({
            try {
                val s = Socket()
                s.tcpNoDelay = true
                s.connect(InetSocketAddress(host, port), 2_000)
                socket = s
                val input = DataInputStream(s.getInputStream())
                while (scanning.get() && !s.isClosed) {
                    val frame = L2capWireIo.readLinkFrame(input)
                    if (frame.linkType != VirtualBleL2capConfig.LINK_ADV_PDU || frame.payload.size <= 10) continue
                    val p = frame.payload
                    val mac = VirtualBleL2capConfig.formatMac(p, 0)
                    val rssi = p[6].toInt() // signed byte
                    val flags = p[7].toInt() and 0xFF
                    val isLegacy = (flags and 0x01) != 0
                    val primaryPhy = p[8].toInt() and 0xFF
                    val secondaryPhy = p[9].toInt() and 0xFF
                    val advData = p.copyOfRange(10, p.size)
                    // Extract Complete Local Name (AD type 0x09) if present
                    val devName = parseLocalName(advData)
                    onResult(
                        GaiaScanAdvertisement(
                            address = mac,
                            deviceName = devName,
                            rssiDbm = rssi,
                            isLegacy = isLegacy,
                            primaryPhy = primaryPhy,
                            secondaryPhy = secondaryPhy,
                            rawScanRecordCopy = advData,
                            observedAtMs = System.currentTimeMillis()
                        )
                    )
                }
            } catch (_: Throwable) {
                // Clean stop or bridge closed
            } finally {
                scanning.set(false)
                try { socket?.close() } catch (_: Throwable) {}
                socket = null
            }
        }, "gaia-virt-ble-scanner").apply { isDaemon = true }
        readerThread = t
        t.start()
        return true
    }

    override fun stopScan() {
        scanning.set(false)
        try { socket?.close() } catch (_: Throwable) {}
        socket = null
        readerThread?.interrupt()
        readerThread = null
    }

    private fun parseLocalName(raw: ByteArray): String? {
        var pos = 0
        while (pos < raw.size) {
            val len = raw[pos].toInt() and 0xFF
            if (len == 0 || pos + 1 + len > raw.size) break
            val type = raw[pos + 1].toInt() and 0xFF
            if (type == 0x09 || type == 0x08) {
                return String(raw, pos + 2, len - 1, Charsets.US_ASCII)
            }
            pos += 1 + len
        }
        return null
    }
}

/**
 * Real Bluetooth Core Spec 5.3 L2CAP (CID 0x0004) + ATT/GATT Client over TCP :9400.
 * Performs live MTU exchange, Primary Service Discovery, Characteristic Discovery,
 * and ATT_READ_REQ / ATT_READ_BLOB_REQ pagination against the virtualized ESP32-S3 board!
 */
class VirtualL2capGattTransport(
    override val address: String,
    private val host: String = VirtualBleL2capConfig.HOST,
    private val port: Int = VirtualBleL2capConfig.PORT
) : PeripheralTransport {

    @Volatile
    private var socket: Socket? = null
    @Volatile
    private var input: DataInputStream? = null
    @Volatile
    private var output: OutputStream? = null
    @Volatile
    private var negotiatedMtu: Int = 23

    private val discoveredCharHandles = linkedMapOf<UUID, Int>()

    override suspend fun connectLe(): TransactionResult<Unit> = withContext(Dispatchers.IO) {
        try {
            val s = Socket()
            s.tcpNoDelay = true
            s.soTimeout = 5_000
            s.connect(InetSocketAddress(host, port), 2_000)
            val inp = DataInputStream(s.getInputStream())
            val out = s.getOutputStream()
            socket = s
            input = inp
            output = out
            negotiatedMtu = 23
            discoveredCharHandles.clear()

            L2capWireIo.sendLinkFrame(out, VirtualBleL2capConfig.LINK_CONN_REQ, VirtualBleL2capConfig.parseMac(address))
            while (true) {
                val frame = L2capWireIo.readLinkFrame(inp)
                if (frame.linkType == VirtualBleL2capConfig.LINK_ADV_PDU) continue
                if (frame.linkType == VirtualBleL2capConfig.LINK_CONN_RSP && frame.payload.isNotEmpty()) {
                    val status = frame.payload[0].toInt() and 0xFF
                    return@withContext when (status) {
                        0x00 -> TransactionResult.Success(Unit)
                        0x85 -> TransactionResult.Failure(BleFailureReason.GATT_133_RADIO_BUSY, 133, "Virtual L2CAP GATT 133")
                        else -> TransactionResult.Failure(BleFailureReason.CONNECTION_DROPPED, status, "Connect status=$status")
                    }
                }
            }
            @Suppress("UNREACHABLE_CODE")
            TransactionResult.Failure(BleFailureReason.CONNECTION_DROPPED)
        } catch (t: Throwable) {
            forceCloseImmediate()
            TransactionResult.Failure(BleFailureReason.CONNECTION_DROPPED, detail = t.message ?: "TCP L2CAP error")
        }
    }

    override suspend fun requestMtu(mtu: Int): TransactionResult<Int> = withContext(Dispatchers.IO) {
        val inp = input ?: return@withContext TransactionResult.Failure(BleFailureReason.CONNECTION_DROPPED)
        val out = output ?: return@withContext TransactionResult.Failure(BleFailureReason.CONNECTION_DROPPED)
        try {
            val req = byteArrayOf(
                VirtualBleL2capConfig.ATT_EXCHANGE_MTU_REQ.toByte(),
                (mtu and 0xFF).toByte(),
                ((mtu ushr 8) and 0xFF).toByte()
            )
            L2capWireIo.sendAttOverL2cap(out, req)
            val (disc, rsp) = L2capWireIo.readAttOverL2cap(inp)
            if (rsp == null) return@withContext TransactionResult.Failure(BleFailureReason.CONNECTION_DROPPED, disc)
            if (rsp.size >= 3 && (rsp[0].toInt() and 0xFF) == VirtualBleL2capConfig.ATT_EXCHANGE_MTU_RSP) {
                negotiatedMtu = (rsp[1].toInt() and 0xFF) or ((rsp[2].toInt() and 0xFF) shl 8)
                TransactionResult.Success(negotiatedMtu)
            } else {
                TransactionResult.Failure(BleFailureReason.READ_FAILED, detail = "Unexpected MTU rsp")
            }
        } catch (t: Throwable) {
            TransactionResult.Failure(BleFailureReason.CONNECTION_DROPPED, detail = t.message ?: "MTU I/O error")
        }
    }

    override suspend fun discoverServices(requiredServiceUuid: UUID): TransactionResult<Set<UUID>> = withContext(Dispatchers.IO) {
        val inp = input ?: return@withContext TransactionResult.Failure(BleFailureReason.CONNECTION_DROPPED)
        val out = output ?: return@withContext TransactionResult.Failure(BleFailureReason.CONNECTION_DROPPED)
        try {
            // 1) ATT_READ_BY_GROUP_TYPE_REQ (0x10) for Primary Service (0x2800)
            val svcReq = byteArrayOf(
                VirtualBleL2capConfig.ATT_READ_BY_GROUP_TYPE_REQ.toByte(),
                0x01, 0x00, 0xFF.toByte(), 0xFF.toByte(),
                0x00, 0x28
            )
            L2capWireIo.sendAttOverL2cap(out, svcReq)
            val (disc1, svcRsp) = L2capWireIo.readAttOverL2cap(inp)
            if (svcRsp == null) return@withContext TransactionResult.Failure(BleFailureReason.CONNECTION_DROPPED, disc1)
            if (svcRsp.size < 22 || (svcRsp[0].toInt() and 0xFF) != VirtualBleL2capConfig.ATT_READ_BY_GROUP_TYPE_RSP) {
                return@withContext TransactionResult.Failure(BleFailureReason.SERVICE_NOT_FOUND)
            }
            val startHandle = (svcRsp[2].toInt() and 0xFF) or ((svcRsp[3].toInt() and 0xFF) shl 8)
            val endHandle = (svcRsp[4].toInt() and 0xFF) or ((svcRsp[5].toInt() and 0xFF) shl 8)
            val svcUuid = VirtualBleL2capConfig.uuidFrom128Le(svcRsp, 6)
            if (svcUuid != requiredServiceUuid) {
                return@withContext TransactionResult.Failure(BleFailureReason.SERVICE_NOT_FOUND, detail = "UUID mismatch: $svcUuid")
            }

            // 2) Paginated ATT_READ_BY_TYPE_REQ (0x08) for Characteristic Declarations (0x2803)
            discoveredCharHandles.clear()
            var cursor = startHandle
            while (cursor <= endHandle) {
                val chReq = byteArrayOf(
                    VirtualBleL2capConfig.ATT_READ_BY_TYPE_REQ.toByte(),
                    (cursor and 0xFF).toByte(), ((cursor ushr 8) and 0xFF).toByte(),
                    (endHandle and 0xFF).toByte(), ((endHandle ushr 8) and 0xFF).toByte(),
                    0x03, 0x28
                )
                L2capWireIo.sendAttOverL2cap(out, chReq)
                val (disc2, chRsp) = L2capWireIo.readAttOverL2cap(inp)
                if (chRsp == null) return@withContext TransactionResult.Failure(BleFailureReason.CONNECTION_DROPPED, disc2)
                val op = chRsp[0].toInt() and 0xFF
                if (op == VirtualBleL2capConfig.ATT_ERROR_RSP) break
                if (op != VirtualBleL2capConfig.ATT_READ_BY_TYPE_RSP || chRsp.size < 2) break
                val entryLen = chRsp[1].toInt() and 0xFF
                if (entryLen != 21) break
                var off = 2
                var lastDecl = cursor
                while (off + entryLen <= chRsp.size) {
                    val declHandle = (chRsp[off].toInt() and 0xFF) or ((chRsp[off + 1].toInt() and 0xFF) shl 8)
                    val valHandle = (chRsp[off + 3].toInt() and 0xFF) or ((chRsp[off + 4].toInt() and 0xFF) shl 8)
                    val charUuid = VirtualBleL2capConfig.uuidFrom128Le(chRsp, off + 5)
                    discoveredCharHandles[charUuid] = valHandle
                    lastDecl = declHandle
                    off += entryLen
                }
                cursor = lastDecl + 1
            }
            TransactionResult.Success(discoveredCharHandles.keys.toSet())
        } catch (t: Throwable) {
            TransactionResult.Failure(BleFailureReason.CONNECTION_DROPPED, detail = t.message ?: "Discovery I/O error")
        }
    }

    override suspend fun readCharacteristic(serviceUuid: UUID, characteristicUuid: UUID): TransactionResult<ByteArray> =
        withContext(Dispatchers.IO) {
            val inp = input ?: return@withContext TransactionResult.Failure(BleFailureReason.CONNECTION_DROPPED)
            val out = output ?: return@withContext TransactionResult.Failure(BleFailureReason.CONNECTION_DROPPED)
            val handle = discoveredCharHandles[characteristicUuid]
                ?: return@withContext TransactionResult.Failure(BleFailureReason.CHARACTERISTIC_NOT_FOUND)
            try {
                val acc = ByteArrayOutputStream()
                val maxChunk = (negotiatedMtu - 1).coerceAtLeast(22)
                var offset = 0
                while (true) {
                    val req = if (offset == 0) {
                        byteArrayOf(
                            VirtualBleL2capConfig.ATT_READ_REQ.toByte(),
                            (handle and 0xFF).toByte(),
                            ((handle ushr 8) and 0xFF).toByte()
                        )
                    } else {
                        byteArrayOf(
                            VirtualBleL2capConfig.ATT_READ_BLOB_REQ.toByte(),
                            (handle and 0xFF).toByte(),
                            ((handle ushr 8) and 0xFF).toByte(),
                            (offset and 0xFF).toByte(),
                            ((offset ushr 8) and 0xFF).toByte()
                        )
                    }
                    L2capWireIo.sendAttOverL2cap(out, req)
                    val (disc, rsp) = L2capWireIo.readAttOverL2cap(inp)
                    if (rsp == null) return@withContext TransactionResult.Failure(BleFailureReason.CONNECTION_DROPPED, disc)
                    val op = rsp[0].toInt() and 0xFF
                    if (op == VirtualBleL2capConfig.ATT_ERROR_RSP) {
                        val err = if (rsp.size >= 5) rsp[4].toInt() and 0xFF else 0x0E
                        if (err == 0x07 && offset > 0) break // Exact multiple of (MTU-1) finished
                        return@withContext TransactionResult.Failure(BleFailureReason.READ_FAILED, err, "ATT error $err")
                    }
                    val expectedOp = if (offset == 0) VirtualBleL2capConfig.ATT_READ_RSP else VirtualBleL2capConfig.ATT_READ_BLOB_RSP
                    if (op != expectedOp) return@withContext TransactionResult.Failure(BleFailureReason.READ_FAILED)
                    val chunkLen = rsp.size - 1
                    if (chunkLen > 0) acc.write(rsp, 1, chunkLen)
                    offset += chunkLen
                    if (chunkLen < maxChunk || offset >= 512) break
                }
                TransactionResult.Success(acc.toByteArray())
            } catch (t: Throwable) {
                TransactionResult.Failure(BleFailureReason.CONNECTION_DROPPED, detail = t.message ?: "Read I/O error")
            }
        }

    /** Security test helper: verifies the virtual ESP32-S3 rejects ATT_WRITE_REQ with 0x03 WRITE_NOT_PERMITTED. */
    suspend fun probeWriteRejected(characteristicUuid: UUID): Int = withContext(Dispatchers.IO) {
        val inp = input ?: return@withContext -1
        val out = output ?: return@withContext -1
        val handle = discoveredCharHandles[characteristicUuid] ?: return@withContext -1
        val req = byteArrayOf(
            VirtualBleL2capConfig.ATT_WRITE_REQ.toByte(),
            (handle and 0xFF).toByte(),
            ((handle ushr 8) and 0xFF).toByte(),
            0x42
        )
        L2capWireIo.sendAttOverL2cap(out, req)
        val (_, rsp) = L2capWireIo.readAttOverL2cap(inp)
        if (rsp != null && rsp.size >= 5 && (rsp[0].toInt() and 0xFF) == VirtualBleL2capConfig.ATT_ERROR_RSP) {
            rsp[4].toInt() and 0xFF
        } else {
            -1
        }
    }

    override suspend fun disconnectAndClose(): TransactionResult<Unit> = withContext(Dispatchers.IO) {
        try {
            output?.let { L2capWireIo.sendLinkFrame(it, VirtualBleL2capConfig.LINK_DISCONNECT, byteArrayOf(0x13)) }
        } catch (_: Throwable) {
        } finally {
            forceCloseImmediate()
        }
        TransactionResult.Success(Unit)
    }

    override fun forceCloseImmediate() {
        try { socket?.close() } catch (_: Throwable) {}
        socket = null
        input = null
        output = null
    }
}

/**
 * Debug-only hybrid scanner that automatically uses the Virtual ESP32-S3 BLE L2CAP-over-TCP
 * bridge (`127.0.0.1:9400`) when reachable (e.g. on AOSP Emulator via `adb reverse`),
 * seamlessly falling back to real Android BluetoothLeScanner on physical phones!
 */
class HybridDebugScannerDriver(private val context: Context) : BleScannerDriver {
    private val realDriver = AndroidBleScannerDriver(context)
    private val virtualDriver = VirtualL2capScannerDriver()
    @Volatile
    private var usingVirtual: Boolean = false

    private fun checkVirtualAvailable(): Boolean {
        // Quick loopback check on background-safe or emulator path
        return try {
            var reachable = false
            val t = Thread { reachable = VirtualBleL2capConfig.isVirtualBridgeReachable() }
            t.start()
            t.join(350L)
            reachable
        } catch (_: Throwable) {
            false
        }
    }

    override fun isBluetoothEnabled(): Boolean =
        realDriver.isBluetoothEnabled() || checkVirtualAvailable()

    override fun isExtendedAdvertisingSupported(): Boolean =
        if (checkVirtualAvailable()) true else realDriver.isExtendedAdvertisingSupported()

    override fun startScan(config: ScanStartConfig, onResult: (GaiaScanAdvertisement) -> Unit): Boolean {
        usingVirtual = checkVirtualAvailable()
        return if (usingVirtual) {
            virtualDriver.startScan(config, onResult)
        } else {
            realDriver.startScan(config, onResult)
        }
    }

    override fun stopScan() {
        if (usingVirtual) virtualDriver.stopScan() else realDriver.stopScan()
    }
}

/** Debug factory binding to Virtual L2CAP-over-TCP when bridge :9400 is active, else real Android BLE. */
object PlatformBleFactory : BleBackendFactory {
    override fun createScannerDriver(context: Context): BleScannerDriver =
        HybridDebugScannerDriver(context)

    override fun createPeripheralTransport(
        context: Context,
        adapter: BluetoothAdapter?,
        address: String
    ): PeripheralTransport {
        // Check quickly if virtual ESP32-S3 L2CAP bridge is present
        var useVirtual = false
        val t = Thread { useVirtual = VirtualBleL2capConfig.isVirtualBridgeReachable() }
        t.start()
        t.join(350L)
        return if (useVirtual) {
            VirtualL2capGattTransport(address)
        } else {
            val btAdapter = requireNotNull(adapter) { "BluetoothAdapter unavailable" }
            AndroidGattTransport(context, btAdapter, address)
        }
    }
}
