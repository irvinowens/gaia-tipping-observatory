package org.gaiaobservatory.android

import android.bluetooth.BluetoothAdapter
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.MenuBook
import androidx.compose.material.icons.rounded.Explore
import androidx.compose.material.icons.rounded.Public
import androidx.compose.material.icons.rounded.Sensors
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.core.content.FileProvider
import kotlinx.coroutines.launch
import org.gaiaobservatory.android.ble.mock.MockChamberScenarios
import org.gaiaobservatory.android.ble.protocol.GaiaCsvExporter
import org.gaiaobservatory.android.ble.sync.ChamberSyncStatus
import org.gaiaobservatory.android.data.BlePermissionManager
import org.gaiaobservatory.android.ui.FieldSyncScreen
import org.gaiaobservatory.android.ui.ObservatoryDispatchScreen
import org.gaiaobservatory.android.ui.OrbitalGlobeWebViewScreen
import org.gaiaobservatory.android.ui.PapersAndDocsScreen
import org.gaiaobservatory.android.ui.theme.GaiaColors
import org.gaiaobservatory.android.ui.theme.GaiaObservatoryTheme
import java.io.File

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val app = application as GaiaApp

        setContent {
            GaiaMainShell(app = app, activity = this)
        }
    }

    fun shareCsvFile(filename: String, csvContent: String) {
        val dir = File(cacheDir, "exports").apply { mkdirs() }
        val file = File(dir, filename)
        file.writeText(csvContent, Charsets.UTF_8)
        val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", file)
        val shareIntent = Intent(Intent.ACTION_SEND).apply {
            type = "text/csv"
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_SUBJECT, "GAIA Open Flux Chamber COSORE Export")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        startActivity(Intent.createChooser(shareIntent, "Export COSORE Flux CSV"))
    }
}

@Composable
private fun GaiaMainShell(app: GaiaApp, activity: MainActivity) {
    var selectedTab by remember { mutableIntStateOf(0) }
    val orbitalNight = selectedTab == 1
    val scope = rememberCoroutineScope()

    val scanState by app.scannerController.scanState.collectAsState()
    val chambersMap by app.coordinator.chambers.collectAsState()
    val queuedCount by app.coordinator.queuedUploadCount.collectAsState()

    var hasPerms by remember { mutableStateOf(BlePermissionManager.hasBlePermissions(activity)) }
    var autoPull by remember { mutableStateOf(false) } // Defaults OFF: user always in control!
    var demoMode by remember { mutableStateOf(false) }
    var uploadMsg by remember { mutableStateOf<String?>(null) }

    val permLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) {
        hasPerms = BlePermissionManager.hasBlePermissions(activity)
        if (hasPerms) app.scannerController.startScanning()
    }

    val btEnableLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { /* BluetoothStateMonitor updates state cleanly */ }

    // Collect live BLE advertisements into Tier 3 FieldSyncCoordinator
    LaunchedEffect(Unit) {
        app.scannerController.advertisements.collect { adv ->
            app.coordinator.onAdvertisementObserved(adv, isSimulated = false)
            if (autoPull) {
                val target = app.coordinator.chambers.value.values.firstOrNull {
                    it.address == adv.address && it.syncStatus is ChamberSyncStatus.HistoryWaiting
                }
                if (target != null) {
                    scope.launch { app.coordinator.pullHistoryReadOnly(target.stationId, includeLevel0Raw = true) }
                }
            }
        }
    }

    GaiaObservatoryTheme(orbitalNight = orbitalNight) {
        val navBg by animateColorAsState(
            targetValue = if (orbitalNight) GaiaColors.OrbPanel else GaiaColors.EdSurface,
            animationSpec = tween(220),
            label = "navBg"
        )
        val navSelected by animateColorAsState(
            targetValue = if (orbitalNight) GaiaColors.OrbAccent else GaiaColors.EdEmerald,
            animationSpec = tween(220),
            label = "navSel"
        )
        val navUnselected by animateColorAsState(
            targetValue = if (orbitalNight) GaiaColors.OrbTextSecondary else GaiaColors.EdInkMuted,
            animationSpec = tween(220),
            label = "navUnsel"
        )

        Scaffold(
            containerColor = if (orbitalNight) GaiaColors.OrbBg else GaiaColors.EdBg,
            bottomBar = {
                NavigationBar(containerColor = navBg) {
                    val itemColors = NavigationBarItemDefaults.colors(
                        selectedIconColor = navSelected,
                        selectedTextColor = navSelected,
                        unselectedIconColor = navUnselected,
                        unselectedTextColor = navUnselected,
                        indicatorColor = if (orbitalNight) Color(0xFF14223A) else GaiaColors.EdEmeraldSoft
                    )
                    NavigationBarItem(
                        selected = selectedTab == 0,
                        onClick = { selectedTab = 0 },
                        icon = { Icon(Icons.Rounded.Explore, contentDescription = "Home") },
                        label = {
                            Text(
                                "Home",
                                style = MaterialTheme.typography.labelSmall,
                                maxLines = 1,
                                softWrap = false,
                                overflow = TextOverflow.Ellipsis
                            )
                        },
                        colors = itemColors
                    )
                    NavigationBarItem(
                        selected = selectedTab == 1,
                        onClick = { selectedTab = 1 },
                        icon = { Icon(Icons.Rounded.Public, contentDescription = "3D Globe") },
                        label = {
                            Text(
                                "3D Globe",
                                style = MaterialTheme.typography.labelSmall,
                                maxLines = 1,
                                softWrap = false,
                                overflow = TextOverflow.Ellipsis
                            )
                        },
                        colors = itemColors
                    )
                    NavigationBarItem(
                        selected = selectedTab == 2,
                        onClick = {
                            hasPerms = BlePermissionManager.hasBlePermissions(activity)
                            selectedTab = 2
                        },
                        icon = {
                            BadgedBox(badge = {
                                if (queuedCount > 0) {
                                    Badge(containerColor = GaiaColors.EdEmerald, contentColor = Color.White) {
                                        Text(queuedCount.coerceAtMost(99).toString())
                                    }
                                }
                            }) {
                                Icon(Icons.Rounded.Sensors, contentDescription = "Field Sync")
                            }
                        },
                        label = {
                            Text(
                                "Field Sync",
                                style = MaterialTheme.typography.labelSmall,
                                maxLines = 1,
                                softWrap = false,
                                overflow = TextOverflow.Ellipsis
                            )
                        },
                        colors = itemColors
                    )
                    NavigationBarItem(
                        selected = selectedTab == 3,
                        onClick = { selectedTab = 3 },
                        icon = { Icon(Icons.AutoMirrored.Rounded.MenuBook, contentDescription = "Papers & Docs") },
                        label = {
                            Text(
                                "Papers",
                                style = MaterialTheme.typography.labelSmall,
                                maxLines = 1,
                                softWrap = false,
                                overflow = TextOverflow.Ellipsis
                            )
                        },
                        colors = itemColors
                    )
                }
            }
        ) { innerPadding ->
            Box(Modifier.padding(innerPadding)) {
                when (selectedTab) {
                    0 -> ObservatoryDispatchScreen(
                        queuedClosures = queuedCount,
                        onJumpToFieldSync = {
                            hasPerms = BlePermissionManager.hasBlePermissions(activity)
                            selectedTab = 2
                        },
                        onJumpToGlobe = { selectedTab = 1 }
                    )
                    1 -> OrbitalGlobeWebViewScreen()
                    2 -> FieldSyncScreen(
                        scanState = scanState,
                        hasBlePermissions = hasPerms,
                        chambers = chambersMap.values.sortedByDescending { it.lastSeenMs },
                        queuedUploadCount = queuedCount,
                        uploadStatusMessage = uploadMsg,
                        autoPullEnabled = autoPull,
                        demoModeActive = demoMode,
                        onToggleAutoPull = { autoPull = it },
                        onToggleDemoMode = {
                            demoMode = !demoMode
                            if (demoMode) {
                                val (adv, mockTransport) = MockChamberScenarios.createDemoMarshChamber()
                                app.mockTransports[adv.address] = mockTransport
                                app.coordinator.onAdvertisementObserved(adv, isSimulated = true)
                            } else {
                                app.mockTransports.clear()
                                app.coordinator.clearSimulatedChambers()
                            }
                        },
                        onRequestPermissions = {
                            permLauncher.launch(BlePermissionManager.requiredScanPermissions())
                        },
                        onEnableBluetoothIntent = {
                            runCatching {
                                btEnableLauncher.launch(Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE))
                            }
                        },
                        onStartScan = {
                            val grantedNow = BlePermissionManager.hasBlePermissions(activity)
                            hasPerms = grantedNow
                            if (grantedNow) app.scannerController.startScanning()
                            else permLauncher.launch(BlePermissionManager.requiredScanPermissions())
                        },
                        onPauseScan = { app.scannerController.stopScanning() },
                        onPullHistory = { stationId, includeL0 ->
                            scope.launch { app.coordinator.pullHistoryReadOnly(stationId, includeL0) }
                        },
                        onStopPull = { stationId -> app.coordinator.stopActivePull(stationId) },
                        onUploadNow = {
                            scope.launch {
                                val res = app.uploadQueueManager.flushPending { list ->
                                    GaiaCsvExporter.exportCosoreCsv(list.map { it.frame to it.transport })
                                }
                                app.coordinator.refreshPendingCount()
                                uploadMsg = res.lastError ?: "Uploaded ${res.uploadedCount} closures to open archive ✓"
                            }
                        },
                        onExportAllCsv = {
                            val all = app.store.getAllClosures()
                            if (all.isNotEmpty()) {
                                val csv = GaiaCsvExporter.exportCosoreCsv(all.map { it.frame to it.transport })
                                activity.shareCsvFile("gaia_cosore_all_chambers.csv", csv)
                            }
                        },
                        onExportStationCsv = { stationId ->
                            val rows = app.store.getClosuresForStation(stationId)
                            if (rows.isNotEmpty()) {
                                val csv = GaiaCsvExporter.exportCosoreCsv(rows.map { it.frame to it.transport }, siteLabel = stationId)
                                activity.shareCsvFile("${stationId.lowercase()}_cosore.csv", csv)
                            }
                        },
                        getStationClosures = { stationId -> app.store.getClosuresForStation(stationId) }
                    )
                    3 -> PapersAndDocsScreen()
                }
            }
        }
    }
}
