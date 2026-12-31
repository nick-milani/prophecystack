import Foundation
import SwiftUI

/// Manages deep link handling for the app
@MainActor
class DeepLinkManager: ObservableObject {
    static let shared = DeepLinkManager()
    
    /// The pending share ID to activate after login
    @Published var pendingShareId: String?
    
    /// The current share preview being shown
    @Published var currentSharePreview: SharePreview?
    
    /// Whether to show the share activation sheet
    @Published var showingShareActivation = false
    
    private let api = APIClient.shared
    private let userDefaults = UserDefaults.standard
    
    private let pendingShareKey = "ps_pending_share_id"
    
    private init() {
        // Restore pending share from UserDefaults (in case app was killed)
        pendingShareId = userDefaults.string(forKey: pendingShareKey)
    }
    
    // MARK: - Share Preview Model
    
    struct SharePreview {
        let id: String
        let name: String
        let description: String
        let icon: String?
        let sfSymbol: String
        let sharedBy: String
        let usageCount: Int
        let templateId: String?
        let templateName: String?
        let prompts: [APIClient.SharePrompt]? // For AI-generated prophecies
        let isAIGenerated: Bool
        let requiresSetup: Bool // If true, user goes through creation flow
    }
    
    // MARK: - URL Handling
    
    /// Handle an incoming URL
    func handleURL(_ url: URL) -> Bool {
        guard url.scheme == "psapp" else { return false }
        
        switch url.host {
        case "share":
            // psapp://share/{shareId}
            if let shareId = url.pathComponents.dropFirst().first {
                handleShareLink(shareId: shareId)
            }
            return true
            
        case "prophecy":
            // psapp://prophecy/{prophecyId}
            if let prophecyId = url.pathComponents.dropFirst().first {
                handleProphecyLink(prophecyId: prophecyId)
            }
            return true
            
        default:
            return false
        }
    }
    
    // MARK: - Share Handling
    
    /// Handle a share link
    func handleShareLink(shareId: String) {
        // Check if user is logged in
        if AuthManager.shared.isAuthenticated {
            // User is logged in - show activation UI
            fetchAndShowSharePreview(shareId: shareId)
        } else {
            // User not logged in - save for later
            savePendingShare(shareId: shareId)
            
            // Show share preview anyway (will prompt login after)
            fetchAndShowSharePreview(shareId: shareId)
        }
    }
    
    /// Fetch share preview and show activation UI
    func fetchAndShowSharePreview(shareId: String) {
        Task {
            do {
                let preview = try await api.getSharedProphecy(shareId: shareId)
                
                await MainActor.run {
                    self.currentSharePreview = SharePreview(
                        id: preview.id,
                        name: preview.name,
                        description: preview.description,
                        icon: preview.icon,
                        sfSymbol: preview.sfSymbol,
                        sharedBy: preview.sharedBy,
                        usageCount: preview.usageCount,
                        templateId: preview.templateId,
                        templateName: preview.templateName,
                        prompts: preview.prompts,
                        isAIGenerated: preview.isAIGenerated ?? false,
                        requiresSetup: preview.requiresSetup ?? true
                    )
                    self.showingShareActivation = true
                }
            } catch {
                print("[DeepLinkManager] Failed to fetch share preview: \(error)")
            }
        }
    }
    
    /// Save pending share for after login
    func savePendingShare(shareId: String) {
        pendingShareId = shareId
        userDefaults.set(shareId, forKey: pendingShareKey)
    }
    
    /// Clear pending share
    func clearPendingShare() {
        pendingShareId = nil
        userDefaults.removeObject(forKey: pendingShareKey)
    }
    
    /// Check and process pending share after login
    func processPendingShare() {
        guard let shareId = pendingShareId else { return }
        guard AuthManager.shared.isAuthenticated else { return }
        
        // Fetch and show the share activation UI
        fetchAndShowSharePreview(shareId: shareId)
        
        // Clear the pending share from storage (but keep currentSharePreview)
        userDefaults.removeObject(forKey: pendingShareKey)
    }
    
    /// Record that a user started setting up a shared prophecy (for metrics/notifications)
    /// This is called when user begins the creation flow from a share
    func recordShareActivation(shareId: String) async {
        // Fire and forget - just increments the share count
        await api.recordShareActivation(shareId: shareId)
    }
    
    /// Dismiss the share activation UI
    func dismissShareActivation() {
        // Clear pending share when dismissed
        pendingShareId = nil
        currentSharePreview = nil
        showingShareActivation = false
        userDefaults.removeObject(forKey: pendingShareKey)
    }
    
    // MARK: - Prophecy Link Handling
    
    /// Handle a prophecy deep link (from widget or external source)
    func handleProphecyLink(prophecyId: String) {
        // Post notification to open prophecy (handled by ContentView)
        NotificationCenter.default.post(
            name: .openProphecy,
            object: nil,
            userInfo: ["prophecyId": prophecyId]
        )
    }
}

