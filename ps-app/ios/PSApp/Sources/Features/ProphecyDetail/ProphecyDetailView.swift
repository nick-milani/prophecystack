import SwiftUI
import WidgetKit

struct ProphecyDetailView: View {
    @StateObject private var prophecyManager = ProphecyManager.shared
    @EnvironmentObject var appState: AppState
    @Environment(\.dismiss) private var dismiss
    private let keychain = KeychainHelper.shared
    private let api = APIClient.shared
    let initialProphecy: Prophecy
    
    @State private var isPaused = false
    @State private var isUpdatingStatus = false
    @State private var statusUpdateError: String?
    @State private var showingShareSheet = false
    @State private var showingDeleteConfirmation = false
    @State private var showingDesktopPrompt = false
    @State private var showingEditSheet = false
    @State private var showingAgentEditSheet = false
    @State private var showingAllResults = false
    @State private var selectedRun: ProphecyRun?
    @State private var isLoadingRuns = false
    @State private var isRunning = false
    @State private var isDeleting = false
    @State private var deleteError: String?
    @State private var runResult: RunResultState = .idle
    @State private var showingRatingSheet = false
    @State private var templateId: String?
    @State private var currentUserRating: Double?
    @State private var currentUserReview: String?
    @State private var isLoadingRatingInfo = false
    @State private var showingVisibilityPicker = false
    @State private var isUpdatingVisibility = false
    @State private var showingOutputStylePicker = false
    @State private var isUpdatingOutputStyle = false
    @State private var outputStyleUpdateError: String?
    @State private var showingOutputMapper = false
    @State private var displayMapping: APIClient.DisplayMapping?
    @State private var discoveredFields: [APIClient.DiscoveredField] = []
    @State private var isLoadingFields = false
    @State private var pendingOutputStyle: OutputStyle?
    @State private var showingNameDescriptionEditor = false
    @State private var editingName = ""
    @State private var editingDescription = ""
    @State private var isUpdatingNameDescription = false
    @State private var nameDescriptionUpdateError: String?
    @State private var isEditingTitle = false
    @State private var isEditingDescription = false
    @FocusState private var titleFieldFocused: Bool
    @FocusState private var descriptionFieldFocused: Bool
    @State private var isVisibleInWidget: Bool = true
    @State private var isConvertingToTemplate = false
    @State private var convertToTemplateError: String?
    @State private var showingConvertToTemplateSuccess = false
    @State private var convertToTemplateSuccessMessage: String?
    
    enum RunResultState {
        case idle
        case success(runId: String)
        case error(message: String)
    }
    
    // Use updated prophecy from manager if available, otherwise initial
    private var prophecy: Prophecy {
        prophecyManager.prophecies.first(where: { $0.id == initialProphecy.id }) ?? initialProphecy
    }
    
    var body: some View {
        contentWithNavigation
            .modifier(AlertModifiers(
                showingDeleteConfirmation: $showingDeleteConfirmation,
                deleteError: $deleteError,
                outputStyleUpdateError: $outputStyleUpdateError,
                nameDescriptionUpdateError: $nameDescriptionUpdateError,
                statusUpdateError: $statusUpdateError,
                convertToTemplateError: $convertToTemplateError,
                showingConvertToTemplateSuccess: $showingConvertToTemplateSuccess,
                convertToTemplateSuccessMessage: $convertToTemplateSuccessMessage,
                onDelete: { Task { await deleteProphecy() } }
            ))
            .modifier(SheetModifiers(
                showingDesktopPrompt: $showingDesktopPrompt,
                showingEditSheet: $showingEditSheet,
                showingAgentEditSheet: $showingAgentEditSheet,
                showingAllResults: $showingAllResults,
                showingShareSheet: $showingShareSheet,
                showingRatingSheet: $showingRatingSheet,
                showingVisibilityPicker: $showingVisibilityPicker,
                showingOutputStylePicker: $showingOutputStylePicker,
                showingOutputMapper: $showingOutputMapper,
                selectedRun: $selectedRun,
                displayMapping: $displayMapping,
                discoveredFields: $discoveredFields,
                isLoadingFields: $isLoadingFields,
                prophecy: prophecy,
                templateId: templateId,
                currentUserRating: currentUserRating,
                currentUserReview: currentUserReview,
                appState: appState,
                onUpdateVisibility: { newVisibility in Task { await updateVisibility(to: newVisibility) } },
                onUpdateOutputStyle: { newOutputStyle in Task { await updateOutputStyleAndProceedToMapping(to: newOutputStyle) } },
                onSaveDisplayMapping: { mapping in Task { await saveDisplayMapping(mapping) } },
                onSubmitRating: { rating, review in Task { await submitRating(rating: rating, review: review) } },
                onDismissOutputMapper: { showingOutputMapper = false },
                onLoadFieldsFromRun: { await loadFieldsFromRun() }
            ))
            .modifier(LifecycleModifiers(
                prophecyManager: prophecyManager,
                initialProphecyId: initialProphecy.id,
                isLoadingRuns: $isLoadingRuns,
                isPaused: $isPaused,
                prophecyStatus: prophecy.status,
                onFetchEditDetails: { await fetchProphecyEditDetails() },
                onStatusChange: { _ in }
            ))
            .onChange(of: prophecy.id) { oldId, newId in
                // Update widget visibility state when prophecy changes
                isVisibleInWidget = WidgetDataManager.shared.isProphecyVisibleInWidget(prophecyId: newId)
            }
    }
    
    private var contentWithNavigation: some View {
        mainContent
            .navigationTitle(prophecy.name)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button(action: { showingShareSheet = true }) {
                        Image(systemName: "square.and.arrow.up")
                            .foregroundColor(PSColors.primary)
                    }
                }
            }
            .toolbarBackground(PSColors.background, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
    }
    
    private var mainContent: some View {
        ZStack {
            PSColors.background
                .ignoresSafeArea()
            
            ScrollView {
                VStack(spacing: 24) {
                    // Header Card
                    headerCard
                    
                    // Schedule Info
                    scheduleCard
                    
                    // Run Button
                    runButtonSection
                    
                    // Recent Runs
                    recentRunsSection
                    
                    // Actions
                    actionsSection
                }
                .padding()
            }
        }
        .onAppear {
            // Initialize widget visibility state when view appears
            isVisibleInWidget = WidgetDataManager.shared.isProphecyVisibleInWidget(prophecyId: prophecy.id)
        }
        .onTapGesture {
            // Dismiss keyboard when tapping outside text fields
            if titleFieldFocused {
                titleFieldFocused = false
                Task {
                    await saveProphecyName()
                }
            }
            if descriptionFieldFocused {
                descriptionFieldFocused = false
                Task {
                    await saveProphecyDescription()
                }
            }
        }
    }
    
    // MARK: - Rating Functions
    
    private func fetchProphecyEditDetails() async {
        guard let accessToken = keychain.accessToken else { return }
        
        isLoadingRatingInfo = true
        do {
            let details = try await api.getProphecyEditDetails(prophecyId: prophecy.id, accessToken: accessToken)
            templateId = details.templateId
            
            // Only fetch rating if there's a template (ratings are for templates, not prophecies)
            if let tId = templateId {
                let ratingInfo = try await api.getTemplateRating(templateId: tId, accessToken: accessToken)
                currentUserRating = ratingInfo.userRating?.rating
                currentUserReview = ratingInfo.userRating?.review
            } else {
                // No template - clear any existing rating state
                currentUserRating = nil
                currentUserReview = nil
            }
        } catch {
            print("[ProphecyDetail] Failed to fetch edit details: \(error)")
            // On error, still clear templateId to hide rating
            templateId = nil
            currentUserRating = nil
            currentUserReview = nil
        }
        isLoadingRatingInfo = false
    }
    
    private func submitRating(rating: Double, review: String?) async {
        guard let tId = templateId, let accessToken = keychain.accessToken else {
            showingRatingSheet = false
            return
        }
        
        do {
            _ = try await api.rateTemplate(templateId: tId, rating: rating, review: review, accessToken: accessToken)
            currentUserRating = rating
            currentUserReview = review
        } catch {
            print("[ProphecyDetail] Failed to submit rating: \(error)")
        }
        showingRatingSheet = false
    }
    
    private func updateVisibility(to newVisibility: ProphecyVisibility) async {
        guard let accessToken = keychain.accessToken else {
            showingVisibilityPicker = false
            return
        }
        
        isUpdatingVisibility = true
        showingVisibilityPicker = false
        
        do {
            let response = try await api.updateProphecyVisibility(
                id: prophecy.id,
                visibility: newVisibility.rawValue,
                accessToken: accessToken
            )
            
            // Update local state from response
            if let updatedVisibility = response.visibility,
               let visibilityEnum = ProphecyVisibility(rawValue: updatedVisibility) {
                if let index = prophecyManager.prophecies.firstIndex(where: { $0.id == prophecy.id }) {
                    // Update visibility in the array - use MainActor to ensure UI updates
                    await MainActor.run {
                        prophecyManager.prophecies[index].visibility = visibilityEnum
                    }
                }
            } else {
                // Fallback: use the value we sent if response doesn't have it
                if let index = prophecyManager.prophecies.firstIndex(where: { $0.id == prophecy.id }) {
                    await MainActor.run {
                        prophecyManager.prophecies[index].visibility = newVisibility
                    }
                }
            }
            
            // Don't call fetchProphecies() here - it would overwrite the local visibility update
            // The local state is already updated, and backend has saved the change
            // User will get fresh data on next navigation or pull-to-refresh
        } catch {
            print("[ProphecyDetail] Failed to update visibility: \(error)")
            // Show error to user
            await MainActor.run {
                // Could add an error state here if needed
            }
        }
        
        isUpdatingVisibility = false
    }
    
    private func updateOutputStyle(to newOutputStyle: OutputStyle) async {
        guard let accessToken = keychain.accessToken else {
            showingOutputStylePicker = false
            outputStyleUpdateError = "Please log in again"
            return
        }
        
        isUpdatingOutputStyle = true
        showingOutputStylePicker = false
        outputStyleUpdateError = nil
        
        do {
            let response = try await api.updateProphecyOutputStyle(
                id: prophecy.id,
                outputStyle: newOutputStyle.rawValue,
                accessToken: accessToken
            )
            
            // Update local state from response to ensure consistency
            if let index = prophecyManager.prophecies.firstIndex(where: { $0.id == prophecy.id }) {
                if let updatedOutputStyle = response.outputStyle,
                   let outputStyleEnum = OutputStyle(rawValue: updatedOutputStyle) {
                    prophecyManager.prophecies[index].outputStyle = outputStyleEnum
                } else {
                    // Fallback: use the value we sent if response doesn't have it
                    prophecyManager.prophecies[index].outputStyle = newOutputStyle
                }
            }
        } catch {
            print("[ProphecyDetail] Failed to update output style: \(error)")
            outputStyleUpdateError = error.localizedDescription
        }
        
        isUpdatingOutputStyle = false
    }
    
    // Step 1: Update output style, then proceed to Step 2 (mapping configuration)
    private func updateOutputStyleAndProceedToMapping(to newOutputStyle: OutputStyle) async {
        guard let accessToken = keychain.accessToken else {
            showingOutputStylePicker = false
            outputStyleUpdateError = "Please log in again"
            return
        }
        
        isUpdatingOutputStyle = true
        outputStyleUpdateError = nil
        
        do {
            let response = try await api.updateProphecyOutputStyle(
                id: prophecy.id,
                outputStyle: newOutputStyle.rawValue,
                accessToken: accessToken
            )
            
            // Update local state from response to ensure consistency
            if let index = prophecyManager.prophecies.firstIndex(where: { $0.id == prophecy.id }) {
                if let updatedOutputStyle = response.outputStyle,
                   let outputStyleEnum = OutputStyle(rawValue: updatedOutputStyle) {
                    prophecyManager.prophecies[index].outputStyle = outputStyleEnum
                } else {
                    // Fallback: use the value we sent if response doesn't have it
                    prophecyManager.prophecies[index].outputStyle = newOutputStyle
                }
            }
            
            // Step 2: Close style picker and open mapping configuration
            await MainActor.run {
                showingOutputStylePicker = false
                isUpdatingOutputStyle = false
                // Load fields from latest run and open mapper
                Task {
                    await loadFieldsFromRun()
                    showingOutputMapper = true
                }
            }
        } catch {
            print("[ProphecyDetail] Failed to update output style: \(error)")
            await MainActor.run {
                outputStyleUpdateError = error.localizedDescription
                isUpdatingOutputStyle = false
                showingOutputStylePicker = false
            }
        }
    }
    
    // MARK: - Output Mapping Functions (Simplified)
    
    private func loadFieldsFromRun() async {
        isLoadingFields = true

        do {
            guard let accessToken = keychain.accessToken else {
                throw APIClient.APIError.unauthorized
            }

            // Fetch latest run to get fields and display mapping
            let runs = try await api.getProphecyRuns(prophecyId: prophecy.id, accessToken: accessToken, limit: 1)
            
            await MainActor.run {
                if let latestRun = runs.first {
                    // Use fields and display from the run
                    discoveredFields = latestRun.fields ?? []
                    var mapping = latestRun.display ?? APIClient.DisplayMapping(style: prophecy.outputStyle.rawValue)
                    // Ensure the mapping style matches the prophecy's output style
                    mapping.style = prophecy.outputStyle.rawValue
                    displayMapping = mapping
                } else {
                    // No runs yet - create empty mapping
                    discoveredFields = []
                    displayMapping = APIClient.DisplayMapping(style: prophecy.outputStyle.rawValue)
                }
                isLoadingFields = false
            }
        } catch {
            print("[ProphecyDetail] loadFieldsFromRun error: \(error)")
            await MainActor.run {
                isLoadingFields = false
                if case APIClient.APIError.unauthorized = error {
                    outputStyleUpdateError = "Please log in again"
                } else {
                    outputStyleUpdateError = "Failed to load fields: \(error.localizedDescription)"
                }
            }
        }
    }
    
    private func saveDisplayMapping(_ mapping: APIClient.DisplayMapping) async {
        print("[ProphecyDetail] saveDisplayMapping called")
        print("[ProphecyDetail] - mapping.style: \(mapping.style)")
        print("[ProphecyDetail] - mapping.headline: \(String(describing: mapping.headline))")
        print("[ProphecyDetail] - mapping.preview: \(String(describing: mapping.preview))")

        do {
            guard let accessToken = keychain.accessToken else {
                throw APIClient.APIError.unauthorized
            }

            let response = try await api.updateDisplayMapping(
                id: prophecy.id,
                displayMapping: mapping,
                accessToken: accessToken
            )
            print("[ProphecyDetail] saveDisplayMapping response: \(response)")

            await MainActor.run {
                displayMapping = mapping
                showingOutputMapper = false
            }

            // Refresh prophecies list to update all cards with new mapping
            await ProphecyManager.shared.fetchProphecies()
            
            // Also refresh this specific prophecy's detail to update its runs
            await ProphecyManager.shared.fetchProphecyDetail(id: prophecy.id)
            
            // Update local prophecy state if it changed
            if let updatedProphecy = ProphecyManager.shared.prophecies.first(where: { $0.id == prophecy.id }) {
                await MainActor.run {
                    // The prophecy in the manager is already updated, but we need to trigger UI refresh
                    // The @Published property should handle this automatically
                }
            }
        } catch {
            print("[ProphecyDetail] saveDisplayMapping error: \(error)")
            await MainActor.run {
                outputStyleUpdateError = "Failed to save display mapping: \(error.localizedDescription)"
            }
        }
    }
    
    private func saveProphecyName() async {
        guard let accessToken = keychain.accessToken else {
            isEditingTitle = false
            nameDescriptionUpdateError = "Please log in again"
            return
        }
        
        // Validate name is not empty
        let trimmedName = editingName.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmedName.isEmpty {
            nameDescriptionUpdateError = "Name cannot be empty"
            isEditingTitle = false
            return
        }
        
        // Don't update if name hasn't changed
        if trimmedName == prophecy.name {
            isEditingTitle = false
            return
        }
        
        isUpdatingNameDescription = true
        nameDescriptionUpdateError = nil
        
        do {
            // Use the mobile API endpoint to update name
            let response = try await api.updateProphecyName(
                id: prophecy.id,
                name: trimmedName,
                accessToken: accessToken
            )
            
            // Update local state - replace entire Prophecy object since name is immutable
            if let index = prophecyManager.prophecies.firstIndex(where: { $0.id == prophecy.id }) {
                let currentProphecy = prophecyManager.prophecies[index]
                let updatedName = response.name ?? trimmedName
                // Create a new Prophecy with updated name
                let updatedProphecy = Prophecy(
                    id: currentProphecy.id,
                    name: updatedName,
                    description: currentProphecy.description,
                    icon: currentProphecy.icon,
                    sfSymbol: currentProphecy.sfSymbol,
                    status: currentProphecy.status,
                    visibility: currentProphecy.visibility,
                    createdOnDesktop: currentProphecy.createdOnDesktop,
                    schedule: currentProphecy.schedule,
                    lastRun: currentProphecy.lastRun,
                    runs: currentProphecy.runs,
                    outputStyle: currentProphecy.outputStyle,
                    imagePosition: currentProphecy.imagePosition,
                    templateId: currentProphecy.templateId,
                    templateCreator: currentProphecy.templateCreator,
                    isFromSystemTemplate: currentProphecy.isFromSystemTemplate
                )
                prophecyManager.prophecies[index] = updatedProphecy
            }
            
            isEditingTitle = false
            titleFieldFocused = false
        } catch {
            print("[ProphecyDetail] Failed to update prophecy name: \(error)")
            nameDescriptionUpdateError = error.localizedDescription
            // Keep editing mode open on error so user can retry
        }
        
        isUpdatingNameDescription = false
    }
    
    private func saveProphecyDescription() async {
        guard let accessToken = keychain.accessToken else {
            isEditingDescription = false
            nameDescriptionUpdateError = "Please log in again"
            return
        }
        
        let trimmedDescription = editingDescription.trimmingCharacters(in: .whitespacesAndNewlines)
        
        // Don't update if description hasn't changed
        if trimmedDescription == prophecy.description {
            isEditingDescription = false
            return
        }
        
        isUpdatingNameDescription = true
        nameDescriptionUpdateError = nil
        
        do {
            // Use the mobile API endpoint to update description
            let response = try await api.updateProphecyDescription(
                id: prophecy.id,
                description: trimmedDescription,
                accessToken: accessToken
            )
            
            // Update local state - replace entire Prophecy object since description is immutable
            if let index = prophecyManager.prophecies.firstIndex(where: { $0.id == prophecy.id }) {
                let currentProphecy = prophecyManager.prophecies[index]
                let updatedDescription = response.description ?? trimmedDescription
                // Create a new Prophecy with updated description
                let updatedProphecy = Prophecy(
                    id: currentProphecy.id,
                    name: currentProphecy.name,
                    description: updatedDescription,
                    icon: currentProphecy.icon,
                    sfSymbol: currentProphecy.sfSymbol,
                    status: currentProphecy.status,
                    visibility: currentProphecy.visibility,
                    createdOnDesktop: currentProphecy.createdOnDesktop,
                    schedule: currentProphecy.schedule,
                    lastRun: currentProphecy.lastRun,
                    runs: currentProphecy.runs,
                    outputStyle: currentProphecy.outputStyle,
                    imagePosition: currentProphecy.imagePosition,
                    templateId: currentProphecy.templateId,
                    templateCreator: currentProphecy.templateCreator,
                    isFromSystemTemplate: currentProphecy.isFromSystemTemplate
                )
                prophecyManager.prophecies[index] = updatedProphecy
            }
            
            isEditingDescription = false
            descriptionFieldFocused = false
        } catch {
            print("[ProphecyDetail] Failed to update prophecy description: \(error)")
            nameDescriptionUpdateError = error.localizedDescription
            // Keep editing mode open on error so user can retry
        }
        
        isUpdatingNameDescription = false
    }
    
    // MARK: - Header Card
    
    private var headerCard: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                ZStack {
                    Circle()
                        .fill(PSColors.primary.opacity(0.15))
                        .frame(width: 48, height: 48)
                    
                    Text(prophecy.icon)
                        .font(.system(size: 24))
                }
                
                VStack(alignment: .leading, spacing: 4) {
                    if isEditingTitle {
                        TextField("Prophecy name", text: $editingName)
                            .textFieldStyle(.plain)
                            .font(PSTypography.title2)
                            .foregroundColor(PSColors.textPrimary)
                            .focused($titleFieldFocused)
                            .onSubmit {
                                titleFieldFocused = false
                                Task {
                                    await saveProphecyName()
                                }
                            }
                            .onAppear {
                                editingName = prophecy.name
                                titleFieldFocused = true
                            }
                            .onChange(of: titleFieldFocused) { oldValue, newValue in
                                if !newValue && oldValue {
                                    // Focus lost - save
                                    Task {
                                        await saveProphecyName()
                                    }
                                }
                            }
                    } else {
                        Button(action: {
                            isEditingTitle = true
                            editingName = prophecy.name
                        }) {
                            HStack(spacing: 6) {
                                Text(prophecy.name)
                                    .font(PSTypography.title2)
                                    .foregroundColor(PSColors.textPrimary)
                                Image(systemName: "pencil")
                                    .font(.system(size: 14))
                                    .foregroundColor(PSColors.textTertiary)
                            }
                        }
                        .buttonStyle(.plain)
                    }
                    
                    StatusBadge(status: isPaused ? .paused : prophecy.status)
                }
                
                Spacer()
            }
            
            if isEditingDescription {
                TextField("Description", text: $editingDescription, axis: .vertical)
                    .textFieldStyle(.plain)
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textPrimary)
                    .lineLimit(3...6)
                    .focused($descriptionFieldFocused)
                    .onSubmit {
                        descriptionFieldFocused = false
                        Task {
                            await saveProphecyDescription()
                        }
                    }
                    .onAppear {
                        editingDescription = prophecy.description
                        descriptionFieldFocused = true
                    }
                    .onChange(of: descriptionFieldFocused) { oldValue, newValue in
                        if !newValue && oldValue {
                            // Focus lost - save
                            Task {
                                await saveProphecyDescription()
                            }
                        }
                    }
            } else {
                Button(action: {
                    isEditingDescription = true
                    editingDescription = prophecy.description
                }) {
                    HStack(alignment: .top, spacing: 6) {
                        Text(prophecy.description)
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textSecondary)
                            .multilineTextAlignment(.leading)
                        Image(systemName: "pencil")
                            .font(.system(size: 12))
                            .foregroundColor(PSColors.textTertiary)
                            .padding(.top, 2)
                    }
                }
                .buttonStyle(.plain)
            }
            
            // Template creator info
            if let templateId = prophecy.templateId {
                templateCreatorView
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
    
    // MARK: - Template Creator View
    
    @State private var showingUserProfile = false
    @State private var profileError: String?
    @State private var selectedUserId: String?
    @State private var selectedDisplayName: String?
    
    private var templateCreatorView: some View {
        HStack(spacing: 8) {
            Image(systemName: "sparkles")
                .font(.system(size: 14))
                .foregroundColor(PSColors.textTertiary)
            
            if let isSystem = prophecy.isFromSystemTemplate, isSystem {
                // System template (The Prophet)
                Text("Template by The Prophet")
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textSecondary)
            } else if let creator = prophecy.templateCreator {
                // User-created template - make it tappable
                Button(action: {
                    selectedUserId = creator.id
                    selectedDisplayName = creator.name
                    showingUserProfile = true
                }) {
                    Text("Template by \(creator.name)")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.primary)
                }
                .buttonStyle(.plain)
            } else {
                // Fallback (shouldn't happen, but handle gracefully)
                Text("Template")
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textSecondary)
            }
        }
        .sheet(isPresented: $showingUserProfile) {
            if let userId = selectedUserId {
                UserProfileView(userId: userId, displayName: selectedDisplayName)
                    .environmentObject(appState)
                    .onAppear {
                        // Reset error when sheet appears
                        profileError = nil
                    }
            }
        }
        .alert("Profile Unavailable", isPresented: .constant(profileError != nil)) {
            Button("OK") {
                profileError = nil
            }
        } message: {
            Text(profileError ?? "This profile is private and you're not following this user.")
        }
    }
    
    // MARK: - Schedule Card
    
    private var scheduleCard: some View {
        HStack {
            Image(systemName: "clock.fill")
                .font(.system(size: 20))
                .foregroundColor(PSColors.primary)
            
            VStack(alignment: .leading, spacing: 4) {
                Text("Schedule")
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textSecondary)
                
                Text(prophecy.schedule ?? "On demand")
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textPrimary)
            }
            
            Spacer()
            
            if let lastRun = prophecy.lastRun {
                VStack(alignment: .trailing, spacing: 4) {
                    Text("Last run")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textSecondary)
                    
                    Text(lastRun.timeAgoDisplay)
                        .font(PSTypography.body)
                        .foregroundColor(PSColors.textPrimary)
                }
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
    
    // MARK: - Recent Runs
    
    private var recentRunsSection: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                Text("Past Results")
                    .font(PSTypography.title3)
                    .foregroundColor(PSColors.textPrimary)
                
                Spacer()
                
                if prophecy.runs.count > 3 {
                    Text("\(prophecy.runs.count) total")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textTertiary)
                }
            }
            
            if isLoadingRuns && prophecy.runs.isEmpty {
                HStack(spacing: 12) {
                    ProgressView()
                        .tint(PSColors.primary)
                    Text("Loading results...")
                        .font(PSTypography.body)
                        .foregroundColor(PSColors.textSecondary)
                }
                .frame(maxWidth: .infinity)
                .padding()
                .background(PSColors.cardBackground)
                .cornerRadius(12)
            } else if prophecy.runs.isEmpty {
                VStack(spacing: 8) {
                    Image(systemName: "clock.arrow.circlepath")
                        .font(.system(size: 32))
                        .foregroundColor(PSColors.textTertiary)
                    Text("No results yet")
                        .font(PSTypography.bodyBold)
                        .foregroundColor(PSColors.textSecondary)
                    Text("Run this prophecy to see results here")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textTertiary)
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 24)
                .background(PSColors.cardBackground)
                .cornerRadius(12)
            } else {
                // Show latest result prominently (tappable)
                if let latestRun = prophecy.runs.first {
                    Button(action: { selectedRun = latestRun }) {
                        RunResultCard(run: latestRun, prophecyName: prophecy.name, prophecyIcon: prophecy.icon, outputStyle: prophecy.outputStyle, imagePosition: prophecy.imagePosition, isLatest: true)
                    }
                    .buttonStyle(.plain)
                }
                
                // Show next 2 in compact format
                let olderRuns = Array(prophecy.runs.dropFirst().prefix(2))
                if !olderRuns.isEmpty {
                    VStack(spacing: 8) {
                        ForEach(olderRuns) { run in
                            Button(action: { selectedRun = run }) {
                                CompactRunCard(run: run, prophecyName: prophecy.name, prophecyIcon: prophecy.icon, outputStyle: prophecy.outputStyle, imagePosition: prophecy.imagePosition)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                
                // "View all" button if more than 3
                if prophecy.runs.count > 3 {
                    Button(action: { showingAllResults = true }) {
                        HStack {
                            Text("View all \(prophecy.runs.count) results")
                                .font(PSTypography.bodyBold)
                            Image(systemName: "chevron.right")
                                .font(.system(size: 12, weight: .semibold))
                        }
                        .foregroundColor(PSColors.primary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 14)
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
    }
    
    // MARK: - Run Button Section
    
    private var runButtonSection: some View {
        VStack(spacing: 12) {
            // Run Now Button (Primary Action)
            Button(action: runNow) {
                HStack(spacing: 8) {
                    if isRunning {
                        ProgressView()
                            .progressViewStyle(CircularProgressViewStyle(tint: PSColors.background))
                            .scaleEffect(0.8)
                    } else {
                        Image(systemName: runResultIcon)
                    }
                    Text(runButtonText)
                }
                .font(PSTypography.button)
                .foregroundColor(PSColors.onPrimary)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
                .background(runButtonColor)
                .cornerRadius(12)
            }
            .disabled(isRunning)
            
            // Result feedback message
            if case .error(let message) = runResult {
                HStack(spacing: 6) {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .font(.system(size: 12))
                    Text(message)
                        .font(PSTypography.caption)
                }
                .foregroundColor(PSColors.error)
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .frame(maxWidth: .infinity)
                .background(PSColors.errorBackground)
                .cornerRadius(8)
            }
        }
    }
    
    // MARK: - Actions
    
    private var actionsSection: some View {
        VStack(spacing: 12) {
            // Pause/Resume Toggle
            Button(action: {
                Task {
                    await togglePauseResume()
                }
            }) {
                HStack {
                    if isUpdatingStatus {
                        ProgressView()
                            .tint(PSColors.textPrimary)
                            .scaleEffect(0.8)
                    } else {
                        Image(systemName: isPaused ? "play.fill" : "pause.fill")
                    }
                    Text(isPaused ? "Resume Prophecy" : "Pause Prophecy")
                }
                .font(PSTypography.button)
                .foregroundColor(PSColors.textPrimary)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
                .background(PSColors.cardBackground)
                .cornerRadius(12)
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke(PSColors.cardBorder, lineWidth: 1)
                )
            }
            .disabled(isUpdatingStatus)
            
            // Visibility Picker
            Button(action: { showingVisibilityPicker = true }) {
                ZStack {
                    HStack {
                        if isUpdatingVisibility {
                            ProgressView()
                                .tint(PSColors.textPrimary)
                                .scaleEffect(0.8)
                        } else {
                            Image(systemName: prophecy.visibility.icon)
                        }
                        Spacer()
                        Image(systemName: "chevron.right")
                            .font(.system(size: 12))
                            .foregroundColor(PSColors.textTertiary)
                    }
                    Text("Visibility: \(prophecy.visibility.displayText)")
                }
                .font(PSTypography.button)
                .foregroundColor(PSColors.textPrimary)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
                .padding(.horizontal, 16)
                .background(PSColors.cardBackground)
                .cornerRadius(12)
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke(PSColors.cardBorder, lineWidth: 1)
                )
            }
            .disabled(isUpdatingVisibility)
            
            // Output Style Picker
            Button(action: { showingOutputStylePicker = true }) {
                ZStack {
                    HStack {
                        if isUpdatingOutputStyle {
                            ProgressView()
                                .tint(PSColors.textPrimary)
                                .scaleEffect(0.8)
                        } else {
                            Image(systemName: prophecy.outputStyle.icon)
                        }
                        Spacer()
                        Image(systemName: "chevron.right")
                            .font(.system(size: 12))
                            .foregroundColor(PSColors.textTertiary)
                    }
                    Text("Output Style: \(prophecy.outputStyle.displayName)")
                }
                .font(PSTypography.button)
                .foregroundColor(PSColors.textPrimary)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
                .padding(.horizontal, 16)
                .background(PSColors.cardBackground)
                .cornerRadius(12)
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke(PSColors.cardBorder, lineWidth: 1)
                )
            }
            .disabled(isUpdatingOutputStyle)
            
            // Widget Visibility Toggle
            HStack {
                Text("Show in Widget")
                    .font(PSTypography.bodyBold)
                    .foregroundColor(PSColors.textPrimary)
                
                Spacer()
                
                Toggle("", isOn: $isVisibleInWidget)
                    .tint(PSColors.primary)
                    .onChange(of: isVisibleInWidget) { oldValue, newValue in
                        let prophecyId = prophecy.id
                        WidgetDataManager.shared.setProphecyVisibleInWidget(
                            prophecyId: prophecyId,
                            visible: newValue
                        )
                        // Refresh prophecies to update widget cache with new filter
                        Task {
                            await prophecyManager.refresh()
                            // Reload widget timeline to reflect changes immediately
                            WidgetCenter.shared.reloadTimelines(ofKind: "ProphecyWidget")
                        }
                    }
            }
            .padding()
            .background(PSColors.cardBackground)
            .cornerRadius(12)
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(PSColors.cardBorder, lineWidth: 1)
            )
            
            // Rate This Template (only show if prophecy was created from a template)
            // Ratings are for the template, not the prophecy instance itself
            if templateId != nil {
                Button(action: { showingRatingSheet = true }) {
                    HStack {
                        if isLoadingRatingInfo {
                            ProgressView()
                                .tint(PSColors.textPrimary)
                                .scaleEffect(0.8)
                        } else {
                            Image(systemName: currentUserRating != nil ? "star.fill" : "star")
                                .foregroundColor(currentUserRating != nil ? .yellow : PSColors.textPrimary)
                        }
                        Text(currentUserRating != nil ? "Update Template Rating" : "Rate This Template")
                        if let rating = currentUserRating {
                            Text("(\(String(format: "%.1f", rating)))")
                                .foregroundColor(PSColors.textSecondary)
                        }
                    }
                    .font(PSTypography.button)
                    .foregroundColor(PSColors.textPrimary)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 14)
                    .background(PSColors.cardBackground)
                    .cornerRadius(12)
                    .overlay(
                        RoundedRectangle(cornerRadius: 12)
                            .stroke(currentUserRating != nil ? Color.yellow.opacity(0.5) : PSColors.cardBorder, lineWidth: 1)
                    )
                }
                .disabled(isLoadingRatingInfo)
            }
            
            // Edit Button - opens edit flow based on how prophecy was created
            Button(action: {
                Task {
                    await handleEditButtonTap()
                }
            }) {
                HStack {
                    Image(systemName: "pencil")
                    Text("Edit Prophecy")
                }
                .font(PSTypography.button)
                .foregroundColor(PSColors.textPrimary)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
                .background(PSColors.cardBackground)
                .cornerRadius(12)
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke(PSColors.cardBorder, lineWidth: 1)
                )
            }
            
            // Advanced Edit (Desktop) - for complex automations
            if prophecy.createdOnDesktop {
                Button(action: { showingDesktopPrompt = true }) {
                    HStack {
                        Image(systemName: "desktopcomputer")
                        Text("Advanced Edit on Desktop")
                    }
                    .font(PSTypography.button)
                    .foregroundColor(PSColors.textSecondary)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 14)
                    .background(PSColors.cardBackground)
                    .cornerRadius(12)
                    .overlay(
                        RoundedRectangle(cornerRadius: 12)
                            .stroke(PSColors.cardBorder, lineWidth: 1)
                    )
                }
            }
            
            // Convert to Template Button
            Button(action: {
                Task {
                    await convertToTemplate()
                }
            }) {
                HStack {
                    if isConvertingToTemplate {
                        ProgressView()
                            .tint(PSColors.textPrimary)
                            .scaleEffect(0.8)
                    } else {
                        Image(systemName: "doc.on.doc")
                    }
                    Text(isConvertingToTemplate ? "Converting..." : "Save as Template")
                }
                .font(PSTypography.button)
                .foregroundColor(PSColors.textPrimary)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
                .background(PSColors.cardBackground)
                .cornerRadius(12)
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke(PSColors.cardBorder, lineWidth: 1)
                )
            }
            .disabled(isConvertingToTemplate)
            
            // Delete Button
            Button(action: { showingDeleteConfirmation = true }) {
                HStack {
                    if isDeleting {
                        ProgressView()
                            .tint(PSColors.error)
                    } else {
                        Image(systemName: "trash")
                    }
                    Text(isDeleting ? "Deleting..." : "Delete Prophecy")
                }
                .font(PSTypography.button)
                .foregroundColor(PSColors.error)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
                .background(PSColors.errorBackground)
                .cornerRadius(12)
            }
            .disabled(isDeleting)
        }
    }
    
    // MARK: - Edit Prophecy
    
    private func handleEditButtonTap() async {
        guard let accessToken = keychain.accessToken else { return }
        
        do {
            // Fetch edit details to determine which flow to use
            let details = try await api.getProphecyEditDetails(prophecyId: prophecy.id, accessToken: accessToken)
            
            // If prophecy has a templateId, use the template-based edit flow
            // Otherwise, use the agent chat flow (for agent-created prophecies)
            if details.templateId != nil {
                // Template-based prophecy - use existing form-based edit flow
                showingEditSheet = true
            } else {
                // Agent-created prophecy - use agent chat flow
                showingAgentEditSheet = true
            }
        } catch {
            print("[ProphecyDetail] Failed to fetch edit details: \(error)")
            // Fallback to template flow if we can't determine
            showingEditSheet = true
        }
    }
    
    // MARK: - Delete Prophecy
    
    private func deleteProphecy() async {
        guard let accessToken = keychain.accessToken else {
            deleteError = "Not authenticated"
            return
        }
        
        isDeleting = true
        
        do {
            let result = try await api.deleteProphecy(id: prophecy.id, accessToken: accessToken)
            if result.success {
                // Refresh the prophecy list
                await prophecyManager.fetchProphecies()
                
                // Go back to home screen
                dismiss()
                
                // Ensure we're on the home tab
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) {
                    appState.selectedTab = .home
                }
            } else {
                deleteError = result.message
            }
        } catch {
            deleteError = "Failed to delete: \(error.localizedDescription)"
        }
        
        isDeleting = false
    }
    
    // MARK: - Convert to Template
    
    private func convertToTemplate() async {
        guard let accessToken = keychain.accessToken else {
            convertToTemplateError = "Not authenticated"
            return
        }
        
        isConvertingToTemplate = true
        convertToTemplateError = nil
        
        do {
            let result = try await api.convertProphecyToTemplate(prophecyId: prophecy.id, accessToken: accessToken)
            
            if result.success {
                if result.alreadyExists == true {
                    convertToTemplateSuccessMessage = "Template already exists for this prophecy"
                } else if let template = result.template {
                    convertToTemplateSuccessMessage = "Prophecy converted to template! You can find it in the Templates page."
                } else {
                    convertToTemplateSuccessMessage = "Template created successfully"
                }
                showingConvertToTemplateSuccess = true
            } else {
                convertToTemplateError = result.message
            }
        } catch {
            convertToTemplateError = "Failed to convert: \(error.localizedDescription)"
        }
        
        isConvertingToTemplate = false
    }
    
    // MARK: - Pause/Resume Prophecy
    
    private func togglePauseResume() async {
        guard let accessToken = keychain.accessToken else {
            statusUpdateError = "Not authenticated"
            return
        }
        
        isUpdatingStatus = true
        statusUpdateError = nil
        
        // Determine new status
        let newStatus = isPaused ? "active" : "paused"
        
        do {
            let response = try await api.updateProphecyStatus(id: prophecy.id, status: newStatus, accessToken: accessToken)
            
            // Update local state
            await MainActor.run {
                isPaused = (response.status == "paused")
            }
            
            // Refresh the prophecy to get updated status
            await prophecyManager.fetchProphecyDetail(id: prophecy.id)
            await prophecyManager.fetchProphecies()
        } catch {
            await MainActor.run {
                statusUpdateError = "Failed to update status: \(error.localizedDescription)"
            }
        }
        
        isUpdatingStatus = false
    }
    
    // MARK: - Run Now Helpers
    
    private var runResultIcon: String {
        switch runResult {
        case .idle: return "play.fill"
        case .success: return "checkmark.circle.fill"
        case .error: return "exclamationmark.triangle.fill"
        }
    }
    
    private var runButtonText: String {
        if isRunning {
            return "Running..."
        }
        switch runResult {
        case .idle: return "Run Now"
        case .success: return "Run Complete!"
        case .error: return "Try Again"
        }
    }
    
    private var runButtonColor: Color {
        switch runResult {
        case .idle: return PSColors.primary
        case .success: return PSColors.primary
        case .error: return PSColors.error
        }
    }
    
    private func runNow() {
        Task {
            isRunning = true
            runResult = .idle
            
            do {
                guard let accessToken = keychain.accessToken else {
                    runResult = .error(message: "Not authenticated")
                    isRunning = false
                    return
                }
                
                let response = try await APIClient.shared.executeProphecy(
                    prophecyId: prophecy.id,
                    accessToken: accessToken
                )
                
                if response.success, let runId = response.runId {
                    runResult = .success(runId: runId)
                    // Refresh the prophecy to get the new run
                    _ = await prophecyManager.fetchProphecyDetail(id: prophecy.id)
                    
                    // Reset to idle after a delay
                    try? await Task.sleep(nanoseconds: 3_000_000_000) // 3 seconds
                    runResult = .idle
                } else {
                    runResult = .error(message: response.error ?? "Unknown error")
                }
            } catch {
                runResult = .error(message: error.localizedDescription)
            }
            
            isRunning = false
        }
    }
    
    // MARK: - View Modifiers to Help Compiler
    
    private struct AlertModifiers: ViewModifier {
        @Binding var showingDeleteConfirmation: Bool
        @Binding var deleteError: String?
        @Binding var outputStyleUpdateError: String?
        @Binding var nameDescriptionUpdateError: String?
        @Binding var statusUpdateError: String?
        @Binding var convertToTemplateError: String?
        @Binding var showingConvertToTemplateSuccess: Bool
        @Binding var convertToTemplateSuccessMessage: String?
        let onDelete: () -> Void
        
        func body(content: Content) -> some View {
            content
                .alert("Delete Prophecy?", isPresented: $showingDeleteConfirmation) {
                    Button("Cancel", role: .cancel) {}
                    Button("Delete", role: .destructive, action: onDelete)
                } message: {
                    Text("This prophecy will be moved to trash for 30 days before being permanently deleted.")
                }
                .alert("Delete Failed", isPresented: .constant(deleteError != nil)) {
                    Button("OK") { deleteError = nil }
                } message: {
                    Text(deleteError ?? "Unknown error")
                }
                .alert("Update Failed", isPresented: .constant(outputStyleUpdateError != nil)) {
                    Button("OK") { outputStyleUpdateError = nil }
                } message: {
                    Text(outputStyleUpdateError ?? "Failed to update output style")
                }
                .alert("Update Failed", isPresented: .constant(nameDescriptionUpdateError != nil)) {
                    Button("OK") { nameDescriptionUpdateError = nil }
                } message: {
                    Text(nameDescriptionUpdateError ?? "Failed to update prophecy name")
                }
                .alert("Update Failed", isPresented: .constant(statusUpdateError != nil)) {
                    Button("OK") { statusUpdateError = nil }
                } message: {
                    Text(statusUpdateError ?? "Failed to update prophecy status")
                }
                .alert("Convert to Template Failed", isPresented: .constant(convertToTemplateError != nil)) {
                    Button("OK") { convertToTemplateError = nil }
                } message: {
                    Text(convertToTemplateError ?? "Failed to convert prophecy to template")
                }
                .alert("Template Created", isPresented: $showingConvertToTemplateSuccess) {
                    Button("OK") { 
                        showingConvertToTemplateSuccess = false
                        convertToTemplateSuccessMessage = nil
                    }
                } message: {
                    Text(convertToTemplateSuccessMessage ?? "Template created successfully")
                }
        }
    }
    
    private struct SheetModifiers: ViewModifier {
        @Binding var showingDesktopPrompt: Bool
        @Binding var showingEditSheet: Bool
        @Binding var showingAgentEditSheet: Bool
        @Binding var showingAllResults: Bool
        @Binding var showingShareSheet: Bool
        @Binding var showingRatingSheet: Bool
        @Binding var showingVisibilityPicker: Bool
        @Binding var showingOutputStylePicker: Bool
        @Binding var showingOutputMapper: Bool
        @Binding var selectedRun: ProphecyRun?
        @Binding var displayMapping: APIClient.DisplayMapping?
        @Binding var discoveredFields: [APIClient.DiscoveredField]
        @Binding var isLoadingFields: Bool
        let prophecy: Prophecy
        let templateId: String?
        let currentUserRating: Double?
        let currentUserReview: String?
        let appState: AppState
        let onUpdateVisibility: (ProphecyVisibility) -> Void
        let onUpdateOutputStyle: (OutputStyle) -> Void
        let onSaveDisplayMapping: (APIClient.DisplayMapping) -> Void
        let onSubmitRating: (Double, String?) -> Void
        let onDismissOutputMapper: () -> Void
        let onLoadFieldsFromRun: () async -> Void
        
        func body(content: Content) -> some View {
            content
                .sheet(isPresented: $showingDesktopPrompt) {
                    EditOnDesktopView()
                }
                .sheet(isPresented: $showingEditSheet) {
                    EditProphecyFlowView(prophecy: prophecy)
                        .environmentObject(appState)
                }
                .sheet(isPresented: $showingAgentEditSheet) {
                    AgentChatView(
                        initialPrompt: nil,
                        prophecyId: prophecy.id,
                        prophecyName: prophecy.name
                    )
                    .environmentObject(appState)
                }
                .sheet(isPresented: $showingAllResults) {
                    AllResultsView(prophecy: prophecy, selectedRun: $selectedRun)
                }
                .sheet(item: $selectedRun) { run in
                    RunDetailView(run: run, prophecyId: prophecy.id, prophecyName: prophecy.name, outputStyle: prophecy.outputStyle, prophecyIcon: prophecy.icon)
                        .environmentObject(appState)
                }
                .sheet(isPresented: $showingShareSheet) {
                    ShareProphecyView(prophecy: prophecy)
                }
                .sheet(isPresented: $showingRatingSheet) {
                    RateProphecySheet(
                        prophecyName: prophecy.name,
                        templateId: templateId,
                        currentRating: currentUserRating,
                        currentReview: currentUserReview,
                        onSubmit: onSubmitRating,
                        onDismiss: { showingRatingSheet = false }
                    )
                }
                .sheet(isPresented: $showingVisibilityPicker) {
                    VisibilityPickerSheet(
                        currentVisibility: prophecy.visibility,
                        onSelect: onUpdateVisibility,
                        onDismiss: { showingVisibilityPicker = false }
                    )
                }
                .sheet(isPresented: $showingOutputStylePicker) {
                    OutputStylePickerSheet(
                        currentOutputStyle: prophecy.outputStyle,
                        onSelect: onUpdateOutputStyle,
                        onDismiss: { showingOutputStylePicker = false }
                    )
                }
                .sheet(isPresented: $showingOutputMapper) {
                    NavigationView {
                        if let mapping = displayMapping {
                            SimpleMappingEditor(
                                mapping: Binding(
                                    get: { mapping },
                                    set: { displayMapping = $0 }
                                ),
                                fields: discoveredFields
                            )
                            .navigationTitle("Configure Output")
                            .navigationBarTitleDisplayMode(.inline)
                            .toolbar {
                                ToolbarItem(placement: .navigationBarLeading) {
                                    Button("Cancel", action: onDismissOutputMapper)
                                }
                                ToolbarItem(placement: .navigationBarTrailing) {
                                    Button("Save") {
                                        if let mapping = displayMapping {
                                            Task {
                                                await onSaveDisplayMapping(mapping)
                                            }
                                        }
                                    }
                                }
                            }
                        } else {
                            VStack(spacing: 16) {
                                if isLoadingFields {
                                    ProgressView()
                                    Text("Loading fields...")
                                        .font(.subheadline)
                                        .foregroundColor(.secondary)
                                } else {
                                    Image(systemName: "exclamationmark.triangle")
                                        .font(.system(size: 48))
                                        .foregroundColor(.orange)
                                    Text("No Fields Available")
                                        .font(.headline)
                                    Text("Run your prophecy first to discover available fields.")
                                        .font(.subheadline)
                                        .foregroundColor(.secondary)
                                        .multilineTextAlignment(.center)
                                        .padding(.horizontal)
                                    
                                    Button("Retry") {
                                        Task {
                                            await onLoadFieldsFromRun()
                                        }
                                    }
                                    .buttonStyle(.borderedProminent)
                                }
                            }
                            .padding()
                            .navigationTitle("Configure Output")
                            .navigationBarTitleDisplayMode(.inline)
                            .toolbar {
                                ToolbarItem(placement: .navigationBarLeading) {
                                    Button("Cancel", action: onDismissOutputMapper)
                                }
                            }
                        }
                    }
                }
        }
    }
    
    private struct LifecycleModifiers: ViewModifier {
        let prophecyManager: ProphecyManager
        let initialProphecyId: String
        @Binding var isLoadingRuns: Bool
        @Binding var isPaused: Bool
        let prophecyStatus: ProphecyStatus
        let onFetchEditDetails: () async -> Void
        let onStatusChange: (ProphecyStatus) -> Void
        
        func body(content: Content) -> some View {
            content
                .task {
                    // Fetch runs from backend when view appears
                    isLoadingRuns = true
                    _ = await prophecyManager.fetchProphecyDetail(id: initialProphecyId)
                    isLoadingRuns = false
                    
                    // Initialize pause state from prophecy status
                    isPaused = prophecyStatus == .paused
                    
                    // Fetch template info for rating
                    await onFetchEditDetails()
                }
                .onChange(of: prophecyStatus) { _, newStatus in
                    // Sync pause state when prophecy status changes
                    isPaused = newStatus == .paused
                    onStatusChange(newStatus)
                }
        }
    }
}

// MARK: - Run Result Card (Featured)

struct RunResultCard: View {
    let run: ProphecyRun
    let prophecyName: String
    let prophecyIcon: String
    let outputStyle: OutputStyle
    var imagePosition: String = "top"
    var isLatest: Bool = false
    @State private var showingShareSheet = false
    @State private var shareCardImage: UIImage?
    @State private var isGeneratingShareImage = false
    @State private var currentCarouselIndex = 0 // Track carousel index for sharing
    
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            // Header with status and time
            HStack {
                ZStack {
                    Circle()
                        .fill(run.status == .success ? PSColors.primary.opacity(0.15) : PSColors.error.opacity(0.15))
                        .frame(width: 32, height: 32)
                    
                    Image(systemName: run.status == .success ? "checkmark" : "xmark")
                        .font(.system(size: 14, weight: .bold))
                        .foregroundColor(run.status == .success ? PSColors.primary : PSColors.error)
                }
                
                VStack(alignment: .leading, spacing: 2) {
                    Text(run.status == .success ? "Completed" : "Failed")
                        .font(PSTypography.captionBold)
                        .foregroundColor(run.status == .success ? PSColors.primary : PSColors.error)
                    Text(run.timestamp.timeAgoDisplay)
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textTertiary)
                }
                
                Spacer()
                
                if isLatest {
                    Text("Latest")
                        .font(PSTypography.captionBold)
                        .foregroundColor(PSColors.primary)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 4)
                        .background(PSColors.primary.opacity(0.15))
                        .cornerRadius(6)
                }
            }
            
            // Main content area - use OutputStyleView to respect prophecy's outputStyle setting
            OutputStyleView(run: run, outputStyle: outputStyle, prophecyIcon: prophecyIcon, currentCarouselIndex: $currentCarouselIndex)
            
            // Footer row
            HStack {
                // Delivery indicator
                if let delivery = run.deliveredTo {
                    HStack(spacing: 4) {
                        Image(systemName: deliveryIcon(for: delivery))
                            .font(.system(size: 10))
                        Text("Sent to \(delivery)")
                            .font(PSTypography.caption)
                    }
                    .foregroundColor(PSColors.textTertiary)
                }
                
                Spacer()
                
                // Share button
                Button(action: {
                    prepareShare()
                }) {
                    if isGeneratingShareImage {
                        ProgressView()
                            .progressViewStyle(CircularProgressViewStyle(tint: PSColors.primary))
                            .scaleEffect(0.7)
                            .frame(width: 24, height: 24)
                    } else {
                        Image(systemName: "square.and.arrow.up")
                            .font(.system(size: 12, weight: .medium))
                            .foregroundColor(PSColors.primary)
                            .padding(6)
                    }
                }
                .disabled(isGeneratingShareImage)
                
                // Tap to view hint
                HStack(spacing: 4) {
                    Text("View details")
                        .font(PSTypography.caption)
                    Image(systemName: "chevron.right")
                        .font(.system(size: 10, weight: .medium))
                }
                .foregroundColor(PSColors.primary.opacity(0.7))
            }
        }
        .padding()
        .background(PSColors.cardBackground)
        .cornerRadius(16)
        .overlay(
            RoundedRectangle(cornerRadius: 16)
                .stroke(PSColors.cardBorder, lineWidth: 1)
        )
        .sheet(isPresented: $showingShareSheet) {
            RunShareSheet(run: run, prophecyName: prophecyName, prophecyIcon: prophecyIcon, cardImage: shareCardImage, outputStyle: outputStyle, selectedCarouselIndex: currentCarouselIndex)
        }
    }
    
    private func prepareShare() {
        // Reset previous image
        shareCardImage = nil
        isGeneratingShareImage = true
        
        Task {
            // Pre-load images for sharing
            var preloadedImages: [UIImage] = []
            
            // For carousel/grid: ONLY use item images (order matters for index matching)
            if (outputStyle == .carousel || outputStyle == .grid), let items = run.items, !items.isEmpty {
                let itemImageUrls = items.compactMap { $0.image }
                if !itemImageUrls.isEmpty {
                    preloadedImages = await ImagePreloader.loadImages(from: itemImageUrls)
                }
            }
            // For other styles: use run.images
            else if let imageUrls = run.images, !imageUrls.isEmpty {
                preloadedImages = await ImagePreloader.loadImages(from: imageUrls)
            }
            
            // Generate image on main thread
            await MainActor.run {
                let cardView = ShareableRunCardView(
                    run: run,
                    prophecyName: prophecyName,
                    prophecyIcon: prophecyIcon,
                    outputStyle: outputStyle,
                    selectedCarouselIndex: currentCarouselIndex,
                    preloadedImages: preloadedImages,
                    imagePosition: imagePosition
                )
                
                // Generate image
                let generatedImage = cardView.renderToImage()
                
                // Update state and show share sheet
                shareCardImage = generatedImage
                isGeneratingShareImage = false
                showingShareSheet = true
            }
        }
    }
    
    private func deliveryIcon(for delivery: String) -> String {
        switch delivery.lowercased() {
        case "email": return "envelope.fill"
        case "sms", "text": return "message.fill"
        case "slack": return "number.square.fill"
        case "push": return "bell.fill"
        default: return "paperplane.fill"
        }
    }
    
    /// Check if two text strings are similar (to avoid showing duplicate content)
    private func isSimilarText(_ text1: String, _ text2: String?) -> Bool {
        guard let text2 = text2 else { return false }
        
        let clean1 = text1.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let clean2 = text2.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        
        // Exact match
        if clean1 == clean2 { return true }
        
        // One starts with the other (truncated version)
        if clean1.hasPrefix(clean2) || clean2.hasPrefix(clean1) { return true }
        
        // One contains the other completely
        if clean1.contains(clean2) || clean2.contains(clean1) { return true }
        
        return false
    }
}

// MARK: - Compact Run Card (for older results)

struct CompactRunCard: View {
    let run: ProphecyRun
    let prophecyName: String
    let prophecyIcon: String
    let outputStyle: OutputStyle
    var imagePosition: String = "top"
    @State private var showingShareSheet = false
    @State private var shareCardImage: UIImage?
    @State private var isGeneratingShareImage = false
    @State private var currentCarouselIndex = 0 // Track carousel index for sharing (defaults to 0 for compact cards)
    
    var body: some View {
        HStack(spacing: 12) {
            // Status indicator
            ZStack {
                Circle()
                    .fill(run.status == .success ? PSColors.primary.opacity(0.15) : PSColors.error.opacity(0.15))
                    .frame(width: 28, height: 28)
                
                Image(systemName: run.status == .success ? "checkmark" : "xmark")
                    .font(.system(size: 11, weight: .bold))
                    .foregroundColor(run.status == .success ? PSColors.primary : PSColors.error)
            }
            
            VStack(alignment: .leading, spacing: 2) {
                // Show meaningful content, not just "Run completed"
                Text(runSummary)
                    .font(PSTypography.subheadline)
                    .foregroundColor(PSColors.textPrimary)
                    .lineLimit(1)
                
                Text(run.timestamp.timeAgoDisplay)
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textTertiary)
            }
            
            Spacer()
            
            // Share button
            Button(action: {
                prepareShare()
            }) {
                if isGeneratingShareImage {
                    ProgressView()
                        .progressViewStyle(CircularProgressViewStyle(tint: PSColors.primary))
                        .scaleEffect(0.7)
                        .frame(width: 24, height: 24)
                } else {
                    Image(systemName: "square.and.arrow.up")
                        .font(.system(size: 12, weight: .medium))
                        .foregroundColor(PSColors.primary)
                        .padding(6)
                }
            }
            .disabled(isGeneratingShareImage)
            
            Image(systemName: "chevron.right")
                .font(.system(size: 12))
                .foregroundColor(PSColors.textTertiary)
        }
        .padding(12)
        .background(PSColors.cardBackground)
        .cornerRadius(12)
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(PSColors.cardBorder, lineWidth: 1)
        )
        .sheet(isPresented: $showingShareSheet) {
            RunShareSheet(run: run, prophecyName: prophecyName, prophecyIcon: prophecyIcon, cardImage: shareCardImage, outputStyle: outputStyle, selectedCarouselIndex: currentCarouselIndex)
        }
    }
    
    private func prepareShare() {
        // Reset previous image
        shareCardImage = nil
        isGeneratingShareImage = true
        
        Task {
            // Pre-load images for sharing
            var preloadedImages: [UIImage] = []
            
            // For carousel/grid: ONLY use item images (order matters for index matching)
            if (outputStyle == .carousel || outputStyle == .grid), let items = run.items, !items.isEmpty {
                let itemImageUrls = items.compactMap { $0.image }
                if !itemImageUrls.isEmpty {
                    preloadedImages = await ImagePreloader.loadImages(from: itemImageUrls)
                }
            }
            // For other styles: use run.images
            else if let imageUrls = run.images, !imageUrls.isEmpty {
                preloadedImages = await ImagePreloader.loadImages(from: imageUrls)
            }
            
            // Generate image on main thread
            await MainActor.run {
                let cardView = ShareableRunCardView(
                    run: run,
                    prophecyName: prophecyName,
                    prophecyIcon: prophecyIcon,
                    outputStyle: outputStyle,
                    selectedCarouselIndex: currentCarouselIndex,
                    preloadedImages: preloadedImages,
                    imagePosition: imagePosition
                )
                
                // Generate image
                let generatedImage = cardView.renderToImage()
                
                // Update state and show share sheet
                shareCardImage = generatedImage
                isGeneratingShareImage = false
                showingShareSheet = true
            }
        }
    }
    
    private var runSummary: String {
        // Prefer headline if it's not generic
        if let headline = run.headline, headline != "Run completed" && !headline.isEmpty {
            return headline
        }
        // Fall back to preview excerpt
        if let preview = run.resultPreview, !preview.isEmpty {
            let trimmed = preview.trimmingCharacters(in: .whitespacesAndNewlines)
            return String(trimmed.prefix(50)) + (trimmed.count > 50 ? "..." : "")
        }
        // Last resort
        return run.status == .success ? "Completed successfully" : "Run failed"
    }
}

// MARK: - Edit on Desktop View

struct EditOnDesktopView: View {
    @Environment(\.dismiss) private var dismiss
    
    var body: some View {
        VStack(spacing: 24) {
            Spacer()
            
            Image(systemName: "desktopcomputer")
                .font(.system(size: 60))
                .foregroundColor(PSColors.primary)
            
            Text("Edit on Desktop")
                .font(PSTypography.title)
                .foregroundColor(PSColors.textPrimary)
            
            Text("This prophecy has advanced logic. To fully customize it, open prophecystack.ai on your computer.")
                .font(PSTypography.body)
                .foregroundColor(PSColors.textSecondary)
                .multilineTextAlignment(.center)
                .padding(.horizontal)
            
            Spacer()
            
            VStack(spacing: 12) {
                Button(action: {
                    // TODO: Open desktop URL
                }) {
                    Text("Open Desktop →")
                        .font(PSTypography.button)
                        .foregroundColor(PSColors.onPrimary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 14)
                        .background(PSColors.primary)
                        .cornerRadius(12)
                }
                
                Button(action: { dismiss() }) {
                    Text("Cancel")
                        .font(PSTypography.button)
                        .foregroundColor(PSColors.textSecondary)
                }
            }
            .padding()
        }
        .background(PSColors.background)
    }
}

// MARK: - All Results View

struct AllResultsView: View {
    let prophecy: Prophecy
    @Binding var selectedRun: ProphecyRun?
    @Environment(\.dismiss) private var dismiss
    
    var body: some View {
        NavigationStack {
            ZStack {
                PSColors.background
                    .ignoresSafeArea()
                
                ScrollView {
                    LazyVStack(spacing: 12) {
                        ForEach(prophecy.runs) { run in
                            Button(action: {
                                dismiss()
                                DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) {
                                    selectedRun = run
                                }
                            }) {
                                AllResultsRowCard(run: run)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .padding()
                }
            }
            .navigationTitle("All Results")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Button("Done") { dismiss() }
                        .foregroundColor(PSColors.primary)
                }
            }
            .toolbarBackground(PSColors.background, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
        }
    }
}

struct AllResultsRowCard: View {
    let run: ProphecyRun
    
    var body: some View {
        HStack(spacing: 12) {
            // Status icon
            ZStack {
                Circle()
                    .fill(run.status == .success ? PSColors.primary.opacity(0.15) : PSColors.error.opacity(0.15))
                    .frame(width: 40, height: 40)
                
                Image(systemName: run.status == .success ? "checkmark" : "xmark")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundColor(run.status == .success ? PSColors.primary : PSColors.error)
            }
            
            VStack(alignment: .leading, spacing: 4) {
                Text(run.headline ?? "Result")
                    .font(PSTypography.bodyBold)
                    .foregroundColor(PSColors.textPrimary)
                    .lineLimit(1)
                
                Text(run.timestamp, style: .date)
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textSecondary)
            }
            
            Spacer()
            
            VStack(alignment: .trailing, spacing: 4) {
                Text(run.timestamp, style: .time)
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textSecondary)
                
                Image(systemName: "chevron.right")
                    .font(.system(size: 12))
                    .foregroundColor(PSColors.textTertiary)
            }
        }
        .padding()
        .background(PSColors.cardBackground)
        .cornerRadius(12)
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(PSColors.cardBorder, lineWidth: 1)
        )
    }
}

// MARK: - Run Detail View

struct RunDetailView: View {
    let run: ProphecyRun
    let prophecyId: String
    var prophecyName: String = ""
    let outputStyle: OutputStyle
    let prophecyIcon: String
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject var appState: AppState
    @State private var showingFullContent = false
    
    // AI Repair state
    @State private var isRepairing = false
    @State private var repairResult: APIClient.RepairResponse?
    @State private var repairError: String?
    @State private var showingDesktopPrompt = false
    @State private var showingFullDiagnosis = false
    @State private var showingFeedback = false
    
    private let api = APIClient.shared
    private let keychain = KeychainHelper.shared
    
    var body: some View {
        NavigationStack {
            ZStack {
                PSColors.background
                    .ignoresSafeArea()
                
                ScrollView {
                    VStack(spacing: 20) {
                        // Status & Time Header
                        HStack {
                            ZStack {
                                Circle()
                                    .fill(run.status == .success ? PSColors.primary.opacity(0.15) : PSColors.error.opacity(0.15))
                                    .frame(width: 48, height: 48)
                                
                                Image(systemName: run.status == .success ? "checkmark" : "xmark")
                                    .font(.system(size: 20, weight: .semibold))
                                    .foregroundColor(run.status == .success ? PSColors.primary : PSColors.error)
                            }
                            
                            VStack(alignment: .leading, spacing: 4) {
                                Text(run.status == .success ? "Successful" : "Failed")
                                    .font(PSTypography.title3)
                                    .foregroundColor(PSColors.textPrimary)
                                
                                Text(run.timestamp, format: .dateTime.weekday(.wide).month().day().hour().minute())
                                    .font(PSTypography.subheadline)
                                    .foregroundColor(PSColors.textSecondary)
                            }
                            
                            Spacer()
                        }
                        .padding()
                        .background(PSColors.cardBackground)
                        .cornerRadius(16)
                        
                        // AI Repair Section (for failed runs)
                        if run.status == .failed {
                            repairSection
                        }
                        
                        // Headline
                        if let headline = run.headline {
                            VStack(alignment: .leading, spacing: 8) {
                                Text("Summary")
                                    .font(PSTypography.caption)
                                    .foregroundColor(PSColors.textTertiary)
                                
                                Text(headline)
                                    .font(PSTypography.title3)
                                    .foregroundColor(PSColors.textPrimary)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding()
                            .background(PSColors.cardBackground)
                            .cornerRadius(16)
                        }
                        
                        // Preview Content - use OutputStyleView to respect prophecy's outputStyle setting
                        VStack(alignment: .leading, spacing: 12) {
                            Text("Result")
                                .font(PSTypography.caption)
                                .foregroundColor(PSColors.textTertiary)
                                .padding(.horizontal)
                            
                            OutputStyleView(run: run, outputStyle: outputStyle, prophecyIcon: prophecyIcon, currentCarouselIndex: nil)
                            
                            // Delivery info
                            if let delivery = run.deliveredTo {
                                HStack(spacing: 8) {
                                    Image(systemName: deliveryIcon(for: delivery))
                                        .font(.system(size: 14))
                                        .foregroundColor(PSColors.textTertiary)
                                    Text("Sent to \(delivery)")
                                        .font(PSTypography.subheadline)
                                        .foregroundColor(PSColors.textSecondary)
                                }
                                .padding(.horizontal)
                                .padding(.top, 8)
                            }
                        }
                        .padding(.vertical)
                        .background(PSColors.cardBackground)
                        .cornerRadius(16)
                        
                        // Full Content (expandable) - always show if available
                        if let fullContent = run.fullContent, !fullContent.isEmpty {
                            VStack(alignment: .leading, spacing: 12) {
                                Button(action: { withAnimation { showingFullContent.toggle() } }) {
                                    HStack {
                                        Text("Full Content")
                                            .font(PSTypography.caption)
                                            .foregroundColor(PSColors.textTertiary)
                                        
                                        Spacer()
                                        
                                        HStack(spacing: 4) {
                                            Text(showingFullContent ? "Collapse" : "Read full")
                                                .font(PSTypography.captionBold)
                                            Image(systemName: showingFullContent ? "chevron.up" : "chevron.down")
                                                .font(.system(size: 10, weight: .semibold))
                                        }
                                        .foregroundColor(PSColors.primary)
                                    }
                                }
                                
                                if showingFullContent {
                                    Divider()
                                        .background(PSColors.cardBorder)
                                    
                                    FormattedContentView(content: fullContent)
                                        .transition(.opacity.combined(with: .move(edge: .top)))
                                }
                            }
                            .padding()
                            .background(PSColors.cardBackground)
                            .cornerRadius(16)
                        }
                        
                        // Delivery info
                        if let delivery = run.deliveredTo {
                            VStack(spacing: 12) {
                                HStack {
                                    ZStack {
                                        Circle()
                                            .fill(PSColors.primary.opacity(0.15))
                                            .frame(width: 40, height: 40)
                                        
                                        Image(systemName: delivery == "email" ? "envelope.fill" : "paperplane.fill")
                                            .font(.system(size: 16))
                                            .foregroundColor(PSColors.primary)
                                    }
                                    
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text("Delivered to \(delivery)")
                                            .font(PSTypography.bodyBold)
                                            .foregroundColor(PSColors.textPrimary)
                                        
                                        if let note = run.deliveryNote {
                                            Text(note)
                                                .font(PSTypography.caption)
                                                .foregroundColor(PSColors.textSecondary)
                                        }
                                    }
                                    
                                    Spacer()
                                    
                                    Image(systemName: "checkmark.circle.fill")
                                        .font(.system(size: 20))
                                        .foregroundColor(PSColors.primary)
                                }
                                
                                // View in email button
                                Button(action: {
                                    // TODO: Deep link to email
                                }) {
                                    HStack {
                                        Image(systemName: "arrow.up.right.square")
                                            .font(.system(size: 14))
                                        Text("View in \(delivery.capitalized)")
                                            .font(PSTypography.buttonSmall)
                                    }
                                    .foregroundColor(PSColors.primary)
                                    .frame(maxWidth: .infinity)
                                    .padding(.vertical, 10)
                                    .background(PSColors.primary.opacity(0.1))
                                    .cornerRadius(10)
                                }
                            }
                            .padding()
                            .background(PSColors.cardBackground)
                            .cornerRadius(16)
                        }
                    }
                    .padding()
                }
            }
            .navigationTitle("Run Details")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Button("Done") { dismiss() }
                        .foregroundColor(PSColors.primary)
                }
            }
            .toolbarBackground(PSColors.background, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .sheet(isPresented: $showingDesktopPrompt) {
                EditOnDesktopView()
            }
            .sheet(isPresented: $showingFeedback) {
                FeedbackView(context: FeedbackContext(
                    prophecyId: prophecyId,
                    prophecyName: prophecyName,
                    runId: run.id,
                    errorMessage: run.status == .failed ? (run.headline ?? "Run failed") : nil,
                    issueType: repairResult?.issueType,
                    diagnosis: repairResult?.fullDiagnosis
                ))
            }
        }
    }
    
    // MARK: - Repair Section
    
    @ViewBuilder
    private var repairSection: some View {
        VStack(spacing: 12) {
            if let result = repairResult {
                // Show simplified repair result
                VStack(alignment: .leading, spacing: 16) {
                    // Header
                    HStack {
                        ZStack {
                            Circle()
                                .fill((result.repaired == true) ? PSColors.primary.opacity(0.15) : PSColors.accent.opacity(0.15))
                                .frame(width: 44, height: 44)
                            
                            Image(systemName: (result.repaired == true) ? "checkmark" : "lightbulb.fill")
                                .font(.system(size: 18, weight: .semibold))
                                .foregroundColor((result.repaired == true) ? PSColors.primary : PSColors.accent)
                        }
                        
                        VStack(alignment: .leading, spacing: 2) {
                            Text((result.repaired == true) ? "Fixed!" : "We Found the Issue")
                                .font(PSTypography.title3)
                                .foregroundColor(PSColors.textPrimary)
                        }
                        
                        Spacer()
                    }
                    
                    // Brief summary (TLDR)
                    if let summary = result.summary {
                        Text(summary)
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textPrimary)
                    }
                    
                    // Suggestion
                    if let suggestion = result.suggestion, result.repaired != true {
                        HStack(alignment: .top, spacing: 10) {
                            Image(systemName: "lightbulb.fill")
                                .font(.system(size: 14))
                                .foregroundColor(PSColors.accent)
                                .padding(.top, 2)
                            Text(suggestion)
                                .font(PSTypography.subheadline)
                                .foregroundColor(PSColors.textSecondary)
                        }
                        .padding(12)
                        .background(PSColors.accent.opacity(0.08))
                        .cornerRadius(12)
                    }
                    
                    // Action buttons (never empty)
                    if let actions = result.nextActions, !actions.isEmpty {
                        VStack(spacing: 8) {
                            ForEach(actions, id: \.id) { action in
                                Button(action: { handleRepairAction(action.id) }) {
                                    HStack(spacing: 8) {
                                        Image(systemName: action.icon)
                                            .font(.system(size: 14))
                                        Text(action.label)
                                            .font(PSTypography.button)
                                        Spacer()
                                        Image(systemName: "chevron.right")
                                            .font(.system(size: 11))
                                            .foregroundColor(PSColors.textTertiary)
                                    }
                                    .foregroundColor(action.primary == true ? PSColors.onPrimary : PSColors.textPrimary)
                                    .padding(.horizontal, 16)
                                    .padding(.vertical, 12)
                                    .background(action.primary == true ? PSColors.primary : PSColors.background)
                                    .cornerRadius(12)
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 12)
                                            .stroke(action.primary == true ? Color.clear : PSColors.cardBorder, lineWidth: 1)
                                    )
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                    
                    // Desktop hint (optional, not blocking)
                    if result.desktopAvailable == true, let hint = result.desktopHint {
                        HStack(spacing: 8) {
                            Image(systemName: "desktopcomputer")
                                .font(.system(size: 12))
                                .foregroundColor(PSColors.textTertiary)
                            Text(hint)
                                .font(PSTypography.caption)
                                .foregroundColor(PSColors.textTertiary)
                        }
                        .padding(.top, 4)
                    }
                    
                    // Show more details (collapsed by default)
                    if result.fullDiagnosis != nil || (result.actionsAttempted?.isEmpty == false) {
                        Button(action: { showingFullDiagnosis.toggle() }) {
                            HStack {
                                Text(showingFullDiagnosis ? "Hide Details" : "Show Details")
                                    .font(PSTypography.caption)
                                Image(systemName: showingFullDiagnosis ? "chevron.up" : "chevron.down")
                                    .font(.system(size: 10))
                            }
                            .foregroundColor(PSColors.textTertiary)
                        }
                        .padding(.top, 4)
                        
                        if showingFullDiagnosis {
                            VStack(alignment: .leading, spacing: 8) {
                                Divider()
                                    .background(PSColors.cardBorder)
                                
                                if let actions = result.actionsAttempted, !actions.isEmpty {
                                    Text("What we tried:")
                                        .font(PSTypography.captionBold)
                                        .foregroundColor(PSColors.textTertiary)
                                    
                                    ForEach(actions, id: \.action) { action in
                                        HStack(spacing: 6) {
                                            Image(systemName: "checkmark.circle.fill")
                                                .font(.system(size: 10))
                                                .foregroundColor(PSColors.primary)
                                            Text(action.action.capitalized)
                                                .font(PSTypography.caption)
                                                .foregroundColor(PSColors.textSecondary)
                                        }
                                    }
                                }
                                
                                if let diagnosis = result.fullDiagnosis {
                                    Text("Full diagnosis:")
                                        .font(PSTypography.captionBold)
                                        .foregroundColor(PSColors.textTertiary)
                                        .padding(.top, 4)
                                    
                                    Text(diagnosis)
                                        .font(PSTypography.caption)
                                        .foregroundColor(PSColors.textTertiary)
                                }
                            }
                            .transition(.opacity.combined(with: .move(edge: .top)))
                        }
                    }
                }
                .padding()
                .background(PSColors.cardBackground)
                .cornerRadius(16)
            } else if let error = repairError {
                // Show error with fallback options
                VStack(alignment: .leading, spacing: 12) {
                    HStack {
                        Image(systemName: "exclamationmark.triangle.fill")
                            .foregroundColor(PSColors.error)
                        Text("Couldn't Analyze")
                            .font(PSTypography.bodyBold)
                            .foregroundColor(PSColors.textPrimary)
                    }
                    
                    Text("Something went wrong, but you still have options:")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textSecondary)
                    
                    // Fallback actions
                    VStack(spacing: 8) {
                        Button(action: { Task { await attemptRepair() } }) {
                            HStack {
                                Image(systemName: "arrow.clockwise")
                                Text("Try Again")
                                Spacer()
                            }
                            .font(PSTypography.button)
                            .foregroundColor(PSColors.onPrimary)
                            .padding(.horizontal, 16)
                            .padding(.vertical, 12)
                            .background(PSColors.primary)
                            .cornerRadius(12)
                        }
                        .buttonStyle(.plain)
                        
                        Button(action: { handleRepairAction("report_issue") }) {
                            HStack {
                                Image(systemName: "exclamationmark.bubble")
                                Text("Report Issue")
                                Spacer()
                            }
                            .font(PSTypography.button)
                            .foregroundColor(PSColors.textPrimary)
                            .padding(.horizontal, 16)
                            .padding(.vertical, 12)
                            .background(PSColors.background)
                            .cornerRadius(12)
                            .overlay(
                                RoundedRectangle(cornerRadius: 12)
                                    .stroke(PSColors.cardBorder, lineWidth: 1)
                            )
                        }
                        .buttonStyle(.plain)
                        
                        Button(action: { handleRepairAction("get_help") }) {
                            HStack {
                                Image(systemName: "questionmark.circle")
                                Text("Get Help")
                                Spacer()
                            }
                            .font(PSTypography.button)
                            .foregroundColor(PSColors.textPrimary)
                            .padding(.horizontal, 16)
                            .padding(.vertical, 12)
                            .background(PSColors.background)
                            .cornerRadius(12)
                            .overlay(
                                RoundedRectangle(cornerRadius: 12)
                                    .stroke(PSColors.cardBorder, lineWidth: 1)
                            )
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding()
                .background(PSColors.cardBackground)
                .cornerRadius(16)
            } else {
                // Show repair button
                Button(action: { Task { await attemptRepair() } }) {
                    HStack(spacing: 12) {
                        if isRepairing {
                            ProgressView()
                                .progressViewStyle(CircularProgressViewStyle(tint: .white))
                                .scaleEffect(0.8)
                        } else {
                            Image(systemName: "wand.and.stars")
                                .font(.system(size: 16))
                        }
                        
                        VStack(alignment: .leading, spacing: 2) {
                            Text(isRepairing ? "The Prophet is analyzing..." : "Repair with AI")
                                .font(PSTypography.bodyBold)
                            
                            if !isRepairing {
                                Text("Let The Prophet diagnose and fix the issue")
                                    .font(PSTypography.caption)
                            }
                        }
                        
                        Spacer()
                        
                        if !isRepairing {
                            Image(systemName: "chevron.right")
                                .font(.system(size: 14))
                        }
                    }
                    .foregroundColor(PSColors.onPrimary)
                    .padding()
                    .background(
                        LinearGradient(
                            colors: [PSColors.accent, PSColors.accent.opacity(0.8)],
                            startPoint: .leading,
                            endPoint: .trailing
                        )
                    )
                    .cornerRadius(16)
                }
                .disabled(isRepairing)
            }
        }
    }
    
    // MARK: - Handle Repair Actions
    
    private func handleRepairAction(_ actionId: String) {
        switch actionId {
        case "run_again", "try_again":
            // Clear result and re-run or retry repair
            repairResult = nil
            repairError = nil
            
        case "pause_prophecy":
            // TODO: Implement pause
            break
            
        case "edit_settings":
            // Dismiss and the parent view can handle editing
            dismiss()
            
        case "check_integrations":
            // Navigate to Settings (Connected Services section)
            dismiss()
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) {
                appState.selectedTab = .settings
            }
            
        case "report_issue":
            // Show feedback form with pre-populated context
            showingFeedback = true
            
        case "get_help":
            // Open help docs
            if let url = URL(string: "https://prophecystack.ai/docs/troubleshooting") {
                UIApplication.shared.open(url)
            }
            
        default:
            break
        }
    }
    
    // MARK: - Repair Action
    
    private func attemptRepair() async {
        guard let accessToken = keychain.accessToken else {
            repairError = "Not authenticated"
            return
        }
        
        isRepairing = true
        repairError = nil
        
        do {
            let result = try await api.repairProphecy(
                prophecyId: prophecyId,
                runId: run.id,
                accessToken: accessToken
            )
            
            repairResult = result
            
            // If there's an error in the response
            if let error = result.error {
                repairError = error
                repairResult = nil
            }
        } catch {
            repairError = error.localizedDescription
        }
        
        isRepairing = false
    }
    
    private func deliveryIcon(for delivery: String) -> String {
        switch delivery.lowercased() {
        case "email": return "envelope.fill"
        case "sms", "text": return "message.fill"
        case "slack": return "number.square.fill"
        case "push": return "bell.fill"
        default: return "paperplane.fill"
        }
    }
}

// MARK: - Formatted Content View

/// A view that renders rich text content with proper formatting
/// Handles digest-style content with section separators, emojis, and line breaks
struct FormattedContentView: View {
    let content: String
    
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            ForEach(Array(sections.enumerated()), id: \.offset) { index, section in
                if index > 0 {
                    // Section separator
                    HStack {
                        Rectangle()
                            .fill(PSColors.cardBorder)
                            .frame(height: 1)
                    }
                    .padding(.vertical, 4)
                }
                
                // Section content
                VStack(alignment: .leading, spacing: 8) {
                    ForEach(Array(section.lines.enumerated()), id: \.offset) { lineIdx, line in
                        if line.isHeader {
                            // Render markdown for headers
                            if let attributed = try? AttributedString(markdown: line.text) {
                                Text(attributed)
                                    .font(PSTypography.bodyBold)
                                    .foregroundColor(PSColors.textPrimary)
                            } else {
                                Text(line.text)
                                    .font(PSTypography.bodyBold)
                                    .foregroundColor(PSColors.textPrimary)
                            }
                        } else if line.isQuote {
                            HStack(alignment: .top, spacing: 8) {
                                Rectangle()
                                    .fill(PSColors.primary.opacity(0.5))
                                    .frame(width: 3)
                                // Render markdown for quotes
                                if let attributed = try? AttributedString(markdown: line.text) {
                                    Text(attributed)
                                        .font(PSTypography.body)
                                        .foregroundColor(PSColors.textSecondary)
                                        .italic()
                                } else {
                                    Text(line.text)
                                        .font(PSTypography.body)
                                        .foregroundColor(PSColors.textSecondary)
                                        .italic()
                                }
                            }
                            .padding(.leading, 4)
                        } else if line.isHotTake {
                            HStack(alignment: .top, spacing: 6) {
                                Text("💭")
                                    .font(.system(size: 14))
                                // Render markdown for hot takes
                                if let attributed = try? AttributedString(markdown: line.text) {
                                    Text(attributed)
                                        .font(PSTypography.subheadline)
                                        .foregroundColor(PSColors.accent)
                                } else {
                                    Text(line.text)
                                        .font(PSTypography.subheadline)
                                        .foregroundColor(PSColors.accent)
                                }
                            }
                            .padding(10)
                            .background(PSColors.accent.opacity(0.1))
                            .cornerRadius(8)
                        } else {
                            // Render markdown for regular text
                            if let attributed = try? AttributedString(markdown: line.text) {
                                Text(attributed)
                                    .font(PSTypography.body)
                                    .foregroundColor(PSColors.textPrimary)
                            } else {
                                Text(line.text)
                                    .font(PSTypography.body)
                                    .foregroundColor(PSColors.textPrimary)
                            }
                        }
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
    
    /// Parse content into sections separated by "---"
    private var sections: [ContentSection] {
        // Preprocess content to handle escaped newlines and common separators
        var processedContent = content
            .replacingOccurrences(of: "\\n", with: "\n")  // Handle literal \n
            .replacingOccurrences(of: "\r\n", with: "\n") // Normalize Windows line endings
            .replacingOccurrences(of: "\r", with: "\n")   // Normalize old Mac line endings
        
        // Add line breaks after bold section headers that are followed by text
        if let regex = try? NSRegularExpression(pattern: "(\\*\\*[^*]+\\*\\*)([A-Za-z])", options: []) {
            let range = NSRange(processedContent.startIndex..., in: processedContent)
            processedContent = regex.stringByReplacingMatches(in: processedContent, options: [], range: range, withTemplate: "$1\n$2")
        }
        
        let rawSections = processedContent.components(separatedBy: "---")
        return rawSections.map { sectionText in
            let lines = sectionText.trimmingCharacters(in: .whitespacesAndNewlines)
                .components(separatedBy: "\n")
                .filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
            
            let parsedLines: [ContentLine] = lines.map { line in
                let trimmed = line.trimmingCharacters(in: .whitespaces)
                
                // Check if it's a header (starts with emoji and is short)
                let startsWithEmoji = trimmed.first?.isEmoji == true || 
                    (trimmed.count > 1 && String(trimmed.prefix(2)).containsEmoji)
                let isShortLine = trimmed.count < 80 && !trimmed.contains(".")
                let isHeader = startsWithEmoji && isShortLine
                
                // Check if it's a hot take (starts with 💭)
                let isHotTake = trimmed.hasPrefix("💭") || trimmed.lowercased().hasPrefix("hot take:")
                
                // Check if it's a quote (starts with > or ")
                let isQuote = trimmed.hasPrefix(">") || trimmed.hasPrefix("\"")
                
                let cleanText = trimmed
                    .replacingOccurrences(of: "💭 ", with: "")
                    .replacingOccurrences(of: "> ", with: "")
                    .trimmingCharacters(in: CharacterSet(charactersIn: "\""))
                
                return ContentLine(
                    text: cleanText,
                    isHeader: isHeader,
                    isHotTake: isHotTake,
                    isQuote: isQuote
                )
            }
            
            return ContentSection(lines: parsedLines)
        }
    }
    
    struct ContentSection {
        let lines: [ContentLine]
    }
    
    struct ContentLine {
        let text: String
        let isHeader: Bool
        let isHotTake: Bool
        let isQuote: Bool
    }
}

// Helper extensions for emoji detection
private extension Character {
    var isEmoji: Bool {
        guard let scalar = unicodeScalars.first else { return false }
        return scalar.properties.isEmoji && (scalar.value > 0x238C || unicodeScalars.count > 1)
    }
}

private extension String {
    var containsEmoji: Bool {
        contains { $0.isEmoji }
    }
}

// MARK: - Edit Prophecy View (for mobile-created prophecies)

struct EditProphecyView: View {
    let prophecy: Prophecy
    @Environment(\.dismiss) private var dismiss
    
    @State private var name: String
    @State private var description: String
    @State private var isActive: Bool
    @State private var isVisibleInWidget: Bool
    @State private var isSaving = false
    @State private var isDeleting = false
    @State private var error: String?
    @State private var showingDeleteConfirmation = false
    
    private let keychain = KeychainHelper.shared
    private let api = APIClient.shared
    
    init(prophecy: Prophecy) {
        self.prophecy = prophecy
        _name = State(initialValue: prophecy.name)
        _description = State(initialValue: prophecy.description)
        _isActive = State(initialValue: prophecy.status == .active)
        _isVisibleInWidget = State(initialValue: WidgetDataManager.shared.isProphecyVisibleInWidget(prophecyId: prophecy.id))
    }
    
    var body: some View {
        NavigationStack {
            ZStack {
                PSColors.background
                    .ignoresSafeArea()
                
                ScrollView {
                    VStack(spacing: 24) {
                        // Icon display
                        ZStack {
                            Circle()
                                .fill(PSColors.primary.opacity(0.15))
                                .frame(width: 80, height: 80)
                            
                            Text(prophecy.icon)
                                .font(.system(size: 36))
                        }
                        .padding(.top, 8)
                        
                        // Name field
                        VStack(alignment: .leading, spacing: 8) {
                            Text("Name")
                                .font(PSTypography.caption)
                                .foregroundColor(PSColors.textSecondary)
                            
                            TextField("Prophecy name", text: $name)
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
                        
                        // Description field
                        VStack(alignment: .leading, spacing: 8) {
                            Text("Description")
                                .font(PSTypography.caption)
                                .foregroundColor(PSColors.textSecondary)
                            
                            TextField("What does this prophecy do?", text: $description, axis: .vertical)
                                .font(PSTypography.body)
                                .foregroundColor(PSColors.textPrimary)
                                .lineLimit(3...6)
                                .padding()
                                .background(PSColors.cardBackground)
                                .cornerRadius(12)
                                .overlay(
                                    RoundedRectangle(cornerRadius: 12)
                                        .stroke(PSColors.cardBorder, lineWidth: 1)
                                )
                        }
                        
                        // Active toggle
                        HStack {
                            VStack(alignment: .leading, spacing: 4) {
                                Text("Active")
                                    .font(PSTypography.bodyBold)
                                    .foregroundColor(PSColors.textPrimary)
                                Text("Prophecy will run on schedule when active")
                                    .font(PSTypography.caption)
                                    .foregroundColor(PSColors.textSecondary)
                            }
                            
                            Spacer()
                            
                            Toggle("", isOn: $isActive)
                                .tint(PSColors.primary)
                        }
                        .padding()
                        .background(PSColors.cardBackground)
                        .cornerRadius(12)
                        .overlay(
                            RoundedRectangle(cornerRadius: 12)
                                .stroke(PSColors.cardBorder, lineWidth: 1)
                        )
                        
                        // Widget visibility toggle
                        HStack {
                            Text("Show in Widget")
                                .font(PSTypography.bodyBold)
                                .foregroundColor(PSColors.textPrimary)
                            
                            Spacer()
                            
                            Toggle("", isOn: $isVisibleInWidget)
                                .tint(PSColors.primary)
                                .onChange(of: isVisibleInWidget) { oldValue, newValue in
                                    let prophecyId = prophecy.id
                                    WidgetDataManager.shared.setProphecyVisibleInWidget(
                                        prophecyId: prophecyId,
                                        visible: newValue
                                    )
                                    // Refresh prophecies to update widget cache with new filter
                                    Task {
                                        await ProphecyManager.shared.refresh()
                                        // Reload widget timeline to reflect changes immediately
                                        WidgetCenter.shared.reloadTimelines(ofKind: "ProphecyWidget")
                                    }
                                }
                        }
                        .padding()
                        .background(PSColors.cardBackground)
                        .cornerRadius(12)
                        .overlay(
                            RoundedRectangle(cornerRadius: 12)
                                .stroke(PSColors.cardBorder, lineWidth: 1)
                        )
                        
                        // Schedule info (read-only for now)
                        if let schedule = prophecy.schedule {
                            HStack {
                                Image(systemName: "clock.fill")
                                    .font(.system(size: 16))
                                    .foregroundColor(PSColors.primary)
                                
                                VStack(alignment: .leading, spacing: 4) {
                                    Text("Schedule")
                                        .font(PSTypography.caption)
                                        .foregroundColor(PSColors.textSecondary)
                                    Text(schedule)
                                        .font(PSTypography.body)
                                        .foregroundColor(PSColors.textPrimary)
                                }
                                
                                Spacer()
                                
                                Text("Edit on desktop")
                                    .font(PSTypography.caption)
                                    .foregroundColor(PSColors.textTertiary)
                            }
                            .padding()
                            .background(PSColors.cardBackground)
                            .cornerRadius(12)
                            .overlay(
                                RoundedRectangle(cornerRadius: 12)
                                    .stroke(PSColors.cardBorder, lineWidth: 1)
                            )
                        }
                        
                        // Error display
                        if let error = error {
                            HStack {
                                Image(systemName: "exclamationmark.triangle.fill")
                                    .foregroundColor(PSColors.error)
                                Text(error)
                                    .font(PSTypography.caption)
                                    .foregroundColor(PSColors.error)
                            }
                            .padding()
                            .frame(maxWidth: .infinity)
                            .background(PSColors.errorBackground)
                            .cornerRadius(12)
                        }
                        
                        Spacer(minLength: 20)
                        
                        // Delete button
                        Button(action: { showingDeleteConfirmation = true }) {
                            HStack {
                                if isDeleting {
                                    ProgressView()
                                        .tint(PSColors.error)
                                } else {
                                    Image(systemName: "trash")
                                }
                                Text(isDeleting ? "Deleting..." : "Delete Prophecy")
                            }
                            .font(PSTypography.button)
                            .foregroundColor(PSColors.error)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 14)
                            .background(PSColors.errorBackground)
                            .cornerRadius(12)
                        }
                        .disabled(isDeleting)
                    }
                    .padding()
                }
            }
            .navigationTitle("Edit Prophecy")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Button("Cancel") {
                        dismiss()
                    }
                    .foregroundColor(PSColors.textSecondary)
                }
                
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button(action: save) {
                        if isSaving {
                            ProgressView()
                                .tint(PSColors.primary)
                        } else {
                            Text("Save")
                                .fontWeight(.semibold)
                        }
                    }
                    .foregroundColor(PSColors.primary)
                    .disabled(isSaving || name.isEmpty)
                }
            }
            .toolbarBackground(PSColors.background, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .alert("Delete Prophecy?", isPresented: $showingDeleteConfirmation) {
                Button("Cancel", role: .cancel) {}
                Button("Delete", role: .destructive) {
                    deleteProphecy()
                }
            } message: {
                Text("This action cannot be undone.")
            }
        }
    }
    
    private func save() {
        Task {
            isSaving = true
            error = nil
            
            guard let accessToken = keychain.accessToken else {
                error = "Not authenticated"
                isSaving = false
                return
            }
            
            do {
                try await api.updateProphecy(
                    id: prophecy.id,
                    name: name,
                    description: description,
                    status: isActive ? "active" : "paused",
                    accessToken: accessToken
                )
                
                // Refresh prophecies list
                await ProphecyManager.shared.fetchProphecies()
                
                dismiss()
            } catch {
                self.error = "Failed to save: \(error.localizedDescription)"
            }
            
            isSaving = false
        }
    }
    
    private func deleteProphecy() {
        Task {
            guard let accessToken = keychain.accessToken else { return }
            
            isDeleting = true
            
            do {
                let result = try await api.deleteProphecy(id: prophecy.id, accessToken: accessToken)
                if result.success {
                    await ProphecyManager.shared.fetchProphecies()
                    dismiss()
                } else {
                    self.error = result.message ?? "Failed to delete"
                }
            } catch {
                self.error = "Failed to delete: \(error.localizedDescription)"
            }
            
            isDeleting = false
        }
    }
}

// MARK: - Edit Prophecy Flow View

/// Edit flow for mobile-created prophecies - reuses the same prompt flow as creation
struct EditProphecyFlowView: View {
    let prophecy: Prophecy
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject var appState: AppState
    @StateObject private var prophecyManager = ProphecyManager.shared
    
    // Edit mode: choice screen first, then either settings or customize
    enum EditMode {
        case choice      // Initial screen showing options
        case settings    // Standard form-based editing
        case customize   // AI customization to break out of template
    }

    @State private var editMode: EditMode = .choice
    @State private var editDetails: APIClient.ProphecyEditDetails?
    @State private var templateDetails: APIClient.TemplateDetail? // Store template details for dataSourceOptions
    @State private var isLoading = true
    @State private var loadError: String?
    @State private var useAgentChat = false // For mobile-created prophecies that need agent editing
    @State private var currentStep = 0
    @State private var promptValues: [String: String] = [:]
    @State private var manualEntries: [String: [[String: String]]] = [:] // For data_source manual entries
    @State private var isSaving = false
    @State private var isTesting = false
    @State private var testResult: APIClient.TestAndDeployResponse?
    @State private var showingTestResults = false
    @State private var showingSuccess = false
    @State private var error: String?
    @State private var suppressTestNotifications = true // Default: suppress during tests
    
    // Focus state for text fields - helps with tap responsiveness
    @FocusState private var isTextFieldFocused: Bool
    
    private let api = APIClient.shared
    private let keychain = KeychainHelper.shared
    
    // Build prompts from edit details - include all fields for consistency with create flow
    // Filter prompts based on showIf conditions (same as create flow)
    // Merge dataSourceOptions from template details if available
    private var prompts: [PromptData] {
        guard let details = editDetails, let apiPrompts = details.prompts else { return [] }
        
        // Create a map of prompt ID to dataSourceOptions from template details
        // TemplatePrompt.dataSourceOptions is [GeneratedPrompt.DataSourceOption]?, so we can use it directly
        let templateDataSourceMap: [String: [APIClient.GeneratedPrompt.DataSourceOption]] = {
            guard let template = templateDetails else { return [:] }
            var map: [String: [APIClient.GeneratedPrompt.DataSourceOption]] = [:]
            for templatePrompt in template.prompts {
                // TemplatePrompt.dataSourceOptions is already [GeneratedPrompt.DataSourceOption]?
                if let dataSourceOptions = templatePrompt.dataSourceOptions {
                    map[templatePrompt.id] = dataSourceOptions
                }
            }
            return map
        }()
        
        let allPrompts = apiPrompts.map { apiPrompt in
            // Use dataSourceOptions from template if available, otherwise use from edit details
            let dataSourceOptions = templateDataSourceMap[apiPrompt.id] ?? apiPrompt.dataSourceOptions
            
            return PromptData(
                id: apiPrompt.id,
                type: apiPrompt.type,
                label: apiPrompt.label,
                placeholder: apiPrompt.placeholder,
                required: apiPrompt.required,
                defaultValue: apiPrompt.defaultValue,
                options: apiPrompt.options?.map { ($0.value, $0.label) },
                toneOptions: apiPrompt.toneOptions?.map { ($0.value, $0.label, $0.emoji) },
                allowExamples: apiPrompt.allowExamples,
                examplesPlaceholder: apiPrompt.examplesPlaceholder,
                dataType: apiPrompt.dataType,
                dataSourceOptions: dataSourceOptions,
                showIfPromptId: apiPrompt.showIf?.promptId,
                showIfContains: apiPrompt.showIf?.contains
            )
        }
        
        // Filter to only show prompts where conditions are met (e.g. email only if email channel selected)
        return allPrompts.filter { $0.shouldShow(givenValues: promptValues) }
    }
    
    var body: some View {
        NavigationStack {
            ZStack {
                PSColors.background
                    .ignoresSafeArea()
                
                if isLoading {
                    VStack(spacing: 16) {
                        ProgressView()
                            .tint(PSColors.primary)
                        Text("Loading...")
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textSecondary)
                    }
                } else if useAgentChat {
                    // Mobile-created prophecies: use agent chat for editing
                    AgentChatView(
                        initialPrompt: nil,
                        prophecyId: prophecy.id,
                        prophecyName: prophecy.name
                    )
                    .environmentObject(appState)
                } else if let loadError = loadError {
                    VStack(spacing: 16) {
                        Image(systemName: "exclamationmark.triangle.fill")
                            .font(.system(size: 48))
                            .foregroundColor(PSColors.error)
                        Text(loadError)
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textSecondary)
                            .multilineTextAlignment(.center)

                        Button("Close") { dismiss() }
                            .font(PSTypography.button)
                            .foregroundColor(PSColors.primary)
                    }
                    .padding()
                } else if showingSuccess {
                    EditFlowSuccessView(
                        prophecyName: prophecy.name,
                        prophecyId: prophecy.id,
                        testResult: testResult,
                        onDone: {
                            Task {
                                await prophecyManager.fetchProphecies()
                            }
                            dismiss()
                        }
                    )
                } else {
                    // Show content based on edit mode
                    switch editMode {
                    case .choice:
                        editModeChoiceView
                        
                    case .settings:
                        if prompts.isEmpty {
                            // No prompts to show - fall back to simple edit
                            SimpleFlowEditView(
                                prophecy: prophecy,
                                onSave: { dismiss() },
                                onCancel: { dismiss() }
                            )
                        } else {
                            VStack(spacing: 16) {
                                // Warning if customized
                                if editDetails?.customized == true {
                                    HStack(spacing: 12) {
                                        Image(systemName: "info.circle.fill")
                                            .foregroundColor(PSColors.info)
                                        
                                        VStack(alignment: .leading, spacing: 4) {
                                            Text("This prophecy has been customized")
                                                .font(PSTypography.captionBold)
                                                .foregroundColor(PSColors.textPrimary)
                                            
                                            Text("Some changes may not affect all steps. Use 'Customize with AI' to modify the workflow.")
                                                .font(PSTypography.caption)
                                                .foregroundColor(PSColors.textSecondary)
                                        }
                                        
                                        Spacer()
                                    }
                                    .padding(12)
                                    .background(PSColors.info.opacity(0.1))
                                    .cornerRadius(12)
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 12)
                                            .stroke(PSColors.info.opacity(0.3), lineWidth: 1)
                                    )
                                }
                                
                                // Progress Indicator
                                flowProgressIndicator
                                
                                Spacer()
                                
                                // Current Prompt Card
                                if currentStep < prompts.count {
                                    flowPromptCard(for: prompts[currentStep])
                                        .transition(.asymmetric(
                                            insertion: .move(edge: .trailing).combined(with: .opacity),
                                            removal: .move(edge: .leading).combined(with: .opacity)
                                        ))
                                        .id(currentStep)
                                }
                                
                                // Testing state - show clear testing UI
                                if isTesting {
                                    testingView
                                }
                                
                                // Test results (if test failed)
                                if showingTestResults, let result = testResult {
                                    testResultsView(result: result)
                                        .transition(.move(edge: .bottom).combined(with: .opacity))
                                }
                                
                                // Error state
                                if let error = error {
                                    errorView(error: error)
                                }
                                
                                Spacer()
                            }
                            .padding()
                            .contentShape(Rectangle())
                            .onTapGesture {
                                // Dismiss keyboard when tapping outside text fields
                                isTextFieldFocused = false
                            }
                        }
                        
                    case .customize:
                        AgentChatView(
                            initialPrompt: "Customize this prophecy: \(prophecy.name)",
                            prophecyId: prophecy.id,
                            prophecyName: prophecy.name
                        )
                    }
                }
            }
            .navigationTitle(navigationTitle)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if !isLoading && !showingSuccess {
                    ToolbarItem(placement: .navigationBarLeading) {
                        Button(editMode == .choice ? "Cancel" : "Back") {
                            if editMode == .choice {
                                dismiss()
                            } else {
                                withAnimation(.spring(response: 0.3)) {
                                    editMode = .choice
                                    currentStep = 0
                                }
                            }
                        }
                        .foregroundColor(PSColors.primary)
                    }
                }
            }
            .toolbarBackground(PSColors.background, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
        }
        .task {
            await loadEditDetails()
        }
    }
    
    private var navigationTitle: String {
        if isLoading || showingSuccess { return "" }
        switch editMode {
        case .choice: return "Edit \(prophecy.name)"
        case .settings: return "Edit Settings"
        case .customize: return "Customize"
        }
    }
    
    // MARK: - Edit Mode Choice View
    
    private var editModeChoiceView: some View {
        VStack(spacing: 24) {
            Spacer()
            
            // Prophecy icon
            ZStack {
                Circle()
                    .fill(PSColors.primary.opacity(0.15))
                    .frame(width: 80, height: 80)
                
                Text(prophecy.icon)
                    .font(.system(size: 36))
            }
            
            VStack(spacing: 8) {
                Text("How would you like to edit?")
                    .font(PSTypography.title2)
                    .foregroundColor(PSColors.textPrimary)
                
                Text("Choose to update settings or customize with AI")
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textSecondary)
                    .multilineTextAlignment(.center)
            }
            
            Spacer()
            
            VStack(spacing: 12) {
                // Edit Settings Option
                Button(action: {
                    withAnimation(.spring(response: 0.3)) {
                        editMode = .settings
                    }
                }) {
                    HStack(spacing: 16) {
                        ZStack {
                            Circle()
                                .fill(PSColors.primary.opacity(0.15))
                                .frame(width: 48, height: 48)
                            
                            Image(systemName: "slider.horizontal.3")
                                .font(.system(size: 20))
                                .foregroundColor(PSColors.primary)
                        }
                        
                        VStack(alignment: .leading, spacing: 4) {
                            Text("Edit Settings")
                                .font(PSTypography.subheadline)
                                .foregroundColor(PSColors.textPrimary)
                            
                            Text("Update location, schedule, and other options")
                                .font(PSTypography.caption)
                                .foregroundColor(PSColors.textSecondary)
                        }
                        
                        Spacer()
                        
                        Image(systemName: "chevron.right")
                            .font(.system(size: 14))
                            .foregroundColor(PSColors.textTertiary)
                    }
                    .padding(16)
                    .background(PSColors.cardBackground)
                    .cornerRadius(16)
                    .overlay(
                        RoundedRectangle(cornerRadius: 16)
                            .stroke(PSColors.cardBorder, lineWidth: 1)
                    )
                }
                
                // Customize with AI Option
                Button(action: {
                    withAnimation(.spring(response: 0.3)) {
                        editMode = .customize
                    }
                }) {
                    HStack(spacing: 16) {
                        ZStack {
                            Circle()
                                .fill(PSColors.primary.opacity(0.15))
                                .frame(width: 48, height: 48)
                            
                            Image(systemName: "wand.and.stars")
                                .font(.system(size: 20))
                                .foregroundColor(PSColors.primary)
                        }
                        
                        VStack(alignment: .leading, spacing: 4) {
                            Text("Customize with AI")
                                .font(PSTypography.subheadline)
                                .foregroundColor(PSColors.textPrimary)
                            
                            Text("Add features, change outputs, break out of the template")
                                .font(PSTypography.caption)
                                .foregroundColor(PSColors.textSecondary)
                        }
                        
                        Spacer()
                        
                        Image(systemName: "chevron.right")
                            .font(.system(size: 14))
                            .foregroundColor(PSColors.textTertiary)
                    }
                    .padding(16)
                    .background(PSColors.cardBackground)
                    .cornerRadius(16)
                    .overlay(
                        RoundedRectangle(cornerRadius: 16)
                            .stroke(PSColors.primary.opacity(0.3), lineWidth: 1)
                    )
                }
            }
            .padding(.horizontal)
            
            Spacer()
        }
        .padding()
    }
    
    private func loadEditDetails() async {
        guard let accessToken = keychain.accessToken else {
            loadError = "Not authenticated"
            isLoading = false
            return
        }
        
        do {
            let details = try await api.getProphecyEditDetails(prophecyId: prophecy.id, accessToken: accessToken)
            
            if !details.editable {
                // Mobile-created prophecies can be edited via agent chat
                useAgentChat = true
                isLoading = false
                return
            }
            
            editDetails = details
            
            // If there's a templateId, fetch template details to get dataSourceOptions
            // (edit-details endpoint sets dataSourceOptions to null, they're fetched dynamically)
            if let templateId = details.templateId {
                do {
                    templateDetails = try await api.getTemplate(id: templateId, accessToken: accessToken)
                } catch {
                    print("[EditProphecyFlow] Failed to fetch template details: \(error)")
                    // Continue without template details - prompts will work but dataSourceOptions will be null
                }
            }
            
            // First, set default values for all prompts (same as create flow)
            // This ensures showIf conditions work even for values not explicitly set
            if let apiPrompts = details.prompts {
                for prompt in apiPrompts {
                    if let defaultValue = prompt.defaultValue {
                        promptValues[prompt.id] = defaultValue
                    }
                }
            }
            
            // Then override with user's saved values
            if let userValues = details.userValues {
                for (key, value) in userValues {
                    promptValues[key] = value
                }
            }
            
            // Load suppressTestNotifications setting (default to true if not set)
            suppressTestNotifications = details.suppressTestNotifications ?? true
            
            isLoading = false
        } catch {
            loadError = "Failed to load: \(error.localizedDescription)"
            isLoading = false
        }
    }
    
    private var flowProgressIndicator: some View {
        HStack(spacing: 8) {
            ForEach(0..<prompts.count, id: \.self) { index in
                Circle()
                    .fill(index <= currentStep ? PSColors.primary : PSColors.cardBorder)
                    .frame(width: 8, height: 8)
            }
        }
        .padding(.top)
    }
    
    @ViewBuilder
    private func flowPromptCard(for prompt: PromptData) -> some View {
        VStack(spacing: 24) {
            VStack(spacing: 12) {
                ZStack {
                    Circle()
                        .fill(PSColors.primary.opacity(0.15))
                        .frame(width: 64, height: 64)
                    
                    Image(systemName: flowIconForPromptType(prompt.type))
                        .font(.system(size: 28))
                        .foregroundColor(PSColors.primary)
                }
                
                Text(prompt.label)
                    .font(PSTypography.title2)
                    .foregroundColor(PSColors.textPrimary)
                    .multilineTextAlignment(.center)
            }
            
            flowPromptInput(for: prompt)
            
            HStack(spacing: 16) {
                if currentStep > 0 {
                    Button(action: flowGoBack) {
                        HStack {
                            Image(systemName: "chevron.left")
                            Text("Back")
                        }
                        .font(PSTypography.button)
                        .foregroundColor(PSColors.textSecondary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 14)
                        .background(PSColors.cardBackground)
                        .cornerRadius(12)
                        .overlay(
                            RoundedRectangle(cornerRadius: 12)
                                .stroke(PSColors.cardBorder, lineWidth: 1)
                        )
                    }
                }
                
                // Test Notification Settings (show on last step)
                if flowIsLastStep {
                    HStack(spacing: 12) {
                        Image(systemName: suppressTestNotifications ? "bell.slash.fill" : "bell.fill")
                            .foregroundColor(suppressTestNotifications ? PSColors.textSecondary : PSColors.accent)
                            .font(.system(size: 16))
                        
                            VStack(alignment: .leading, spacing: 2) {
                                Text(suppressTestNotifications ? "Notifications muted" : "Notifications allowed")
                                    .font(PSTypography.caption)
                                    .foregroundColor(PSColors.textPrimary)
                                Text(suppressTestNotifications ? "Emails, SMS won't be sent during tests" : "Notifications will be sent during tests")
                                    .font(.system(size: 11))
                                    .foregroundColor(PSColors.textSecondary)
                            }
                        
                        Spacer()
                        
                        Toggle("", isOn: $suppressTestNotifications)
                            .tint(suppressTestNotifications ? PSColors.primary : PSColors.accent)
                            .labelsHidden()
                    }
                    .padding(12)
                    .background(PSColors.background.opacity(0.5))
                    .cornerRadius(10)
                }
                
                Button(action: flowGoNext) {
                    Group {
                        if isSaving {
                            HStack {
                                ProgressView()
                                    .tint(PSColors.onPrimary)
                                    .scaleEffect(0.8)
                                Text("Saving...")
                            }
                        } else if isTesting {
                            HStack {
                                ProgressView()
                                    .tint(PSColors.onPrimary)
                                    .scaleEffect(0.8)
                                Text("Testing...")
                            }
                        } else {
                            HStack {
                                Text(flowIsLastStep ? "Test & Save" : "Next")
                                if !flowIsLastStep {
                                    Image(systemName: "chevron.right")
                                }
                            }
                        }
                    }
                    .font(PSTypography.button)
                    .foregroundColor(PSColors.onPrimary)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 14)
                    .background(flowCanProceed ? PSColors.primary : PSColors.primary.opacity(0.5))
                    .cornerRadius(12)
                }
                .disabled(!flowCanProceed || isSaving || isTesting)
            }
        }
        .padding(24)
        .background(PSColors.cardBackground)
        .cornerRadius(20)
        .overlay(
            RoundedRectangle(cornerRadius: 20)
                .stroke(PSColors.cardBorder, lineWidth: 1)
        )
    }
    
    @ViewBuilder
    private func flowPromptInput(for prompt: PromptData) -> some View {
        switch prompt.type {
        case "email":
            TextField(prompt.placeholder ?? "Enter email", text: flowBinding(for: prompt.id))
                .font(PSTypography.body)
                .foregroundColor(PSColors.textPrimary)
                .padding()
                .background(PSColors.background)
                .cornerRadius(12)
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke(PSColors.cardBorder, lineWidth: 1)
                )
                .keyboardType(.emailAddress)
                .autocapitalization(.none)
                .textContentType(.emailAddress)
                .focused($isTextFieldFocused)
                .contentShape(Rectangle())
            
        case "phone":
            TextField(prompt.placeholder ?? "Enter phone number", text: flowBinding(for: prompt.id))
                .font(PSTypography.body)
                .foregroundColor(PSColors.textPrimary)
                .padding()
                .background(PSColors.background)
                .cornerRadius(12)
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke(PSColors.cardBorder, lineWidth: 1)
                )
                .keyboardType(.phonePad)
                .textContentType(.telephoneNumber)
                .focused($isTextFieldFocused)
                .contentShape(Rectangle())
            
        case "text":
            TextField(prompt.placeholder ?? "Enter value", text: flowBinding(for: prompt.id))
                .font(PSTypography.body)
                .foregroundColor(PSColors.textPrimary)
                .padding()
                .background(PSColors.background)
                .cornerRadius(12)
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke(PSColors.cardBorder, lineWidth: 1)
                )
                .focused($isTextFieldFocused)
                .contentShape(Rectangle())
            
        case "select", "schedule":
            if let options = prompt.options {
                VStack(spacing: 8) {
                    ForEach(options, id: \.0) { option in
                        Button(action: { promptValues[prompt.id] = option.0 }) {
                            HStack {
                                Text(option.1)
                                    .font(PSTypography.body)
                                Spacer()
                                if promptValues[prompt.id] == option.0 {
                                    Image(systemName: "checkmark.circle.fill")
                                        .foregroundColor(PSColors.primary)
                                } else {
                                    Circle()
                                        .stroke(PSColors.cardBorder, lineWidth: 1.5)
                                        .frame(width: 22, height: 22)
                                }
                            }
                            .foregroundColor(PSColors.textPrimary)
                            .padding()
                            .background(promptValues[prompt.id] == option.0 ? PSColors.primary.opacity(0.1) : PSColors.background)
                            .cornerRadius(12)
                            .overlay(
                                RoundedRectangle(cornerRadius: 12)
                                    .stroke(promptValues[prompt.id] == option.0 ? PSColors.primary : PSColors.cardBorder, lineWidth: 1)
                            )
                        }
                    }
                }
            }
            
        case "delivery_channels":
            DeliveryChannelSelector(selectedChannels: flowDeliveryChannelsBinding(for: prompt.id, default: prompt.defaultValue))
            
        case "ai_tone":
            AIToneCustomizer(
                selectedTone: flowBinding(for: prompt.id),
                examples: flowBinding(for: "\(prompt.id)_examples"),
                toneOptions: prompt.toneOptions,
                allowExamples: prompt.allowExamples,
                examplesPlaceholder: prompt.examplesPlaceholder
            )
            
        case "time":
            TimePickerView(
                selectedTime: flowTimeBinding(for: prompt.id, default: prompt.defaultValue),
                label: prompt.placeholder ?? "Select time"
            )
            
        case "data_source":
            DataSourceSelector(
                label: prompt.label,
                dataType: prompt.dataType ?? "data",
                options: prompt.dataSourceOptions ?? [],
                selectedSourceId: flowBindingWithDefault(for: prompt.id, default: prompt.defaultValue),
                manualEntries: flowManualEntriesBinding(for: prompt.id)
            )
            
        case "date":
            DatePickerField(
                selectedDate: flowDateBinding(for: prompt.id, default: prompt.defaultValue),
                label: prompt.placeholder ?? "Select date"
            )
            
        case "datetime":
            DateTimePickerField(
                selectedDateTime: flowDateTimeBinding(for: prompt.id, default: prompt.defaultValue),
                label: prompt.placeholder ?? "Select date and time"
            )
            
        case "city", "location":
            CityLocationField(
                text: flowBinding(for: prompt.id),
                placeholder: prompt.placeholder ?? "Enter city name"
            )
            
        case "address":
            AddressField(
                text: flowBinding(for: prompt.id),
                placeholder: prompt.placeholder ?? "Enter address"
            )
            
        case "number", "currency", "price":
            NumberField(
                text: flowBinding(for: prompt.id),
                placeholder: prompt.placeholder ?? "Enter amount",
                isCurrency: prompt.type == "currency" || prompt.type == "price"
            )
            
        default:
            TextField(prompt.placeholder ?? "Enter value", text: flowBinding(for: prompt.id))
                .font(PSTypography.body)
                .foregroundColor(PSColors.textPrimary)
                .padding()
                .background(PSColors.background)
                .cornerRadius(12)
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke(PSColors.cardBorder, lineWidth: 1)
                )
                .focused($isTextFieldFocused)
                .contentShape(Rectangle())
        }
    }
    
    private var flowIsLastStep: Bool { currentStep >= prompts.count - 1 }
    
    private var flowCanProceed: Bool {
        let currentPrompt = prompts[currentStep]
        if currentPrompt.required {
            return !(promptValues[currentPrompt.id]?.isEmpty ?? true)
        }
        return true
    }
    
    private func flowGoBack() {
        withAnimation(.spring(response: 0.3)) {
            currentStep = max(0, currentStep - 1)
        }
    }
    
    private func flowGoNext() {
        if flowIsLastStep {
            Task { await flowTestAndSave() }
        } else {
            withAnimation(.spring(response: 0.3)) {
                currentStep += 1
            }
        }
    }
    
    private func flowTestAndSave() async {
        guard let accessToken = keychain.accessToken,
              let details = editDetails else {
            error = "Not authenticated"
            return
        }
        
        // Step 1: Save the changes first (this regenerates step code)
        isSaving = true
        error = nil
        
        // Merge manual entries into values as JSON strings (same as create flow)
        var allValues = promptValues
        for (promptId, entries) in manualEntries {
            if !entries.isEmpty {
                // Serialize manual entries to JSON string
                if let jsonData = try? JSONSerialization.data(withJSONObject: entries),
                   let jsonString = String(data: jsonData, encoding: .utf8) {
                    allValues[promptId + "_manual"] = jsonString
                }
            }
        }
        
        do {
            // First, update the prophecy with new values (this regenerates step code)
            _ = try await api.updateProphecyFromFlow(
                prophecyId: prophecy.id,
                name: details.name ?? prophecy.name,
                description: details.description ?? prophecy.description,
                values: allValues,
                schedule: editDetails?.schedule,
                suppressTestNotifications: suppressTestNotifications,
                accessToken: accessToken
            )
            
            isSaving = false
            
            // Step 2: Test the prophecy
            isTesting = true
            testResult = nil
            showingTestResults = false
            
            let testResponse = try await api.testAndDeployProphecy(
                prophecyId: prophecy.id,
                accessToken: accessToken
            )
            
            testResult = testResponse
            isTesting = false
            
            if testResponse.testPassed {
                // Test passed! Show success
                withAnimation(.spring(response: 0.4)) {
                    showingSuccess = true
                }
            } else {
                // Test failed - show results with AI help option
                withAnimation(.spring(response: 0.4)) {
                    showingTestResults = true
                }
            }
        } catch {
            isSaving = false
            isTesting = false
            self.error = error.localizedDescription
        }
    }
    
    private func flowBinding(for promptId: String) -> Binding<String> {
        Binding(
            get: { promptValues[promptId] ?? "" },
            set: { promptValues[promptId] = $0 }
        )
    }
    
    private func flowDeliveryChannelsBinding(for promptId: String, default defaultValue: String?) -> Binding<Set<String>> {
        Binding(
            get: {
                let value = promptValues[promptId] ?? defaultValue ?? ""
                let channels = value.split(separator: ",").map(String.init)
                return Set(channels)
            },
            set: { newChannels in
                promptValues[promptId] = newChannels.sorted().joined(separator: ",")
            }
        )
    }
    
    private func flowIconForPromptType(_ type: String) -> String {
        switch type {
        case "email": return "envelope.fill"
        case "phone": return "phone.fill"
        case "schedule", "select": return "clock.fill"
        case "text": return "text.cursor"
        case "delivery_channels": return "bell.badge.fill"
        case "ai_tone": return "wand.and.stars"
        case "time": return "clock.fill"
        case "data_source": return "tray.and.arrow.down.fill"
        case "date": return "calendar"
        case "datetime": return "calendar.badge.clock"
        case "city", "location": return "location.fill"
        case "address": return "mappin.and.ellipse"
        case "number", "currency", "price": return "number"
        default: return "questionmark.circle.fill"
        }
    }
    
    private func flowBindingWithDefault(for promptId: String, default defaultValue: String?) -> Binding<String> {
        // Initialize with default if not already set
        if promptValues[promptId] == nil, let defaultValue = defaultValue {
            DispatchQueue.main.async {
                promptValues[promptId] = defaultValue
            }
        }
        
        return Binding(
            get: { promptValues[promptId] ?? defaultValue ?? "" },
            set: { promptValues[promptId] = $0 }
        )
    }
    
    private func flowTimeBinding(for promptId: String, default defaultValue: String?) -> Binding<Date> {
        Binding(
            get: {
                let value = promptValues[promptId] ?? defaultValue ?? "09:00"
                let parts = value.split(separator: ":")
                if parts.count >= 2,
                   let hour = Int(parts[0]),
                   let minute = Int(parts[1]) {
                    var components = Calendar.current.dateComponents([.year, .month, .day], from: Date())
                    components.hour = hour
                    components.minute = minute
                    return Calendar.current.date(from: components) ?? Date()
                }
                return Date()
            },
            set: { newDate in
                let hour = Calendar.current.component(.hour, from: newDate)
                let minute = Calendar.current.component(.minute, from: newDate)
                promptValues[promptId] = String(format: "%02d:%02d", hour, minute)
            }
        )
    }
    
    private func flowManualEntriesBinding(for promptId: String) -> Binding<[[String: String]]> {
        Binding(
            get: { manualEntries[promptId] ?? [] },
            set: { manualEntries[promptId] = $0 }
        )
    }
    
    private func flowDateBinding(for promptId: String, default defaultValue: String?) -> Binding<Date> {
        Binding(
            get: {
                let dateString = promptValues[promptId] ?? defaultValue ?? ""
                return parseDateString(dateString) ?? Date()
            },
            set: { newDate in
                let formatter = DateFormatter()
                formatter.dateFormat = "yyyy-MM-dd"
                promptValues[promptId] = formatter.string(from: newDate)
            }
        )
    }
    
    private func flowDateTimeBinding(for promptId: String, default defaultValue: String?) -> Binding<Date> {
        Binding(
            get: {
                let dateString = promptValues[promptId] ?? defaultValue ?? ""
                return parseDateTimeString(dateString) ?? Date()
            },
            set: { newDate in
                let formatter = DateFormatter()
                formatter.dateFormat = "yyyy-MM-dd'T'HH:mm:ss"
                promptValues[promptId] = formatter.string(from: newDate)
            }
        )
    }
    
    private func parseDateString(_ dateString: String) -> Date? {
        let formatters = [
            "yyyy-MM-dd",
            "MM/dd/yyyy",
            "dd/MM/yyyy",
            "yyyy-MM-dd'T'HH:mm:ss",
            "yyyy-MM-dd'T'HH:mm:ssZ"
        ]
        
        for format in formatters {
            let formatter = DateFormatter()
            formatter.dateFormat = format
            if let date = formatter.date(from: dateString) {
                return date
            }
        }
        return nil
    }
    
    private func parseDateTimeString(_ dateString: String) -> Date? {
        let formatters = [
            "yyyy-MM-dd'T'HH:mm:ss",
            "yyyy-MM-dd'T'HH:mm:ssZ",
            "yyyy-MM-dd HH:mm:ss",
            "MM/dd/yyyy HH:mm",
            "yyyy-MM-dd"
        ]
        
        for format in formatters {
            let formatter = DateFormatter()
            formatter.dateFormat = format
            if let date = formatter.date(from: dateString) {
                return date
            }
        }
        return nil
    }
    
    // MARK: - Testing View
    
    @ViewBuilder
    private var testingView: some View {
        VStack(spacing: 20) {
            ZStack {
                Circle()
                    .fill(PSColors.primary.opacity(0.15))
                    .frame(width: 80, height: 80)
                
                ProgressView()
                    .tint(PSColors.primary)
                    .scaleEffect(1.5)
            }
            
            VStack(spacing: 8) {
                Text("Testing Your Changes")
                    .font(PSTypography.title3)
                    .foregroundColor(PSColors.textPrimary)
                
                Text("Saving changes and running test...")
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textSecondary)
                    .multilineTextAlignment(.center)
                
                Text("This may take a few seconds")
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textTertiary)
            }
        }
        .padding(32)
        .frame(maxWidth: .infinity)
        .background(PSColors.cardBackground)
        .cornerRadius(20)
        .overlay(
            RoundedRectangle(cornerRadius: 20)
                .stroke(PSColors.primary.opacity(0.3), lineWidth: 1)
        )
    }
    
    // MARK: - Error View
    
    @ViewBuilder
    private func errorView(error: String) -> some View {
        HStack(spacing: 12) {
            Image(systemName: "exclamationmark.triangle.fill")
                .foregroundColor(PSColors.error)
                .font(.system(size: 20))
            
            VStack(alignment: .leading, spacing: 4) {
                Text("Error")
                    .font(PSTypography.bodyBold)
                    .foregroundColor(PSColors.textPrimary)
                
                Text(error)
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textSecondary)
            }
            
            Spacer()
        }
        .padding(16)
        .background(PSColors.error.opacity(0.1))
        .cornerRadius(12)
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(PSColors.error.opacity(0.3), lineWidth: 1)
        )
    }
    
    // MARK: - Test Results View
    
    @ViewBuilder
    private func testResultsView(result: APIClient.TestAndDeployResponse) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 12) {
                Image(systemName: "exclamationmark.triangle.fill")
                    .foregroundColor(PSColors.error)
                    .font(.system(size: 20))
                
                VStack(alignment: .leading, spacing: 4) {
                    Text("Test Failed")
                        .font(PSTypography.bodyBold)
                        .foregroundColor(PSColors.textPrimary)
                    
                    if let error = result.error {
                        Text(error)
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textSecondary)
                    }
                }
                
                Spacer()
            }
            
            if let failedSteps = result.failedSteps, !failedSteps.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Failed Steps:")
                        .font(PSTypography.captionBold)
                        .foregroundColor(PSColors.textPrimary)
                    
                    ForEach(Array(failedSteps.enumerated()), id: \.offset) { _, step in
                        HStack(alignment: .top, spacing: 8) {
                            Image(systemName: "xmark.circle.fill")
                                .foregroundColor(PSColors.error)
                                .font(.system(size: 12))
                            
                            VStack(alignment: .leading, spacing: 2) {
                                Text(step.stepName)
                                    .font(PSTypography.caption)
                                    .foregroundColor(PSColors.textPrimary)
                                
                                if let stepError = step.error {
                                    Text(stepError)
                                        .font(PSTypography.caption)
                                        .foregroundColor(PSColors.textSecondary)
                                }
                            }
                        }
                    }
                }
            }
            
            // AI Help Button
            Button(action: {
                Task {
                    await showAIHelp()
                }
            }) {
                HStack {
                    Image(systemName: "wand.and.stars")
                    Text("Get AI Help")
                }
                .font(PSTypography.button)
                .foregroundColor(PSColors.onPrimary)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 12)
                .background(PSColors.accent)
                .cornerRadius(12)
            }
            
            // Retry button
            Button(action: {
                showingTestResults = false
                testResult = nil
                Task {
                    await flowTestAndSave()
                }
            }) {
                HStack {
                    Image(systemName: "arrow.clockwise")
                    Text("Try Again")
                }
                .font(PSTypography.button)
                .foregroundColor(PSColors.textPrimary)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 12)
                .background(PSColors.background)
                .cornerRadius(12)
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke(PSColors.cardBorder, lineWidth: 1)
                )
            }
        }
        .padding()
        .background(PSColors.error.opacity(0.1))
        .cornerRadius(16)
        .overlay(
            RoundedRectangle(cornerRadius: 16)
                .stroke(PSColors.error.opacity(0.3), lineWidth: 1)
        )
    }
    
    private func showAIHelp() async {
        // Navigate to customize view which has AI repair functionality
        // The user can use the customize flow to get AI help with the failed test
        withAnimation(.spring(response: 0.3)) {
            showingTestResults = false
            editMode = .customize
        }
    }
}

// MARK: - Simple Flow Edit View

struct SimpleFlowEditView: View {
    let prophecy: Prophecy
    let onSave: () -> Void
    let onCancel: () -> Void
    
    @State private var name: String
    @State private var description: String
    @State private var isActive: Bool
    @State private var isVisibleInWidget: Bool
    @State private var isSaving = false
    @State private var isDeleting = false
    @State private var error: String?
    @State private var showingDeleteConfirmation = false
    
    // Focus state for text fields
    @FocusState private var focusedField: Field?
    
    enum Field {
        case name
        case description
    }
    
    @StateObject private var prophecyManager = ProphecyManager.shared
    private let keychain = KeychainHelper.shared
    private let api = APIClient.shared
    
    init(prophecy: Prophecy, onSave: @escaping () -> Void, onCancel: @escaping () -> Void) {
        self.prophecy = prophecy
        self.onSave = onSave
        self.onCancel = onCancel
        _name = State(initialValue: prophecy.name)
        _description = State(initialValue: prophecy.description)
        _isActive = State(initialValue: prophecy.status == .active)
        _isVisibleInWidget = State(initialValue: WidgetDataManager.shared.isProphecyVisibleInWidget(prophecyId: prophecy.id))
    }
    
    var body: some View {
        ScrollView {
            VStack(spacing: 24) {
                VStack(spacing: 12) {
                    ZStack {
                        Circle()
                            .fill(PSColors.primary.opacity(0.15))
                            .frame(width: 64, height: 64)
                        
                        Text(prophecy.icon)
                            .font(.system(size: 28))
                    }
                    
                    Text("Edit Prophecy")
                        .font(PSTypography.title2)
                        .foregroundColor(PSColors.textPrimary)
                }
                .padding(.top)
                
                VStack(spacing: 16) {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Name")
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textSecondary)
                        
                        TextField("Prophecy name", text: $name)
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textPrimary)
                            .padding()
                            .background(PSColors.background)
                            .cornerRadius(12)
                            .overlay(
                                RoundedRectangle(cornerRadius: 12)
                                    .stroke(PSColors.cardBorder, lineWidth: 1)
                            )
                            .focused($focusedField, equals: .name)
                            .contentShape(Rectangle())
                    }
                    
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Description")
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textSecondary)
                        
                        TextEditor(text: $description)
                            .font(PSTypography.body)
                            .frame(minHeight: 80)
                            .padding(8)
                            .background(PSColors.background)
                            .cornerRadius(8)
                            .overlay(
                                RoundedRectangle(cornerRadius: 8)
                                    .stroke(PSColors.cardBorder, lineWidth: 1)
                            )
                            .focused($focusedField, equals: .description)
                    }
                    
                    Toggle(isOn: $isActive) {
                        HStack {
                            Image(systemName: isActive ? "play.circle.fill" : "pause.circle.fill")
                                .foregroundColor(isActive ? PSColors.primary : PSColors.textSecondary)
                            Text(isActive ? "Active" : "Paused")
                        }
                    }
                    .toggleStyle(SwitchToggleStyle(tint: PSColors.primary))
                    .padding()
                    .background(PSColors.cardBackground)
                    .cornerRadius(12)
                }
                .padding()
                .background(PSColors.cardBackground)
                .cornerRadius(16)
                
                if let error = error {
                    Text(error)
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.error)
                }
                
                Button(action: simpleFlowSave) {
                    Group {
                        if isSaving {
                            ProgressView().tint(PSColors.onPrimary)
                        } else {
                            Text("Save Changes")
                        }
                    }
                    .font(PSTypography.button)
                    .foregroundColor(PSColors.onPrimary)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 14)
                    .background(PSColors.primary)
                    .cornerRadius(12)
                }
                .disabled(isSaving)
                
                Button(action: { showingDeleteConfirmation = true }) {
                    HStack {
                        if isDeleting {
                            ProgressView()
                                .tint(PSColors.error)
                        } else {
                            Image(systemName: "trash")
                        }
                        Text(isDeleting ? "Deleting..." : "Delete Prophecy")
                    }
                    .font(PSTypography.button)
                    .foregroundColor(PSColors.error)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 14)
                    .background(PSColors.error.opacity(0.1))
                    .cornerRadius(12)
                }
                .disabled(isDeleting)
            }
            .padding()
        }
        .scrollDismissesKeyboard(.interactively)
        .onTapGesture {
            // Dismiss keyboard when tapping outside text fields
            focusedField = nil
        }
        .alert("Delete Prophecy?", isPresented: $showingDeleteConfirmation) {
            Button("Cancel", role: .cancel) {}
            Button("Delete", role: .destructive) {
                Task { await simpleFlowDeleteProphecy() }
            }
        } message: {
            Text("This action cannot be undone.")
        }
    }
    
    private func simpleFlowSave() {
        guard let accessToken = keychain.accessToken else {
            error = "Not authenticated"
            return
        }
        
        Task {
            isSaving = true
            error = nil
            
            do {
                try await api.updateProphecy(
                    id: prophecy.id,
                    name: name,
                    description: description,
                    status: isActive ? "active" : "paused",
                    accessToken: accessToken
                )
                await prophecyManager.fetchProphecies()
                onSave()
            } catch {
                self.error = error.localizedDescription
            }
            
            isSaving = false
        }
    }
    
    private func simpleFlowDeleteProphecy() async {
        guard let accessToken = keychain.accessToken else {
            error = "Not authenticated"
            return
        }
        
        isDeleting = true
        
        do {
            let result = try await api.deleteProphecy(id: prophecy.id, accessToken: accessToken)
            if result.success {
                await prophecyManager.fetchProphecies()
                onSave()
            } else {
                self.error = result.message ?? "Failed to delete"
            }
        } catch {
            self.error = error.localizedDescription
        }
        
        isDeleting = false
    }
}

// MARK: - Edit Flow Success View

struct EditFlowSuccessView: View {
    let prophecyName: String
    let prophecyId: String?
    let testResult: APIClient.TestAndDeployResponse?
    let onDone: () -> Void
    
    @State private var showAnimation = false
    @State private var isCreatingShare = false
    @State private var shareUrl: URL?
    @State private var showShareSheet = false
    @State private var shareError: String?
    
    private let api = APIClient.shared
    
    var body: some View {
        VStack(spacing: 24) {
            Spacer()
            
            VStack(spacing: 16) {
                ZStack {
                    Circle()
                        .fill(PSColors.primary.opacity(0.15))
                        .frame(width: 80, height: 80)
                    
                    Image(systemName: "checkmark")
                        .font(.system(size: 40, weight: .bold))
                        .foregroundColor(PSColors.primary)
                }
                .scaleEffect(showAnimation ? 1.0 : 0.5)
                .animation(.spring(response: 0.5, dampingFraction: 0.6), value: showAnimation)
                
                Text("Test Passed!")
                    .font(PSTypography.largeTitle)
                    .foregroundColor(PSColors.textPrimary)
                    .opacity(showAnimation ? 1 : 0)
                    .animation(.easeIn.delay(0.2), value: showAnimation)
            }
            
            VStack(spacing: 8) {
                Text(prophecyName)
                    .font(PSTypography.title3)
                    .foregroundColor(PSColors.textPrimary)
                    .opacity(showAnimation ? 1 : 0)
                    .animation(.easeIn.delay(0.3), value: showAnimation)
                
                // Show version and deployment info if available
                if let result = testResult, let version = result.version, let environment = result.environment {
                    VStack(spacing: 4) {
                        Text("Version \(version) deployed to \(environment)")
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textSecondary)
                            .opacity(showAnimation ? 1 : 0)
                            .animation(.easeIn.delay(0.4), value: showAnimation)
                        
                        if let message = result.message {
                            Text(message)
                                .font(PSTypography.caption)
                                .foregroundColor(PSColors.textTertiary)
                                .opacity(showAnimation ? 1 : 0)
                                .animation(.easeIn.delay(0.5), value: showAnimation)
                        }
                    }
                } else {
                    Text("Changes saved successfully")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textSecondary)
                        .opacity(showAnimation ? 1 : 0)
                        .animation(.easeIn.delay(0.3), value: showAnimation)
                }
            }
            
            Spacer()
            
            VStack(spacing: 12) {
                // Share Button
                Button(action: {
                    createAndShare()
                }) {
                    HStack(spacing: 8) {
                        if isCreatingShare {
                            ProgressView()
                                .progressViewStyle(CircularProgressViewStyle(tint: PSColors.onPrimary))
                                .scaleEffect(0.8)
                        } else {
                            Image(systemName: "square.and.arrow.up")
                                .font(.system(size: 16, weight: .semibold))
                        }
                        Text("Share")
                            .font(PSTypography.headline)
                    }
                    .foregroundColor(PSColors.onPrimary)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 16)
                    .background(PSColors.primary)
                    .cornerRadius(12)
                }
                .disabled(isCreatingShare || prophecyId == nil)
                .opacity(showAnimation ? 1 : 0)
                .animation(.easeIn.delay(0.4), value: showAnimation)
                
                // Return Home Button
                Button(action: onDone) {
                    HStack(spacing: 8) {
                        Image(systemName: "house.fill")
                            .font(.system(size: 16, weight: .semibold))
                        Text("Return Home")
                            .font(PSTypography.headline)
                    }
                    .foregroundColor(PSColors.textPrimary)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 16)
                    .background(PSColors.surface)
                    .cornerRadius(12)
                }
                .opacity(showAnimation ? 1 : 0)
                .animation(.easeIn.delay(0.5), value: showAnimation)
            }
            .padding(.horizontal, 24)
            .padding(.bottom, 32)
        }
        .onAppear {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) {
                showAnimation = true
            }
        }
        .sheet(isPresented: $showShareSheet) {
            if let url = shareUrl {
                ShareSheet(
                    items: [
                        ShareableContent(
                            url: url,
                            title: "🔮 \(prophecyName)",
                            message: "I just set up \"\(prophecyName)\" on ProphecyStack! Tap to set up your own version 🔮"
                        )
                    ]
                )
            }
        }
    }
    
    private func createAndShare() {
        guard let id = prophecyId else { return }
        
        isCreatingShare = true
        shareError = nil
        
        guard let accessToken = KeychainHelper.shared.accessToken else {
            shareError = "Not authenticated"
            isCreatingShare = false
            return
        }
        
        Task {
            do {
                let response = try await api.createShare(prophecyId: id, accessToken: accessToken)
                
                await MainActor.run {
                    if let url = URL(string: response.shareUrl) {
                        self.shareUrl = url
                        self.showShareSheet = true
                    }
                    isCreatingShare = false
                }
            } catch {
                await MainActor.run {
                    shareError = "Failed to create share link"
                    isCreatingShare = false
                }
            }
        }
    }
}

// MARK: - Rate Prophecy Sheet

struct RateProphecySheet: View {
    let prophecyName: String
    let templateId: String?
    let currentRating: Double?
    let currentReview: String?
    let onSubmit: (Double, String?) -> Void
    let onDismiss: () -> Void
    
    @State private var rating: Double
    @State private var review: String = ""
    @State private var isSubmitting = false
    
    init(
        prophecyName: String,
        templateId: String?,
        currentRating: Double? = nil,
        currentReview: String? = nil,
        onSubmit: @escaping (Double, String?) -> Void,
        onDismiss: @escaping () -> Void
    ) {
        self.prophecyName = prophecyName
        self.templateId = templateId
        self.currentRating = currentRating
        self.currentReview = currentReview
        self.onSubmit = onSubmit
        self.onDismiss = onDismiss
        self._rating = State(initialValue: currentRating ?? 0)
        self._review = State(initialValue: currentReview ?? "")
    }
    
    var body: some View {
        NavigationStack {
            VStack(spacing: 24) {
                // Prophecy name
                VStack(spacing: 8) {
                    Text("How would you rate")
                        .font(PSTypography.body)
                        .foregroundColor(PSColors.textSecondary)
                    
                    Text(prophecyName)
                        .font(PSTypography.headline)
                        .foregroundColor(PSColors.textPrimary)
                        .multilineTextAlignment(.center)
                }
                .padding(.top, 12)
                
                // Star rating
                VStack(spacing: 16) {
                    StarRatingView(
                        rating: $rating,
                        starSize: 48,
                        spacing: 10
                    )
                    
                    if rating > 0 {
                        Text(ratingDescription)
                            .font(PSTypography.title3)
                            .foregroundColor(ratingColor)
                            .animation(.easeInOut, value: rating)
                    } else {
                        Text("Tap a star to rate")
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textTertiary)
                    }
                    
                    // Rating value display
                    if rating > 0 {
                        Text(String(format: "%.1f / 5.0", rating))
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textSecondary)
                    }
                }
                .padding(.vertical, 20)
                
                // Optional review
                VStack(alignment: .leading, spacing: 8) {
                    Text("Write a review (optional)")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textSecondary)
                    
                    TextEditor(text: $review)
                        .font(PSTypography.body)
                        .frame(height: 100)
                        .padding(12)
                        .background(PSColors.cardBackground)
                        .cornerRadius(12)
                        .overlay(
                            RoundedRectangle(cornerRadius: 12)
                                .stroke(PSColors.cardBorder, lineWidth: 1)
                        )
                        .scrollContentBackground(.hidden)
                }
                
                Spacer()
                
                // Submit button
                Button(action: submitRating) {
                    HStack {
                        if isSubmitting {
                            ProgressView()
                                .tint(PSColors.onPrimary)
                        } else {
                            Image(systemName: "star.fill")
                            Text(currentRating != nil ? "Update Rating" : "Submit Rating")
                        }
                    }
                    .font(PSTypography.button)
                    .foregroundColor(PSColors.onPrimary)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 16)
                    .background(rating > 0 ? PSColors.primary : PSColors.textTertiary)
                    .cornerRadius(12)
                }
                .disabled(rating == 0 || isSubmitting)
            }
            .padding(24)
            .background(PSColors.background)
            .navigationTitle(currentRating != nil ? "Update Rating" : "Rate Prophecy")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") {
                        onDismiss()
                    }
                    .foregroundColor(PSColors.textSecondary)
                }
            }
        }
    }
    
    private var ratingDescription: String {
        switch rating {
        case 5: return "Amazing! 🤩"
        case 4.5: return "Excellent! ⭐"
        case 4: return "Great! 👍"
        case 3.5: return "Pretty good"
        case 3: return "It's okay"
        case 2.5: return "Could be better"
        case 2: return "Not great"
        case 1.5: return "Disappointing"
        case 1: return "Terrible 😕"
        case 0.5: return "Very bad"
        default: return ""
        }
    }
    
    private var ratingColor: Color {
        switch rating {
        case 4.5...5: return .yellow
        case 3.5..<4.5: return PSColors.primary
        case 2.5..<3.5: return PSColors.textSecondary
        default: return PSColors.error
        }
    }
    
    private func submitRating() {
        isSubmitting = true
        onSubmit(rating, review.isEmpty ? nil : review)
    }
}

// MARK: - Output Style Picker Sheet

struct OutputStylePickerSheet: View {
    let currentOutputStyle: OutputStyle
    let onSelect: (OutputStyle) -> Void
    let onDismiss: () -> Void
    
    var body: some View {
        NavigationStack {
            ZStack {
                PSColors.background.ignoresSafeArea()
                
                ScrollView {
                    VStack(spacing: 16) {
                        VStack(alignment: .leading, spacing: 6) {
                            Text("How should results be displayed?")
                                .font(PSTypography.title3)
                                .foregroundColor(PSColors.textPrimary)
                            Text("Tap any style to configure which fields map to it.")
                                .font(PSTypography.caption)
                                .foregroundColor(PSColors.textSecondary)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.top, 8)
                        
                        VStack(spacing: 12) {
                            ForEach(OutputStyle.allCases, id: \.self) { outputStyle in
                                Button(action: {
                                    onSelect(outputStyle)
                                }) {
                                    HStack(spacing: 16) {
                                        ZStack {
                                            Circle()
                                                .fill(outputStyle == currentOutputStyle ? PSColors.primary.opacity(0.2) : PSColors.cardBackground)
                                                .frame(width: 48, height: 48)
                                            
                                            Image(systemName: outputStyle.icon)
                                                .font(.system(size: 20))
                                                .foregroundColor(outputStyle == currentOutputStyle ? PSColors.primary : PSColors.textSecondary)
                                        }
                                        
                                        VStack(alignment: .leading, spacing: 4) {
                                            Text(outputStyle.displayName)
                                                .font(PSTypography.bodyBold)
                                                .foregroundColor(PSColors.textPrimary)
                                            
                                            Text(outputStyle == currentOutputStyle
                                                ? "Tap to configure field mapping"
                                                : outputStyleDescription(for: outputStyle))
                                                .font(PSTypography.caption)
                                                .foregroundColor(PSColors.textSecondary)
                                        }
                                        
                                        Spacer()
                                        
                                        if outputStyle == currentOutputStyle {
                                            HStack(spacing: 6) {
                                                Text("Configure")
                                                    .font(PSTypography.caption)
                                                    .foregroundColor(PSColors.primary)
                                                Image(systemName: "chevron.right")
                                                    .font(.system(size: 12, weight: .semibold))
                                                    .foregroundColor(PSColors.primary)
                                            }
                                        } else {
                                            Image(systemName: "chevron.right")
                                                .font(.system(size: 12))
                                                .foregroundColor(PSColors.textTertiary)
                                        }
                                    }
                                    .padding(16)
                                    .background(outputStyle == currentOutputStyle ? PSColors.primary.opacity(0.1) : PSColors.cardBackground)
                                    .cornerRadius(16)
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 16)
                                            .stroke(outputStyle == currentOutputStyle ? PSColors.primary : PSColors.cardBorder, lineWidth: 1)
                                    )
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        .padding(.horizontal)
                        .padding(.bottom, 16)
                    }
                }
            }
            .navigationTitle("Output Style")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button("Done") {
                        onDismiss()
                    }
                    .foregroundColor(PSColors.primary)
                }
            }
            .toolbarBackground(PSColors.background, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
        }
        .presentationDetents([.medium])
    }
    
    private func outputStyleDescription(for style: OutputStyle) -> String {
        switch style {
        case .text: return "Clean formatted text"
        case .carousel: return "Swipeable cards (5+ items)"
        case .list: return "Bulleted items with icons"
        case .cards: return "Stacked cards (2-5 items)"
        case .grid: return "Horizontal grid (2-3 per row)"
        case .stats: return "Big numbers with labels"
        case .summary: return "Headline + key points"
        }
    }
}

// MARK: - Visibility Picker Sheet

struct VisibilityPickerSheet: View {
    let currentVisibility: ProphecyVisibility
    let onSelect: (ProphecyVisibility) -> Void
    let onDismiss: () -> Void
    
    var body: some View {
        NavigationStack {
            ZStack {
                PSColors.background.ignoresSafeArea()
                
                VStack(spacing: 16) {
                    Text("Who can see this prophecy?")
                        .font(PSTypography.title3)
                        .foregroundColor(PSColors.textPrimary)
                        .padding(.top, 8)
                    
                    VStack(spacing: 12) {
                        ForEach(ProphecyVisibility.allCases, id: \.self) { visibility in
                            Button(action: {
                                onSelect(visibility)
                            }) {
                                HStack(spacing: 16) {
                                    ZStack {
                                        Circle()
                                            .fill(visibility == currentVisibility ? PSColors.primary.opacity(0.2) : PSColors.cardBackground)
                                            .frame(width: 48, height: 48)
                                        
                                        Image(systemName: visibility.icon)
                                            .font(.system(size: 20))
                                            .foregroundColor(visibility == currentVisibility ? PSColors.primary : PSColors.textSecondary)
                                    }
                                    
                                    VStack(alignment: .leading, spacing: 4) {
                                        Text(visibility.displayText)
                                            .font(PSTypography.bodyBold)
                                            .foregroundColor(PSColors.textPrimary)
                                        
                                        Text(visibility.description)
                                            .font(PSTypography.caption)
                                            .foregroundColor(PSColors.textSecondary)
                                    }
                                    
                                    Spacer()
                                    
                                    if visibility == currentVisibility {
                                        Image(systemName: "checkmark.circle.fill")
                                            .foregroundColor(PSColors.primary)
                                            .font(.system(size: 24))
                                    }
                                }
                                .padding(16)
                                .background(visibility == currentVisibility ? PSColors.primary.opacity(0.1) : PSColors.cardBackground)
                                .cornerRadius(16)
                                .overlay(
                                    RoundedRectangle(cornerRadius: 16)
                                        .stroke(visibility == currentVisibility ? PSColors.primary : PSColors.cardBorder, lineWidth: 1)
                                )
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .padding(.horizontal)
                    
                    Spacer()
                }
            }
            .navigationTitle("Visibility")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button("Done") {
                        onDismiss()
                    }
                    .foregroundColor(PSColors.primary)
                }
            }
            .toolbarBackground(PSColors.background, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
        }
        .presentationDetents([.medium])
    }
}

#Preview {
    NavigationStack {
        ProphecyDetailView(initialProphecy: MockData.prophecies[1])
            .environmentObject(AppState())
    }
}

