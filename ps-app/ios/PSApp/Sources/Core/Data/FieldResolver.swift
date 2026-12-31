import Foundation

/// Helper functions to resolve field values from output using paths
struct FieldResolver {
    /// Convert a scalar value (string, number, bool) to string, returns nil for arrays/objects
    private static func stringFromScalar(_ value: Any) -> String? {
        // Reject arrays and dictionaries
        if value is [Any] || value is [String: Any] {
            return nil
        }
        // Accept strings directly
        if let str = value as? String {
            // Reject obvious serialization artifacts
            if str.contains("[object Object]") || str.hasPrefix("[") && str.hasSuffix("]") {
                return nil
            }
            return str.isEmpty ? nil : str
        }
        // Accept numbers and bools
        if let num = value as? NSNumber {
            return num.stringValue
        }
        // Fallback for other types
        let str = String(describing: value)
        if str.contains("[object Object]") || str == "nil" || str == "null" {
            return nil
        }
        return str.isEmpty ? nil : str
    }
    
    /// Validate that a string looks like a valid image URL
    private static func isValidImageUrl(_ urlString: String?) -> Bool {
        guard let urlString = urlString, !urlString.isEmpty else { return false }
        // Must be a proper URL
        guard URL(string: urlString) != nil else { return false }
        // Should start with http/https or be a data URL
        let lowercased = urlString.lowercased()
        return lowercased.hasPrefix("http://") || lowercased.hasPrefix("https://") || lowercased.hasPrefix("data:")
    }
    /// Get a value from output using a field path
    /// Supports nested paths like "user.profile.email"
    /// Also handles _display objects transparently (for flattened paths)
    static func getValue(from output: [String: Any], path: String) -> Any? {
        if path.isEmpty { return nil }
        
        let parts = path.components(separatedBy: ".")
        var current: Any? = output
        
        for part in parts {
            guard let dict = current as? [String: Any] else { return nil }
            
            // First try direct access
            if let value = dict[part] {
                current = value
            }
            // If not found, check if there's a _display object containing this field
            else if let displayDict = dict["_display"] as? [String: Any],
                    let value = displayDict[part] {
                current = value
            }
            else {
                return nil
            }
        }
        
        return current
    }
    
    /// Get an array from output using a field path
    static func getArray(from output: [String: Any], path: String) -> [Any]? {
        guard let value = getValue(from: output, path: path),
              let array = value as? [Any] else {
            return nil
        }
        return array
    }
    
    /// Get a value from an array item using relative path
    /// Example: item = { name: "Task", due: "Today" }, path = "name" -> "Task"
    static func getItemValue(from item: [String: Any], path: String) -> Any? {
        return getValue(from: item, path: path)
    }
    
    /// Resolve display mapping to rendered content
    static func resolveDisplayMapping(
        display: APIClient.DisplayMapping,
        output: [String: Any]
    ) -> (headline: String?, preview: String?, fullContent: String?, items: [APIClient.ProphecyRunResponse.RunItem]?, stats: [APIClient.ProphecyRunResponse.RunStat]?, images: [String]?, resultType: String) {
        
        var headline: String? = nil
        var preview: String? = nil
        var fullContent: String? = nil
        var items: [APIClient.ProphecyRunResponse.RunItem]? = nil
        var stats: [APIClient.ProphecyRunResponse.RunStat]? = nil
        var images: [String]? = nil
        var resultType = "text"
        
        // Headline - only accept scalar values (string, number, bool), not arrays/objects
        if let headlinePath = display.headline,
           let value = getValue(from: output, path: headlinePath) {
            headline = stringFromScalar(value)
        }
        
        // Preview - only accept scalar values
        if let previewPath = display.preview,
           let value = getValue(from: output, path: previewPath) {
            preview = stringFromScalar(value)
        }
        
        // Full Content - only accept scalar values
        if let contentPath = display.fullContent,
           let value = getValue(from: output, path: contentPath) {
            fullContent = stringFromScalar(value)
        }
        
        // Items
        if let itemsSource = display.itemsSource,
           let itemsArray = getArray(from: output, path: itemsSource) {
            resultType = "items"
            
            // Pre-fetch images array if imagesSource is set (for fallback matching by index)
            var imagesArray: [String]? = nil
            if let imgSource = display.imagesSource,
               let imgs = getArray(from: output, path: imgSource) {
                imagesArray = imgs.compactMap { img -> String? in
                    var urlString: String?
                    if let str = img as? String {
                        urlString = str
                    } else if let dict = img as? [String: Any] {
                        urlString = (dict["url"] ?? dict["image"] ?? dict["imageUrl"] ?? dict["src"]) as? String
                    }
                    return isValidImageUrl(urlString) ? urlString : nil
                }
            }
            
            items = itemsArray.enumerated().compactMap { (index, item) -> APIClient.ProphecyRunResponse.RunItem? in
                guard let itemDict = item as? [String: Any] else { return nil }
                
                let labelValue = display.itemLabel.flatMap { getItemValue(from: itemDict, path: $0) }
                let label = stringFromScalar(labelValue ?? "") ?? ""
                // Get sublabel value and convert to string (handles numbers, dates, etc.)
                let sublabelValue = display.itemSublabel.flatMap { getItemValue(from: itemDict, path: $0) }
                let sublabel: String? = sublabelValue.flatMap { stringFromScalar($0) }
                
                // Try itemImage first (field inside each item)
                var image = display.itemImage.flatMap { getItemValue(from: itemDict, path: $0) }.flatMap { value -> String? in
                    if let str = value as? String, isValidImageUrl(str) { return str }
                    return nil
                }
                
                // Fallback: if no itemImage but we have imagesSource array, match by index
                if image == nil, let imgs = imagesArray, index < imgs.count {
                    let imgUrl = imgs[index]
                    if isValidImageUrl(imgUrl) {
                        image = imgUrl
                    }
                }
                
                // Another fallback: check common image field names directly on the item (NOT "url" - too generic)
                if image == nil {
                    let candidates = [itemDict["imageUrl"], itemDict["image"], itemDict["img"], itemDict["thumbnail"], itemDict["picture"], itemDict["artwork"], itemDict["cover"]]
                    for candidate in candidates {
                        if let str = candidate as? String, isValidImageUrl(str) {
                            image = str
                            break
                        }
                    }
                }
                
                // Get emoji/icon values - only accept scalar values
                let emojiValue = display.itemEmoji.flatMap { getItemValue(from: itemDict, path: $0) }
                let emoji: String? = emojiValue.flatMap { stringFromScalar($0) }
                
                let iconValue = display.itemIcon.flatMap { getItemValue(from: itemDict, path: $0) }
                let icon = iconValue.flatMap { stringFromScalar($0) } ?? "circle"
                
                // Get URL - try itemUrl field first, then common URL field names
                var url: String? = display.itemUrl.flatMap { getItemValue(from: itemDict, path: $0) }.flatMap { stringFromScalar($0) }
                if url == nil {
                    // Fallback: check common URL field names
                    let urlCandidates = [itemDict["url"], itemDict["link"], itemDict["href"], itemDict["webUrl"]]
                    for candidate in urlCandidates {
                        if let str = candidate as? String, !str.isEmpty, URL(string: str) != nil {
                            url = str
                            break
                        }
                    }
                }
                
                return APIClient.ProphecyRunResponse.RunItem(
                    icon: icon,
                    emoji: emoji,
                    label: String(describing: label),
                    sublabel: sublabel,
                    image: image,
                    url: url
                )
            }
        }
        
        // Stats
        if let statsSource = display.statsSource,
           let statsArray = getArray(from: output, path: statsSource) {
            resultType = "stats"
            stats = statsArray.compactMap { stat -> APIClient.ProphecyRunResponse.RunStat? in
                guard let statDict = stat as? [String: Any] else { return nil }
                
                // Get values and convert to strings - only accept scalar values
                let valueRaw = display.statValue.flatMap { getItemValue(from: statDict, path: $0) }
                let labelRaw = display.statLabel.flatMap { getItemValue(from: statDict, path: $0) }
                let emojiRaw = display.statEmoji.flatMap { getItemValue(from: statDict, path: $0) }
                let trendRaw = display.statTrend.flatMap { getItemValue(from: statDict, path: $0) }
                
                return APIClient.ProphecyRunResponse.RunStat(
                    value: stringFromScalar(valueRaw ?? "") ?? "",
                    label: labelRaw.flatMap { stringFromScalar($0) } ?? "",
                    emoji: emojiRaw.flatMap { stringFromScalar($0) },
                    trend: trendRaw.flatMap { stringFromScalar($0) }
                )
            }
        }
        
        // Images - validate all URLs
        if let imagesSource = display.imagesSource {
            if let imagesArray = getArray(from: output, path: imagesSource) {
                images = imagesArray.compactMap { img -> String? in
                    var urlString: String?
                    if let str = img as? String {
                        urlString = str
                    } else if let dict = img as? [String: Any] {
                        urlString = (dict["url"] ?? dict["image"] ?? dict["imageUrl"] ?? dict["src"]) as? String
                    }
                    return isValidImageUrl(urlString) ? urlString : nil
                }
                if images?.isEmpty == false {
                    resultType = "images"
                }
            } else if let imageValue = getValue(from: output, path: imagesSource) as? String,
                      isValidImageUrl(imageValue) {
                images = [imageValue]
                resultType = "images"
            }
        }
        
        return (headline, preview, fullContent, items, stats, images, resultType)
    }
}
