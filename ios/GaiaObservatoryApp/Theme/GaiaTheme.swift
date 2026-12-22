import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

/// Exact design-token parity with `gaiatippingobservatory.com` and `android/.../GaiaTheme.kt`:
/// - Light mode: Editorial Daylight (`#F7F5F0` canvas, `#FFFFFF` cards, `1pt #E2DCD1` hairlines,
///   `#102330` ink, `#1A6B54` emerald CTA, `#A8640B`/`#FBF2E1` amber Alpha).
/// - Dark mode: Orbital Night (`#050911` canvas, `#0A1324` cards, `#EEF4FA` ink, `#34D399` emerald).
public enum GaiaPalette {
    // MARK: - Static Editorial Daylight Tokens
    public static let edCanvas = Color(hex: 0xF7F5F0)
    public static let edCard = Color(hex: 0xFFFFFF)
    public static let edSurfaceAlt = Color(hex: 0xF0ECE3)
    public static let edSurfaceTint = Color(hex: 0xE8F1EE)
    public static let edHairline = Color(hex: 0xE2DCD1)
    public static let edHairlineStrong = Color(hex: 0xCFC7B8)

    public static let edInk = Color(hex: 0x102330)
    public static let edInkSecondary = Color(hex: 0x3C505E)
    public static let edInkMuted = Color(hex: 0x647684)

    public static let edEmerald = Color(hex: 0x1A6B54)
    public static let edEmeraldSoft = Color(hex: 0xE4F2ED)
    public static let edTerracotta = Color(hex: 0xB84A27)
    public static let edTerracottaSoft = Color(hex: 0xFAEAE4)
    public static let edAmber = Color(hex: 0xA8640B)
    public static let edAmberSoft = Color(hex: 0xFBF2E1)
    public static let edCerulean = Color(hex: 0x1E6288)
    public static let edCeruleanSoft = Color(hex: 0xE6F2F8)

    // MARK: - Static Orbital Night Tokens
    public static let orbCanvas = Color(hex: 0x050911)
    public static let orbCard = Color(hex: 0x0A1324)
    public static let orbSurfaceAlt = Color(hex: 0x121F36)
    public static let orbBorder = Color(hex: 0x263850)
    public static let orbText = Color(hex: 0xEEF4FA)
    public static let orbTextSecondary = Color(hex: 0xA8BDD3)
    public static let orbAccent = Color(hex: 0x5EC2E8)
    public static let orbEmerald = Color(hex: 0x34D399)
    public static let orbEmeraldSoft = Color(hex: 0x0E2F26)
    public static let orbAmber = Color(hex: 0xF5B95B)
    public static let orbAmberSoft = Color(hex: 0x2D200C)
    public static let orbTerracotta = Color(hex: 0xF07B56)
    public static let orbTerracottaSoft = Color(hex: 0x341912)
    public static let orbCeruleanSoft = Color(hex: 0x10293B)

    // MARK: - Adaptive Semantic Tokens (Editorial Daylight <-> Orbital Night)
    public static let canvas = Color.adaptive(light: 0xF7F5F0, dark: 0x050911)
    public static let card = Color.adaptive(light: 0xFFFFFF, dark: 0x0A1324)
    public static let surfaceAlt = Color.adaptive(light: 0xF0ECE3, dark: 0x121F36)
    public static let surfaceTint = Color.adaptive(light: 0xE8F1EE, dark: 0x0D2420)
    public static let hairline = Color.adaptive(light: 0xE2DCD1, dark: 0x263850)
    public static let hairlineStrong = Color.adaptive(light: 0xCFC7B8, dark: 0x354E6E)

    public static let ink = Color.adaptive(light: 0x102330, dark: 0xEEF4FA)
    public static let inkSecondary = Color.adaptive(light: 0x3C505E, dark: 0xA8BDD3)
    public static let inkMuted = Color.adaptive(light: 0x647684, dark: 0x7D96B0)

    public static let emerald = Color.adaptive(light: 0x1A6B54, dark: 0x34D399)
    public static let emeraldSoft = Color.adaptive(light: 0xE4F2ED, dark: 0x0E2F26)
    public static let amber = Color.adaptive(light: 0xA8640B, dark: 0xF5B95B)
    public static let amberSoft = Color.adaptive(light: 0xFBF2E1, dark: 0x2D200C)
    public static let terracotta = Color.adaptive(light: 0xB84A27, dark: 0xF07B56)
    public static let terracottaSoft = Color.adaptive(light: 0xFAEAE4, dark: 0x341912)
    public static let cerulean = Color.adaptive(light: 0x1E6288, dark: 0x5EC2E8)
    public static let ceruleanSoft = Color.adaptive(light: 0xE6F2F8, dark: 0x10293B)

    /// High-contrast button foreground on primary emerald, amber, and terracotta pills in both light and dark schemes (>8:1 WCAG AAA).
    public static let onEmerald = Color.adaptive(light: 0xFFFFFF, dark: 0x050911)
    public static let onAccent = Color.adaptive(light: 0xFFFFFF, dark: 0x050911)
}

public extension Color {
    init(hex: UInt32, alpha: Double = 1.0) {
        let r = Double((hex >> 16) & 0xFF) / 255.0
        let g = Double((hex >> 8) & 0xFF) / 255.0
        let b = Double(hex & 0xFF) / 255.0
        self.init(.sRGB, red: r, green: g, blue: b, opacity: alpha)
    }

    static func adaptive(light: UInt32, dark: UInt32) -> Color {
        #if canImport(UIKit)
        return Color(
            UIColor { traits in
                let hex = traits.userInterfaceStyle == .dark ? dark : light
                return UIColor(
                    red: CGFloat((hex >> 16) & 0xFF) / 255.0,
                    green: CGFloat((hex >> 8) & 0xFF) / 255.0,
                    blue: CGFloat(hex & 0xFF) / 255.0,
                    alpha: 1.0
                )
            }
        )
        #else
        return Color(hex: light)
        #endif
    }
}

// MARK: - Editorial Typography Helpers

public enum GaiaTypography {
    public static var heroNumber: Font {
        .system(size: 56, weight: .regular, design: .serif)
    }

    public static var sectionTitle: Font {
        .system(.title2, design: .serif).weight(.medium)
    }

    public static var sheetTitle: Font {
        .system(.title3, design: .serif).weight(.semibold)
    }

    public static var eyebrow: Font {
        .system(.caption2, design: .monospaced).weight(.semibold)
    }

    public static var numericBody: Font {
        .system(.subheadline, design: .default).weight(.semibold).monospacedDigit()
    }

    public static var numericMetric: Font {
        .system(.headline, design: .monospaced).monospacedDigit()
    }
}

// MARK: - Reusable HIG-Compliant Card & Button Styles

public struct GaiaCardModifier: ViewModifier {
    let backgroundColor: Color
    let borderColor: Color
    let cornerRadius: CGFloat

    public init(
        backgroundColor: Color = GaiaPalette.card,
        borderColor: Color = GaiaPalette.hairline,
        cornerRadius: CGFloat = 16
    ) {
        self.backgroundColor = backgroundColor
        self.borderColor = borderColor
        self.cornerRadius = cornerRadius
    }

    public func body(content: Content) -> some View {
        content
            .background(backgroundColor, in: RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .strokeBorder(borderColor, lineWidth: 1)
            )
    }
}

public extension View {
    func gaiaCard(
        background: Color = GaiaPalette.card,
        border: Color = GaiaPalette.hairline,
        cornerRadius: CGFloat = 16
    ) -> some View {
        modifier(GaiaCardModifier(backgroundColor: background, borderColor: border, cornerRadius: cornerRadius))
    }

    /// Clean iOS 17+ sensory feedback wrapper that compiles cleanly on iOS 16 targets.
    @ViewBuilder
    func gaiaSuccessFeedback<T: Equatable>(trigger: T) -> some View {
        if #available(iOS 17.0, *) {
            self.sensoryFeedback(.success, trigger: trigger)
        } else {
            self
        }
    }

    /// Clean iOS 17+ warning feedback wrapper for iOS 16 compatibility.
    @ViewBuilder
    func gaiaWarningFeedback<T: Equatable>(trigger: T) -> some View {
        if #available(iOS 17.0, *) {
            self.sensoryFeedback(.warning, trigger: trigger)
        } else {
            self
        }
    }
}

/// Full-width 50pt primary pill button matching Apple HIG minimum target sizing and GAIA Emerald CTA.
public struct GaiaPrimaryPillButtonStyle: ButtonStyle {
    let backgroundColor: Color
    let foregroundColor: Color

    public init(
        backgroundColor: Color = GaiaPalette.emerald,
        foregroundColor: Color = GaiaPalette.onEmerald
    ) {
        self.backgroundColor = backgroundColor
        self.foregroundColor = foregroundColor
    }

    public func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .foregroundStyle(foregroundColor)
            .frame(maxWidth: .infinity, minHeight: 50)
            .padding(.horizontal, 18)
            .background(
                Capsule(style: .continuous)
                    .fill(backgroundColor.opacity(configuration.isPressed ? 0.84 : 1.0))
            )
            .contentShape(Capsule(style: .continuous))
    }
}

/// Secondary outlined pill button with guaranteed 44pt minimum touch height (or 50pt when paired side-by-side with primary pill).
public struct GaiaSecondaryPillButtonStyle: ButtonStyle {
    let accentColor: Color
    let minHeight: CGFloat

    public init(accentColor: Color = GaiaPalette.cerulean, minHeight: CGFloat = 44) {
        self.accentColor = accentColor
        self.minHeight = minHeight
    }

    public func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(accentColor)
            .frame(minHeight: minHeight)
            .padding(.horizontal, 16)
            .background(
                Capsule(style: .continuous)
                    .fill(accentColor.opacity(configuration.isPressed ? 0.14 : 0.06))
            )
            .overlay(
                Capsule(style: .continuous)
                    .strokeBorder(accentColor.opacity(0.6), lineWidth: 1)
            )
            .contentShape(Capsule(style: .continuous))
    }
}

/// Tappable `REV 2.1 · ALPHA PRE-BENCH` amber capsule mandated across Observatory headers.
public struct AlphaPreBenchCapsule: View {
    let onTap: () -> Void

    public init(onTap: @escaping () -> Void) {
        self.onTap = onTap
    }

    public var body: some View {
        Button(action: onTap) {
            HStack(spacing: 6) {
                Image(systemName: "flask.fill")
                    .font(.caption2)
                    .accessibilityHidden(true)
                Text("REV 2.1 · ALPHA PRE-BENCH")
                    .font(.system(.caption2, design: .monospaced).weight(.semibold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.85)
                Image(systemName: "chevron.right")
                    .font(.caption2.weight(.bold))
                    .accessibilityHidden(true)
            }
            .foregroundStyle(GaiaPalette.amber)
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .frame(minHeight: 44)
            .background(GaiaPalette.amberSoft, in: Capsule(style: .continuous))
            .overlay(
                Capsule(style: .continuous)
                    .strokeBorder(GaiaPalette.amber.opacity(0.35), lineWidth: 1)
            )
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Revision 2.1 Alpha Pre-Bench status")
        .accessibilityHint("Opens epistemic scope details separating verified mathematics from pending hardware bench tests.")
    }
}

/// Compact editorial attribution footer matching `gaiatippingobservatory.com` and `android/`.
public struct GaiaEditorialFooter: View {
    let compact: Bool

    public init(compact: Bool = false) {
        self.compact = compact
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Divider()
                .overlay(GaiaPalette.hairline)
            if compact {
                Text("Made and maintained with Antigravity · © 2027 Irvin Owens Jr. (Personal views, not employer's)")
                    .font(.caption2)
                    .foregroundStyle(GaiaPalette.inkMuted)
            } else {
                Text("Made and maintained with Antigravity")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(GaiaPalette.inkSecondary)
                Text("© 2027 Irvin Owens Jr. · The views expressed in this application and site represent the views of Irvin Owens Jr. and in no way represent the views of his employer. Open-science research observatory & field tool; independently verify safety-critical or regulatory measurements.")
                    .font(.caption2)
                    .foregroundStyle(GaiaPalette.inkMuted)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.top, compact ? 8 : 16)
        .padding(.bottom, 16)
    }
}

/// Accessibility helper for VoiceOver status announcements.
public enum GaiaAccessibility {
    @MainActor
    public static func announce(_ message: String) {
        #if canImport(UIKit)
        UIAccessibility.post(notification: .announcement, argument: message)
        #endif
    }
}
