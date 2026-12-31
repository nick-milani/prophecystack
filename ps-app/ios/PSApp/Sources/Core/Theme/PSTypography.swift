import SwiftUI

/// ProphecyStack typography styles
struct PSTypography {
    // MARK: - Headlines
    
    static let largeTitle = Font.system(size: 34, weight: .bold, design: .default)
    static let title = Font.system(size: 28, weight: .bold, design: .default)
    static let title2 = Font.system(size: 22, weight: .bold, design: .default)
    static let title3 = Font.system(size: 20, weight: .semibold, design: .default)
    static let headline = Font.system(size: 17, weight: .semibold, design: .default)
    
    // MARK: - Body
    
    static let body = Font.system(size: 17, weight: .regular, design: .default)
    static let bodyBold = Font.system(size: 17, weight: .semibold, design: .default)
    static let callout = Font.system(size: 16, weight: .regular, design: .default)
    
    // MARK: - Small

    static let subheadline = Font.system(size: 15, weight: .regular, design: .default)
    static let subheadlineBold = Font.system(size: 15, weight: .semibold, design: .default)
    static let footnote = Font.system(size: 13, weight: .regular, design: .default)
    static let caption = Font.system(size: 12, weight: .regular, design: .default)
    static let captionBold = Font.system(size: 12, weight: .semibold, design: .default)
    
    // MARK: - Buttons
    
    static let button = Font.system(size: 17, weight: .semibold, design: .default)
    static let buttonSmall = Font.system(size: 15, weight: .semibold, design: .default)
}

// MARK: - View Modifier for Typography
struct PSTextStyle: ViewModifier {
    let font: Font
    let color: Color
    
    func body(content: Content) -> some View {
        content
            .font(font)
            .foregroundColor(color)
    }
}

extension View {
    func psTextStyle(_ font: Font, color: Color = PSColors.textPrimary) -> some View {
        modifier(PSTextStyle(font: font, color: color))
    }
}

