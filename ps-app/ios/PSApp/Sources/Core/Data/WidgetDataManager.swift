import Foundation

/// Manages sharing prophecy data with the widget extension via App Groups
class WidgetDataManager {
    static let shared = WidgetDataManager()
    
    private let appGroupIdentifier = "group.com.prophecystack.psapp"
    private let propheciesCacheKey = "prophecies_cache"
    private let widgetVisibilityKeyPrefix = "widget_visible_"
    
    private init() {}
    
    /// Cache prophecies to shared storage for widget access
    /// Only caches prophecies that are enabled for widget display
    func cacheProphecies(_ prophecies: [APIClient.ProphecyListItem]) {
        guard let sharedDefaults = UserDefaults(suiteName: appGroupIdentifier) else {
            print("[WidgetDataManager] Failed to access App Group")
            return
        }
        
        // Filter prophecies to only include those enabled for widget
        let visibleProphecies = prophecies.filter { prophecy in
            isProphecyVisibleInWidget(prophecyId: prophecy.id)
        }
        
        // Convert to cacheable format
        let cached = visibleProphecies.map { prophecy in
            CachedProphecy(
                id: prophecy.id,
                name: prophecy.name,
                icon: prophecy.icon,
                status: prophecy.status,
                lastRun: prophecy.lastRun,
                latestRun: prophecy.latestRun.map { run in
                    CachedProphecy.LatestRun(
                        headline: run.headline,
                        preview: run.preview
                    )
                }
            )
        }
        
        // Encode and store
        if let data = try? JSONEncoder().encode(cached) {
            sharedDefaults.set(data, forKey: propheciesCacheKey)
            sharedDefaults.synchronize()
            print("[WidgetDataManager] Cached \(cached.count) prophecies for widget (filtered from \(prophecies.count) total)")
        } else {
            print("[WidgetDataManager] Failed to encode prophecies")
        }
    }
    
    /// Check if a prophecy should be visible in the widget
    /// Defaults to true (visible) if not explicitly set
    func isProphecyVisibleInWidget(prophecyId: String) -> Bool {
        // Check shared UserDefaults first (for widget extension access)
        if let sharedDefaults = UserDefaults(suiteName: appGroupIdentifier),
           sharedDefaults.object(forKey: widgetVisibilityKeyPrefix + prophecyId) != nil {
            return sharedDefaults.bool(forKey: widgetVisibilityKeyPrefix + prophecyId)
        }
        
        // Fall back to standard UserDefaults (for main app)
        let key = widgetVisibilityKeyPrefix + prophecyId
        if UserDefaults.standard.object(forKey: key) != nil {
            let value = UserDefaults.standard.bool(forKey: key)
            // Sync to shared defaults for widget access
            if let sharedDefaults = UserDefaults(suiteName: appGroupIdentifier) {
                sharedDefaults.set(value, forKey: key)
                sharedDefaults.synchronize()
            }
            return value
        }
        
        // Default to true (visible) if not set
        return true
    }
    
    /// Set whether a prophecy should be visible in the widget
    func setProphecyVisibleInWidget(prophecyId: String, visible: Bool) {
        let key = widgetVisibilityKeyPrefix + prophecyId
        
        // Store in standard UserDefaults (main app)
        UserDefaults.standard.set(visible, forKey: key)
        UserDefaults.standard.synchronize()
        
        // Also store in shared UserDefaults (for widget extension access)
        if let sharedDefaults = UserDefaults(suiteName: appGroupIdentifier) {
            sharedDefaults.set(visible, forKey: key)
            sharedDefaults.synchronize()
        }
        
        print("[WidgetDataManager] Set prophecy \(prophecyId) widget visibility to \(visible) (key: \(key))")
    }
    
    /// Clear cached data
    func clearCache() {
        guard let sharedDefaults = UserDefaults(suiteName: appGroupIdentifier) else {
            return
        }
        sharedDefaults.removeObject(forKey: propheciesCacheKey)
        sharedDefaults.synchronize()
    }
    
    // MARK: - Private Models
    
    private struct CachedProphecy: Codable {
        let id: String
        let name: String
        let icon: String?
        let status: String
        let lastRun: Date?
        let latestRun: LatestRun?
        
        struct LatestRun: Codable {
            let headline: String?
            let preview: String?
        }
    }
}
