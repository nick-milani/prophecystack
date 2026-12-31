import SwiftUI
import PhotosUI

struct SettingsView: View {
    @StateObject private var authManager = AuthManager.shared
    @StateObject private var oauthManager = OAuthManager.shared
    @StateObject private var environmentManager = EnvironmentManager.shared
    @State private var user = MockData.currentUser
    @State private var connectedServices: [ConnectedService] = []
    @State private var isLoadingIntegrations = false
    @State private var notificationsEnabled = true
    @StateObject private var pushManager = PushNotificationManager.shared
    @State private var showingPermissionAlert = false
    @State private var weeklyRecapEnabled = true
    @State private var showingUpgradeSheet = false
    @State private var selectedService: ConnectedService?
    @State private var selectedIntegrationId: String?
    @State private var showingAddService = false
    @State private var isSigningOut = false
    @State private var showingPasswordReset = false
    @State private var isRequestingPasswordReset = false
    @State private var selectedPhotoItem: PhotosPickerItem?
    @State private var isUploadingPhoto = false
    @State private var showingPhotoOptions = false
    @State private var showingFeedback = false
    @State private var feedbackType: FeedbackType = .general
    @State private var showCopiedToast = false
    @State private var messagePreference: String = "anyone"
    @State private var isLoadingMessagePref = false
    
    // Privacy settings
    @State private var profileVisibility: String = "hidden"
    @State private var defaultProphecyVisibility: String = "private"
    @State private var showFollowers: Bool = true
    @State private var showFollowing: Bool = true
    @State private var showActivityStatus: Bool = false
    @State private var isLoadingPrivacy = false
    
    // Username change
    @State private var showingUsernameChange = false
    
    var body: some View {
        ZStack {
            PSColors.background
                .ignoresSafeArea()
            
            ScrollView {
                VStack(spacing: 24) {
                    // Account Section
                    accountSection
                    
                    // Workspace Section (if multiple)
                    if authManager.workspaces.count > 1 {
                        workspaceSection
                    }
                    
                    // Default Environment Section (if multiple environments)
                    if environmentManager.hasMultipleEnvironments {
                        defaultEnvironmentSection
                    }
                    
                    // Subscription Section
                    subscriptionSection
                    
                    // Connected Services Section
                    connectedServicesSection
                    
                    // Notifications Section
                    notificationsSection
                    
                    // Privacy & Messaging Section
                    privacySection
                    
                    // Help & Support
                    helpSection
                    
                    // App Info
                    appInfoSection
                    
                    // Sign Out
                    signOutButton
                }
                .padding()
            }
        }
        .navigationTitle("Settings")
        .navigationBarTitleDisplayMode(.large)
        .toolbarBackground(PSColors.background, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .sheet(isPresented: $showingUpgradeSheet) {
            UpgradeView()
        }
        .sheet(isPresented: $showingFeedback) {
            FeedbackView(initialType: feedbackType)
        }
        .sheet(isPresented: $showingUsernameChange) {
            ChangeUsernameView(onComplete: {
                showingUsernameChange = false
                authManager.refreshCurrentUser()
            })
        }
        .confirmationDialog("Profile Photo", isPresented: $showingPhotoOptions) {
            PhotosPicker(selection: $selectedPhotoItem, matching: .images) {
                Text("Choose Photo")
            }
            if authManager.currentUser?.profilePictureUrl != nil {
                Button("Remove Photo", role: .destructive) {
                    removeProfilePicture()
                }
            }
            Button("Cancel", role: .cancel) { }
        }
        .onChange(of: selectedPhotoItem) { _, newItem in
            if let newItem = newItem {
                uploadProfilePicture(newItem)
                selectedPhotoItem = nil
            }
        }
        .alert("Push Notifications", isPresented: $showingPermissionAlert) {
            Button("Open Settings") {
                if let settingsUrl = URL(string: UIApplication.openSettingsURLString) {
                    UIApplication.shared.open(settingsUrl)
                }
            }
            Button("Cancel", role: .cancel) { }
        } message: {
            Text("To enable push notifications, please allow notifications in Settings.")
        }
        .task {
            await loadData()
        }
        .sheet(item: Binding(
            get: { selectedIntegrationId.map { IntegrationIdWrapper(id: $0) } },
            set: { selectedIntegrationId = $0?.id }
        )) { wrapper in
            IntegrationDetailView(integrationId: wrapper.id)
        }
    }
    
    // MARK: - Helper Types
    
    private struct IntegrationIdWrapper: Identifiable {
        let id: String
    }
    
    // MARK: - Data Loading
    
    private func loadData() async {
        guard let accessToken = KeychainHelper.shared.accessToken else { return }
        
        // Load environments
        try? await environmentManager.fetchEnvironments(accessToken: accessToken)
        
        // Load integrations
        await loadIntegrations(accessToken: accessToken)
    }
    
    private func loadIntegrations(accessToken: String) async {
        isLoadingIntegrations = true
        defer { isLoadingIntegrations = false }
        
        do {
            let integrations = try await APIClient.shared.getIntegrations(accessToken: accessToken)
            
            // Convert to ConnectedService format
            connectedServices = integrations.map { integration in
                ConnectedService(
                    id: integration.id,
                    provider: integration.provider,
                    name: integration.name,
                    icon: integration.sfSymbol,
                    description: integration.provider,
                    accounts: integration.isConnected ? [
                        ConnectedAccount(
                            id: integration.id,
                            identifier: integration.connectedAccount ?? integration.provider,
                            displayName: integration.name,
                            connectedAt: integration.lastVerified ?? Date(),
                            scopes: [],
                            usedByProphecies: []
                        )
                    ] : []
                )
            }
        } catch {
            print("[SettingsView] Error loading integrations: \(error)")
        }
    }
    
    // MARK: - Account Section
    
    private var accountSection: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Account")
                .font(PSTypography.title3)
                .foregroundColor(PSColors.textPrimary)
            
            VStack(spacing: 0) {
                // Profile row with photo
                HStack(spacing: 16) {
                    // Avatar with photo picker
                    Button(action: { showingPhotoOptions = true }) {
                        ZStack {
                            if let urlString = authManager.currentUser?.profilePictureUrl,
                               let url = URL(string: urlString) {
                                AsyncImage(url: url) { phase in
                                    switch phase {
                                    case .success(let image):
                                        image
                                            .resizable()
                                            .scaledToFill()
                                    case .failure(_):
                                        profilePlaceholder
                                    case .empty:
                                        ProgressView()
                                            .tint(PSColors.primary)
                                    @unknown default:
                                        profilePlaceholder
                                    }
                                }
                                .frame(width: 60, height: 60)
                                .clipShape(Circle())
                            } else {
                                profilePlaceholder
                            }
                            
                            // Camera badge
                            Circle()
                                .fill(PSColors.primary)
                                .frame(width: 22, height: 22)
                                .overlay(
                                    Image(systemName: "camera.fill")
                                        .font(.system(size: 10))
                                        .foregroundColor(PSColors.onPrimary)
                                )
                                .offset(x: 20, y: 20)
                            
                            if isUploadingPhoto {
                                Circle()
                                    .fill(PSColors.background.opacity(0.7))
                                    .frame(width: 60, height: 60)
                                ProgressView()
                                    .tint(PSColors.primary)
                            }
                        }
                    }
                    .disabled(isUploadingPhoto)
                    
                    VStack(alignment: .leading, spacing: 2) {
                        Text(authManager.currentUser?.displayName ?? authManager.currentUser?.name ?? user.name)
                            .font(PSTypography.bodyBold)
                            .foregroundColor(PSColors.textPrimary)
                        
                        if let username = authManager.currentUser?.username {
                            Text("@\(username)")
                                .font(PSTypography.caption)
                                .foregroundColor(PSColors.primary)
                        }
                        
                        Text(authManager.currentUser?.email ?? user.email)
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textSecondary)
                        
                        Text("Tap photo to change")
                            .font(.system(size: 10))
                            .foregroundColor(PSColors.textTertiary)
                    }
                    
                    Spacer()
                }
                .padding()
                
                Divider()
                    .background(PSColors.cardBorder)
                
                // Change username row
                Button(action: { showingUsernameChange = true }) {
                    HStack {
                        Image(systemName: "at")
                            .font(.system(size: 16, weight: .bold))
                            .foregroundColor(PSColors.textSecondary)
                            .frame(width: 24)
                        
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Change Username")
                                .font(PSTypography.body)
                                .foregroundColor(PSColors.textPrimary)
                            
                            if let username = authManager.currentUser?.username {
                                Text("Currently @\(username)")
                                    .font(PSTypography.caption)
                                    .foregroundColor(PSColors.textSecondary)
                            } else {
                                Text("Set your @username")
                                    .font(PSTypography.caption)
                                    .foregroundColor(PSColors.textSecondary)
                            }
                        }
                        
                        Spacer()
                        
                        Image(systemName: "chevron.right")
                            .font(.system(size: 12))
                            .foregroundColor(PSColors.textTertiary)
                    }
                    .padding()
                }
                
                Divider()
                    .background(PSColors.cardBorder)
                
                // Password reset row
                Button(action: requestPasswordReset) {
                    HStack {
                        Image(systemName: "key.fill")
                            .font(.system(size: 16))
                            .foregroundColor(PSColors.textSecondary)
                            .frame(width: 24)
                        
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Reset Password")
                                .font(PSTypography.body)
                                .foregroundColor(PSColors.textPrimary)
                            
                            Text("Send a reset link to your email")
                                .font(PSTypography.caption)
                                .foregroundColor(PSColors.textSecondary)
                        }
                        
                        Spacer()
                        
                        if isRequestingPasswordReset {
                            ProgressView()
                                .tint(PSColors.primary)
                        } else {
                            Image(systemName: "chevron.right")
                                .font(.system(size: 12))
                                .foregroundColor(PSColors.textTertiary)
                        }
                    }
                    .padding()
                }
                .disabled(isRequestingPasswordReset)
            }
            .background(PSColors.cardBackground)
            .cornerRadius(16)
            .overlay(
                RoundedRectangle(cornerRadius: 16)
                    .stroke(PSColors.cardBorder, lineWidth: 1)
            )
        }
        .alert("Password Reset", isPresented: $showingPasswordReset) {
            Button("OK") { }
        } message: {
            Text("Check your email for a password reset link.")
        }
    }
    
    private func requestPasswordReset() {
        guard let email = authManager.currentUser?.email else { return }
        isRequestingPasswordReset = true
        
        Task {
            // TODO: Call actual password reset API
            try? await Task.sleep(nanoseconds: 1_000_000_000)
            isRequestingPasswordReset = false
            showingPasswordReset = true
        }
    }
    
    private var profilePlaceholder: some View {
        Circle()
            .fill(PSColors.primary.opacity(0.2))
            .frame(width: 60, height: 60)
            .overlay(
                Text(String((authManager.currentUser?.name ?? user.name).prefix(1)).uppercased())
                    .font(PSTypography.title2)
                    .foregroundColor(PSColors.primary)
            )
    }
    
    private func uploadProfilePicture(_ item: PhotosPickerItem) {
        isUploadingPhoto = true
        
        Task {
            do {
                guard let data = try await item.loadTransferable(type: Data.self),
                      let uiImage = UIImage(data: data),
                      let jpegData = uiImage.jpegData(compressionQuality: 0.8),
                      let accessToken = KeychainHelper.shared.accessToken else {
                    isUploadingPhoto = false
                    return
                }
                
                let url = try await APIClient.shared.uploadProfilePicture(imageData: jpegData, accessToken: accessToken)
                
                // Refresh user to get updated profile picture
                if let updatedUser = try? await APIClient.shared.getCurrentUser(accessToken: accessToken) {
                    authManager.currentUser = updatedUser
                }
                
                isUploadingPhoto = false
            } catch {
                print("Failed to upload profile picture: \(error)")
                isUploadingPhoto = false
            }
        }
    }
    
    private func removeProfilePicture() {
        isUploadingPhoto = true
        
        Task {
            do {
                guard let accessToken = KeychainHelper.shared.accessToken else {
                    isUploadingPhoto = false
                    return
                }
                
                try await APIClient.shared.deleteProfilePicture(accessToken: accessToken)
                
                // Refresh user
                if let updatedUser = try? await APIClient.shared.getCurrentUser(accessToken: accessToken) {
                    authManager.currentUser = updatedUser
                }
                
                isUploadingPhoto = false
            } catch {
                print("Failed to remove profile picture: \(error)")
                isUploadingPhoto = false
            }
        }
    }
    
    // MARK: - Workspace Section
    
    // Group workspaces by organization
    private var workspacesByOrg: [(orgName: String, workspaces: [APIClient.Workspace])] {
        let grouped = Dictionary(grouping: authManager.workspaces) { $0.organizationName }
        return grouped.map { (orgName: $0.key, workspaces: $0.value) }
            .sorted { $0.orgName < $1.orgName }
    }
    
    private var workspaceSection: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Workspace")
                .font(PSTypography.title3)
                .foregroundColor(PSColors.textPrimary)
            
            VStack(spacing: 12) {
                ForEach(workspacesByOrg, id: \.orgName) { group in
                    VStack(alignment: .leading, spacing: 0) {
                        // Organization header
                        HStack(spacing: 6) {
                            Image(systemName: "building.2")
                                .font(.system(size: 12))
                            Text(group.orgName)
                                .font(PSTypography.captionBold)
                        }
                        .foregroundColor(PSColors.textSecondary)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        
                        // Workspaces in this org
                        VStack(spacing: 0) {
                            ForEach(group.workspaces, id: \.id) { workspace in
                                Button(action: {
                                    authManager.switchWorkspace(to: workspace.id)
                                }) {
                                    HStack {
                                        VStack(alignment: .leading, spacing: 2) {
                                            Text(workspace.name)
                                                .font(PSTypography.body)
                                                .foregroundColor(PSColors.textPrimary)
                                            
                                            Text("\(workspace.prophecyCount) prophecies")
                                                .font(PSTypography.caption)
                                                .foregroundColor(PSColors.textTertiary)
                                        }
                                        
                                        Spacer()
                                        
                                        if authManager.currentWorkspaceId == workspace.id {
                                            Image(systemName: "checkmark.circle.fill")
                                                .foregroundColor(PSColors.primary)
                                                .font(.system(size: 20))
                                        } else {
                                            Image(systemName: "circle")
                                                .foregroundColor(PSColors.textTertiary)
                                                .font(.system(size: 20))
                                        }
                                    }
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 10)
                                }
                                
                                if workspace.id != group.workspaces.last?.id {
                                    Divider()
                                        .background(PSColors.cardBorder)
                                        .padding(.leading, 12)
                                }
                            }
                        }
                        .background(PSColors.cardBackground)
                    }
                    .background(PSColors.cardBackground)
                    .cornerRadius(12)
                    .overlay(
                        RoundedRectangle(cornerRadius: 12)
                            .stroke(PSColors.cardBorder, lineWidth: 1)
                    )
                }
            }
        }
    }
    
    // MARK: - Subscription Section
    
    // MARK: - Default Environment Section
    
    private var defaultEnvironmentSection: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Default Environment")
                .font(PSTypography.title3)
                .foregroundColor(PSColors.textPrimary)
            
            VStack(spacing: 0) {
                Picker("Default Environment", selection: Binding(
                    get: { environmentManager.defaultEnvironmentId ?? "" },
                    set: { newValue in
                        Task {
                            guard let accessToken = KeychainHelper.shared.accessToken else { return }
                            try? await environmentManager.setDefaultEnvironment(newValue, accessToken: accessToken)
                        }
                    }
                )) {
                    ForEach(environmentManager.environments) { env in
                        Text(env.name).tag(env.id)
                    }
                }
                .pickerStyle(.menu)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding()
                
                Text("Prophecies and integrations will use this environment")
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textTertiary)
                    .padding(.horizontal)
                    .padding(.bottom, 12)
            }
            .background(PSColors.cardBackground)
            .cornerRadius(12)
        }
    }
    
    private var subscriptionSection: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Subscription")
                .font(PSTypography.title3)
                .foregroundColor(PSColors.textPrimary)
            
            VStack(alignment: .leading, spacing: 16) {
                // Current Plan Badge
                HStack {
                    Text(planBadgeIcon)
                        .font(.system(size: 24))
                    
                    VStack(alignment: .leading, spacing: 4) {
                        Text("\(user.subscription.displayName) Plan")
                            .font(PSTypography.bodyBold)
                            .foregroundColor(PSColors.textPrimary)
                        
                        Text(planDescription)
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textSecondary)
                    }
                    
                    Spacer()
                }
                
                // Usage
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        Text("Prophecies")
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textSecondary)
                        
                        Spacer()
                        
                        Text("\(user.prophecyCount) of \(user.prophecyLimit)")
                            .font(PSTypography.bodyBold)
                            .foregroundColor(PSColors.textPrimary)
                    }
                    
                    // Progress Bar
                    GeometryReader { geometry in
                        ZStack(alignment: .leading) {
                            Rectangle()
                                .fill(PSColors.cardBorder)
                                .frame(height: 6)
                                .cornerRadius(3)
                            
                            Rectangle()
                                .fill(usageColor)
                                .frame(width: geometry.size.width * usagePercentage, height: 6)
                                .cornerRadius(3)
                        }
                    }
                    .frame(height: 6)
                }
                
                // Upgrade Button (if not on Pro)
                if user.subscription == .free {
                    Divider()
                        .background(PSColors.cardBorder)
                    
                    Button(action: { showingUpgradeSheet = true }) {
                        HStack {
                            Text("⭐️")
                            Text("Upgrade to Pro")
                                .font(PSTypography.bodyBold)
                            Spacer()
                            Text("$9.99/mo")
                                .font(PSTypography.body)
                                .foregroundColor(PSColors.textSecondary)
                            Image(systemName: "chevron.right")
                                .foregroundColor(PSColors.textTertiary)
                        }
                        .foregroundColor(PSColors.primary)
                    }
                    
                    // Pro benefits - focus on outcomes
                    VStack(alignment: .leading, spacing: 8) {
                        proBenefit("Automate 10 things in your life")
                        proBenefit("Build complex multi-step automations")
                        proBenefit("100% customization control")
                    }
                    .padding(.top, 8)
                }
            }
            .padding()
            .background(PSColors.cardBackground)
            .cornerRadius(16)
            .overlay(
                RoundedRectangle(cornerRadius: 16)
                    .stroke(PSColors.cardBorder, lineWidth: 1)
            )
        }
    }
    
    private var planBadgeIcon: String {
        switch user.subscription {
        case .free: return "📦"
        case .pro: return "⭐️"
        case .team: return "👥"
        }
    }
    
    private var planDescription: String {
        switch user.subscription {
        case .free: return "Simple automations"
        case .pro: return "Unlimited customization"
        case .team: return "Team-wide automation"
        }
    }
    
    private var usagePercentage: CGFloat {
        CGFloat(user.prophecyCount) / CGFloat(user.prophecyLimit)
    }
    
    private var usageColor: Color {
        usagePercentage > 0.8 ? PSColors.error : PSColors.primary
    }
    
    private func proBenefit(_ text: String) -> some View {
        HStack(spacing: 8) {
            Image(systemName: "checkmark")
                .font(.system(size: 12, weight: .bold))
                .foregroundColor(PSColors.primary)
            
            Text(text)
                .font(PSTypography.caption)
                .foregroundColor(PSColors.textSecondary)
        }
    }
    
    // MARK: - Connected Services
    
    private var connectedServicesSection: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                Text("Connected Services")
                    .font(PSTypography.title3)
                    .foregroundColor(PSColors.textPrimary)
                
                Spacer()
                
                let totalAccounts = connectedServices.reduce(0) { $0 + $1.accountCount }
                if totalAccounts > 0 {
                    Text("\(totalAccounts) accounts")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textTertiary)
                }
            }
            
            VStack(spacing: 0) {
                ForEach(connectedServices) { service in
                    Button(action: { selectedIntegrationId = service.id }) {
                        HStack {
                            // Service icon
                            ZStack {
                                Circle()
                                    .fill(service.isConnected ? PSColors.primary.opacity(0.15) : PSColors.cardBorder)
                                    .frame(width: 36, height: 36)
                                
                                Image(systemName: service.icon)
                                    .font(.system(size: 16))
                                    .foregroundColor(service.isConnected ? PSColors.primary : PSColors.textSecondary)
                            }
                            
                            VStack(alignment: .leading, spacing: 2) {
                                Text(service.name)
                                    .font(PSTypography.body)
                                    .foregroundColor(PSColors.textPrimary)
                                
                                if service.isConnected {
                                    // Show account identifier (e.g., email) if available, otherwise blank
                                    if let accountIdentifier = service.accounts.first?.identifier,
                                       accountIdentifier != service.provider {
                                        Text(accountIdentifier)
                                            .font(PSTypography.caption)
                                            .foregroundColor(PSColors.textSecondary)
                                    }
                                } else {
                                    Text("Not connected")
                                        .font(PSTypography.caption)
                                        .foregroundColor(PSColors.textTertiary)
                                }
                            }
                            
                            Spacer()
                            
                            if service.isConnected {
                                Image(systemName: "checkmark.circle.fill")
                                    .font(.system(size: 16))
                                    .foregroundColor(PSColors.primary)
                            }
                            
                            Image(systemName: "chevron.right")
                                .font(.system(size: 12))
                                .foregroundColor(PSColors.textTertiary)
                        }
                        .padding()
                    }
                    .buttonStyle(.plain)
                    
                    if service.id != connectedServices.last?.id {
                        Divider()
                            .background(PSColors.cardBorder)
                            .padding(.leading, 52)
                    }
                }
                
                // Add New Service
                Divider()
                    .background(PSColors.cardBorder)
                
                Button(action: { showingAddService = true }) {
                    HStack {
                        ZStack {
                            Circle()
                                .fill(PSColors.primary.opacity(0.15))
                                .frame(width: 36, height: 36)
                            
                            Image(systemName: "plus")
                                .font(.system(size: 16, weight: .medium))
                                .foregroundColor(PSColors.primary)
                        }
                        
                        Text("Add New Service")
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.primary)
                        
                        Spacer()
                        
                        Image(systemName: "chevron.right")
                            .font(.system(size: 12))
                            .foregroundColor(PSColors.textTertiary)
                    }
                    .padding()
                }
                .buttonStyle(.plain)
            }
            .background(PSColors.cardBackground)
            .cornerRadius(16)
            .overlay(
                RoundedRectangle(cornerRadius: 16)
                    .stroke(PSColors.cardBorder, lineWidth: 1)
            )
        }
        .sheet(isPresented: $showingAddService) {
            AddServiceView()
                .onDisappear {
                    // Refresh integrations when add service view closes
                    Task {
                        await loadData()
                    }
                }
        }
    }
    
    // MARK: - Notifications
    
    private var notificationsSection: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Notifications")
                .font(PSTypography.title3)
                .foregroundColor(PSColors.textPrimary)
            
            VStack(spacing: 0) {
                Toggle(isOn: Binding(
                    get: { pushManager.isAuthorized },
                    set: { newValue in
                        if newValue {
                            // Request permission when toggled on
                            Task {
                                await pushManager.checkAuthorizationStatus()
                                let granted = await pushManager.requestPermission()
                                if !granted {
                                    // If denied, show alert to open Settings
                                    showingPermissionAlert = true
                                }
                            }
                        } else {
                            // Can't disable from here - user must go to Settings
                            showingPermissionAlert = true
                        }
                    }
                )) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Push Notifications")
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textPrimary)
                        
                        Text(pushManager.isAuthorized ? "Enabled - You'll receive notifications" : "Tap to enable push notifications")
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textSecondary)
                    }
                }
                .tint(PSColors.primary)
                .padding()
                .onAppear {
                    // Check status when view appears
                    Task {
                        await pushManager.checkAuthorizationStatus()
                    }
                }
                
                Divider()
                    .background(PSColors.cardBorder)
                
                Toggle(isOn: $weeklyRecapEnabled) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Weekly Recap")
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textPrimary)
                        
                        Text("Summary of prophecy activity")
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textSecondary)
                    }
                }
                .tint(PSColors.primary)
                .padding()
            }
            .background(PSColors.cardBackground)
            .cornerRadius(16)
            .overlay(
                RoundedRectangle(cornerRadius: 16)
                    .stroke(PSColors.cardBorder, lineWidth: 1)
            )
        }
    }
    
    // MARK: - Privacy & Messaging
    
    private var privacySection: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Privacy & Security")
                .font(PSTypography.title3)
                .foregroundColor(PSColors.textPrimary)
            
            VStack(spacing: 0) {
                // Profile visibility
                VStack(alignment: .leading, spacing: 8) {
                    Text("Profile Visibility")
                        .font(PSTypography.bodyBold)
                        .foregroundColor(PSColors.textPrimary)
                    
                    Text("Control who can see your profile")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textSecondary)
                    
                    Picker("Profile Visibility", selection: $profileVisibility) {
                        Text("Public").tag("public")
                        Text("Private").tag("private")
                        Text("Hidden").tag("hidden")
                    }
                    .pickerStyle(.segmented)
                    .onChange(of: profileVisibility) { _, newValue in
                        updatePrivacySetting(profileVisibility: newValue)
                    }
                    
                    // Explanation text
                    Group {
                        switch profileVisibility {
                        case "public":
                            Text("Anyone can find and view your profile")
                        case "private":
                            Text("Only approved followers can see your full profile")
                        case "hidden":
                            Text("Your profile is hidden from everyone")
                        default:
                            EmptyView()
                        }
                    }
                    .font(.system(size: 11))
                    .foregroundColor(PSColors.textTertiary)
                    .padding(.top, 4)
                }
                .padding()
                
                Divider().background(PSColors.cardBorder)
                
                // Default prophecy visibility
                VStack(alignment: .leading, spacing: 8) {
                    Text("Default Prophecy Visibility")
                        .font(PSTypography.bodyBold)
                        .foregroundColor(PSColors.textPrimary)
                    
                    Text("Default visibility for new prophecies")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textSecondary)
                    
                    Picker("Default Prophecy Visibility", selection: $defaultProphecyVisibility) {
                        Text("Private").tag("private")
                        Text("Unlisted").tag("unlisted")
                        Text("Public").tag("public")
                    }
                    .pickerStyle(.segmented)
                    .onChange(of: defaultProphecyVisibility) { _, newValue in
                        updatePrivacySetting(defaultProphecyVisibility: newValue)
                    }
                    
                    Group {
                        switch defaultProphecyVisibility {
                        case "private":
                            Text("Only you can see your prophecies")
                        case "unlisted":
                            Text("Accessible via link, but not shown in feeds")
                        case "public":
                            Text("Anyone can discover and view your prophecies")
                        default:
                            EmptyView()
                        }
                    }
                    .font(.system(size: 11))
                    .foregroundColor(PSColors.textTertiary)
                    .padding(.top, 4)
                }
                .padding()
                
                Divider().background(PSColors.cardBorder)
                
                // Message preference picker
                VStack(alignment: .leading, spacing: 8) {
                    Text("Who Can Message You")
                        .font(PSTypography.bodyBold)
                        .foregroundColor(PSColors.textPrimary)
                    
                    Text("Control who can start a conversation with you")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textSecondary)
                    
                    Picker("Message Preference", selection: $messagePreference) {
                        Text("Anyone").tag("anyone")
                        Text("Following").tag("following_only")
                        Text("No one").tag("none")
                    }
                    .pickerStyle(.segmented)
                    .onChange(of: messagePreference) { _, newValue in
                        updateMessagePreference(newValue)
                    }
                }
                .padding()
                
                Divider().background(PSColors.cardBorder)
                
                // Additional privacy toggles
                VStack(spacing: 0) {
                    privacyToggleRow(
                        title: "Show Follower Count",
                        subtitle: "Display your follower count publicly",
                        isOn: $showFollowers
                    )
                    
                    Divider().background(PSColors.cardBorder).padding(.leading, 16)
                    
                    privacyToggleRow(
                        title: "Show Following Count",
                        subtitle: "Display how many people you follow",
                        isOn: $showFollowing
                    )
                    
                    Divider().background(PSColors.cardBorder).padding(.leading, 16)
                    
                    privacyToggleRow(
                        title: "Show Activity Status",
                        subtitle: "Let others see when you were last active",
                        isOn: $showActivityStatus
                    )
                }
            }
            .background(PSColors.cardBackground)
            .cornerRadius(16)
            .overlay(
                RoundedRectangle(cornerRadius: 16)
                    .stroke(PSColors.cardBorder, lineWidth: 1)
            )
        }
        .task {
            await loadPrivacySettings()
        }
    }
    
    private func privacyToggleRow(title: String, subtitle: String, isOn: Binding<Bool>) -> some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textPrimary)
                Text(subtitle)
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textSecondary)
            }
            Spacer()
            Toggle("", isOn: isOn)
                .tint(PSColors.primary)
                .labelsHidden()
        }
        .padding()
        .onChange(of: isOn.wrappedValue) { _, _ in
            savePrivacyToggles()
        }
    }
    
    private func loadPrivacySettings() async {
        guard let token = KeychainHelper.shared.accessToken else { return }
        isLoadingPrivacy = true
        
        do {
            // Load message preference
            let msgResponse = try await APIClient.shared.getMessagePreference(accessToken: token)
            messagePreference = msgResponse.messagePreference
            
            // Load privacy settings
            let privacyResponse = try await APIClient.shared.getPrivacySettings(accessToken: token)
            profileVisibility = privacyResponse.profileVisibility
            defaultProphecyVisibility = privacyResponse.defaultProphecyVisibility
            showFollowers = privacyResponse.showFollowers
            showFollowing = privacyResponse.showFollowing
            showActivityStatus = privacyResponse.showActivityStatus
        } catch {
            print("Error loading privacy settings: \(error)")
        }
        
        isLoadingPrivacy = false
    }
    
    private func updateMessagePreference(_ preference: String) {
        guard let token = KeychainHelper.shared.accessToken else { return }
        
        Task {
            do {
                _ = try await APIClient.shared.updateMessagePreference(preference: preference, accessToken: token)
            } catch {
                print("Error updating message preference: \(error)")
                await loadPrivacySettings()
            }
        }
    }
    
    private func updatePrivacySetting(
        profileVisibility: String? = nil,
        defaultProphecyVisibility: String? = nil
    ) {
        guard let token = KeychainHelper.shared.accessToken else { 
            print("❌ updatePrivacySetting: No access token")
            return 
        }
        
        print("💾 updatePrivacySetting: Saving - profileVisibility: \(profileVisibility ?? "nil"), defaultProphecyVisibility: \(defaultProphecyVisibility ?? "nil")")
        
        Task {
            do {
                let response = try await APIClient.shared.updatePrivacySettings(
                    profileVisibility: profileVisibility,
                    defaultProphecyVisibility: defaultProphecyVisibility,
                    accessToken: token
                )
                print("✅ updatePrivacySetting: Success - response profileVisibility: \(response.profileVisibility), defaultProphecyVisibility: \(response.defaultProphecyVisibility)")
                // Update local state with server response to ensure sync
                await MainActor.run {
                    if profileVisibility != nil {
                        self.profileVisibility = response.profileVisibility
                    }
                    if defaultProphecyVisibility != nil {
                        self.defaultProphecyVisibility = response.defaultProphecyVisibility
                    }
                }
            } catch {
                print("❌ Error updating privacy setting: \(error)")
                // Reload settings on error to revert to server state
                await loadPrivacySettings()
            }
        }
    }
    
    private func savePrivacyToggles() {
        guard let token = KeychainHelper.shared.accessToken else { 
            print("❌ savePrivacyToggles: No access token")
            return 
        }
        
        print("💾 savePrivacyToggles: Saving - showFollowers: \(showFollowers), showFollowing: \(showFollowing), showActivityStatus: \(showActivityStatus)")
        
        Task {
            do {
                let response = try await APIClient.shared.updatePrivacySettings(
                    showFollowers: showFollowers,
                    showFollowing: showFollowing,
                    showActivityStatus: showActivityStatus,
                    accessToken: token
                )
                print("✅ savePrivacyToggles: Success - response showFollowers: \(response.showFollowers), showFollowing: \(response.showFollowing), showActivityStatus: \(response.showActivityStatus)")
                // Update local state with server response to ensure sync
                await MainActor.run {
                    showFollowers = response.showFollowers
                    showFollowing = response.showFollowing
                    showActivityStatus = response.showActivityStatus
                }
            } catch {
                print("❌ Error saving privacy toggles: \(error)")
                // Reload settings on error to revert to server state
                await loadPrivacySettings()
            }
        }
    }
    
    // MARK: - Help & Support
    
    private var helpSection: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Help & Support")
                .font(PSTypography.title3)
                .foregroundColor(PSColors.textPrimary)
            
            VStack(spacing: 0) {
                // Documentation
                Button(action: { openURL("https://prophecystack.ai/docs/mobile") }) {
                    helpRow(icon: "book.fill", title: "Documentation", subtitle: "Learn how to use ProphecyStack")
                }
                
                Divider().background(PSColors.cardBorder)
                
                // Contact Support - copy email to clipboard
                Button(action: { 
                    UIPasteboard.general.string = "support@prophecystack.ai"
                    withAnimation {
                        showCopiedToast = true
                    }
                    DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
                        withAnimation {
                            showCopiedToast = false
                        }
                    }
                }) {
                    helpRow(icon: "envelope.fill", title: "support@prophecystack.ai", subtitle: showCopiedToast ? "✓ Copied!" : "Tap to copy email address")
                }
                
                Divider().background(PSColors.cardBorder)
                
                // Feature Request - opens feedback form
                Button(action: { 
                    feedbackType = .feature
                    showingFeedback = true 
                }) {
                    helpRow(icon: "lightbulb.fill", title: "Request a Feature", subtitle: "Tell us what you'd like to see")
                }
                
                Divider().background(PSColors.cardBorder)
                
                // Report Bug - opens feedback form
                Button(action: { 
                    feedbackType = .bug
                    showingFeedback = true 
                }) {
                    helpRow(icon: "ladybug.fill", title: "Report a Bug", subtitle: "Help us improve the app")
                }
                
                Divider().background(PSColors.cardBorder)
                
                // General Feedback
                Button(action: { 
                    feedbackType = .general
                    showingFeedback = true 
                }) {
                    helpRow(icon: "text.bubble.fill", title: "Send Feedback", subtitle: "Share your thoughts with us")
                }
            }
            .background(PSColors.cardBackground)
            .cornerRadius(16)
            .overlay(
                RoundedRectangle(cornerRadius: 16)
                    .stroke(PSColors.cardBorder, lineWidth: 1)
            )
        }
    }
    
    private func helpRow(icon: String, title: String, subtitle: String) -> some View {
        HStack(spacing: 12) {
            Image(systemName: icon)
                .font(.system(size: 16))
                .foregroundColor(PSColors.primary)
                .frame(width: 24)
            
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textPrimary)
                
                Text(subtitle)
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textSecondary)
            }
            
            Spacer()
            
            Image(systemName: "arrow.up.right")
                .font(.system(size: 12))
                .foregroundColor(PSColors.textTertiary)
        }
        .padding()
    }
    
    private func openURL(_ urlString: String) {
        guard let url = URL(string: urlString) else { return }
        UIApplication.shared.open(url)
    }
    
    // MARK: - App Info
    
    private var appInfoSection: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("About")
                .font(PSTypography.title3)
                .foregroundColor(PSColors.textPrimary)
            
            VStack(spacing: 0) {
                infoRow(title: "Version", value: "1.0.0 (Alpha)")
                Divider().background(PSColors.cardBorder)
                
                Button(action: { openURL("https://prophecystack.ai/privacy") }) {
                    infoRow(title: "Privacy Policy", showChevron: true)
                }
                Divider().background(PSColors.cardBorder)
                
                Button(action: { openURL("https://prophecystack.ai/terms") }) {
                    infoRow(title: "Terms of Service", showChevron: true)
                }
                Divider().background(PSColors.cardBorder)
                
                Button(action: { openURL("https://prophecystack.ai/about") }) {
                    infoRow(title: "About ProphecyStack", showChevron: true)
                }
            }
            .background(PSColors.cardBackground)
            .cornerRadius(16)
            .overlay(
                RoundedRectangle(cornerRadius: 16)
                    .stroke(PSColors.cardBorder, lineWidth: 1)
            )
        }
    }
    
    private func infoRow(title: String, value: String? = nil, showChevron: Bool = false) -> some View {
        HStack {
            Text(title)
                .font(PSTypography.body)
                .foregroundColor(PSColors.textPrimary)
            
            Spacer()
            
            if let value = value {
                Text(value)
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textSecondary)
            }
            
            if showChevron {
                Image(systemName: "chevron.right")
                    .font(.system(size: 12))
                    .foregroundColor(PSColors.textTertiary)
            }
        }
        .padding()
    }
    
    // MARK: - Sign Out
    
    private var signOutButton: some View {
        Button(action: signOut) {
            HStack {
                if isSigningOut {
                    ProgressView()
                        .tint(PSColors.error)
                } else {
                    Text("Sign Out")
                }
            }
            .font(PSTypography.button)
            .foregroundColor(PSColors.error)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 14)
            .background(PSColors.cardBackground)
            .cornerRadius(12)
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(PSColors.cardBorder, lineWidth: 1)
            )
        }
        .disabled(isSigningOut)
    }
    
    private func signOut() {
        isSigningOut = true
        Task {
            await authManager.logout()
            isSigningOut = false
        }
    }
}

// MARK: - Upgrade View

struct UpgradeView: View {
    @Environment(\.dismiss) private var dismiss
    
    var body: some View {
        NavigationStack {
            ZStack {
                PSColors.background
                    .ignoresSafeArea()
                
                ScrollView {
                    VStack(spacing: 32) {
                        // Header
                        VStack(spacing: 16) {
                            Text("⭐️")
                                .font(.system(size: 60))
                            
                            Text("Go Pro")
                                .font(PSTypography.largeTitle)
                                .foregroundColor(PSColors.textPrimary)
                            
                            Text("Automate more, customize everything")
                                .font(PSTypography.body)
                                .foregroundColor(PSColors.textSecondary)
                        }
                        .padding(.top, 32)
                        
                        // Features - focus on outcomes
                        VStack(spacing: 16) {
                            featureRow(icon: "sparkles", title: "Automate More", description: "10 active prophecies running for you")
                            featureRow(icon: "slider.horizontal.3", title: "100% Customization", description: "Fine-tune every detail of your automations")
                            featureRow(icon: "arrow.triangle.branch", title: "Complex Automations", description: "Multi-step logic with conditions & loops")
                            featureRow(icon: "link", title: "Connect Anything", description: "Integrate with any service or API")
                        }
                        .padding()
                        .background(PSColors.cardBackground)
                        .cornerRadius(16)
                        
                        // Pricing
                        VStack(spacing: 16) {
                            pricingOption(
                                title: "Monthly",
                                price: "$9.99",
                                period: "/month",
                                isSelected: true
                            )
                            
                            pricingOption(
                                title: "Yearly",
                                price: "$99.99",
                                period: "/year",
                                badge: "Save 17%",
                                isSelected: false
                            )
                        }
                        
                        // Subscribe Button
                        Button(action: {
                            // TODO: Handle subscription
                        }) {
                            Text("Subscribe Now")
                                .font(PSTypography.button)
                                .foregroundColor(PSColors.onPrimary)
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 16)
                                .background(PSColors.primary)
                                .cornerRadius(12)
                        }
                        
                        Text("Cancel anytime. Subscription renews automatically.")
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textTertiary)
                            .multilineTextAlignment(.center)
                    }
                    .padding()
                }
            }
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button("Done") {
                        dismiss()
                    }
                    .foregroundColor(PSColors.textSecondary)
                }
            }
            .toolbarBackground(PSColors.background, for: .navigationBar)
        }
    }
    
    private func featureRow(icon: String, title: String, description: String) -> some View {
        HStack(spacing: 16) {
            Image(systemName: icon)
                .font(.system(size: 24))
                .foregroundColor(PSColors.primary)
                .frame(width: 32)
            
            VStack(alignment: .leading, spacing: 4) {
                Text(title)
                    .font(PSTypography.bodyBold)
                    .foregroundColor(PSColors.textPrimary)
                
                Text(description)
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textSecondary)
            }
            
            Spacer()
        }
    }
    
    private func pricingOption(title: String, price: String, period: String, badge: String? = nil, isSelected: Bool) -> some View {
        HStack {
            Image(systemName: isSelected ? "circle.fill" : "circle")
                .foregroundColor(isSelected ? PSColors.primary : PSColors.textSecondary)
            
            Text(title)
                .font(PSTypography.body)
                .foregroundColor(PSColors.textPrimary)
            
            if let badge = badge {
                Text(badge)
                    .font(PSTypography.captionBold)
                    .foregroundColor(PSColors.primary)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 4)
                    .background(PSColors.primaryBackground)
                    .cornerRadius(8)
            }
            
            Spacer()
            
            HStack(spacing: 0) {
                Text(price)
                    .font(PSTypography.title3)
                    .foregroundColor(PSColors.textPrimary)
                
                Text(period)
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textSecondary)
            }
        }
        .padding()
        .background(isSelected ? PSColors.primaryBackground : PSColors.cardBackground)
        .cornerRadius(12)
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(isSelected ? PSColors.primary : PSColors.cardBorder, lineWidth: isSelected ? 2 : 1)
        )
    }
}

// MARK: - Service Detail View

struct ServiceDetailView: View {
    let service: ConnectedService
    @Environment(\.dismiss) private var dismiss
    @State private var showingAddAccount = false
    @State private var accountToDisconnect: ConnectedAccount?
    
    var body: some View {
        NavigationStack {
            ZStack {
                PSColors.background
                    .ignoresSafeArea()
                
                ScrollView {
                    VStack(spacing: 24) {
                        // Service Header
                        serviceHeader
                        
                        // Connected Accounts
                        if !service.accounts.isEmpty {
                            accountsSection
                        }
                        
                        // Add Another Account
                        addAccountButton
                        
                        // Required Permissions Info
                        permissionsInfo
                        
                        // Disconnect All (if connected)
                        if service.isConnected {
                            disconnectAllButton
                        }
                    }
                    .padding()
                }
            }
            .navigationTitle(service.name)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Button("Done") { dismiss() }
                        .foregroundColor(PSColors.primary)
                }
            }
            .toolbarBackground(PSColors.background, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .sheet(isPresented: $showingAddAccount) {
                OAuthFlowView(service: service)
            }
            .alert("Disconnect Account?", isPresented: .init(
                get: { accountToDisconnect != nil },
                set: { if !$0 { accountToDisconnect = nil } }
            )) {
                Button("Cancel", role: .cancel) { accountToDisconnect = nil }
                Button("Disconnect", role: .destructive) {
                    // TODO: Disconnect account
                    accountToDisconnect = nil
                }
            } message: {
                if let account = accountToDisconnect {
                    Text("This will remove \(account.identifier) and may affect prophecies using this account.")
                }
            }
        }
    }
    
    private var serviceHeader: some View {
        VStack(spacing: 16) {
            ZStack {
                Circle()
                    .fill(service.isConnected ? PSColors.primary.opacity(0.15) : PSColors.cardBorder)
                    .frame(width: 72, height: 72)
                
                Image(systemName: service.icon)
                    .font(.system(size: 32))
                    .foregroundColor(service.isConnected ? PSColors.primary : PSColors.textSecondary)
            }
            
            VStack(spacing: 4) {
                Text(service.name)
                    .font(PSTypography.title2)
                    .foregroundColor(PSColors.textPrimary)
                
                Text(service.description)
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textSecondary)
            }
            
            // Status badge
            if service.isConnected {
                HStack(spacing: 6) {
                    Image(systemName: "checkmark.circle.fill")
                        .font(.system(size: 14))
                    // Show account identifier if available and different from provider name
                    if let accountIdentifier = service.accounts.first?.identifier,
                       accountIdentifier != service.provider {
                        Text(accountIdentifier)
                            .font(PSTypography.captionBold)
                    }
                }
                .foregroundColor(PSColors.primary)
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(PSColors.primary.opacity(0.1))
                .cornerRadius(16)
            } else {
                HStack(spacing: 6) {
                    Image(systemName: "circle")
                        .font(.system(size: 14))
                    Text("Not connected")
                        .font(PSTypography.captionBold)
                }
                .foregroundColor(PSColors.textTertiary)
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(PSColors.cardBackground)
                .cornerRadius(16)
            }
        }
        .padding()
        .frame(maxWidth: .infinity)
        .background(PSColors.cardBackground)
        .cornerRadius(16)
    }
    
    private var accountsSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Connected Accounts")
                .font(PSTypography.title3)
                .foregroundColor(PSColors.textPrimary)
            
            VStack(spacing: 0) {
                ForEach(service.accounts) { account in
                    VStack(spacing: 0) {
                        HStack(alignment: .top) {
                            // Account avatar
                            Circle()
                                .fill(PSColors.primary.opacity(0.2))
                                .frame(width: 44, height: 44)
                                .overlay(
                                    Text(String(account.identifier.prefix(1)).uppercased())
                                        .font(PSTypography.bodyBold)
                                        .foregroundColor(PSColors.primary)
                                )
                            
                            VStack(alignment: .leading, spacing: 4) {
                                HStack {
                                    Text(account.identifier)
                                        .font(PSTypography.bodyBold)
                                        .foregroundColor(PSColors.textPrimary)
                                    
                                    if let name = account.displayName {
                                        Text("(\(name))")
                                            .font(PSTypography.body)
                                            .foregroundColor(PSColors.textSecondary)
                                    }
                                }
                                
                                Text("Connected \(account.connectedAt.timeAgoDisplay)")
                                    .font(PSTypography.caption)
                                    .foregroundColor(PSColors.textTertiary)
                                
                                // Scopes
                                Text(account.scopesSummary)
                                    .font(PSTypography.caption)
                                    .foregroundColor(PSColors.textSecondary)
                                    .padding(.top, 2)
                                
                                // Used by prophecies
                                if !account.usedByProphecies.isEmpty {
                                    HStack(spacing: 4) {
                                        Image(systemName: "sparkles")
                                            .font(.system(size: 10))
                                        Text("Used by \(account.usedByProphecies.count) \(account.usedByProphecies.count == 1 ? "prophecy" : "prophecies")")
                                            .font(PSTypography.caption)
                                    }
                                    .foregroundColor(PSColors.primary)
                                    .padding(.top, 4)
                                }
                            }
                            
                            Spacer()
                            
                            // Disconnect button
                            Button(action: { accountToDisconnect = account }) {
                                Image(systemName: "xmark.circle.fill")
                                    .font(.system(size: 20))
                                    .foregroundColor(PSColors.textTertiary)
                            }
                        }
                        .padding()
                        
                        if account.id != service.accounts.last?.id {
                            Divider()
                                .background(PSColors.cardBorder)
                                .padding(.leading, 60)
                        }
                    }
                }
            }
            .background(PSColors.cardBackground)
            .cornerRadius(16)
            .overlay(
                RoundedRectangle(cornerRadius: 16)
                    .stroke(PSColors.cardBorder, lineWidth: 1)
            )
        }
    }
    
    private var addAccountButton: some View {
        Button(action: { showingAddAccount = true }) {
            HStack {
                Image(systemName: "plus.circle.fill")
                    .font(.system(size: 20))
                
                Text(service.isConnected ? "Add Another Account" : "Connect \(service.name)")
                    .font(PSTypography.bodyBold)
                
                Spacer()
                
                Image(systemName: "arrow.up.right")
                    .font(.system(size: 14))
            }
            .foregroundColor(PSColors.primary)
            .padding()
            .background(PSColors.primary.opacity(0.1))
            .cornerRadius(12)
        }
    }
    
    // Permissions are dynamically determined by the AI during connection
    // Show current permissions from connected accounts instead of hardcoded list
    private var permissionsInfo: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Current Permissions")
                .font(PSTypography.caption)
                .foregroundColor(PSColors.textTertiary)
            
            if service.accounts.isEmpty {
                Text("No accounts connected yet. Permissions will be requested when you add an account.")
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textSecondary)
                    .padding()
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(PSColors.cardBackground)
                    .cornerRadius(12)
            } else {
                // Show unique scopes across all accounts
                let allScopes = Set(service.accounts.flatMap { $0.scopes })
                VStack(alignment: .leading, spacing: 8) {
                    ForEach(Array(allScopes).sorted(), id: \.self) { scope in
                        HStack(spacing: 8) {
                            Image(systemName: "checkmark.shield.fill")
                                .font(.system(size: 14))
                                .foregroundColor(PSColors.primary)
                            
                            Text(scope)
                                .font(PSTypography.body)
                                .foregroundColor(PSColors.textPrimary)
                        }
                    }
                }
                .padding()
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(PSColors.cardBackground)
                .cornerRadius(12)
            }
        }
    }
    
    private var disconnectAllButton: some View {
        Button(action: {
            // TODO: Disconnect all
        }) {
            Text("Disconnect All Accounts")
                .font(PSTypography.button)
                .foregroundColor(PSColors.error)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
                .background(PSColors.errorBackground)
                .cornerRadius(12)
        }
    }
}

// MARK: - OAuth Flow View (Simulated)
// NOTE: In production, permissions are dynamically determined by the AI based on the service

struct OAuthFlowView: View {
    let service: ConnectedService
    @Environment(\.dismiss) private var dismiss
    @State private var isConnecting = false
    @State private var isSuccess = false
    
    var body: some View {
        NavigationStack {
            ZStack {
                PSColors.background
                    .ignoresSafeArea()
                
                if isSuccess {
                    successView
                } else if isConnecting {
                    connectingView
                } else {
                    consentView
                }
            }
            .navigationTitle("Connect \(service.name)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Button("Cancel") { dismiss() }
                        .foregroundColor(PSColors.textSecondary)
                }
            }
            .toolbarBackground(PSColors.background, for: .navigationBar)
        }
    }
    
    private var consentView: some View {
        VStack(spacing: 24) {
            Spacer()
            
            ZStack {
                Circle()
                    .fill(PSColors.primary.opacity(0.15))
                    .frame(width: 80, height: 80)
                
                Image(systemName: service.icon)
                    .font(.system(size: 36))
                    .foregroundColor(PSColors.primary)
            }
            
            VStack(spacing: 8) {
                Text("Add another \(service.name) account")
                    .font(PSTypography.title2)
                    .foregroundColor(PSColors.textPrimary)
                
                Text("You'll be redirected to authorize access.\nThe AI will request only the permissions needed.")
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textSecondary)
                    .multilineTextAlignment(.center)
            }
            
            // Show existing accounts as context
            if !service.accounts.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Already connected:")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textTertiary)
                    
                    ForEach(service.accounts) { account in
                        HStack(spacing: 8) {
                            Image(systemName: "checkmark.circle.fill")
                                .foregroundColor(PSColors.primary)
                                .font(.system(size: 14))
                            Text(account.identifier)
                                .font(PSTypography.body)
                                .foregroundColor(PSColors.textSecondary)
                        }
                    }
                }
                .padding()
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(PSColors.cardBackground)
                .cornerRadius(12)
                .padding(.horizontal)
            }
            
            Spacer()
            
            VStack(spacing: 12) {
                Button(action: {
                    isConnecting = true
                    // Simulate OAuth - in production this opens the OAuth flow
                    DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
                        isSuccess = true
                    }
                }) {
                    Text("Continue with \(service.name)")
                        .font(PSTypography.button)
                        .foregroundColor(PSColors.onPrimary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 16)
                        .background(PSColors.primary)
                        .cornerRadius(12)
                }
                
                Text("You'll be redirected to \(service.name) to authorize")
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textTertiary)
                    .multilineTextAlignment(.center)
            }
            .padding()
        }
    }
    
    private var connectingView: some View {
        VStack(spacing: 24) {
            Spacer()
            
            ProgressView()
                .scaleEffect(1.5)
                .tint(PSColors.primary)
            
            Text("Connecting to \(service.name)...")
                .font(PSTypography.body)
                .foregroundColor(PSColors.textSecondary)
            
            Spacer()
        }
    }
    
    private var successView: some View {
        VStack(spacing: 24) {
            Spacer()
            
            ZStack {
                Circle()
                    .fill(PSColors.primary.opacity(0.15))
                    .frame(width: 100, height: 100)
                
                Image(systemName: "checkmark.circle.fill")
                    .font(.system(size: 60))
                    .foregroundColor(PSColors.primary)
            }
            
            VStack(spacing: 8) {
                Text("Connected!")
                    .font(PSTypography.title)
                    .foregroundColor(PSColors.textPrimary)
                
                Text("\(service.name) is now connected to ProphecyStack")
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textSecondary)
                    .multilineTextAlignment(.center)
            }
            
            Spacer()
            
            Button(action: { dismiss() }) {
                Text("Done")
                    .font(PSTypography.button)
                    .foregroundColor(PSColors.onPrimary)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 16)
                    .background(PSColors.primary)
                    .cornerRadius(12)
            }
            .padding()
        }
    }
}

// MARK: - Add Service View
// NOTE: No hardcoded service list! The AI can connect to ANY service.
// User just describes what they want to connect.

struct AddServiceView: View {
    @Environment(\.dismiss) private var dismiss
    @StateObject private var oauthManager = OAuthManager.shared
    @State private var serviceName = ""
    @State private var showingAgentChat = false
    
    var body: some View {
        NavigationStack {
            ZStack {
                PSColors.background
                    .ignoresSafeArea()
                
                VStack(spacing: 32) {
                    Spacer()
                    
                    // Icon
                    ZStack {
                        Circle()
                            .fill(PSColors.primary.opacity(0.15))
                            .frame(width: 80, height: 80)
                        
                        Image(systemName: "wand.and.stars")
                            .font(.system(size: 36))
                            .foregroundColor(PSColors.primary)
                    }
                    
                    // Heading
                    VStack(spacing: 8) {
                        Text("Connect Any Service")
                            .font(PSTypography.title2)
                            .foregroundColor(PSColors.textPrimary)
                        
                        Text("Our AI can integrate with virtually any API.\nJust tell us what you want to connect.")
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textSecondary)
                            .multilineTextAlignment(.center)
                    }
                    
                    // Input
                    VStack(alignment: .leading, spacing: 8) {
                        Text("What service do you want to connect?")
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textSecondary)
                        
                        TextField("e.g., Gmail, Stripe, my company's API...", text: $serviceName)
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textPrimary)
                            .padding()
                            .background(PSColors.cardBackground)
                            .cornerRadius(12)
                            .overlay(
                                RoundedRectangle(cornerRadius: 12)
                                    .stroke(PSColors.cardBorder, lineWidth: 1)
                            )
                    }
                    .padding(.horizontal)
                    
                    // Examples
                    VStack(alignment: .leading, spacing: 12) {
                        Text("Examples")
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textTertiary)
                        
                        HStack(spacing: 8) {
                            ExamplePill(text: "Gmail", action: { serviceName = "Gmail" })
                            ExamplePill(text: "Twitter", action: { serviceName = "Twitter" })
                            ExamplePill(text: "Slack", action: { serviceName = "Slack" })
                        }
                        HStack(spacing: 8) {
                            ExamplePill(text: "My company's API", action: { serviceName = "My company's internal API" })
                            ExamplePill(text: "Custom webhook", action: { serviceName = "Custom webhook endpoint" })
                        }
                    }
                    .padding(.horizontal)
                    
                    Spacer()
                    
                    // Connect Button
                    Button(action: {
                        showingAgentChat = true
                    }) {
                        HStack {
                            Image(systemName: "bolt.fill")
                            Text("Connect with AI")
                        }
                        .font(PSTypography.button)
                        .foregroundColor(PSColors.onPrimary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 16)
                        .background(serviceName.isEmpty ? PSColors.cardBorder : PSColors.primary)
                        .cornerRadius(12)
                    }
                    .disabled(serviceName.isEmpty)
                    .padding(.horizontal)
                    .padding(.bottom)
                }
            }
            .navigationTitle("Add Service")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Button("Cancel") { dismiss() }
                        .foregroundColor(PSColors.textSecondary)
                }
            }
            .toolbarBackground(PSColors.background, for: .navigationBar)
            .fullScreenCover(isPresented: $showingAgentChat) {
                AgentChatView(initialPrompt: serviceName.isEmpty ? "Add a new integration" : "Add integration for \(serviceName)")
                    .onDisappear {
                        // Refresh integrations when agent chat closes
                        Task {
                            await oauthManager.fetchIntegrations()
                        }
                    }
            }
        }
    }
}

struct ExamplePill: View {
    let text: String
    let action: () -> Void
    
    var body: some View {
        Button(action: action) {
            Text(text)
                .font(PSTypography.caption)
                .foregroundColor(PSColors.textSecondary)
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(PSColors.cardBackground)
                .cornerRadius(16)
                .overlay(
                    RoundedRectangle(cornerRadius: 16)
                        .stroke(PSColors.cardBorder, lineWidth: 1)
                )
        }
        .buttonStyle(.plain)
    }
}

#Preview {
    SettingsView()
}

