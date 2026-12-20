# Headless AOSP (Zero Play Services) UI Testing & Native-Skia Screenshot Guide

## 1. Why Robolectric 4.14+ `GraphicsMode.NATIVE` Beats QEMU on Cloud Pods

Before attempting to boot a full Android Emulator AVD on a remote Linux container/VM, check hardware virtualization:

```bash
test -e /dev/kvm && echo "KVM_AVAILABLE" || echo "NO_KVM"
```

When `/dev/kvm` is absent:
- Android Emulator refuses ARM64 AVDs on x86_64 hosts (`Avd's CPU Architecture 'arm64' is not supported by the QEMU2 emulator on x86_64 host`).
- Software-emulated x86_64 (`ANDROID_I_WANT_MY_TCG=yes`) frequently trips AOSP 13 `Watchdog` / `WifiHandlerThread` timeouts before `PackageManager` stabilizes.

**Solution:** Use **Robolectric 4.14+** with **`@GraphicsMode(GraphicsMode.Mode.NATIVE)`** and **`@Config(sdk = [33], qualifiers = "w393dp-h851dp-xxhdpi")`** + Jetpack Compose `createAndroidComposeRule<MainActivity>()`:
- Runs Google's **real AOSP 13 framework** (zero Google Play Services — ideal for global & Asia Android compatibility).
- Renders **pixel-accurate PNG screenshots** via native Google Skia.
- Runs **real `MainActivity`**, **real SQLite WAL persistence**, **real Compose touch input (`performClick`)**, and **live TCP sockets** (`127.0.0.1:9400`) to your virtual embedded peripheral in **~20–60 seconds**.

---

## 2. Gradle Dependencies (`android/app/build.gradle.kts`)

```kotlin
android {
    testOptions {
        unitTests.isIncludeAndroidResources = true
    }
}

dependencies {
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.14.1")
    testImplementation("androidx.test:core:1.6.1")
    testImplementation("androidx.compose.ui:ui-test-junit4")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
}
```

---

## 3. Clean Screenshot Helper & Real Touch Walkthrough Pattern

```kotlin
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [33], qualifiers = "w393dp-h851dp-xxhdpi")
class AospVirtualBoardUiUxTest {

    @get:Rule
    val composeRule = createAndroidComposeRule<MainActivity>()

    private fun capturePng(dir: File, filename: String) {
        composeRule.waitForIdle()
        val decorView = composeRule.activity.window.decorView
        val w = decorView.width.coerceAtLeast(1080)
        val h = decorView.height.coerceAtLeast(2200)
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        decorView.draw(Canvas(bmp))
        FileOutputStream(File(dir, filename)).use { fos ->
            bmp.compress(Bitmap.CompressFormat.PNG, 100, fos)
        }
        bmp.recycle()
    }
}
```

### Granting Runtime Permissions Without System Dialogs
Use Robolectric's `Shadows.shadowOf(app).grantPermissions(...)` **after** capturing the pre-permission explainer screen (`02`):
```kotlin
Shadows.shadowOf(app).grantPermissions(
    Manifest.permission.BLUETOOTH_SCAN,
    Manifest.permission.BLUETOOTH_CONNECT
)
```
Make sure `MainActivity` refreshes `hasBlePermissions(activity)` when resuming or tapping `Start Scan` so the permission card disappears immediately upon grant!

---

## 4. Battle-Tested Gotchas (Prevent These Bugs Early!)

1. **`ModalBottomSheet` is invisible in `decorView.draw(canvas)`:**
   - Material 3 `ModalBottomSheet` opens in a separate Android `Dialog` popup window, so `activity.window.decorView.draw(canvas)` renders the screen *behind* the sheet.
   - **Fix:** Either render detail sheets as an **in-window Compose overlay** (scrim + bottom-aligned `Surface` with an explicit `×` Close button—which also improves accessibility for non-technical users who don't know to swipe down!) OR iterate all `WindowManagerGlobal` root views when drawing.
2. **Continuous BLE Advertisements Overwriting Transient UI States:**
   - A live virtual board advertising every ~800 ms can overwrite `RadioBusyGatt133` or `SyncComplete` back to `HistoryWaiting` before the user finishes reading the status card.
   - **Fix:** In your state reducer (`onAdvertisementObserved`), preserve `Pulling`, `PartialResumable`, `RadioBusyGatt133`, and `SyncComplete` (while `latestSeq` is unchanged).
3. **Multi-Page Resume Early-Break Bug:**
   - After a mid-transfer drop on Page 1 (with Page 0 already saved in SQLite), re-reading Page 0 during `Resume` yields `allKnown == true`. Breaking early (`if (allKnown) break`) skips Page 1 and silently loses half the history!
   - **Fix:** Only break early if `allKnown && store.countForDevice(id) >= expectedBacklog`. Always compute `saved` and `remaining` from the database total (`saved + remaining == totalExpected`)—never from a per-session counter.
4. **Testing Cooldown Timers Without Flaky Sleeps:**
   - For Compose `LaunchedEffect` countdowns (e.g., 3 s GATT 133 cooldown), call `composeRule.mainClock.advanceTimeBy(3_500L)` after capturing the cooldown screenshot so the `Retry Sync` button enables deterministically.
5. **Ambiguous Semantics Matchers:**
   - When a CTA button and a bottom navigation tab share text (e.g., `"Field Sync"`), use `onAllNodesWithText("Field Sync").onFirst()` or explicit `Modifier.testTag(...)`.
