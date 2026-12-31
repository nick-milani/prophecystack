import Foundation

/// Mock data for UI development
struct MockData {
    
    // MARK: - Mock User
    
    static let currentUser = User(
        id: "user_1",
        name: "Demo",
        email: "demo@example.com",
        avatarURL: nil,
        subscription: .free,
        prophecyCount: 1,
        prophecyLimit: 2
    )
    
    // MARK: - Mock Prophecies
    
    static let prophecies: [Prophecy] = [
        Prophecy(
            name: "What to Wear",
            description: "Every morning at 7am, get outfit suggestions based on weather",
            icon: "👕",
            sfSymbol: "cloud.sun.fill",
            status: ProphecyStatus.active,
            createdOnDesktop: false,
            schedule: "Daily at 7:00 AM",
            lastRun: Date().addingTimeInterval(-7200),
            runs: [
                ProphecyRun(
                    timestamp: Date().addingTimeInterval(-7200),
                    resultType: .itemGrid,
                    headline: "72°F, Partly Cloudy",
                    items: [
                        ResultItem(icon: "tshirt.fill", emoji: "🧥", label: "Light Jacket", sublabel: nil),
                        ResultItem(icon: "figure.walk", emoji: "👖", label: "Jeans", sublabel: nil),
                        ResultItem(icon: "shoe.fill", emoji: "👟", label: "Sneakers", sublabel: nil)
                    ],
                    fullContent: """
                    TODAY'S WEATHER: 72°F, Partly Cloudy
                    
                    Morning: 65°F, cool start
                    Afternoon: 72°F, warming up
                    Evening: 68°F, mild
                    
                    RECOMMENDED OUTFIT:
                    • Light jacket - Perfect for the cool morning, easy to remove later
                    • Jeans - Versatile for the temperature range
                    • Sneakers - Comfortable for walking, dry conditions expected
                    
                    💡 TIP: Layers are key today! The morning will be cool but it warms up nicely by noon.
                    """
                ),
                ProphecyRun(
                    timestamp: Date().addingTimeInterval(-93600),
                    resultType: .itemGrid,
                    headline: "65°F, Rainy",
                    items: [
                        ResultItem(icon: "cloud.rain.fill", emoji: "🧥", label: "Raincoat", sublabel: nil),
                        ResultItem(icon: "figure.walk", emoji: "👖", label: "Dark Jeans", sublabel: nil),
                        ResultItem(icon: "shoe.fill", emoji: "🥾", label: "Boots", sublabel: nil)
                    ],
                    fullContent: "Full weather breakdown and outfit reasoning for rainy day..."
                )
            ]
        ),
        Prophecy(
            name: "Spending Roast",
            description: "Weekly summary of spending with AI commentary",
            icon: "🔥",
            sfSymbol: "creditcard.fill",
            status: ProphecyStatus.active,
            createdOnDesktop: false,
            schedule: "Sundays at 9:00 AM",
            lastRun: Date().addingTimeInterval(-86400),
            runs: [
                ProphecyRun(
                    timestamp: Date().addingTimeInterval(-86400),
                    resultType: .itemGrid,
                    headline: "$847 spent this week",
                    items: [
                        ResultItem(icon: "cup.and.saucer.fill", emoji: "☕️", label: "$89", sublabel: "Coffee"),
                        ResultItem(icon: "cart.fill", emoji: "🛒", label: "$312", sublabel: "Groceries"),
                        ResultItem(icon: "fork.knife", emoji: "🍽️", label: "$156", sublabel: "Dining")
                    ],
                    deliveredTo: nil
                )
            ],
            templateId: nil,
            templateCreator: nil,
            isFromSystemTemplate: nil
        )
    ]
    
    // MARK: - Mock Templates
    // DEPRECATED: Templates are now stored in the database as DynamicTemplate entries
    // All MockData templates have been migrated to the database via migrate-mock-templates.ts
    // This section has been removed - templates are fetched from the API
    // MARK: - Mock Connected Services
    // NOTE: In production, this comes from the API - the AI discovers and configures these dynamically.
    // No hardcoded "available services" list - the AI can connect to ANY API.
    
    static let connectedServices: [ConnectedService] = [
        // Example: AI discovered and connected Google for this user
        ConnectedService(
            id: "google",
            provider: "google",
            name: "Google",
            icon: "g.circle.fill",
            description: "Gmail, Calendar, Drive",
            accounts: [
                ConnectedAccount(
                    id: "google_1",
                    identifier: "demo@gmail.com",
                    displayName: "Personal",
                    connectedAt: Date().addingTimeInterval(-604800),
                    scopes: ["Gmail read/send", "Calendar read", "Contacts read"],
                    usedByProphecies: ["1", "2"]
                ),
                ConnectedAccount(
                    id: "google_2",
                    identifier: "demo@company.com",
                    displayName: "Work",
                    connectedAt: Date().addingTimeInterval(-172800),
                    scopes: ["Gmail read/send", "Calendar read/write", "Drive read"],
                    usedByProphecies: ["2"]
                )
            ]
        ),
        // Example: AI discovered and connected Twitter for this user
        ConnectedService(
            id: "twitter",
            provider: "twitter",
            name: "X (Twitter)",
            icon: "at.circle.fill",
            description: "Tweets, DMs, Following",
            accounts: [
                ConnectedAccount(
                    id: "twitter_1",
                    identifier: "@nickhandle",
                    displayName: nil,
                    connectedAt: Date().addingTimeInterval(-86400),
                    scopes: ["Read tweets", "Read DMs"],
                    usedByProphecies: ["2"]
                )
            ]
        ),
        // Example: AI discovered and connected Apple Calendar
        ConnectedService(
            id: "apple_calendar",
            provider: "apple-calendar",
            name: "Apple Calendar",
            icon: "calendar",
            description: "Events, Reminders",
            accounts: [
                ConnectedAccount(
                    id: "apple_1",
                    identifier: "iCloud",
                    displayName: nil,
                    connectedAt: Date().addingTimeInterval(-1209600),
                    scopes: ["Calendar read/write", "Reminders read"],
                    usedByProphecies: ["1"]
                )
            ]
        )
    ]
}

// MARK: - Helpers

extension Date {
    var timeAgoDisplay: String {
        let formatter = RelativeDateTimeFormatter()
        formatter.unitsStyle = .abbreviated
        return formatter.localizedString(for: self, relativeTo: Date())
    }
}
