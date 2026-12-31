import Foundation

// MARK: - Output Mapping Types

/// Source of a mapped field
enum FieldSource: String, Codable {
    case step
    case variable
    case `static`
}

/// Type of field data
enum FieldType: String, Codable {
    case string
    case number
    case array
    case object
    case boolean
}

/// Transform to apply to field value
enum FieldTransform: String, Codable {
    case none
    case formatCurrency = "format_currency"
    case formatDate = "format_date"
    case truncate
}

// MARK: - Field Mapping

/// A single segment in a concatenated field mapping
/// Can be either a field reference or static text
struct SegmentMapping: Codable, Equatable {
    let type: SegmentType
    let field: FieldSegment?
    let text: String?

    enum SegmentType: String, Codable {
        case field
        case text
    }

    struct FieldSegment: Codable, Equatable {
        let source: FieldSource
        let stepId: String?
        let stepName: String?
        let fieldPath: String
        let fallback: String?
        let transform: FieldTransform?

        init(
            source: FieldSource,
            stepId: String? = nil,
            stepName: String? = nil,
            fieldPath: String,
            fallback: String? = nil,
            transform: FieldTransform? = nil
        ) {
            self.source = source
            self.stepId = stepId
            self.stepName = stepName
            self.fieldPath = fieldPath
            self.fallback = fallback
            self.transform = transform
        }
    }

    init(type: SegmentType, field: FieldSegment? = nil, text: String? = nil) {
        self.type = type
        self.field = field
        self.text = text
    }
}

/// Mapping a single field to an output slot
/// Supports both single field mapping (backward compatible) and concatenated segments
struct FieldMapping: Codable, Equatable {
    // New: Concatenated segments (fields + text)
    let segments: [SegmentMapping]?
    // Legacy: Single field (for backward compatibility)
    let source: FieldSource?
    let stepId: String?
    let stepName: String?
    let fieldPath: String?
    let fallback: String?
    let transform: FieldTransform?

    init(
        source: FieldSource,
        stepId: String? = nil,
        stepName: String? = nil,
        fieldPath: String,
        fallback: String? = nil,
        transform: FieldTransform? = nil
    ) {
        self.segments = nil
        self.source = source
        self.stepId = stepId
        self.stepName = stepName
        self.fieldPath = fieldPath
        self.fallback = fallback
        self.transform = transform
    }

    init(segments: [SegmentMapping]) {
        self.segments = segments
        self.source = nil
        self.stepId = nil
        self.stepName = nil
        self.fieldPath = nil
        self.fallback = nil
        self.transform = nil
    }
}

/// Mapping for item-based slots (list, carousel, cards)
struct ItemSlotMapping: Codable, Equatable {
    let icon: FieldMapping?
    let emoji: FieldMapping?
    let label: FieldMapping
    let sublabel: FieldMapping?
    let image: FieldMapping?

    init(
        icon: FieldMapping? = nil,
        emoji: FieldMapping? = nil,
        label: FieldMapping,
        sublabel: FieldMapping? = nil,
        image: FieldMapping? = nil
    ) {
        self.icon = icon
        self.emoji = emoji
        self.label = label
        self.sublabel = sublabel
        self.image = image
    }
}

/// Mapping for stats slots
struct StatSlotMapping: Codable, Equatable {
    let value: FieldMapping
    let label: FieldMapping
    let emoji: FieldMapping?
    let trend: FieldMapping?

    init(
        value: FieldMapping,
        label: FieldMapping,
        emoji: FieldMapping? = nil,
        trend: FieldMapping? = nil
    ) {
        self.value = value
        self.label = label
        self.emoji = emoji
        self.trend = trend
    }
}

// MARK: - Output Slots

/// All available slots for output styles
struct OutputSlots: Codable, Equatable {
    var headline: FieldMapping?
    var preview: FieldMapping?
    var fullContent: FieldMapping?
    var items: [ItemSlotMapping]?
    var stats: [StatSlotMapping]?
    var images: FieldMapping?

    init(
        headline: FieldMapping? = nil,
        preview: FieldMapping? = nil,
        fullContent: FieldMapping? = nil,
        items: [ItemSlotMapping]? = nil,
        stats: [StatSlotMapping]? = nil,
        images: FieldMapping? = nil
    ) {
        self.headline = headline
        self.preview = preview
        self.fullContent = fullContent
        self.items = items
        self.stats = stats
        self.images = images
    }
}

// MARK: - Available Field

/// Describes a field available for mapping
struct AvailableField: Identifiable, Codable, Equatable {
    let id: String
    let source: FieldSource
    let stepId: String?
    let stepName: String?
    let fieldPath: String
    let fieldType: FieldType
    let sampleValue: AnyCodable?
    let label: String
    let description: String?

    init(
        id: String,
        source: FieldSource,
        stepId: String? = nil,
        stepName: String? = nil,
        fieldPath: String,
        fieldType: FieldType,
        sampleValue: AnyCodable? = nil,
        label: String,
        description: String? = nil
    ) {
        self.id = id
        self.source = source
        self.stepId = stepId
        self.stepName = stepName
        self.fieldPath = fieldPath
        self.fieldType = fieldType
        self.sampleValue = sampleValue
        self.label = label
        self.description = description
    }

    /// Display string for sample value
    var sampleValueDisplay: String {
        guard let sample = sampleValue?.value else { return "—" }
        if let str = sample as? String {
            return str.count > 40 ? String(str.prefix(40)) + "..." : str
        } else if let num = sample as? NSNumber {
            return num.stringValue
        } else if let arr = sample as? [Any] {
            return "[\(arr.count) items]"
        } else if sample is [String: Any] {
            return "{...}"
        }
        return String(describing: sample)
    }
}

// MARK: - Output Mapping

/// Complete output mapping configuration
struct OutputMapping: Codable, Equatable {
    let version: Int
    var style: OutputStyle
    var slots: OutputSlots
    var availableFields: [AvailableField]?

    init(
        version: Int = 1,
        style: OutputStyle,
        slots: OutputSlots = OutputSlots(),
        availableFields: [AvailableField]? = nil
    ) {
        self.version = version
        self.style = style
        self.slots = slots
        self.availableFields = availableFields
    }

    /// Create a default mapping for a style
    static func defaultMapping(for style: OutputStyle) -> OutputMapping {
        OutputMapping(version: 1, style: style, slots: OutputSlots())
    }
}

// MARK: - Slot Definition

/// Definition of a slot for UI rendering
struct SlotDefinition: Identifiable {
    let id: String
    let label: String
    let icon: String  // SF Symbol name
    let isRequired: Bool
    let fieldType: FieldType
    let forStyles: [OutputStyle]

    /// Check if this slot applies to a given style
    func appliesTo(_ style: OutputStyle) -> Bool {
        forStyles.contains(style)
    }
}

/// All slot definitions
struct SlotDefinitions {
    static let all: [SlotDefinition] = [
        // Universal slots
        SlotDefinition(
            id: "headline",
            label: "Headline",
            icon: "character.textbox",
            isRequired: false,
            fieldType: .string,
            forStyles: [.text, .carousel, .list, .cards, .grid, .stats, .summary]
        ),

        // Text/Summary slots
        SlotDefinition(
            id: "preview",
            label: "Preview",
            icon: "doc.text",
            isRequired: false,
            fieldType: .string,
            forStyles: [.text, .summary]
        ),
        SlotDefinition(
            id: "fullContent",
            label: "Full Content",
            icon: "doc.plaintext",
            isRequired: false,
            fieldType: .string,
            forStyles: [.text, .summary]
        ),
        SlotDefinition(
            id: "images",
            label: "Images",
            icon: "photo",
            isRequired: false,
            fieldType: .array,
            forStyles: [.text, .carousel]
        ),

        // Item-based slots
        SlotDefinition(
            id: "items.label",
            label: "Item Title",
            icon: "textformat",
            isRequired: true,
            fieldType: .string,
            forStyles: [.carousel, .list, .cards, .grid, .summary]
        ),
        SlotDefinition(
            id: "items.sublabel",
            label: "Item Subtitle",
            icon: "text.below.photo",
            isRequired: false,
            fieldType: .string,
            forStyles: [.carousel, .list, .cards, .grid]
        ),
        SlotDefinition(
            id: "items.icon",
            label: "Item Icon",
            icon: "square.grid.2x2",
            isRequired: false,
            fieldType: .string,
            forStyles: [.list, .cards, .grid]
        ),
        SlotDefinition(
            id: "items.emoji",
            label: "Item Emoji",
            icon: "face.smiling",
            isRequired: false,
            fieldType: .string,
            forStyles: [.list, .cards, .grid]
        ),
        SlotDefinition(
            id: "items.image",
            label: "Item Image",
            icon: "photo",
            isRequired: false,
            fieldType: .string,
            forStyles: [.carousel, .cards]
        ),

        // Stats slots
        SlotDefinition(
            id: "stats.value",
            label: "Stat Value",
            icon: "number",
            isRequired: true,
            fieldType: .string,
            forStyles: [.stats]
        ),
        SlotDefinition(
            id: "stats.label",
            label: "Stat Label",
            icon: "tag",
            isRequired: true,
            fieldType: .string,
            forStyles: [.stats]
        ),
        SlotDefinition(
            id: "stats.emoji",
            label: "Stat Emoji",
            icon: "face.smiling",
            isRequired: false,
            fieldType: .string,
            forStyles: [.stats]
        ),
        SlotDefinition(
            id: "stats.trend",
            label: "Stat Trend",
            icon: "arrow.up.arrow.down",
            isRequired: false,
            fieldType: .string,
            forStyles: [.stats]
        )
    ]

    /// Get slots for a specific style
    static func slots(for style: OutputStyle) -> [SlotDefinition] {
        all.filter { $0.forStyles.contains(style) }
    }

    /// Get required slots for a style
    static func requiredSlots(for style: OutputStyle) -> [SlotDefinition] {
        all.filter { $0.forStyles.contains(style) && $0.isRequired }
    }
}

// MARK: - API Response Types

/// Response from /available-fields endpoint
struct AvailableFieldsResponse: Codable {
    let prophecyId: String
    let availableFields: [AvailableField]
    let currentMapping: OutputMapping?
    let currentStyle: String
    let hasRunData: Bool

    var outputStyle: OutputStyle {
        OutputStyle(rawValue: currentStyle) ?? .text
    }

    enum CodingKeys: String, CodingKey {
        case prophecyId
        case availableFields
        case currentMapping
        case currentStyle
        case hasRunData
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        prophecyId = try container.decode(String.self, forKey: .prophecyId)
        availableFields = try container.decode([AvailableField].self, forKey: .availableFields)
        currentStyle = try container.decode(String.self, forKey: .currentStyle)
        hasRunData = try container.decode(Bool.self, forKey: .hasRunData)

        // Try to decode currentMapping with detailed error logging
        do {
            currentMapping = try container.decodeIfPresent(OutputMapping.self, forKey: .currentMapping)
            if currentMapping != nil {
                print("[AvailableFieldsResponse] Successfully decoded currentMapping")
            } else {
                print("[AvailableFieldsResponse] currentMapping is nil (not present in response or null)")
            }
        } catch {
            print("[AvailableFieldsResponse] Failed to decode currentMapping: \(error)")
            // Try to get raw JSON for debugging
            if let rawData = try? container.decodeIfPresent(AnyCodable.self, forKey: .currentMapping) {
                print("[AvailableFieldsResponse] Raw currentMapping value: \(rawData.value)")
            }
            currentMapping = nil
        }
    }
}

// MARK: - AnyCodable Helper

/// Type-erased Codable wrapper for sample values
struct AnyCodable: Codable, Equatable {
    let value: Any

    init(_ value: Any) {
        self.value = value
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()

        if container.decodeNil() {
            value = NSNull()
        } else if let bool = try? container.decode(Bool.self) {
            value = bool
        } else if let int = try? container.decode(Int.self) {
            value = int
        } else if let double = try? container.decode(Double.self) {
            value = double
        } else if let string = try? container.decode(String.self) {
            value = string
        } else if let array = try? container.decode([AnyCodable].self) {
            value = array.map { $0.value }
        } else if let dict = try? container.decode([String: AnyCodable].self) {
            value = dict.mapValues { $0.value }
        } else {
            value = NSNull()
        }
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()

        switch value {
        case is NSNull:
            try container.encodeNil()
        case let bool as Bool:
            try container.encode(bool)
        case let int as Int:
            try container.encode(int)
        case let double as Double:
            try container.encode(double)
        case let string as String:
            try container.encode(string)
        case let array as [Any]:
            try container.encode(array.map { AnyCodable($0) })
        case let dict as [String: Any]:
            try container.encode(dict.mapValues { AnyCodable($0) })
        default:
            try container.encodeNil()
        }
    }

    static func == (lhs: AnyCodable, rhs: AnyCodable) -> Bool {
        // Simple equality for common types
        switch (lhs.value, rhs.value) {
        case (is NSNull, is NSNull):
            return true
        case (let l as Bool, let r as Bool):
            return l == r
        case (let l as Int, let r as Int):
            return l == r
        case (let l as Double, let r as Double):
            return l == r
        case (let l as String, let r as String):
            return l == r
        default:
            return false
        }
    }
}

// MARK: - Legacy Types (Deprecated - Use APIClient.DisplayMapping and APIClient.DiscoveredField instead)
// These types are kept for backward compatibility but should not be used in new code.
// The simplified output mapping system uses APIClient.DisplayMapping and field discovery from runs.

/// Output schema declaration (v2 - deprecated)
/// Use field discovery from runs instead (APIClient.DiscoveredField)
@available(*, deprecated, message: "Use field discovery from runs instead. Fields are automatically discovered from actual output.")
struct ProphecyOutputSchema: Codable, Equatable {
    let version: Int
    let fields: [OutputFieldDeclaration]
    
    init(version: Int = 1, fields: [OutputFieldDeclaration]) {
        self.version = version
        self.fields = fields
    }
}

/// Field declaration in output schema (deprecated)
@available(*, deprecated, message: "Use APIClient.DiscoveredField from run data instead")
struct OutputFieldDeclaration: Codable, Equatable {
    let key: String
    let type: FieldType
    let description: String?
    let itemSchema: [String: String]?  // For arrays: ["label": "string", "image": "string?"]
    let optional: Bool
    
    init(
        key: String,
        type: FieldType,
        description: String? = nil,
        itemSchema: [String: String]? = nil,
        optional: Bool = false
    ) {
        self.key = key
        self.type = type
        self.description = description
        self.itemSchema = itemSchema
        self.optional = optional
    }
}

/// Output Mapping V2 - Template-based (deprecated)
/// Use APIClient.DisplayMapping with field discovery from runs instead
@available(*, deprecated, message: "Use APIClient.DisplayMapping with field discovery from runs instead. No template syntax needed.")
struct OutputMappingV2: Codable, Equatable {
    let version: Int
    var style: OutputStyle
    
    // Universal slots (template strings)
    var headline: String?
    var preview: String?
    var fullContent: String?
    
    // Items configuration
    var itemsSource: String?
    var itemLabel: String?
    var itemSublabel: String?
    var itemImage: String?
    var itemEmoji: String?
    var itemIcon: String?
    
    // Stats configuration
    var statsSource: String?
    var statValue: String?
    var statLabel: String?
    var statEmoji: String?
    var statTrend: String?
    
    // Images configuration
    var imagesSource: String?
    
    init(
        version: Int = 2,
        style: OutputStyle,
        headline: String? = nil,
        preview: String? = nil,
        fullContent: String? = nil,
        itemsSource: String? = nil,
        itemLabel: String? = nil,
        itemSublabel: String? = nil,
        itemImage: String? = nil,
        itemEmoji: String? = nil,
        itemIcon: String? = nil,
        statsSource: String? = nil,
        statValue: String? = nil,
        statLabel: String? = nil,
        statEmoji: String? = nil,
        statTrend: String? = nil,
        imagesSource: String? = nil
    ) {
        self.version = version
        self.style = style
        self.headline = headline
        self.preview = preview
        self.fullContent = fullContent
        self.itemsSource = itemsSource
        self.itemLabel = itemLabel
        self.itemSublabel = itemSublabel
        self.itemImage = itemImage
        self.itemEmoji = itemEmoji
        self.itemIcon = itemIcon
        self.statsSource = statsSource
        self.statValue = statValue
        self.statLabel = statLabel
        self.statEmoji = statEmoji
        self.statTrend = statTrend
        self.imagesSource = imagesSource
    }
}
