import SwiftUI

/// Sheet for selecting a field to map to a slot
struct FieldPickerSheet: View {
    let slot: SlotDefinition?
    let availableFields: [AvailableField]
    let currentMapping: FieldMapping?
    let onSelect: (AvailableField?) -> Void
    @Environment(\.dismiss) private var dismiss

    @State private var searchText = ""

    var body: some View {
        NavigationView {
            VStack(spacing: 0) {
                // Search bar
                HStack {
                    Image(systemName: "magnifyingglass")
                        .foregroundColor(.secondary)
                    TextField("Search fields...", text: $searchText)
                        .textFieldStyle(PlainTextFieldStyle())
                }
                .padding(12)
                .background(Color(.systemGray6))
                .cornerRadius(10)
                .padding(.horizontal)
                .padding(.top, 8)

                // Fields list
                ScrollView {
                    LazyVStack(spacing: 0) {
                        // Clear mapping option
                        if currentMapping != nil {
                            ClearMappingRow {
                                onSelect(nil)
                                dismiss()
                            }
                            .padding(.horizontal)
                            .padding(.top, 16)

                            Divider()
                                .padding(.top, 12)
                        }

                        // Group fields by step
                        ForEach(groupedFields, id: \.key) { stepName, fields in
                            Section {
                                ForEach(fields) { field in
                                    FieldRow(
                                        field: field,
                                        isSelected: isFieldSelected(field)
                                    ) {
                                        onSelect(field)
                                        dismiss()
                                    }
                                }
                            } header: {
                                HStack {
                                    Text(stepName)
                                        .font(.caption)
                                        .fontWeight(.semibold)
                                        .foregroundColor(.secondary)
                                        .textCase(.uppercase)
                                    Spacer()
                                }
                                .padding(.horizontal)
                                .padding(.top, 16)
                                .padding(.bottom, 8)
                            }
                        }

                        if filteredFields.isEmpty {
                            emptyState
                        }
                    }
                    .padding(.bottom, 32)
                }
            }
            .navigationTitle(navigationTitle)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Button("Cancel") {
                        dismiss()
                    }
                }
            }
        }
    }

    private var navigationTitle: String {
        if let slot = slot {
            return "Map \(slot.label)"
        }
        return "Select Field"
    }

    private func isFieldSelected(_ field: AvailableField) -> Bool {
        guard let mapping = currentMapping else { return false }
        
        // Check if field matches legacy format
        if let fieldPath = mapping.fieldPath, fieldPath == field.fieldPath {
            return true
        }
        
        // Check if field matches any segment
        if let segments = mapping.segments {
            return segments.contains { segment in
                segment.type == .field && segment.field?.fieldPath == field.fieldPath
            }
        }
        
        return false
    }

    // MARK: - Computed Properties

    private var filteredFields: [AvailableField] {
        if searchText.isEmpty {
            return availableFields.filter { isFieldCompatible($0) }
        }
        let query = searchText.lowercased()
        return availableFields.filter { field in
            isFieldCompatible(field) && (
                field.label.lowercased().contains(query) ||
                field.fieldPath.lowercased().contains(query) ||
                (field.stepName?.lowercased().contains(query) ?? false)
            )
        }
    }

    private var groupedFields: [(key: String, value: [AvailableField])] {
        let grouped = Dictionary(grouping: filteredFields) { field in
            field.stepName ?? "Other"
        }
        return grouped.sorted { $0.key < $1.key }
    }

    private func isFieldCompatible(_ field: AvailableField) -> Bool {
        // If no slot specified, allow all fields
        guard let slot = slot else { return true }
        
        // Check type compatibility
        switch slot.fieldType {
        case .string:
            return field.fieldType == .string || field.fieldType == .number
        case .number:
            return field.fieldType == .number
        case .array:
            return field.fieldType == .array
        case .object:
            return field.fieldType == .object
        case .boolean:
            return field.fieldType == .boolean
        }
    }

    @ViewBuilder
    private var emptyState: some View {
        VStack(spacing: 12) {
            Image(systemName: "doc.text.magnifyingglass")
                .font(.system(size: 40))
                .foregroundColor(.secondary)

            Text("No compatible fields")
                .font(.headline)
                .foregroundColor(.secondary)

            Text("Run your prophecy first to see available output fields.")
                .font(.subheadline)
                .foregroundColor(.secondary)
                .multilineTextAlignment(.center)
        }
        .padding(40)
    }
}

// MARK: - Clear Mapping Row

private struct ClearMappingRow: View {
    let onTap: () -> Void

    var body: some View {
        Button(action: onTap) {
            HStack(spacing: 12) {
                Image(systemName: "xmark.circle.fill")
                    .font(.system(size: 20))
                    .foregroundColor(.red)

                Text("Clear mapping")
                    .font(.subheadline)
                    .foregroundColor(.red)

                Spacer()
            }
            .padding(12)
            .background(Color(.systemBackground))
            .cornerRadius(12)
        }
        .buttonStyle(PlainButtonStyle())
    }
}

// MARK: - Field Row

private struct FieldRow: View {
    let field: AvailableField
    let isSelected: Bool
    let onTap: () -> Void

    var body: some View {
        Button(action: onTap) {
            HStack(spacing: 12) {
                // Type icon
                Image(systemName: typeIcon)
                    .font(.system(size: 16))
                    .foregroundColor(isSelected ? .white : typeColor)
                    .frame(width: 32, height: 32)
                    .background(
                        Circle()
                            .fill(isSelected ? typeColor : typeColor.opacity(0.15))
                    )

                // Field info
                VStack(alignment: .leading, spacing: 2) {
                    Text(field.label)
                        .font(.subheadline)
                        .fontWeight(.medium)
                        .foregroundColor(.primary)

                    HStack(spacing: 4) {
                        Text(field.fieldPath)
                            .font(.caption)
                            .foregroundColor(.secondary)

                        let sample = field.sampleValueDisplay
                        if sample != "—" {
                            Text("• \(sample)")
                                .font(.caption)
                                .foregroundColor(.secondary)
                                .lineLimit(1)
                        }
                    }
                }

                Spacer()

                // Selected indicator
                if isSelected {
                    Image(systemName: "checkmark.circle.fill")
                        .foregroundColor(.accentColor)
                }
            }
            .padding(12)
            .background(isSelected ? Color.accentColor.opacity(0.1) : Color(.systemBackground))
            .cornerRadius(12)
        }
        .buttonStyle(PlainButtonStyle())
        .padding(.horizontal)
    }

    private var typeIcon: String {
        switch field.fieldType {
        case .string: return "textformat"
        case .number: return "number"
        case .array: return "square.stack"
        case .object: return "curlybraces"
        case .boolean: return "checkmark"
        }
    }

    private var typeColor: Color {
        switch field.fieldType {
        case .string: return .blue
        case .number: return .orange
        case .array: return .purple
        case .object: return .green
        case .boolean: return .pink
        }
    }
}

// MARK: - Preview

#if DEBUG
struct FieldPickerSheet_Previews: PreviewProvider {
    static var previews: some View {
        FieldPickerSheet(
            slot: SlotDefinitions.all[0],
            availableFields: [
                AvailableField(
                    id: "1",
                    source: .step,
                    stepId: "step1",
                    stepName: "Fetch Weather",
                    fieldPath: "_display.headline",
                    fieldType: .string,
                    sampleValue: AnyCodable("72°F and Sunny"),
                    label: "Headline"
                ),
                AvailableField(
                    id: "2",
                    source: .step,
                    stepId: "step1",
                    stepName: "Fetch Weather",
                    fieldPath: "_display.preview",
                    fieldType: .string,
                    sampleValue: AnyCodable("Perfect day for a walk!"),
                    label: "Preview"
                ),
                AvailableField(
                    id: "3",
                    source: .step,
                    stepId: "step2",
                    stepName: "Process Data",
                    fieldPath: "temperature",
                    fieldType: .number,
                    sampleValue: AnyCodable(72),
                    label: "Temperature"
                )
            ],
            currentMapping: nil,
            onSelect: { _ in }
        )
    }
}
#endif
