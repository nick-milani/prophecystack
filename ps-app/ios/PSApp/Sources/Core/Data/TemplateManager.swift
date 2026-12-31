import Foundation
import SwiftUI

/// Manages template data and prophecy creation from templates
@MainActor
class TemplateManager: ObservableObject {
    static let shared = TemplateManager()
    
    @Published var pinnedTemplates: [APIClient.TemplateListItem] = []
    @Published var templates: [APIClient.TemplateListItem] = []
    @Published var isLoading = false
    @Published var error: String?
    @Published var meta: APIClient.TemplateListMeta?
    
    // Sort and filter state
    @Published var currentSort: APIClient.TemplateSortOption = .default
    @Published var currentCountry: String? = nil // nil = user's country + worldwide
    
    private let api = APIClient.shared
    private let keychain = KeychainHelper.shared
    
    private init() {}
    
    /// All templates (pinned + regular) for display
    var allTemplates: [APIClient.TemplateListItem] {
        pinnedTemplates + templates
    }
    
    // MARK: - Fetch Templates
    
    func fetchTemplates(
        sort: APIClient.TemplateSortOption? = nil,
        category: String? = nil,
        country: String? = nil
    ) async {
        guard let accessToken = keychain.accessToken else {
            // Use mock data when not authenticated
            print("[TemplateManager] No access token, skipping fetch")
            return
        }
        print("[TemplateManager] Fetching templates with token: \(accessToken.prefix(20))...")
        
        isLoading = true
        error = nil
        
        let sortToUse = sort ?? currentSort
        let countryToUse = country ?? currentCountry
        
        do {
            let response = try await api.getTemplates(
                accessToken: accessToken,
                sort: sortToUse,
                category: category,
                country: countryToUse
            )
            pinnedTemplates = response.pinnedTemplates ?? []
            templates = response.templates
            meta = response.meta
            currentSort = sortToUse
            if country != nil {
                currentCountry = country
            }
            isLoading = false
            print("[TemplateManager] Fetched \(templates.count) templates, \(pinnedTemplates.count) pinned")
        } catch let apiError as APIClient.APIError {
            print("[TemplateManager] API Error: \(apiError)")
            if case .unauthorized = apiError {
                if await AuthManager.shared.refreshSession() {
                    await fetchTemplates(sort: sort, category: category, country: country)
                    return
                }
            }
            error = apiError.localizedDescription
            isLoading = false
        } catch {
            print("[TemplateManager] Error: \(error)")
            self.error = "Failed to load templates"
            isLoading = false
        }
    }
    
    // MARK: - Rate Template
    
    // Rate a template (1-5 stars with half-star support: 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5)
    func rateTemplate(templateId: String, rating: Double, review: String? = nil) async -> Bool {
        guard let accessToken = keychain.accessToken else {
            return false
        }
        
        do {
            _ = try await api.rateTemplate(
                templateId: templateId,
                rating: rating,
                review: review,
                accessToken: accessToken
            )
            // Refresh templates to get updated ratings
            await fetchTemplates()
            return true
        } catch {
            return false
        }
    }
    
    // MARK: - Get Template Rating Info
    
    func getTemplateRating(templateId: String) async -> APIClient.TemplateRatingInfo? {
        guard let accessToken = keychain.accessToken else {
            return nil
        }
        
        do {
            return try await api.getTemplateRating(templateId: templateId, accessToken: accessToken)
        } catch {
            return nil
        }
    }
    
    // MARK: - Pin/Unpin Templates
    
    /// Check if a template is pinned
    func isPinned(templateId: String) -> Bool {
        pinnedTemplates.contains { $0.id == templateId }
    }
    
    /// Pin a template (bypasses rotation, always visible)
    /// Non-blocking: optimistically updates UI, performs API call in background
    func pinTemplate(templateId: String) async -> Bool {
        guard let accessToken = keychain.accessToken else {
            return false
        }
        
        // Find the template in the regular templates list
        guard let templateIndex = templates.firstIndex(where: { $0.id == templateId }) else {
            // Already pinned or not found
            return false
        }
        
        let template = templates[templateIndex]
        
        // Optimistically update UI immediately (non-blocking)
        pinnedTemplates.append(template)
        templates.remove(at: templateIndex)
        
        // Perform API call in background without blocking UI
        Task { [weak self, accessToken] in
            guard let self = self else { return }
            do {
                _ = try await self.api.pinTemplate(templateId: templateId, accessToken: accessToken)
                // Refresh templates in background to sync with server (non-blocking)
                await self.fetchTemplates()
            } catch {
                // On error, revert optimistic update and refresh from server
                await self.fetchTemplates()
            }
        }
        
        return true
    }
    
    /// Unpin a template
    /// Non-blocking: optimistically updates UI, performs API call in background
    func unpinTemplate(templateId: String) async -> Bool {
        guard let accessToken = keychain.accessToken else {
            return false
        }
        
        // Find the template in the pinned templates list
        guard let templateIndex = pinnedTemplates.firstIndex(where: { $0.id == templateId }) else {
            // Not pinned or not found
            return false
        }
        
        let template = pinnedTemplates[templateIndex]
        
        // Optimistically update UI immediately (non-blocking)
        templates.append(template)
        pinnedTemplates.remove(at: templateIndex)
        
        // Perform API call in background without blocking UI
        Task { [weak self, accessToken] in
            guard let self = self else { return }
            do {
                try await self.api.unpinTemplate(templateId: templateId, accessToken: accessToken)
                // Refresh templates in background to sync with server (non-blocking)
                await self.fetchTemplates()
            } catch {
                // On error, revert optimistic update and refresh from server
                await self.fetchTemplates()
            }
        }
        
        return true
    }
    
    /// Toggle pin status
    /// Non-blocking: optimistically updates UI, performs API call in background
    func togglePin(templateId: String) async -> Bool {
        if isPinned(templateId: templateId) {
            return await unpinTemplate(templateId: templateId)
        } else {
            return await pinTemplate(templateId: templateId)
        }
    }
    
    // MARK: - Get Template Detail
    
    func getTemplateDetail(id: String) async -> APIClient.TemplateDetail? {
        guard let accessToken = keychain.accessToken else {
            print("[TemplateManager] No access token for template detail")
            return nil
        }
        
        do {
            return try await api.getTemplate(id: id, accessToken: accessToken)
        } catch {
            print("[TemplateManager] Error fetching template detail for \(id): \(error)")
            return nil
        }
    }
    
    // MARK: - Create Prophecy from Template
    
    func createProphecyFromTemplate(
        templateId: String,
        values: [String: String],
        suppressTestNotifications: Bool = true,
        outputStyle: String? = nil
    ) async -> Result<APIClient.CreateFromTemplateResponse, Error> {
        guard let accessToken = keychain.accessToken else {
            return .failure(APIClient.APIError.unauthorized)
        }
        
        // Use the currently selected workspace
        let workspaceId = AuthManager.shared.currentWorkspaceId
        
        do {
            let response = try await api.createProphecyFromTemplate(
                templateId: templateId,
                values: values,
                workspaceId: workspaceId,
                suppressTestNotifications: suppressTestNotifications,
                outputStyle: outputStyle,
                accessToken: accessToken
            )
            
            // Refresh prophecies list so new one shows up
            await ProphecyManager.shared.fetchProphecies()
            
            return .success(response)
        } catch {
            return .failure(error)
        }
    }
}

