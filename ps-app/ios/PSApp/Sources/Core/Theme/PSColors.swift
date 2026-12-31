import SwiftUI

/// ProphecyStack color palette - Matrix Green theme
struct PSColors {
    // MARK: - Primary Colors
    
    /// Matrix Green - Primary brand color (matches desktop #00ff41)
    static let primary = Color(hex: "00ff41")
    
    /// Text/icon color to use ON primary backgrounds (black for contrast)
    static let onPrimary = Color(hex: "0A0A0A")
    
    /// Primary with transparency for backgrounds
    static let primaryBackground = Color(hex: "00ff41").opacity(0.2)
    
    /// Primary with transparency for borders
    static let primaryBorder = Color(hex: "00ff41").opacity(0.5)
    
    // MARK: - Accent Colors
    
    /// Purple - Accent color for special features
    static let accent = Color(hex: "cc00ff")
    
    /// Accent with transparency for backgrounds
    static let accentBackground = Color(hex: "cc00ff").opacity(0.2)
    
    // MARK: - Semantic Colors
    
    /// Cyan/Blue - Validated, info states
    static let info = Color(hex: "00bfff")
    
    /// Green - Success states (same as primary)
    static let success = Color(hex: "00ff41")
    
    /// Red - Error, disabled states
    static let error = Color(hex: "ff4444")
    
    /// Error with transparency for backgrounds
    static let errorBackground = Color(hex: "ff4444").opacity(0.15)
    
    /// Yellow/Orange - Warning states (e.g., update available)
    static let warning = Color(hex: "ffba0a")
    
    /// Warning with transparency for backgrounds
    static let warningBackground = Color(hex: "ffba0a").opacity(0.1)
    
    // MARK: - Background Colors
    
    /// Near black - Main background
    static let background = Color(hex: "0A0A0A")
    
    /// Dark gray - Card backgrounds
    static let cardBackground = Color(hex: "1A1A1A")
    
    /// Alias for cardBackground
    static let surface = cardBackground
    
    /// Slightly lighter surface for secondary elements
    static let surfaceSecondary = Color(hex: "252525")
    
    /// Subtle gray - Card borders
    static let cardBorder = Color(hex: "2A2A2A")
    
    // MARK: - Text Colors
    
    /// White - Primary text
    static let textPrimary = Color.white
    
    /// Gray - Secondary text
    static let textSecondary = Color(hex: "9CA3AF")
    
    /// Dimmed text
    static let textTertiary = Color(hex: "6B7280")
}

// MARK: - Color Extension for Hex
extension Color {
    init(hex: String) {
        let hex = hex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        var int: UInt64 = 0
        Scanner(string: hex).scanHexInt64(&int)
        let a, r, g, b: UInt64
        switch hex.count {
        case 3: // RGB (12-bit)
            (a, r, g, b) = (255, (int >> 8) * 17, (int >> 4 & 0xF) * 17, (int & 0xF) * 17)
        case 6: // RGB (24-bit)
            (a, r, g, b) = (255, int >> 16, int >> 8 & 0xFF, int & 0xFF)
        case 8: // ARGB (32-bit)
            (a, r, g, b) = (int >> 24, int >> 16 & 0xFF, int >> 8 & 0xFF, int & 0xFF)
        default:
            (a, r, g, b) = (1, 1, 1, 0)
        }
        self.init(
            .sRGB,
            red: Double(r) / 255,
            green: Double(g) / 255,
            blue: Double(b) / 255,
            opacity: Double(a) / 255
        )
    }
}

