import SwiftUI
import UserNotifications

/// Manages push notification registration and handling
@MainActor
class PushNotificationManager: NSObject, ObservableObject {
    static let shared = PushNotificationManager()
    
    @Published var isAuthorized = false
    @Published var deviceToken: String?
    
    private let api = APIClient.shared
    private let keychain = KeychainHelper.shared
    
    override private init() {
        super.init()
    }
    
    // MARK: - Request Permission
    
    /// Request push notification permission if not already authorized
    /// Returns true if permission is granted, false otherwise
    func requestPermission() async -> Bool {
        let center = UNUserNotificationCenter.current()
        
        // First check current authorization status
        let settings = await center.notificationSettings()
        let currentStatus = settings.authorizationStatus
        
        print("[PushNotificationManager] Current authorization status: \(currentStatus.rawValue)")
        
        // If already authorized, just register for remote notifications
        if currentStatus == .authorized {
            print("[PushNotificationManager] Already authorized, registering for remote notifications")
            isAuthorized = true
            await MainActor.run {
                UIApplication.shared.registerForRemoteNotifications()
            }
            return true
        }
        
        // If denied, we can't request again (user must go to Settings)
        if currentStatus == .denied {
            print("[PushNotificationManager] Permission denied - user must enable in Settings")
            isAuthorized = false
            return false
        }
        
        // Request authorization (will show system prompt)
        do {
            print("[PushNotificationManager] Requesting authorization...")
            let granted = try await center.requestAuthorization(options: [.alert, .sound, .badge])
            isAuthorized = granted
            print("[PushNotificationManager] Authorization granted: \(granted)")
            
            if granted {
                // Register for remote notifications on main thread
                // Note: This will fail silently if Push Notifications capability is not enabled
                // (e.g., on free Apple Developer accounts)
                await MainActor.run {
                    UIApplication.shared.registerForRemoteNotifications()
                }
            }
            
            return granted
        } catch {
            print("[PushNotificationManager] Permission request error: \(error)")
            isAuthorized = false
            return false
        }
    }
    
    // MARK: - Check Current Status
    
    func checkAuthorizationStatus() async {
        let center = UNUserNotificationCenter.current()
        let settings = await center.notificationSettings()
        let status = settings.authorizationStatus
        isAuthorized = status == .authorized
        
        print("[PushNotificationManager] Authorization status checked: \(status.rawValue) (authorized: \(isAuthorized))")
        
        // If authorized but not registered, register for remote notifications
        if isAuthorized && deviceToken == nil {
            print("[PushNotificationManager] Authorized but no device token, registering...")
            await MainActor.run {
                UIApplication.shared.registerForRemoteNotifications()
            }
        }
    }
    
    // MARK: - Handle Device Token
    
    func registerDeviceToken(_ tokenData: Data) {
        let token = tokenData.map { String(format: "%02.2hhx", $0) }.joined()
        deviceToken = token
        print("[PushNotificationManager] Device token received: \(token.prefix(20))...")
        
        // Send to backend
        Task {
            await sendTokenToBackend(token)
        }
    }
    
    func failedToRegister(error: Error) {
        print("[PushNotificationManager] Failed to register for push notifications: \(error.localizedDescription)")
        print("[PushNotificationManager] Error details: \(error)")
        
        // Check if it's a permission issue or capability issue
        if let nsError = error as NSError? {
            print("[PushNotificationManager] Error domain: \(nsError.domain), code: \(nsError.code)")
            
            // Check for common errors
            if nsError.domain == "com.apple.dt.MobileDeviceErrorDomain" {
                print("[PushNotificationManager] This might be a provisioning profile issue")
            }
            
            // Check if it's the "personal team doesn't support push" error
            let errorDescription = error.localizedDescription.lowercased()
            if errorDescription.contains("personal") || errorDescription.contains("development team") {
                print("[PushNotificationManager] ⚠️ Push Notifications require a paid Apple Developer Program membership ($99/year)")
                print("[PushNotificationManager] Free/personal teams cannot use Push Notifications capability")
            }
        }
    }
    
    private func sendTokenToBackend(_ token: String) async {
        guard let accessToken = keychain.accessToken else {
            return
        }
        
        do {
            try await api.registerPushToken(token: token, platform: "ios", accessToken: accessToken)
            print("Push token registered successfully")
        } catch {
            print("Failed to register push token with backend: \(error)")
        }
    }
    
    // MARK: - Handle Notifications
    
    func handleNotification(_ response: UNNotificationResponse) {
        let userInfo = response.notification.request.content.userInfo
        
        guard let type = userInfo["type"] as? String else {
            return
        }
        
        switch type {
        case "prophecy_result", "prophecy_error":
            if let prophecyId = userInfo["prophecyId"] as? String {
                // Navigate to prophecy detail
                NotificationCenter.default.post(
                    name: .openProphecy,
                    object: nil,
                    userInfo: ["prophecyId": prophecyId]
                )
            }
            
        case "share_received":
            if let shareId = userInfo["shareId"] as? String {
                // Navigate to shared prophecy
                NotificationCenter.default.post(
                    name: .openSharedProphecy,
                    object: nil,
                    userInfo: ["shareId": shareId]
                )
            }
            
        default:
            break
        }
    }
    
    // MARK: - Unregister
    
    func unregisterToken() async {
        guard let token = deviceToken,
              let accessToken = keychain.accessToken else {
            return
        }
        
        do {
            try await api.unregisterPushToken(token: token, accessToken: accessToken)
            deviceToken = nil
        } catch {
            print("Failed to unregister push token: \(error)")
        }
    }
}

// MARK: - Notification Names

extension Notification.Name {
    static let openProphecy = Notification.Name("openProphecy")
    static let openSharedProphecy = Notification.Name("openSharedProphecy")
}

