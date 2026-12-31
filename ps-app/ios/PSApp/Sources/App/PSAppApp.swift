import SwiftUI
import UserNotifications

@main
struct PSAppApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate
    @StateObject private var appState = AppState()
    @StateObject private var deepLinkManager = DeepLinkManager.shared
    
    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(appState)
                .environmentObject(deepLinkManager)
                .preferredColorScheme(.dark)
                .onOpenURL { url in
                    handleDeepLink(url)
                }
        }
    }
    
    private func handleDeepLink(_ url: URL) {
        // Handle psapp:// deep links
        guard url.scheme == "psapp" else { return }
        
        switch url.host {
        case "prophecy":
            // psapp://prophecy/{id}
            if let prophecyId = url.pathComponents.dropFirst().first {
                NotificationCenter.default.post(
                    name: .openProphecy,
                    object: nil,
                    userInfo: ["prophecyId": prophecyId]
                )
            }
            
        case "share":
            // psapp://share/{shareId}
            if let shareId = url.pathComponents.dropFirst().first {
                // Use DeepLinkManager to handle share links
                deepLinkManager.handleShareLink(shareId: shareId)
            }
            
        default:
            break
        }
    }
}

// MARK: - App Delegate (for Push Notifications)

class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }
    
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Task { @MainActor in
            PushNotificationManager.shared.registerDeviceToken(deviceToken)
        }
    }
    
    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        Task { @MainActor in
            PushNotificationManager.shared.failedToRegister(error: error)
        }
    }
    
    // Handle notification when app is in foreground
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        return [.banner, .sound, .badge]
    }
    
    // Handle notification tap
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        await MainActor.run {
            PushNotificationManager.shared.handleNotification(response)
        }
    }
}

// MARK: - App State
class AppState: ObservableObject {
    @Published var isAuthenticated: Bool = false
    @Published var selectedTab: Tab = .home
    @Published var pendingDeepLink: DeepLink?
    
    // Navigation paths for each tab (Instagram-style navigation)
    @Published var homePath: [AppNavDestination] = []
    @Published var createPath: [AppNavDestination] = []
    @Published var socialPath: [AppNavDestination] = []
    @Published var settingsPath: [AppNavDestination] = []
    
    enum Tab {
        case home
        case create
        case social
        case settings
    }
    
    enum DeepLink {
        case prophecy(id: String)
        case share(id: String)
    }
    
    // Navigate to a user profile from any tab
    func navigateToProfile(userId: String, displayName: String?) {
        let destination = AppNavDestination.userProfile(userId: userId, displayName: displayName)
        switch selectedTab {
        case .home:
            homePath.append(destination)
        case .create:
            createPath.append(destination)
        case .social:
            socialPath.append(destination)
        case .settings:
            settingsPath.append(destination)
        }
    }
    
    // Pop to root for current tab
    func popToRoot() {
        switch selectedTab {
        case .home:
            homePath.removeAll()
        case .create:
            createPath.removeAll()
        case .social:
            socialPath.removeAll()
        case .settings:
            settingsPath.removeAll()
        }
    }
}

