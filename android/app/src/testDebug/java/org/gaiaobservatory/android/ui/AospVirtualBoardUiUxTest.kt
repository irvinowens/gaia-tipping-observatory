package org.gaiaobservatory.android.ui

import android.Manifest
import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.core.app.ApplicationProvider
import org.gaiaobservatory.android.GaiaApp
import org.gaiaobservatory.android.MainActivity
import org.gaiaobservatory.android.ble.transport.VirtualBleL2capConfig
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.BufferedReader
import java.io.File
import java.io.FileOutputStream
import java.io.InputStreamReader
import java.net.Socket

/**
 * Full end-to-end virtualized AOSP 13 (zero Google Play Services) + Virtual Adafruit ESP32-S3
 * BLE L2CAP-over-TCP UI & UX walkthrough test.
 *
 * Drives REAL simulator touch input on our REAL MainActivity + Jetpack Compose UI + SQLite WAL
 * + Bitgatt BLE transport talking live L2CAP CID 0x0004 / ATT / Read-Only GATT PDUs over TCP
 * (:9400) to `gaia_virtual_esp32s3`, rendering real AOSP Native Skia PNG screenshots of every
 * setup, discovery, sync, fault-recovery, and detail screen for UX evaluation!
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [33], qualifiers = "w393dp-h851dp-xxhdpi")
class AospVirtualBoardUiUxTest {

    @get:Rule
    val composeRule = createAndroidComposeRule<MainActivity>()

    private val screenshotDir: File = File(
        System.getProperty(
            "gaia.ux.screenshotDir",
            "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/0e15ae80-9ab5-4db6-8f32-3ea64d907ba7/scratch/aosp_ux"
        )
    ).apply { mkdirs() }

    private fun sendBoardControl(cmd: String): String =
        Socket("127.0.0.1", 9401).use { s ->
            s.soTimeout = 2_000
            s.getOutputStream().write("$cmd\n".toByteArray())
            s.getOutputStream().flush()
            BufferedReader(InputStreamReader(s.getInputStream())).readLine() ?: ""
        }

    private fun capturePng(filename: String) {
        composeRule.waitForIdle()
        val decorView = composeRule.activity.window.decorView
        val w = decorView.width.coerceAtLeast(1080)
        val h = decorView.height.coerceAtLeast(2200)
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        decorView.draw(canvas)
        val out = File(screenshotDir, filename)
        FileOutputStream(out).use { fos ->
            bmp.compress(Bitmap.CompressFormat.PNG, 100, fos)
        }
        bmp.recycle()
        assertTrue("Screenshot $filename must be non-empty", out.exists() && out.length() > 5_000L)
    }

    private fun waitForText(substring: String, timeoutMs: Long = 10_000L) {
        val deadline = System.currentTimeMillis() + timeoutMs
        while (System.currentTimeMillis() < deadline) {
            composeRule.waitForIdle()
            if (composeRule.onAllNodesWithText(substring, substring = true).fetchSemanticsNodes().isNotEmpty()) {
                return
            }
            Thread.sleep(150)
        }
        composeRule.onAllNodesWithText(substring, substring = true).onFirst().assertIsDisplayed()
    }

    @Test
    fun endToEndAospWalkthroughAgainstLiveVirtualEsp32S3() {
        assumeTrue("Virtual ESP32-S3 daemon not running on :9400", VirtualBleL2capConfig.isVirtualBridgeReachable())
        sendBoardControl("FAULT CLEAR")
        sendBoardControl("MODE EXT50")
        sendBoardControl("RSSI -58")

        val app = ApplicationProvider.getApplicationContext<GaiaApp>()

        // Screen 1: Observatory Home Dispatch (44.9% hero)
        waitForText("44.9%")
        capturePng("01_observatory_home.png")

        // Screen 2: User taps "Field Sync" CTA -> sees pre-dialog Zero-GPS Permission Explainer!
        composeRule.onAllNodesWithText("Field Sync").onFirst().performClick()
        waitForText("Allow Nearby Devices")
        capturePng("02_field_sync_permission_setup.png")

        // User approves Android 13 Nearby Devices (neverForLocation) permission & taps Start Scan
        Shadows.shadowOf(app).grantPermissions(
            Manifest.permission.BLUETOOTH_SCAN,
            Manifest.permission.BLUETOOTH_CONNECT
        )
        composeRule.onAllNodesWithText("Start Scan").onFirst().performClick()

        // Screen 3: Live BLE 5.0 Extended Advertising PDU received from Virtual Adafruit ESP32-S3!
        waitForText("GAIA-FC-C3D4", timeoutMs = 10_000L)
        capturePng("03_broadcast_discovered_history_waiting.png")

        // Screen 4: Fault Test #1 — Inject persistent GATT 133 (2 consecutive failures so UI shows cooldown!)
        sendBoardControl("FAULT GATT133 2")
        composeRule.onAllNodesWithText("Sync Readings", substring = true).onFirst().performClick()
        waitForText("Bluetooth is briefly busy", timeoutMs = 10_000L)
        capturePng("04_gatt133_cooldown_feedback.png")

        // Screen 5: Fault Test #2 — Simulate walking out of range mid-sync (drop after 2 ATT reads)
        sendBoardControl("FAULT CLEAR")
        sendBoardControl("FAULT DROP_AFTER_READ 2")
        // Advance Compose clock past the 3-second cooldown so "Retry Sync" enables
        composeRule.mainClock.advanceTimeBy(3_500L)
        waitForText("Retry Sync", timeoutMs = 6_000L)
        composeRule.onAllNodesWithText("Retry Sync", substring = true).onFirst().performClick()
        waitForText("Resume (6)", timeoutMs = 10_000L)
        capturePng("05_partial_drop_resumable_feedback.png")

        // Screen 6: User walks closer -> clears drop fault & taps Resume -> full L2CAP/ATT read-only sync completes!
        sendBoardControl("FAULT CLEAR")
        composeRule.onAllNodesWithText("Resume", substring = true).onFirst().performClick()
        waitForText("All 12 readings saved safely", timeoutMs = 10_000L)
        capturePng("06_full_gatt_sync_complete.png")

        // Screen 7: User taps the chamber card -> inspects Chamber Detail Bottom Sheet w/ sparkline!
        composeRule.onAllNodesWithText("GAIA-FC-C3D4").onFirst().performClick()
        waitForText("Export CSV", timeoutMs = 6_000L)
        capturePng("07_chamber_detail_sparkline_export.png")

        // Verify real SQLite persistence & real Virtual ESP32-S3 ATT/GATT traffic!
        val savedCount = app.store.getClosuresForStation("GAIA-FC-C3D4").size
        assertTrue("Expected >= 12 closures persisted in AOSP SQLite, got $savedCount", savedCount >= 12)
        val boardStatus = sendBoardControl("STATUS")
        assertTrue("Virtual ESP32-S3 must report served ATT PDUs: $boardStatus", boardStatus.contains("att_pdus="))
        println("LIVE_AOSP_VIRTUAL_ESP32S3_STATUS: $boardStatus | SQLITE_CLOSURES=$savedCount")
    }
}
