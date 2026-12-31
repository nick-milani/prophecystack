import Foundation
import Combine
import SwiftUI

/// Manages environment data and default environment selection
@MainActor
class EnvironmentManager: ObservableObject {
    static let shared = EnvironmentManager()
    
    @Published var environments: [APIClient.Environment] = []
    @Published var defaultEnvironmentId: String?
    @Published var environmentCount: Int = 1
    @Published var isLoading: Bool = false
    
    private let userDefaults = UserDefaults.standard
    private let defaultEnvironmentKey = "defaultEnvironmentId"
    
    private init() {
        // Load cached default environment from UserDefaults
        defaultEnvironmentId = userDefaults.string(forKey: defaultEnvironmentKey)
    }
    
    /// Fetch environments from API and update cache
    func fetchEnvironments(accessToken: String) async throws {
        isLoading = true
        defer { isLoading = false }
        
        let response = try await APIClient.shared.getDefaultEnvironment(accessToken: accessToken)
        
        await MainActor.run {
            self.environments = response.environments
            self.environmentCount = response.environmentCount
            
            // Use API default if we don't have one cached, or if cached one doesn't exist
            if let apiDefault = response.defaultEnvironmentId {
                if defaultEnvironmentId == nil || !environments.contains(where: { $0.id == defaultEnvironmentId }) {
                    defaultEnvironmentId = apiDefault
                    saveDefaultEnvironment()
                }
            } else if !environments.isEmpty {
                // No API default, use first environment
                defaultEnvironmentId = environments[0].id
                saveDefaultEnvironment()
            }
        }
    }
    
    /// Set default environment (saves to UserDefaults and optionally to API)
    func setDefaultEnvironment(_ environmentId: String, accessToken: String? = nil) async throws {
        // Validate environment exists
        guard environments.contains(where: { $0.id == environmentId }) else {
            throw NSError(domain: "EnvironmentManager", code: 404, userInfo: [NSLocalizedDescriptionKey: "Environment not found"])
        }
        
        defaultEnvironmentId = environmentId
        saveDefaultEnvironment()
        
        // Optionally sync to API
        if let accessToken = accessToken {
            try await APIClient.shared.setDefaultEnvironment(environmentId: environmentId, accessToken: accessToken)
        }
    }
    
    /// Get default environment (returns first if none set)
    func getDefaultEnvironment() -> APIClient.Environment? {
        if let defaultId = defaultEnvironmentId,
           let env = environments.first(where: { $0.id == defaultId }) {
            return env
        }
        return environments.first
    }
    
    /// Check if user has multiple environments
    var hasMultipleEnvironments: Bool {
        return environmentCount > 1
    }
    
    private func saveDefaultEnvironment() {
        if let defaultId = defaultEnvironmentId {
            userDefaults.set(defaultId, forKey: defaultEnvironmentKey)
        } else {
            userDefaults.removeObject(forKey: defaultEnvironmentKey)
        }
    }
}
