import SwiftUI

/// Horizontal scrollable grid for selecting output style
struct StyleSelectorGrid: View {
    @Binding var selectedStyle: OutputStyle
    var onStyleSelected: ((OutputStyle) -> Void)?

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 12) {
                ForEach(OutputStyle.allCases, id: \.rawValue) { style in
                    StyleCard(
                        style: style,
                        isSelected: selectedStyle == style
                    ) {
                        withAnimation(.easeInOut(duration: 0.2)) {
                            selectedStyle = style
                        }
                        onStyleSelected?(style)
                    }
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
        }
    }
}

/// Individual style card in the selector
private struct StyleCard: View {
    let style: OutputStyle
    let isSelected: Bool
    let onTap: () -> Void

    var body: some View {
        Button(action: onTap) {
            VStack(spacing: 8) {
                // Icon
                Image(systemName: style.icon)
                    .font(.system(size: 24))
                    .foregroundColor(isSelected ? PSColors.onPrimary : .primary)

                // Label
                Text(style.displayName)
                    .font(.caption)
                    .fontWeight(isSelected ? .semibold : .regular)
                    .foregroundColor(isSelected ? PSColors.onPrimary : .secondary)
            }
            .frame(width: 72, height: 72)
            .background(
                RoundedRectangle(cornerRadius: 12)
                    .fill(isSelected ? PSColors.primary : Color(.systemGray6))
            )
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(isSelected ? PSColors.primary : Color.clear, lineWidth: 2)
            )
        }
        .buttonStyle(PlainButtonStyle())
    }
}

// MARK: - Preview

#if DEBUG
struct StyleSelectorGrid_Previews: PreviewProvider {
    static var previews: some View {
        StyleSelectorGrid(selectedStyle: .constant(.carousel))
            .previewLayout(.sizeThatFits)
    }
}
#endif
