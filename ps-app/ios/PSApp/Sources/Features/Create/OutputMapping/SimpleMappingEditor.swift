import SwiftUI

/// Simplified output mapping editor - just field pickers, no template syntax
struct SimpleMappingEditor: View {
    @Binding var mapping: APIClient.DisplayMapping
    let fields: [APIClient.DiscoveredField]
    
    var body: some View {
        Form {
            // Style picker
            Section("Output Style") {
                Picker("Style", selection: Binding(
                    get: { OutputStyle(rawValue: mapping.style) ?? .text },
                    set: { mapping.style = $0.rawValue }
                )) {
                    ForEach([OutputStyle.text, .carousel, .list, .cards, .grid, .stats, .summary], id: \.self) { style in
                        Text(style.displayName).tag(style)
                    }
                }
            }
            
            // Auto-map button
            Section {
                Button(action: {
                    // Clear current mapping and auto-assign
                    let currentStyle = mapping.style
                    mapping = AutoAssignMapping.assign(fields: fields, currentStyle: currentStyle)
                }) {
                    HStack {
                        Image(systemName: "wand.and.stars")
                        Text("Clear & Auto-Map")
                    }
                }
            }
            
            // Universal fields
            Section("Content") {
                FieldPicker(
                    label: "Headline",
                    selection: Binding(
                        get: { mapping.headline ?? "" },
                        set: { mapping.headline = $0.isEmpty ? nil : $0 }
                    ),
                    fields: stringFields
                )
                
                FieldPicker(
                    label: "Preview",
                    selection: Binding(
                        get: { mapping.preview ?? "" },
                        set: { mapping.preview = $0.isEmpty ? nil : $0 }
                    ),
                    fields: stringFields
                )
                
                FieldPicker(
                    label: "Full Content",
                    selection: Binding(
                        get: { mapping.fullContent ?? "" },
                        set: { mapping.fullContent = $0.isEmpty ? nil : $0 }
                    ),
                    fields: stringFields
                )
            }
            
            // Items section (for list/carousel/cards/grid)
            if mapping.style.supportsItems {
                Section("Items") {
                    FieldPicker(
                        label: "Source Array",
                        selection: Binding(
                            get: { mapping.itemsSource ?? "" },
                            set: { mapping.itemsSource = $0.isEmpty ? nil : $0 }
                        ),
                        fields: arrayFields
                    )
                    
                    if let itemsSource = mapping.itemsSource {
                        let itemFields = fields.filter { $0.arrayPath == itemsSource }
                        FieldPicker(
                            label: "Item Label",
                            selection: Binding(
                                get: { mapping.itemLabel ?? "" },
                                set: { mapping.itemLabel = $0.isEmpty ? nil : $0 }
                            ),
                            fields: itemFields.map { $0.path.replacingOccurrences(of: "\(itemsSource)[].", with: "") }
                        )
                        
                        FieldPicker(
                            label: "Item Sublabel",
                            selection: Binding(
                                get: { mapping.itemSublabel ?? "" },
                                set: { mapping.itemSublabel = $0.isEmpty ? nil : $0 }
                            ),
                            fields: itemFields.map { $0.path.replacingOccurrences(of: "\(itemsSource)[].", with: "") }
                        )
                        
                        FieldPicker(
                            label: "Item Image",
                            selection: Binding(
                                get: { mapping.itemImage ?? "" },
                                set: { mapping.itemImage = $0.isEmpty ? nil : $0 }
                            ),
                            fields: itemFields.map { $0.path.replacingOccurrences(of: "\(itemsSource)[].", with: "") }
                        )
                    }
                }
            }
            
            // Stats section (for stats style)
            if mapping.style == "stats" {
                Section("Stats") {
                    FieldPicker(
                        label: "Source Array",
                        selection: Binding(
                            get: { mapping.statsSource ?? "" },
                            set: { mapping.statsSource = $0.isEmpty ? nil : $0 }
                        ),
                        fields: arrayFields
                    )
                    
                    if let statsSource = mapping.statsSource {
                        let statFields = fields.filter { $0.arrayPath == statsSource }
                        FieldPicker(
                            label: "Stat Value",
                            selection: Binding(
                                get: { mapping.statValue ?? "" },
                                set: { mapping.statValue = $0.isEmpty ? nil : $0 }
                            ),
                            fields: statFields.map { $0.path.replacingOccurrences(of: "\(statsSource)[].", with: "") }
                        )
                        
                        FieldPicker(
                            label: "Stat Label",
                            selection: Binding(
                                get: { mapping.statLabel ?? "" },
                                set: { mapping.statLabel = $0.isEmpty ? nil : $0 }
                            ),
                            fields: statFields.map { $0.path.replacingOccurrences(of: "\(statsSource)[].", with: "") }
                        )
                    }
                }
            }
            
            // Images section
            if mapping.style.supportsImages {
                Section("Images") {
                    FieldPicker(
                        label: "Source",
                        selection: Binding(
                            get: { mapping.imagesSource ?? "" },
                            set: { mapping.imagesSource = $0.isEmpty ? nil : $0 }
                        ),
                        fields: arrayFields + fields.filter { $0.type == "string" && $0.arrayPath == nil && ($0.path.lowercased().contains("image") || $0.path.lowercased().contains("url")) }.map { $0.path }
                    )
                    
                    // Image position picker (for text style)
                    if mapping.style == "text" {
                        Picker("Position", selection: Binding(
                            get: { mapping.imagePosition ?? "top" },
                            set: { mapping.imagePosition = $0 }
                        )) {
                            Text("Top").tag("top")
                            Text("Bottom").tag("bottom")
                        }
                    }
                }
            }
        }
    }
    
    private var stringFields: [String] {
        fields.filter { $0.type == "string" && $0.arrayPath == nil }
            .map { $0.path }
            .sorted()
    }
    
    private var arrayFields: [String] {
        fields.filter { $0.type == "array" }
            .map { $0.path }
            .sorted()
    }
}

// MARK: - Field Picker Component

struct FieldPicker: View {
    let label: String
    @Binding var selection: String
    let fields: [String]
    
    var body: some View {
        Picker(label, selection: $selection) {
            Text("None").tag("")
            ForEach(fields, id: \.self) { field in
                Text(field).tag(field)
            }
        }
    }
}

// MARK: - Extensions

extension String {
    var supportsItems: Bool {
        ["list", "carousel", "cards", "grid", "summary"].contains(self)
    }
    
    var supportsImages: Bool {
        ["text", "carousel"].contains(self)
    }
}
