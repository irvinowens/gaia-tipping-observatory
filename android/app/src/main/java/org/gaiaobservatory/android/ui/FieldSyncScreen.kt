package org.gaiaobservatory.android.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.BluetoothDisabled
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.CloudUpload
import androidx.compose.material.icons.rounded.FileDownload
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Science
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import org.gaiaobservatory.android.ble.protocol.GaiaExtendedFrameV1
import org.gaiaobservatory.android.ble.protocol.QaGrade
import org.gaiaobservatory.android.ble.sync.ChamberSyncStatus
import org.gaiaobservatory.android.ble.sync.NearbyChamberUi
import org.gaiaobservatory.android.ble.sync.StoredClosure
import org.gaiaobservatory.android.ble.sync.UploadStatus
import org.gaiaobservatory.android.ble.transport.ScanState
import org.gaiaobservatory.android.ui.theme.GaiaColors
import java.util.Locale

/**
 * Walk-By BLE 5.0 Extended Advertising & Read-Only GATT Field Sync Screen.
 *
 * Implements the UI/UX Design Swarm's full 8-state user-control matrix:
 * "The user of the technology should always feel in control." (Irvin Owens Jr.)
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FieldSyncScreen(
    scanState: ScanState,
    hasBlePermissions: Boolean,
    chambers: List<NearbyChamberUi>,
    queuedUploadCount: Int,
    uploadStatusMessage: String?,
    autoPullEnabled: Boolean,
    demoModeActive: Boolean,
    onToggleAutoPull: (Boolean) -> Unit,
    onToggleDemoMode: () -> Unit,
    onRequestPermissions: () -> Unit,
    onEnableBluetoothIntent: () -> Unit,
    onStartScan: () -> Unit,
    onPauseScan: () -> Unit,
    onPullHistory: (stationId: String, includeLevel0: Boolean) -> Unit,
    onStopPull: (stationId: String) -> Unit,
    onUploadNow: () -> Unit,
    onExportAllCsv: () -> Unit,
    onExportStationCsv: (stationId: String) -> Unit,
    getStationClosures: (stationId: String) -> List<StoredClosure>
) {
    var selectedChamber by remember { mutableStateOf<NearbyChamberUi?>(null) }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(GaiaColors.EdBg),
        contentPadding = PaddingValues(horizontal = 18.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Header + User-Control Chips (Auto-Pull defaults OFF + Demo Chamber toggle)
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Field Sync",
                    style = MaterialTheme.typography.headlineMedium,
                    color = GaiaColors.EdInk
                )
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    FilterChip(
                        selected = autoPullEnabled,
                        onClick = { onToggleAutoPull(!autoPullEnabled) },
                        label = { Text(if (autoPullEnabled) "Auto-Pull ON" else "Auto-Pull OFF", fontSize = 12.sp) }
                    )
                    IconButton(onClick = onToggleDemoMode) {
                        Icon(
                            imageVector = Icons.Rounded.Science,
                            contentDescription = "Toggle Demo Chamber",
                            tint = if (demoModeActive) GaiaColors.EdCerulean else GaiaColors.EdInkMuted
                        )
                    }
                }
            }
        }

        // Section A: Pinned Offline Upload Queue Banner
        if (queuedUploadCount > 0 || uploadStatusMessage != null) {
            item {
                val isOnlineMsg = uploadStatusMessage?.contains("Uploaded", ignoreCase = true) == true
                Surface(
                    color = if (isOnlineMsg) GaiaColors.EdEmeraldSoft else GaiaColors.EdAmberSoft,
                    shape = RoundedCornerShape(14.dp),
                    border = BorderStroke(
                        1.dp,
                        if (isOnlineMsg) GaiaColors.EdEmerald.copy(alpha = 0.35f) else GaiaColors.EdAmber.copy(alpha = 0.35f)
                    ),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(
                                text = if (queuedUploadCount > 0) "$queuedUploadCount closures saved safely on phone" else "All closures uploaded ✓",
                                style = MaterialTheme.typography.titleMedium.copy(fontSize = 14.sp),
                                color = GaiaColors.EdInk
                            )
                            Spacer(Modifier.height(2.dp))
                            Text(
                                text = uploadStatusMessage ?: "Offline-safe — export COSORE CSV or tap Upload when online.",
                                style = MaterialTheme.typography.bodyMedium.copy(fontSize = 12.sp),
                                color = GaiaColors.EdInkSecondary
                            )
                        }
                        Spacer(Modifier.width(8.dp))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            IconButton(onClick = onExportAllCsv) {
                                Icon(Icons.Rounded.FileDownload, contentDescription = "Export CSV", tint = GaiaColors.EdInk)
                            }
                            if (queuedUploadCount > 0) {
                                Button(
                                    onClick = onUploadNow,
                                    colors = ButtonDefaults.buttonColors(containerColor = GaiaColors.EdEmerald),
                                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                                    modifier = Modifier.height(40.dp)
                                ) {
                                    Icon(Icons.Rounded.CloudUpload, contentDescription = null, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text("Upload", fontSize = 12.sp)
                                }
                            }
                        }
                    }
                }
            }
        }

        // State 7b: Explicit Permission Explainer Card BEFORE Android system dialog
        if (!hasBlePermissions && !demoModeActive) {
            item {
                Surface(
                    color = GaiaColors.EdSurface,
                    shape = RoundedCornerShape(16.dp),
                    border = BorderStroke(1.dp, GaiaColors.EdCerulean.copy(alpha = 0.4f)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(Modifier.padding(16.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Rounded.Lock, contentDescription = null, tint = GaiaColors.EdCerulean)
                            Spacer(Modifier.width(8.dp))
                            Text("Allow Nearby Devices (Bluetooth Only)", style = MaterialTheme.typography.titleMedium, color = GaiaColors.EdInk)
                        }
                        Spacer(Modifier.height(6.dp))
                        Text(
                            text = "Android requires Nearby Devices permission to hear chamber broadcasts. GAIA never tracks, stores, or uploads your phone's GPS location.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = GaiaColors.EdInkSecondary
                        )
                        Spacer(Modifier.height(12.dp))
                        Button(
                            onClick = onRequestPermissions,
                            colors = ButtonDefaults.buttonColors(containerColor = GaiaColors.EdCerulean),
                            modifier = Modifier.height(46.dp)
                        ) {
                            Text("Allow Bluetooth Scan")
                        }
                    }
                }
            }
        }

        // State 7a: Bluetooth Off Card (User stays in control — never toggled silently!)
        if (scanState is ScanState.BluetoothOff && !demoModeActive) {
            item {
                Surface(
                    color = GaiaColors.EdAmberSoft,
                    shape = RoundedCornerShape(16.dp),
                    border = BorderStroke(1.dp, GaiaColors.EdAmber.copy(alpha = 0.4f)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.padding(16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Rounded.BluetoothDisabled, contentDescription = null, tint = GaiaColors.EdAmber)
                            Spacer(Modifier.width(10.dp))
                            Column {
                                Text("Bluetooth is turned off", style = MaterialTheme.typography.titleMedium, color = GaiaColors.EdInk)
                                Text("Turn on Bluetooth to hear nearby GAIA chambers.", style = MaterialTheme.typography.bodyMedium.copy(fontSize = 12.sp), color = GaiaColors.EdInkSecondary)
                            }
                        }
                        Button(
                            onClick = onEnableBluetoothIntent,
                            colors = ButtonDefaults.buttonColors(containerColor = GaiaColors.EdInk)
                        ) {
                            Text("Enable")
                        }
                    }
                }
            }
        }

        // Section B: Calm Walk-By Scan Control Card
        item {
            Surface(
                color = GaiaColors.EdSurface,
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(1.dp, GaiaColors.EdBorder),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(Modifier.padding(16.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically) {
                            val dotColor = when (scanState) {
                                is ScanState.Scanning -> GaiaColors.EdEmerald
                                is ScanState.Throttled -> GaiaColors.EdAmber
                                is ScanState.BluetoothOff -> GaiaColors.EdTerracotta
                                else -> GaiaColors.EdInkMuted
                            }
                            Box(
                                modifier = Modifier
                                    .size(12.dp)
                                    .background(dotColor, CircleShape)
                            )
                            Spacer(Modifier.width(10.dp))
                            Column {
                                val headline = when (scanState) {
                                    is ScanState.Scanning -> if (chambers.isEmpty()) "Listening for nearby chambers…" else "${chambers.size} chamber(s) in range"
                                    is ScanState.Throttled -> "Scan cooling down (${(scanState.retryAfterMs / 1000L).coerceAtLeast(1)} s)"
                                    is ScanState.BluetoothOff -> "Bluetooth is off"
                                    is ScanState.Error -> scanState.message
                                    ScanState.Idle -> "Ready to sync nearby chambers"
                                }
                                Text(headline, style = MaterialTheme.typography.titleMedium, color = GaiaColors.EdInk)
                                val sub = when (scanState) {
                                    is ScanState.Scanning -> if (scanState.extendedAdvActive) "BLE 5.0 Extended Adv active · Zero pairing · Read-only" else "BLE 4.2 Legacy fallback · Zero pairing · Read-only"
                                    is ScanState.Throttled -> "Protecting Android's 30 s scan budget — tap again shortly."
                                    else -> "Zero pairing · Read-only walk-by capture"
                                }
                                Text(sub, style = MaterialTheme.typography.bodyMedium.copy(fontSize = 12.sp), color = GaiaColors.EdInkMuted)
                            }
                        }
                        Spacer(Modifier.width(10.dp))
                        val isScanning = scanState is ScanState.Scanning
                        if (isScanning) {
                            OutlinedButton(
                                onClick = onPauseScan,
                                border = BorderStroke(1.dp, GaiaColors.EdInk),
                                modifier = Modifier.height(44.dp)
                            ) {
                                Text("Pause", color = GaiaColors.EdInk)
                            }
                        } else {
                            Button(
                                onClick = onStartScan,
                                colors = ButtonDefaults.buttonColors(containerColor = GaiaColors.EdInk),
                                modifier = Modifier.height(44.dp)
                            ) {
                                Text("Start Scan")
                            }
                        }
                    }

                    if (demoModeActive) {
                        Spacer(Modifier.height(10.dp))
                        Surface(
                            color = GaiaColors.EdCeruleanSoft,
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(
                                    "SIMULATED Marsh Chamber active — test Broadcast & GATT Pull",
                                    style = MaterialTheme.typography.bodyMedium.copy(fontSize = 12.sp),
                                    color = GaiaColors.EdCerulean,
                                    modifier = Modifier.weight(1f)
                                )
                                Text(
                                    "Exit",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = GaiaColors.EdCerulean,
                                    modifier = Modifier
                                        .clickable { onToggleDemoMode() }
                                        .padding(horizontal = 8.dp, vertical = 4.dp)
                                )
                            }
                        }
                    }
                }
            }
        }

        // Section D: Calm Empty State with 1-tap Demo Chamber CTA
        if (chambers.isEmpty()) {
            item {
                Surface(
                    color = GaiaColors.EdSurface,
                    shape = RoundedCornerShape(16.dp),
                    border = BorderStroke(1.dp, GaiaColors.EdBorder),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(22.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Text(
                            "No GAIA chambers heard yet",
                            style = MaterialTheme.typography.titleMedium,
                            color = GaiaColors.EdInk
                        )
                        Spacer(Modifier.height(6.dp))
                        Text(
                            "Walk within 10 m of a powered GAIA Open Flux Chamber v1. Your phone captures broadcasts automatically—no Bluetooth pairing required.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = GaiaColors.EdInkSecondary
                        )
                        Spacer(Modifier.height(14.dp))
                        OutlinedButton(
                            onClick = onToggleDemoMode,
                            border = BorderStroke(1.dp, GaiaColors.EdCerulean),
                            modifier = Modifier.height(48.dp)
                        ) {
                            Icon(Icons.Rounded.Science, contentDescription = null, tint = GaiaColors.EdCerulean)
                            Spacer(Modifier.width(8.dp))
                            Text("Try Demo Chamber (No Hardware Needed)", color = GaiaColors.EdCerulean)
                        }
                    }
                }
            }
        }

        // Section C: Nearby Chamber Cards
        items(chambers, key = { it.stationId }) { chamber ->
            NearbyChamberCard(
                chamber = chamber,
                onOpenDetails = { selectedChamber = chamber },
                onPullHistory = { onPullHistory(chamber.stationId, true) },
                onStopPull = { onStopPull(chamber.stationId) }
            )
        }

        item { GaiaEditorialFooter() }
    }

    // Section E: Chamber Detail ModalBottomSheet w/ CO2 + CH4 Canvas Sparkline & Export CSV
    selectedChamber?.let { chamber ->
        val closures = getStationClosures(chamber.stationId)
        ModalBottomSheet(
            onDismissRequest = { selectedChamber = null },
            containerColor = GaiaColors.EdSurface
        ) {
            ChamberDetailSheetContent(
                chamber = chamber,
                closures = closures,
                onExportCsv = { onExportStationCsv(chamber.stationId) },
                onPullRawLogs = {
                    selectedChamber = null
                    onPullHistory(chamber.stationId, true)
                }
            )
        }
    }
}

@Composable
private fun NearbyChamberCard(
    chamber: NearbyChamberUi,
    onOpenDetails: () -> Unit,
    onPullHistory: () -> Unit,
    onStopPull: () -> Unit
) {
    val frame = chamber.latestFrame
    Surface(
        color = GaiaColors.EdSurface,
        shape = RoundedCornerShape(16.dp),
        border = BorderStroke(1.dp, GaiaColors.EdBorder),
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onOpenDetails() }
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            // Header Row: Station ID + Provenance Badge + RSSI / Battery (360dp safe)
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    modifier = Modifier.weight(1f),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text(
                        text = chamber.stationId,
                        style = MaterialTheme.typography.titleMedium,
                        color = GaiaColors.EdInk,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false)
                    )
                    val isOfficial = frame?.isCustomSandbox == false
                    Surface(
                        color = if (isOfficial) GaiaColors.EdEmeraldSoft else GaiaColors.EdAmberSoft,
                        shape = RoundedCornerShape(999.dp)
                    ) {
                        Text(
                            text = if (chamber.isSimulated) "SIMULATED" else if (isOfficial) "✓ Official SLSA" else "Custom Sandbox",
                            style = MaterialTheme.typography.labelMedium.copy(fontSize = 11.sp),
                            color = if (isOfficial) GaiaColors.EdEmerald else GaiaColors.EdAmber,
                            maxLines = 1,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                        )
                    }
                }
                Spacer(Modifier.width(8.dp))
                val batPct = frame?.batteryPercent
                Text(
                    text = buildString {
                        append("${chamber.rssiDbm} dBm")
                        if (batPct != null) append(" · $batPct%")
                    },
                    style = MaterialTheme.typography.labelMedium,
                    color = if (batPct != null && batPct < 20) GaiaColors.EdTerracotta else GaiaColors.EdInkMuted,
                    maxLines = 1
                )
            }

            // Live Broadcast Telemetry Strip (3 micro-cells)
            if (frame != null) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TelemetryMicroCell(
                        label = "CO₂ Flux",
                        value = String.format(Locale.US, "%+.2f", frame.fco2LinUmolM2S),
                        unit = "µmol/m²s",
                        valueColor = GaiaColors.EdInk,
                        modifier = Modifier.weight(1f)
                    )
                    TelemetryMicroCell(
                        label = "CH₄ Flux",
                        value = if (frame.ch4Present) String.format(Locale.US, "%.1f", frame.fch4TotalMgcM2D) else "—",
                        unit = "mg C/m²d",
                        valueColor = GaiaColors.EdCerulean,
                        modifier = Modifier.weight(1f)
                    )
                    val gradeColor = when (frame.co2Grade) {
                        QaGrade.GRADE_A, QaGrade.GRADE_A_NEAR_ZERO -> GaiaColors.EdEmerald
                        QaGrade.EBULLITION_EVENT, QaGrade.GRADE_B -> GaiaColors.EdAmber
                        else -> GaiaColors.EdTerracotta
                    }
                    TelemetryMicroCell(
                        label = "QA Grade",
                        value = if (frame.ch4Grade == QaGrade.EBULLITION_EVENT) "EBULLITION" else frame.co2Grade.label.removePrefix("GRADE_"),
                        unit = "seq #${frame.latestCycleSeq}",
                        valueColor = gradeColor,
                        modifier = Modifier.weight(1f)
                    )
                }
            }

            // Adaptive Sync Control Footer (exact 4 card states + GATT 133 3 s cooldown)
            when (val st = chamber.syncStatus) {
                is ChamberSyncStatus.BroadcastCaptured -> {
                    Surface(color = GaiaColors.EdEmeraldSoft, shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth()) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Rounded.CheckCircle, contentDescription = null, tint = GaiaColors.EdEmerald, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(6.dp))
                                Text(
                                    "Captured via Broadcast · 0 s connect",
                                    style = MaterialTheme.typography.bodyMedium.copy(fontSize = 12.sp, fontWeight = FontWeight.Medium),
                                    color = GaiaColors.EdEmerald,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                            Spacer(Modifier.width(6.dp))
                            Text("Details ›", style = MaterialTheme.typography.labelMedium, color = GaiaColors.EdEmerald, maxLines = 1)
                        }
                    }
                }

                is ChamberSyncStatus.HistoryWaiting -> {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            "${st.estimatedMissing} closures waiting on chamber",
                            style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.sp),
                            color = GaiaColors.EdInkSecondary,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f)
                        )
                        Spacer(Modifier.width(8.dp))
                        Button(
                            onClick = onPullHistory,
                            colors = ButtonDefaults.buttonColors(containerColor = GaiaColors.EdEmerald),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                            modifier = Modifier.height(44.dp)
                        ) {
                            Text("Pull History", fontSize = 12.sp, maxLines = 1)
                        }
                    }
                }

                is ChamberSyncStatus.Pulling -> {
                    AnimatedVisibility(visible = true) {
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            val progress = if (st.total > 0) (st.completed.toFloat() / st.total.toFloat()).coerceIn(0f, 1f) else 0f
                            LinearProgressIndicator(
                                progress = { progress },
                                color = GaiaColors.EdEmerald,
                                trackColor = GaiaColors.EdEmeraldSoft,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(6.dp)
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text(st.phaseLabel, style = MaterialTheme.typography.labelMedium, color = GaiaColors.EdInk)
                                    Text("Keep phone within ~5 m · Saving as each arrives", style = MaterialTheme.typography.bodyMedium.copy(fontSize = 11.sp), color = GaiaColors.EdInkMuted)
                                }
                                OutlinedButton(onClick = onStopPull, border = BorderStroke(1.dp, GaiaColors.EdTerracotta)) {
                                    Text("Stop", color = GaiaColors.EdTerracotta, fontSize = 12.sp)
                                }
                            }
                        }
                    }
                }

                is ChamberSyncStatus.SyncComplete -> {
                    Surface(color = GaiaColors.EdEmeraldSoft, shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth()) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(
                                "✓ All ${st.savedCount} closures saved safely on phone",
                                style = MaterialTheme.typography.bodyMedium.copy(fontSize = 12.sp, fontWeight = FontWeight.Medium),
                                color = GaiaColors.EdEmerald
                            )
                            Text("Details ›", style = MaterialTheme.typography.labelMedium, color = GaiaColors.EdEmerald)
                        }
                    }
                }

                is ChamberSyncStatus.PartialResumable -> {
                    Surface(color = GaiaColors.EdTerracottaSoft, shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth()) {
                        Row(
                            modifier = Modifier.padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text("Saved ${st.saved} safely — nothing lost", style = MaterialTheme.typography.titleMedium.copy(fontSize = 13.sp), color = GaiaColors.EdTerracotta)
                                Text(st.reason, style = MaterialTheme.typography.bodyMedium.copy(fontSize = 11.sp), color = GaiaColors.EdInkSecondary)
                            }
                            Spacer(Modifier.width(8.dp))
                            Button(
                                onClick = onPullHistory,
                                colors = ButtonDefaults.buttonColors(containerColor = GaiaColors.EdTerracotta),
                                modifier = Modifier.height(40.dp)
                            ) {
                                Text("Resume (${st.remaining})", fontSize = 12.sp)
                            }
                        }
                    }
                }

                is ChamberSyncStatus.RadioBusyGatt133 -> {
                    var secsLeft by remember(st) { mutableIntStateOf(st.cooldownSeconds) }
                    LaunchedEffect(st) {
                        while (secsLeft > 0) {
                            delay(1_000L)
                            secsLeft--
                        }
                    }
                    Surface(color = GaiaColors.EdAmberSoft, shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth()) {
                        Row(
                            modifier = Modifier.padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text("Bluetooth radio busy (GATT 133)", style = MaterialTheme.typography.titleMedium.copy(fontSize = 13.sp), color = GaiaColors.EdAmber)
                                Text(
                                    "Saved ${st.saved} safely. Android's BLE stack needs ${st.cooldownSeconds}s to clear.",
                                    style = MaterialTheme.typography.bodyMedium.copy(fontSize = 11.sp),
                                    color = GaiaColors.EdInkSecondary
                                )
                            }
                            Spacer(Modifier.width(8.dp))
                            Button(
                                onClick = onPullHistory,
                                enabled = secsLeft == 0,
                                colors = ButtonDefaults.buttonColors(containerColor = GaiaColors.EdInk),
                                modifier = Modifier.height(40.dp)
                            ) {
                                Text(if (secsLeft > 0) "Wait ${secsLeft}s" else "Retry Sync", fontSize = 12.sp)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun TelemetryMicroCell(
    label: String,
    value: String,
    unit: String,
    valueColor: Color,
    modifier: Modifier = Modifier
) {
    Surface(color = GaiaColors.EdSurfaceAlt, shape = RoundedCornerShape(8.dp), modifier = modifier) {
        Column(Modifier.padding(10.dp)) {
            Text(label, style = MaterialTheme.typography.labelMedium.copy(fontSize = 10.sp), color = GaiaColors.EdInkMuted)
            Spacer(Modifier.height(2.dp))
            Text(
                value,
                style = MaterialTheme.typography.titleMedium.copy(fontFamily = FontFamily.Monospace, fontSize = 14.sp),
                color = valueColor,
                maxLines = 1
            )
            Text(unit, style = MaterialTheme.typography.labelMedium.copy(fontSize = 10.sp), color = GaiaColors.EdInkMuted)
        }
    }
}

@Composable
private fun ChamberDetailSheetContent(
    chamber: NearbyChamberUi,
    closures: List<StoredClosure>,
    onExportCsv: () -> Unit,
    onPullRawLogs: () -> Unit
) {
    val ordered = closures.sortedBy { it.cycleSeq }
    val latest = chamber.latestFrame

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text(chamber.stationId, style = MaterialTheme.typography.headlineMedium, color = GaiaColors.EdInk)
        if (latest != null) {
            Text(
                text = "Mode: ${latest.chamberModeLabel} · Headspace: ${latest.volMl} mL · Provenance: " +
                    if (latest.isCustomSandbox) "Custom Sandbox (0x2000)" else "Official SLSA (${latest.fwGitShaHex})",
                style = MaterialTheme.typography.bodyMedium.copy(fontSize = 12.sp),
                color = GaiaColors.EdInkSecondary
            )
        }

        // Dual-line CO2 (Emerald) + CH4 (Cerulean) + Ebullition (Amber) Canvas Sparkline + Legend
        if (ordered.size >= 2) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("● CO₂", style = MaterialTheme.typography.labelMedium.copy(fontSize = 11.sp), color = GaiaColors.EdEmerald)
                Text("● CH₄", style = MaterialTheme.typography.labelMedium.copy(fontSize = 11.sp), color = GaiaColors.EdCerulean)
                Text("● Ebullition", style = MaterialTheme.typography.labelMedium.copy(fontSize = 11.sp), color = GaiaColors.EdAmber)
            }
            Surface(
                color = GaiaColors.EdSurfaceAlt,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(124.dp)
            ) {
                FluxSparklineCanvas(frames = ordered.map { it.frame })
            }
        }

        // Recent closures list (up to 6 visible in sheet)
        closures.take(6).forEach { c ->
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    "#${c.cycleSeq} · CO₂ ${String.format(Locale.US, "%+.2f", c.frame.fco2LinUmolM2S)} · CH₄ ${String.format(Locale.US, "%.1f", c.frame.fch4TotalMgcM2D)}",
                    style = MaterialTheme.typography.labelMedium,
                    color = GaiaColors.EdInk,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f)
                )
                Spacer(Modifier.width(8.dp))
                Text(
                    if (c.uploadStatus == UploadStatus.UPLOADED) "Uploaded ✓" else "On Phone",
                    style = MaterialTheme.typography.labelMedium.copy(fontSize = 11.sp),
                    color = if (c.uploadStatus == UploadStatus.UPLOADED) GaiaColors.EdEmerald else GaiaColors.EdAmber,
                    maxLines = 1
                )
            }
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = 6.dp, bottom = 24.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Button(
                onClick = onExportCsv,
                colors = ButtonDefaults.buttonColors(containerColor = GaiaColors.EdEmerald),
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                modifier = Modifier
                    .weight(1f)
                    .height(48.dp)
            ) {
                Text("Export CSV", fontSize = 13.sp, maxLines = 1)
            }
            OutlinedButton(
                onClick = onPullRawLogs,
                border = BorderStroke(1.dp, GaiaColors.EdCerulean),
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                modifier = Modifier
                    .weight(1f)
                    .height(48.dp)
            ) {
                Text("Pull Raw (L0)", color = GaiaColors.EdCerulean, fontSize = 13.sp, maxLines = 1)
            }
        }
    }
}

@Composable
private fun FluxSparklineCanvas(frames: List<GaiaExtendedFrameV1>) {
    Canvas(modifier = Modifier.fillMaxSize().padding(14.dp)) {
        val co2Vals = frames.map { it.fco2LinUmolM2S }
        val ch4Vals = frames.map { it.fch4TotalMgcM2D }
        val co2Min = co2Vals.minOrNull() ?: 0.0
        val co2Max = (co2Vals.maxOrNull() ?: 1.0).coerceAtLeast(co2Min + 0.5)
        val ch4Max = (ch4Vals.maxOrNull() ?: 1.0).coerceAtLeast(1.0)
        val dx = if (frames.size > 1) size.width / (frames.size - 1) else size.width

        val co2Path = Path()
        val ch4Path = Path()
        frames.forEachIndexed { idx, f ->
            val x = idx * dx
            val yCo2 = size.height * (1f - ((f.fco2LinUmolM2S - co2Min) / (co2Max - co2Min)).toFloat())
            val yCh4 = size.height * (1f - (f.fch4TotalMgcM2D / ch4Max).toFloat().coerceIn(0f, 1f))
            if (idx == 0) {
                co2Path.moveTo(x, yCo2)
                ch4Path.moveTo(x, yCh4)
            } else {
                co2Path.lineTo(x, yCo2)
                ch4Path.lineTo(x, yCh4)
            }
            if (f.ch4Grade == QaGrade.EBULLITION_EVENT) {
                drawCircle(color = GaiaColors.EdAmber, radius = 6f, center = Offset(x, yCh4))
            }
        }
        drawPath(co2Path, color = GaiaColors.EdEmerald, style = Stroke(width = 4f))
        drawPath(ch4Path, color = GaiaColors.EdCerulean, style = Stroke(width = 3f))
    }
}
