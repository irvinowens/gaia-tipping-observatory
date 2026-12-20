package org.gaiaobservatory.android.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

/**
 * Exact design-token parity with gaiatippingobservatory.com (frontend/src/styles/tokens.css):
 * Editorial Daylight (Dispatch, Field Sync, Papers) & Orbital Night (3D Earth Globe).
 */
object GaiaColors {
    // Editorial Daylight
    val EdBg = Color(0xFFF7F5F0)
    val EdSurface = Color(0xFFFFFFFF)
    val EdSurfaceAlt = Color(0xFFF0ECE3)
    val EdSurfaceTint = Color(0xFFE8F1EE)
    val EdBorder = Color(0xFFE2DCD1)
    val EdBorderStrong = Color(0xFFCFC7B8)

    val EdInk = Color(0xFF102330)
    val EdInkSecondary = Color(0xFF3C505E)
    val EdInkMuted = Color(0xFF647684)

    val EdEmerald = Color(0xFF1A6B54)
    val EdEmeraldSoft = Color(0xFFE4F2ED)
    val EdTerracotta = Color(0xFFB84A27)
    val EdTerracottaSoft = Color(0xFFFAEAE4)
    val EdAmber = Color(0xFFA8640B)
    val EdAmberSoft = Color(0xFFFBF2E1)
    val EdCerulean = Color(0xFF1E6288)
    val EdCeruleanSoft = Color(0xFFE6F2F8)

    // Orbital Night
    val OrbBg = Color(0xFF050911)
    val OrbPanel = Color(0xFF0A1324)
    val OrbBorder = Color(0xFF263850)
    val OrbText = Color(0xFFEEF4FA)
    val OrbTextSecondary = Color(0xFFA8BDD3)
    val OrbAccent = Color(0xFF5EC2E8)
    val OrbEmerald = Color(0xFF34D399)
}

private val EditorialDaylightScheme = lightColorScheme(
    primary = GaiaColors.EdEmerald,
    onPrimary = Color.White,
    primaryContainer = GaiaColors.EdEmeraldSoft,
    onPrimaryContainer = GaiaColors.EdEmerald,
    secondary = GaiaColors.EdCerulean,
    onSecondary = Color.White,
    secondaryContainer = GaiaColors.EdCeruleanSoft,
    onSecondaryContainer = GaiaColors.EdCerulean,
    tertiary = GaiaColors.EdTerracotta,
    onTertiary = Color.White,
    background = GaiaColors.EdBg,
    onBackground = GaiaColors.EdInk,
    surface = GaiaColors.EdSurface,
    onSurface = GaiaColors.EdInk,
    surfaceVariant = GaiaColors.EdSurfaceAlt,
    onSurfaceVariant = GaiaColors.EdInkSecondary,
    outline = GaiaColors.EdBorder,
    error = GaiaColors.EdTerracotta,
    errorContainer = GaiaColors.EdTerracottaSoft
)

private val OrbitalNightScheme = darkColorScheme(
    primary = GaiaColors.OrbAccent,
    onPrimary = GaiaColors.OrbBg,
    secondary = GaiaColors.OrbEmerald,
    background = GaiaColors.OrbBg,
    onBackground = GaiaColors.OrbText,
    surface = GaiaColors.OrbPanel,
    onSurface = GaiaColors.OrbText,
    surfaceVariant = Color(0xFF14223A),
    onSurfaceVariant = GaiaColors.OrbTextSecondary,
    outline = GaiaColors.OrbBorder
)

val GaiaTypography = Typography(
    displayLarge = TextStyle(
        fontFamily = FontFamily.Serif,
        fontWeight = FontWeight.Normal,
        fontSize = 64.sp,
        lineHeight = 68.sp,
        letterSpacing = (-1.5).sp
    ),
    headlineMedium = TextStyle(
        fontFamily = FontFamily.Serif,
        fontWeight = FontWeight.Medium,
        fontSize = 24.sp,
        lineHeight = 30.sp
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 16.sp,
        lineHeight = 22.sp
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp
    ),
    bodySmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 12.sp,
        lineHeight = 16.5.sp
    ),
    labelMedium = TextStyle(
        fontFamily = FontFamily.Monospace,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        fontFeatureSettings = "tnum"
    ),
    labelSmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Medium,
        fontSize = 11.sp,
        lineHeight = 14.sp
    )
)

@Composable
fun GaiaObservatoryTheme(
    orbitalNight: Boolean = false,
    content: @Composable () -> Unit
) {
    MaterialTheme(
        colorScheme = if (orbitalNight) OrbitalNightScheme else EditorialDaylightScheme,
        typography = GaiaTypography,
        content = content
    )
}
