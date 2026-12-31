import Foundation
import SwiftUI

/// Manages prophecy data and syncing with backend
@MainActor
class ProphecyManager: ObservableObject {
    static let shared = ProphecyManager()
    
    @Published var prophecies: [Prophecy] = []
    @Published var isLoading = false
    @Published var error: String?
    @Published var lastRefresh: Date?
    
    private let api = APIClient.shared
    private let keychain = KeychainHelper.shared
    
    private init() {}
    
    // MARK: - Public Methods
    
    /// Fetch all prophecies from the backend
    /// - Parameter refreshWorkspaces: If true, refresh workspace list first (ensures new workspaces/prophecies appear)
    func fetchProphecies(refreshWorkspaces: Bool = false) async {
        guard let accessToken = keychain.accessToken else {
            error = "Not authenticated"
            return
        }
        
        isLoading = true
        error = nil
        
        do {
            // Refresh workspaces first if requested (e.g., on manual refresh)
            // This ensures we have the latest workspace list and currentWorkspaceId is up to date
            if refreshWorkspaces {
                await AuthManager.shared.fetchWorkspaces()
            }
            
            // Get current workspace ID from AuthManager
            // Pass the workspaceId to filter by selected workspace (enables workspace switching)
            // The API returns prophecies from all accessible workspaces if workspaceId is nil
            // By passing the workspaceId, we enable workspace filtering in settings
            let workspaceId = AuthManager.shared.currentWorkspaceId
            let apiProphecies = try await api.getProphecies(accessToken: accessToken, workspaceId: workspaceId)
            
            // Filter out deleted prophecies and convert to app model
            let convertedProphecies = apiProphecies
                .filter { $0.deletedAt == nil }
                .map { apiProphecy in
                // Determine if created on desktop (for edit restrictions)
                let createdOnDesktop = apiProphecy.createdFrom != "mobile"
                
                // Convert latestRun to ProphecyRun if available
                var runs: [ProphecyRun] = []
                if let latestRun = apiProphecy.latestRun {
                    let resultType = ResultType(rawValue: latestRun.resultType ?? "text") ?? .text
                    let items: [ResultItem]? = latestRun.items?.map { item in
                        ResultItem(
                            icon: item.icon ?? "circle.fill",
                            emoji: item.emoji,
                            label: item.label,
                            sublabel: item.sublabel,
                            image: item.image,
                            url: item.url
                        )
                    }
                    let stats: [StatItem]? = latestRun.stats?.map { stat in
                        StatItem(
                            value: stat.value,
                            label: stat.label,
                            emoji: stat.emoji,
                            trend: stat.trend.flatMap { StatTrend(rawValue: $0) }
                        )
                    }

                    runs = [ProphecyRun(
                        id: latestRun.id,
                        timestamp: latestRun.startedAt,
                        status: latestRun.status == "completed" || latestRun.status == "success" ? .success : .failed,
                        resultType: resultType,
                        headline: latestRun.headline,
                        preview: latestRun.preview,
                        items: items,
                        stats: stats,
                        images: latestRun.images,
                        fullContent: latestRun.fullContent, // Use actual fullContent from API
                        deliveredTo: latestRun.deliveredTo,
                        deliveryNote: nil
                    )]
                }
                
                return Prophecy(
                    id: apiProphecy.id,
                    name: apiProphecy.name,
                    description: apiProphecy.description,
                    icon: apiProphecy.icon ?? defaultIcon(for: apiProphecy.name),
                    sfSymbol: symbolForProphecy(apiProphecy),
                    status: ProphecyStatus(rawValue: apiProphecy.status) ?? .active,
                    visibility: ProphecyVisibility(rawValue: apiProphecy.visibility ?? "private") ?? .private,
                    createdOnDesktop: createdOnDesktop,
                    schedule: apiProphecy.schedule, // Human-readable schedule from API
                    lastRun: apiProphecy.lastRun,
                    runs: runs, // Include latest run for home screen display
                    outputStyle: OutputStyle(rawValue: apiProphecy.outputStyle ?? "text") ?? .text,
                    imagePosition: apiProphecy.imagePosition ?? "top",
                    templateId: apiProphecy.templateId,
                    templateCreator: apiProphecy.templateCreator.map { creator in
                        TemplateCreator(
                            id: creator.id,
                            name: creator.name,
                            username: creator.username,
                            image: creator.image
                        )
                    },
                    isFromSystemTemplate: apiProphecy.isFromSystemTemplate
                )
            }
            
            // Sort by last executed time (most recent first)
            // Prophecies with no lastRun go to the end
            // Sort by most recent of: createdAt, updatedAt, or lastRun (OR condition)
            // Whichever is most recent determines the sort order
            let sortedProphecies = convertedProphecies.sorted { prophecy1, prophecy2 in
                // Find the original API prophecy data for date fields
                let api1 = apiProphecies.first { $0.id == prophecy1.id }
                let api2 = apiProphecies.first { $0.id == prophecy2.id }
                
                // Get the most recent date from createdAt, updatedAt, or lastRun
                let date1 = max(
                    max(api1?.createdAt ?? Date.distantPast, api1?.updatedAt ?? Date.distantPast),
                    prophecy1.lastRun ?? Date.distantPast
                )
                let date2 = max(
                    max(api2?.createdAt ?? Date.distantPast, api2?.updatedAt ?? Date.distantPast),
                    prophecy2.lastRun ?? Date.distantPast
                )
                return date1 > date2 // Most recent first
            }
            
            // Cache prophecies for widget
            WidgetDataManager.shared.cacheProphecies(apiProphecies)
            
            // Force UI update by assigning new array on main thread
            await MainActor.run {
                prophecies = sortedProphecies
                lastRefresh = Date()
                isLoading = false
            }
        } catch let apiError as APIClient.APIError {
            if case .unauthorized = apiError {
                // Token expired - try refresh
                if await AuthManager.shared.refreshSession() {
                    await fetchProphecies()
                    return
                }
            }
            error = apiError.localizedDescription
            isLoading = false
        } catch {
            self.error = "Failed to load prophecies"
            isLoading = false
        }
    }
    
    /// Fetch details for a specific prophecy including runs
    func fetchProphecyDetail(id: String) async -> Prophecy? {
        guard let accessToken = keychain.accessToken else {
            error = "Not authenticated"
            return nil
        }
        
        do {
            let apiRuns = try await api.getProphecyRuns(prophecyId: id, accessToken: accessToken)
            
            // Find and update the prophecy with runs
            if let index = prophecies.firstIndex(where: { $0.id == id }) {
                var prophecy = prophecies[index]
                let convertedRuns = apiRuns.map { apiRun -> ProphecyRun in
                    // Use new simplified structure if available, otherwise fall back to legacy fields
                    if let display = apiRun.display,
                       let output = apiRun.output {
                        // Convert AnyCodable dict to [String: Any]
                        let outputDict = output.mapValues { $0.value }
                        
                        // Resolve display mapping
                        let resolved = FieldResolver.resolveDisplayMapping(display: display, output: outputDict)
                        
                        // Convert items
                        let items: [ResultItem]? = resolved.items?.map { item in
                            ResultItem(
                                icon: item.icon,
                                emoji: item.emoji,
                                label: item.label,
                                sublabel: item.sublabel,
                                image: item.image,
                                url: item.url
                            )
                        }
                        
                        // Convert stats
                        let stats: [StatItem]? = resolved.stats?.map { stat in
                            StatItem(
                                value: stat.value,
                                label: stat.label,
                                emoji: stat.emoji,
                                trend: stat.trend.flatMap { StatTrend(rawValue: $0) }
                            )
                        }
                        
                        let resultType: ResultType = ResultType(rawValue: resolved.resultType) ?? .text
                        
                        return ProphecyRun(
                            id: apiRun.id,
                            timestamp: apiRun.startedAt,
                            status: apiRun.status == "completed" || apiRun.status == "success" ? .success : .failed,
                            resultType: resultType,
                            headline: resolved.headline,
                            preview: resolved.preview,
                            items: items,
                            stats: stats,
                            images: resolved.images,
                            fullContent: resolved.fullContent,
                            deliveredTo: nil,
                            deliveryNote: nil
                        )
                    } else {
                        // Fall back to legacy fields
                        let resultType: ResultType = ResultType(rawValue: apiRun.resultType ?? "text") ?? .text

                        let items: [ResultItem]? = apiRun.items?.map { item in
                            ResultItem(
                                icon: item.icon,
                                emoji: item.emoji,
                                label: item.label,
                                sublabel: item.sublabel,
                                image: item.image,
                                url: item.url
                            )
                        }

                        let stats: [StatItem]? = apiRun.stats?.map { stat in
                            StatItem(
                                value: stat.value,
                                label: stat.label,
                                emoji: stat.emoji,
                                trend: stat.trend.flatMap { StatTrend(rawValue: $0) }
                            )
                        }

                        return ProphecyRun(
                            id: apiRun.id,
                            timestamp: apiRun.startedAt,
                            status: apiRun.status == "completed" || apiRun.status == "success" ? .success : .failed,
                            resultType: resultType,
                            headline: apiRun.headline,
                            preview: apiRun.preview,
                            items: items,
                            stats: stats,
                            images: apiRun.images,
                            fullContent: apiRun.fullContent,
                            deliveredTo: apiRun.deliveredTo,
                            deliveryNote: nil
                        )
                    }
                }
                prophecy.runs = convertedRuns
                
                // Update lastRun from the most recent run's timestamp
                if let mostRecentRun = convertedRuns.max(by: { $0.timestamp < $1.timestamp }) {
                    // Create a new Prophecy with updated lastRun since it's a let property
                    let updatedProphecy = Prophecy(
                        id: prophecy.id,
                        name: prophecy.name,
                        description: prophecy.description,
                        icon: prophecy.icon,
                        sfSymbol: prophecy.sfSymbol,
                        status: prophecy.status,
                        visibility: prophecy.visibility,
                        createdOnDesktop: prophecy.createdOnDesktop,
                        schedule: prophecy.schedule,
                    lastRun: mostRecentRun.timestamp, // Update from most recent run
                    runs: convertedRuns,
                    outputStyle: prophecy.outputStyle,
                    imagePosition: prophecy.imagePosition,
                    outputMapping: prophecy.outputMapping,
                    templateId: prophecy.templateId,
                    templateCreator: prophecy.templateCreator,
                    isFromSystemTemplate: prophecy.isFromSystemTemplate
                    )
                    prophecies[index] = updatedProphecy
                    return updatedProphecy
                } else {
                    prophecies[index] = prophecy
                    return prophecy
                }
            }
            return nil
        } catch {
            return nil
        }
    }
    
    /// Refresh prophecies (pull-to-refresh)
    /// Also refreshes workspace list to ensure new prophecies from desktop appear
    func refresh() async {
        await fetchProphecies(refreshWorkspaces: true)
    }
    
    // MARK: - Private Helpers
    
    private func symbolForProphecy(_ prophecy: APIClient.ProphecyListItem) -> String {
        // Derive symbol from name/description
        let text = (prophecy.name + " " + prophecy.description).lowercased()
        
        if text.contains("email") || text.contains("mail") {
            return "envelope.fill"
        } else if text.contains("weather") || text.contains("forecast") {
            return "cloud.sun.fill"
        } else if text.contains("twitter") || text.contains("social") {
            return "bubble.left.and.bubble.right.fill"
        } else if text.contains("stock") || text.contains("finance") || text.contains("money") {
            return "chart.line.uptrend.xyaxis"
        } else if text.contains("birthday") || text.contains("calendar") {
            return "calendar"
        } else if text.contains("news") || text.contains("digest") {
            return "newspaper.fill"
        } else if text.contains("reminder") || text.contains("alert") {
            return "bell.fill"
        } else if text.contains("fitness") || text.contains("health") {
            return "heart.fill"
        } else if text.contains("travel") || text.contains("flight") {
            return "airplane"
        } else {
            return "sparkles"
        }
    }
    
    /// Get default emoji icon based on prophecy name (fallback when not stored)
    private func defaultIcon(for name: String) -> String {
        let n = name.lowercased()
        if n.contains("wear") || n.contains("weather") || n.contains("jacket") { return "👕" }
        if n.contains("twitter") || n.contains("drama") { return "🐦" }
        if n.contains("spending") || n.contains("roast") { return "🔥" }
        if n.contains("mom") || n.contains("text") { return "💕" }
        if n.contains("birthday") { return "🎂" }
        if n.contains("news") || n.contains("digest") { return "📰" }
        if n.contains("revenue") || n.contains("stripe") { return "💰" }
        if n.contains("morning") || n.contains("brief") { return "☀️" }
        if n.contains("email") { return "📧" }
        if n.contains("slack") { return "💬" }
        if n.contains("calendar") || n.contains("meeting") { return "📅" }
        if n.contains("stock") || n.contains("crypto") { return "📈" }
        if n.contains("health") || n.contains("fitness") { return "💪" }
        return "✨"
    }
}

