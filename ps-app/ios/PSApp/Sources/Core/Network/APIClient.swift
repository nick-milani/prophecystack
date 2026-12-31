import Foundation

/// API Client for ProphecyStack backend
class APIClient {
    static let shared = APIClient()
    
    #if DEBUG
    // Use production for physical devices, localhost for simulator
    private var baseURL: String {
        #if targetEnvironment(simulator)
        return "http://127.0.0.1:3000/api"
        #else
        // Physical device can't reach localhost - use production
        return "https://prophecystack.ai/api"
        #endif
    }
    #else
    private let baseURL = "https://prophecystack.ai/api"
    #endif
    
    // Custom URLSession for agent requests with longer timeout (5 minutes)
    // Agent requests can take a long time due to AI processing
    private lazy var agentSession: URLSession = {
        let configuration = URLSessionConfiguration.default
        configuration.timeoutIntervalForRequest = 300 // 5 minutes
        configuration.timeoutIntervalForResource = 300 // 5 minutes
        return URLSession(configuration: configuration)
    }()
    
    private init() {}
    
    enum APIError: Error, LocalizedError {
        case invalidURL
        case networkError(Error)
        case invalidResponse
        case httpError(Int, String?)
        case decodingError(Error)
        case unauthorized
        case serverError(String)
        
        var errorDescription: String? {
            switch self {
            case .invalidURL:
                return "Invalid URL"
            case .networkError(let error):
                return error.localizedDescription
            case .invalidResponse:
                return "Invalid server response"
            case .httpError(let code, let message):
                return message ?? "HTTP error \(code)"
            case .decodingError:
                return "Failed to decode response"
            case .unauthorized:
                return "Please log in again"
            case .serverError(let message):
                return message
            }
        }
    }
    
    // MARK: - Auth Endpoints
    
    struct AuthResponse: Codable {
        let user: MobileUser?
        let accessToken: String
        let refreshToken: String
        let expiresIn: Int
    }
    
    struct MobileUser: Codable {
        let id: String
        let email: String
        let username: String?
        let displayName: String?
        let name: String? // Deprecated, use displayName
        let profilePictureUrl: String?
        let isOnboarded: Bool
        let needsUsername: Bool? // True for OAuth users who need to set username
        let subscription: Subscription?
        
        struct Subscription: Codable {
            let tier: String
            let prophecyLimit: Int
            let prophecyCount: Int
        }
    }
    
    struct ErrorResponse: Codable {
        let error: String
    }
    
    func register(email: String, password: String, username: String, name: String?) async throws -> AuthResponse {
        var body: [String: Any] = [
            "email": email,
            "password": password,
            "username": username
        ]
        if let name = name {
            body["name"] = name
        }
        
        return try await post("/auth/mobile/register", body: body)
    }
    
    // MARK: - Username Availability
    
    struct UsernameCheckResponse: Codable {
        let available: Bool
        let error: String?
        let username: String?
    }
    
    func checkUsernameAvailability(username: String) async throws -> UsernameCheckResponse {
        let encodedUsername = username.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? username
        let path = "/mobile/users/check-username?username=\(encodedUsername)"
        print("[APIClient] Checking username availability: \(baseURL)\(path)")
        return try await get(path)
    }
    
    func setUsername(username: String, accessToken: String) async throws -> SetUsernameResponse {
        return try await post("/mobile/users/set-username", body: ["username": username], accessToken: accessToken)
    }
    
    struct SetUsernameResponse: Codable {
        let success: Bool
        let username: String?
        let displayName: String?
        let error: String?
    }
    
    // Change username (for existing users)
    struct ChangeUsernameResponse: Codable {
        let success: Bool?
        let oldUsername: String?
        let newUsername: String?
        let message: String?
        let error: String?
        let requiresConfirmation: Bool?
    }
    
    struct UsernameInfoResponse: Codable {
        let username: String?
        let displayName: String?
        let canChange: Bool
        let warning: String?
    }
    
    func getUsernameInfo(accessToken: String) async throws -> UsernameInfoResponse {
        return try await get("/mobile/users/change-username", accessToken: accessToken)
    }
    
    func changeUsername(newUsername: String, confirmChange: Bool, accessToken: String) async throws -> ChangeUsernameResponse {
        return try await post("/mobile/users/change-username", body: [
            "newUsername": newUsername,
            "confirmChange": confirmChange
        ], accessToken: accessToken)
    }
    
    func login(email: String, password: String) async throws -> AuthResponse {
        let body = [
            "email": email,
            "password": password
        ]
        
        return try await post("/auth/mobile/login", body: body)
    }
    
    func refreshToken(_ refreshToken: String) async throws -> AuthResponse {
        let body = ["refreshToken": refreshToken]
        return try await post("/auth/mobile/refresh", body: body)
    }
    
    func getCurrentUser(accessToken: String) async throws -> MobileUser {
        struct Response: Codable {
            let user: MobileUser
        }
        let response: Response = try await get("/auth/mobile/me", accessToken: accessToken)
        return response.user
    }
    
    func logout(accessToken: String) async throws {
        let _: EmptyResponse = try await post("/auth/mobile/logout", body: [:], accessToken: accessToken)
    }
    
    // MARK: - Google OAuth
    
    struct GoogleAuthResponse: Codable {
        let authUrl: String
        let state: String
    }
    
    func getGoogleAuthUrl() async throws -> String {
        print("[APIClient] Getting Google auth URL...")
        do {
            let response: GoogleAuthResponse = try await get("/mobile/auth/google?returnScheme=psapp")
            print("[APIClient] Got Google auth URL successfully")
            return response.authUrl
        } catch {
            print("[APIClient] Failed to get Google auth URL: \(error)")
            throw error
        }
    }
    
    // MARK: - Prophecy Endpoints
    
    // Latest run data included in prophecy list for home screen cards
    struct LatestRunData: Codable {
        let id: String
        let status: String
        let startedAt: Date
        let completedAt: Date?
        let headline: String?
        let preview: String?
        let fullContent: String? // Full content for detail views
        let resultType: String?
        let items: [RunResultItem]?
        let stats: [RunStatItem]? // For stats output style
        let images: [String]?
        let deliveredTo: String?
    }

    struct RunResultItem: Codable {
        let icon: String?
        let emoji: String?
        let label: String
        let sublabel: String?
        let image: String? // Optional image URL (for carousel cards)
        let url: String? // Optional URL to open when item is tapped
    }

    struct RunStatItem: Codable {
        let value: String
        let label: String
        let emoji: String?
        let trend: String?
    }
    
    struct ProphecyListItem: Codable, Identifiable {
        let id: String
        let name: String
        let description: String
        let icon: String? // Emoji icon for the prophecy
        let visibility: String? // private, unlisted, public
        let createdFrom: String? // 'mobile' or 'desktop'
        let outputStyle: String? // How to display results: text, carousel, list, cards, stats, summary
        let imagePosition: String? // "top" or "bottom" - where to show images (default: top)
        let workspace: String
        let workspaceId: String
        let status: String
        let lastRun: Date?
        let latestRun: LatestRunData? // Full run data for home screen
        let schedule: String? // Human-readable schedule (e.g., "Daily at 8AM")
        let successRate: Double
        let createdAt: Date
        let updatedAt: Date
        let deletedAt: Date?
        let deployedEnvironments: Int
        let templateId: String? // Template ID if created from template
        let templateCreator: TemplateCreator? // Creator info if from user template
        let isFromSystemTemplate: Bool? // True if from built-in or AI-generated template
    }
    
    struct TemplateCreator: Codable {
        let id: String
        let name: String
        let username: String?
        let image: String?
    }
    
    struct ProphecyDetail: Codable {
        let id: String
        let name: String
        let description: String
        let status: String
        let createdAt: Date
        let runs: [ProphecyRunResponse]
    }
    
    struct ProphecyRunResponse: Codable, Identifiable {
        let id: String
        let startedAt: Date
        let completedAt: Date?
        let status: String
        let durationMs: Int?
        let triggeredBy: String?
        let environmentId: String?
        
        // Simplified structure: raw output + discovered fields + display mapping
        let output: [String: AnyCodable]? // Raw output from all steps (merged)
        let fields: [DiscoveredField]?   // All discovered fields
        let display: DisplayMapping?      // Auto-suggested display mapping
        
        // Legacy fields for backward compatibility (optional - may be present in old API responses)
        let headline: String?
        let preview: String?
        let fullContent: String?
        let resultType: String?
        let items: [RunItem]?
        let stats: [RunStat]?
        let images: [String]?
        let deliveredTo: String?

        struct RunItem: Codable {
            let icon: String
            let emoji: String?
            let label: String
            let sublabel: String?
            let image: String? // Optional image URL (for carousel cards)
            let url: String? // Optional URL to open when item is tapped
        }

        struct RunStat: Codable {
            let value: String      // The big number (e.g., "72°", "$1,234")
            let label: String      // What this represents
            let emoji: String?     // Optional emoji icon
            let trend: String?     // "up", "down", "neutral"
        }
    }
    
    // MARK: - Simplified Output Mapping Types
    
    struct DiscoveredField: Codable {
        let path: String
        let type: String // "string" | "number" | "boolean" | "array" | "object"
        let sample: AnyCodable?
        let isArray: Bool
        let arrayPath: String?
    }
    
    struct DisplayMapping: Codable {
        var style: String // "text" | "list" | "carousel" | "cards" | "grid" | "stats" | "summary"
        var headline: String?
        var preview: String?
        var fullContent: String?
        var itemsSource: String?
        var itemLabel: String?
        var itemSublabel: String?
        var itemImage: String?
        var itemEmoji: String?
        var itemIcon: String?
        var itemUrl: String? // Optional URL field path for clickable items
        var statsSource: String?
        var statValue: String?
        var statLabel: String?
        var statEmoji: String?
        var statTrend: String?
        var imagesSource: String?
        var imagePosition: String?  // "top" | "bottom" - where to show images (default: top)
    }
    
    func getProphecies(accessToken: String, workspaceId: String? = nil) async throws -> [ProphecyListItem] {
        var path = "/prophecies"
        if let workspaceId = workspaceId {
            path += "?workspaceId=\(workspaceId)"
        }
        return try await get(path, accessToken: accessToken)
    }
    
    func getProphecy(id: String, accessToken: String) async throws -> ProphecyDetail {
        return try await get("/prophecies/\(id)", accessToken: accessToken)
    }
    
    /// Get prophecy builder data including output schema
    func getProphecyBuilder(id: String, accessToken: String) async throws -> ProphecyBuilderResponse {
        return try await get("/mobile/prophecies/\(id)/builder", accessToken: accessToken)
    }
    
    struct ProphecyBuilderResponse: Codable {
        let prophecy: ProphecyBuilderData
        let steps: [StepData]
        let version: String
        let workspace: WorkspaceData
        let deployedVersions: [String: Double]?
        let editHistory: [EditHistoryItem]?
        
        struct ProphecyBuilderData: Codable {
            let id: String
            let name: String
            let description: String
            let workspace: String
            let workspaceId: String
            let status: String
            let outputStyle: String
            let templateId: String?
            let isFromTemplate: Bool
            let outputMapping: OutputMappingV2?
            let outputSchema: ProphecyOutputSchema?
            let tags: [String]
            let lastRun: Date?
            let successRate: Double
            let createdAt: Date
            let updatedAt: Date
        }
        
        struct StepData: Codable {
            let id: String
            let title: String
            let description: String
            let language: String?
            let code: String?
            let isEnabled: Bool
            let validationStatus: String?
            let parallelGroupId: String?
            let stepLabel: String
            let stepOrder: Int
            let lastTestedAt: Date?
            // testInput is JSON, decode as generic JSON
            let testInput: [String: AnyCodable]?
            
            enum CodingKeys: String, CodingKey {
                case id, title, description, language, code, isEnabled, validationStatus
                case parallelGroupId, stepLabel, stepOrder, lastTestedAt, testInput
            }
        }
        
        // Helper for decoding [String: Any] JSON
        struct AnyCodable: Codable {
            let value: Any
            
            init(_ value: Any) {
                self.value = value
            }
            
            init(from decoder: Decoder) throws {
                let container = try decoder.singleValueContainer()
                if let bool = try? container.decode(Bool.self) {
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
        }
        
        struct WorkspaceData: Codable {
            let id: String
            let name: String
            let description: String
        }
        
        struct EditHistoryItem: Codable {
            let id: String
            let description: String
            let version: String
            let timestamp: Date
            let versionId: String?
        }
    }
    
    func updateProphecy(id: String, name: String, description: String, status: String, accessToken: String) async throws {
        struct UpdateResponse: Codable {
            let id: String
            let name: String
        }
        let body: [String: Any] = [
            "name": name,
            "description": description,
            "status": status
        ]
        let _: UpdateResponse = try await patch("/prophecies/\(id)", body: body, accessToken: accessToken)
    }
    
    struct DeleteProphecyResponse: Codable {
        let success: Bool
        let message: String?
        let deletedAt: String?
        let canRestore: Bool?
    }
    
    func deleteProphecy(id: String, accessToken: String) async throws -> DeleteProphecyResponse {
        return try await delete("/mobile/prophecies/\(id)", accessToken: accessToken)
    }
    
    struct UpdateProphecyResponse: Codable {
        let id: String
        let name: String?
        let description: String?
        let icon: String?
        let status: String?
        let visibility: String?
        let outputStyle: String?
        let message: String?
    }
    
    func updateProphecyVisibility(id: String, visibility: String, accessToken: String) async throws -> UpdateProphecyResponse {
        return try await patch("/mobile/prophecies/\(id)", body: ["visibility": visibility], accessToken: accessToken)
    }
    
    func updateProphecyOutputStyle(id: String, outputStyle: String, accessToken: String) async throws -> UpdateProphecyResponse {
        return try await patch("/mobile/prophecies/\(id)", body: ["outputStyle": outputStyle], accessToken: accessToken)
    }

    /// Get available fields for output mapping
    func getAvailableFields(prophecyId: String, accessToken: String) async throws -> AvailableFieldsResponse {
        return try await get("/mobile/prophecies/\(prophecyId)/available-fields", accessToken: accessToken)
    }

    /// Update prophecy output mapping (legacy v2 - deprecated)
    /// Use updateDisplayMapping instead for the simplified system
    @available(*, deprecated, message: "Use updateDisplayMapping instead for simplified output mapping")
    func updateProphecyOutputMapping(id: String, outputMapping: OutputMappingV2, accessToken: String) async throws -> UpdateProphecyResponse {
        // Convert OutputMapping to dictionary for JSON serialization
        let encoder = JSONEncoder()
        let data = try encoder.encode(outputMapping)
        guard let dict = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw APIError.serverError("Failed to encode output mapping")
        }
        return try await patch("/mobile/prophecies/\(id)", body: ["outputMapping": dict], accessToken: accessToken)
    }
    
    /// Update prophecy display mapping (simplified)
    func updateDisplayMapping(id: String, displayMapping: DisplayMapping, accessToken: String) async throws -> UpdateProphecyResponse {
        // Convert DisplayMapping to dictionary for JSON serialization
        let encoder = JSONEncoder()
        let data = try encoder.encode(displayMapping)
        guard let dict = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw APIError.serverError("Failed to encode display mapping")
        }
        return try await put("/mobile/prophecies/\(id)/display-mapping", body: dict, accessToken: accessToken)
    }
    
    /// Auto-map output fields using AI analysis
    // MARK: - Auto-map (deprecated - use field discovery from runs instead)
    // Kept for backward compatibility but should not be used in new code
    struct AutoMapResponse: Codable {
        let success: Bool
        let mapping: OutputMappingV2  // Legacy type - kept for compatibility
        let suggestedStyle: String?
        let confidence: Double?
        let reasoning: String?
        let alternativeStyles: [AlternativeStyle]?
        
        struct AlternativeStyle: Codable {
            let style: String
            let score: Double
            let reasoning: String
        }
    }
    
    @available(*, deprecated, message: "Use field discovery from runs instead. Fields are automatically discovered and auto-assigned.")
    func autoMapOutputFields(prophecyId: String, accessToken: String) async throws -> AutoMapResponse {
        return try await post("/mobile/prophecies/\(prophecyId)/auto-map", body: [:], accessToken: accessToken)
    }
    
    func updateProphecyName(id: String, name: String, accessToken: String) async throws -> UpdateProphecyResponse {
        return try await patch("/mobile/prophecies/\(id)", body: ["name": name], accessToken: accessToken)
    }
    
    func updateProphecyDescription(id: String, description: String, accessToken: String) async throws -> UpdateProphecyResponse {
        return try await patch("/mobile/prophecies/\(id)", body: ["description": description], accessToken: accessToken)
    }
    
    func updateProphecyStatus(id: String, status: String, accessToken: String) async throws -> UpdateProphecyResponse {
        return try await patch("/mobile/prophecies/\(id)", body: ["status": status], accessToken: accessToken)
    }
    
    struct ProphecyRunsResponse: Codable {
        let runs: [ProphecyRunResponse]
        let pagination: Pagination
        
        struct Pagination: Codable {
            let total: Int
            let limit: Int
            let offset: Int
            let hasMore: Bool
        }
    }
    
    func getProphecyRuns(prophecyId: String, accessToken: String, limit: Int = 10) async throws -> [ProphecyRunResponse] {
        let response: ProphecyRunsResponse = try await get("/prophecies/\(prophecyId)/runs?limit=\(limit)", accessToken: accessToken)
        return response.runs
    }
    
    // MARK: - Execute Prophecy
    
    struct ExecuteResponse: Codable {
        let success: Bool
        let runId: String?
        let status: String?
        let totalDurationMs: Int?
        let error: String?
        let stepResults: [StepResult]?
        
        struct StepResult: Codable {
            let stepId: String
            let stepName: String
            let status: String
            let durationMs: Int?
            let error: String?
        }
    }
    
    func executeProphecy(prophecyId: String, isTestRun: Bool = false, accessToken: String) async throws -> ExecuteResponse {
        let body: [String: Any] = isTestRun ? ["isTestRun": true] : [:]
        return try await post("/mobile/prophecies/\(prophecyId)/execute", body: body, accessToken: accessToken)
    }
    
    // MARK: - AI Repair
    
    struct RepairResponse: Codable {
        let repaired: Bool?
        let attempted: Bool?
        
        // Mobile-friendly summary
        let summary: String?
        let suggestion: String?
        let issueType: String?
        
        // Actionable next steps
        let nextActions: [NextAction]?
        
        // Full details (hidden by default)
        let fullDiagnosis: String?
        let agentType: String?
        let actionsAttempted: [RepairAction]?
        
        // Desktop option (not requirement)
        let desktopAvailable: Bool?
        let desktopHint: String?
        
        // Legacy fields for backwards compatibility
        let needsDesktop: Bool?
        let diagnosis: String?
        let actions: [RepairAction]?
        let desktopGuidance: String?
        let error: String?
        
        struct NextAction: Codable {
            let id: String
            let label: String
            let icon: String
            let primary: Bool?
        }
        
        struct RepairAction: Codable {
            let action: String
            let result: String
        }
    }
    
    func repairProphecy(prophecyId: String, runId: String?, accessToken: String) async throws -> RepairResponse {
        var body: [String: String] = [:]
        if let runId = runId { body["runId"] = runId }
        return try await post("/mobile/prophecies/\(prophecyId)/repair", body: body, accessToken: accessToken)
    }

    // MARK: - Agent Chat

    /// Response from the agent chat endpoint
    struct AgentChatResponse: Codable {
        let conversationId: String?
        let response: String
        let content: String? // Alias for response (from streaming endpoint)
        let agentType: String?
        let createdProphecy: CreatedProphecy?
        let suggestedActions: [SuggestedAction]?
        let needsUserInput: Bool?
        let error: String?
        // Mobile completion flags
        let isComplete: Bool?
        let savedChanges: Bool?
        let requiresAction: String? // "publish", "configure_integration", "test", "none"
        let prophecyId: String?

        struct CreatedProphecy: Codable {
            let id: String
            let name: String
            let description: String?
        }

        struct SuggestedAction: Codable {
            let type: String // "link" | "button"
            let label: String
            let action: String
            let data: AnyCodable?
        }
        
        // Computed property to get response content
        var responseContent: String {
            return content ?? response
        }
    }

    /// Send a message to the agent for prophecy creation/chat
    /// - Parameters:
    ///   - message: The user's message
    ///   - conversationId: Optional existing conversation ID to continue a conversation
    ///   - prophecyId: Optional prophecy ID if working on an existing prophecy
    ///   - prophecyName: Optional prophecy name for context
    ///   - accessToken: User's access token
    /// - Returns: Agent response with conversation ID and any created prophecy
    func sendAgentMessage(
        message: String,
        conversationId: String? = nil,
        prophecyId: String? = nil,
        prophecyName: String? = nil,
        accessToken: String
    ) async throws -> AgentChatResponse {
        var body: [String: Any] = ["message": message]

        if let conversationId = conversationId {
            body["conversationId"] = conversationId
        }

        var context: [String: String] = [:]
        if let prophecyId = prophecyId {
            context["prophecyId"] = prophecyId
        }
        if let prophecyName = prophecyName {
            context["prophecyName"] = prophecyName
        }
        if !context.isEmpty {
            body["context"] = context
        }

        // Use custom session with longer timeout for agent requests
        return try await executeWithCustomSession("/mobile/agent", method: "POST", body: body, accessToken: accessToken)
    }

    // MARK: - Prophecy Customization
    
    struct CustomizeSuggestion: Codable, Identifiable {
        let id: String
        let label: String
        let description: String
        let icon: String
    }
    
    struct CustomizationOptions: Codable {
        let prophecyName: String
        let currentSteps: [StepInfo]
        let suggestions: [CustomizeSuggestion]
        let isCustomized: Bool
        let customizationHistory: [String]?
        
        struct StepInfo: Codable {
            let name: String
            let description: String?
        }
    }
    
    struct CustomizeChange: Codable {
        let action: String
        let stepName: String
        let description: String
    }
    
    struct CustomizePreviewResponse: Codable {
        let preview: Bool
        let summary: String
        let changes: [CustomizeChange]
        let warnings: [String]?
    }
    
    struct CustomizeApplyResponse: Codable {
        let success: Bool
        let summary: String
        let appliedChanges: [String]
        let warnings: [String]?
        let nextAction: NextAction?
        
        struct NextAction: Codable {
            let id: String
            let label: String
            let icon: String
        }
    }
    
    /// Get customization suggestions for a prophecy
    func getCustomizationOptions(prophecyId: String, accessToken: String) async throws -> CustomizationOptions {
        return try await get("/mobile/prophecies/\(prophecyId)/customize", accessToken: accessToken)
    }
    
    /// Preview customization changes without applying them
    func previewCustomization(prophecyId: String, request: String, accessToken: String) async throws -> CustomizePreviewResponse {
        let body: [String: Any] = [
            "request": request,
            "previewOnly": true
        ]
        return try await post("/mobile/prophecies/\(prophecyId)/customize", body: body, accessToken: accessToken)
    }
    
    /// Apply customization to a prophecy
    func applyCustomization(prophecyId: String, request: String, accessToken: String) async throws -> CustomizeApplyResponse {
        let body: [String: Any] = [
            "request": request,
            "previewOnly": false
        ]
        return try await post("/mobile/prophecies/\(prophecyId)/customize", body: body, accessToken: accessToken)
    }
    
    // MARK: - Convert Prophecy to Template
    
    struct ConvertToTemplateResponse: Codable {
        let success: Bool
        let message: String
        let template: TemplateInfo?
        let alreadyExists: Bool?
        
        struct TemplateInfo: Codable {
            let id: String
            let templateId: String
            let name: String
            let description: String?
            let category: String?
        }
    }
    
    /// Convert a prophecy to a reusable template
    func convertProphecyToTemplate(prophecyId: String, accessToken: String) async throws -> ConvertToTemplateResponse {
        return try await post("/mobile/prophecies/\(prophecyId)/convert-to-template", body: [:], accessToken: accessToken)
    }
    
    // MARK: - Prophecy Edit Details
    
    struct ProphecyEditDetails: Codable {
        let editable: Bool
        let reason: String?
        let prophecyId: String?
        let name: String?
        let description: String?
        let icon: String?
        let status: String?
        let templateId: String?
        let template: EditTemplate?
        let prompts: [TemplatePrompt]?
        let userValues: [String: String]?
        let schedule: String?
        let createdFrom: String?
        let customized: Bool? // True if prophecy has been customized from original template
        let suppressTestNotifications: Bool? // Suppress notifications during test runs (default: true)
        
        struct EditTemplate: Codable {
            let id: String
            let name: String
            let description: String
            let category: String
            let icon: String
            let sfSymbol: String
        }
    }
    
    func getProphecyEditDetails(prophecyId: String, accessToken: String) async throws -> ProphecyEditDetails {
        return try await get("/mobile/prophecies/\(prophecyId)/edit-details", accessToken: accessToken)
    }
    
    func updateProphecyFromFlow(prophecyId: String, name: String, description: String, values: [String: String], schedule: String?, suppressTestNotifications: Bool, accessToken: String) async throws -> CreateFromTemplateResponse {
        var body: [String: Any] = [
            "name": name,
            "description": description,
            "values": values,
            "suppressTestNotifications": suppressTestNotifications
        ]
        if let schedule = schedule { body["schedule"] = schedule }
        return try await patch("/mobile/prophecies/\(prophecyId)", body: body, accessToken: accessToken)
    }
    
    // MARK: - Test and Deploy
    
    struct TestAndDeployResponse: Codable {
        let success: Bool
        let tested: Bool
        let testPassed: Bool
        let testRunId: String?
        let version: String?
        let versionId: String?
        let environment: String?
        let environmentId: String?
        let deploymentId: String?
        let message: String?
        let error: String?
        let status: String?
        let stepResults: [TestStepResult]?
        let failedSteps: [FailedStep]?
        
        struct TestStepResult: Codable {
            let stepId: String
            let stepName: String
            let status: String
            let error: String?
            let durationMs: Int?
        }
        
        struct FailedStep: Codable {
            let stepName: String
            let error: String?
        }
    }
    
    func testAndDeployProphecy(prophecyId: String, accessToken: String) async throws -> TestAndDeployResponse {
        return try await post("/mobile/prophecies/\(prophecyId)/test-and-deploy", body: [:] as [String: String], accessToken: accessToken)
    }
    
    struct PublishProphecyResponse: Codable {
        let success: Bool
        let deployment: DeploymentInfo?
        
        struct DeploymentInfo: Codable {
            let id: String
            let versionId: String
            let version: String
            let environment: String
            let environmentId: String
            let deployedAt: Date
        }
    }
    
    func publishProphecy(
        prophecyId: String,
        environment: String? = nil,
        environmentId: String? = nil,
        version: String = "1.0.0",
        accessToken: String
    ) async throws -> PublishProphecyResponse {
        var body: [String: Any] = ["version": version]
        if let environment = environment {
            body["environment"] = environment
        }
        if let environmentId = environmentId {
            body["environmentId"] = environmentId
        }
        return try await post("/prophecies/\(prophecyId)/publish", body: body, accessToken: accessToken)
    }
    
    // MARK: - Template Endpoints
    
    struct TemplateListItem: Codable, Identifiable {
        let id: String
        let name: String
        let description: String
        let category: String
        let icon: String? // Emoji icon (e.g. "💬")
        let sfSymbol: String
        let viralAngle: String
        let promptCount: Int
        // Popularity metrics
        let executionCount: Int?
        let usageCount: Int?
        // Rating info
        let averageRating: Double?
        let ratingCount: Int?
        // Geographic
        let country: String?
        let isWorldwide: Bool?
        // Flags
        let generatedByAi: Bool?
        // Pinned status
        let isPinned: Bool?
    }
    
    struct TemplateListResponse: Codable {
        let pinnedTemplates: [TemplateListItem]?
        let templates: [TemplateListItem]
        let meta: TemplateListMeta?
    }
    
    struct TemplateListMeta: Codable {
        let sort: String?
        let hasEnoughDataForPopularity: Bool?
        let userCountry: String?
        let countryFilter: String?
        let totalCount: Int?
        let pinnedCount: Int?
    }
    
    // Template rating
    struct TemplateRatingInfo: Codable {
        let templateId: String
        let name: String
        let averageRating: Double
        let ratingCount: Int
        let userRating: UserRating?
        let recentReviews: [ReviewItem]?
        let distribution: [String: Int]?  // Keys are "1", "1.5", "2", etc.
        
        struct UserRating: Codable {
            let rating: Double  // 1-5 with half-star increments
            let review: String?
            let createdAt: Date
        }
        
        struct ReviewItem: Codable {
            let rating: Double  // 1-5 with half-star increments
            let review: String?
            let createdAt: Date
        }
    }
    
    struct RateTemplateResponse: Codable {
        let success: Bool
        let isUpdate: Bool
        let rating: RatingItem
        let templateStats: TemplateStats
        
        struct RatingItem: Codable {
            let id: String
            let rating: Double  // 1-5 with half-star increments
            let review: String?
            let createdAt: Date
        }
        
        struct TemplateStats: Codable {
            let averageRating: Double
            let ratingCount: Int
        }
    }
    
    enum TemplateSortOption: String {
        case `default` = "default"
        case popular = "popular"
        case rating = "rating"
        case mostRatings = "most_ratings"
        case recent = "recent"
    }
    
    struct TemplatePrompt: Codable, Identifiable {
        let id: String
        let type: String // email, phone, text, select, schedule, delivery_channels, ai_tone, data_source
        let label: String
        let placeholder: String?
        let required: Bool
        let defaultValue: String?
        let options: [PromptOption]?
        // AI Tone customization
        let toneOptions: [ToneOption]?
        let allowExamples: Bool?
        let examplesPlaceholder: String?
        // Data source fields
        let dataType: String?
        let dataSourceOptions: [GeneratedPrompt.DataSourceOption]?
        // Conditional display
        let showIf: ShowIfCondition?
        
        struct PromptOption: Codable {
            let value: String
            let label: String
        }
        
        struct ToneOption: Codable {
            let value: String
            let label: String
            let emoji: String
        }
        
        struct ShowIfCondition: Codable {
            let promptId: String
            let contains: String
        }
    }
    
    struct TemplateDetail: Codable {
        let id: String
        let name: String
        let description: String
        let category: String
        let sfSymbol: String
        let viralAngle: String
        let prompts: [TemplatePrompt]
        let scheduleDefault: String?
    }
    
    struct CreateFromTemplateResponse: Codable {
        let id: String
        let name: String
        let description: String
        let icon: String? // Emoji icon
        let status: String
        let createdAt: Date
        let message: String
    }
    
    func getTemplates(
        accessToken: String,
        sort: TemplateSortOption = .default,
        category: String? = nil,
        country: String? = nil
    ) async throws -> TemplateListResponse {
        var path = "/mobile/templates?sort=\(sort.rawValue)"
        if let category = category {
            path += "&category=\(category)"
        }
        if let country = country {
            path += "&country=\(country)"
        }
        return try await get(path, accessToken: accessToken)
    }
    
    // Rate a template
    // Rate a template (1-5 stars with half-star support: 1, 1.5, 2, 2.5, etc.)
    func rateTemplate(
        templateId: String,
        rating: Double,
        review: String?,
        accessToken: String
    ) async throws -> RateTemplateResponse {
        var body: [String: Any] = ["rating": rating]
        if let review = review {
            body["review"] = review
        }
        return try await post("/mobile/templates/\(templateId)/rate", body: body, accessToken: accessToken)
    }
    
    // Get rating info for a template
    func getTemplateRating(templateId: String, accessToken: String) async throws -> TemplateRatingInfo {
        return try await get("/mobile/templates/\(templateId)/rate", accessToken: accessToken)
    }
    
    // Delete user's rating
    func deleteTemplateRating(templateId: String, accessToken: String) async throws {
        struct DeleteResponse: Codable { let success: Bool }
        let _: DeleteResponse = try await delete("/mobile/templates/\(templateId)/rate", accessToken: accessToken)
    }
    
    // MARK: - Template Pinning
    
    struct PinResponse: Codable {
        let success: Bool
        let message: String?
        let pinnedAt: Date?
    }
    
    struct PinStatusResponse: Codable {
        let isPinned: Bool
        let pinnedAt: Date?
    }
    
    /// Pin a template (always shown, ignores rotation)
    func pinTemplate(templateId: String, accessToken: String) async throws -> PinResponse {
        return try await post("/mobile/templates/\(templateId)/pin", body: [:] as [String: String], accessToken: accessToken)
    }
    
    /// Unpin a template
    func unpinTemplate(templateId: String, accessToken: String) async throws {
        struct UnpinResponse: Codable { let success: Bool }
        let _: UnpinResponse = try await delete("/mobile/templates/\(templateId)/pin", accessToken: accessToken)
    }
    
    /// Get pin status for a template
    func getTemplatePinStatus(templateId: String, accessToken: String) async throws -> PinStatusResponse {
        return try await get("/mobile/templates/\(templateId)/pin", accessToken: accessToken)
    }
    
    func getTemplate(id: String, accessToken: String) async throws -> TemplateDetail {
        return try await get("/mobile/templates/\(id)", accessToken: accessToken)
    }
    
    func createProphecyFromTemplate(templateId: String, values: [String: String], workspaceId: String?, suppressTestNotifications: Bool = true, outputStyle: String? = nil, accessToken: String) async throws -> CreateFromTemplateResponse {
        var body: [String: Any] = [
            "templateId": templateId,
            "values": values,
            "suppressTestNotifications": suppressTestNotifications
        ]
        if let workspaceId = workspaceId {
            body["workspaceId"] = workspaceId
        }
        if let outputStyle = outputStyle {
            body["outputStyle"] = outputStyle
        }
        return try await post("/mobile/prophecies/from-template", body: body, accessToken: accessToken)
    }
    
    // MARK: - Natural Language Creation
    
    struct AnalyzePromptResponse: Codable {
        let matchedTemplateId: String?
        let matchedTemplateName: String?
        let suggestion: String?
        let prompts: [GeneratedPrompt]?
        let prophecyPreview: ProphecyPreview?
        let workflowSteps: [WorkflowStep]? // AI-designed workflow steps
        let requiresIntegration: String?
        let unsupported: Bool?
        let reason: String?
        let desktopHint: String?
        
        // Clarification fields - when intent is unclear
        let needsClarification: Bool?
        let confidence: String? // "high", "medium", "low", "unclear"
        let clarifyingQuestion: String?
        let clarifyingOptions: [ClarifyingOption]?
        
        // Alternative suggestions - when request isn't feasible
        let suggestAlternatives: Bool?
        let alternativeReason: String?
        let suggestedTemplates: [SuggestedTemplate]?
        
        struct WorkflowStep: Codable {
            let type: String
            let description: String
            let config: [String: AnyCodable]?
        }
        
        struct ClarifyingOption: Codable, Identifiable {
            let value: String
            let label: String
            var id: String { value }
        }
        
        struct SuggestedTemplate: Codable, Identifiable {
            let id: String
            let name: String
            let description: String
            let icon: String?
        }
    }
    
    // Helper for encoding/decoding arbitrary JSON
    struct AnyCodable: Codable {
        let value: Any
        
        init(_ value: Any) {
            self.value = value
        }
        
        init(from decoder: Decoder) throws {
            let container = try decoder.singleValueContainer()
            if let string = try? container.decode(String.self) {
                value = string
            } else if let int = try? container.decode(Int.self) {
                value = int
            } else if let double = try? container.decode(Double.self) {
                value = double
            } else if let bool = try? container.decode(Bool.self) {
                value = bool
            } else if let dict = try? container.decode([String: AnyCodable].self) {
                value = dict.mapValues { $0.value }
            } else if let array = try? container.decode([AnyCodable].self) {
                value = array.map { $0.value }
            } else {
                value = NSNull()
            }
        }
        
        func encode(to encoder: Encoder) throws {
            var container = encoder.singleValueContainer()
            if let string = value as? String {
                try container.encode(string)
            } else if let int = value as? Int {
                try container.encode(int)
            } else if let double = value as? Double {
                try container.encode(double)
            } else if let bool = value as? Bool {
                try container.encode(bool)
            } else {
                try container.encodeNil()
            }
        }
    }
    
    struct GeneratedPrompt: Codable, Identifiable {
        let id: String
        let type: String
        let label: String
        let placeholder: String?
        let required: Bool
        let defaultValue: String?
        let options: [PromptOption]?
        // AI Tone customization
        let toneOptions: [ToneOption]?
        let allowExamples: Bool?
        let examplesPlaceholder: String?
        // Data source fields
        let dataType: String?
        let dataSourceOptions: [DataSourceOption]?
        
        struct PromptOption: Codable {
            let value: String
            let label: String
        }
        
        struct ToneOption: Codable {
            let value: String
            let label: String
            let emoji: String?
        }
        
        struct DataSourceOption: Codable, Identifiable {
            let id: String
            let type: String // integration, manual, url, file, api, device
            let label: String
            let description: String?
            let icon: String
            let integrationId: String?
            let oauthProvider: String? // Maps to OAuth config on backend
            let requiresSetup: Bool
            let setupHint: String?
            let isConnected: Bool? // Whether user has this integration connected
            let manualEntryConfig: ManualEntryConfig?
            
            struct ManualEntryConfig: Codable {
                let fields: [ManualField]
                let allowMultiple: Bool
                let itemLabel: String
                
                struct ManualField: Codable, Identifiable {
                    let id: String
                    let label: String
                    let type: String // text, date, email, phone
                    let placeholder: String?
                }
            }
        }
    }
    
    struct ProphecyPreview: Codable {
        let name: String
        let description: String
        let icon: String? // Emoji icon
        let sfSymbol: String
        let schedule: String?
        let requiresIntegration: String?
    }
    
    func analyzePrompt(_ prompt: String, accessToken: String) async throws -> AnalyzePromptResponse {
        let body: [String: Any] = ["prompt": prompt]
        return try await post("/mobile/prophecies/from-prompt", body: body, accessToken: accessToken)
    }
    
    func createProphecy(
        name: String,
        description: String,
        values: [String: String],
        schedule: String?,
        icon: String?,
        sfSymbol: String? = nil,
        workspaceId: String?,
        workflowSteps: [AnalyzePromptResponse.WorkflowStep]? = nil,
        prompts: [[String: Any]]? = nil, // Prompts to store for sharing
        accessToken: String
    ) async throws -> CreateFromTemplateResponse {
        var body: [String: Any] = [
            "name": name,
            "description": description,
            "values": values
        ]
        if let schedule = schedule { body["schedule"] = schedule }
        if let icon = icon { body["icon"] = icon }
        if let sfSymbol = sfSymbol { body["sfSymbol"] = sfSymbol }
        if let workspaceId = workspaceId { body["workspaceId"] = workspaceId }
        if let prompts = prompts { body["prompts"] = prompts }
        if let steps = workflowSteps {
            // Convert workflow steps to dictionary format
            body["workflowSteps"] = steps.map { step -> [String: Any] in
                var stepDict: [String: Any] = [
                    "type": step.type,
                    "description": step.description
                ]
                if let config = step.config {
                    stepDict["config"] = config.mapValues { $0.value }
                } else {
                    stepDict["config"] = [:] as [String: Any]
                }
                return stepDict
            }
        }
        return try await post("/mobile/prophecies/create", body: body, accessToken: accessToken)
    }
    
    // MARK: - OAuth / Integrations
    
    struct OAuthStartResponse: Codable {
        let authUrl: String
        let integrationId: String
    }
    
    struct ConnectedIntegration: Codable, Identifiable {
        let id: String
        let provider: String
        let name: String
        let isConnected: Bool
        let connectedAccount: String?
        let lastVerified: Date?
        let expiresAt: Date?
        let sfSymbol: String
    }
    
    // MARK: - Environments
    
    struct Environment: Codable, Identifiable {
        let id: String
        let name: String
        let slug: String
        let isProduction: Bool?
    }
    
    struct DefaultEnvironmentResponse: Codable {
        let defaultEnvironmentId: String?
        let environmentCount: Int
        let environments: [Environment]
    }
    
    func getDefaultEnvironment(accessToken: String) async throws -> DefaultEnvironmentResponse {
        return try await get("/mobile/user/default-environment", accessToken: accessToken)
    }
    
    func setDefaultEnvironment(environmentId: String, accessToken: String) async throws {
        struct Response: Codable { let success: Bool }
        let body: [String: Any] = ["environmentId": environmentId]
        let _: Response = try await post("/mobile/user/default-environment", body: body, accessToken: accessToken)
    }
    
    func startOAuth(provider: String, returnUrl: String, accessToken: String, integrationId: String? = nil, environmentId: String? = nil) async throws -> OAuthStartResponse {
        var body: [String: Any] = [
            "provider": provider,
            "returnUrl": returnUrl
        ]
        if let integrationId = integrationId {
            body["integrationId"] = integrationId
        }
        if let environmentId = environmentId {
            body["environmentId"] = environmentId
        }
        return try await post("/mobile/oauth/start", body: body, accessToken: accessToken)
    }
    
    func getIntegrations(accessToken: String) async throws -> [ConnectedIntegration] {
        struct Response: Codable { let integrations: [ConnectedIntegration] }
        let response: Response = try await get("/mobile/integrations", accessToken: accessToken)
        return response.integrations
    }
    
    // MARK: - Integration Details
    
    struct IntegrationDetail: Codable {
        let id: String
        let name: String
        let provider: String
        let description: String
        let connectionMethod: String // "oauth" | "api_key" | "manual"
        let metadata: IntegrationMetadata
        let credentials: [IntegrationCredential]
        
        struct IntegrationMetadata: Codable {
            let authFields: [AuthField]?
            let oauthConfig: OAuthConfig?
            let testConfig: TestConfig?
            let baseUrl: String?
            let docsUrl: String?
            let dashboardUrl: String?
            
            struct AuthField: Codable {
                let key: String
                let label: String
                let type: String // "password" | "text"
                let required: Bool
                let placeholder: String?
                let description: String?
            }
            
            struct OAuthConfig: Codable {
                let authEndpoint: String?
                let tokenEndpoint: String?
                let userInfoEndpoint: String?
                let scopes: [String]?
            }
            
            struct TestConfig: Codable {
                let endpoint: String
                let method: String?
                let authHeader: String?
                let successPath: String?
                let errorPath: String?
            }
        }
        
        struct IntegrationCredential: Codable {
            let environmentId: String
            let environmentName: String
            let environmentSlug: String
            let status: String
            let lastVerifiedAt: Date?
            let externalAccountId: String?
        }
    }
    
    func getIntegrationDetail(id: String, accessToken: String) async throws -> IntegrationDetail {
        return try await get("/mobile/integrations/\(id)", accessToken: accessToken)
    }
    
    func saveIntegrationCredentials(
        integrationId: String,
        environmentId: String,
        credentials: [String: String],
        accessToken: String
    ) async throws {
        struct Response: Codable {
            let success: Bool
            let maskedCredentials: [String: String]?
        }
        let body: [String: Any] = [
            "environmentId": environmentId,
            "credentials": credentials
        ]
        let _: Response = try await post("/mobile/integrations/\(integrationId)/credentials", body: body, accessToken: accessToken)
    }
    
    func deleteIntegrationCredentials(
        integrationId: String,
        environmentId: String,
        accessToken: String
    ) async throws {
        let urlString = "\(baseURL)/mobile/integrations/\(integrationId)/credentials?environmentId=\(environmentId)"
        guard let url = URL(string: urlString) else {
            throw APIError.invalidURL
        }
        
        var request = URLRequest(url: url)
        request.httpMethod = "DELETE"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        
        let (_, response) = try await URLSession.shared.data(for: request)
        
        guard let httpResponse = response as? HTTPURLResponse,
              200...299 ~= httpResponse.statusCode else {
            throw APIError.httpError((response as? HTTPURLResponse)?.statusCode ?? 500, nil)
        }
    }
    
    func deleteIntegration(
        integrationId: String,
        accessToken: String
    ) async throws {
        struct Response: Codable {
            let success: Bool
            let message: String?
        }
        // Use /integrations endpoint (baseURL already includes /api)
        let _: Response = try await delete("/integrations/\(integrationId)", accessToken: accessToken)
    }
    
    func testIntegration(
        integrationId: String,
        environmentId: String,
        accessToken: String
    ) async throws -> TestIntegrationResponse {
        struct Response: Codable {
            let success: Bool
            let error: String?
        }
        let body: [String: Any] = ["environmentId": environmentId]
        let response: Response = try await post("/mobile/integrations/\(integrationId)/test", body: body, accessToken: accessToken)
        return TestIntegrationResponse(success: response.success, error: response.error)
    }
    
    struct TestIntegrationResponse: Codable {
        let success: Bool
        let error: String?
    }
    
    // MARK: - Push Notifications
    
    func registerPushToken(token: String, platform: String, accessToken: String) async throws {
        struct Response: Codable { let success: Bool }
        let body: [String: Any] = ["token": token, "platform": platform]
        let _: Response = try await post("/mobile/push/register", body: body, accessToken: accessToken)
    }
    
    func unregisterPushToken(token: String, accessToken: String) async throws {
        // DELETE with body
        guard let url = URL(string: baseURL + "/mobile/push/register") else {
            throw APIError.invalidURL
        }
        
        var request = URLRequest(url: url)
        request.httpMethod = "DELETE"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.httpBody = try? JSONSerialization.data(withJSONObject: ["token": token])
        
        let (_, response) = try await URLSession.shared.data(for: request)
        
        guard let httpResponse = response as? HTTPURLResponse,
              200...299 ~= httpResponse.statusCode else {
            throw APIError.serverError("Failed to unregister token")
        }
    }
    
    // MARK: - Profile Picture
    
    struct ProfilePictureResponse: Codable {
        let url: String?
    }
    
    func uploadProfilePicture(imageData: Data, accessToken: String) async throws -> String {
        guard let url = URL(string: baseURL + "/mobile/user/profile-picture") else {
            throw APIError.invalidURL
        }
        
        let boundary = UUID().uuidString
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        
        var body = Data()
        body.append("--\(boundary)\r\n".data(using: .utf8)!)
        body.append("Content-Disposition: form-data; name=\"file\"; filename=\"profile.jpg\"\r\n".data(using: .utf8)!)
        body.append("Content-Type: image/jpeg\r\n\r\n".data(using: .utf8)!)
        body.append(imageData)
        body.append("\r\n--\(boundary)--\r\n".data(using: .utf8)!)
        
        request.httpBody = body
        
        let (data, response) = try await URLSession.shared.data(for: request)
        
        guard let httpResponse = response as? HTTPURLResponse else {
            throw APIError.invalidResponse
        }
        
        if httpResponse.statusCode == 401 {
            throw APIError.unauthorized
        }
        
        if httpResponse.statusCode >= 400 {
            if let errorResponse = try? JSONDecoder().decode(ErrorResponse.self, from: data) {
                throw APIError.serverError(errorResponse.error)
            }
            throw APIError.serverError("Upload failed")
        }
        
        let result = try JSONDecoder().decode(ProfilePictureResponse.self, from: data)
        guard let urlString = result.url else {
            throw APIError.serverError("No URL returned")
        }
        return urlString
    }
    
    func deleteProfilePicture(accessToken: String) async throws {
        guard let url = URL(string: baseURL + "/mobile/user/profile-picture") else {
            throw APIError.invalidURL
        }
        
        var request = URLRequest(url: url)
        request.httpMethod = "DELETE"
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        
        let (_, response) = try await URLSession.shared.data(for: request)
        
        guard let httpResponse = response as? HTTPURLResponse else {
            throw APIError.invalidResponse
        }
        
        if httpResponse.statusCode == 401 {
            throw APIError.unauthorized
        }
        
        if httpResponse.statusCode >= 400 {
            throw APIError.serverError("Failed to delete profile picture")
        }
    }
    
    // MARK: - Workspaces
    
    struct Workspace: Codable, Identifiable {
        let id: String
        let name: String
        let organizationName: String
        let prophecyCount: Int
        let createdAt: Date
    }
    
    struct WorkspacesResponse: Codable {
        let workspaces: [Workspace]
    }
    
    func getWorkspaces(accessToken: String) async throws -> [Workspace] {
        let response: WorkspacesResponse = try await get("/mobile/workspaces", accessToken: accessToken)
        return response.workspaces
    }
    
    // MARK: - Feedback
    
    struct FeedbackResponse: Codable {
        let success: Bool
        let message: String
    }
    
    func submitFeedback(title: String, description: String, type: String, accessToken: String) async throws -> FeedbackResponse {
        let body: [String: Any] = [
            "title": title,
            "description": description,
            "type": type
        ]
        return try await post("/mobile/feedback", body: body, accessToken: accessToken)
    }
    
    // MARK: - Sharing
    
    struct ShareResponse: Codable {
        let shareId: String
        let shareUrl: String
        let cardImageUrl: String?
    }
    
    func createShare(prophecyId: String, accessToken: String) async throws -> ShareResponse {
        let body: [String: Any] = ["prophecyId": prophecyId]
        return try await post("/mobile/share/create", body: body, accessToken: accessToken)
    }
    
    struct SharePrompt: Codable {
        let id: String
        let type: String
        let label: String
        let placeholder: String?
        let required: Bool?
        let defaultValue: String?
        let options: [PromptOption]?
        let toneOptions: [ToneOption]?
        let allowExamples: Bool?
        let examplesPlaceholder: String?
        let dataType: String?
        
        struct PromptOption: Codable {
            let value: String
            let label: String
        }
        
        struct ToneOption: Codable {
            let value: String
            let label: String
            let emoji: String?
        }
    }
    
    struct SharedProphecyPreview: Codable {
        let id: String
        let name: String
        let description: String
        let icon: String?
        let sfSymbol: String
        let sharedBy: String
        let usageCount: Int
        let templateId: String?
        let templateName: String?
        let prompts: [SharePrompt]? // For AI-generated prophecies
        let isAIGenerated: Bool?
        let requiresSetup: Bool? // If true, user goes through creation flow instead of direct clone
    }
    
    func getSharedProphecy(shareId: String) async throws -> SharedProphecyPreview {
        return try await get("/mobile/share/\(shareId)", accessToken: nil)
    }
    
    /// Records that a share was activated (for metrics/notifications) - fire and forget
    func recordShareActivation(shareId: String) async {
        // Fire and forget - this just increments usage count
        do {
            let _: EmptyResponse = try await post("/mobile/share/\(shareId)/activate", body: [:], accessToken: nil)
        } catch {
            // Non-fatal
            print("[APIClient] Failed to record share activation: \(error)")
        }
    }
    
    func activateSharedProphecy(shareId: String, values: [String: String], accessToken: String) async throws -> CreateFromTemplateResponse {
        let body: [String: Any] = [
            "shareId": shareId,
            "values": values
        ]
        return try await post("/mobile/share/activate", body: body, accessToken: accessToken)
    }
    
    // MARK: - Notifications
    
    struct AppNotification: Codable, Identifiable {
        let id: String
        let title: String
        let message: String
        let type: String // info, success, error, warning
        let isRead: Bool
        let createdAt: Date
        let data: [String: AnyCodable]?
    }
    
    struct NotificationsResponse: Codable {
        let notifications: [AppNotification]
    }
    
    func getNotifications(accessToken: String) async throws -> [AppNotification] {
        let response: NotificationsResponse = try await get("/mobile/notifications", accessToken: accessToken)
        return response.notifications
    }
    
    func markNotificationsRead(accessToken: String) async throws {
        let _: EmptyResponse = try await patch("/mobile/notifications", body: [:], accessToken: accessToken)
    }
    
    // MARK: - Following / Social
    
    struct FollowResponse: Codable {
        let success: Bool
        let following: Bool
        let status: String?
    }
    
    struct FollowStatusResponse: Codable {
        let following: Bool
        let status: String?
    }
    
    func followUser(userId: String, accessToken: String) async throws -> FollowResponse {
        return try await post("/mobile/users/\(userId)/follow", body: [:], accessToken: accessToken)
    }
    
    func unfollowUser(userId: String, accessToken: String) async throws -> FollowResponse {
        return try await delete("/mobile/users/\(userId)/follow", accessToken: accessToken)
    }
    
    func getFollowStatus(userId: String, accessToken: String) async throws -> FollowStatusResponse {
        return try await get("/mobile/users/\(userId)/follow", accessToken: accessToken)
    }
    
    // MARK: - User Profiles
    
    struct UserProfile: Codable {
        let id: String
        let username: String?
        let displayName: String?
        let profileSlug: String?
        let profilePictureUrl: String?
        let bio: String?
        var followersCount: Int?
        var followingCount: Int?
        var publicProphecyCount: Int?
        let isFollowing: Bool?
        let createdAt: Date?
    }
    
    struct PublicProphecy: Codable, Identifiable {
        let id: String
        let name: String
        let description: String?
        let icon: String?
        let status: String?
        let createdAt: Date?
    }
    
    func getUserProfile(userId: String, accessToken: String) async throws -> UserProfile {
        return try await get("/mobile/users/\(userId)/profile", accessToken: accessToken)
    }
    
    func getUserProphecies(userId: String, accessToken: String) async throws -> [PublicProphecy] {
        let response: [String: [PublicProphecy]] = try await get("/mobile/users/\(userId)/prophecies", accessToken: accessToken)
        return response["prophecies"] ?? []
    }
    
    // MARK: - Activity Feed
    
    struct FeedEvent: Codable, Identifiable {
        let id: String
        let type: String // prophecy_created, prophecy_updated, prophecy_deleted, prophecy_shared
        let createdAt: Date
        let user: FeedUser
        let prophecy: FeedProphecy?
        let metadata: [String: AnyCodable]?
        
        struct FeedUser: Codable {
            let id: String
            let displayName: String?
            let profileSlug: String?
            let profilePictureUrl: String?
        }
        
        struct FeedProphecy: Codable {
            let id: String
            let name: String?
            let icon: String?
        }
    }
    
    struct FeedResponse: Codable {
        let events: [FeedEvent]
        let nextCursor: String?
        let hasMore: Bool
        let followingCount: Int
    }
    
    func getFeed(cursor: String? = nil, limit: Int = 20, accessToken: String) async throws -> FeedResponse {
        var path = "/mobile/feed?limit=\(limit)"
        if let cursor = cursor {
            path += "&cursor=\(cursor)"
        }
        return try await get(path, accessToken: accessToken)
    }
    
    // MARK: - E2E Encryption Keys
    
    struct UserKeyResponse: Codable {
        let hasKey: Bool
        let publicKey: String?
        let keyType: String?
        let createdAt: String?
    }
    
    struct RegisterKeyResponse: Codable {
        let success: Bool
        let publicKey: String
        let keyType: String
        let createdAt: String
    }
    
    func getMyEncryptionKey(accessToken: String) async throws -> UserKeyResponse {
        return try await get("/mobile/users/keys", accessToken: accessToken)
    }
    
    func registerEncryptionKey(publicKey: String, accessToken: String) async throws -> RegisterKeyResponse {
        return try await post("/mobile/users/keys", body: ["publicKey": publicKey], accessToken: accessToken)
    }
    
    func getUserEncryptionKey(userId: String, accessToken: String) async throws -> UserKeyResponse {
        return try await get("/mobile/users/\(userId)/keys", accessToken: accessToken)
    }
    
    // MARK: - Direct Messages
    
    struct DMConversation: Codable, Identifiable {
        let id: String
        let isGroup: Bool
        let title: String?
        let participants: [DMParticipant]
        let lastMessage: DMLastMessage?
        let lastMessageAt: Date?
        let unreadCount: Int?
        let isMuted: Bool?
        let createdAt: Date?
        
        struct DMParticipant: Codable, Identifiable {
            let id: String
            let displayName: String?
            let profileSlug: String?
            let profilePictureUrl: String?
            let isAdmin: Bool?
            let publicKey: String?
        }
        
        struct DMLastMessage: Codable {
            let id: String
            let type: String
            let prophecyShare: [String: AnyCodable]?
            let createdAt: Date
            let isFromMe: Bool
            let isDeleted: Bool
        }
    }
    
    struct DMMessage: Codable, Identifiable {
        let id: String
        let type: String // text, prophecy_share, image
        let encryptedContent: [String: String]? // recipientId -> encrypted base64
        let prophecyShare: ProphecyShareData?
        let sender: DMConversation.DMParticipant
        let isFromMe: Bool
        let createdAt: Date
        
        struct ProphecyShareData: Codable {
            let prophecyId: String
            let name: String
            let description: String?
            let icon: String?
            let templateId: String?
            let sourceIntegrationId: String?
            let primaryDestinationId: String?
            let notificationDestinationId: String?
        }
    }
    
    struct ConversationsResponse: Codable {
        let conversations: [DMConversation]
    }
    
    struct CreateConversationResponse: Codable {
        let conversation: DMConversation
        let isNew: Bool
    }
    
    struct ConversationDetailResponse: Codable {
        let conversation: DMConversation
        let messages: [DMMessage]
        let nextCursor: String?
        let hasMore: Bool
    }
    
    struct SendMessageResponse: Codable {
        let message: DMMessage
    }
    
    func getConversations(accessToken: String) async throws -> [DMConversation] {
        let response: ConversationsResponse = try await get("/mobile/conversations", accessToken: accessToken)
        return response.conversations
    }
    
    // MARK: - User Search
    
    struct UserSearchResult: Codable, Identifiable {
        let id: String
        let username: String?
        let displayName: String?
        let profilePictureUrl: String?
        let profileSlug: String?
        let bio: String?
        let followersCount: Int?
        let publicProphecyCount: Int?
    }
    
    struct UserSearchResponse: Codable {
        let users: [UserSearchResult]
    }
    
    struct PopularUsersResponse: Codable {
        let users: [UserSearchResult]
        let nextCursor: String?
        let hasMore: Bool
    }
    
    func searchUsers(query: String, limit: Int = 20, accessToken: String) async throws -> [UserSearchResult] {
        let encodedQuery = query.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? query
        let url = "/mobile/users/search?q=\(encodedQuery)&limit=\(limit)"
        let response: UserSearchResponse = try await get(url, accessToken: accessToken)
        return response.users
    }
    
    func getPopularUsers(limit: Int = 20, cursor: String? = nil, accessToken: String) async throws -> PopularUsersResponse {
        var url = "/mobile/users/popular?limit=\(limit)"
        if let cursor = cursor {
            url += "&cursor=\(cursor)"
        }
        return try await get(url, accessToken: accessToken)
    }
    
    func createConversation(participantIds: [String], title: String? = nil, accessToken: String) async throws -> CreateConversationResponse {
        var body: [String: Any] = ["participantIds": participantIds]
        if let title = title {
            body["title"] = title
        }
        return try await post("/mobile/conversations", body: body, accessToken: accessToken)
    }
    
    func getConversation(id: String, cursor: String? = nil, accessToken: String) async throws -> ConversationDetailResponse {
        var path = "/mobile/conversations/\(id)"
        if let cursor = cursor {
            path += "?cursor=\(cursor)"
        }
        return try await get(path, accessToken: accessToken)
    }
    
    func sendMessage(
        conversationId: String,
        encryptedContent: [String: String],
        messageType: String = "text",
        prophecyShareData: DMMessage.ProphecyShareData? = nil,
        accessToken: String
    ) async throws -> SendMessageResponse {
        var body: [String: Any] = [
            "encryptedContent": encryptedContent,
            "messageType": messageType
        ]
        if let share = prophecyShareData {
            body["prophecyShareData"] = [
                "prophecyId": share.prophecyId,
                "name": share.name,
                "description": share.description as Any,
                "icon": share.icon as Any
            ]
        }
        return try await post("/mobile/conversations/\(conversationId)/messages", body: body, accessToken: accessToken)
    }
    
    struct DeleteMessageResponse: Codable {
        let success: Bool
        let message: String
    }
    
    func deleteMessage(conversationId: String, messageId: String, accessToken: String) async throws -> DeleteMessageResponse {
        return try await delete("/mobile/conversations/\(conversationId)/messages/\(messageId)", accessToken: accessToken)
    }
    
    // MARK: - Accept Prophecy
    
    struct AcceptProphecyInfo: Codable {
        let prophecyId: String
        let name: String
        let description: String?
        let icon: String?
        let sfSymbol: String?
        let templateId: String?
        let prompts: [ProphecyPrompt]?
        let requiresConfiguration: Bool
        let originalValues: [String: String]?
    }
    
    struct ProphecyPrompt: Codable {
        let id: String
        let type: String
        let label: String
        let placeholder: String?
        let required: Bool?
        let defaultValue: String?
        let options: [PromptOption]?
        let toneOptions: [ToneOption]?
        let allowExamples: Bool?
        let examplesPlaceholder: String?
        let dataType: String?
    }
    
    struct PromptOption: Codable {
        let value: String
        let label: String
    }
    
    struct ToneOption: Codable {
        let value: String
        let label: String
        let emoji: String?
    }
    
    struct AcceptProphecyResponse: Codable {
        let id: String
        let name: String
        let description: String?
        let icon: String?
        let status: String
        let createdAt: Date
        let message: String?
    }
    
    func getAcceptProphecyInfo(
        conversationId: String,
        messageId: String,
        accessToken: String
    ) async throws -> AcceptProphecyInfo {
        let path = "/mobile/conversations/\(conversationId)/messages/\(messageId)/accept-prophecy"
        return try await get(path, accessToken: accessToken)
    }
    
    func acceptProphecy(
        conversationId: String,
        messageId: String,
        values: [String: String],
        workspaceId: String? = nil,
        accessToken: String
    ) async throws -> AcceptProphecyResponse {
        var body: [String: Any] = ["values": values]
        if let workspaceId = workspaceId {
            body["workspaceId"] = workspaceId
        }
        let path = "/mobile/conversations/\(conversationId)/messages/\(messageId)/accept-prophecy"
        return try await post(path, body: body, accessToken: accessToken)
    }
    
    // MARK: - Blocking
    
    struct BlockResponse: Codable {
        let success: Bool?
        let blocked: Bool
    }
    
    func blockUser(userId: String, reason: String? = nil, accessToken: String) async throws -> BlockResponse {
        var body: [String: Any] = [:]
        if let reason = reason {
            body["reason"] = reason
        }
        return try await post("/mobile/users/\(userId)/block", body: body, accessToken: accessToken)
    }
    
    func unblockUser(userId: String, accessToken: String) async throws -> BlockResponse {
        return try await delete("/mobile/users/\(userId)/block", accessToken: accessToken)
    }
    
    func getBlockStatus(userId: String, accessToken: String) async throws -> BlockResponse {
        return try await get("/mobile/users/\(userId)/block", accessToken: accessToken)
    }
    
    // MARK: - Reporting
    
    struct ReportResponse: Codable {
        let success: Bool?
        let message: String?
        let reportId: String?
        let error: String?
    }
    
    func reportUser(
        userId: String,
        reason: String, // harassment, spam, inappropriate, other
        details: String? = nil,
        messageId: String? = nil,
        accessToken: String
    ) async throws -> ReportResponse {
        var body: [String: Any] = ["reason": reason]
        if let details = details {
            body["details"] = details
        }
        if let messageId = messageId {
            body["messageId"] = messageId
        }
        return try await post("/mobile/users/\(userId)/report", body: body, accessToken: accessToken)
    }
    
    // MARK: - Message Preferences
    
    struct MessagePreferenceResponse: Codable {
        let messagePreference: String // anyone, following_only, none
        let success: Bool?
    }
    
    func getMessagePreference(accessToken: String) async throws -> MessagePreferenceResponse {
        return try await get("/mobile/settings/messaging", accessToken: accessToken)
    }
    
    func updateMessagePreference(preference: String, accessToken: String) async throws -> MessagePreferenceResponse {
        return try await put("/mobile/settings/messaging", body: ["messagePreference": preference], accessToken: accessToken)
    }
    
    // MARK: - Privacy Settings
    
    struct PrivacySettingsResponse: Codable {
        let profileVisibility: String
        let defaultProphecyVisibility: String
        let showFollowers: Bool
        let showFollowing: Bool
        let allowTagging: Bool
        let showActivityStatus: Bool
        let success: Bool?
    }
    
    func getPrivacySettings(accessToken: String) async throws -> PrivacySettingsResponse {
        return try await get("/mobile/settings/privacy", accessToken: accessToken)
    }
    
    func updatePrivacySettings(
        profileVisibility: String? = nil,
        defaultProphecyVisibility: String? = nil,
        showFollowers: Bool? = nil,
        showFollowing: Bool? = nil,
        allowTagging: Bool? = nil,
        showActivityStatus: Bool? = nil,
        accessToken: String
    ) async throws -> PrivacySettingsResponse {
        var body: [String: Any] = [:]
        if let v = profileVisibility { body["profileVisibility"] = v }
        if let v = defaultProphecyVisibility { body["defaultProphecyVisibility"] = v }
        if let v = showFollowers { body["showFollowers"] = v }
        if let v = showFollowing { body["showFollowing"] = v }
        if let v = allowTagging { body["allowTagging"] = v }
        if let v = showActivityStatus { body["showActivityStatus"] = v }
        return try await post("/mobile/settings/privacy", body: body, accessToken: accessToken)
    }
    
    // MARK: - Template Refresh
    
    struct RefreshStatusResponse: Codable {
        let refreshCount: Int
        let limit: Int
        let remaining: Int
        let canRefresh: Bool
        let tier: String
        let lastRefresh: String?
        let resetsAt: String?
        let isUnlimited: Bool
    }
    
    struct RefreshTemplatesResponse: Codable {
        let success: Bool?
        let rotatedOut: Int?
        let rotatedIn: Int?
        let refreshCount: Int?
        let remaining: Int?
        let limit: Int?
        let tier: String?
        let message: String?
        let error: String?
        let upgradeMessage: String?
        // Async job fields
        let jobId: String?
        let status: String?
        let isAsync: Bool?
    }
    
    struct RefreshJobStatusResponse: Codable {
        let jobId: String
        let status: String // pending, running, completed, failed
        let progress: Int?
        let createdAt: String
        let startedAt: String?
        let completedAt: String?
        let result: RefreshJobResult?
        let error: String?
        
        struct RefreshJobResult: Codable {
            let generated: [String]?
            let count: Int?
            let message: String?
        }
    }
    
    func getRefreshStatus(accessToken: String) async throws -> RefreshStatusResponse {
        return try await get("/mobile/templates/refresh", accessToken: accessToken)
    }
    
    func refreshTemplates(accessToken: String) async throws -> RefreshTemplatesResponse {
        return try await post("/mobile/templates/refresh", body: [:], accessToken: accessToken)
    }
    
    func getRefreshJobStatus(jobId: String, accessToken: String) async throws -> RefreshJobStatusResponse {
        return try await get("/mobile/templates/refresh/\(jobId)", accessToken: accessToken)
    }

    // MARK: - Generic Request Methods
    
    private struct EmptyResponse: Codable {}
    
    private func get<T: Codable>(_ path: String, accessToken: String? = nil) async throws -> T {
        guard let url = URL(string: baseURL + path) else {
            throw APIError.invalidURL
        }
        
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        
        if let token = accessToken {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        
        return try await execute(request)
    }
    
    private func post<T: Codable>(_ path: String, body: [String: Any], accessToken: String? = nil) async throws -> T {
        guard let url = URL(string: baseURL + path) else {
            throw APIError.invalidURL
        }
        
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        
        if let token = accessToken {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        
        return try await execute(request)
    }
    
    private func patch<T: Codable>(_ path: String, body: [String: Any], accessToken: String) async throws -> T {
        guard let url = URL(string: baseURL + path) else {
            throw APIError.invalidURL
        }
        
        var request = URLRequest(url: url)
        request.httpMethod = "PATCH"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        
        return try await execute(request)
    }
    
    private func put<T: Codable>(_ path: String, body: [String: Any], accessToken: String) async throws -> T {
        guard let url = URL(string: baseURL + path) else {
            throw APIError.invalidURL
        }
        
        var request = URLRequest(url: url)
        request.httpMethod = "PUT"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        
        return try await execute(request)
    }
    
    private func delete<T: Codable>(_ path: String, accessToken: String) async throws -> T {
        guard let url = URL(string: baseURL + path) else {
            throw APIError.invalidURL
        }
        
        var request = URLRequest(url: url)
        request.httpMethod = "DELETE"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        
        return try await execute(request)
    }
    
    private func execute<T: Codable>(_ request: URLRequest) async throws -> T {
        return try await executeRequest(request, session: URLSession.shared)
    }
    
    /// Execute request with custom session (for agent requests with longer timeout)
    private func executeWithCustomSession<T: Codable>(
        _ path: String,
        method: String,
        body: [String: Any],
        accessToken: String
    ) async throws -> T {
        guard let url = URL(string: baseURL + path) else {
            throw APIError.invalidURL
        }
        
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        
        return try await executeRequest(request, session: agentSession)
    }
    
    /// Execute a URLRequest with the specified session
    private func executeRequest<T: Codable>(_ request: URLRequest, session: URLSession) async throws -> T {
        print("[APIClient] Request: \(request.httpMethod ?? "?") \(request.url?.absoluteString ?? "?")")
        
        let (data, response): (Data, URLResponse)
        
        do {
            (data, response) = try await session.data(for: request)
        } catch {
            print("[APIClient] Network error: \(error)")
            throw APIError.networkError(error)
        }
        
        guard let httpResponse = response as? HTTPURLResponse else {
            print("[APIClient] Invalid response type")
            throw APIError.invalidResponse
        }
        
        print("[APIClient] Response status: \(httpResponse.statusCode)")
        
        // Log response body for debugging
        if let responseString = String(data: data, encoding: .utf8) {
            print("[APIClient] Response body: \(responseString.prefix(500))")
        }
        
        // Handle errors
        if httpResponse.statusCode == 401 {
            throw APIError.unauthorized
        }
        
        if httpResponse.statusCode >= 400 {
            if let errorResponse = try? JSONDecoder().decode(ErrorResponse.self, from: data) {
                print("[APIClient] Error response: \(errorResponse.error)")
                throw APIError.httpError(httpResponse.statusCode, errorResponse.error)
            }
            throw APIError.httpError(httpResponse.statusCode, nil)
        }
        
        // Decode response
        do {
            let decoder = JSONDecoder()
            decoder.dateDecodingStrategy = .custom { decoder in
                let container = try decoder.singleValueContainer()
                let dateString = try container.decode(String.self)
                
                // Try ISO8601 with fractional seconds first
                let isoFormatter = ISO8601DateFormatter()
                isoFormatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
                if let date = isoFormatter.date(from: dateString) {
                    return date
                }
                
                // Try without fractional seconds
                isoFormatter.formatOptions = [.withInternetDateTime]
                if let date = isoFormatter.date(from: dateString) {
                    return date
                }
                
                throw DecodingError.dataCorruptedError(in: container, debugDescription: "Cannot decode date: \(dateString)")
            }
            return try decoder.decode(T.self, from: data)
        } catch {
            throw APIError.decodingError(error)
        }
    }
    
}

