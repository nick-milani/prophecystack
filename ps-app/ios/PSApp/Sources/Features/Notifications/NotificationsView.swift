import SwiftUI

struct NotificationsView: View {
    @State private var notifications: [APIClient.AppNotification] = []
    @State private var isLoading = true
    @State private var errorMessage: String?
    @State private var selectedProphecy: Prophecy?
    @State private var showingProphecyDetail = false
    @EnvironmentObject var appState: AppState
    
    // Use singleton directly to avoid EnvironmentObject issues
    private var prophecyManager: ProphecyManager { ProphecyManager.shared }
    
    var body: some View {
        ZStack {
            PSColors.background.ignoresSafeArea()
            
            if isLoading {
                ProgressView()
            } else if let error = errorMessage {
                VStack(spacing: 16) {
                    Image(systemName: "exclamationmark.triangle")
                        .font(.system(size: 40))
                        .foregroundColor(PSColors.error)
                    Text(error)
                        .font(PSTypography.body)
                        .foregroundColor(PSColors.textSecondary)
                    Button("Try Again") {
                        loadNotifications()
                    }
                }
            } else if notifications.isEmpty {
                VStack(spacing: 16) {
                    Image(systemName: "bell.slash")
                        .font(.system(size: 40))
                        .foregroundColor(PSColors.textTertiary)
                    Text("No notifications yet")
                        .font(PSTypography.body)
                        .foregroundColor(PSColors.textSecondary)
                }
            } else {
                List {
                    ForEach(notifications) { notification in
                        NotificationRow(notification: notification, onTap: {
                            handleNotificationTap(notification)
                        })
                            .listRowInsets(EdgeInsets())
                            .listRowSeparator(.hidden)
                            .listRowBackground(Color.clear)
                    }
                }
                .listStyle(.plain)
            }
        }
        .navigationTitle("Notifications")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(PSColors.background, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .navigationDestination(isPresented: $showingProphecyDetail) {
            if let prophecy = selectedProphecy {
                ProphecyDetailView(initialProphecy: prophecy)
                    .environmentObject(appState)
            }
        }
        .task {
            loadNotifications()
        }
    }
    
    private func handleNotificationTap(_ notification: APIClient.AppNotification) {
        guard let data = notification.data else { return }
        
        // Check notification type
        let notificationType = (data["notificationType"]?.value as? String) ?? ""
        
        switch notificationType {
        case "new_follower":
            // Navigate to follower's profile
            if let followerId = data["followerId"]?.value as? String {
                let followerName = data["followerName"]?.value as? String
                appState.homePath.append(.userProfile(userId: followerId, displayName: followerName))
            }
            
        case "new_message":
            // Navigate to conversation in social tab
            if data["conversationId"]?.value as? String != nil {
                // Switch to social tab (conversation navigation can be added later)
                appState.selectedTab = .social
            }
            
        default:
            // Handle prophecy notifications
            if let prophecyIdValue = data["prophecyId"],
               let prophecyId = prophecyIdValue.value as? String {
                // Find prophecy asynchronously to avoid blocking
                Task { @MainActor in
                    if let prophecy = prophecyManager.prophecies.first(where: { $0.id == prophecyId }) {
                        selectedProphecy = prophecy
                        showingProphecyDetail = true
                    } else {
                        // Fetch prophecies and try again
                        await prophecyManager.fetchProphecies()
                        if let prophecy = prophecyManager.prophecies.first(where: { $0.id == prophecyId }) {
                            selectedProphecy = prophecy
                            showingProphecyDetail = true
                        }
                    }
                }
            }
        }
    }
    
    private func loadNotifications() {
        isLoading = true
        errorMessage = nil
        
        Task { @MainActor in
            do {
                guard let token = KeychainHelper.shared.accessToken else {
                    isLoading = false
                    return
                }
                let loaded = try await APIClient.shared.getNotifications(accessToken: token)
                notifications = loaded
                isLoading = false
                // Mark as read after loading (fire and forget)
                Task {
                    try? await APIClient.shared.markNotificationsRead(accessToken: token)
                }
            } catch {
                errorMessage = "Failed to load notifications"
                isLoading = false
            }
        }
    }
}

struct NotificationRow: View {
    let notification: APIClient.AppNotification
    var onTap: (() -> Void)?
    
    // Get notification type from data
    private var notificationType: String? {
        guard let data = notification.data,
              let typeValue = data["notificationType"],
              let type = typeValue.value as? String else {
            return nil
        }
        return type
    }
    
    private var isClickable: Bool {
        // Clickable for prophecy notifications or social notifications
        if let data = notification.data {
            if let _ = data["prophecyId"] { return true }
            if let _ = data["conversationId"] { return true }
            if let _ = data["followerId"] { return true }
        }
        return false
    }
    
    private var actionText: String? {
        switch notificationType {
        case "new_follower": return "View profile"
        case "new_message": return "Open conversation"
        default:
            if notification.data?["prophecyId"] != nil {
                return "View run details"
            }
            return nil
        }
    }
    
    // Get prophecy icon from notification data, or fall back to type-based icon
    private var prophecyIcon: String? {
        guard let data = notification.data,
              let iconValue = data["prophecyIcon"],
              let icon = iconValue.value as? String else {
            return nil
        }
        return icon
    }
    
    var body: some View {
        Button(action: {
            onTap?()
        }) {
            HStack(alignment: .top, spacing: 12) {
                // Icon - show prophecy icon if available, otherwise type-based icon
                ZStack {
                    Circle()
                        .fill(iconColor.opacity(0.1))
                        .frame(width: 40, height: 40)
                    
                    if let emoji = prophecyIcon {
                        // Show prophecy's emoji icon
                        Text(emoji)
                            .font(.system(size: 20))
                    } else {
                        // Fall back to type-based SF Symbol
                        Image(systemName: iconName)
                            .font(.system(size: 18))
                            .foregroundColor(iconColor)
                    }
                }
                
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text(notification.title)
                            .font(PSTypography.bodyBold)
                            .foregroundColor(PSColors.textPrimary)
                        Spacer()
                        Text(timeAgo)
                            .font(.system(size: 12))
                            .foregroundColor(PSColors.textTertiary)
                    }
                    
                    Text(notification.message)
                        .font(PSTypography.body)
                        .foregroundColor(PSColors.textSecondary)
                        .lineLimit(3)
                        .multilineTextAlignment(.leading)
                    
                    if let action = actionText {
                        HStack(spacing: 4) {
                            Text(action)
                                .font(.system(size: 12, weight: .medium))
                                .foregroundColor(PSColors.primary)
                            Image(systemName: "arrow.right")
                                .font(.system(size: 10, weight: .medium))
                                .foregroundColor(PSColors.primary)
                        }
                        .padding(.top, 4)
                    }
                }
            }
            .padding(16)
            .background(notification.isRead ? PSColors.background : PSColors.cardBackground)
            .overlay(
                Rectangle()
                    .frame(height: 1)
                    .foregroundColor(PSColors.cardBorder),
                alignment: .bottom
            )
        }
        .buttonStyle(.plain)
        .disabled(!isClickable)
    }
    
    var iconName: String {
        // Check for social notification types first
        if let type = notificationType {
            switch type {
            case "new_follower": return "person.badge.plus.fill"
            case "new_message": return "bubble.left.and.bubble.right.fill"
            case "prophecy_shared": return "square.and.arrow.up.fill"
            default: break
            }
        }
        
        // Fall back to notification type
        switch notification.type {
        case "error": return "exclamationmark.triangle.fill"
        case "success": return "checkmark.circle.fill"
        case "warning": return "exclamationmark.circle.fill"
        case "social": return "person.2.fill"
        default: return "bell.fill"
        }
    }
    
    var iconColor: Color {
        // Social notification types get a nice blue color
        if let type = notificationType {
            switch type {
            case "new_follower": return .blue
            case "new_message": return .purple
            case "prophecy_shared": return PSColors.primary
            default: break
            }
        }
        
        switch notification.type {
        case "error": return PSColors.error
        case "success": return PSColors.primary
        case "warning": return .orange
        case "social": return .blue
        default: return PSColors.accent
        }
    }
    
    var timeAgo: String {
        let formatter = RelativeDateTimeFormatter()
        formatter.unitsStyle = .abbreviated
        return formatter.localizedString(for: notification.createdAt, relativeTo: Date())
    }
}

// Simple loading view when navigating to a prophecy that might not be cached
struct ProphecyLoadingView: View {
    let prophecyId: String
    @EnvironmentObject var appState: AppState
    @State private var prophecy: Prophecy?
    @State private var isLoading = true
    @State private var errorMessage: String?
    @Environment(\.dismiss) private var dismiss
    
    // Use singleton directly
    private var prophecyManager: ProphecyManager { ProphecyManager.shared }
    
    var body: some View {
        ZStack {
            PSColors.background.ignoresSafeArea()
            
            if isLoading {
                VStack(spacing: 16) {
                    ProgressView()
                        .tint(PSColors.primary)
                    Text("Loading prophecy...")
                        .font(PSTypography.body)
                        .foregroundColor(PSColors.textSecondary)
                }
            } else if let prophecy = prophecy {
                ProphecyDetailView(initialProphecy: prophecy)
                    .environmentObject(appState)
            } else if let error = errorMessage {
                VStack(spacing: 16) {
                    Image(systemName: "exclamationmark.triangle")
                        .font(.system(size: 40))
                        .foregroundColor(PSColors.error)
                    Text(error)
                        .font(PSTypography.body)
                        .foregroundColor(PSColors.textSecondary)
                    
                    Button("Go Back") {
                        dismiss()
                    }
                    .buttonStyle(.bordered)
                    .tint(PSColors.primary)
                }
            }
        }
        .task {
            await loadProphecy()
        }
    }
    
    private func loadProphecy() async {
        // Check if prophecy is already in manager
        if let existing = prophecyManager.prophecies.first(where: { $0.id == prophecyId }) {
            self.prophecy = existing
            self.isLoading = false
            return
        }
        
        // Fetch prophecy list and try to find it
        await prophecyManager.fetchProphecies()
        if let found = prophecyManager.prophecies.first(where: { $0.id == prophecyId }) {
            self.prophecy = found
        } else {
            self.errorMessage = "Prophecy not found"
        }
        self.isLoading = false
    }
}
