import Foundation

// MARK: - Prophecy

struct Prophecy: Identifiable {
    let id: String
    let name: String
    let description: String
    let icon: String // Emoji icon for the prophecy
    let sfSymbol: String
    let status: ProphecyStatus
    var visibility: ProphecyVisibility
    let createdOnDesktop: Bool
    let schedule: String?
    let lastRun: Date?
    var runs: [ProphecyRun] // var so we can update runs after fetching detail
    var outputStyle: OutputStyle // How to render results on mobile
    var imagePosition: String // "top" or "bottom" - where to show images in text layout
    // Legacy fields - kept for backward compatibility but deprecated
    // Use field discovery from runs instead (APIClient.DisplayMapping and APIClient.DiscoveredField)
    var outputMapping: OutputMappingV2? // Deprecated - use display mapping from runs
    var outputSchema: ProphecyOutputSchema? // Deprecated - use field discovery from runs
    // Template info
    let templateId: String?
    let templateCreator: TemplateCreator?
    let isFromSystemTemplate: Bool?

    init(
        id: String = UUID().uuidString,
        name: String,
        description: String,
        icon: String = "✨",
        sfSymbol: String = "sparkles",
        status: ProphecyStatus = .active,
        visibility: ProphecyVisibility = .private,
        createdOnDesktop: Bool = false,
        schedule: String? = nil,
        lastRun: Date? = nil,
        runs: [ProphecyRun] = [],
        outputStyle: OutputStyle = .text,
        imagePosition: String = "top",
        outputMapping: OutputMappingV2? = nil,
        outputSchema: ProphecyOutputSchema? = nil,
        templateId: String? = nil,
        templateCreator: TemplateCreator? = nil,
        isFromSystemTemplate: Bool? = nil
    ) {
        self.id = id
        self.name = name
        self.description = description
        self.icon = icon
        self.sfSymbol = sfSymbol
        self.status = status
        self.visibility = visibility
        self.createdOnDesktop = createdOnDesktop
        self.schedule = schedule
        self.lastRun = lastRun
        self.runs = runs
        self.outputStyle = outputStyle
        self.imagePosition = imagePosition
        self.outputMapping = outputMapping
        self.outputSchema = outputSchema
        self.templateId = templateId
        self.templateCreator = templateCreator
        self.isFromSystemTemplate = isFromSystemTemplate
    }
}

// MARK: - Template Creator

struct TemplateCreator {
    let id: String
    let name: String
    let username: String?
    let image: String?
}

/// How to display prophecy output on mobile
enum OutputStyle: String, CaseIterable, Codable {
    case text = "text"           // Default - nicely formatted text
    case carousel = "carousel"   // Swipeable cards (good for 5+ items)
    case list = "list"           // Bulleted items with icons
    case cards = "cards"         // Stacked cards (good for 2-5 items)
    case grid = "grid"           // Horizontal grid cards (2-3 per row)
    case stats = "stats"         // Big numbers with labels
    case summary = "summary"     // Headline + key points + expandable

    var displayName: String {
        switch self {
        case .text: return "Text"
        case .carousel: return "Carousel"
        case .list: return "List"
        case .cards: return "Cards"
        case .grid: return "Grid"
        case .stats: return "Stats"
        case .summary: return "Summary"
        }
    }

    var icon: String {
        switch self {
        case .text: return "doc.text"
        case .carousel: return "rectangle.stack"
        case .list: return "list.bullet"
        case .cards: return "rectangle.on.rectangle"
        case .grid: return "square.grid.3x2"
        case .stats: return "chart.bar"
        case .summary: return "doc.plaintext"
        }
    }
}

enum ProphecyVisibility: String, CaseIterable {
    case `private` = "private"
    case unlisted = "unlisted"
    case `public` = "public"
    
    var displayText: String {
        switch self {
        case .private: return "Private"
        case .unlisted: return "Unlisted"
        case .public: return "Public"
        }
    }
    
    var icon: String {
        switch self {
        case .private: return "lock.fill"
        case .unlisted: return "link"
        case .public: return "globe"
        }
    }
    
    var description: String {
        switch self {
        case .private: return "Only you can see this"
        case .unlisted: return "Anyone with the link can see"
        case .public: return "Visible on your profile"
        }
    }
}

enum ProphecyStatus: String {
    case active
    case paused
    case error
    case draft
    case archived
    
    var displayText: String {
        switch self {
        case .active: return "Active"
        case .paused: return "Paused"
        case .error: return "Error"
        case .draft: return "Draft"
        case .archived: return "Archived"
        }
    }
    
    var icon: String {
        switch self {
        case .active: return "checkmark.circle.fill"
        case .paused: return "pause.circle.fill"
        case .error: return "exclamationmark.circle.fill"
        case .draft: return "pencil.circle.fill"
        case .archived: return "archivebox.fill"
        }
    }
}

// MARK: - Prophecy Run

struct ProphecyRun: Identifiable {
    let id: String
    let timestamp: Date
    let status: RunStatus
    let resultType: ResultType

    // Content Layers
    let headline: String?           // Layer 1: Always shown (one line)
    let preview: String?            // Layer 2: Card preview (2-4 lines/bullets)
    let items: [ResultItem]?        // Layer 2 alt: Visual items grid
    let stats: [StatItem]?          // Layer 2 alt: Big numbers for stats style
    let images: [String]?           // Layer 2 alt: Image URLs
    let fullContent: String?        // Layer 3: Complete result (expandable)

    // Delivery
    let deliveredTo: String?        // "email", "sms", etc.
    let deliveryNote: String?       // "Full digest with 12 stories"

    // Legacy support
    var resultPreview: String? { preview }

    init(
        id: String = UUID().uuidString,
        timestamp: Date,
        status: RunStatus = .success,
        resultType: ResultType = .text,
        headline: String? = nil,
        preview: String? = nil,
        items: [ResultItem]? = nil,
        stats: [StatItem]? = nil,
        images: [String]? = nil,
        fullContent: String? = nil,
        deliveredTo: String? = nil,
        deliveryNote: String? = nil
    ) {
        self.id = id
        self.timestamp = timestamp
        self.status = status
        self.resultType = resultType
        self.headline = headline
        self.preview = preview
        self.items = items
        self.stats = stats
        self.images = images
        self.fullContent = fullContent
        self.deliveredTo = deliveredTo
        self.deliveryNote = deliveryNote
    }
}

/// Visual item in a result (e.g., clothing piece, stock, etc.)
struct ResultItem: Identifiable {
    let id: String
    let icon: String  // SF Symbol
    let emoji: String? // Optional emoji to display instead of icon
    let label: String
    let sublabel: String?
    let image: String? // Optional image URL (for carousel cards)
    let url: String? // Optional URL to open when item is tapped

    init(id: String = UUID().uuidString, icon: String, emoji: String? = nil, label: String, sublabel: String? = nil, image: String? = nil, url: String? = nil) {
        self.id = id
        self.icon = icon
        self.emoji = emoji
        self.label = label
        self.sublabel = sublabel
        self.image = image
        self.url = url
    }
}

/// Stat item for stats output style (big numbers display)
struct StatItem: Identifiable {
    let id: String
    let value: String      // The big number/value (e.g., "72°", "$1,234", "95%")
    let label: String      // What this value represents (e.g., "Temperature", "Revenue")
    let emoji: String?     // Optional emoji icon
    let trend: StatTrend?  // Optional trend indicator

    init(id: String = UUID().uuidString, value: String, label: String, emoji: String? = nil, trend: StatTrend? = nil) {
        self.id = id
        self.value = value
        self.label = label
        self.emoji = emoji
        self.trend = trend
    }
}

/// Trend direction for stat items
enum StatTrend: String {
    case up = "up"
    case down = "down"
    case neutral = "neutral"

    var icon: String {
        switch self {
        case .up: return "arrow.up"
        case .down: return "arrow.down"
        case .neutral: return "minus"
        }
    }

    var color: String {
        switch self {
        case .up: return "green"
        case .down: return "red"
        case .neutral: return "gray"
        }
    }
}

enum RunStatus {
    case success
    case failed
    case running
}

enum ResultType: String {
    case text
    case message      // For SMS/chat messages
    case items        // For item grids like outfits, spending
    case itemGrid     // Alias for items (legacy)
    case images       // For image generation
    case richCard
    case chart
    case data         // Generic structured data
    case error
}

// MARK: - Template

struct ProphecyTemplate: Identifiable {
    let id: String
    let name: String
    let description: String
    let category: TemplateCategory
    let usedBy: Int
    let icon: String
    let viralHook: String?
    let prompts: [TemplatePrompt]
    // Rating info
    let averageRating: Double?
    let ratingCount: Int?
    // Pin status
    var isPinned: Bool
    
    init(
        id: String = UUID().uuidString,
        name: String,
        description: String,
        category: TemplateCategory,
        usedBy: Int = 0,
        icon: String = "🔮",
        viralHook: String? = nil,
        prompts: [TemplatePrompt] = [],
        averageRating: Double? = nil,
        ratingCount: Int? = nil,
        isPinned: Bool = false
    ) {
        self.id = id
        self.name = name
        self.description = description
        self.category = category
        self.usedBy = usedBy
        self.icon = icon
        self.viralHook = viralHook
        self.prompts = prompts
        self.averageRating = averageRating
        self.ratingCount = ratingCount
        self.isPinned = isPinned
    }
}

// MARK: - Template Prompt

struct TemplatePrompt: Identifiable {
    let id: String
    let type: PromptType
    let label: String
    let placeholder: String?
    let required: Bool
    let defaultValue: String?
    let options: [PromptOption]?
    
    struct PromptOption {
        let value: String
        let label: String
    }
    
    enum PromptType: String {
        case email
        case phone
        case text
        case select
        case schedule
        case time
        case deliveryChannels = "delivery_channels"
        case aiTone = "ai_tone"
        case dataSource = "data_source"
        // New specialized input types
        case city
        case location
        case address
        case date
        case datetime
        case number
        case currency
        case price
    }
}

// MARK: - AI Tone Option

struct AIToneOption: Identifiable {
    let id: String
    let value: String
    let label: String
    let emoji: String
    
    init(value: String, label: String, emoji: String) {
        self.id = value
        self.value = value
        self.label = label
        self.emoji = emoji
    }
}

// MARK: - Delivery Channel

struct DeliveryChannel: Identifiable {
    let id: String
    let value: String
    let label: String
    let sfSymbol: String
    let requiresIntegration: Bool
    let integrationHint: String?
    
    static let allChannels: [DeliveryChannel] = [
        DeliveryChannel(
            id: "push",
            value: "push",
            label: "In-App Notification",
            sfSymbol: "bell.fill",
            requiresIntegration: false,
            integrationHint: nil
        ),
        DeliveryChannel(
            id: "email",
            value: "email",
            label: "Email",
            sfSymbol: "envelope.fill",
            requiresIntegration: false,  // Built-in via ProphecyStack
            integrationHint: nil
        ),
        DeliveryChannel(
            id: "sms",
            value: "sms",
            label: "Text Message",
            sfSymbol: "message.fill",
            requiresIntegration: true,
            integrationHint: "Requires SMS service (Twilio, etc.)"
        ),
    ]
}

// MARK: - ProphecyTemplate sfSymbol extension

extension ProphecyTemplate {
    /// SF Symbol for native iOS iconography
    var sfSymbol: String {
        // Map template names to appropriate SF Symbols
        switch name.lowercased() {
        case let n where n.contains("text") || n.contains("mom"):
            return "message.fill"
        case let n where n.contains("birthday"):
            return "gift.fill"
        case let n where n.contains("friend"):
            return "person.2.fill"
        case let n where n.contains("spending") || n.contains("roast"):
            return "flame.fill"
        case let n where n.contains("subscription"):
            return "creditcard.fill"
        case let n where n.contains("price"):
            return "tag.fill"
        case let n where n.contains("music"):
            return "music.note"
        case let n where n.contains("show") || n.contains("tv"):
            return "tv.fill"
        case let n where n.contains("wear") || n.contains("outfit"):
            return "tshirt.fill"
        case let n where n.contains("leave") || n.contains("traffic"):
            return "car.fill"
        case let n where n.contains("package"):
            return "shippingbox.fill"
        case let n where n.contains("ex "):
            return "eye.fill"
        case let n where n.contains("unfollow"):
            return "person.badge.minus"
        case let n where n.contains("anniversary"):
            return "heart.fill"
        case let n where n.contains("drama") || n.contains("twitter"):
            return "bubble.left.and.bubble.right.fill"
        case let n where n.contains("stock"):
            return "chart.line.uptrend.xyaxis"
        default:
            return category.sfSymbol
        }
    }
}

enum TemplateCategory: String, CaseIterable, Codable {
    // Raw values must match backend API exactly (lowercase)
    case social = "social"
    case money = "money"
    case entertainment = "entertainment"
    case daily = "daily"
    case petty = "petty"
    case dating = "dating"
    case briefings = "briefings"
    
    var displayName: String {
        switch self {
        case .social: return "Social"
        case .money: return "Money"
        case .entertainment: return "Entertainment"
        case .daily: return "Daily Life"
        case .petty: return "Petty"
        case .dating: return "Dating"
        case .briefings: return "Briefings"
        }
    }
    
    var icon: String {
        switch self {
        case .social: return "💕"
        case .money: return "💰"
        case .entertainment: return "🎬"
        case .daily: return "🏃"
        case .petty: return "😈"
        case .dating: return "💘"
        case .briefings: return "📰"
        }
    }
    
    var sfSymbol: String {
        switch self {
        case .social: return "heart.fill"
        case .money: return "dollarsign.circle.fill"
        case .entertainment: return "play.circle.fill"
        case .daily: return "sun.max.fill"
        case .petty: return "eye.fill"
        case .dating: return "heart.circle.fill"
        case .briefings: return "newspaper.fill"
        }
    }
}

// MARK: - User

struct User: Identifiable {
    let id: String
    let name: String
    let email: String
    let avatarURL: URL?
    let subscription: SubscriptionTier
    let prophecyCount: Int
    let prophecyLimit: Int
}

enum SubscriptionTier {
    case free
    case pro
    case team
    
    var displayName: String {
        switch self {
        case .free: return "Free"
        case .pro: return "Pro"
        case .team: return "Team"
        }
    }
    
    var prophecyLimit: Int {
        switch self {
        case .free: return 2
        case .pro: return 10
        case .team: return .max
        }
    }
}

// MARK: - Connected Service
// NOTE: No hardcoded services! All service info comes from the backend/AI.
// The AI dynamically discovers and integrates with ANY API.

struct ConnectedService: Identifiable {
    let id: String
    let provider: String           // e.g., "google", "my-custom-api" - from AI discovery
    let name: String               // Display name from AI discovery
    let icon: String               // SF Symbol or emoji from AI discovery
    let description: String        // Description from AI discovery
    let accounts: [ConnectedAccount]
    
    var isConnected: Bool { !accounts.isEmpty }
    var accountCount: Int { accounts.count }
}

struct ConnectedAccount: Identifiable {
    let id: String
    let identifier: String         // Email, username, or account identifier
    let displayName: String?       // Optional friendly name (e.g., "Personal", "Work")
    let connectedAt: Date
    let scopes: [String]           // What permissions were granted
    let usedByProphecies: [String] // Prophecy IDs using this account
    
    var scopesSummary: String {
        if scopes.count <= 2 {
            return scopes.joined(separator: ", ")
        }
        return "\(scopes.prefix(2).joined(separator: ", ")) +\(scopes.count - 2) more"
    }
}

