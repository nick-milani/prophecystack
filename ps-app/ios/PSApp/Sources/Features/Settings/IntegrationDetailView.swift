import SwiftUI

struct IntegrationDetailView: View {
    let integrationId: String
    @Environment(\.dismiss) private var dismiss
    
    @StateObject private var authManager = AuthManager.shared
    @StateObject private var environmentManager = EnvironmentManager.shared
    @StateObject private var oauthManager = OAuthManager.shared
    
    @State private var integration: APIClient.IntegrationDetail?
    @State private var isLoading = false
    @State private var errorMessage: String?
    @State private var selectedEnvironmentId: String?
    @State private var isTesting = false
    @State private var testResult: TestResult?
    
    // API Key form state
    @State private var credentialFields: [String: String] = [:]
    @State private var isSavingCredentials = false
    @State private var isEditingCredentials = false
    
    // Update alert state
    @State private var updateInfo: UpdateInfo?
    @State private var isSyncing = false
    @State private var showingDeleteConfirmation = false
    @State private var isDeleting = false
    @State private var deleteError: String?
    
    struct UpdateInfo: Codable {
        let hasUpdates: Bool
        let providerUpdatedAt: Date?
        let accountSnapshotAt: Date
        let changes: [String]
    }
    
    enum TestResult {
        case success
        case failure(String)
    }
    
    var body: some View {
        NavigationView {
            ZStack {
                PSColors.background
                    .ignoresSafeArea()
                
                if isLoading && integration == nil {
                    ProgressView()
                        .tint(PSColors.primary)
                } else if let integration = integration {
                    ScrollView {
                        VStack(spacing: 24) {
                            // Header
                            headerSection(integration)
                            
                            // Update Alert (if updates available)
                            updateAlertSection
                            
                            // Documentation Links (if available)
                            if integration.metadata.docsUrl != nil || integration.metadata.dashboardUrl != nil {
                                documentationSection(integration)
                            }
                            
                            // Environment Selector (if multiple)
                            if environmentManager.hasMultipleEnvironments {
                                environmentSelectorSection
                            }
                            
                            // Connection Status
                            connectionStatusSection(integration)
                            
                            // Connection Method Section
                            connectionMethodSection(integration)
                            
                            // Test Connection
                            if integration.metadata.testConfig != nil {
                                testConnectionSection
                            }
                            
                            // Delete Integration
                            deleteIntegrationSection
                        }
                        .padding()
                    }
                } else if let error = errorMessage {
                    VStack(spacing: 16) {
                        Image(systemName: "exclamationmark.triangle")
                            .font(.system(size: 48))
                            .foregroundColor(PSColors.error)
                        
                        Text("Failed to load integration")
                            .font(PSTypography.title3)
                            .foregroundColor(PSColors.textPrimary)
                        
                        Text(error)
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textSecondary)
                            .multilineTextAlignment(.center)
                        
                        Button("Retry") {
                            Task {
                                await loadIntegration()
                            }
                        }
                        .font(PSTypography.button)
                        .foregroundColor(PSColors.onPrimary)
                        .padding(.horizontal, 24)
                        .padding(.vertical, 12)
                        .background(PSColors.primary)
                        .cornerRadius(12)
                    }
                    .padding()
                }
            }
            .navigationTitle(integration?.name ?? "Integration")
            .navigationBarTitleDisplayMode(.large)
            .toolbarBackground(PSColors.background, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button("Done") {
                        dismiss()
                    }
                }
            }
            .alert("Delete Integration?", isPresented: $showingDeleteConfirmation) {
                Button("Cancel", role: .cancel) { }
                Button("Delete", role: .destructive) {
                    Task {
                        await deleteIntegration()
                    }
                }
            } message: {
                Text("This will permanently delete the \(integration?.name ?? "integration") integration and all its credentials. This action cannot be undone.")
            }
            .alert("Delete Failed", isPresented: .constant(deleteError != nil)) {
                Button("OK") { deleteError = nil }
            } message: {
                Text(deleteError ?? "Unknown error")
            }
        }
        .task {
            await loadIntegration()
            await checkForUpdates()
        }
        .onAppear {
            // Set default environment if not set
            if selectedEnvironmentId == nil {
                selectedEnvironmentId = environmentManager.getDefaultEnvironment()?.id
            }
        }
    }
    
    // MARK: - Header Section
    
    @ViewBuilder
    private var updateAlertSection: some View {
        if let updateInfo = updateInfo, updateInfo.hasUpdates {
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    Text("⚡ Update Available")
                        .font(PSTypography.headline)
                        .foregroundColor(PSColors.warning)
                    Spacer()
                }
                
                Text(updateInfo.changes.joined(separator: ", ") + " have been updated.")
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textSecondary)
                
                Button(action: {
                    Task {
                        await syncIntegration()
                    }
                }) {
                    Text(isSyncing ? "Updating..." : "Update to Latest")
                        .font(PSTypography.button)
                        .foregroundColor(.black)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                        .background(PSColors.warning)
                        .cornerRadius(8)
                }
                .disabled(isSyncing)
            }
            .padding()
            .background(PSColors.warningBackground)
            .cornerRadius(12)
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(PSColors.warning.opacity(0.3), lineWidth: 1)
            )
        }
    }
    
    private func headerSection(_ integration: APIClient.IntegrationDetail) -> some View {
        let currentEnvId = selectedEnvironmentId ?? environmentManager.getDefaultEnvironment()?.id
        let credential = integration.credentials.first { $0.environmentId == currentEnvId }
        let connectedAccount = credential?.externalAccountId
        
        return VStack(spacing: 12) {
            // Icon
            Image(systemName: getProviderSymbol(integration.provider))
                .font(.system(size: 48))
                .foregroundColor(PSColors.primary)
            
            Text(integration.name)
                .font(PSTypography.title2)
                .foregroundColor(PSColors.textPrimary)
            
            // Show connected account identifier if available (e.g., email for OAuth)
            if let accountId = connectedAccount, !accountId.isEmpty {
                Text(accountId)
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.primary)
                    .multilineTextAlignment(.center)
            } else if !integration.description.isEmpty {
                Text(integration.description)
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textSecondary)
                    .multilineTextAlignment(.center)
            }
            
            // Show description below account if both exist
            if connectedAccount != nil && !integration.description.isEmpty {
                Text(integration.description)
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textTertiary)
                    .multilineTextAlignment(.center)
                    .padding(.top, 4)
            }
        }
        .frame(maxWidth: .infinity)
        .padding()
        .background(PSColors.cardBackground)
        .cornerRadius(12)
    }
    
    // MARK: - Documentation Section
    
    private func documentationSection(_ integration: APIClient.IntegrationDetail) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Documentation")
                .font(PSTypography.title3)
                .foregroundColor(PSColors.textPrimary)
            
            VStack(spacing: 0) {
                if let docsUrl = integration.metadata.docsUrl, let url = URL(string: docsUrl) {
                    Link(destination: url) {
                        HStack {
                            Image(systemName: "book.fill")
                                .font(.system(size: 16))
                                .foregroundColor(PSColors.primary)
                                .frame(width: 24)
                            
                            VStack(alignment: .leading, spacing: 2) {
                                Text("View Documentation")
                                    .font(PSTypography.body)
                                    .foregroundColor(PSColors.textPrimary)
                                
                                Text(docsUrl)
                                    .font(PSTypography.caption)
                                    .foregroundColor(PSColors.textTertiary)
                                    .lineLimit(1)
                            }
                            
                            Spacer()
                            
                            Image(systemName: "arrow.up.right")
                                .font(.system(size: 12))
                                .foregroundColor(PSColors.textTertiary)
                        }
                        .padding()
                    }
                    
                    if integration.metadata.dashboardUrl != nil {
                        Divider()
                            .background(PSColors.cardBorder)
                    }
                }
                
                if let dashboardUrl = integration.metadata.dashboardUrl, let url = URL(string: dashboardUrl) {
                    Link(destination: url) {
                        HStack {
                            Image(systemName: "square.grid.2x2.fill")
                                .font(.system(size: 16))
                                .foregroundColor(PSColors.primary)
                                .frame(width: 24)
                            
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Open Dashboard")
                                    .font(PSTypography.body)
                                    .foregroundColor(PSColors.textPrimary)
                                
                                Text(dashboardUrl)
                                    .font(PSTypography.caption)
                                    .foregroundColor(PSColors.textTertiary)
                                    .lineLimit(1)
                            }
                            
                            Spacer()
                            
                            Image(systemName: "arrow.up.right")
                                .font(.system(size: 12))
                                .foregroundColor(PSColors.textTertiary)
                        }
                        .padding()
                    }
                }
            }
            .background(PSColors.cardBackground)
            .cornerRadius(12)
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(PSColors.cardBorder, lineWidth: 1)
            )
        }
    }
    
    // MARK: - Environment Selector
    
    private var environmentSelectorSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Environment")
                .font(PSTypography.title3)
                .foregroundColor(PSColors.textPrimary)
            
            Picker("Environment", selection: Binding(
                get: { selectedEnvironmentId ?? "" },
                set: { selectedEnvironmentId = $0 }
            )) {
                ForEach(environmentManager.environments) { env in
                    HStack {
                        Text(env.name)
                        if env.isProduction == true {
                            Text("(Production)")
                                .font(PSTypography.caption)
                                .foregroundColor(PSColors.textTertiary)
                        }
                    }
                    .tag(env.id)
                }
            }
            .pickerStyle(.menu)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding()
            .background(PSColors.cardBackground)
            .cornerRadius(12)
        }
    }
    
    // MARK: - Connection Status
    
    private func connectionStatusSection(_ integration: APIClient.IntegrationDetail) -> some View {
        let currentEnvId = selectedEnvironmentId ?? environmentManager.getDefaultEnvironment()?.id
        let credential = integration.credentials.first { $0.environmentId == currentEnvId }
        let isConnected = credential?.status == "active"
        
        return VStack(alignment: .leading, spacing: 12) {
            Text("Connection Status")
                .font(PSTypography.title3)
                .foregroundColor(PSColors.textPrimary)
            
            HStack {
                Circle()
                    .fill(isConnected ? Color.green : Color.gray)
                    .frame(width: 12, height: 12)
                
                Text(isConnected ? "Connected" : "Not Connected")
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textPrimary)
                
                Spacer()
            }
            .padding()
            .background(PSColors.cardBackground)
            .cornerRadius(12)
            
            if let credential = credential, let lastVerified = credential.lastVerifiedAt {
                Text("Last verified: \(lastVerified, style: .relative)")
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textTertiary)
                    .padding(.horizontal)
            }
        }
    }
    
    // MARK: - Connection Method Section
    
    private func connectionMethodSection(_ integration: APIClient.IntegrationDetail) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Connection Method")
                .font(PSTypography.title3)
                .foregroundColor(PSColors.textPrimary)
            
            switch integration.connectionMethod {
            case "oauth":
                oauthConnectionView(integration)
            case "api_key":
                apiKeyConnectionView(integration)
            case "manual":
                manualConnectionView(integration)
            default:
                Text("Unknown connection method")
                    .foregroundColor(PSColors.textSecondary)
            }
        }
    }
    
    // MARK: - OAuth Connection
    
    private func oauthConnectionView(_ integration: APIClient.IntegrationDetail) -> some View {
        let currentEnvId = selectedEnvironmentId ?? environmentManager.getDefaultEnvironment()?.id
        let credential = integration.credentials.first { $0.environmentId == currentEnvId }
        let isConnected = credential?.status == "active"
        
        return VStack(spacing: 12) {
            if isConnected {
                HStack {
                    Image(systemName: "checkmark.circle.fill")
                        .foregroundColor(.green)
                    Text("Connected via OAuth")
                        .font(PSTypography.body)
                    Spacer()
                }
                .padding()
                .background(PSColors.cardBackground)
                .cornerRadius(12)
                
                Button("Disconnect") {
                    Task {
                        await disconnectIntegration(environmentId: currentEnvId ?? "")
                    }
                }
                .buttonStyle(.bordered)
                .foregroundColor(PSColors.error)
            } else {
                Button("Connect with \(integration.provider.capitalized)") {
                    Task {
                        await connectOAuth(provider: integration.provider)
                    }
                }
                .font(PSTypography.button)
                .foregroundColor(PSColors.onPrimary)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 16)
                .background(PSColors.primary)
                .cornerRadius(12)
            }
        }
    }
    
    // MARK: - API Key Connection
    
    private func apiKeyConnectionView(_ integration: APIClient.IntegrationDetail) -> some View {
        let currentEnvId = selectedEnvironmentId ?? environmentManager.getDefaultEnvironment()?.id
        let credential = integration.credentials.first { $0.environmentId == currentEnvId }
        let isConnected = credential?.status == "active"
        
        return VStack(spacing: 16) {
            if isConnected {
                HStack {
                    Image(systemName: "checkmark.circle.fill")
                        .foregroundColor(.green)
                    Text("API Key configured")
                        .font(PSTypography.body)
                    Spacer()
                }
                .padding()
                .background(PSColors.cardBackground)
                .cornerRadius(12)
                
                if !isEditingCredentials {
                    Button("Update API Key") {
                        isEditingCredentials = true
                        credentialFields = [:]
                    }
                    .buttonStyle(.bordered)
                    .frame(maxWidth: .infinity)
                }
            }
            
            // API Key Form - only show when editing or not connected
            if isEditingCredentials || !isConnected {
                VStack(alignment: .leading, spacing: 12) {
                    if let authFields = integration.metadata.authFields {
                        ForEach(authFields, id: \.key) { field in
                            VStack(alignment: .leading, spacing: 4) {
                                Text(field.label)
                                    .font(PSTypography.body)
                                    .foregroundColor(PSColors.textPrimary)
                                
                                if field.type == "password" {
                                    SecureField(
                                        field.placeholder ?? "",
                                        text: Binding(
                                            get: { credentialFields[field.key] ?? "" },
                                            set: { credentialFields[field.key] = $0 }
                                        )
                                    )
                                    .textFieldStyle(.roundedBorder)
                                } else {
                                    TextField(
                                        field.placeholder ?? "",
                                        text: Binding(
                                            get: { credentialFields[field.key] ?? "" },
                                            set: { credentialFields[field.key] = $0 }
                                        )
                                    )
                                    .textFieldStyle(.roundedBorder)
                                }
                                
                                if let description = field.description {
                                    Text(description)
                                        .font(PSTypography.caption)
                                        .foregroundColor(PSColors.textTertiary)
                                }
                            }
                        }
                    }
                    
                    HStack(spacing: 12) {
                        if isEditingCredentials {
                            Button("Cancel") {
                                isEditingCredentials = false
                                credentialFields = [:]
                            }
                            .buttonStyle(.bordered)
                            .foregroundColor(PSColors.textSecondary)
                        }
                        
                        Button(isConnected ? "Update API Key" : "Save API Key") {
                            Task {
                                await saveCredentials(environmentId: currentEnvId ?? "")
                                isEditingCredentials = false
                            }
                        }
                        .font(PSTypography.button)
                        .foregroundColor(PSColors.onPrimary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 16)
                        .background(PSColors.primary)
                        .cornerRadius(12)
                        .disabled(isSavingCredentials || credentialFields.values.allSatisfy { $0.isEmpty })
                        .opacity((isSavingCredentials || credentialFields.values.allSatisfy { $0.isEmpty }) ? 0.6 : 1.0)
                    }
                    
                    if isConnected && !isEditingCredentials {
                        Button("Remove API Key") {
                            Task {
                                await disconnectIntegration(environmentId: currentEnvId ?? "")
                            }
                        }
                        .buttonStyle(.bordered)
                        .foregroundColor(PSColors.error)
                        .frame(maxWidth: .infinity)
                    }
                }
                .padding()
                .background(PSColors.cardBackground)
                .cornerRadius(12)
            } else if isConnected {
                // Show remove button when connected and not editing
                Button("Remove API Key") {
                    Task {
                        await disconnectIntegration(environmentId: currentEnvId ?? "")
                    }
                }
                .buttonStyle(.bordered)
                .foregroundColor(PSColors.error)
                .frame(maxWidth: .infinity)
            }
        }
    }
    
    // MARK: - Manual Connection
    
    private func manualConnectionView(_ integration: APIClient.IntegrationDetail) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("This integration requires manual setup.")
                .font(PSTypography.body)
                .foregroundColor(PSColors.textPrimary)
            
            if let docsUrl = integration.metadata.docsUrl, let url = URL(string: docsUrl) {
                Link("View Documentation", destination: url)
                    .font(PSTypography.body)
            }
            
            if let dashboardUrl = integration.metadata.dashboardUrl, let url = URL(string: dashboardUrl) {
                Link("Open Dashboard", destination: url)
                    .font(PSTypography.body)
            }
        }
        .padding()
        .background(PSColors.cardBackground)
        .cornerRadius(12)
    }
    
    // MARK: - Delete Integration
    
    private var deleteIntegrationSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Danger Zone")
                .font(PSTypography.title3)
                .foregroundColor(PSColors.textPrimary)
            
            Button("Delete Integration") {
                showingDeleteConfirmation = true
            }
            .font(PSTypography.button)
            .foregroundColor(.white)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 16)
            .background(PSColors.error)
            .cornerRadius(12)
            .disabled(isDeleting)
            .opacity(isDeleting ? 0.6 : 1.0)
        }
    }
    
    // MARK: - Test Connection
    
    private var testConnectionSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Test Connection")
                .font(PSTypography.title3)
                .foregroundColor(PSColors.textPrimary)
            
            Button("Test Connection") {
                Task {
                    await testConnection()
                }
            }
            .font(PSTypography.button)
            .foregroundColor(PSColors.onPrimary)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 16)
            .background(PSColors.primary)
            .cornerRadius(12)
            .disabled(isTesting)
            .opacity(isTesting ? 0.6 : 1.0)
            
            if let result = testResult {
                switch result {
                case .success:
                    HStack {
                        Image(systemName: "checkmark.circle.fill")
                            .foregroundColor(.green)
                        Text("Connection successful")
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textPrimary)
                    }
                    .padding()
                    .background(PSColors.cardBackground)
                    .cornerRadius(12)
                case .failure(let error):
                    HStack {
                        Image(systemName: "xmark.circle.fill")
                            .foregroundColor(PSColors.error)
                        Text("Connection failed: \(error)")
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textPrimary)
                    }
                    .padding()
                    .background(PSColors.cardBackground)
                    .cornerRadius(12)
                }
            }
        }
    }
    
    // MARK: - Actions
    
    private func checkForUpdates() async {
        guard let integrationId = integration?.id else { return }
        guard let accessToken = KeychainHelper.shared.accessToken else { return }
        
        do {
            struct UpdateInfoResponse: Codable {
                let hasUpdates: Bool?
                let providerUpdatedAt: Date?
                let accountSnapshotAt: Date?
                let changes: [String]?
                let error: String? // Handle error responses
            }
            
            // Use correct base URL (same pattern as other API calls)
            #if targetEnvironment(simulator)
            let baseURL = "http://127.0.0.1:3000/api"
            #else
            let baseURL = "https://prophecystack.ai/api"
            #endif
            let url = URL(string: "\(baseURL)/integrations/\(integrationId)/updates-available")!
            var request = URLRequest(url: url)
            request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            
            let (data, response) = try await URLSession.shared.data(for: request)
            
            // Check HTTP status
            if let httpResponse = response as? HTTPURLResponse,
               httpResponse.statusCode != 200 {
                print("Failed to check for updates: HTTP \(httpResponse.statusCode)")
                return
            }
            
            let decoder = JSONDecoder()
            decoder.dateDecodingStrategy = .iso8601
            let apiResponse = try decoder.decode(UpdateInfoResponse.self, from: data)
            
            // Handle error response
            if let error = apiResponse.error {
                print("Failed to check for updates: \(error)")
                return
            }
            
            // Only set updateInfo if we have valid data
            if let hasUpdates = apiResponse.hasUpdates,
               let accountSnapshotAt = apiResponse.accountSnapshotAt {
                updateInfo = UpdateInfo(
                    hasUpdates: hasUpdates,
                    providerUpdatedAt: apiResponse.providerUpdatedAt,
                    accountSnapshotAt: accountSnapshotAt,
                    changes: apiResponse.changes ?? []
                )
            }
        } catch {
            print("Failed to check for updates: \(error)")
            // Don't show error - this is a background check
        }
    }
    
    private func syncIntegration() async {
        guard let integrationId = integration?.id else { return }
        guard let accessToken = KeychainHelper.shared.accessToken else { return }
        
        isSyncing = true
        defer { isSyncing = false }
        
        do {
            struct SyncResponse: Codable {
                let success: Bool
                let message: String?
                let syncedAt: Date?
            }
            // Use direct URL request since post is private
            #if targetEnvironment(simulator)
            let baseURL = "http://127.0.0.1:3000/api"
            #else
            let baseURL = "https://prophecystack.ai/api"
            #endif
            let url = URL(string: "\(baseURL)/integrations/\(integrationId)/sync")!
            var request = URLRequest(url: url)
            request.httpMethod = "POST"
            request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONSerialization.data(withJSONObject: [:])
            
            let (data, _) = try await URLSession.shared.data(for: request)
            let decoder = JSONDecoder()
            decoder.dateDecodingStrategy = .iso8601
            let _: SyncResponse = try decoder.decode(SyncResponse.self, from: data)
            
            // Refresh integration data
            await loadIntegration()
            await checkForUpdates()
        } catch {
            print("Failed to sync integration: \(error)")
        }
    }
    
    private func loadIntegration() async {
        guard let accessToken = KeychainHelper.shared.accessToken else { return }
        
        isLoading = true
        errorMessage = nil
        
        do {
            integration = try await APIClient.shared.getIntegrationDetail(id: integrationId, accessToken: accessToken)
            
            // Load environments if not loaded
            if environmentManager.environments.isEmpty {
                try await environmentManager.fetchEnvironments(accessToken: accessToken)
            }
        } catch {
            errorMessage = error.localizedDescription
        }
        
        isLoading = false
    }
    
    private func connectOAuth(provider: String) async {
        guard let integration = integration else { return }
        let environmentId = selectedEnvironmentId ?? environmentManager.getDefaultEnvironment()?.id
        
        do {
            let result = try await oauthManager.startOAuth(
                provider: provider,
                integrationId: integration.id,
                environmentId: environmentId
            )
            
            switch result {
            case .success:
                // Refresh integration details
                await loadIntegration()
                // Refresh integrations list
                await oauthManager.fetchIntegrations()
            case .cancelled:
                break
            case .error(let error):
                errorMessage = error
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }
    
    private func saveCredentials(environmentId: String) async {
        guard let accessToken = KeychainHelper.shared.accessToken else { return }
        
        isSavingCredentials = true
        defer { isSavingCredentials = false }
        
        do {
            try await APIClient.shared.saveIntegrationCredentials(
                integrationId: integrationId,
                environmentId: environmentId,
                credentials: credentialFields,
                accessToken: accessToken
            )
            
            // Refresh integration details
            await loadIntegration()
            credentialFields = [:]
            isEditingCredentials = false
        } catch {
            errorMessage = error.localizedDescription
        }
    }
    
    private func disconnectIntegration(environmentId: String) async {
        guard let accessToken = KeychainHelper.shared.accessToken else { return }
        
        do {
            try await APIClient.shared.deleteIntegrationCredentials(
                integrationId: integrationId,
                environmentId: environmentId,
                accessToken: accessToken
            )
            
            // Refresh integration details
            await loadIntegration()
            isEditingCredentials = false
        } catch {
            errorMessage = error.localizedDescription
        }
    }
    
    private func testConnection() async {
        guard let accessToken = KeychainHelper.shared.accessToken else { return }
        guard let environmentId = selectedEnvironmentId ?? environmentManager.getDefaultEnvironment()?.id else { return }
        
        isTesting = true
        testResult = nil
        
        do {
            let result = try await APIClient.shared.testIntegration(
                integrationId: integrationId,
                environmentId: environmentId,
                accessToken: accessToken
            )
            
            if result.success {
                testResult = .success
                // Refresh integration details to get updated status
                await loadIntegration()
            } else {
                testResult = .failure(result.error ?? "Unknown error")
            }
        } catch {
            testResult = .failure(error.localizedDescription)
        }
        
        isTesting = false
    }
    
    private func deleteIntegration() async {
        guard let accessToken = KeychainHelper.shared.accessToken else {
            deleteError = "Not authenticated"
            return
        }
        
        isDeleting = true
        deleteError = nil
        
        do {
            try await APIClient.shared.deleteIntegration(
                integrationId: integrationId,
                accessToken: accessToken
            )
            
            // Dismiss the view after successful deletion
            await MainActor.run {
                dismiss()
            }
        } catch {
            deleteError = "Failed to delete integration: \(error.localizedDescription)"
        }
        
        isDeleting = false
    }
    
    // MARK: - Helpers
    
    private func getProviderSymbol(_ provider: String) -> String {
        let symbols: [String: String] = [
            "gmail": "envelope.fill",
            "google_calendar": "calendar",
            "google_drive": "folder.fill",
            "google_sheets": "tablecells",
            "slack": "bubble.left.and.bubble.right.fill",
            "github": "chevron.left.forwardslash.chevron.right",
            "twitter": "bird.fill",
            "facebook": "person.2.fill",
            "instagram": "camera.fill",
            "notion": "doc.text.fill",
            "hubspot": "building.2.fill",
            "salesforce": "cloud.fill",
            "microsoft": "envelope.badge.fill",
            "dropbox": "shippingbox.fill",
            "zoom": "video.fill",
        ]
        return symbols[provider.lowercased()] ?? "link"
    }
}
