import SwiftUI

/// Live preview of the selected output style with mapped data
struct OutputStylePreviewCard: View {
    let style: OutputStyle
    let mapping: OutputMapping
    let availableFields: [AvailableField]

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            // Preview header
            HStack {
                Image(systemName: "eye")
                    .foregroundColor(.secondary)
                Text("Preview")
                    .font(.subheadline)
                    .fontWeight(.medium)
                    .foregroundColor(.secondary)
                Spacer()
            }

            // Preview content based on style
            previewContent
        }
        .padding(16)
        .background(Color(.systemBackground))
        .cornerRadius(16)
        .shadow(color: Color.black.opacity(0.05), radius: 8, x: 0, y: 2)
    }

    @ViewBuilder
    private var previewContent: some View {
        switch style {
        case .text:
            textPreview
        case .carousel:
            carouselPreview
        case .list:
            listPreview
        case .cards:
            cardsPreview
        case .grid:
            gridPreview
        case .stats:
            statsPreview
        case .summary:
            summaryPreview
        }
    }

    // MARK: - Text Preview

    private var textPreview: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let headlineValue = getSampleValue(for: mapping.slots.headline) {
                Text(headlineValue)
                    .font(.headline)
            } else {
                Text("Headline goes here")
                    .font(.headline)
                    .foregroundColor(.secondary)
            }

            if let previewValue = getSampleValue(for: mapping.slots.preview) {
                Text(previewValue)
                    .font(.subheadline)
                    .foregroundColor(.secondary)
            } else {
                Text("Preview text will appear here...")
                    .font(.subheadline)
                    .foregroundColor(.secondary.opacity(0.6))
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    // MARK: - Carousel Preview

    private var carouselPreview: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 12) {
                ForEach(0..<3) { index in
                    VStack(alignment: .leading, spacing: 4) {
                        RoundedRectangle(cornerRadius: 8)
                            .fill(Color(.systemGray5))
                            .frame(width: 100, height: 60)
                            .overlay(
                                Image(systemName: "photo")
                                    .foregroundColor(.secondary)
                            )

                        Text("Item \(index + 1)")
                            .font(.caption)
                            .fontWeight(.medium)

                        Text("Subtitle")
                            .font(.caption2)
                            .foregroundColor(.secondary)
                    }
                    .frame(width: 100)
                }
            }
        }
    }

    // MARK: - List Preview

    private var listPreview: some View {
        VStack(spacing: 8) {
            ForEach(0..<3) { index in
                HStack(spacing: 12) {
                    Image(systemName: "circle.fill")
                        .font(.system(size: 8))
                        .foregroundColor(.accentColor)

                    Text("List item \(index + 1)")
                        .font(.subheadline)

                    Spacer()
                }
            }
        }
    }

    // MARK: - Cards Preview

    private var cardsPreview: some View {
        VStack(spacing: 8) {
            ForEach(0..<2) { index in
                HStack(spacing: 12) {
                    Circle()
                        .fill(Color(.systemGray5))
                        .frame(width: 40, height: 40)
                        .overlay(
                            Image(systemName: "star.fill")
                                .foregroundColor(.secondary)
                                .font(.system(size: 16))
                        )

                    VStack(alignment: .leading, spacing: 2) {
                        Text("Card \(index + 1)")
                            .font(.subheadline)
                            .fontWeight(.medium)

                        Text("Card description")
                            .font(.caption)
                            .foregroundColor(.secondary)
                    }

                    Spacer()
                }
                .padding(12)
                .background(Color(.systemGray6))
                .cornerRadius(12)
            }
        }
    }

    // MARK: - Grid Preview

    private var gridPreview: some View {
        LazyVGrid(columns: [
            GridItem(.flexible()),
            GridItem(.flexible()),
            GridItem(.flexible())
        ], spacing: 12) {
            ForEach(0..<6) { index in
                VStack(spacing: 4) {
                    RoundedRectangle(cornerRadius: 8)
                        .fill(Color(.systemGray5))
                        .frame(height: 50)

                    Text("Item")
                        .font(.caption2)
                        .foregroundColor(.secondary)
                }
            }
        }
    }

    // MARK: - Stats Preview

    private var statsPreview: some View {
        HStack(spacing: 16) {
            ForEach(0..<3) { index in
                VStack(spacing: 4) {
                    Text(["42", "87%", "$1.2K"][index])
                        .font(.title2)
                        .fontWeight(.bold)
                        .foregroundColor(.accentColor)

                    Text(["Metric", "Rate", "Value"][index])
                        .font(.caption)
                        .foregroundColor(.secondary)
                }
                .frame(maxWidth: .infinity)
            }
        }
    }

    // MARK: - Summary Preview

    private var summaryPreview: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let headlineValue = getSampleValue(for: mapping.slots.headline) {
                Text(headlineValue)
                    .font(.headline)
            } else {
                Text("Summary Headline")
                    .font(.headline)
                    .foregroundColor(.secondary)
            }

            VStack(alignment: .leading, spacing: 6) {
                ForEach(0..<3) { index in
                    HStack(spacing: 8) {
                        Text("\u{2022}")
                            .foregroundColor(.accentColor)
                        Text("Key point \(index + 1)")
                            .font(.subheadline)
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    // MARK: - Helpers

    private func getSampleValue(for mapping: FieldMapping?) -> String? {
        guard let mapping = mapping else { return nil }

        // Find the field in available fields
        if let field = availableFields.first(where: { $0.fieldPath == mapping.fieldPath }) {
            if let sample = field.sampleValue?.value as? String {
                return sample
            }
        }

        // Return fallback if provided
        return mapping.fallback
    }
}

// MARK: - Preview

#if DEBUG
struct OutputStylePreviewCard_Previews: PreviewProvider {
    static var previews: some View {
        VStack(spacing: 16) {
            OutputStylePreviewCard(
                style: .text,
                mapping: OutputMapping(style: .text),
                availableFields: []
            )

            OutputStylePreviewCard(
                style: .stats,
                mapping: OutputMapping(style: .stats),
                availableFields: []
            )
        }
        .padding()
        .background(Color(.systemGroupedBackground))
    }
}
#endif
