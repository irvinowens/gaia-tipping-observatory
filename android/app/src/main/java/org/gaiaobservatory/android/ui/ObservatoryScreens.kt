package org.gaiaobservatory.android.ui

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import org.gaiaobservatory.android.ui.theme.GaiaColors

private val ALLOWED_WEBVIEW_HOSTS = setOf(
    "gaiatippingobservatory.com",
    "www.gaiatippingobservatory.com"
)

fun openExternalUrl(context: Context, url: String) {
    val uri = Uri.parse(url)
    if (uri.scheme?.lowercase() != "https") return
    try {
        CustomTabsIntent.Builder().build().launchUrl(context, uri)
    } catch (_: Throwable) {
        runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, uri)) }
    }
}

@Composable
fun GaiaEditorialFooter() {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 20.dp, bottom = 28.dp)
    ) {
        HorizontalDivider(color = GaiaColors.EdBorder, thickness = 1.dp)
        Spacer(Modifier.height(14.dp))
        Text(
            text = "Made and maintained with Antigravity",
            style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
            color = GaiaColors.EdInkSecondary
        )
        Spacer(Modifier.height(4.dp))
        Text(
            text = "© 2027 Irvin Owens Jr. · The views expressed on this application and site represent the views of Irvin Owens Jr. and in no way represent the views of his employer. Open-science research observatory & field tool; independently verify safety-critical or regulatory measurements.",
            style = MaterialTheme.typography.bodySmall.copy(fontSize = 11.sp, lineHeight = 15.5.sp),
            color = GaiaColors.EdInkMuted
        )
    }
}

@Composable
fun GaiaCompactFooter() {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 12.dp, bottom = 20.dp)
    ) {
        HorizontalDivider(color = GaiaColors.EdBorder, thickness = 1.dp)
        Spacer(Modifier.height(10.dp))
        Text(
            text = "Made and maintained with Antigravity · © 2027 Irvin Owens Jr. (Personal views, not employer's)",
            style = MaterialTheme.typography.bodySmall.copy(fontSize = 11.sp, lineHeight = 15.sp),
            color = GaiaColors.EdInkMuted
        )
    }
}

@Composable
fun ObservatoryDispatchScreen(
    queuedClosures: Int,
    onJumpToFieldSync: () -> Unit,
    onJumpToGlobe: () -> Unit
) {
    val context = LocalContext.current
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(GaiaColors.EdBg),
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 18.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item {
            Text(
                text = "GAIA TIPPING OBSERVATORY",
                style = MaterialTheme.typography.labelMedium,
                color = GaiaColors.EdEmerald
            )
            Spacer(Modifier.height(6.dp))
            Text(
                text = "Biosphere Habitability Index",
                style = MaterialTheme.typography.headlineMedium,
                color = GaiaColors.EdInk
            )
        }

        // Signature 44.9% Hero Card matching gaiatippingobservatory.com (cleanly stacked for 360dp screens)
        item {
            Surface(
                color = GaiaColors.EdSurface,
                shape = RoundedCornerShape(18.dp),
                border = BorderStroke(1.dp, GaiaColors.EdBorder),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(Modifier.padding(22.dp)) {
                    Text(
                        text = "44.9%",
                        style = MaterialTheme.typography.displayLarge,
                        color = GaiaColors.EdEmerald
                    )
                    Spacer(Modifier.height(6.dp))
                    Surface(
                        color = GaiaColors.EdEmeraldSoft,
                        shape = RoundedCornerShape(999.dp)
                    ) {
                        Text(
                            text = "Likely range: 29–60%",
                            style = MaterialTheme.typography.labelMedium,
                            color = GaiaColors.EdEmerald,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                        )
                    }
                    Spacer(Modifier.height(10.dp))
                    Text(
                        text = "Current estimate that humans and AI together keep Earth's biosphere thriving this century—a hopeful signal that clean energy, biome restoration, and science still tip the odds in our favor.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = GaiaColors.EdInkSecondary
                    )
                    Spacer(Modifier.height(14.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Button(
                            onClick = onJumpToGlobe,
                            colors = ButtonDefaults.buttonColors(containerColor = GaiaColors.EdInk),
                            modifier = Modifier.height(46.dp)
                        ) {
                            Text("Explore 3D Earth")
                        }
                        OutlinedButton(
                            onClick = onJumpToFieldSync,
                            border = BorderStroke(1.dp, GaiaColors.EdEmerald),
                            modifier = Modifier.height(46.dp)
                        ) {
                            Text(
                                if (queuedClosures > 0) "Field Sync ($queuedClosures)" else "Field Sync",
                                color = GaiaColors.EdEmerald
                            )
                        }
                    }
                }
            }
        }

        // Live NOAA / NASA Earth System Ribbon (4 pure climate signals + Lean 4 verification pill)
        item {
            Surface(
                color = GaiaColors.EdSurface,
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(1.dp, GaiaColors.EdBorder),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        text = "GLOBAL CLIMATE SIGNALS (NOAA & NASA)",
                        style = MaterialTheme.typography.labelMedium,
                        color = GaiaColors.EdInkMuted
                    )
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        MetricMiniCell("CO₂ (NOAA)", "429.6 ppm", Modifier.weight(1f))
                        MetricMiniCell("CH₄ (NOAA)", "1938 ppb", Modifier.weight(1f))
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        MetricMiniCell("N₂O (NOAA)", "338.1 ppb", Modifier.weight(1f))
                        MetricMiniCell("Warming (NASA)", "+1.48 °C", Modifier.weight(1f))
                    }
                    Surface(
                        color = GaiaColors.EdEmeraldSoft,
                        shape = RoundedCornerShape(999.dp)
                    ) {
                        Text(
                            text = "✓ Math machine-checked · 89 Lean 4 proofs",
                            style = MaterialTheme.typography.labelSmall,
                            color = GaiaColors.EdEmerald,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                        )
                    }
                    Text(
                        text = "Global climate alerts rely strictly on official NOAA, NASA, and WMO records. Volunteer field chambers add open local wetland and soil gas measurements.",
                        style = MaterialTheme.typography.bodySmall,
                        color = GaiaColors.EdInkMuted
                    )
                }
            }
        }

        // Open Flux Chamber Field Integration Callout
        item {
            Surface(
                color = GaiaColors.EdSurfaceTint,
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(1.dp, GaiaColors.EdEmerald.copy(alpha = 0.25f)),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(Modifier.padding(18.dp)) {
                    Text(
                        text = "Walk-By Chamber Sync",
                        style = MaterialTheme.typography.titleMedium,
                        color = GaiaColors.EdInk
                    )
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = "Walk within 10 m (30 ft) of any GAIA Flux Chamber to save CO₂ and methane readings wirelessly—no Bluetooth pairing, read-only, and zero location tracking.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = GaiaColors.EdInkSecondary
                    )
                    Spacer(Modifier.height(10.dp))
                    OutlinedButton(
                        onClick = { openExternalUrl(context, "https://gaiatippingobservatory.com") },
                        border = BorderStroke(1.dp, GaiaColors.EdCerulean)
                    ) {
                        Text("Open Full Web Observatory", color = GaiaColors.EdCerulean)
                    }
                }
            }
        }

        item { GaiaEditorialFooter() }
    }
}

@Composable
private fun MetricMiniCell(label: String, value: String, modifier: Modifier = Modifier) {
    Surface(
        color = GaiaColors.EdSurfaceAlt,
        shape = RoundedCornerShape(10.dp),
        modifier = modifier
    ) {
        Column(Modifier.padding(12.dp)) {
            Text(label, style = MaterialTheme.typography.labelMedium.copy(fontSize = 11.sp), color = GaiaColors.EdInkMuted)
            Spacer(Modifier.height(4.dp))
            Text(
                value,
                style = MaterialTheme.typography.titleMedium.copy(fontFamily = FontFamily.Monospace),
                color = GaiaColors.EdInk
            )
        }
    }
}

/**
 * Red Team hardened WebView for the 3D Earth Observatory (Orbital Night mode):
 * - allowFileAccess = false, allowContentAccess = false, allowFileAccessFromFileURLs = false,
 *   allowUniversalAccessFromFileURLs = false, mixedContent = NEVER_ALLOW
 * - ZERO @JavascriptInterface bridges
 * - Strict HTTPS-only host allowlist (gaiatippingobservatory.com); external HTTPS links open in Custom Tabs;
 *   non-HTTPS schemes (intent://, file://, javascript:, etc.) are blocked unconditionally
 * - Graceful offline field fallback card when disconnected in remote marshes/permafrost
 */
@SuppressLint("SetJavaScriptEnabled")
@Suppress("DEPRECATION")
@Composable
fun OrbitalGlobeWebViewScreen() {
    var loadError by remember { mutableStateOf(false) }
    var reloadNonce by remember { mutableStateOf(0) }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(GaiaColors.OrbBg)
    ) {
        if (loadError) {
            Column(
                modifier = Modifier
                    .align(Alignment.Center)
                    .padding(28.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Text(
                    text = "3D Earth Observatory Offline",
                    style = MaterialTheme.typography.headlineMedium,
                    color = GaiaColors.OrbText
                )
                Spacer(Modifier.height(10.dp))
                Text(
                    text = "No internet connection right now. Your Field Sync tab works 100% offline in remote marshes and permafrost sites—captured flux closures are safely queued on your phone.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = GaiaColors.OrbTextSecondary
                )
                Spacer(Modifier.height(16.dp))
                Button(
                    onClick = {
                        loadError = false
                        reloadNonce++
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = GaiaColors.OrbAccent)
                ) {
                    Text("Retry 3D Globe", color = GaiaColors.OrbBg)
                }
            }
        } else {
            AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { ctx ->
                    WebView(ctx).apply {
                        setBackgroundColor(android.graphics.Color.parseColor("#050911"))
                        settings.javaScriptEnabled = true
                        settings.domStorageEnabled = true
                        settings.allowFileAccess = false
                        settings.allowContentAccess = false
                        settings.allowFileAccessFromFileURLs = false
                        settings.allowUniversalAccessFromFileURLs = false
                        settings.javaScriptCanOpenWindowsAutomatically = false
                        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                        webViewClient = object : WebViewClient() {
                            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                                val uri = request?.url ?: return true
                                if (uri.scheme?.lowercase() != "https") return true
                                return if (uri.host?.lowercase() in ALLOWED_WEBVIEW_HOSTS) {
                                    false
                                } else {
                                    openExternalUrl(ctx, uri.toString())
                                    true
                                }
                            }

                            override fun onReceivedError(
                                view: WebView?,
                                request: WebResourceRequest?,
                                error: WebResourceError?
                            ) {
                                if (request?.isForMainFrame == true) {
                                    loadError = true
                                }
                            }
                        }
                        loadUrl("https://gaiatippingobservatory.com/?view=globe")
                    }
                },
                update = { webView ->
                    if (reloadNonce > 0 && !loadError) {
                        webView.reload()
                    }
                }
            )
        }
    }
}

@Composable
fun PapersAndDocsScreen() {
    val context = LocalContext.current
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(GaiaColors.EdBg),
        contentPadding = PaddingValues(horizontal = 20.dp, vertical = 18.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Text("SCIENTIFIC ARCHIVE & TRANSPARENCY", style = MaterialTheme.typography.labelMedium, color = GaiaColors.EdEmerald)
            Spacer(Modifier.height(6.dp))
            Text("Papers, Hardware & BLE Privacy", style = MaterialTheme.typography.headlineMedium, color = GaiaColors.EdInk)
        }

        item {
            DocCard(
                title = "Paper I: GAIA-HSMC Tipping Hazard & Dispersion Model",
                summary = "Hierarchical Semi-Markov & Langevin bifurcation framework with atmospheric plume dispersion, formally machine-checked in Lean 4 + Mathlib.",
                cta = "Read Paper I",
                onClick = { openExternalUrl(context, "https://gaiatippingobservatory.com/?view=papers") }
            )
        }

        item {
            DocCard(
                title = "Paper II: Biosphere Habitability Probability (44.9%)",
                summary = "Bayesian counterfactual synthesis modeling biological and synthetic intelligence collaboration with transparent prior-regime sensitivity.",
                cta = "Read Paper II",
                onClick = { openExternalUrl(context, "https://gaiatippingobservatory.com/?view=papers") }
            )
        }

        item {
            DocCard(
                title = "Read-Only BLE 5.0 & Zero-Tracking Privacy Guarantee",
                summary = "• Strictly read-only BLE (zero pairing, zero writable GATT characteristics, zero BLE OTA).\n" +
                    "• Zero GPS coordinates, Wi-Fi SSIDs, or custom fork commit SHAs in broadcasts.\n" +
                    "• Android 12+ scans use neverForLocation — this app never tracks or uploads your phone's GPS.\n" +
                    "• Bitgatt-inspired single-threaded GATT queue with OEM quirk strategies and guaranteed gatt.close().",
                cta = "Inspect Open Source on GitHub",
                onClick = { openExternalUrl(context, "https://github.com/irvinowens/gaia-tipping-observatory") }
            )
        }

        item { GaiaEditorialFooter() }
    }
}

@Composable
private fun DocCard(title: String, summary: String, cta: String, onClick: () -> Unit) {
    Surface(
        color = GaiaColors.EdSurface,
        shape = RoundedCornerShape(16.dp),
        border = BorderStroke(1.dp, GaiaColors.EdBorder),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(Modifier.padding(18.dp)) {
            Text(title, style = MaterialTheme.typography.titleMedium, color = GaiaColors.EdInk)
            Spacer(Modifier.height(6.dp))
            Text(summary, style = MaterialTheme.typography.bodyMedium, color = GaiaColors.EdInkSecondary)
            Spacer(Modifier.height(12.dp))
            OutlinedButton(onClick = onClick, border = BorderStroke(1.dp, GaiaColors.EdCerulean)) {
                Text(cta, color = GaiaColors.EdCerulean)
            }
        }
    }
}
