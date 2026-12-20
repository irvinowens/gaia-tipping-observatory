package org.gaiaobservatory.android.data

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.gaiaobservatory.android.ble.sync.TelemetryUploader
import java.net.HttpURLConnection
import java.net.URL

/**
 * Red Team hardened HTTPS-only uploader with explicit host allowlist and disabled redirects.
 */
class GaiaApiClient(
    private val endpointUrl: String = "https://gaiatippingobservatory.com/api/v1/flux/ble-ingest"
) : TelemetryUploader {
    companion object {
        val ALLOWED_HOSTS: Set<String> = setOf(
            "gaiatippingobservatory.com",
            "www.gaiatippingobservatory.com",
            "api.opensensemap.org"
        )
    }

    override suspend fun uploadBatchCsv(csvPayload: String): Int = withContext(Dispatchers.IO) {
        val url = try {
            URL(endpointUrl)
        } catch (_: Throwable) {
            return@withContext -1
        }
        if (url.protocol.lowercase() != "https" ||
            url.host.lowercase() !in ALLOWED_HOSTS ||
            url.userInfo != null ||
            (url.port != -1 && url.port != 443)
        ) {
            return@withContext -1
        }
        var conn: HttpURLConnection? = null
        try {
            conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                instanceFollowRedirects = false // Red Team Control #6: never follow redirects!
                connectTimeout = 10_000
                readTimeout = 10_000
                doOutput = true
                setRequestProperty("Content-Type", "text/csv; charset=utf-8")
                setRequestProperty("User-Agent", "GAIA-Observatory-Android/1.0.0")
            }
            conn.outputStream.use { it.write(csvPayload.toByteArray(Charsets.UTF_8)) }
            conn.responseCode
        } catch (_: Throwable) {
            -1
        } finally {
            conn?.disconnect()
        }
    }
}

/**
 * Adapts BLE runtime permissions cleanly across Android 8–11 (API 26–30) vs Android 12+ (API 31+).
 * On Android 12+, requests ONLY BLUETOOTH_SCAN (neverForLocation) + BLUETOOTH_CONNECT — zero GPS prompt!
 */
object BlePermissionManager {
    fun requiredScanPermissions(): Array<String> =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            arrayOf(
                Manifest.permission.BLUETOOTH_SCAN,
                Manifest.permission.BLUETOOTH_CONNECT
            )
        } else {
            arrayOf(Manifest.permission.ACCESS_FINE_LOCATION)
        }

    fun hasBlePermissions(context: Context): Boolean =
        requiredScanPermissions().all { perm ->
            ContextCompat.checkSelfPermission(context, perm) == PackageManager.PERMISSION_GRANTED
        }
}
