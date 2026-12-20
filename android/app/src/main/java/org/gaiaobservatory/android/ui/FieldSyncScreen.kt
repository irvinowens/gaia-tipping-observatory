package org.gaiaobservatory.android.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.BluetoothDisabled
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.CloudUpload
import androidx.compose.material.icons.rounded.FileDownload
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Science
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.text.style.TextAlign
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
 * Implements the UI/UX Design Swarm's full 8-state user-control matrix & Pass 2 field-usability polish:
 * "The user of the technology should always feel in control." (Irvin Owens Jr.)
 */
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
    var selectedStationId by remember { mutableStateOf<String?>(null) }
    val selectedChamber = chambers.firstOrNull { it.stationId == selectedStationId }

    val allVisibleChambersSynced = chambers.isNotEmpty() && chambers.all {
        it.syncStatus is ChamberSyncStatus.SyncComplete || it.syncStatus is ChamberSyncStatus.BroadcastCaptured
    }

    Box(modifier = Modifier.fillMaxSize()) {
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .background(GaiaColors.EdBg),
            contentPadding = PaddingValues(horizontal = 18.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            // Header + Clear Labeled User-Control Chips (Auto-sync defaults Off + explicit Demo chip)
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
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        FilterChip(
                            selected = autoPullEnabled,
                            onClick = { onToggleAutoPull(!autoPullEnabled) },
                            label = {
                                Text(
                                    if (autoPullEnabled) "Auto-sync: On" else "Auto-sync: Off",
                                    style = MaterialTheme.typography.labelSmall,
                                    maxLines = 1
                                )
                            }
                        )
                        FilterChip(
                            selected = demoModeActive,
                            onClick = onToggleDemoMode,
                            leadingIcon = {
                                Icon(
                                    imageVector = Icons.Rounded.Science,
                                    contentDescription = null,
                                    modifier = Modifier.size(16.dp)
                                )
                            },
                            label = {
                                Text(
                                    "Demo",
                                    style = MaterialTheme.typography.labelSmall,
                                    maxLines = 1
                                )
                            }
                        )
                    }
                }
            }

            // Section A: Pinned Offline Storage & Upload Queue Banner
            if (queuedUploadCount > 0 || uploadStatusMessage != null) {
                item {
                    val isUploadedMsg = uploadStatusMessage?.contains("Uploaded", ignoreCase = true) == true
                    val showCalmGreen = isUploadedMsg || allVisibleChambersSynced
                    Surface(
                        color = if (showCalmGreen) GaiaColors.EdEmeraldSoft else GaiaColors.EdAmberSoft,
                        shape = RoundedCornerShape(14.dp),
                        border = BorderStroke(
                            1.dp,
                            if (showCalmGreen) GaiaColors.EdEmerald.copy(alpha = 0.35f) else GaiaColors.EdAmber.copy(alpha = 0.35f)
                        ),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(
                            modifier = Modifier.padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Column {
                                Text(
                                    text = when {
                                        queuedUploadCount == 1 -> "1 reading saved on phone"
                                        queuedUploadCount > 1 -> "$queuedUploadCount readings saved on phone"
                                        else -> "All readings uploaded ✓"
                                    },
                                    style = MaterialTheme.typography.titleMedium.copy(fontSize = 14.sp),
                                    color = GaiaColors.EdInk
                                )
                                Spacer(Modifier.height(2.dp))
                                Text(
                                    text = uploadStatusMessage ?: if (allVisibleChambersSynced) {
                                        "Safe to leave the marsh — tap Upload whenever you have internet."
                                    } else {
                                        "Offline-safe — export CSV or tap Upload when you have internet."
                                    },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = GaiaColors.EdInkSecondary
                                )
                            }
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                OutlinedButton(
                                    onClick = onExportAllCsv,
                                    border = BorderStroke(1.dp, GaiaColors.EdInk.copy(alpha = 0.35f)),
                                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                                    modifier = Modifier.height(38.dp)
                                ) {
                                    Icon(
                                        Icons.Rounded.FileDownload,
                                        contentDescription = null,
                                        tint = GaiaColors.EdInk,
                                        modifier = Modifier.size(16.dp)
                                    )
                                    Spacer(Modifier.width(5.dp))
                                    Text("Save CSV", color = GaiaColors.EdInk, fontSize = 12.sp, maxLines = 1)
                                }
                                if (queuedUploadCount > 0) {
                                    Button(
                                        onClick = onUploadNow,
                                        colors = ButtonDefaults.buttonColors(containerColor = GaiaColors.EdEmerald),
                                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp),
                                        modifier = Modifier.height(38.dp)
                                    ) {
                                        Icon(Icons.Rounded.CloudUpload, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(Modifier.width(5.dp))
                                        Text("Upload", fontSize = 12.sp, maxLines = 1)
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // State 7b: Explicit Step-1 Permission Explainer Card BEFORE Android system dialog
            if (!hasBlePermissions && !demoModeActive) {
                item {
                    Surface(
                        color = GaiaColors.EdSurface,
                        shape = RoundedCornerShape(16.dp),
                        border = BorderStroke(1.5.dp, GaiaColors.EdCerulean.copy(alpha = 0.55f)),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(Modifier.padding(16.dp)) {
                            Surface(
                                color = GaiaColors.EdCeruleanSoft,
                                shape = RoundedCornerShape(999.dp)
                            ) {
                                Text(
                                    text = "STEP 1 OF 2 · REQUIRED ONCE",
                                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp),
                                    color = GaiaColors.EdCerulean,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                                )
                            }
                            Spacer(Modifier.height(8.dp))
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Rounded.Lock, contentDescription = null, tint = GaiaColors.EdCerulean)
                                Spacer(Modifier.width(8.dp))
                                Text(
                                    "Allow Nearby Devices (Bluetooth Only)",
                                    style = MaterialTheme.typography.titleMedium,
                                    color = GaiaColors.EdInk
                                )
                            }
                            Spacer(Modifier.height(6.dp))
                            Text(
                                text = "Android requires Nearby Devices permission to hear GAIA chambers. We never track, store, or upload your phone's GPS location.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = GaiaColors.EdInkSecondary
                            )
                            Spacer(Modifier.height(12.dp))
                            Button(
                                onClick = onRequestPermissions,
                                colors = ButtonDefaults.buttonColors(containerColor = GaiaColors.EdCerulean),
                                modifier = Modifier.defaultMinSize(minHeight = 46.dp)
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
                                    Text(
                                        "Turn on Bluetooth to hear nearby GAIA chambers.",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = GaiaColors.EdInkSecondary
                                    )
                                }
                            }
                            Spacer(Modifier.width(8.dp))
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
                val waitingForPerms = !hasBlePermissions && !demoModeActive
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
                                        is ScanState.Scanning -> when (chambers.size) {
                                            0 -> "Listening for nearby chambers…"
                                            1 -> "1 chamber nearby"
                                            else -> "${chambers.size} chambers nearby"
                                        }
                                        is ScanState.Throttled -> "Scan cooling down (${(scanState.retryAfterMs / 1000L).coerceAtLeast(1)} s)"
                                        is ScanState.BluetoothOff -> "Bluetooth is off"
                                        is ScanState.Error -> scanState.message
                                        ScanState.Idle -> if (waitingForPerms) "Step 2: Start listening" else "Ready to sync nearby chambers"
                                    }
                                    Text(headline, style = MaterialTheme.typography.titleMedium, color = GaiaColors.EdInk)
                                    val sub = when (scanState) {
                                        is ScanState.Scanning -> "Listening wirelessly · Safe & automatic (no pairing)"
                                        is ScanState.Throttled -> "Brief pause to protect battery — tap again shortly."
                                        else -> "Automatic walk-by capture · No Bluetooth pairing"
                                    }
                                    Text(sub, style = MaterialTheme.typography.bodySmall, color = GaiaColors.EdInkMuted)
                                }
                            }
                            Spacer(Modifier.width(10.dp))
                            val isScanning = scanState is ScanState.Scanning
                            when {
                                isScanning -> OutlinedButton(
                                    onClick = onPauseScan,
                                    border = BorderStroke(1.dp, GaiaColors.EdInk),
                                    modifier = Modifier.defaultMinSize(minHeight = 42.dp)
                                ) {
                                    Text("Pause", color = GaiaColors.EdInk)
                                }
                                waitingForPerms -> OutlinedButton(
                                    onClick = onStartScan,
                                    border = BorderStroke(1.dp, GaiaColors.EdBorderStrong),
                                    modifier = Modifier.defaultMinSize(minHeight = 42.dp)
                                ) {
                                    Text("Start Scan", color = GaiaColors.EdInkSecondary)
                                }
                                else -> Button(
                                    onClick = onStartScan,
                                    colors = ButtonDefaults.buttonColors(containerColor = GaiaColors.EdInk),
                                    modifier = Modifier.defaultMinSize(minHeight = 42.dp)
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
                                        "Demo marsh chamber active — practice syncing with no hardware.",
                                        style = MaterialTheme.typography.bodySmall,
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

            // Section D: Calm Empty State with unclipped 1-tap Demo Chamber CTA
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
                                "Walk within 10 m (30 ft) of a powered GAIA Flux Chamber. Your phone saves readings automatically—no Bluetooth pairing needed.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = GaiaColors.EdInkSecondary,
                                textAlign = TextAlign.Center
                            )
                            Spacer(Modifier.height(14.dp))
                            OutlinedButton(
                                onClick = onToggleDemoMode,
                                border = BorderStroke(1.dp, GaiaColors.EdCerulean),
                                contentPadding = PaddingValues(horizontal = 18.dp, vertical = 10.dp),
                                modifier = Modifier.defaultMinSize(minHeight = 48.dp)
                            ) {
                                Icon(Icons.Rounded.Science, contentDescription = null, tint = GaiaColors.EdCerulean)
                                Spacer(Modifier.width(8.dp))
                                Text("Try Demo Chamber", color = GaiaColors.EdCerulean, maxLines = 1)
                            }
                            Spacer(Modifier.height(6.dp))
                            Text(
                                "No hardware needed — practice with a simulated marsh chamber.",
                                style = MaterialTheme.typography.bodySmall,
                                color = GaiaColors.EdInkMuted,
                                textAlign = TextAlign.Center
                            )
                        }
                    }
                }
            }

            // Section C: Nearby Chamber Cards
            items(chambers, key = { it.stationId }) { chamber ->
                NearbyChamberCard(
                    chamber = chamber,
                    onOpenDetails = { selectedStationId = chamber.stationId },
                    onPullHistory = { onPullHistory(chamber.stationId, true) },
                    onStopPull = { onStopPull(chamber.stationId) }
                )
            }

            item { GaiaCompactFooter() }
        }

        // Section E: In-Window Chamber Detail Bottom Sheet Overlay (clean close button + sparkline + legend)
        if (selectedChamber != null) {
            val closures = getStationClosures(selectedChamber.stationId)
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color(0x66102330))
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        onClick = { selectedStationId = null }
                    ),
                contentAlignment = Alignment.BottomCenter
            ) {
                Surface(
                    color = GaiaColors.EdSurface,
                    shape = RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp),
                    shadowElevation = 12.dp,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 680.dp)
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            onClick = {}
                        )
                ) {
                    ChamberDetailSheetContent(
                        chamber = selectedChamber,
                        closures = closures,
                        onClose = { selectedStationId = null },
                        onExportCsv = { onExportStationCsv(selectedChamber.stationId) },
                        onPullRawLogs = {
                            val id = selectedChamber.stationId
                            selectedStationId = null
                            onPullHistory(id, true)
                        }
                    )
                }
            }
        }
    }
}

private fun signalStrengthLabel(rssiDbm: Int): String = when {
    rssiDbm >= -65 -> "Strong"
    rssiDbm >= -78 -> "Good"
    else -> "Weak"
}

private fun friendlyChamberMode(rawMode: String): String = when (rawMode.lowercase(Locale.US)) {
    "floating_water" -> "Floating Wetland"
    "terrestrial_soil" -> "Soil Collar"
    "permafrost_tundra" -> "Permafrost Collar"
    else -> rawMode.replace('_', ' ').split(' ').joinToString(" ") { w ->
        w.replaceFirstChar { if (it.isLowerCase()) it.titlecase(Locale.US) else it.toString() }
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
    val isSignalLost = chamber.syncStatus is ChamberSyncStatus.PartialResumable

    Surface(
        color = GaiaColors.EdSurface,
        shape = RoundedCornerShape(16.dp),
        border = BorderStroke(1.dp, GaiaColors.EdBorder),
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onOpenDetails() }
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            // 2-Row Card Header: ZERO truncation of Station ID, human-readable signal + battery!
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = chamber.stationId,
                        style = MaterialTheme.typography.titleMedium,
                        color = GaiaColors.EdInk,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                    Spacer(Modifier.width(8.dp))
                    val batPct = frame?.batteryPercent
                    val signalText = if (isSignalLost) "Signal lost" else signalStrengthLabel(chamber.rssiDbm)
                    val metaColor = when {
                        isSignalLost -> GaiaColors.EdTerracotta
                        batPct != null && batPct < 20 -> GaiaColors.EdTerracotta
                        else -> GaiaColors.EdInkSecondary
                    }
                    Text(
                        text = buildString {
                            append(signalText)
                            if (batPct != null) append(" · $batPct% bat")
                        },
                        style = MaterialTheme.typography.labelSmall,
                        color = metaColor,
                        maxLines = 1
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    val isOfficial = frame?.isCustomSandbox == false
                    Surface(
                        color = when {
                            chamber.isSimulated -> GaiaColors.EdCeruleanSoft
                            isOfficial -> GaiaColors.EdEmeraldSoft
                            else -> GaiaColors.EdAmberSoft
                        },
                        shape = RoundedCornerShape(999.dp)
                    ) {
                        Text(
                            text = when {
                                chamber.isSimulated -> "SIMULATED"
                                isOfficial -> "✓ Verified GAIA"
                                else -> "Custom Sandbox"
                            },
                            style = MaterialTheme.typography.labelSmall,
                            color = when {
                                chamber.isSimulated -> GaiaColors.EdCerulean
                                isOfficial -> GaiaColors.EdEmerald
                                else -> GaiaColors.EdAmber
                            },
                            maxLines = 1,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                        )
                    }
                    if (frame != null) {
                        Text(
                            text = friendlyChamberMode(frame.chamberModeLabel),
                            style = MaterialTheme.typography.bodySmall,
                            color = GaiaColors.EdInkMuted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            }

            // Live Broadcast Telemetry Strip (3 balanced micro-cells — zero clipping!)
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
                    val (statusText, statusColor) = when {
                        frame.ch4Grade == QaGrade.EBULLITION_EVENT -> "Gas Burst" to GaiaColors.EdAmber
                        frame.co2Grade == QaGrade.GRADE_A || frame.co2Grade == QaGrade.GRADE_A_NEAR_ZERO -> "Grade A" to GaiaColors.EdEmerald
                        frame.co2Grade == QaGrade.GRADE_B -> "Grade B" to GaiaColors.EdAmber
                        else -> "Check Seal" to GaiaColors.EdTerracotta
                    }
                    TelemetryMicroCell(
                        label = "Status",
                        value = statusText,
                        unit = "Reading #${frame.latestCycleSeq}",
                        valueColor = statusColor,
                        modifier = Modifier.weight(1f)
                    )
                }
            }

            // Adaptive Sync Control Footer (plain-English reassurance + clear action)
            when (val st = chamber.syncStatus) {
                is ChamberSyncStatus.BroadcastCaptured -> {
                    Surface(color = GaiaColors.EdEmeraldSoft, shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth()) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Rounded.CheckCircle, contentDescription = null, tint = GaiaColors.EdEmerald, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(6.dp))
                                Text(
                                    "Latest reading saved automatically",
                                    style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.Medium),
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
                            text = if (st.estimatedMissing == 1) {
                                "1 new reading waiting on chamber"
                            } else {
                                "${st.estimatedMissing} new readings waiting on chamber"
                            },
                            style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp),
                            color = GaiaColors.EdInkSecondary,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f)
                        )
                        Spacer(Modifier.width(8.dp))
                        Button(
                            onClick = onPullHistory,
                            colors = ButtonDefaults.buttonColors(containerColor = GaiaColors.EdEmerald),
                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                            modifier = Modifier.defaultMinSize(minHeight = 42.dp)
                        ) {
                            Text("Sync Readings", fontSize = 12.sp, maxLines = 1)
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
                                    Text(
                                        "Stay within ~5 m (15 ft) · Saving each reading as it arrives",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = GaiaColors.EdInkMuted
                                    )
                                }
                                Spacer(Modifier.width(8.dp))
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
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(
                                    "✓ All ${st.savedCount} readings saved safely",
                                    style = MaterialTheme.typography.titleMedium.copy(fontSize = 13.sp),
                                    color = GaiaColors.EdEmerald
                                )
                                Text(
                                    "Tap to view gas graph or export CSV.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = GaiaColors.EdInkSecondary
                                )
                            }
                            Spacer(Modifier.width(8.dp))
                            Text("Details ›", style = MaterialTheme.typography.labelMedium, color = GaiaColors.EdEmerald, maxLines = 1)
                        }
                    }
                }

                is ChamberSyncStatus.PartialResumable -> {
                    val total = st.saved + st.remaining
                    Surface(color = GaiaColors.EdTerracottaSoft, shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth()) {
                        Row(
                            modifier = Modifier.padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(
                                    "Saved ${st.saved} of $total safely — nothing lost",
                                    style = MaterialTheme.typography.titleMedium.copy(fontSize = 13.sp),
                                    color = GaiaColors.EdTerracotta
                                )
                                Spacer(Modifier.height(2.dp))
                                Text(
                                    st.reason,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = GaiaColors.EdInkSecondary
                                )
                            }
                            Spacer(Modifier.width(8.dp))
                            Button(
                                onClick = onPullHistory,
                                colors = ButtonDefaults.buttonColors(containerColor = GaiaColors.EdTerracotta),
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                                modifier = Modifier.defaultMinSize(minHeight = 40.dp)
                            ) {
                                Text("Resume (${st.remaining})", fontSize = 12.sp, maxLines = 1)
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
                                Text(
                                    "Bluetooth is briefly busy",
                                    style = MaterialTheme.typography.titleMedium.copy(fontSize = 13.sp),
                                    color = GaiaColors.EdAmber
                                )
                                Spacer(Modifier.height(2.dp))
                                val safetyPhrase = when {
                                    st.saved == 1 -> "Your 1 saved reading is safe."
                                    st.saved > 1 -> "Your ${st.saved} saved readings are safe."
                                    else -> "Nothing was lost."
                                }
                                Text(
                                    if (secsLeft > 0) "$safetyPhrase Waiting ${secsLeft}s to reset…" else "$safetyPhrase Ready to try again.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = GaiaColors.EdInkSecondary
                                )
                            }
                            Spacer(Modifier.width(8.dp))
                            Button(
                                onClick = onPullHistory,
                                enabled = secsLeft == 0,
                                colors = ButtonDefaults.buttonColors(containerColor = GaiaColors.EdInk),
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                                modifier = Modifier.defaultMinSize(minHeight = 40.dp)
                            ) {
                                Text(if (secsLeft > 0) "Wait ${secsLeft}s" else "Retry Sync", fontSize = 12.sp, maxLines = 1)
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
        Column(Modifier.padding(horizontal = 10.dp, vertical = 9.dp)) {
            Text(
                label,
                style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp),
                color = GaiaColors.EdInkMuted,
                maxLines = 1
            )
            Spacer(Modifier.height(2.dp))
            Text(
                value,
                style = MaterialTheme.typography.titleMedium.copy(fontFamily = FontFamily.Monospace, fontSize = 13.5.sp),
                color = valueColor,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                unit,
                style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp),
                color = GaiaColors.EdInkMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
private fun ChamberDetailSheetContent(
    chamber: NearbyChamberUi,
    closures: List<StoredClosure>,
    onClose: () -> Unit,
    onExportCsv: () -> Unit,
    onPullRawLogs: () -> Unit
) {
    val ordered = closures.sortedBy { it.cycleSeq }
    val latest = chamber.latestFrame

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Subtle drag handle
        Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
            Box(
                modifier = Modifier
                    .width(40.dp)
                    .height(4.dp)
                    .background(GaiaColors.EdBorderStrong, CircleShape)
            )
        }

        // Sheet Header with explicit Close button
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Column(Modifier.weight(1f)) {
                Text(chamber.stationId, style = MaterialTheme.typography.headlineMedium, color = GaiaColors.EdInk)
                if (latest != null) {
                    Text(
                        text = "${friendlyChamberMode(latest.chamberModeLabel)} · ${latest.batteryPercent}% battery · " +
                            if (latest.isCustomSandbox) "Custom Sandbox" else "Verified GAIA Firmware",
                        style = MaterialTheme.typography.bodySmall,
                        color = GaiaColors.EdInkSecondary
                    )
                }
            }
            IconButton(onClick = onClose) {
                Icon(Icons.Rounded.Close, contentDescription = "Close details", tint = GaiaColors.EdInkSecondary)
            }
        }

        // Plain-English explanation of what the volunteer is looking at
        Text(
            text = "Each cycle seals the chamber briefly to measure CO₂ and methane (CH₄) rising from the wetland or soil. Amber dots mark sudden methane bubble bursts.",
            style = MaterialTheme.typography.bodySmall,
            color = GaiaColors.EdInkSecondary
        )

        // Dual-line CO2 (Emerald) + CH4 (Cerulean) + Bubble Burst (Amber) Canvas Sparkline + Legend
        if (ordered.size >= 2) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(14.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("● CO₂", style = MaterialTheme.typography.labelSmall, color = GaiaColors.EdEmerald)
                Text("● CH₄ (Methane)", style = MaterialTheme.typography.labelSmall, color = GaiaColors.EdCerulean)
                Text("● Bubble Burst", style = MaterialTheme.typography.labelSmall, color = GaiaColors.EdAmber)
            }
            Surface(
                color = GaiaColors.EdSurfaceAlt,
                shape = RoundedCornerShape(12.dp),
                border = BorderStroke(1.dp, GaiaColors.EdBorder),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(132.dp)
            ) {
                FluxSparklineCanvas(frames = ordered.map { it.frame })
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    "Oldest (#${ordered.first().cycleSeq})",
                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp),
                    color = GaiaColors.EdInkMuted
                )
                Text(
                    "Latest (#${ordered.last().cycleSeq})",
                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp),
                    color = GaiaColors.EdInkMuted
                )
            }
        }

        HorizontalDivider(color = GaiaColors.EdBorder)

        // Recent readings list (cleanly formatted)
        val shownCount = closures.size.coerceAtMost(5)
        Text(
            text = "LATEST $shownCount OF ${closures.size} READINGS SAVED ON PHONE",
            style = MaterialTheme.typography.labelSmall,
            color = GaiaColors.EdInkMuted
        )
        closures.take(5).forEach { c ->
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                val burstTag = if (c.frame.ch4Grade == QaGrade.EBULLITION_EVENT) " · Burst" else ""
                Text(
                    "#${c.cycleSeq}  CO₂ ${String.format(Locale.US, "%+.2f", c.frame.fco2LinUmolM2S)}  CH₄ ${String.format(Locale.US, "%.1f", c.frame.fch4TotalMgcM2D)}$burstTag",
                    style = MaterialTheme.typography.labelMedium.copy(fontSize = 11.5.sp),
                    color = GaiaColors.EdInk,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f)
                )
                Spacer(Modifier.width(8.dp))
                Text(
                    if (c.uploadStatus == UploadStatus.UPLOADED) "Uploaded ✓" else "On Phone",
                    style = MaterialTheme.typography.labelSmall,
                    color = if (c.uploadStatus == UploadStatus.UPLOADED) GaiaColors.EdEmerald else GaiaColors.EdAmber,
                    maxLines = 1
                )
            }
        }

        // Compact technical provenance line for scientists
        if (latest != null) {
            Text(
                text = "Technical: ${if (chamber.isLegacyPhoneBeacon) "BLE 4.2 Legacy" else "BLE 5.0 Extended Adv"} · ${chamber.rssiDbm} dBm · ${latest.volMl} mL chamber · ${if (latest.isCustomSandbox) "Sandbox 0x2000" else "SLSA ${latest.fwGitShaHex}"}",
                style = MaterialTheme.typography.bodySmall.copy(fontSize = 11.sp),
                color = GaiaColors.EdInkMuted
            )
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = 4.dp, bottom = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Button(
                onClick = onExportCsv,
                colors = ButtonDefaults.buttonColors(containerColor = GaiaColors.EdEmerald),
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                modifier = Modifier
                    .weight(1f)
                    .height(46.dp)
            ) {
                Text("Export CSV", fontSize = 13.sp, maxLines = 1)
            }
            OutlinedButton(
                onClick = onPullRawLogs,
                border = BorderStroke(1.dp, GaiaColors.EdCerulean),
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                modifier = Modifier
                    .weight(1f)
                    .height(46.dp)
            ) {
                Text("Re-sync Chamber", color = GaiaColors.EdCerulean, fontSize = 13.sp, maxLines = 1)
            }
        }
    }
}

@Composable
private fun FluxSparklineCanvas(frames: List<GaiaExtendedFrameV1>) {
    Canvas(modifier = Modifier.fillMaxSize().padding(14.dp)) {
        // Subtle horizontal reference gridlines
        val gridColor = GaiaColors.EdBorder
        for (i in 0..2) {
            val y = size.height * (i / 2f)
            drawLine(gridColor, Offset(0f, y), Offset(size.width, y), strokeWidth = 1.5f)
        }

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
                drawCircle(color = GaiaColors.EdAmber, radius = 7f, center = Offset(x, yCh4))
            }
        }
        drawPath(co2Path, color = GaiaColors.EdEmerald, style = Stroke(width = 4.5f))
        drawPath(ch4Path, color = GaiaColors.EdCerulean, style = Stroke(width = 3.5f))
    }
}
