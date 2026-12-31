import SwiftUI
import Foundation

/// Main output mapping editor (simplified - no template syntax)
/// DEPRECATED: This view is kept for backward compatibility but should use SimpleMappingEditor directly
struct OutputStyleMapperView: View {
    @Binding var displayMapping: APIClient.DisplayMapping
    let discoveredFields: [APIClient.DiscoveredField]
    var onSave: ((APIClient.DisplayMapping) -> Void)?
    var prophecyId: String?
    
    var body: some View {
        SimpleMappingEditor(
            mapping: $displayMapping,
            fields: discoveredFields
        )
        .toolbar {
            ToolbarItem(placement: .navigationBarTrailing) {
                if let onSave = onSave {
                    Button("Save") {
                        onSave(displayMapping)
                    }
                }
            }
        }
    }
}
