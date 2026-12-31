import SwiftUI

/// Chat-based view for creating or editing prophecies via the agent
struct AgentChatView: View {
    let initialPrompt: String?
    let prophecyId: String? // For edit mode
    let prophecyName: String? // For edit mode
    
    init(
        initialPrompt: String? = nil,
        prophecyId: String? = nil,
        prophecyName: String? = nil
    ) {
        self.initialPrompt = initialPrompt
        self.prophecyId = prophecyId
        self.prophecyName = prophecyName
    }

    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject var appState: AppState
    
    // Computed property to determine if we're in edit mode
    private var isEditMode: Bool {
        prophecyId != nil
    }

    @State private var messages: [ChatMessage] = []
    @State private var inputText = ""
    @State private var isLoading = false
    @State private var conversationId: String?
    @State private var createdProphecyId: String?
    @State private var createdProphecyName: String?
    @State private var showingSuccess = false
    @State private var showingCreationConfirm = false
    @State private var showingCancelConfirmation = false
    @State private var error: String?
    @State private var hasSentInitialPrompt = false // Track if initial prompt has been sent
    @State private var isTesting = false
    @State private var testResult: APIClient.ExecuteResponse?
    @State private var testError: String?
    @State private var showingTestResults = false
    @State private var showingOutputMapper = false
    @State private var displayMapping: APIClient.DisplayMapping?
    @State private var discoveredFields: [APIClient.DiscoveredField] = []
    @State private var isLoadingFields = false
    @State private var showingEditComplete = false // For edit mode completion
    @State private var testRun: ProphecyRun? // The run from the test execution
    @State private var testOutputStyle: OutputStyle = .text // Output style for test preview
    @State private var hasUnsavedChanges = false // Track if changes are unsaved
    @State private var requiresAction: String? // "publish", "configure_integration", "test", "none"
    @State private var selectedEnvironmentId: String? // For publishing
    @StateObject private var environmentManager = EnvironmentManager.shared

    @FocusState private var isInputFocused: Bool

    private let api = APIClient.shared
    private let keychain = KeychainHelper.shared

    struct ChatMessage: Identifiable {
        let id = UUID()
        let role: Role
        let content: String
        let timestamp: Date

        enum Role {
            case user
            case assistant
        }
    }

    var body: some View {
        NavigationStack {
            ZStack {
                PSColors.background
                    .ignoresSafeArea()

                if showingSuccess {
                    successView
                } else {
                    chatView
                }
            }
            .navigationTitle(isEditMode ? "Edit with AI" : "Create with AI")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Button("Cancel") {
                        // Only show confirmation if there are unsaved changes
                        if hasUnsavedChanges {
                            showingCancelConfirmation = true
                        } else {
                            dismiss()
                        }
                    }
                    .foregroundColor(PSColors.textSecondary)
                }
            }
            .toolbarBackground(PSColors.background, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
        }
        .interactiveDismissDisabled(!showingSuccess && (messages.count > 1 || isLoading))
        .confirmationDialog("Discard Changes?", isPresented: $showingCancelConfirmation, titleVisibility: .visible) {
            Button("Discard", role: .destructive) {
                dismiss()
            }
            Button("Continue", role: .cancel) {}
        } message: {
            Text("You have unsaved changes. Are you sure you want to cancel?")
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
                            Button("Cancel") {
                                showingOutputMapper = false
                            }
                        }
                        ToolbarItem(placement: .navigationBarTrailing) {
                            Button("Save") {
                                if let mapping = displayMapping {
                                    Task {
                                        await saveDisplayMapping(mapping)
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
                                    await loadFieldsFromRun()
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
                            Button("Cancel") {
                                showingOutputMapper = false
                            }
                        }
                    }
                }
            }
        }
        .task {
            // If there's an initial prompt, send it automatically (only once)
            if let prompt = initialPrompt, !prompt.isEmpty, !hasSentInitialPrompt {
                hasSentInitialPrompt = true
                await sendMessage(prompt)
            } else if messages.isEmpty && !hasSentInitialPrompt {
                // Add a welcome message based on mode (only if no messages yet)
                hasSentInitialPrompt = true
                let welcomeMessage = isEditMode
                    ? "Hey! I can help you edit \(prophecyName ?? "this prophecy"). What would you like to change?"
                    : "Hey! What would you like to automate? Describe what you want and I'll help you set it up."
                
                messages.append(ChatMessage(
                    role: .assistant,
                    content: welcomeMessage,
                    timestamp: Date()
                ))
            }
        }
    }

    // MARK: - Chat View

    private var chatView: some View {
        VStack(spacing: 0) {
            // Messages
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(spacing: 16) {
                        ForEach(messages) { message in
                            MessageRow(message: message)
                                .id(message.id)
                        }

                        if isLoading {
                            HStack {
                                ThinkingIndicator()
                                Spacer()
                            }
                            .padding(.horizontal, 16)
                            .id("loading")
                        }

                        // Extra space at bottom to allow scrolling loading indicator into view
                        Color.clear
                            .frame(height: 100)
                            .id("bottom-spacer")
                    }
                    .padding(.vertical, 16)
                }
                .scrollDismissesKeyboard(.immediately)
                .onChange(of: messages.count) { _, _ in
                    scrollToBottom(proxy: proxy)
                }
                .onChange(of: isLoading) { _, newValue in
                    if newValue {
                        // Scroll twice - once quickly, once after render
                        scrollToBottom(proxy: proxy, to: "loading")
                        Task { @MainActor in
                            try? await Task.sleep(nanoseconds: 300_000_000) // 300ms
                            withAnimation(.easeOut(duration: 0.2)) {
                                proxy.scrollTo("loading", anchor: .top)
                            }
                        }
                    }
                }
            }

            // Error banner
            if let error = error {
                HStack {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .foregroundColor(.orange)
                    Text(error)
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textSecondary)
                    Spacer()
                    Button("Dismiss") {
                        self.error = nil
                    }
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.primary)
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 8)
                .background(PSColors.cardBackground)
            }

            // Input bar or confirmation buttons
            if showingCreationConfirm || showingEditComplete {
                creationConfirmBar
            } else {
                inputBar
            }
        }
    }

    private var creationConfirmBar: some View {
        VStack(spacing: 12) {
            // Environment selector (if publish required and multiple environments)
            if requiresAction == "publish" && environmentManager.hasMultipleEnvironments {
                environmentSelectorView
            }
            
            // Integration configuration prompt
            if requiresAction == "configure_integration" {
                integrationConfigurationPrompt
            }
            
            if isTesting {
                HStack(spacing: 12) {
                    ProgressView()
                        .tint(PSColors.primary)
                    Text("Testing prophecy...")
                        .font(PSTypography.body)
                        .foregroundColor(PSColors.textSecondary)
                }
                .padding(.vertical, 12)
            } else if showingTestResults {
                // Show test results with output preview
                VStack(alignment: .leading, spacing: 16) {
                    HStack(spacing: 8) {
                        Image(systemName: testResult?.status == "success" || testResult?.status == "partial" ? "checkmark.circle.fill" : "exclamationmark.triangle.fill")
                            .foregroundColor(testResult?.status == "success" || testResult?.status == "partial" ? PSColors.success : PSColors.error)
                            .font(.system(size: 20))
                        
                        Text(testResult?.status == "success" || testResult?.status == "partial" ? "Test Passed & Deployed" : "Test Failed")
                            .font(PSTypography.subheadlineBold)
                            .foregroundColor(PSColors.textPrimary)
                    }
                    
                    if let error = testError ?? testResult?.error, !error.isEmpty {
                        Text(error)
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.error)
                            .padding(.vertical, 8)
                            .padding(.horizontal, 12)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(PSColors.error.opacity(0.1))
                            .cornerRadius(8)
                    }
                    
                    // Show output preview if test passed
                    if let run = testRun, (testResult?.status == "success" || testResult?.status == "partial") {
                        VStack(alignment: .leading, spacing: 8) {
                            Text("Output Preview")
                                .font(PSTypography.subheadlineBold)
                                .foregroundColor(PSColors.textPrimary)
                            
                            OutputStyleView(
                                run: run,
                                outputStyle: testOutputStyle,
                                prophecyIcon: "✨",
                                currentCarouselIndex: nil
                            )
                            .frame(maxHeight: 300)
                            .background(PSColors.cardBackground)
                            .cornerRadius(12)
                            .overlay(
                                RoundedRectangle(cornerRadius: 12)
                                    .stroke(PSColors.cardBorder, lineWidth: 1)
                            )
                        }
                    }
                    
                    if testResult?.status == "success" || testResult?.status == "partial" {
                        Text("The prophecy ran successfully and has been deployed! You can customize the output or proceed.")
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textSecondary)
                    } else {
                        Text("The test failed. You can go back to fix issues or proceed anyway.")
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textSecondary)
                    }
                }
                .padding(.vertical, 8)
            }
            
            Text(isEditMode ? "Prophecy updated! What would you like to do?" : "Prophecy created! What would you like to do?")
                .font(PSTypography.subheadline)
                .foregroundColor(PSColors.textSecondary)

            // Configure Output button - only show if test passed
            if showingTestResults && (testResult?.status == "success" || testResult?.status == "partial") {
                Button(action: {
                    Task {
                        await loadFieldsFromRun()
                        showingOutputMapper = true
                    }
                }) {
                    HStack(spacing: 8) {
                        Image(systemName: (OutputStyle(rawValue: displayMapping?.style ?? testOutputStyle.rawValue) ?? testOutputStyle).icon)
                            .font(.system(size: 14))
                        Text("Customize Output")
                            .font(PSTypography.caption)
                    }
                    .foregroundColor(PSColors.primary)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .background(PSColors.primary.opacity(0.1))
                    .cornerRadius(8)
                }
            }

            HStack(spacing: 12) {
                Button(action: {
                    // User wants to change something - continue chatting
                    withAnimation {
                        showingCreationConfirm = false
                        showingEditComplete = false
                        showingTestResults = false
                    }
                }) {
                    Text(isEditMode ? "Make More Changes" : "Change Something")
                        .font(PSTypography.body)
                        .foregroundColor(PSColors.textPrimary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 14)
                        .background(PSColors.cardBackground)
                        .cornerRadius(10)
                        .overlay(
                            RoundedRectangle(cornerRadius: 10)
                                .stroke(PSColors.cardBorder, lineWidth: 1)
                        )
                }

                Button(action: {
                    // Handle publish action if required
                    if requiresAction == "publish", let prophecyId = createdProphecyId ?? prophecyId {
                        Task {
                            await publishProphecy(prophecyId: prophecyId)
                        }
                    } else if showingTestResults {
                        // Test results already shown, proceed to success
                        Task {
                            if isEditMode, let id = prophecyId {
                                await ProphecyManager.shared.fetchProphecyDetail(id: id)
                            }
                            await ProphecyManager.shared.fetchProphecies()
                            await MainActor.run {
                                withAnimation {
                                    showingSuccess = true
                                }
                            }
                        }
                    } else {
                        // User is happy - test the prophecy and show results
                        let idToTest = isEditMode ? prophecyId : createdProphecyId
                        if let prophecyId = idToTest {
                            Task {
                                await testAndShowResults(prophecyId: prophecyId)
                            }
                        } else {
                            // No prophecy created yet, just go to success
                            withAnimation {
                                showingSuccess = true
                            }
                        }
                    }
                }) {
                    Text(buttonText)
                        .font(PSTypography.bodyBold)
                        .foregroundColor(PSColors.onPrimary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 14)
                        .background(PSColors.primary)
                        .cornerRadius(10)
                }
                .disabled(isTesting || (requiresAction == "publish" && selectedEnvironmentId == nil && environmentManager.hasMultipleEnvironments))
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .background(PSColors.background)
    }

    private func scrollToBottom(proxy: ScrollViewProxy, to id: String? = nil) {
        Task { @MainActor in
            // Wait for view to render
            try? await Task.sleep(nanoseconds: 150_000_000) // 150ms
            withAnimation(.easeOut(duration: 0.2)) {
                if let id = id {
                    proxy.scrollTo(id, anchor: .bottom)
                } else if let lastMessage = messages.last {
                    proxy.scrollTo(lastMessage.id, anchor: .bottom)
                }
            }
        }
    }

    private var inputBar: some View {
        VStack(spacing: 0) {
            // Show "Test & Finish" button if prophecy has been created
            if let prophecyId = createdProphecyId, !showingSuccess {
                VStack(spacing: 0) {
                    Divider()
                        .background(PSColors.cardBorder)

                    Button(action: {
                        // Trigger test/deploy flow (same as "Looks Good!" button)
                        Task {
                            await testAndShowResults(prophecyId: prophecyId)
                        }
                    }) {
                        HStack(spacing: 8) {
                            if isTesting {
                                ProgressView()
                                    .tint(PSColors.onPrimary)
                                Text("Testing...")
                                    .font(PSTypography.headline)
                            } else {
                                Image(systemName: "play.circle.fill")
                                    .font(.system(size: 18))
                                Text("Test & Finish")
                                    .font(PSTypography.headline)
                            }
                        }
                        .foregroundColor(PSColors.onPrimary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 16)
                        .background(isTesting ? PSColors.primary.opacity(0.7) : PSColors.primary)
                        .cornerRadius(12)
                    }
                    .disabled(isTesting)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 12)
                    .background(PSColors.background)
                }
            }
            
            // Regular input bar
            HStack(spacing: 12) {
                TextField("Describe what you want...", text: $inputText, axis: .vertical)
                    .textFieldStyle(.plain)
                    .font(PSTypography.body)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 12)
                    .background(PSColors.cardBackground)
                    .cornerRadius(20)
                    .lineLimit(1...5)
                    .focused($isInputFocused)
                    .submitLabel(.send)
                    .onSubmit {
                        if !inputText.isEmpty && !isLoading {
                            Task { await sendMessage(inputText) }
                        }
                    }

                Button(action: {
                    Task { await sendMessage(inputText) }
                }) {
                    Image(systemName: "arrow.up.circle.fill")
                        .font(.system(size: 32))
                        .foregroundColor(inputText.isEmpty || isLoading ? PSColors.textTertiary : PSColors.primary)
                }
                .disabled(inputText.isEmpty || isLoading)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .background(PSColors.background)
        }
    }

    // MARK: - Success View

    private var successView: some View {
        SuccessViewWithButtons(
            title: isEditMode ? "Prophecy Updated!" : "Prophecy Created!",
            subtitle: createdProphecyName ?? prophecyName ?? (isEditMode ? "Your automation" : "Your new automation"),
            prophecyId: createdProphecyId ?? prophecyId,
            prophecyName: createdProphecyName ?? prophecyName,
            onReturnHome: {
                // Refresh prophecies
                Task {
                    await ProphecyManager.shared.fetchProphecies()
                    await MainActor.run {
                        if isEditMode {
                            // In edit mode, just dismiss (user is already on detail page)
                            dismiss()
                        } else {
                            // In create mode, go to home
                            appState.selectedTab = .home
                            dismiss()
                        }
                    }
                }
            }
        )
    }

    // MARK: - Computed Properties
    
    private var buttonText: String {
        if requiresAction == "publish" {
            if let envId = selectedEnvironmentId ?? environmentManager.getDefaultEnvironment()?.id,
               let env = environmentManager.environments.first(where: { $0.id == envId }) {
                return "Publish to \(env.name)"
            }
            return "Publish"
        } else if showingTestResults {
            return isEditMode ? "Done" : "Proceed"
        } else if isEditMode && showingEditComplete {
            return "Done"
        } else {
            return "Looks Good!"
        }
    }
    
    // MARK: - Environment Selector View
    
    private var environmentSelectorView: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Select Environment")
                .font(PSTypography.captionBold)
                .foregroundColor(PSColors.textSecondary)
            
            Picker("Environment", selection: Binding(
                get: { selectedEnvironmentId ?? environmentManager.getDefaultEnvironment()?.id ?? "" },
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
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .background(PSColors.cardBackground)
            .cornerRadius(8)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        .background(PSColors.cardBackground.opacity(0.5))
        .cornerRadius(12)
    }
    
    // MARK: - Integration Configuration Prompt
    
    private var integrationConfigurationPrompt: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Image(systemName: "exclamationmark.triangle.fill")
                    .foregroundColor(.orange)
                Text("Integration Required")
                    .font(PSTypography.subheadlineBold)
            }
            
            Text("This prophecy requires an integration to be configured. Please set it up in Settings → Connected Services.")
                .font(PSTypography.caption)
                .foregroundColor(PSColors.textSecondary)
            
            Button("Open Settings") {
                // Navigate to settings (would need to be implemented via environment or app state)
            }
            .buttonStyle(.bordered)
            .font(PSTypography.caption)
        }
        .padding()
        .background(PSColors.cardBackground)
        .cornerRadius(12)
    }
    
    // MARK: - Actions

    private func sendMessage(_ text: String) async {
        guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }

        let userMessage = text.trimmingCharacters(in: .whitespacesAndNewlines)
        inputText = ""

        // Add user message
        messages.append(ChatMessage(
            role: .user,
            content: userMessage,
            timestamp: Date()
        ))

        isLoading = true
        error = nil

        do {
            guard let accessToken = keychain.accessToken else {
                throw APIClient.APIError.unauthorized
            }

            let response = try await api.sendAgentMessage(
                message: userMessage,
                conversationId: conversationId,
                prophecyId: prophecyId,
                prophecyName: prophecyName,
                accessToken: accessToken
            )

            // Save conversation ID for follow-up messages
            conversationId = response.conversationId

            // Check for errors
            if let errorMessage = response.error {
                error = errorMessage
                isLoading = false
                return
            }

            // Add assistant response (with sanitized content)
            messages.append(ChatMessage(
                role: .assistant,
                content: sanitizeMessageContent(response.responseContent),
                timestamp: Date()
            ))

            // Update completion flags from response
            if let isComplete = response.isComplete, isComplete {
                // Task is complete
                let responseSavedChanges = response.savedChanges ?? false
                if responseSavedChanges {
                    hasUnsavedChanges = false
                    
                    // For edit mode: show "Done" button immediately
                    if isEditMode {
                        showingEditComplete = true
                    }
                } else {
                    hasUnsavedChanges = true
                }
                
                // Set requiresAction
                requiresAction = response.requiresAction
                
                // Check if prophecy was created
                if let prophecyId = response.prophecyId ?? response.createdProphecy?.id {
                    createdProphecyId = prophecyId
                    if let prophecy = response.createdProphecy {
                        createdProphecyName = prophecy.name
                    }
                }
                
                // Show completion buttons
                if requiresAction == "publish" {
                    // Will show environment selector in completion bar
                    showingCreationConfirm = true
                } else if requiresAction == "configure_integration" {
                    // Show integration setup prompt
                    showingCreationConfirm = true
                } else if isEditMode && responseSavedChanges {
                    // Edit mode: show "Done" button
                    showingEditComplete = true
                } else if !isEditMode {
                    // Create mode: show "Looks Good!" button
                    showingCreationConfirm = true
                }
            } else {
                // Agent made changes but not complete yet
                hasUnsavedChanges = true
            }
            
            // Legacy: Check if a prophecy was created (for backward compatibility)
            if let prophecy = response.createdProphecy {
                createdProphecyId = prophecy.id
                createdProphecyName = prophecy.name
            }

        } catch {
            self.error = error.localizedDescription
        }

        isLoading = false
    }
    
    // MARK: - Test and Show Results
    
    private func testAndShowResults(prophecyId: String) async {
        isTesting = true
        testResult = nil
        testError = nil
        testRun = nil
        
        do {
            guard let accessToken = keychain.accessToken else {
                throw APIClient.APIError.unauthorized
            }
            
            // First, test the prophecy
            let executeResult = try await api.executeProphecy(prophecyId: prophecyId, isTestRun: true, accessToken: accessToken)
            
            await MainActor.run {
                testResult = executeResult
                isTesting = false
            }
            
            // If test passed, get the run data to show output preview
            if executeResult.status == "success" || executeResult.status == "partial" {
                // Get the run to show output preview
                let runs = try await api.getProphecyRuns(prophecyId: prophecyId, accessToken: accessToken, limit: 1)
                
                if let latestRun = runs.first,
                   let display = latestRun.display,
                   let output = latestRun.output {
                    // Convert output to [String: Any]
                    let outputDict = output.mapValues { $0.value }
                    
                    // Resolve display mapping
                    let resolved = FieldResolver.resolveDisplayMapping(display: display, output: outputDict)
                    
                    // Convert to ProphecyRun for preview
                    let items: [ResultItem]? = resolved.items?.map { item in
                        ResultItem(
                            icon: item.icon,
                            emoji: item.emoji,
                            label: item.label,
                            sublabel: item.sublabel,
                            image: item.image
                        )
                    }
                    
                    let stats: [StatItem]? = resolved.stats?.map { stat in
                        StatItem(
                            value: stat.value,
                            label: stat.label,
                            emoji: stat.emoji,
                            trend: stat.trend.flatMap { StatTrend(rawValue: $0) }
                        )
                    }
                    
                    let resultType: ResultType = ResultType(rawValue: resolved.resultType) ?? .text
                    let outputStyle = OutputStyle(rawValue: display.style) ?? .text
                    
                    let run = ProphecyRun(
                        id: latestRun.id,
                        timestamp: latestRun.startedAt,
                        status: .success,
                        resultType: resultType,
                        headline: resolved.headline,
                        preview: resolved.preview,
                        items: items,
                        stats: stats,
                        images: resolved.images,
                        fullContent: resolved.fullContent,
                        deliveredTo: nil,
                        deliveryNote: nil
                    )
                    
                    await MainActor.run {
                        testRun = run
                        testOutputStyle = outputStyle
                        displayMapping = display
                        discoveredFields = latestRun.fields ?? []
                    }
                }
                
                // Deploy the prophecy since test passed
                _ = try await api.testAndDeployProphecy(prophecyId: prophecyId, accessToken: accessToken)
                
                await MainActor.run {
                    showingTestResults = true
                    showingCreationConfirm = true
                    showingEditComplete = true // Keep edit complete state in sync
                }
            } else {
                // Test failed
                await MainActor.run {
                    testError = executeResult.error ?? "Test execution failed"
                    showingTestResults = true
                    showingCreationConfirm = true
                    showingEditComplete = true // Keep edit complete state in sync
                }
            }
        } catch {
            await MainActor.run {
                testError = error.localizedDescription
                isTesting = false
                showingTestResults = true
                showingCreationConfirm = true
                showingEditComplete = true // Keep edit complete state in sync
            }
        }
    }
    
    // MARK: - Test and Deploy Prophecy (Legacy - kept for backward compatibility)
    
    private func testCreatedProphecy(prophecyId: String) async {
        await testAndShowResults(prophecyId: prophecyId)
    }

    // MARK: - Load Available Fields

    private func loadFieldsFromRun() async {
        guard let prophecyId = createdProphecyId ?? self.prophecyId else { return }

        isLoadingFields = true

        do {
            guard let accessToken = keychain.accessToken else {
                throw APIClient.APIError.unauthorized
            }

            // Fetch latest run to get fields and display mapping
            let runs = try await api.getProphecyRuns(prophecyId: prophecyId, accessToken: accessToken, limit: 1)
            
            await MainActor.run {
                if let latestRun = runs.first {
                    // Use fields and display from the run
                    discoveredFields = latestRun.fields ?? []
                    displayMapping = latestRun.display ?? APIClient.DisplayMapping(style: "text")
                } else {
                    // No runs yet - create empty mapping
                    discoveredFields = []
                    displayMapping = APIClient.DisplayMapping(style: "text")
                }
                isLoadingFields = false
            }
        } catch {
            await MainActor.run {
                isLoadingFields = false
                self.error = "Failed to load fields: \(error.localizedDescription)"
            }
        }
    }

    // MARK: - Publish Prophecy
    
    private func publishProphecy(prophecyId: String) async {
        guard let accessToken = KeychainHelper.shared.accessToken else { return }
        
        let environmentId = selectedEnvironmentId ?? environmentManager.getDefaultEnvironment()?.id
        
        do {
            // Publish to environment (version 1.0.0 for new prophecies)
            _ = try await api.publishProphecy(
                prophecyId: prophecyId,
                environment: nil, // Use environmentId instead
                environmentId: environmentId,
                version: "1.0.0",
                accessToken: accessToken
            )
            
            // Refresh prophecies
            await ProphecyManager.shared.fetchProphecies()
            
            await MainActor.run {
                withAnimation {
                    showingSuccess = true
                }
            }
        } catch {
            await MainActor.run {
                self.error = "Failed to publish prophecy: \(error.localizedDescription)"
            }
        }
    }
    
    // MARK: - Link Sanitization
    
    private func sanitizeMessageContent(_ content: String) -> String {
        var sanitized = content
        
        // Remove markdown links: [text](url) → text
        let markdownLinkPattern = #"\[([^\]]+)\]\([^)]+\)"#
        sanitized = sanitized.replacingOccurrences(
            of: markdownLinkPattern,
            with: "$1",
            options: .regularExpression
        )
        
        // Remove orphaned markdown syntax: ](url)
        let orphanedPattern = #"\]\([^)]+\)"#
        sanitized = sanitized.replacingOccurrences(
            of: orphanedPattern,
            with: "",
            options: .regularExpression
        )
        
        // Remove malformed link patterns: [text]( without closing )
        let malformedPattern = #"\[([^\]]+)\]\(\s*"#
        sanitized = sanitized.replacingOccurrences(
            of: malformedPattern,
            with: "$1",
            options: .regularExpression
        )
        
        // Remove raw URLs (optional - keeping for now but can be removed)
        // let urlPattern = #"https?://[^\s]+"#
        // sanitized = sanitized.replacingOccurrences(of: urlPattern, with: "", options: .regularExpression)
        
        // Clean up extra whitespace
        sanitized = sanitized.replacingOccurrences(of: "  +", with: " ", options: .regularExpression)
        sanitized = sanitized.trimmingCharacters(in: .whitespacesAndNewlines)
        
        return sanitized
    }
    
    // MARK: - Load Environments
    
    private func loadEnvironments() async {
        guard let accessToken = KeychainHelper.shared.accessToken else { return }
        try? await environmentManager.fetchEnvironments(accessToken: accessToken)
        
        // Set default environment
        if selectedEnvironmentId == nil {
            selectedEnvironmentId = environmentManager.getDefaultEnvironment()?.id
        }
    }
    
    // MARK: - Save Display Mapping

    private func saveDisplayMapping(_ mapping: APIClient.DisplayMapping) async {
        guard let prophecyId = createdProphecyId ?? self.prophecyId else { return }

        do {
            guard let accessToken = keychain.accessToken else {
                throw APIClient.APIError.unauthorized
            }

            _ = try await api.updateDisplayMapping(
                id: prophecyId,
                displayMapping: mapping,
                accessToken: accessToken
            )

            await MainActor.run {
                displayMapping = mapping
                showingOutputMapper = false
            }

            // Refresh prophecies to show updated output style
            await ProphecyManager.shared.fetchProphecies()
        } catch {
            await MainActor.run {
                self.error = "Failed to save display mapping: \(error.localizedDescription)"
            }
        }
    }
}

// MARK: - Message Row

private struct MessageRow: View {
    let message: AgentChatView.ChatMessage
    @State private var showCopiedFeedback = false

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            if message.role == .assistant {
                // Agent avatar
                ZStack {
                    Circle()
                        .fill(PSColors.primary.opacity(0.15))
                        .frame(width: 32, height: 32)

                    Image(systemName: "sparkles")
                        .font(.system(size: 14))
                        .foregroundColor(PSColors.primary)
                }

                // Message bubble
                VStack(alignment: .leading, spacing: 4) {
                    Text(message.content)
                        .font(PSTypography.body)
                        .foregroundColor(PSColors.textPrimary)
                        .textSelection(.enabled)
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .background(PSColors.cardBackground)
                .cornerRadius(16)
                .cornerRadius(4, corners: [.topLeft])
                .contextMenu {
                    Button(action: {
                        UIPasteboard.general.string = message.content
                        showCopiedFeedback = true
                        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
                            showCopiedFeedback = false
                        }
                    }) {
                        Label("Copy", systemImage: "doc.on.doc")
                    }
                }

                Spacer(minLength: 40)
            } else {
                Spacer(minLength: 40)

                // User message bubble
                Text(message.content)
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.onPrimary)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                    .background(PSColors.primary)
                    .cornerRadius(16)
                    .cornerRadius(4, corners: [.topRight])
                    .contextMenu {
                        Button(action: {
                            UIPasteboard.general.string = message.content
                            showCopiedFeedback = true
                            DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
                                showCopiedFeedback = false
                            }
                        }) {
                            Label("Copy", systemImage: "doc.on.doc")
                        }
                    }
            }
        }
        .padding(.horizontal, 16)
        .overlay(
            Group {
                if showCopiedFeedback {
                    Text("Copied!")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.onPrimary)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 6)
                        .background(PSColors.primary)
                        .cornerRadius(8)
                        .transition(.opacity.combined(with: .scale))
                }
            }
            .animation(.easeInOut(duration: 0.2), value: showCopiedFeedback)
        )
    }
}

// MARK: - Thinking Indicator

private struct ThinkingIndicator: View {
    @State private var dotCount = 0

    var body: some View {
        HStack(spacing: 12) {
            ZStack {
                Circle()
                    .fill(PSColors.primary.opacity(0.15))
                    .frame(width: 32, height: 32)

                Image(systemName: "sparkles")
                    .font(.system(size: 14))
                    .foregroundColor(PSColors.primary)
                    .symbolEffect(.pulse)
            }

            HStack(spacing: 4) {
                ForEach(0..<3) { index in
                    Circle()
                        .fill(PSColors.textTertiary)
                        .frame(width: 6, height: 6)
                        .opacity(dotCount > index ? 1 : 0.3)
                }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 14)
            .background(PSColors.cardBackground)
            .cornerRadius(16)
            .cornerRadius(4, corners: [.topLeft])
        }
        .onAppear {
            startAnimation()
        }
    }

    private func startAnimation() {
        Timer.scheduledTimer(withTimeInterval: 0.3, repeats: true) { timer in
            withAnimation(.easeInOut(duration: 0.2)) {
                dotCount = (dotCount + 1) % 4
            }
        }
    }
}

// MARK: - Corner Radius Extension

extension View {
    func cornerRadius(_ radius: CGFloat, corners: UIRectCorner) -> some View {
        clipShape(RoundedCorner(radius: radius, corners: corners))
    }
}

struct RoundedCorner: Shape {
    var radius: CGFloat = .infinity
    var corners: UIRectCorner = .allCorners

    func path(in rect: CGRect) -> Path {
        let path = UIBezierPath(
            roundedRect: rect,
            byRoundingCorners: corners,
            cornerRadii: CGSize(width: radius, height: radius)
        )
        return Path(path.cgPath)
    }
}

// MARK: - Success View With Buttons

struct SuccessViewWithButtons: View {
    let title: String
    let subtitle: String
    let prophecyId: String?
    let prophecyName: String?
    let onReturnHome: () -> Void
    
    @State private var isCreatingShare = false
    @State private var shareUrl: URL?
    @State private var showShareSheet = false
    @State private var shareError: String?
    
    private let api = APIClient.shared
    
    var body: some View {
        VStack(spacing: 24) {
            Spacer()

            ZStack {
                Circle()
                    .fill(PSColors.success.opacity(0.15))
                    .frame(width: 100, height: 100)

                Image(systemName: "checkmark.circle.fill")
                    .font(.system(size: 50))
                    .foregroundColor(PSColors.success)
            }

            VStack(spacing: 8) {
                Text(title)
                    .font(PSTypography.title2)
                    .foregroundColor(PSColors.textPrimary)

                Text(subtitle)
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textSecondary)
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
                
                // Return Home Button
                Button(action: {
                    onReturnHome()
                }) {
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
            }
            .padding(.horizontal, 24)
            .padding(.bottom, 32)
        }
        .sheet(isPresented: $showShareSheet) {
            if let url = shareUrl {
                ShareSheet(
                    items: [
                        ShareableContent(
                            url: url,
                            title: "🔮 \(prophecyName ?? "Prophecy")",
                            message: "I just set up \"\(prophecyName ?? "this prophecy")\" on ProphecyStack! Tap to set up your own version 🔮"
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
                    shareError = "Couldn't create share link"
                    isCreatingShare = false
                }
            }
        }
    }
}

// MARK: - Preview

#Preview {
    AgentChatView(initialPrompt: nil)
        .environmentObject(AppState())
}
