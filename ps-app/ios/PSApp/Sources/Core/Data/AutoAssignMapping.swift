import Foundation

/// Auto-assign fields to display slots based on field names
/// This mirrors the backend autoAssignMapping logic
struct AutoAssignMapping {
    /// Auto-assign a display mapping from discovered fields
    static func assign(fields: [APIClient.DiscoveredField], currentStyle: String) -> APIClient.DisplayMapping {
        var mapping = APIClient.DisplayMapping(style: currentStyle)
        
        // Find headline (first match wins)
        if let headlineField = findFieldByPatterns(fields, patterns: ["title", "headline", "name", "subject", "header"], type: "string") {
            mapping.headline = headlineField.path
        }
        
        // Find preview
        if let previewField = findFieldByPatterns(fields, patterns: ["preview", "summary", "description", "content", "body", "text", "message"], type: "string") {
            mapping.preview = previewField.path
        }
        
        // Find fullContent
        if let fullContentField = findFieldByPatterns(fields, patterns: ["fullContent", "full_content", "full", "content", "body", "text"], type: "string"),
           fullContentField.path != mapping.preview {
            mapping.fullContent = fullContentField.path
        }
        
        // Find items source (first array of objects)
        if let itemsSourceField = findFieldByPatterns(fields, patterns: ["items", "results", "data", "entries", "list", "records", "tasks", "forecast", "cards"], type: "array") {
            mapping.itemsSource = itemsSourceField.path
            
            // Find item fields (relative to the array)
            let itemFields = fields.filter { $0.arrayPath == itemsSourceField.path }
            
            if let itemLabelField = findFieldByPatterns(itemFields, patterns: ["label", "name", "title", "text", "value"], type: "string") {
                // Extract field name from path like "items[].name" -> "name"
                mapping.itemLabel = itemLabelField.path.replacingOccurrences(of: "\(itemsSourceField.path)[].", with: "")
            }
            
            if let itemSublabelField = findFieldByPatterns(itemFields, patterns: ["sublabel", "subtitle", "description", "detail", "secondary"], type: "string") {
                mapping.itemSublabel = itemSublabelField.path.replacingOccurrences(of: "\(itemsSourceField.path)[].", with: "")
            }
            
            if let itemImageField = findFieldByPatterns(itemFields, patterns: ["image", "imageUrl", "img", "photo", "thumbnail", "picture", "url"], type: "string") {
                mapping.itemImage = itemImageField.path.replacingOccurrences(of: "\(itemsSourceField.path)[].", with: "")
            }
            
            var itemEmojiPath: String? = nil
            if let itemEmojiField = findFieldByPatterns(itemFields, patterns: ["emoji", "icon", "symbol"], type: "string") {
                itemEmojiPath = itemEmojiField.path.replacingOccurrences(of: "\(itemsSourceField.path)[].", with: "")
                mapping.itemEmoji = itemEmojiPath
            }
            
            if let itemIconField = findFieldByPatterns(itemFields, patterns: ["icon", "sfSymbol", "symbol"], type: "string") {
                let itemIconPath = itemIconField.path.replacingOccurrences(of: "\(itemsSourceField.path)[].", with: "")
                if itemIconPath != itemEmojiPath {
                    mapping.itemIcon = itemIconPath
                }
            }
        }
        
        // Find stats source
        if let statsSourceField = findFieldByPatterns(fields, patterns: ["stats", "metrics", "numbers", "kpis", "values"], type: "array") {
            mapping.statsSource = statsSourceField.path
            
            let statFields = fields.filter { $0.arrayPath == statsSourceField.path }
            
            if let statValueField = findFieldByPatterns(statFields, patterns: ["value", "amount", "count", "number"], types: ["string", "number"]) {
                mapping.statValue = statValueField.path.replacingOccurrences(of: "\(statsSourceField.path)[].", with: "")
            }
            
            if let statLabelField = findFieldByPatterns(statFields, patterns: ["label", "name", "title"], type: "string") {
                mapping.statLabel = statLabelField.path.replacingOccurrences(of: "\(statsSourceField.path)[].", with: "")
            }
            
            if let statEmojiField = findFieldByPatterns(statFields, patterns: ["emoji", "icon"], type: "string") {
                mapping.statEmoji = statEmojiField.path.replacingOccurrences(of: "\(statsSourceField.path)[].", with: "")
            }
            
            if let statTrendField = findFieldByPatterns(statFields, patterns: ["trend", "direction", "change"], type: "string") {
                mapping.statTrend = statTrendField.path.replacingOccurrences(of: "\(statsSourceField.path)[].", with: "")
            }
        }
        
        // Find images source
        if let imagesSourceField = findFieldByPatterns(fields, patterns: ["images", "photos", "pictures"], type: "array") {
            mapping.imagesSource = imagesSourceField.path
        }
        
        return mapping
    }
    
    /// Find a field matching any of the given patterns
    private static func findFieldByPatterns(
        _ fields: [APIClient.DiscoveredField],
        patterns: [String],
        type: String
    ) -> APIClient.DiscoveredField? {
        for pattern in patterns {
            if let field = fields.first(where: { field in
                field.type == type &&
                (field.path.lowercased().contains(pattern.lowercased()) ||
                 field.path.lowercased() == pattern.lowercased())
            }) {
                return field
            }
        }
        return nil
    }
    
    /// Find a field matching any of the given patterns (supports multiple types)
    private static func findFieldByPatterns(
        _ fields: [APIClient.DiscoveredField],
        patterns: [String],
        types: [String]
    ) -> APIClient.DiscoveredField? {
        for pattern in patterns {
            for type in types {
                if let field = fields.first(where: { field in
                    field.type == type &&
                    (field.path.lowercased().contains(pattern.lowercased()) ||
                     field.path.lowercased() == pattern.lowercased())
                }) {
                    return field
                }
            }
        }
        return nil
    }
}
